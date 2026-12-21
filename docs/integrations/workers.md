# Outbound review workers

The Python worker connects outbound over HTTPS and performs one fixed operation. It computes the digest of a synthetic challenge and the control plane verifies the returned digest independently. The worker keeps the challenge in memory. No customer filesystem or network access is required. The default server listens on loopback. To enroll a remote machine, use a reachable TLS ingress and its trusted CA.

## Enroll

1. Open **Settings → External review workers → Enroll worker**. Copy the organization ID.
2. On the worker machine, in a private directory under its service account, prepare a new identity. Replace the placeholders with the installation's HTTPS origin and the displayed organization ID.

   ```sh
   python3 /path/to/services/worker-manager/worker.py --prepare ./worker-key --organization ORGANIZATION_ID --url https://localhost:8743
   ```

3. Paste the printed **public pairing code** into Settings, choose Local or Remote, name the worker, and approve. The code expires ten minutes after creation. An approval retry for the same worker is safe. A new file is required if the code expires. To redisplay the code during its lifetime, run the worker with `--show-pairing ./worker-key`.
4. Copy the public worker ID from Settings. Start the worker under the same OS account.

   ```sh
   python3 /path/to/services/worker-manager/worker.py --identity ./worker-key --worker WORKER_ID --ca /path/to/ca.crt
   ```

5. In Settings, select **Request review**. The worker publishes a heartbeat, claims its lease, and returns the digest. Settings displays the result, last heartbeat and worker details. Use `--once` for a single poll. For system-trusted TLS, omit `--ca`. The local installation certificate is `.local/tls.crt`.

On Linux and macOS the worker creates an owner-only file and refuses symlinks or broadly readable files. The Windows helper protects the entire identity, including its pinned HTTPS origin, with current-user DPAPI. Run it with the Windows Python launcher or interpreter. Native Windows and macOS verification is configured in CI and awaits execution on those systems. [Microsoft DPAPI documentation](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata)

## Rotate, suspend or revoke

Prepare a fresh file under a new filename. Open **Rotate credential** for the enrolled worker and paste the new public code. The worker ID stays the same. Run the worker with the new identity file. Existing environment-provisioned bearers continue to work until rotation or revocation. Upgraded agents reduce their heartbeat to the legacy format when an older control plane rejects inventory fields.

Rotation invalidates the previous bearer and outstanding leases in one transaction. A running review with attempts remaining returns to the queue and obtains a fresh lease. The server retains spent pairing fingerprints to prevent reuse after rotation or revocation.

Use **Settings → Execution control → Worker** to suspend execution while allowing heartbeats. Explicit recovery permits new authorized work. **Revoke worker** cancels queued and running reviews and prevents further connections.

## Inventory and execution limits

Worker details show the enrolled location, reported OS and architecture, Python runtime, logical CPU count and physical memory where the OS provides them. These are host readings and may exceed the resources available to a container. Use `--gpu-count N` to declare the available accelerators if known. An absent count is shown as unreported. The control plane validates the inventory schema. These fields never change the worker's capabilities.

Each worker can hold one live synthetic review lease at a time. Leases expire after 30 seconds. Reassignment changes the lease and permits up to three attempts. Continuous workers retry transient connectivity failures with bounded backoff. They refuse HTTP redirects on authenticated requests. The only accepted task is the fixed fixture digest review. A stale lease is discarded before the next poll. Task IDs, lease IDs and fixture nonces must be canonical UUIDs.

## Native verification

The [native integration check](../../tests/integration/worker-native.mjs) launches the released Python worker against a loopback TLS server with the application’s worker controller and an empty PostgreSQL cluster. It exercises local identity storage across processes, tenant isolation, inventory, digest submission, rotation, old-credential denial and revocation. It has no dependency on the installed database or cloud accounts.

Use Node 24, Python 3.11 or newer, OpenSSL and the locked project dependencies. Run `npm ci`, `npx prisma generate` and `npm run build:api`. On Linux, `make verify-worker` uses a disposable PostgreSQL container. On macOS or Windows set `PG_BIN` to the PostgreSQL 16+ binary directory, run `python3 tests/unit/test_worker_identity.py` (use `python` on Windows) and `node tests/integration/worker-native.mjs` as an ordinary OS user. The runner creates and removes its own cluster.

The [CI matrix](../../.github/workflows/verify.yml) saves `test-results/worker-native.json` from each host. The report identifies the native OS and hashes the worker sources with normalized line endings. Compare results for matching sources. The [Linux run](../testing/results/worker-linux.json) passed. Native macOS and Windows results are outstanding.
