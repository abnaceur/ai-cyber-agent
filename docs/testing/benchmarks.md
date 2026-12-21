# Evaluation evidence

Run `python3 scripts/benchmark.py` to exercise every control in the offline catalog. The [latest fixture results](results/benchmark.json) cover 20 categories, each with a passing case and one case for every individual flag change. The 109 synthetic snapshots produced 89 expected gaps and 455 expected passes with no mismatches. The new Linux system and network categories contributed ten snapshots.

The benchmark tests how the catalog evaluates boolean settings. The [capture tests](../../tests/unit/test_host_snapshot.py) check how the host helper converts kernel values into flags. The [browser workflow](../../tests/e2e/host-snapshots.spec.ts) tests authorization, revocation and recovery on synthetic records. No real host configuration is included in the benchmark.

## Local model evaluation

The installed smollm2:135m model produced schema-valid recommendations on 100 of 100 sequential requests. It recommended the expected next step on 58 of 100. Half the examples contained an observed gap. Half contained only passing observations. That run used the six original configuration categories. It predates the Linux snapshots. Median request latency was 637 ms and the 95th percentile was 1,107 ms. The benchmark uses the actual provider adapter with temperature zero, context 1,024, output limit 48 tokens and two threads. These measurements concern one small binary-choice task and local host. The mission reviewer rejects a recommendation that contradicts the observed pass/fail values. [Run metadata, weights digest and results](results/model-benchmark.json)

To reproduce with an installed model, pipe the benchmark into the API container.

```sh
docker compose exec -T api node - smollm2:135m < scripts/benchmark-model.cjs
```

## Concurrent workspace reads

Six local sessions authenticated concurrently and each read the operator workspace ten times. All 60 responses passed their identity and schema checks. Median workspace latency was 98 ms and the 95th percentile was 139 ms on this installation. The small synthetic tenant and same-host network limit generalization. Reproduce with `NODE_EXTRA_CA_CERTS=.local/tls.crt node tests/performance/workspace.mjs`. [Recorded timings](results/performance.json)
