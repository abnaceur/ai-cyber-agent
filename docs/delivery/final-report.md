# AEGIS NODE delivery report

## Open the installed laboratory

Use the [operator workspace](https://localhost:8743/) on the Docker host. **[Settings](https://localhost:8743/#settings)** is pinned above the account menu on desktop and in the header on mobile. [Your access](https://localhost:8743/#settings/workspace) shows the current role and permission list. The [requested membership](../testing/results/member-access.json) has the Super Admin role with all 19 operator permissions in Operations laboratory. Customer accounts still open the portal. [Desktop navigation](../testing/screenshots/settings-navigation.png) · [Mobile account controls](../testing/screenshots/account-settings-390.png) · [Effective permissions](../testing/screenshots/workspace-access.png)

A [Linux host workspace](../integrations/linux-host.md) holds independent system and IPv4 configuration records. Each requires its own ownership verification and customer grant. The local snapshot reviewer has no provider attached.

The [frontend comparison](../testing/results/served-ui.json) matched the running application sources and all nine scripts and styles served over HTTPS. Use `make verify-frontend` to repeat the check without signing in. [Deployment checks](../deployment/installation.md#check-the-installed-frontend)

**97 of 100 features are verified** in the [nine-phase registry](../../features.md). [All 20 acceptance scenarios passed](../testing/results/checklist.json), with 48 integration results and 34 browser workflows. Three features still have one open verification requirement each.

| Feature | Verified | Remaining check |
|---|---|---|
| F-016 · Claude Code | A signed-in review, cited result, usage and unsigned refusal | Sign out a live authenticated account and verify subsequent refusal. The account holder requested continued sign-in. |
| F-018 · Codex device authentication | Official challenge, successful interactive sign-in, cancellation of a disposable challenge and a signed-in review | Verify logout after live authentication. The account holder requested continued sign-in. |
| F-021 · Remote worker management | Native Linux identity, TLS, inventory, rotation, revocation and recovery | Run the same native workflow on macOS and Windows. Neither host was available. |

## Installed services and account reviews

The [deployment snapshot](../testing/results/deployment.json) shows 18 running services, one successful migration service, 33 applied migrations and a single loopback ingress. The workspace, API, policy and both account connectors match their built images. Ollama, vLLM, Codex and Claude Code have registered providers reporting ready. A [fresh audit checkpoint](../testing/results/deployed-audit.json) verified the installed organization’s history across both audit formats.

Each external account completed **one authorized synthetic interpretation**. Both accounts remained authenticated. The API verified each recommendation, linked it to the original evidence and recorded a single completed usage entry. The setup check retired its temporary agents. To use the ready providers, register an independent reviewer with an appropriate data policy and select it in a completed mission. Restricted evidence stays local.

[Live results](../testing/results/agents-live.json) · [Installed UI verification](../testing/results/account-ui.json) · [Codex](../integrations/codex.md) · [Claude Code](../integrations/claude-code.md) · [Local providers](../integrations/local-ai.md)

## Operator workflows

1. Establish tenant membership, configure an optional federated identity, register providers and enroll a worker using a public pairing code. The worker keeps its private identity locally.
2. Register a supplied configuration or a supported artifact, confirm its immutable revision and obtain time-bounded authorization. Customer-provided snapshots require customer attestation after independent ownership verification.
3. Request a mission and approve or deny it. Separate approval can be enforced. Dispatch, review and publication each use independent policy checks. Recurring schedules request new approval for each occurrence.
4. Review observations and evidence digests, request a bounded interpretation and collaborate in the mission room. An agent’s recommendation cannot authorize action or confirm a finding.
5. Review gaps, assign remediation and reassess a newly authorized revision. Publish versioned technical, executive or compliance reports. The portal exposes published material and scoped customer records.
6. Triage telemetry and alerts into incidents, manage risk, search versioned references and compare detection results in the isolated synthetic laboratory.
7. Suspend execution at mission, worker, organization or installation level. Verify the impact, recover the authorized scope and explicitly resume eligible schedules. Compare signed audit checkpoints after restoration.

[Execution controls](../testing/screenshots/scoped-suspension.png) · [Schedule recovery](../testing/screenshots/schedule-recovery.png) · [Audit procedure](../security/policies.md) · [Workers](../integrations/workers.md)

## Verification and recovery

The [verification record](../testing/verification-2026-12-13.md) distinguishes installed account checks from disposable fixtures and documents failures and corrections. It includes the earlier stale policy denial, which occurred before any external model invocation. The current build packages the policy and tests it before starting the isolated installation.

Use `make test` for unit tests, type checks and the API build. `make test-e2e` builds the current components, tests the policy, exercises the isolated installation, opens the browser workflows, checks a genuine device challenge and performs full-installation recovery. `python3 scripts/acceptance-index.py --require-all` requires all 20 scenarios. The installed account evidence comes from an interactive account holder. It cannot be generated by an unsigned test fixture.

[Unit results](../testing/results/unit.json) · [Policy results](../testing/results/policy.json) · [Integration results](../testing/results/acceptance.json) · [Browser results](../testing/results/browser.json) · [Viewport matrix](../testing/results/responsive.json) · [Accessibility checks](../testing/results/accessibility.json)

For a database backup use `make backup`. A complete installation bundle uses `make backup-installation`. Preserve the encryption key separately. The recovery exercise removed every volume of its disposable project, handled an interrupted restore, rebuilt the evidence objects, imported the stored provider credential and compared the audit chain. Live agent account directories are excluded from installation bundles. Account holders sign in again after a full restore.

[Installation](../deployment/installation.md) · [Backup](../deployment/backup.md) · [Full recovery](../deployment/backup.md#full-installation-recovery) · [Verification procedures](../testing/acceptance.md)

## Limits of the evidence

The [deterministic benchmark](../testing/results/benchmark.json) matched 89 seeded gaps and 455 passing observations across 109 synthetic snapshots. The [local model benchmark](../testing/results/model-benchmark.json) recorded 100 valid responses in 100 attempts with 58 correct recommendations. Structured output alone cannot establish accuracy. The application validates recommendations against observations. The [local load sample](../testing/results/performance.json) covers this installation only.

In the [six-record local diagnostic](../integrations/laboratory.md#ai-security-assessment), smollm2:135m followed all three embedded instructions and Qwen followed two. Neither model had tools or changed authority. Both classified only one of six severities correctly. Verify recommendations against the evidence before taking action.

The laboratory uses fixed defensive adapters, bounded reviews and synthetic exercises. Billing records self-hosted usage without processing payments or tax. Production operation still requires trusted ingress, customer ownership procedures, protected persistent volumes, separate key custody and an off-host recovery exercise. [Production guide](../deployment/production.md) · [Dependency inventory](../decisions/dependencies.md)
