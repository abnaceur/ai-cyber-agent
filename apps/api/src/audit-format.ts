import {AsyncLocalStorage} from 'node:async_hooks';
import {createHmac} from 'node:crypto';

export const correlation=new AsyncLocalStorage<string>();

export type AuditRecord={
 id:string,seq:string,org:string,actor:string|null,action:string,subject:string,
 created_at:Date,previous:string,hash_version:number,correlation_id:string|null
};

export function auditMac(data:unknown[]) {
 return createHmac('sha256',process.env.AUDIT_KEY!).update(JSON.stringify(data)).digest('hex');
}

export function eventMac(row:AuditRecord) {
 const fields=[row.org,row.actor,row.action,row.subject,row.created_at.toISOString(),row.previous];
 if(row.hash_version===1)return auditMac(fields);
 if(row.hash_version!==2||!row.correlation_id)throw new Error('Unsupported audit format');
 return auditMac(['aegis.audit.event.v2',row.id,row.seq,row.correlation_id,...fields]);
}
