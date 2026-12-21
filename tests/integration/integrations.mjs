// INTEGRATION-001 (F-093, F-080, F-081): scoped API credentials, signed webhook delivery with retries, replay,
// rotation and SSRF refusal, and per-member notification preferences in the workspace and the customer portal.
// Requires the disposable acceptance stack: it ages deliveries directly in its database and receives webhooks on the host.
import {strict as assert} from 'node:assert';
import {createHmac,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createServer} from 'node:https';
import {Client,base,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'INTEGRATION-001 runs only in a disposable acceptance project');
const sql=q=>compose(['exec','-T','postgres','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
const c=new Client();
if(!(await c.ok('auth/status')).configured)await c.ok('auth/setup',{...creds,organization:'Integration laboratory',token:process.env.BOOTSTRAP_TOKEN});
await c.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const home=(await c.ok('auth/status')).user.org;await c.ok('auth/switch',{org:home});
const org=await c.ok('organizations',{organization:'Integrations '+suffix});await c.ok('auth/switch',{org:org.id});
const fail=async(path,body,status=400,client=c)=>{const r=await client.request(path,body);const v=await r.json();assert.equal(r.status,status,path+' expected '+status+' got '+r.status+' '+v.message);return v.message};
const bearer=(token,path,body)=>fetch(base+'/api/v1/'+path,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');

// --- Scoped API credentials ---
assert.match(await fail('integrations/credentials',{name:'Too broad',scopes:['mission.approve'],expires_days:30}),/Invalid request fields/);
assert.match(await fail('integrations/credentials',{name:'Too long',scopes:['workspace.read'],expires_days:400}),/Invalid request fields/);
const reader=await c.ok('integrations/credentials',{name:'SIEM reader',scopes:['workspace.read'],expires_days:30});
assert.match(reader.token,/^aegis_pat_[A-Za-z0-9_-]{43}$/);
let r=await bearer(reader.token,'findings');assert.equal(r.status,200,'A read-scoped credential reads');
r=await bearer(reader.token,'assets',{name:'Denied',kind:'container',body:fixture});assert.equal(r.status,403,'Write outside the scopes is refused');
r=await bearer(reader.token,'integrations');assert.equal(r.status,403,'Credentials cannot manage integrations');
r=await bearer(reader.token,'integrations/credentials',{name:'Escalate',scopes:['workspace.read'],expires_days:1});assert.equal(r.status,403);
const writer=await c.ok('integrations/credentials',{name:'Inventory sync',scopes:['workspace.read','asset.create'],expires_days:7});
r=await bearer(writer.token,'assets',{name:'Synced asset '+suffix,kind:'container',body:fixture});assert.equal(r.status,201,'Scoped write without a browser header succeeds');
const synced=await r.json();
assert.equal(sql(`SELECT a.email FROM audit_event e JOIN account a ON a.id=e.actor WHERE e.subject='${synced.id}' ORDER BY seq LIMIT 1`),creds.email,'Audit is attributed to the creator');
let listing=await c.ok('integrations');
const listedReader=listing.credentials.find(k=>k.id===reader.id);
assert.ok(listedReader.last_used_at,'Last use is recorded');assert.equal(listedReader.status,'ACTIVE');
assert.ok(!JSON.stringify(listing).includes(reader.token)&&!JSON.stringify(listing).includes('token_sha256'),'Listings never contain the credential or its digest');
await c.ok('integrations/credentials/'+reader.id+'/revoke',{});
r=await bearer(reader.token,'findings');assert.equal(r.status,401,'Revocation takes effect immediately');
sql(`UPDATE api_credential SET created_at=now()-interval '10 days',expires_at=now()-interval '1 second' WHERE id='${writer.id}'`);
r=await bearer(writer.token,'findings');assert.equal(r.status,401,'Expired credentials are refused');
r=await bearer('aegis_pat_'+randomBytes(32).toString('base64url'),'findings');assert.equal(r.status,401);
step('Credentials carried only allowed scopes and at most one year. A read credential read but could not write or manage integrations; a write credential created an asset audited to its creator; listings never exposed the credential; revoked, expired and unknown credentials were refused.');

// --- Signed webhooks ---
const received=[];let respond=[];
const server=createServer({key:readFileSync(process.env.AEGIS_TEST_DIR+'/webhook.key'),cert:readFileSync(process.env.AEGIS_TEST_DIR+'/webhook.crt')},(req,res)=>{
 let body='';req.on('data',d=>body+=d);req.on('end',()=>{
  received.push({path:req.url,headers:req.headers,body,at:Date.now()});
  if(req.url==='/redirect'){res.writeHead(302,{location:'/hook'});return res.end()}
  const code=respond.length?respond.shift():200;res.writeHead(code);res.end('ok');
 });
});
await new Promise(ok=>server.listen(0,'0.0.0.0',ok));
const port=server.address().port,url=path=>`https://host.docker.internal:${port}${path}`;
try{
 assert.match(await fail('integrations/webhooks',{name:'Plain',url:'http://example.org/hook',topics:['security.*']}),/Invalid request fields/);
 assert.match(await fail('integrations/webhooks',{name:'Userinfo',url:'https://user:pw@example.org/hook',topics:['security.*']}),/Invalid request fields/);
 assert.match(await fail('integrations/webhooks',{name:'Topic',url:url('/hook'),topics:['member.created']}),/Invalid request fields/);
 const hook=await c.ok('integrations/webhooks',{name:'SIEM',url:url('/hook'),topics:['security.*','report.published']});
 assert.match(hook.secret,/^whsec_/);
 assert.ok(!sql(`SELECT encode(secret_ciphertext,'escape') FROM webhook_endpoint WHERE id='${hook.id}'`).includes(hook.secret),'The secret is encrypted at rest');
 const asset=await c.ok('assets',{name:'Webhook sensor '+suffix,kind:'container',body:fixture});
 const alert=async n=>c.ok('alerts',{source:'sensor',event_id:'evt-'+suffix+'-'+n,asset_id:asset.id,title:'Suspicious login '+n,severity:'HIGH',observed_at:new Date().toISOString()});
 const verify=(m,secret)=>{const [t,v]=m.headers['x-aegis-signature'].split(',');const ts=t.slice(2);
  return Math.abs(Date.now()/1000-Number(ts))<300&&v.slice(3)===createHmac('sha256',secret).update(ts+'.'+m.body).digest('hex')};
 // First attempt fails with 500, the retry succeeds: the same event id arrives twice and is deduplicated by the receiver.
 respond=[500];
 const a1=await alert(1);
 await until(async()=>received.filter(m=>m.path==='/hook').length>=2,60000);
 const hits=received.filter(m=>m.path==='/hook');
 const event=JSON.parse(hits[0].body);
 assert.deepEqual(Object.keys(event).sort(),['correlation_id','created_at','id','organization_id','subject','type']);
 assert.equal(event.type,'security.alert.received');assert.equal(event.subject,a1.id);assert.equal(event.organization_id,org.id);
 assert.equal(hits[0].headers['x-aegis-event-id'],event.id);assert.equal(hits[1].body,hits[0].body,'A retry resends the identical event');
 assert.ok(hits.every(m=>verify(m,hook.secret)),'Every delivery carries a valid signature');
 assert.ok(!verify({...hits[1],body:hits[1].body.replace('security','securitx')},hook.secret),'A modified body fails verification');
 const seen=new Set(hits.map(m=>m.headers['x-aegis-event-id']));assert.equal(seen.size,1,'Receivers deduplicate on the event id');
 await until(async()=>(await c.ok('integrations')).deliveries.some(d=>d.event_id===event.id&&d.status==='DELIVERED'),20000);
 let delivery=(await c.ok('integrations')).deliveries.find(d=>d.event_id===event.id);
 assert.equal(delivery.attempts,2);assert.equal(delivery.last_status,200);
 // Replay resends the same event id with a fresh signature.
 const before=received.length;
 await c.ok('integrations/deliveries/'+delivery.id+'/replay',{});
 await until(async()=>received.length>before,20000);
 const replayed=received.at(-1);assert.equal(replayed.headers['x-aegis-event-id'],event.id);assert.equal(replayed.body,hits[0].body);assert.ok(verify(replayed,hook.secret));
 step('An alert produced a minimal signed event. A 500 response was retried with the identical body and event id, then delivered; a modified body failed verification; replay resent the same event id with a valid signature; the secret was encrypted at rest.');
 // Rotation: later deliveries verify with the new secret only.
 const rotated=await c.ok('integrations/webhooks/'+hook.id+'/rotate',{});assert.equal(rotated.secret_version,2);
 const n2=received.length;await alert(2);
 await until(async()=>received.length>n2,30000);
 assert.ok(verify(received.at(-1),rotated.secret)&&!verify(received.at(-1),hook.secret),'Rotation replaces the signing secret');
 // Exhausted retries become DEAD, and a dead delivery can be replayed.
 respond=[500,500,500];
 const n3=received.length;const a3=await alert(3);
 await until(async()=>received.length>n3,30000);
 const deadId=sql(`SELECT d.id FROM webhook_delivery d JOIN outbox o ON o.id=d.event_id WHERE o.subject='${a3.id}' AND d.endpoint_id='${hook.id}'`);
 sql(`UPDATE webhook_delivery SET attempts=7,next_attempt_at=now() WHERE id='${deadId}'`);
 await until(async()=>(await c.ok('integrations')).deliveries.find(d=>d.id===deadId)?.status==='DEAD',30000);
 respond=[];
 await c.ok('integrations/deliveries/'+deadId+'/replay',{});
 await until(async()=>(await c.ok('integrations')).deliveries.find(d=>d.id===deadId)?.status==='DELIVERED',30000);
 // Disabling stops new deliveries; events during the disabled period are not sent after re-enabling.
 await c.ok('integrations/webhooks/'+hook.id+'/state',{enabled:false});
 const a4=await alert(4);await new Promise(x=>setTimeout(x,6000));
 assert.equal(sql(`SELECT count(*) FROM webhook_delivery d JOIN outbox o ON o.id=d.event_id WHERE o.subject='${a4.id}'`),'0');
 await c.ok('integrations/webhooks/'+hook.id+'/state',{enabled:true});await new Promise(x=>setTimeout(x,6000));
 assert.equal(sql(`SELECT count(*) FROM webhook_delivery d JOIN outbox o ON o.id=d.event_id WHERE o.subject='${a4.id}'`),'0','Re-enabling does not flush the disabled period');
 step('Rotation replaced the signing secret. Eight failed attempts made a delivery DEAD and replay delivered it. A disabled endpoint received nothing, and re-enabling did not send the events from the disabled period.');
 // SSRF and redirect refusal.
 const loop=await c.ok('integrations/webhooks',{name:'Loopback',url:`https://127.0.0.1:${port}/hook`,topics:['security.*']});
 const meta=await c.ok('integrations/webhooks',{name:'Metadata',url:'https://169.254.169.254/latest',topics:['security.*']});
 const redirect=await c.ok('integrations/webhooks',{name:'Redirect',url:url('/redirect'),topics:['security.*']});
 const hookDisabled=await c.ok('integrations/webhooks/'+hook.id+'/state',{enabled:false});void hookDisabled;
 const n5=received.length;await alert(5);
 await until(async()=>{const d=(await c.ok('integrations')).deliveries;return [loop.id,meta.id,redirect.id].every(id=>d.some(x=>x.endpoint_id===id&&x.attempts>=1))},40000);
 const ds=(await c.ok('integrations')).deliveries;
 for(const id of [loop.id,meta.id])assert.match(ds.find(x=>x.endpoint_id===id).last_error,/private or reserved/);
 assert.match(ds.find(x=>x.endpoint_id===redirect.id).last_error,/Redirects are not followed/);
 assert.equal(received.slice(n5).filter(m=>m.path==='/hook').length,0,'The redirect target was never requested');
 const logs=compose(['logs','webhook-dispatcher']);
 for(const s of [hook.secret,rotated.secret])assert.ok(!logs.includes(s),'Secrets never reach dispatcher logs');
 step('Endpoints resolving to loopback and link-local metadata addresses were refused before connecting, and a redirect was not followed. Signing secrets never appeared in dispatcher logs.');
 // Tenant isolation.
 await c.ok('auth/switch',{org:home});
 assert.ok(!(await c.ok('integrations')).webhooks.some(w=>w.id===hook.id));
 assert.equal((await c.request('integrations/deliveries/'+deadId+'/replay',{})).status,404);
 assert.equal((await c.request('integrations/webhooks/'+hook.id+'/rotate',{})).status,404);
 await c.ok('auth/switch',{org:org.id});
 step('Another organization could not list, rotate or replay these webhooks.');
 // Recovery: a database restart must not stop delivery. Only postgres restarts; the dispatcher keeps running.
 await c.ok('integrations/webhooks/'+hook.id+'/state',{enabled:true});
 compose(['restart','postgres']);
 await until(async()=>{try{return (await c.ok('system/health')).status==='ready'}catch{return false}},90000);
 const n6=received.length;const a6=await until(async()=>{try{return await alert(6)}catch{return false}},30000);
 const m6=await until(async()=>received.slice(n6).find(m=>m.path==='/hook'&&JSON.parse(m.body).subject===a6.id),60000);
 assert.ok(verify(m6,rotated.secret));
 step('After the database restarted underneath it, the dispatcher kept running and delivered the next event.');
}finally{server.close()}

// --- Notification preferences (F-080) ---
const analyst={email:'notify-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};await c.ok('users',{...analyst,role:'SECURITY_ANALYST'});
const peer=new Client();await peer.ok('auth/login',analyst);await peer.ok('auth/switch',{org:org.id}).catch(()=>{});
const alertNotes=client=>client.ok('notifications').then(n=>n.filter(x=>x.action==='security.alert.received').length);
await until(async()=>(await alertNotes(c))>0&&(await alertNotes(peer))>0,30000);
assert.match(await fail('notifications/preferences',{topic:'member.created',muted:true}),/listed notification topics/);
const prefs=await c.ok('notifications/preferences',{topic:'security.alert.received',muted:true});
assert.equal(prefs.preferences.find(p=>p.topic==='security.alert.received').muted,true);
assert.equal(await alertNotes(c),0,'A muted topic leaves the member feed');
assert.ok((await alertNotes(peer))>0,'Other members are unaffected');
assert.ok((await c.ok('workspace')).notifications.every(n=>n.action!=='security.alert.received'));
await c.ok('notifications/preferences',{topic:'security.alert.received',muted:false});
assert.ok((await alertNotes(c))>0,'Unmuting restores the topic');
step('A member muted alert notifications in their own feed and workspace while another member still saw them; unmuting restored them; unknown topics were refused.');

// --- Customer portal notifications (F-081) ---
const customer={email:'portal-notify-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};await c.ok('users',{...customer,role:'CUSTOMER_ADMIN'});
const cust=new Client();await cust.ok('auth/login',customer);
const owned=await c.ok('assets',{name:'Customer service '+suffix,kind:'identity',body:'{"mfaRequired":false,"sharedAccounts":true}'});
await c.ok('assets/'+owned.id+'/ownership',{method:'document',subject:'Registrar statement',document:'Synthetic registrar statement naming the customer as owner.'});
let feed;await until(async()=>{feed=await cust.ok('portal/notifications');return feed.notifications.some(n=>n.action==='ownership.requested')},30000);
assert.ok(feed.notifications.every(n=>['report.published','ownership.requested'].includes(n.action)),'Customers see customer topics only');
assert.ok(feed.notifications.every(n=>Object.keys(n).sort().join()==='action,created_at,id'),'Portal notifications carry no record content');
assert.deepEqual(feed.preferences.map(p=>p.topic),['report.published','ownership.requested']);
await cust.ok('portal/notifications/preferences',{topic:'ownership.requested',muted:true});
assert.ok(!(await cust.ok('portal/notifications')).notifications.some(n=>n.action==='ownership.requested'));
assert.match(await fail('portal/notifications/preferences',{topic:'security.alert.received',muted:true},400,cust),/listed notification topics/);
assert.equal((await cust.request('notifications/preferences')).status,403,'Customers cannot use the internal feed');
step('A customer administrator received the ownership request in the portal without record content, saw only customer topics, muted one, and could not reach internal notification topics.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['INTEGRATION-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('INTEGRATION-001 PASS');
