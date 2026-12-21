// GOVERNANCE-001: agent lifecycle, capabilities and data policy, provider failover, grant windows,
// finding history, evidence retention with legal holds, and restricted data locality.
// Requires the disposable acceptance stack: it ages records directly in its database.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {Client,compose,creds,sleep,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'GOVERNANCE-001 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Governance laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const org=await c.ok('organizations',{organization:'Governance '+suffix});await c.ok('auth/switch',{org:org.id});
const fail=async(path,body,status=400)=>{const r=await c.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};
const mission=async id=>(await c.ok('missions')).find(m=>m.id===id);
const completed=id=>until(async()=>{const m=await mission(id);if(['FAILED','CANCELLED'].includes(m.state))throw Error('Mission ended '+m.state+' '+m.error);return m.state==='COMPLETED'&&m},60000);
const asset=async(name,classification='internal')=>c.ok('assets',{name,kind:'container',body:fixture,classification});
const grant=(a,extra={})=>c.ok('engagements',{asset_id:a.id,snapshot_id:a.snapshot_id,reference:'Synthetic governance authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString(),...extra});
const request=(g,agent,title)=>c.ok('missions',{title,objective:'Review the supplied laboratory snapshot.',engagement_id:g.id,agent_id:agent.id});

// Providers on three endpoints: bundled local Ollama, an OpenAI-compatible endpoint declared local and one declared cloud.
const endpoints=await c.ok('providers/endpoints');
assert.deepEqual(Object.fromEntries(endpoints.map(e=>[e.id,e.location])),{'lab-compatible-cloud':'cloud','lab-compatible-local':'local','local-ollama':'local','codex-account':'cloud','claude-account':'cloud'});
assert.deepEqual(endpoints.filter(e=>['codex','claude'].includes(e.kind)).map(e=>e.id).sort(),['claude-account','codex-account']);
const model=(await c.ok('providers/endpoints/local-ollama/models'))[0];
const local=await c.ok('providers',{name:'Primary local',endpoint:'local-ollama',model});
const compatible=await c.ok('providers',{name:'Compatible local',endpoint:'lab-compatible-local',model});
const cloud=await c.ok('providers',{name:'Declared cloud',endpoint:'lab-compatible-cloud',model});
assert.equal((await c.ok('providers/'+compatible.id+'/health',{})).status,'READY');
const unsupported=await c.ok('providers',{name:'Compatible unsupported',endpoint:'lab-compatible-local',model:'aegis-not-installed'});
assert.equal((await c.ok('providers/'+unsupported.id+'/health',{})).status,'DEGRADED');
step('An independent OpenAI-compatible server returned schema-valid structured output, and an unsupported model failed closed as degraded.');

// F-023 capabilities and privacy-compatible fallback.
assert.match(await fail('agents',{name:'Leaky',role:'Reviewer',provider_id:cloud.id}),/local-only agent/);
assert.match(await fail('agents',{name:'Leaky fallback',role:'Reviewer',provider_id:local.id,fallback_provider_id:cloud.id}),/local-only agent/);
assert.match(await fail('agents',{name:'Same',role:'Reviewer',provider_id:local.id,fallback_provider_id:local.id}),/must differ/);
const auditor=await c.ok('agents',{name:'Auditor',role:'Configuration auditor'});
const reviewer=await c.ok('agents',{name:'Interpreter',role:'Evidence reviewer',provider_id:local.id,fallback_provider_id:compatible.id,capabilities:['evidence.review']});
const narrow=await c.ok('agents',{name:'Snapshot only',role:'Reviewer',provider_id:local.id,capabilities:['snapshot.review']});
const cloudAgent=await c.ok('agents',{name:'Cloud permitted',role:'Reviewer',provider_id:cloud.id,data_policy:'cloud-permitted'});
const lab=await asset('Governance fixture');const g=await grant(lab);
assert.match(await fail('missions',{title:'Wrong capability',objective:'Review the supplied laboratory snapshot.',engagement_id:g.id,agent_id:reviewer.id}),/lacks the snapshot review capability/);
const first=await request(g,auditor,'Capability baseline');await c.ok('missions/'+first.id+'/approve',{});await completed(first.id);
assert.match(await fail('missions/'+first.id+'/peer-review',{reviewer:narrow.id}),/policy denied/);
assert.match(await fail('missions/'+first.id+'/peer-review',{reviewer:cloudAgent.id}),/policy denied/);
step('Local-only agents rejected cloud primary and fallback providers. Policy refused reviews by an agent without the evidence capability and by a cloud endpoint.');

// Failover to the fallback provider when the primary is disabled.
await c.ok('providers/'+local.id+'/enabled',{enabled:false});
const reply=await c.ok('missions/'+first.id+'/peer-review',{reviewer:reviewer.id});
assert.match(reply.body,/^\[Fallback provider\] AI interpretation/);
await c.ok('providers/'+local.id+'/enabled',{enabled:true});
step('With the primary disabled, peer review failed over to the OpenAI-compatible local endpoint and labeled the interpretation.');

// F-024 lifecycle state machine, atomic denial and restart persistence.
await c.ok('agents/'+auditor.id+'/lifecycle',{state:'PAUSED',reason:'Credential review'});
assert.match(await fail('missions',{title:'Paused',objective:'Review the supplied laboratory snapshot.',engagement_id:g.id,agent_id:auditor.id}),/is paused/);
const before=(await c.ok('agents')).find(a=>a.id===auditor.id);
assert.match(await fail('agents/'+auditor.id+'/lifecycle',{state:'MAINTENANCE',reason:'Not allowed from paused'}),/cannot move from paused to maintenance/);
const after=(await c.ok('agents')).find(a=>a.id===auditor.id);
assert.equal(after.version,before.version);assert.equal(after.lifecycle,'PAUSED');
assert.match(await fail('agents/'+auditor.id+'/configuration',{name:'Auditor',role:'Auditor',enabled:true,version:before.version-1}),/changed/);
assert.throws(()=>sql(`UPDATE agent SET lifecycle='MAINTENANCE' WHERE id='${auditor.id}'`),/Invalid agent lifecycle transition/);
assert.equal(sql(`SELECT lifecycle FROM agent WHERE id='${auditor.id}'`),'PAUSED');
await c.ok('agents/'+auditor.id+'/lifecycle',{state:'ACTIVE',reason:'Review complete'});
const waiting=await request(g,auditor,'Paused while queued');
await c.ok('agents/'+auditor.id+'/lifecycle',{state:'MAINTENANCE',reason:'Model update'});
await c.ok('missions/'+waiting.id+'/approve',{});await sleep(4000);
assert.equal((await mission(waiting.id)).state,'QUEUED');
compose(['restart','api']);
await until(async()=>(await c.request('system/health')).ok,90000);
const restored=(await c.ok('agents')).find(a=>a.id===auditor.id);
assert.equal(restored.lifecycle,'MAINTENANCE');assert.equal((await mission(waiting.id)).state,'QUEUED');
const history=await c.ok('agents/'+auditor.id+'/lifecycle');
assert.deepEqual(history.map(e=>e.to_state),['MAINTENANCE','ACTIVE','PAUSED']);assert.ok(history.every(e=>e.actor===creds.email));
await c.ok('agents/'+auditor.id+'/lifecycle',{state:'ACTIVE',reason:'Maintenance finished'});await completed(waiting.id);
const pending=await request(g,auditor,'Pending at retirement');
const retired=await c.ok('agents/'+auditor.id+'/lifecycle',{state:'RETIRED',reason:'Replaced by a new auditor'});
assert.equal(retired.cancelled,1);assert.equal((await mission(pending.id)).state,'CANCELLED');
assert.match(await fail('agents/'+auditor.id+'/lifecycle',{state:'ACTIVE',reason:'Undo retirement'}),/cannot move from retired/);
assert.match(await fail('agents/'+auditor.id+'/configuration',{name:'Renamed',role:'Auditor',enabled:false,version:retired.version}),/retired agent/);
const versions=await c.ok('agents/'+auditor.id+'/versions');
assert.equal(versions[0].record.lifecycle,'RETIRED');assert.ok(versions.every(v=>v.actor_email===creds.email));
step('Lifecycle transitions were validated in the API and the database, invalid changes left state untouched, queued work waited through pause and maintenance across an API restart, and retirement cancelled pending work permanently.');

// F-038 grant windows.
const successor=await c.ok('agents',{name:'Successor',role:'Configuration auditor'});
await fail('engagements',{asset_id:lab.id,snapshot_id:lab.snapshot_id,reference:'Backdated window '+suffix,starts_at:new Date(Date.now()-3600000).toISOString(),expires:new Date(Date.now()+86400000).toISOString()});
await fail('engagements',{asset_id:lab.id,snapshot_id:lab.snapshot_id,reference:'Inverted window '+suffix,starts_at:new Date(Date.now()+7200000).toISOString(),expires:new Date(Date.now()+3600000).toISOString()});
const opens=new Date(Date.now()+15000);
const later=await grant(lab,{starts_at:opens.toISOString()});
const early=await request(later,successor,'Before the window');
assert.deepEqual(await c.ok('missions/'+early.id+'/approve',{}),{approved:true});
await sleep(Math.max(0,opens.getTime()-Date.now()-3000));assert.equal((await mission(early.id)).state,'QUEUED');
const ran=await completed(early.id);
const started=Number(sql(`SELECT floor(extract(epoch FROM min(created_at))*1000) FROM audit_event WHERE subject='${early.id}' AND action='task.started'`));
assert.ok(started>=opens.getTime(),'Dispatch preceded the authorization window');void ran;
step('Grants rejected backdated and inverted windows. An approved mission waited in the queue and dispatched only after its window opened.');

// F-066 finding history.
const finding=(await c.ok('findings'))[0];
await c.ok('findings/'+finding.id+'/review',{state:'CONFIRMED'});
const reviews=await c.ok('findings/'+finding.id+'/history');
assert.equal(reviews[0].state,'CONFIRMED');assert.equal(reviews[0].actor,creds.email);assert.ok(reviews.some(h=>h.state==='PENDING_REVIEW'&&h.actor===null));
step('Finding review history listed the reviewer and the assessment observations.');

// F-071 remediation: owners, SLA due dates, history, overdue notification and traceability to evidence.
{
 const owner2={email:'remediation-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};await c.ok('users',{...owner2,role:'SECURITY_ANALYST'});
 const pendingFinding=(await c.ok('findings')).find(f=>f.state==='PENDING_REVIEW');
 if(pendingFinding)assert.match(await fail('findings/'+pendingFinding.id+'/remediation',{action:'Patch it',owner:creds.email}),/Confirm the finding/);
 assert.match(await fail('findings/'+finding.id+'/remediation',{action:'Rebuild the image without privileges',owner:'outsider-'+suffix+'@aegis.invalid'}),/member of this organization/);
 const action=await c.ok('findings/'+finding.id+'/remediation',{action:'Rebuild the image without privileges',owner:creds.email});
 const sla={CRITICAL:7,HIGH:30,MEDIUM:60,LOW:90}[finding.severity];
 assert.ok(Math.abs(Date.parse(action.due_at)-Date.now()-sla*86400000)<120000,'Default due date follows the severity SLA');assert.equal(action.beyond_sla,false);
 assert.equal((await c.ok('findings')).find(f=>f.id===finding.id).state,'REMEDIATION_IN_PROGRESS');
 const late=await c.ok('findings/'+finding.id+'/remediation',{action:'Replace the base image',owner:owner2.email,due_at:new Date(Date.now()+200*86400000).toISOString()});
 assert.equal(late.beyond_sla,true);
 assert.match(await fail('findings/'+finding.id+'/remediation',{action:'Too late',owner:creds.email,due_at:new Date(Date.now()+400*86400000).toISOString()}),/within one year/);
 await c.ok('remediation/'+action.id+'/status',{status:'IN_PROGRESS'});
 assert.match(await fail('remediation/'+action.id+'/owner',{owner:creds.email,note:'Same owner'}),/different owner/);
 assert.equal((await c.ok('remediation/'+action.id+'/owner',{owner:owner2.email,note:'Image team owns the base'})).owner,owner2.email);
 assert.match(await fail('remediation/'+late.id+'/status',{status:'CANCELLED'}),/reason/);
 await c.ok('remediation/'+late.id+'/status',{status:'CANCELLED',note:'Superseded by the rebuild'});
 assert.match(await fail('remediation/'+late.id+'/status',{status:'IN_PROGRESS'}),/Invalid remediation transition/);
 // Overdue: aged directly in the disposable database; the scheduler raises exactly one notification.
 sql(`UPDATE remediation_action SET created_at=now()-interval '40 days',due_at=now()-interval '1 minute' WHERE id='${action.id}'`);
 await until(async()=>sql(`SELECT count(*) FROM audit_event WHERE action='remediation.overdue' AND subject='${action.id}'`)==='1',30000);
 await until(async()=>(await c.ok('notifications')).some(n=>n.action==='remediation.overdue'&&n.subject===action.id),30000);
 await new Promise(r=>setTimeout(r,6000));
 assert.equal(sql(`SELECT count(*) FROM audit_event WHERE action='remediation.overdue' AND subject='${action.id}'`),'1','Overdue is raised once');
 await c.ok('remediation/'+action.id+'/status',{status:'DONE',note:'Image rebuilt'});
 const trace=await c.ok('findings/'+finding.id+'/remediation');
 assert.equal(trace.finding.state,'REMEDIATION_IN_PROGRESS','Completing an action does not resolve the finding');
 const traced=trace.actions.find(a=>a.id===action.id);
 assert.deepEqual(traced.events.map(e=>[e.from_status,e.to_status]),[[null,'OPEN'],['OPEN','IN_PROGRESS'],['IN_PROGRESS','IN_PROGRESS'],['IN_PROGRESS','IN_PROGRESS'],['IN_PROGRESS','DONE']]);
 assert.deepEqual(traced.events.map(e=>e.actor),[creds.email,creds.email,creds.email,null,creds.email]);
 assert.equal(traced.owner,owner2.email);assert.equal(traced.overdue,false);
 assert.ok(trace.evidence.length>=2&&trace.evidence.every(e=>e.evidence_id),'Every review step links to evidence');
 assert.ok(trace.evidence.some(e=>e.state==='CONFIRMED')&&trace.evidence.some(e=>e.state==='REMEDIATION_IN_PROGRESS'));
 await c.ok('auth/switch',{org:home});
 assert.equal((await c.request('findings/'+finding.id+'/remediation')).status,404);
 assert.notEqual((await c.request('remediation/'+action.id+'/status',{status:'CANCELLED',note:'Cross-tenant'})).status,200);
 await c.ok('auth/switch',{org:org.id});
 step('Corrective actions took the severity SLA by default, flagged a later date and refused dates over a year, owners outside the organization and unconfirmed findings. Starting, reassigning, cancelling and completing were recorded with actors; invalid transitions were refused; an overdue action raised one notification; completion left the finding unresolved; the trace linked every step to evidence; another organization could not read or change it.');
}

// F-070 risk register: organization owners, justified acceptance, immutable history and one review-due notice.
{
 const analyst='remediation-'+suffix+'@aegis.invalid';
 const base={finding_id:finding.id,impact:4,likelihood:3};
 assert.match(await fail('risks',{...base,treatment:'ACCEPT',accept_until:new Date(Date.now()+30*86400000).toISOString()}),/justification/);
 assert.match(await fail('risks',{...base,treatment:'ACCEPT',accept_until:new Date(Date.now()+400*86400000).toISOString(),reason:'Compensating control'}),/within one year/);
 assert.match(await fail('risks',{...base,treatment:'MITIGATE',accept_until:null,owner:'outsider-'+suffix+'@aegis.invalid'}),/member of this organization/);
 const risk=await c.ok('risks',{...base,treatment:'MITIGATE',accept_until:null});
 assert.equal(risk.score,12);
 assert.match(await fail('risks',{...base,impact:2,treatment:'MITIGATE',accept_until:null}),/reason for changing/);
 await c.ok('risks',{...base,treatment:'MITIGATE',accept_until:null,owner:analyst,reason:'The image team owns this exposure'});
 await c.ok('risks',{...base,likelihood:2,treatment:'ACCEPT',accept_until:new Date(Date.now()+30*86400000).toISOString(),reason:'Network policy blocks the path until the rebuild ships'});
 let h=await c.ok('risks/'+risk.id+'/history');
 assert.equal(h.owner,analyst,'A later change without an owner keeps the assigned owner');assert.equal(h.status,'ACCEPT');assert.equal(h.score,8);
 assert.deepEqual(h.events.map(e=>[e.treatment,e.score,e.owner,e.actor]),[['MITIGATE',12,creds.email,creds.email],['MITIGATE',12,analyst,creds.email],['ACCEPT',8,analyst,creds.email]]);
 assert.equal(h.events[2].reason,'Network policy blocks the path until the rebuild ships');
 // The acceptance lapses: the register shows review due and the scheduler raises one notification.
 sql(`UPDATE risk SET accept_until=now()-interval '1 minute' WHERE id='${risk.id}'`);
 assert.equal((await c.ok('risks')).find(r=>r.id===risk.id).status,'REVIEW_DUE');
 await until(async()=>(await c.ok('notifications')).some(n=>n.action==='risk.review_due'&&n.subject===risk.id),30000);
 await new Promise(r=>setTimeout(r,6000));
 assert.equal(sql(`SELECT count(*) FROM audit_event WHERE action='risk.review_due' AND subject='${risk.id}'`),'1');
 await c.ok('risks',{...base,likelihood:2,treatment:'ACCEPT',accept_until:new Date(Date.now()+60*86400000).toISOString(),reason:'Renewed after review; rebuild rescheduled'});
 h=await c.ok('risks/'+risk.id+'/history');assert.equal(h.status,'ACCEPT');assert.equal(h.events.length,4);
 assert.equal(sql(`SELECT review_notified_at IS NULL FROM risk WHERE id='${risk.id}'`),'t','Renewal starts a new acceptance period');
 const actions=sql(`SELECT string_agg(action,',' ORDER BY seq) FROM audit_event WHERE subject='${risk.id}'`).split(',');
 assert.deepEqual(actions,['risk.recorded','risk.updated','risk.assigned','risk.updated','risk.review_due','risk.updated']);
 assert.match(sql(`SELECT count(*) FROM risk_event WHERE risk_id='${risk.id}'`),/^4$/);
 await c.ok('auth/switch',{org:home});
 assert.equal((await c.request('risks/'+risk.id+'/history')).status,404);
 assert.notEqual((await c.request('risks',{...base,treatment:'MITIGATE',accept_until:null,reason:'Cross-tenant'})).status,200);
 await c.ok('auth/switch',{org:org.id});
 step('Risk acceptance without a justification or beyond one year, owners outside the organization and unexplained changes were refused. History recorded each score, treatment, owner, reason and actor; later changes kept the assigned owner; a lapsed acceptance showed review due and raised one notification; renewal started a new period; another organization could not read or change the risk.');
}

// F-098 restricted data stays local.
const restricted=await asset('Restricted fixture','restricted');const rg=await grant(restricted);
const rm=await request(rg,successor,'Restricted review');await c.ok('missions/'+rm.id+'/approve',{});await completed(rm.id);
assert.match(await fail('missions/'+rm.id+'/peer-review',{reviewer:cloudAgent.id}),/policy denied/);
const localReply=await c.ok('missions/'+rm.id+'/peer-review',{reviewer:reviewer.id});assert.ok(localReply.evidence_id);
step('A restricted asset was assessed in the isolated runtime and interpreted only by a local endpoint; the cloud endpoint was refused.');

// F-015/F-016 agent accounts: OpenAI and Anthropic only through the official CLIs, signed in per organization.
// This disposable organization has not signed in, so every route must refuse without sending data.
assert.deepEqual(await c.ok('providers/endpoints/claude-account/models'),['sonnet','opus','haiku']);
assert.deepEqual(await c.ok('providers/endpoints/codex-account/models'),['default']);
const claudeProvider=await c.ok('providers',{name:'Claude account',endpoint:'claude-account',model:'sonnet'});
const codexProvider=await c.ok('providers',{name:'Codex account',endpoint:'codex-account',model:'default'});
assert.equal((await c.ok('providers/'+claudeProvider.id+'/health',{})).status,'DEGRADED');
assert.equal((await c.ok('providers/'+codexProvider.id+'/health',{})).status,'DEGRADED');
assert.match(await fail('providers/'+claudeProvider.id+'/credential',{value:'sk-ant-not-accepted'}),/own sign-in/);
assert.match(await fail('providers/'+codexProvider.id+'/credential',{value:'sk-not-accepted-here'}),/own sign-in/);
assert.match(await fail('agents',{name:'Local Claude',role:'Reviewer',provider_id:claudeProvider.id}),/local-only agent/);
const claudeStatus=await c.ok('claude/status',{});assert.equal(claudeStatus.state,'AUTHENTICATION_REQUIRED');assert.equal(claudeStatus.organization,org.id);
// This tenant was just created in the disposable project and has no credentials.
assert.equal((await c.ok('claude/disconnect',{})).state,'DISCONNECTED');
assert.equal((await c.ok('claude/status',{})).state,'AUTHENTICATION_REQUIRED');
step('The official Claude Code CLI confirmed idempotent logout in a new, never-authenticated test organization.');
assert.equal((await c.ok('codex/status',{})).state,'AUTHENTICATION_REQUIRED');
const claudeAgent=await c.ok('agents',{name:'Claude reviewer',role:'Evidence reviewer',provider_id:claudeProvider.id,data_policy:'cloud-permitted',capabilities:['evidence.review']});
const codexAgent=await c.ok('agents',{name:'Codex reviewer',role:'Evidence reviewer',provider_id:codexProvider.id,data_policy:'cloud-permitted',capabilities:['evidence.review']});
assert.match(await fail('missions/'+rm.id+'/peer-review',{reviewer:claudeAgent.id}),/policy denied/);
const internalAsset=await asset('Agent account fixture');const ig=await grant(internalAsset);
const im=await request(ig,successor,'Agent account review');await c.ok('missions/'+im.id+'/approve',{});await completed(im.id);
for(const agent of [claudeAgent,codexAgent])assert.match(await fail('missions/'+im.id+'/peer-review',{reviewer:agent.id},503),/not signed in/);
const usage=await c.ok('providers/usage');
assert.deepEqual(usage.filter(u=>u.mission_id===im.id).map(u=>[u.agent_kind,u.outcome,u.input_tokens]).sort(),[['claude','REFUSED',null],['codex','REFUSED',null]]);
assert.deepEqual(usage.filter(u=>u.mission_id===rm.id).map(u=>[u.agent_kind,u.location,u.outcome]),[['ollama','local','COMPLETED']],'A policy denial sends nothing and records no usage');
const localRun=usage.find(u=>u.mission_id===rm.id);assert.ok(localRun.input_tokens>0&&localRun.output_tokens>0&&localRun.duration_ms>=0,'Local usage carries the protocol token counts');
assert.ok(!(await c.ok('missions/'+im.id+'/messages')).some(m=>/Cloud agent account/.test(m.body)));
assert.equal(sql(`SELECT count(*) FROM provider WHERE endpoint_key IN ('claude-account','codex-account') AND credential_ref IS NOT NULL`),'0');
// F-083: summary totals reconcile to the recorded requests and exclude other organizations.
const summary=await c.ok('providers/usage/summary?days=7');
const totals=sql(`SELECT count(*)||','||COALESCE(sum(input_tokens),0)||','||COALESCE(sum(output_tokens),0)||','||count(*) FILTER (WHERE outcome='REFUSED') FROM agent_usage WHERE org='${org.id}'`);
const sum=k=>summary.providers.reduce((n,r)=>n+Number(r[k]),0);
assert.equal([summary.requests,sum('input_tokens'),sum('output_tokens'),sum('refused')].join(','),totals);
assert.equal(sum('completed')+sum('failed')+sum('cancelled')+sum('refused'),summary.requests);
const claudeRow=summary.providers.find(r=>r.provider_name==='Claude account');assert.deepEqual([claudeRow.refused,claudeRow.cost_usd,claudeRow.location],[1,null,'cloud']);
assert.match(await fail('providers/usage/summary?days=91'),/./);
await c.ok('auth/switch',{org:home});
const elsewhere=await c.ok('providers/usage/summary?days=90');assert.ok(!elsewhere.providers.some(r=>['Claude account','Codex account'].includes(r.provider_name)),'Another organization saw this usage');
assert.ok(!(await c.ok('providers/usage')).some(u=>u.mission_id===im.id));
await c.ok('auth/switch',{org:org.id});
step('Usage covered local and agent-account requests with protocol token counts; the per-provider summary reconciled exactly to the recorded requests and was invisible to another organization.');
step('Codex and Claude Code accounts were listed as cloud routes with no API-key path. Without the organization\'s own sign-in, health was degraded, credentials were refused, restricted evidence was denied by policy, and permitted reviews were refused with a usage record and no interpretation.');

// F-098 / F-067 retention and legal holds.
const evidence=(await c.ok('evidence')).filter(e=>[first.id,waiting.id].includes(e.mission_id));
assert.equal(evidence.length,2);const [held,expiring]=evidence;
await c.ok('evidence/'+held.id+'/hold',{reason:'Litigation preservation request'});
await fail('evidence/'+held.id+'/hold',{reason:'Second hold'});
await c.ok('organization/retention',{evidence_retention_days:30});
sql(`UPDATE evidence SET created_at=now()-interval '45 days' WHERE id IN ('${held.id}','${expiring.id}')`);
await until(async()=>(await c.ok('evidence/'+expiring.id)).purged===true,30000);
const kept=await c.ok('evidence/'+held.id);assert.equal(kept.integrity,true);assert.equal(kept.body,fixture);assert.equal(kept.legal_hold,true);
const gone=await c.ok('evidence/'+expiring.id);assert.equal(gone.body,null);assert.equal(gone.observations.length,3);
assert.equal(sql(`SELECT count(*) FROM evidence_artifact WHERE evidence_id='${expiring.id}'`),'0');
await fail('evidence/'+expiring.id+'/hold',{reason:'Too late'});
await c.ok('evidence/'+held.id+'/release',{});
await until(async()=>(await c.ok('evidence/'+held.id)).purged===true,30000);
const trail=(await c.ok('audit-logs')).map(e=>e.action);
for(const action of ['evidence.hold.placed','evidence.hold.released','retention.updated','evidence.purged'])assert.ok(trail.includes(action),action);
assert.equal((await c.ok('findings')).length>0,true);
step('With a 30-day policy, aged evidence lost its archived bytes while held evidence stayed verifiable; releasing the hold allowed the purge. Observations, findings and audit records remained.');

// F-028: mission deadlines stay within the grant, lapse before late execution, and requested deliverables are drafted.
const termsAsset=await asset('Mission terms '+suffix);const terms=await grant(termsAsset);
const planner=await c.ok('agents',{name:'Terms reviewer',role:'Configuration auditor'});
const terms_=(extra={})=>({title:'Mission terms',objective:'Review the supplied laboratory snapshot.',engagement_id:terms.id,agent_id:planner.id,...extra});
assert.match(await fail('missions',terms_({expires_at:new Date(Date.now()+2*86400000).toISOString()})),/within the authorization grant/);
assert.match(await fail('missions',terms_({expires_at:new Date(Date.now()+10000).toISOString()})),/at least one minute ahead/);
await fail('missions',terms_({deliverables:['source-code']}));
const defaulted=await c.ok('missions',terms_());
assert.equal(Date.parse(defaulted.expires_at),Date.parse(terms.expires));assert.deepEqual(defaulted.deliverables,['evidence','findings']);
const drafted=await c.ok('missions',terms_({title:'Drafted deliverables',deliverables:['technical-report','executive-report'],expires_at:new Date(Date.now()+3600000).toISOString()}));
await c.ok('missions/'+drafted.id+'/approve',{});await completed(drafted.id);
const drafts=(await c.ok('reports')).filter(r=>r.mission_id===drafted.id);
assert.deepEqual(drafts.map(r=>r.kind).sort(),['executive','technical']);assert.ok(drafts.every(r=>!r.published));
// Age the deadlines directly: one request still awaiting approval, one approved but deferred for its window.
const deferredGrant=await grant(termsAsset,{starts_at:new Date(Date.now()+3600000).toISOString()});
const deferred=await c.ok('missions',terms_({title:'Waiting for window',engagement_id:deferredGrant.id}));await c.ok('missions/'+deferred.id+'/approve',{});
assert.equal((await mission(deferred.id)).state,'QUEUED');
sql(`UPDATE mission SET expires_at=created_at+interval '1 millisecond' WHERE id IN ('${defaulted.id}','${deferred.id}')`);
await until(async()=>(await mission(defaulted.id)).state==='EXPIRED'&&(await mission(deferred.id)).state==='EXPIRED',30000);
assert.equal(sql(`SELECT count(*) FROM evidence WHERE mission_id IN ('${defaulted.id}','${deferred.id}')`),'0');
assert.equal((await c.request('missions/'+defaulted.id+'/approve',{})).ok,false);
assert.ok((await c.ok('audit-logs')).some(e=>e.action==='mission.expired'&&e.subject===deferred.id));
step('Mission deadlines outside the grant or under a minute away were refused and defaulted to the grant expiry. Requested technical and executive reports were drafted unpublished on completion. Pending and queued missions past their deadline expired without evidence and could not be approved.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['GOVERNANCE-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('GOVERNANCE-001 PASS');
