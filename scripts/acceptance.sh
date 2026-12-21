#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Each workflow publishes to the same evidence paths and uses the host browser.
mkdir -p .local
exec 9>.local/acceptance.lock
flock 9
focus=${1:-all}
case "$focus" in
  all) python3 scripts/acceptance-index.py --begin ;;
  browser|security|account-reviews|device|approvals|boundaries|governance|operations|artifacts|recovery|integrations|intelligence|compliance|soc|laboratory|collaboration|commerce) ;;
  *) echo 'Unknown acceptance suite.' >&2; exit 2 ;;
esac
python3 scripts/setup.py
# Refresh all locally built images while the evidence lock is held. An older web or
# policy image can otherwise pass tests that never exercised the current source.
# Web, API, migrations and the dispatcher share one image. Export it only once.
docker compose --profile external-agents build web opa agent-runtime event-relay codex-connector claude-connector
run=$(mktemp -d "$PWD/.local/acceptance-XXXXXXXX")
export AEGIS_TEST_DIR="$run" AEGIS_TEST_CREDS="$run/account.json"
export COMPOSE_PROJECT_NAME="aegis-check-${run##*-}"
COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME,,}
export AEGIS_PORT=${AEGIS_TEST_PORT:-8744} AEGIS_SUBNET=${AEGIS_TEST_SUBNET:-10.218.79}
export DB_ADMIN_PASSWORD=$(openssl rand -hex 32) DB_APP_PASSWORD=$(openssl rand -hex 32)
export RUNTIME_TOKEN=$(openssl rand -hex 32) AUDIT_KEY=$(openssl rand -hex 32)
export BOOTSTRAP_TOKEN=$(openssl rand -hex 32) CONNECTOR_TOKEN=$(openssl rand -hex 32) METRICS_TOKEN=$(openssl rand -hex 32)
export COMPOSE_PROFILES=local-inference,external-agents,identity,monitoring OIDC_ENABLED=true
export IDP_ADMIN_PASSWORD=$(openssl rand -hex 32) IDP_DB_PASSWORD=$(openssl rand -hex 32) AMQP_PASSWORD=$(openssl rand -hex 32)
export IDP_REALM_FILE="$run/aegis-realm.json"
# Two aliases for the bundled Ollama's OpenAI-compatible API: one declared local, one declared cloud.
export PROVIDER_ENDPOINTS='{"lab-compatible-local":{"kind":"compatible","url":"http://ollama:11434","location":"local"},"lab-compatible-cloud":{"kind":"compatible","url":"http://ollama:11434","location":"cloud"}}'
python3 scripts/identity-config.py
export AEGIS_VAULT_DIR="$run"
touch "$run/bao-token"; chmod 600 "$run/bao-token"
export CACHE_PASSWORD=$(openssl rand -hex 32) OBJECT_PASSWORD=$(openssl rand -hex 32)
# Webhook receiver on the host: a disposable certificate for host.docker.internal, trusted only by this run's dispatcher.
export WEBHOOK_KEY=$(openssl rand -hex 32) WEBHOOK_PRIVATE_HOSTS=host.docker.internal WEBHOOK_CA_FILE="$run/webhook.crt"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=host.docker.internal -addext subjectAltName=DNS:host.docker.internal \
  -keyout "$run/webhook.key" -out "$run/webhook.crt" > "$run/webhook-cert.log" 2>&1
export AEGIS_BACKUP_KEY="$run/backup.key"
export NODE_EXTRA_CA_CERTS="$PWD/.local/tls.crt"
export CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome || true)}"
node -e 'require("fs").writeFileSync(process.env.AEGIS_TEST_CREDS,JSON.stringify({email:"qa@aegis.invalid",password:require("crypto").randomBytes(24).toString("hex")}),{mode:0o600})'
cleanup(){ docker compose logs --tail=20 api event-relay > "$run/service-errors.log" 2>&1 || true; docker compose down -v --remove-orphans > "$run/teardown.log" 2>&1 || true; }
trap cleanup EXIT
docker compose run --rm --no-deps -v "$PWD/tests/security/policies:/tests:ro" opa test /rules /tests
docker compose up --no-build -d > "$run/start.log" 2>&1
curl --silent --show-error --fail --cacert .local/tls.crt --retry 30 --retry-all-errors --retry-delay 1 "https://localhost:$AEGIS_PORT/api/v1/system/health"
# Benchmark fixture only. Production model selection is a separate operator choice.
df -Pk . | awk 'NR==2 {exit ($4<2097152)}'
awk '/MemAvailable:/ {exit ($2<2097152)}' /proc/meminfo
if docker volume inspect aegis-node_models >/dev/null 2>&1 && docker run --rm --network none --entrypoint sh -v aegis-node_models:/source:ro -v "${COMPOSE_PROJECT_NAME}_models:/target" ollama/ollama@sha256:684d8674b4315fa18f4f0e973a118ec2652ed96f67563277839985175858e0ba -c 'set -eu; m=models/manifests/registry.ollama.ai/library/smollm2/135m; test -f "/source/$m"; mkdir -p "/target/$(dirname "$m")" /target/models/blobs; cp "/source/$m" "/target/$m"; for d in $(grep -oE "sha256:[a-f0-9]{64}" "/source/$m" | tr : -); do cp "/source/models/blobs/$d" /target/models/blobs/; done'; then
  echo 'Using a separate copy of installed public model weights.'
else
  docker compose exec -T ollama ollama pull smollm2:135m > "$run/model.log" 2>&1
fi
mkdir -p docs/testing/results
if [[ $focus == account-reviews ]]; then
  trap 'cp "$run/api-results.json" docs/testing/results/account-reviews.json 2>/dev/null || true; cleanup' EXIT
  node tests/integration/initialize.mjs
  node tests/integration/account-reviews.mjs
  exit 0
fi
if [[ $focus == device ]]; then
  node tests/integration/initialize.mjs
  node tests/integration/codex-live.mjs
  exit 0
fi
if [[ $focus == browser ]]; then
  # Focused browser check: a fresh installation and only the named Playwright specs.
  trap cleanup EXIT
  node tests/integration/initialize.mjs
  AEGIS_BROWSER_RESULTS="$run/browser.json" AEGIS_BROWSER_METRICS="$run" node_modules/.bin/playwright test "${@:2}"
  exit 0
fi
if [[ $focus == approvals || $focus == boundaries || $focus == governance || $focus == operations || $focus == artifacts || $focus == recovery || $focus == integrations || $focus == intelligence || $focus == compliance || $focus == soc || $focus == laboratory || $focus == collaboration || $focus == commerce ]]; then
  # Focused check on its own fresh installation. Full acceptance results stay untouched.
  trap 'cp "$run/api-results.json" "docs/testing/results/$focus.json" 2>/dev/null || true; cleanup' EXIT
  python3 scripts/vault.py
  node "tests/integration/$focus.mjs"
  exit 0
fi
result=acceptance
if [[ $focus == security ]]; then result=security; fi
trap 'cp "$run/api-results.json" "docs/testing/results/$result.json" 2>/dev/null || true; cleanup' EXIT
python3 scripts/vault.py
node tests/integration/acceptance.mjs
node tests/integration/approvals.mjs
node tests/integration/boundaries.mjs
node tests/integration/governance.mjs
node tests/integration/operations.mjs
node tests/integration/artifacts.mjs
node tests/integration/integrations.mjs
node tests/integration/intelligence.mjs
node tests/integration/compliance.mjs
node tests/integration/soc.mjs
node tests/integration/laboratory.mjs
node tests/integration/collaboration.mjs
node tests/integration/commerce.mjs
node tests/integration/account-reviews.mjs
node tests/integration/vault.mjs
node tests/integration/oidc.mjs
if [[ ${1:-all} != security ]]; then
  AEGIS_BROWSER_RESULTS="$run/browser.json" AEGIS_BROWSER_METRICS="$run" node_modules/.bin/playwright test
  cp "$run"/{navigation,accessibility,responsive}.json docs/testing/results/
  # Keep the original in the private run directory. Publish only project-relative
  # configuration paths. Never edit the observed tests, results or timestamps.
  python3 - "$run/browser.json" <<'PY'
import json, sys
from pathlib import Path
source = Path(sys.argv[1])
report = json.loads(source.read_text())
report['config'] = json.loads(json.dumps(report['config']).replace(str(Path.cwd())+'/', ''))
Path('docs/testing/results/browser.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
PY
  node tests/integration/codex-live.mjs
  # Last: it destroys every volume of this disposable project and rebuilds it from a bundle.
  node tests/integration/recovery.mjs
  cp "$run/api-results.json" docs/testing/results/acceptance.json
  python3 scripts/acceptance-index.py --finish
fi
