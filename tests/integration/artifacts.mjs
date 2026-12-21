// ARTIFACT-001: fixed artifact adapters. Each supported artifact type is stored verbatim, reviewed only inside the
// isolated runtime, and produces the expected observations with a bounded, redacted derivation record.
// Malformed and active-content artifacts fail closed without evidence.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'ARTIFACT-001 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Artifact laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const org=await c.ok('organizations',{organization:'Artifacts '+suffix});await c.ok('auth/switch',{org:org.id});
const dir='laboratory/fixtures/artifacts/';
const expected=JSON.parse(readFileSync(dir+'expected.json','utf8'));
const agent=await c.ok('agents',{name:'Artifact reviewer',role:'Configuration auditor'});
// Customer-supplied artifacts are authorized by the customer's administrator, not the platform operator.
const owner={email:'artifact-owner-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};
await c.ok('users',{...owner,role:'CUSTOMER_ADMIN'});const customer=new Client();await customer.ok('auth/login',owner);
const types=(await c.ok('catalog/artifacts')).kinds;
assert.deepEqual(Object.keys(types).sort(),Object.keys(expected).sort());
const catalog=await c.ok('catalog');
const mission=async id=>(await c.ok('missions')).find(m=>m.id===id);
const settle=id=>until(async()=>{const m=await mission(id);return ['COMPLETED','FAILED'].includes(m.state)&&m},90000);
// F-037: the operator records ownership evidence; the customer administrator reviews it independently.
const own=async(asset,snapshot_id)=>{const o=await c.ok('assets/'+asset.id+'/ownership',{method:'document',subject:'Synthetic asset register',snapshot_id,
 document:'Synthetic laboratory ownership statement for '+asset.name+' revision '+snapshot_id});return customer.ok('ownership/'+o.id+'/review',{decision:'approve',valid_days:30,reason:'Synthetic register reviewed'})};
const authorize=async(asset,snapshot_id,kind)=>{
 await own(asset,snapshot_id);
 const grant=await customer.ok('engagements',{asset_id:asset.id,snapshot_id,reference:'Synthetic artifact authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString()});
 const m=await c.ok('missions',{title:'Artifact review · '+kind,objective:'Review the supplied synthetic artifact.',engagement_id:grant.id,agent_id:agent.id});
 await c.ok('missions/'+m.id+'/approve',{});return settle(m.id);
};
const review=async(kind,name,body)=>{
 const asset=await c.ok('assets',{name,kind,body});await own(asset,asset.snapshot_id);
 const grant=await customer.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic artifact authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString()});
 const m=await c.ok('missions',{title:'Artifact review · '+kind,objective:'Review the supplied synthetic artifact.',engagement_id:grant.id,agent_id:agent.id});
 await c.ok('missions/'+m.id+'/approve',{});return {asset,mission:await settle(m.id)};
};

// Every adapter, end to end, against fixtures whose expected failing controls were derived offline.
const derivations={},assets={};
for(const [kind,spec] of Object.entries(expected)){
 const raw=readFileSync(dir+spec.file,'utf8');const body=kind==='file'?raw.trim():raw;
 const {asset,mission:m}=await review(kind,kind==='certificate'?'legacy.example.test':'Synthetic '+kind,body);
 assert.equal(m.state,'COMPLETED',kind+' ended '+m.state+' '+m.error);
 const evidenceId=sql(`SELECT id FROM evidence WHERE mission_id='${m.id}'`);
 const e=await c.ok('evidence/'+evidenceId);
 assert.equal(e.source,'artifact.v1');assert.equal(e.integrity,true);assert.equal(e.body,body);
 assert.equal(e.observations.length,catalog[kind].length);assert.equal(e.observations.length,spec.fields);
 assert.deepEqual(e.observations.filter(o=>!o.passed).map(o=>o.field).sort(),spec.failing,kind);
 assert.ok(e.derivation&&typeof e.derivation==='object',kind+' lacks a derivation record');
 derivations[kind]=e.derivation;assets[kind]=asset;
 const findings=(await c.ok('findings')).filter(f=>f.asset_id===asset.id);assert.equal(findings.length,spec.failing.length,kind+' findings');
}
// The source excerpt keeps the location of the hard-coded credential but not its value.
const placeholder='lab-placeholder-0000-not-a-real-key';
assert.ok(derivations.source.locations.some(l=>l.rule==='noHardcodedSecrets'));
assert.ok(!JSON.stringify(derivations).includes(placeholder),'A derivation record retained a credential value');
// Dependency and file triage cite the versioned synthetic intelligence dataset.
assert.equal(derivations.sbom.matches[0].advisory,'SYN-2026-0101');assert.match(derivations.sbom.knowledge_digest,/^[0-9a-f]{64}$/);
assert.deepEqual(derivations.file.indicator_matches,['SYN-IOC-0001']);assert.equal(derivations.file.executed,false);
assert.equal(derivations.certificate.hostname,'legacy.example.test');
step(`All ${Object.keys(expected).length} artifact types were stored verbatim with verified digests, reviewed in the isolated runtime and produced exactly the expected failing controls, findings and a derivation record. Source excerpts omitted the credential value; dependency and file triage cited the synthetic intelligence dataset.`);

// A corrected revision of every artifact passes all controls and moves its findings to verification.
for(const [kind,spec] of Object.entries(expected)){
 const raw=readFileSync(dir+'corrected/'+spec.file,'utf8');const body=kind==='file'?raw.trim():raw;
 const revision=await c.ok('assets/'+assets[kind].id+'/snapshots',{body});
 const m=await authorize(assets[kind],revision.id,kind+' corrected');assert.equal(m.state,'COMPLETED',kind+' corrected ended '+m.state);
 const e=await c.ok('evidence/'+sql(`SELECT id FROM evidence WHERE mission_id='${m.id}'`));
 assert.deepEqual(e.observations.filter(o=>!o.passed).map(o=>o.field),[],kind+' corrected revision still fails');
 const states=(await c.ok('findings')).filter(f=>f.asset_id===assets[kind].id).map(f=>f.state);
 assert.equal(states.length,spec.failing.length);assert.ok(states.every(s=>s==='READY_FOR_VERIFICATION'),kind+' '+states);
}
step('A corrected revision of each artifact type passed every control, and each earlier finding moved to ready for verification.');

// Malformed input and active YAML content fail closed after bounded retries and leave no evidence.
const broken=await review('kubernetes','Malformed manifest','kind: Pod\nspec: [unbalanced');
const tagged=await review('kubernetes','Tagged manifest',"!!python/object/apply:os.system ['touch /tmp/aegis-artifact']");
for(const r of [broken,tagged]){assert.equal(r.mission.state,'FAILED');assert.equal(sql(`SELECT count(*) FROM evidence WHERE mission_id='${r.mission.id}'`),'0')}
assert.equal(compose(['exec','-T','agent-runtime','sh','-c','test -e /tmp/aegis-artifact && echo present || echo absent']),'absent');
const tooLarge=await c.request('assets',{name:'Oversized',kind:'source',body:'x'.repeat(24577)});assert.equal(tooLarge.status,400);
step('A malformed manifest and one carrying a Python YAML tag failed closed after bounded retries with no evidence, and the tag was not executed. Oversized artifacts were rejected at ingress.');

// The compliance baseline adds only the reviewed artifact group to the snapshot groups.
const source=(await c.ok('missions')).find(m=>m.title==='Artifact review · source');
const report=await c.ok('missions/'+source.id+'/reports',{kind:'compliance'});
const doc=await c.ok('reports/'+report.id+'/export/json');
const groups=new Set(doc.framework.controls.map(x=>x.rule.split('.')[0]));
assert.ok(groups.has('source')&&!groups.has('sbom')&&groups.has('container'));
assert.equal(doc.framework.controls.filter(x=>x.rule.startsWith('source.')&&x.result==='PENDING_REVIEW').length,expected.source.failing.length);
step('A compliance report for a source review covered the snapshot baseline and the source controls only.');

// F-037 ownership verification: evidence bound to the exact revision, independently reviewed, time-limited.
{
 const fail=async(client,path,body,status=400)=>{const r=await client.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};
 const source=readFileSync(dir+'corrected/'+expected.source.file,'utf8');
 const owned=await c.ok('assets',{name:'Ownership subject',kind:'source',body:source});
 const scope=(snapshot_id,days=1)=>({asset_id:owned.id,snapshot_id,reference:'Synthetic ownership authorization '+suffix,expires:new Date(Date.now()+days*86400000).toISOString()});
 assert.match(await fail(customer,'engagements',scope(owned.snapshot_id)),/Verify ownership/);
 // DNS evidence: the token is public and per request; approval needs a passing check, and checks need resolvers.
 const dnsReq=await c.ok('assets/'+owned.id+'/ownership',{method:'dns-txt',subject:'Owned.Example.test'});
 assert.equal(dnsReq.subject,'owned.example.test');assert.equal(dnsReq.challenge.name,'_aegis-ownership.owned.example.test');assert.match(dnsReq.challenge.value,/^aegis-ownership=[A-Za-z0-9_-]{32}$/);
 assert.match(await fail(c,'assets/'+owned.id+'/ownership',{method:'dns-txt',subject:'not a domain'}),/Invalid request/);
 assert.match(await fail(c,'ownership/'+dnsReq.id+'/check',{},503),/not configured/);
 assert.match(await fail(customer,'ownership/'+dnsReq.id+'/review',{decision:'approve',valid_days:30,reason:'Looks fine'}),/Check the DNS record/);
 await customer.ok('ownership/'+dnsReq.id+'/review',{decision:'reject',reason:'Record never published'});
 // Document evidence: the requester cannot approve it, and validity is capped.
 const docReq=await c.ok('assets/'+owned.id+'/ownership',{method:'document',subject:'Synthetic registrar statement',document:'Synthetic registrar statement naming the laboratory as owner.'});
 assert.match(await fail(c,'ownership/'+docReq.id+'/review',{decision:'approve',valid_days:30,reason:'Self review'}),/someone other than the requester/);
 assert.match(await fail(customer,'ownership/'+docReq.id+'/review',{decision:'approve',valid_days:366,reason:'Too long'}),/./);
 assert.equal(sql(`SELECT count(*) FROM ownership_verification WHERE id='${docReq.id}' AND status='PENDING'`),'1');
 const approved=await customer.ok('ownership/'+docReq.id+'/review',{decision:'approve',valid_days:7,reason:'Registrar statement matches the asset'});
 assert.equal(approved.current,true);assert.equal(approved.reviewed_by,owner.email);
 assert.match(await fail(customer,'engagements',scope(owned.snapshot_id,8)),/cannot outlast/);
 const g=await customer.ok('engagements',scope(owned.snapshot_id,6));
 // A new revision is not covered by the earlier revision's evidence.
 const revision=await c.ok('assets/'+owned.id+'/snapshots',{body:source+'\n# revision two\n'});
 assert.match(await fail(customer,'engagements',{...scope(revision.id),snapshot_id:revision.id}),/Verify ownership/);
 // Expiry: a mission requested inside the window cannot be approved once the verification has lapsed.
 const lapsed=await c.ok('missions',{title:'Ownership expiry',objective:'Review the supplied synthetic artifact.',engagement_id:g.id,agent_id:agent.id});
 sql(`UPDATE ownership_verification SET valid_from=now()-interval '8 days',valid_until=now()-interval '1 minute' WHERE id='${docReq.id}'`);
 assert.equal((await c.ok('missions/'+lapsed.id+'/approve',{})).approved,false);
 assert.equal((await mission(lapsed.id)).state,'AWAITING_APPROVAL');
 assert.equal(sql(`SELECT count(*) FROM evidence WHERE mission_id='${lapsed.id}'`),'0');
 assert.equal((await c.ok('assets/'+owned.id+'/ownership')).find(o=>o.id===docReq.id).current,false);
 // Revocation: a fresh verification makes the work eligible again; revoking it cancels the pending mission.
 const renewed=await c.ok('assets/'+owned.id+'/ownership',{method:'document',subject:'Renewed registrar statement',snapshot_id:owned.snapshot_id,document:'Renewed synthetic registrar statement naming the laboratory.'});
 await customer.ok('ownership/'+renewed.id+'/review',{decision:'approve',valid_days:30,reason:'Renewed statement matches'});
 const revoked=await customer.ok('ownership/'+renewed.id+'/revoke',{reason:'Asset transferred to another owner'});
 assert.equal(revoked.cancelled,1);assert.equal((await mission(lapsed.id)).state,'CANCELLED');
 // Tenant isolation: another organization neither lists nor reviews this evidence.
 await c.ok('auth/switch',{org:home});
 assert.equal((await c.request('assets/'+owned.id+'/ownership')).status,404);
 assert.notEqual((await c.request('ownership/'+renewed.id+'/revoke',{reason:'Cross-tenant attempt'})).status,200);
 await c.ok('auth/switch',{org:org.id});
 const actions=sql(`SELECT string_agg(DISTINCT action,',' ORDER BY action) FROM audit_event WHERE action LIKE 'ownership.%'`);
 assert.equal(actions,'ownership.approved,ownership.rejected,ownership.requested,ownership.revoked');
 step('Ownership evidence was bound to one revision. Grants without it, self-review, unchecked DNS approval, over-long validity and grants outlasting the evidence were refused; DNS checks reported missing resolvers; a lapsed verification blocked approval, revocation cancelled pending work, and another organization could not read or revoke it.');
}

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['ARTIFACT-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('ARTIFACT-001 PASS');
