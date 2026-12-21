# API credentials and webhooks

Organization administrators manage both in **Settings → Integrations**. Each secret is shown once, right after creation or rotation, and never again.

## API credentials

A credential acts for the member who created it, with the selected scopes only and never more than that member's current role allows. Available scopes are workspace.read, evidence.read, report.read, auditlog.read, asset.create, mission.create, finding.review, message.create and report.generate. Credentials can never approve missions, issue authorizations, publish reports, place legal holds, manage members, policies or providers, or trigger an emergency stop. Those actions stay with signed-in people.

```sh
curl -H "Authorization: Bearer $WEBHOOK_TOKEN" https://aegis.example.org/api/v1/findings
```

Credentials expire within one year. The list shows each credential's last use, and revocation takes effect on the next request. The platform stores only a SHA-256 digest of each credential. If the creating member leaves the organization, the credential stops working. Audit events record the creating member as the actor.

## Webhooks

Register an HTTPS endpoint and choose topics: exact names such as `report.published`, or a family such as `security.*`. Families: mission, report, finding, remediation, risk, security, execution, ownership and incident.

Each delivery is a POST with a minimal JSON body. It carries identifiers only, never record content. Fetch details through the API with a credential.

```json
{"id":"<event uuid>","type":"security.alert.received","organization_id":"<uuid>","subject":"<record uuid>","created_at":"2026-12-11T10:00:00.000Z","correlation_id":"<uuid>"}
```

Headers:

- `X-Aegis-Event-Id`: the event id. Retries and replays reuse it, so store processed ids and ignore repeats.
- `X-Aegis-Signature: t=<unix seconds>,v1=<hex>`, where v1 is HMAC-SHA256 with the endpoint secret over `"<t>.<raw body>"`.

To verify a delivery, recompute v1 over the raw body bytes and compare in constant time. Reject the delivery if t is more than five minutes from your clock.

```python
import hmac, hashlib, time
def valid(secret: str, header: str, body: bytes) -> bool:
    parts = dict(p.split('=', 1) for p in header.split(','))
    if abs(time.time() - int(parts['t'])) > 300:
        return False
    mac = hmac.new(secret.encode(), parts['t'].encode() + b'.' + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(mac, parts['v1'])
```

Any 2xx response counts as delivered. Other responses, timeouts (five seconds) and connection errors are retried with exponential backoff, up to eight attempts in total; after that the delivery is marked DEAD. Administrators can replay any finished delivery from its endpoint's history. Disabling an endpoint stops new deliveries. Events that occur while it is disabled are not sent later.

Rotating the secret takes effect from the next delivery. Deploy the new secret to the receiver before rotating, or accept both secrets briefly.

## Network safety

Delivery runs in the webhook-dispatcher service. It is the only service with an outbound integration route; the API itself has no internet access. The dispatcher resolves the host once and connects to that address with certificate verification, so a DNS change mid-delivery cannot redirect it. It refuses loopback, private, link-local (including cloud metadata), multicast and reserved addresses, and never follows redirects. To deliver to an internal system on purpose, list its hostname in WEBHOOK_PRIVATE_HOSTS. If that system uses a private certificate authority, point WEBHOOK_CA_FILE at the CA certificate (PEM).

Signing secrets are encrypted at rest with AES-256-GCM under WEBHOOK_KEY, which `make setup` generates. Installation recovery bundles include WEBHOOK_KEY. Without it, stored webhook secrets cannot be used, and every endpoint must be rotated.

## Notification preferences

Each member chooses which topics appear in their own Notifications feed. Customer members make the same choice in the portal for report publication and ownership requests. Muting affects only that member's feed: events are still recorded, still notify other members and still go to webhooks.
