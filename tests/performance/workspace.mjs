import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const credentials=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS??'.local/operator.json'));
const base='https://localhost:'+(process.env.AEGIS_PORT??8743)+'/api/v1/';
const samples=[];
const start=performance.now();
async function session(){
 const signIn=await fetch(base+'auth/login',{method:'POST',headers:{'content-type':'application/json','x-aegis-request':'1'},body:JSON.stringify(credentials)});
 assert.ok(signIn.ok,'Sign-in failed');const cookie=signIn.headers.get('set-cookie').split(';')[0];
 try{
  for(let i=0;i<10;i++){
   const t=performance.now();const r=await fetch(base+'workspace',{headers:{cookie}});assert.equal(r.status,200);
   const body=await r.json();assert.equal(body.user.email,credentials.email);assert.ok(Array.isArray(body.missions));
   samples.push(Math.round(performance.now()-t));
  }
 }finally{
  await fetch(base+'auth/logout',{method:'POST',headers:{cookie,'x-aegis-request':'1'}});
 }
}
const results=await Promise.allSettled(Array.from({length:6},session));
samples.sort((a,b)=>a-b);
const failed=results.filter(r=>r.status==='rejected').length;
console.log(JSON.stringify({observed_at:new Date().toISOString(),concurrent_sessions:6,requests_per_session:10,verified_reads:samples.length,failed_sessions:failed,elapsed_ms:Math.round(performance.now()-start),workspace_latency_ms:{p50:samples[29],p95:samples[56],max:samples.at(-1)}},null,2));
if(failed)process.exitCode=1;
