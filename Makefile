SHELL := /bin/bash
COMPOSE := docker compose
.PHONY: node-version setup setup-token start stop restart status logs migrate test test-e2e test-security backup restore demo
setup:
	python3 scripts/setup.py
setup-token:
	@sed -n 's/^BOOTSTRAP_TOKEN=//p' .env
start: setup
	$(COMPOSE) build
	$(MAKE) test-policy
	$(COMPOSE) up -d --no-build
	python3 scripts/vault.py
stop:
	$(COMPOSE) --profile '*' stop
restart:
	$(COMPOSE) restart
	python3 scripts/vault.py
status:
	$(COMPOSE) --profile '*' ps -a
logs:
	$(COMPOSE) logs --tail=100 -f
migrate:
	$(COMPOSE) run --rm migrate
tests/toolchain/node_modules/.package-lock.json: tests/toolchain/package-lock.json
	npm ci --prefix tests/toolchain --no-audit --no-fund
.local/pytest-env/.requirements-installed: tests/toolchain/requirements.lock
	python3 -m venv .local/pytest-env
	.local/pytest-env/bin/python -m pip install --disable-pip-version-check -r tests/toolchain/requirements.lock
	touch $@
node-version:
	@node -e 'const [major]=process.versions.node.split(".").map(Number);if(major<24){console.error("Node "+process.version+" found. The suites need Node 24 or later (see .nvmrc): nvm use");process.exit(1)}'
test: node-version tests/toolchain/node_modules/.package-lock.json .local/pytest-env/.requirements-installed
	npm test
	npm run typecheck
	npm run build:api
	node --experimental-vm-modules tests/toolchain/node_modules/jest/bin/jest.js --config tests/toolchain/jest.config.cjs --runInBand
	tests/toolchain/node_modules/.bin/vitest run --config tests/toolchain/vitest.config.mts
	.local/pytest-env/bin/python -m pytest -q tests/unit
test-e2e: node-version
	bash scripts/acceptance.sh
test-security: node-version
	bash scripts/acceptance.sh security
.PHONY: test-policy
test-policy:
	$(COMPOSE) build opa
	$(COMPOSE) run --rm --no-deps -v "$(CURDIR)/tests/security/policies:/tests:ro" opa test /rules /tests
backup:
	@python3 scripts/backup.py backup
restore:
	@test -n "$(FILE)" || (echo 'Use make restore FILE=path/to/backup.aegis'; exit 1)
	@python3 scripts/backup.py restore --file "$(FILE)"
demo:
	NODE_EXTRA_CA_CERTS=.local/tls.crt node scripts/demo.mjs

.PHONY: verify-archive recover-archive
verify-archive:
	$(COMPOSE) exec -T api node - "$(DATABASE)" < scripts/recover-artifacts.cjs
recover-archive:
	$(COMPOSE) exec -T api node - "$(DATABASE)" --restore-missing < scripts/recover-artifacts.cjs

.PHONY: verify-agents verify-vllm vllm-status verify-account-ui verify-frontend agent-status
verify-frontend: node-version
	NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/integration/served-ui.mjs

# Live checks against this installation after a person has signed in (agents) or the vllm-inference profile is on.
# Add DISCONNECT=1 to also prove sign-out; that signs the accounts out.
verify-agents:
	NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/integration/agents-live.mjs $(if $(filter 1,$(DISCONNECT)),--disconnect,)
agent-status: node-version
	NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/integration/agents-live.mjs --status-only
verify-account-ui: node-version
	CHROME_BIN="$${CHROME_BIN:-$$(command -v google-chrome || true)}" NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/integration/account-ui.mjs
vllm-status: node-version
	NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/integration/vllm-live.mjs --status-only
# The full lifecycle test stops and restarts the bundled vLLM service.
verify-vllm: node-version
	NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/integration/vllm-live.mjs
.PHONY: agent-login
# Signs one organization in to Claude Code with that organization's own Claude account. The unmodified CLI's own
# login runs in this terminal; the account holder completes it. Usage: make agent-login AGENT=claude ORG=<organization id>
agent-login:
	@test "$(AGENT)" = claude || { echo "AGENT=claude is the terminal sign-in; Codex signs in from Settings with a device code." >&2; exit 2; }
	@docker compose --profile external-agents up -d claude-connector >/dev/null
	docker compose --profile external-agents exec claude-connector agent-login "$(ORG)"

.PHONY: backup-installation recover-installation
# Full-installation recovery (docs/deployment/backup.md). Keep the backup key separately from the bundles.
backup-installation:
	@python3 scripts/recovery.py backup $(if $(FILE),--file "$(FILE)")
recover-installation:
	@test -n "$(FILE)" || (echo 'Use make recover-installation FILE=path/to/installation.aegis'; exit 1)
	@python3 scripts/recovery.py restore --file "$(FILE)"

.PHONY: member-role
# Host-only, authenticated member administration. Supply ORG, MEMBER, FROM_ROLE and TO_ROLE.
member-role:
	@docker compose exec -T api node -e "$$(cat scripts/member-role.cjs)" -- "$$ORG" "$$MEMBER" "$$FROM_ROLE" "$$TO_ROLE" < "$${AEGIS_ADMIN_FILE:-.local/operator.json}"

.PHONY: verify-worker
verify-worker: node-version
	npm run build:api
	node tests/integration/worker-native.mjs $(if $(filter Linux,$(shell uname -s)),--docker,)
