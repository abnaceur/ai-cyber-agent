# Local model integration

Enable the local-inference profile. Check available disk on Docker's volume filesystem, available RAM, CPU allocation and the selected model's published size. The default Ollama container has a 2 GiB memory ceiling, two CPUs and one concurrent generation. Model installation is explicit.

```sh
docker compose --profile local-inference up -d ollama
docker compose exec ollama ollama list
docker compose exec ollama ollama pull smollm2:135m
```

The small model above is the test fixture for structured inference. The application discovers installed models through the Ollama tags endpoint and never hardcodes an agent's model. In Providers select Add provider, choose the approved endpoint and model, then test structured output. A successful inference must validate against the health schema. A failed or unavailable provider becomes DEGRADED. Use Enable, Disable and Remove to manage the connection.

Assign a tested local provider to an independent reviewer in Agent fleet. In a completed, still-authorized mission, request a peer interpretation. Only rule identifiers and boolean outcomes leave the API. No private snapshot text, objectives, room notes or credentials enter the model prompt. The suggestion remains in the mission room. A server-side check rejects a recommendation that conflicts with the source observations. See docs/testing/benchmarks.md for measured quality. Model processing does not change finding status.

Deployment-managed PROVIDER_ENDPOINTS maps approved endpoint aliases to protocol, URL and, for OpenAI-compatible servers only, an optional server-side credential variable. Pass this JSON to the API in a private Compose override. Types are ollama, compatible and vllm. Each endpoint declares `location` as `local` or `cloud`; anything undeclared is treated as cloud. Structured output uses Ollama format schemas or OpenAI-style `json_schema` response formats. An agent may name a fallback provider that serves when its primary is disabled; it must satisfy the agent's data policy, and the interpretation is labeled when the fallback answered. External network access must be expressly provisioned. [Ollama structured responses](https://docs.ollama.com/capabilities/structured-outputs) · [Benchmark model card](https://ollama.com/library/smollm2:135m)

## vLLM

vLLM is a self-hosted model server. It has no accounts or sign-in, so the platform registers it as a credential-free endpoint and refuses to attach a credential to it. Declare it local only when it runs on infrastructure you control:

```json
{"lab-vllm":{"kind":"vllm","url":"http://vllm.internal:8000","location":"local"}}
```

The platform discovers models through `/v1/models` and tests `json_schema` structured output through the OpenAI-compatible protocol.

### Bundled vLLM server

The Compose file includes an optional `vllm` service, switched off by default. It needs an NVIDIA GPU and the NVIDIA container runtime. By default it serves `Qwen/Qwen2.5-0.5B-Instruct` in half precision, which fits a 4 GB card. Weights are downloaded anonymously from Hugging Face on first start and kept in the `vllm-models` volume. To enable it, add `vllm-inference` to `COMPOSE_PROFILES` and declare the endpoint in `.env`, then run `make start`:

```sh
COMPOSE_PROFILES=identity,external-agents,local-inference,vllm-inference
PROVIDER_ENDPOINTS={"lab-vllm":{"kind":"vllm","url":"http://vllm:8000","location":"local"}}
```

Set `VLLM_MODEL`, `VLLM_SERVED_NAME` and `VLLM_GPU_MEMORY` (fraction of GPU memory, default 0.6) to serve a different model. The first start takes several minutes while the model loads. Then open Providers, choose the `lab-vllm` endpoint, pick the discovered model, register it and run the health test.

Run `make vllm-status` to check discovery and the current registration without changing the provider or stopping the service. To measure the selected model, use [Laboratory → AI security assessment](laboratory.md#ai-security-assessment).

**Schedule downtime for `make verify-vllm`.** The full VLLM-001 check registers temporary providers, exercises schema validation, rejects a credential and an unsupported model, stops and restarts the bundled vLLM service, then disables and removes the temporary providers. Both commands use the installation certificate and close their temporary operator sessions. [Lifecycle result](../testing/results/vllm.json)

## OpenAI and Anthropic

OpenAI and Anthropic are not reached through vendor API keys. Each organization signs in to the official agent CLI with its own account: ChatGPT through Codex (docs/integrations/codex.md) and Claude through Claude Code (docs/integrations/claude-code.md). Both appear as the built-in cloud endpoints `codex-account` and `claude-account`.
