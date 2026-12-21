import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req,Res} from '@nestjs/common';
import type {Request,Response} from 'express';
import PDFDocument from 'pdfkit';
import {audit,authTx,check,one,permits,requirePermission,transaction,uuid,who,type Tx} from './store';

import {z} from 'zod';
import {catalog} from './execution';
import {isArtifact,isLinuxSnapshot} from './artifacts';
import {ReportDocument, Observation, executive, compliance, reportLines} from './report-sections';
import {assessFramework,observedRules} from './compliance';
import {findingScore} from './intelligence-kb';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export type ReportKind='technical'|'executive'|'compliance';
// Draft a report version for a completed mission. The control plane drafts requested deliverables with no actor.
export async function draftReport(c:Tx,org:string,actor:string|null,id:string,kind:ReportKind,selected?:{name:string,version:string}){
   const m=await one(c,`SELECT m.title,m.objective,a.kind asset_kind,a.id asset_id,a.name scope,g.reference AS "authorization",ag.name agent,s.sha256,e.id evidence_id,e.created_at assessed_at
   FROM mission m JOIN asset a ON m.asset_id=a.id JOIN engagement g ON g.id=m.engagement_id JOIN agent ag ON ag.id=m.agent_id JOIN evidence e ON e.mission_id=m.id JOIN snapshot s ON s.id=e.snapshot_id
   WHERE m.id=$1 AND m.state='COMPLETED'`,[uuid.parse(id)]);
   const observations=(await c.query(`SELECT o.rule,o.expected,o.actual,o.passed,f.title,f.severity,h.state,f.guidance FROM observation o
   LEFT JOIN LATERAL (SELECT * FROM finding_history WHERE observation_id=o.id ORDER BY created_at DESC,id LIMIT 1) h ON true LEFT JOIN finding f ON f.id=h.finding_id
   WHERE o.evidence_id=$1 ORDER BY o.rule`,[m.evidence_id])).rows;
   const {asset_kind,asset_id,...fields}=m;
   const d:ReportDocument={...fields,kind,observations,limitations:'Offline review of the supplied snapshot. Results describe declared settings at collection time. Pending review denotes an unconfirmed observation. No live infrastructure was assessed.'};
   if(kind==='executive'){
    // F-074: business impact uses recorded asset context and published scores for the confirmed gaps only.
    const reviewed=(await c.query(`SELECT f.id,f.rule FROM finding f JOIN observation o ON o.id=f.observation_id WHERE o.evidence_id=$1 AND f.state IN ('CONFIRMED','REMEDIATION_IN_PROGRESS')`,[m.evidence_id])).rows;
    const ctx=(await c.query(`SELECT max(criticality) criticality,bool_or(exposure='external') external,count(*)::int recorded FROM finding_context WHERE finding_id=ANY($1::uuid[])`,[reviewed.map(r=>r.id)])).rows[0];
    const scores:Record<string,number|null>={};for(const r of reviewed)scores[r.rule]=(await findingScore(c,r.id)).score;
    d.summary=executive(observations,{criticality:ctx.recorded?ctx.criticality:null,external:ctx.recorded?ctx.external:null,scores});
   }
   // Keep host baselines independent of each other and of the version 1 general baseline.
   if(kind==='compliance')d.framework=selected?await assessFramework(c,selected.name,selected.version,asset_id,m.evidence_id,await observedRules(c,m.evidence_id))
    :compliance(d,Object.fromEntries(Object.entries(await catalog()).filter(([group])=>
     group===asset_kind||(!isLinuxSnapshot(asset_kind)&&!isLinuxSnapshot(group)&&!isArtifact(group)))));
   const r=await one(c,'INSERT INTO report(org,mission_id,version,document) SELECT $1,$2,coalesce(max(version),0)+1,$3 FROM report WHERE mission_id=$2 RETURNING id,version',[org,id,d]);
   await audit(c,org,actor,'report.generated',r.id);return r
}
@Controller()
export class Reports {
 @Permit('report.generate') @Post('missions/:id/reports') async generate(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const {kind,framework}=z.object({kind:z.enum(['technical','executive','compliance']).default('technical'),
   framework:z.object({name:z.string().trim().min(1).max(120),version:z.string().trim().min(1).max(60)}).strict().optional()}).strict().parse(body??{});
  check(!framework||kind==='compliance','A framework applies only to compliance reports');
  return authTx(req,'report.generate',async(c,i)=>draftReport(c,i.org,i.actor,id,kind,framework))
 }
 @Permit('report.publish') @Post('reports/:id/publish') async publish(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'report.publish',async(c,i)=>{const r=await one(c,'SELECT document FROM report WHERE id=$1',[uuid.parse(id)]);
   check(r.document.observations.every((v:Observation)=>v.passed||['CONFIRMED','REMEDIATION_IN_PROGRESS','FALSE_POSITIVE'].includes(v.state??'')),'Review each gap and generate a fresh report before publication');
   await c.query('UPDATE report SET published=true WHERE id=$1',[id]);await audit(c,i.org,i.actor,'report.published',id);return {ok:true}
  })
 }
 @Permit('report.read') @Get('reports/:id/export/:format') async download(@Req() req:Request,@Param('id') id:string,@Param('format') format:string,@Res() res:Response){
  const i=await who(req);const portal=permits(i,'portal.read');if(!portal)requirePermission(i,'report.read');
  const report=await transaction(async c=>{
   const r=await one(c,'SELECT * FROM report WHERE id=$1 AND (published OR $2)',[uuid.parse(id),!portal]);await audit(c,i.org,i.actor,'report.downloaded',id);return r
  },i.org);
  check(['json','pdf','html','csv'].includes(format),'Unknown report format');
  res.attachment('aegis-'+id.slice(0,8)+'-v'+report.version+'.'+format);
  const d:ReportDocument=report.document;
  const heading=(d.kind??'technical')+' assessment';
  if(format==='json')return res.json(d);
  if(format==='csv'){
   const cell=(x:unknown)=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
   if(d.framework)return res.type('text/csv').send(['rule,expected,result,evidence_id,mapped_rules,reason,reviewers,exception_approved_by,exception_expires_at',...d.framework.controls.map(c=>[c.rule,c.expected,c.result,c.evidence_id,
    (c.rules??[]).join(' '),c.reason,(c.reviewers??[]).join(' '),c.exception?.approved_by,c.exception?.expires_at].map(cell).join(','))].join('\r\n'));
   if(d.summary)return res.type('text/csv').send(['metric,value',...Object.entries(d.summary).filter(([k])=>k!=='priorities').map(([k,v])=>[k,v].map(cell).join(',')),...d.summary.priorities.map(p=>[p.rule,p.remediation].map(cell).join(','))].join('\r\n'));
   const fields=['rule','expected','actual','passed','severity','state','guidance'] as const;
   return res.type('text/csv').send([fields.join(','),...d.observations.map(o=>fields.map(k=>cell(o[k])).join(','))].join('\r\n'))
  }
  if(format==='html')return res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><title>Assessment report</title><h1>'+escape(heading)+'</h1>'+reportLines(d).map(l=>'<p>'+escape(l)+'</p>').join('')+'</html>');
  const pdf=new PDFDocument({size:'A4',margin:48,info:{Title:d.title,Author:'AEGIS NODE'}});
  res.type('application/pdf');pdf.pipe(res);pdf.fillColor('#125d55').fontSize(12).text('AEGIS NODE  /  '+heading.toUpperCase());pdf.moveDown();
  pdf.fillColor('#152438').fontSize(22).text(d.title);pdf.moveDown();pdf.fontSize(11);
  for(const line of reportLines(d).slice(1))pdf.text(line||' ');pdf.end();
 }
 @Permit('portal.read') @Get('portal') async portal(@Req() req:Request){
  return authTx(req,'portal.read',async(c,i)=>({user:i,reports:(await c.query("SELECT r.id,m.title,COALESCE(document->>'kind','technical') kind,r.version,r.created_at FROM report r JOIN mission m ON m.id=r.mission_id WHERE published ORDER BY r.created_at DESC LIMIT 250")).rows,
   reviewed:(await c.query(`WITH publications AS (
     SELECT DISTINCT ON (mission_id) mission_id,document,created_at FROM report WHERE published ORDER BY mission_id,version DESC
   ) SELECT p.mission_id,p.document->>'scope' asset,p.document->>'title' mission,gap->>'rule' rule,
     gap->>'severity' severity,gap->>'state' state,gap->>'guidance' remediation,p.created_at published_version_created
     FROM publications p CROSS JOIN LATERAL jsonb_array_elements(p.document->'observations') gap
     WHERE gap->>'state' IN ('CONFIRMED','REMEDIATION_IN_PROGRESS') ORDER BY p.created_at DESC,gap->>'rule' LIMIT 250`)).rows,
   assessments:(await c.query(`SELECT m.id,m.title,m.state,a.name asset,m.created_at,m.finished_at FROM mission m
     JOIN asset a ON a.id=m.asset_id ORDER BY m.created_at DESC LIMIT 250`)).rows,
   assets:(await c.query('SELECT a.id,name,kind,s.id snapshot_id,s.sha256 FROM asset a JOIN LATERAL(SELECT id,sha256 FROM snapshot WHERE asset_id=a.id ORDER BY created_at DESC LIMIT 1)s ON true ORDER BY name')).rows,
   engagements:(await c.query('SELECT id,reference,asset_id,expires,revoked FROM engagement ORDER BY created_at DESC')).rows}))
 }
}
