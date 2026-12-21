# ADR 0002 · Atomic evidence and event delivery

Write all assessment observations, findings, evidence metadata, reportable state and audit events inside a tenant transaction. Upload an immutable, content-verified object before final publication. A failed database commit can leave an unreachable object, which requires offline garbage collection. PostgreSQL retains the original bytes to support verification and recovery.

Insert outbox records in the same transaction as audit events. Publisher confirms and persistent, tenant-specific RabbitMQ queues bridge database state to downstream notifications. A duplicate event uses the original UUID as the projection key. Outbox retries and received bad messages have distinct dead-letter handling. The narrow task queue remains PostgreSQL-backed so a lease, scope check and publication can use one transaction.
