import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Query,Req} from '@nestjs/common';
import type {Request} from 'express';
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {audit,authTx,check,hash,label,one,uuid} from './store';
import {indexDocument,observables,recordAlertObservables} from './intelligence-kb';
import {scenarios} from './laboratory';

const dataset=readFileSync('laboratory/scenarios/session-monitoring-v1.json','utf8');
const scenario=z.object({id:label,name:label,datasetVersion:label,description:z.string(),events:z.array(z.object({id:label,offsetSeconds:z.int(),type:label,expectedAlert:z.boolean()}))}).parse(JSON.parse(dataset));
const rights=z.enum(['original','public-domain','permitted-excerpt']);
@Controller()
export class Defense{
 @Permit('message.create') @Post('notifications/:id/acknowledge') async ack(@Req() req:Request,@Param('id') id:string){return authTx(req,'message.create',async(c,i)=>{await one(c,'UPDATE notification SET acknowledged=true WHERE id=$1 RETURNING id',[uuid.parse(id)]);await audit(c,i.org,i.actor,'notification.acknowledged',id);return {ok:true}})}
 @Permit('workspace.read') @Get('laboratory/scenario') async scenario(@Req() req:Request){return authTx(req,'workspace.read',async()=>({...scenario,digest:hash(dataset)}))}
 @Permit('mission.create') @Post('laboratory/evaluations') async evaluate(@Req() req:Request,@Body() body:unknown){
  // F-057: any library scenario may be evaluated; the original account scenario stays the default.
  const {observed,scenario_id}=z.object({observed:z.array(label).max(200),scenario_id:label.default('session-monitoring-v1')}).strict().parse(body);
  const chosen=scenarios.get(scenario_id);check(chosen,'Unknown scenario');const scenario=chosen,dataset=chosen.sha256;
  check(new Set(observed).size===observed.length&&observed.every(id=>scenario.events.some(e=>e.id===id)),'Use unique event IDs from the selected scenario');
  return authTx(req,'mission.create',async(c,i)=>{
   const metrics={detected:0,missed:0,unexpected:0,quiet:0};
   for(const e of scenario.events){const seen=observed.includes(e.id);metrics[e.expectedAlert?(seen?'detected':'missed'):(seen?'unexpected':'quiet')]++}
   const r=await one(c,'INSERT INTO coverage_run(org,scenario,version,dataset_hash,observed,metrics,actor) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[i.org,scenario.name,scenario.datasetVersion,dataset,JSON.stringify(observed),metrics,i.actor]);await audit(c,i.org,i.actor,'laboratory.evaluated',r.id);return r
  })
 }
 @Permit('asset.create') @Post('alerts') async ingest(@Req() req:Request,@Body() body:unknown){
  const v=z.object({source:label,event_id:label,asset_id:uuid,title:label,severity:z.enum(['LOW','MEDIUM','HIGH','CRITICAL']),observed_at:z.iso.datetime(),observables:observables.optional()}).strict().parse(body);
  return authTx(req,'asset.create',async(c,i)=>{await one(c,'SELECT id FROM asset WHERE id=$1',[v.asset_id]);
   const existing=(await c.query('SELECT * FROM alert WHERE source=$1 AND event_id=$2',[v.source,v.event_id])).rows[0];
   if(existing){check(existing.asset_id===v.asset_id&&existing.title===v.title&&existing.severity===v.severity&&existing.observed_at.getTime()===Date.parse(v.observed_at),'Event ID reused with different data');return existing}
   const a=await one(c,'INSERT INTO alert(org,source,event_id,asset_id,title,severity,observed_at) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[i.org,v.source,v.event_id,v.asset_id,v.title,v.severity,v.observed_at]);await audit(c,i.org,i.actor,'security.alert.received',a.id);
   // F-054: observables are data; matching only records citations to currently valid indicators.
   const matched=v.observables?.length?await recordAlertObservables(c,i.org,a.id,v.observables):0;
   if(matched)await audit(c,i.org,i.actor,'security.indicator_matched',a.id);
   return {...a,indicator_matches:matched}
  })
 }
 @Permit('finding.review') @Post('alerts/:id/investigate') async investigate(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'finding.review',async(c,i)=>{const a=await one(c,'SELECT * FROM alert WHERE id=$1',[uuid.parse(id)]);if(a.incident_id)return {id:a.incident_id};
   const ticket=await one(c,'INSERT INTO incident(org,title,owner) VALUES($1,$2,$3) RETURNING id',[i.org,a.title,i.actor]);await c.query("INSERT INTO incident_event(org,incident_id,kind,body,actor) VALUES($1,$2,'OPENED',$3,$4)",[i.org,ticket.id,a.title,i.actor]);await c.query("UPDATE alert SET incident_id=$2,state='INVESTIGATING' WHERE id=$1",[id,ticket.id]);await audit(c,i.org,i.actor,'incident.opened',ticket.id);return ticket
  })
 }
 @Permit('finding.review') @Post('incidents/:id/close') async close(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  // F-059: closure records the resolution and a summary decision, and closes every linked alert.
  const v=z.object({resolution:z.enum(['TRUE_POSITIVE','FALSE_POSITIVE','BENIGN']),summary:z.string().trim().min(3).max(2000)}).strict().parse(body);
  return authTx(req,'finding.review',async(c,i)=>{await one(c,"UPDATE incident SET state='CLOSED',resolution=$2,closed_at=now(),closed_by=$3 WHERE id=$1 AND state='OPEN' RETURNING id",[uuid.parse(id),v.resolution,i.actor]);
   await c.query("INSERT INTO incident_event(org,incident_id,kind,body,actor) VALUES($1,$2,'CLOSED',$3,$4)",[i.org,id,v.resolution+': '+v.summary,i.actor]);
   await c.query("UPDATE alert SET state='CLOSED' WHERE incident_id=$1",[id]);await audit(c,i.org,i.actor,'incident.closed',id);return {ok:true,resolution:v.resolution}})
 }
 @Permit('agent.configure') @Post('knowledge') async add(@Req() req:Request,@Body() body:unknown){
  const v=z.object({title:label,source_url:z.url({protocol:/^https$/}).max(512),body:z.string().min(5).max(8000),source_version:label,published_at:z.iso.datetime(),license:rights}).strict().parse(body);
  return authTx(req,'agent.configure',async(c,i)=>{const digest=hash(v.body);
   const old=(await c.query('SELECT id,sha256 FROM knowledge_document WHERE source_url=$1 AND source_version=$2',[v.source_url,v.source_version])).rows[0];
   if(old){check(old.sha256===digest,'Source version already has different content');return old}
   const doc=await one(c,'INSERT INTO knowledge_document(org,title,source_url,body,source_version,published_at,license,sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,sha256',[i.org,v.title,v.source_url,v.body,v.source_version,v.published_at,v.license,digest]);await indexDocument(c,i.org,doc.id,v.title,v.body);await audit(c,i.org,i.actor,'knowledge.ingested',doc.id);return doc
  })
 }
 @Permit('workspace.read') @Get('knowledge/search') async search(@Req() req:Request,@Query('q') query:string){const q=label.parse(query);return authTx(req,'workspace.read',async c=>(await c.query("SELECT id,title,source_url,source_version,sha256,body FROM knowledge_document WHERE to_tsvector('english',title || ' ' || body) @@ plainto_tsquery('english',$1) ORDER BY created_at DESC LIMIT 20",[q])).rows)}
}
