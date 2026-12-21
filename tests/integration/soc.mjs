// SOC-001 (F-034, F-053, F-059, F-079): authenticated endpoint telemetry, alert triage to case closure, missed
// intervals and observation drift, and durable agent activity across an API restart. Synthetic data only.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {base,Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'SOC-001 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Operations laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const org=await c.ok('organizations',{organization:'SOC '+suffix});await c.ok('auth/switch',{org:org.id});
const fail=async(path,body,status=400,client=c)=>{const r=await client.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};
const member=async role=>{const m={email:role.toLowerCase()+'-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};await c.ok('users',{...m,role});const k=new Client();await k.ok('auth/login',m);await k.ok('auth/switch',{org:org.id});return {...m,client:k}};
const reviewer=await member('SECURITY_REVIEWER'),analyst=await member('SECURITY_ANALYST');
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
const asset=await c.ok('assets',{name:'Endpoint '+suffix,kind:'container',body:fixture});

// --- F-053: endpoint telemetry ---
const post=(token,body,headers={})=>fetch(base+'/api/v1/telemetry/events',{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)});
const source=await c.ok('telemetry/sources',{asset_id:asset.id,name:'EDR '+suffix,interval_seconds:60});
assert.match(source.token,/^aegis_tel_[A-Za-z0-9_-]{43}$/);
assert.ok(!(await c.ok('telemetry/sources')).some(s=>JSON.stringify(s).includes(source.token)),'Listings never expose the bearer');
const now=Date.now(),iso=n=>new Date(now+n).toISOString();
const batch=[{event_id:'hb-1',kind:'heartbeat',summary:'Sensor heartbeat',observed_at:iso(-5000)},
 {event_id:'p-1',kind:'process',severity:'LOW',summary:'Package manager started',observed_at:iso(-4000)},
 {event_id:'n-1',kind:'network',severity:'HIGH',summary:'Outbound connection to synthetic scanner',observed_at:iso(-3000),observables:[{type:'ipv4',value:'203.0.113.77'}]},
 {event_id:'a-1',kind:'authentication',severity:'CRITICAL',summary:'Repeated failed administrator logins',observed_at:iso(-2000)}];
assert.equal((await post(null,{events:batch})).status,403,'Without a sensor bearer the browser origin check applies');
assert.equal((await post('aegis_tel_'+randomBytes(32).toString('base64url'),{events:batch})).status,401);
let r=await post(source.token,{events:batch});assert.equal(r.status,201,'Sensors need no browser origin header');let out=await r.json();
assert.deepEqual([out.accepted,out.duplicates,out.conflicts],[4,0,0]);
const alertIds=out.results.filter(x=>x.alert_id).map(x=>x.alert_id);assert.equal(alertIds.length,2,'Only MEDIUM and above become alerts');
out=await (await post(source.token,{events:batch})).json();
assert.deepEqual([out.accepted,out.duplicates,out.conflicts],[0,4,0],'Replays are idempotent');
assert.deepEqual(out.results.filter(x=>x.alert_id).map(x=>x.alert_id).sort(),[...alertIds].sort());
out=await (await post(source.token,{events:[{...batch[2],summary:'Different content under a reused ID'}]})).json();
assert.equal(out.results[0].status,'CONFLICT');
assert.equal((await post(source.token,{events:[{event_id:'old',kind:'file',summary:'Too old',observed_at:iso(-40*86400000)}]})).status,400);
assert.equal(sql(`SELECT count(*) FROM telemetry_event WHERE org='${org.id}'`),'4');assert.equal(sql(`SELECT count(*) FROM alert WHERE org='${org.id}'`),'2');
const alerts=(await c.ok('alerts')).filter(a=>alertIds.includes(a.id));
assert.ok(alerts.every(a=>a.telemetry_source_id===source.id&&a.source.startsWith('endpoint:EDR '+suffix)&&a.asset_id===asset.id),'Alerts carry the source identity and bound asset');
const events=await c.ok('telemetry/sources/'+source.id+'/events');assert.equal(events.length,4);assert.ok(events.every(e=>/^[0-9a-f]{64}$/.test(e.sha256)&&e.received_at));
const rotated=await c.ok('telemetry/sources/'+source.id+'/rotate',{});
assert.equal((await post(source.token,{events:[batch[0]]})).status,401,'Rotation retires the old bearer');
assert.equal((await post(rotated.token,{events:[{...batch[0],event_id:'hb-2'}]})).status,201);
step('A registered sensor posted telemetry with its own bearer and no browser origin; MEDIUM-and-above events became alerts carrying the source identity and bound asset; a replay was idempotent, a reused event ID with different content was refused, stale events were rejected, and rotation retired the old bearer.');

// --- F-059: triage to case closure ---
const [high,critical]=[alerts.find(a=>a.severity==='HIGH'),alerts.find(a=>a.severity==='CRITICAL')];
const manual=await c.ok('alerts',{source:'sensor',event_id:'noise-'+suffix,asset_id:asset.id,title:'Scheduled scan noise',severity:'LOW',observed_at:new Date().toISOString()});
const ticket=await reviewer.client.ok('alerts/'+critical.id+'/investigate',{});
await reviewer.client.ok('alerts/'+high.id+'/triage',{action:'link',incident_id:ticket.id});
assert.match(await fail('alerts/'+manual.id+'/triage',{action:'dismiss',reason:''}),/Invalid request fields/);
await reviewer.client.ok('alerts/'+manual.id+'/triage',{action:'dismiss',reason:'Expected weekly scan'});
assert.match(await fail('alerts/'+manual.id+'/triage',{action:'link',incident_id:ticket.id}),/Only new alerts/);
assert.equal((await analyst.client.request('alerts/'+high.id+'/triage',{action:'dismiss',reason:'x'.repeat(5)})).status,403);
const people=await c.ok('incidents/assignees');assert.ok(!people.some(p=>p.email===analyst.email),'Assignees must be able to review');
assert.match(await fail('incidents/'+ticket.id+'/assign',{assignee:sql(`SELECT id FROM account WHERE email='${analyst.email}'`)}),/review findings/);
const reviewerId=people.find(p=>p.email===reviewer.email).id;
await c.ok('incidents/'+ticket.id+'/assign',{assignee:reviewerId});
await reviewer.client.ok('incidents/'+ticket.id+'/events',{kind:'CONTAINMENT',body:'Isolated the synthetic endpoint from the lab network.'});
assert.match(await fail('incidents/'+ticket.id+'/close',{resolution:'TRUE_POSITIVE'},400,reviewer.client),/Invalid request fields/);
await reviewer.client.ok('incidents/'+ticket.id+'/close',{resolution:'TRUE_POSITIVE',summary:'Credential stuffing from the synthetic scanner was contained.'});
assert.match(await fail('incidents/'+ticket.id+'/events',{kind:'NOTE',body:'Late note'},400,reviewer.client),/read-only/);
const tl=await c.ok('incidents/'+ticket.id+'/timeline');
assert.deepEqual(tl.events.map(e=>e.kind),['OPENED','ALERT_LINKED','ASSIGNED','CONTAINMENT','CLOSED']);
assert.ok(tl.events.every(e=>e.actor),'Every case decision is attributed');
assert.deepEqual([tl.incident.state,tl.incident.resolution,tl.incident.assignee_email,tl.incident.closed_by_email],['CLOSED','TRUE_POSITIVE',reviewer.email,reviewer.email]);
assert.ok(tl.alerts.length===2&&tl.alerts.every(a=>a.state==='CLOSED'));
assert.equal((await c.ok('alerts')).find(a=>a.id===manual.id).state,'DISMISSED');
await until(async()=>(await c.ok('notifications')).some(n=>n.action==='incident.assigned'&&n.subject===ticket.id),30000);
step('A reviewer opened a case from the critical alert, linked the related alert and dismissed noise with a reason; assignment was limited to members who can review; containment and a resolution with summary closed the case and both alerts, the timeline attributed every decision, and the assignment raised a notification.');

// --- F-079: missed intervals and drift ---
sql(`UPDATE telemetry_source SET last_seen_at=now()-interval '5 minutes' WHERE id='${source.id}'`);
await until(async()=>(await c.ok('telemetry/sources')).find(s=>s.id===source.id).liveness==='SILENT',30000);
let mon=await c.ok('monitoring/events?asset_id='+asset.id);
const missed=mon.find(m=>m.kind==='INTERVAL_MISSED'&&m.source_id===source.id);assert.ok(missed);assert.equal(missed.detail.interval_seconds,60);
await until(async()=>(await c.ok('notifications')).some(n=>n.action==='monitoring.interval_missed'&&n.subject===source.id),30000);
await post(rotated.token,{events:[{...batch[0],event_id:'hb-3',observed_at:new Date().toISOString()}]});
assert.equal((await c.ok('telemetry/sources')).find(s=>s.id===source.id).liveness,'REPORTING');
assert.ok((await c.ok('monitoring/events?asset_id='+asset.id)).some(m=>m.kind==='INTERVAL_RESUMED'&&m.source_id===source.id));
const agent=await c.ok('agents',{name:'SOC auditor '+suffix,role:'Infrastructure auditor'});
const assess=async snapshot=>{const g=await c.ok('engagements',{asset_id:asset.id,snapshot_id:snapshot,reference:'Synthetic monitoring authorization',expires:new Date(Date.now()+86400000).toISOString()});
 const m=await c.ok('missions',{title:'Monitoring review '+randomBytes(3).toString('hex'),objective:'Review the supplied lab snapshot.',engagement_id:g.id,agent_id:agent.id});
 await c.ok('missions/'+m.id+'/approve',{});await until(async()=>(await c.ok('workspace')).missions.find(x=>x.id===m.id)?.state==='COMPLETED',90000);return m};
const m1=await assess(asset.snapshot_id);
const changed=await c.ok('assets/'+asset.id+'/snapshots',{body:readFileSync('laboratory/fixtures/container-corrected.json','utf8')});
const m2=await assess(changed.id);
mon=await c.ok('monitoring/events?asset_id='+asset.id);
const drift=mon.filter(m=>m.kind==='DRIFT').sort((a,b)=>a.detail.rule.localeCompare(b.detail.rule));
assert.deepEqual(drift.map(d=>d.detail.rule),['container.privileged','container.readOnlyRoot'],'Only the changed rules drift; runAsNonRoot is unchanged');
const ev=(await c.ok('workspace')).evidence;const e1=ev.find(e=>e.mission_id===m1.id),e2=ev.find(e=>e.mission_id===m2.id);
assert.deepEqual([drift[0].detail.from.passed,drift[0].detail.to.passed,drift[0].detail.from.evidence_id,drift[0].detail.to.evidence_id],[false,true,e1.id,e2.id]);
assert.notEqual(drift[0].detail.from.snapshot_sha256,drift[0].detail.to.snapshot_sha256);
step('A source that missed two intervals turned SILENT with a monitoring event and notification, and resumed on its next event; a corrected snapshot produced one drift record per changed rule (and none for the unchanged rule), both evidence records and both snapshot digests.');

// --- F-034: durable activity ---
const pending=await c.ok('missions',{title:'Cancelled review '+suffix,objective:'Review the supplied lab snapshot.',engagement_id:(await c.ok('workspace')).engagements.find(g=>g.snapshot_id===changed.id).id,agent_id:agent.id});
await c.ok('missions/'+pending.id+'/cancel',{});
await c.ok('agents/'+agent.id+'/lifecycle',{state:'PAUSED',reason:'Synthetic maintenance window'});
const act=await c.ok('agents/'+agent.id+'/activity');
const flow=id=>act.transitions.filter(t=>t.mission_id===id&&t.subject==='mission').reverse().map(t=>t.to_state);
assert.deepEqual(flow(m1.id).slice(-3),['QUEUED','RUNNING','COMPLETED']);assert.equal(flow(pending.id).at(-1),'CANCELLED');
assert.ok(act.transitions.some(t=>t.mission_id===m1.id&&t.subject==='task'&&t.to_state==='COMPLETED'),'Task transitions are recorded');
const x1=act.executions.find(x=>x.mission_id===m1.id);assert.ok(x1.duration_ms>=0&&x1.task_attempts>=1&&x1.started_at);
assert.equal(act.lifecycle[0].to_state,'PAUSED');assert.equal(act.lifecycle[0].actor,creds.email);
compose(['restart','api']);
await until(async()=>{try{return (await c.ok('system/health')).status==='ready'}catch{return false}},90000);
const after=await c.ok('agents/'+agent.id+'/activity');
assert.deepEqual(after.transitions.map(t=>t.id),act.transitions.map(t=>t.id),'Activity survives a control-plane restart');
step('Agent activity listed every mission and task transition recorded by the database, execution durations and attempts, the cancelled mission and the attributed pause, unchanged after the control plane restarted.');

// --- Tenant isolation ---
await c.ok('auth/switch',{org:home});
assert.equal((await c.request('agents/'+agent.id+'/activity')).status,404);
assert.equal((await c.request('telemetry/sources/'+source.id+'/events')).status,404);
assert.equal((await c.request('incidents/'+ticket.id+'/timeline')).status,404);
assert.ok(!(await c.ok('monitoring/events')).some(m=>m.asset_id===asset.id));
assert.ok(!(await c.ok('telemetry/sources')).some(s=>s.id===source.id));
await c.ok('auth/switch',{org:org.id});
await c.ok('telemetry/sources/'+source.id+'/revoke',{});
assert.equal((await post(rotated.token,{events:[{...batch[0],event_id:'hb-4'}]})).status,401,'Revoked sources cannot report');
step('Another organization could not see the activity, telemetry, case or monitoring records, and a revoked source could not report.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['SOC-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('SOC-001 PASS');
