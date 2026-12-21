import {Permit} from './authorization';
import {Body,Controller,Param,Post,Req,ServiceUnavailableException} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,hash,one,permits,sessionToken,transaction,Tx,uuid} from './store';
import {context,facts,allowed} from './execution';
import {trackReview,forgetReview,finishReview} from './review-cancellation';
import {AgentCancelled,AgentRefused,agentStatus,endpointLocation,endpoints,isAgent,summarizeControls,type Usage} from './providers';
import {credential} from './secrets';

export function reviewMessage(nextStep:'review_passes'|'review_gaps',checks:{passed:boolean}[]){
 const gaps=checks.filter(check=>!check.passed).length;
 if(nextStep!==(gaps?'review_gaps':'review_passes')){
  return 'AI interpretation · Recommendation rejected by evidence validation. '+gaps+' of '+checks.length+' observed settings have gaps. Independent review required.';
 }
 return 'AI interpretation · Suggested next step: '+(gaps?'Review observed gaps.':'Review passing controls.');
}

@Controller()
export class Intelligence{
 @Permit('mission.approve') @Post('missions/:id/peer-review') async peer(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const {reviewer}=z.object({reviewer:uuid}).strict().parse(body);uuid.parse(id);
  const load=async(c:Tx)=>{
   const m=await context(c,id);
   // Failover: the fallback provider serves only when the primary is disabled. Both must pass the same policy.
   const r=await one(c,`SELECT a.id,a.enabled,a.version,a.capabilities,COALESCE(primary_p.id,fallback.id) provider,COALESCE(primary_p.model,fallback.model) model,
    COALESCE(primary_p.endpoint_key,fallback.endpoint_key) endpoint_key,
    COALESCE(primary_p.review_generation,fallback.review_generation) review_generation,
    CASE WHEN primary_p.id IS NULL THEN fallback.credential_ref ELSE primary_p.credential_ref END credential_ref,COALESCE(primary_p.name,fallback.name) provider_name,a.data_policy,(primary_p.id IS NULL) failover
    FROM agent a LEFT JOIN provider primary_p ON primary_p.id=a.provider_id AND primary_p.enabled LEFT JOIN provider fallback ON fallback.id=a.fallback_provider_id AND fallback.enabled
    WHERE a.id=$1 AND (primary_p.id IS NOT NULL OR fallback.id IS NOT NULL)`,[reviewer]);
   const input={...facts(m),capability:'evidence.review',environment:'local-inference',reviewer_enabled:r.enabled,reviewer_capabilities:r.capabilities,
    separate_reviewer:reviewer!==m.agent_id,local_endpoint:endpointLocation(r.endpoint_key)==='local',
    agent_account:isAgent(endpoints()[r.endpoint_key]),reviewer_cloud_permitted:r.data_policy==='cloud-permitted'};
   check(await allowed(input).catch(()=>false),'Evidence review policy denied');
   const e=await one(c,'SELECT id FROM evidence WHERE mission_id=$1 AND purged_at IS NULL',[id]);
   const checks=(await c.query('SELECT rule,passed FROM observation WHERE evidence_id=$1 ORDER BY rule',[e.id])).rows;
   check(checks.length>0&&checks.length<=32,'No retained observations');
   return {r,e,checks,org:m.org,mission:m.id,globalGeneration:m.global_generation,orgGeneration:m.org_generation,missionGeneration:m.stop_generation}
  };
  const controller=new AbortController();
  const closed=()=>{if(!req.res?.writableEnded)controller.abort()};
  req.res?.once('close',closed);
  try{
   const start=await authTx(req,'mission.approve',async(c,i)=>{
    const state=await load(c);
    const ep=endpoints()[state.r.endpoint_key];
    check(ep,'Provider endpoint unavailable');
    check(!controller.signal.aborted,'Request interrupted');
    const reservation=await one(c,`INSERT INTO review_request(org,provider_id,provider_name,agent_kind,location,mission_id,model)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[i.org,state.r.provider,state.r.provider_name,ep.kind,ep.location,id,state.r.model]);
    trackReview(controller,state.org,state.mission,state.r.provider);
    await audit(c,i.org,i.actor,'agent.review.started',id);
    const account=ep.kind==='codex'||ep.kind==='claude'?ep.kind:undefined;
    return {...state,account,request:reservation.id};
   });

   // Terminal accounting uses the original tenant even if its requesting session was revoked.
   const finish=(outcome:'REFUSED'|'CANCELLED'|'FAILED',u?:Usage,degraded=false)=>transaction(async c=>{
    if(degraded)await c.query(`UPDATE provider SET status='DEGRADED',latency_ms=null,tested_at=now()
      WHERE id=$1 AND enabled AND review_generation=$2`,[start.r.provider,start.r.review_generation]);
    return finishReview(c,start.request,outcome,u);
   },start.org);
   let result;
   try{
    const secret=start.r.credential_ref?await credential(start.org,start.r.provider,'GET'):undefined;
    result=await summarizeControls(start.r.endpoint_key,start.r.model,start.checks,controller.signal,secret,start.org);
   }catch(e){
    if(e instanceof AgentRefused){
     await finish('REFUSED',undefined,true);
     throw new ServiceUnavailableException('The organization has not signed in to this agent account. No data was sent.');
    }
    const cancelled=controller.signal.aborted||e instanceof AgentCancelled;
    await finish(cancelled?'CANCELLED':'FAILED');
    throw new ServiceUnavailableException(cancelled?'Interpretation cancelled':start.account?'Agent interpretation failed. No interpretation was recorded.':'Local inference failed. No interpretation was recorded.');
   }
   // CLI credentials can expire independently of the platform's disconnect action.
   // Recheck outside the database transaction. The generation check below also fences
   // a platform disconnect that races with this read.
   if(start.account){
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
    const state=await agentStatus(start.account,start.org,signal).catch(()=>null);
    if(state?.state!=='AUTHENTICATED'){
     await finish('CANCELLED',result.usage,!controller.signal.aborted);
     throw new ServiceUnavailableException('Agent authentication could not be confirmed. No interpretation was recorded.');
    }
   }
   try{
    return await authTx(req,'mission.approve',async(c,i)=>{
     // Do not rely on the request's cached identity across a long model call.
     const member=(await c.query(`SELECT m.role FROM session s JOIN membership m USING(org,actor)
      WHERE s.token=$1 AND s.actor=$2 AND s.org=$3 AND s.expires>clock_timestamp() FOR SHARE OF s,m`,
      [hash(sessionToken(req)),i.actor,i.org])).rows[0];
     check(member&&permits({...i,role:member.role},'mission.approve'),'Review session revoked');
     const end=await load(c);
     check(end.org===start.org&&end.globalGeneration===start.globalGeneration&&end.orgGeneration===start.orgGeneration&&end.missionGeneration===start.missionGeneration,'Execution was suspended during review');
     check(end.r.version===start.r.version&&end.r.provider===start.r.provider&&end.r.review_generation===start.r.review_generation,'Reviewer configuration changed');
     check(end.e.id===start.e.id&&!controller.signal.aborted,'Review interrupted');
     check(await finishReview(c,start.request,'COMPLETED',result.usage),'Review expired');
     const text=reviewMessage(result.next_step,end.checks);
     const msg=await one(c,`INSERT INTO message(org,mission_id,agent_id,body,evidence_id,interpretation,kind)
      VALUES($1,$2,$3,$4,$5,true,'INTERPRETATION') RETURNING id,body,evidence_id`,[i.org,id,reviewer,
      (end.r.failover?'[Fallback provider] ':'')+(start.account?'[Cloud agent account] ':'')+text,end.e.id]);
     await audit(c,i.org,i.actor,'agent.review.completed',msg.id);
     check(!controller.signal.aborted,'Review interrupted');
     return msg;
    });
   }catch(e){
    await finish('CANCELLED',result.usage);
    throw e;
   }
  }finally{req.res?.off('close',closed);forgetReview(controller)}
 }
}
