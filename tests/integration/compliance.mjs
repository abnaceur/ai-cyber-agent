// COMPLIANCE-001 (F-055, F-068, F-073, F-074, F-076): finding deduplication and bulk review, exported chain of custody,
// framework assessment with exceptions, framework compliance reports and executive impact. Synthetic fixtures only.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'COMPLIANCE-001 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Compliance laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const org=await c.ok('organizations',{organization:'Compliance '+suffix});await c.ok('auth/switch',{org:org.id});
const fail=async(path,body,status=400,client=c)=>{const r=await client.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};
const director={email:'director-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};await c.ok('users',{...director,role:'SECURITY_DIRECTOR'});
const peer=new Client();await peer.ok('auth/login',director);await peer.ok('auth/switch',{org:org.id});

const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
const agent=await c.ok('agents',{name:'Compliance auditor '+suffix,role:'Infrastructure auditor'});
const assess=async asset=>{
 const grant=await c.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic compliance authorization',expires:new Date(Date.now()+86400000).toISOString()});
 const m=await c.ok('missions',{title:'Compliance review '+randomBytes(3).toString('hex'),objective:'Review the supplied lab snapshot.',engagement_id:grant.id,agent_id:agent.id});
 await c.ok('missions/'+m.id+'/approve',{});
 await until(async()=>(await c.ok('workspace')).missions.find(x=>x.id===m.id)?.state==='COMPLETED',90000);return m;
};
const findingsOf=async asset=>(await c.ok('workspace')).findings.filter(f=>f.asset_id===asset.id);

// --- F-068: repeat assessment, duplicates and bulk review ---
const a1=await c.ok('assets',{name:'Compliance fixture A '+suffix,kind:'container',body:fixture});
const m1=await assess(a1);
let f1=await findingsOf(a1);assert.equal(f1.length,2,'The fixture yields two gaps');
const m1b=await assess(a1);
const f1b=await findingsOf(a1);
assert.deepEqual(f1b.map(f=>f.id).sort(),f1.map(f=>f.id).sort(),'A repeated assessment reuses the open findings');
for(const f of f1b){const h=await c.ok('findings/'+f.id+'/history');assert.equal(new Set(h.map(x=>x.observation_id)).size,2,'Each assessment records a new observation')}
const a2=await c.ok('assets',{name:'Compliance fixture B '+suffix,kind:'container',body:fixture});await assess(a2);
const f2=await findingsOf(a2);
const priv1=f1b.find(f=>f.rule==='container.privileged'),priv2=f2.find(f=>f.rule==='container.privileged'),ro2=f2.find(f=>f.rule==='container.readOnlyRoot');
assert.match(await fail('findings/'+priv2.id+'/duplicate',{of:priv2.id,reason:'Same workload'}),/cannot duplicate itself/);
assert.match(await fail('findings/'+priv2.id+'/duplicate',{of:f1b.find(f=>f.rule!=='container.privileged').id,reason:'Same workload'}),/same rule/);
assert.match(await fail('findings/'+priv2.id+'/duplicate',{of:priv1.id,reason:''}),/Invalid request fields/);
let r=await c.ok('findings/'+priv2.id+'/duplicate',{of:priv1.id,reason:'Fixture B is a replica of fixture A'});assert.equal(r.state,'DUPLICATE');
assert.match(await fail('findings/'+priv1.id+'/duplicate',{of:priv2.id,reason:'Reverse link'}),/another duplicate|others duplicate/);
await assess(a2);
assert.equal((await findingsOf(a2)).find(f=>f.id===priv2.id).state,'DUPLICATE','Reassessment keeps the link and adds no finding');
r=await c.ok('findings/'+priv2.id+'/duplicate',{of:null,reason:'Replica was rebuilt separately'});assert.equal(r.state,'PENDING_REVIEW');
await c.ok('findings/'+priv2.id+'/duplicate',{of:priv1.id,reason:'Confirmed replica after all'});
await c.ok('findings/'+priv1.id+'/review',{state:'CONFIRMED'});
const before=sql(`SELECT string_agg(state,',' ORDER BY id) FROM finding WHERE org='${org.id}'`);
assert.match(await fail('findings/review-bulk',{ids:[ro2.id,priv1.id],state:'CONFIRMED'}),/valid transition/);
assert.equal(sql(`SELECT string_agg(state,',' ORDER BY id) FROM finding WHERE org='${org.id}'`),before,'A rejected bulk review changes nothing');
r=await c.ok('findings/review-bulk',{ids:[ro2.id,f1b.find(f=>f.rule==='container.readOnlyRoot').id],state:'CONFIRMED'});assert.equal(r.reviewed,2);
assert.equal(sql(`SELECT count(*) FROM audit_event WHERE org='${org.id}' AND action='finding.confirmed'`),'3','Each bulk item is audited');
step('A repeated assessment reused both open findings and recorded a second observation for each; a duplicate link required the same rule, a reason and a canonical target, survived reassessment and could be unlinked; an invalid bulk review changed nothing and a valid one confirmed every selected finding with an audit event each.');

// --- F-055: chain of custody ---
const ws=await c.ok('workspace');const evidence=ws.evidence.find(e=>e.mission_id===m1.id);
const ev=await c.ok('evidence/'+evidence.id);await c.ok('evidence/'+evidence.id);
await peer.ok('evidence/'+evidence.id+'/hold',{reason:'Synthetic custody test'});
const key=new URL(ev.storage_ref).pathname.substring(1).replace(/^aegis-evidence\//,'');
const s3=op=>`const {S3Client,PutObjectCommand}=require('@aws-sdk/client-s3');
 const c=new S3Client({region:'us-east-1',endpoint:'http://object-storage:8333',forcePathStyle:true,credentials:{accessKeyId:'aegis-storage',secretAccessKey:process.env.OBJECT_PASSWORD}});
 c.send(new PutObjectCommand({Bucket:'aegis-evidence',Key:process.argv[2],Body:process.argv[3]})).catch(()=>process.exitCode=1)`;
compose(['exec','-T','api','node','-',key,'{"tampered":true}'],{input:s3()});
assert.equal((await c.request('evidence/'+evidence.id)).status,503);
compose(['exec','-T','api','node','-',key,ev.body],{input:s3()});
let doc=await c.ok('evidence/'+evidence.id+'/custody');
const kinds=doc.events.map(e=>e.event);
assert.equal(kinds[0],'COLLECTED');assert.equal(doc.evidence.sha256,ev.sha256);
assert.deepEqual([doc.summary.accesses,doc.summary.integrity_checks,doc.summary.integrity_failures],[3,3,1]);
assert.ok(kinds.includes('HOLD_PLACED')&&doc.events.find(e=>e.event==='HOLD_PLACED').actor===director.email,'Holds identify the member');
assert.ok(doc.events.filter(e=>e.event==='ACCESSED').every(e=>e.actor===creds.email),'Every access identifies the reader');
assert.match(doc.sha256,/^[0-9a-f]{64}$/);
const again=await c.ok('evidence/'+evidence.id+'/custody');
assert.equal(again.events.at(-1).event,'EXPORTED');assert.equal(again.events.at(-1).sha256,doc.sha256,'The next export records the previous export digest');
assert.throws(()=>sql(`UPDATE evidence_custody SET detail='x' WHERE evidence_id='${evidence.id}'`),/append-only/);
assert.throws(()=>sql(`DELETE FROM evidence_custody WHERE evidence_id='${evidence.id}'`),/append-only/);
step('The exported custody history listed collection, three attributed accesses, two verified and one failed integrity check after the stored object was altered, and the legal hold with its member; each export was digested and recorded in the next export; custody rows rejected update and delete even for the database owner.');

// --- F-073: framework assessment and exceptions ---
const catalogDoc={framework:'Synthetic Container Framework',version:'2026.1',controls:[{id:'SCF-1',title:'No privileged workloads'},{id:'SCF-2',title:'Workloads run as non-root'},{id:'SCF-3',title:'Image provenance is verified'}]};
const job=await c.ok('knowledge/ingest',{kind:'controls',source_url:'https://frameworks.example.test/scf-2026.1',license:'original',content:JSON.stringify(catalogDoc)});assert.equal(job.created,3);
const controls=await c.ok('knowledge/frameworks');const ctl=id=>controls.find(x=>x.control_id===id);
await c.ok('knowledge/controls/'+ctl('SCF-1').id+'/mappings',{rule:'container.privileged',mapped:true});
await c.ok('knowledge/controls/'+ctl('SCF-2').id+'/mappings',{rule:'container.runAsNonRoot',mapped:true});
const q='?framework='+encodeURIComponent(catalogDoc.framework)+'&version='+catalogDoc.version;
let res=await c.ok('assets/'+a1.id+'/compliance'+q);
const by=id=>res.controls.find(x=>x.control_id===id);
assert.deepEqual([by('SCF-1').result,by('SCF-2').result,by('SCF-3').result],['GAP','PASS','UNASSESSED']);
assert.match(by('SCF-3').reason,/No baseline rule/);assert.deepEqual(by('SCF-1').reviewers,[creds.email],'Reviewed results name the reviewer');
assert.ok(by('SCF-1').evidence_id&&by('SCF-3').evidence_id===null);
assert.deepEqual(res.totals,{PASS:1,GAP:1,EXCEPTED:0,PENDING_REVIEW:0,UNASSESSED:1});
const res2=await c.ok('assets/'+a2.id+'/compliance'+q);assert.equal(res2.controls.find(x=>x.control_id==='SCF-1').result,'PENDING_REVIEW','A duplicate is not a reviewed gap');
assert.match(await fail('assets/'+a1.id+'/compliance?framework=Unknown&version=1'),/No controls/);
const expires=new Date(Date.now()+30*86400000).toISOString();
const x=await c.ok('compliance/exceptions',{control_id:ctl('SCF-1').id,asset_id:a1.id,reason:'Privileged mode is required by the synthetic driver until migration.',expires_at:expires});
assert.match(await fail('compliance/exceptions',{control_id:ctl('SCF-1').id,asset_id:a1.id,reason:'A second request for the same control.',expires_at:expires}),/already open/);
assert.match(await fail('compliance/exceptions/'+x.id+'/decision',{decision:'APPROVED'}),/different member/);
assert.equal((await c.ok('assets/'+a1.id+'/compliance'+q)).controls.find(x=>x.control_id==='SCF-1').result,'GAP','A pending exception changes nothing');
await peer.ok('compliance/exceptions/'+x.id+'/decision',{decision:'APPROVED'});
res=await c.ok('assets/'+a1.id+'/compliance'+q);
assert.equal(by('SCF-1').result,'EXCEPTED');assert.equal(by('SCF-1').exception.approved_by,director.email);
step('Against an ingested framework version, a mapped gap was GAP with its reviewer and evidence, a mapped passing rule PASS, an unmapped control UNASSESSED and a duplicate PENDING_REVIEW; an exception needed a different member to approve before the gap became EXCEPTED.');

// --- F-076: framework compliance report reconciles with the selected version ---
assert.match(await fail('missions/'+m1b.id+'/reports',{kind:'technical',framework:{name:catalogDoc.framework,version:catalogDoc.version}}),/only to compliance/);
assert.match(await fail('missions/'+m1b.id+'/reports',{kind:'compliance',framework:{name:catalogDoc.framework,version:'9.9'}}),/No controls/);
const rep=await c.ok('missions/'+m1b.id+'/reports',{kind:'compliance',framework:{name:catalogDoc.framework,version:catalogDoc.version}});
const stored=JSON.parse(sql(`SELECT document::text FROM report WHERE id='${rep.id}'`)).framework;
const live=await c.ok('assets/'+a1.id+'/compliance'+q);
assert.deepEqual(stored.totals,live.totals);assert.equal(stored.catalog_sha256,live.catalog_sha256);
assert.deepEqual(stored.controls.map(x=>[x.control_id,x.result]),[['SCF-1','EXCEPTED'],['SCF-2','PASS'],['SCF-3','UNASSESSED']]);
assert.equal(stored.source_url,'https://frameworks.example.test/scf-2026.1');assert.match(stored.scope,/not a certification/);
const exported=await (await c.request('reports/'+rep.id+'/export/html')).text();
const csv=await (await c.request('reports/'+rep.id+'/export/csv')).text();assert.match(csv,/"SCF-1 No privileged workloads","true","EXCEPTED",.*"container.privileged"/);
assert.match(exported,/SCF-3 Image provenance is verified \| UNASSESSED \| No baseline rule/);assert.match(exported,new RegExp('exception approved by '+director.email.replace(/[.]/g,'\\.')));
const internal=await c.ok('missions/'+m1b.id+'/reports',{kind:'compliance'});
assert.match(JSON.parse(sql(`SELECT document::text FROM report WHERE id='${internal.id}'`)).framework.name,/AEGIS supplied configuration baseline/);
await peer.ok('compliance/exceptions/'+x.id+'/revoke',{});
assert.equal((await c.ok('assets/'+a1.id+'/compliance'+q)).controls.find(x=>x.control_id==='SCF-1').result,'GAP','A revoked exception no longer applies');
step('A compliance report for the selected framework version stored the same totals, control results and catalog digest as the live assessment, with source, license, scope, unassessed reasons and the approving member in the export; the internal baseline report was unchanged; a revoked exception stopped applying.');

// --- F-074: executive impact reconciles with reviewed findings ---
const plain=JSON.parse(sql(`SELECT document::text FROM report WHERE id='${(await c.ok('missions/'+m1b.id+'/reports',{kind:'executive'})).id}'`)).summary;
assert.match(plain.business_impact,/not been independently assessed/);
await c.ok('findings/'+priv1.id+'/context',{criticality:4,exposure:'external'});
const exec=JSON.parse(sql(`SELECT document::text FROM report WHERE id='${(await c.ok('missions/'+m1b.id+'/reports',{kind:'executive'})).id}'`));
const confirmed=Number(sql(`SELECT count(*) FROM finding f JOIN observation o ON o.id=f.observation_id JOIN evidence e ON e.id=o.evidence_id WHERE e.mission_id='${m1b.id}' AND f.state IN ('CONFIRMED','REMEDIATION_IN_PROGRESS')`));
assert.equal(exec.summary.confirmed_gaps,confirmed);assert.equal(exec.scope,a1.name);
assert.match(exec.summary.business_impact,/criticality is 4 of 5 and the asset is internet-facing/);
assert.match(exec.summary.business_impact,/no linked vulnerability provides a published score/);
step('An executive version reported confirmed gaps equal to the reviewed findings for its evidence and the assessed scope; business impact stayed unassessed until context was recorded and then stated the recorded criticality and exposure without inventing a score.');

// --- Tenant isolation ---
await c.ok('auth/switch',{org:home});
assert.equal((await c.request('evidence/'+evidence.id+'/custody')).status,404);
assert.equal((await c.request('assets/'+a1.id+'/compliance'+q)).status,404);
assert.equal((await c.ok('compliance/exceptions')).filter(e=>e.id===x.id).length,0);
assert.equal((await c.request('findings/'+priv2.id+'/duplicate',{of:null,reason:'Foreign'})).status,404);
assert.equal((await c.request('compliance/exceptions/'+x.id+'/revoke',{})).status,404);
await c.ok('auth/switch',{org:org.id});
step('Another organization could not read the custody history, assessment or exceptions, or change the duplicate link.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['COMPLIANCE-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('COMPLIANCE-001 PASS');
