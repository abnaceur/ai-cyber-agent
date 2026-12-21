# Changelog

## 2026-12-13 · Settings, account reviews and worker verification

Settings is pinned in the desktop sidebar and mobile header, with direct links for account management, workspace access and policies. The workspace lists effective permissions. The customer portal identifies the current role and offers operator sign-in. An authenticated host-side role change records a signed event, ends previous sessions and revokes credentials in that organization.

The Codex and Claude Code adapters validate fixed control outcomes and constrained recommendations. Account controls show the latest review and require confirmation before organization-wide sign-out. A peer review checks authorization, provider configuration, operator session and external account status before publication. Completion and the usage record commit together. Interruptions and expired reservations cannot replay a model request.

The policy service packages its rules in a tested image. The acceptance harness builds current sources and separates focused reports from the full suite. The worker test uses native identity storage, real TLS, rotation and revocation. [Verification record](docs/testing/verification-2026-12-13.md)

Settings now shows revocation progress on the selected API credential and recovers from an interrupted status read without replaying the action. Notification preferences revert after a refused save.

Laboratory administrators can select an enabled local model per run. The diagnostic has its own policy decision, verifies the initiating permission between cases, stops on loss of authority and distinguishes invalid answers from instructions followed. The release checklist detects incomplete and failed supporting tests.

## 2026-12-11 · Laboratory, collaboration, plans and onboarding

The laboratory adds a versioned scenario library, detection rules, scenario replay into laboratory assets with coverage reports and reproducible result digests, and an inert AI assessment that measures structured output and injection resistance on the local model. Live telemetry events can carry a type that detection rules match.

Missions gain collaboration rooms with owners, contributors and observers, typed messages with evidence references, proposals and review requests decided by another participant, and a record of the reviewed memory given as context. Requesters can submit dependency plans before approval, and templates instantiate missions under a chosen grant. Settings adds a reviewed tool registry, an integration catalog, service plans with quotas, and immutable monthly invoices. The command center shows posture with its method and a 30-day trend, and a setup guide runs a safe example assessment.

**Changed:** organizations default to the self-hosted plan, which has no quotas. Mission notes now require a seat on the mission or approval permission.

**Added:** an optional bundled vLLM server (`vllm-inference` profile, NVIDIA GPU) and the VLLM-001 live check (`make verify-vllm`). `make verify-agents` (AGENTS-LIVE) verifies Codex and Claude accounts after a person signs in. The Add provider dialog now shows whether each endpoint is local or cloud.

**Fixed:** the API no longer exits when the database connection drops during a transaction; the broken connection is discarded and the work fails cleanly. Browser tests wait out the sign-in rate limit instead of failing when the suite signs in more than 20 times a minute.

## 2026-12-11 · Security operations, compliance and evidence custody

Endpoint sensors post authenticated, idempotent telemetry with their own rotatable bearer. Serious events become alerts that carry their source. Silent sensors and changes between assessments are recorded as monitoring events. Analysts triage alerts, assign cases, record containment and close cases with a resolution. Agent activity is recorded by the database and survives restarts. Reviewers link duplicate findings and review in bulk. Evidence keeps an append-only, exportable chain of custody. Assets are assessed against ingested framework versions, with exceptions approved by a different member, and framework compliance reports reconcile with that assessment. Executive reports state recorded business impact.

**Changed:** closing an incident requires a resolution and a summary.

**Fixed:** the webhook dispatcher and API no longer exit when the database restarts underneath them.

## 2026-12-11 · Knowledge and intelligence

Knowledge managers subscribe to or upload OSV, CISA KEV, EPSS, indicator and framework-control sources. Every ingestion is validated, hashed, deduplicated and versioned with its history. Vulnerability lookup returns revisions with citations. Findings carry the published aegis-risk-v2 score, which computes CVSS from the vector and reports missing inputs as unknown. Alert observables are matched against currently valid indicators. Framework controls map to baseline rules. Knowledge collections need independent approval before agents use them. Knowledge answers cite only retrieved passages and fall back to quoting the sources when a citation can't be verified.

## 2026-12-11 · Integrations: API credentials, signed webhooks and notification preferences

Organization administrators create scoped API credentials and signed webhook endpoints in Settings → Integrations. A separate webhook-dispatcher service delivers minimal signed events. It retries with backoff, supports replay and secret rotation, and refuses private targets and redirects. Members mute notification topics in their own feed, and customer members receive portal notifications for report publication and ownership requests. New configuration: WEBHOOK_KEY (generated by make setup and included in installation recovery bundles), WEBHOOK_PRIVATE_HOSTS and WEBHOOK_CA_FILE.

## 2026-12-11 · Ownership verification, usage analytics and installation recovery

Customer-supplied asset revisions now need ownership evidence before they can be authorized or executed. Operators request a DNS TXT challenge or submit ownership documents. A different member, normally the customer administrator in the portal, approves it with a validity period (90 days for DNS, 365 for documents) or rejects it. Grants cannot outlast the verification. Approval and dispatch re-check it, and revocation cancels pending work. Existing customer grants need a verified revision before new work runs. Full-installation recovery: `make backup-installation` writes one encrypted bundle holding the database, provider credentials, configuration and TLS identity. `make recover-installation` rebuilds a fresh installation from it and verifies counts, audit chain heads, credentials and evidence objects. Production ingress is configurable with PUBLIC_ORIGIN and AEGIS_BIND, and docs/deployment/production.md describes deployment, operation and upgrades. Findings now carry corrective actions with owners, SLA due dates, status history and overdue notifications, and each action traces back to the finding's evidence. The risk register records organization owners, requires a justification to accept or change a risk, keeps the full treatment history and notifies once when an acceptance review lapses. Every interpretation request, local or through an agent account, is now recorded with protocol token counts and latency. The Providers page shows per-provider totals that reconcile exactly to those records.

## 2026-12-10 · Agent account sign-in

OpenAI and Anthropic now run only through their official agent CLIs, signed in with each organization's own account, never through vendor API keys. Codex adds bounded reviews through `codex exec` (read-only sandbox, ephemeral session, output schema), and its sign-ins persist per organization. A new Claude Code connector runs the unmodified CLI with no tools and a JSON schema. Its sign-in completes only in Claude Code's own login in the operator terminal (`make agent-login AGENT=claude ORG=<id>`), as Anthropic's terms require. Policy permits these cloud routes only for cloud-permitted reviewers and non-restricted evidence. Every request leaves a usage record. vLLM is a credential-free self-hosted endpoint. The OpenAI and Anthropic API-key endpoint types were removed.

## 2026-12-10 · Operations, governance and artifact reviews

Artifact reviews: assets can now carry an OpenAPI document, source file, CycloneDX bill of materials, certificate chain, Kubernetes manifests, Dockerfile, captured response headers, iptables rules, Terraform plan, IAM policy, PostgreSQL configuration or an inert file. The API stores the text verbatim; only the isolated runtime parses it, with a fixed adapter that never executes content, and the evidence keeps a bounded, redacted derivation record. Dependency and file triage match an offline synthetic intelligence dataset. Missions take a completion deadline inside the grant and declared deliverables; unstarted missions expire at their deadline and requested report drafts are produced on completion.

Operations: `/system/health` reports per-dependency readiness and returns 503 when degraded, transitions are recorded and shown in Settings, and token-protected Prometheus metrics feed an optional `monitoring` profile with alert rules. The provider service token is periodic and renewed automatically. Administrators can revoke a member's sessions and reset local credentials. The review runtime authenticates before parsing requests. Dialogs return focus to their opener and the search control keeps an accessible name on narrow screens. `make test` stops early on Node versions below 24.

Governance: agents gain lifecycle states with recorded reasons, capabilities, a data policy and a fallback provider; grants gain a start time; assets gain a classification; evidence gains retention with legal holds. Every route declares its access rule and is denied by default. Migrations 0018–0021 add these fields.

## 2026-12-10 · Approval decisions

Reviewers can deny a mission request with a reason. The reason is posted to the mission room and recorded in the audit trail, and the mission's tasks close. Administrators can require a separate approver in Settings. While that is on, the person who requested a mission cannot approve or deny it, and each refused attempt is audited. Enabling separation requires a second member who can approve missions. OPA checks requester and approver at approval, dispatch and publication. The approvals list shows who requested each mission. Migration 0017 adds the decision fields.

## 2026-12-10 · Audit checkpoints

Auditors can verify, export and compare signed tenant checkpoints. New audit entries authenticate event IDs, sequence numbers and server-issued correlation IDs. Existing entries retain their original format. The relay carries correlation IDs from the outbox. Session changes and mission room posts now record attributable audit events. The workspace waits for refreshed records before closing mutation dialogs, including when an operator resumes a schedule.

## 2026-12-09 · Worker enrollment and inventory

Workers generate private credentials locally. Operators approve tenant-bound public pairing codes, rotate the enrolled identity, review its reported hardware and revoke it in Settings. Existing bearers remain valid until rotation or revocation. Each worker holds at most one active synthetic review lease. Interrupted reviews can receive a fresh lease after rotation.

## 2026-12-09 · Execution controls and scheduling

Administrators can suspend and recover individual missions and workers in Settings. Each transition records the affected resources. A suspension invalidates outstanding leases and model reviews, including responses that arrive after recovery. Worker enrollment and completed evidence survive suspension.

Recurring assessments now retain their original cadence after downtime, count skipped intervals and create one fresh approval request for the latest due interval. Operators can inspect a disabled schedule and explicitly resume it after the system rechecks its grant, agent and execution controls. Repeating an already processed occurrence never creates a second mission.

## 0.1.0 · 2026-12-09

Initial working defensive assessment release. Added the feature registry, Docker deployment, tenant-scoped PostgreSQL migrations, authentication, mission approval and OPA gates, isolated fixed review runtime, local inference, connector device flow, outbound evidence workers, evidence-backed findings, reassessment and versioned report export. Added responsive operator and customer workflows, a synthetic scenario, alert triage, knowledge ingestion, a risk register and event notifications. See the acceptance record for verified scope and remaining work.

The local deployment now includes Keycloak with tested TOTP sign-in, private Redis rate limiting, OpenBao provider credential rotation, S3-compatible evidence archival, recurring schedules with fresh approvals, and a persistent three-stage assessment graph. The recovery verifier compares the restored source against each object in the archive.

Agent memory now retains tenant-scoped revisions, independent approvals and expiry. Report editions include technical, executive and internal baseline compliance views. The customer portal exposes assessment summaries and remediation from published reports.
