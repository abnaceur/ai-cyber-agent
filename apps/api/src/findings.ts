import {Permit} from './authorization';
import {Body,Controller,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,one,uuid} from './store';
import {reviewFinding} from './operations';

const reason=z.string().trim().min(3).max(500);
@Controller()
export class Findings {
 /** F-068: all-or-nothing review of up to 100 findings; every item must satisfy the single-review transition rules. */
 @Permit('finding.review') @Post('findings/review-bulk') async bulk(@Req() req:Request,@Body() body:unknown){
  const v=z.object({ids:z.array(uuid).min(1).max(100).refine(l=>new Set(l).size===l.length,'Findings must be distinct'),
   state:z.enum(['CONFIRMED','FALSE_POSITIVE','REMEDIATION_IN_PROGRESS','RESOLVED'])}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{
   for(const id of [...v.ids].sort())await reviewFinding(c,i,id,v.state);
   return {reviewed:v.ids.length,state:v.state};
  })
 }
 /** F-068: link a finding to the canonical finding it repeats, or unlink it with of:null. */
 @Permit('finding.review') @Post('findings/:id/duplicate') async duplicate(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({of:uuid.nullable(),reason}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{
   const f=await one(c,'SELECT * FROM finding WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   if(v.of===null){
    check(f.state==='DUPLICATE','This finding is not linked as a duplicate');
    await c.query("UPDATE finding SET state='PENDING_REVIEW',duplicate_of=null,duplicate_reason=null,reviewer=$2 WHERE id=$1",[id,i.actor]);
    await c.query("INSERT INTO finding_history(org,finding_id,observation_id,state,actor) VALUES($1,$2,$3,'PENDING_REVIEW',$4)",[i.org,id,f.observation_id,i.actor]);
    await audit(c,i.org,i.actor,'finding.duplicate_unlinked',id);return {state:'PENDING_REVIEW'};
   }
   check(['PENDING_REVIEW','REOPENED','CONFIRMED'].includes(f.state),'Only open findings can be linked as duplicates');
   const target=(await c.query('SELECT * FROM finding WHERE id=$1 FOR UPDATE',[v.of])).rows[0];
   check(target,'The canonical finding was not found');check(target.id!==f.id,'A finding cannot duplicate itself');
   check(target.rule===f.rule,'Duplicates must describe the same rule');
   check(target.state!=='DUPLICATE','Link to the canonical finding, not to another duplicate');
   check(!(await c.query("SELECT 1 FROM finding WHERE duplicate_of=$1 LIMIT 1",[id])).rowCount,'Findings that others duplicate cannot become duplicates');
   await c.query("UPDATE finding SET state='DUPLICATE',duplicate_of=$2,duplicate_reason=$3,reviewer=$4 WHERE id=$1",[id,v.of,v.reason,i.actor]);
   await c.query("INSERT INTO finding_history(org,finding_id,observation_id,state,actor) VALUES($1,$2,$3,'DUPLICATE',$4)",[i.org,id,f.observation_id,i.actor]);
   await audit(c,i.org,i.actor,'finding.duplicate_linked',id);return {state:'DUPLICATE',duplicate_of:v.of};
  })
 }
}
