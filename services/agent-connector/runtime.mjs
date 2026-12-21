// Both account connectors accept a single structured operation. The system prompt, output
// schema and allowed control names are part of the release, never supplied by a tenant.
import {createHash,timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const controls=new Set(JSON.parse(readFileSync(new URL('./controls.json',import.meta.url),'utf8')));
const choices=['review_gaps','review_passes'];
export const schema={type:'object',properties:{next_step:{type:'string',enum:choices}},required:['next_step'],additionalProperties:false};
export const instruction='Select review_gaps if a control has a gap, otherwise select review_passes. Return only the requested JSON.';
const digest=v=>createHash('sha256').update(v).digest();
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function parse(body,models){
 if(!exact(body,['model','outcomes'])||!models.includes(body.model)||!Array.isArray(body.outcomes)
   ||body.outcomes.length<1||body.outcomes.length>32)throw Error('Invalid review');
 const seen=new Set();
 const outcomes=body.outcomes.map(item=>{
  if(!exact(item,['control','result'])||!controls.has(item.control)||seen.has(item.control)||!['pass','gap'].includes(item.result))
   throw Error('Invalid control');
  seen.add(item.control);
  return {control:item.control,result:item.result};
 });
 return {model:body.model,prompt:JSON.stringify(outcomes)};
}
export function output(value){
 if(!exact(value,['next_step'])||!choices.includes(value.next_step))throw Error('Invalid recommendation');
 return {next_step:value.next_step};
}
export function usage(tokens,cost,started){
 const count=n=>Number.isInteger(n)&&n>=0&&n<=2147483647?n:null;
 return {input_tokens:count(tokens?.input_tokens),output_tokens:count(tokens?.output_tokens),
  cost_usd:Number.isFinite(cost)&&cost>=0&&cost<1000000?cost:null,duration_ms:Date.now()-started};
}

// Official CLIs can launch a native child. Stop the entire private process group, including
// descendants that still own stdout after the wrapper exits.
export function terminate(child){
 if(!child.pid)return;
 try{process.kill(-child.pid,'SIGKILL')}catch{child.kill('SIGKILL')}
}
export async function scratch(fn){
 const cwd=mkdtempSync(join(tmpdir(),'review-'));
 try{return await fn(cwd)}finally{rmSync(cwd,{recursive:true,force:true})}
}
export function run(bin,args,{env,cwd,signal,timeout=20000,input}){
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const child=spawn(bin,args,{cwd,env,detached:true,stdio:['pipe','pipe','ignore']});
  let bytes=0,failed=false;
  const chunks=[];
  const stop=()=>{failed=true;terminate(child)};
  const timer=setTimeout(stop,timeout);
  signal?.addEventListener('abort',stop,{once:true});
  child.stdout.on('data',data=>{bytes+=data.length;if(bytes>1048576)stop();else chunks.push(data)});
  child.on('error',()=>{failed=true});
  child.stdin.on('error',stop);
  child.on('close',code=>{
   clearTimeout(timer);signal?.removeEventListener('abort',stop);
   if(failed||signal?.aborted||code===null)return reject(Error('Agent interrupted'));
   resolve({code,out:Buffer.concat(chunks).toString('utf8')});
  });
  child.stdin.end(input);
 });
}

async function payload(req){
 const chunks=[];let length=0;
 for await(const d of req){
  length+=d.length;
  if(length>16384)throw Error('Input too large');
  chunks.push(d);
 }
 return length?JSON.parse(Buffer.concat(chunks).toString('utf8')):{};
}
export function serve({port,models,account,review,device=false}){
 const token=process.env.CONNECTOR_TOKEN;
 if(!token||token.length<32)throw Error('Missing connector authentication');
 const expected=digest('Bearer '+token);
 const active=new Map(),disconnecting=new Set();
 createServer(async(req,res)=>{
  const send=(code,data)=>{if(!res.destroyed){res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data))}};
  const match=/^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(status|start|disconnect|review)$/.exec(req.url??'');
  if(!match||req.method!=='POST'||(!device&&match[2]==='start')||!timingSafeEqual(digest(req.headers.authorization??''),expected))return send(403,{});
  const [,org,action]=match;
  const cancel=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)cancel.abort()});
  let body;
  try{
   body=await payload(req);
   if(action==='review')body=parse(body,models);
   else if(!exact(body,[]))throw Error('Unsupported fields');
  }catch{return send(400,{})}
  if(disconnecting.has(org))return send(409,{state:'DISCONNECTING'});
  try{
   if(action==='disconnect'){
    disconnecting.add(org);
    active.get(org)?.abort();
    try{return send(200,await account(org,action))}finally{disconnecting.delete(org)}
   }
   if(action!=='review')return send(200,await account(org,action,cancel.signal));
   if(active.has(org)||active.size>=4)return send(429,{state:'BUSY'});
   active.set(org,cancel);
   try{
    const state=await account(org,'status',cancel.signal);
    if(state.state!=='AUTHENTICATED')return send(200,{state:state.state,refused:true});
    cancel.signal.throwIfAborted();
    const result=await review(org,body,cancel.signal);
    cancel.signal.throwIfAborted();
    return send(200,result);
   }finally{active.delete(org)}
  }catch{
   if(cancel.signal.aborted)return send(409,{state:'CANCELLED'});
   send(503,{state:'DEGRADED'});
  }
 }).listen(Number(process.env.PORT??port),process.env.HOST??'0.0.0.0');
}
