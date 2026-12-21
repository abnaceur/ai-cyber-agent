import {enforceQuota,enforceRetention} from './billing';
import {Permit} from './authorization';
import {artifactBody,artifactKinds,intelligence,isArtifact,isLinuxSnapshot} from './artifacts';
import {verifyArtifact} from './storage';
import {matchesFixture} from './fixtures';
import {BadRequestException,Body,Controller,Delete,ForbiddenException,Get,Param,Post,Req,Res,ServiceUnavailableException} from '@nestjs/common';
import {custody} from './custody';
import type {Request,Response} from 'express';
import {z} from 'zod';
import {audit,authTx,bindOrg,check,db,hash,Identity,label,one,permits,effectivePermissions,requirePermission,roles,transaction,Tx,uuid,who} from './store';
import {allowed,catalog,context,facts,interrupt} from './execution';
import {endpointLocation} from './providers';

export const lists:Record<string,string>={
 schedules:"SELECT * FROM schedule ORDER BY created_at DESC",
 notifications:"SELECT n.* FROM notification n WHERE NOT EXISTS(SELECT 1 FROM notification_preference p WHERE p.actor=nullif(current_setting('aegis.actor',true),'')::uuid AND p.topic=n.action AND p.muted) ORDER BY n.created_at DESC",
 alerts:"SELECT a.*,s.name asset FROM alert a JOIN asset s ON s.id=a.asset_id ORDER BY a.created_at DESC",
 incidents:"SELECT i.*,a.email owner_name FROM incident i JOIN account a ON a.id=i.owner ORDER BY i.created_at DESC",
 laboratory:"SELECT * FROM coverage_run ORDER BY created_at DESC",
 risks:"SELECT r.*,f.title,o.email owner_email,r.impact*r.likelihood score,CASE WHEN treatment='ACCEPT' AND accept_until<=now() THEN 'REVIEW_DUE' ELSE treatment END status FROM risk r JOIN finding f ON f.id=r.finding_id JOIN account o ON o.id=r.owner ORDER BY score DESC",
 knowledge:"SELECT id,title,source_url,body,source_version,license,sha256,published_at,created_at FROM knowledge_document ORDER BY created_at DESC",
 agents:"SELECT a.*,CASE WHEN lifecycle<>'ACTIVE' THEN lifecycle WHEN EXISTS(SELECT 1 FROM mission m WHERE m.agent_id=a.id AND state='RUNNING') THEN 'RUNNING' ELSE 'AVAILABLE' END status FROM agent a ORDER BY created_at DESC",
 assets:"SELECT a.*,s.id snapshot_id,s.sha256,s.body,s.laboratory FROM asset a JOIN LATERAL(SELECT * FROM snapshot WHERE asset_id=a.id ORDER BY created_at DESC LIMIT 1)s ON true ORDER BY a.created_at DESC",
 engagements:'SELECT g.*,a.name asset FROM engagement g JOIN asset a ON a.id=g.asset_id ORDER BY g.created_at DESC',
 missions:'SELECT m.*,a.name asset,ag.name agent FROM mission m JOIN asset a ON a.id=m.asset_id JOIN agent ag ON ag.id=m.agent_id ORDER BY m.created_at DESC',
 findings:'SELECT f.*,a.name asset,o.evidence_id FROM finding f JOIN asset a ON a.id=f.asset_id JOIN observation o ON o.id=f.observation_id ORDER BY f.created_at DESC',
 evidence:'SELECT e.*,s.sha256,a.name asset,m.title mission FROM evidence e JOIN snapshot s ON s.id=e.snapshot_id JOIN asset a ON a.id=e.asset_id JOIN mission m ON m.id=e.mission_id ORDER BY e.created_at DESC',
 reports:"SELECT r.id,r.mission_id,r.version,r.published,r.created_at,COALESCE(r.document->>'kind','technical') kind,m.title FROM report r JOIN mission m ON m.id=r.mission_id ORDER BY r.created_at DESC",
 providers:'SELECT * FROM provider ORDER BY name',
 approvals:"SELECT m.id,m.title,m.created_at,a.name asset,m.created_by,u.email requested_by FROM mission m JOIN asset a ON a.id=m.asset_id JOIN account u ON u.id=m.created_by WHERE m.state='AWAITING_APPROVAL' ORDER BY m.created_at",
 'audit-logs':'SELECT id,seq,action,subject,actor,created_at,hash,previous,correlation_id,hash_version FROM audit_event ORDER BY seq DESC'
};
export const jsonBody=z.string().min(2).max(8192);
const agentFields=z.object({provider_id:uuid.nullable().optional(),fallback_provider_id:uuid.nullable().optional(),
 capabilities:z.array(z.enum(['snapshot.review','evidence.review'])).min(1).max(2).refine(l=>new Set(l).size===l.length,'Capabilities must be distinct').optional(),
 data_policy:z.enum(['local-only','cloud-permitted']).optional()});
const lifecycleTransitions:Record<string,string[]>={ACTIVE:['PAUSED','MAINTENANCE','RETIRED'],PAUSED:['ACTIVE','RETIRED'],MAINTENANCE:['ACTIVE','RETIRED'],RETIRED:[]};
// A local-only agent may use only providers on endpoints declared local, for its primary and its fallback.
async function checkProviders(c:Tx,policy:string,primary:string|null,fallback:string|null){
 check(!fallback||fallback!==primary,'The fallback provider must differ from the primary provider');
 check(!fallback||primary,'Select a primary provider before a fallback');
 for(const id of [primary,fallback].filter(Boolean) as string[]){
  const p=await one(c,'SELECT endpoint_key FROM provider WHERE id=$1',[id]);
  check(policy!=='local-only'||endpointLocation(p.endpoint_key)==='local','A local-only agent can use only providers on local endpoints');
 }
}
export async function addSnapshot(c:Tx,org:string,asset:string,kind:string,body:string){
 // Artifact text is retained verbatim for its digest. Only the isolated runtime parses it.
 if(isArtifact(kind)){artifactBody.parse(body);return one(c,'INSERT INTO snapshot(org,asset_id,body,sha256,laboratory) VALUES($1,$2,$3,$4,false) RETURNING id,sha256',[org,asset,body,hash(body)])}
 jsonBody.parse(body);
 let settings;try{settings=JSON.parse(body)}catch{throw new BadRequestException('Invalid JSON snapshot')}
 // Retained source bytes may contain only the supported flat boolean grammar.
 // JSON.parse alone drops earlier duplicate fields before schema validation.
 const fieldPattern=/"([a-zA-Z][a-zA-Z0-9]*)"\s*:\s*(?:true|false)/g;
 const fields=Array.from(body.matchAll(fieldPattern),match=>match[1]);
 const shape=body.replace(fieldPattern,'@');
 check(/^\s*\{\s*@(?:\s*,\s*@)*\s*\}\s*$/.test(shape)&&new Set(fields).size===fields.length,'Supply distinct boolean setting names');
 const schemas=await catalog();
 check(Object.hasOwn(schemas,kind),'Unknown snapshot type');
 const rules=schemas[kind];
 check(rules&&settings&&typeof settings==='object'&&!Array.isArray(settings)&&Object.keys(settings).length===rules.length&&rules.every(rule=>typeof settings[rule.field]==='boolean'),'Supply the exact boolean fields for this snapshot type');
 return one(c,'INSERT INTO snapshot(org,asset_id,body,sha256,laboratory) VALUES($1,$2,$3,$4,$5) RETURNING id,sha256',[org,asset,body,hash(body),matchesFixture(kind,settings)])
}
@Controller()
export class Operations {
 @Permit('workspace.read') @Get('workspace') async workspace(@Req() req:Request){
  return authTx(req,'workspace.read',async(c,i)=>{
   const data:Record<string,unknown>={};
   for(const [key,sql] of Object.entries(lists)){
    if(key==='audit-logs'&&!permits(i,'auditlog.read'))continue;
    if(key==='providers'&&!permits(i,'provider.manage'))continue;
    data[key]=(await c.query(sql+' LIMIT 500')).rows
   }
   data.trend=(await c.query(`SELECT (e.created_at AT TIME ZONE 'UTC')::date::text AS "day",count(*) FILTER(WHERE o.passed)::int passed,count(*) FILTER(WHERE NOT o.passed)::int gaps FROM observation o JOIN evidence e ON e.id=o.evidence_id GROUP BY 1 ORDER BY 1`)).rows;
   const flags=await one(c,'SELECT o.stopped org_stopped,o.separate_approval,o.evidence_retention_days,installation.stopped global_stopped FROM organization o CROSS JOIN installation WHERE o.id=$1',[i.org]);
   return {...data,...flags,permissions:effectivePermissions(i),user:i}
  })
 }
 @Permit('workspace.read') @Get('catalog') async controls(@Req() req:Request){requirePermission(await who(req),'workspace.read');return catalog()}
 @Permit('workspace.read') @Get('catalog/artifacts') async artifactTypes(){return {kinds:artifactKinds,intelligence:intelligence().data.version}}
 @Permit('agent.configure') @Post('agents') async createAgent(@Req() req:Request,@Body() body:unknown){
  const v=agentFields.extend({name:label,role:label}).strict().parse(body);
  return authTx(req,'agent.configure',async(c,i)=>{
   await enforceQuota(c,i.org,'agents');
   await checkProviders(c,v.data_policy??'local-only',v.provider_id??null,v.fallback_provider_id??null);
   const a=await one(c,`INSERT INTO agent(org,name,role,provider_id,capabilities,data_policy,fallback_provider_id) VALUES($1,$2,$3,$4,COALESCE($5,ARRAY['snapshot.review','evidence.review']),COALESCE($6,'local-only'),$7) RETURNING *`,
    [i.org,v.name,v.role,v.provider_id??null,v.capabilities??null,v.data_policy??null,v.fallback_provider_id??null]);
   await c.query('INSERT INTO agent_version(org,agent_id,version,record,actor) VALUES($1,$2,1,$3,$4)',[i.org,a.id,a,i.actor]);await audit(c,i.org,i.actor,'agent.registered',a.id);return a
  })
 }
 @Permit('agent.configure') @Post('agents/:id/configuration') async editAgent(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=agentFields.extend({name:label,role:label,enabled:z.boolean(),version:z.int().positive()}).strict().parse(body);
  return authTx(req,'agent.configure',async(c,i)=>{
   const current=await one(c,'SELECT * FROM agent WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(current.version===v.version,'This configuration changed. Reload and try again');
   check(current.lifecycle!=='RETIRED','A retired agent cannot be reconfigured');
   const pick=<T,>(key:'provider_id'|'fallback_provider_id'|'capabilities'|'data_policy'):T=>(key in v?(v as any)[key]:current[key]);
   const next={provider_id:pick<string|null>('provider_id'),fallback_provider_id:pick<string|null>('fallback_provider_id'),capabilities:pick<string[]>('capabilities'),data_policy:pick<string>('data_policy')};
   await checkProviders(c,next.data_policy,next.provider_id,next.fallback_provider_id);
   // enabled toggles only between ACTIVE and PAUSED. Maintenance and retirement use lifecycle transitions.
   const lifecycle=v.enabled===(current.lifecycle==='ACTIVE')?current.lifecycle:current.lifecycle==='ACTIVE'?'PAUSED':current.lifecycle==='PAUSED'?'ACTIVE':null;
   check(lifecycle,'Use a lifecycle transition to leave maintenance');
   const a=await one(c,'UPDATE agent SET name=$2,role=$3,lifecycle=$4,provider_id=$5,fallback_provider_id=$6,capabilities=$7,data_policy=$8,version=version+1 WHERE id=$1 RETURNING *',
    [id,v.name,v.role,lifecycle,next.provider_id,next.fallback_provider_id,next.capabilities,next.data_policy]);
   if(lifecycle!==current.lifecycle)await c.query('INSERT INTO agent_lifecycle_event(org,agent_id,from_state,to_state,reason,actor) VALUES($1,$2,$3,$4,$5,$6)',[i.org,id,current.lifecycle,lifecycle,'Configuration update',i.actor]);
   await c.query('INSERT INTO agent_version(org,agent_id,version,record,actor) VALUES($1,$2,$3,$4,$5)',[i.org,a.id,a.version,a,i.actor]);await audit(c,i.org,i.actor,'agent.configured',a.id);return a
  })
 }
 @Permit('agent.configure') @Post('agents/:id/lifecycle') async lifecycle(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({state:z.enum(['ACTIVE','PAUSED','MAINTENANCE','RETIRED']),reason:z.string().trim().min(3).max(500)}).strict().parse(body);
  return authTx(req,'agent.configure',async(c,i)=>{
   const a=await one(c,'SELECT * FROM agent WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(lifecycleTransitions[a.lifecycle]?.includes(v.state),'An agent cannot move from '+a.lifecycle.toLowerCase()+' to '+v.state.toLowerCase());
   const next=await one(c,'UPDATE agent SET lifecycle=$2,version=version+1 WHERE id=$1 RETURNING *',[id,v.state]);
   await c.query('INSERT INTO agent_lifecycle_event(org,agent_id,from_state,to_state,reason,actor) VALUES($1,$2,$3,$4,$5,$6)',[i.org,id,a.lifecycle,v.state,v.reason,i.actor]);
   await c.query('INSERT INTO agent_version(org,agent_id,version,record,actor) VALUES($1,$2,$3,$4,$5)',[i.org,id,next.version,next,i.actor]);
   let cancelled:{id:string}[]=[];
   if(v.state==='RETIRED'){
    cancelled=await cancelWork(c,"state IN ('QUEUED','AWAITING_APPROVAL') AND agent_id=$1",[id]);
    await c.query("UPDATE schedule SET enabled=false,disabled_reason='Agent retired' WHERE enabled AND template_id IN (SELECT id FROM mission WHERE agent_id=$1)",[id]);
   }
   await audit(c,i.org,i.actor,'agent.lifecycle.'+v.state.toLowerCase(),id);
   return {...next,cancelled:cancelled.length}
  })
 }
 @Permit('workspace.read') @Get('agents/:id/lifecycle') async lifecycleHistory(@Req() req:Request,@Param('id') id:string){return authTx(req,'workspace.read',async c=>{
  await one(c,'SELECT id FROM agent WHERE id=$1',[uuid.parse(id)]);
  return (await c.query('SELECT e.id,e.from_state,e.to_state,e.reason,e.created_at,u.email actor FROM agent_lifecycle_event e LEFT JOIN account u ON u.id=e.actor WHERE e.agent_id=$1 ORDER BY e.created_at DESC',[id])).rows
 })}
 @Permit('workspace.read') @Get('agents/:id/versions') async versions(@Req() req:Request,@Param('id') id:string){return authTx(req,'workspace.read',async c=>{await one(c,'SELECT id FROM agent WHERE id=$1',[uuid.parse(id)]);return (await c.query('SELECT v.*,u.email actor_email FROM agent_version v LEFT JOIN account u ON u.id=v.actor WHERE v.agent_id=$1 ORDER BY v.version DESC',[id])).rows})}
 @Permit('asset.create') @Post('assets') async asset(@Req() req:Request,@Body() body:unknown){
  const v=z.object({name:label,kind:label,body:artifactBody,classification:z.enum(['internal','confidential','restricted']).optional()}).strict().parse(body);
  const host=isLinuxSnapshot(v.kind);
  const classification=v.classification??(host?'restricted':'internal');
  check(!host||classification==='restricted','Linux host snapshots require restricted classification');
  return authTx(req,'asset.create',async(c,i)=>{await enforceQuota(c,i.org,'assets');const a=await one(c,'INSERT INTO asset(org,name,kind,classification) VALUES($1,$2,$3,$4) RETURNING *',[i.org,v.name,v.kind,classification]);
   const s=await addSnapshot(c,i.org,a.id,a.kind,v.body);await audit(c,i.org,i.actor,'asset.created',a.id);return {...a,snapshot_id:s.id}
  })
 }
 @Permit('asset.create') @Post('assets/:id/snapshots') async snapshot(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({body:artifactBody}).strict().parse(body);
  return authTx(req,'asset.create',async(c,i)=>{const a=await one(c,'SELECT * FROM asset WHERE id=$1',[uuid.parse(id)]);const s=await addSnapshot(c,i.org,a.id,a.kind,v.body);await audit(c,i.org,i.actor,'snapshot.created',s.id);return s})
 }
 @Permit('grant.issue') @Post('engagements') async grant(@Req() req:Request,@Body() body:unknown){
  const v=z.object({asset_id:uuid,snapshot_id:uuid,reference:z.string().trim().min(8).max(250),starts_at:z.iso.datetime().optional(),expires:z.iso.datetime()}).strict().parse(body);
  const start=v.starts_at?Date.parse(v.starts_at):Date.now();
  check(start>=Date.now()-300000,'The authorization window cannot start in the past');
  check(Date.parse(v.expires)>Math.max(start,Date.now())&&Date.parse(v.expires)<start+366*86400000,'Select an expiry after the start and within one year of it');
  return authTx(req,'grant.issue',async(c,i)=>{
   const snap=await one(c,'SELECT laboratory FROM snapshot WHERE id=$1 AND asset_id=$2',[v.snapshot_id,v.asset_id]);
   if(!snap.laboratory&&i.role!=='CUSTOMER_ADMIN')throw new ForbiddenException('A customer administrator must authorize this supplied snapshot');
   const authority=snap.laboratory?'published-laboratory-fixture':'customer-attestation';
   // F-037: a supplied revision needs current, independently reviewed ownership evidence that outlasts the grant.
   if(!snap.laboratory){
    const o=(await c.query("SELECT min(valid_from) valid_from,max(valid_until) valid_until FROM ownership_verification WHERE snapshot_id=$1 AND status='APPROVED' AND valid_from<=now() AND valid_until>now()",[v.snapshot_id])).rows[0];
    check(o?.valid_until,'Verify ownership of this asset revision before authorizing it');
    check(Date.parse(v.expires)<=new Date(o.valid_until).getTime(),'The authorization cannot outlast the ownership verification, which ends '+new Date(o.valid_until).toISOString());
   }
   const g=await one(c,'INSERT INTO engagement(org,asset_id,snapshot_id,issuer,reference,starts_at,expires,authority) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[i.org,v.asset_id,v.snapshot_id,i.actor,v.reference,new Date(start).toISOString(),v.expires,authority]);
   await audit(c,i.org,i.actor,'engagement.authorized',g.id);return g
  })
 }
 @Permit('grant.issue') @Post('engagements/:id/revoke') async revoke(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'grant.issue',async(c,i)=>{await one(c,'UPDATE engagement SET revoked=true WHERE id=$1 RETURNING id',[uuid.parse(id)]);
   await cancelWork(c,'engagement_id=$1',[id]);await audit(c,i.org,i.actor,'engagement.revoked',id);return {ok:true}})
 }
 @Permit('mission.create') @Post('missions') async mission(@Req() req:Request,@Body() body:unknown){
  const v=missionInput.parse(body);
  return authTx(req,'mission.create',async(c,i)=>createMission(c,i,v))
 }
 @Permit('mission.approve') @Post('missions/:id/approve') async approve(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'mission.approve',async(c,i)=>{const m=await pendingDecision(c,i,id);
   if(m.self_review){await audit(c,i.org,i.actor,'approval.separation.denied',m.id);return {approved:false,reason:separationNotice}}
   // Approval may precede the grant window and a temporary pause or maintenance period. Dispatch waits
   // for both and re-evaluates the real start and agent state. A retired agent cannot be approved.
   const lifecycle=(await one(c,'SELECT lifecycle FROM agent WHERE id=$1',[m.agent_id])).lifecycle;
   const ok=await allowed(facts({...m,approved_by:i.actor,state:'QUEUED',starts_at:new Date(Math.min(Date.parse(m.starts_at),Date.now())),
    enabled:['ACTIVE','PAUSED','MAINTENANCE'].includes(lifecycle)})).catch(()=>false);
   if(!ok){await audit(c,i.org,i.actor,'policy.action.denied',m.id);return {approved:false}}
   await one(c,"UPDATE mission SET approved_by=$2,decided_at=now(),state='QUEUED' WHERE id=$1 AND state='AWAITING_APPROVAL' RETURNING id",[m.id,i.actor]);
   await audit(c,i.org,i.actor,'mission.approved',m.id);return {approved:true}
  })
 }
 @Permit('mission.approve') @Post('missions/:id/deny') async deny(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({reason:z.string().trim().min(3).max(500)}).strict().parse(body);
  return authTx(req,'mission.approve',async(c,i)=>{const m=await pendingDecision(c,i,id);
   if(m.self_review){await audit(c,i.org,i.actor,'approval.separation.denied',m.id);return {denied:false,reason:separationNotice}}
   await one(c,"UPDATE mission SET state='DENIED',denied_by=$2,decision_reason=$3,decided_at=now(),finished_at=now() WHERE id=$1 AND state='AWAITING_APPROVAL' RETURNING id",[m.id,i.actor,v.reason]);
   await c.query('INSERT INTO message(org,mission_id,actor,body) VALUES($1,$2,$3,$4)',[i.org,m.id,i.actor,'Approval denied: '+v.reason]);
   await audit(c,i.org,i.actor,'mission.denied',m.id);return {denied:true}
  })
 }
 @Permit('policy.manage') @Post('organization/approval-policy') async approvalPolicy(@Req() req:Request,@Body() body:unknown){
  const v=z.object({separate_approval:z.boolean()}).strict().parse(body);
  return authTx(req,'policy.manage',async(c,i)=>{
   if(v.separate_approval){
    const approvers=roles.filter(role=>permits({...i,role},'mission.approve'));
    const {count}=await one(c,'SELECT count(*)::int count FROM membership WHERE org=$1 AND role=ANY($2::text[])',[i.org,approvers]);
    check(count>=2,'Add a second member who can approve missions before requiring a separate approver');
   }
   const changed=await c.query('UPDATE organization SET separate_approval=$2 WHERE id=$1 AND separate_approval<>$2',[i.org,v.separate_approval]);
   if(changed.rowCount)await audit(c,i.org,i.actor,v.separate_approval?'approval.separation.required':'approval.separation.relaxed',i.org);
   return {separate_approval:v.separate_approval}
  })
 }
 @Permit('mission.create') @Post('missions/:id/cancel') async cancel(@Req() req:Request,@Param('id') id:string){return authTx(req,'mission.create',async(c,i)=>{
  await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);const rows=await cancelWork(c,'id=$1',[id]);check(rows.length,'Mission already terminal');await audit(c,i.org,i.actor,'mission.cancelled',id);return {ok:true}
 })}
 @Permit('evidence.read') @Get('evidence/:id') async evidence(@Req() req:Request,@Param('id') id:string){
  try{return await authTx(req,'evidence.read',async(c,i)=>{const e=await one(c,'SELECT e.*,s.body,s.sha256 FROM evidence e JOIN snapshot s ON s.id=e.snapshot_id WHERE e.id=$1',[uuid.parse(id)]);
   const observations=(await c.query('SELECT * FROM observation WHERE evidence_id=$1 ORDER BY rule',[id])).rows;
   await custody(c,i.org,id,'ACCESSED',i.actor);
   if(e.purged_at){await audit(c,i.org,i.actor,'evidence.accessed',id);return {...e,body:null,integrity:false,purged:true,observations}}
   const verified=await verifyArtifact(c,e);await custody(c,i.org,id,'INTEGRITY_VERIFIED',i.actor,e.sha256,'Stored object matched the recorded digest');
   await audit(c,i.org,i.actor,'evidence.accessed',id);return {...e,...verified,observations}
  })}catch(error){
   // The failed read rolls back, so the failed check is recorded in its own transaction before the error is returned.
   if(error instanceof ServiceUnavailableException)await authTx(req,'evidence.read',async(c,i)=>{await one(c,'SELECT id FROM evidence WHERE id=$1',[id]);
    await custody(c,i.org,id,'ACCESSED',i.actor);await custody(c,i.org,id,'INTEGRITY_FAILED',i.actor,null,'Stored object could not be verified against the recorded digest');await audit(c,i.org,i.actor,'evidence.integrity_failed',id)});
   throw error;
  }
 }
 @Permit('evidence.hold') @Post('evidence/:id/hold') async hold(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({reason:z.string().trim().min(3).max(500)}).strict().parse(body);
  return authTx(req,'evidence.hold',async(c,i)=>{
   const e=await one(c,'SELECT legal_hold,purged_at FROM evidence WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(!e.purged_at,'Purged evidence cannot be held');check(!e.legal_hold,'Evidence is already on legal hold');
   await c.query('UPDATE evidence SET legal_hold=true,hold_reason=$2,held_by=$3,held_at=now() WHERE id=$1',[id,v.reason,i.actor]);
   await custody(c,i.org,id,'HOLD_PLACED',i.actor,null,v.reason);await audit(c,i.org,i.actor,'evidence.hold.placed',id);return {legal_hold:true}
  })
 }
 @Permit('evidence.hold') @Post('evidence/:id/release') async release(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'evidence.hold',async(c,i)=>{
   await one(c,'UPDATE evidence SET legal_hold=false,hold_reason=null,held_by=null,held_at=null WHERE id=$1 AND legal_hold RETURNING id',[uuid.parse(id)]);
   await custody(c,i.org,id,'HOLD_RELEASED',i.actor);await audit(c,i.org,i.actor,'evidence.hold.released',id);return {legal_hold:false}
  })
 }
 @Permit('policy.manage') @Post('organization/retention') async retention(@Req() req:Request,@Body() body:unknown){
  const v=z.object({evidence_retention_days:z.int().min(1).max(3650).nullable()}).strict().parse(body);
  return authTx(req,'policy.manage',async(c,i)=>{
   await enforceRetention(c,i.org,v.evidence_retention_days);
   const changed=await c.query('UPDATE organization SET evidence_retention_days=$2 WHERE id=$1 AND evidence_retention_days IS DISTINCT FROM $2',[i.org,v.evidence_retention_days]);
   if(changed.rowCount)await audit(c,i.org,i.actor,'retention.updated',i.org);return v
  })
 }
 @Permit('workspace.read') @Get('findings/:id/history') async findingHistory(@Req() req:Request,@Param('id') id:string){return authTx(req,'workspace.read',async c=>{
  await one(c,'SELECT id FROM finding WHERE id=$1',[uuid.parse(id)]);
  return (await c.query('SELECT h.id,h.state,h.observation_id,h.created_at,u.email actor FROM finding_history h LEFT JOIN account u ON u.id=h.actor WHERE h.finding_id=$1 ORDER BY h.created_at DESC,h.id',[id])).rows
 })}
 @Permit('finding.review') @Post('findings/:id/review') async review(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({state:z.enum(['CONFIRMED','FALSE_POSITIVE','REMEDIATION_IN_PROGRESS','RESOLVED'])}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{await reviewFinding(c,i,uuid.parse(id),v.state);return {ok:true}})
 }

}
const separationNotice='This organization requires a different reviewer to decide on a mission you requested';
// Decisions lock the mission row and evaluate separation from the stored requester, never from client input.
async function pendingDecision(c:Tx,i:Identity,id:string){
 await one(c,'SELECT id FROM mission WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);const m=await context(c,id);
 check(m.state==='AWAITING_APPROVAL','Mission is not awaiting a decision');
 return {...m,self_review:m.separate_approval===true&&String(m.created_by)===String(i.actor)}
}
export async function cancelWork(c:Tx,where:string,params:unknown[]){
 const r=await c.query("UPDATE mission SET state='CANCELLED',lease=null,lease_until=null,finished_at=now() WHERE state IN ('RUNNING','QUEUED','AWAITING_APPROVAL') AND "+where+" RETURNING id",params);
 r.rows.forEach(m=>interrupt(m.id));return r.rows
}

/** One reviewed transition. Bulk review applies this to each finding inside a single transaction. */
export async function reviewFinding(c:Tx,i:Identity,id:string,state:string){
 const f=await one(c,'SELECT f.*,o.passed FROM finding f JOIN observation o ON o.id=f.observation_id WHERE f.id=$1 FOR UPDATE OF f',[id]);
 const next:Record<string,string[]>={PENDING_REVIEW:['CONFIRMED','FALSE_POSITIVE'],REOPENED:['CONFIRMED','FALSE_POSITIVE'],CONFIRMED:['REMEDIATION_IN_PROGRESS'],READY_FOR_VERIFICATION:['RESOLVED']};
 check(next[f.state]?.includes(state)&&((state==='RESOLVED')===f.passed),'Review requires a valid transition and matching evidence');
 await c.query('UPDATE finding SET state=$2,reviewer=$3 WHERE id=$1',[id,state,i.actor]);
 await c.query('INSERT INTO finding_history(org,finding_id,observation_id,state,actor) VALUES($1,$2,$3,$4,$5)',[i.org,id,f.observation_id,state,i.actor]);await audit(c,i.org,i.actor,'finding.'+state.toLowerCase(),id);
}

export const missionInput=z.object({title:label,objective:z.string().trim().min(3).max(1000),engagement_id:uuid,agent_id:uuid,expires_at:z.string().datetime().optional(),
 deliverables:z.array(z.enum(['evidence','findings','technical-report','executive-report','compliance-report'])).max(5).optional(),tool_id:uuid.optional()}).strict();
/** Creates a mission under a valid grant. Templates instantiate through this function, so they can never widen scope. */
export async function createMission(c:Tx,i:Identity,v:z.infer<typeof missionInput>,template?:string){
 await enforceQuota(c,i.org,'missions_per_month');const g=await one(c,"SELECT * FROM engagement WHERE id=$1 AND NOT revoked AND expires>now() AND authority<>'legacy-unverified'",[v.engagement_id]);
   const agent=(await c.query("SELECT lifecycle,'snapshot.review'=ANY(capabilities) capable FROM agent WHERE id=$1",[v.agent_id])).rows[0];
   check(agent,'Select an available agent');check(agent.lifecycle==='ACTIVE','The selected agent is '+String(agent.lifecycle).toLowerCase());
   check(agent.capable,'The selected agent lacks the snapshot review capability');
   // A mission deadline defaults to the grant expiry and can only shorten it.
   const deadline=v.expires_at?new Date(v.expires_at):new Date(g.expires);
   check(deadline.getTime()>Date.now()+60000,'Set a completion deadline at least one minute ahead');
   check(deadline.getTime()<=new Date(g.expires).getTime(),'The completion deadline must fall within the authorization grant');
   const deliverables=[...new Set(['evidence','findings',...(v.deliverables??[])])];
   // F-039: a selected tool must be approved and compatible with the asset kind and its fixed adapter.
   if(v.tool_id){const tool=(await c.query("SELECT t.status,t.adapter,t.asset_kinds,a.kind FROM tool_manifest t,asset a WHERE t.id=$1 AND a.id=$2",[v.tool_id,g.asset_id])).rows[0];
    check(tool&&tool.status==='APPROVED','Select an approved tool');check(tool.asset_kinds.includes(tool.kind)&&tool.adapter===(isArtifact(tool.kind)?'artifact.v1':'snapshot.v1'),'The selected tool is not compatible with this asset')}
   const m=await one(c,'INSERT INTO mission(org,title,objective,asset_id,snapshot_id,engagement_id,agent_id,created_by,expires_at,deliverables,template_id,tool_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *',[i.org,v.title,v.objective,g.asset_id,g.snapshot_id,g.id,v.agent_id,i.actor,deadline,deliverables,template??null,v.tool_id??null]);
   await audit(c,i.org,i.actor,'mission.created',m.id);return m
}
