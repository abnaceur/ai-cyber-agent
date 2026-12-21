// Artifact review types. The API stores artifact text verbatim and never parses it. The isolated runtime
// parses it with the fixed adapter of the same name (services/agent-runtime/adapters.py).
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {z} from 'zod';

export const artifactKinds:Record<string,{label:string,input:string}>={
 'openapi':{label:'API specification',input:'OpenAPI 3 document (JSON or YAML)'},
 'source':{label:'Source code file',input:'One source file as text'},
 'sbom':{label:'Software bill of materials',input:'CycloneDX JSON'},
 'certificate':{label:'TLS certificate chain',input:'PEM certificates. Name the asset with the served hostname to check name binding.'},
 'kubernetes':{label:'Kubernetes manifests',input:'YAML or JSON manifests'},
 'dockerfile':{label:'Container build definition',input:'Dockerfile text'},
 'http-headers':{label:'HTTP response headers',input:'Captured response headers'},
 'firewall':{label:'Host firewall rules',input:'iptables-save output'},
 'terraform':{label:'Infrastructure plan',input:'terraform show -json output'},
 'iam-policy':{label:'Identity and access policy',input:'IAM policy JSON'},
 'postgresql':{label:'PostgreSQL configuration',input:'postgresql.conf and pg_hba.conf entries'},
 'file':{label:'File triage (inert)',input:'File bytes as base64. The file is never executed.'},
};
export const isArtifact=(kind:string)=>Object.hasOwn(artifactKinds,kind);
// Host settings use the snapshot.v1 boolean contract and must stay local.
export const isLinuxSnapshot=(kind:string)=>kind==='linux-system'||kind==='linux-network';
export const artifactBody=z.string().min(1).max(24576);

type Intelligence={version:string,advisories:unknown[],indicators:unknown[]};
let cached:{data:Intelligence,digest:string}|undefined;
// An offline, versioned synthetic dataset supplies advisories and indicators. Live feeds are not consulted.
export function intelligence(){
 if(!cached){const text=readFileSync('laboratory/intelligence/advisories.json','utf8');cached={data:JSON.parse(text),digest:createHash('sha256').update(text).digest('hex')}}
 return cached;
}
export function artifactContext(kind:string,assetName:string,evaluatedAt:Date){
 const base={evaluated_at:evaluatedAt.toISOString()};
 if(kind==='certificate'&&/^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/i.test(assetName))return {...base,hostname:assetName.toLowerCase()};
 if(kind==='sbom'){const i=intelligence();return {...base,advisories:i.data.advisories,knowledge_digest:i.digest}}
 if(kind==='file'){const i=intelligence();return {...base,indicators:i.data.indicators,knowledge_digest:i.digest}}
 return base;
}
