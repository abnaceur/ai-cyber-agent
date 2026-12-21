"""The test reader is synthetic. Never collect the test runner's host settings."""
import contextlib
import io
import runpy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/agent-runtime"))
from controls import evaluate

helper = runpy.run_path(str(ROOT / "scripts/host-snapshot.py"))


class HostSnapshot(unittest.TestCase):
    def test_fixed_kernel_paths_and_modes(self):
        observations = {
            "system": {
                "kernel/randomize_va_space": b"2\n",
                "kernel/dmesg_restrict": b"1\n",
                "fs/protected_hardlinks": b"1\n",
                "fs/protected_symlinks": b"1\n",
            },
            "network": {
                "net/ipv4/icmp_echo_ignore_broadcasts": b"1\n",
                "net/ipv4/tcp_syncookies": b"1\n",
                "net/ipv4/conf/default/accept_redirects": b"0\n",
                "net/ipv4/conf/default/accept_source_route": b"0\n",
            },
        }
        for scope, entries in observations.items():
            def read(path):
                return entries[str(path.relative_to("/proc/sys"))]

            with patch.object(Path, "read_bytes", read):
                settings = helper["capture"](scope)
                self.assertEqual(len(settings), 4)
                self.assertTrue(all(x["passed"] for x in evaluate("linux-" + scope, settings)))
                for key in entries:
                    original = entries[key]
                    entries[key] = b"1" if original != b"1\n" else b"0"
                    changed = helper["capture"](scope)
                    self.assertEqual(sum(settings[k] != changed[k] for k in settings), 1)
                    entries[key] = original
                if scope == "network":
                    entries["net/ipv4/tcp_syncookies"] = b"2"
                    self.assertFalse(helper["capture"](scope)["synCookiesOnOverflowOnly"])
            for bad in ({}, {**settings, "extra": True}, {**settings, next(iter(settings)): 1}):
                with self.assertRaises(ValueError):
                    evaluate("linux-" + scope, bad)

    def test_unreadable_or_unknown_setting_returns_no_partial_json(self):
        for value in (b"", b"-1", b"2", b"01", b"1\n0", b"unknown", PermissionError()):
            with self.subTest(value=value), patch.object(Path, "read_bytes", side_effect=[b"1", b"1", b"0", value]), \
                    patch.object(sys, "argv", ["host-snapshot.py", "network"]), patch.object(sys, "platform", "linux"), \
                    contextlib.redirect_stdout(io.StringIO()) as output, contextlib.redirect_stderr(io.StringIO()) as error:
                with self.assertRaises(SystemExit) as stopped:
                    helper["main"]()
                self.assertEqual(stopped.exception.code, 2)
                self.assertEqual(output.getvalue(), "")
                self.assertIn("No snapshot produced", error.getvalue())

    def test_no_alternate_paths_or_targets(self):
        for args in (["/tmp"], ["network", "remote"], ["system", "--path", "/tmp"]):
            with patch.object(sys, "argv", ["host-snapshot.py", *args]), patch.object(Path, "read_bytes") as read, \
                    contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                helper["main"]()
            read.assert_not_called()
