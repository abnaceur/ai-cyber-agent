import {Permit,Public} from './authorization';
import {Body,Controller,Get,Param,Post,Req,UnauthorizedException} from '@nestjs/common';
import type {Request} from 'express';
import {approvePairing,pairingCode,verifiesWorker} from './worker-pairing';
import {z} from 'zod';
import {audit,authTx,check,equal,hash,label,one,transaction,Tx,uuid} from './store';

const inventorySchema=z.object({
 os:z.enum(['Linux','macOS','Windows','Other']),architecture:z.enum(['x86-64','arm64','other']),
 python:z.string().regex(/^\d{1,2}\.\d{1,2}\.\d{1,3}$/),
 logical_cpus:z.int().min(1).max(65536).optional(),memory_mib:z.int().positive().max(2**40).optional(),
 declared_gpus:z.int().min(0).max(1024).optional()
}).strict();

async function external<T>(req:Request,fn:(c:Tx,w:any)=>Promise<T>){
 const parts=/^Bearer (.+)$/.exec(req.headers.authorization??'')?.[1].split('.')??[];
 if(parts.length!==3||!uuid.safeParse(parts[0]).success||!uuid.safeParse(parts[1]).success||!/^[a-f0-9]{64}$/.test(parts[2]))throw new UnauthorizedException('Invalid worker identity');
 return transaction(async c=>{
  const w=(await c.query('SELECT w.*,w.suspended OR o.stopped OR i.stopped stopped FROM worker w JOIN organization o ON o.id=w.org CROSS JOIN installation i WHERE w.id=$1 AND enabled',[parts[1]])).rows[0];
  if(!w||!verifiesWorker(w.token_hash,w.org,parts[2]))throw new UnauthorizedException('Worker revoked or unknown');
  return fn(c,w)
 },parts[0].toLowerCase())
}
@Controller()
export class Workers {
 @Permit('agent.configure') @Get('workers') async workers(@Req() req:Request){return authTx(req,'agent.configure',async c=>(await c.query(`SELECT w.id,w.name,w.enabled,w.heartbeat,w.platform,w.location,w.inventory,
 CASE WHEN NOT w.enabled THEN 'REVOKED' WHEN w.suspended THEN 'SUSPENDED' WHEN w.heartbeat IS NULL AND w.token_hash LIKE 'p1.%' THEN 'AWAITING_CONNECTION' WHEN w.heartbeat>now()-interval '90 seconds' THEN 'AVAILABLE' ELSE 'OFFLINE' END status,
 (SELECT state FROM worker_review WHERE worker_id=w.id ORDER BY created_at DESC LIMIT 1) last_review FROM worker w ORDER BY created_at DESC`)).rows)}
 @Permit('agent.configure') @Post('workers') async enroll(@Req() req:Request,@Body() body:unknown){
  const v=z.object({name:label,pairing_code:pairingCode,location:z.enum(['local','remote']).default('remote')}).strict().parse(body);
  return authTx(req,'agent.configure',(c,i)=>approvePairing(c,i,v.pairing_code,{name:v.name,location:v.location}))
 }
 @Permit('agent.configure') @Post('workers/:id/rotate') async rotate(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({pairing_code:pairingCode}).strict().parse(body);
  return authTx(req,'agent.configure',(c,i)=>approvePairing(c,i,v.pairing_code,{id:uuid.parse(id).toLowerCase()}))
 }
 @Permit('agent.configure') @Post('workers/:id/revoke') async revoke(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'agent.configure',async(c,i)=>{await one(c,'UPDATE worker SET enabled=false WHERE id=$1 RETURNING id',[uuid.parse(id)]);
   await c.query("UPDATE worker_review SET state='CANCELLED',lease=null WHERE worker_id=$1 AND state IN ('RUNNING','QUEUED')",[id]);await audit(c,i.org,i.actor,'worker.revoked',id);return {ok:true}})
 }
 @Permit('agent.configure') @Post('workers/:id/test') async test(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'agent.configure',async(c,i)=>{await one(c,'SELECT w.id FROM worker w JOIN organization o ON o.id=w.org CROSS JOIN installation i WHERE w.id=$1 AND w.enabled AND NOT w.suspended AND NOT o.stopped AND NOT i.stopped',[uuid.parse(id)]);
   const r=await one(c,'INSERT INTO worker_review(org,worker_id) VALUES($1,$2) RETURNING id,state',[i.org,id]);await audit(c,i.org,i.actor,'worker.review.requested',r.id);return r})
 }
 @Public() @Post('worker-channel/poll') async poll(@Req() req:Request,@Body() body:unknown){
  const v=z.object({platform:label,inventory:inventorySchema.optional()}).strict().parse(body);
  return external(req,async(c,w)=>{await c.query('UPDATE worker SET heartbeat=now(),platform=$2,inventory=coalesce($3::jsonb,inventory) WHERE id=$1',[w.id,v.platform,v.inventory??null]);if(w.stopped)return {task:null,suspended:true};
   await c.query(`UPDATE worker_review SET state=CASE WHEN attempt>=3 THEN 'FAILED' ELSE 'QUEUED' END,
     lease=null,expires=null WHERE worker_id=$1 AND state='RUNNING' AND expires<=now()`,[w.id]);
   const r=(await c.query(`UPDATE worker_review SET state='RUNNING',lease=gen_random_uuid(),expires=now()+interval '30 seconds',attempt=attempt+1 WHERE NOT EXISTS (SELECT 1 FROM worker_review WHERE worker_id=$1 AND state='RUNNING')
     AND id=(SELECT id FROM worker_review WHERE worker_id=$1 AND state='QUEUED' ORDER BY created_at,id LIMIT 1) RETURNING id,lease,nonce`,[w.id])).rows[0];
   if(r)await audit(c,w.org,null,'worker.review.started',r.id);
   return {task:r?{id:r.id,lease:r.lease,type:'verify-fixture-digest',text:'AEGIS fixture '+r.nonce}:null}
  })
 }
 @Public() @Post('worker-channel/result') async result(@Req() req:Request,@Body() body:unknown){
  const v=z.object({id:uuid,lease:uuid,sha256:z.string().regex(/^[0-9a-f]{64}$/)}).strict().parse(body);
  return external(req,async(c,w)=>{check(!w.stopped,'Execution suspended');const r=await one(c,"SELECT * FROM worker_review WHERE id=$1 AND worker_id=$2 AND lease=$3",[v.id,w.id,v.lease]);
   check(equal(hash('AEGIS fixture '+r.nonce),v.sha256),'Digest mismatch');if(r.state==='COMPLETED')return {state:r.state};
   check(r.state==='RUNNING'&&Date.parse(r.expires)>Date.now(),'Lease expired');await c.query("UPDATE worker_review SET state='COMPLETED' WHERE id=$1",[r.id]);await audit(c,w.org,null,'worker.review.completed',r.id);return {state:'COMPLETED'}
  })
 }
}
