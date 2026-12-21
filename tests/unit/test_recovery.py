"""Keep normal writers outside the backup and restore verification windows."""
import io
import json
from types import SimpleNamespace
from contextlib import nullcontext

import pytest

from scripts import recovery


def test_database_dump_imports_the_still_open_snapshot(monkeypatch):
    exported = {"facts": {"audit_events": 5}, "refs": [], "migrations": ["one"], "snapshot": "AAA-BBB-1"}
    session = SimpleNamespace(stdin=io.BytesIO(), stdout=io.BytesIO(json.dumps(exported).encode()), returncode=0)
    monkeypatch.setattr(recovery.subprocess, "Popen", lambda *args, **kw: nullcontext(session))

    def dump(*args):
        assert not session.stdin.closed
        query = session.stdin.getvalue().decode()
        assert "pg_export_snapshot()" in query and recovery.FACTS_SQL in query
        assert "pg_dump" in args and "--snapshot=AAA-BBB-1" in args
        return b"example"

    monkeypatch.setattr(recovery, "compose", dump)
    assert recovery.database_backup() == (b"example", exported)
    assert session.stdin.closed


def simulate(monkeypatch, tmp_path, mismatch=False, occupied=False):
    calls = []
    expected = {"audit_events": 5, "audit_heads": {"org": "saved"}, "evidence": 2, "credentials": 0}
    manifest = {"migrations": ["one"], "facts": expected}
    files = {"database.dump": b"example", "credentials.json": b"{}", "config.env": b"AUDIT_KEY=test"}
    monkeypatch.setattr(recovery, "unpack", lambda path: (manifest, files))
    monkeypatch.setattr(recovery, "vault_dir", lambda: tmp_path)
    monkeypatch.setattr(recovery, "wait_for_api", lambda: calls.append("ready"))
    monkeypatch.delenv("AEGIS_RECOVERY_INTERRUPT", raising=False)
    (tmp_path / "bao-recovery.json").touch()

    def compose(*args, **kwargs):
        if "printenv" in args:
            return b"test"
        if args[0] in ("start", "stop"):
            assert args[1:] == recovery.DATABASE_CLIENTS
            calls.append(args[0])
        elif "pg_restore" in args:
            calls.append("restore")
        else:
            assert args[0] == "run" and "--no-deps" in args and "--restore-missing" in args
            calls.append("archive")
            return b'{"checked":2}'

    def sql(query, database="aegis"):
        if query == recovery.FACTS_SQL:
            calls.append("compare")
            if mismatch or "start" in calls:
                return json.dumps({**expected, "audit_events": 6, "audit_heads": {"org": "later"}})
            return json.dumps(expected)
        if "pg_tables" in query:
            return "3"
        if "FROM organization" in query:
            return "1" if occupied and "stop" in calls else "0"
        if "_prisma_migrations" in query:
            return "one"
        assert database == "postgres"
        calls.append("replace")

    monkeypatch.setattr(recovery, "compose", compose)
    monkeypatch.setattr(recovery, "psql", sql)
    return calls


def test_restore_checks_exact_heads_before_restarting_writers(monkeypatch, tmp_path):
    calls = simulate(monkeypatch, tmp_path)
    result = recovery.restore(tmp_path)
    assert result["verified"] and result["clients_resumed"]
    assert calls[-5:] == ["restore", "archive", "compare", "start", "ready"]


def test_mismatched_heads_leave_the_unverified_target_offline(monkeypatch, tmp_path):
    calls = simulate(monkeypatch, tmp_path, mismatch=True)
    result = recovery.restore(tmp_path)
    assert not result["verified"] and not result["clients_resumed"]
    assert result["mismatched"] == ["audit_events", "audit_heads"]
    assert "start" not in calls


def test_registration_during_preflight_prevents_replacement(monkeypatch, tmp_path):
    calls = simulate(monkeypatch, tmp_path, occupied=True)
    with pytest.raises(recovery.Refused, match="already holds organizations"):
        recovery.restore(tmp_path)
    assert calls == ["stop", "start"]
