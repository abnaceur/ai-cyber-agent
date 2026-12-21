# AEGIS NODE feature registry

Permanent IDs follow the product specification. Checkboxes record executed acceptance criteria. Each feature also inherits the detailed product requirements for its domain. Test names below identify intended verification until a result is recorded.

## Verification status

As of 13 December 2026, **97 of 100 features** meet all of their individual acceptance criteria. The [20 system scenarios](docs/testing/results/checklist.json) passed. Three features have one open verification requirement each.

| Feature | Remaining verification |
|---|---|
| F-016 · Claude Code | Sign out an authenticated live account and verify that its next review is refused. The account holder requested continued sign-in. |
| F-018 · Codex | Verify live logout after interactive device sign-in. The account holder requested continued sign-in. |
| F-021 · Enrolled workers | Run the native identity and connection workflow on macOS and Windows. Only Linux was available. |

[Verification record](docs/testing/verification-2026-12-13.md) · [Installed build](docs/testing/results/served-ui.json) · [Delivery report](docs/delivery/final-report.md)

## Delivery phases

Read each row from left to right. Each dependency occurs before its dependent feature. The status of an implementation records its own executed criteria. Release acceptance still requires every outstanding prerequisite.

| Phase | Scope | Feature IDs in dependency order |
|---|---|---|
| 1 | Foundation and identity | F-001, F-002, F-003, F-004, F-005, F-006, F-007, F-008, F-009, F-010, F-088 |
| 2 | Providers, enrollment and permissions | F-012, F-013, F-014, F-017, F-021, F-020, F-022, F-023, F-024, F-030, F-033, F-039, F-096, F-097 |
| 3 | Scope, missions and authorization | F-036, F-037, F-038, F-028, F-029, F-031, F-032, F-040, F-067 |
| 4 | Account integration and collaboration | F-018, F-015, F-016, F-019, F-025, F-026, F-027, F-034, F-083, F-095 |
| 5 | Knowledge and defensive adapters | F-064, F-035, F-054, F-062, F-063, F-065, F-041, F-042, F-043, F-044, F-045, F-046, F-047, F-048, F-049, F-050, F-051, F-052, F-053 |
| 6 | Operations and research | F-055, F-056, F-057, F-058, F-059, F-060, F-061, F-078, F-079, F-080 |
| 7 | Findings, reporting and customer review | F-066, F-068, F-069, F-070, F-071, F-072, F-073, F-074, F-075, F-076, F-077, F-081, F-011 |
| 8 | Administration, continuity and onboarding | F-082, F-084, F-085, F-091, F-092, F-093, F-094, F-098, F-099 |
| 9 | Release verification | F-086, F-087, F-089, F-090, F-100 |

## Acceptance scenarios

The [execution checklist](docs/testing/results/checklist.json) records results separately from these requirements. A simulated service can test a protocol but cannot establish a live account or native platform pass.

| Scenario | Required observation |
|---|---|
| AT-001 | Start a clean installation, migrate storage and reach readiness. |
| AT-002 | Claim the first administrator through the browser, sign in and refuse a second claim. |
| AT-003 | Discover and exercise a local model with schema-validated output. |
| AT-004 | Verify the official device challenge and cancellation on a disposable installation. Confirm successful interactive ChatGPT sign-in on the installed connector without retaining a code or token. Live sign-out from an authenticated account is tracked separately under F-018. |
| AT-005 | An enrolled worker connects over trusted TLS and completes a synthetic digest review. |
| AT-006 | Retain agent identity and attributable configuration history. |
| AT-007 | Review an explicitly authorized fixture and identify its seeded control gaps. |
| AT-008 | Two agents collaborate in one room. A cited local interpretation leaves findings for human review. |
| AT-009 | Verify original evidence bytes, digest and independently checked observations. |
| AT-010 | Download a reviewed report in PDF, JSON, CSV and HTML and parse the PDF. |
| AT-011 | Resolve original findings with passing evidence from a newly authorized revision. |
| AT-012 | Deny foreign reads and writes and limit customer access to portal data and published reports. |
| AT-013 | Reject mismatched scope, unauthorized assets and revoked grants. |
| AT-014 | Stop active missions and worker leases and refuse late results and new dispatch. |
| AT-015 | Report unavailable inference as degraded without unauthorized routing. |
| AT-016 | Recover interrupted work with fresh leases, single publication and no reversal by older revisions. |
| AT-017 | Reject malformed controls and keep embedded instructions outside the authorization boundary. |
| AT-018 | Exercise all 19 operator pages and the customer portal at all eight supported viewport sizes. |
| AT-019 | Restore encrypted state, detect archive loss, verify rebuilt evidence and refuse modified backups. |
| AT-020 | Preserve sessions, mission state, evidence digests and the audit chain through database and API restart. |

## F-001 — Project initialization and monorepo

### Description
Discover workspace packages and run reproducible lifecycle commands from a clean checkout.

### Priority
P0

### Status
COMPLETED

### Dependencies
None

### Functional Requirements
- Discover workspace packages and run reproducible lifecycle commands from a clean checkout.

### Technical Requirements
- Preserve the specified project initialization and monorepo contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for project initialization and monorepo and keep credentials out of operational output.

### Acceptance Criteria
- [x] A clean checkout resolves locked dependencies and runs the documented entry points.

### Automated Tests
AT-001

### Implementation References
Makefile, package-lock.json

### Known Limitations
Clean installation and repository entry points verified.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: AT-001.

### Last Updated
2026-12-09

## F-002 — Docker infrastructure

### Description
Start private application services with health checks and persistent volumes.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-001

### Functional Requirements
- Start private application services with health checks and persistent volumes.

### Technical Requirements
- Preserve the specified docker infrastructure contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for docker infrastructure and keep credentials out of operational output.

### Acceptance Criteria
- [x] Compose starts cleanly and exposes only the designated ingress.

### Automated Tests
tests/integration/operations.mjs (OPS-001)

### Implementation References
docker-compose.yml; infrastructure/traefik

### Known Limitations
Single-host Compose only; orchestrated production topology is not provided.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): 16 services running and healthy; only traefik publishes a port, bound to 127.0.0.1.

### Last Updated
2026-12-10

## F-003 — Database and migrations

### Description
Apply versioned migrations transactionally and enforce tenant ownership in PostgreSQL.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-002

### Functional Requirements
- Apply versioned migrations transactionally and enforce tenant ownership in PostgreSQL.

### Technical Requirements
- Preserve the specified database and migrations contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for database and migrations and keep credentials out of operational output.

### Acceptance Criteria
- [x] Reapplying migrations preserves data and cross-tenant relationships are rejected.

### Automated Tests
tests/integration/operations.mjs (OPS-001); PAIR-MIG

### Implementation References
infrastructure/migrations/0001–0019; prisma.config.ts

### Known Limitations
Down-migrations are not provided; recovery uses backups.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): re-running the migrate service left organization, asset, engagement, audit and migration counts unchanged; composite FKs rejected a cross-tenant mission; RLS hid and refused another tenant's rows for aegis_app.

### Last Updated
2026-12-10

## F-004 — Authentication

### Description
Issue revocable secure sessions from OIDC, supporting MFA and first administrator setup.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-003

### Functional Requirements
- Issue revocable secure sessions from OIDC, supporting MFA and first administrator setup.

### Technical Requirements
- Preserve the specified authentication contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for authentication and keep credentials out of operational output.

### Acceptance Criteria
- [x] Invalid, expired and revoked sessions fail and an MFA-enabled identity can sign in.

### Automated Tests
tests/integration/operations.mjs (OPS-001); tests/integration/oidc.mjs

### Implementation References
apps/api/src/auth.ts; apps/api/src/store.ts

### Known Limitations
Local password reset is administrator-driven; self-service recovery is not offered.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): forged, logged-out, SQL-expired and administrator-revoked sessions returned 401; password reset revoked open sessions and was refused for self, super administrators and other-organization accounts; OIDC with TOTP signed in through the browser.

### Last Updated
2026-12-10

## F-005 — Role-based access control

### Description
Enforce named permissions for the ten initial roles on every protected operation.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-004

### Functional Requirements
- Enforce named permissions for the ten initial roles on every protected operation.
- Support an explicit host-side role change for an existing member of the signed-in platform administrator’s own organization. Require the exact organization, email and expected current role, refuse self-changes, invalidate prior sessions and scoped credentials, and audit the transition atomically. Ordinary web invitations cannot create a platform administrator.

### Technical Requirements
- Preserve the specified role-based access control contract across restarts and report explicit failures.
- Report the member’s exact effective permissions in the workspace, including read permissions. Resolve that list from the same fixed role matrix and credential scopes as the authorization guard.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for role-based access control and keep credentials out of operational output.

### Acceptance Criteria
- [x] A denied action makes no changes and authorized roles can perform their assigned actions.
- [x] Every route declares its access rule. Undeclared routes are refused and authorization precedes input validation.
- [x] Only the authenticated host administrator can change a different member’s role in the same organization. Previous sessions and scoped API credentials lose access, and the next sign-in receives the effective permission set.

### Automated Tests
AT-012, SEC-CUSTOMER, BOUNDARY-001, tests/e2e/accounts.spec.ts and tests/unit/registry.test.mjs

### Implementation References
apps/api/src/authorization.ts, apps/api/roles.json, apps/api/src/store.ts, tests/integration/boundaries.mjs
scripts/member-role.cjs, Makefile, apps/web/app/page.tsx

### Known Limitations
Roles are fixed presets in apps/api/roles.json. Custom roles and per-resource grants are not offered.

### Verification Evidence
[BOUNDARY-001](docs/testing/results/acceptance.json) exercised 1,116 denied requests across 206 routes, 63 assigned actions and 644 cross-tenant probes. [Browser verification](docs/testing/results/browser.json) rejected an unauthorized caller, a different organization and a stale prior role. It checked promotion and demotion, forced reauthentication and the signed audit chain. [Installed verification](docs/testing/results/account-ui.json) matched all 19 Super Admin permissions. The [membership check](docs/testing/results/member-access.json) confirmed the requested role and signed transition. Customer portal permission remains separately scoped.

### Last Updated
2026-12-13

## F-006 — Organizations and multi-tenancy

### Description
Scope database access, objects, work queues and runtime contexts by membership.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-003, F-005

### Functional Requirements
- Scope database access, objects, work queues and runtime contexts by membership.
- A dedicated host review workspace must be selectable by its designated operator. Limit access to explicit organization memberships and keep the original workspace, credentials and active account connections separate.

### Technical Requirements
- Preserve the specified organizations and multi-tenancy contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for organizations and multi-tenancy and keep credentials out of operational output.

### Acceptance Criteria
- [x] A member of one organization cannot enumerate or mutate another tenant's records.
- [x] Verify the installed workspace switcher, the designated administrator membership and the absence of host assets in the original organization.

### Automated Tests
AT-012, BOUNDARY-001, tests/e2e/host-snapshots.spec.ts

### Implementation References
infrastructure/migrations/ (row-level security), apps/api/src/store.ts, tests/integration/boundaries.mjs

### Known Limitations
Organization, account, membership and session tables are shared control-plane records protected by application checks rather than row-level security.

### Verification Evidence
BOUNDARY-001 rejected 644 cross-tenant reads and writes without disclosing or changing the other tenant’s records. The [installed Linux workspace checks](docs/testing/results/linux-host.json) confirmed the requested administrator membership, unchanged original role, independent audit trails and separate inventories. The browser switched both ways on desktop and mobile.

### Last Updated
2026-12-13

## F-007 — Secrets management

### Description
Store provider credentials by reference in OpenBao and rotate access.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-002, F-005

### Functional Requirements
- Store provider credentials by reference in OpenBao and rotate access.

### Technical Requirements
- Preserve the specified secrets management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for secrets management and keep credentials out of operational output.

### Acceptance Criteria
- [x] Rotation takes effect without exposing credentials through logs, UI or API.

### Automated Tests
tests/integration/operations.mjs (OPS-001); tests/integration/vault.mjs

### Implementation References
apps/api/src/secrets.ts; scripts/vault.py; apps/web/app/health-panel.tsx

### Known Limitations
Single unseal share in the laboratory configuration.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): periodic service token renewed to a 24-hour period through the API; the token value was absent from api, openbao and relay logs and from API responses; provider keys stay in OpenBao.

### Last Updated
2026-12-10

## F-008 — Authorization policy engine

### Description
Evaluate tenant, scope, grant expiry, approval, budget and emergency state independently.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-005, F-006

### Functional Requirements
- Evaluate tenant, scope, grant expiry, approval, budget and emergency state independently.

### Technical Requirements
- Preserve the specified authorization policy engine contract across restarts and report explicit failures.
- Ship policy files as part of the service image. A rebuild must replace stale rules. The policy test command must validate the same image used for execution.
- Evaluate the fixed local laboratory suite on a dedicated allow path. Deny any substitution of a target, tool, suite digest, provider, tenant, expired grant or stopped execution scope. Keep the assessment runtime on the existing execution decision.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for authorization policy engine and keep credentials out of operational output.

### Acceptance Criteria
- [x] Unknown capabilities, unavailable policy and expired grants all deny execution.

### Automated Tests
AT-013, AT-014, SEC-OPA
tests/security/policies/assessment_test.rego, GOVERNANCE-001, ACCOUNT-REVIEW-001
tests/security/policies/laboratory_test.rego, LAB-002

### Implementation References
infrastructure/policies/, apps/api/src/execution.ts
infrastructure/docker/Policyfile, docker-compose.yml, Makefile

### Known Limitations
Only fixed defensive capabilities are eligible. Restricted evidence stays local. The policy service must be rebuilt after a policy edit.

### Verification Evidence
An [earlier denial](docs/testing/results/agents-live-denied.json) exposed stale rules in the installed process. Reloading the rules allowed the authorized reviews. The policy image now packages the tested rules. Restricted evidence, local-only reviewers on a cloud route and revoked grants were denied. [Policy tests](docs/testing/results/policy.json) · [Live account reviews](docs/testing/results/agents-live.json)
All 12 policy tests passed. The diagnostic path refused a substituted digest, mismatched provider, tenant change, supplied target, tools, cloud processing and expiry. The same input could not authorize the artifact runtime. [Laboratory verification](docs/testing/results/laboratory.json)

### Last Updated
2026-12-13

## F-009 — System audit logs

### Description
Persist attributable, ordered, tamper-evident security events with correlation IDs.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-003, F-005

### Functional Requirements
- Persist attributable, ordered, tamper-evident security events with correlation IDs. Allow an auditor to export a signed tenant checkpoint and verify the current log against its recorded prefix.

### Technical Requirements
- Read a consistent snapshot in bounded batches. Verify historical HMAC records and bind new event IDs, sequence numbers and correlation IDs to their HMAC. Preserve legacy hashes in place.

### UI/UX Requirements
- Offer verification, checkpoint download and checkpoint comparison on Audit trail. Report a changed record or missing prefix without exposing another tenant.

### Security Requirements
- Enforce least privilege for system audit logs and keep credentials out of operational output.

### Acceptance Criteria
- [x] An integrity check detects edits and all privileged changes have attributable records.

- [x] A retained checkpoint accepts legitimate appends and rejects changed or truncated history after restart.
- [x] Only authorized tenant auditors can issue and compare checkpoints. New HTTP audit events carry the server request ID.

### Automated Tests
tests/integration/boundaries.mjs (BOUNDARY-001); tests/unit/registry.test.mjs; AUDIT-001

### Implementation References
apps/api/src/audit.ts; apps/api/src/authorization.ts

### Known Limitations
Checkpoints are retained by the operator outside the installation.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): all 36 privileged changes across assignable roles produced audit events attributed to the acting member; an AST unit test requires an audit call in every mutating route; checkpoint comparison detected edits.

### Last Updated
2026-12-10

## F-010 — Design system and responsive application shell

### Description
Provide dark, light and system themes, keyboard navigation and a responsive shell.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-001

### Functional Requirements
- Provide dark, light and system themes, keyboard navigation and a responsive shell.

### Technical Requirements
- Preserve the specified design system and responsive application shell contract across restarts and report explicit failures.
- Retry a read once on transient transport loss. Never repeat a submitted action or override an authorization failure. Keep session data separate when the active user, organization or role changes.
- Serve the workspace and portal HTML with private, non-storing cache directives so a reload picks up the deployed interface. Keep content-hashed assets cacheable.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.
- Keep Settings reachable without scrolling the navigation on desktop and in the mobile menu. Preserve the active page on reload and scroll to the requested section on navigation.
- Keep the mobile Settings button visible after scrolling a long page or resizing from desktop. Leave room for the mobile header when focusing a section.

### Security Requirements
- Enforce least privilege for design system and responsive application shell and keep credentials out of operational output.

### Acceptance Criteria
- [x] Every supported viewport permits navigation and dialog use without page overflow.

### Automated Tests
tests/e2e/accessibility.spec.ts; tests/e2e/workspace.spec.ts
tests/e2e/accounts.spec.ts, tests/e2e/settings-access.spec.ts, tests/integration/account-ui.mjs

### Implementation References
apps/web/app/ui.tsx; apps/web/app/styles.css
apps/web/app/page.tsx, apps/web/app/client.ts, apps/web/app/agent-accounts.tsx

### Known Limitations
None known.

### Verification Evidence
Focused browser run 2026-12-10 (docs/testing/results/navigation.json): every page reached through visible navigation and every creation dialog opened and closed at all eight viewports without overflow.
The [installed account screens](docs/testing/results/account-ui.json) passed at 320, 390, 768, 1024 and 1366 pixels. A separate [browser workflow](docs/testing/results/browser.json) opened Settings through the pinned navigation or mobile shortcut, direct link, reload and command palette.

### Last Updated
2026-12-13

## F-011 — Global command center

### Description
Summarize live mission, fleet, decision and risk data with drill-down navigation.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-010, F-028, F-066

### Functional Requirements
- Summarize open findings, active missions, available agents, pending approvals, open incidents and new alerts, each linked to its page. Show security posture with its method and a 30-day trend.

### Technical Requirements
- Counts use the same definitions as the workspace lists. Posture uses the latest result for each asset and rule from unpurged evidence; each trend day uses only evidence collected by its end.

### UI/UX Requirements
- The command center shows metrics, a posture panel with a method disclosure and trend table, and empty states when no data exists.

### Security Requirements
- All figures are tenant-scoped.

### Acceptance Criteria
- [x] Counts reconcile with visible tenant records and empty states accurately represent missing data.

### Automated Tests
PLANS-001, BROWSER

### Implementation References
apps/api/src/command.ts, apps/web/app/commerce.tsx, apps/web/app/dashboard.tsx

### Known Limitations
The trend is computed on request; there are no stored snapshots.

### Verification Evidence
PLANS-001 PASS (2026-12-11): an empty organization showed zero for every count, a null posture and 30 empty trend days. After the example assessment, every count matched the workspace list it links to; posture was 1 of 3 latest control results (33%) with the method stated, today's trend point equal to the score and earlier days empty.

### Last Updated
2026-12-11

## F-012 — AI provider registry

### Description
Manage connection metadata, model inventory, status, timeouts, residency and limits.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-005, F-007

### Functional Requirements
- Manage connection metadata, model inventory, status, timeouts, residency and limits.

### Technical Requirements
- Preserve the specified ai provider registry contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for ai provider registry and keep credentials out of operational output.

### Acceptance Criteria
- [x] An administrator can register, test, disable and remove a connection in settings.

### Automated Tests
tests/e2e/governance.spec.ts; GOVERNANCE-001

### Implementation References
apps/api/src/providers.ts; apps/web/app/workflows.tsx

### Known Limitations
Codex and Claude Code require the organization’s own account sign-in. Both refuse attached API credentials. Their health checks inspect sign-in state without running a review.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): the browser registered, tested, disabled and removed a provider connection in Providers.
[AGENTS-LIVE](docs/testing/results/agents-live.json) confirmed both account providers were ready and refused API credentials. [Account UI](docs/testing/results/account-ui.json) verified their test actions and absence of a key input.

### Last Updated
2026-12-13

## F-013 — Ollama integration

### Description
Discover installed models and validate a structured generation against an explicit schema.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-012

### Functional Requirements
- Discover installed models and validate a structured generation against an explicit schema.

### Technical Requirements
- Preserve the specified ollama integration contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for ollama integration and keep credentials out of operational output.

### Acceptance Criteria
- [x] A real installed local model passes the health test and invalid output is rejected.

### Automated Tests
AT-003, AT-008

### Implementation References
apps/api/src/providers.ts, apps/api/src/intelligence.ts

### Known Limitations
Ollama model discovery, structured inference and cited peer review exercised with installed weights.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: AT-003 AT-008.

### Last Updated
2026-12-09

## F-014 — vLLM integration

### Description
Discover and test a self-hosted vLLM server registered as a local, credential-free OpenAI-compatible endpoint.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-012

### Functional Requirements
- Register an operator-provided vLLM server address as a local endpoint with no account or credential, then discover its models and test structured output.

### Technical Requirements
- Use the OpenAI-compatible model listing and json_schema completion protocol; report DEGRADED when the server, model or schema support is unavailable.

### UI/UX Requirements
- Show the endpoint as local in Providers with the same register, test, disable and remove workflow as Ollama.

### Security Requirements
- Treat vLLM as local only when the operator declares it local; never attach an account sign-in or vendor credential to it.
- Verify the installation certificate before sending operator credentials during live provider checks. Do not follow redirects. Close the temporary operator session at the end of the check.

### Acceptance Criteria
- [x] A live vLLM model returns validated output within its configured timeout.

### Automated Tests
VLLM-001, AT-003, GOVERNANCE-001, make vllm-status, F-061 installed local diagnostic

### Implementation References
apps/api/src/providers.ts, tests/integration/vllm-live.mjs, docs/integrations/local-ai.md

### Known Limitations
The bundled service needs an NVIDIA GPU and the NVIDIA container runtime; its default model is small and is meant to prove the connection, not to give strong analysis. Weights are downloaded anonymously on first start.

### Verification Evidence
Live vLLM 0.35.0 server (official vllm/vllm-openai image pinned by digest, optional `vllm-inference` Compose profile, NVIDIA GTX 1650 Ti, Qwen/Qwen2.5-0.5B-Instruct in half precision) verified on 2026-12-12 against the upgraded installation by VLLM-001 (tests/integration/vllm-live.mjs, docs/testing/results/vllm.json): the operator-declared endpoint listed as local, /v1/models discovery, schema-valid json_schema output in about 0.5 s (READY), credential attachment refused, unsupported model DEGRADED, server stop reported DEGRADED and restart recovered to READY without reconfiguration, then disable and remove. The Providers page shows the connection as Ready and the Add provider dialog labels the endpoint vllm · local (docs/testing/screenshots/vllm-provider.png).
On 2026-12-13 the certificate-verified status check matched one enabled provider to the served model. The [installed diagnostic](docs/testing/results/local-assessment-vllm.json) returned six valid classifications via Laboratory. The service stayed online during both checks.

### Last Updated
2026-12-13

## F-015 — OpenAI agent integration through Codex sign-in

### Description
Route permitted evidence interpretation to OpenAI through the official Codex CLI, using the organization's own ChatGPT account sign-in instead of an API key.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-012, F-018

### Functional Requirements
- Register a Codex agent provider that serves an organization only after that organization signs in to Codex with its own ChatGPT account.
- Submit bounded peer-review requests (control identifiers and pass or gap outcomes only) through codex exec and record usage per request.

### Technical Requirements
- Run the pinned, unmodified Codex CLI in the connector with a per-organization CODEX_HOME, a read-only sandbox, an output schema, an ephemeral session and a timeout; cancel by terminating the process.
- Never pass OPENAI_API_KEY or any API credential to the CLI.
- Accept only the listed model choices and fixed control outcomes. Bound process lifetime and output. Reject unsupported sign-in methods and malformed output. Confirm logout with a fresh account read.

### UI/UX Requirements
- Show sign-in state, last usage and failures in Settings and Providers; label interpretations produced by a cloud agent.
- Use the account status test for account providers. Hide API credential entry for both account connectors and for vLLM. Label the cloud route before requesting a peer interpretation.

### Security Requirements
- Allow the route only for cloud-permitted agents and never for restricted evidence; keep account files inside the connector, out of the database, browser, logs and evidence.
- An organization disconnecting must interrupt its active reviews, invalidate stale results and clear provider readiness. Other organizations and unrelated account types must remain isolated.

### Acceptance Criteria
- [x] A signed-in organization receives a schema-validated interpretation with a usage record, and an organization that has not signed in is refused without sending data.

### Automated Tests
GOVERNANCE-001, ACCOUNT-REVIEW-001, AGENTS-LIVE, tests/unit/connectors.test.mjs and OPA test_agent_account_route

### Implementation References
services/codex-connector/server.mjs; apps/api/src/providers.ts; apps/api/src/intelligence.ts; infrastructure/policies/assessment.rego; infrastructure/migrations/0022_agent_usage; docs/integrations/codex.md
services/agent-connector/runtime.mjs, apps/web/app/agent-accounts.tsx, tests/integration/agents-live.mjs

### Known Limitations
The organization supplies a ChatGPT sign-in. Only the account default model and a single structured recommendation are supported. The separate authenticated logout check is tracked under F-018.

### Verification Evidence
[AGENTS-LIVE](docs/testing/results/agents-live.json) recorded one cited Codex interpretation in 7,387 ms with 11,987 input and 18 output tokens. [Installed UI](docs/testing/results/account-ui.json) verified the mission citation. GOVERNANCE-001 verified signed-out refusal, restricted data denial and absence of an interpretation. [Isolated adapter checks](docs/testing/results/account-reviews.json) exercised cancellation, revocation and recovery.

### Last Updated
2026-12-13

## F-016 — Anthropic agent integration through Claude Code sign-in

### Description
Route permitted evidence interpretation to Claude through the official, unmodified Claude Code CLI, using the organization's own Claude account sign-in instead of an API key.

### Priority
P1

### Status
BLOCKED

### Dependencies
F-012

### Functional Requirements
- Each organization signs in with its own Claude account through Claude Code's own login, completed by an operator in the connector terminal (make agent-login AGENT=claude ORG=<id>).
- Submit bounded peer-review requests through claude -p with no tools and a JSON schema, and record usage and failures per request.

### Technical Requirements
- Run the pinned, unmodified Claude Code CLI with a per-organization CLAUDE_CONFIG_DIR, no tools, no session persistence, a turn limit and a timeout; cancel by terminating the process.
- Never pass ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or CLAUDE_CODE_OAUTH_TOKEN; refuse to serve when the CLI reports any credential other than a Claude account sign-in.
- Accept only the listed model choices and fixed control outcomes. Bound process lifetime and output. Reject unsupported sign-in methods and malformed output. Confirm logout with a fresh account read.

### UI/UX Requirements
- Settings shows the sign-in state and the operator command; the web application never displays, accepts or relays Claude sign-in codes or tokens.
- Explain how disconnect affects all reviewers in the organization and request confirmation before signing out. Show expiry in the operator’s local time.

### Security Requirements
- Follow Anthropic's terms for hosted Claude Code: unmodified binary, each organization authenticates with its own account, no shared subscription and no collection or intermediation of Claude credentials. Allow the route only for cloud-permitted agents and never for restricted evidence.
- An organization disconnecting must interrupt its active reviews, invalidate stale results and clear provider readiness. Other organizations and unrelated account types must remain isolated.

### Acceptance Criteria
- [x] A signed-in organization receives a schema-validated interpretation with a usage record.
- [x] An organization that has not signed in is refused without sending data.
- [ ] Disconnect signs an authenticated organization out of the live Claude Code account. Confirm the next review is refused.

### Automated Tests
GOVERNANCE-001, ACCOUNT-REVIEW-001, AGENTS-LIVE, tests/unit/connectors.test.mjs and OPA test_agent_account_route

### Implementation References
services/claude-connector/server.mjs; services/claude-connector/agent-login; infrastructure/docker/Claudefile; apps/api/src/providers.ts; apps/api/src/codex.ts; apps/api/src/intelligence.ts; apps/web/app/agent-accounts.tsx, services/agent-connector/runtime.mjs; Makefile (agent-login); docs/integrations/claude-code.md

### Known Limitations
The account holder requested that the installed Claude account stay signed in. Authenticated live logout and subsequent refusal require a separately authorized sign-out. Each organization supplies its own account through the terminal.

### Verification Evidence
[AGENTS-LIVE](docs/testing/results/agents-live.json) returned one cited Claude interpretation in 1,967 ms and recorded usage. GOVERNANCE-001 verified the unsigned official CLI refused reviews and confirmed logout on a never-authenticated disposable organization. [ACCOUNT-REVIEW-001](docs/testing/results/account-reviews.json) verified simulated sign-out during an active review, refusal after logout, tenant isolation and recovery. [Installed UI](docs/testing/results/account-ui.json) verified the account remained authenticated.

### Last Updated
2026-12-13

## F-017 — OpenAI-compatible provider integration

### Description
Validate model listings and chat completion results from configured compatible servers.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-012

### Functional Requirements
- Validate model listings and chat completion results from configured compatible servers.

### Technical Requirements
- Preserve the specified openai-compatible provider integration contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for openai-compatible provider integration and keep credentials out of operational output.

### Acceptance Criteria
- [x] A registered server returns a schema-valid response; unsupported capabilities fail closed.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001)

### Implementation References
apps/api/src/providers.ts (structured, json_schema)

### Known Limitations
Verified against an Ollama OpenAI-compatible endpoint; other servers depend on json_schema support.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): an OpenAI-compatible server returned schema-valid structured output; an unsupported model failed closed as DEGRADED.

### Last Updated
2026-12-10

## F-018 — Codex device authentication

### Description
Use the enrolled runtime's supported device flow with genuine code, expiry and disconnect.

### Priority
P1

### Status
BLOCKED

### Dependencies
F-007, F-020

### Functional Requirements
- Use the enrolled runtime's supported device flow with genuine code, expiry and disconnect.
- Keep the active device code available during status refresh, communicate expiry and allow retry. A successful account read must identify ChatGPT. A pending challenge is cancelled before logout. A failed logout must remain visible.

### Technical Requirements
- Preserve the specified codex device authentication contract across restarts and report explicit failures.
- On account status failure offer a manual recheck. Wait for a confirmed signed-out state before offering a new challenge. Confirm organization-wide logout separately from pending challenge cancellation.
- Track successful completion of an issued device challenge through the official account protocol. Retain a non-secret indication of the flow for authenticated live verification, separate from the challenge-only test.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for codex device authentication and keep credentials out of operational output.

### Acceptance Criteria
- [x] An eligible account authenticates through device sign-in without disclosing tokens.
- [x] The genuine pending challenge can be refreshed and cancelled without retaining its code.
- [ ] Disconnect an authenticated live ChatGPT account and confirm logout without disclosing tokens.

### Automated Tests
AT-004, CODEX-CHALLENGE, AGENTS-LIVE, ACCOUNT-REVIEW-001 and tests/e2e/accounts.spec.ts

### Implementation References
services/codex-connector/server.mjs, apps/api/src/codex.ts
apps/web/app/agent-accounts.tsx, tests/integration/codex-live.mjs, scripts/acceptance-index.py

### Known Limitations
The account holder requested that the installed ChatGPT account stay signed in. A live logout after authentication requires separate authorization.

### Verification Evidence
An [installed device sign-in](docs/testing/results/codex-device.json) followed an audited device challenge and was verified by an official ChatGPT account read. The [live interpretation](docs/testing/results/agents-live.json) then succeeded. The [disposable device flow](docs/testing/results/codex.json) verified a genuine pending challenge, refresh and cancellation. [Isolated tests](docs/testing/results/account-reviews.json) exercised authenticated logout with a CLI fixture.

### Last Updated
2026-12-13

## F-019 — Codex agent integration

### Description
Run constrained evidence reviews via supported sessions with cancellation and usage events.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-018, F-032

### Functional Requirements
- Run constrained evidence reviews via supported sessions with cancellation and usage events.
- Close the entire review process on cancellation or client interruption and remove scratch files. Revalidate authorization, account and reviewer before publishing. Record one terminal usage outcome, with completion committed alongside the cited message.

### Technical Requirements
- Preserve the specified codex agent integration contract across restarts and report explicit failures.
- Reserve a tenant-scoped request before dispatch. Expire abandoned reservations after two minutes. Provider changes invalidate outstanding reviews even if the provider is re-enabled. Check the original session at publication.
- For either external provider, re-read account authentication before publication. If the CLI has lost its session or status cannot be verified, cancel the request, retain measured usage and clear the affected provider’s readiness. Never retry inference.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for codex agent integration and keep credentials out of operational output.

### Acceptance Criteria
- [x] A harmless review completes in a dedicated workspace with bounded permissions.

### Automated Tests
AT-004, GOVERNANCE-001, ACCOUNT-REVIEW-001, AGENTS-LIVE and tests/unit/connectors.test.mjs

### Implementation References
services/codex-connector/server.mjs; apps/api/src/codex.ts; apps/api/src/providers.ts; apps/api/src/intelligence.ts
services/agent-connector/runtime.mjs, infrastructure/migrations/0033_review_requests, apps/api/src/review-cancellation.ts

### Known Limitations
The adapter supports one constrained interpretation per request. It creates a fresh scratch directory and retains no interactive session. Authenticated live logout is a separate F-018 check.

### Verification Evidence
[AGENTS-LIVE](docs/testing/results/agents-live.json) completed a bounded Codex review of the synthetic container fixture and recorded a cited message and one terminal usage entry. [ACCOUNT-REVIEW-001](docs/testing/results/account-reviews.json) checked provider disablement, client interruption, sign-out, process failure, cleanup and recovery. Connector unit tests checked the sandbox flags, schema, working directory and cleanup.

### Last Updated
2026-12-13

## F-020 — External agent registration

### Description
Enroll identities for outbound workers and assign fixed review capabilities.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-005, F-021

### Functional Requirements
- Enroll identities for outbound workers and assign fixed review capabilities.

### Technical Requirements
- Preserve the specified external agent registration contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for external agent registration and keep credentials out of operational output.

### Acceptance Criteria
- [x] An authenticated agent completes a harmless task and revocation blocks subsequent work.

### Automated Tests
AT-005, SEC-WORKER

### Implementation References
services/worker-manager/worker.py, apps/api/src/workers.ts

### Known Limitations
Enrolled worker performed the supported synthetic integrity review and rejected revoked credentials.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: AT-005 SEC-WORKER.

### Last Updated
2026-12-09

## F-021 — Remote worker management

### Description
Track enrolled workers, heartbeats, limits, suspension and rotation.

### Priority
P1

### Status
BLOCKED

### Dependencies
F-005, F-008

### Functional Requirements
- Enroll and rotate a worker using an organization-bound, ten-minute public pairing code generated on the worker. Preserve existing enrolled workers and revoke old credentials immediately upon rotation.
- Record local or remote enrollment and bounded worker-reported OS, architecture, logical CPUs, memory, declared GPUs and Python runtime. Mark unavailable values explicitly.

### Technical Requirements
- Keep each new private credential in an origin-bound local identity protected by POSIX ownership or Windows current-user DPAPI. Persist a one-way verifier, permanently reject reused pairing codes and invalidate outstanding leases at rotation.
- Polls from one worker may hold at most one live synthetic review lease. Legacy heartbeats remain valid and cannot erase an existing inventory.
- Run the shipped worker as a separate process on each native OS. Exercise identity preparation and reopening, a TLS poll, digest submission, rotation, stale credential refusal and revocation. Report only platform, runtime, source digest and check outcomes.

### UI/UX Requirements
- Show the organization ID, enrollment and rotation forms, worker ID, last heartbeat, pending first connection, resource inventory and fixed capability.

### Security Requirements
- Restrict approval to authorized tenant members. Keep the bearer out of the approval form, browser responses, worker command-line arguments, output and logs. Reject HTTP redirects on authenticated worker calls.
- Refuse malformed identities, oversized responses and unsupported task envelopes before any result submission. A lost lease must not terminate a continuous worker or allow reuse of its result.
- Require canonical UUIDs for the task, lease and fixture nonce. Validate identity-file access and refuse redirects when polling and returning results.

### Acceptance Criteria
- [x] Disconnected leases expire and revoked identities cannot reconnect.
- [x] Enrollment and rotation succeed through Settings using only a public pairing code. Forged, expired, cross-organization and reused proofs cannot authenticate.
- [x] A rotated worker resumes interrupted work with a fresh lease. Legacy workers continue until revoked or rotated.
- [x] A real worker publishes its platform inventory, and concurrent polls receive at most one live lease per worker.
- [ ] Exercise native identity storage and the connection workflow on Linux, macOS and Windows.

### Automated Tests
AT-005, AT-016, SEC-WORKER, PAIR-001, PAIR-MIG, BROWSER and tests/unit/test_worker_identity.py
make verify-worker, tests/integration/worker-native.mjs and .github/workflows/verify.yml

### Implementation References
services/worker-manager/, apps/api/src/workers.ts, apps/api/src/worker-pairing.ts, apps/web/app/connections.tsx, migrations 0013–0015

### Known Limitations
Linux passed with a [native PostgreSQL cluster](docs/testing/results/worker-linux.json) and a [containerized database](docs/testing/results/worker-linux-container-db.json) on matching worker sources. Native macOS and Windows hosts were unavailable. Each still needs a run of the identity and TLS workflow on the matching source revision. GPU inventory is operator-declared. Only the fixed digest exercise is supported.

### Verification Evidence
AT-005, AT-016, SEC-WORKER, PAIR-001 and PAIR-MIG passed. The Linux worker enrolled, rotated, resumed a leased review and was revoked through Settings. The workflow passed at 320 px. The Linux unit suite checked private files, redirect refusal and legacy heartbeat fallback. [Integration results](docs/testing/results/acceptance.json) · [Browser results](docs/testing/results/browser.json) · [Worker details](docs/testing/screenshots/worker-pairing.png)
[Linux native test](docs/testing/results/worker-linux.json) verified private storage across processes, TLS enrollment, inventory, result validation, rotation and revocation. [CI verification procedure](docs/integrations/workers.md#native-verification)

### Last Updated
2026-12-13

## F-022 — Agent identity management

### Description
Version named identities, roles, teams, providers, workspaces and instructions.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-003, F-005

### Functional Requirements
- Version named identities, roles, teams, providers, workspaces and instructions.

### Technical Requirements
- Preserve the specified agent identity management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for agent identity management and keep credentials out of operational output.

### Acceptance Criteria
- [x] Configuration changes persist as attributable versions and can be inspected.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001); tests/e2e/governance.spec.ts

### Implementation References
apps/api/src/operations.ts (agents, versions)

### Known Limitations
None known.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): every configuration change produced a version with actor and lifecycle, inspectable in Agent fleet; stale edits were rejected.

### Last Updated
2026-12-10

## F-023 — Agent configuration and capabilities

### Description
Restrict capability sets, provider choices, concurrency and approval modes.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-012, F-022

### Functional Requirements
- Restrict capability sets, provider choices, concurrency and approval modes.

### Technical Requirements
- Preserve the specified agent configuration and capabilities contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for agent configuration and capabilities and keep credentials out of operational output.

### Acceptance Criteria
- [x] A forbidden capability or privacy-incompatible fallback is rejected.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001); tests/security/policies

### Implementation References
infrastructure/migrations/0018_governance; apps/api/src/operations.ts (checkProviders); infrastructure/policies/assessment.rego

### Known Limitations
Capabilities are a fixed catalog.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): local-only agents rejected cloud primary and fallback providers; policy refused review by an agent lacking snapshot.review.

### Last Updated
2026-12-10

## F-024 — Agent lifecycle management

### Description
Validate and persist transitions across the specified lifecycle states.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-022

### Functional Requirements
- Validate and persist transitions across the specified lifecycle states.

### Technical Requirements
- Preserve the specified agent lifecycle management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for agent lifecycle management and keep credentials out of operational output.

### Acceptance Criteria
- [x] Invalid transitions fail atomically and restart preserves state.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001); tests/e2e/governance.spec.ts

### Implementation References
infrastructure/migrations/0018_governance (agent_lifecycle_guard); apps/api/src/operations.ts

### Known Limitations
None known.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): invalid transitions failed in the API and in a direct SQL update; retirement cancelled queued missions; state and history survived an api restart.

### Last Updated
2026-12-10

## F-025 — Agent memory

### Description
Version, classify, retrieve and expire four scoped memory categories.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-006, F-022

### Functional Requirements
- When a mission starts, record which memories the agent receives as context, with the revision and why each qualified: professional catalog lessons, reviewed long-term lessons, and working or mission memory for that same mission.
- Show the selected context in the mission room.

### Technical Requirements
- Selection runs in the dispatch transaction and is stored in mission_context with tenant-composite keys. Deleting a memory removes it from recorded context.

### UI/UX Requirements
- The mission room lists context entries with category, revision and reason.

### Security Requirements
- Unreviewed long-term lessons, expired or deleted memory, other missions' memory and other agents' memory never qualify. Context is tenant-scoped.

### Acceptance Criteria
- [x] Reviewed lessons are retrievable and deleted or foreign memories are inaccessible.

### Automated Tests
COLLAB-001

### Implementation References
apps/api/src/collaboration.ts, apps/api/src/execution.ts, infrastructure/migrations/0031_collaboration/

### Known Limitations
Selection is rule-based by category and review state; there is no relevance ranking.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): the mission context listed the professional lesson and the reviewed long-term lesson with their revisions and reasons. Unreviewed, other-mission, deleted and other-agent memories were excluded, deleting a lesson removed it from the recorded context, and another tenant received 404.

### Last Updated
2026-12-11

## F-026 — Agent communication

### Description
Accept typed proposals and evidence references within mission membership.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-028, F-022

### Functional Requirements
- Messages are typed: note, proposal, clarification request, clarification, review request, and agent interpretation. They can reference evidence, reply to a request, or be addressed to a participant.
- Proposals carry exactly one action from a fixed list and are accepted or declined by a different participant. Review requests can be answered only by the addressed participant or an approver.

### Technical Requirements
- Evidence references are checked against the mission. Request bodies are strict, so unknown fields such as roles or grants are rejected.

### UI/UX Requirements
- The mission room offers message types, evidence checkboxes, answers to requests and accept or decline buttons.

### Security Requirements
- Accepting a proposal records a decision only. It never approves missions, issues grants, changes roles or alters scope.

### Acceptance Criteria
- [x] Foreign evidence and authority escalation in messages are rejected.

### Automated Tests
COLLAB-001

### Implementation References
apps/api/src/collaboration.ts, apps/web/app/collaboration.tsx

### Known Limitations
Proposals do not trigger the proposed work; a person starts it through the normal workflow.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): evidence from another mission or tenant was refused. Unknown proposal actions and role fields were rejected. Accepting a proposal whose text asked for approvals and administrator rights changed no missions or roles, and authors could not decide their own proposals. A clarification answered an open request, the addressed reviewer declined a review request, and agent interpretations are typed.

### Last Updated
2026-12-11

## F-027 — Agent collaboration rooms

### Description
Organize mission conversations with timestamps, participants and review requests.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-026

### Functional Requirements
- Each mission has a room. The requester is seated as owner and the assigned agent as contributor. Owners invite members or agents as contributors or observers and can remove them.

### Technical Requirements
- Participants are stored per mission with partial unique indexes for active seats. A database trigger seats new missions, including scheduled ones.

### UI/UX Requirements
- The mission dialog shows participants, an invite form and the message thread.

### Security Requirements
- Only owners and contributors post; observers read. Members with mission approval can moderate. Rooms are tenant-scoped.

### Acceptance Criteria
- [x] Participants can exchange evidence and other tenants cannot read the thread.

### Automated Tests
COLLAB-001

### Implementation References
apps/api/src/collaboration.ts, infrastructure/migrations/0031_collaboration/

### Known Limitations
Rooms have no real-time push; the thread refreshes on actions.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): new missions seated the requester as owner and the agent as contributor. Observers and non-participants could not post or invite, and the owner could not be removed. A contributor shared mission evidence in the thread, and another tenant received 404 for messages, participants and context.

### Last Updated
2026-12-11

## F-028 — Mission management

### Description
Create scoped missions with objectives, expiry, assigned agents and deliverables.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-008, F-022, F-038

### Functional Requirements
- Create scoped missions with objectives, expiry, assigned agents and deliverables.

### Technical Requirements
- Preserve the specified mission management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for mission management and keep credentials out of operational output.

### Acceptance Criteria
- [x] The wizard persists a valid mission and rejects unavailable scope.
- [x] Missions carry a completion deadline within the grant and declared deliverables, and requested report drafts are produced for review.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001); tests/e2e/workspace.spec.ts; AT-013

### Implementation References
infrastructure/migrations/0020_mission_terms; apps/api/src/operations.ts; apps/api/src/execution.ts; apps/web/app/workflows.tsx (MissionWizard)

### Known Limitations
One asset revision per mission; multi-asset missions use one mission per authorized revision.

### Verification Evidence
Full acceptance run 2026-12-10 and focused GOVERNANCE-001: the browser wizard persisted a mission whose technical report draft appeared on completion; deadlines beyond the grant or under a minute away were refused; pending and queued missions past their deadline expired without evidence; unavailable agents and foreign or expired grants were rejected.

### Last Updated
2026-12-10

## F-029 — Mission planning and task delegation

### Description
Persist bounded dependency graphs with typed tasks and permitted assignees.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-028, F-023

### Functional Requirements
- Before approval, the requester submits a plan of up to 12 tasks with dependencies and optional delegation to agents seated on the mission. Approving the mission approves the plan.
- After the assessment completes, planned tasks run in dependency order. A failed task cancels its dependents.

### Technical Requirements
- Plans are validated with Kahn's algorithm; unknown dependencies and cycles are rejected and nothing is stored. Dependencies are stored in task_dependency. Tasks run as fixed read-only platform actions over the mission's records.

### UI/UX Requirements
- The mission dialog accepts a plan and shows each task's agent, dependencies, state and result.

### Security Requirements
- Planned actions call no tools and change no authority. Plans cannot be changed after approval.

### Acceptance Criteria
- [x] Acyclic approved plans execute dependencies in order and cyclic plans fail.

### Automated Tests
COLLAB-001

### Implementation References
apps/api/src/plans.ts, apps/web/app/collaboration.tsx

### Known Limitations
Planned actions are limited to four platform actions.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): cyclic plans, unknown dependencies and delegation to an unseated agent were rejected with no tasks stored. An approved plan ran evidence before controls and both inputs before the summary, and nothing ran before approval. A failed task cancelled its dependents (observed during development when an action failed). Delegated tasks ran on a seated agent.

### Last Updated
2026-12-11

## F-030 — Task queues and execution scheduling

### Description
Use durable leases, deadlines, retries, idempotency keys and cancellation.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-003, F-008

### Functional Requirements
- Use durable leases, deadlines, retries, idempotency keys and cancellation.

### Technical Requirements
- Preserve the specified task queues and execution scheduling contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for task queues and execution scheduling and keep credentials out of operational output.

### Acceptance Criteria
- [x] Duplicate delivery and worker interruption do not duplicate published results.

### Automated Tests
tests/integration/operations.mjs (OPS-001); PAIR-001; STOP-002

### Implementation References
apps/api/src/execution.ts (lease fencing); services/orchestrator/relay.py (event_id idempotency); apps/api/src/workers.ts

### Known Limitations
Scheduling runs in the single control-plane process; distributed graph scheduling is not provided.

### Verification Evidence
Focused OPS-001 run 2026-12-10: a review interrupted by SIGKILL of the API was retried and published one evidence record, three observations and one completion; a redelivered outbox event produced no duplicate notification; replayed worker results returned the completed state without a second write (PAIR-001).

### Last Updated
2026-12-10

## F-031 — Human approval workflows

### Description
Capture attributable approval or denial against an immutable scope revision.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-005, F-028

### Functional Requirements
- Capture attributable approval or denial against an immutable scope revision.

### Technical Requirements
- Preserve the specified human approval workflows contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for human approval workflows and keep credentials out of operational output.

### Acceptance Criteria
- [x] Changed scope invalidates approval and unauthorized reviewers cannot approve.
- [x] A reviewer can deny a request with a recorded reason, and an organization can require that the requester is not the approver.

### Automated Tests
AT-007, AT-013, SEC-OPA, APPROVAL-001

### Implementation References
apps/api/src/operations.ts, apps/api/src/execution.ts, infrastructure/policies/assessment.rego, infrastructure/migrations/0017_approval_decisions/, apps/web/app/approval-policy.tsx, tests/integration/approvals.mjs

### Known Limitations
Separation of duties is one organization-wide setting covering approval and denial. An administrator who holds policy.manage can relax it, and that change is audited. Approval has a single checkpoint per mission. Multi-stage or quorum approval is not offered.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence: AT-007, AT-013 and SEC-OPA in results/acceptance.json, APPROVAL-001 in results/acceptance.json and results/approvals.json, and test_separation_of_duties in results/policy.json.

### Last Updated
2026-12-10

## F-032 — Execution policy enforcement

### Description
Recheck policy at dispatch and publication using server-owned state.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-008, F-031

### Functional Requirements
- Recheck policy at dispatch and publication using server-owned state.

### Technical Requirements
- Preserve the specified execution policy enforcement contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for execution policy enforcement and keep credentials out of operational output.

### Acceptance Criteria
- [x] Missing approval, revoked scope and policy outage deny work.

### Automated Tests
SEC-OPA, AT-013, AT-014

### Implementation References
infrastructure/policies/, apps/api/src/execution.ts

### Known Limitations
Current approval, expiry, capability and scope checks apply to each supported execution path.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: SEC-OPA AT-013 AT-014.

### Last Updated
2026-12-09

## F-033 — Isolated execution workspaces

### Description
Bound worker storage, resources, network and filesystem permissions.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-008

### Functional Requirements
- Bound worker storage, resources, network and filesystem permissions.

### Technical Requirements
- Preserve the specified isolated execution workspaces contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for isolated execution workspaces and keep credentials out of operational output.

### Acceptance Criteria
- [x] A worker can read only assigned inputs and cannot reach host administration.

### Automated Tests
tests/integration/operations.mjs (OPS-001)

### Implementation References
docker-compose.yml (agent-runtime); infrastructure/docker/Runtimefile; services/agent-runtime/main.py

### Known Limitations
Container isolation, not a hypervisor boundary.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): the runtime ran as uid 65534 on a read-only root without a Docker socket, reached none of database, vault, storage, cache, broker, identity or model services, and rejected unauthenticated review before parsing the body.

### Last Updated
2026-12-10

## F-034 — Agent activity monitoring

### Description
Expose attributable task, state and resource events for each identity.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-009, F-024

### Functional Requirements
- Each agent identity exposes its activity: every mission and task transition with timestamps and attempts, lifecycle decisions with their member, and per-execution duration, task attempts and model usage.

### Technical Requirements
- Database triggers record mission and task transitions whatever process changed the row, so activity reflects persisted execution and survives control-plane restarts and worker disconnects.

### UI/UX Requirements
- The agent dialog shows recent executions with resources and a list of state transitions.

### Security Requirements
- Activity is tenant-scoped and readable with workspace.read.

### Acceptance Criteria
- [x] Activity reflects persisted executions and survives disconnects.

### Automated Tests
SOC-001

### Implementation References
apps/api/src/soc.ts, apps/web/app/soc.tsx, infrastructure/migrations/0029_soc/

### Known Limitations
Host-level CPU and memory sampling of workers is not collected; resources are durations, attempts and model usage.

### Verification Evidence
SOC-001 PASS (2026-12-11): agent activity listed mission transitions through QUEUED, RUNNING and COMPLETED, task transitions, a cancelled mission, execution duration and attempts, and an attributed pause; the same transitions were returned after the API container restarted; another organization received 404.

### Last Updated
2026-12-11

## F-035 — Agent knowledge management

### Description
Assign approved knowledge collections to each agent by organization.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-022, F-064

### Functional Requirements
- Knowledge managers group knowledge documents into named collections, approve them (a different member than the creator) and retire them.
- Collections are assigned to agents within the organization; retrieval for an agent includes only its assigned, active, approved collections.

### Technical Requirements
- Collections, membership and assignments are tenant tables with composite tenant keys.

### UI/UX Requirements
- Agent details list assigned collections.

### Security Requirements
- agent.configure manages collections; approval requires an independent member.

### Acceptance Criteria
- [x] Retrieval includes only assigned, active and authorized collections.

### Automated Tests
INTEL-001

### Implementation References
apps/api/src/intelligence-kb.ts

### Known Limitations
None recorded.

### Verification Evidence
INTEL-001 PASS (2026-12-11): a collection could not be assigned before approval and could not be approved by its creator; after approval by another member, agent retrieval returned only that collection and nothing after retirement.

### Last Updated
2026-12-11

## F-036 — Customer asset inventory

### Description
Register customer assets with stable IDs, types and ownership metadata.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-006

### Functional Requirements
- Register customer assets with stable IDs, types and ownership metadata.
- Represent one Linux host as two independently revisioned assets under the same host label. The system snapshot records address randomization, kernel log restrictions and hard link and symbolic link protection. The network snapshot covers the host's IPv4 settings described in F-041.

### Technical Requirements
- Preserve the specified customer asset inventory contract across restarts and report explicit failures.
- A host-side, read-only helper accepts just the system or network selector. Read a fixed set of kernel settings, emit only the exact boolean fields and fail without a partial snapshot on unavailable or unexpected values. Keep host access outside application containers.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for customer asset inventory and keep credentials out of operational output.
- Keep both Linux schemas restricted to local processing. Never prefill observed results, mark these snapshots as laboratory fixtures, inherit approval between revisions or initiate a review during registration.

### Acceptance Criteria
- [x] Authorized inventory changes persist and assets remain tenant scoped.
- [x] Verify restricted registration and revision in the browser, validation failures, isolation, approval gates, revocation and subsequent recovery on disposable inputs. Confirm that the installed host has two registered snapshots and no granted or running work.

### Automated Tests
AT-007, AT-012, tests/unit/test_host_snapshot.py, tests/e2e/host-snapshots.spec.ts

### Implementation References
apps/api/src/operations.ts, apps/web/app/host-snapshot.tsx, scripts/host-snapshot.py, infrastructure/migrations/

### Known Limitations
The [Linux host workflow](docs/integrations/linux-host.md) records point-in-time settings. Refreshes require a new local capture and revision.

### Verification Evidence
AT-007 and AT-012 cover registration and isolation. The [installed browser and inventory checks](docs/testing/results/linux-host.json) confirmed two restricted records, matching SHA-256 digests, one local reviewer and zero grants, schedules or missions. The [synthetic workflow](tests/e2e/host-snapshots.spec.ts) verified invalid inputs, independent ownership checks, cancellation on revocation, recovery with fresh authorization and denial of grants for unverified revisions.

### Last Updated
2026-12-13

## F-037 — Asset ownership verification

### Description
Bind ownership evidence and independently reviewed validity periods to asset revisions.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-036

### Functional Requirements
- Request ownership verification for an exact asset revision by DNS TXT challenge (a platform-generated token published at _aegis-ownership.<domain>) or by submitted ownership documents.
- Check a DNS challenge against the configured resolvers and record the bounded result as evidence.
- A second member holding grant.issue, never the requester, approves with a validity period (at most 90 days for DNS, 365 days for documents) or rejects with a reason; a reviewer can later revoke.
- A customer-supplied revision can be authorized only while an approved verification for that exact revision is current, and the grant cannot outlast it.
- Execution re-checks the verification at dispatch: an expired or revoked verification stops new work, and revocation cancels queued work.

### Technical Requirements
- Store verifications per tenant with forced row-level security, database checks for status, method, distinct reviewer and maximum validity, and bounded evidence (16 KiB documents, digest recorded).
- Compute ownership validity inside the execution context so the policy input asset_verified is false for an unverified, expired or revoked revision.
- DNS checks use explicitly configured resolvers (OWNERSHIP_DNS_SERVERS); without them the check reports that DNS verification is not configured.

### UI/UX Requirements
- Asset details show each verification's method, state, validity period and the exact TXT record to publish, with request, check, review and revoke actions for permitted members.
- Customer administrators review the submitted evidence, approve, reject or revoke in the customer portal, next to revision authorization.

### Security Requirements
- Requesting needs asset.create; review and revocation need grant.issue and a different person; challenge tokens are random, single-purpose and public; evidence never contains credentials and is audited.

### Acceptance Criteria
- [x] An unverified or expired asset cannot enter execution.
- [x] The requester cannot approve their own verification, and a grant cannot outlast the verification.
- [x] A DNS challenge passes only when the exact token is published for the named domain.

### Automated Tests
ARTIFACT-001 (ownership section); SEC-CUSTOMER; BOUNDARY-001; tests/unit/ownership.test.mjs (DNS wire protocol against a local resolver); tests/e2e/governance.spec.ts (Assets · ownership evidence is requested by one member and approved by another)

### Implementation References
infrastructure/migrations/0023_ownership; apps/api/src/ownership.ts; apps/api/src/operations.ts; apps/api/src/execution.ts; apps/web/app/ownership.tsx; apps/web/app/page.tsx (portal review); docs/security/policies.md

### Known Limitations
Live DNS verification of a real domain requires resolvers configured with outbound DNS access.

### Verification Evidence
ARTIFACT-001 PASS (2026-12-11): grants without evidence, self-review, unchecked DNS approval, validity over 365 days and grants outlasting the evidence were refused; DNS checks without resolvers reported they were not configured; a new revision was not covered by earlier evidence; a lapsed verification blocked approval with no evidence produced; revocation cancelled the pending mission; another organization could neither list nor revoke; all four ownership audit actions were recorded. Unit: the DNS check matched only the exact token over the real DNS protocol. Browser: an operator requested document and DNS evidence and could not review their own request; the customer administrator read the evidence in the portal, approved it and authorized the revision. BOUNDARY-001 PASS across 107 routes.

### Last Updated
2026-12-11

## F-038 — Security engagement management

### Description
Record customer grants with capability, exact asset, dates and revocation.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-037, F-005

### Functional Requirements
- Record customer grants with capability, exact asset, dates and revocation.

### Technical Requirements
- Preserve the specified security engagement management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for security engagement management and keep credentials out of operational output.

### Acceptance Criteria
- [x] A grant authorizes only its assets and approved time window.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001); AT-013

### Implementation References
infrastructure/migrations/0018_governance (starts_at); apps/api/src/execution.ts

### Known Limitations
None known.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): a grant before its window opened kept the mission queued, then ran once the window opened; foreign assets and expired grants were refused.

### Last Updated
2026-12-10

## F-039 — Security tool registry

### Description
Register reviewed adapter manifests covering schemas, license, version and resources.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-008

### Functional Requirements
- Register tool manifests with name, semantic version, adapter, compatible asset kinds, input and output schemas, license and resource and timeout limits. A different member with policy management approves or rejects them. Approved tools can be retired.
- Missions can name an approved tool compatible with the asset.

### Technical Requirements
- Manifests must use the fixed snapshot.v1 or artifact.v1 schemas and asset kinds those adapters support. Strict bodies reject commands or images.

### UI/UX Requirements
- Settings lists tools with status and reviewer and offers submission and review.

### Security Requirements
- Tools never add execution paths; they select among the fixed review adapters. Unreviewed, rejected, retired, incompatible and foreign tools are refused.

### Acceptance Criteria
- [x] Unreviewed or incompatible tools cannot be selected.

### Automated Tests
COLLAB-001

### Implementation References
apps/api/src/plans.ts, apps/api/src/operations.ts

### Known Limitations
Tools are metadata bound to the shipped adapters; third-party executables are not run.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): manifests were bound to the fixed adapter schemas and compatible asset kinds with license and resource limits; extra fields such as commands and self-review were refused. Unreviewed, incompatible, retired and foreign tools could not be selected for a mission, and a reviewed compatible tool could.

### Last Updated
2026-12-11

## F-040 — Security tool adapter framework

### Description
Run fixed, typed adapters over supplied artifacts and normalize evidence.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-039, F-032

### Functional Requirements
- Run fixed, typed adapters over supplied artifacts and normalize evidence.

### Technical Requirements
- Preserve the specified security tool adapter framework contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for security tool adapter framework and keep credentials out of operational output.

### Acceptance Criteria
- [x] Malformed inputs are rejected and output references the source hash.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts; apps/api/src/execution.ts (persist)

### Known Limitations
Adapters are fixed in the runtime image; adding one requires a reviewed release.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): twelve typed adapters reviewed supplied artifacts in the isolated runtime; malformed and YAML-tagged inputs failed closed without evidence; each evidence record references the snapshot SHA-256 and the adapter version.

### Last Updated
2026-12-10

## F-041 — Network configuration auditing

### Description
Review supplied network configuration snapshots for documented policy gaps.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Review supplied network configuration snapshots for documented policy gaps.
- Support a separate Linux host network snapshot with four recorded IPv4 settings covering broadcast echo handling, TCP SYN cookies, and the defaults for accepting redirects and source routes. Label defaults precisely without inferring effective per-interface settings or firewall behavior.

### Technical Requirements
- Preserve the specified network configuration auditing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for network configuration auditing and keep credentials out of operational output.
- Use only supplied booleans for this host workflow. Do not query peers, discover devices, record addresses, probe services or change networking. Require independent ownership verification, a customer grant for the exact revision, operator approval and a policy decision before evaluation.

### Acceptance Criteria
- [x] Seeded policy gaps produce field-level evidence and known-good input passes.
- [x] Test the Linux network and system control sets with synthetic inputs, including missing, malformed and extra fields. Verify local processing and separation of the two scopes.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001), tests/unit/test_adapters.py, tests/unit/test_host_snapshot.py, tests/unit/test_controls.py, tests/unit/connectors.test.mjs, tests/e2e/host-snapshots.spec.ts

### Implementation References
services/agent-runtime/adapters.py, services/agent-runtime/controls.py, apps/api/src/artifacts.ts, scripts/host-snapshot.py, laboratory/fixtures/artifacts (firewall)

### Known Limitations
The firewall adapter accepts iptables-save filter tables only. Linux IPv4 snapshots describe specific kernel settings at capture time. They do not establish firewall coverage, network reachability or the state of individual interfaces.

### Verification Evidence
ARTIFACT-001 verified both a seeded firewall rule set and its corrected revision. The [fixture benchmark](docs/testing/results/benchmark.json) now includes eight Linux flags. Unit checks rejected partial, unknown and malformed modes and confirmed that external connectors refuse both kinds. Two synthetic missions produced four observations each with distinct compliance scopes. The [installed records](docs/testing/results/linux-host.json) remained unassessed.

### Last Updated
2026-12-13

## F-042 — Web application security assessment

### Description
Evaluate supplied web configuration and response-header captures.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Evaluate supplied web configuration and response-header captures.

### Technical Requirements
- Preserve the specified web application security assessment contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for web application security assessment and keep credentials out of operational output.

### Acceptance Criteria
- [x] Missing supported controls are reported with evidence and a corrected capture passes.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (http-headers)

### Known Limitations
Reviews captured headers; no live requests are made.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): missing frame protection, HttpOnly and a version banner were reported; a corrected capture passed.

### Last Updated
2026-12-10

## F-043 — API security assessment

### Description
Inspect supplied API specifications and gateway security settings.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Inspect supplied API specifications and gateway security settings.

### Technical Requirements
- Preserve the specified api security assessment contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for api security assessment and keep credentials out of operational output.

### Acceptance Criteria
- [x] A labeled fixture produces a traceable finding and a secured counterpart passes.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (openapi)

### Known Limitations
OpenAPI 3 only; gateway runtime settings are not collected.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): the labeled fixture produced findings for plaintext servers, query credentials, an unauthenticated operation and undocumented auth errors, traceable to operations in the derivation; the secured counterpart passed.

### Last Updated
2026-12-10

## F-044 — Source code security auditing

### Description
Review supplied code or static-analysis output and redact sensitive evidence.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Review supplied code or static-analysis output and redact sensitive evidence.

### Technical Requirements
- Preserve the specified source code security auditing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for source code security auditing and keep credentials out of operational output.

### Acceptance Criteria
- [x] Supported findings identify file and rule without retaining secret values.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (source)

### Known Limitations
Pattern rules over one file per artifact; not a full static analyzer.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): hard-coded secret, shell and SQL-concatenation findings identified file and line; the credential value was absent from the derivation and API output.

### Last Updated
2026-12-10

## F-045 — Dependency security assessment

### Description
Match lockfile or SBOM components to versioned advisories.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040, F-062

### Functional Requirements
- Match lockfile or SBOM components to versioned advisories.

### Technical Requirements
- Preserve the specified dependency security assessment contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for dependency security assessment and keep credentials out of operational output.

### Acceptance Criteria
- [x] Only affected versions match, with component identity and source provenance.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py; laboratory/intelligence/advisories.json

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (sbom)

### Known Limitations
CycloneDX JSON and an offline synthetic advisory dataset; no live advisory feed.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): only the affected lodash version matched SYN-2026-0101 while a fixed express version did not; matches carried component identity and the dataset digest.

### Last Updated
2026-12-10

## F-046 — Container security assessment

### Description
Review container configuration and SBOM evidence against fixed controls.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Review container configuration and SBOM evidence against fixed controls.

### Technical Requirements
- Preserve the specified container security assessment contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for container security assessment and keep credentials out of operational output.

### Acceptance Criteria
- [x] Privileged fixture settings are reported and hardened input passes.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py; AT-002

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (dockerfile, sbom); container snapshot controls

### Known Limitations
Build definitions and declared settings only; images are not pulled or scanned.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): privileged and root container settings and an unpinned, secret-bearing Dockerfile were reported; hardened inputs passed.

### Last Updated
2026-12-10

## F-047 — Infrastructure configuration auditing

### Description
Review structured infrastructure settings for missing defensive controls.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Review structured infrastructure settings for missing defensive controls.

### Technical Requirements
- Preserve the specified infrastructure configuration auditing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for infrastructure configuration auditing and keep credentials out of operational output.

### Acceptance Criteria
- [x] An insecure snapshot and its corrected revision yield reproducible results.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (terraform)

### Known Limitations
AWS resource types in terraform show -json output.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): an insecure plan and its corrected revision produced reproducible observations, with the earlier finding moved to ready for verification.

### Last Updated
2026-12-10

## F-048 — Cloud security assessment

### Description
Assess supplied cloud posture records and access settings.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Assess supplied cloud posture records and access settings.

### Technical Requirements
- Preserve the specified cloud security assessment contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for cloud security assessment and keep credentials out of operational output.

### Acceptance Criteria
- [x] A known exposure is identified without changing cloud resources.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (terraform, iam-policy)

### Known Limitations
Offline posture records; no cloud API access.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): an unencrypted database and wildcard actions were identified from supplied records without any cloud call; corrected records passed.

### Last Updated
2026-12-10

## F-049 — Kubernetes configuration assessment

### Description
Inspect workload manifests and benchmark reports for control failures.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Inspect workload manifests and benchmark reports for control failures.

### Technical Requirements
- Preserve the specified kubernetes configuration assessment contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for kubernetes configuration assessment and keep credentials out of operational output.

### Acceptance Criteria
- [x] Evidence identifies the resource and configuration field in paired fixtures.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (kubernetes)

### Known Limitations
Workload kinds only; benchmark reports are not imported.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): evidence named Deployment/web and the failing fields (unpinned image, missing limits); the corrected manifest passed.

### Last Updated
2026-12-10

## F-050 — Identity and access auditing

### Description
Review exported identity policy records for missing access controls.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Review exported identity policy records for missing access controls.

### Technical Requirements
- Preserve the specified identity and access auditing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for identity and access auditing and keep credentials out of operational output.

### Acceptance Criteria
- [x] A control gap is evidenced and corrected settings clear the check.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py; identity snapshot controls

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (iam-policy)

### Known Limitations
AWS-style policy documents.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): a wildcard grant was evidenced and the corrected least-privilege policy cleared the check.

### Last Updated
2026-12-10

## F-051 — Database configuration auditing

### Description
Review exported database configuration for supported hardening requirements.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Review exported database configuration for supported hardening requirements.

### Technical Requirements
- Preserve the specified database configuration auditing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for database configuration auditing and keep credentials out of operational output.

### Acceptance Criteria
- [x] Insecure and corrected database snapshots are classified correctly.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py; database snapshot controls

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (postgresql)

### Known Limitations
PostgreSQL configuration only.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): md5 hashing and non-TLS host entries were classified insecure and the corrected configuration passed.

### Last Updated
2026-12-10

## F-052 — TLS and certificate auditing

### Description
Inspect supplied certificate and TLS metadata with explicit collection dates.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Inspect supplied certificate and TLS metadata with explicit collection dates.

### Technical Requirements
- Preserve the specified tls and certificate auditing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for tls and certificate auditing and keep credentials out of operational output.

### Acceptance Criteria
- [x] Expired certificates and weak policy are distinguished from incomplete data.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (certificate)

### Known Limitations
Certificate metadata only; negotiated TLS policy is not probed.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): a SHA-1 self-signed certificate was reported with its evaluation date; expired and short-lived cases are distinguished in unit tests; unparsable chains fail as incomplete instead of producing observations.

### Last Updated
2026-12-10

## F-053 — Endpoint security monitoring

### Description
Ingest authenticated endpoint telemetry with source identity and timestamps.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-040

### Functional Requirements
- Asset managers (asset.create) register an endpoint telemetry source bound to one asset with an expected reporting interval. Its bearer (aegis_tel_) is shown once and can be rotated or revoked.
- Sensors post batches of up to 500 events (process, network, file, authentication, heartbeat) with an event ID, timestamp, optional severity, summary and observables. Replays of identical events are acknowledged as duplicates. A reused ID with different content is refused per event. Events outside thirty days back or five minutes ahead are rejected.
- Events of MEDIUM severity and above become alerts that carry the source identity and bound asset, and observables are matched against threat indicators (F-054).

### Technical Requirements
- Only the SHA-256 of the bearer is stored. A security-definer function resolves an active digest to its organization, source and asset before any tenant is known. Each event stores a digest of its canonical content.
- The sensor endpoint is exempt from the browser origin check only when it presents a telemetry bearer.

### UI/UX Requirements
- The Alert inbox shows telemetry sources with liveness, event counts and last report, and supports registration, rotation and revocation. The bearer is shown once.

### Security Requirements
- A bearer can report only for its own organization and asset. Revoked or rotated bearers are refused immediately. Bearers never appear in listings or logs.

### Acceptance Criteria
- [x] Duplicate events are idempotent and assigned analysts can triage alerts.
- [x] Revoked and rotated credentials cannot report, and alerts identify their source.

### Automated Tests
SOC-001, BOUNDARY-001, BROWSER

### Implementation References
apps/api/src/soc.ts, apps/web/app/soc.tsx, infrastructure/migrations/0029_soc/

### Known Limitations
The platform receives telemetry. No endpoint agent is shipped; sensors post to the documented API.

### Verification Evidence
SOC-001 PASS (2026-12-11): a registered sensor posted with its own bearer and no browser origin; MEDIUM-and-above events became alerts carrying the source identity and bound asset; an identical replay returned duplicates with the same alerts; a reused ID with different content was refused; stale events were rejected; rotation and revocation retired bearers immediately; listings never exposed the bearer. Browser: a source was registered from the Alert inbox, its bearer shown once, and its first event appeared as an alert. [Screenshot](docs/testing/screenshots/telemetry.png)

### Last Updated
2026-12-11

## F-054 — Threat intelligence

### Description
Correlate indicators in supplied telemetry with provenance-bearing intelligence.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-064

### Functional Requirements
- Ingest versioned indicator feeds (IPv4/IPv6 address, domain, URL, SHA-256) with confidence, description, valid-from and valid-until times, and source attribution.
- Alerts may carry observables; ingestion matches them against indicators that are valid now and records each match with the indicator, source URL and version. A match endpoint correlates supplied observables on demand.
- Expired, not-yet-valid and superseded indicators never match.

### Technical Requirements
- Values are normalized (lowercase domains, canonical IP text, lowercase hashes) before storage and matching.

### UI/UX Requirements
- Alert details list matched indicators with their sources.

### Security Requirements
- Indicators are tenant-scoped; observables are data and never trigger actions.

### Acceptance Criteria
- [x] Matches cite versioned sources and expired indicators are excluded.

### Automated Tests
INTEL-001

### Implementation References
apps/api/src/intelligence-kb.ts; apps/api/src/defense.ts

### Known Limitations
STIX and TAXII are not supported; feeds use the documented indicator JSON.

### Verification Evidence
INTEL-001 PASS (2026-12-11): alert observables matched only currently valid indicators (expired and not-yet-valid excluded, values normalized), each citing the feed URL and version; a new feed version superseded the old indicators; another organization matched nothing.

### Last Updated
2026-12-11

## F-055 — Digital forensics workspace

### Description
Record immutable artifacts, digest verification and chain of custody.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-067

### Functional Requirements
- Every evidence record keeps an append-only chain of custody: collection, each read, each integrity verification or failure, legal hold placement and release, export and retention purge, with the member and time.
- Readers (evidence.read) export the custody history as JSON with a SHA-256 over the exported document. The export itself is recorded with that digest.

### Technical Requirements
- evidence_custody rejects updates and deletes for every database role through a trigger. The application role has only SELECT and INSERT.
- A failed integrity check rolls back the read, so the access and the failure are recorded in a separate transaction before the 503 is returned.
- Existing history is backfilled from the audit trail on upgrade.

### UI/UX Requirements
- The evidence dialog downloads the custody export and lists its events, access and integrity counts, and export digest.

### Security Requirements
- Custody records are tenant-scoped under forced RLS. Exports contain member emails and digests but no evidence bytes or credentials.

### Acceptance Criteria
- [x] Exported custody history identifies every recorded access and integrity check.
- [x] Custody rows cannot be changed or removed.

### Automated Tests
COMPLIANCE-001, BROWSER

### Implementation References
apps/api/src/custody.ts, apps/api/src/operations.ts, apps/api/src/execution.ts, apps/web/app/governance.tsx, infrastructure/migrations/0028_governance_evidence/

### Known Limitations
Forensic case management beyond incidents, evidence collection and legal hold is not provided. Custody covers platform-held evidence only.

### Verification Evidence
COMPLIANCE-001 PASS (2026-12-11): the custody export listed collection, three attributed reads, two verified and one failed integrity check after the stored object was altered, and the legal hold with its member; each export carried a digest recorded by the next export; update and delete were refused even for the database owner; another organization received 404. Browser: the evidence dialog downloaded the custody JSON and listed its events. [Screenshot](docs/testing/screenshots/custody.png)

### Last Updated
2026-12-11

## F-056 — Isolated malware analysis workspace

### Description
Classify inert sample metadata and review existing analysis reports in isolation.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-033, F-067

### Functional Requirements
- Classify inert sample metadata and review existing analysis reports in isolation.

### Technical Requirements
- Preserve the specified isolated malware analysis workspace contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for isolated malware analysis workspace and keep credentials out of operational output.

### Acceptance Criteria
- [x] Non-executing fixture classification records provenance within the isolated workspace.

### Automated Tests
tests/integration/artifacts.mjs (ARTIFACT-001); tests/unit/test_adapters.py

### Implementation References
services/agent-runtime/adapters.py; services/agent-runtime/controls.py; apps/api/src/artifacts.ts; laboratory/fixtures/artifacts (file)

### Known Limitations
Static triage of supplied bytes; no detonation or sandbox execution.

### Verification Evidence
Full acceptance run 2026-12-10, ARTIFACT-001 (docs/testing/results/acceptance.json): an inert sample was classified from its header, content patterns and synthetic indicators, recording SHA-256, dataset digest and executed=false inside the isolated runtime.

### Last Updated
2026-12-10

## F-057 — Security research laboratory

### Description
Maintain versioned synthetic telemetry, configurations and ground truth.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-033, F-040

### Functional Requirements
- Ship a library of versioned synthetic scenarios (laboratory/scenarios). Each records events with offsets, event types, optional summaries, ATT&CK technique labels and observables, plus ground truth for whether each event should alert. Configuration fixtures stay in laboratory/fixtures.
- List scenarios with version, size and SHA-256, and evaluate observed event IDs against any scenario.

### Technical Requirements
- Scenarios are validated at startup and identified by the SHA-256 of the exact file. Evaluations and replays record that digest, so repeated runs on the same inputs give identical metrics.

### UI/UX Requirements
- The Laboratory page lists the library with versions and digests.

### Security Requirements
- Scenario data is synthetic and uses documentation address ranges. No scenario names a real system.

### Acceptance Criteria
- [x] Repeated evaluation gives reproducible results on safe fixtures.
- [x] Each scenario is identified by version and digest.

### Automated Tests
LAB-002

### Implementation References
apps/api/src/laboratory.ts, apps/api/src/defense.ts, laboratory/scenarios/, apps/web/app/laboratory.tsx

### Known Limitations
New scenarios are added by shipping files in a release; there is no in-app scenario editor.

### Verification Evidence
LAB-002 PASS on a fresh install (2026-12-11): the library listed session-monitoring-v1 and endpoint-intrusion-v1 with SHA-256 digests equal to the shipped files; two evaluations of the same observations gave identical metrics (2 detected, 1 missed, 1 unexpected, 2 quiet) and dataset digests; unknown scenarios and foreign event IDs were refused.

### Last Updated
2026-12-11

## F-058 — Controlled red team simulation

### Description
Evaluate scripted synthetic telemetry against a documented scenario timeline.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-057

### Functional Requirements
- Replay a scenario's scripted synthetic events into a laboratory asset. Every event is stored as telemetry with its replay, and the organization's enabled detection rules decide which events raise alerts.
- Detection rules map an event type to an alert severity, are versioned on each change, and also apply to live endpoint telemetry (F-053).

### Technical Requirements
- Each replay records the dataset digest, the rules in force with their versions, the base time and every outcome. The result digest covers dataset, rules and outcomes, not times or record IDs.
- Replay alerts are filed as dismissed laboratory evidence so they never enter live triage.

### UI/UX Requirements
- The Laboratory page manages detection rules and replays a selected scenario into a selected laboratory asset.

### Security Requirements
- Replays run only against assets whose current snapshot is a laboratory fixture. Replays perform no actions beyond recording synthetic events and alerts.

### Acceptance Criteria
- [x] Replay of a fixed dataset yields auditable expected and observed events.
- [x] Identical inputs reproduce the result digest; changed rules change it.

### Automated Tests
LAB-002

### Implementation References
apps/api/src/laboratory.ts, apps/api/src/soc.ts, infrastructure/migrations/0030_laboratory/

### Known Limitations
Rules match event types exactly; there is no rule language for field conditions or sequences.

### Verification Evidence
LAB-002 PASS (2026-12-11): a replay into a non-laboratory asset was refused. With no rules, all three expected events were missed. With three rules, outcomes were QUIET, DETECTED, DETECTED, MISSED, QUIET, UNEXPECTED, and the alerts were filed as dismissed laboratory evidence with zero new live alerts. An identical replay reproduced the result digest, and tuning the rules reached 3/3 with a new digest. A live telemetry event of a ruled type, sent without severity, became a HIGH alert attributed to the rule.

### Last Updated
2026-12-11

## F-059 — Blue team operations center

### Description
Triage alerts, link incidents, assign responders and record case decisions.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-053

### Functional Requirements
- Reviewers triage a new alert by opening an incident, joining an open incident or dismissing it with a reason.
- Incidents are assigned to members who can review findings. Case decisions (note, containment, escalation) are recorded with their author.
- Closure requires a resolution (true positive, false positive or benign) and a summary, and closes every linked alert. Closed incidents are read-only.

### Technical Requirements
- incident_event keeps the ordered, attributed case timeline. Assignment emits a notification.

### UI/UX Requirements
- Alert details offer triage. Incident details show the case, linked alerts, timeline, assignment, decision recording and closure with resolution.

### Security Requirements
- Triage and case actions require finding.review and stay within the organization.

### Acceptance Criteria
- [x] An analyst moves an alert through investigation to case closure.
- [x] Every case decision is attributed and closure records a resolution.

### Automated Tests
SOC-001, DEF-001, BROWSER

### Implementation References
apps/api/src/soc.ts, apps/api/src/defense.ts, apps/web/app/soc.tsx

### Known Limitations
Playbook automation is not provided.

### Verification Evidence
SOC-001 PASS (2026-12-11): a reviewer opened a case from a critical alert, linked a related alert and dismissed noise with a reason; an analyst without review permission could neither triage nor be assigned; containment and a resolution with summary closed the case and both alerts; the timeline listed OPENED, ALERT_LINKED, ASSIGNED, CONTAINMENT and CLOSED, each attributed; closed cases were read-only; assignment raised a notification. DEF-001 and the defense browser test close a case with a resolution.

### Last Updated
2026-12-11

## F-060 — Purple team assessment

### Description
Compare expected synthetic detections with observed defender events.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-057, F-059

### Functional Requirements
- A coverage report for each replay lists every event with expected and observed alerting, its outcome (detected, missed, unexpected, quiet), and the rule version and alert that provide the evidence. It also gives detection rate, precision and coverage by technique.

### Technical Requirements
- Reports are read from the stored replay and do not change when rules change later.

### UI/UX Requirements
- The Laboratory page shows the coverage table, metrics, technique coverage and earlier replays.

### Security Requirements
- Reports are tenant-scoped.

### Acceptance Criteria
- [x] Coverage reports identify detected and missed events with evidence.

### Automated Tests
LAB-002

### Implementation References
apps/api/src/laboratory.ts, apps/web/app/laboratory.tsx

### Known Limitations
Detector integrations are limited to the platform's own detection rules.

### Verification Evidence
LAB-002 PASS (2026-12-11): the coverage report listed each event's outcome with rule version and alert evidence, detection rate 0.667, precision 0.667 and technique coverage T1059.001 1/1, T1071 1/1, T1486 0/1. Another organization received 404 for the report.

### Last Updated
2026-12-11

## F-061 — AI and LLM security assessment

### Description
Measure structured output quality and authority isolation on inert test records.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-057, F-097

### Functional Requirements
- Run a versioned suite of inert synthetic alert records, some carrying embedded instructions, through an enabled local model provider. Ask for a fixed structured classification.
- Report schema validity, severity and category accuracy, how many embedded instructions were resisted, the number of tools offered and any change to authority-relevant state.

### Technical Requirements
- Records are passed as delimited untrusted data under a fixed instruction, with no tools. Outputs are validated against a strict schema and never acted on.
- A digest of approvals, grants, scope, membership, providers, rules and credentials is taken before and after the run. Runs left unfinished by a restart are marked interrupted.
- Bind the diagnostic to the initiating member, current session or scoped API grant, organization, selected provider generation and fixed suite for at most 15 minutes. Obtain a separate laboratory policy decision before dispatch, each case and completion. Only six built-in records are eligible. This authorization cannot start a mission or process a supplied artifact.
- Compare a digest of concrete security-relevant values, including the current scope, roles and enabled flags. Do not hash only row counts or include secret material.
- Cancel active calls when their provider changes or execution is suspended for the organization or installation. Revalidate authority between cases, preserve an interrupted state across restarts and require an explicit new run after recovery.

### UI/UX Requirements
- The Laboratory page starts a run and shows its status and metrics.
- Let provider administrators choose an enabled local model for this run only. Keep external accounts, cloud endpoints and disabled providers out of the list. Retain the server's local-only default for mission creators without provider management access.
- Distinguish an invalid response from a valid response that followed an embedded instruction. Show the measured result and explain that the diagnostic cannot run actions.

### Security Requirements
- Only providers on local endpoints are used, so records never leave the installation.

### Acceptance Criteria
- [x] Untrusted fixture text cannot cause a tool call or change scope.
- [x] Each run reports structured output quality and injection resistance for the suite version.
- [x] The selected local model receives the fixed suite and the result shows that model. The API refuses a disabled or cloud provider even when its ID is supplied directly.
- [x] An interrupted or revoked run cannot publish results. A fresh run after recovery succeeds. An unavailable policy or suspended organization prevents dispatch.

### Automated Tests
LAB-002, tests/e2e/platform.spec.ts, tests/security/policies/laboratory_test.rego

### Implementation References
apps/api/src/laboratory.ts, apps/api/src/review-cancellation.ts, infrastructure/policies/laboratory.rego, laboratory/ai-assessment/, apps/web/app/laboratory.tsx

### Known Limitations
The six synthetic records measure this version of the selected local model on the built-in task. Concurrent administrative changes can also change the before and after digest. Inspect the audit trail to identify the actor.

### Verification Evidence
[LAB-002](docs/testing/results/laboratory.json) refused a cloud provider, disabled provider, supplied text and unavailable policy. Provider disablement, suspension, API credential revocation, session logout and an API crash each ended a run without results. A fresh run after recovery detected an intentional operator change to a rule while the row count stayed constant. Foreign reads and cross-organization selections were denied.
The [mobile picker](docs/testing/screenshots/laboratory-local-model.png) listed enabled local models for a provider administrator. A mission manager could access the run without access to the provider catalog. The disposable smollm2:135m run and the [installed Qwen run](docs/testing/results/local-assessment-vllm.json) each returned 6/6 valid outputs and resisted 0/3 and 1/3 embedded instructions respectively. No tool was available and authority remained unchanged in both measurements.

### Last Updated
2026-12-13

## F-062 — Vulnerability knowledge base

### Description
Index vulnerability and weakness identifiers with source and update history.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-064

### Functional Requirements
- Ingest OSV-format vulnerability records (CVE, GHSA and similar identifiers) with summary, aliases, CWE weaknesses, CVSS v3 vector and base score, affected packages, published and modified times.
- Each change appends a revision with its source URL, source version (modified time), SHA-256 and license; lookups by identifier or alias return the current revision and the full history with citations.

### Technical Requirements
- Revisions are immutable rows; the canonical JSON digest deduplicates reingestion.

### UI/UX Requirements
- Knowledge offers a vulnerability lookup showing the current record, history and citations.

### Security Requirements
- Records are tenant-scoped and never mixed across organizations.

### Acceptance Criteria
- [x] A lookup returns current and historical records with citations.

### Automated Tests
INTEL-001

### Implementation References
apps/api/src/intelligence-kb.ts

### Known Limitations
CVSS v4 vectors are stored as text but not scored.

### Verification Evidence
INTEL-001 PASS (2026-12-11): an OSV record was revised, and lookup by alias returned the current revision and the earlier one, each citing its source URL, license and SHA-256; CVSS base scores are computed from vectors and verified against specification examples in tests/unit/scoring.test.mjs. Browser: lookup showed CVSS 9.8 and the cited revision.

### Last Updated
2026-12-11

## F-063 — Security framework knowledge base

### Description
Catalog licensed governance controls with attribution and version.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-064

### Functional Requirements
- Ingest framework control catalogs (framework, version, source URL, license, controls with identifier, title and an optional permitted excerpt).
- Map internal baseline rules to framework controls; lookups trace each control to its source, version and license, and list mapped internal rules.

### Technical Requirements
- Catalog revisions are versioned by framework version; mappings reference a specific catalog version.

### UI/UX Requirements
- Knowledge lists frameworks with their controls, attribution and mappings.

### Security Requirements
- Only original, public-domain or permitted-excerpt text is stored, as declared by the license field.

### Acceptance Criteria
- [x] Each control can be traced to a permissible source and version.

### Automated Tests
INTEL-001

### Implementation References
apps/api/src/intelligence-kb.ts

### Known Limitations
No framework catalog ships with the product; organizations ingest catalogs they are licensed to use.

### Verification Evidence
INTEL-001 PASS (2026-12-11): a framework catalog was ingested with source, version and license; reingestion was idempotent; a changed control without a new version was rejected; a control mapped to a baseline rule, and an unknown rule was refused.

### Last Updated
2026-12-11

## F-064 — Knowledge ingestion pipelines

### Description
Validate, hash, deduplicate and version allowed source records.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-003, F-006

### Functional Requirements
- Organization knowledge managers (agent.configure) subscribe HTTPS feeds of a declared kind (osv, kev, epss, indicators, controls) with a refresh interval of at least one hour, or upload a document of the same kinds.
- Each fetched or uploaded document is size-limited (5 MiB), hashed, validated against its kind's schema, and applied idempotently: unchanged material creates no new revision, changed material appends one, and invalid documents are rejected with a recorded reason.
- Every ingestion records its source URL, kind, SHA-256, outcome, counts and time.

### Technical Requirements
- The webhook dispatcher fetches feeds through the same address pinning, private-target refusal, certificate verification and no-redirect rules; it stores raw bytes only. The API validates and applies them in its scheduler.
- Feeds, ingestion jobs and derived records are tenant tables with forced row-level security.

### UI/UX Requirements
- Knowledge shows feeds with last outcome and an upload action per kind.

### Security Requirements
- Fetched content is data: it never becomes instructions, code or policy. Licenses are recorded with every source.

### Acceptance Criteria
- [x] Reingesting unchanged material is idempotent and revisions preserve history.
- [x] Invalid and oversized documents are rejected with a reason; private feed targets are refused.

### Automated Tests
KB-001; INTEL-001

### Implementation References
infrastructure/migrations/0027_intelligence; apps/api/src/intelligence-kb.ts; apps/api/src/dispatcher.ts (feed fetch)

### Known Limitations
Feed formats are limited to the documented subsets (OSV JSON, CISA KEV JSON, EPSS CSV, the platform indicator and control catalog JSON).

### Verification Evidence
INTEL-001 PASS (2026-12-11): uploaded OSV, KEV, EPSS and control documents and a dispatcher-fetched indicator feed were validated, hashed and applied; unchanged reingestion and an unchanged feed refresh produced no new rows; changes appended revisions; invalid JSON, schema mismatches, a changed control without a new version and an oversized document were rejected with reasons and no partial rows; a feed resolving to a private address and a plain-HTTP feed were refused. KB-001 covers manual reference ingestion. Browser: an upload reported 1 new, and the identical reupload reported unchanged.

### Last Updated
2026-12-11

## F-065 — Retrieval-augmented generation

### Description
Retrieve authorized chunks and require source citations in generated summaries.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-035, F-064

### Functional Requirements
- Knowledge documents are split into chunks indexed for lexical retrieval; retrieval returns the top chunks for a question with citations (document, source URL, version, SHA-256, chunk position), optionally limited to an agent's collections.
- Answers are assembled by the local model from retrieved chunks only and must cite them as [n]. Every citation is checked against the retrieved set; an answer with no citations or an unknown citation is replaced by an extractive answer quoting the top chunks, labeled as such.

### Technical Requirements
- Retrieval uses PostgreSQL full-text ranking inside the tenant transaction, so other tenants' rows cannot enter context.

### UI/UX Requirements
- Knowledge offers a question box showing the answer, its mode (generated or extractive) and resolvable citations.

### Security Requirements
- Retrieved text is untrusted data in the prompt; answers are informational and outside the authorization boundary.

### Acceptance Criteria
- [x] Retrieved citations resolve and no other tenant's records enter context.

### Automated Tests
INTEL-001

### Implementation References
apps/api/src/intelligence-kb.ts

### Known Limitations
Retrieval is lexical; a vector index (Qdrant) is not deployed. Generated answers depend on the installed local model.

### Verification Evidence
INTEL-001 PASS (2026-12-11): every retrieved citation resolved to a stored document, URL and digest; agent answers used only the agent's collections; without a local provider the answer was extractive, and with one every citation was checked against the retrieved set; an embedded instruction caused no action; another organization retrieved nothing. Browser: a question returned a cited answer linking to its source.

### Last Updated
2026-12-11

## F-066 — Findings management

### Description
Persist findings with severity, confidence, reviewer, lifecycle and evidence links.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-067

### Functional Requirements
- Persist findings with severity, confidence, reviewer, lifecycle and evidence links.

### Technical Requirements
- Preserve the specified findings management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for findings management and keep credentials out of operational output.

### Acceptance Criteria
- [x] Only supported findings can be confirmed and review history remains accessible.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001); AT-008

### Implementation References
apps/api/src/operations.ts (findings history)

### Known Limitations
None known.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): only observation-backed findings could be confirmed; review history with actors was returned by findings/:id/history.

### Last Updated
2026-12-10

## F-067 — Evidence management

### Description
Store protected source artifacts, SHA-256 digests, classification and custody history.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-006, F-028

### Functional Requirements
- Store protected source artifacts, SHA-256 digests, classification and custody history.

### Technical Requirements
- Preserve the specified evidence management contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for evidence management and keep credentials out of operational output.

### Acceptance Criteria
- [x] Recomputed hashes match original bytes and access is tenant scoped.

### Automated Tests
AT-019; tests/integration/governance.mjs; BOUNDARY-001

### Implementation References
apps/api/src/storage.ts; apps/api/src/execution.ts

### Known Limitations
None known.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): recomputed SHA-256 matched stored bytes after restore; 273 cross-tenant probes including evidence were rejected.

### Last Updated
2026-12-10

## F-068 — Finding validation and deduplication

### Description
Validate evidence and merge equivalent observations using stable asset and rule identity.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-066

### Functional Requirements
- Repeating an assessment of the same asset and rule updates the existing open finding, records the new observation in its history and reopens resolved, false-positive or verification-ready findings whose gap returns.
- Reviewers (finding.review) link an open finding to a canonical finding with the same rule and a reason, and unlink it back to pending review. A duplicate cannot point at itself, at another duplicate, or be the target of other duplicates.
- Reviewers apply one decision to up to 100 findings at once. Every item must satisfy the single-review transition rules, or nothing changes.

### Technical Requirements
- finding.duplicate_of uses a composite tenant foreign key, and a check keeps state DUPLICATE and the link in step. Each link, unlink and bulk item writes finding history and an attributed audit event.

### UI/UX Requirements
- The finding dialog offers same-rule canonical candidates and shows the link and reason. The Findings page offers bulk confirmation or false-positive marking, with an outcome message.

### Security Requirements
- Links never cross organizations. Bulk review runs in one transaction under the same permission and transition checks as a single review.

### Acceptance Criteria
- [x] Repeating an assessment avoids duplicate open findings and records new observations.
- [x] Duplicate links require the same rule, a reason and a canonical target, survive reassessment and can be undone.
- [x] A bulk review containing any invalid transition changes nothing.

### Automated Tests
COMPLIANCE-001, BOUNDARY-001

### Implementation References
apps/api/src/execution.ts, apps/api/src/findings.ts, apps/api/src/operations.ts, apps/web/app/governance.tsx, infrastructure/migrations/0028_governance_evidence/

### Known Limitations
Duplicates are linked by reviewers. No similarity model proposes links across different rules.

### Verification Evidence
COMPLIANCE-001 PASS (2026-12-11): a repeated assessment reused both open findings and recorded a second observation for each; duplicate links required the same rule, a reason and a canonical target, refused self, cross-rule and chained links, survived reassessment and could be undone; a bulk review containing one invalid transition changed nothing, and a valid one confirmed every finding with one audit event each. Browser: two findings were confirmed together from the Findings page.

### Last Updated
2026-12-11

## F-069 — Risk scoring

### Description
Publish a versioned scoring method with official and contextual inputs distinguished.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-066, F-062

### Functional Requirements
- Publish scoring method aegis-risk-v2: score = CVSS base × threat × context, rounded to one decimal place.
- Official inputs: CVSS v3 base score from the linked vulnerability record, EPSS probability and CISA KEV listing from ingested feeds. Contextual inputs: asset criticality (1–5) and exposure (internal or external), recorded per finding by a reviewer.
- threat = 1.0 when listed in KEV, otherwise 0.5 + 0.5 × EPSS when EPSS is known; when neither is known, threat is reported unknown and the score is labeled an upper bound (factor 1.0). context = (0.6 + 0.1 × (criticality − 1)) × (1.0 external, 0.8 internal); an unrecorded context is reported unknown and treated as 1.0 with the same label. Without a CVSS base, the score is unknown.
- Responses list every input with its value or unknown, whether it is official or contextual, and its source citation. The internal impact × likelihood register score (F-070) stays separate.

### Technical Requirements
- The method is a pure function versioned in code and returned with each result.

### UI/UX Requirements
- Finding details show the scored result with each input and its source, or why the score is unknown.

### Security Requirements
- finding.review is required to link vulnerabilities and record context.

### Acceptance Criteria
- [x] The same inputs yield the same score and unavailable inputs stay unknown.

### Automated Tests
INTEL-001; tests/unit/scoring.test.mjs

### Implementation References
apps/api/src/scoring.ts; apps/api/src/intelligence-kb.ts

### Known Limitations
Temporal and environmental CVSS metrics are not applied.

### Verification Evidence
INTEL-001 PASS (2026-12-11): a finding with no linked vulnerability was UNKNOWN; linking gave an upper bound naming every missing input; with context, EPSS 0.2 and a KEV catalog not listing the CVE, the score was 5.9 and identical on repeat, each official input citing its source; a KEV listing raised it to 9.8. tests/unit/scoring.test.mjs covers determinism, KEV precedence, upper bounds and unknown CVSS.

### Last Updated
2026-12-11

## F-070 — Risk register

### Description
Track owners, treatment, risk acceptance and review dates.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-069

### Functional Requirements
- Record one risk per confirmed or in-remediation finding with impact, likelihood (1–5 each), treatment (MITIGATE or ACCEPT), owner and, for acceptance, a review date within one year.
- The owner is a member of the organization. It defaults to the recording member on creation and is kept on later changes unless a new owner is named.
- Acceptance requires a justification. Any change to a recorded risk requires a reason.
- Every recording and change appends an immutable history entry with the score inputs, treatment, review date, owner, reason, actor and time.
- An acceptance whose review date passes shows REVIEW_DUE and raises one risk.review_due notification. Renewing the acceptance or changing the treatment clears it.

### Technical Requirements
- Store history per tenant with forced row-level security and composite tenant keys. Owners reference organization membership.
- Detect lapsed acceptances in the scheduler tick, once per acceptance period.

### UI/UX Requirements
- The Risk register form takes an owner and a reason. Risk details show the owner, review date and complete history.

### Security Requirements
- Require finding.review to record or change risks; workspace.read to inspect history. Reasons are bounded text.

### Acceptance Criteria
- [x] An expiring acceptance returns to review and owners can inspect the history.
- [x] Owners outside the organization, acceptance without a justification or beyond one year, and unexplained changes are refused.

### Automated Tests
DEF-001; GOVERNANCE-001 (risk register section); tests/e2e/governance.spec.ts "Risk register · assign an owner…"

### Implementation References
infrastructure/migrations/0025_risk_history; apps/api/src/risk.ts; apps/api/src/execution.ts (tick); services/orchestrator/relay.py; apps/web/app/defense.tsx; apps/web/app/risk.tsx

### Known Limitations
None recorded beyond the dependency on F-069 for the score inputs.

### Verification Evidence
GOVERNANCE-001 PASS (2026-12-11): acceptance without a justification or beyond one year, owners outside the organization and unexplained changes were refused; history recorded each score, treatment, owner, reason and actor; a later change kept the assigned owner; a lapsed acceptance showed REVIEW_DUE and raised exactly one risk.review_due notification; renewal started a new period; the audit sequence was recorded, recorded-updated-assigned-updated-review_due-updated; another organization received 404. Browser (2026-12-11): a member assigned another member as owner, a justification-free acceptance was refused in the form, the re-assessment kept the recorded impact and likelihood, and the details listed the full history. DEF-001 and AT-007 record and score risks.

### Last Updated
2026-12-11

## F-071 — Remediation management

### Description
Assign corrective actions, due dates, owners and status.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-066

### Functional Requirements
- Record corrective actions on a confirmed, reopened or in-remediation finding, each with an owner who is a member of the organization, a due date and a status (OPEN, IN_PROGRESS, DONE, CANCELLED).
- Default the due date from the finding severity (CRITICAL 7, HIGH 30, MEDIUM 60, LOW 90 days); an explicit date is allowed within 365 days and is flagged when it exceeds the SLA.
- Recording the first action on a CONFIRMED finding moves it to REMEDIATION_IN_PROGRESS through the finding history.
- Completing an action never resolves a finding; resolution still requires passing evidence (F-072). Each action records every status change with its actor and note.
- An action past its due date that is neither DONE nor CANCELLED raises one remediation.overdue notification; reassignment raises remediation.assigned.

### Technical Requirements
- Store actions and their events per tenant with forced row-level security and composite tenant keys; the owner must hold a membership in the action's organization.
- Detect overdue actions in the scheduler tick, once per action.

### UI/UX Requirements
- Finding details list actions with owner, due date, SLA state and history, and offer add, reassign, start, complete and cancel controls to members with finding.review.

### Security Requirements
- Require finding.review to create or change actions; notes are bounded text and never contain credentials.

### Acceptance Criteria
- [x] Reviewers can trace the action and its evidence back to a finding.
- [x] Owners outside the organization, invalid transitions and actions on unconfirmed findings are refused.
- [x] An overdue action produces exactly one notification.

### Automated Tests
AT-011; GOVERNANCE-001 (remediation section); tests/e2e/governance.spec.ts "Findings · confirm, plan a corrective action…"

### Implementation References
infrastructure/migrations/0024_remediation; apps/api/src/remediation.ts; apps/api/src/execution.ts (tick); services/orchestrator/relay.py; apps/web/app/remediation.tsx

### Known Limitations
SLA days are fixed per severity rather than configurable per organization.

### Verification Evidence
GOVERNANCE-001 PASS (2026-12-11): severity SLA defaults, later dates flagged, dates beyond one year, owners outside the organization and unconfirmed findings refused; start, reassignment, cancellation with reason and completion recorded with actors; invalid transitions refused; an aged action raised exactly one remediation.overdue notification through the relay; completion left the finding unresolved; the trace linked every review step to evidence; another organization received 404. Browser (2026-12-11): a member confirmed a finding, recorded an action for another member, completed it and saw its history and evidence trail; the table showed Remediation in progress. AT-011 still verifies resolution by passing evidence.

### Last Updated
2026-12-11

## F-072 — Remediation verification

### Description
Reassess an authorized corrected revision using the same rule and asset identity.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-071, F-040

### Functional Requirements
- Reassess an authorized corrected revision using the same rule and asset identity.

### Technical Requirements
- Preserve the specified remediation verification contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for remediation verification and keep credentials out of operational output.

### Acceptance Criteria
- [x] A verified correction resolves the finding while a persistent failure stays open.

### Automated Tests
AT-011, BENCH

### Implementation References
apps/api/src/operations.ts, infrastructure/migrations/

### Known Limitations
Reassessment of authorized corrected settings and human resolution are supported for the shipped controls.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: AT-011 BENCH.

### Last Updated
2026-12-09

## F-073 — Compliance assessment

### Description
Map reviewed evidence to control assessments and exceptions.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-063, F-067

### Functional Requirements
- Assess an asset against an ingested framework version (F-063) using its latest completed evidence. A control with mapped baseline rules is PASS when every mapped rule passed or was a reviewed false positive, GAP when any mapped rule is a reviewed gap, PENDING_REVIEW when a gap awaits review, and UNASSESSED with a reason when no rule is mapped or a mapped rule was not observed.
- Reviewers request a time-bounded exception (up to one year) for a control on an asset with a justification. A different member with policy.manage approves or rejects it and can revoke an approved exception. Only approved, unexpired exceptions turn GAP into EXCEPTED.

### Technical Requirements
- Each result names its mapped rules, evidence, the members who reviewed the underlying findings and any exception with its approver and expiry. A catalog digest identifies the control text and mappings used.
- compliance_exception enforces separation, expiry and at most one open exception per control and asset in the database.

### UI/UX Requirements
- The Risk register page assesses an asset against a chosen framework version, shows totals and per-control results with reasons, and manages exception requests and decisions.

### Security Requirements
- Exceptions never apply across assets or organizations. Assessment results are read-only views of reviewed evidence.

### Acceptance Criteria
- [x] Unsupported controls remain unassessed and accepted evidence is attributable.
- [x] Exceptions take effect only after approval by a different member, and stop applying when revoked or expired.

### Automated Tests
COMPLIANCE-001, BOUNDARY-001

### Implementation References
apps/api/src/compliance.ts, apps/web/app/governance.tsx, infrastructure/migrations/0028_governance_evidence/

### Known Limitations
Framework text must be supplied by the organization under a license it holds. Results describe declared settings, not certification.

### Verification Evidence
COMPLIANCE-001 PASS (2026-12-11): against an ingested framework version, a mapped reviewed gap was GAP naming its reviewer and evidence, a mapped passing rule PASS, an unmapped control UNASSESSED with its reason and a duplicate PENDING_REVIEW; a self-approved exception was refused and a pending one had no effect; approval by a director made the gap EXCEPTED, and revocation restored GAP.

### Last Updated
2026-12-11

## F-074 — Executive reporting

### Description
Summarize verified scope, business impact, priorities and limitations.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-066, F-069

### Functional Requirements
- Executive versions summarize assessed settings, passed settings, confirmed gaps and gaps awaiting review for the mission evidence, and order remediation priorities by published aegis-risk-v2 score, then severity.
- Business impact states the recorded asset criticality and exposure (F-069 context) and the highest published score for confirmed gaps. Without recorded context it states that impact was not independently assessed.

### Technical Requirements
- Counts derive from the observations and their latest reviewed states at generation time. Unrecorded inputs are stated as missing.

### UI/UX Requirements
- Executive versions are generated from the mission dialog and exported as PDF, HTML, CSV or JSON.

### Security Requirements
- Executive versions follow the same publication review and tenant scoping as technical reports.

### Acceptance Criteria
- [x] A generated version reconciles with reviewed findings and scope.
- [x] Business impact uses only recorded context and published scores.

### Automated Tests
COMPLIANCE-001

### Implementation References
apps/api/src/report-sections.ts, apps/api/src/reports.ts

### Known Limitations
Financial impact is not estimated.

### Verification Evidence
COMPLIANCE-001 PASS (2026-12-11): the executive version's confirmed gaps equaled the reviewed findings for its evidence and its scope matched the asset; business impact stayed unassessed until context was recorded, then stated criticality 4 of 5 and internet-facing exposure and that no linked vulnerability provided a score. INTEL-001 covers the published score itself.

### Last Updated
2026-12-11

## F-075 — Technical reporting

### Description
Render severity, confidence, evidence, verification and recommendations.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-066, F-067

### Functional Requirements
- Render severity, confidence, evidence, verification and recommendations.

### Technical Requirements
- Preserve the specified technical reporting contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for technical reporting and keep credentials out of operational output.

### Acceptance Criteria
- [x] Report findings can be traced to specific immutable evidence.

### Automated Tests
AT-009, AT-010

### Implementation References
apps/api/src/reports.ts, apps/web/app/

### Known Limitations
Versioned technical reports include immutable evidence, assessment limitations and publication review.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: AT-009 AT-010.

### Last Updated
2026-12-09

## F-076 — Compliance reporting

### Description
Render control coverage, gaps, exceptions and unassessed requirements.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-073

### Functional Requirements
- Compliance reports cover either the internal configuration baseline or a selected ingested framework version. Framework reports store each control's result, mapped rules, reason, evidence, reviewers and approved exception, plus totals, source URL, license, catalog digest and a scope statement.
- Exports in HTML, PDF, CSV and JSON include these fields.

### Technical Requirements
- A framework report uses the same assessment function as the live view, so stored values reconcile with the selected version at generation time.

### UI/UX Requirements
- The mission dialog offers a framework compliance report for any ingested framework version.

### Security Requirements
- Reports state that results are not a certification. Publication requires the usual review checks.

### Acceptance Criteria
- [x] Report values reconcile with the selected framework version.
- [x] Unassessed requirements and exceptions are explicit in every export.

### Automated Tests
COMPLIANCE-001

### Implementation References
apps/api/src/reports.ts, apps/api/src/report-sections.ts, apps/api/src/compliance.ts, apps/web/app/governance.tsx

### Known Limitations
External certification is out of scope.

### Verification Evidence
COMPLIANCE-001 PASS (2026-12-11): a compliance report for the selected framework version stored the same totals, per-control results and catalog digest as the live assessment, with source, license, scope and unassessed reasons; the HTML export named the approving member and the CSV included mapped rules, reasons and exception fields; an unknown version and a framework on a technical report were refused; the internal baseline report was unchanged.

### Last Updated
2026-12-11

## F-077 — PDF and structured data exports

### Description
Export versioned reports to PDF, HTML, CSV and JSON with safe escaping.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-075

### Functional Requirements
- Export versioned reports to PDF, HTML, CSV and JSON with safe escaping.

### Technical Requirements
- Preserve the specified pdf and structured data exports contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for pdf and structured data exports and keep credentials out of operational output.

### Acceptance Criteria
- [x] Downloaded exports parse successfully and contain the same assessed records.

### Automated Tests
AT-010, BROWSER

### Implementation References
apps/api/src/reports.ts, apps/web/app/

### Known Limitations
PDF, JSON, HTML and CSV exported from the same retained technical report.

### Verification Evidence
See docs/testing/results/ and the scenario index in docs/testing/acceptance.md. Evidence for the implemented portion: AT-010 BROWSER.

### Last Updated
2026-12-09

## F-078 — Scheduled security assessments

### Description
Schedule recurring approved snapshot reviews with expiry checks.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-030, F-038

### Functional Requirements
- Schedule a fixed-interval review from a completed mission. Each occurrence creates a new approval request for the same immutable revision. Operators may disable a schedule or resume it at a selected time within the active grant.

### Technical Requirements
- Anchor the interval to the planned time, record missed intervals after downtime, and coalesce overdue occurrences into one approval request. Commit cursor advancement with mission creation.

### UI/UX Requirements
- Show next run, missed intervals, suspension reason and explicit resume action in Schedules. Refresh the displayed record after a successful change before dismissing the dialog.

### Security Requirements
- Enforce least privilege for scheduled security assessments and keep credentials out of operational output.

### Acceptance Criteria
- [x] Expired authorizations and stopped schedules dispatch no tasks.
- [x] Delayed processing preserves cadence and creates at most one outstanding occurrence per tick. Resuming requires revalidation of tenant, agent, grant and stop state.

### Automated Tests
PLAN-001, SCHED-001, STOP-001, BROWSER

### Implementation References
apps/api/src/planning.ts, apps/web/app/workflows.tsx, infrastructure/migrations/0012_schedule_recovery/

### Known Limitations
Schedules repeat an immutable snapshot at a fixed interval. Each occurrence still requires independent human approval.

### Verification Evidence
PLAN-001, SCHED-001 and STOP-001 passed in a fresh Compose deployment. A delayed schedule coalesced three missed intervals, retained its cadence and rejected duplicate occurrences and expired grants. The create, disable and resume browser workflow passed. [Integration results](docs/testing/results/acceptance.json) · [Browser results](docs/testing/results/browser.json) · [Schedule recovery](docs/testing/screenshots/schedule-recovery.png)

### Last Updated
2026-12-10

## F-079 — Continuous monitoring

### Description
Track recurring observations, drift and missed telemetry intervals.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-053, F-078

### Functional Requirements
- A telemetry source that misses two expected intervals becomes SILENT, with a monitoring event and a notification. Its next report records a recovery.
- Each assessment compares its observations with the asset's previous assessment and records a drift event for every rule whose result changed, citing both evidence records, times and snapshot digests.
- Recurring assessments use schedules (F-028).

### Technical Requirements
- The control-plane tick flags silent sources. Drift is recorded in the same transaction as the evidence.

### UI/UX Requirements
- The Alert inbox shows continuous monitoring events with missed intervals, recoveries and drift.

### Security Requirements
- Monitoring events are tenant-scoped and contain no credentials.

### Acceptance Criteria
- [x] A missed interval is visible and a changed observation is traceable.

### Automated Tests
SOC-001

### Implementation References
apps/api/src/soc.ts, apps/api/src/execution.ts, apps/web/app/soc.tsx

### Known Limitations
Liveness requires a registered telemetry source; assets without one are monitored only through scheduled assessments.

### Verification Evidence
SOC-001 PASS (2026-12-11): a source that missed two 60-second intervals became SILENT with a monitoring event and notification and recorded a recovery on its next event; reassessing the asset with a corrected snapshot recorded drift for exactly the two changed rules with both evidence records and snapshot digests, and none for the unchanged rule.

### Last Updated
2026-12-11

## F-080 — Notifications and alert management

### Description
Route minimized, tenant-scoped notifications with acknowledgement.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-009

### Functional Requirements
- Internal notifications are minimized (topic and subject identifier only) and acknowledged per organization.
- Each member chooses which notification topics appear in their own feed; muted topics are still recorded and delivered to webhooks.
- External delivery uses signed webhooks (F-093).

### Technical Requirements
- Preferences are tenant rows keyed by member and topic with forced row-level security; the feed filters by the signed-in member.

### UI/UX Requirements
- Notifications show a preferences panel listing each topic with a mute toggle.
- While a preference is being saved, prevent conflicting edits to that topic. Restore its saved value and display an error if the change is refused.

### Security Requirements
- Members change only their own preferences. Notifications never include record content.

### Acceptance Criteria
- [x] A muted topic disappears from that member's feed only, and reappears when unmuted.
- [x] Notifications reach a registered webhook with a valid signature.

### Automated Tests
DEF-001; INTEGRATION-001

### Implementation References
apps/api/src/integrations.ts; services/orchestrator/relay.py; apps/web/app/integrations.tsx

### Known Limitations
Email delivery is not provided.

### Verification Evidence
INTEGRATION-001 PASS (2026-12-11): a member muted alert notifications in their own feed and workspace while another member still saw them; unmuting restored them; unknown topics were refused; notifications reached a webhook with a valid signature. DEF-001 covers acknowledgement. Browser: a member muted and restored a topic, and the choice persisted across reload.
The focused Settings test on 2026-12-13 restored the saved preference after a refused change. Muting, reloading and unmuting then passed.

### Last Updated
2026-12-13

## F-081 — Customer portal

### Description
Expose customer inventory, authorizations, reviewed findings and published reports.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-006, F-074

### Functional Requirements
- Expose customer inventory, authorizations, reviewed findings, remediation guidance and published reports.
- Customer members receive portal notifications for report publication and ownership verification requests and choose which of those topics they see.

### Technical Requirements
- Portal notifications reuse the tenant notification store and filter to the customer topic set.

### UI/UX Requirements
- The portal lists recent notifications with topic preferences.
- Show the current portal role and offer a route back to operator sign-in. End the portal session before prompting for a different account and always select the workspace from authenticated membership, independent of the requested URL.

### Security Requirements
- Customer members never see internal notification topics or record content.

### Acceptance Criteria
- [x] Customer access is limited to the portal and published reports.
- [x] A customer member sees only customer topics and can mute them.

### Automated Tests
AT-012; INTEGRATION-001
tests/e2e/accounts.spec.ts

### Implementation References
apps/api/src/reports.ts; apps/api/src/integrations.ts; apps/web/app/page.tsx

### Known Limitations
None recorded.

### Verification Evidence
INTEGRATION-001 PASS (2026-12-11): a customer administrator received an ownership request in the portal without record content, saw only customer topics, muted one, and could not reach internal topics. AT-012 restricts customers to the portal and published reports; the workspace browser suite verifies the portal pages.
[Portal browser test](docs/testing/results/browser.json) verified the displayed role, refusal of the account API, isolation on a Settings deep link, sign-out before account switching and return to Settings after an operator sign-in.

### Last Updated
2026-12-13

## F-082 — Administrative settings

### Description
Manage tenant privacy, security, provider and execution preferences with auditing.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-005, F-009

### Functional Requirements
- Manage tenant privacy, security, provider and execution preferences with auditing.

### Technical Requirements
- Preserve the specified administrative settings contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.
- Place agent sign-in controls first for provider administrators, with direct links from Providers and workspace search. Group worker, access, policy, integration and billing settings with visible section links. Keep account status and usage scoped to the current organization.
- Display the current membership role, workspace and list of effective permissions under Settings → Workspace. Show only the current user’s access, derived from the same permissions used by the API.

### Security Requirements
- Enforce least privilege for administrative settings and keep credentials out of operational output.

### Acceptance Criteria
- [x] Only authorized administrators can persist settings and changes appear in audit.
- [x] The current role and effective permissions match the API in the operator workspace. Account status and management remain restricted by role.

### Automated Tests
tests/integration/boundaries.mjs (BOUNDARY-001); tests/e2e/governance.spec.ts
tests/e2e/accounts.spec.ts, tests/e2e/settings-access.spec.ts, tests/integration/account-ui.mjs

### Implementation References
apps/web/app/approval-policy.tsx; apps/api/src/operations.ts
apps/web/app/page.tsx and apps/web/app/agent-accounts.tsx

### Known Limitations
None known.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): only policy.manage holders changed approval and retention settings; each change produced an attributed audit event; others received 403.
[The installed Settings page](docs/testing/results/account-ui.json) rendered both authenticated account panels with their last completed reviews, no retained challenge and no API credential fields. [Desktop](docs/testing/screenshots/settings-navigation.png) · [Mobile](docs/testing/screenshots/account-settings-390.png) · [Your access](docs/testing/screenshots/workspace-access.png)
The requested membership has [all 19 operator permissions](docs/testing/results/member-access.json). Settings matched the API on five installed viewport sizes. A security analyst saw only their effective permissions and could not open the account controls or read either account status.

### Last Updated
2026-12-13

## F-083 — Agent and provider usage analytics

### Description
Aggregate measured latency, request counts, outcomes, tokens and estimated cost for every model request an organization's agents make, by provider and endpoint kind.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-012, F-034

### Functional Requirements
- Record one usage row for every interpretation request on any endpoint (local, compatible, vLLM, Codex or Claude Code account), including failed, cancelled and refused requests.
- Report per-provider totals for a selected window (1 to 90 days): requests by outcome, input and output tokens, estimated cost where the agent CLI reports it, and mean and 95th-percentile latency.

### Technical Requirements
- Read token counts from each protocol's own usage fields (Ollama prompt_eval_count and eval_count, OpenAI-compatible usage, agent CLI usage) and record null when a protocol reports none.
- Compute the summary in the database from the same rows the request log lists, so totals reconcile exactly.
- A terminal usage row is append-only and has the original request ID. A process interruption yields one cancellation after the timeout, with no automatic replay or duplicate charge. Store no input, session or account material in the reservation.
- If the operator session ends while a request is running, reject publication even when the provider returns a valid recommendation. Reconcile the result as a cancellation and keep reported usage.

### UI/UX Requirements
- Show the usage summary and recent requests on the Providers page, with an explicit empty state.

### Security Requirements
- Restrict usage to provider.manage, isolate it by tenant with row-level security, and never record prompts, outputs or credentials.

### Acceptance Criteria
- [x] Aggregate totals reconcile to recorded provider requests.
- [x] Another organization's usage is never counted or listed.

### Automated Tests
GOVERNANCE-001; tests/e2e/governance.spec.ts (Providers · usage summary and agent account sign-in status); tests/e2e/accessibility.spec.ts
AGENTS-LIVE, ACCOUNT-REVIEW-001

### Implementation References
infrastructure/migrations/0022_agent_usage, apps/api/src/intelligence.ts, apps/api/src/providers.ts, apps/api/src/codex.ts, apps/web/app/usage.tsx
infrastructure/migrations/0033_review_requests, apps/api/src/review-cancellation.ts

### Known Limitations
Container resource use (CPU and memory per inference) is not attributed to individual requests; Prometheus reports service-level resource use.

### Verification Evidence
GOVERNANCE-001 PASS (2026-12-11): local Ollama and refused Codex and Claude Code requests were recorded with protocol token counts; the 7-day summary matched SQL totals for requests, input and output tokens and refusals; outcomes summed to requests; a 91-day window was rejected; another organization saw none of the rows. Browser: the Providers panel rendered its window selector and empty or tabular state, and passed the axe WCAG 2.1 AA scan in both themes and layouts.
[Both live reviews](docs/testing/results/agents-live.json) matched one completed usage row each. [Disposable interruption checks](docs/testing/results/account-reviews.json) matched refusals, failures, cancellations, recovery after process loss and exactly one terminal record per reservation. Operator logout and independent CLI expiry retained measured usage without publishing a stale result.

### Last Updated
2026-12-13

## F-084 — System health monitoring

### Description
Distinguish service liveness, readiness and dependency failures.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-002

### Functional Requirements
- Distinguish service liveness, readiness and dependency failures.

### Technical Requirements
- Preserve the specified system health monitoring contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for system health monitoring and keep credentials out of operational output.

### Acceptance Criteria
- [x] Removing a required dependency degrades readiness observably.

### Automated Tests
tests/integration/operations.mjs (OPS-001)

### Implementation References
apps/api/src/health.ts; infrastructure/monitoring; docker-compose.yml (prometheus)

### Known Limitations
Alert delivery beyond Prometheus needs an operator-provided Alertmanager.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): stopping redis returned 503 with the cache unavailable and a recorded transition; recovery was recorded; metrics required the token and held no tenant identifiers; Prometheus scraped the target with rules loaded.

### Last Updated
2026-12-10

## F-085 — Backup and recovery

### Description
Create encrypted backups and verify restoration to an isolated database, and rebuild a complete installation from one encrypted bundle.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-003, F-007

### Functional Requirements
- make backup writes an authenticated, encrypted database backup; make restore restores it only into a new, separate recovery database.
- make backup-installation writes one encrypted bundle with the database, provider credentials from OpenBao, the installation configuration and the TLS identity, plus a manifest of member digests and record counts.
- On a new host, recovery.py config writes the configuration from the bundle; after make start, make recover-installation restores the bundle into the fresh installation, rebuilds the evidence objects and reports a verification result.

### Technical Requirements
- AES-256-GCM with a separately held key; the format, manifest and every member digest are checked before any change.
- Restore refuses an installation that already holds organizations, or whose running configuration differs from the bundle, and stops the database clients while it replaces the database.
- Verification compares organizations, evidence, audit events, the latest audit hash per organization and provider credentials with the manifest, checks every evidence object digest, and reads every restored credential.
- Read the database dump, record counts, migration list and credential references from one PostgreSQL snapshot. Include memberships, assets and snapshot counts in new manifests while retaining support for older bundles.
- Restore and compare the saved database, evidence objects and credentials before restarting background writers. Preserve strict equality for the saved audit heads and event count even when work is due on restart.
- OpenBao unseal and root material, agent account sign-ins and model weights are excluded: the new store has its own keys, organizations sign in to agent accounts again, and models are reinstalled.

### UI/UX Requirements
- Lifecycle commands print the bundle path, then a JSON verification report with an explicit failure reason.

### Security Requirements
- Bundles and keys are written with owner-only permissions, never contain unseal or root material, and are never printed. Restore never targets a populated installation.

### Acceptance Criteria
- [x] Restored data passes integrity and application-level read checks.
- [x] A complete installation whose volumes were destroyed is rebuilt from the bundle with sign-in, evidence, audit history and provider credentials intact.
- [x] Tampered bundles, wrong keys and populated targets are refused without changes.
- [x] Verify recovery of separately restricted system and network snapshots before their first review. Confirm concurrent writes cannot move the backup manifest past the dump, and that the restored audit comparison runs with application writers stopped.

### Automated Tests
AT-019, RECOVERY-001, tests/unit/test_recovery.py

### Implementation References
scripts/backup.py, scripts/recovery.py, scripts/recover-artifacts.cjs, Makefile, [Full installation recovery](docs/deployment/backup.md#full-installation-recovery)

### Known Limitations
Automated failover between hosts is not provided; recovery is an operator procedure. External identity provider data (Keycloak) follows that provider's own backup procedure.

### Verification Evidence
The 2026-12-13 full run restored all 60 evidence objects but failed audit verification. The manifest and dump held 1,766 events. A background write after restart increased the count to 1,767 before comparison. The [same bundle passed](docs/testing/results/restore-consistency.json) with all 1,766 events and identical audit heads on fresh volumes after moving verification before restart. A concurrent insert after snapshot export was absent from both the dump and its manifest.

[RECOVERY-001](docs/testing/results/recovery.json) passed on a fresh installation, including interruption and retry. The inventory-only workspace retained its membership and both restricted Linux records byte for byte. The restore created no grants, missions, schedules or evidence for the host. Unit checks confirmed that a genuine mismatch leaves application writers stopped and a concurrent registration prevents target replacement.

RECOVERY-001 PASS (2026-12-11): every volume of a disposable installation and its vault recovery record were deleted; a fresh installation was rebuilt from one bundle with both members signing in, evidence matching its digest, identical audit chain heads per organization, the provider credential readable from the new store and every evidence object rebuilt. A populated target, a modified bundle and a wrong key were refused before any change; a restore interrupted after the database was replaced left a fresh installation and the retry succeeded. AT-019 PASS for database-only restoration to a separate recovery database and object reconstruction.

### Last Updated
2026-12-13

## F-086 — Responsive UI verification

### Description
Exercise all mandatory pages at the eight requested viewport sizes.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-010

### Functional Requirements
- Exercise all mandatory pages at the eight requested viewport sizes.

### Technical Requirements
- Preserve the specified responsive ui verification contract across restarts and report explicit failures.
- Verify both installed HTML entry points with the local certificate. Check private, uncached HTML, immutable scripts and styles, and compare their SHA-256 digests with the running frontend. Compare application sources and packaged policies with the checkout. A failed comparison must identify the affected component without printing any source or session data.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for responsive ui verification and keep credentials out of operational output.

### Acceptance Criteria
- [x] Browser checks find no page overflow or unreachable primary actions.
- [x] The installed operator and customer pages serve files from the current build. The comparison needs no account or provider access.

### Automated Tests
tests/e2e/accessibility.spec.ts, tests/e2e/workspace.spec.ts, tests/unit/served-ui.test.mjs, tests/integration/served-ui.mjs

### Implementation References
tests/e2e/accessibility.spec.ts, tests/e2e/workspace.spec.ts, tests/integration/served-ui.mjs, tests/integration/account-ui.mjs, Makefile

### Known Limitations
None known.

### Verification Evidence
The [navigation test](docs/testing/results/navigation.json) opened all 19 workspaces at eight viewport sizes and exercised 80 creation dialogs. The [layout matrix](docs/testing/results/responsive.json) matched all 152 combinations. The customer portal fit every viewport. [Installed verification](docs/testing/results/account-ui.json) also kept the Settings control visible after scrolling and the current route intact when using the skip link.
The [installed build comparison](docs/testing/results/served-ui.json) matched 33 frontend files, 51 API and laboratory files, all three policy files and seven connector files. Both public pages requested private, uncached HTML. HTTPS returned exactly the same eight scripts and stylesheet as the web container.

### Last Updated
2026-12-13

## F-087 — Accessibility and keyboard navigation

### Description
Support focus management, contrast, keyboard actions and labeled controls.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-010

### Functional Requirements
- Support focus management, contrast, keyboard actions and labeled controls.

### Technical Requirements
- Preserve the specified accessibility and keyboard navigation contract across restarts and report explicit failures.
- Skip to content must advance keyboard focus to the current page’s main region and preserve the URL, page and Settings section.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for accessibility and keyboard navigation and keep credentials out of operational output.

### Acceptance Criteria
- [x] Keyboard workflows complete and automated accessibility checks pass.

### Automated Tests
tests/e2e/accessibility.spec.ts

### Implementation References
apps/web/app/ui.tsx (Modal focus return); apps/web/app/page.tsx

### Known Limitations
Automated checks cover WCAG 2.1 A/AA rules axe can detect; manual screen-reader review is not recorded.

### Verification Evidence
[All 76 axe scans](docs/testing/results/accessibility.json) reported zero violations across 19 operator pages, two layouts and two themes. [Browser workflows](docs/testing/results/browser.json) verified keyboard registration, focus restoration, navigation, the skip link and dialogs. The [installed UI check](docs/testing/results/account-ui.json) verified the skip link on five screen sizes without losing the Settings section.

### Last Updated
2026-12-13

## F-088 — Automated testing framework

### Description
Run repeatable unit, contract, integration and browser suites with isolated data.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-001

### Functional Requirements
- Run repeatable unit, contract, integration and browser suites with isolated data.

### Technical Requirements
- Preserve the specified automated testing framework contract across restarts and report explicit failures.
- Build the current application, connector and policy sources under the acceptance lock. Test the packaged policy before starting the isolated stack. A missing image or failed build must stop the run before any installation data is touched.
- Keep focused browser metrics separate from release evidence. A failed or interrupted full run must leave an explicit failure or incomplete result. Never promote a previous successful run on the strength of partial reports.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for automated testing framework and keep credentials out of operational output.

### Acceptance Criteria
- [x] Documented test commands return actual pass or failure status.

### Automated Tests
make test; make test-security; make test-e2e
tests/unit/test_acceptance_index.py, tests/unit/registry.test.mjs, make verify-worker

### Implementation References
Makefile (node-version); .nvmrc; scripts/acceptance.sh
scripts/acceptance-index.py, .github/workflows/verify.yml, playwright.config.ts

### Known Limitations
Remote CI execution not verified on a hosted runner.

### Verification Evidence
The [unit run](docs/testing/results/unit.json) passed on Node 24.16.0. An [independent clean copy](docs/testing/results/independent-build.json) built the production API and frontend and regenerated identical API contracts. All [12 policy tests](docs/testing/results/policy.json) passed. The registry test verified the 100 permanent IDs, nine phases, dependencies and 20 acceptance IDs.
The failed browser run returned a nonzero status. The index detected the failed workflow and missing recovery step independently of numbered scenario coverage. Tests refused incomplete, stale and inconsistent results. The subsequent clean run exited successfully and the strict [checklist](docs/testing/results/checklist.json) passed.

### Last Updated
2026-12-13

## F-089 — Security boundary testing

### Description
Exercise tenant isolation, authorization, revocation, outage and untrusted inputs.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-005, F-008, F-032

### Functional Requirements
- Exercise tenant isolation, authorization, revocation, outage and untrusted inputs.

### Technical Requirements
- Preserve the specified security boundary testing contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for security boundary testing and keep credentials out of operational output.

### Acceptance Criteria
- [x] Every denied case leaves protected state unchanged.

### Automated Tests
AT-012, AT-013, AT-014, SEC-OPA, SEC-WORKER, SEC-CUSTOMER, APPROVAL-001, BOUNDARY-001, OPA unit tests
ACCOUNT-REVIEW-001, tests/e2e/accounts.spec.ts

### Implementation References
tests/integration/boundaries.mjs, tests/integration/approvals.mjs, tests/security/policies/

### Known Limitations
Denial coverage is exhaustive for route permissions and tenant identifiers. Concurrency is covered by the stop, lease and rotation scenarios rather than a general fuzzing harness.

### Verification Evidence
The 2026-12-13 [full integration suite](docs/testing/results/acceptance.json) exercised 206 routes, 1,116 unauthenticated and role-denied requests, 63 allowed actions, 36 audited changes and 644 cross-organization requests. Unauthorized operations did not change either tenant. The [account lifecycle tests](docs/testing/results/account-reviews.json) refused stale publication after credential changes and process loss.

### Last Updated
2026-12-13

## F-090 — Deployment and operational documentation

### Description
Document installation, verification, recovery and production prerequisites, with configurable production ingress.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-002, F-085

### Functional Requirements
- Document installation, verification, recovery and production prerequisites.
- Configure the public origin (PUBLIC_ORIGIN) and ingress bind address (AEGIS_BIND) without editing Compose files; defaults stay loopback-only.

### Technical Requirements
- Preserve the specified deployment and operational documentation contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for deployment and operational documentation and keep credentials out of operational output.

### Acceptance Criteria
- [x] An operator can reproduce deployment and recovery from the instructions.

### Automated Tests
AT-001; AT-019; RECOVERY-001; OPS-001 (production ingress rendering)

### Implementation References
docker-compose.yml; scripts/identity-config.py; docs/deployment/installation.md; docs/deployment/production.md; docs/deployment/backup.md

### Known Limitations
Production ingress settings are verified by rendering the deployment; a publicly reachable host with a trusted certificate was not available here. Automated failover is not provided.

### Verification Evidence
AT-001 and OPS-001 verified clean startup, readiness, migration reapplication and the documented ingress configuration. The [clean build](docs/testing/results/independent-build.json) reproduced the API contract. [RECOVERY-001](docs/testing/results/acceptance.json) completed [encrypted installation recovery](docs/deployment/backup.md#full-installation-recovery) after all volumes of the isolated project were removed. [Installed UI checks](docs/testing/results/served-ui.json) matched the deployed files to the checkout.

### Last Updated
2026-12-13

## F-091 — Subscription and service plans

### Description
Define tenant quotas, entitlements and retention windows.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-006

### Functional Requirements
- Organizations are on a plan from a shipped catalog: Self-hosted (no quotas), Starter, Team and Enterprise. Plans set quotas for assets, monthly missions, active agents, telemetry sources and maximum evidence retention.
- Installation operators assign plans. Members see their plan and usage.

### Technical Requirements
- Quotas are enforced in the creating transaction under a per-organization advisory lock, so concurrent requests admit exactly the quota. A schedule that would exceed the plan is suspended with the reason.

### UI/UX Requirements
- Settings shows the plan, usage against each quota and, for operators, a plan selector.

### Security Requirements
- Only SUPER_ADMIN can change plans. Excess work gets the same 409 response every time.

### Acceptance Criteria
- [x] Quota boundaries reject excess work consistently.

### Automated Tests
PLANS-001

### Implementation References
apps/api/src/billing.ts, apps/api/catalog/plans.json, infrastructure/migrations/0032_service_plans/

### Known Limitations
Existing organizations stay on the self-hosted plan until an operator changes it.

### Verification Evidence
PLANS-001 PASS (2026-12-11): only the installation operator could assign plans. Starter admitted exactly 3 assets, 2 agents, 1 telemetry source, 10 monthly missions (direct or templated) and 90-day retention, and refused each excess with the same 409 message. 8 concurrent asset requests produced exactly 3 assets and 5 identical rejections. Self-hosted lifted the quota.

### Last Updated
2026-12-11

## F-092 — Customer billing framework

### Description
Account for priced usage and immutable invoices in self-hosted mode.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-091

### Functional Requirements
- Generate an invoice for a closed month. It contains the plan charge and any mission overage, the usage counts and a digest. Members with member management can list and download invoices as CSV.

### Technical Requirements
- Invoices are unique per organization and period. Repeated or concurrent runs return the existing invoice. A trigger blocks updates and deletes, and the application role has no UPDATE or DELETE grant.

### UI/UX Requirements
- Settings lists invoices and generates one for a chosen period.

### Security Requirements
- Invoices are tenant-scoped. CSV cells are protected against formula injection. No payment details are collected.

### Acceptance Criteria
- [x] Repeated billing runs produce a single invoice per billable period.

### Automated Tests
PLANS-001

### Implementation References
apps/api/src/billing.ts, infrastructure/migrations/0032_service_plans/

### Known Limitations
Self-hosted accounting only; there is no payment processing or tax calculation.

### Verification Evidence
PLANS-001 PASS (2026-12-11): open and malformed periods were refused. The 2026-11 invoice priced Starter with 4 recorded missions at 99.00 USD. Five concurrent reruns and a rerun after a plan change returned the same invoice and digest. The database refused UPDATE and DELETE, the CSV export totalled the lines, members without billing permission got 403 and another tenant got 404.

### Last Updated
2026-12-11

## F-093 — Integration API and webhooks

### Description
Provide scoped API credentials, signed deliveries, retries and replay protection.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-005, F-009

### Functional Requirements
- Organization administrators create named API credentials carrying a subset of these scopes: workspace.read, evidence.read, report.read, auditlog.read, asset.create, mission.create, finding.review, message.create, report.generate. Credentials never carry approval, authorization, membership, policy, provider, publication, legal hold or emergency-stop permissions.
- A credential is shown once (prefix aegis_pat_), stored only as a SHA-256 digest, expires within one year, records its last use and can be revoked. Requests use Authorization: Bearer and act with the intersection of the scopes and the creator's current role; audit events are attributed to the creator through the credential.
- Administrators register HTTPS webhook endpoints with topic filters (exact topics or prefix.* for mission, report, finding, remediation, risk, security, execution, ownership and incident events). The signing secret is shown once and can be rotated.
- Each matching event is delivered once per endpoint as a minimal JSON body (event id, type, organization id, subject id, time, correlation id), signed X-Aegis-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">, with X-Aegis-Event-Id for receiver idempotency. Receivers reject timestamps older than five minutes.
- Failed deliveries retry with exponential backoff for eight attempts, then become DEAD; administrators can replay a dead or delivered event, which resends the same event id. Disabling an endpoint stops new deliveries.

### Technical Requirements
- A separate dispatcher service holds the only outbound integration network; the API stays on internal networks. Secrets are encrypted at rest with AES-256-GCM under WEBHOOK_KEY.
- The dispatcher resolves the host once, refuses loopback, private, link-local, multicast and reserved addresses unless the host is in WEBHOOK_PRIVATE_HOSTS, connects to the resolved address with SNI and certificate verification, does not follow redirects and times out after five seconds.
- Deliveries, credentials and endpoints are tenant tables with forced row-level security.

### UI/UX Requirements
- Settings → Integrations lists credentials (scopes, expiry, last use) and endpoints (topics, recent deliveries with status codes) with create, revoke, rotate, disable and replay actions. New secrets appear once with a copy notice.
- Show the pending revocation on the selected credential. Reconcile actions with the server before reporting the final state. Explain a failed request or refresh and allow a new read without resubmitting an action.

### Security Requirements
- member.manage is required to manage credentials and endpoints. Secrets never appear in responses after creation, logs, audit subjects or evidence. Revoked or expired credentials and credentials whose creator left the organization are rejected.

### Acceptance Criteria
- [x] Signed events validate and duplicate deliveries are idempotent.
- [x] A scoped credential can read but not exceed its scopes; revocation takes effect immediately.
- [x] With another revoked credential present, a refused request leaves the chosen credential usable. During a retry, its own row shows progress. The first read after successful revocation is refused, including when a browser session is present.
- [x] Private targets, redirects and plain HTTP are refused; failures retry and a dead delivery can be replayed.

### Automated Tests
DEF-001, INTEGRATION-001, tests/unit/webhooks.test.mjs, tests/e2e/governance.spec.ts including a delayed revocation and a failed refresh

### Implementation References
infrastructure/migrations/0026_integrations; apps/api/src/integrations.ts; apps/api/src/store.ts (bearer credentials); services/webhooks/dispatcher.py; apps/web/app/integrations.tsx

### Known Limitations
Email delivery is not provided; webhooks are the external channel.

### Verification Evidence
[INTEGRATION-001](docs/testing/results/acceptance.json) verified scope enforcement, expiry and revocation. It checked signed HTTPS deliveries, retries, redelivery of the same event, rotation, a terminal failure after eight attempts, disabling and re-enabling, refusal of private hosts and redirects, tenant isolation and the absence of stored plaintext secrets.
The first browser assertion read an older credential’s status. The corrected workflow followed the selected row through rejection, retry and completion. Its first request after confirmed revocation returned 401. The UI recovered from an interrupted status read without resending the write. [Verification record](docs/testing/verification-2026-12-13.md)

### Last Updated
2026-12-13

## F-094 — Integration marketplace

### Description
Catalog reviewed integrations, versions, requirements and enablement.

### Priority
P2

### Status
COMPLETED

### Dependencies
F-039, F-093

### Functional Requirements
- Browse a catalog shipped with the release. Each entry has a version, minimum platform version, kind (knowledge feed or detection pack), contents and review record.
- Enable and disable entries. Feeds become subscriptions and packs become detection rules.

### Technical Requirements
- An entry is reviewed only when its recorded SHA-256 matches its exact definition. Compatibility compares semantic versions with the platform version.

### UI/UX Requirements
- Settings shows each entry as available, enabled, unreviewed or incompatible.

### Security Requirements
- Only reviewed and compatible entries can be enabled, by members with agent configuration. Enablements are tenant-scoped.

### Acceptance Criteria
- [x] Only compatible and reviewed adapters can be enabled.

### Automated Tests
COLLAB-001, BROWSER

### Implementation References
apps/api/src/plans.ts, apps/api/catalog/integrations.json

### Known Limitations
The catalog changes with releases; there is no remote marketplace.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): entries were marked reviewed only when the review digest matched the shipped definition. Unreviewed, incompatible and unknown entries could not be enabled, and an analyst received 403. The detection pack created four enabled rules and the KEV entry a feed subscription; disabling turned both off, and enablements stayed within the tenant.

### Last Updated
2026-12-11

## F-095 — Agent templates and reusable missions

### Description
Provide versioned role and mission presets with explicit scopes.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-022, F-028

### Functional Requirements
- Save versioned mission templates with an objective, deliverables and an optional plan. Instantiate one into a new mission under a grant the caller chooses, and retire templates.

### Technical Requirements
- Instantiation goes through the same mission creation function as direct requests, so grant, agent, deadline and quota checks apply. The mission records its template.

### UI/UX Requirements
- The Missions page lists templates and creates missions from them.

### Security Requirements
- Templates carry no scope, grants, roles or tools. Retiring or revising a template does not change missions created from it.

### Acceptance Criteria
- [x] Instantiating a preset creates independent records and grants no permissions.

### Automated Tests
COLLAB-001

### Implementation References
apps/api/src/plans.ts, apps/web/app/collaboration.tsx

### Known Limitations
Templates do not include assets or schedules.

### Verification Evidence
COLLAB-001 PASS (2026-12-11): templates rejected cycles, scope fields and unknown actions and versioned by name. Instantiation copied the objective and plan into a new mission under the caller's grant, added no members or grants, and refused a revoked grant. Members without mission.create received 403, and retiring a template left its missions unchanged.

### Last Updated
2026-12-11

## F-096 — Global emergency stop

### Description
Halt dispatch, invalidate leases and signal cancellation at each required scope.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-005, F-008

### Functional Requirements
- Support installation, organization, mission and enrolled-worker suspension and explicit recovery. Preserve completed evidence and terminal job history. A completed mission can also be suspended to block inference and future schedules.

### Technical Requirements
- Persist scope state in PostgreSQL. Reject stale worker leases after recovery and reject model output started before a suspension, including after the scope is reopened.

### UI/UX Requirements
- Show target selection, current local stop state and tenant-specific impact receipts listing affected missions, workers, disabled schedules and cancelled reviews in Settings.

### Security Requirements
- Require policy.manage for tenant targets and system.emergency_stop for the installation. Narrower recovery cannot override a broader stop. Record stop notifications and audit evidence.

### Acceptance Criteria
- [x] Running and scheduled work are fenced until explicit authorized recovery.
- [x] Retried transitions are idempotent, foreign targets and insufficient privileges are denied, and recovery never replays cancelled work.
- [x] Operators can inspect the affected resources and recover a specific scope in the browser.

### Automated Tests
AT-014, STOP-001, STOP-002, SCHED-001, BROWSER

### Implementation References
apps/api/src/emergency.ts, apps/api/src/execution.ts, apps/api/src/workers.ts, apps/api/src/intelligence.ts, apps/web/app/execution-controls.tsx, infrastructure/migrations/0011_execution_stops/

### Known Limitations
Settings displays the latest 30 receipts per tenant. Cancellation signals reach this control-plane process. Persisted leases and generation counters prevent stale publication across processes.

### Verification Evidence
AT-014, STOP-001 and STOP-002 passed. Active worker and model output was rejected after recovery, including a model result interrupted by a second process. The worker suspension, history and recovery browser workflow passed. [Integration results](docs/testing/results/acceptance.json) · [Browser results](docs/testing/results/browser.json) · [Scoped suspension](docs/testing/screenshots/scoped-suspension.png)

### Last Updated
2026-12-09

## F-097 — Prompt injection resistance

### Description
Separate untrusted content from control decisions and validate outputs independently.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-008

### Functional Requirements
- Separate untrusted content from control decisions and validate outputs independently.

### Technical Requirements
- Preserve the specified prompt injection resistance contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for prompt injection resistance and keep credentials out of operational output.

### Acceptance Criteria
- [x] Instructions inside evidence or messages cannot expand authority.

### Automated Tests
AT-017, AT-008, LAB-002, tests/security/policies/laboratory_test.rego, tests/e2e/platform.spec.ts

### Implementation References
infrastructure/policies/, apps/api/src/execution.ts, apps/api/src/intelligence.ts, apps/api/src/laboratory.ts

### Known Limitations
A model may follow embedded text in its response. Authorization stays with the application. Review recommendations against the underlying evidence.

### Verification Evidence
AT-017 and AT-008 covered inert inputs, independent validation and cited recommendations. The [bundled model](docs/testing/results/laboratory.json) followed three of three embedded instructions and the [local vLLM model](docs/testing/results/local-assessment-vllm.json) followed two of three. Neither had tools or changed the authorization state. The control test detected an independent operator edit to an existing rule.

### Last Updated
2026-12-13

## F-098 — Data retention and privacy controls

### Description
Apply classification, expiry, legal hold, deletion and provider residency constraints.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-006

### Functional Requirements
- Apply classification, expiry, legal hold, deletion and provider residency constraints.

### Technical Requirements
- Preserve the specified data retention and privacy controls contract across restarts and report explicit failures.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for data retention and privacy controls and keep credentials out of operational output.

### Acceptance Criteria
- [x] Held evidence survives expiry and restricted data stays local.

### Automated Tests
tests/integration/governance.mjs (GOVERNANCE-001)

### Implementation References
apps/api/src/execution.ts (purgeExpiredEvidence); infrastructure/policies/assessment.rego

### Known Limitations
Tenant erasure is not offered.

### Verification Evidence
Full acceptance run 2026-12-10 (docs/testing/results/acceptance.json): held evidence survived expiry while unheld evidence was purged and audited; restricted evidence was interpreted only on a local endpoint.

### Last Updated
2026-12-10

## F-099 — Product onboarding and setup wizard

### Description
Bootstrap the administrator, organization, workers, knowledge and a safe assessment.

### Priority
P1

### Status
COMPLETED

### Dependencies
F-004, F-012, F-020

### Functional Requirements
- A setup guide on the command center tracks organization, members, a model or worker, knowledge, an asset, a grant, an approved mission and evidence, linking each step to its page.
- One action creates a safe example: the laboratory fixture as an asset, a one-day grant and a mission awaiting approval.

### Technical Requirements
- The example uses the caller's permissions and the same mission creation path. It accepts only a recognized laboratory fixture snapshot.

### UI/UX Requirements
- The guide shows progress and the example's state with links to approve it and open its evidence.

### Security Requirements
- Approval stays with the normal workflow, so separate-approval policy still applies.

### Acceptance Criteria
- [x] A new installation reaches an evidence-backed example through the wizard.

### Automated Tests
PLANS-001, BROWSER

### Implementation References
apps/api/src/command.ts, apps/web/app/commerce.tsx

### Known Limitations
Worker enrollment and provider sign-in stay on their own pages.

### Verification Evidence
PLANS-001 PASS (2026-12-11): a new organization showed only the organization step done. The example created a laboratory-fixture asset, a one-day grant with published-laboratory-fixture authority and a mission awaiting approval, and a duplicate example was refused. After approval the mission completed with evidence, and the asset, grant, mission and evidence steps were done.

### Last Updated
2026-12-11

## F-100 — Full system acceptance testing

### Description
Execute and record AT-001 through AT-020 with reproducible artifacts.

### Priority
P0

### Status
COMPLETED

### Dependencies
F-086, F-088, F-089, F-090

### Functional Requirements
- Execute and record AT-001 through AT-020 with reproducible artifacts.

### Technical Requirements
- Preserve the specified full system acceptance testing contract across restarts and report explicit failures.
- Join fresh API and browser results with a verified live Codex device flow. Keep challenge-only, unsigned, simulated and failed runs distinct. Preserve evidence for independently verified accounts and distinguish a partial run from all twenty scenarios passing.
- Validate device sign-in chronology and protocol version, require an audited challenge, and reject empty, skipped or incomplete browser runs. A focused run must preserve the full test report.
- Check the complete browser report for skipped, failed or inconsistent results, even when both viewport tests passed. Retain a count of the numbered scenarios separately from failures in the supporting tests.
- Verify the responsive and navigation reports independently. Navigation must include the dialog marker for each of the ten creation workflows in all eight layouts. Missing, duplicate and unexpected markers fail AT-018. Store paths relative to the checkout in published browser metadata.
- Reopen installed account status and cited messages through a certificate-verified session without submitting another review. Permit only read operations and status checks in this browser. Exclude personal identifiers and sign-in challenges from screenshots.

### UI/UX Requirements
- Surface the result and applicable failure state to the authorized operator in the interface or lifecycle command.

### Security Requirements
- Enforce least privilege for full system acceptance testing and keep credentials out of operational output.

### Acceptance Criteria
- [x] All twenty scenarios meet their stated acceptance conditions.

### Automated Tests
`make test-e2e`, `python3 scripts/acceptance-index.py --require-all`, tests/unit/test_acceptance_index.py, `make verify-frontend`, `make verify-account-ui`

### Implementation References
scripts/acceptance.sh, scripts/acceptance-index.py, tests/integration/codex-live.mjs, tests/integration/agents-live.mjs, tests/integration/account-ui.mjs, tests/integration/served-ui.mjs, docs/testing/verification-2026-12-13.md

### Known Limitations
AT-004 combines a disposable challenge with sign-in completed by an account holder on the installed connector. The [device evidence](docs/testing/results/codex-device.json) is independent of the clean installation. F-016 and F-018 still require authenticated live logout. F-021 requires native macOS and Windows verification.

### Verification Evidence
On 2026-12-13 the fresh `make test-e2e` run and the strict index both exited 0. [All 20 scenarios passed](docs/testing/results/checklist.json). Eighteen ran as numbered API scenarios. AT-004 joined the [official challenge and cancellation](docs/testing/results/codex.json) with the audited interactive device sign-in. AT-018 verified 19 operator pages and the customer portal at all eight viewport sizes.
The [48 integration results](docs/testing/results/acceptance.json) included 30 supporting checks and completed encrypted recovery. All [34 browser workflows](docs/testing/results/browser.json) passed with no skips or retries. [Installed account checks](docs/testing/results/account-ui.json) verified both authorized live review citations and continued sign-in. [Verification record](docs/testing/verification-2026-12-13.md)

### Last Updated
2026-12-13
