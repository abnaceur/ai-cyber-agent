import {enforceQuota} from './billing';
import {Permit,Public} from './authorization';
import {Body,Controller,Get,Param,Post,Query,Req,UnauthorizedException} from '@nestjs/common';
import type {Request} from 'express';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {audit,authTx,check,db,hash,label,one,transaction,Tx,uuid} from './store';
import {observables,recordAlertObservables} from './intelligence-kb';
import {matchRule} from './laboratory';

const severities=['LOW','MEDIUM','HIGH','CRITICAL'] as const;
// Assignees must be able to record case decisions, which requires finding.review.
const securityRoles=['SUPER_ADMIN','ORGANIZATION_ADMIN','SECURITY_DIRECTOR','SECURITY_REVIEWER'];
const telemetryToken=()=>'aegis_tel_'+randomBytes(32).toString('base64url');
const eventSchema=z.object({event_id:z.string().trim().min(1).max(120),kind:z.enum(['process','network','file','authentication','heartbeat']),
 severity:z.enum(severities).optional(),type:z.string().regex(/^[a-z]+(\.[a-z_]+)+$/).optional(),summary:z.string().trim().min(1).max(500),observed_at:z.iso.datetime(),observables:observables.optional()}).strict();

/** F-079: flag sources that missed two expected intervals; recoveries are recorded when they report again. */
export async function flagSilentSources(c:Tx,org:string){
 const silent=(await c.query(`UPDATE telemetry_source SET silent_since=now() WHERE status='ACTIVE' AND silent_since IS NULL
   AND coalesce(last_seen_at,created_at)<now()-make_interval(secs=>interval_seconds*2) RETURNING id,asset_id,name,last_seen_at,interval_seconds`)).rows;
 for(const s of silent){
  await c.query("INSERT INTO monitoring_event(org,kind,source_id,asset_id,detail) VALUES($1,'INTERVAL_MISSED',$2,$3,$4)",[org,s.id,s.asset_id,{source:s.name,last_seen_at:s.last_seen_at,interval_seconds:s.interval_seconds}]);
  await audit(c,org,null,'monitoring.interval_missed',s.id);
 }
}

/** F-079: record each rule whose result changed since the asset's previous assessment, with both evidence records. */
export async function recordDrift(c:Tx,org:string,assetId:string,evidenceId:string){
 const prev=(await c.query(`SELECT e.id,e.created_at,s.sha256 FROM evidence e JOIN snapshot s ON s.id=e.snapshot_id WHERE e.asset_id=$1 AND e.id<>$2 AND e.created_at<=(SELECT created_at FROM evidence WHERE id=$2)
   ORDER BY e.created_at DESC,e.id DESC LIMIT 1`,[assetId,evidenceId])).rows[0];
 if(!prev)return 0;
 const changed=(await c.query(`SELECT n.rule,p.passed was,n.passed now FROM observation n JOIN observation p ON p.rule=n.rule AND p.evidence_id=$2 WHERE n.evidence_id=$1 AND n.passed<>p.passed ORDER BY n.rule`,[evidenceId,prev.id])).rows;
 const current=(await c.query('SELECT e.created_at,s.sha256 FROM evidence e JOIN snapshot s ON s.id=e.snapshot_id WHERE e.id=$1',[evidenceId])).rows[0];
 for(const r of changed)await c.query("INSERT INTO monitoring_event(org,kind,asset_id,detail) VALUES($1,'DRIFT',$2,$3)",[org,assetId,
  {rule:r.rule,from:{passed:r.was,evidence_id:prev.id,collected_at:prev.created_at,snapshot_sha256:prev.sha256},to:{passed:r.now,evidence_id:evidenceId,collected_at:current.created_at,snapshot_sha256:current.sha256}}]);
 if(changed.length)await audit(c,org,null,'monitoring.drift_detected',assetId);
 return changed.length;
}

@Controller()
export class SecurityOperations {
 // ---------- F-053 endpoint telemetry ----------
 @Permit('workspace.read') @Get('telemetry/sources') async sources(@Req() req:Request){
  return authTx(req,'workspace.read',async c=>(await c.query(`SELECT t.id,t.name,t.asset_id,a.name asset,t.interval_seconds,t.status,t.last_seen_at,t.silent_since,t.created_at,
    CASE WHEN t.status='REVOKED' THEN 'REVOKED' WHEN t.silent_since IS NOT NULL THEN 'SILENT' WHEN t.last_seen_at IS NULL THEN 'AWAITING_FIRST_EVENT' ELSE 'REPORTING' END liveness,
    (SELECT count(*)::int FROM telemetry_event e WHERE e.source_id=t.id) events FROM telemetry_source t JOIN asset a ON a.id=t.asset_id ORDER BY t.created_at DESC`)).rows)
 }
 @Permit('asset.create') @Post('telemetry/sources') async register(@Req() req:Request,@Body() body:unknown){
  const v=z.object({asset_id:uuid,name:label,interval_seconds:z.number().int().min(60).max(86400)}).strict().parse(body);
  return authTx(req,'asset.create',async(c,i)=>{await one(c,'SELECT id FROM asset WHERE id=$1',[v.asset_id]);await enforceQuota(c,i.org,'telemetry_sources');
   const token=telemetryToken();
   const s=await one(c,'INSERT INTO telemetry_source(org,asset_id,name,token_sha256,interval_seconds,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,interval_seconds',[i.org,v.asset_id,v.name,hash(token),v.interval_seconds,i.actor]);
   await audit(c,i.org,i.actor,'telemetry.source_registered',s.id);return {...s,token};
  })
 }
 @Permit('asset.create') @Post('telemetry/sources/:id/rotate') async rotate(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'asset.create',async(c,i)=>{const token=telemetryToken();
   await one(c,"UPDATE telemetry_source SET token_sha256=$2 WHERE id=$1 AND status='ACTIVE' RETURNING id",[uuid.parse(id),hash(token)]);
   await audit(c,i.org,i.actor,'telemetry.source_rotated',id);return {id,token};
  })
 }
 @Permit('asset.create') @Post('telemetry/sources/:id/revoke') async revoke(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'asset.create',async(c,i)=>{
   await one(c,"UPDATE telemetry_source SET status='REVOKED',revoked_at=now() WHERE id=$1 AND status='ACTIVE' RETURNING id",[uuid.parse(id)]);
   await audit(c,i.org,i.actor,'telemetry.source_revoked',id);return {status:'REVOKED'};
  })
 }
 @Permit('workspace.read') @Get('telemetry/sources/:id/events') async events(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{await one(c,'SELECT id FROM telemetry_source WHERE id=$1',[uuid.parse(id)]);
   return (await c.query('SELECT id,event_id,kind,severity,summary,observed_at,received_at,sha256,alert_id FROM telemetry_event WHERE source_id=$1 ORDER BY observed_at DESC,id LIMIT 200',[id])).rows})
 }
 /** Sensor endpoint: a source bearer binds the organization and asset. Replays are idempotent; reused IDs with different content are refused per event. */
 @Public() @Post('telemetry/events') async ingest(@Req() req:Request,@Body() body:unknown){
  const token=/^Bearer (aegis_tel_[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization??'')?.[1];
  const source=token&&(await db.query('SELECT * FROM resolve_telemetry_source($1)',[hash(token)])).rows[0];
  if(!source)throw new UnauthorizedException('Telemetry source credential required');
  const v=z.object({events:z.array(eventSchema).min(1).max(500)}).strict().parse(body);
  const now=Date.now();
  for(const e of v.events){const t=Date.parse(e.observed_at);check(t<=now+300000&&t>=now-30*86400000,'Event '+e.event_id+' is outside the accepted time window')}
  return transaction(async c=>{
   const results:{event_id:string,status:'ACCEPTED'|'DUPLICATE'|'CONFLICT',alert_id?:string}[]=[];
   for(const e of v.events){
    const digest=hash(JSON.stringify([e.event_id,e.kind,e.severity??null,e.summary,new Date(e.observed_at).toISOString(),e.observables??[],...(e.type?[e.type]:[])]));
    const row=(await c.query(`INSERT INTO telemetry_event(org,source_id,event_id,kind,severity,summary,observed_at,sha256,event_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT(org,source_id,event_id) DO NOTHING RETURNING id`,[source.org,source.id,e.event_id,e.kind,e.severity??null,e.summary,e.observed_at,digest,e.type??null])).rows[0];
    if(!row){const prior=await one(c,'SELECT sha256,alert_id FROM telemetry_event WHERE source_id=$1 AND event_id=$2',[source.id,e.event_id]);
     results.push({event_id:e.event_id,status:prior.sha256===digest?'DUPLICATE':'CONFLICT',...(prior.alert_id?{alert_id:prior.alert_id}:{})});continue}
    let alertId:string|undefined;
    // F-058: an enabled detection rule for the event type raises the severity it declares when that is higher than the sensor's.
    const rule=e.kind==='heartbeat'?null:await matchRule(c,e.type);
    const order=['LOW','MEDIUM','HIGH','CRITICAL'],severity=[e.severity,rule?.severity].filter(Boolean).sort((x,y)=>order.indexOf(y!)-order.indexOf(x!))[0];
    if(e.kind!=='heartbeat'&&severity&&severity!=='LOW'){
     const a=await one(c,`INSERT INTO alert(org,source,event_id,asset_id,title,severity,observed_at,telemetry_source_id,detection_rule_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT(org,source,event_id) DO UPDATE SET source=excluded.source RETURNING id,(xmax=0) created`,[source.org,'endpoint:'+source.name+':'+source.id.slice(0,8),e.event_id,source.asset_id,e.summary.slice(0,120),severity,e.observed_at,source.id,rule&&rule.severity===severity?rule.id:null]);
     alertId=a.id;await c.query('UPDATE telemetry_event SET alert_id=$2 WHERE id=$1',[row.id,a.id]);
     if(a.created){await audit(c,source.org,null,'security.alert.received',a.id);if(e.observables?.length)await recordAlertObservables(c,source.org,a.id,e.observables)}
    }
    results.push({event_id:e.event_id,status:'ACCEPTED',...(alertId?{alert_id:alertId}:{})});
   }
   const resumed=(await c.query('UPDATE telemetry_source SET last_seen_at=now(),silent_since=null WHERE id=$1 RETURNING (SELECT silent_since FROM telemetry_source WHERE id=$1) was_silent',[source.id])).rows[0];
   if(resumed.was_silent){await c.query("INSERT INTO monitoring_event(org,kind,source_id,asset_id,detail) VALUES($1,'INTERVAL_RESUMED',$2,$3,$4)",[source.org,source.id,source.asset_id,{source:source.name,silent_since:resumed.was_silent}]);
    await audit(c,source.org,null,'monitoring.interval_resumed',source.id)}
   const count=(s:string)=>results.filter(r=>r.status===s).length;
   return {source:source.name,accepted:count('ACCEPTED'),duplicates:count('DUPLICATE'),conflicts:count('CONFLICT'),results};
  },source.org)
 }

 // ---------- F-079 monitoring ----------
 @Permit('workspace.read') @Get('monitoring/events') async monitoring(@Req() req:Request,@Query('asset_id') asset?:string){
  const a=asset?uuid.parse(asset):null;
  return authTx(req,'workspace.read',async c=>(await c.query(`SELECT m.id,m.kind,m.source_id,m.asset_id,x.name asset,m.detail,m.created_at FROM monitoring_event m JOIN asset x ON x.id=m.asset_id
    WHERE ($1::uuid IS NULL OR m.asset_id=$1) ORDER BY m.created_at DESC,m.id LIMIT 250`,[a])).rows)
 }

 // ---------- F-059 case handling ----------
 @Permit('finding.review') @Post('alerts/:id/triage') async triage(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.discriminatedUnion('action',[z.object({action:z.literal('dismiss'),reason:z.string().trim().min(3).max(500)}).strict(),
   z.object({action:z.literal('link'),incident_id:uuid}).strict()]).parse(body);
  return authTx(req,'finding.review',async(c,i)=>{const a=await one(c,'SELECT * FROM alert WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(a.state==='NEW','Only new alerts can be triaged');
   if(v.action==='dismiss'){await c.query("UPDATE alert SET state='DISMISSED',dismissed_reason=$2,triaged_by=$3 WHERE id=$1",[id,v.reason,i.actor]);
    await audit(c,i.org,i.actor,'security.alert_dismissed',id);return {state:'DISMISSED'}}
   const inc=await one(c,'SELECT id,state FROM incident WHERE id=$1 FOR UPDATE',[v.incident_id]);check(inc.state==='OPEN','Alerts can only join an open incident');
   await c.query("UPDATE alert SET state='INVESTIGATING',incident_id=$2,triaged_by=$3 WHERE id=$1",[id,inc.id,i.actor]);
   await c.query("INSERT INTO incident_event(org,incident_id,kind,body,actor) VALUES($1,$2,'ALERT_LINKED',$3,$4)",[i.org,inc.id,a.title,i.actor]);
   await audit(c,i.org,i.actor,'incident.alert_linked',inc.id);return {state:'INVESTIGATING',incident_id:inc.id};
  })
 }
 @Permit('finding.review') @Get('incidents/assignees') async assignees(@Req() req:Request){
  return authTx(req,'finding.review',async(c,i)=>(await c.query(`SELECT a.id,a.email,m.role FROM membership m JOIN account a ON a.id=m.actor WHERE m.org=$1 AND m.role=ANY($2::text[]) ORDER BY a.email`,
   [i.org,securityRoles])).rows)
 }
 @Permit('finding.review') @Post('incidents/:id/assign') async assign(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({assignee:uuid}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{const inc=await one(c,'SELECT id,state FROM incident WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(inc.state==='OPEN','Closed incidents cannot be reassigned');
   const m=(await c.query("SELECT a.email,m.role FROM membership m JOIN account a ON a.id=m.actor WHERE m.org=$1 AND m.actor=$2",[i.org,v.assignee])).rows[0];
   check(m&&securityRoles.includes(m.role),'The assignee must be a member who can review findings in this organization');
   await c.query('UPDATE incident SET assignee=$2 WHERE id=$1',[id,v.assignee]);
   await c.query("INSERT INTO incident_event(org,incident_id,kind,body,actor) VALUES($1,$2,'ASSIGNED',$3,$4)",[i.org,id,m.email,i.actor]);
   await audit(c,i.org,i.actor,'incident.assigned',id);return {assignee:v.assignee,email:m.email};
  })
 }
 @Permit('finding.review') @Post('incidents/:id/events') async decision(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({kind:z.enum(['NOTE','CONTAINMENT','ESCALATION']),body:z.string().trim().min(3).max(2000)}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{const inc=await one(c,'SELECT state FROM incident WHERE id=$1',[uuid.parse(id)]);check(inc.state==='OPEN','Closed incidents are read-only');
   const e=await one(c,'INSERT INTO incident_event(org,incident_id,kind,body,actor) VALUES($1,$2,$3,$4,$5) RETURNING id,created_at',[i.org,id,v.kind,v.body,i.actor]);
   await audit(c,i.org,i.actor,'incident.'+v.kind.toLowerCase()+'_recorded',id);return e;
  })
 }
 @Permit('workspace.read') @Get('incidents/:id/timeline') async timeline(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{const inc=await one(c,`SELECT i.*,o.email owner_email,s.email assignee_email,x.email closed_by_email FROM incident i JOIN account o ON o.id=i.owner
    LEFT JOIN account s ON s.id=i.assignee LEFT JOIN account x ON x.id=i.closed_by WHERE i.id=$1`,[uuid.parse(id)]);
   return {incident:inc,alerts:(await c.query('SELECT id,title,severity,source,event_id,observed_at,state FROM alert WHERE incident_id=$1 ORDER BY observed_at',[id])).rows,
    events:(await c.query('SELECT e.id,e.kind,e.body,e.created_at,u.email actor FROM incident_event e LEFT JOIN account u ON u.id=e.actor WHERE e.incident_id=$1 ORDER BY e.created_at,e.id',[id])).rows};
  })
 }

 // ---------- F-034 agent activity ----------
 /** Durable, attributable activity for one agent identity: transitions recorded by the database, lifecycle decisions and per-execution resources. */
 @Permit('workspace.read') @Get('agents/:id/activity') async activity(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{const agent=await one(c,'SELECT id,name,role,lifecycle FROM agent WHERE id=$1',[uuid.parse(id)]);
   const transitions=(await c.query(`SELECT e.id,e.subject,e.mission_id,m.title mission,e.task_id,e.stage,e.from_state,e.to_state,e.attempt,e.created_at FROM activity_event e JOIN mission m ON m.id=e.mission_id
     WHERE e.agent_id=$1 ORDER BY e.id DESC LIMIT 300`,[id])).rows;
   const lifecycle=(await c.query('SELECT l.id,l.from_state,l.to_state,l.reason,l.created_at,u.email actor FROM agent_lifecycle_event l LEFT JOIN account u ON u.id=l.actor WHERE l.agent_id=$1 ORDER BY l.created_at DESC LIMIT 100',[id])).rows;
   const executions=(await c.query(`SELECT m.id mission_id,m.title,m.state,m.created_at,m.finished_at,
     (SELECT min(created_at) FROM activity_event WHERE mission_id=m.id AND subject='mission' AND to_state='RUNNING') started_at,
     extract(epoch FROM (m.finished_at-(SELECT min(created_at) FROM activity_event WHERE mission_id=m.id AND subject='mission' AND to_state='RUNNING')))*1000 duration_ms,
     (SELECT count(*)::int FROM activity_event WHERE mission_id=m.id AND subject='task' AND to_state='RUNNING') task_attempts,
     u.requests,u.input_tokens,u.output_tokens,u.inference_ms FROM mission m
     LEFT JOIN LATERAL (SELECT count(*)::int requests,sum(input_tokens)::int input_tokens,sum(output_tokens)::int output_tokens,sum(duration_ms)::int inference_ms FROM agent_usage WHERE mission_id=m.id) u ON true
     WHERE m.agent_id=$1 ORDER BY m.created_at DESC LIMIT 100`,[id])).rows.map(r=>({...r,duration_ms:r.duration_ms===null?null:Math.round(Number(r.duration_ms))}));
   return {agent,transitions,lifecycle,executions};
  })
 }
}
