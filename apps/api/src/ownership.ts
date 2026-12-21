// F-037: ownership evidence bound to an exact asset revision with an independently reviewed validity period.
import {Permit} from './authorization';
import {Body,Controller,Get,Param,Post,Req,ServiceUnavailableException} from '@nestjs/common';
import type {Request} from 'express';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {audit,authTx,check,hash,one,Tx,uuid} from './store';
import {cancelWork} from './operations';
import {challengeName,challengeValue,checkDns} from './ownership-dns';
const maxDays={'dns-txt':90,document:365} as const;

const domain=z.string().trim().toLowerCase().max(253).regex(/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,'Enter a domain name such as example.com');
const servers=()=>(process.env.OWNERSHIP_DNS_SERVERS??'').split(',').map(s=>s.trim()).filter(Boolean);
const view=(r:any)=>({id:r.id,asset_id:r.asset_id,snapshot_id:r.snapshot_id,method:r.method,subject:r.subject,status:r.status,
 challenge:r.method==='dns-txt'?{name:challengeName(r.subject),type:'TXT',value:challengeValue(r.token)}:undefined,document_sha256:r.document_sha256??undefined,
 check_result:r.check_result??undefined,checked_at:r.checked_at??undefined,requested_by:r.requester,reviewed_by:r.reviewer??undefined,review_reason:r.review_reason??undefined,
 valid_from:r.valid_from??undefined,valid_until:r.valid_until??undefined,current:r.status==='APPROVED'&&new Date(r.valid_from)<=new Date()&&new Date(r.valid_until)>new Date(),created_at:r.created_at});

const joined=`SELECT o.*,ra.email requester,va.email reviewer FROM ownership_verification o JOIN account ra ON ra.id=o.requested_by LEFT JOIN account va ON va.id=o.reviewed_by`;
const load=async(c:Tx,id:string)=>view(await one(c,joined+' WHERE o.id=$1',[id]));
@Controller()
export class Ownership{
 @Permit('workspace.read') @Get('assets/:id/ownership') async list(@Req() req:Request,@Param('id') id:string){
  return authTx(req,'workspace.read',async c=>{await one(c,'SELECT id FROM asset WHERE id=$1',[uuid.parse(id)]);return (await c.query(joined+' WHERE o.asset_id=$1 ORDER BY o.created_at DESC LIMIT 50',[id])).rows.map(view)})
 }
 // Reviewers (including customer administrators, who use the portal) read the submitted evidence to decide.
 @Permit('grant.issue') @Get('portal/ownership') async review_queue(@Req() req:Request){
  return authTx(req,'grant.issue',async c=>(await c.query(joined.replace('SELECT o.*,','SELECT o.*,a.name asset_name,')+` JOIN asset a ON a.id=o.asset_id
   WHERE o.status IN ('PENDING','CHECKED','APPROVED') ORDER BY (o.status='APPROVED'),o.created_at DESC LIMIT 100`)).rows.map(r=>({...view(r),asset_name:r.asset_name,document:r.document??undefined})))
 }
 @Permit('asset.create') @Post('assets/:id/ownership') async request(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.discriminatedUnion('method',[
   z.object({method:z.literal('dns-txt'),subject:domain,snapshot_id:uuid.optional()}).strict(),
   z.object({method:z.literal('document'),subject:z.string().trim().min(3).max(200),document:z.string().trim().min(20).max(16384),snapshot_id:uuid.optional()}).strict()]).parse(body);
  return authTx(req,'asset.create',async(c,i)=>{
   const s=await one(c,'SELECT id FROM snapshot WHERE asset_id=$1 AND ($2::uuid IS NULL OR id=$2) ORDER BY created_at DESC LIMIT 1',[uuid.parse(id),v.snapshot_id??null]);
   const doc=v.method==='document'?v.document:null;
   const r=await one(c,`INSERT INTO ownership_verification(org,asset_id,snapshot_id,method,subject,token,document,document_sha256,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [i.org,id,s.id,v.method,v.subject,randomBytes(24).toString('base64url'),doc,doc&&hash(doc),i.actor]);
   await audit(c,i.org,i.actor,'ownership.requested',r.id);return load(c,r.id)
  })
 }
 @Permit('asset.create') @Post('ownership/:id/check') async check(@Req() req:Request,@Param('id') id:string){
  const r=await authTx(req,'asset.create',c=>one(c,"SELECT * FROM ownership_verification WHERE id=$1 AND method='dns-txt' AND status IN ('PENDING','CHECKED')",[uuid.parse(id)]));
  const configured=servers();if(!configured.length)throw new ServiceUnavailableException('DNS ownership verification is not configured on this installation');
  let result;try{result=await checkDns(r.subject,r.token,configured)}catch{throw new ServiceUnavailableException('The DNS resolvers could not be reached; nothing was recorded')}
  return authTx(req,'asset.create',async(c,i)=>{
   const u=await one(c,"UPDATE ownership_verification SET check_result=$2,checked_at=now(),status=CASE WHEN $3 THEN 'CHECKED' ELSE 'PENDING' END WHERE id=$1 AND status IN ('PENDING','CHECKED') RETURNING *",[id,result,result.matched]);
   await audit(c,i.org,i.actor,'ownership.checked.'+(result.matched?'matched':'missing'),id);return load(c,u.id)
  })
 }
 @Permit('grant.issue') @Post('ownership/:id/review') async review(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.discriminatedUnion('decision',[z.object({decision:z.literal('approve'),valid_days:z.number().int().min(1).max(365),reason:z.string().trim().min(3).max(500)}).strict(),
   z.object({decision:z.literal('reject'),reason:z.string().trim().min(3).max(500)}).strict()]).parse(body);
  return authTx(req,'grant.issue',async(c,i)=>{
   const r=await one(c,"SELECT * FROM ownership_verification WHERE id=$1 AND status IN ('PENDING','CHECKED')",[uuid.parse(id)]);
   check(r.requested_by!==i.actor,'Ownership must be reviewed by someone other than the requester');
   if(v.decision==='approve'){
    check(r.method!=='dns-txt'||r.status==='CHECKED','Check the DNS record before approving');
    check(v.valid_days<=maxDays[r.method as 'dns-txt'|'document'],'Approve '+(r.method==='dns-txt'?'DNS':'document')+' ownership for at most '+maxDays[r.method as 'dns-txt'|'document']+' days');
   }
   const u=await one(c,`UPDATE ownership_verification SET status=$2,reviewed_by=$3,review_reason=$4,valid_from=CASE WHEN $2='APPROVED' THEN now() END,
    valid_until=CASE WHEN $2='APPROVED' THEN now()+make_interval(days=>$5) END WHERE id=$1 RETURNING *`,[id,v.decision==='approve'?'APPROVED':'REJECTED',i.actor,v.reason,v.decision==='approve'?v.valid_days:0]);
   await audit(c,i.org,i.actor,'ownership.'+(v.decision==='approve'?'approved':'rejected'),id);return load(c,u.id)
  })
 }
 @Permit('grant.issue') @Post('ownership/:id/revoke') async revoke(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const {reason}=z.object({reason:z.string().trim().min(3).max(500)}).strict().parse(body);
  return authTx(req,'grant.issue',async(c,i)=>{
   const u=await one(c,"UPDATE ownership_verification SET status='REVOKED',revoked_at=now(),review_reason=$2 WHERE id=$1 AND status='APPROVED' RETURNING *",[uuid.parse(id),reason]);
   // Work on this revision stops unless another current verification still covers it.
   const covered=(await c.query("SELECT 1 FROM ownership_verification WHERE snapshot_id=$1 AND status='APPROVED' AND valid_from<=now() AND valid_until>now()",[u.snapshot_id])).rowCount;
   const cancelled=covered?[]:await cancelWork(c,"snapshot_id=$1 AND engagement_id IN (SELECT id FROM engagement WHERE authority='customer-attestation')",[u.snapshot_id]);
   await audit(c,i.org,i.actor,'ownership.revoked',id);return {...await load(c,u.id),cancelled:cancelled.length}
  })
 }
}
