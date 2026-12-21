// The real API, policy, database, runtime and account adapters. Only vendor CLI output
// is simulated. Test sign-outs cannot access installed accounts or an outbound network.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {base,Client,compose,creds,sleep,until} from './helpers.mjs';

const project=process.env.COMPOSE_PROJECT_NAME??'';
assert.match(project,/^aegis-check-[a-z0-9]+$/);
const folder=process.env.AEGIS_TEST_DIR;
assert.ok(folder&&project==='aegis-check-'+folder.split('-').at(-1).toLowerCase());
const file=folder+'/api-results.json',results=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
const record=results['ACCOUNT-REVIEW-001']={status:'FAIL',source:'Disposable connector fixtures. No live sign-in or sign-out.',steps:[]};
const step=s=>{record.steps.push(s);console.log('· '+s)};
const fixtures=['-f','docker-compose.yml','-f','tests/integration/account-fixtures.yml'];
const launch=['up','--force-recreate','--no-deps','--no-build','-d','codex-connector','claude-connector'];
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const admin=new Client();
const login=async c=>{
 for(let i=0;i<3;i++){
  const r=await c.request('auth/login',creds);
  if(r.ok)return;
  if(r.status!==429)throw Error('Login failed');
  await sleep(61000);
 }
 throw Error('Sign-in throttled');
};
const scenario=async()=>{
 await login(admin);
 const home=(await admin.ok('auth/status')).user.org;
 const {id:org}=await admin.ok('organizations',{organization:'Review lifecycle '+randomUUID()});
 await admin.ok('auth/switch',{org});
 const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
 const asset=await admin.ok('assets',{name:'Account review sample',kind:'container',classification:'internal',body:fixture});
 const grant=await admin.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic review',expires:new Date(Date.now()+3600000).toISOString()});
 const auditor=await admin.ok('agents',{name:'Fixture auditor',role:'Configuration reviewer'});
 const {id}=await admin.ok('missions',{title:'Review cancellation',objective:'Review a supplied laboratory fixture.',engagement_id:grant.id,agent_id:auditor.id});
 await admin.ok('missions/'+id+'/approve',{});
 await until(async()=> (await admin.ok('missions')).find(m=>m.id===id)?.state==='COMPLETED');
 const review='missions/'+id+'/peer-review';
 const messages=async()=> (await admin.ok('missions/'+id+'/messages')).filter(m=>m.interpretation);
 const actors={};
 for(const [kind,model] of [['codex','default'],['claude','sonnet']]){
  const service=kind+'-connector';
  const flag=(name,action='set',value='')=>compose([...fixtures,'exec','-T',service,'node','-e',`
   const fs=require('node:fs');
   if(process.env.AGENT_HOME!=='/tmp/accounts'||!process.env.${kind.toUpperCase()}_BIN?.startsWith('/fixtures/'))process.exit(2);
   const [org,name,action,value]=process.argv.slice(1),p='/tmp/accounts/'+org+'/'+name;
   if(action==='clear')fs.rmSync(p,{force:true});else if(action==='exists')console.log(fs.existsSync(p));else fs.writeFileSync(p,value);
  `,'--',org,name,action,value]);
  assert.equal((await admin.request(kind+'/status',{token:'forbidden'})).status,400);
  assert.equal((await admin.ok(kind+'/status',{})).state,'AUTHENTICATION_REQUIRED');
  assert.equal((await admin.request('providers',{name:'Invalid',endpoint:kind+'-account',model:'arbitrary'})).status,400);
  const provider=await admin.ok('providers',{name:kind+' fixture',endpoint:kind+'-account',model});
  const agent=await admin.ok('agents',{name:kind+' reviewer',role:'Independent reviewer',provider_id:provider.id,data_policy:'cloud-permitted',capabilities:['evidence.review']});
  const body={reviewer:agent.id};
  const run=()=>admin.request(review,body);
  const usage=async()=> (await admin.ok('providers/usage')).filter(r=>r.mission_id===id&&r.agent_kind===kind);
  const ready=async()=>{
   if(kind==='codex'){
    const challenge=await admin.ok('codex/start',{});
    assert.ok(challenge.state==='AUTHENTICATION_PENDING'&&challenge.userCode==='DEMO-CODE');
    flag('approve');
   }else flag('stub-auth','set','claude.ai');
   const state=await admin.ok(kind+'/status',{});
   assert.equal(state.state,'AUTHENTICATED');
   if(kind==='codex')assert.equal(state.completedDeviceSignIn,true);
   assert.equal((await admin.ok('providers/'+provider.id+'/health',{})).status,'READY');
  };
  const pause=()=>{flag('pid','clear');if(kind==='claude')flag('stub-auth','set','slow');else flag('slow')};
  const resume=()=>kind==='claude'?flag('stub-auth','set','claude.ai'):flag('slow','clear');
  const running=()=>until(()=>flag('pid','exists')==='true');
  actors[kind]={pause,resume,run,body,running,usage,provider,flag};
  const before=(await messages()).length;
  assert.equal((await run()).status,503);
  await ready();
  await admin.ok('auth/switch',{org:home});
  assert.equal((await admin.ok(kind+'/status',{})).state,'AUTHENTICATION_REQUIRED');
  assert.ok(!(await admin.ok('providers/usage')).some(r=>r.mission_id===id));
  await admin.ok('auth/switch',{org});
  const msg=await admin.ok(review,body);
  assert.ok(msg.evidence_id&&/^\[Cloud agent account\]/.test(msg.body));
  assert.equal((await messages()).length,before+1);
  flag('invalid-output');
  assert.equal((await run()).status,503);flag('invalid-output','clear');
  pause();
  const pending=run();await running();
  assert.equal((await admin.ok(kind+'/disconnect',{})).state,'DISCONNECTED');
  assert.equal((await pending).status,503);
  assert.equal((await admin.ok('providers')).find(p=>p.id===provider.id).status,'DEGRADED');
  assert.equal((await run()).status,503);
  assert.equal((await messages()).length,before+1);
  assert.deepEqual((await usage()).map(r=>r.outcome).reverse(),['REFUSED','COMPLETED','FAILED','CANCELLED','REFUSED']);
  if(kind==='codex')resume();
  await ready();
  assert.equal((await run()).status,201);
  step(kind+' isolated the account, refused unsigned and malformed reviews, cancelled on sign-out, cleared readiness and recovered after a new sign-in.');
  const published=(await messages()).length;
  flag('pid','clear');flag('held');
  const expired=run();
  try{
   await running();
   // Only the isolated fixture container has a writable /tmp/accounts directory.
   if(kind==='codex')flag('auth.json','clear');
   else flag('stub-auth','set','expired');
  }finally{flag('held','clear')}
  assert.equal((await expired).status,503);
  assert.equal((await messages()).length,published);
  const last=(await usage())[0];
  assert.equal(last.outcome,'CANCELLED');
  assert.equal(last.input_tokens,kind==='codex'?80:120);
  assert.equal((await admin.ok('providers')).find(p=>p.id===provider.id).status,'DEGRADED');
  await ready();
  step(kind+' rejected a valid result after the CLI session expired independently, retained usage and restored readiness after sign-in.');
 }
 const {pause,resume,run,body,running,usage,provider,flag}=actors.codex;
 const count=(await messages()).length;
 pause();
 const controller=new AbortController();
 const closed=fetch(base+'/api/v1/'+review,{method:'POST',headers:{cookie:admin.cookie,'x-aegis-request':'1','Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal}).catch(()=>null);
 await running();controller.abort();await closed;
 await until(async()=> (await usage())[0].outcome==='CANCELLED');
 assert.equal((await messages()).length,count);
 step('Closing the client request cancelled the bounded process without publishing a message.');
 pause();const disabled=run();await running();
 await admin.ok('providers/'+provider.id+'/enabled',{enabled:false});
 await admin.ok('providers/'+provider.id+'/enabled',{enabled:true});
 assert.equal((await disabled).status,503);
 assert.equal((await messages()).length,count);
 step('Disabling and immediately re-enabling the provider did not allow stale publication.');
 const operator=new Client();
 await login(operator);await operator.ok('auth/switch',{org});
 const before=(await usage()).length;
 resume();flag('pid','clear');flag('held');
 const revoked=operator.request(review,body);
 try{
  await running();
  await operator.ok('auth/logout',{});
 }finally{flag('held','clear')}
 assert.ok([400,401,403].includes((await revoked).status));
 const after=await usage();
 assert.equal(after.length,before+1);
 assert.equal(after[0].outcome,'CANCELLED');
 assert.equal(after[0].input_tokens,80);assert.equal(after[0].output_tokens,7);
 assert.equal((await messages()).length,count);
 step('A valid fixture result after operator logout kept measured usage and published no message.');
 pause();const interrupted=run().catch(()=>null);await running();
 const request=sql("SELECT id FROM review_request WHERE org='"+org+"'");
 assert.match(request,/^[a-f0-9-]{36}$/);
 compose(['kill','-s','SIGKILL','api']);await interrupted;
 sql("UPDATE review_request SET created_at=now()-interval '3 minutes' WHERE id='"+request+"'");
 compose(['start','api']);
 await until(async()=>{try{return (await usage()).some(r=>r.id===request&&r.outcome==='CANCELLED')}catch{return false}},60000);
 assert.equal(sql("SELECT count(*) FROM agent_usage WHERE id='"+request+"'"),'1');
 assert.equal(sql("SELECT count(*) FROM review_request WHERE org='"+org+"'"),'0');
 assert.equal((await messages()).length,count);
 resume();assert.equal((await run()).status,201);
 assert.equal((await messages()).length,count+1);
 step('Process loss left exactly one cancellation after timeout. No inference was replayed. A fresh authorized request succeeded.');
 record.status='PASS';
};
try{
 compose([...fixtures,...launch]);
 await scenario();
}finally{
 writeFileSync(file,JSON.stringify(results,null,2)+'\n');
 compose(launch);
}
console.log('ACCOUNT-REVIEW-001 PASS');
