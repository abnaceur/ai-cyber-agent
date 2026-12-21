# REST API

Base path /api/v1. JSON mutations require X-Aegis-Request set to 1, an authenticated session cookie and an allowed origin when the caller supplies Origin. Validation failures return 400, authentication errors 401, permission failures 403 and inaccessible records 404. Responses include a correlation header and disable browser caching. Worker calls use an independent tenant-bound bearer.

| Resource | Working operations |
|---|---|
| auth | Status, first setup, login, logout, organization switch, OIDC start/callback and subject linking |
| organizations, users | Membership-scoped organization list, organization creation and member provisioning |
| workspace, catalog, catalog/artifacts | Role-filtered operator overview, fixed snapshot schemas and the artifact review types with the synthetic intelligence version |
| schedules, missions/{id}/tasks | Schedule or disable a scoped reassessment, inspect persisted stage dependencies |
| agent-templates | Read the professional profile catalog |
| agents | Register, update versioned configuration, read history |
| agents/{id}/memory, memory/{id} | Search and create tenant-scoped agent memory, inspect history, revise, approve and remove |
| providers | List approved endpoints (including the built-in codex-account and claude-account cloud routes) and models, register, test structured output or agent sign-in, enable/disable, remove, list recorded interpretation requests (providers/usage) and per-provider totals for 1–90 days (providers/usage/summary?days=) |
| codex | Start ChatGPT device sign-in, inspect status, disconnect |
| claude | Inspect Claude Code sign-in status and sign out; sign-in itself runs only in the operator terminal (make agent-login) |
| workers, worker-channel | Enroll, rotate, revoke, request a synthetic check, poll and submit lease-bound output |
| assets, engagements | Register asset and revisions, authorize exact snapshot with expiry and revoke scope |
| assets/{id}/ownership, ownership/{id}, portal/ownership | Request DNS or document ownership verification for a revision, check the DNS record, review with a validity period (a different member with grant.issue), revoke, and list the review queue with submitted evidence |
| findings/{id}/remediation, remediation/{id}/status, remediation/{id}/owner | Record corrective actions on a confirmed finding with an owner from the organization and a due date that defaults to the severity SLA (critical 7, high 30, medium 60, low 90 days; at most one year). Start, complete, cancel with a reason, or reassign with a reason. GET returns the actions with their history and the finding's evidence trail. Changes require finding.review. Completing an action never resolves the finding. Overdue actions raise one remediation.overdue notification. |
| risks, risks/{id}/history | Record or change the risk for a confirmed or in-remediation finding: impact and likelihood (1–5), MITIGATE or ACCEPT, an owner who is an organization member (kept unless named again), and a reason. Accepting requires a justification and a review date within one year; changing a recorded risk requires a reason. History lists every score, treatment, owner, reason and actor. A lapsed acceptance shows REVIEW_DUE and raises one risk.review_due notification until it is renewed or the treatment changes. |
| integrations, integrations/credentials, integrations/credentials/{id}/revoke | Scoped API credentials (member.manage, signed-in sessions only). The credential appears once in the creation response. Use it as `Authorization: Bearer aegis_pat_…`; it acts with the intersection of its scopes and the creator's role. Bearer requests need no X-Aegis-Request header. See docs/integrations/webhooks.md. |
| integrations/webhooks, integrations/webhooks/{id}/rotate, integrations/webhooks/{id}/state, integrations/deliveries/{id}/replay | Signed webhook endpoints with topic filters, secret rotation, enable and disable, and delivery replay. The signing secret appears once. Deliveries are listed by GET integrations. |
| notifications/preferences, portal/notifications, portal/notifications/preferences | Per-member topic muting for the workspace feed (workspace.read) and the customer portal (portal.read, customer topics only). |
| knowledge/feeds, knowledge/feeds/{id}/state, knowledge/ingest | Subscribe HTTPS feeds (osv, kev, epss, indicators, controls) or upload a document of up to 5 MiB; each ingestion returns APPLIED, UNCHANGED or REJECTED with counts and a reason. agent.configure. See docs/integrations/knowledge.md. |
| knowledge/vulnerabilities, knowledge/vulnerabilities/{identifier} | Search records, or look one up by identifier or alias with its revision history, citations and KEV/EPSS signals. |
| findings/{id}/score, findings/{id}/vulnerabilities, findings/{id}/context | aegis-risk-v2 result with every input marked official or contextual, known or unknown. Linking vulnerabilities and recording criticality and exposure require finding.review. |
| intelligence/match, alerts/{id}/intelligence | Correlate observables with currently valid indicators, or read the matches recorded when an alert was ingested; matches cite source URL and version. Alerts accept an optional observables list. |
| knowledge/frameworks, knowledge/controls/{id}/mappings | Framework controls with source, version and license, and their mappings to internal baseline rules. |
| knowledge/collections, knowledge/collections/{id}/status, agents/{id}/collections | Collections need approval by another member before assignment; retiring one removes it from retrieval. |
| knowledge/retrieve, knowledge/answer | Retrieval within the organization (optionally one agent's collections) and answers that cite only retrieved passages, labeled GENERATED or EXTRACTIVE. |
| findings/review-bulk, findings/{id}/duplicate | All-or-nothing review of up to 100 findings, and linking a finding to the canonical finding with the same rule (of:null unlinks). finding.review. |
| evidence/{id}/custody | Chain-of-custody export with every collection, read, integrity check, hold, export and purge, plus a SHA-256 over the export; the export itself is recorded. evidence.read. |
| assets/{id}/compliance, compliance/exceptions, compliance/exceptions/{id}/decision, compliance/exceptions/{id}/revoke | Assess an asset against an ingested framework version; request (finding.review) and decide or revoke (policy.manage, a different member) time-bounded exceptions. |
| missions/{id}/reports with framework | `{"kind":"compliance","framework":{"name","version"}}` drafts a framework compliance report that reconciles with the live assessment. Executive versions state recorded business impact. |
| telemetry/sources, telemetry/sources/{id}/rotate, telemetry/sources/{id}/revoke, telemetry/sources/{id}/events, telemetry/events | Register endpoint sensors (asset.create; bearer shown once) and post events with the sensor bearer. See docs/integrations/telemetry.md. |
| monitoring/events | Missed intervals, recoveries and drift, optionally for one asset. |
| alerts/{id}/triage, incidents/assignees, incidents/{id}/assign, incidents/{id}/events, incidents/{id}/timeline, incidents/{id}/close | Case handling. Closing now requires `{"resolution","summary"}`. |
| laboratory/scenarios, laboratory/scenarios/{id} | Versioned synthetic scenarios with event counts and SHA-256 (workspace.read). `laboratory/evaluations` accepts `scenario_id`. |
| laboratory/detection-rules, laboratory/detection-rules/{id} | Event-type detection rules used by replays and live telemetry (finding.review to change). Telemetry events accept an optional `type`. |
| laboratory/replays, laboratory/replays/{id} | `{"scenario_id","asset_id"}` replays a scenario into a laboratory asset (mission.create) and returns outcomes, metrics and a reproducible result digest; GET returns the coverage report. |
| laboratory/ai-assessments, laboratory/ai-assessments/{id} | POST to the collection with `{}` or `{"provider_id":"<uuid>"}` using `mission.create`. Only an enabled local provider may process the built-in suite. GET with `workspace.read` returns the status and metrics. The detail includes validated case results for a completed run. [Lifecycle and limits](../security/policies.md#local-diagnostics) |
| missions/{id}/participants, missions/{id}/participants/{pid}/remove, missions/{id}/candidates | Mission room seats: owner, contributors and observers (message.create; owner or approver to change). |
| missions/{id}/messages, messages/{id}/resolve | Typed messages `NOTE`, `PROPOSAL`, `CLARIFICATION_REQUEST`, `CLARIFICATION`, `REVIEW_REQUEST` with `evidence_ids`, `reply_to`, `addressee` and a fixed `proposal.action`; resolve with `ACCEPTED` or `DECLINED`. |
| missions/{id}/context | Memories selected as context when the mission started, with revision and reason. |
| missions/{id}/plan | `{"tasks":[{"key","action","depends_on","agent_id"}]}` before approval (requester or approver); cycles are rejected. Tasks appear in missions/{id}/tasks. |
| mission-templates, mission-templates/{id}/instantiate, mission-templates/{id}/retire | Versioned templates without scope (agent.configure); instantiate with a grant and agent (mission.create). |
| tools, tools/{id}/review, tools/{id}/retire | Tool manifests bound to `snapshot.v1` or `artifact.v1` (agent.configure to submit, policy.manage by another member to review). Missions accept `tool_id`. |
| integrations/catalog, integrations/catalog/{id}/enable, integrations/enablements/{id}/disable | The shipped catalog with review and compatibility state; enable reviewed, compatible entries (agent.configure). |
| plans, organizations/{id}/plan | Current plan, quotas and usage (workspace.read); installation operators assign plans (organization.create). Excess work returns 409. |
| billing/invoices, billing/invoices/{id} | Generate the invoice for a closed `YYYY-MM` period once (member.manage); `?format=csv` exports it. |
| command-center, onboarding, onboarding/example | Reconciled counts, posture with method and 30-day trend; setup progress and the laboratory example mission. |
| agents/{id}/activity | Durable mission and task transitions, lifecycle decisions and per-execution resources for one agent. |
| missions | Create, approve, deny with a reason, cancel, read/post messages, request a peer review (local endpoint, or an organization's signed-in agent account for cloud-permitted reviewers and non-restricted evidence) and generate a technical, executive or internal compliance report |
| findings, evidence | List, review finding transitions and retrieve checksummed source plus observations |
| reports, portal | Publish reviewed versions and export PDF, JSON, CSV or HTML, customer view of scope and publications |
| risks, knowledge | Assess a confirmed finding, ingest approved reference text, search with source provenance |
| alerts, incidents | Record idempotent alerts, open an investigation and close a case |
| laboratory | Read the fixed scenario, evaluate submitted detection IDs, inspect observed coverage |
| notifications, audit-logs, audit | List and acknowledge notifications, read audit records and verify the HMAC chain |
| system | Dependency readiness and emergency stop/recovery |
| organization | Require or relax separation of mission requester and approver (policy.manage) |

The list endpoints return up to 500 recent records. The dashboard trend includes all retained observations. Pagination, generated OpenAPI client coverage and the remaining product endpoints are tracked in the registry. Exact accepted input schemas and response projections are in apps/api/src/.

[OpenAPI route inventory](openapi.json) is generated from the implemented controllers with node scripts/api-contract.mjs. The TypeScript client lives under packages/api-client. It types route names and transport methods. Full generated payload and response models remain incomplete.

## Execution controls

`GET /api/v1/system/execution-controls` returns the current tenant’s stop flags, available mission and worker targets, and recent control receipts. Submit a transition with `POST /api/v1/system/emergency-stop`. The organization and system scopes accept scope and stopped. The mission and worker scopes additionally require target_id. A duplicate state change returns changed=false. Recovery leaves historical jobs and schedules intact.

```json
{"scope":"worker","target_id":"00000000-0000-4000-8000-000000000001","stopped":true}
```

## Recurring assessments

Use `POST /api/v1/schedules/{id}/disable` to suspend recurrence. Resuming through `POST /api/v1/schedules/{id}/resume` requires mission.approve and a next_run ISO timestamp within the original grant. A delayed scheduler creates one approval request for the latest due interval. Earlier skipped intervals accumulate in missed_intervals. The next scheduled time follows the original cadence. Emergency-disabled schedules require explicit resumption.

## Worker enrollment and rotation

`POST /workers` takes `name`, `pairing_code` and optional `location` (`local` or `remote`, default `remote`). `POST /workers/{id}/rotate` takes `pairing_code`. Both require `agent.configure` and return the public worker `id`. A code is valid for ten minutes. Repeating the same current approval is idempotent. Reusing a consumed proof for a different registration returns 409. An expired or foreign code returns 400. The `worker-channel` uses the private credential generated on the machine.

`POST /worker-channel/poll` accepts a platform string and optional typed inventory. Workers may report OS, architecture, Python version, logical CPU count, physical memory in MiB and a declared GPU count. Polling under an existing live lease returns an empty task. Legacy heartbeats preserve previously reported inventory. [Worker guide](../integrations/workers.md)

## Audit verification

All three operations require `auditlog.read` for the current organization. Each scans a consistent database snapshot in batches of 256 rows.

| Request | Result |
| --- | --- |
| `GET /audit/verify` | Returns `verified`, the number of successfully checked records, and the head and prefix digests on success. A failed event check identifies the first invalid event. |
| `GET /audit/checkpoint` | Returns a signed JSON checkpoint covering all events at read time. A failed chain returns 409. |
| `POST /audit/checkpoint/verify` | Accepts the saved checkpoint JSON. Returns `verified: true` when the recorded prefix and current chain match. Integrity failures return `invalid_event`, `missing_prefix` or `changed_prefix`. Invalid signatures, malformed receipts and foreign tenant receipts return 400. |

New audit records expose `hash_version` and `correlation_id` in the audit-log list. HTTP mutations use their response's server-issued `x-request-id`. Background transactions generate their own correlation ID. Events published through the relay carry the stored correlation ID. Older entries retain their original HMAC format and broker subject-based correlation.

## Approval decisions

`POST /api/v1/missions/{id}/approve` and `POST /api/v1/missions/{id}/deny` require mission.approve and a mission in `AWAITING_APPROVAL`. Denial takes `{"reason": "..."}` (3–500 characters). The mission becomes `DENIED`, its tasks close and the reason is posted to the mission room. When the organization requires a separate approver, a decision by the requester returns `{"approved": false}` or `{"denied": false}` with a `reason`, and records `approval.separation.denied`. OPA also receives `requester`, `approver` and `separation_required` and re-evaluates them at dispatch, execution and publication. `POST /api/v1/organization/approval-policy` takes `{"separate_approval": true|false}` and requires policy.manage. Enabling separation requires at least two members whose role can approve missions.

## Missions, deadlines and deliverables

`POST /missions` accepts optional `expires_at` (at least one minute ahead and no later than the grant expiry; default: the grant expiry) and `deliverables`, drawn from `technical-report`, `executive-report` and `compliance-report`. Evidence and findings are always included. Missions still awaiting approval or queued at their deadline become `EXPIRED` and never run. Requested reports are drafted unpublished when the mission completes; publication still needs a reviewer.

## Artifact reviews

Assets of an artifact type (`openapi`, `source`, `sbom`, `certificate`, `kubernetes`, `dockerfile`, `http-headers`, `firewall`, `terraform`, `iam-policy`, `postgresql`, `file`) carry the artifact text verbatim in `body` (up to 24 KiB; `file` takes base64). The API stores and hashes it without parsing. The isolated runtime parses it with the fixed adapter for that type, and the evidence records `source: artifact.v1` with a bounded, redacted `derivation` object. Malformed artifacts fail the mission without evidence. Customer-supplied artifacts are authorized by a customer administrator.

## Workspace and agent accounts

`GET /workspace` reports `permissions` from the authenticated role, intersected with any credential scopes. Portal membership does not grant workspace or account access. A host-side membership change ends previous sessions. [Host procedure](../deployment/installation.md#existing-members)

Each account operation requires `provider.manage` and an empty JSON object. The connector receives the organization from the authenticated request. `POST /codex/start` returns a temporary device code, HTTPS verification link and expiry only for a pending challenge. Repeating it while pending reopens the same challenge. Neither `POST /codex/status` nor `POST /claude/status` returns credentials or account identifiers from the vendor. Only the Claude Code terminal can start its login. `POST /codex/disconnect` and `POST /claude/disconnect` invalidate pending interpretations and confirm the official CLI has signed out. A 503 leaves the outcome unconfirmed. Recheck status before taking further action.

`POST /missions/{id}/peer-review` accepts a reviewer UUID under `reviewer`. The route requires mission approval permission and a valid operator session. An account review can return a cited recommendation, an explicit refusal when unsigned or a generic failure. Failure and cancellation never create an interpretation. Use `GET /providers/usage` for recent terminal outcomes and `GET /providers/usage/summary?days=7` for aggregate usage. Missing protocol counts stay null.
