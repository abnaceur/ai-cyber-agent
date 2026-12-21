// F-093 webhook dispatcher: the only component with an outbound integration network.
// It signs minimal event bodies, pins the resolved address, refuses private targets and redirects, and retries with backoff.
import {createDecipheriv,createHmac} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {BlockList,isIP} from 'node:net';
import {readFileSync,existsSync} from 'node:fs';
import {rootCertificates} from 'node:tls';
import pg from 'pg';
import type {PoolClient} from 'pg';

const db=new pg.Pool({connectionString:process.env.DATABASE_URL,max:4,statement_timeout:8000});
// A database restart breaks idle connections; the pool discards them and the next query reconnects instead of crashing the process.
db.on('error',()=>{});
const key=Buffer.from(process.env.WEBHOOK_KEY??'','hex');
const allowed=new Set((process.env.WEBHOOK_PRIVATE_HOSTS??'').split(',').map(h=>h.trim().toLowerCase()).filter(Boolean));
const caFile=process.env.WEBHOOK_CA_FILE??'';
const extra=caFile&&existsSync(caFile)?readFileSync(caFile,'utf8').trim():'';
const ca=extra?[...rootCertificates,extra]:[...rootCertificates];
export const MAX_ATTEMPTS=8;

const blocked=new BlockList();
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
 ['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]] as const)blocked.addSubnet(net,bits,'ipv4');
for(const [net,bits] of [['::',128],['::1',128],['fc00::',7],['fe80::',10],['ff00::',8],['64:ff9b::',96],['2001:db8::',32]] as const)blocked.addSubnet(net,bits,'ipv6');
export function forbiddenAddress(address:string){
 const mapped=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
 if(mapped)return blocked.check(mapped,'ipv4');
 return blocked.check(address,isIP(address)===6?'ipv6':'ipv4');
}
export function sign(secret:string,timestamp:number,body:string){return 't='+timestamp+',v1='+createHmac('sha256',secret).update(timestamp+'.'+body).digest('hex')}
function open(sealed:Buffer){const d=createDecipheriv('aes-256-gcm',key,sealed.subarray(0,12));d.setAuthTag(sealed.subarray(12,28));return Buffer.concat([d.update(sealed.subarray(28)),d.final()]).toString('utf8')}

type Outcome={ok:boolean,status?:number,error?:string};
/** Resolves once and returns the pinned address, or the reason the target is refused. */
async function resolveTarget(url:string):Promise<{target:URL,host:string,address:string}|{error:string}>{
 const target=new URL(url);
 if(target.protocol!=='https:')return {error:'Only HTTPS endpoints are permitted'};
 const host=target.hostname.replace(/^\[|\]$/g,'').toLowerCase();
 let address:string;
 try{address=isIP(host)?host:(await lookup(host,{verbatim:true})).address}catch{return {error:'The endpoint host did not resolve'}}
 if(forbiddenAddress(address)&&!allowed.has(host))return {error:'The endpoint resolves to a private or reserved address'};
 return {target,host,address};
}
export const FEED_LIMIT=5*1024*1024;
/** F-064: fetch a feed document with the same pinning rules; bytes only, never interpreted here. */
async function fetchFeed(url:string):Promise<{body?:Buffer,error?:string}>{
 const r=await resolveTarget(url);if('error' in r)return {error:r.error};
 const {target,host,address}=r;
 return new Promise(done=>{
  const q=request({host:address,servername:isIP(host)?undefined:host,port:target.port||443,path:target.pathname+target.search,method:'GET',ca,timeout:15000,
   headers:{host:target.host,'user-agent':'aegis-feeds/1',accept:'application/json,text/csv;q=0.9,*/*;q=0.1'}},res=>{
   const s=res.statusCode??0;if(s<200||s>=300){res.resume();return done({error:s>=300&&s<400?'Redirects are not followed':'The feed returned HTTP '+s})}
   const parts:Buffer[]=[];let size=0;
   res.on('data',(d:Buffer)=>{size+=d.length;if(size>FEED_LIMIT){res.destroy();done({error:'The feed exceeds 5 MiB'})}else parts.push(d)});
   res.on('end',()=>{if(size<=FEED_LIMIT)done({body:Buffer.concat(parts)})});
  });
  q.on('timeout',()=>q.destroy(new Error('timeout')));
  q.on('error',e=>done({error:e.message==='timeout'?'The feed did not respond within fifteen seconds':'Connection failed: '+((e as NodeJS.ErrnoException).code??'TLS or network error')}));
  q.end();
 });
}
async function deliver(url:string,secret:string,eventId:string,body:string):Promise<Outcome>{
 const resolved=await resolveTarget(url);if('error' in resolved)return {ok:false,error:resolved.error};
 const {target,host,address}=resolved;
 const timestamp=Math.floor(Date.now()/1000);
 return new Promise<Outcome>(done=>{
  const r=request({host:address,servername:isIP(host)?undefined:host,port:target.port||443,path:target.pathname+target.search,method:'POST',ca,timeout:5000,
   headers:{host:target.host,'content-type':'application/json','content-length':Buffer.byteLength(body),'user-agent':'aegis-webhooks/1',
    'x-aegis-event-id':eventId,'x-aegis-signature':sign(secret,timestamp,body)}},res=>{
   res.resume();res.on('end',()=>{const s=res.statusCode??0;
    done(s>=200&&s<300?{ok:true,status:s}:{ok:false,status:s,error:s>=300&&s<400?'Redirects are not followed':'The endpoint returned HTTP '+s})});
  });
  r.on('timeout',()=>r.destroy(new Error('timeout')));
  r.on('error',e=>done({ok:false,error:e.message==='timeout'?'The endpoint did not respond within five seconds':'Connection failed: '+((e as NodeJS.ErrnoException).code??'TLS or network error')}));
  r.end(body);
 });
}
async function tx<T>(org:string,fn:(c:PoolClient)=>Promise<T>){
 const c=await db.connect();let broken:Error|undefined;const onError=(e:Error)=>{broken=e};c.on('error',onError);
 try{await c.query('BEGIN');await c.query("SELECT set_config('aegis.org',$1,true)",[org]);const v=await fn(c);await c.query('COMMIT');return v}
 catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.off('error',onError);c.release(broken)}
}
export async function cycle(){
 const orgs=(await db.query('SELECT id FROM organization')).rows.map(r=>r.id as string);
 let sent=0;
 for(const org of orgs){
  // Without WEBHOOK_KEY no secret can be read, so deliveries wait; feeds still refresh.
  const due=key.length!==32?[]:await tx(org,async c=>{
   await c.query(`INSERT INTO webhook_delivery(org,endpoint_id,event_id,topic)
     SELECT e.org,e.id,o.id,o.topic FROM webhook_endpoint e JOIN outbox o ON o.created_at>=greatest(e.created_at,e.enabled_at) AND o.created_at>now()-interval '7 days'
     WHERE e.enabled AND EXISTS(SELECT 1 FROM unnest(e.topics) t WHERE t=o.topic OR (right(t,2)='.*' AND o.topic LIKE left(t,-1)||'%'))
     ON CONFLICT(endpoint_id,event_id) DO NOTHING`);
   // Claim with a one-minute lease so a crashed dispatcher retries instead of losing the delivery.
   return (await c.query(`UPDATE webhook_delivery d SET next_attempt_at=now()+interval '1 minute' FROM webhook_endpoint e, outbox o
     WHERE d.id IN (SELECT x.id FROM webhook_delivery x JOIN webhook_endpoint y ON y.id=x.endpoint_id WHERE x.status='PENDING' AND x.next_attempt_at<=now() AND y.enabled ORDER BY x.next_attempt_at LIMIT 10 FOR UPDATE OF x SKIP LOCKED)
     AND e.id=d.endpoint_id AND o.id=d.event_id
     RETURNING d.id,d.attempts,d.event_id,e.url,e.secret_ciphertext,o.topic,o.subject,o.created_at,coalesce(o.correlation_id::text,o.subject) correlation_id`)).rows;
  });
  // Feeds due for refresh: claim, fetch outside the transaction, then store bytes for the API to validate.
  const feeds=await tx(org,async c=>(await c.query(`UPDATE source_feed f SET next_fetch_at=now()+make_interval(hours=>f.interval_hours)
    WHERE f.id IN (SELECT id FROM source_feed WHERE enabled AND next_fetch_at<=now() ORDER BY next_fetch_at LIMIT 2 FOR UPDATE SKIP LOCKED)
    RETURNING f.id,f.kind,f.url,f.license`)).rows);
  for(const f of feeds){
   const got=await fetchFeed(f.url);
   await tx(org,c=>c.query(`INSERT INTO ingestion_job(org,feed_id,kind,source_url,license,body,sha256,status,reason,finished_at)
     VALUES($1,$2,$3,$4,$5,$6,encode(sha256($6),'hex'),$7,$8,CASE WHEN $7='REJECTED' THEN now() END)`,
    [org,f.id,f.kind,f.url,f.license,got.body??null,got.body?'PENDING':'REJECTED',got.error?got.error.slice(0,300):null]));
  }
  for(const d of due){
   const body=JSON.stringify({id:d.event_id,type:d.topic,organization_id:org,subject:d.subject,created_at:new Date(d.created_at).toISOString(),correlation_id:d.correlation_id});
   let outcome:Outcome;
   try{outcome=await deliver(d.url,open(d.secret_ciphertext),d.event_id,body)}catch{outcome={ok:false,error:'The signing secret could not be read'}}
   await tx(org,c=>c.query(outcome.ok
    ?"UPDATE webhook_delivery SET status='DELIVERED',attempts=attempts+1,last_status=$2,last_error=NULL,delivered_at=now() WHERE id=$1"
    :`UPDATE webhook_delivery SET attempts=attempts+1,last_status=$2,last_error=left($3,200),status=CASE WHEN attempts+1>=${MAX_ATTEMPTS} THEN 'DEAD' ELSE 'PENDING' END,
      next_attempt_at=now()+make_interval(secs=>least(3600,5*power(2,attempts))) WHERE id=$1`,
    outcome.ok?[d.id,outcome.status]:[d.id,outcome.status??null,outcome.error]));
   sent++;
  }
 }
 return sent;
}
async function main(){
 if(key.length!==32){console.error('WEBHOOK_KEY is not configured; webhook delivery is paused, feed refresh continues');}
 for(;;){
  try{await cycle()}catch(e){console.error('Webhook dispatcher cycle failed:',(e as Error).message)}
  await new Promise(r=>setTimeout(r,2000));
 }
}
if(process.argv[1]?.endsWith('dispatcher.js'))void main();
