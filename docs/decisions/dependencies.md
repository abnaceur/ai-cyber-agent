# Dependency and redistribution review

Repository metadata covers the project-level license and the last push reported by its host. A recent push alone does not establish maintenance quality. A package can include separately licensed rules, databases, models or commercial features. Tool integrations require review of the actual release and data terms before redistribution.

| Project | Reported SPDX | Last push | Archived | Source |
|---|---|---|---|---|
| Next.js | MIT | 2026-12-09 | False | [Repository and license](https://github.com/vercel/next.js) |
| NestJS | MIT | 2026-12-08 | False | [Repository and license](https://github.com/nestjs/nest) |
| Prisma | Apache-2.0 | 2026-12-08 | False | [Repository and license](https://github.com/prisma/prisma) |
| FastAPI | MIT | 2026-12-09 | False | [Repository and license](https://github.com/fastapi/fastapi) |
| LangGraph | MIT | 2026-12-09 | False | [Repository and license](https://github.com/langchain-ai/langgraph) |
| PostgreSQL | [PostgreSQL](https://www.postgresql.org/about/licence/) | 2026-12-09 | False | [Repository and license](https://github.com/postgres/postgres) |
| RabbitMQ | [MPL-2.0](https://www.rabbitmq.com/) | 2026-12-09 | False | [Repository and license](https://github.com/rabbitmq/rabbitmq-server) |
| OPA | Apache-2.0 | 2026-12-09 | False | [Repository and license](https://github.com/open-policy-agent/opa) |
| Keycloak | Apache-2.0 | 2026-12-09 | False | [Repository and license](https://github.com/keycloak/keycloak) |
| Traefik | MIT | 2026-12-07 | False | [Repository and license](https://github.com/traefik/traefik) |
| OpenBao | MPL-2.0 | 2026-12-04 | False | [Repository and license](https://github.com/openbao/openbao) |
| SeaweedFS | Apache-2.0 | 2026-12-09 | False | [Repository and license](https://github.com/seaweedfs/seaweedfs) |
| Redis | [BSD-3-Clause (7.2)](https://raw.githubusercontent.com/redis/redis/7.2/COPYING) | 2026-12-09 | False | [Repository and license](https://github.com/redis/redis) |
| Ollama | MIT | 2026-12-09 | False | [Repository and license](https://github.com/ollama/ollama) |
| Codex CLI | Apache-2.0 | 2026-12-09 | False | [Repository and license](https://github.com/openai/codex) |
| Semgrep | LGPL-2.1 | 2026-12-09 | False | [Repository and license](https://github.com/semgrep/semgrep) |
| Trivy | Apache-2.0 | 2026-12-09 | False | [Repository and license](https://github.com/aquasecurity/trivy) |
| Grype | Apache-2.0 | 2026-12-08 | False | [Repository and license](https://github.com/anchore/grype) |
| Syft | Apache-2.0 | 2026-12-04 | False | [Repository and license](https://github.com/anchore/syft) |
| Gitleaks | Unverified | Unknown | Unknown | [Repository and license](https://github.com/gitleaks/gitleaks) |
| Lynis | GPL-3.0 | 2026-11-20 | False | [Repository and license](https://github.com/CISOfy/lynis) |
| OpenSCAP | Unverified | Unknown | Unknown | [Repository and license](https://github.com/OpenSCAP/openscap) |
| Prowler | Unverified | Unknown | Unknown | [Repository and license](https://github.com/prowler-cloud/prowler) |
| kube-bench | Unverified | Unknown | Unknown | [Repository and license](https://github.com/aquasecurity/kube-bench) |
| Wazuh | Unverified | Unknown | Unknown | [Repository and license](https://github.com/wazuh/wazuh) |
| YARA | Unverified | Unknown | Unknown | [Repository and license](https://github.com/VirusTotal/yara) |
| Zeek | [BSD-3-Clause](https://raw.githubusercontent.com/zeek/zeek/master/COPYING) | Unknown | Unknown | [Repository and license](https://github.com/zeek/zeek) |
| Suricata | [GPL-2.0 terms](https://raw.githubusercontent.com/OISF/suricata/main/COPYING) | Unknown | Unknown | [Repository and license](https://github.com/OISF/suricata) |
| DefectDojo | [BSD-3-Clause](https://raw.githubusercontent.com/DefectDojo/django-DefectDojo/master/LICENSE.md) | Unknown | Unknown | [Repository and license](https://github.com/DefectDojo/django-DefectDojo) |
| Dependency-Track | Unverified | Unknown | Unknown | [Repository and license](https://github.com/DependencyTrack/dependency-track) |

The pinned Redis 7.2 release uses the BSD three-clause license. PostgreSQL uses the PostgreSQL License. [Redis 7.2 license](https://raw.githubusercontent.com/redis/redis/7.2/COPYING) · [PostgreSQL license](https://www.postgresql.org/about/licence/)

Third-party assessment binaries in this table are candidate integrations. The shipped assessment runtime uses the local versioned boolean snapshot rules. It does not install or redistribute those scanners or their content feeds. The local benchmark model lists Apache-2.0 for its weights. [Model card](https://ollama.com/library/smollm2:135m)

## Direct JavaScript packages

| Package | Version | Declared license |
|---|---|---|
| @aws-sdk/client-s3 | 3.1187.0 | Apache-2.0 |
| @fontsource-variable/inter | 5.3.1 | OFL-1.1 |
| @fontsource/jetbrains-mono | 5.3.1 | OFL-1.1 |
| @nestjs/common | 12.6.3 | MIT |
| @nestjs/core | 12.6.3 | MIT |
| @nestjs/platform-express | 12.6.3 | MIT |
| @prisma/adapter-pg | 7.10.1 | Apache-2.0 |
| @prisma/client | 7.10.1 | Apache-2.0 |
| @radix-ui/react-dialog | 1.3.4 | MIT |
| @tailwindcss/postcss | 4.3.5 | MIT |
| @tanstack/react-query | 5.108.7 | MIT |
| echarts | 6.1.0 | Apache-2.0 |
| jose | 6.3.1 | MIT |
| lucide-react | 1.89.0 | ISC |
| next | 16.5.1 | MIT |
| pdfkit | 0.21.0 | MIT |
| pg | 8.23.1 | MIT |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| redis | 6.4.0 | MIT |
| reflect-metadata | 0.2.2 | Apache-2.0 |
| rxjs | 7.8.2 | Apache-2.0 |
| tailwindcss | 4.3.5 | MIT |
| zod | 4.6.7 | MIT |
| zustand | 5.1.0 | MIT |

Python package versions are locked in services/agent-runtime/requirements.lock and services/orchestrator/requirements.lock. Container inputs use content digests. Release review must also examine transitive Python and container components, commercial service terms, and the operator’s distribution model.

Reviewed 2026-12-09.
