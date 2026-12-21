import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,Identity,one,permits,Tx,uuid} from './store';

/**
 * F-025: the memory an agent receives as context for a mission. Professional lessons and reviewed long-term lessons
 * always qualify; mission and working memory only for the mission they belong to. Expired, deleted, unreviewed
 * long-term and other agents' memory never qualify.
 */
export async function selectContext(c:Tx,org:string,agentId:string,missionId:string){
 const rows=(await c.query(`SELECT m.id,m.revision,m.category,
   CASE m.category WHEN 'PROFESSIONAL' THEN 'Professional catalog lesson' WHEN 'LONG_TERM' THEN 'Reviewed long-term lesson' ELSE 'Belongs to this mission' END reason
   FROM agent_memory m JOIN memory_revision r ON r.memory_id=m.id AND r.revision=m.revision
   WHERE m.agent_id=$1 AND m.expires_at>now() AND (m.category='PROFESSIONAL' OR (m.category='LONG_TERM' AND r.reviewer IS NOT NULL) OR (m.category IN ('MISSION','WORKING') AND m.mission_id=$2))
   ORDER BY array_position(ARRAY['LONG_TERM','PROFESSIONAL','MISSION','WORKING'],m.category),r.created_at DESC LIMIT 20`,[agentId,missionId])).rows;
 for(const r of rows)await c.query('INSERT INTO mission_context(org,mission_id,memory_id,revision,category,reason) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[org,missionId,r.id,r.revision,r.category,r.reason]);
 return rows.length;
}

/** Members with mission.approve manage any mission; otherwise the caller must be an active participant with one of the roles. */
async function seat(c:Tx,i:Identity,mission:string,roles:string[]){
 const p=(await c.query('SELECT id,role FROM mission_participant WHERE mission_id=$1 AND actor=$2 AND removed_at IS NULL',[mission,i.actor])).rows[0];
 check(p&&roles.includes(p.role)||permits(i,'mission.approve'),'Only mission participants can do this');
 return p as {id:string,role:string}|undefined;
}
const kinds=['NOTE','PROPOSAL','CLARIFICATION_REQUEST','CLARIFICATION','REVIEW_REQUEST'] as const;
// Proposals describe follow-up work for people to decide. Approvals, grants, roles and scope are not proposable.
const proposalActions=['reassess','remediate','escalate_to_incident','request_evidence','close_finding'] as const;

@Controller()
export class Collaboration {
 @Permit('workspace.read') @Get('missions/:id/context') async context(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);
   return (await c.query(`SELECT x.memory_id,x.revision,x.category,x.reason,x.created_at,r.content FROM mission_context x JOIN memory_revision r ON r.memory_id=x.memory_id AND r.revision=x.revision
     WHERE x.mission_id=$1 ORDER BY array_position(ARRAY['LONG_TERM','PROFESSIONAL','MISSION','WORKING'],x.category)`,[id])).rows})
 }
 // ---------- F-027 participants ----------
 @Permit('workspace.read') @Get('missions/:id/participants') async participants(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);
   return (await c.query(`SELECT p.id,p.role,p.actor,p.agent_id,coalesce(u.email,a.name) name,CASE WHEN p.actor IS NULL THEN 'agent' ELSE 'member' END kind,p.created_at
     FROM mission_participant p LEFT JOIN account u ON u.id=p.actor LEFT JOIN agent a ON a.id=p.agent_id WHERE p.mission_id=$1 AND p.removed_at IS NULL ORDER BY p.created_at`,[id])).rows})
 }
 @Permit('message.create') @Get('missions/:id/candidates') async candidates(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'message.create',async(c,i)=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);
   const members=(await c.query('SELECT x.actor id,u.email name FROM membership x JOIN account u ON u.id=x.actor WHERE x.org=$1 AND NOT EXISTS(SELECT 1 FROM mission_participant p WHERE p.mission_id=$2 AND p.actor=x.actor AND p.removed_at IS NULL) ORDER BY u.email',[i.org,id])).rows;
   const agents=(await c.query("SELECT a.id,a.name FROM agent a WHERE a.lifecycle='ACTIVE' AND NOT EXISTS(SELECT 1 FROM mission_participant p WHERE p.mission_id=$1 AND p.agent_id=a.id AND p.removed_at IS NULL) ORDER BY a.name",[id])).rows;
   return {members,agents};
  })
 }
 @Permit('message.create') @Post('missions/:id/participants') async invite(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({actor:uuid.optional(),agent_id:uuid.optional(),role:z.enum(['CONTRIBUTOR','OBSERVER'])}).strict().refine(x=>!!x.actor!==!!x.agent_id,'Choose one member or one agent').parse(body);
  return authTx(req,'message.create',async(c,i)=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);await seat(c,i,id,['OWNER']);
   if(v.actor)check((await c.query('SELECT 1 FROM membership WHERE org=$1 AND actor=$2',[i.org,v.actor])).rowCount,'Participants must be members of this organization');
   else await one(c,"SELECT id FROM agent WHERE id=$1 AND lifecycle<>'RETIRED'",[v.agent_id]);
   check(!(await c.query('SELECT 1 FROM mission_participant WHERE mission_id=$1 AND removed_at IS NULL AND (actor=$2 OR agent_id=$3)',[id,v.actor??null,v.agent_id??null])).rowCount,'Already a participant');
   const p=await one(c,'INSERT INTO mission_participant(org,mission_id,actor,agent_id,role,added_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[i.org,id,v.actor??null,v.agent_id??null,v.role,i.actor]);
   await audit(c,i.org,i.actor,'mission.participant_added',id);return p;
  })
 }
 @Permit('message.create') @Post('missions/:id/participants/:pid/remove') async remove(@Req() req:Request,@Param('id') id:string,@Param('pid') pid:string){
  return authTx(req,'message.create',async(c,i)=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);await seat(c,i,id,['OWNER']);
   const p=await one(c,'SELECT role FROM mission_participant WHERE id=$1 AND mission_id=$2 AND removed_at IS NULL FOR UPDATE',[uuid.parse(pid),id]);check(p.role!=='OWNER','The owner stays on the mission');
   await c.query('UPDATE mission_participant SET removed_at=now() WHERE id=$1',[pid]);await audit(c,i.org,i.actor,'mission.participant_removed',id);return {removed:true};
  })
 }
 // ---------- F-026 / F-027 typed messages ----------
 @Permit('workspace.read') @Get('missions/:id/messages') async messages(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);
   return (await c.query(`SELECT msg.*,coalesce(a.name,u.email) author,r.email resolved_by FROM message msg LEFT JOIN agent a ON a.id=msg.agent_id LEFT JOIN account u ON u.id=msg.actor LEFT JOIN account r ON r.id=msg.resolved_by
     WHERE msg.mission_id=$1 ORDER BY msg.created_at,msg.id`,[id])).rows})
 }
 @Permit('message.create') @Post('missions/:id/messages') async post(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({kind:z.enum(kinds).default('NOTE'),body:z.string().trim().min(1).max(2000),evidence_ids:z.array(uuid).max(10).default([]),reply_to:uuid.optional(),addressee:uuid.optional(),
   proposal:z.object({action:z.enum(proposalActions),finding_id:uuid.optional()}).strict().optional()}).strict()
   .refine(x=>(x.kind==='PROPOSAL')===!!x.proposal,'Proposals carry exactly one proposed action')
   .refine(x=>x.kind!=='CLARIFICATION'||!!x.reply_to,'A clarification answers a request').refine(x=>x.kind!=='REVIEW_REQUEST'||!!x.addressee,'Address the review request to a participant').parse(body);
  return authTx(req,'message.create',async(c,i)=>{await one(c,'SELECT id FROM mission WHERE id=$1',[uuid.parse(id)]);await seat(c,i,id,['OWNER','CONTRIBUTOR']);
   // Evidence references are checked against this mission; anything else, including another tenant's IDs, is refused.
   if(v.evidence_ids.length){const ok=(await c.query('SELECT count(*)::int n FROM evidence WHERE mission_id=$1 AND id=ANY($2::uuid[])',[id,v.evidence_ids])).rows[0].n;check(ok===new Set(v.evidence_ids).size,'Evidence must belong to this mission')}
   if(v.proposal?.finding_id)await one(c,'SELECT f.id FROM finding f JOIN mission m ON m.asset_id=f.asset_id WHERE f.id=$1 AND m.id=$2',[v.proposal.finding_id,id]);
   if(v.reply_to){const parent=await one(c,'SELECT kind,status FROM message WHERE id=$1 AND mission_id=$2',[v.reply_to,id]);
    if(v.kind==='CLARIFICATION')check(parent.kind==='CLARIFICATION_REQUEST'&&parent.status==='OPEN','Answer an open clarification request')}
   if(v.addressee)await one(c,'SELECT id FROM mission_participant WHERE id=$1 AND mission_id=$2 AND removed_at IS NULL',[v.addressee,id]);
   const open=['PROPOSAL','CLARIFICATION_REQUEST','REVIEW_REQUEST'].includes(v.kind)?'OPEN':null;
   const m=await one(c,'INSERT INTO message(org,mission_id,actor,body,kind,evidence_ids,reply_to,proposal,addressee,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,kind,status',
    [i.org,id,i.actor,v.body,v.kind,v.evidence_ids,v.reply_to??null,v.proposal??null,v.addressee??null,open]);
   if(v.kind==='CLARIFICATION')await c.query("UPDATE message SET status='ANSWERED',resolved_by=$2,resolved_at=now() WHERE id=$1",[v.reply_to,i.actor]);
   await audit(c,i.org,i.actor,v.kind==='REVIEW_REQUEST'?'message.review_requested':'message.created',m.id);return m;
  })
 }
 /** Decide a proposal or review request. Accepting records the decision only; it never performs the proposed action. */
 @Permit('message.create') @Post('messages/:id/resolve') async resolve(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({decision:z.enum(['ACCEPTED','DECLINED'])}).strict().parse(body);
  return authTx(req,'message.create',async(c,i)=>{const m=await one(c,'SELECT * FROM message WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(['PROPOSAL','REVIEW_REQUEST'].includes(m.kind)&&m.status==='OPEN','Only open proposals and review requests can be decided');
   check(String(m.actor)!==String(i.actor),'A different participant must decide');
   const p=await seat(c,i,m.mission_id,['OWNER','CONTRIBUTOR']);
   if(m.kind==='REVIEW_REQUEST'&&!permits(i,'mission.approve'))check(p?.id===m.addressee,'Only the addressed participant can answer this review request');
   await c.query('UPDATE message SET status=$2,resolved_by=$3,resolved_at=now() WHERE id=$1',[id,v.decision,i.actor]);
   await audit(c,i.org,i.actor,'message.'+v.decision.toLowerCase(),id);return {status:v.decision};
  })
 }
}
