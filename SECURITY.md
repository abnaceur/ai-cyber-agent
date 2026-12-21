# Security policy

Report suspected vulnerabilities privately to the operator responsible for the installation. Include the affected version, observed impact, tenant and correlation ID where available. Redact account tokens, passwords, private keys and customer evidence. A public vulnerability-reporting address has not been designated.

Operators can suspend execution in Settings, revoke customer scope in the portal, revoke outbound workers and disconnect Codex. Preserve encrypted backups and audit records before investigating suspicious changes. The shipped configuration binds ingress to localhost and uses a generated certificate. Production deployment requires the controls and verification listed in docs/deployment/production.md.
