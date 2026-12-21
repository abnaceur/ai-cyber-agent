import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Query,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,hash,one,Tx,uuid} from './store';

export type AssessedRule={rule:string,passed:boolean,state:string|null,reviewer:string|null};
export type FrameworkControl={rule:string,control_id:string,title:string,expected:boolean,rules:string[],result:string,reason:string|null,
 evidence_id:string|null,reviewers:string[],exception:{id:string,reason:string,approved_by:string,expires_at:string}|null};
const gap=(s:string|null)=>s==='CONFIRMED'||s==='REMEDIATION_IN_PROGRESS';

/**
 * F-073: assess one framework version through its mapped baseline rules. Controls without a mapping, or whose mapped
 * rules were not all observed, stay UNASSESSED. Only approved, unexpired exceptions turn a reviewed gap into EXCEPTED.
 */
export async function assessFramework(c:Tx,framework:string,version:string,assetId:string,evidenceId:string|null,observed:AssessedRule[]){
 const rows=(await c.query(`SELECT fc.id,fc.control_id,fc.title,fc.source_url,fc.license,fc.sha256,coalesce(array_agg(cm.rule ORDER BY cm.rule) FILTER (WHERE cm.rule IS NOT NULL),'{}') rules
   FROM framework_control fc LEFT JOIN control_mapping cm ON cm.control_id=fc.id WHERE fc.framework=$1 AND fc.version=$2 GROUP BY fc.id ORDER BY fc.control_id`,[framework,version])).rows;
 check(rows.length,'No controls are ingested for this framework version');
 const exceptions=new Map((await c.query(`SELECT x.id,x.control_id,x.reason,x.expires_at,u.email approved_by FROM compliance_exception x JOIN account u ON u.id=x.decided_by
   WHERE x.asset_id=$1 AND x.status='APPROVED' AND x.expires_at>now()`,[assetId])).rows.map(x=>[x.control_id,x]));
 const byRule=new Map(observed.map(o=>[o.rule,o]));
 const controls:FrameworkControl[]=rows.map(r=>{
  const found=r.rules.map((x:string)=>byRule.get(x)).filter(Boolean) as AssessedRule[];
  let result='UNASSESSED',reason:string|null=null;
  if(!r.rules.length)reason='No baseline rule is mapped to this control';
  else if(found.some(o=>!o.passed&&gap(o.state)))result='GAP';
  else if(found.length<r.rules.length)reason=found.length?'Only some mapped rules were assessed':'The mapped rules were not assessed in this evidence';
  else if(found.some(o=>!o.passed&&o.state!=='FALSE_POSITIVE'))result='PENDING_REVIEW';
  else result='PASS';
  const x=result==='GAP'?exceptions.get(r.id):undefined;
  if(x)result='EXCEPTED';
  return {rule:r.control_id+' '+r.title,control_id:r.control_id,title:r.title,expected:true,rules:r.rules,result,reason,evidence_id:found.length?evidenceId:null,
   reviewers:[...new Set(found.filter(o=>o.reviewer&&(gap(o.state)||o.state==='FALSE_POSITIVE')).map(o=>o.reviewer!))],
   exception:x?{id:x.id,reason:x.reason,approved_by:x.approved_by,expires_at:new Date(x.expires_at).toISOString()}:null};
 });
 const totals=Object.fromEntries(['PASS','GAP','EXCEPTED','PENDING_REVIEW','UNASSESSED'].map(k=>[k,controls.filter(x=>x.result===k).length]));
 // The catalog digest lets a reader confirm which control text and mappings the result used.
 const catalog_sha256=hash(JSON.stringify(rows.map(r=>[r.control_id,r.sha256,r.rules])));
 return {name:framework,version,source_url:rows[0].source_url,license:rows[0].license,catalog_sha256,controls,totals,
  scope:'Controls are assessed only through mapped baseline rules on the supplied snapshot. Unmapped or unobserved controls are unassessed. This is not a certification.'};
}

/** Rules observed in one evidence record, with the member who last reviewed each finding. */
export async function observedRules(c:Tx,evidenceId:string):Promise<AssessedRule[]>{
 return (await c.query(`SELECT o.rule,o.passed,h.state,u.email reviewer FROM observation o
   LEFT JOIN LATERAL (SELECT * FROM finding_history WHERE observation_id=o.id ORDER BY created_at DESC,id LIMIT 1) h ON true LEFT JOIN account u ON u.id=h.actor
   WHERE o.evidence_id=$1`,[evidenceId])).rows;
}

const framework=z.string().trim().min(1).max(120),version=z.string().trim().min(1).max(60);
@Controller()
export class Compliance {
 @Permit('workspace.read') @Get('assets/:id/compliance') async assess(@Req() req:Request,@Param('id') id:string,@Query('framework') f:string,@Query('version') v:string){
  const q={framework:framework.parse(f),version:version.parse(v)};
  return authTx(req,'workspace.read',async c=>{
   await one(c,'SELECT id FROM asset WHERE id=$1',[uuid.parse(id)]);
   const e=(await c.query(`SELECT e.id,e.created_at FROM evidence e JOIN mission m ON m.id=e.mission_id WHERE e.asset_id=$1 AND m.state='COMPLETED' AND e.purged_at IS NULL ORDER BY e.created_at DESC LIMIT 1`,[id])).rows[0];
   const result=await assessFramework(c,q.framework,q.version,id,e?.id??null,e?await observedRules(c,e.id):[]);
   return {...result,asset_id:id,evidence_id:e?.id??null,assessed_at:e?.created_at??null};
  })
 }
 @Permit('workspace.read') @Get('compliance/exceptions') async list(@Req() req:Request){
  return authTx(req,'workspace.read',async c=>(await c.query(`SELECT x.id,x.status,x.reason,x.expires_at,x.created_at,x.decided_at,fc.framework,fc.version,fc.control_id,fc.title,a.name asset,x.asset_id,
    r.email requested_by,d.email decided_by,(x.status='APPROVED' AND x.expires_at<=now()) expired FROM compliance_exception x JOIN framework_control fc ON fc.id=x.control_id JOIN asset a ON a.id=x.asset_id
    JOIN account r ON r.id=x.requested_by LEFT JOIN account d ON d.id=x.decided_by ORDER BY x.created_at DESC LIMIT 250`)).rows)
 }
 @Permit('finding.review') @Post('compliance/exceptions') async request(@Req() req:Request,@Body() body:unknown){
  const v=z.object({control_id:uuid,asset_id:uuid,reason:z.string().trim().min(10).max(1000),expires_at:z.iso.datetime()}).strict().parse(body);
  const expires=Date.parse(v.expires_at);check(expires>Date.now()&&expires<=Date.now()+366*86400000,'Exceptions expire within one year');
  return authTx(req,'finding.review',async(c,i)=>{
   await one(c,'SELECT id FROM framework_control WHERE id=$1',[v.control_id]);await one(c,'SELECT id FROM asset WHERE id=$1',[v.asset_id]);
   check(!(await c.query("SELECT 1 FROM compliance_exception WHERE control_id=$1 AND asset_id=$2 AND status IN ('PENDING','APPROVED')",[v.control_id,v.asset_id])).rowCount,'An exception is already open for this control and asset');
   const x=await one(c,'INSERT INTO compliance_exception(org,control_id,asset_id,reason,requested_by,expires_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,status',[i.org,v.control_id,v.asset_id,v.reason,i.actor,v.expires_at]);
   await audit(c,i.org,i.actor,'compliance.exception_requested',x.id);return x;
  })
 }
 @Permit('policy.manage') @Post('compliance/exceptions/:id/decision') async decide(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({decision:z.enum(['APPROVED','REJECTED'])}).strict().parse(body);
  return authTx(req,'policy.manage',async(c,i)=>{
   const x=await one(c,'SELECT * FROM compliance_exception WHERE id=$1 FOR UPDATE',[uuid.parse(id)]);
   check(x.status==='PENDING','This exception has already been decided');check(String(x.requested_by)!==String(i.actor),'A different member must decide this exception');
   await c.query('UPDATE compliance_exception SET status=$2,decided_by=$3,decided_at=now() WHERE id=$1',[id,v.decision,i.actor]);
   await audit(c,i.org,i.actor,'compliance.exception_'+v.decision.toLowerCase(),id);return {status:v.decision};
  })
 }
 @Permit('policy.manage') @Post('compliance/exceptions/:id/revoke') async revoke(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'policy.manage',async(c,i)=>{
   await one(c,"UPDATE compliance_exception SET status='REVOKED',decided_at=now(),decided_by=coalesce(decided_by,$2) WHERE id=$1 AND status='APPROVED' RETURNING id",[uuid.parse(id),i.actor]);
   await audit(c,i.org,i.actor,'compliance.exception_revoked',id);return {status:'REVOKED'};
  })
 }
}
