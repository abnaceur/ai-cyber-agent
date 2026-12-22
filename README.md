# Aegis Node

A self-hosted workspace for reviewing approved configuration snapshots. A reviewer can trace a decision from a specific file revision to the evidence behind it and the person who signed it off.

<p align="center">
  <img src="docs/portfolio/aegis.webp" width="552" alt="A padlock on a blue shield standing inside concentric light rings.">
</p>

[Install locally](#fresh-installation) · [Try the laboratory](#open-the-installed-laboratory) · [Review workflow](#assessment-workflow) · [Security model](docs/security/threat-model.md)

## Follow one review

| Stage | What the team can check |
| --- | --- |
| Authorization | The customer approved a specific snapshot and a period of access. |
| Review | Findings point back to evidence in the supplied snapshot. |
| Decision | An operator can inspect the finding, assign follow-up and record the outcome. |

The laboratory includes training data so you can explore the review process without connecting a live environment. Start with Docker Compose and Make on a local development host. Use the [installation guide](docs/deployment/installation.md) to check requirements and the [delivery report](docs/delivery/final-report.md) for remaining verification work.

## Open the installed laboratory

Open **https://localhost:8743** on the host. The generated localhost certificate is in `.local/tls.crt`. This installation has an **Operations laboratory** tenant populated by actual assessments of synthetic fixtures. Use your existing operator account. The generated laboratory administrator file is private to the host owner.

### Find Settings

Open [Settings](https://localhost:8743/#settings) from the bottom of the desktop sidebar or the sliders button in the mobile header. Press Ctrl+K or ⌘K and search for **Codex account** or **Claude Code account**. Members with `provider.manage` see both accounts at the top of Settings. Check your role and permission list under [Workspace → Your access](https://localhost:8743/#settings/workspace).

The **Customer portal** displays the signed-in role. **Switch to operator sign-in** ends that portal session and opens the operator login. A recently promoted member uses their existing credentials again. Opening a URL never grants a role. [Host administration](docs/deployment/installation.md#existing-members) · [Desktop navigation](docs/testing/screenshots/settings-navigation.png) · [Mobile](docs/testing/screenshots/account-settings-390.png) · [Permissions](docs/testing/screenshots/workspace-access.png)

On the Docker host, `make verify-frontend` checks the files served by both entry points against the running deployment and the checkout. [How to verify a build](docs/deployment/installation.md#check-the-installed-frontend)

## Fresh installation

```sh
make setup
make start
make setup-token
```

Open the URL, enter the installation token, and choose the organization, email address and password. Docker Compose builds the web application, API, runtime, policy service and event relay, initializes PostgreSQL, applies migrations and starts the ingress. Application state stays in named volumes.

For the local model, Keycloak and isolated Codex and Claude Code account connectors, set `COMPOSE_PROFILES=local-inference,identity,external-agents` and `OIDC_ENABLED=true` in `.env` before starting. Use the local AI guide to install a model after checking hardware and storage.

On an **unclaimed installation**, `make demo` initializes an isolated laboratory organization with generated operator credentials and known training snapshots. It requires Node.js and the running stack. For interactive provisioning, use the first-run UI instead.

## Assessment workflow

For a Linux machine, see [Linux host configuration snapshots](docs/integrations/linux-host.md). The system and network records have independent authorization and stay local to the installation.

1. Register an identity in **Agent fleet** and a supplied configuration in **Assets**.
2. Authorize the snapshot digest and expiry. A customer administrator grants customer scope using the portal. The shipped public training settings can be authorized locally.
3. Create a mission, select its grant and agent, then approve execution. OPA checks dispatch, runtime access and evidence publication.
4. Inspect the source bytes, SHA-256 and observations in **Evidence**. Review findings, submit a corrected revision, obtain a fresh grant and reassess.
5. Generate a technical, executive or internal compliance report from a completed mission. Review observed gaps, create a new report version and publish to customer viewers.
6. To request a second interpretation, configure an independent reviewer and use **Independent AI review** in the mission room. Local models are the default. A separately authorized cloud reviewer can use a signed-in [Codex](docs/integrations/codex.md) or [Claude Code](docs/integrations/claude-code.md) account for control identifiers and outcomes on eligible evidence.

In **Agent fleet**, open an agent to record, search, revise, review or remove memory. Working and mission entries bind to an assigned mission. Long-term lessons require evidence. Professional entries come from the public lesson catalog.

In [Laboratory](https://localhost:8743/#laboratory), use **AI security assessment** to compare enabled local models on six synthetic alerts. The [measured results](docs/integrations/laboratory.md#ai-security-assessment) show why recommendations need independent evidence review.

In **Settings → Execution control**, choose a worker, mission, organization or installation and inspect the resulting impact in the history. To restart recurring reviews after suspension, open the disabled schedule, choose a new UTC start time and select **Resume schedule**.

## Project records

- [Feature registry](features.md)
- [Deployment and operations](docs/deployment/installation.md)
- [Security model](docs/security/threat-model.md)
- [Acceptance evidence](docs/testing/acceptance.md)
- [Delivery report and remaining work](docs/delivery/final-report.md)

The registry tracks all 100 features in nine phases. The [20-scenario checklist](docs/testing/results/checklist.json) is separate from native platform and live account logout verification.

Workers now generate their credential locally. Approve the public pairing code in **Settings → External review workers**, then connect the worker with the ID displayed there. [Enrollment and rotation](docs/integrations/workers.md)

Use **Audit trail → Save checkpoint** to retain a signed copy of the tenant’s audit head outside the installation. After recovery, **Compare saved checkpoint** verifies the recorded history and subsequent appends. [Audit verification](docs/security/policies.md)
