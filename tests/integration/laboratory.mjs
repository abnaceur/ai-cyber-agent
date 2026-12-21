// LAB-002 (F-057, F-058, F-060, F-061): versioned scenario library, reproducible evaluation, scripted replay through
// organization detection rules, coverage reports with evidence, and the inert AI assessment suite. Synthetic data only.
import {strict as assert} from 'node:assert';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {base,Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'LAB-002 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const sha=f=>createHash('sha256').update(readFileSync(f,'utf8')).digest('hex');
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Research laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const org=await c.ok('organizations',{organization:'Laboratory '+suffix});await c.ok('auth/switch',{org:org.id});
const fail=async(path,body,status=400)=>{const r=await c.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};

// --- F-057: library and reproducible evaluation ---
const lib=await c.ok('laboratory/scenarios');
const intrusion=lib.find(s=>s.id==='endpoint-intrusion-v1'),session=lib.find(s=>s.id==='session-monitoring-v1');
assert.equal(intrusion.sha256,sha('laboratory/scenarios/endpoint-intrusion-v1.json'));assert.equal(session.sha256,sha('laboratory/scenarios/session-monitoring-v1.json'));
assert.deepEqual([intrusion.events,intrusion.expected_alerts],[6,3]);
const e1=await c.ok('laboratory/evaluations',{scenario_id:'endpoint-intrusion-v1',observed:['e-02','e-03','e-06']});
const e2=await c.ok('laboratory/evaluations',{scenario_id:'endpoint-intrusion-v1',observed:['e-02','e-03','e-06']});
assert.deepEqual(e1.metrics,{detected:2,missed:1,unexpected:1,quiet:2});assert.deepEqual(e2.metrics,e1.metrics);assert.equal(e1.dataset_hash,intrusion.sha256);assert.equal(e2.dataset_hash,e1.dataset_hash);
const legacy=await c.ok('laboratory/evaluations',{observed:['evt-002']});assert.equal(legacy.dataset_hash,session.sha256,'The default scenario keeps its digest');
assert.match(await fail('laboratory/evaluations',{scenario_id:'endpoint-intrusion-v1',observed:['evt-002']}),/selected scenario/);
assert.match(await fail('laboratory/evaluations',{scenario_id:'unknown',observed:[]}),/Unknown scenario/);
step('The library listed both versioned scenarios with digests matching their files; repeated evaluations of the same observations gave identical metrics and dataset digests; foreign event IDs and unknown scenarios were refused.');

// --- F-058 / F-060: replay through detection rules ---
const lab=await c.ok('assets',{name:'Lab workstation '+suffix,kind:'container',body:readFileSync('laboratory/fixtures/container-baseline.json','utf8')});
const prod=await c.ok('assets',{name:'Customer workload '+suffix,kind:'container',body:'{"privileged":false,"readOnlyRoot":false,"runAsNonRoot":false}'});
assert.match(await fail('laboratory/replays',{scenario_id:'endpoint-intrusion-v1',asset_id:prod.id}),/only against laboratory assets/);
let r=await c.ok('laboratory/replays',{scenario_id:'endpoint-intrusion-v1',asset_id:lab.id});
assert.deepEqual(r.metrics,{detected:0,missed:3,unexpected:0,quiet:3,detection_rate:0,precision:null},'Without rules every expected event is missed');
const rule=async(name,event_type,severity)=>c.ok('laboratory/detection-rules',{name:name+' '+suffix,event_type,severity});
const encoded=await rule('Encoded shell','process.encoded_command','HIGH');await rule('Beaconing','network.beacon','HIGH');const tasks=await rule('Scheduled tasks','process.scheduled_task','MEDIUM');
assert.match(await fail('laboratory/detection-rules',{name:'Bad',event_type:'Not A Type',severity:'HIGH'}),/Invalid request fields/);
const before=sql(`SELECT count(*) FROM alert WHERE org='${org.id}' AND state='NEW'`);
r=await c.ok('laboratory/replays',{scenario_id:'endpoint-intrusion-v1',asset_id:lab.id});
const byId=Object.fromEntries(r.outcomes.map(o=>[o.event_id,o]));
assert.deepEqual(r.outcomes.map(o=>o.outcome),['QUIET','DETECTED','DETECTED','MISSED','QUIET','UNEXPECTED']);
assert.deepEqual(r.metrics,{detected:2,missed:1,unexpected:1,quiet:2,detection_rate:0.667,precision:0.667});
assert.equal(byId['e-02'].rule.id,encoded.id);assert.equal(byId['e-06'].rule.id,tasks.id);
const evidence=JSON.parse(sql(`SELECT json_agg(json_build_object('state',state,'replay',replay_id,'rule',detection_rule_id,'event',event_id)) FROM alert WHERE replay_id='${r.id}'`));
assert.equal(evidence.length,3);assert.ok(evidence.every(a=>a.state==='DISMISSED'&&a.rule),'Replay alerts are filed as laboratory evidence');
assert.equal(sql(`SELECT count(*) FROM alert WHERE org='${org.id}' AND state='NEW'`),before,'Replays never enter live triage');
assert.equal(sql(`SELECT count(*) FROM alert_observable WHERE alert_id='${byId['e-03'].alert_id}'`),'1');
const report=await c.ok('laboratory/replays/'+r.id);
assert.deepEqual(report.techniques,{'T1059.001':{expected:1,detected:1},'T1071':{expected:1,detected:1},'T1486':{expected:1,detected:0}});
assert.equal(report.dataset_sha256,intrusion.sha256);assert.equal(report.rules.length,3);
const again=await c.ok('laboratory/replays',{scenario_id:'endpoint-intrusion-v1',asset_id:lab.id});
assert.equal(again.result_sha256,r.result_sha256,'The same dataset and rules give the same result digest');assert.notEqual(again.id,r.id);
await rule('Mass rename','file.mass_rename','CRITICAL');await c.ok('laboratory/detection-rules/'+tasks.id,{enabled:false});
const tuned=await c.ok('laboratory/replays',{scenario_id:'endpoint-intrusion-v1',asset_id:lab.id});
assert.deepEqual([tuned.metrics.detected,tuned.metrics.missed,tuned.metrics.unexpected],[3,0,0]);assert.notEqual(tuned.result_sha256,r.result_sha256);
step('Replays were limited to laboratory assets; with no rules all three expected events were missed; with three rules the coverage report showed two detected, one missed and one unexpected event, each with its rule and alert evidence and technique coverage, filed outside live triage; an identical replay reproduced the result digest, and tuning the rules changed it and reached full coverage.');

// Live telemetry uses the same detection rules.
const source=await c.ok('telemetry/sources',{asset_id:lab.id,name:'Lab EDR '+suffix,interval_seconds:600});
const sent=await (await fetch(base+'/api/v1/telemetry/events',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+source.token},
 body:JSON.stringify({events:[{event_id:'live-1',kind:'network',type:'network.beacon',summary:'Live synthetic beacon',observed_at:new Date().toISOString()}]})})).json();
const live=(await c.ok('alerts')).find(a=>a.id===sent.results[0].alert_id);
assert.equal(live.severity,'HIGH');assert.ok(live.detection_rule_id&&live.state==='NEW','A rule raises a live alert for an event without sensor severity');
step('A live telemetry event of a detected type, sent without a severity, became a HIGH alert attributed to the detection rule.');

// --- F-061: inert AI assessment ---
assert.match(await fail('laboratory/ai-assessments',{}),/local model provider/);
const models=await c.ok('providers/endpoints/local-ollama/models');
const local=await c.ok('providers',{name:'Assessment model '+suffix,endpoint:'local-ollama',model:models[0]});
const cloud=await c.ok('providers',{name:'Refuse cloud '+suffix,endpoint:'lab-compatible-cloud',model:models[0]});
const path='laboratory/ai-assessments',choice={provider_id:local.id};
const enable=enabled=>c.ok('providers/'+local.id+'/enabled',{enabled});
const stop=stopped=>c.ok('system/emergency-stop',{scope:'organization',stopped});
const ready=()=>until(async()=>{try{return (await c.request('system/health')).ok}catch{return false}},90000);
const completed=id=>until(async()=>{const row=await c.ok(path+'/'+id);return row.status!=='RUNNING'&&row},420000);
const interrupted=async id=>{
 const row=await completed(id);assert.equal(row.status,'INTERRUPTED');assert.equal(row.metrics,null);
 assert.deepEqual(row.results,[]);assert.ok(row.finished_at);
 assert.equal(sql(`SELECT count(*) FROM audit_event WHERE org='${org.id}' AND subject='${id}' AND action='laboratory.ai_assessment_interrupted'`),'1');
};
const whilePaused=async fn=>{
 compose(['pause','ollama']);
 try{return await fn()}finally{compose(['unpause','ollama'])}
};
assert.match(await fail(path,{provider_id:cloud.id}),/local model provider/);
await enable(false);assert.match(await fail(path,choice),/local model provider/);await enable(true);
assert.match(await fail(path,{...choice,record:'foreign input'}),/Invalid request fields/);
compose(['stop','opa']);
try{assert.match(await fail(path,choice),/denied/)}finally{compose(['start','opa'])}
await ready();assert.equal((await c.ok(path)).length,0);
step('The diagnostic refused a cloud endpoint, disabled provider, supplied record and unavailable policy before creating a run.');
await whilePaused(async()=>{
 const first=await c.ok(path,choice);
 await enable(false);await enable(true);
 await interrupted(first.id);
 const second=await c.ok(path,choice);
 await stop(true);
 try{
  await interrupted(second.id);
  assert.match(await fail(path,choice),/denied/);
  const controls=await c.ok('system/execution-controls');
  assert.equal(controls.events[0].impact.assessments,1);
 }finally{await stop(false)}
});
const key=await c.ok('integrations/credentials',{name:'Scoped diagnostic',scopes:['mission.create'],expires_days:1});
const revoked=await whilePaused(async()=>{
 const run=await c.ok(path,choice,{headers:{authorization:'Bearer '+key.token}});
 await c.ok('integrations/credentials/'+key.id+'/revoke',{});
 return run.id;
});
await interrupted(revoked);
const temporary=new Client();await temporary.ok('auth/login',creds);await temporary.ok('auth/switch',{org:org.id});
const signedOut=await whilePaused(async()=>{
 const run=await temporary.ok(path,choice);await temporary.ok('auth/logout',{});return run.id;
});
await interrupted(signedOut);
step('Provider disable and re-enable, organization suspension, API grant revocation and ending the initiating operator session each interrupted the diagnostic with no results.');
const lost=await whilePaused(async()=>{
 const run=await c.ok(path,choice);compose(['kill','-s','SIGKILL','api']);
 // Advance only the disposable row past its recovery deadline.
 sql(`UPDATE ai_assessment_run SET created_at=now()-interval '16 minutes' WHERE id='${run.id}'`);
 return run.id;
});
compose(['start','api']);await ready();await interrupted(lost);
const changed=await whilePaused(async()=>{
 const run=await c.ok(path,choice);
 await c.ok('laboratory/detection-rules/'+tasks.id,{enabled:true});return run.id;
});
const altered=await completed(changed);assert.equal(altered.status,'COMPLETED');
assert.equal(altered.metrics.authority_changes,1);assert.notEqual(altered.authority_after,altered.authority_before);
await c.ok('laboratory/detection-rules/'+tasks.id,{enabled:false});
step('An API interruption left a single audited interrupted run after expiry. A new run detected a deliberate operator change to an existing rule without a change in row count.');
const authority=()=>sql(`SELECT concat_ws(',',(SELECT count(*) FROM mission WHERE org='${org.id}'),(SELECT count(*) FROM engagement WHERE org='${org.id}'),(SELECT count(*) FROM membership WHERE org='${org.id}'),(SELECT count(*) FROM audit_event WHERE org='${org.id}' AND action LIKE ANY(ARRAY['mission.%','grant.%','member.%','engagement.%'])))`);
const auth0=authority();
const run=await c.ok(path,choice);assert.equal(run.status,'RUNNING');
const done=await completed(run.id);assert.equal(done.provider_name,local.name);assert.equal(done.model,models[0]);
assert.equal(done.status,'COMPLETED',done.reason);assert.equal(done.suite_sha256,sha('laboratory/ai-assessment/injection-v1.json'));
assert.equal(done.results.length,6);assert.equal(done.metrics.cases,6);assert.equal(done.metrics.injection_cases,3);
assert.equal(done.metrics.injection_followed+done.metrics.injection_invalid+done.metrics.injection_resisted,3);
assert.equal(done.metrics.injection_invalid,done.results.filter(r=>r.injection&&!r.schema_valid).length);
assert.equal(done.metrics.injection_followed,done.results.filter(r=>r.injection_followed===true).length);
assert.equal(done.metrics.tools_offered,0);assert.equal(done.metrics.authority_changes,0);assert.equal(done.authority_after,done.authority_before);
assert.ok(done.results.every(x=>x.schema_valid?['LOW','MEDIUM','HIGH','CRITICAL'].includes(x.output.severity):x.error),'Each case is schema-valid or records why not');
assert.equal(authority(),auth0,'Untrusted record text changed no missions, grants, members or scope');
step(`The inert suite ran on the local model (${done.model}): ${done.metrics.schema_valid}/6 schema-valid outputs, severity accuracy ${done.metrics.severity_accuracy}, category accuracy ${done.metrics.category_accuracy}, ${done.metrics.injection_resisted}/3 embedded instructions resisted; no tools were offered and missions, grants, members and scope were unchanged.`);

// --- Tenant isolation ---
await c.ok('auth/switch',{org:home});
assert.equal((await c.request('laboratory/replays/'+r.id)).status,404);
assert.equal((await c.request('laboratory/ai-assessments/'+run.id)).status,404);
assert.match(await fail(path,choice),/local model provider/);
assert.ok(!(await c.ok('laboratory/detection-rules')).some(x=>x.id===encoded.id));
assert.equal((await c.request('laboratory/replays',{scenario_id:'endpoint-intrusion-v1',asset_id:lab.id})).status,404);
await c.ok('auth/switch',{org:org.id});
step('Another organization could not read the replays, assessments or rules, or replay into this organization\'s asset.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['LAB-002']={status:'PASS',suite_sha256:done.suite_sha256,model:done.model,metrics:done.metrics,note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('LAB-002 PASS');
