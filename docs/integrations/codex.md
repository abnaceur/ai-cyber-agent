# Codex account connector

OpenAI work runs through the official Codex CLI, signed in with the organization's own ChatGPT account. No OpenAI API key is configured, stored or passed to the CLI.

## Sign in

Enable the `external-agents` Compose profile and run `make start`. As a provider administrator, open **[Settings → Codex](https://localhost:8743/#settings/codex)** and wait for **Check authentication** to finish. If a sign-in is needed, choose **Start device sign-in**. Follow the HTTPS verification link and enter the one-time code only on OpenAI’s page. If your account restricts device sign-in, check the account or workspace settings.

The panel checks progress automatically every four seconds. **Show device code** reopens the same pending challenge after navigation. The panel drops the code at expiry, cancellation or completion. Retry after expiry with a fresh challenge. If the connector is unavailable, check the service and use **Check authentication**. **Disconnect account** asks for confirmation, stops the organization’s active Codex review and runs the official logout protocol. The connector reads the account again before confirming success.

The connector verifies CLI 0.175.0 and uses its App Server stdio protocol for the account lifecycle. It sends the documented chatgptDeviceCode variant and validates the verification host. Each organization has its own CODEX_HOME on the connector's private `codex-accounts` volume, so a sign-in survives restarts and is never shared between organizations. Each runtime is capped and rejects tool and approval requests.

## Reviews

In Providers, add the `codex-account` endpoint with model `default` (the account's default model). Select **Test account sign-in**. The test checks account status without sending a prompt. In **Agent fleet** register a separate agent with this provider, **Cloud permitted for non-restricted control outcomes** and **Evidence interpretation only**. In a completed, authorized mission choose the agent under **Independent AI review** and select **Request interpretation**.

A peer interpretation runs `codex exec` once, with a read-only sandbox, `--ephemeral`, `--ignore-user-config`, `--ignore-rules`, an output schema, a scratch directory and a 90-second limit. Only control identifiers and pass or gap outcomes are sent. Policy refuses restricted evidence and reviewers whose data policy is local-only. When the organization has not signed in, the review is refused before any data is sent. Every request is recorded in `GET /providers/usage` with its outcome and token counts. Closing the request terminates the CLI.

The [disposable challenge and cancellation](../testing/results/codex.json), [installed device sign-in](../testing/results/codex-device.json) and [signed-in interpretation](../testing/results/agents-live.json) were verified separately. The live account stayed signed in. Authenticated logout has been exercised with a [disposable fixture](../testing/results/account-reviews.json). F-018 remains open for an authorized live logout.

[Official authentication](https://developers.openai.com/codex/auth/) · [App Server protocol](https://developers.openai.com/codex/app-server/)

## Verifying a signed-in account

`make agent-status AGENT=codex` checks authentication. `make verify-agents AGENT=codex` creates a synthetic authorized mission and sends one review through the signed-in account. This can consume plan usage. The test checks the citation and usage row and retires its test agents. It preserves sign-in by default. Only an administrator authorized to end the organization’s session should add `DISCONNECT=1`. [Verification procedure](../testing/acceptance.md#agent-accounts)
