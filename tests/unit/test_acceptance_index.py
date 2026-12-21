"""Use isolated examples to ensure the release index never credits incomplete evidence."""
import json
import os
from pathlib import Path
import runpy
import tempfile
import unittest
from uuid import uuid4

INDEX = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/acceptance-index.py"))


class AcceptanceEvidence(unittest.TestCase):
    def setUp(self):
        self.challenge = dict(installedVersion="1", status="PASS", genuineChallengeReturned=True,
                              state="AUTHENTICATION_REQUIRED", accountAuthenticated=False,
                              deviceState="AUTHENTICATION_PENDING", disconnected="DISCONNECTED")
        self.device = dict(version="1", accountType="ChatGPT", accountAuthenticated=True,
                           completedDeviceSignIn=True, audit_verified=True,
                           organization=str(uuid4()), device_start_event=str(uuid4()),
                           source="Official account/login/completed and account/read",
                           device_started_at="2024-01-01T00:00:01Z", checked_at="2024-01-01T00:03:02Z")

    def test_missing_or_inconsistent_interactive_sign_in_is_blocked(self):
        evaluate = INDEX["device_result"]
        self.assertEqual(evaluate(self.challenge, self.device)["status"], "PASS")
        self.assertEqual(evaluate(self.challenge, {})["status"], "BLOCKED")
        for change in (dict(accountAuthenticated=False), dict(source="fixture"), dict(version="2"),
                       dict(completedDeviceSignIn=False), dict(audit_verified=False), dict(organization=""),
                       dict(checked_at="2022-01-01T00:00:00Z"), dict(checked_at="2099-01-01T00:00:00Z"),
                       dict(device_started_at="2024-01-01"), dict(device_start_event=None)):
            with self.subTest(change=change):
                self.assertEqual(evaluate(self.challenge, self.device | change)["status"], "BLOCKED")
        previous = self.device | dict(source="Installed official device-only connector before upgrade",
                                      initial_state="AUTHENTICATION_REQUIRED", initial_check="2023-01-01T00:00:00Z")
        self.assertEqual(evaluate(self.challenge, previous)["status"], "PASS")
        self.assertEqual(evaluate(self.challenge, previous | dict(initial_check=previous["checked_at"]))["status"], "BLOCKED")

    def test_unsigned_challenge_is_independent_and_must_pass(self):
        for change in (dict(genuineChallengeReturned=False), dict(status="FAIL"),
                       dict(disconnected="AUTHENTICATED"), dict(accountAuthenticated=True)):
            self.assertEqual(INDEX["device_result"](self.challenge | change, self.device)["status"], "FAIL")

    def test_assembly_requires_api_and_both_complete_viewport_workflows(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            def save(name, data):
                (folder / (name + ".json")).write_text(json.dumps(data))
            save("codex", self.challenge)
            entry = dict(status="expected", expectedStatus="passed", results=[dict(status="passed")])
            def browser(tests, extra=entry, **stats):
                save("browser", dict(stats=dict(expected=3,unexpected=0,skipped=0,flaky=0) | stats, suites=[dict(specs=[
                    dict(title="AT-018", ok=True, tests=tests),
                    dict(title="Another workflow", ok=True, tests=[extra]),
                    dict(title="Customer portal excludes internal pages", ok=True, tests=[entry])])]))
            browser([entry])
            pages = ("Command center,Missions,Approvals,Agent fleet,Providers,Assets,Engagements,Findings,"
                     "Evidence,Reports,Audit trail,Settings,Laboratory,Alert inbox,Incidents,Knowledge,"
                     "Risk register,Notifications,Schedules").split(",")
            sizes = "320×568 375×812 430×932 768×1024 1024×768 1280×800 1920×1080 2560×1440".split()
            matrix = [page + " " + size for page in pages for size in sizes]
            dialogs = {"Missions","Agent fleet","Providers","Assets","Engagements","Laboratory",
                       "Alert inbox","Knowledge","Risk register","Schedules"}
            navigation = [page+" "+size+(" · dialog" if page in dialogs else "") for page in pages for size in sizes]
            self.assertEqual(sum(item.endswith(" · dialog") for item in navigation),80)
            save("responsive", matrix)
            save("navigation", navigation)
            save("accessibility", dict(scans=76,violations={}))
            results = {f"AT-{n:03}": dict(status="PASS") for n in range(1,21) if n not in (4,18)}
            results.update({name:dict(status="PASS") for name in INDEX["SUPPORTING"]})
            save("acceptance", results)
            assemble = INDEX["assemble"]
            self.assertEqual(assemble(folder)["status"], "BLOCKED")
            save("codex-device", self.device)
            self.assertEqual(assemble(folder)["passed"], 20)
            self.assertEqual(assemble(folder)["status"], "PASS")
            for kwargs in (dict(extra=entry | dict(status="unexpected")), dict(skipped=1),
                           dict(expected=2),dict(unexpected=1),dict(flaky=1)):
                browser([entry], **kwargs)
                report=assemble(folder)
                self.assertEqual(report["passed"],20)
                self.assertEqual(report["status"],"FAIL")
                self.assertEqual(report["failed_supporting_checks"],["BROWSER"])
            for tests in ([], [entry | dict(status="skipped")], [entry | dict(results=[])],
                          [entry | dict(results=[dict(status="failed")])]):
                browser(tests)
                self.assertEqual(assemble(folder)["status"], "FAIL")
            browser([entry])
            save("acceptance", {k:v for k,v in results.items() if k!="RECOVERY-001"})
            self.assertEqual(assemble(folder)["failed_supporting_checks"],["RECOVERY-001"])
            save("acceptance", results)
            save("accessibility", dict(scans=75,violations={}))
            self.assertEqual(assemble(folder)["failed_supporting_checks"],["ACCESSIBILITY"])
            save("accessibility", dict(scans=76,violations={}))
            for invalid in (navigation[:-1], navigation+[navigation[0]], matrix,
                            [navigation[0]+" · dialog"]+navigation[1:],
                            [item.removesuffix(" · dialog") if item.startswith("Assets 320") else item for item in navigation]):
                save("navigation", invalid)
                self.assertEqual(assemble(folder)["scenarios"]["AT-018"]["status"], "FAIL")
            save("navigation", navigation)
            INDEX["begin"](folder)
            with self.assertRaisesRegex(SystemExit,"has not finished"):
                assemble(folder)
            os.utime(folder/"browser.json",(1,1))
            with self.assertRaisesRegex(SystemExit,"stale"):
                assemble(folder,finish=True)
            for name in INDEX["RELEASE_FILES"]:
                os.utime(folder/name, (2_000_000_000,2_000_000_000))
            self.assertEqual(assemble(folder,finish=True)["status"], "PASS")
            save("responsive", matrix[1:])
            self.assertEqual(assemble(folder)["status"], "FAIL")
            results.pop("AT-009")
            save("acceptance", results)
            with self.assertRaises(SystemExit):
                assemble(folder)
