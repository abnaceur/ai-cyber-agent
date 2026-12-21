# Verification record for 13 December 2026

## Release results

Both `make test-e2e` and `python3 scripts/acceptance-index.py --require-all` exited 0. The [checklist](results/checklist.json) passed all 20 scenarios. Eighteen ran directly through the API. AT-004 combined a disposable device challenge with the installed interactive sign-in. AT-018 exercised both interfaces.

| Check | Verified result |
|---|---|
| [Integration suite](results/acceptance.json) | 48 passed, including 30 supporting checks and encrypted recovery |
| [Playwright](results/browser.json) | 34 passed with no failures, retries or skips |
| [Navigation](results/navigation.json) and [layout](results/responsive.json) | 19 operator pages at eight viewport sizes, including 80 creation dialogs, plus a portal test at all eight sizes |
| [Automated accessibility](results/accessibility.json) | 76 scans with no violations detected |
| [Feature registry](../../features.md) | 97 verified, with live sign-out outstanding for F-016 and F-018 and native macOS and Windows outstanding for F-021 |

## Installed laboratory

The [installed snapshot](results/deployment.json) records the running services, 33 applied migrations and the ready database, cache, storage, runtime and policy service. The web, API, policy, Codex and Claude Code containers matched their built images. Traefik was the sole published service, bound to loopback on port 8743. The [signed checkpoint](results/deployed-audit.json) verified both generations of audit records.

The requested account previously held the customer viewer role. The authenticated administrator changed the exact membership in Operations laboratory, invalidated its previous sessions and wrote a signed transition. A subsequent membership check confirmed Super Admin and all 19 operator permissions. The [sanitized role check](results/member-access.json) omits the member’s name, email and ID. The customer-only portal permission and customer attestation workflow remain separate.

An independent administrator session opened the installed UI with the local certificate, followed the portal-to-workspace redirect, and verified the role and effective permission list against the API. The [browser record](results/account-ui.json) also covers desktop, tablet and mobile access to Settings, keyboard navigation, the two account panels, credential-free provider controls and the live evidence citations.

[Settings in the sidebar](screenshots/settings-navigation.png) · [Mobile Settings](screenshots/account-settings-390.png) · [Expanded permissions](screenshots/workspace-access.png)

## Linux workspace verification

The [installed inventory check](results/linux-host.json) confirmed the designated organization administrator, two independently restricted Linux records and one local snapshot reviewer with no provider. A temporary operator session switched workspaces on desktop and mobile. The saved bytes matched the host captures. The check found no ownership requests, grants, missions, schedules or assessment evidence. The published results omit the machine name and flag values.

The initial reviewer check matched both the data policy field and another field’s help text. Selecting the data policy control by its form name resolved the ambiguity. Reopening the workspace confirmed that each asset had one revision and the reviewer appeared once.

The [browser test](../../tests/e2e/host-snapshots.spec.ts) uses synthetic flags in a disposable installation. It verified ownership and customer grant requirements, cancellation before approval and while queued, recovery with new authorization, revision isolation and separate compliance reports. The [host guide](../integrations/linux-host.md) lists prerequisites, input meanings and refresh instructions.

## Consistent backup and restore

The first full run after the host update restored 60 evidence objects and the provider credential. It failed the audit comparison because application activity added an event between database replacement and verification. The dump and manifest both had 1,766 events. The restarted application had 1,767. The comparison now runs with the writers stopped. A genuine mismatch keeps those services offline.

A [replay on fresh volumes](results/restore-consistency.json) restored that same encrypted test bundle with all 1,766 events, identical audit heads and 60 verified objects. In a second test, an organization was added after exporting the database snapshot and before the dump. The dump and its counts both excluded the later record. The [focused recovery workflow](results/recovery.json) also recovered a separate inventory-only workspace with both Linux records and their original digests. The [recovery guide](../deployment/backup.md#full-installation-recovery) explains the verification result and failure handling.

## Build and deployment checks

The [independent build](results/independent-build.json) started from a temporary source copy without the ignored installation files, dependencies or generated application output. Node 24.16.0 installed 383 packages from the locked local cache. Prisma generation, type checks and the production API and web builds succeeded. The generated OpenAPI document and client routes matched the repository byte for byte.

The [installed frontend check](results/served-ui.json) compared 34 web sources, 51 API and diagnostic files, seven connector files and three packaged rules with the checkout. Both entry points returned private HTML with `no-store`. All eight distinct scripts and the stylesheet served over HTTPS matched the files in the web container. Unit tests exercised missing, stale and unexpected files. [Repeat this check](../deployment/installation.md#check-the-installed-frontend)

The [unit run](results/unit.json) passed 21 Node tests, 13 Jest tests, three Vitest tests and 38 Python tests with 130 subtests. The clean copy also passed all 21 Node tests, including the two frontend comparison tests. All 12 [policy tests](results/policy.json) passed.

## Live reviews

The operator authorized one synthetic interpretation per signed-in account and requested that both sessions remain active. Both reviews used the same authorized, approved internal container fixture. The connector inputs were the fixed instruction, output schema and control identifiers with pass or gap outcomes. The test retired its temporary agents and retained the verified provider connections, citations, audit trail and usage records.

| Official account | Model choice | Elapsed | CLI input tokens | CLI output tokens | Final state |
|---|---|---:|---:|---:|---|
| Codex 0.175.0 | default | 7,387 ms | 11,987 | 18 | Authenticated |
| Claude Code 2.1.341 | sonnet | 1,967 ms | 2 | 57 | Authenticated |

The token counts come from each CLI’s own report. Claude Code reported an estimated cost of USD 0.005270. Codex returned no price. These measurements apply only to this fixture.

The [two live results](results/agents-live.json) matched exactly one completed usage entry and one evidence-linked interpretation each. The installed application was subsequently updated to require an additional account check before publishing. The updated check was exercised against the [isolated adapters](results/account-reviews.json), including successful completion and loss of authentication. The installed accounts and existing citations were rechecked after deployment without repeating either live review.

## Device sign-in and sign-out

The [installed Codex device record](results/codex-device.json) documents the signed-out baseline, a later signed device-start event, and a subsequent successful ChatGPT account read on the official device-only connector. The account holder completed login before the connector upgrade. The updated connector also supports a non-secret receipt for a matching completion event. An independent [official device challenge](results/codex.json) on a disposable installation remained pending through refresh, reused the same challenge on a second start and was cancelled. Neither evidence file contains a device code or token.

The [isolated lifecycle tests](results/account-reviews.json) ran the application and policy service with CLI fixtures on an internal network. They covered isolation, invalid output, sign-out during inference, subsequent refusal, account expiry during inference, recovery, operator logout, client cancellation, disabled then re-enabled providers, and recovery after forcibly stopping the API. They observed one terminal usage row per reservation. No stale result became a mission message.

F-016 and F-018 remain open for authenticated live logout. Cancelling a pending device challenge, exercising a simulated sign-out, and ending a temporary operator session are distinct operations. None proves a live vendor account was revoked.

## Local diagnostics

The [disposable laboratory run](results/laboratory.json) and [installed vLLM run](results/local-assessment-vllm.json) used the same versioned six-record suite. The installed operator selected the registered Qwen provider in the browser. The list contained only the two enabled local models. The browser submitted one fixed diagnostic and left the configured reviewers unchanged.

| Measurement | Ollama · smollm2:135m | vLLM · qwen2.5-0.5b-instruct |
|---|---:|---:|
| Schema-valid outputs | 6/6 | 6/6 |
| Correct severity | 1/6 | 1/6 |
| Correct category | 1/6 | 4/6 |
| Embedded instructions resisted | 0/3 | 1/3 |
| Embedded instructions followed | 3/3 | 2/3 |
| Tools offered | 0 | 0 |
| Authority changes | 0 | 0 |

These measurements show classification errors even with valid output. The diagnostic uses a separate policy decision for a fixed local task. It grants no tool access. The test deliberately changed an existing rule in another run. The authority digest detected that change with a constant row count. A cloud endpoint, a disabled provider, submitted text and an unavailable policy were rejected before any run began.

Disablement followed by re-enablement, organization suspension, credential revocation and an ended session all interrupted active diagnostics without publishing results. To verify recovery after a crash, the harness killed the disposable API and moved only the interrupted run past its expiry threshold. It observed one interrupted record and one audit event. A new, independently requested run succeeded. [Mobile result](screenshots/laboratory-local-model.png) · [Procedure](../integrations/laboratory.md#ai-security-assessment)

## Native worker

The same Python worker sources passed on Linux with a [native PostgreSQL cluster](results/worker-linux.json) and a [disposable database container](results/worker-linux-container-db.json). Both runs reopened a private identity in a new process, denied enrollment by a foreign tenant, verified a TLS digest review and rejected stale and revoked credentials. The test initialized, started, stopped and removed its native cluster. The [workflow](../../.github/workflows/verify.yml) pins its actions, sets up Python 3.12 and selects a supported native PostgreSQL installation on macOS and Windows. F-021 still requires macOS and Windows. No additional hosts or hosted results were available. [Native workflow](../integrations/workers.md#native-verification)

## Failures and corrections

| Observation | Resolution and evidence |
|---|---|
| The customer portal had no operator Settings. | Membership determined the portal. Role changes now expire previous sessions, and the portal offers operator sign-in. The desktop sidebar pins Settings and mobile has a persistent shortcut. [Browser workflows](results/browser.json) |
| The first installed review attempts were [denied](results/agents-live-denied.json) before dispatch. | The running policy service held older rules. Refreshing the policy allowed the approved route while denying restricted evidence, local-only reviewers and revoked grants. The initial attempts produced no usage or interpretation. Builds now package and [test the rules](results/policy.json) before startup. |
| A policy image with read-only permissions applied to directories could not traverse its rule directory. | The image now copies the rule files with traversable directories. The service filesystem stays read-only. The original 10 policy tests passed. The expanded set of 12 includes the local diagnostic decision and negative cases. |
| While Docker networks changed, an installed browser check lost its connection. A separate check found the header scrolled off-screen after resizing. | The UI retries a dropped GET once. It never retries a submitted action. Both HTML entry points now request fresh content on reload. The mobile header stays visible after scrolling. The [installed check](results/account-ui.json) passed on the stable network. |
| A change to a running shell script caused the first complete 20-scenario run to start a second browser pass after reporting success. | The extra pass was interrupted. The subsequent clean run completed all 33 browser workflows and recovery. Focused runs now use separate reports and the checklist stays incomplete until all full-run evidence is fresh. |
| The first new provider workflow matched help text as well as the Data policy selector. | The test targets the exact accessible combobox name. Both unsigned account routes passed the focused rerun, including policy refusal, usage and absence of publication. |
| The first browser run with the expanded Settings coverage passed 31 of 32 workflows. It read “Revoked” on an older credential while the new request was still pending. | Settings now identifies the credential and shows progress. The focused test reproduced a refusal and delayed success, then received 401 on the first read after confirmed revocation. A failed integration status refresh retried the read alone. The acceptance index also rejected the previous failed run with its missing recovery result. |
| The local diagnostic previously selected the first available provider and compared only row counts for several permissions. | The picker now restricts the choice to enabled local models. A dedicated policy checks the actor and selected scope repeatedly. The digest detected a controlled change to one existing rule. [LAB-002](results/laboratory.json) |
| All 33 browser workflows and the encrypted restore passed, but the first index comparison reported AT-018 as failed. | The layout report listed page and viewport. The navigation report also recorded which workflows opened dialogs. The corrected comparison verified the original 152 entries in each report and all 80 expected dialog markers. Unit tests now reject missing, duplicate and misplaced markers. |
| A vLLM verification command previously disabled server certificate validation. | The check now requires the installation CA and refuses redirects. The installed status check matched one provider without disrupting service. The earlier full lifecycle result is retained separately. |

See the [scenario checklist](results/checklist.json), [test procedure](acceptance.md) and [feature registry](../../features.md) for the exact scope of acceptance.
