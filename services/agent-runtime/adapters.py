"""Fixed artifact adapters.

Each adapter parses one untrusted artifact type inside the isolated runtime and derives the boolean facts
that the version 1 control catalog evaluates. Adapters never execute, import, fetch or follow anything in an
artifact. Output is bounded: derived facts, plus details whose excerpts are redacted and truncated.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import json
import math
import re
from collections import Counter
from datetime import datetime, timedelta, timezone

import yaml
from packaging.version import InvalidVersion, Version

LIMIT = 24576
MAX_ITEMS = 50
ADAPTER_VERSION = "artifact.v1"


class ArtifactError(ValueError):
    """The artifact cannot be parsed by its declared adapter."""


def _bounded(items: list) -> list:
    return items[:MAX_ITEMS]


def _redact(line: str) -> str:
    # Excerpts keep structure for location but never quoted values, which may hold secrets.
    line = re.sub(r"(['\"`])(?:\\.|(?!\1).){1,}\1", r"\1[REDACTED]\1", line.strip())
    line = re.sub(r"\b(AKIA|ASIA)[0-9A-Z]{16}\b", "[REDACTED]", line)
    line = re.sub(r"\b(ghp|gho|ghs|xox[baprs])[-_A-Za-z0-9]{10,}", "[REDACTED]", line)
    return line[:160]


def _load_structured(text: str):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        try:
            return yaml.safe_load(text)
        except yaml.YAMLError as error:
            raise ArtifactError("Supply valid JSON or YAML") from error


# F-043 API specifications ---------------------------------------------------------------------------------
HTTP_METHODS = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}
SENSITIVE_QUERY = re.compile(r"(api[_-]?key|token|secret|password|passwd|session)", re.I)


def openapi(text: str, _context: dict) -> dict:
    doc = _load_structured(text)
    if not isinstance(doc, dict) or not str(doc.get("openapi", "")).startswith("3"):
        raise ArtifactError("Supply an OpenAPI 3 document")
    schemes = (doc.get("components") or {}).get("securitySchemes") or {}
    servers = [s.get("url", "") for s in doc.get("servers") or [] if isinstance(s, dict)]
    global_security = doc.get("security")
    unauthenticated, undocumented, query_secrets = [], [], []
    for path, item in (doc.get("paths") or {}).items():
        if not isinstance(item, dict):
            continue
        shared = [p for p in item.get("parameters") or [] if isinstance(p, dict)]
        for method, op in item.items():
            if method not in HTTP_METHODS or not isinstance(op, dict):
                continue
            name = method.upper() + " " + str(path)
            security = op.get("security", global_security)
            if not security or any(requirement == {} for requirement in security):
                unauthenticated.append(name)
            responses = {str(code).upper() for code in (op.get("responses") or {})}
            if not responses & {"401", "403", "4XX", "DEFAULT"}:
                undocumented.append(name)
            for parameter in shared + [p for p in op.get("parameters") or [] if isinstance(p, dict)]:
                if parameter.get("in") == "query" and SENSITIVE_QUERY.search(str(parameter.get("name", ""))):
                    query_secrets.append(name + " ?" + str(parameter.get("name")))
    query_keys = [n for n, s in schemes.items() if isinstance(s, dict) and s.get("type") == "apiKey" and s.get("in") == "query"]
    basic = [n for n, s in schemes.items() if isinstance(s, dict) and s.get("type") == "http" and str(s.get("scheme", "")).lower() == "basic"]
    plain = [u for u in servers if not u.startswith("https://")]
    return {
        "settings": {
            "httpsServers": bool(servers) and not plain,
            "securitySchemesDefined": bool(schemes),
            "operationsAuthenticated": not unauthenticated,
            "noCredentialsInQuery": not query_keys and not query_secrets,
            "noBasicAuth": not basic,
            "authErrorsDocumented": not undocumented,
        },
        "details": {"plaintext_servers": _bounded(plain), "unauthenticated_operations": _bounded(unauthenticated),
                    "undocumented_auth_errors": _bounded(undocumented), "query_credentials": _bounded(query_keys + query_secrets),
                    "basic_schemes": _bounded(basic)},
    }


# F-044 source code -------------------------------------------------------------------------------------------
SOURCE_RULES = {
    "noHardcodedSecrets": [r"\b(AKIA|ASIA)[0-9A-Z]{16}\b", r"-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----",
                           r"(?i)\b(password|passwd|secret|api[_-]?key|access[_-]?token|client[_-]?secret)\b\s*[:=]\s*['\"][^'\"\s]{8,}['\"]",
                           r"\b(ghp|gho|ghs)_[A-Za-z0-9]{36}\b", r"\bxox[baprs]-[A-Za-z0-9-]{10,}"],
    "noDynamicCodeExecution": [r"(?<![\w.])eval\s*\(", r"\bnew\s+Function\s*\(", r"(?<![\w.])exec\s*\(", r"\bpickle\.loads?\s*\(",
                               r"\byaml\.load\s*\((?![^)]*Loader\s*=\s*yaml\.SafeLoader)", r"\bMarshal\.load\b"],
    "noShellInjection": [r"\bsubprocess\.\w+\([^)]*shell\s*=\s*True", r"\bos\.system\s*\(", r"\bos\.popen\s*\(",
                         r"\bchild_process\.exec(Sync)?\s*\(", r"\b(exec|execSync)\s*\(\s*`", r"Runtime\.getRuntime\(\)\.exec\("],
    "noSqlStringBuilding": [r"(?i)(['\"`])\s*(?:SELECT\b(?:(?!\1).)*?\bFROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b(?:(?!\1).)*\1\s*(\+|%\s|\.format\()",
                            r"(?i)\bf(['\"])\s*(?:SELECT\b(?:(?!\1).)*?\bFROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b(?:(?!\1).)*\{", r"(?i)`\s*(?:SELECT\b[^`]*?\bFROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b[^`]*\$\{"],
    "tlsVerificationEnabled": [r"\bverify\s*=\s*False\b", r"rejectUnauthorized\s*:\s*false", r"InsecureSkipVerify\s*:\s*true",
                               r"NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0", r"CURLOPT_SSL_VERIFYPEER\s*,\s*(0|false)", r"ssl\._create_unverified_context"],
    "noWeakHashing": [r"\bhashlib\.(md5|sha1)\s*\(", r"createHash\(\s*['\"](md5|sha1)['\"]", r"\bMessageDigest\.getInstance\(\s*\"(MD5|SHA-?1)\"", r"\bmd5\s*\("],
}
COMPILED_SOURCE = {rule: [re.compile(p) for p in patterns] for rule, patterns in SOURCE_RULES.items()}


def source(text: str, context: dict) -> dict:
    if "\x00" in text:
        raise ArtifactError("Source files must be text")
    locations, truncated = [], 0
    for number, line in enumerate(text.splitlines(), 1):
        # Pattern matching is bounded per line so minified or adversarial input cannot stall the runtime.
        if len(line) > 2000:
            line, truncated = line[:2000], truncated + 1
        for rule, patterns in COMPILED_SOURCE.items():
            if any(p.search(line) for p in patterns):
                locations.append({"rule": rule, "line": number, "excerpt": _redact(line)})
    hits = Counter(item["rule"] for item in locations)
    return {"settings": {rule: hits[rule] == 0 for rule in SOURCE_RULES},
            "details": {"file": str(context.get("filename", "source"))[:120], "lines": len(text.splitlines()), "truncated_lines": truncated, "locations": _bounded(locations)}}


# F-045 software bill of materials ---------------------------------------------------------------------------
def _parse_version(value: str):
    try:
        return Version(value.lstrip("v"))
    except InvalidVersion:
        return None


def _affected(version: str, introduced: str | None, fixed: str | None) -> bool:
    current = _parse_version(version)
    if current is None:
        return False
    low = _parse_version(introduced) if introduced and introduced != "0" else None
    high = _parse_version(fixed) if fixed else None
    return (low is None or current >= low) and (high is None or current < high)


def sbom(text: str, context: dict) -> dict:
    doc = _load_structured(text)
    if not isinstance(doc, dict) or doc.get("bomFormat") != "CycloneDX":
        raise ArtifactError("Supply a CycloneDX JSON bill of materials")
    components = [c for c in doc.get("components") or [] if isinstance(c, dict)]
    if not components:
        raise ArtifactError("The bill of materials lists no components")
    advisories = context.get("advisories") or []
    unversioned = [str(c.get("name")) for c in components if not c.get("version")]
    unidentified = [str(c.get("name")) for c in components if not c.get("purl")]
    matches = []
    for component in components:
        name, version = str(component.get("name", "")).lower(), str(component.get("version", ""))
        ecosystem = str(component.get("purl", "")).split("/")[0].replace("pkg:", "").lower()
        for advisory in advisories:
            if advisory["package"].lower() != name or (advisory.get("ecosystem") and ecosystem and advisory["ecosystem"].lower() != ecosystem):
                continue
            if _affected(version, advisory.get("introduced"), advisory.get("fixed")):
                matches.append({"component": name, "version": version, "advisory": advisory["id"],
                                "severity": advisory.get("severity", "UNKNOWN"), "fixed": advisory.get("fixed")})
    return {
        "settings": {"componentsVersioned": not unversioned, "componentsIdentified": not unidentified,
                     "noKnownVulnerabilities": not matches, "noCriticalVulnerabilities": not any(m["severity"] == "CRITICAL" for m in matches)},
        "details": {"components": len(components), "advisories_checked": len(advisories), "knowledge_digest": context.get("knowledge_digest"),
                    "matches": _bounded(matches), "unversioned": _bounded(unversioned), "unidentified": _bounded(unidentified)},
    }


# F-052 certificates --------------------------------------------------------------------------------------------
def certificate(text: str, context: dict) -> dict:
    from cryptography import x509
    from cryptography.hazmat.primitives.asymmetric import ec, ed25519, ed448, rsa
    blocks = re.findall(r"-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----", text)
    if not blocks:
        raise ArtifactError("Supply a PEM certificate chain")
    try:
        chain = [x509.load_pem_x509_certificate(block.encode()) for block in blocks[:8]]
    except ValueError as error:
        raise ArtifactError("A certificate could not be parsed") from error
    leaf = chain[0]
    now = datetime.fromisoformat(context["evaluated_at"]) if context.get("evaluated_at") else datetime.now(timezone.utc)
    key = leaf.public_key()
    if isinstance(key, rsa.RSAPublicKey):
        strong, key_text = key.key_size >= 2048, f"RSA {key.key_size}"
    elif isinstance(key, ec.EllipticCurvePublicKey):
        strong, key_text = key.curve.key_size >= 256, f"EC {key.curve.name}"
    elif isinstance(key, (ed25519.Ed25519PublicKey, ed448.Ed448PublicKey)):
        strong, key_text = True, type(key).__name__.replace("PublicKey", "")
    else:
        strong, key_text = False, type(key).__name__
    algorithm = leaf.signature_hash_algorithm.name if leaf.signature_hash_algorithm else "none"
    try:
        names = leaf.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.DNSName)
    except x509.ExtensionNotFound:
        names = []
    hostname = str(context.get("hostname") or "").lower()
    def matches(pattern: str) -> bool:
        pattern = pattern.lower()
        return pattern == hostname or (pattern.startswith("*.") and hostname.count(".") >= 2 and hostname.split(".", 1)[1] == pattern[2:])
    not_before, not_after = leaf.not_valid_before_utc, leaf.not_valid_after_utc
    return {
        "settings": {"validNow": not_before <= now < not_after, "validFor30Days": not_after > now + timedelta(days=30),
                     "strongKey": strong, "modernSignature": algorithm not in {"md5", "sha1", "none"},
                     "caIssued": leaf.issuer != leaf.subject, "hostnameBound": bool(names) and (not hostname or any(matches(n) for n in names))},
        "details": {"subject": leaf.subject.rfc4514_string()[:200], "issuer": leaf.issuer.rfc4514_string()[:200],
                    "not_before": not_before.isoformat(), "not_after": not_after.isoformat(), "evaluated_at": now.isoformat(),
                    "key": key_text, "signature_hash": algorithm, "dns_names": _bounded(names), "chain_length": len(chain),
                    "hostname": hostname or None, "sha256_fingerprint": leaf.fingerprint(__import__("cryptography.hazmat.primitives.hashes", fromlist=["SHA256"]).SHA256()).hex()},
    }


# F-049 Kubernetes manifests -----------------------------------------------------------------------------------
WORKLOADS = {"Pod", "Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Job", "CronJob"}


def _pod_spec(doc: dict) -> dict | None:
    spec = doc.get("spec") or {}
    if doc.get("kind") == "Pod":
        return spec
    if doc.get("kind") == "CronJob":
        return (((spec.get("jobTemplate") or {}).get("spec") or {}).get("template") or {}).get("spec")
    return (spec.get("template") or {}).get("spec")


def kubernetes(text: str, _context: dict) -> dict:
    try:
        docs = [d for d in yaml.safe_load_all(text) if isinstance(d, dict)]
    except yaml.YAMLError as error:
        raise ArtifactError("Supply valid Kubernetes YAML or JSON") from error
    docs = [item for d in docs for item in (d.get("items") if d.get("kind") == "List" else [d]) if isinstance(item, dict)]
    workloads = [d for d in docs if d.get("kind") in WORKLOADS and _pod_spec(d)]
    if not workloads:
        raise ArtifactError("The manifest contains no workload")
    problems: dict[str, list] = {k: [] for k in ("privileged", "root", "writableRoot", "escalation", "limits", "hostNamespaces", "hostPath", "unpinned")}
    for doc in workloads:
        pod = _pod_spec(doc)
        name = f"{doc.get('kind')}/{(doc.get('metadata') or {}).get('name', 'unnamed')}"
        pod_context = pod.get("securityContext") or {}
        if any(pod.get(k) for k in ("hostNetwork", "hostPID", "hostIPC")):
            problems["hostNamespaces"].append(name)
        if any(isinstance(v, dict) and "hostPath" in v for v in pod.get("volumes") or []):
            problems["hostPath"].append(name)
        for container in (pod.get("containers") or []) + (pod.get("initContainers") or []):
            if not isinstance(container, dict):
                continue
            label = name + ":" + str(container.get("name", "container"))
            sc = container.get("securityContext") or {}
            if sc.get("privileged"):
                problems["privileged"].append(label)
            if not sc.get("runAsNonRoot", pod_context.get("runAsNonRoot")) and sc.get("runAsUser", pod_context.get("runAsUser")) in (None, 0):
                problems["root"].append(label)
            if sc.get("readOnlyRootFilesystem") is not True:
                problems["writableRoot"].append(label)
            if sc.get("allowPrivilegeEscalation") is not False:
                problems["escalation"].append(label)
            limits = (container.get("resources") or {}).get("limits") or {}
            if not {"cpu", "memory"} <= set(limits):
                problems["limits"].append(label)
            image = str(container.get("image", ""))
            tag = image.rsplit("/", 1)[-1]
            if "@sha256:" not in image and (":" not in tag or tag.endswith(":latest")):
                problems["unpinned"].append(label)
    return {
        "settings": {"noPrivilegedContainers": not problems["privileged"], "runAsNonRoot": not problems["root"],
                     "readOnlyRootFilesystem": not problems["writableRoot"], "noPrivilegeEscalation": not problems["escalation"],
                     "resourceLimitsSet": not problems["limits"], "noHostNamespaces": not problems["hostNamespaces"],
                     "noHostPathVolumes": not problems["hostPath"], "imagesPinned": not problems["unpinned"]},
        "details": {"workloads": len(workloads), **{k: _bounded(v) for k, v in problems.items()}},
    }


# F-046 container build definitions ----------------------------------------------------------------------------
def dockerfile(text: str, _context: dict) -> dict:
    lines = [l.strip() for l in re.sub(r"\\\n", " ", text).splitlines() if l.strip() and not l.strip().startswith("#")]
    instructions = [(l.split(None, 1)[0].upper(), l.split(None, 1)[1] if " " in l else "") for l in lines]
    froms = [arg for op, arg in instructions if op == "FROM"]
    if not froms:
        raise ArtifactError("Supply a Dockerfile with a FROM instruction")
    users = [arg.strip() for op, arg in instructions if op == "USER"]
    unpinned = [f for f in froms if "@sha256:" not in f and not f.lower().startswith("scratch")]
    remote = [arg for op, arg in instructions if op == "ADD" and re.search(r"https?://", arg)]
    secrets = [op + " " + _redact(arg) for op, arg in instructions if op in ("ENV", "ARG") and re.search(r"(?i)(password|secret|token|api[_-]?key)", arg)]
    return {
        "settings": {"nonRootUser": bool(users) and users[-1].split(":")[0] not in ("root", "0"), "baseImagesPinned": not unpinned,
                     "noRemoteAdd": not remote, "noSecretsInBuild": not secrets, "healthcheckDefined": any(op == "HEALTHCHECK" for op, _ in instructions)},
        "details": {"base_images": _bounded(froms), "final_user": users[-1] if users else None, "unpinned": _bounded(unpinned),
                    "remote_add": _bounded(remote), "secret_like_variables": _bounded(secrets)},
    }


# F-042 captured HTTP response headers -------------------------------------------------------------------------
def http_headers(text: str, _context: dict) -> dict:
    headers: list[tuple[str, str]] = []
    for line in text.splitlines():
        if ":" in line and not line.upper().startswith("HTTP/"):
            name, value = line.split(":", 1)
            headers.append((name.strip().lower(), value.strip()))
    if not headers:
        raise ArtifactError("Supply captured HTTP response headers")
    get = lambda n: [v for k, v in headers if k == n]
    cookies = get("set-cookie")
    csp = " ".join(get("content-security-policy"))
    hsts = " ".join(get("strict-transport-security"))
    max_age = re.search(r"max-age=(\d+)", hsts)
    server = " ".join(get("server") + get("x-powered-by"))
    return {
        "settings": {"strictTransportSecurity": bool(max_age) and int(max_age.group(1)) >= 15552000, "contentSecurityPolicy": bool(csp) and "unsafe-inline" not in csp,
                     "frameProtection": bool(get("x-frame-options")) or "frame-ancestors" in csp, "noSniff": any(v.lower() == "nosniff" for v in get("x-content-type-options")),
                     "secureCookies": all(re.search(r"(?i);\s*secure\b", c) for c in cookies), "httpOnlyCookies": all(re.search(r"(?i);\s*httponly\b", c) for c in cookies),
                     "noVersionBanner": not re.search(r"\d+\.\d+", server)},
        "details": {"headers": _bounded(sorted({k for k, _ in headers})), "cookies": len(cookies), "server_banner": server[:120] or None},
    }


# F-041 host firewall rules ------------------------------------------------------------------------------------
def firewall(text: str, _context: dict) -> dict:
    if "*filter" not in text:
        raise ArtifactError("Supply iptables-save output with a filter table")
    table = text.split("*filter", 1)[1].split("COMMIT", 1)[0]
    policy = re.search(r"^:INPUT\s+(\w+)", table, re.M)
    rules = [l for l in table.splitlines() if l.startswith("-A INPUT")]
    open_admin = [l for l in rules if re.search(r"--dport (22|3389|5432|3306|6379|27017)\b", l) and "-j ACCEPT" in l and not re.search(r"\s-s\s+(?!0\.0\.0\.0/0)", l)]
    return {
        "settings": {"defaultDenyIngress": bool(policy) and policy.group(1) in ("DROP", "REJECT") or bool(rules) and rules[-1].endswith(("-j DROP", "-j REJECT")),
                     "logDenials": any("-j LOG" in l for l in rules), "adminPortsRestricted": not open_admin,
                     "statefulFiltering": any(re.search(r"(--ctstate|--state) (ESTABLISHED|RELATED)", l) for l in rules)},
        "details": {"input_policy": policy.group(1) if policy else None, "input_rules": len(rules), "open_admin_rules": _bounded(open_admin)},
    }


# F-047 / F-048 infrastructure as code and cloud declarations --------------------------------------------------
def terraform(text: str, _context: dict) -> dict:
    doc = _load_structured(text)
    if not isinstance(doc, dict) or "planned_values" not in doc and "values" not in doc:
        raise ArtifactError("Supply terraform show -json output")
    resources: list[dict] = []
    def walk(module: dict):
        resources.extend(r for r in module.get("resources") or [] if isinstance(r, dict))
        for child in module.get("child_modules") or []:
            walk(child)
    walk(((doc.get("planned_values") or doc.get("values") or {}).get("root_module")) or {})
    if not resources:
        raise ArtifactError("The plan declares no resources")
    by_type = lambda *types: [r for r in resources if r.get("type") in types]
    values = lambda r: r.get("values") or {}
    public_acl = [r["address"] for r in by_type("aws_s3_bucket", "aws_s3_bucket_acl") if values(r).get("acl") in ("public-read", "public-read-write")]
    blocks = by_type("aws_s3_bucket_public_access_block")
    unblocked = [r["address"] for r in blocks if not all(values(r).get(k) for k in ("block_public_acls", "block_public_policy", "ignore_public_acls", "restrict_public_buckets"))]
    open_ingress = []
    for r in by_type("aws_security_group", "aws_security_group_rule", "aws_vpc_security_group_ingress_rule"):
        v = values(r)
        entries = v.get("ingress") if isinstance(v.get("ingress"), list) else [v] if v.get("type", "ingress") == "ingress" else []
        for e in entries:
            cidrs = (e.get("cidr_blocks") or []) + ([e["cidr_ipv4"]] if e.get("cidr_ipv4") else [])
            low, high = e.get("from_port", 0) or 0, e.get("to_port", 65535) or 65535
            if "0.0.0.0/0" in cidrs and any(low <= p <= high for p in (22, 3389, 5432, 3306)):
                open_ingress.append(r["address"])
    public_db = [r["address"] for r in by_type("aws_db_instance", "aws_rds_cluster") if values(r).get("publicly_accessible")]
    unencrypted = [r["address"] for r in by_type("aws_db_instance", "aws_rds_cluster", "aws_ebs_volume") if values(r).get("storage_encrypted", values(r).get("encrypted")) is not True]
    return {
        "settings": {"noPublicBucketAcl": not public_acl, "bucketPublicAccessBlocked": not unblocked, "noAdminIngressFromInternet": not open_ingress,
                     "databasesPrivate": not public_db, "storageEncrypted": not unencrypted},
        "details": {"resources": len(resources), "public_acl": _bounded(public_acl), "unblocked": _bounded(unblocked), "open_ingress": _bounded(open_ingress),
                    "public_databases": _bounded(public_db), "unencrypted": _bounded(unencrypted)},
    }


# F-050 identity and access policies ---------------------------------------------------------------------------
def iam_policy(text: str, _context: dict) -> dict:
    doc = _load_structured(text)
    statements = doc.get("Statement") if isinstance(doc, dict) else None
    statements = [statements] if isinstance(statements, dict) else statements
    if not isinstance(statements, list) or not statements:
        raise ArtifactError("Supply an IAM policy document with statements")
    as_list = lambda v: v if isinstance(v, list) else [v] if v is not None else []
    allow = [s for s in statements if isinstance(s, dict) and s.get("Effect") == "Allow"]
    wild_actions = [str(s.get("Sid", i)) for i, s in enumerate(allow) if any(a == "*" or str(a).endswith(":*") for a in as_list(s.get("Action")))]
    wild_resources = [str(s.get("Sid", i)) for i, s in enumerate(allow) if "*" in as_list(s.get("Resource"))]
    negations = [str(s.get("Sid", i)) for i, s in enumerate(allow) if "NotAction" in s or "NotResource" in s]
    public = [str(s.get("Sid", i)) for i, s in enumerate(allow) if s.get("Principal") in ("*", {"AWS": "*"})]
    admin_without_mfa = [str(s.get("Sid", i)) for i, s in enumerate(allow) if "*" in as_list(s.get("Action")) and "aws:MultiFactorAuthPresent" not in json.dumps(s.get("Condition") or {})]
    return {
        "settings": {"noWildcardActions": not wild_actions, "noWildcardResources": not wild_resources, "noNegatedGrants": not negations,
                     "noPublicPrincipal": not public, "adminRequiresMfa": not admin_without_mfa},
        "details": {"statements": len(statements), "wildcard_actions": _bounded(wild_actions), "wildcard_resources": _bounded(wild_resources),
                    "negated": _bounded(negations), "public_principal": _bounded(public), "admin_without_mfa": _bounded(admin_without_mfa)},
    }


# F-051 PostgreSQL server configuration ------------------------------------------------------------------------
def postgresql(text: str, _context: dict) -> dict:
    settings: dict[str, str] = {}
    hba: list[list[str]] = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        match = re.match(r"^([a-z_]+)\s*=?\s*'?([^']*)'?$", line)
        if match and not line.split()[0] in ("local", "host", "hostssl", "hostnossl"):
            settings[match.group(1)] = match.group(2).strip().lower()
        elif line.split()[0] in ("local", "host", "hostssl", "hostnossl"):
            hba.append(line.split())
    if not settings and not hba:
        raise ArtifactError("Supply postgresql.conf and pg_hba.conf entries")
    trust = [" ".join(r) for r in hba if r[-1] == "trust" or (len(r) > 1 and "trust" in r[-2:])]
    plaintext = [" ".join(r) for r in hba if r[0] in ("host", "hostnossl")]
    return {
        "settings": {"sslEnabled": settings.get("ssl") == "on", "scramPasswords": settings.get("password_encryption") == "scram-sha-256",
                     "connectionLogging": settings.get("log_connections") == "on" and settings.get("log_disconnections") == "on",
                     "noTrustAuthentication": not trust, "hostConnectionsRequireTls": not plaintext, "notListeningEverywhere": settings.get("listen_addresses", "localhost") not in ("*", "0.0.0.0")},
        "details": {"parameters": _bounded(sorted(settings)), "trust_entries": _bounded(trust), "non_tls_entries": _bounded(plaintext)},
    }


# F-056 inert file triage --------------------------------------------------------------------------------------
MAGIC = {b"MZ": "pe", b"\x7fELF": "elf", b"\xfe\xed\xfa\xce": "macho", b"\xfe\xed\xfa\xcf": "macho", b"\xcf\xfa\xed\xfe": "macho",
         b"\xca\xfe\xba\xbe": "macho-universal", b"PK\x03\x04": "zip", b"%PDF": "pdf", b"\xd0\xcf\x11\xe0": "ole"}
DROPPER = [r"(?i)powershell(\.exe)?\s+[^\n]*-e(nc|ncodedcommand)?\s", r"(?i)FromBase64String", r"(?i)WScript\.Shell", r"(?i)\bcmd(\.exe)?\s+/c\b",
           r"(?i)(curl|wget)\s+[^|\n]+\|\s*(ba)?sh", r"(?i)eval\s*\(\s*(atob|base64_decode|unescape)", r"(?i)Invoke-Expression|\bIEX\b"]


def file_triage(text: str, context: dict) -> dict:
    try:
        data = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ArtifactError("Supply the file as base64") from error
    if not data:
        raise ArtifactError("The file is empty")
    counts = Counter(data)
    entropy = -sum(c / len(data) * math.log2(c / len(data)) for c in counts.values())
    kind = next((name for magic, name in MAGIC.items() if data.startswith(magic)), "text" if all(b in b"\t\n\r" or 32 <= b < 127 for b in data[:512]) else "data")
    printable = re.findall(rb"[\x20-\x7e]{6,}", data)
    strings = b"\n".join(printable).decode("ascii", "ignore")
    digest = hashlib.sha256(data).hexdigest()
    indicators = context.get("indicators") or []
    hash_hits = [i["id"] for i in indicators if i["type"] == "sha256" and i["value"].lower() == digest]
    network_hits = [i["id"] for i in indicators if i["type"] in ("domain", "ip", "url") and i["value"].lower() in strings.lower()]
    droppers = sorted({p for p in DROPPER if re.search(p, strings)})
    return {
        "settings": {"notExecutable": kind not in ("pe", "elf", "macho", "macho-universal"), "noScriptDropper": not droppers,
                     "notPacked": len(data) < 256 or entropy < 7.2, "notKnownMalicious": not hash_hits, "noKnownBadNetworkIndicators": not network_hits},
        "details": {"sha256": digest, "size": len(data), "type": kind, "entropy": round(entropy, 3), "dropper_patterns": len(droppers),
                    "indicator_matches": _bounded(hash_hits + network_hits), "indicators_checked": len(indicators), "executed": False},
    }


ADAPTERS = {"openapi": openapi, "source": source, "sbom": sbom, "certificate": certificate, "kubernetes": kubernetes, "dockerfile": dockerfile,
            "http-headers": http_headers, "firewall": firewall, "terraform": terraform, "iam-policy": iam_policy, "postgresql": postgresql, "file": file_triage}


def derive(kind: str, artifact: str, context: dict) -> dict:
    adapter = ADAPTERS.get(kind)
    if adapter is None:
        raise ArtifactError("No adapter for this artifact type")
    if not artifact or len(artifact) > LIMIT:
        raise ArtifactError(f"Artifacts must be between 1 and {LIMIT} characters")
    result = adapter(artifact, context or {})
    return {"adapter": ADAPTER_VERSION, "kind": kind, **result}
