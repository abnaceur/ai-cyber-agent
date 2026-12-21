// F-070: risk register with organization owners, justified acceptance and an immutable treatment history.
import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,one,Tx,uuid} from './store';

const reason=z.string().trim().min(3).max(500);

@Controller()
export class Risks{
 @Permit('finding.review') @Post('risks') async record(@Req() req:Request,@Body() body:unknown){
  const v=z.object({finding_id:uuid,impact:z.int().min(1).max(5),likelihood:z.int().min(1).max(5),treatment:z.enum(['MITIGATE','ACCEPT']),
   accept_until:z.iso.datetime().nullable(),owner:z.email().max(254).optional(),reason:reason.optional()}).strict().parse(body);
  if(v.treatment==='ACCEPT'){
   check(v.accept_until&&Date.parse(v.accept_until)>Date.now()&&Date.parse(v.accept_until)<=Date.now()+366*86400000,'Acceptance requires a review date within one year');
   check(v.reason,'Give a justification for accepting this risk');
  }else check(v.accept_until===null,'Only an accepted risk has a review date');
  return authTx(req,'finding.review',async(c,i)=>{
   await one(c,"SELECT id FROM finding WHERE id=$1 AND state IN ('CONFIRMED','REMEDIATION_IN_PROGRESS')",[v.finding_id]);
   const existing=(await c.query('SELECT * FROM risk WHERE finding_id=$1 FOR UPDATE',[v.finding_id])).rows[0];
   let owner=existing?.owner??i.actor;
   if(v.owner){
    const m=(await c.query('SELECT a.id FROM account a JOIN membership m ON m.actor=a.id AND m.org=$1 WHERE a.email=$2',[i.org,v.owner.toLowerCase()])).rows[0];
    check(m,'The owner must be a member of this organization');owner=m.id;
   }
   check(!existing||v.reason,'Give a reason for changing this risk');
   const r=await one(c,`INSERT INTO risk(org,finding_id,owner,impact,likelihood,treatment,accept_until) VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT(org,finding_id) DO UPDATE SET owner=excluded.owner,impact=excluded.impact,likelihood=excluded.likelihood,treatment=excluded.treatment,
     accept_until=excluded.accept_until,review_notified_at=NULL,updated_at=now() RETURNING *`,[i.org,v.finding_id,owner,v.impact,v.likelihood,v.treatment,v.accept_until]);
   await c.query('INSERT INTO risk_event(org,risk_id,impact,likelihood,treatment,accept_until,owner,reason,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [i.org,r.id,v.impact,v.likelihood,v.treatment,v.accept_until,owner,v.reason??null,i.actor]);
   await audit(c,i.org,i.actor,existing?'risk.updated':'risk.recorded',r.id);
   if(existing&&existing.owner!==owner)await audit(c,i.org,i.actor,'risk.assigned',r.id);
   return {...r,score:r.impact*r.likelihood};
  })
 }
 @Permit('workspace.read') @Get('risks/:id/history') async history(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{
   const r=await one(c,`SELECT r.id,r.finding_id,f.title,r.impact,r.likelihood,r.impact*r.likelihood score,r.treatment,r.accept_until,o.email owner,
     CASE WHEN r.treatment='ACCEPT' AND r.accept_until<=now() THEN 'REVIEW_DUE' ELSE r.treatment END status
     FROM risk r JOIN finding f ON f.id=r.finding_id JOIN account o ON o.id=r.owner WHERE r.id=$1`,[uuid.parse(id)]);
   const events=(await c.query(`SELECT e.impact,e.likelihood,e.impact*e.likelihood score,e.treatment,e.accept_until,o.email owner,e.reason,x.email actor,e.created_at
     FROM risk_event e JOIN account o ON o.id=e.owner LEFT JOIN account x ON x.id=e.actor WHERE e.risk_id=$1 ORDER BY e.created_at,e.id`,[id])).rows;
   return {...r,events};
  })
 }
}

/** Scheduler: one risk.review_due event when an acceptance's review date passes. */
export async function flagRiskReviews(c:Tx,org:string){
 const rows=(await c.query("UPDATE risk SET review_notified_at=now() WHERE treatment='ACCEPT' AND accept_until<=now() AND review_notified_at IS NULL RETURNING id")).rows;
 for(const r of rows)await audit(c,org,null,'risk.review_due',r.id);
 return rows.length;
}
