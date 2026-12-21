import {Permit} from './authorization';
import {Body, Controller, Delete, Get, Param, Post, Query, Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit, authTx, check, one, uuid} from './store';

// These public lessons are authored by the platform. Professional memory cannot
// accept free-form customer material or be promoted from private categories.
const lessons = [
  'Verify source bytes against the recorded evidence digest before review.',
  'Treat a model interpretation as a proposal for independent validation.',
  'Reassess the corrected configuration under a current revision-specific grant.'
];
const content = z.string().trim().min(1).max(2000);
const category = z.enum(['WORKING','MISSION','PROFESSIONAL','LONG_TERM']);
const current = `SELECT m.id,m.agent_id,m.category,m.mission_id,m.evidence_id,m.expires_at,m.revision,
  r.content,r.author,r.reviewer,r.created_at FROM agent_memory m JOIN memory_revision r
  ON r.memory_id=m.id AND r.revision=m.revision WHERE m.expires_at>now()`;

@Controller()
export class Memory {
  @Permit('workspace.read') @Get('agents/:id/memory')
  list(@Req() req:Request,@Param('id') id:string,@Query('q') search?:string){
    const q=z.string().max(120).parse(search??'');
    return authTx(req,'workspace.read',async c=>{
      await one(c,'SELECT id FROM agent WHERE id=$1',[uuid.parse(id)]);
      const items=await c.query(current+" AND m.agent_id=$1 AND strpos(lower(r.content),lower($2))>0 ORDER BY r.created_at DESC LIMIT 100",[id,q]);
      return {items:items.rows,lessons};
    });
  }
  @Permit('agent.configure') @Post('agents/:id/memory')
  add(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
    const v=z.object({category,content,days:z.int().min(1).max(365),mission_id:uuid.optional(),evidence_id:uuid.optional()}).strict().parse(body);
    return authTx(req,'agent.configure',async(c,i)=>{
      await one(c,'SELECT id FROM agent WHERE id=$1',[uuid.parse(id)]);
      if(v.category==='PROFESSIONAL'){
        check(lessons.includes(v.content)&&!v.mission_id&&!v.evidence_id,'Select a public catalog lesson');
      }else{
        check(v.mission_id,'Select a mission assigned to the agent');
        await one(c,'SELECT id FROM mission WHERE agent_id=$1 AND id=$2',[id,v.mission_id]);
        if(v.evidence_id)await one(c,'SELECT id FROM evidence WHERE mission_id=$1 AND id=$2',[v.mission_id,v.evidence_id]);
        check(v.category!=='LONG_TERM'||v.evidence_id,'Long-term lessons require supporting evidence');
      }
      const row=await one(c,`INSERT INTO agent_memory(org,agent_id,mission_id,category,evidence_id,expires_at)
        VALUES($1,$2,$3,$4,$5,now()+make_interval(days=>$6)) RETURNING id`,[i.org,id,v.mission_id,v.category,v.evidence_id,v.days]);
      await c.query('INSERT INTO memory_revision(org,memory_id,revision,author,content) VALUES($1,$2,1,$3,$4)',[i.org,row.id,i.actor,v.content]);
      await audit(c,i.org,i.actor,'memory.created',row.id);
      return row;
    });
  }
  @Permit('workspace.read') @Get('memory/:id/history')
  history(@Req() req:Request,@Param('id') id:string){
    return authTx(req,'workspace.read',async c=>{
      await one(c,'SELECT id FROM agent_memory WHERE id=$1 AND expires_at>now()',[uuid.parse(id)]);
      return (await c.query('SELECT revision,author,reviewer,content,created_at FROM memory_revision WHERE memory_id=$1 ORDER BY revision DESC',[id])).rows;
    });
  }
  @Permit('agent.configure') @Post('memory/:id/revise')
  revise(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
    const v=z.object({revision:z.int().positive(),content}).strict().parse(body);
    return authTx(req,'agent.configure',async(c,i)=>{
      const m=await one(c,'UPDATE agent_memory SET revision=revision+1 WHERE id=$1 AND revision=$2 AND expires_at>now() RETURNING revision,category',[uuid.parse(id),v.revision]);
      check(m.category!=='PROFESSIONAL'||lessons.includes(v.content),'Select a public catalog lesson');
      await c.query('INSERT INTO memory_revision(org,memory_id,revision,author,content) VALUES($1,$2,$3,$4,$5)',[i.org,id,m.revision,i.actor,v.content]);
      await audit(c,i.org,i.actor,'memory.revised',id);
      return {revision:m.revision};
    });
  }
  @Permit('finding.review') @Post('memory/:id/review')
  review(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
    const {revision}=z.object({revision:z.int().positive()}).strict().parse(body);
    return authTx(req,'finding.review',async(c,i)=>{
      await one(c,`UPDATE memory_revision r SET reviewer=$3 FROM agent_memory m WHERE m.id=$1 AND r.memory_id=m.id
        AND m.revision=$2 AND r.revision=m.revision AND r.author<>$3 AND r.reviewer IS NULL AND m.expires_at>now() RETURNING r.id`,[uuid.parse(id),revision,i.actor]);
      await audit(c,i.org,i.actor,'memory.reviewed',id);
      return {reviewed:true};
    });
  }
  @Permit('agent.configure') @Delete('memory/:id')
  remove(@Req() req:Request,@Param('id') id:string){
    return authTx(req,'agent.configure',async(c,i)=>{
      await one(c,'DELETE FROM agent_memory WHERE id=$1 RETURNING id',[uuid.parse(id)]);
      await audit(c,i.org,i.actor,'memory.removed',id);
      return {removed:true};
    });
  }
}
