import concurrent.futures
import datetime
import json
import urllib.request
from pathlib import Path

projects={'Next.js':'vercel/next.js','NestJS':'nestjs/nest','Prisma':'prisma/prisma','FastAPI':'fastapi/fastapi','LangGraph':'langchain-ai/langgraph',
 'PostgreSQL':'postgres/postgres','RabbitMQ':'rabbitmq/rabbitmq-server','OPA':'open-policy-agent/opa','Keycloak':'keycloak/keycloak','Traefik':'traefik/traefik',
 'OpenBao':'openbao/openbao','SeaweedFS':'seaweedfs/seaweedfs','Redis':'redis/redis','Ollama':'ollama/ollama','Codex CLI':'openai/codex','Claude Code':'anthropics/claude-code','Semgrep':'semgrep/semgrep','Trivy':'aquasecurity/trivy','Grype':'anchore/grype','Syft':'anchore/syft','Gitleaks':'gitleaks/gitleaks',
 'Lynis':'CISOfy/lynis','OpenSCAP':'OpenSCAP/openscap','Prowler':'prowler-cloud/prowler','kube-bench':'aquasecurity/kube-bench','Wazuh':'wazuh/wazuh','YARA':'VirusTotal/yara',
 'Zeek':'zeek/zeek','Suricata':'OISF/suricata','DefectDojo':'DefectDojo/django-DefectDojo','Dependency-Track':'DependencyTrack/dependency-track'}
verified_terms = {
    'Claude Code': ('Proprietary; Anthropic Commercial Terms for hosted use', 'https://code.claude.com/docs/en/legal-and-compliance'),
    'Zeek': ('BSD-3-Clause', 'https://raw.githubusercontent.com/zeek/zeek/master/COPYING'),
    'Suricata': ('GPL-2.0 terms', 'https://raw.githubusercontent.com/OISF/suricata/main/COPYING'),
    'DefectDojo': ('BSD-3-Clause', 'https://raw.githubusercontent.com/DefectDojo/django-DefectDojo/master/LICENSE.md'),
    'RabbitMQ': ('MPL-2.0', 'https://www.rabbitmq.com/'),
    'Redis': ('BSD-3-Clause (7.2)', 'https://raw.githubusercontent.com/redis/redis/7.2/COPYING'),
    'PostgreSQL': ('PostgreSQL', 'https://www.postgresql.org/about/licence/'),
}
def collect(item):
    name,repo=item
    try:
        req=urllib.request.Request('https://api.github.com/repos/'+repo,headers={'User-Agent':'aegis-license-inventory'})
        with urllib.request.urlopen(req,timeout=8) as response: meta=json.load(response)
        license=(meta.get('license') or {}).get('spdx_id') or 'Manual review'
        return (name,repo,license,meta.get('pushed_at','')[:10],meta.get('archived'))
    except OSError:return (name,repo,'Unverified','Unknown',None)

if __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:results=list(pool.map(collect,projects.items()))
    out=['# Dependency and redistribution review','',
         'Repository metadata covers the project-level license and the last push reported by its host. A recent push alone does not establish maintenance quality. A package can include separately licensed rules, databases, models or commercial features. Tool integrations require review of the actual release and data terms before redistribution.',
         '', '| Project | Reported SPDX | Last push | Archived | Source |','|---|---|---|---|---|']
    for name,repo,lic,pushed,archived in results:
        if name in verified_terms:
            label, source = verified_terms[name]
            lic = f"[{label}]({source})"
        out.append(f"| {name} | {lic} | {pushed} | {archived if archived is not None else 'Unknown'} | [Repository and license](https://github.com/{repo}) |")
    out+=['','The pinned Redis 7.2 release uses the BSD three-clause license. PostgreSQL uses the PostgreSQL License. These release terms disambiguate the repository metadata above. [Redis 7.2 license](https://raw.githubusercontent.com/redis/redis/7.2/COPYING) · [PostgreSQL license](https://www.postgresql.org/about/licence/)',
          '', 'Third-party assessment binaries in this table are candidate integrations. The shipped assessment runtime uses the local versioned boolean snapshot rules. It does not install or redistribute those scanners or their content feeds. The local benchmark model lists Apache-2.0 for its weights. [Model card](https://ollama.com/library/smollm2:135m)',
          '', '## Direct JavaScript packages','','| Package | Version | Declared license |','|---|---|---|']
    lock=json.loads(Path('package-lock.json').read_text())['packages']
    for name in sorted(set().union(*(json.loads(Path(p).read_text()).get('dependencies',{}) for p in ['apps/api/package.json','apps/web/package.json']))):
        record=lock.get('node_modules/'+name,{})
        out.append(f"| {name} | {record.get('version','See lockfile')} | {record.get('license','Manual review')} |")
    out+=['','Python package versions are locked in services/agent-runtime/requirements.lock and services/orchestrator/requirements.lock. Container inputs use content digests. Release review must also examine transitive Python and container components, commercial service terms, and the operator’s distribution model.','',
          'Reviewed '+datetime.datetime.now(datetime.timezone.utc).date().isoformat()+'.']
    Path('docs/decisions/dependencies.md').write_text('\n'.join(out)+'\n')
