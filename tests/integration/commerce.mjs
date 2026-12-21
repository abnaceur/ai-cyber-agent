// PLANS-001 (F-011, F-091, F-092, F-099): command center reconciliation and posture, service plan quotas under concurrency,
// idempotent immutable invoices, and the onboarding path to an evidence-backed example. Synthetic fixtures only.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'PLANS-001 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Plans laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const fail=async(path,body,status=400,client=c)=>{const r=await client.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');

// --- F-099 onboarding and F-011 command center on an empty organization ---
const a=await c.ok('organizations',{organization:'Onboarding '+suffix});await c.ok('auth/switch',{org:a.id});
let cc=await c.ok('command-center');
assert.ok(Object.values(cc.counts).every(x=>x.n===0),'An empty organization shows zero everywhere');
assert.equal(cc.posture.score,null);assert.equal(cc.posture.assessed,0);assert.equal(cc.trend.length,30);assert.ok(cc.trend.every(t=>t.score===null&&t.assessed===0));
assert.match(cc.posture.method,/passed \/ assessed/);
let ob=await c.ok('onboarding');
assert.deepEqual(ob.steps.filter(s=>s.done).map(s=>s.key),['organization']);assert.equal(ob.complete,false);assert.equal(ob.example,null);
const ex=await c.ok('onboarding/example',{});
assert.match(await fail('onboarding/example',{}),/already in progress/);
const exMission=(await c.ok('workspace')).missions.find(m=>m.id===ex.mission);
assert.equal(exMission.state,'AWAITING_APPROVAL');assert.equal(sql(`SELECT authority||':'||reference FROM engagement WHERE id='${ex.grant}'`),'published-laboratory-fixture:Onboarding example');
assert.equal(sql(`SELECT laboratory FROM snapshot WHERE asset_id='${ex.asset}'`),'t');
cc=await c.ok('command-center');assert.equal(cc.counts.pending_approvals.n,1);assert.equal(cc.counts.pending_approvals.page,'Approvals');
await c.ok('missions/'+ex.mission+'/approve',{});
await until(async()=>(await c.ok('workspace')).missions.find(m=>m.id===ex.mission)?.state==='COMPLETED',120000);
ob=await c.ok('onboarding');
assert.deepEqual(ob.steps.filter(s=>s.done).map(s=>s.key),['organization','asset','grant','mission','evidence']);assert.equal(ob.example.state,'COMPLETED');
const ws=await c.ok('workspace');assert.ok(ws.evidence.some(e=>e.mission_id===ex.mission),'The example produced evidence');
step('A new organization showed only the organization step done; the wizard created a laboratory-fixture asset, a one-day grant and a mission awaiting approval, refused a duplicate example, and after approval the mission completed with evidence and the asset, grant, mission and evidence steps were done.');

cc=await c.ok('command-center');
const open=ws.findings.filter(f=>!['RESOLVED','FALSE_POSITIVE','DUPLICATE'].includes(f.state)).length;
assert.equal(cc.counts.open_findings.n,open);assert.equal(cc.counts.pending_approvals.n,ws.approvals.length);
assert.equal(cc.counts.active_missions.n,ws.missions.filter(m=>['RUNNING','QUEUED','AWAITING_APPROVAL'].includes(m.state)).length);
assert.equal(cc.counts.available_agents.n,ws.agents.filter(x=>x.status==='AVAILABLE').length);
assert.equal(cc.counts.new_alerts.n,(await c.ok('alerts')).filter(x=>x.state==='NEW').length);
const rules=Number(sql(`SELECT count(DISTINCT o.rule) FROM observation o JOIN evidence e ON e.id=o.evidence_id WHERE e.org='${a.id}'`));
const passed=Number(sql(`SELECT count(DISTINCT o.rule) FILTER (WHERE o.passed) FROM observation o JOIN evidence e ON e.id=o.evidence_id WHERE e.org='${a.id}'`));
assert.deepEqual([cc.posture.assessed,cc.posture.passed,cc.posture.score],[rules,passed,Math.round(passed/rules*100)]);
assert.equal(cc.trend.at(-1).score,cc.posture.score);assert.equal(cc.trend.at(-2).score,null,'Earlier days have no evidence');
await c.ok('auth/switch',{org:home});assert.ok((await c.ok('command-center')).counts.open_findings.n>=0);
step(`Command-center counts matched the workspace lists they link to; posture was ${cc.posture.passed} of ${cc.posture.assessed} latest control results (${cc.posture.score}%), with the method stated and today's trend point equal to the score and earlier days empty.`);

// --- F-091 plans and quotas ---
const b=await c.ok('organizations',{organization:'Starter '+suffix});
const b2=await c.ok('organizations',{organization:'Concurrency '+suffix});
await c.ok('auth/switch',{org:b.id});
assert.equal((await c.request('organizations/'+b.id+'/plan',{plan_id:'starter'})).status,403,'Organization administrators cannot change their own plan');
await c.ok('auth/switch',{org:home});
assert.match(await fail('organizations/'+b.id+'/plan',{plan_id:'platinum'}),/Unknown plan/);
await c.ok('organizations/'+b.id+'/plan',{plan_id:'starter'});await c.ok('organizations/'+b2.id+'/plan',{plan_id:'starter'});
await c.ok('auth/switch',{org:b.id});
const plans=await c.ok('plans');assert.equal(plans.current.id,'starter');assert.deepEqual(plans.usage,{assets:0,missions_per_month:0,agents:0,telemetry_sources:0});
const assets=[];for(let k=0;k<3;k++)assets.push(await c.ok('assets',{name:'Starter asset '+k+' '+suffix,kind:'container',body:fixture}));
const msg=await fail('assets',{name:'Fourth asset',kind:'container',body:fixture},409);assert.equal(msg,'Plan limit reached: the Starter plan allows 3 assets');
assert.equal(await fail('assets',{name:'Fifth asset',kind:'container',body:fixture},409),msg,'Repeated excess gets the same answer');
const agents=[await c.ok('agents',{name:'Starter agent 1 '+suffix,role:'Auditor'}),await c.ok('agents',{name:'Starter agent 2 '+suffix,role:'Auditor'})];
assert.match(await fail('agents',{name:'Third agent',role:'Auditor'},409),/allows 2 active agents/);
const src=await c.ok('telemetry/sources',{asset_id:assets[0].id,name:'Starter EDR',interval_seconds:600});assert.ok(src.token);
assert.match(await fail('telemetry/sources',{asset_id:assets[1].id,name:'Second EDR',interval_seconds:600},409),/allows 1 telemetry sources/);
assert.match(await fail('organization/retention',{evidence_retention_days:120},409),/at most 90 days/);assert.match(await fail('organization/retention',{evidence_retention_days:null},409),/at most 90 days/);
await c.ok('organization/retention',{evidence_retention_days:60});
const grant=await c.ok('engagements',{asset_id:assets[0].id,snapshot_id:assets[0].snapshot_id,reference:'Synthetic quota authorization',expires:new Date(Date.now()+86400000).toISOString()});
for(let k=0;k<10;k++)await c.ok('missions',{title:'Quota mission '+k,objective:'Review the fixture.',engagement_id:grant.id,agent_id:agents[0].id});
assert.match(await fail('missions',{title:'Eleventh',objective:'Review the fixture.',engagement_id:grant.id,agent_id:agents[0].id},409),/allows 10 missions this month/);
const tpl=await c.ok('mission-templates',{name:'Quota template '+suffix,objective:'Review the fixture.'});
assert.match(await fail('mission-templates/'+tpl.id+'/instantiate',{title:'Templated',engagement_id:grant.id,agent_id:agents[0].id},409),/missions this month/);
assert.match(await fail('onboarding/example',{},409),/allows 3 assets/);
await c.ok('auth/switch',{org:b2.id});
const burst=await Promise.all(Array.from({length:8},(_,k)=>c.request('assets',{name:'Burst '+k+' '+suffix,kind:'container',body:fixture}).then(async r=>({status:r.status,message:(await r.json()).message}))));
assert.equal(burst.filter(r=>r.status===200||r.status===201).length,3,'Exactly the quota succeeds under concurrency');
assert.ok(burst.filter(r=>r.status===409).every(r=>r.message==='Plan limit reached: the Starter plan allows 3 assets'));assert.equal(burst.filter(r=>r.status===409).length,5);
assert.equal(sql(`SELECT count(*) FROM asset WHERE org='${b2.id}'`),'3');
await c.ok('auth/switch',{org:home});await c.ok('organizations/'+b2.id+'/plan',{plan_id:'self-hosted'});await c.ok('auth/switch',{org:b2.id});
await c.ok('assets',{name:'After upgrade '+suffix,kind:'container',body:fixture});
step('An installation operator assigned plans and organization administrators could not; the Starter plan admitted exactly 3 assets, 2 agents, 1 telemetry source, 10 monthly missions (direct or templated) and 90-day retention, rejecting each excess with the same 409 message; 8 concurrent asset requests produced exactly 3 assets and 5 identical rejections; moving to the self-hosted plan lifted the quota.');

// --- F-092 invoices ---
await c.ok('auth/switch',{org:b.id});
const now=new Date();const prev=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,15));const period=prev.toISOString().slice(0,7);
const current=now.toISOString().slice(0,7);
sql(`UPDATE mission SET created_at='${prev.toISOString()}' WHERE org='${b.id}' AND id IN (SELECT id FROM mission WHERE org='${b.id}' ORDER BY created_at LIMIT 4)`);
assert.match(await fail('billing/invoices',{period:current}),/closed billing periods/);
assert.match(await fail('billing/invoices',{period:'2026-13'}),/Invalid request fields/);
const first=await c.ok('billing/invoices',{period});assert.equal(first.created,true);
assert.deepEqual(first.usage,{missions:4,evidence:0});assert.equal(Number(first.total_cents),9900);assert.equal(first.plan_id,'starter');
const again=await Promise.all(Array.from({length:5},()=>c.ok('billing/invoices',{period})));
assert.ok(again.every(r=>r.id===first.id&&r.created===false&&r.sha256===first.sha256),'Repeated and concurrent runs return the same invoice');
await c.ok('auth/switch',{org:home});await c.ok('organizations/'+b.id+'/plan',{plan_id:'enterprise'});await c.ok('auth/switch',{org:b.id});
const afterChange=await c.ok('billing/invoices',{period});assert.equal(Number(afterChange.total_cents),9900,'A later plan change does not alter an issued invoice');
assert.equal(sql(`SELECT count(*) FROM invoice WHERE org='${b.id}' AND period='${period}'`),'1');
assert.throws(()=>sql(`UPDATE invoice SET total_cents=0 WHERE id='${first.id}'`),/immutable/);
assert.throws(()=>sql(`DELETE FROM invoice WHERE id='${first.id}'`),/immutable/);
const csv=await c.ok('billing/invoices/'+first.id+'?format=csv');assert.equal(csv.body,'code,description,quantity,unit_cents,amount_cents\nplan,"Starter plan, '+period+'",1,9900,9900\ntotal,,,,9900\n');
const viewer={email:'analyst-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};await c.ok('users',{...viewer,role:'SECURITY_ANALYST'});
const v=new Client();await v.ok('auth/login',viewer);await v.ok('auth/switch',{org:b.id});
assert.equal((await v.request('billing/invoices')).status,403);assert.equal((await v.request('billing/invoices',{period})).status,403);
await c.ok('auth/switch',{org:a.id});assert.equal((await c.request('billing/invoices/'+first.id)).status,404);assert.ok(!(await c.ok('billing/invoices')).length);
step(`Billing refused open and malformed periods; the ${period} run priced the Starter plan with 4 recorded missions at 99.00 USD, and five concurrent reruns plus a rerun after a plan change returned the same invoice and digest; the database refused updates and deletes, the CSV export totalled the lines, members without billing permission were refused and another tenant could not read it.`);

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['PLANS-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('PLANS-001 PASS');
