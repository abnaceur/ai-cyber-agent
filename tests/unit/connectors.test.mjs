// F-015/F-016: agent connectors with stand-in CLIs. Verifies the account-only credential boundary, refusal without
// sign-in, per-organization isolation, bounded invocation, usage reporting and cancellation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';

const token='t'.repeat(32);
const root=new URL('../..',import.meta.url).pathname;
async function start(kind,port){
 const home=mkdtempSync(tmpdir()+'/agents-');const tmp=mkdtempSync(tmpdir()+'/work-');
 const child=spawn(process.execPath,[root+'services/'+kind+'-connector/server.mjs'],{env:{PATH:process.env.PATH,CONNECTOR_TOKEN:token,AGENT_HOME:home,TMPDIR:tmp,PORT:String(port),HOST:'127.0.0.1',
  [kind==='claude'?'CLAUDE_BIN':'CODEX_BIN']:root+'tests/unit/stubs/'+kind,
  // Present in the parent: none may reach the CLI.
  ANTHROPIC_API_KEY:'sk-should-not-pass',ANTHROPIC_AUTH_TOKEN:'x',CLAUDE_CODE_OAUTH_TOKEN:'x',OPENAI_API_KEY:'sk-should-not-pass'},stdio:'ignore'});
 for(let i=0;i<50;i++){try{await fetch('http://127.0.0.1:'+port+'/');break}catch{await new Promise(r=>setTimeout(r,100))}}
 const call=(org,action,body,signal)=>fetch('http://127.0.0.1:'+port+'/'+org+'/'+action,{method:'POST',signal,headers:{authorization:'Bearer '+token},body:body&&JSON.stringify(body)});
 return {home,tmp,child,call,stop:()=>{child.kill();rmSync(home,{recursive:true,force:true});rmSync(tmp,{recursive:true,force:true})}};
}
const schema={type:'object',properties:{next_step:{type:'string',enum:['review_gaps','review_passes']}},required:['next_step'],additionalProperties:false};
const request={model:'sonnet',outcomes:[{control:'container.privileged',result:'gap'}]};
const calls=dir=>readFileSync(dir+'/calls.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l));
const forbidden=['ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','CLAUDE_CODE_OAUTH_TOKEN','OPENAI_API_KEY','CONNECTOR_TOKEN'];

test('Claude Code connector serves only an organization signed in with its own Claude account',async()=>{
 const c=await start('claude',18196);const a=randomUUID(),b=randomUUID();
 try{
  assert.equal((await fetch('http://127.0.0.1:18196/'+a+'/status',{method:'POST'})).status,403);
  assert.equal((await c.call('../etc','status')).status,403);
  assert.deepEqual(await (await c.call(a,'status')).json(),{state:'AUTHENTICATION_REQUIRED',version:'2.1.341',signInEnds:null});
  assert.deepEqual(await (await c.call(a,'review',request)).json(),{state:'AUTHENTICATION_REQUIRED',refused:true});
  assert.ok(!calls(c.home+'/'+a).some(x=>x.args[0]==='-p'),'No prompt is sent before sign-in');
  // Any credential other than a Claude account sign-in is refused, not used.
  writeFileSync(c.home+'/'+a+'/stub-auth','api_key');
  assert.equal((await (await c.call(a,'review',request)).json()).state,'UNSUPPORTED_CREDENTIAL');
  writeFileSync(c.home+'/'+a+'/stub-auth','claude.ai');
  assert.equal((await (await c.call(a,'status')).json()).signInEnds,'2099-01-03T00:00:00.000Z');
  const r=await (await c.call(a,'review',request)).json();
  assert.deepEqual(r.output,{next_step:'review_gaps'});
  assert.deepEqual({...r.usage,duration_ms:0},{input_tokens:120,output_tokens:9,cost_usd:0.0012,duration_ms:0});
  const p=calls(c.home+'/'+a).find(x=>x.args[0]==='-p');
  for(const flag of ['--restricted','--strict-mcp-config','--disable-slash-commands','--no-session-persistence','--no-chrome'])assert.ok(p.args.includes(flag),flag);
  assert.equal(p.args[p.args.indexOf('--tools')+1],'');assert.equal(p.args[p.args.indexOf('--max-turns')+1],'2');
  assert.deepEqual(JSON.parse(p.args[p.args.indexOf('--json-schema')+1]),schema);
  for(const v of forbidden)assert.ok(!p.env.includes(v),v+' reached the CLI');
  assert.ok(p.cwd.startsWith(c.tmp)&&!existsSync(p.cwd),'Review ran in a removed scratch directory');
  // Organizations are isolated: B has no sign-in although A does.
  assert.equal((await (await c.call(b,'status')).json()).state,'AUTHENTICATION_REQUIRED');
  // Bounded input: unknown model, oversized prompt and oversized schema are rejected before any call.
  assert.equal((await c.call(a,'review',{...request,model:'claude-x'})).status,400);
  assert.equal((await c.call(a,'review',{...request,prompt:'x'.repeat(9000)})).status,400);
  // Interruption: closing the request kills the CLI process.
  writeFileSync(c.home+'/'+a+'/stub-auth','slow');
  const abort=new AbortController();const pending=c.call(a,'review',request,abort.signal).catch(()=>null);
  for(let i=0;i<50&&!existsSync(c.home+'/'+a+'/pid');i++)await new Promise(r=>setTimeout(r,100));
  const pid=Number(readFileSync(c.home+'/'+a+'/pid','utf8'));abort.abort();await pending;
  await new Promise(r=>setTimeout(r,500));assert.throws(()=>process.kill(pid,0),'Cancelled review process was terminated');
  // Revocation: sign-out removes the account and later reviews are refused.
  writeFileSync(c.home+'/'+a+'/stub-auth','claude.ai');
  assert.equal((await (await c.call(a,'disconnect')).json()).state,'DISCONNECTED');
  assert.equal((await (await c.call(a,'review',request)).json()).refused,true);
 }finally{c.stop()}
});

test('Codex connector reviews through the organization ChatGPT sign-in with a read-only, ephemeral exec',async()=>{
 const c=await start('codex',18195);const a=randomUUID();
 try{
  assert.equal((await (await c.call(a,'review',{...request,model:'default'})).json()).refused,true);
  assert.ok(!calls(c.home+'/'+a).some(x=>x.args?.[0]==='exec'),'No prompt is sent before sign-in');
  writeFileSync(c.home+'/'+a+'/auth.json','{}');
  assert.equal((await (await c.call(a,'status')).json()).state,'AUTHENTICATED');
  const r=await (await c.call(a,'review',{...request,model:'default'})).json();
  assert.deepEqual(r.output,{next_step:'review_passes'});assert.equal(r.usage.input_tokens,80);assert.equal(r.usage.output_tokens,7);
  const e=calls(c.home+'/'+a).find(x=>x.args?.[0]==='exec');
  for(const flag of ['--ephemeral','--ignore-user-config','--ignore-rules','--skip-git-repo-check','--json'])assert.ok(e.args.includes(flag),flag);
  for(const tool of ['shell_tool','unified_exec','apps','plugins','hooks','browser_use','computer_use','image_generation','view_image','multi_agent'])assert.equal(e.args[e.args.indexOf(tool)-1],'--disable');
  assert.equal(e.args[e.args.indexOf('--sandbox')+1],'read-only');assert.ok(!e.args.includes('-m'),'Default model uses the account default');
  for(const v of forbidden)assert.ok(!e.env.includes(v),v+' reached the CLI');
  assert.match(calls(c.home+'/'+a).find(x=>x.stdin).stdin,/"control":"container.privileged"/);
  assert.equal((await c.call(a,'review',{...request,model:'bad model;'})).status,400);
  assert.equal((await (await c.call(a,'disconnect')).json()).state,'DISCONNECTED');
  assert.equal((await (await c.call(a,'review',{...request,model:'default'})).json()).refused,true);
 }finally{c.stop()}
});

test('Codex device state requires a matching completion and a ChatGPT account',async()=>{
 const c=await start('codex',18197),org=randomUUID(),dir=c.home+'/'+org;
 const call=async action=>(await c.call(org,action)).json();
 try{
  await call('status');writeFileSync(dir+'/auth.json','{"type":"apiKey"}');
  assert.equal((await call('status')).state,'UNSUPPORTED_CREDENTIAL');
  assert.equal((await (await c.call(org,'review',{...request,model:'default'})).json()).refused,true);
  await call('disconnect');
  const pending=await call('start');assert.equal(pending.state,'AUTHENTICATION_PENDING');
  assert.ok(Date.parse(pending.expiresAt)>Date.now());
  assert.deepEqual(await call('start'),pending);
  assert.equal((await call('status')).userCode,undefined);
  await call('disconnect');
  const log=calls(dir).map(x=>x.method);
  assert.ok(log.indexOf('account/login/cancel')>0&&log.indexOf('account/login/cancel')<log.lastIndexOf('account/logout'));
  assert.equal((await call('status')).state,'DISCONNECTED');
  await call('start');writeFileSync(dir+'/approve','');
  const state=await call('status');
  assert.deepEqual(state,{state:'AUTHENTICATED',version:'0.175.0',completedDeviceSignIn:true});
  assert.deepEqual(await call('start'),state);
  await call('disconnect');assert.equal((await call('status')).completedDeviceSignIn,undefined);
  writeFileSync(dir+'/invalid-url','');assert.equal((await c.call(org,'start')).status,503);
 }finally{c.stop()}
});

for(const kind of ['codex','claude'])test(kind+' validates both boundaries and interrupts only the disconnecting organization',async()=>{
 const c=await start(kind,kind==='codex'?18198:18199);
 const a=randomUUID(),b=randomUUID(),dir=c.home+'/'+a;
 const body={...request,model:kind==='codex'?'default':'sonnet'};
 const signIn=async org=>{
  await c.call(org,'status');
  if(kind==='codex')writeFileSync(c.home+'/'+org+'/auth.json','{}');
  else writeFileSync(c.home+'/'+org+'/stub-auth','claude.ai');
 };
 try{
  await signIn(a);await signIn(b);
  for(const change of [{prompt:'unexpected'},{schema:{}},{model:'unknown'},{outcomes:[]},{outcomes:[...request.outcomes,...request.outcomes]},
   {outcomes:[{control:'linux-system.restrictedKernelLog',result:'pass'}]},
   {outcomes:[{control:'linux-network.ignoreBroadcastEcho',result:'gap'}]},
   {outcomes:[{control:'untrusted.control',result:'pass'}]},{outcomes:[{...request.outcomes[0],body:'untrusted'}]}]){
   assert.equal((await c.call(a,'review',{...body,...change})).status,400);
  }
  assert.equal((await c.call(a,'status',{key:'forbidden'})).status,400);
  writeFileSync(dir+'/invalid-output','');
  assert.equal((await c.call(a,'review',body)).status,503);
  rmSync(dir+'/invalid-output');
  if(kind==='claude')writeFileSync(dir+'/stub-auth','slow');
  else writeFileSync(dir+'/slow','');
  rmSync(dir+'/pid',{force:true});
  const pending=c.call(a,'review',body);
  for(let i=0;i<100&&!existsSync(dir+'/pid');i++)await new Promise(r=>setTimeout(r,50));
  const pid=Number(readFileSync(dir+'/pid','utf8'));
  assert.equal((await c.call(a,'disconnect')).status,200);
  assert.equal((await pending).status,409);
  assert.throws(()=>process.kill(pid,0));
  assert.deepEqual(readdirSync(c.tmp),[]);
  assert.equal((await (await c.call(a,'review',body)).json()).refused,true);
  assert.equal((await (await c.call(b,'review',body)).json()).state,'COMPLETED');
  rmSync(dir+'/slow',{force:true});await signIn(a);
  assert.equal((await (await c.call(a,'review',body)).json()).state,'COMPLETED');
  writeFileSync(dir+'/logout-error','');
  assert.equal((await c.call(a,'disconnect')).status,503);
 }finally{c.stop()}
});
