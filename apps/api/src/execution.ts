import {expireReviews} from './review-cancellation';
import {flagOverdue} from './remediation';
import {flagRiskReviews} from './risk';
import {applyFetched} from './intelligence-kb';
import {custody} from './custody';
import {flagSilentSources,recordDrift} from './soc';
import {interruptStaleAssessments} from './laboratory';
import {selectContext} from './collaboration';
import {runPlans} from './plans';
import {scheduleDue} from './planning';
import {artifactContext,isArtifact} from './artifacts';
import {draftReport,type ReportKind} from './reports';
import {archive,removeArtifact} from './storage';
import {directory} from "./orm";
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {audit,db,one,transaction,Tx} from './store';

const observationList=z.array(z.object({rule:z.string().max(100),field:z.string().max(60),expected:z.boolean(),actual:z.boolean(),passed:z.boolean(),title:z.string().max(160),severity:z.enum(['LOW','MEDIUM','HIGH','CRITICAL']),guidance:z.string().max(500)}).strict()).min(1).max(32);
// Snapshot reviews return observations. Artifact reviews also return the adapter version and bounded details.
const resultSchema=z.union([observationList.transform(observations=>({observations,adapter:null,details:null})),
 z.object({observations:observationList,adapter:z.literal('artifact.v1'),kind:z.string().max(40),details:z.record(z.string(),z.unknown())}).strict()]);
const controllers=new Map<string,AbortController>();
export function interrupt(id:string){controllers.get(id)?.abort()}
export async function catalog(){
 const response=await fetch(process.env.RUNTIME_URL+'/catalog',{signal:AbortSignal.timeout(2500)});
 if(!response.ok)throw Error('Adapter unavailable');return await response.json() as Record<string,{field:string,expected:boolean,title:string}[]>;
}
export async function context(c:Tx,id:string){
 return one(c,`SELECT m.*,s.body,s.sha256,a.kind,a.name asset_name,a.classification,a.org asset_tenant,ag.capabilities,g.starts_at,g.org engagement_tenant,g.asset_id authorized_asset,g.revoked,LEAST(g.expires,m.expires_at) expires,g.authority,
 g.snapshot_id authorized_snapshot,(SELECT max(ov.valid_until) FROM ownership_verification ov WHERE ov.snapshot_id=m.snapshot_id AND ov.status='APPROVED' AND ov.valid_from<=now() AND ov.valid_until>now()) ownership_until,ag.enabled,o.stopped org_stopped,o.separate_approval,o.stop_generation org_generation,installation.stop_generation global_generation,installation.stopped global_stopped
 FROM mission m JOIN asset a ON a.id=m.asset_id JOIN snapshot s ON s.id=m.snapshot_id JOIN engagement g ON g.id=m.engagement_id
 JOIN agent ag ON ag.id=m.agent_id JOIN organization o ON o.id=m.org CROSS JOIN installation WHERE m.id=$1`,[id]);
}
export function facts(m:any){return {tenant:m.org,asset_tenant:m.asset_tenant,engagement_tenant:m.engagement_tenant,asset:m.asset_id,
 authorized_asset:m.authorized_asset,asset_verified:m.snapshot_id===m.authorized_snapshot&&(m.authority==='published-laboratory-fixture'||(m.authority==='customer-attestation'&&!!m.ownership_until)),revoked:m.revoked,approved:!!m.approved_by,
 agent_enabled:m.enabled,agent_capabilities:m.capabilities??[],stopped:m.org_stopped||m.global_stopped||!!m.suspended,classification:m.classification,state:m.state,
 not_before_ms:new Date(m.starts_at).getTime(),deadline_ms:new Date(m.expires).getTime(),
 budget:1,capability:'snapshot.review',environment:'isolated',
 requester:String(m.created_by??''),approver:String(m.approved_by??''),separation_required:m.separate_approval===true}}
export async function allowed(input:ReturnType<typeof facts>){
 const res=await fetch(process.env.POLICY_URL!,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input}),signal:AbortSignal.timeout(2000)});
 return res.ok && (await res.json() as {result?:boolean}).result===true;
}
async function persist(c:Tx,m:any,result:z.infer<typeof resultSchema>){
 const artifact=isArtifact(m.kind);
 if(artifact!==(result.adapter==='artifact.v1')||(artifact&&(result as {kind?:string}).kind!==m.kind))throw Error('Review used the wrong adapter');
 const checks=result.observations;
 const evidence=await one(c,"INSERT INTO evidence(org,mission_id,asset_id,snapshot_id,source,derivation) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",[m.org,m.id,m.asset_id,m.snapshot_id,artifact?'artifact.v1':'snapshot.v1',result.details]);
 await archive(c,m.org,evidence.id,m.body,m.sha256);
 // Snapshot observations are checked against the retained settings. Artifact settings exist only as the
 // runtime derived them, so their observations are checked for catalog shape and internal consistency.
 const settings=artifact?Object.fromEntries(checks.map(r=>[r.field,r.actual])):JSON.parse(m.body);
 const rules=(await catalog())[m.kind];
 if(!rules || checks.length!==rules.length || new Set(checks.map(r=>r.field)).size!==rules.length)throw Error('Incomplete review');
 for(const r of checks){
  const spec=rules.find(rule=>rule.field===r.field);
  if(!spec || r.rule!==m.kind+'.'+r.field || spec.expected!==r.expected || settings[r.field]!==r.actual || (r.actual===r.expected)!==r.passed)throw Error('Invalid observation');
  const obs=await one(c,'INSERT INTO observation(org,evidence_id,rule,field,passed,expected,actual) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[m.org,evidence.id,r.rule,r.field,r.passed,r.expected,r.actual]);
  const newer=(await c.query(`SELECT 1 FROM finding f JOIN observation o ON o.id=f.observation_id JOIN evidence e ON e.id=o.evidence_id
  JOIN snapshot current_snapshot ON current_snapshot.id=e.snapshot_id JOIN snapshot incoming ON incoming.id=$3
  WHERE f.asset_id=$1 AND f.rule=$2 AND (current_snapshot.created_at,current_snapshot.id)>(incoming.created_at,incoming.id)`,[m.asset_id,r.rule,m.snapshot_id])).rowCount;
  if(newer)continue;
  let finding;
  if(!r.passed){
   finding=await one(c,`INSERT INTO finding(org,asset_id,rule,title,severity,confidence,guidance,observation_id) VALUES($1,$2,$3,$4,$5,'HIGH',$6,$7)
   ON CONFLICT(org,asset_id,rule) DO UPDATE SET observation_id=excluded.observation_id,state=CASE WHEN finding.state IN ('RESOLVED','FALSE_POSITIVE','READY_FOR_VERIFICATION') THEN 'REOPENED' ELSE finding.state END RETURNING id,state`,[m.org,m.asset_id,r.rule,r.title,r.severity,r.guidance,obs.id]);
  }else{
   finding=(await c.query("UPDATE finding SET state='READY_FOR_VERIFICATION',observation_id=$3 WHERE asset_id=$1 AND rule=$2 AND state IN ('REMEDIATION_IN_PROGRESS','CONFIRMED','REOPENED','PENDING_REVIEW') RETURNING id,state",[m.asset_id,r.rule,obs.id])).rows[0];
  }
  if(finding)await c.query('INSERT INTO finding_history(org,finding_id,observation_id,state) VALUES($1,$2,$3,$4)',[m.org,finding.id,obs.id,finding.state])
 }
 // Remote archival and catalog lookup can consume the remainder of a grant.
 if(Date.now()>=new Date(m.lease_until).getTime()||!(await allowed(facts(m))))throw Error('Publication authorization expired');
 await c.query("UPDATE mission SET state='COMPLETED',lease=null,lease_until=null,finished_at=now(),error=null WHERE id=$1",[m.id]);
 await c.query("INSERT INTO message(org,mission_id,agent_id,body,kind) VALUES($1,$2,$3,$4,'INTERPRETATION')",[m.org,m.id,m.agent_id,'Reviewed '+checks.length+' settings. Evidence '+evidence.id+' is ready for independent review.']);
 await custody(c,m.org,evidence.id,'COLLECTED',null,m.sha256??null,'Collected by mission '+m.id);await audit(c,m.org,null,'evidence.created',evidence.id);await recordDrift(c,m.org,m.asset_id,evidence.id);await audit(c,m.org,null,'mission.completed',m.id);
 // Requested report deliverables are drafted for human review. Publication still requires a reviewer.
 for(const kind of ['technical','executive','compliance'])if((m.deliverables??[]).includes(kind+'-report'))await draftReport(c,m.org,null,m.id,kind as ReportKind)
}
async function tick(org:string){
 const job=await transaction(async c=>{
  const expired=await c.query('DELETE FROM agent_memory WHERE id IN (SELECT id FROM agent_memory WHERE expires_at<=now() ORDER BY expires_at LIMIT 50) RETURNING id');
  for(const row of expired.rows)await audit(c,org,null,'memory.expired',row.id);
  await expireReviews(c);
  await scheduleDue(c,org);
  await purgeExpiredEvidence(c,org);
  await flagOverdue(c,org);
  await flagRiskReviews(c,org);
  await applyFetched(c,org);
  await flagSilentSources(c,org);
  await interruptStaleAssessments(c);
  await runPlans(c);
  // Missions that did not start before their deadline expire instead of running late.
  const lapsed=await c.query("UPDATE mission SET state='EXPIRED',lease=null,lease_until=null,error='The completion deadline passed before execution' WHERE state IN ('AWAITING_APPROVAL','QUEUED') AND expires_at<=now() RETURNING id");
  for(const row of lapsed.rows)await audit(c,org,null,'mission.expired',row.id);
  // Work for a paused agent or a grant window that has not opened waits in the queue instead of failing.
  const row=(await c.query(`SELECT m.id FROM mission m JOIN agent a ON a.id=m.agent_id JOIN engagement g ON g.id=m.engagement_id
   WHERE (m.state='QUEUED' AND a.lifecycle='ACTIVE' AND g.starts_at<=now()) OR (m.state='RUNNING' AND m.lease_until<now()) ORDER BY m.created_at LIMIT 1`)).rows[0];if(!row)return;
  const m=await context(c,row.id);
  if(m.attempt>=3 || !(await allowed(facts(m)).catch(()=>false))){
   await c.query("UPDATE mission SET state='FAILED',lease=null,error='Execution policy denied or unavailable, or retry budget exhausted' WHERE id=$1",[m.id]);
   await audit(c,org,null,'policy.action.denied',m.id);return;
  }
  const lease=randomUUID();
  await c.query("UPDATE mission SET state='RUNNING',attempt=attempt+1,lease=$2,lease_until=now()+interval '20 seconds' WHERE id=$1",[m.id,lease]);
  // F-025: record the memory selected as context when the mission first starts.
  if(m.attempt===0)await selectContext(c,org,m.agent_id,m.id);
  await audit(c,org,null,'task.started',m.id);return {...m,state:'RUNNING',lease}
 },org);
 if(!job)return;
 const cancel=new AbortController();controllers.set(job.id,cancel);
 try{
  const response=await fetch(process.env.RUNTIME_URL+'/review',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+process.env.RUNTIME_TOKEN},
   body:JSON.stringify(isArtifact(job.kind)?{facts:facts(job),kind:job.kind,artifact:job.body,context:artifactContext(job.kind,job.asset_name,new Date())}:{facts:facts(job),kind:job.kind,settings:JSON.parse(job.body)}),signal:AbortSignal.any([cancel.signal,AbortSignal.timeout(7500)])});
  if(!response.ok)throw Error('Worker declined review');const review=resultSchema.parse(await response.json());
  await transaction(async c=>{
   const m=await context(c,job.id);
   if(m.state!=='RUNNING'||m.lease!==job.lease)return;
   if(new Date(m.lease_until).getTime()<=Date.now()||!(await allowed(facts(m))))throw Error('Execution lease invalid');
   await persist(c,m,review);
  },org);
 }catch{
  await transaction(async c=>{
   const changed=await c.query("UPDATE mission SET state=CASE WHEN attempt<3 THEN 'QUEUED' ELSE 'FAILED' END,lease=null,lease_until=null,error='Review interrupted' WHERE id=$1 AND lease=$2 RETURNING state",[job.id,job.lease]);
   if(changed.rowCount)await audit(c,org,null,'task.interrupted',job.id)
  },org)
 }finally{controllers.delete(job.id)}
}
export async function runQueue(signal:AbortSignal){
 while(!signal.aborted){
  try{for(const {id} of (await directory.organization.findMany({select:{id:true},orderBy:{id:'asc'}})))await tick(id)}catch{console.error('Queue iteration could not complete')}
  await new Promise(r=>setTimeout(r,750));
 }
}

// Retention: evidence older than the organization's period loses its archived copy and, once no current
// revision or open grant needs it, its source bytes. Legal holds always win. Observations and findings remain.
export async function purgeExpiredEvidence(c:Tx,org:string){
 const due=(await c.query(`SELECT e.id,e.snapshot_id FROM evidence e JOIN organization o ON o.id=e.org
  WHERE o.evidence_retention_days IS NOT NULL AND NOT e.legal_hold AND e.purged_at IS NULL
  AND e.created_at < now() - make_interval(days=>o.evidence_retention_days) ORDER BY e.created_at LIMIT 20 FOR UPDATE OF e`)).rows;
 for(const e of due){
  const key=(await c.query('DELETE FROM evidence_artifact WHERE evidence_id=$1 RETURNING object_key',[e.id])).rows[0]?.object_key;
  await c.query('UPDATE evidence SET purged_at=now() WHERE id=$1',[e.id]);
  await c.query(`UPDATE snapshot s SET body='',redacted_at=now() WHERE s.id=$1 AND s.redacted_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM evidence x WHERE x.snapshot_id=s.id AND (x.purged_at IS NULL OR x.legal_hold))
   AND EXISTS(SELECT 1 FROM snapshot newer WHERE newer.asset_id=s.asset_id AND (newer.created_at,newer.id)>(s.created_at,s.id))
   AND NOT EXISTS(SELECT 1 FROM engagement g WHERE g.snapshot_id=s.id AND NOT g.revoked AND g.expires>now())`,[e.snapshot_id]);
  await custody(c,org,e.id,'PURGED',null,null,'Retention period elapsed');
  await audit(c,org,null,'evidence.purged',e.id);
  if(key)await removeArtifact(key);
 }
}
