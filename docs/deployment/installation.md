# Installation and operations

Install Docker Engine with Compose, Make, OpenSSL and Python 3. Host-side development tests also need Node 24 (`.nvmrc`; `make test` stops with a message on older versions), npm, Chromium (or Playwright Chromium), pdftotext and Python cryptography plus venv support. The first make test installs the separate locked Jest, Vitest and pytest toolchains. Run make setup, make start and make status from the repository root. Prisma migrations run as a one-shot service, then the application accepts setup at https://localhost:8743. Trust the generated certificate for local verification. The installation token is printed by make setup-token.

The default Compose project is aegis-node. Network prefixes are allocated under 10.218.78.0/24 as separate /28 networks because the development host's automatic Docker address pools were exhausted. Override AEGIS_SUBNET (three octets) and AEGIS_PORT in .env before creating networks if these conflict. The API, database, runtime, broker, OPA and model endpoints have no published ports. File-provider watching is disabled for static Traefik configuration. Restart Traefik after a static configuration change. OPA loads rules from a versioned build input in `infrastructure/policies/`. Run `make start` after editing a policy. It builds the image, tests the packaged rules, and deploys that same image. A service restart alone keeps the old image.

Use make stop, make restart, make logs, make migrate and make status for lifecycle operations. Refreshing a code build requires make start. For local inference, external account integration and SSO set COMPOSE_PROFILES=local-inference,external-agents,identity and OIDC_ENABLED=true, then rebuild/start. The Keycloak console is under /identity/admin/. Its local bootstrap account is aegis-operator and its generated password is IDP_ADMIN_PASSWORD in .env. Create dedicated identities in the aegis realm. Link issuer subjects in Settings and configure required OTP actions in Keycloak.

Run `npm ci`, `npx prisma generate`, `make test` and `make test-e2e` for host-side verification. The acceptance harness creates and removes its own Compose project, volumes, credentials and a separate copy of the public test model. It needs spare RAM and at least 2 GiB free for the test model and fixtures beyond installed images. It uses port 8744 and subnet prefix 10.218.79 by default. The browser suite writes screenshots and JSON results to docs/testing/. SeaweedFS also reserves 2 GiB on the object-storage volume. Leave enough space above that reserve for evidence writes during installation and tests. The fixed local volume cap is 64 volumes of 16 MiB. Provision and test separate evidence storage before larger assessments. The source software license for redistribution remains an owner decision.

Startup initializes and unseals OpenBao and provisions a restricted provider credential token. Protect the owner-only .local/bao-recovery.json separately from backups. The laboratory uses one unseal share. The provider service token is periodic with a 24-hour period. The API renews it at startup and hourly. Settings → System health shows its remaining lifetime and offers an immediate renewal. Run python3 scripts/vault.py to unseal after restarting the vault or to issue a replacement token if renewal lapsed, for example after a long outage. Setup never prints the root token.

For an installed remote Docker host, forward the loopback ingress over your existing SSH access. Substitute the hostname you administer and open https://localhost:8743 in your local browser.

```sh
ssh -L 8743:127.0.0.1:8743 user@docker-host
```

## Check the installed frontend

Run `make verify-frontend` from the installation directory on the Docker host. Set `AEGIS_PORT` in the shell if the loopback port differs from 8743. The check needs Node 24, the local certificate and access to Docker. It signs in to no account and does not restart services.

The check compares source file digests with the installed web, API, policy and running account connectors. It reads the public workspace and portal HTML with certificate validation, requires both pages to request fresh HTML, and compares each referenced script and stylesheet with the running web container. The [result](../testing/results/served-ui.json) identifies a failing component without printing source text, authentication data or responses.

If a component differs from the checkout, run `make start` when it is safe to refresh the services. A container restart alone reuses its image. If the check passes but an old tab shows **Customer portal**, reload it and check the signed-in role. See [Existing members](#existing-members) if the account needs a role change.

## Monitoring

`GET /api/v1/system/health` is public on the loopback ingress. It returns 200 with each dependency marked `ready`, or 503 with `status: degraded` and the unavailable dependency named. The control plane samples readiness every ten seconds. Each transition is stored and listed under Settings → System health.

`make setup` generates `METRICS_TOKEN`. Prometheus-format metrics are served at `/api/v1/system/metrics` only to a bearer presenting that token. They include dependency readiness, transition counters, HTTP responses by class, installation-wide mission counts by state and process figures, with no tenant identifiers. Enable the optional Prometheus service with the `monitoring` profile. It scrapes over a private network and loads the alert rules in `infrastructure/monitoring/alerts.yml`.

```sh
COMPOSE_PROFILES=monitoring docker compose up -d prometheus
docker compose exec prometheus wget -qO- http://localhost:9090/api/v1/alerts
```

Prometheus is not published on a host port. Connect an Alertmanager or a remote-write target through a private override if alerts must leave the host.

## Administration

Open **Settings → Workspace → Your access** to check the current role and expand the effective permission list. A reload fetches the current workspace or portal HTML. Settings also holds the approval policy (require a separate approver), evidence retention and System health. Members with member.manage can revoke a member's sessions and reset a local member's password through `POST /api/v1/users/sessions/revoke` and `POST /api/v1/users/password`. Resets are refused for your own account, platform administrators, federated identities and accounts that also belong to another organization. Federated identities recover through Keycloak.

## Existing members

On the Docker host a signed-in platform administrator can change a member’s role in the administrator’s current organization. First check the organization ID in **Settings → Workers** and confirm the intended member and current role. The web invitation form does not issue `SUPER_ADMIN`. That role includes installation-wide emergency and administration privileges.

For an existing member use the following command with the appropriate values from [the role matrix](../../apps/api/roles.json). This example grants the agent operator role.

```sh
make member-role ORG="$ORG_ID" MEMBER="$MEMBER_EMAIL" FROM_ROLE=CUSTOMER_VIEWER TO_ROLE=AGENT_OPERATOR
```

The command authenticates the acting administrator through the API using the private, owner-readable login file on the host. The default laboratory path is `.local/operator.json`. To use another administrator, set `AEGIS_ADMIN_FILE` to an owner-only file containing the administrator’s email and password as JSON. Keep that file outside source control. The command refuses a different organization, an incorrect prior role, an unchanged role, self-modification and any caller other than a platform administrator.

The transaction records the transition in **Audit trail**, invalidates the member’s existing sessions and revokes their active API credentials in this organization. The member signs in again with the same account. A customer role opens the portal. Operator roles open the workspace and can access Settings. Provider administrators can also open [agent account controls](https://localhost:8743/#settings/codex). Reverse a change with the same command, using the current role as `FROM_ROLE`. Previously revoked credentials stay invalid.
