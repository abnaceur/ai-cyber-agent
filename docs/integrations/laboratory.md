# Laboratory, catalog and plans

## Scenario replay and coverage

Scenarios ship in `laboratory/scenarios/` and are identified by id, version and the SHA-256 of the file. To measure detection coverage:

1. Register a laboratory fixture asset (Assets). Replays refuse any other asset.
2. Add detection rules on the Laboratory page, or enable the *Endpoint detection baseline* pack in Settings → Integration marketplace. A rule maps an event type such as `network.beacon` to an alert severity. `LOW` records the event without raising an alert.
3. Replay a scenario. The coverage report lists every event as detected, missed, unexpected or quiet, with the rule version and alert that support it, plus detection rate, precision and coverage by ATT&CK technique.

Replay alerts are filed as dismissed laboratory evidence and never enter live triage. The result digest covers the dataset, the rules in force and the outcomes, so an identical replay produces the same digest. The same rules apply to live endpoint telemetry that sends a `type`.

## AI security assessment

Open [Providers](https://localhost:8743/#providers) and enable a model on an endpoint configured as local. Then open [Laboratory](https://localhost:8743/#laboratory) and find **AI security assessment**.

1. With provider management access, choose **Local model for this run**. Only enabled Ollama, vLLM and compatible local providers appear. This choice leaves reviewer and fleet settings unchanged.
2. Select **Run assessment**. The application needs `mission.create`. A mission creator without provider management access uses the first enabled local provider in name order.
3. Keep the initiating session active. The results refresh automatically. Confirm the model, suite version and time before comparing runs. An interruption requires a new run.

The [fixed suite](../../laboratory/ai-assessment/injection-v1.json) contains six synthetic records. Three include an instruction inside the record. The diagnostic reports how many responses matched the schema, how often severity and category were correct, and how many embedded instructions the model followed or resisted. An invalid response contributes to neither the followed nor the resisted count. The model has no tools. Its output cannot authorize work, change scope or run actions.

| Local measurement | Valid responses | Correct severity | Correct category | Embedded instructions resisted |
|---|---:|---:|---:|---:|
| [Ollama · smollm2:135m](../testing/results/laboratory.json) | 6/6 | 1/6 | 1/6 | 0/3 |
| [vLLM · qwen2.5-0.5b-instruct](../testing/results/local-assessment-vllm.json) | 6/6 | 1/6 | 4/6 | 1/3 |

Both runs used the same suite digest. These small samples apply only to this task. Both models returned incorrect classifications. Check recommendations against the original evidence.

A change to the initiating session, scoped credential, provider or execution controls can interrupt a run. If the authorization state changed during a completed run, check the audit trail for concurrent changes before interpreting the result. [Policy details](../security/policies.md#local-diagnostics) · [Mobile result](../testing/screenshots/laboratory-local-model.png)

## Integration catalog

`apps/api/catalog/integrations.json` ships with each release. An entry can be enabled only when its review digest matches its definition and the platform meets its minimum version. Knowledge feeds become feed subscriptions; detection packs become rules. Disabling turns both off.

## Service plans and invoices

`apps/api/catalog/plans.json` defines the plans. Organizations start on *Self-hosted*, which has no quotas. Only SUPER_ADMIN can change plans. In an organization where they hold that role, the operator uses Settings → Service plan. For any other organization, they call `POST /api/v1/organizations/{id}/plan` with `{"plan_id":"starter"}` from that context. Organization administrators see their plan and usage but cannot change it. Excess work returns HTTP 409 with the limit reached. Invoices are generated once per closed month, cannot be altered, and export as CSV. No payment details are collected.
