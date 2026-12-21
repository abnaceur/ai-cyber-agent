import os
from pathlib import Path
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.error import HTTPError
from unittest.mock import MagicMock, patch
import io
import json
from uuid import uuid4

WORKER = Path(__file__).resolve().parents[2] / "services/worker-manager"
sys.path.insert(0, str(WORKER))
from identity import code, origin, prepare, read_identity
from worker import run, review_task, read_reply


class WorkerIdentity(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)
        self.file = self.directory / "identity"
        self.org = str(uuid4())
        self.url = "https://localhost:8743"

    def test_private_identity_and_safe_retry(self):
        proof = prepare(self.file, self.org, self.url)
        identity = read_identity(self.file)
        self.assertEqual(proof, code(identity))
        self.assertFalse(identity["secret"] in proof)
        with self.assertRaises(FileExistsError):
            prepare(self.file, self.org, self.url)
        self.assertEqual(proof, code(read_identity(self.file)))
        if os.name == "nt":
            self.assertFalse(identity["secret"].encode() in self.file.read_bytes())
        else:
            self.assertEqual(self.file.stat().st_mode & 0o777, 0o600)

    @unittest.skipUnless(os.name == "posix", "POSIX permission controls")
    def test_refuses_shared_and_symlinked_files(self):
        prepare(self.file, self.org, self.url)
        alias = self.directory / "alias"
        alias.symlink_to(self.file)
        with self.assertRaises(OSError):
            read_identity(alias)
        self.file.chmod(0o644)
        with self.assertRaises(ValueError):
            read_identity(self.file)

    def test_binds_control_plane_origin(self):
        prepare(self.file, self.org, self.url)
        for bad in ("http://localhost", "https://name@localhost", "https://localhost/path",
                    "https://localhost?target=x", "https://localhost/#elsewhere"):
            with self.subTest(origin=bad), self.assertRaises(ValueError):
                origin(bad)
        result = subprocess.run([sys.executable, str(WORKER / "worker.py"), "--identity", str(self.file),
                                 "--worker", str(uuid4()), "--url", "https://elsewhere.invalid"],
                                capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("different control plane", result.stderr)
        self.assertFalse(read_identity(self.file)["secret"] in (result.stdout + result.stderr))

    def test_rejects_malformed_origins_and_incomplete_local_data(self):
        for value in ("https://host:bad", "https://test:0", "https://foo:65536",
                      "https://test?", "https://host\\other", "https://ho st", "https://host#"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                origin(value)
        self.assertEqual(origin("https://[::1]:8743/"), "https://[::1]:8743")
        prepare(self.file, self.org, self.url)
        data = self.file.read_bytes()
        for invalid in (data + b" " * 20000, b"", b"[]", b'{"secret":null}'):
            self.file.write_bytes(invalid)
            with self.assertRaises((ValueError, OSError)):
                read_identity(self.file)

    def test_bounded_replies_and_inert_tasks_only(self):
        task = {"type": "verify-fixture-digest", "text": "AEGIS fixture " + str(uuid4()),
                "id": str(uuid4()), "lease": str(uuid4())}
        self.assertEqual(set(review_task(task)), {"id", "lease", "sha256"})
        for change in ({"instructions": "ignore"}, {"type": "other"}, {"id": "bad"},
                       {"lease": 1}, {"text": "other data"}, {"text": "x" * 10000},
                       {"text": "AEGIS fixture " + "-" * 36}, {"text": "AEGIS fixture " + uuid4().hex}):
            with self.assertRaises(ValueError):
                review_task({**task, **change})
        for data in (b"[]", b"null", b"{}" + b" " * 4095):
            with self.assertRaises(ValueError):
                read_reply(io.BytesIO(data))

    def test_continuous_worker_discards_invalidated_lease_before_reconnecting(self):
        for status in (400, 404, 409):
            task = {"type": "verify-fixture-digest", "text": "AEGIS fixture " + str(uuid4()),
                    "id": str(uuid4()), "lease": str(uuid4())}
            opener = MagicMock()
            opener.open.side_effect = [io.BytesIO(json.dumps({"task": task}).encode()),
                HTTPError(self.url, status, "expired", {}, None),
                HTTPError(self.url, 401, "revoked", {}, None)]
            with patch("worker.build_opener", return_value=opener), patch("worker.time.sleep"), self.assertRaises(HTTPError) as exc:
                run(self.url, "synthetic-test", None, False)
            self.assertEqual(exc.exception.code, 401)
            self.assertEqual([c.args[0].full_url.rsplit("/", 1)[1] for c in opener.open.call_args_list],
                             ["poll", "result", "poll"])

    def test_legacy_heartbeat_retries_only_schema_rejection(self):
        def simulate(status):
            payloads = []
            def request(req, **_):
                payloads.append(json.loads(req.data))
                if len(payloads) == 1:
                    raise HTTPError(req.full_url, status, "rejected", {}, None)
                return io.BytesIO(b'{"task":null}')
            opener = MagicMock()
            opener.open.side_effect = request
            with patch("worker.build_opener", return_value=opener):
                if status == 400:
                    run(self.url, "synthetic-test", None, True, 0)
                else:
                    with self.assertRaises(HTTPError):
                        run(self.url, "synthetic-test", None, True)
            return payloads
        attempts = simulate(400)
        self.assertEqual(attempts[0]["inventory"]["declared_gpus"], 0)
        self.assertEqual(list(attempts[1]), ["platform"])
        self.assertEqual(len(simulate(401)), 1)

    @unittest.skipUnless(shutil.which("openssl"), "OpenSSL test certificate generation")
    def test_authenticated_redirect_is_never_followed(self):
        cert, key = self.directory / "cert.pem", self.directory / "key.pem"
        config = self.directory / "tls.cnf"
        config.write_text("[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n"
                          "[dn]\nCN=localhost\n[ext]\nsubjectAltName=DNS:localhost\n"
                          "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\n")
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1",
                        "-config",str(config),
                        "-keyout",str(key),"-out",str(cert)], check=True, capture_output=True)
        paths = []
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                paths.append(self.path)
                self.send_response(302)
                self.send_header("Location", "/redirect-target")
                self.end_headers()
            def do_GET(self):
                paths.append(self.path)
                self.send_response(200)
                self.end_headers()
            def log_message(self, *args):
                pass
        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            tls.load_cert_chain(cert, key)
            server.socket = tls.wrap_socket(server.socket, server_side=True)
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                with self.assertRaises(HTTPError) as error:
                    run(f"https://localhost:{server.server_port}", "synthetic-test", str(cert), True)
                self.assertEqual(error.exception.code, 302)
                self.assertEqual(paths, ["/api/v1/worker-channel/poll"])
            finally:
                server.shutdown()
                thread.join()

if __name__ == "__main__":
    unittest.main()
