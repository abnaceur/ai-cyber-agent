import {enforceQuota} from './billing';
import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req} from '@nestjs/common';
import {readFileSync} from 'node:fs';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,one,Tx,uuid} from './store';
const profiles=JSON.parse(readFileSync('agents/templates/profiles.json','utf8'));
const nextRun=z.iso.datetime().refine(value=>Date.parse(value)>Date.now()-60000,'First run must be current or future');
async function eligibleTemplate(c:Tx,id:string,start:string){
 return one(c,`SELECT m.id,m.title FROM mission m JOIN engagement g ON g.id=m.engagement_id
  JOIN agent a ON a.id=m.agent_id JOIN organization o ON o.id=m.org CROSS JOIN installation i
  WHERE m.id=$1 AND m.state='COMPLETED' AND a.enabled AND NOT m.suspended AND NOT g.revoked
  AND g.expires>greatest(clock_timestamp(),$2::timestamptz) AND NOT o.stopped AND NOT i.stopped`,[id,start]);
}
@Controller()
export class Planning{
 @Permit('agent.configure') @Get('agent-templates') async templates(@Req() req:Request){return authTx(req,'agent.configure',async()=>profiles)}
 @Permit('workspace.read') @Get('missions/:id/tasks') async tasks(@Req() req:Request,@Param('id') id:string){return authTx(req,'workspace.read',async c=>{
  await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);return (await c.query("SELECT t.id,t.stage,t.state,t.depends_on,t.agent_id,a.name agent,t.attempt,t.timeout_seconds,t.output_schema,t.finished_at,t.plan_key,t.action,t.result,t.failure,coalesce((SELECT array_agg(p.plan_key ORDER BY p.plan_key) FROM task_dependency d JOIN mission_task p ON p.id=d.depends_on WHERE d.task_id=t.id),'{}') plan_depends_on FROM mission_task t JOIN agent a ON a.id=t.agent_id WHERE t.mission_id=$1 ORDER BY CASE t.stage WHEN 'authorize' THEN 1 WHEN 'assess' THEN 2 WHEN 'publish' THEN 3 ELSE 4 END,t.created_at",[id])).rows
 })}
 @Permit('mission.approve') @Post('schedules') async schedule(@Req() req:Request,@Body() body:unknown){
  const v=z.object({template_id:uuid,interval_minutes:z.int().min(1).max(43200),next_run:nextRun}).strict().parse(body);
  return authTx(req,'mission.approve',async(c,i)=>{
   const m=await eligibleTemplate(c,v.template_id,v.next_run);
   const s=await one(c,'INSERT INTO schedule(org,title,template_id,issuer,interval_minutes,next_run) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[i.org,m.title,m.id,i.actor,v.interval_minutes,v.next_run]);await audit(c,i.org,i.actor,'schedule.created',s.id);return s
  })
 }
 @Permit('mission.approve') @Post('schedules/:id/disable') async disable(@Req() req:Request,@Param('id') id:string){return authTx(req,'mission.approve',async(c,i)=>{
  const s=await one(c,'SELECT enabled FROM schedule WHERE id=$1',[uuid.parse(id)]);
  if(s.enabled){
   await c.query("UPDATE schedule SET enabled=false,disabled_reason='Disabled by operator' WHERE id=$1",[id]);
   await audit(c,i.org,i.actor,'schedule.disabled',id);
  }
  return {ok:true}
 })}
 @Permit('mission.approve') @Post('schedules/:id/resume') async resume(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({next_run:nextRun}).strict().parse(body);
  return authTx(req,'mission.approve',async(c,i)=>{
   const s=await one(c,'SELECT enabled,template_id FROM schedule WHERE id=$1',[uuid.parse(id)]);
   check(!s.enabled,'Schedule is already enabled');
   await eligibleTemplate(c,s.template_id,v.next_run);
   await c.query('UPDATE schedule SET enabled=true,next_run=$2,disabled_reason=null WHERE id=$1',[id,v.next_run]);
   await audit(c,i.org,i.actor,'schedule.resumed',id);
   return {enabled:true,next_run:v.next_run}
  })
 }
}
export async function scheduleDue(c:Tx,org:string){
 const due=(await c.query(`SELECT s.*,m.objective,m.asset_id,m.snapshot_id,m.engagement_id,m.agent_id,g.revoked,g.expires,
   m.suspended OR o.stopped OR i.stopped stopped,ag.enabled agent_enabled,
   floor(extract(epoch FROM now()-s.next_run)/(s.interval_minutes*60))::integer missed FROM schedule s JOIN mission m ON m.id=s.template_id JOIN engagement g ON g.id=m.engagement_id
   JOIN agent ag ON ag.id=m.agent_id JOIN organization o ON o.id=s.org CROSS JOIN installation i WHERE s.enabled AND s.next_run<=now() ORDER BY s.next_run LIMIT 1`)).rows[0];
 if(!due)return;
 const reason=due.stopped?'Emergency suspension':due.revoked?'Authorization revoked':
  !due.agent_enabled?'Agent disabled':Date.parse(due.expires)<=Date.now()?'Authorization expired':null;
 // F-091: a schedule that would exceed the plan's monthly missions is suspended with a visible reason rather than failing the cycle.
 const overQuota=reason?null:await enforceQuota(c,org,'missions_per_month').then(()=>null,(e:Error)=>e.message.slice(0,200));
 if(reason||overQuota){
  await c.query('UPDATE schedule SET enabled=false,disabled_reason=$2 WHERE id=$1',[due.id,reason??overQuota]);
  await audit(c,org,null,'schedule.suspended',due.id);
  return
 }
 // A due schedule creates a new approval request against the identical immutable scope.
 const occurrence=await c.query(`INSERT INTO mission(org,title,objective,asset_id,snapshot_id,engagement_id,agent_id,created_by,schedule_id,scheduled_for,deliverables)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz+interval '1 minute' * $11::bigint,
  COALESCE((SELECT t.deliverables FROM schedule s JOIN mission t ON t.id=s.template_id WHERE s.id=$9),ARRAY['evidence','findings']::text[])) ON CONFLICT (schedule_id,scheduled_for) DO NOTHING RETURNING id`,[org,due.title,due.objective,due.asset_id,due.snapshot_id,due.engagement_id,due.agent_id,due.issuer,due.id,due.next_run,due.missed*due.interval_minutes]);
 await c.query(`UPDATE schedule SET last_run=now(),missed_intervals=missed_intervals+$2::bigint,
  next_run=next_run+interval '1 minute' * interval_minutes * ($2::bigint+1) WHERE id=$1`,[due.id,due.missed]);
 if(occurrence.rowCount)await audit(c,org,due.issuer,'mission.scheduled',occurrence.rows[0].id)
}
