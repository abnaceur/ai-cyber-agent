// VLLM-001: live vLLM server registered as a local, credential-free endpoint (F-014).
// Needs the optional vllm service (`COMPOSE_PROFILES=...,vllm-inference`) and PROVIDER_ENDPOINTS declaring it.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const base='https://localhost:'+(process.env.AEGIS_PORT??'8743')+'/api/v1/';
const endpoint=process.env.VLLM_ENDPOINT??'lab-vllm';
assert.match(base,/^https:\/\/localhost:\d{1,5}\/api\/v1\/$/);
assert.match(endpoint,/^[a-z0-9-]{1,40}$/);
assert.ok(process.env.NODE_EXTRA_CA_CERTS&&process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','Use the installation certificate');
assert.ok(process.argv.length===2||process.argv.length===3&&process.argv[2]==='--status-only','Unknown verification option');
const statusOnly=process.argv[2]==='--status-only';
const headers={'Content-Type':'application/json','X-Aegis-Request':'1'};
const login=await fetch(base+'auth/login',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(15000),body:readFileSync(process.env.AEGIS_TEST_CREDS??'.local/operator.json','utf8')});
assert.ok(login.ok,'Operator login failed');
const cookie=login.headers.get('set-cookie').split(';')[0];
async function call(path,body,method){
 const r=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(45000),method:method??(body===undefined?'GET':'POST'),headers:{...headers,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
const ok=async(path,body)=>{const r=await call(path,body);assert.ok(r.status<300,path+' '+r.status);return r.data};
const steps=[];const step=s=>{steps.push(s);console.log('· '+s)};
const compose=args=>{const r=spawnSync('docker',['compose',...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr)};
async function until(fn,ms){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,3000))}throw Error('Timed out')}

try{
const ep=(await ok('providers/endpoints')).find(e=>e.id===endpoint);
assert.ok(ep,'Endpoint '+endpoint+' is not declared');
assert.equal(ep.kind,'vllm');assert.equal(ep.location,'local');
await until(async()=>(await call('providers/endpoints/'+endpoint+'/models')).status===200,600000);
const models=await ok('providers/endpoints/'+endpoint+'/models');
const model=models[0];
assert.ok(model,'vLLM listed no models');
step('The local vLLM endpoint returned a model through /v1/models.');
if(statusOnly){
 const current=(await ok('providers')).filter(p=>p.enabled&&p.endpoint_key===endpoint&&models.includes(p.model));
 assert.ok(current.length>0,'No enabled provider matches a served local model');
 console.log('VLLM-STATUS PASS · '+current.length+' registered provider(s) matched');
}else{

const stamp=Date.now().toString(36);
const provider=await ok('providers',{name:'vLLM '+stamp,endpoint,model});
const t0=Date.now();const health=await ok('providers/'+provider.id+'/health',{});
assert.equal(health.status,'READY');
step('A live vLLM model returned schema-valid json_schema output in '+(Date.now()-t0)+' ms, so the provider is READY.');

const cred=await call('providers/'+provider.id+'/credential',{value:'not-a-real-secret'});
assert.equal(cred.status,400);
step('Attaching a credential to the vLLM provider was refused; it stays credential-free.');

const missing=await ok('providers',{name:'vLLM missing '+stamp,endpoint,model:'aegis-not-installed'});
assert.equal((await ok('providers/'+missing.id+'/health',{})).status,'DEGRADED');
step('A model the server does not serve failed closed as DEGRADED.');

compose(['stop','vllm']);
try{
assert.equal((await ok('providers/'+provider.id+'/health',{})).status,'DEGRADED');
step('With the vLLM server stopped, the health test reported DEGRADED instead of failing open.');
}finally{compose(['start','vllm'])}
await until(async()=>(await call('providers/'+provider.id+'/health',{})).data?.status==='READY',600000);
step('After the server restarted, the same provider recovered to READY without reconfiguration.');

const off=await ok('providers/'+provider.id+'/enabled',{enabled:false});
assert.equal(off.enabled,false);
await ok('providers/'+missing.id+'/enabled',{enabled:false});
for(const p of [provider,missing])assert.ok((await call('providers/'+p.id,undefined,'DELETE')).status<300);
assert.ok(!(await ok('providers')).some(p=>p.id===provider.id||p.id===missing.id));
step('The vLLM providers were disabled and removed through the same workflow as Ollama.');

const result={scenario:'VLLM-001',status:'PASS',endpoint,model,steps};
writeFileSync('docs/testing/results/vllm.json',JSON.stringify(result,null,2)+'\n');
console.log('VLLM-001 PASS');
}
}finally{
 const ended=await call('auth/logout',{});
 assert.ok(ended.status<300,'Temporary operator session cleanup failed');
}
