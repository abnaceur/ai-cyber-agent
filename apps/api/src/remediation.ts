// F-071: corrective actions with owners, due dates and history, traceable to the finding and its evidence.
import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,one,Tx,uuid} from './store';

export const slaDays:Record<string,number>={CRITICAL:7,HIGH:30,MEDIUM:60,LOW:90};
const open=['OPEN','IN_PROGRESS'];
const transitions:Record<string,string[]>={OPEN:['IN_PROGRESS','DONE','CANCELLED'],IN_PROGRESS:['DONE','CANCELLED']};
const note=z.string().trim().min(3).max(500);

async function load(c:Tx,id:string){
 return one(c,`SELECT r.*,o.email owner_email,cb.email created_by_email,(r.due_at>r.sla_due_at) beyond_sla,
   (r.status IN ('OPEN','IN_PROGRESS') AND r.due_at<=now()) overdue FROM remediation_action r JOIN account o ON o.id=r.owner JOIN account cb ON cb.id=r.created_by WHERE r.id=$1`,[id]);
}
async function owner(c:Tx,org:string,email:string){
 const r=(await c.query('SELECT a.id FROM account a JOIN membership m ON m.actor=a.id AND m.org=$1 WHERE a.email=$2',[org,email])).rows[0];
 check(r,'The owner must be a member of this organization');return r.id as string;
}

@Controller()
export class Remediation{
 // Trace: the finding, its review history with observations, every action with its events, and the resolving evidence.
 @Permit('workspace.read') @Get('findings/:id/remediation') async trace(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{
   const f=await one(c,'SELECT id,rule,title,severity,state,asset_id,observation_id FROM finding WHERE id=$1',[uuid.parse(id)]);
   const actions=(await c.query(`SELECT r.id FROM remediation_action r WHERE r.finding_id=$1 ORDER BY r.created_at`,[id])).rows;
   const detailed=[];
   for(const a of actions){
    const row=await load(c,a.id);
    const events=(await c.query(`SELECT e.from_status,e.to_status,e.note,o.email owner,x.email actor,e.created_at FROM remediation_event e
      LEFT JOIN account o ON o.id=e.owner LEFT JOIN account x ON x.id=e.actor WHERE e.action_id=$1 ORDER BY e.created_at,e.id`,[a.id])).rows;
    detailed.push({id:row.id,action:row.action,owner:row.owner_email,status:row.status,due_at:row.due_at,sla_due_at:row.sla_due_at,beyond_sla:row.beyond_sla,
     overdue:row.overdue,created_by:row.created_by_email,created_at:row.created_at,completed_at:row.completed_at,events});
   }
   const evidence=(await c.query(`SELECT h.state,o.evidence_id,o.passed,h.created_at FROM finding_history h JOIN observation o ON o.id=h.observation_id
     WHERE h.finding_id=$1 ORDER BY h.created_at`,[id])).rows;
   return {finding:f,sla_days:slaDays[f.severity]??null,actions:detailed,evidence};
  })
 }
 @Permit('finding.review') @Post('findings/:id/remediation') async create(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({action:z.string().trim().min(3).max(1000),owner:z.email().max(254),due_at:z.iso.datetime().optional()}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{
   const f=await one(c,'SELECT * FROM finding WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(['CONFIRMED','REOPENED','REMEDIATION_IN_PROGRESS'].includes(f.state),'Confirm the finding before planning remediation');
   const who=await owner(c,i.org,v.owner.toLowerCase());
   const sla=new Date(Date.now()+(slaDays[f.severity]??90)*86400000);
   const due=v.due_at?new Date(v.due_at):sla;
   check(due.getTime()>Date.now()+60000&&due.getTime()<=Date.now()+365*86400000,'Choose a due date in the future and within one year');
   const r=await one(c,`INSERT INTO remediation_action(org,finding_id,action,owner,due_at,sla_due_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [i.org,id,v.action,who,due.toISOString(),sla.toISOString(),i.actor]);
   await c.query('INSERT INTO remediation_event(org,action_id,to_status,owner,actor) VALUES($1,$2,$3,$4,$5)',[i.org,r.id,'OPEN',who,i.actor]);
   if(f.state==='CONFIRMED'){
    await c.query("UPDATE finding SET state='REMEDIATION_IN_PROGRESS',reviewer=$2 WHERE id=$1",[id,i.actor]);
    await c.query("INSERT INTO finding_history(org,finding_id,observation_id,state,actor) VALUES($1,$2,$3,'REMEDIATION_IN_PROGRESS',$4)",[i.org,id,f.observation_id,i.actor]);
    await audit(c,i.org,i.actor,'finding.remediation_in_progress',id);
   }
   await audit(c,i.org,i.actor,'remediation.assigned',r.id);
   return load(c,r.id).then(x=>({id:x.id,status:x.status,owner:x.owner_email,due_at:x.due_at,sla_due_at:x.sla_due_at,beyond_sla:x.beyond_sla}));
  })
 }
 @Permit('finding.review') @Post('remediation/:id/status') async status(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({status:z.enum(['IN_PROGRESS','DONE','CANCELLED']),note:note.optional()}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{
   const r=await one(c,'SELECT * FROM remediation_action WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(transitions[r.status]?.includes(v.status),'Invalid remediation transition');
   check(v.status!=='CANCELLED'||v.note,'Give a reason to cancel');
   await c.query("UPDATE remediation_action SET status=$2,completed_at=CASE WHEN $2='DONE' THEN now() END WHERE id=$1",[id,v.status]);
   await c.query('INSERT INTO remediation_event(org,action_id,from_status,to_status,note,actor) VALUES($1,$2,$3,$4,$5,$6)',[i.org,id,r.status,v.status,v.note??null,i.actor]);
   await audit(c,i.org,i.actor,'remediation.'+v.status.toLowerCase(),id);
   const x=await load(c,id);return {id,status:x.status,completed_at:x.completed_at}
  })
 }
 @Permit('finding.review') @Post('remediation/:id/owner') async reassign(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({owner:z.email().max(254),note}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{
   const r=await one(c,'SELECT * FROM remediation_action WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(open.includes(r.status),'Only open actions can be reassigned');
   const who=await owner(c,i.org,v.owner.toLowerCase());check(who!==r.owner,'Select a different owner');
   await c.query('UPDATE remediation_action SET owner=$2 WHERE id=$1',[id,who]);
   await c.query('INSERT INTO remediation_event(org,action_id,from_status,to_status,owner,note,actor) VALUES($1,$2,$3,$3,$4,$5,$6)',[i.org,id,r.status,who,v.note,i.actor]);
   await audit(c,i.org,i.actor,'remediation.assigned',id);
   const x=await load(c,id);return {id,owner:x.owner_email}
  })
 }
}

/** Scheduler: one remediation.overdue event per action whose due date passed while it was open. */
export async function flagOverdue(c:Tx,org:string){
 const rows=(await c.query(`UPDATE remediation_action SET overdue_notified_at=now() WHERE status IN ('OPEN','IN_PROGRESS') AND due_at<=now() AND overdue_notified_at IS NULL RETURNING id`)).rows;
 for(const r of rows){
  await c.query("INSERT INTO remediation_event(org,action_id,from_status,to_status,note) SELECT org,id,status,status,'Due date passed' FROM remediation_action WHERE id=$1",[r.id]);
  await audit(c,org,null,'remediation.overdue',r.id);
 }
 return rows.length;
}
