import {Permit} from './authorization';
import {Body,Controller,Get,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {activeReviews} from './review-cancellation';
import {interrupt} from './execution';
import {audit,authTx,bindOrg,one,requirePermission,transaction,Tx,uuid,who} from './store';

const transition = z.discriminatedUnion('scope',[
  z.object({scope:z.literal('system'),stopped:z.boolean()}).strict(),
  z.object({scope:z.literal('organization'),stopped:z.boolean()}).strict(),
  z.object({scope:z.literal('mission'),target_id:uuid.transform(id=>id.toLowerCase()),stopped:z.boolean()}).strict(),
  z.object({scope:z.literal('worker'),target_id:uuid.transform(id=>id.toLowerCase()),stopped:z.boolean()}).strict()
]);
type Change = z.infer<typeof transition>;
type Resource = {id:string,name:string};
type Impact = {missions:Resource[], workers:Resource[], schedules:Resource[], reviews:number, assessments?:number};

async function selectTarget(c:Tx, change:Change, org:Resource) {
  if(change.scope==='system')return {name:'Entire installation',changed:true};
  if(change.scope==='organization'){
    const row=await c.query('UPDATE organization SET stopped=$1 WHERE id=$2 AND stopped<>$1',[change.stopped,org.id]);
    return {name:org.name,changed:!!row.rowCount};
  }
  const mission=change.scope==='mission';
  const record=await one(c,mission?'SELECT title AS name,suspended FROM mission WHERE id=$1 FOR UPDATE':
    'SELECT name,suspended FROM worker WHERE id=$1 AND enabled FOR UPDATE',[change.target_id]);
  if(record.suspended===change.stopped)return {name:record.name,changed:false};
  await c.query(mission?'UPDATE mission SET suspended=$1,stop_generation=stop_generation+1 WHERE id=$2':
    'UPDATE worker SET suspended=$1 WHERE id=$2',[change.stopped,change.target_id]);
  return {name:record.name,changed:true};
}

async function suspend(c:Tx,org:Resource,change:Change,impact:Impact,signals:AbortController[],jobs:string[]) {
  if(change.scope!=='mission'){
    const worker=change.scope==='worker'?change.target_id:null;
    impact.workers=(await c.query('SELECT id,name FROM worker WHERE enabled AND ($1::uuid IS NULL OR id=$1) ORDER BY name,id',[worker])).rows;
    const reviews=await c.query(`UPDATE worker_review SET state='CANCELLED',lease=null,expires=null
      WHERE state IN ('QUEUED','RUNNING') AND ($1::uuid IS NULL OR worker_id=$1)`,[worker]);
    impact.reviews=reviews.rowCount??0;
    if(change.scope==='worker')return;
    await c.query('UPDATE organization SET stop_generation=stop_generation+1 WHERE id=$1',[org.id]);
  }
  const target=change.scope==='mission'?change.target_id:null;
  impact.schedules=(await c.query(`UPDATE schedule SET enabled=false,disabled_reason='Emergency suspension' WHERE enabled
    AND ($1::uuid IS NULL OR template_id=$1) RETURNING id,title AS name`,[target])).rows;
  const cancelled=await c.query(`UPDATE mission SET state='CANCELLED',lease=null,lease_until=null,finished_at=now()
    WHERE state IN ('AWAITING_APPROVAL','QUEUED','RUNNING') AND
    ($1::uuid IS NULL OR id=$1 OR schedule_id IN (SELECT id FROM schedule WHERE template_id=$1)) RETURNING id,title AS name`,[target]);
  jobs.push(...cancelled.rows.map(row=>row.id));
  const ids=new Set<string>(cancelled.rows.map(row=>row.id));
  if(target)ids.add(target);
  for(const [controller,review] of activeReviews(org.id,target??undefined)){
    signals.push(controller);
    if(review.mission)ids.add(review.mission);
    else impact.assessments=(impact.assessments??0)+1;
  }
  // RLS also isolates receipts when one installation stop visits several tenants.
  impact.missions=(await c.query('SELECT id,title AS name FROM mission WHERE id=ANY($1::uuid[]) ORDER BY title,id',[[...ids]])).rows;
}

@Controller()
export class EmergencyControls{
  @Permit('policy.manage') @Get('system/execution-controls')
  controls(@Req() req:Request){
    return authTx(req,'policy.manage',async(c,i)=>({
      flags:await one(c,'SELECT o.stopped AS organization,i.stopped AS system FROM organization o CROSS JOIN installation i WHERE o.id=$1',[i.org]),
      workers:(await c.query('SELECT id,name,suspended FROM worker WHERE enabled ORDER BY name,id')).rows,
      missions:(await c.query('SELECT id,title AS name,suspended FROM mission ORDER BY created_at DESC,id')).rows,
      events:(await c.query('SELECT id,scope,target_id,target_name,stopped,impact,created_at FROM execution_control_event ORDER BY created_at DESC,id LIMIT 30')).rows
    }));
  }

  @Permit('policy.manage') @Post('system/emergency-stop')
  async change(@Req() req:Request,@Body() body:unknown){
    const change=transition.parse(body);
    const identity=await who(req);
    const global=change.scope==='system';
    requirePermission(identity,global?'system.emergency_stop':'policy.manage');
    const signals:AbortController[]=[], jobs:string[]=[];
    const result=await transaction(async c=>{
      if(global){
        const changed=await c.query('UPDATE installation SET stopped=$1,stop_generation=stop_generation+1 WHERE stopped<>$1',[change.stopped]);
        if(!changed.rowCount)return {stopped:change.stopped,changed:false,cancelled:0};
      }
      const orgs=global?(await c.query('SELECT id,name FROM organization ORDER BY id')).rows:[{id:identity.org,name:identity.organization}];
      let cancelled=0;
      for(const org of orgs){
        if(global){await bindOrg(c,org.id);await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[org.id]);}
        const target=await selectTarget(c,change,org);
        if(!target.changed)return {stopped:change.stopped,changed:false,cancelled:0};
        const impact:Impact={missions:[],workers:[],schedules:[],reviews:0};
        const before=jobs.length;
        if(change.stopped)await suspend(c,org,change,impact,signals,jobs);
        cancelled+=jobs.length-before+impact.reviews+(impact.assessments??0);
        const event=await one(c,`INSERT INTO execution_control_event(org,actor,scope,target_id,target_name,stopped,impact)
          VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[org.id,identity.actor,change.scope,'target_id' in change?change.target_id:null,target.name,change.stopped,impact]);
        await audit(c,org.id,identity.actor,change.stopped?'execution.stopped':'execution.resumed',event.id);
      }
      return {stopped:change.stopped,changed:true,cancelled};
    },global?undefined:identity.org);
    // Deliver cancellation only after the durable fences and audit records commit.
    jobs.forEach(interrupt);
    signals.forEach(controller=>controller.abort());
    return result;
  }
}
