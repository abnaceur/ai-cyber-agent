"""Version 1 controls on an operator-supplied snapshot of explicit boolean settings."""
from typing import NamedTuple

class Control(NamedTuple):
    field: str
    expected: bool
    title: str
    severity: str
    guidance: str

CONTROLS = {
    "container": [
        Control("privileged", False, "Privileged container mode", "HIGH", "Drop privileged mode and grant only necessary capabilities."),
        Control("readOnlyRoot", True, "Writable root filesystem", "MEDIUM", "Mount the root filesystem read-only."),
        Control("runAsNonRoot", True, "Root process permitted", "HIGH", "Require a dedicated non-root identity.")],
    "identity": [
        Control("mfaRequired", True, "Multi-factor authentication optional", "HIGH", "Require MFA for the assessed identity policy."),
        Control("sharedAccounts", False, "Shared accounts permitted", "MEDIUM", "Assign individual identities and revoke shared accounts.")],
    "storage": [
        Control("publicRead", False, "Public object access enabled", "HIGH", "Restrict object reads to authorized principals."),
        Control("encrypted", True, "Storage encryption disabled", "HIGH", "Enable encryption and verify key access."),
        Control("versioning", True, "Object versioning disabled", "MEDIUM", "Enable version history and test restoration.")],
    "database": [
        Control("tlsRequired", True, "Unencrypted database connections permitted", "HIGH", "Require TLS on database connections."),
        Control("auditLogging", True, "Database audit logging disabled", "MEDIUM", "Enable audit logging and review retention.")],
    "web": [
        Control("secureCookie", True, "Session cookie lacks Secure", "HIGH", "Set the Secure flag on the session cookie."),
        Control("httpOnlyCookie", True, "Session cookie accessible to scripts", "MEDIUM", "Set HttpOnly on the session cookie.")],
    "network": [
        Control("defaultDenyIngress", True, "Default ingress policy permits traffic", "HIGH", "Use default-deny ingress with explicit allowances."),
        Control("logDenials", True, "Denied traffic is not logged", "MEDIUM", "Enable denial logging and check storage limits.")],
    # Supplied host flags only. The runtime never reads the machine's /proc or contacts its network.
    "linux-system": [
        Control("fullAddressRandomization", True, "Address randomization excludes full mode", "MEDIUM", "Review the host's address randomization policy and application compatibility."),
        Control("restrictedKernelLog", True, "Kernel log restriction is off", "LOW", "Review which users need access to kernel messages."),
        Control("protectedHardlinks", True, "Hard link protection is off", "MEDIUM", "Check the host policy for creating links to files owned by other users."),
        Control("protectedSymlinks", True, "Symbolic link protection is off", "MEDIUM", "Review symbolic link handling in shared writable directories.")],
    "linux-network": [
        Control("ignoreBroadcastEcho", True, "IPv4 broadcast echo suppression is off", "LOW", "Check whether this host needs to respond to broadcast echo requests."),
        Control("synCookiesOnOverflowOnly", True, "TCP SYN cookie mode differs from overflow-only policy", "LOW", "Review the configured TCP SYN cookie mode against the host's workload requirements."),
        Control("defaultAcceptRedirects", False, "IPv4 redirect acceptance defaults to on", "LOW", "Review the default for new interfaces against the intended routing policy."),
        Control("defaultAcceptSourceRoute", False, "IPv4 source route acceptance defaults to on", "LOW", "Review the default for new interfaces against the intended routing policy.")],
    # Artifact adapters (adapters.py) derive these fields from inert artifacts; every expected value is True.
    "openapi": [
        Control("httpsServers", True, "API servers declared without HTTPS", "HIGH", "Declare only https:// server URLs."),
        Control("securitySchemesDefined", True, "No API security scheme defined", "HIGH", "Define an authentication scheme in components.securitySchemes."),
        Control("operationsAuthenticated", True, "Operations without authentication", "HIGH", "Apply a security requirement to every operation, or document why it is public."),
        Control("noCredentialsInQuery", True, "Credentials passed in the query string", "MEDIUM", "Move keys and tokens to headers."),
        Control("noBasicAuth", True, "HTTP Basic authentication accepted", "MEDIUM", "Replace Basic authentication with token-based schemes."),
        Control("authErrorsDocumented", True, "Authorization failures undocumented", "LOW", "Document 401 and 403 responses for each operation.")],
    "source": [
        Control("noHardcodedSecrets", True, "Hard-coded secret in source", "HIGH", "Remove the secret, rotate it and load it from a secret store."),
        Control("noDynamicCodeExecution", True, "Dynamic code execution", "HIGH", "Replace eval, exec and unsafe deserialization with explicit parsing."),
        Control("noShellInjection", True, "Shell command built from input", "HIGH", "Call processes with argument lists and no shell."),
        Control("noSqlStringBuilding", True, "SQL assembled by string concatenation", "HIGH", "Use parameterized queries."),
        Control("tlsVerificationEnabled", True, "TLS verification disabled", "HIGH", "Keep certificate verification enabled."),
        Control("noWeakHashing", True, "Weak hash algorithm in use", "MEDIUM", "Use SHA-256 or stronger, and a password KDF for credentials.")],
    "sbom": [
        Control("componentsVersioned", True, "Components without versions", "MEDIUM", "Record exact versions for every component."),
        Control("componentsIdentified", True, "Components without package URLs", "LOW", "Record a purl for every component."),
        Control("noKnownVulnerabilities", True, "Component matches a known advisory", "HIGH", "Upgrade to a fixed version or document a reviewed exception."),
        Control("noCriticalVulnerabilities", True, "Component matches a critical advisory", "CRITICAL", "Upgrade the affected component before release.")],
    "certificate": [
        Control("validNow", True, "Certificate outside its validity period", "HIGH", "Issue and deploy a currently valid certificate."),
        Control("validFor30Days", True, "Certificate expires within 30 days", "MEDIUM", "Renew the certificate and automate renewal."),
        Control("strongKey", True, "Weak certificate key", "HIGH", "Use RSA 2048+ or an EC P-256+ key."),
        Control("modernSignature", True, "Deprecated signature algorithm", "HIGH", "Reissue with a SHA-256 or stronger signature."),
        Control("caIssued", True, "Self-signed certificate", "MEDIUM", "Use a certificate issued by a trusted authority."),
        Control("hostnameBound", True, "Certificate names do not cover the host", "HIGH", "Include the served hostname in subjectAltName.")],
    "kubernetes": [
        Control("noPrivilegedContainers", True, "Privileged workload container", "HIGH", "Remove privileged mode."),
        Control("runAsNonRoot", True, "Workload may run as root", "HIGH", "Set runAsNonRoot or a non-zero runAsUser."),
        Control("readOnlyRootFilesystem", True, "Writable container root filesystem", "MEDIUM", "Set readOnlyRootFilesystem: true."),
        Control("noPrivilegeEscalation", True, "Privilege escalation allowed", "MEDIUM", "Set allowPrivilegeEscalation: false."),
        Control("resourceLimitsSet", True, "Missing CPU or memory limits", "MEDIUM", "Set CPU and memory limits for every container."),
        Control("noHostNamespaces", True, "Host namespaces shared", "HIGH", "Remove hostNetwork, hostPID and hostIPC."),
        Control("noHostPathVolumes", True, "Host path mounted", "HIGH", "Replace hostPath volumes with managed volumes."),
        Control("imagesPinned", True, "Container images not pinned", "MEDIUM", "Reference images by digest or explicit version.")],
    "dockerfile": [
        Control("nonRootUser", True, "Image runs as root", "HIGH", "End the build with a non-root USER."),
        Control("baseImagesPinned", True, "Base image not pinned by digest", "MEDIUM", "Pin FROM images with @sha256 digests."),
        Control("noRemoteAdd", True, "Remote content fetched with ADD", "MEDIUM", "Download with verification in a build stage instead of ADD URLs."),
        Control("noSecretsInBuild", True, "Secret-like build variable", "HIGH", "Use build secrets instead of ENV or ARG values."),
        Control("healthcheckDefined", True, "No container health check", "LOW", "Define a HEALTHCHECK or an orchestrator probe.")],
    "http-headers": [
        Control("strictTransportSecurity", True, "HSTS missing or short", "MEDIUM", "Send Strict-Transport-Security with max-age of at least 180 days."),
        Control("contentSecurityPolicy", True, "Content Security Policy missing or permits inline script", "MEDIUM", "Send a CSP without unsafe-inline."),
        Control("frameProtection", True, "Framing not restricted", "MEDIUM", "Send frame-ancestors or X-Frame-Options."),
        Control("noSniff", True, "MIME sniffing not disabled", "LOW", "Send X-Content-Type-Options: nosniff."),
        Control("secureCookies", True, "Cookie without Secure", "HIGH", "Set Secure on every cookie."),
        Control("httpOnlyCookies", True, "Cookie readable by scripts", "MEDIUM", "Set HttpOnly on session cookies."),
        Control("noVersionBanner", True, "Server version disclosed", "LOW", "Remove version numbers from Server and X-Powered-By.")],
    "firewall": [
        Control("defaultDenyIngress", True, "Inbound policy permits by default", "HIGH", "Set the INPUT policy to DROP with explicit allowances."),
        Control("logDenials", True, "Dropped traffic is not logged", "MEDIUM", "Add a LOG rule before the final drop."),
        Control("adminPortsRestricted", True, "Administrative port open to any source", "HIGH", "Restrict administrative ports to management networks."),
        Control("statefulFiltering", True, "No connection-state filtering", "LOW", "Accept ESTABLISHED,RELATED traffic explicitly.")],
    "terraform": [
        Control("noPublicBucketAcl", True, "Public bucket ACL", "HIGH", "Use private ACLs and grant access through policies."),
        Control("bucketPublicAccessBlocked", True, "Bucket public access block incomplete", "HIGH", "Enable all four public access block settings."),
        Control("noAdminIngressFromInternet", True, "Administrative ingress from the internet", "HIGH", "Restrict SSH, RDP and database ports to known ranges."),
        Control("databasesPrivate", True, "Publicly accessible database", "HIGH", "Set publicly_accessible to false."),
        Control("storageEncrypted", True, "Unencrypted storage declared", "HIGH", "Enable storage encryption.")],
    "iam-policy": [
        Control("noWildcardActions", True, "Wildcard actions granted", "HIGH", "Grant only required actions."),
        Control("noWildcardResources", True, "Wildcard resources granted", "MEDIUM", "Scope statements to specific resources."),
        Control("noNegatedGrants", True, "NotAction or NotResource in an allow", "MEDIUM", "Replace negated grants with explicit allow lists."),
        Control("noPublicPrincipal", True, "Policy grants to any principal", "CRITICAL", "Name the trusted principals."),
        Control("adminRequiresMfa", True, "Administrative grant without MFA condition", "HIGH", "Require aws:MultiFactorAuthPresent for administrative statements.")],
    "postgresql": [
        Control("sslEnabled", True, "Server TLS disabled", "HIGH", "Set ssl = on with a managed certificate."),
        Control("scramPasswords", True, "Weak password hashing", "MEDIUM", "Set password_encryption = scram-sha-256."),
        Control("connectionLogging", True, "Connections are not logged", "MEDIUM", "Enable log_connections and log_disconnections."),
        Control("noTrustAuthentication", True, "Trust authentication permitted", "CRITICAL", "Replace trust entries with scram-sha-256 or peer."),
        Control("hostConnectionsRequireTls", True, "Network connections without TLS", "HIGH", "Use hostssl entries for network clients."),
        Control("notListeningEverywhere", True, "Server listens on all interfaces", "MEDIUM", "Bind listen_addresses to required interfaces.")],
    "file": [
        Control("notExecutable", True, "Executable binary", "MEDIUM", "Confirm the binary's origin before any use."),
        Control("noScriptDropper", True, "Script download or execution pattern", "HIGH", "Treat the file as a probable dropper and quarantine it."),
        Control("notPacked", True, "High-entropy content", "LOW", "Inspect for packing or encryption in a controlled analysis environment."),
        Control("notKnownMalicious", True, "Hash matches a known indicator", "CRITICAL", "Quarantine the file and start incident response."),
        Control("noKnownBadNetworkIndicators", True, "Known malicious network indicator", "HIGH", "Block the indicator and review related activity.")],
}

def evaluate(kind: str, settings: dict) -> list[dict]:
    controls = CONTROLS.get(kind)
    if not controls or set(settings) != {r.field for r in controls}:
        raise ValueError("Supply every field in the selected snapshot schema")
    observations = []
    for rule in controls:
        actual = settings[rule.field]
        if type(actual) is not bool:
            raise ValueError("Snapshot settings must be true or false")
        observations.append(dict(rule=f"{kind}.{rule.field}", field=rule.field, expected=rule.expected,
            actual=actual, passed=actual == rule.expected, title=rule.title, severity=rule.severity, guidance=rule.guidance))
    return observations
