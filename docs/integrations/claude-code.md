# Claude Code account connector

Anthropic work runs through the official, unmodified Claude Code CLI (2.1.341), signed in with the organization's own Claude account. No Anthropic API key, auth token or long-lived OAuth token is configured, stored or passed to the CLI.

## Terms

Anthropic permits running Claude Code in a product only under its Commercial Terms. The binary must stay unmodified, and each end user must authenticate with their own Claude subscription or API key. A third party may not offer Claude.ai login inside its own application, route requests through one subscription on behalf of others, or collect, store or intermediate Claude credentials. Accordingly:

- Each organization signs in with its own Claude account. Never sign one account in for several organizations.
- Sign-in completes only in Claude Code's own login, in the operator terminal. The web application never shows, accepts or relays sign-in codes or tokens.
- The connector refuses to serve when the CLI reports any credential other than a Claude account sign-in.

[Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) · [Authentication](https://code.claude.com/docs/en/authentication)

## Sign in

Open **[Settings → Claude Code](https://localhost:8743/#settings/claude)** and expand **Operator sign-in command**. The account holder runs the displayed command on the server.

```sh
make agent-login AGENT=claude ORG="$ORG_ID"
```

Use the organization ID in the displayed command. The command starts the `claude-connector` service and runs `claude auth login` inside it with a clean environment and that organization's own CLAUDE_CONFIG_DIR on the private `claude-accounts` volume. Open the printed claude.ai link, sign in, and paste the code into the same terminal. Then use **Check authentication** in Settings. It shows the state and when the sign-in ends. Run the command again before that date. **Sign out** requires confirmation. It stops active Claude reviews in this organization, runs `claude auth logout` and confirms the result with a new status check.

## Reviews

In Providers, add the `claude-account` endpoint with model `sonnet`, `opus` or `haiku`. Choose **Test account sign-in** to check readiness without sending a prompt. Under **Agent fleet**, register an independent reviewer with this provider, **Cloud permitted for non-restricted control outcomes** and **Evidence interpretation only**. Open a completed mission with a current grant and select **Independent AI review → Request interpretation**.

A peer interpretation runs `claude -p` once with `--restricted`, no tools, `--strict-mcp-config`, no slash commands, no session persistence, two turns at most, a replacement system prompt, a JSON schema, a scratch directory and a 90-second limit. Only control identifiers and pass or gap outcomes are sent. Policy refuses restricted evidence and reviewers whose data policy is local-only. When the organization has not signed in, the review is refused before any data is sent. Every request is recorded in `GET /providers/usage` with its outcome, token counts and the CLI's estimated cost. Closing the request terminates the CLI.

The [installed review](../testing/results/agents-live.json) returned a cited interpretation and one completed usage record. GOVERNANCE-001 verified refusal through the signed-out official CLI. A [disposable fixture](../testing/results/account-reviews.json) exercised logout during review, refusal after logout and recovery. The installed account stayed signed in. F-016 remains open for an authorized live logout.

## Verifying a signed-in account

`make agent-status AGENT=claude` checks authentication. `make verify-agents AGENT=claude` runs one synthetic authorized review and records the result. This can consume plan usage. It keeps the account signed in by default. Only an administrator authorized to end the organization’s session should add `DISCONNECT=1`. [Verification procedure](../testing/acceptance.md#agent-accounts)
