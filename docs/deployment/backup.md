# Backup and recovery

Run make backup to create an authenticated AES-256-GCM archive of a PostgreSQL custom dump under .local/backups/. Python cryptography is required on the host. The first backup creates an owner-readable 32-byte key in .local/backup.key. AEGIS_BACKUP_KEY can select a separately protected key file. Preserve that key and the deployment audit key securely outside the backup host. Losing either affects recovery or audit verification.

Run make restore FILE=.local/backups/archive.aegis. The tool verifies the authentication tag before creating a new database named aegis_recovery_ followed by a random suffix and restores in one transaction. Existing databases are never overwritten by this command. Inspect evidence digests, record counts and audit integrity in the restored database before an operator-directed cutover. Invalidate previous sessions, worker tokens and execution leases before accepting traffic from a restored copy.

After restore, run the following commands with the database name printed by the restore command. Verification reads all source bytes through the application database role, recomputes each SHA-256 and compares it with the object archive. To reconstruct missing objects on a recovery installation, use the second command. It checks existing objects and fails if their bytes differ. Run it while recovery storage is quiescent.

```sh
make verify-archive DATABASE=aegis_recovery_...
make recover-archive DATABASE=aegis_recovery_...
```

This archive covers application database records, including snapshot bytes, findings, report versions, outbox state and audit history. Independent recovery material includes the Keycloak database, OpenBao raft state and unseal shares, object storage, TLS and audit keys, RabbitMQ volume and installed model weights. The PostgreSQL archive retains the source bytes used to reconstruct current evidence objects. The acceptance suite restores to a separate database, removes one object only in its disposable test store, verifies a failed read, reconstructs the missing object and checks its SHA-256 through the API. The suite also rejects a modified encrypted backup.

Retain a tenant audit checkpoint outside the database backup before a recovery drill. After restoring, compare the file from **Audit trail** with the restored installation. A checkpoint saved after the chosen backup can legitimately report a missing suffix. Restore the original audit key through your key-recovery procedure. [Audit verification](../security/policies.md)

## Full installation recovery

`make backup` protects the application database only. To rebuild a whole installation after losing its host or volumes, also take installation bundles:

```sh
make backup-installation                      # writes .local/backups/installation-<UTC time>.aegis
make backup-installation FILE=/secure/path/installation.aegis
```

The bundle is one AES-256-GCM file encrypted with the same backup key. It contains the database, every provider credential read from OpenBao, the installation configuration (the values Compose uses: environment over .env), the TLS certificate and key, and a manifest. The manifest records each member's digest, the applied migrations, and counts and audit chain heads for verification. It never contains OpenBao unseal or root material, agent account sign-ins or model weights. Store bundles off-host. Store the backup key separately from them, because whoever holds both can read every credential and record.

The database dump and its manifest share a [PostgreSQL snapshot](https://www.postgresql.org/docs/16/functions-admin.html#FUNCTIONS-SNAPSHOT-SYNCHRONIZATION). The exporter keeps the transaction open while [pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html) reads the same state. A new asset or audit event committed during the dump therefore appears in a later backup. New manifests also count memberships, assets and configuration revisions. Older authenticated bundles remain readable. Avoid rotating provider credentials during a backup because OpenBao is a separate store.

### Recover on a new host

1. Install the same or a newer release of this software and its prerequisites (installation.md).
2. Place the backup key at .local/backup.key (or set AEGIS_BACKUP_KEY).
3. Write the configuration from the bundle and keep it owner-only. The AUDIT_KEY must match for the audit chain to verify.
   ```sh
   (umask 077; python3 scripts/recovery.py config --file installation.aegis > .env)
   ```
4. Put the bundle's TLS identity in place if you do not issue a new certificate, then start a fresh installation: `make start`. This initializes a new OpenBao store with its own recovery record. Do not complete web setup.
5. Restore and verify:
   ```sh
   make recover-installation FILE=installation.aegis
   ```

The restore verifies the bundle and each member digest before changing the target. It checks the running audit key and applied migrations, stops the database clients and checks again that the target has no organizations. After loading the database, it imports credentials into the new store and rebuilds the evidence archive with a single isolated command. Application writers remain stopped while it compares counts, audit heads, credentials and object digests with the saved state.

A successful restore reports `verified` and `clients_resumed` as true. Normal activity after startup can append new audit events. Compare the previous signed checkpoint in **Audit trail** to verify continuity.

- A refusal exits with code 2. If the database replacement stopped before the dump committed, confirm the installation is empty before retrying.
- A verification mismatch exits with code 3. The restored database remains available for inspection with the application writers stopped. Keep it offline, review the reported mismatches, and retry from a known good bundle on a fresh target. Never erase a populated installation to retry.
- If an archive or credential step fails after the database was loaded, the writers also stay stopped. Preserve the failed target for investigation.

After recovery, organizations sign in to Codex and Claude Code again, local models are reinstalled (local-ai.md), and external identity provider users come from that provider's own backup. Rotate the backup key and take a new bundle once the installation is accepted.

RECOVERY-001 (`bash scripts/acceptance.sh recovery`) runs this procedure end to end on a disposable installation. It deletes every volume and the vault recovery record, starts fresh, refuses a populated target, a modified bundle and a wrong key, survives an interrupted restore, and verifies sign-in, evidence, audit history and the provider credential afterwards.

### Schedule and drills

Run `make backup` and `make backup-installation` from the host's scheduler, for example daily, and copy the output off-host. The recovery point is the age of the newest bundle. The recovery time is the time to install and start a fresh installation plus the restore, which takes minutes for laboratory-sized data. Rehearse recovery on a separate host at least quarterly and keep each report. The platform does not provide automated failover.
