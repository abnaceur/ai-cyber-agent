"""Fixed artifact adapters: each derives boolean control settings from one inert artifact type."""
import base64
import hashlib
import json
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "services" / "agent-runtime"))
from adapters import ADAPTERS, ArtifactError, LIMIT, derive  # noqa: E402
from controls import CONTROLS, evaluate  # noqa: E402

NOW = datetime(2026, 12, 10, tzinfo=timezone.utc)


def settings(kind, text, context=None):
    return derive(kind, text, context or {})["settings"]


def certificate_chain(*, days=365, key_size=2048, digest="sha256", self_signed=False, names=("app.example.test",)):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID
    ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    leaf_key = rsa.generate_private_key(public_exponent=65537, key_size=key_size)
    ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Synthetic Test CA")])
    leaf_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, names[0] if names else "unnamed")])
    algorithm = {"sha256": hashes.SHA256(), "sha1": hashes.SHA1()}[digest]
    builder = (x509.CertificateBuilder().subject_name(leaf_name).issuer_name(leaf_name if self_signed else ca_name)
               .public_key(leaf_key.public_key()).serial_number(x509.random_serial_number())
               .not_valid_before(NOW - timedelta(days=1)).not_valid_after(NOW + timedelta(days=days)))
    if names:
        builder = builder.add_extension(x509.SubjectAlternativeName([x509.DNSName(n) for n in names]), critical=False)
    leaf = builder.sign(leaf_key if self_signed else ca_key, algorithm)
    return leaf.public_bytes(serialization.Encoding.PEM).decode()


class CatalogAgreement(unittest.TestCase):
    def test_every_adapter_matches_its_control_schema(self):
        # Each adapter's settings must be exactly the field set the catalog evaluates for that kind.
        samples = {
            "openapi": json.dumps({"openapi": "3.1.0", "paths": {}}),
            "source": "print('x')\n",
            "sbom": json.dumps({"bomFormat": "CycloneDX", "components": [{"name": "a", "version": "1", "purl": "pkg:npm/a@1"}]}),
            "certificate": certificate_chain(),
            "kubernetes": "kind: Pod\nmetadata: {name: p}\nspec:\n  containers: [{name: c, image: x:1}]\n",
            "dockerfile": "FROM scratch\n",
            "http-headers": "HTTP/1.1 200 OK\nContent-Type: text/html\n",
            "firewall": "*filter\n:INPUT DROP [0:0]\nCOMMIT\n",
            "terraform": json.dumps({"planned_values": {"root_module": {"resources": [{"address": "aws_s3_bucket.a", "type": "aws_s3_bucket", "values": {}}]}}}),
            "iam-policy": json.dumps({"Statement": [{"Effect": "Allow", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::b/*"}]}),
            "postgresql": "ssl = on\n",
            "file": base64.b64encode(b"plain text notes").decode(),
        }
        self.assertEqual(set(samples), set(ADAPTERS))
        for kind, text in samples.items():
            with self.subTest(kind=kind):
                derived = settings(kind, text, {"evaluated_at": NOW.isoformat()})
                self.assertEqual(set(derived), {c.field for c in CONTROLS[kind]})
                self.assertTrue(all(isinstance(v, bool) for v in derived.values()))
                self.assertEqual(len(evaluate(kind, derived)), len(CONTROLS[kind]))


class Adapters(unittest.TestCase):
    def test_openapi(self):
        clean = {"openapi": "3.0.3", "servers": [{"url": "https://api.example.test"}], "security": [{"bearer": []}],
                 "components": {"securitySchemes": {"bearer": {"type": "http", "scheme": "bearer"}}},
                 "paths": {"/items": {"get": {"responses": {"200": {}, "401": {}}}}}}
        self.assertTrue(all(settings("openapi", json.dumps(clean)).values()))
        flawed = {"openapi": "3.0.3", "servers": [{"url": "http://api.example.test"}],
                  "components": {"securitySchemes": {"key": {"type": "apiKey", "in": "query", "name": "api_key"}, "basic": {"type": "http", "scheme": "basic"}}},
                  "paths": {"/items": {"get": {"security": [], "parameters": [{"in": "query", "name": "token"}], "responses": {"200": {}}}}}}
        result = derive("openapi", json.dumps(flawed), {})
        self.assertEqual({k for k, v in result["settings"].items() if not v},
                         {"httpsServers", "operationsAuthenticated", "noCredentialsInQuery", "noBasicAuth", "authErrorsDocumented"})
        self.assertIn("GET /items", result["details"]["unauthenticated_operations"])
        with self.assertRaises(ArtifactError):
            derive("openapi", "swagger: '2.0'", {})

    def test_source_detects_and_redacts(self):
        key = "AKIA" + "ABCDEFGHIJKLMNOP"
        code = "\n".join([f"aws = '{key}'", "password = 'correct-horse-battery'", "eval(user_input)",
                          "subprocess.run(cmd, shell=True)", "q = 'SELECT * FROM t WHERE id=' + uid",
                          "requests.get(url, verify=False)", "h = hashlib.md5(data)"])
        result = derive("source", code, {"filename": "app.py"})
        self.assertFalse(any(result["settings"].values()))
        rendered = json.dumps(result)
        self.assertNotIn(key, rendered)
        self.assertNotIn("correct-horse-battery", rendered)
        self.assertTrue(all(settings("source", "def add(a, b):\n    return a + b\n").values()))

    def test_sbom_advisories(self):
        bom = {"bomFormat": "CycloneDX", "components": [
            {"name": "lodash", "version": "4.17.20", "purl": "pkg:npm/lodash@4.17.20"},
            {"name": "left-pad", "version": "1.3.0", "purl": "pkg:npm/left-pad@1.3.0"}]}
        advisories = [{"id": "SYN-2026-0001", "package": "lodash", "ecosystem": "npm", "introduced": "0", "fixed": "4.17.21", "severity": "CRITICAL"},
                      {"id": "SYN-2026-0002", "package": "left-pad", "ecosystem": "npm", "introduced": "2.0.0", "severity": "HIGH"}]
        result = derive("sbom", json.dumps(bom), {"advisories": advisories})
        self.assertFalse(result["settings"]["noKnownVulnerabilities"])
        self.assertFalse(result["settings"]["noCriticalVulnerabilities"])
        self.assertEqual([m["advisory"] for m in result["details"]["matches"]], ["SYN-2026-0001"])
        bom["components"][0]["version"] = "4.17.21"
        self.assertTrue(all(settings("sbom", json.dumps(bom), {"advisories": advisories}).values()))
        with self.assertRaises(ArtifactError):
            derive("sbom", json.dumps({"bomFormat": "SPDX"}), {})

    def test_certificate(self):
        context = {"hostname": "app.example.test", "evaluated_at": NOW.isoformat()}
        self.assertTrue(all(settings("certificate", certificate_chain(), context).values()))
        flawed = settings("certificate", certificate_chain(days=10, key_size=1024, self_signed=True, names=("other.example.test",)), context)
        self.assertEqual({k for k, v in flawed.items() if not v}, {"validFor30Days", "strongKey", "caIssued", "hostnameBound"})
        # Current cryptography releases refuse SHA-1 signing, so a static synthetic certificate supplies that case.
        legacy = (Path(__file__).resolve().parents[2] / "laboratory/fixtures/certificates/sha1-signature.pem").read_text()
        self.assertEqual({k for k, v in settings("certificate", legacy, {"hostname": "legacy.example.test", "evaluated_at": (NOW + timedelta(days=2)).isoformat()}).items() if not v},
                         {"modernSignature", "caIssued"})
        expired = settings("certificate", certificate_chain(), {"evaluated_at": (NOW + timedelta(days=400)).isoformat()})
        self.assertFalse(expired["validNow"])
        wildcard = settings("certificate", certificate_chain(names=("*.example.test",)), context)
        self.assertTrue(wildcard["hostnameBound"])
        with self.assertRaises(ArtifactError):
            derive("certificate", "-----BEGIN CERTIFICATE-----\nnot base64\n-----END CERTIFICATE-----", {})

    def test_kubernetes(self):
        hardened = """apiVersion: apps/v1
kind: Deployment
metadata: {name: api}
spec:
  template:
    spec:
      securityContext: {runAsNonRoot: true}
      containers:
      - name: api
        image: registry.example.test/api@sha256:%s
        securityContext: {readOnlyRootFilesystem: true, allowPrivilegeEscalation: false}
        resources: {limits: {cpu: 500m, memory: 256Mi}}
""" % ("a" * 64)
        self.assertTrue(all(settings("kubernetes", hardened).values()))
        risky = """kind: Pod
metadata: {name: debug}
spec:
  hostNetwork: true
  volumes: [{name: root, hostPath: {path: /}}]
  containers:
  - name: shell
    image: busybox:latest
    securityContext: {privileged: true}
"""
        self.assertFalse(any(settings("kubernetes", risky).values()))
        with self.assertRaises(ArtifactError):
            derive("kubernetes", "kind: ConfigMap\nmetadata: {name: c}\n", {})

    def test_kubernetes_yaml_is_not_executed(self):
        with self.assertRaises(ArtifactError):
            derive("kubernetes", "!!python/object/apply:os.system ['true']", {})

    def test_dockerfile(self):
        good = "FROM python:3.12-slim@sha256:%s\nCOPY . /app\nHEALTHCHECK CMD true\nUSER 10001\n" % ("b" * 64)
        self.assertTrue(all(settings("dockerfile", good).values()))
        bad = "FROM node:latest\nADD https://example.test/tool.tgz /\nENV API_TOKEN=abc123\nUSER root\n"
        self.assertFalse(any(settings("dockerfile", bad).values()))

    def test_http_headers(self):
        good = ("HTTP/2 200\nStrict-Transport-Security: max-age=31536000; includeSubDomains\nContent-Security-Policy: default-src 'self'; frame-ancestors 'none'\n"
                "X-Content-Type-Options: nosniff\nSet-Cookie: s=1; Secure; HttpOnly; SameSite=Strict\nServer: edge\n")
        self.assertTrue(all(settings("http-headers", good).values()))
        bad = "HTTP/1.1 200 OK\nSet-Cookie: s=1\nServer: Apache/2.4.1\nContent-Security-Policy: script-src 'unsafe-inline'\n"
        self.assertFalse(any(settings("http-headers", bad).values()))

    def test_firewall(self):
        good = ("*filter\n:INPUT DROP [0:0]\n-A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT\n"
                "-A INPUT -s 10.0.0.0/8 -p tcp --dport 22 -j ACCEPT\n-A INPUT -j LOG --log-prefix drop\nCOMMIT\n")
        self.assertTrue(all(settings("firewall", good).values()))
        bad = "*filter\n:INPUT ACCEPT [0:0]\n-A INPUT -p tcp --dport 5432 -j ACCEPT\nCOMMIT\n"
        self.assertFalse(any(settings("firewall", bad).values()))

    def test_terraform(self):
        def plan(*resources):
            return json.dumps({"planned_values": {"root_module": {"resources": list(resources)}}})
        good = plan({"address": "aws_s3_bucket.logs", "type": "aws_s3_bucket", "values": {"acl": "private"}},
                    {"address": "aws_s3_bucket_public_access_block.logs", "type": "aws_s3_bucket_public_access_block",
                     "values": {"block_public_acls": True, "block_public_policy": True, "ignore_public_acls": True, "restrict_public_buckets": True}},
                    {"address": "aws_db_instance.main", "type": "aws_db_instance", "values": {"publicly_accessible": False, "storage_encrypted": True}})
        self.assertTrue(all(settings("terraform", good).values()))
        bad = plan({"address": "aws_s3_bucket.www", "type": "aws_s3_bucket", "values": {"acl": "public-read"}},
                   {"address": "aws_s3_bucket_public_access_block.www", "type": "aws_s3_bucket_public_access_block", "values": {"block_public_acls": False}},
                   {"address": "aws_security_group.ssh", "type": "aws_security_group", "values": {"ingress": [{"cidr_blocks": ["0.0.0.0/0"], "from_port": 22, "to_port": 22}]}},
                   {"address": "aws_db_instance.main", "type": "aws_db_instance", "values": {"publicly_accessible": True}})
        self.assertFalse(any(settings("terraform", bad).values()))

    def test_iam_policy(self):
        good = {"Statement": [{"Sid": "Read", "Effect": "Allow", "Action": ["s3:GetObject"], "Resource": "arn:aws:s3:::reports/*"}]}
        self.assertTrue(all(settings("iam-policy", json.dumps(good)).values()))
        bad = {"Statement": [{"Sid": "All", "Effect": "Allow", "Action": "*", "Resource": "*", "Principal": "*"},
                             {"Sid": "Not", "Effect": "Allow", "NotAction": "iam:*", "Resource": "*"}]}
        self.assertFalse(any(settings("iam-policy", json.dumps(bad)).values()))

    def test_postgresql(self):
        good = ("listen_addresses = 'localhost'\nssl = on\npassword_encryption = scram-sha-256\nlog_connections = on\nlog_disconnections = on\n"
                "local all postgres peer\nhostssl all all 10.0.0.0/8 scram-sha-256\n")
        self.assertTrue(all(settings("postgresql", good).values()))
        bad = "listen_addresses = '*'\nssl = off\npassword_encryption = md5\nhost all all 0.0.0.0/0 trust\n"
        self.assertFalse(any(settings("postgresql", bad).values()))

    def test_file_triage_is_inert(self):
        sample = b"MZ\x90\x00" + b"\x00" * 64 + b"powershell -enc SQBFAFgA connect evil.example.test"
        indicators = [{"id": "IOC-1", "type": "sha256", "value": hashlib.sha256(sample).hexdigest()},
                      {"id": "IOC-2", "type": "domain", "value": "evil.example.test"}]
        result = derive("file", base64.b64encode(sample).decode(), {"indicators": indicators})
        self.assertEqual({k for k, v in result["settings"].items() if not v}, {"notExecutable", "noScriptDropper", "notKnownMalicious", "noKnownBadNetworkIndicators"})
        self.assertEqual(sorted(result["details"]["indicator_matches"]), ["IOC-1", "IOC-2"])
        self.assertFalse(result["details"]["executed"])
        self.assertTrue(all(settings("file", base64.b64encode(b"quarterly notes " * 20).decode()).values()))

    def test_bounds(self):
        with self.assertRaises(ArtifactError):
            derive("source", "x" * (LIMIT + 1), {})
        with self.assertRaises(ArtifactError):
            derive("unknown", "x", {})
        many = "\n".join("eval(x)" for _ in range(500))
        self.assertLessEqual(len(derive("source", many, {})["details"]["locations"]), 50)


if __name__ == "__main__":
    unittest.main()
