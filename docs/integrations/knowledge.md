# Knowledge sources, vulnerability intelligence and retrieval

Everything here is organization-scoped, and everything ingested is treated as untrusted data. It never becomes instructions, code or policy.

## Ingesting sources

Knowledge managers (agent.configure) either **upload** a document or **subscribe** to an HTTPS feed under Knowledge → Sources and ingestion. The webhook-dispatcher service fetches feeds with the same protections as webhooks: address pinning, refusal of private targets unless allowlisted, certificate verification, no redirects, a fifteen-second timeout and a 5 MiB limit. The API then validates and applies each document. Every ingestion records its source URL, kind, SHA-256, outcome (APPLIED, UNCHANGED or REJECTED, with a reason) and the counts of new, revised and unchanged records. A rejected document leaves no partial records.

| Kind | Format | Effect |
|---|---|---|
| osv | An OSV record, an array of records or `{"vulns":[…]}`. Uses id, aliases, summary/details, modified, published, severity (CVSS_V3 vector), database_specific.cwe_ids and affected | Vulnerability records. A changed record appends a revision; an identical one adds nothing. |
| kev | CISA KEV catalog JSON (`catalogVersion`, `vulnerabilities[].cveID`, `dateAdded`) | KEV listings for scoring. Once any KEV catalog is ingested, a CVE missing from it counts as known not listed. |
| epss | EPSS CSV starting with `#model_version:…,score_date:YYYY-MM-DD…`, then a `cve,epss,percentile` header | EPSS probabilities for scoring. |
| indicators | `{"source":{"name","version"},"indicators":[{"type":"ipv4|ipv6|domain|url|sha256","value","confidence":0-100,"valid_from"?,"valid_until","description"?}]}` | Threat indicators. A new source version supersedes the previous version's indicators. |
| controls | `{"framework","version","controls":[{"id","title","excerpt"?}]}` | Framework controls. A change requires a new framework version. |

Record the license honestly. Store only original, public-domain or permitted-excerpt text.

## Vulnerability lookup and scoring

Look up any identifier or alias to see the current record, its full revision history with source citations, and any KEV or EPSS signals. On a finding, link vulnerabilities and record asset criticality and exposure. The finding then shows score method **aegis-risk-v2**:

- score = CVSS v3 base × threat × context, rounded to one decimal place.
- threat = 1.0 if the CVE is listed in KEV, otherwise 0.5 + 0.5 × EPSS.
- context = (0.6 + 0.1 × (criticality − 1)) × (1.0 if internet-facing, otherwise 0.8).

Missing inputs are never estimated. They are listed as unknown, and the score is labeled an upper bound. Without a CVSS base, the score is unknown. Base scores are computed from the vector according to the CVSS v3.x specification. The impact × likelihood score in the risk register is a separate, internal judgment.

## Indicators

Alerts may include up to 50 observables. At ingestion, the platform matches them against indicators that are valid at that moment. Each match cites the feed URL and version and is shown in the alert details. The intelligence/match API correlates any list of observables on demand. Expired, not-yet-valid and superseded indicators never match.

## Collections and retrieval

Group documents into collections. A member other than the creator must approve a collection before it can be assigned to agents. Retrieval for an agent searches only its assigned, active collections. Retiring a collection removes it from retrieval immediately.

**Ask the knowledge base** retrieves the best-matching passages within your organization and asks the first enabled local model provider to answer from them, citing each claim as [n]. Every citation is checked against the retrieved passages. If the model cites nothing, cites an unknown passage, or no local provider is registered, the answer instead quotes the top passages and is labeled EXTRACTIVE. Knowledge is never sent to external providers. Retrieval is lexical (PostgreSQL full-text ranking); no vector index is deployed.
