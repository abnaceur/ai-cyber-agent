// Genuine device challenge and cancellation ONLY on an isolated installation. The operator's
// authenticated account is checked separately by agents-live.mjs and must never be logged out here.
import {strict as assert} from 'node:assert';
import {writeFileSync} from 'node:fs';
import {Client,creds,sleep} from './helpers.mjs';

assert.ok(process.env.AEGIS_TEST_DIR&&/^aegis-check-[a-z0-9]+$/.test(process.env.COMPOSE_PROJECT_NAME??''),'Requires disposable acceptance project');
const client=new Client(),report={checked_at:new Date().toISOString(),genuineChallengeReturned:false,accountAuthenticated:false};
try{
 for(let attempt=0;;attempt++){
  const res=await client.request('auth/login',creds);
  if(res.status===429&&attempt<2){await sleep(61000);continue}
  assert.ok(res.ok,'Disposable operator login failed');break;
 }
 const s=await client.ok('codex/status',{});
 report.installedVersion=s.version;report.state=s.state;
 assert.ok(s.state==='AUTHENTICATION_REQUIRED'&&s.version==='0.175.0','Expected signed-out pinned CLI');
 const challenge=await client.ok('codex/start',{});
 const url=new URL(challenge.verificationUrl);
 report.genuineChallengeReturned=!!challenge.userCode&&url.protocol==='https:'&&['auth.openai.com','openai.com','chatgpt.com'].includes(url.hostname);
 report.deviceState=challenge.state;
 assert.ok(report.genuineChallengeReturned&&challenge.state==='AUTHENTICATION_PENDING'&&Date.parse(challenge.expiresAt)>Date.now(),'Invalid challenge');
 const refresh=await client.ok('codex/status',{});
 assert.ok(refresh.state==='AUTHENTICATION_PENDING'&&refresh.expiresAt===challenge.expiresAt&&!refresh.userCode&&!refresh.verificationUrl,'Unexpected status');
 const same=await client.ok('codex/start',{});
 assert.ok(same.userCode===challenge.userCode&&same.expiresAt===challenge.expiresAt,'Duplicate sign-in started');
 const end=await client.ok('codex/disconnect',{});
 report.disconnected=end.state;
 const after=await client.ok('codex/status',{});
 assert.ok(end.state==='DISCONNECTED'&&after.state==='DISCONNECTED'&&!after.completedDeviceSignIn,'Device cancellation failed');
 report.status='PASS';
}finally{
 if(client.cookie)await client.ok('auth/logout',{}).catch(()=>{});
 report.status??='FAIL';
 writeFileSync('docs/testing/results/codex.json',JSON.stringify(report,null,2)+'\n');
 console.log('CODEX-CHALLENGE '+report.status);
}
