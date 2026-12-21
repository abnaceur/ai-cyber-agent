import {Permit} from './authorization';
import {Controller,Get,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {audit,authTx,check,label,one,permits} from './store';
import {addSnapshot,createMission} from './operations';

// ---------- F-011 command center ----------
export const postureMethod='Latest result for each asset and control rule, from evidence that has not been purged. Score = passed / assessed, as a percentage. A day in the trend uses only evidence collected by the end of that day.';
const latest=`SELECT DISTINCT ON (e.asset_id,o.rule) o.passed FROM observation o JOIN evidence e ON e.id=o.evidence_id WHERE e.purged_at IS NULL`;

// ---------- F-099 onboarding ----------
// The example snapshot is the shipped laboratory fixture, so the example assessment is authorized for inert settings only.
const exampleSnapshot='{"privileged":true,"readOnlyRoot":false,"runAsNonRoot":true}';

@Controller()
export class CommandCenter {
 /** Counts use the same definitions as the workspace lists they link to, so every figure reconciles with the records behind it. */
 @Permit('workspace.read') @Get('command-center') async summary(@Req() req:Request){
  return authTx(req,'workspace.read',async c=>{
   const n=async(q:string)=>(await one(c,q)).n as number;
   const counts={
    open_findings:{n:await n("SELECT count(*)::int n FROM finding WHERE state NOT IN ('RESOLVED','FALSE_POSITIVE','DUPLICATE')"),page:'Findings'},
    active_missions:{n:await n("SELECT count(*)::int n FROM mission WHERE state IN ('RUNNING','QUEUED','AWAITING_APPROVAL')"),page:'Missions'},
    available_agents:{n:await n("SELECT count(*)::int n FROM agent a WHERE lifecycle='ACTIVE' AND NOT EXISTS(SELECT 1 FROM mission m WHERE m.agent_id=a.id AND m.state='RUNNING')"),page:'Agent fleet'},
    pending_approvals:{n:await n("SELECT count(*)::int n FROM mission WHERE state='AWAITING_APPROVAL'"),page:'Approvals'},
    open_incidents:{n:await n("SELECT count(*)::int n FROM incident WHERE state<>'CLOSED'"),page:'Incidents'},
    new_alerts:{n:await n("SELECT count(*)::int n FROM alert WHERE state='NEW'"),page:'Alert inbox'}};
   const p=await one(c,`SELECT count(*) FILTER (WHERE passed)::int passed,count(*)::int assessed FROM (${latest} ORDER BY e.asset_id,o.rule,e.created_at DESC,o.id DESC) x`);
   const trend=(await c.query(`SELECT d::date::text AS day,count(x.passed)::int assessed,count(*) FILTER (WHERE x.passed)::int passed
     FROM generate_series((now() AT TIME ZONE 'UTC')::date-29,(now() AT TIME ZONE 'UTC')::date,interval '1 day') d
     LEFT JOIN LATERAL (${latest} AND e.created_at<(d::date+1)::timestamp AT TIME ZONE 'UTC' ORDER BY e.asset_id,o.rule,e.created_at DESC,o.id DESC) x ON true GROUP BY d ORDER BY d`)).rows
     .map(r=>({...r,score:r.assessed?Math.round(r.passed/r.assessed*100):null}));
   return {counts,posture:{method:postureMethod,passed:p.passed,assessed:p.assessed,score:p.assessed?Math.round(p.passed/p.assessed*100):null},trend};
  })
 }
 @Permit('workspace.read') @Get('onboarding') async onboarding(@Req() req:Request){
  return authTx(req,'workspace.read',async(c,i)=>{
   const has=async(q:string,args:unknown[]=[])=>(await c.query(q,args)).rowCount!>0;
   const steps=[
    {key:'organization',title:'Create the organization',done:true,page:'Settings'},
    {key:'members',title:'Invite a second member for separate approval',done:await has('SELECT 1 FROM membership WHERE org=$1 OFFSET 1',[i.org]),page:'Settings'},
    {key:'model',title:'Connect a local model or enroll a worker',done:await has("SELECT 1 FROM provider WHERE enabled UNION ALL SELECT 1 FROM worker WHERE enabled AND NOT suspended"),page:'Providers'},
    {key:'knowledge',title:'Add knowledge or subscribe to a feed',done:await has('SELECT 1 FROM knowledge_document UNION ALL SELECT 1 FROM source_feed WHERE enabled'),page:'Knowledge'},
    {key:'asset',title:'Register an asset',done:await has('SELECT 1 FROM asset'),page:'Assets'},
    {key:'grant',title:'Issue an authorization grant',done:await has('SELECT 1 FROM engagement'),page:'Engagements'},
    {key:'mission',title:'Approve an assessment mission',done:await has("SELECT 1 FROM mission WHERE state NOT IN ('AWAITING_APPROVAL','DENIED')"),page:'Missions'},
    {key:'evidence',title:'Review evidence from a completed assessment',done:await has('SELECT 1 FROM evidence'),page:'Evidence'}];
   const example=(await c.query("SELECT m.id,m.state FROM mission m JOIN engagement g ON g.id=m.engagement_id WHERE g.reference='Onboarding example' ORDER BY m.created_at DESC LIMIT 1")).rows[0]??null;
   return {steps,complete:steps.every(s=>s.done),example};
  })
 }
 /**
  * Creates the safe example: the laboratory fixture as an asset, a one-day grant and a mission awaiting approval.
  * It uses the caller's own permissions for each step and leaves approval to the normal workflow.
  */
 @Permit('mission.create') @Post('onboarding/example') async example(@Req() req:Request){
  return authTx(req,'mission.create',async(c,i)=>{
   for(const p of ['asset.create','grant.issue'])check(permits(i,p),'Permission required: '+p);
   check(!(await c.query("SELECT 1 FROM engagement g JOIN mission m ON m.engagement_id=g.id WHERE g.reference='Onboarding example' AND m.state IN ('AWAITING_APPROVAL','QUEUED','RUNNING')")).rowCount,'The example assessment is already in progress');
   let agent=(await c.query("SELECT id FROM agent WHERE lifecycle='ACTIVE' AND 'snapshot.review'=ANY(capabilities) ORDER BY created_at LIMIT 1")).rows[0];
   if(!agent){check(permits(i,'agent.configure'),'Create an agent first, or ask an administrator to run the example');
    agent=await one(c,"INSERT INTO agent(org,name,role) VALUES($1,'Onboarding auditor','Infrastructure auditor') RETURNING id",[i.org]);await audit(c,i.org,i.actor,'agent.created',agent.id)}
   const {enforceQuota}=await import('./billing');await enforceQuota(c,i.org,'assets');
   const asset=await one(c,"INSERT INTO asset(org,name,kind,classification) VALUES($1,$2,'container','internal') RETURNING id",[i.org,label.parse('Example container (laboratory fixture)')]);
   const snap=await addSnapshot(c,i.org,asset.id,'container',exampleSnapshot);await audit(c,i.org,i.actor,'asset.created',asset.id);
   // Only a laboratory fixture snapshot qualifies, the same authority the grant route requires without a customer attestation.
   check((await one(c,'SELECT laboratory FROM snapshot WHERE id=$1',[snap.id])).laboratory===true,'The example fixture is not recognized');
   const grant=await one(c,"INSERT INTO engagement(org,asset_id,snapshot_id,issuer,reference,starts_at,expires,authority) VALUES($1,$2,$3,$4,'Onboarding example',now(),now()+interval '1 day','published-laboratory-fixture') RETURNING id",[i.org,asset.id,snap.id,i.actor]);
   await audit(c,i.org,i.actor,'engagement.authorized',grant.id);
   const m=await createMission(c,i,{title:'Example assessment',objective:'Review the laboratory container fixture and record evidence for each control.',engagement_id:grant.id,agent_id:agent.id});
   await audit(c,i.org,i.actor,'onboarding.example_created',m.id);return {mission:m.id,asset:asset.id,grant:grant.id};
  })
 }
}
