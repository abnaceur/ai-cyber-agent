// BOUNDARY-001: every route enforces its declared access rule, denials change nothing,
// each role can perform its assigned actions, and one tenant cannot read or change another.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {Client,compose,creds,until} from './helpers.mjs';

const spec=JSON.parse(readFileSync('docs/api/openapi.json','utf8'));
const matrix=JSON.parse(readFileSync('apps/api/roles.json','utf8'));
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
const routes=Object.entries(spec.paths).flatMap(([path,ops])=>Object.entries(ops).map(([method,op])=>({method,path:path.slice(1),access:op['x-access']})));
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const suffix=randomBytes(4).toString('hex');
const admin=new Client();
if(!(await admin.ok('auth/status')).configured)await admin.ok('auth/setup',{...creds,organization:'Boundary laboratory',token:process.env.BOOTSTRAP_TOKEN});
await admin.ok('auth/login',creds);
const home=(await admin.ok('auth/status')).user.org;

// Two tenants with complete records. The administrator is a member of both; role members only of A.
async function seed(name){
 await admin.ok('auth/switch',{org:home});
 const org=await admin.ok('organizations',{organization:name+' '+suffix});await admin.ok('auth/switch',{org:org.id});
 const asset=await admin.ok('assets',{name:name+' container',kind:'container',body:fixture});
 const grant=await admin.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic fixture authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString()});
 const agent=await admin.ok('agents',{name:name+' auditor',role:'Configuration auditor'});
 const mission=await admin.ok('missions',{title:name+' review',objective:'Review the supplied laboratory snapshot.',engagement_id:grant.id,agent_id:agent.id});
 await admin.ok('missions/'+mission.id+'/approve',{});
 await until(async()=>{const m=(await admin.ok('missions')).find(m=>m.id===mission.id);if(['FAILED','CANCELLED'].includes(m.state))throw Error(m.error);return m.state==='COMPLETED'});
 const findings=await admin.ok('findings');for(const f of findings)await admin.ok('findings/'+f.id+'/review',{state:'CONFIRMED'});const finding=findings[0];
 const evidence=(await admin.ok('evidence'))[0];
 const report=await admin.ok('missions/'+mission.id+'/reports',{});
 return {org,asset,grant,agent,mission,finding,evidence,report};
}
const B=await seed('Tenant B');
const A=await seed('Tenant A');
// One administrator session pinned to each tenant: reading never switches, so it writes no audit events.
const observers={};
for(const org of [A.org,B.org]){const c=new Client();await c.ok('auth/login',creds);await c.ok('auth/switch',{org:org.id});observers[org.id]=c}
await admin.ok('auth/switch',{org:A.org.id});
const fingerprint=async()=>{
 const out={};
 for(const [id,c] of Object.entries(observers)){
  const audit=await c.ok('audit-logs');const w=await c.ok('workspace');
  out[id]={seq:audit[0]?.seq,counts:Object.fromEntries(Object.entries(w).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length])),
   states:w.missions.map(m=>m.id+m.state).sort(),findings:w.findings.map(f=>f.id+f.state).sort(),published:w.reports.map(r=>r.id+r.published).sort(),separate:w.separate_approval,stopped:w.org_stopped}}
 return JSON.stringify(out);
};

// Notifications arrive asynchronously through the event relay. Take baselines only once state is quiet.
// Notifications are an asynchronous projection of audit events; wait until the relay has drained the outbox
// (retries back off for up to a minute) so a late delivery is not mistaken for a cross-tenant write.
const notified=readFileSync('services/orchestrator/relay.py','utf8').match(/if stored\[0\] in \(([^)]*)\)/)[1];
const pendingEvents=()=>Number(compose(['exec','-T','postgres','psql','-U','postgres','-d','aegis','-Atc',`SELECT count(*) FROM outbox o WHERE (NOT o.delivered AND NOT o.dead) OR (o.delivered AND o.topic IN (${notified}) AND NOT EXISTS(SELECT 1 FROM notification n WHERE n.id=o.id))`]).trim());
const settled=async()=>{await until(async()=>pendingEvents()===0,120000);let last=await fingerprint();for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,1500));const next=await fingerprint();if(next===last&&pendingEvents()===0)return next;last=next}throw Error('State did not settle')};
const members={};
for(const role of Object.keys(matrix).filter(r=>r!=='SUPER_ADMIN')){
 const account={email:role.toLowerCase().replaceAll('_','-')+'-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};
 await admin.ok('users',{...account,role});const client=new Client();await client.ok('auth/login',account);members[role]=client;
}
step(`Seeded two tenants and signed in ${Object.keys(members).length} role members in tenant A.`);

// Denials: unauthenticated callers and roles lacking the declared permission.
const fill=path=>path.replace('{id}',A.mission.id).replace('{format}','json').replace('{key}','local-ollama').replace('{action}','status');
const before=await settled();
const anonymous=new Client();let denials=0;
for(const r of routes.filter(r=>r.access!=='public')){
 const res=await anonymous.request(fill(r.path),r.method==='get'?undefined:{},{method:r.method.toUpperCase()});
 assert.equal(res.status,401,'anonymous '+r.method+' '+r.path);denials++;
}
for(const [role,client] of Object.entries(members))for(const r of routes.filter(r=>!['public','session'].includes(r.access)&&!matrix[role].includes(r.access))){
 const res=await client.request(fill(r.path),r.method==='get'?undefined:{},{method:r.method.toUpperCase()});
 const body=await res.json();
 assert.equal(res.status,403,role+' '+r.method+' '+r.path+' → '+res.status);
 assert.equal(body.message,'Permission required: '+r.access);denials++;
}
assert.equal(await settled(),before,'A denied request changed protected state');
step(`${denials} unauthenticated and role-denied requests across ${routes.length} routes returned 401 or 403 before validation and left both tenants unchanged.`);

// Assigned actions: each role succeeds at a representative action for every permission it holds.
const pending=async()=>{return admin.ok('missions',{title:'Pending '+randomBytes(3).toString('hex'),objective:'Review the supplied laboratory snapshot.',engagement_id:A.grant.id,agent_id:A.agent.id})};
const freshReport=()=>admin.ok('missions/'+A.mission.id+'/reports',{});
const actions={
 'workspace.read':async c=>{for(const r of routes.filter(r=>r.access==='workspace.read'&&r.method==='get'&&!r.path.includes('{')&&!['knowledge/search','knowledge/retrieve'].includes(r.path)))await c.ok(r.path);await c.ok('missions/'+A.mission.id+'/tasks');await c.ok('knowledge/retrieve?q=container')},
 'evidence.read':c=>c.ok('evidence/'+A.evidence.id),
 'report.read':async c=>assert.equal((await c.request('reports/'+A.report.id+'/export/json')).status,200),
 'auditlog.read':c=>c.ok('audit/verify'),
 'portal.read':c=>c.ok('portal'),
 'asset.create':c=>c.ok('assets/'+A.asset.id+'/snapshots',{body:fixture}),
 'agent.configure':c=>c.ok('agents',{name:'Agent '+randomBytes(3).toString('hex'),role:'Auditor'}),
 'mission.create':c=>c.ok('missions',{title:'Requested '+randomBytes(3).toString('hex'),objective:'Review the supplied laboratory snapshot.',engagement_id:A.grant.id,agent_id:A.agent.id}),
 'mission.approve':async c=>{const m=await pending();assert.deepEqual(await c.ok('missions/'+m.id+'/deny',{reason:'Boundary test decision'}),{denied:true})},
 // Posting also needs a seat in the mission room (F-027), so the tenant administrator seats the member first.
 'message.create':async c=>{const me=(await c.ok('auth/status')).user.actor;await admin.ok('auth/switch',{org:A.org.id});
  const seated=(await admin.ok('missions/'+A.mission.id+'/participants')).some(p=>p.actor===me);if(!seated)await admin.ok('missions/'+A.mission.id+'/participants',{actor:me,role:'CONTRIBUTOR'});
  await c.ok('missions/'+A.mission.id+'/messages',{body:'Boundary test note'})},
 'finding.review':c=>c.ok('risks',{finding_id:A.finding.id,impact:3,likelihood:2,treatment:'MITIGATE',accept_until:null,reason:'Role coverage reassessment'}),
 'grant.issue':c=>c.ok('engagements',{asset_id:A.asset.id,snapshot_id:A.asset.snapshot_id,reference:'Boundary authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString()}),
 'policy.manage':async c=>{await c.ok('system/execution-controls');await c.ok('organization/retention',{evidence_retention_days:3650});await c.ok('organization/retention',{evidence_retention_days:null})},
 'provider.manage':c=>c.ok('providers/endpoints'),
 'member.manage':c=>c.ok('users',{email:'viewer-'+randomBytes(4).toString('hex')+'@aegis.invalid',password:randomBytes(18).toString('hex'),role:'CUSTOMER_VIEWER'}),
 'report.generate':c=>c.ok('missions/'+A.mission.id+'/reports',{}),
 'evidence.hold':async c=>{await c.ok('evidence/'+A.evidence.id+'/hold',{reason:'Boundary test hold'});await c.ok('evidence/'+A.evidence.id+'/release',{})},
 'report.publish':async c=>{const r=await freshReport();await c.ok('reports/'+r.id+'/publish',{})},
};
// Every privileged change must leave an audit event attributed to the member who made it.
const mutating=new Set(['asset.create','agent.configure','mission.create','mission.approve','message.create','finding.review','grant.issue','policy.manage','member.manage','report.generate','report.publish','evidence.hold']);
const observerA=observers[A.org.id];const latest=async()=>Number((await observerA.ok('audit-logs'))[0].seq);
let allowed=0,attributed=0;
for(const [role,client] of Object.entries(members)){
 const actor=(await client.ok('auth/status')).user.actor;
 for(const permission of matrix[role]){
  assert.ok(actions[permission],'No representative action for '+permission);
  const mark=await latest();
  try{await actions[permission](client)}catch(e){throw Error(role+' could not use '+permission+': '+e.message)}allowed++;
  if(!mutating.has(permission))continue;
  const events=(await observerA.ok('audit-logs')).filter(e=>Number(e.seq)>mark&&e.actor===actor);
  assert.ok(events.length,role+' '+permission+' left no attributable audit event');attributed++;
 }
}
step(`${allowed} assigned role actions succeeded, covering every permission held by each assignable role. All ${attributed} privileged changes recorded an audit event attributed to the acting member.`);

// Tenant isolation: a full administrator of A cannot enumerate or change B.
const orgAdmin=members.ORGANIZATION_ADMIN;
const foreign=[B.asset.id,B.mission.id,B.agent.id,B.grant.id,B.finding.id,B.evidence.id,B.report.id];
const listed=JSON.stringify(await orgAdmin.ok('workspace'));
for(const id of [...foreign,B.org.id])assert.ok(!listed.includes(id),'Tenant A listing exposed '+id);
const beforeIsolation=await settled();let probes=0;
for(const r of routes.filter(r=>r.path.includes('{id}')&&matrix.ORGANIZATION_ADMIN.includes(r.access)))for(const id of foreign){
 const res=await orgAdmin.request(r.path.replace('{id}',id).replace('{format}','json'),r.method==='get'?undefined:{},{method:r.method.toUpperCase()});
 const text=await res.text();
 assert.ok(res.status>=400&&res.status<500,'Cross-tenant '+r.method+' '+r.path+' returned '+res.status);
 for(const leak of [...foreign,B.org.id,'Tenant B'])assert.ok(!text.includes(leak),'Cross-tenant response leaked '+leak);probes++;
}
assert.equal((await orgAdmin.request('auth/switch',{org:B.org.id})).status,404);
{const after=await settled();if(after!==beforeIsolation){const x=JSON.parse(beforeIsolation),y=JSON.parse(after);for(const k of Object.keys(x))for(const f of Object.keys(x[k]))if(JSON.stringify(x[k][f])!==JSON.stringify(y[k][f]))console.log('changed',k===A.org.id?'A':'B',f,JSON.stringify(x[k][f]),'→',JSON.stringify(y[k][f]))}
 assert.equal(after,beforeIsolation,'A cross-tenant request changed state')}
step(`${probes} cross-tenant reads and writes by a tenant A administrator were rejected without leaking or changing tenant B records.`);

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['BOUNDARY-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('BOUNDARY-001 PASS');
