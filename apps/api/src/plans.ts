import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {audit,authTx,check,hash,label,one,permits,Tx,uuid} from './store';
import {artifactKinds} from './artifacts';
import {createMission} from './operations';

// ---------- F-029 mission plans ----------
/** Planned tasks are fixed, read-only platform actions over the mission's own records. They never call tools or change authority. */
export const planActions=['summarize_findings','collect_evidence','map_controls','compile_summary'] as const;
const planTask=z.object({key:z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),action:z.enum(planActions),depends_on:z.array(z.string()).max(12).default([]),agent_id:uuid.optional()}).strict();
export const planInput=z.array(planTask).min(1).max(12);
type PlanTask=z.infer<typeof planTask>;
/** Kahn's algorithm: returns tasks in a valid execution order, or rejects unknown dependencies and cycles. */
export function orderPlan(tasks:PlanTask[]){
 const keys=new Set(tasks.map(t=>t.key));check(keys.size===tasks.length,'Each task needs a unique key');
 for(const t of tasks){check(t.depends_on.every(d=>keys.has(d)),'Dependencies must name tasks in the plan');check(!t.depends_on.includes(t.key),'The plan contains a dependency cycle')}
 const indegree=new Map(tasks.map(t=>[t.key,new Set(t.depends_on).size])),order:PlanTask[]=[];
 const ready=tasks.filter(t=>indegree.get(t.key)===0);
 while(ready.length){const t=ready.shift()!;order.push(t);for(const u of tasks)if(u.depends_on.includes(t.key)){indegree.set(u.key,indegree.get(u.key)!-1);if(indegree.get(u.key)===0)ready.push(u)}}
 check(order.length===tasks.length,'The plan contains a dependency cycle');return order;
}
export async function insertPlan(c:Tx,org:string,mission:{id:string,agent_id:string},tasks:PlanTask[]){
 const ordered=orderPlan(tasks),ids=new Map<string,string>();
 for(const t of ordered){
  const agent=t.agent_id??mission.agent_id;
  // Delegation is limited to agents seated on the mission, so a plan cannot pull in an agent the owner did not invite.
  if(t.agent_id)check((await c.query("SELECT 1 FROM mission_participant p JOIN agent a ON a.id=p.agent_id WHERE p.mission_id=$1 AND p.agent_id=$2 AND p.removed_at IS NULL AND a.lifecycle='ACTIVE'",[mission.id,agent])).rowCount,'Delegate only to active agents participating in the mission');
  const r=await one(c,`INSERT INTO mission_task(org,mission_id,agent_id,stage,idempotency_key,output_schema,plan_key,action) VALUES($1,$2,$3,$4,$5,'plan.v1',$6,$7) RETURNING id`,
   [org,mission.id,agent,'plan:'+t.key,mission.id+'/plan/'+t.key,t.key,t.action]);ids.set(t.key,r.id);
  for(const d of new Set(t.depends_on))await c.query('INSERT INTO task_dependency(org,task_id,depends_on) VALUES($1,$2,$3)',[org,r.id,ids.get(d)]);
 }
 return ordered.map(t=>t.key);
}
async function perform(c:Tx,missionId:string,action:string,inputs:Record<string,unknown>){
 const m=await one(c,'SELECT asset_id FROM mission WHERE id=$1',[missionId]);
 if(action==='summarize_findings')return {by_severity:Object.fromEntries((await c.query("SELECT severity,count(*)::int n FROM finding WHERE asset_id=$1 AND state<>'DUPLICATE' GROUP BY severity ORDER BY severity",[m.asset_id])).rows.map(r=>[r.severity,r.n]))};
 if(action==='collect_evidence')return {evidence:(await c.query('SELECT e.id,s.sha256 FROM evidence e JOIN snapshot s ON s.id=e.snapshot_id WHERE e.mission_id=$1 AND e.purged_at IS NULL ORDER BY e.created_at',[missionId])).rows};
 if(action==='map_controls'){const r=(await c.query('SELECT DISTINCT o.rule FROM observation o JOIN evidence e ON e.id=o.evidence_id WHERE e.mission_id=$1 ORDER BY 1',[missionId])).rows;check(r.length,'No observations to map');return {rules:r.map(x=>x.rule)}}
 return {inputs};
}
/** Runs ready planned tasks of completed missions in dependency order; a failed or cancelled dependency cancels its dependents. */
export async function runPlans(c:Tx){
 for(let progressed=true,round=0;progressed&&round<12;round++){
  progressed=false;
  const blocked=await c.query(`UPDATE mission_task t SET state='CANCELLED',failure='A dependency did not complete',finished_at=clock_timestamp() WHERE t.plan_key IS NOT NULL AND t.state='PENDING'
    AND EXISTS(SELECT 1 FROM task_dependency d JOIN mission_task p ON p.id=d.depends_on WHERE d.task_id=t.id AND p.state IN ('FAILED','CANCELLED')) RETURNING id`);
  if(blocked.rowCount)progressed=true;
  const ready=(await c.query(`SELECT t.id,t.mission_id,t.action FROM mission_task t JOIN mission m ON m.id=t.mission_id WHERE t.plan_key IS NOT NULL AND t.state='PENDING' AND m.state='COMPLETED'
    AND NOT EXISTS(SELECT 1 FROM task_dependency d JOIN mission_task p ON p.id=d.depends_on WHERE d.task_id=t.id AND p.state<>'COMPLETED') ORDER BY t.created_at LIMIT 50`)).rows;
  for(const t of ready){
   progressed=true;
   const inputs=Object.fromEntries((await c.query('SELECT p.plan_key,p.result FROM task_dependency d JOIN mission_task p ON p.id=d.depends_on WHERE d.task_id=$1',[t.id])).rows.map(r=>[r.plan_key,r.result]));
   await c.query('SAVEPOINT plan_task');
   try{const result=await perform(c,t.mission_id,t.action,inputs);await c.query('RELEASE SAVEPOINT plan_task');
    await c.query("UPDATE mission_task SET state='COMPLETED',result=$2,finished_at=clock_timestamp() WHERE id=$1",[t.id,result])}
   catch(e){await c.query('ROLLBACK TO SAVEPOINT plan_task');await c.query("UPDATE mission_task SET state='FAILED',failure=$2,finished_at=clock_timestamp() WHERE id=$1",[t.id,e instanceof Error?e.message.slice(0,200):'Task failed'])}
  }
 }
}

// ---------- F-039 tool registry ----------
const adapters={'snapshot.v1':{input:'snapshot.v1',output:'observations.v1',kinds:['container','identity','storage','database']},
 'artifact.v1':{input:'artifact.v1',output:'observations.v1',kinds:Object.keys(artifactKinds)}} as const;
const licenses=['Apache-2.0','MIT','BSD-2-Clause','BSD-3-Clause','MPL-2.0','GPL-3.0-only','AGPL-3.0-only'] as const;

// ---------- F-094 integration catalog ----------
const platformVersion=JSON.parse(readFileSync('package.json','utf8')).version as string;
const semver=(v:string)=>v.split('.').map(Number);
const atLeast=(have:string,need:string)=>{const a=semver(have),b=semver(need);for(let k=0;k<3;k++)if(a[k]!==b[k])return a[k]>b[k];return true};
const ruleDef=z.object({name:label,event_type:z.string().regex(/^[a-z]+(\.[a-z_]+)+$/),severity:z.enum(['LOW','MEDIUM','HIGH','CRITICAL'])}).strict();
const catalogSchema=z.object({version:z.string(),entries:z.array(z.object({id:z.string().regex(/^[a-z0-9-]+$/),name:label,version:z.string().regex(/^\d+\.\d+\.\d+$/),
 kind:z.enum(['knowledge-feed','detection-pack']),summary:z.string(),min_platform:z.string().regex(/^\d+\.\d+\.\d+$/),
 definition:z.object({feed:z.object({kind:z.enum(['osv','kev','epss','indicators','controls']),url:z.url({protocol:/^https$/}),license:z.enum(['original','public-domain','permitted-excerpt']),interval_hours:z.int().min(1).max(720)}).strict().optional(),
  rules:z.array(ruleDef).max(50).optional()}).strict(),review:z.object({sha256:z.string().nullable(),reviewer:z.string().nullable()}).strict()}))});
const catalog=catalogSchema.parse(JSON.parse(readFileSync('apps/api/catalog/integrations.json','utf8')));
/** An entry is reviewed only when the recorded review digest matches the exact definition shipped. */
const reviewed=(e:typeof catalog.entries[number])=>!!e.review.sha256&&e.review.sha256===hash(JSON.stringify(e.definition));
const describe=(e:typeof catalog.entries[number])=>({id:e.id,name:e.name,version:e.version,kind:e.kind,summary:e.summary,min_platform:e.min_platform,
 reviewed:reviewed(e),reviewer:reviewed(e)?e.review.reviewer:null,compatible:atLeast(platformVersion,e.min_platform),
 contents:e.definition.feed?{feed:e.definition.feed.kind,url:e.definition.feed.url,interval_hours:e.definition.feed.interval_hours}:{rules:e.definition.rules!.map(r=>r.name+' ('+r.event_type+')')}});

const templateInput=z.object({name:label,objective:z.string().trim().min(3).max(1000),deliverables:z.array(z.enum(['technical-report','executive-report','compliance-report'])).max(3).default([]),
 plan:z.array(planTask.omit({agent_id:true})).max(12).default([])}).strict();

@Controller()
export class Plans {
 @Permit('mission.create') @Post('missions/:id/plan') async plan(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const tasks=z.object({tasks:planInput}).strict().parse(body).tasks;
  return authTx(req,'mission.create',async(c,i)=>{const m=await one(c,'SELECT id,agent_id,state,created_by FROM mission WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(m.state==='AWAITING_APPROVAL','Submit the plan before the mission is approved');
   check(String(m.created_by)===String(i.actor)||permits(i,'mission.approve'),'Only the requester can plan this mission');
   check(!(await c.query('SELECT 1 FROM mission_task WHERE mission_id=$1 AND plan_key IS NOT NULL',[id])).rowCount,'This mission already has a plan');
   const order=await insertPlan(c,i.org,m,tasks);await audit(c,i.org,i.actor,'mission.planned',id);return {order};
  })
 }
 // ---------- F-095 templates ----------
 @Permit('workspace.read') @Get('mission-templates') async templates(@Req() req:Request){
  return authTx(req,'workspace.read',async c=>(await c.query('SELECT t.*,u.email created_by_email,(SELECT count(*)::int FROM mission m WHERE m.template_id=t.id) missions FROM mission_template t JOIN account u ON u.id=t.created_by ORDER BY t.name,t.version DESC')).rows)
 }
 @Permit('agent.configure') @Post('mission-templates') async addTemplate(@Req() req:Request,@Body() body:unknown){
  const v=templateInput.parse(body);if(v.plan.length)orderPlan(v.plan.map(t=>({...t})));
  return authTx(req,'agent.configure',async(c,i)=>{
   const version=(await one(c,'SELECT coalesce(max(version),0)+1 v FROM mission_template WHERE name=$1',[v.name])).v;
   const r=await one(c,'INSERT INTO mission_template(org,name,version,objective,deliverables,plan,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[i.org,v.name,version,v.objective,v.deliverables,JSON.stringify(v.plan),i.actor]);
   await audit(c,i.org,i.actor,'template.created',r.id);return r;
  })
 }
 @Permit('agent.configure') @Post('mission-templates/:id/retire') async retire(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'agent.configure',async(c,i)=>{await one(c,'UPDATE mission_template SET retired=true WHERE id=$1 RETURNING id',[uuid.parse(id)]);await audit(c,i.org,i.actor,'template.retired',id);return {retired:true}})
 }
 /** Instantiation copies the objective and plan into a new mission under a grant the caller supplies; the template adds no scope or permission. */
 @Permit('mission.create') @Post('mission-templates/:id/instantiate') async instantiate(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({title:label,engagement_id:uuid,agent_id:uuid,expires_at:z.string().datetime().optional()}).strict().parse(body);
  return authTx(req,'mission.create',async(c,i)=>{const t=await one(c,'SELECT * FROM mission_template WHERE id=$1',[uuid.parse(id)]);check(!t.retired,'This template is retired');
   const m=await createMission(c,i,{title:v.title,objective:t.objective,engagement_id:v.engagement_id,agent_id:v.agent_id,expires_at:v.expires_at,deliverables:t.deliverables},t.id);
   if(t.plan.length)await insertPlan(c,i.org,m,t.plan.map((x:PlanTask)=>({...x,depends_on:x.depends_on??[]})));
   await audit(c,i.org,i.actor,'template.instantiated',m.id);return m;
  })
 }
 // ---------- F-039 tools ----------
 @Permit('workspace.read') @Get('tools') async tools(@Req() req:Request){
  return authTx(req,'workspace.read',async c=>(await c.query('SELECT t.*,s.email submitted_by_email,r.email reviewed_by_email FROM tool_manifest t JOIN account s ON s.id=t.submitted_by LEFT JOIN account r ON r.id=t.reviewed_by ORDER BY t.name,t.created_at DESC')).rows)
 }
 @Permit('agent.configure') @Post('tools') async submit(@Req() req:Request,@Body() body:unknown){
  const v=z.object({name:z.string().regex(/^[a-z][a-z0-9-]{1,60}$/),version:z.string().regex(/^\d+\.\d+\.\d+$/),adapter:z.enum(['snapshot.v1','artifact.v1']),asset_kinds:z.array(label).min(1).max(20),
   input_schema:z.string(),output_schema:z.string(),license:z.enum(licenses),cpu_millicores:z.int().min(50).max(4000),memory_mb:z.int().min(32).max(4096),timeout_seconds:z.int().min(1).max(600)}).strict().parse(body);
  const a=adapters[v.adapter];
  check(v.input_schema===a.input&&v.output_schema===a.output,'Tools must use the fixed '+v.adapter+' input and output schemas');
  check(v.asset_kinds.every(k=>(a.kinds as readonly string[]).includes(k)),'An asset kind is not supported by the '+v.adapter+' adapter');
  return authTx(req,'agent.configure',async(c,i)=>{
   check(!(await c.query('SELECT 1 FROM tool_manifest WHERE name=$1 AND version=$2',[v.name,v.version])).rowCount,'This tool version is already registered');
   const r=await one(c,`INSERT INTO tool_manifest(org,name,version,adapter,asset_kinds,input_schema,output_schema,license,cpu_millicores,memory_mb,timeout_seconds,sha256,submitted_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,[i.org,v.name,v.version,v.adapter,[...new Set(v.asset_kinds)],v.input_schema,v.output_schema,v.license,v.cpu_millicores,v.memory_mb,v.timeout_seconds,hash(JSON.stringify(v)),i.actor]);
   await audit(c,i.org,i.actor,'tool.submitted',r.id);return r;
  })
 }
 @Permit('policy.manage') @Post('tools/:id/review') async review(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({decision:z.enum(['APPROVED','REJECTED'])}).strict().parse(body);
  return authTx(req,'policy.manage',async(c,i)=>{const t=await one(c,'SELECT status,submitted_by FROM tool_manifest WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(t.status==='SUBMITTED','Only submitted tools can be reviewed');check(String(t.submitted_by)!==String(i.actor),'A different member must review the tool');
   await c.query('UPDATE tool_manifest SET status=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1',[id,v.decision,i.actor]);await audit(c,i.org,i.actor,'tool.'+v.decision.toLowerCase(),id);return {status:v.decision};
  })
 }
 @Permit('policy.manage') @Post('tools/:id/retire') async retireTool(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'policy.manage',async(c,i)=>{await one(c,"UPDATE tool_manifest SET status='RETIRED' WHERE id=$1 AND status='APPROVED' RETURNING id",[uuid.parse(id)]);await audit(c,i.org,i.actor,'tool.retired',id);return {status:'RETIRED'}})
 }
 // ---------- F-094 marketplace ----------
 @Permit('workspace.read') @Get('integrations/catalog') async catalog(@Req() req:Request){
  return authTx(req,'workspace.read',async c=>{const on=(await c.query('SELECT id,integration_id,version,created_at FROM integration_enablement WHERE enabled')).rows;
   return {platform:platformVersion,catalog_version:catalog.version,entries:catalog.entries.map(e=>({...describe(e),enablement:on.find(x=>x.integration_id===e.id)??null}))}})
 }
 @Permit('agent.configure') @Post('integrations/catalog/:id/enable') async enable(@Req() req:Request,@Param('id') id:string){
  const e=catalog.entries.find(x=>x.id===id);check(e,'Unknown integration');
  check(reviewed(e),'This integration has not been reviewed');check(atLeast(platformVersion,e.min_platform),'This integration needs platform '+e.min_platform+' or later');
  return authTx(req,'agent.configure',async(c,i)=>{
   check(!(await c.query('SELECT 1 FROM integration_enablement WHERE integration_id=$1 AND enabled',[id])).rowCount,'This integration is already enabled');
   const config:Record<string,unknown>={};let linked:string|null=null;
   if(e.definition.feed){const f=e.definition.feed;
    const r=await one(c,`INSERT INTO source_feed(org,kind,url,license,interval_hours,created_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(org,kind,url) DO UPDATE SET enabled=true RETURNING id`,[i.org,f.kind,f.url,f.license,f.interval_hours,i.actor]);linked=r.id}
   if(e.definition.rules){const ids=[];for(const r of e.definition.rules){
     const row=await one(c,`INSERT INTO detection_rule(org,name,event_type,severity,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(org,name) DO UPDATE SET enabled=true,version=detection_rule.version+1,updated_at=now() RETURNING id`,[i.org,r.name,r.event_type,r.severity,i.actor]);ids.push(row.id)}
    config.rules=ids}
   const row=await one(c,'INSERT INTO integration_enablement(org,integration_id,version,config,linked_id,enabled_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[i.org,e.id,e.version,config,linked,i.actor]);
   await audit(c,i.org,i.actor,'integration.enabled',row.id);return row;
  })
 }
 @Permit('agent.configure') @Post('integrations/enablements/:id/disable') async disable(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'agent.configure',async(c,i)=>{const e=await one(c,'UPDATE integration_enablement SET enabled=false,disabled_at=now() WHERE id=$1 AND enabled RETURNING *',[uuid.parse(id)]);
   if(e.linked_id)await c.query('UPDATE source_feed SET enabled=false WHERE id=$1',[e.linked_id]);
   if(e.config.rules)await c.query('UPDATE detection_rule SET enabled=false,version=version+1,updated_at=now() WHERE id=ANY($1::uuid[]) AND enabled',[e.config.rules]);
   await audit(c,i.org,i.actor,'integration.disabled',id);return {enabled:false};
  })
 }
}
