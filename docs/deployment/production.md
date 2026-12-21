# Production deployment

This guide takes a verified laboratory installation to a protected production host. The product acceptance gate in features.md must be complete before customer data is processed; review the remaining P0 and P1 entries first.

## Prerequisites

- A dedicated Linux host with Docker Engine and Compose, encrypted storage for Docker volumes, and capacity for the services, evidence growth above the 2 GiB object-store reserve, and optional local models (installation.md).
- A DNS name for the platform and a certificate for it from a publicly trusted or organization-trusted authority.
- An off-host location for backup bundles, and separate custody for the backup key, the OpenBao recovery record (.local/bao-recovery.json) and the audit key.
- A maintained identity provider configuration with enforced multi-factor authentication if SSO is used.
- For Codex or Claude Code: each organization's own account holder, and for hosted Claude Code, acceptance of Anthropic's Commercial Terms (docs/integrations/claude-code.md).

## Configure

1. Run `make setup` to generate the secrets in .env (owner-only). Keep it out of version control.
2. Set the public origin and ingress address in .env:
   ```sh
   PUBLIC_ORIGIN=https://aegis.example.org      # exact origin users open; used for request origin checks and SSO redirects
   AEGIS_PORT=443
   AEGIS_BIND=0.0.0.0                            # or the address of the interface that should accept traffic
   ```
   Leave AEGIS_BIND at 127.0.0.1 and use SSH forwarding or a reverse proxy if the host should not accept direct traffic. Only the ingress publishes a port. The API, database, runtime, broker, policy and model services stay on internal networks.
3. Replace .local/tls.crt and .local/tls.key with the certificate chain and key for that name (key mode 0600). Restart traefik after each renewal.
4. Choose COMPOSE_PROFILES (local-inference, external-agents, identity, monitoring) and set OIDC_ENABLED=true when the identity profile is used. Re-run `python3 scripts/identity-config.py` after changing PUBLIC_ORIGIN so the SSO redirect matches.
5. Restrict inbound traffic at the host firewall to the ingress port and your administrative access.

## Deploy and verify

```sh
make start            # builds, migrates, initializes and unseals OpenBao, starts the services
make status
make setup-token      # one-time installation token for the first organization administrator
```

Open PUBLIC_ORIGIN, complete setup, then check Settings → System health: every dependency reports ready and the provider vault token shows its remaining lifetime. Before onboarding customers, run the acceptance suite on a separate staging host with the same release (`bash scripts/acceptance.sh`). It uses its own disposable project and never touches the production volumes.

## Operate

- **Monitoring:** enable the monitoring profile. Prometheus scrapes the control plane with METRICS_TOKEN and loads the dependency alert rules (installation.md → Monitoring).
- **Secrets:** the provider vault token is periodic and renewed hourly. Rotate CONNECTOR_TOKEN, METRICS_TOKEN and the backup key on a schedule, and restart the affected services. Do not rotate AUDIT_KEY without an audit checkpoint and a key-recovery procedure.
- **Audit anchoring:** download a tenant audit checkpoint from Audit trail regularly and store it outside the host.
- **Backups:** schedule `make backup` and `make backup-installation`, copy the bundles off-host, and rehearse recovery (backup.md → Full installation recovery).
- **Upgrades:** take an installation bundle, then pull the new release and run `make start`. Migrations run forward only. To roll back, recover the bundle onto a host running the previous release.
- **Incidents:** the emergency stop in Settings suspends all execution for an organization or the installation. It survives restarts until an authorized recovery.

## Known limits

The platform has no automated failover between hosts, so recovery is the procedure in backup.md. External identity provider data follows that provider's own backup. Agent account sign-ins are not backed up, by design: organizations sign in again after recovery.
