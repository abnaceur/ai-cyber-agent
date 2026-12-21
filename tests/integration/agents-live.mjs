// AGENTS-LIVE. Never starts a login. Only the organization can complete the official account flows.
// --disconnect is opt-in and signs the selected accounts out after successful verification.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const base='https://localhost:'+(process.env.AEGIS_PORT??'8743')+'/api/v1/';
const headers={'Content-Type':'application/json','X-Aegis-Request':'1'};
const disconnect=process.argv.includes('--disconnect');
const selected=process.env.AGENT||'both';
const statusOnly=process.argv.includes('--status-only');
assert.ok(['codex','claude','both'].includes(selected),'Choose codex, claude or both');
assert.ok(process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','Server certificate validation is required');
assert.ok(!process.env.AEGIS_TEST_DIR&&!process.env.COMPOSE_PROJECT_NAME?.startsWith('aegis-check-'),'Use an installed account, never a test fixture');
const folder='docs/testing/results/';
const filename=folder+'agents-live.json';
const read=name=>existsSync(name)?JSON.parse(readFileSync(name,'utf8')):null;
function save(name,document){
 const tmp=name+'.'+randomUUID();
 writeFileSync(tmp,JSON.stringify(document,null,2)+'\n',{flag:'wx'});
 renameSync(tmp,name);
}
const secretShape=/sk-[A-Za-z0-9_-]{16,}|sk-ant-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|refresh_token|access_token|id_token|userCode|verificationUrl|authorization\s*:/i;
const accounts={codex:{endpoint:'codex-account',model:'default',features:['F-015','F-018','F-019']},claude:{endpoint:'claude-account',model:'sonnet',features:['F-016']}};
let cookie='',report,stage='operator login';
const activeAgents=[];
async function call(path,body){
 const r=await fetch(base+path,{method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(120000),
  headers:{...headers,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
 if(path==='auth/login'&&r.ok)cookie=r.headers.get('set-cookie').split(';')[0];
 const text=await r.text();
 if(/^(codex|claude)\//.test(path)||path.endsWith('/peer-review'))assert.ok(!secretShape.test(text),'Sensitive response');
 return {status:r.status,ok:r.ok,data:JSON.parse(text)};
}
async function ok(path,body){
 const r=await call(path,body);assert.ok(r.ok,'Unexpected status '+r.status);return r.data;
}
function persist(){
 const results=Object.values(report.accounts);
 report.status=results.some(r=>r.status==='FAIL')?'FAIL':
   results.every(r=>r.status==='PASS')?'PASS':
   results.every(r=>r.status?.startsWith('PASS'))?'PASS_SIGNED_IN':
   results.some(r=>r.status?.startsWith('PASS'))?'PARTIAL':'PENDING_SIGN_IN';
 save(filename,report);
}
async function verify(kind,mission,stamp){
 const a=accounts[kind],r=report.accounts[kind];
 const record=(name)=>{r.steps.push(name);console.log(kind+' · '+name)};
 stage=kind+' provider check';
 const existing=(await ok('providers')).find(p=>p.endpoint_key===a.endpoint&&p.enabled&&p.model===a.model);
 const provider=existing??await ok('providers',{name:(kind==='codex'?'Codex':'Claude')+' account '+stamp,endpoint:a.endpoint,model:a.model});
 assert.equal((await ok('providers/'+provider.id+'/health',{})).status,'READY');
 assert.equal((await call('providers/'+provider.id+'/credential',{value:'refusal-test-only'})).status,400);
 record('Account health ready. Credential attachment refused.');
 stage=kind+' reviewer registration';
 const agent=await ok('agents',{name:(kind==='codex'?'Codex':'Claude')+' reviewer '+stamp,role:'Evidence reviewer',provider_id:provider.id,data_policy:'cloud-permitted',capabilities:['evidence.review']});
 activeAgents.push(agent.id);
 stage=kind+' interpretation';
 const message=await ok('missions/'+mission.id+'/peer-review',{reviewer:agent.id});
 assert.ok(/^\[Cloud agent account\] AI interpretation/.test(message.body)&&message.evidence_id);
 const messages=await ok('missions/'+mission.id+'/messages');
 assert.ok(messages.some(m=>m.id===message.id&&m.evidence_id===message.evidence_id&&m.interpretation));
 stage=kind+' usage reconciliation';
 const rows=async()=>(await ok('providers/usage')).filter(u=>u.mission_id===mission.id&&u.agent_kind===kind);
 const usage=await rows();
 assert.equal(usage.length,1);const u=usage[0];assert.equal(u.outcome,'COMPLETED');
 assert.equal(u.location,'cloud');assert.equal(u.model,a.model);
 r.usage={id:u.id,outcome:u.outcome,input_tokens:u.input_tokens,output_tokens:u.output_tokens,cost_usd:u.cost_usd,duration_ms:u.duration_ms};
 r.mission=mission.id;r.message=message.id;r.evidence=message.evidence_id;
 record('One cited, schema-validated interpretation and one completed usage record.');
 stage=kind+' final account check';
 if(disconnect){
  assert.equal((await ok(kind+'/disconnect',{})).state,'DISCONNECTED');
  const state=(await ok(kind+'/status',{})).state;
  assert.ok(['DISCONNECTED','AUTHENTICATION_REQUIRED'].includes(state));
  const again=await call('missions/'+mission.id+'/peer-review',{reviewer:agent.id});
  assert.equal(again.status,503);
  assert.ok((await rows()).some(u=>u.outcome==='REFUSED'));
  record('Sign-out confirmed. Later interpretation refused.');
  r.status='PASS';r.final_state=state;
 }else{
  assert.equal((await ok(kind+'/status',{})).state,'AUTHENTICATED');
  record('Account remains authenticated. Live logout skipped.');
  r.status='PASS_SIGNED_IN';r.final_state='AUTHENTICATED';
 }
 persist();
}
async function main(){
 await ok('auth/login',read(process.env.AEGIS_TEST_CREDS??'.local/operator.json'));
 const organization=(await ok('auth/status')).user.org;
 if(process.env.ORG)assert.equal(organization,process.env.ORG);
 const previous=read(filename);
 report={checked_at:new Date().toISOString(),organization,accounts:{}};
 const ready=[];
 for(const [kind,a] of Object.entries(accounts)){
  if(selected!=='both'&&kind!==selected){
   if(previous?.organization===organization&&previous.accounts?.[kind])report.accounts[kind]=previous.accounts[kind];
   else report.accounts[kind]={status:'NOT_CHECKED'};
   continue;
  }
  stage=kind+' status';
  const s=await call(kind+'/status',{});
  const state=s.data?.state??'UNAVAILABLE';
  assert.match(state,/^[A-Z_]{1,40}$/);
  const r=report.accounts[kind]={state,version:s.data?.version??null,features:a.features,steps:[],checked_at:new Date().toISOString()};
  console.log(kind+' · '+state);
  if(state==='AUTHENTICATED'){
   ready.push(kind);
   if(kind==='codex'&&s.data.completedDeviceSignIn===true){
    const events=await ok('audit-logs');
    const start=events.find(e=>e.action==='codex.account.start'&&e.subject===organization);
    assert.ok((await ok('audit/verify')).verified);
    save(folder+'codex-device.json',{organization,checked_at:r.checked_at,version:r.version,source:'Official account/login/completed and account/read',
     device_started_at:start?.created_at,device_start_event:start?.id,audit_verified:true,completedDeviceSignIn:true,accountAuthenticated:true,accountType:'ChatGPT'});
   }
  }
 }
 if(statusOnly)return;
 if(!ready.length){persist();process.exitCode=2;return}
 stage='fixture authorization';
 const stamp=new Date().toISOString().slice(0,19).replace(/[-:T]/g,'')+'-'+randomUUID().slice(0,5);
 const body=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
 const asset=await ok('assets',{name:'Agent account check '+stamp,kind:'container',body,classification:'internal'});
 const grant=await ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Agent account live check '+stamp,expires:new Date(Date.now()+3600000).toISOString()});
 const auditor=await ok('agents',{name:'Agent check auditor '+stamp,role:'Configuration auditor'});
 activeAgents.push(auditor.id);
 const mission=await ok('missions',{title:'Agent account check '+stamp,objective:'Review the supplied laboratory snapshot.',engagement_id:grant.id,agent_id:auditor.id});
 stage='synthetic mission approval';
 assert.equal((await ok('missions/'+mission.id+'/approve',{})).approved,true);
 stage='synthetic mission completion';
 const end=Date.now()+120000;
 for(;;){
  const m=(await ok('missions')).find(x=>x.id===mission.id);
  if(m.state==='COMPLETED')break;
  assert.ok(!['FAILED','CANCELLED','EXPIRED'].includes(m.state)&&Date.now()<end);
  await delay(1000);
 }
 for(const kind of ready){
  try{await verify(kind,mission,stamp)}
  catch{
   const r=report.accounts[kind];r.status='FAIL';r.failed_at=stage;r.mission=mission.id;
   const usage=(await ok('providers/usage')).find(u=>u.mission_id===mission.id&&u.agent_kind===kind);
   if(usage)r.recorded_outcome=usage.outcome;
   persist();console.error('Verification failed at '+stage);process.exitCode=1;
  }
 }
 console.log('AGENTS-LIVE '+report.status);
}
try{await main()}catch{
 console.error('AGENTS-LIVE could not complete '+stage);
 if(report&&!statusOnly)save(filename,{...report,status:'FAIL',failed_at:stage});
 process.exitCode=1;
}finally{
 for(const id of activeAgents.reverse()){
  try{await ok('agents/'+id+'/lifecycle',{state:'RETIRED',reason:'Agent account live check finished'})}
  catch{console.error('Test agent retirement failed');process.exitCode=1}
 }
 if(cookie)await ok('auth/logout',{}).catch(()=>{console.error('Operator session cleanup failed');process.exitCode=1});
}
