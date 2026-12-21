import {Permit} from './authorization';
import {Controller,Get,Param,Req} from '@nestjs/common';
import type {Request} from 'express';
import {audit,authTx,hash,one,Tx,uuid} from './store';

export type CustodyEvent='COLLECTED'|'ACCESSED'|'INTEGRITY_VERIFIED'|'INTEGRITY_FAILED'|'HOLD_PLACED'|'HOLD_RELEASED'|'EXPORTED'|'PURGED';
/** F-055: append a chain-of-custody record. The table rejects updates and deletes. */
export async function custody(c:Tx,org:string,evidence:string,event:CustodyEvent,actor:string|null,sha256?:string|null,detail?:string){
 await c.query('INSERT INTO evidence_custody(org,evidence_id,event,actor,sha256,detail) VALUES($1,$2,$3,$4,$5,$6)',[org,evidence,event,actor,sha256??null,detail??null]);
}

@Controller()
export class Custody {
 /** Exports the full custody history with a digest over the exported events, then records the export itself. */
 @Permit('evidence.read') @Get('evidence/:id/custody') async export(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'evidence.read',async(c,i)=>{
   const e=await one(c,'SELECT e.id,e.mission_id,e.asset_id,e.created_at,e.legal_hold,e.purged_at,s.sha256 FROM evidence e JOIN snapshot s ON s.id=e.snapshot_id WHERE e.id=$1',[uuid.parse(id)]);
   const events=(await c.query(`SELECT k.seq,k.event,k.sha256,k.detail,k.created_at,coalesce(u.email,'control plane') actor FROM evidence_custody k LEFT JOIN account u ON u.id=k.actor
     WHERE k.evidence_id=$1 ORDER BY k.seq`,[id])).rows.map(r=>({...r,seq:Number(r.seq)}));
   const exported_at=new Date().toISOString();
   const document={evidence:{id:e.id,mission_id:e.mission_id,asset_id:e.asset_id,collected_at:e.created_at,sha256:e.sha256,legal_hold:e.legal_hold,purged_at:e.purged_at},
    events,exported_at,exported_by:i.email,
    summary:{accesses:events.filter(x=>x.event==='ACCESSED').length,integrity_checks:events.filter(x=>x.event.startsWith('INTEGRITY_')).length,
     integrity_failures:events.filter(x=>x.event==='INTEGRITY_FAILED').length}};
   const digest=hash(JSON.stringify(document));
   await custody(c,i.org,id,'EXPORTED',i.actor,digest,'Custody history exported');await audit(c,i.org,i.actor,'evidence.custody_exported',id);
   return {...document,sha256:digest};
  })
 }
}
