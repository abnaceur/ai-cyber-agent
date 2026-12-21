// F-093 scoped API credentials and signed webhooks; F-080/F-081 per-member notification preferences.
import {Permit} from './authorization';
import {Body,Controller,ForbiddenException,Get,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {createCipheriv,randomBytes} from 'node:crypto';
import {z} from 'zod';
import {audit,authTx,check,hash,Identity,label,one,uuid} from './store';

export const credentialScopes=['workspace.read','evidence.read','report.read','auditlog.read','asset.create','mission.create','finding.review','message.create','report.generate'] as const;
// Topics that create in-app notifications (services/orchestrator/relay.py) and the subset customers receive in the portal.
export const internalTopics=['execution.stopped','policy.action.denied','report.published','security.alert.received','mission.completed','remediation.assigned','remediation.overdue','risk.review_due','ownership.requested'];
export const customerTopics=['report.published','ownership.requested'];
const topic=z.string().regex(/^(mission|report|finding|remediation|risk|security|execution|ownership|incident)(\.[a-z_]+)*(\.\*)?$/).max(80);

function key(){
 const k=process.env.WEBHOOK_KEY??'';
 if(!/^[0-9a-f]{64}$/.test(k))throw new ForbiddenException('Webhook delivery is not configured on this installation');
 return Buffer.from(k,'hex');
}
/** AES-256-GCM: iv(12) | tag(16) | ciphertext. Only the dispatcher decrypts. */
function seal(secret:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);const body=Buffer.concat([c.update(secret,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body])}
const sessionOnly=(i:Identity)=>{if(i.credential)throw new ForbiddenException('API credentials cannot manage integrations')};
const webhookUrl=z.url({protocol:/^https$/}).max(500).refine(u=>{const x=new URL(u);return !x.username&&!x.password&&!x.hash},'Use an HTTPS URL without credentials or fragment');

@Controller()
export class Integrations{
 @Permit('member.manage') @Get('integrations') async list(@Req() req:Request){
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);return {
   scopes:credentialScopes,
   credentials:(await c.query(`SELECT k.id,k.name,k.scopes,k.created_at,k.expires_at,k.last_used_at,k.revoked_at,a.email created_by,
     CASE WHEN k.revoked_at IS NOT NULL THEN 'REVOKED' WHEN k.expires_at<=now() THEN 'EXPIRED' ELSE 'ACTIVE' END status
     FROM api_credential k JOIN account a ON a.id=k.created_by ORDER BY k.created_at DESC LIMIT 100`)).rows,
   webhooks:(await c.query('SELECT id,name,url,topics,enabled,secret_version,created_at FROM webhook_endpoint ORDER BY created_at DESC LIMIT 50')).rows,
   deliveries:(await c.query('SELECT id,endpoint_id,event_id,topic,status,attempts,last_status,last_error,next_attempt_at,delivered_at,created_at FROM webhook_delivery ORDER BY created_at DESC LIMIT 100')).rows,
   configured:/^[0-9a-f]{64}$/.test(process.env.WEBHOOK_KEY??'')}})
 }
 @Permit('member.manage') @Post('integrations/credentials') async credential(@Req() req:Request,@Body() body:unknown){
  const v=z.object({name:label,scopes:z.array(z.enum(credentialScopes)).min(1).max(9),expires_days:z.int().min(1).max(365)}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);
   const token='aegis_pat_'+randomBytes(32).toString('base64url');
   const r=await one(c,`INSERT INTO api_credential(org,name,token_sha256,scopes,created_by,expires_at) VALUES($1,$2,$3,$4,$5,now()+make_interval(days=>$6)) RETURNING id,name,scopes,expires_at`,
    [i.org,v.name,hash(token),[...new Set(v.scopes)],i.actor,v.expires_days]);
   await audit(c,i.org,i.actor,'integration.credential_created',r.id);
   return {...r,token,notice:'Copy this credential now. It is not shown again.'};
  })
 }
 @Permit('member.manage') @Post('integrations/credentials/:id/revoke') async revoke(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);
   await one(c,'UPDATE api_credential SET revoked_at=now(),revoked_by=$2 WHERE id=$1 AND revoked_at IS NULL RETURNING id',[uuid.parse(id),i.actor]);
   await audit(c,i.org,i.actor,'integration.credential_revoked',id);return {revoked:true};
  })
 }
 @Permit('member.manage') @Post('integrations/webhooks') async webhook(@Req() req:Request,@Body() body:unknown){
  const v=z.object({name:label,url:webhookUrl,topics:z.array(topic).min(1).max(20)}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);
   const secret='whsec_'+randomBytes(32).toString('base64url');
   const r=await one(c,'INSERT INTO webhook_endpoint(org,name,url,topics,secret_ciphertext,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,url,topics,enabled,secret_version',
    [i.org,v.name,v.url,[...new Set(v.topics)],seal(secret),i.actor]);
   await audit(c,i.org,i.actor,'integration.webhook_created',r.id);
   return {...r,secret,notice:'Copy this signing secret now. It is not shown again.'};
  })
 }
 @Permit('member.manage') @Post('integrations/webhooks/:id/rotate') async rotate(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);
   const secret='whsec_'+randomBytes(32).toString('base64url');
   const r=await one(c,'UPDATE webhook_endpoint SET secret_ciphertext=$2,secret_version=secret_version+1 WHERE id=$1 RETURNING id,secret_version',[uuid.parse(id),seal(secret)]);
   await audit(c,i.org,i.actor,'integration.webhook_rotated',id);
   return {...r,secret,notice:'Copy this signing secret now. It is not shown again.'};
  })
 }
 @Permit('member.manage') @Post('integrations/webhooks/:id/state') async state(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({enabled:z.boolean()}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);
   await one(c,'UPDATE webhook_endpoint SET enabled_at=CASE WHEN $2 AND NOT enabled THEN now() ELSE enabled_at END,enabled=$2 WHERE id=$1 RETURNING id',[uuid.parse(id),v.enabled]);
   await audit(c,i.org,i.actor,v.enabled?'integration.webhook_enabled':'integration.webhook_disabled',id);return {enabled:v.enabled};
  })
 }
 @Permit('member.manage') @Post('integrations/deliveries/:id/replay') async replay(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'member.manage',async(c,i)=>{sessionOnly(i);
   const d=await one(c,"SELECT d.id,e.enabled FROM webhook_delivery d JOIN webhook_endpoint e ON e.id=d.endpoint_id WHERE d.id=$1 FOR UPDATE OF d",[uuid.parse(id)]);
   check(d.enabled,'Enable the endpoint before replaying deliveries');
   await c.query("UPDATE webhook_delivery SET status='PENDING',attempts=0,next_attempt_at=now(),last_error=NULL WHERE id=$1",[id]);
   await audit(c,i.org,i.actor,'integration.delivery_replayed',id);return {status:'PENDING'};
  })
 }
 // Preferences: each member mutes or restores topics in their own feed.
 @Permit('workspace.read') @Get('notifications/preferences') async preferences(@Req() req:Request){return authTx(req,'workspace.read',(c,i)=>prefs(c,i,internalTopics))}
 @Permit('workspace.read') @Post('notifications/preferences') async setPreference(@Req() req:Request,@Body() body:unknown){return authTx(req,'workspace.read',(c,i)=>setPref(c,i,body,internalTopics))}
 @Permit('portal.read') @Get('portal/notifications') async portalFeed(@Req() req:Request){
  return authTx(req,'portal.read',async(c,i)=>({
   notifications:(await c.query(`SELECT n.id,n.action,n.created_at FROM notification n WHERE n.action=ANY($1) AND NOT EXISTS(SELECT 1 FROM notification_preference p WHERE p.actor=$2 AND p.topic=n.action AND p.muted) ORDER BY n.created_at DESC LIMIT 50`,[customerTopics,i.actor])).rows,
   ...(await prefs(c,i,customerTopics))}))
 }
 @Permit('portal.read') @Post('portal/notifications/preferences') async setPortalPreference(@Req() req:Request,@Body() body:unknown){return authTx(req,'portal.read',(c,i)=>setPref(c,i,body,customerTopics))}
}
async function prefs(c:import('./store').Tx,i:Identity,topics:string[]){
 const muted=new Set((await c.query('SELECT topic FROM notification_preference WHERE actor=$1 AND muted',[i.actor])).rows.map(r=>r.topic));
 return {preferences:topics.map(t=>({topic:t,muted:muted.has(t)}))};
}
export async function setPref(c:import('./store').Tx,i:Identity,body:unknown,topics:string[]){
 const v=z.object({topic:z.string().max(80),muted:z.boolean()}).strict().parse(body);
 check(topics.includes(v.topic),'Choose one of the listed notification topics');
 await c.query(`INSERT INTO notification_preference(org,actor,topic,muted) VALUES($1,$2,$3,$4) ON CONFLICT(org,actor,topic) DO UPDATE SET muted=excluded.muted,updated_at=now()`,[i.org,i.actor,v.topic,v.muted]);
 await audit(c,i.org,i.actor,v.muted?'notification.topic_muted':'notification.topic_restored',i.actor);
 return prefs(c,i,topics);
}
