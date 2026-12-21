import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
const base='https://localhost:'+(process.env.AEGIS_PORT??'8743')+'/api/v1/';
const path='.local/operator.json';
let cookie='';
async function api(name,body){
 const r=await fetch(base+name,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Aegis-Request':'1',Cookie:cookie},body:body?JSON.stringify(body):undefined});
 const next=r.headers.get('set-cookie');if(next)cookie=next.split(';')[0];
 const v=await r.json();if(!r.ok)throw Error(name+' · '+r.status+' · '+v.message);return v
}
const status=await api('auth/status');
if(status.configured&&!fs.existsSync(path))throw Error('This installation already has an operator. Demonstration initialization requires a fresh installation.');
const cred=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)): {email:'operator@aegis.local',password:randomBytes(24).toString('base64url')};
if(!status.configured){
 if(!fs.existsSync(path))fs.writeFileSync(path,JSON.stringify(cred,null,2)+'\n',{mode:0o600,flag:'wx'});
 const token=fs.readFileSync('.env','utf8').split('\n').find(l=>l.startsWith('BOOTSTRAP_TOKEN=')).split('=')[1];
 await api('auth/setup',{...cred,token,organization:'Operations laboratory'})
}else await api('auth/login',cred);
const state=await api('workspace');
if(state.user.organization!=='Operations laboratory')throw Error('Expected the demonstration organization');
const samples=[
 ['Atlas','Infrastructure auditor','Container baseline','container',{privileged:true,readOnlyRoot:false,runAsNonRoot:true}],
 ['Verity','Identity reviewer','Identity control review','identity',{mfaRequired:true,sharedAccounts:false}],
 ['Prism','Storage reviewer','Object storage posture','storage',{publicRead:true,encrypted:true,versioning:true}],
 ['Atlas','Infrastructure auditor','Database hardening','database',{tlsRequired:true,auditLogging:false}]
];
for(const [agentName,role,title,kind,settings] of samples){
 if(state.missions.some(m=>m.title===title))continue;
 const current=await api('workspace');
 const agent=current.agents.find(a=>a.name===agentName)??await api('agents',{name:agentName,role});
 const asset=await api('assets',{name:'Lab / '+kind,kind,body:JSON.stringify(settings,null,2)});
 const grant=await api('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'AEGIS synthetic fixture · '+title,expires:new Date(Date.now()+30*86400000).toISOString()});
 const m=await api('missions',{title,objective:'Review supplied synthetic settings and retain the observation digest.',engagement_id:grant.id,agent_id:agent.id});
 if(kind!=='database')await api('missions/'+m.id+'/approve',{});
}
const models=await api('providers/endpoints/local-ollama/models').catch(()=>[]);
if(models.length&&!state.providers.length){
 const p=await api('providers',{name:'Local inference',endpoint:'local-ollama',model:models[0]});
 const v=await api('providers/'+p.id+'/health',{});console.log('Local provider:',v.status,v.model,v.latency_ms+'ms');
}
console.log('Laboratory initialized. Sign-in details are stored in .local/operator.json.');
