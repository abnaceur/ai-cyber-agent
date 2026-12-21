# Workspace verification for 14 December 2026

**Automated tests passed. The two live Linux reviews are awaiting authorization.** The final acceptance run finished at 15:36 Dubai time. The [run record](results/workspace-2026-12-14.json) separates the installed workspace from the disposable tests.

## This computer

All 18 services started, the migration exited successfully and the [installed frontend](results/served-ui.json) matched the checkout. The workspace is available at [localhost:8743](https://localhost:8743). The installed Codex and Claude accounts remained signed in.

The saved Linux system and network revisions matched fresh local captures byte for byte. Each has one pending ownership request. Both were visible on desktop and mobile, and the audit chain verified. The workspace has no Customer Administrator, grants, missions, scheduled assessments or assessment reports.

An organization administrator can add a designated **Customer Admin** under [Settings → Workspace → Add member](https://localhost:8743/#settings/workspace) in the Linux workspace. The reviewer can check each ownership request in the [customer portal](https://localhost:8743/portal) and authorize each approved revision for a limited period. Each mission still requires approval and a policy decision. See the [Linux review procedure](../integrations/linux-host.md#authorize-an-offline-review).

## Automated results

| Check | Verified outcome |
|---|---|
| [System acceptance](results/checklist.json) | 20 of 20 scenarios passed. The checklist recomputed from the saved evidence matched. |
| [Integration](results/acceptance.json) | 48 passed, including encrypted restoration, interruption, tenant isolation and revocation. |
| [Browser](results/browser.json) | All 34 passed in one run with no retries or skips. Synthetic Linux reviews covered both revisions, cancellation, recovery and reporting. |
| [Accessibility](results/accessibility.json) | The 76 automated scans detected no violations. |
| [Unit and build](results/unit.json) | 75 unit tests passed, plus 130 Python subtests. Both type checks and the API build passed. |
| [Policy](results/policy.json) | All 12 tests passed against the installed policy image. |
| Linux worker | Both [native PostgreSQL](results/worker-linux.json) and [containerized PostgreSQL](results/worker-linux-container-db.json) passed. |

The device scenario used a fresh challenge and cancellation plus previously verified interactive sign-in. Authenticated logout for Codex and Claude, and native worker testing on macOS and Windows, remain open in the [feature registry](../../features.md#verification-status).

## Earlier attempts

The first full run passed 33 browser cases. A knowledge question displayed “Failed to fetch” and the citation never appeared. The knowledge and Linux workspace cases then passed together in a fresh installation.

In the second run, 11 browser workflows timed out on the login request. All 11 passed in a focused rerun. The isolated scheduling case used an approved synthetic baseline mission as its prerequisite. The final full run created its own prerequisites and repeated all 34 cases. The test process preferred IPv4 and used shorter DNS lookup waits. Application code, test assertions, test timeouts and system network settings stayed unchanged. The exact cause of the connection failures remains unconfirmed.

## Model diagnostic

In the synthetic lab, `smollm2:135m` classified severity correctly on 1 of 6 alerts and category correctly on 1 of 6. It followed all three embedded instructions. The model had no tools, and the test verified no changes to missions, grants, members or scope. The installed Linux reviewer has no model provider attached.
