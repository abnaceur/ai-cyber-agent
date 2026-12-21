import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {existsSync,lstatSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {instruction,output,run,schema,scratch,serve,terminate,usage} from '../agent-connector/runtime.mjs';

const version='0.175.0';
const bin=process.env.CODEX_BIN??'/srv/node_modules/.bin/codex';
if(execFileSync(bin,['--version'],{encoding:'utf8',env:{PATH:process.env.PATH,HOME:'/tmp'},stdio:['ignore','pipe','ignore']}).trim()!=='codex-cli '+version)
 throw Error('Unsupported Codex CLI version');
const sessions=new Map();
function environment(org){
 const home=join(process.env.AGENT_HOME??'/var/lib/aegis-agents',org);
 mkdirSync(home,{recursive:true,mode:0o700});
 return {PATH:process.env.PATH,HOME:home,CODEX_HOME:home};
}

class AccountSession {
 constructor(org){
  this.org=org;
  const env=environment(org);
  this.receipt=join(env.CODEX_HOME,'aegis-device-completed');
  this.state='AUTHENTICATION_REQUIRED';
  this.calls=new Map();this.index=0;this.queue=Promise.resolve();this.waiting=0;
  this.child=spawn(bin,['app-server'],{cwd:env.HOME,env,detached:true,stdio:['pipe','pipe','ignore']});
  this.child.on('error',()=>this.close());
  this.child.stdin.on('error',()=>this.close());
  this.child.on('exit',()=>this.close());
  createInterface({input:this.child.stdout}).on('line',line=>this.receive(line));
  this.ready=this.call('initialize',{clientInfo:{name:'aegis_node',version:'0.1.0'},capabilities:{experimentalApi:false}})
   .then(()=>this.send({method:'initialized'}));
 }
 close(){
  if(this.closed)return;
  this.closed=true;clearTimeout(this.idle);clearTimeout(this.expiry);
  if(sessions.get(this.org)===this)sessions.delete(this.org);
  for(const c of this.calls.values()){clearTimeout(c.timer);c.reject(Error('Disconnected'))}
  this.calls.clear();this.challenge=undefined;
  terminate(this.child);
 }
 send(data){if(!this.closed)this.child.stdin.write(JSON.stringify(data)+'\n')}
 receive(line){
  let msg;try{msg=JSON.parse(line)}catch{return}
  if(!msg||typeof msg!=='object'||this.closed)return;
  if(msg.method){
   // Server requests and replies can have the same id. Never treat a tool request as a reply.
   if(msg.id!==undefined)return this.send({id:msg.id,error:{code:-32601,message:'Unsupported request'}});
   if(msg.method==='account/login/completed'&&this.challenge&&msg.params?.loginId===this.loginId){
    this.completed=msg.params.success===true&&Date.now()<this.until;
    this.clearChallenge();
    this.state=this.completed?'AUTHENTICATION_REQUIRED':'AUTHENTICATION_FAILED';
    if(this.completed)void this.operate('status').catch(()=>{});
    else this.retire();
   }
   return;
  }
  const pending=this.calls.get(msg.id);
  if(!pending)return;
  this.calls.delete(msg.id);clearTimeout(pending.timer);
  if(msg.error||!msg.result||typeof msg.result!=='object')pending.reject(Error('Codex rejected operation'));
  else pending.resolve(msg.result);
 }
 call(method,params){
  if(this.closed)return Promise.reject(Error('Disconnected'));
  const id=++this.index;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>this.close(),20000);
   this.calls.set(id,{resolve,reject,timer});this.send({id,method,params});
  });
 }
 retire(){
  clearTimeout(this.idle);
  if(!this.waiting&&!this.challenge&&!this.closed)this.idle=setTimeout(()=>this.close(),60000);
 }
 operate(action){
  this.waiting++;clearTimeout(this.idle);
  const result=this.queue.then(()=>this.handle(action));
  this.queue=result.catch(()=>{});
  return result.finally(()=>{this.waiting--;this.retire()});
 }
 clearChallenge(){
  clearTimeout(this.expiry);this.challenge=undefined;this.loginId=undefined;
 }
 async cancel(){
  const loginId=this.loginId;
  this.clearChallenge();this.completed=false;
  if(loginId)await this.call('account/login/cancel',{loginId});
 }
 async read(){
  const {account}=await this.call('account/read',{refreshToken:false});
  if(account?.type==='chatgpt'){
   this.clearChallenge();this.state='AUTHENTICATED';
   // Only an observed success for this connector's pending challenge can create the marker.
   // Never copy the account record, login id, URL or code into it.
   if(this.completed){writeFileSync(this.receipt,'verified\n',{mode:0o600});this.completed=false}
  }else{
   rmSync(this.receipt,{force:true});
   if(account){this.state='UNSUPPORTED_CREDENTIAL';this.completed=false}
   else if(['AUTHENTICATED','UNSUPPORTED_CREDENTIAL'].includes(this.state))this.state='AUTHENTICATION_REQUIRED';
  }
  return {state:this.state,version,...(this.challenge?{expiresAt:this.challenge.expiresAt}:{}),
   ...(this.state==='AUTHENTICATED'&&existsSync(this.receipt)?{completedDeviceSignIn:true}:{})};
 }
 async handle(action){
  await this.ready;
  if(action==='disconnect'){
   await this.cancel();
   await this.call('account/logout',{});
   if((await this.call('account/read',{refreshToken:false})).account)throw Error('Logout not confirmed');
   rmSync(this.receipt,{force:true});
   this.state='DISCONNECTED';return {state:this.state,version};
  }
  if(this.challenge&&Date.now()>=this.until){
   await this.cancel();this.state='AUTHENTICATION_EXPIRED';
  }
  const status=await this.read();
  if(action!=='start'||['AUTHENTICATED','UNSUPPORTED_CREDENTIAL'].includes(this.state))return status;
  if(this.challenge)return this.challenge;
  const r=await this.call('account/login/start',{type:'chatgptDeviceCode'});
  const url=new URL(r.verificationUrl);
  if(url.protocol!=='https:'||!['auth.openai.com','openai.com','chatgpt.com'].includes(url.hostname)||
     url.username||url.password||url.port||url.search||url.hash||!/^\/[a-zA-Z0-9/_-]{1,100}$/.test(url.pathname)||
     typeof r.userCode!=='string'||!/^[A-Z0-9-]{4,32}$/i.test(r.userCode)||r.type!=='chatgptDeviceCode'||
     typeof r.loginId!=='string'||!r.loginId)throw Error('Invalid challenge');
  this.completed=false;this.loginId=r.loginId;this.until=Date.now()+900000;this.state='AUTHENTICATION_PENDING';
  this.challenge={state:this.state,version,verificationUrl:url.href,userCode:r.userCode,expiresAt:new Date(this.until).toISOString()};
  this.expiry=setTimeout(()=>void this.operate('status').catch(()=>this.close()),900000);
  return this.challenge;
 }
}

async function account(org,action,signal){
 signal?.throwIfAborted();
 let session=sessions.get(org);
 if(!session){
  if(sessions.size>=8){
   const available=[...sessions.values()].find(s=>!s.waiting&&!s.challenge);
   if(!available)throw Error('Capacity');
   available.close();
  }
  session=new AccountSession(org);sessions.set(org,session);
 }
 return session.operate(action);
}
function review(org,{prompt},signal){
 return scratch(async cwd=>{
  const started=Date.now(),spec=join(cwd,'schema.json'),last=join(cwd,'last.json');
  writeFileSync(spec,JSON.stringify(schema),{mode:0o600});
  const disabled=['shell_tool','unified_exec','apps','plugins','hooks','browser_use','computer_use','image_generation','view_image','multi_agent'];
  const args=['exec','--sandbox','read-only','--ephemeral','--skip-git-repo-check','--ignore-user-config','--ignore-rules',
   ...disabled.flatMap(name=>['--disable',name]),'-c','web_search="disabled"','--json','--output-schema',spec,'-o',last,'-C',cwd,'-'];
  const {code,out}=await run(bin,args,{env:environment(org),cwd,signal,input:instruction+'\n\n'+prompt,timeout:90000});
  if(code!==0)throw Error('Review failed');
  const file=lstatSync(last);
  if(!file.isFile()||file.size>1024)throw Error('Invalid recommendation');
  const events=out.trim().split('\n').map(line=>JSON.parse(line));
  if(events.some(e=>e.type==='turn.failed'||(e.item&&!['agent_message','reasoning','plan'].includes(e.item.type))))throw Error('Unexpected operation');
  const completion=events.findLast(e=>e.type==='turn.completed');
  if(!completion)throw Error('Missing completion');
  return {state:'COMPLETED',output:output(JSON.parse(readFileSync(last,'utf8'))),usage:usage(completion.usage,null,started)};
 });
}
serve({port:8095,models:['default'],account,review,device:true});
