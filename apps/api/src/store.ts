import {BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException} from '@nestjs/common';
import {createHash, randomUUID, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {Pool, PoolClient} from 'pg';
import {Request} from 'express';
import {z} from 'zod';
import {correlation,eventMac} from './audit-format';

export const db = new Pool({connectionString:process.env.DATABASE_URL, max:12, connectionTimeoutMillis:3000, statement_timeout:8000});
// A database restart breaks idle connections; the pool discards them and the next query reconnects instead of crashing the process.
db.on('error',()=>{});
export type Tx = PoolClient;
export type Identity = {actor:string,org:string,role:string,email:string,organization:string,scopes?:string[],credential?:string};
export const uuid = z.uuid();
export const label = z.string().trim().min(1).max(120);
export const roles = ['SUPER_ADMIN','ORGANIZATION_ADMIN','SECURITY_DIRECTOR','MISSION_MANAGER','SECURITY_ANALYST','AGENT_OPERATOR','SECURITY_REVIEWER','COMPLIANCE_AUDITOR','CUSTOMER_ADMIN','CUSTOMER_VIEWER'] as const;
// The role matrix is data so the API, documentation and boundary tests share one source.
const permissions: Record<string,string[]> = JSON.parse(readFileSync('apps/api/roles.json','utf8'));
// An API credential acts with the intersection of its scopes and its creator's current role.
export function permits(identity:Pick<Identity,'role'|'scopes'>, permission:string){return permissions[identity.role]?.includes(permission) === true && (!identity.scopes || identity.scopes.includes(permission))}
export function effectivePermissions(identity:Identity){return (permissions[identity.role]??[]).filter(p=>permits(identity,p))}
export function requirePermission(identity:Identity, permission:string) {if(!permits(identity,permission)) throw new ForbiddenException('Permission required: '+permission)}
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export function equal(a:string,b:string){return timingSafeEqual(Buffer.from(hash(a),'hex'),Buffer.from(hash(b),'hex'))}
const derive=promisify(scrypt);
export async function passwordHash(password:string,salt=randomBytes(16).toString('hex')){
 const result=await derive(password,salt,64) as Buffer;
 return salt+'.'+result.toString('hex');
}
export async function transaction<T>(fn:(client:Tx)=>Promise<T>,org?:string,readOnly=false):Promise<T>{
 const c=await db.connect();
 // A checked-out client reports a dropped connection on itself, not on the pool. Without a listener that error ends the process.
 let broken:Error|undefined;const onError=(e:Error)=>{broken=e};c.on('error',onError);
 try {
  await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
  if(org){
   await bindOrg(c,org);
   if(!readOnly)await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[org.toLowerCase()]);
  }
  const value=await correlation.run(correlation.getStore()??randomUUID(),()=>fn(c));await c.query('COMMIT');return value;
 } catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.off('error',onError);c.release(broken)}
}
export async function one(c:Tx,sql:string,params:unknown[]=[]){const r=await c.query(sql,params);if(!r.rows.length)throw new NotFoundException('Record unavailable');return r.rows[0]}
export function sessionToken(req:Request){return /(?:^|;\s*)__Host-aegis=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie??'')?.[1]??''}
// The access guard and the handler share one session lookup per request.
const identities=new WeakMap<Request,Identity>();
export async function who(req:Request):Promise<Identity>{
 const cached=identities.get(req);if(cached)return cached;
 const bearer=/^Bearer (aegis_pat_[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization??'')?.[1];
 if(bearer){
  const cred=(await db.query('SELECT * FROM resolve_api_credential($1)',[hash(bearer)])).rows[0];
  const m=cred&&(await db.query('SELECT m.role,a.email,o.name organization FROM membership m JOIN account a ON a.id=m.actor JOIN organization o ON o.id=m.org WHERE m.org=$1 AND m.actor=$2',[cred.org,cred.created_by])).rows[0];
  if(!m)throw new UnauthorizedException('The API credential is invalid, expired or revoked');
  await transaction(c=>c.query("UPDATE api_credential SET last_used_at=now() WHERE id=$1 AND (last_used_at IS NULL OR last_used_at<now()-interval '1 minute')",[cred.id]),cred.org);
  const identity={actor:cred.created_by,org:cred.org,role:m.role,email:m.email,organization:m.organization,scopes:cred.scopes,credential:cred.id};
  identities.set(req,identity);return identity;
 }
 const r=await db.query('SELECT s.actor,s.org,m.role,a.email,o.name organization FROM session s JOIN membership m USING(org,actor) JOIN account a ON a.id=s.actor JOIN organization o ON o.id=s.org WHERE s.token=$1 AND s.expires>now()',[hash(sessionToken(req))]);
 if(!r.rowCount)throw new UnauthorizedException('Sign in to continue');identities.set(req,r.rows[0]);return r.rows[0]
}
export async function authTx<T>(req:Request,permission:string,fn:(c:Tx,i:Identity)=>Promise<T>,readOnly=false){
 const i=await who(req);requirePermission(i,permission);
 return transaction(async c=>{await c.query("SELECT set_config('aegis.actor',$1,true)",[i.actor]);return fn(c,i)},i.org,readOnly);
}
export async function audit(c:Tx,org:string,actor:string|null,action:string,subject:string){
 await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[org.toLowerCase()]);
 const previous=(await c.query('SELECT hash FROM audit_event WHERE org=$1 ORDER BY seq DESC LIMIT 1',[org])).rows[0]?.hash??'genesis';
 const {seq}=await one(c,"SELECT nextval('audit_event_seq_seq')::text AS seq");
 const row={id:randomUUID(),seq,org:org.toLowerCase(),actor:actor?.toLowerCase()??null,action,subject,
  created_at:new Date(),previous,hash_version:2,correlation_id:correlation.getStore()??randomUUID()};
 await c.query(`INSERT INTO audit_event(id,seq,org,actor,action,subject,created_at,previous,hash_version,correlation_id,hash)
  OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4,$5,$6,$7,$8,2,$9,$10)`,
  [row.id,seq,row.org,row.actor,action,subject,row.created_at,previous,row.correlation_id,eventMac(row)]);
}
export function cookie(token:string,age=28800){return '__Host-aegis='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+age}
export async function issueSession(c:Tx,actor:string,org:string){
 const token=randomBytes(32).toString('hex');
 await c.query("INSERT INTO session VALUES($1,$2,$3,now()+interval '8 hours')",[hash(token),org,actor]);return token;
}
export async function bindOrg(c:Tx,org:string){await c.query("SELECT set_config('aegis.org',$1,true)",[org.toLowerCase()])}
export function check(condition:unknown,msg:string):asserts condition{if(!condition)throw new BadRequestException(msg)}
