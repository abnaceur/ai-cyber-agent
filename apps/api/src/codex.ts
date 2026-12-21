import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Query,Req,ServiceUnavailableException} from '@nestjs/common';
import {agentDisconnect,agentStart,agentStatus} from './providers';
import {interruptProviders} from './review-cancellation';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,Tx} from './store';

async function invalidate(c:Tx,org:string,kind:'codex'|'claude'){
 const result=await c.query(`UPDATE provider SET review_generation=review_generation+1,
  status=CASE WHEN enabled THEN 'DEGRADED' ELSE 'DISABLED' END, tested_at=now(),latency_ms=null
  WHERE endpoint_key=$1 RETURNING id`,[kind+'-account']);
 interruptProviders(org,result.rows.map(r=>r.id));
}

@Controller('codex')
export class Codex{
 @Permit('provider.manage') @Post(':action') async account(@Req() req:Request,@Param('action') action:string,@Body() body:unknown){
  z.enum(['start','status','disconnect']).parse(action);
  z.object({}).strict().parse(body??{});
  const i=await authTx(req,'provider.manage',async(c,i)=>{
   if(action==='disconnect')await invalidate(c,i.org,'codex');
   if(action!=='status')await audit(c,i.org,i.actor,'codex.account.'+action,i.org);
   return i;
  });
  try{
   if(action==='status')return await agentStatus('codex',i.org);
   if(action==='start')return await agentStart(i.org);
   return await agentDisconnect('codex',i.org);
  }catch{throw new ServiceUnavailableException('Codex could not confirm the account operation. Check the external-agents service and try again.')}
 }
}
// Claude Code sign-in is terminal-only. Reject even a single extra request field.
@Controller('claude')
export class Claude{
 @Permit('provider.manage') @Post(':action') async account(@Req() req:Request,@Param('action') action:string,@Body() body:unknown){
  z.enum(['status','disconnect']).parse(action);
  z.object({}).strict().parse(body??{});
  const i=await authTx(req,'provider.manage',async(c,i)=>{
   if(action==='disconnect'){
    await invalidate(c,i.org,'claude');
    await audit(c,i.org,i.actor,'claude.account.disconnect',i.org);
   }
   return i;
  });
  try{return {...(action==='status'?await agentStatus('claude',i.org):await agentDisconnect('claude',i.org)),organization:i.org}}
  catch{throw new ServiceUnavailableException('Claude Code could not confirm the account operation. Check the external-agents service and try again.')}
 }
}
@Controller('providers')
export class AgentUsage{
 @Permit('provider.manage') @Get('usage') async usage(@Req() req:Request){return authTx(req,'provider.manage',async c=>(await c.query(
  `SELECT id,provider_name,agent_kind,location,mission_id,model,outcome,input_tokens,output_tokens,cost_usd,duration_ms,created_at FROM agent_usage ORDER BY created_at DESC LIMIT 100`)).rows)}
 // F-083: totals computed from the same tenant-scoped rows the request log lists, so they reconcile exactly.
 @Permit('provider.manage') @Get('usage/summary') async summary(@Req() req:Request,@Query('days') days?:string){
  const window=z.coerce.number().int().min(1).max(90).default(30).parse(days??undefined);
  return authTx(req,'provider.manage',async c=>{
   const rows=(await c.query(`SELECT provider_name,agent_kind,location,count(*)::int requests,
     count(*) FILTER (WHERE outcome='COMPLETED')::int completed,count(*) FILTER (WHERE outcome='FAILED')::int failed,
     count(*) FILTER (WHERE outcome='CANCELLED')::int cancelled,count(*) FILTER (WHERE outcome='REFUSED')::int refused,
     COALESCE(sum(input_tokens),0)::bigint::text input_tokens,COALESCE(sum(output_tokens),0)::bigint::text output_tokens,
     count(*) FILTER (WHERE input_tokens IS NULL AND outcome='COMPLETED')::int unreported_tokens,
     sum(cost_usd)::text cost_usd,round(avg(duration_ms))::int mean_ms,percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms)::int p95_ms
     FROM agent_usage WHERE created_at>now()-make_interval(days=>$1) GROUP BY provider_name,agent_kind,location ORDER BY requests DESC,provider_name`,[window])).rows;
   return {days:window,providers:rows,requests:rows.reduce((n,r)=>n+r.requests,0)}
  })
 }
}
