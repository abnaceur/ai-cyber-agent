# Threat model

Trust boundaries include the browser, TLS ingress, identity service, control plane, database migration service, policy service, review runtime, model server, Codex process and remote workers. Treat every source snapshot, knowledge document and room message as untrusted. Browser-controlled organization IDs, model text and worker responses cannot define execution authority.

Tenants share trusted control-plane services. The API establishes tenant context from authenticated membership and uses PostgreSQL row policies and composite foreign keys for operational records. A fully compromised control plane or database superuser exceeds the isolation guarantee. Signed audit chains can detect edits inside the database subject to protection of the application HMAC key. Independent custody of saved checkpoints and the HMAC key is a deployment responsibility.

The review worker has a read-only root, bounded tmpfs, CPU and RAM limits, dropped capabilities and a private network. It sees the snapshot or artifact for one typed request and authenticates the caller before parsing any body. Artifact parsing happens only here, never in the API. Its internal network includes the policy API. An OPA management authorization policy allows the health check and a single decision endpoint. A process on the private network cannot load replacement policy through the HTTP management API. Current adapters evaluate primitive boolean settings and synthetic events. No uploaded binaries are run.

See policies.md for dispatch and cancellation. Multi-tenant adversarial testing, disaster recovery beyond the application database and production SSO policy require independent review.

An operator who observes a worker pairing code can approve the public commitment. Authenticating to the worker channel also requires the private random value kept by the worker. Replayed approvals cannot restore an old credential. Rotation clears prior leases, and a partial unique index fences concurrent dispatch. Worker hardware and platform declarations are untrusted descriptive metadata. [Worker protocol](../integrations/workers.md)

A saved audit checkpoint authenticates the ordered event IDs, sequences and event hashes for a specific tenant prefix. It can reveal a truncated or divergent restore when the retained checkpoint survives outside the affected storage boundary. Authenticity depends on the installation HMAC key. Saving a checkpoint is an explicit auditor action. [Verification procedure](policies.md)
