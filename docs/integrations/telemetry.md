# Endpoint telemetry and continuous monitoring

## Registering a sensor

Under Alert inbox → Endpoint telemetry, an asset manager registers a source bound to one asset with an expected reporting interval (60 seconds to 24 hours). The bearer (`aegis_tel_…`) is shown once. Store it in the sensor's secret store. Rotation issues a new bearer and retires the old one immediately; revocation stops the source permanently.

## Posting events

```
POST /api/v1/telemetry/events
Authorization: Bearer aegis_tel_…
Content-Type: application/json

{"events":[{"event_id":"n-1","kind":"network","severity":"HIGH","summary":"Outbound connection",
  "observed_at":"2026-12-11T08:00:00Z","observables":[{"type":"ipv4","value":"203.0.113.77"}]}]}
```

- Each request carries up to 500 events and at most 1 MiB. Kinds are process, network, file, authentication and heartbeat. Severity is optional.
- Accepted timestamps run from 30 days in the past to 5 minutes in the future.
- The response lists each event as ACCEPTED, DUPLICATE (an identical replay) or CONFLICT (a reused ID with different content, which is not stored), plus any alert ID.
- Events of MEDIUM severity and above become alerts named `endpoint:<source>:<id>`, bound to the source's asset. Observables are matched against current threat indicators.
- Any report, including a heartbeat, updates the source's last-seen time.

## Missed intervals and drift

A source that sends nothing for two intervals becomes SILENT: a monitoring event and a notification (`monitoring.interval_missed`) are recorded. Its next report records a recovery. Every completed assessment is compared with the asset's previous one. Each rule whose result changed is recorded as drift, with both evidence records, times and snapshot digests. Use schedules for recurring assessments.

## Cases

Alerts are triaged by opening an incident, joining an open incident or dismissing with a reason. Incidents are assigned to members who can review findings (`incident.assigned` notifies). Notes, containment and escalation decisions are recorded with their author. Closing requires a resolution (true positive, false positive or benign) and a summary, closes linked alerts and makes the case read-only.
