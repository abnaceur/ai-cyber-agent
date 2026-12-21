import {Permit,Public} from './authorization';
import {Controller,Get,Post,Req,Res} from '@nestjs/common';
import type {NextFunction,Request,Response} from 'express';
import {cacheReady} from './cache';
import {storageReady} from './storage';
import {renewServiceToken,secretStatus} from './secrets';
import {audit,authTx,db,equal} from './store';

type Dependency='database'|'cache'|'storage'|'policy'|'runtime';
const dependencies:Record<Dependency,()=>Promise<unknown>>={
 database:()=>db.query('SELECT 1'),cache:()=>cacheReady(),storage:()=>storageReady(),
 policy:()=>probe(new URL(process.env.POLICY_URL!).origin+'/health'),runtime:()=>probe(process.env.RUNTIME_URL+'/ready')
};
async function probe(url:string){const r=await fetch(url,{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('Not ready')}
export async function readiness(){
 const names=Object.keys(dependencies) as Dependency[];
 const results=await Promise.allSettled(names.map(name=>dependencies[name]()));
 const status=Object.fromEntries(names.map((name,i)=>[name,results[i].status==='fulfilled'?'ready':'unavailable'])) as Record<Dependency,'ready'|'unavailable'>;
 return {ready:Object.values(status).every(s=>s==='ready'),status};
}

// Request and transition counters exported in Prometheus text format.
const requests=new Map<string,number>();const transitions=new Map<string,number>();
let lastStatus:Record<string,string>={};let lastSample=0;
export function countRequests(req:Request,res:Response,next:NextFunction){
 res.on('finish',()=>{const key=req.method+' '+Math.floor(res.statusCode/100)+'xx';requests.set(key,(requests.get(key)??0)+1)});next();
}
// Samples readiness and records each dependency transition, so degraded periods are observable afterwards.
export async function sampleHealth(){
 const {status}=await readiness();lastSample=Date.now();
 for(const [name,state] of Object.entries(status)){
  if(lastStatus[name]===state)continue;
  const previous=lastStatus[name];lastStatus[name]=state;
  if(previous===undefined&&state==='ready')continue;
  transitions.set(name,(transitions.get(name)??0)+1);
  await db.query('INSERT INTO health_event(dependency,status,previous) VALUES($1,$2,$3)',[name,state,previous??'unknown']).catch(()=>console.error('Health transition could not be recorded',name,state));
 }
}
export async function monitorHealth(signal:AbortSignal){
 while(!signal.aborted){await sampleHealth().catch(()=>console.error('Health sample failed'));await new Promise(r=>setTimeout(r,10000))}
}
const label=(v:string)=>v.replace(/[\\"\n]/g,'');
async function metrics(){
 const lines:string[]=[];const add=(help:string,type:string,name:string,samples:[Record<string,string>,number][])=>{
  lines.push(`# HELP ${name} ${help}`,`# TYPE ${name} ${type}`);
  for(const [labels,value] of samples)lines.push(name+(Object.keys(labels).length?'{'+Object.entries(labels).map(([k,v])=>`${k}="${label(v)}"`).join(',')+'}':'')+' '+value);
 };
 const {status}=await readiness();
 add('Dependency readiness (1 ready, 0 unavailable)','gauge','aegis_dependency_up',Object.entries(status).map(([d,s])=>[{dependency:d},s==='ready'?1:0]));
 add('Recorded dependency state transitions since start','counter','aegis_dependency_transitions_total',Object.keys(status).map(d=>[{dependency:d},transitions.get(d)??0]));
 add('HTTP responses by method and class','counter','aegis_http_responses_total',[...requests].map(([k,v])=>{const [method,code]=k.split(' ');return [{method,code},v]}));
 // Installation-wide operational counts. These aggregates carry no tenant identifiers.
 const missions=(await db.query("SELECT state,n::int n FROM aegis_mission_states()")).rows;
 add('Missions by state across the installation','gauge','aegis_missions',missions.map(r=>[{state:r.state},r.n]));
 add('Seconds since the last readiness sample','gauge','aegis_health_sample_age_seconds',[[{},lastSample?Math.round((Date.now()-lastSample)/1000):-1]]);
 add('Resident memory of the control plane in bytes','gauge','aegis_process_resident_memory_bytes',[[{},process.memoryUsage().rss]]);
 add('Control plane uptime in seconds','gauge','aegis_process_uptime_seconds',[[{},Math.round(process.uptime())]]);
 return lines.join('\n')+'\n';
}

@Controller()
export class Health{
 @Public() @Get('system/health') async health(@Res() res:Response){
  const {ready,status}=await readiness();
  res.status(ready?200:503).json({status:ready?'ready':'degraded',...status});
 }
 @Public() @Get('system/metrics') async metrics(@Req() req:Request,@Res() res:Response){
  // Scrapers present a dedicated bearer token. The route is disabled when no token is configured.
  const token=process.env.METRICS_TOKEN??'';const offered=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization??'')?.[1]??'';
  if(!token||!offered||!equal(offered,token))return res.status(401).json({message:'Metrics token required'});
  res.type('text/plain; version=0.0.4').send(await metrics());
 }
 @Permit('policy.manage') @Get('system/health/history') async history(@Req() req:Request){
  return authTx(req,'policy.manage',async()=>({current:(await readiness()).status,
   events:(await db.query('SELECT id,dependency,status,previous,created_at FROM health_event ORDER BY created_at DESC LIMIT 100')).rows,
   secrets:await secretStatus()}));
 }
 @Permit('policy.manage') @Post('system/secrets/renew') async renew(@Req() req:Request){
  const result=await renewServiceToken();
  return authTx(req,'policy.manage',async(c,i)=>{await audit(c,i.org,i.actor,'secrets.token.renewed',i.org);return result});
 }
}
