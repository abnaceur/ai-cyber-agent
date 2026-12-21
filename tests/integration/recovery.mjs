// RECOVERY-001 (F-085): a complete installation is destroyed and rebuilt from one encrypted bundle.
// Runs only in a disposable acceptance project: it deletes every volume of that project.
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,rmSync,copyFileSync} from 'node:fs';
import {Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'RECOVERY-001 runs only in a disposable acceptance project');
const dir=process.env.AEGIS_TEST_DIR;
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const recovery=(args,env={})=>{const p=spawnSync('python3',['scripts/recovery.py',...args],{encoding:'utf8',env:{...process.env,...env}});return {status:p.status,out:p.stdout,err:p.stderr}};
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');

// The sign-in limiter is a fixed 60-second window; when this check follows the full suite it may be exhausted.
const login=async(client,account)=>{for(let n=0;;n++){const r=await client.request('auth/login',account);if(r.status!==429||n===2){assert.ok(r.ok,'auth/login '+r.status);return r.json()}await new Promise(x=>setTimeout(x,61000))}};
// 1. A working installation with evidence, an audit history, a second member and a stored provider credential.
let c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Recovery laboratory',token:process.env.BOOTSTRAP_TOKEN});
await login(c,creds);
const member={email:'recovery-'+randomBytes(3).toString('hex')+'@aegis.invalid',password:randomBytes(18).toString('hex')};
await c.ok('users',{...member,role:'SECURITY_ANALYST'});
const agent=await c.ok('agents',{name:'Recovery auditor',role:'Configuration auditor'});
const asset=await c.ok('assets',{name:'Recovery fixture',kind:'container',body:fixture});
const grant=await c.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic recovery authorization',expires:new Date(Date.now()+86400000).toISOString()});
const mission=await c.ok('missions',{title:'Recovery baseline',objective:'Review the supplied laboratory snapshot.',engagement_id:grant.id,agent_id:agent.id});
await c.ok('missions/'+mission.id+'/approve',{});
await until(async()=>(await c.ok('missions')).find(m=>m.id===mission.id).state==='COMPLETED',60000);
const evidenceId=(await c.ok('evidence')).find(e=>e.mission_id===mission.id).id;
const before=await c.ok('evidence/'+evidenceId);
const provider=await c.ok('providers',{name:'Recovered credential',endpoint:'local-ollama',model:'smollm2:135m'});
const secret=randomBytes(32).toString('hex');await c.ok('providers/'+provider.id+'/credential',{value:secret});
// An inventory-only tenant has no evidence objects to exercise the archive path.
// Seed two inert host scopes and verify the membership and exact revisions separately.
const home=(await c.ok('auth/status')).user.org;
const inventory=await c.ok('organizations',{organization:'Recovery workstation'});
await c.ok('auth/switch',{org:inventory.id});
await c.ok('assets',{name:'Example workstation · System',kind:'linux-system',
 body:JSON.stringify({fullAddressRandomization:false,restrictedKernelLog:true,protectedHardlinks:true,protectedSymlinks:true})});
await c.ok('assets',{name:'Example workstation · Network',kind:'linux-network',
 body:JSON.stringify({ignoreBroadcastEcho:true,synCookiesOnOverflowOnly:false,defaultAcceptRedirects:false,defaultAcceptSourceRoute:false})});
const originalAssets=(await c.ok('workspace')).assets;
assert.equal(originalAssets.length,2);
assert.ok(originalAssets.every(a=>a.classification==='restricted'&&!a.laboratory));
await c.ok('auth/switch',{org:home});
const audit=await c.ok('audit/verify');assert.equal(audit.verified,true);
step('A working installation held a completed assessment with archived evidence, a second member, a vault-stored provider credential and a verified audit chain.');

// 2. Bundle, then refusals that change nothing.
const bundle=dir+'/installation.aegis';
const made=recovery(['backup','--file',bundle]);assert.equal(made.status,0,made.err);
const report=JSON.parse(made.out);assert.equal(report.facts.evidence,Number(sql('SELECT count(*) FROM evidence')));assert.equal(report.facts.credentials,1);
for(const [field,table] of [['memberships','membership'],['assets','asset'],['snapshots','snapshot']]){
 assert.equal(report.facts[field],Number(sql('SELECT count(*) FROM '+table)));
}
assert.ok(!made.out.includes(secret)&&!made.err.includes(secret),'The credential never appears in command output');
assert.equal((readFileSync(bundle).subarray(0,15)).toString('latin1'),'AEGIS-INSTALL-1');assert.ok(!readFileSync(bundle).includes(Buffer.from(secret)));
const populated=recovery(['restore','--file',bundle]);assert.equal(populated.status,2);assert.match(populated.err,/already holds organizations/);
const tampered=dir+'/tampered.aegis';copyFileSync(bundle,tampered);const bytes=readFileSync(tampered);bytes[bytes.length-1]^=1;writeFileSync(tampered,bytes);
assert.match(recovery(['config','--file',tampered]).err,/failed authentication/);
writeFileSync(dir+'/other.key',randomBytes(32));assert.match(recovery(['config','--file',bundle],{AEGIS_BACKUP_KEY:dir+'/other.key'}).err,/failed authentication/);
const config=recovery(['config','--file',bundle]);assert.equal(config.status,0);
assert.ok(config.out.split('\n').includes('AUDIT_KEY='+process.env.AUDIT_KEY));assert.ok(!/root_token|unseal/i.test(config.out));
assert.equal((await c.ok('audit/verify')).verified,true);assert.equal(sql('SELECT count(*) FROM evidence'),String(report.facts.evidence),'Refused restores changed nothing');
step('The bundle was encrypted and never contained the credential in clear. A populated target, a modified bundle and a wrong key were refused before any change, and the configuration excluded vault unseal and root material.');

// 3. Disaster: every volume of the installation is destroyed, and the credential store's recovery material with it.
compose(['down','-v','--remove-orphans']);
rmSync(dir+'/bao-recovery.json',{force:true});writeFileSync(dir+'/bao-token','');
compose(['up','--no-build','-d']);
c=new Client();
await until(async()=>{try{return (await c.request('system/health')).ok}catch{return false}},180000);
const vault=spawnSync('python3',['scripts/vault.py'],{encoding:'utf8'});assert.equal(vault.status,0,vault.stderr);
assert.equal((await c.ok('auth/status')).configured,false,'The rebuilt installation starts empty');
step('All volumes were deleted; a fresh installation started empty with a newly initialized credential store.');

// 4. Interruption: a restore stopped after the database was replaced leaves an empty target that accepts a new attempt.
const interrupted=recovery(['restore','--file',bundle],{AEGIS_RECOVERY_INTERRUPT:'after-drop'});
assert.equal(interrupted.status,2);assert.match(interrupted.err,/interrupted/);
// Restarting the services re-applies the schema, so the target is again a fresh, empty installation.
assert.equal(sql('SELECT count(*) FROM organization'),'0');
step('A restore interrupted after the database was replaced left a fresh, empty installation and restarted the services.');

// 5. Recovery and verification.
const restored=recovery(['restore','--file',bundle]);
assert.equal(restored.status,0,restored.status===3?'Restore mismatch in '+JSON.parse(restored.out).mismatched.join(', '):restored.err);
const result=JSON.parse(restored.out);
assert.equal(result.verified,true);assert.deepEqual(result.mismatched,[]);assert.equal(result.unreadable_credentials,0);
assert.equal(result.clients_resumed,true);
assert.ok(result.evidence_objects.restored>=1&&result.evidence_objects.checked===report.facts.evidence,'Evidence objects were rebuilt from the database');
assert.deepEqual(result.facts.audit_heads,report.facts.audit_heads);
await until(async()=>{try{return (await c.request('system/health')).ok}catch{return false}},60000);
await login(c,creds);
const after=await c.ok('evidence/'+evidenceId);assert.equal(after.body,before.body);assert.equal(after.sha256,before.sha256);
const chain=await c.ok('audit/verify');assert.equal(chain.verified,true);assert.ok(chain.checked>=audit.checked);
assert.ok((await c.ok('providers')).some(p=>p.id===provider.id&&p.credential_ref));
assert.ok(!(await c.ok('workspace')).assets.some(a=>originalAssets.some(host=>host.id===a.id)));
await c.ok('auth/switch',{org:inventory.id});
const recoveredWorkspace=await c.ok('workspace');
const sorted=assets=>[...assets].sort((a,b)=>a.id.localeCompare(b.id));
assert.deepEqual(sorted(recoveredWorkspace.assets),sorted(originalAssets));
for(const list of ['engagements','missions','schedules','evidence'])assert.equal(recoveredWorkspace[list].length,0);
assert.equal((await c.ok('audit/verify')).verified,true);
step('The separate host workspace retained its membership, both restricted Linux snapshots and their exact digests without acquiring grants or assessments.');
const analyst=new Client();await login(analyst,member);
const stored=compose(['exec','-T','openbao','sh','-c','read -r BAO_TOKEN; export BAO_TOKEN; bao kv get -field=value aegis/providers/'+provider.org+'/'+provider.id],{input:JSON.parse(readFileSync(dir+'/bao-recovery.json','utf8')).root_token+'\n'});
assert.equal(stored,secret);
const again=recovery(['restore','--file',bundle]);assert.equal(again.status,2);assert.match(again.err,/already holds organizations/);
step('The bundle restored the database, rebuilt every evidence object and re-imported the provider credential into the new store. Both members signed in, evidence matched its digest, the audit chain verified with identical chain heads, and a second restore was refused.');

const file=dir+'/api-results.json';
const results=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['RECOVERY-001']={status:'PASS',note:notes.join(' ')};writeFileSync(file,JSON.stringify(results,null,2));
console.log('RECOVERY-001 PASS');
