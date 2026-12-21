import {Permit} from './authorization';
import {Body,ConflictException,Controller,Get,Post,Req} from '@nestjs/common';
import {createHash} from 'node:crypto';
import type {Request} from 'express';
import {z} from 'zod';
import type {QueryResult} from 'pg';
import {auditMac,AuditRecord,eventMac} from './audit-format';
import {authTx,check,equal,Tx} from './store';

const digest=z.string().regex(/^[0-9a-f]{64}$/);
const checkpoint=z.object({format:z.literal('aegis.audit.checkpoint.v1'),organization:z.uuid(),
 issued_at:z.iso.datetime(),count:z.int().nonnegative(),head:z.union([z.literal('genesis'),digest]),
 prefix:digest,signature:digest}).strict();
type Checkpoint=z.infer<typeof checkpoint>;
type ChainResult={verified:true,checked:number,head:string,prefix:string}|
 {verified:false,checked:number,reason:'invalid_event'|'changed_prefix'|'missing_prefix',first_invalid?:string};

function signature(v:Omit<Checkpoint,'signature'>){
 return auditMac([v.format,v.organization,v.issued_at,v.count,v.head,v.prefix]);
}

async function inspect(c:Tx,anchor?:Checkpoint):Promise<ChainResult>{
 const transcript=createHash('sha256');
 let checked=0,head='genesis',after:string|null=null;
 const matches=()=>anchor?.head===head&&anchor.prefix===transcript.copy().digest('hex');
 if(anchor?.count===0&&!matches())return {verified:false,checked,reason:'changed_prefix'};
 for(;;){
  const events:QueryResult<AuditRecord & {hash:string,canonical_time:boolean}>=await c.query(`SELECT *,created_at=date_trunc('milliseconds',created_at) AS canonical_time FROM audit_event
   WHERE ($1::bigint IS NULL OR seq>$1) ORDER BY seq LIMIT 256`,[after]);
  for(const row of events.rows){
   if((row.hash_version===2&&!row.canonical_time)||row.previous!==head||![1,2].includes(row.hash_version)||!equal(row.hash,eventMac(row)))
    return {verified:false,checked,reason:'invalid_event',first_invalid:row.id};
   transcript.update(JSON.stringify([row.seq,row.id,row.hash])+'\n');
   after=row.seq;head=row.hash;checked++;
   if(checked===anchor?.count&&!matches())return {verified:false,checked,reason:'changed_prefix'};
  }
  if(events.rows.length<256)break;
 }
 if(anchor&&checked<anchor.count)return {verified:false,checked,reason:'missing_prefix'};
 return {verified:true,checked,head,prefix:transcript.digest('hex')};
}

@Controller('audit')
export class AuditVerification{
 @Permit('auditlog.read') @Get('verify') verify(@Req() req:Request){
  return authTx(req,'auditlog.read',c=>inspect(c),true);
 }
 @Permit('auditlog.read') @Get('checkpoint') issue(@Req() req:Request){
  return authTx(req,'auditlog.read',async(c,i)=>{
   const result=await inspect(c);
   if(!result.verified)throw new ConflictException('Audit chain failed verification');
   const receipt={format:'aegis.audit.checkpoint.v1' as const,organization:i.org,
    issued_at:new Date().toISOString(),count:result.checked,head:result.head,prefix:result.prefix};
   return {...receipt,signature:signature(receipt)};
  },true);
 }
 @Permit('auditlog.read') @Post('checkpoint/verify') compare(@Req() req:Request,@Body() body:unknown){
  return authTx(req,'auditlog.read',async(c,i)=>{
   const receipt=checkpoint.parse(body);
   check(receipt.organization===i.org&&equal(receipt.signature,signature(receipt)),'Checkpoint unavailable for this organization');
   return inspect(c,receipt);
  },true);
 }
}
