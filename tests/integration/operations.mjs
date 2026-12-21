// OPS-001: designated ingress, idempotent migrations and database tenant constraints, session expiry and
// identity recovery, credential-store renewal without exposure, isolated runtime reachability, observable
// readiness degradation, metrics and monitoring. Runs only in a disposable acceptance project.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {base,Client,compose,creds,until} from './helpers.mjs';

assert.ok(/^aegis-check-/.test(process.env.COMPOSE_PROJECT_NAME??''),'OPS-001 runs only in a disposable acceptance project');
const notes=[];const step=t=>{notes.push(t);console.log('·',t)};
// Superuser statements use the local socket. Application-role statements authenticate over TCP as aegis_app.
const sql=q=>compose(['exec','-T','postgres','psql','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','aegis','-Atc',q]);
const appSql=q=>compose(['exec','-T','-e','PGPASSWORD','postgres','psql','-q','-v','ON_ERROR_STOP=1','-h','localhost','-U','aegis_app','-d','aegis','-Atc',q],{env:{...process.env,PGPASSWORD:process.env.DB_APP_PASSWORD}});
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
const admin=new Client();
if(!(await admin.ok('auth/status')).configured)await admin.ok('auth/setup',{...creds,organization:'Operations laboratory',token:process.env.BOOTSTRAP_TOKEN});
await admin.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');

// F-002: only the reverse proxy publishes a port, and only on loopback.
const services=compose(['ps','--format','json']).split('\n').filter(Boolean).map(l=>JSON.parse(l));
const published=services.flatMap(s=>(s.Publishers??[]).filter(p=>p.PublishedPort).map(p=>({service:s.Service,url:p.URL,port:p.PublishedPort})));
assert.deepEqual(published.map(p=>p.service),['traefik']);assert.ok(published.every(p=>p.url==='127.0.0.1'),JSON.stringify(published));
const stopped=services.filter(s=>s.State!=='running').map(s=>s.Service);assert.deepEqual(stopped,[],'Services not running: '+stopped);
const unhealthy=services.filter(s=>s.Health&&s.Health!=='healthy').map(s=>s.Service);assert.deepEqual(unhealthy,[]);
step(`${services.length} services were running with no failed health checks. Only the reverse proxy published a port, bound to 127.0.0.1.`);
// F-090: the documented production ingress settings render into the deployment without other changes.
{
 const rendered=JSON.parse(compose(['config','--format','json'],{env:{...process.env,PUBLIC_ORIGIN:'https://aegis.example.org',AEGIS_BIND:'0.0.0.0',AEGIS_PORT:'443',COMPOSE_PROFILES:'identity'}}));
 assert.equal(rendered.services.api.environment.PUBLIC_ORIGIN,'https://aegis.example.org');
 assert.equal(rendered.services.keycloak.environment.KC_HOSTNAME,'https://aegis.example.org/identity');
 assert.deepEqual(rendered.services.traefik.ports.map(p=>[p.host_ip,p.published,p.target]),[['0.0.0.0','443',8443]]);
 assert.deepEqual(Object.entries(rendered.services).filter(([,s])=>s.ports?.length).map(([n])=>n),['traefik']);
 const defaults=JSON.parse(compose(['config','--format','json'],{env:{...process.env,PUBLIC_ORIGIN:'',AEGIS_BIND:''}}));
 assert.equal(defaults.services.traefik.ports[0].host_ip,'127.0.0.1');assert.match(defaults.services.api.environment.PUBLIC_ORIGIN,/^https:\/\/localhost:/);
 step('Production ingress settings rendered the public origin into the API and identity service and the bind address into the only published port; empty settings fell back to loopback and localhost.');
}

// F-003: reapplying migrations preserves data; composite keys and row-level security reject cross-tenant links.
const home=(await admin.ok('auth/status')).user.org;
const seed=async name=>{await admin.ok('auth/switch',{org:home});const org=await admin.ok('organizations',{organization:name+' '+suffix});await admin.ok('auth/switch',{org:org.id});
 const asset=await admin.ok('assets',{name:name+' asset',kind:'container',body:fixture});
 const grant=await admin.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic operations authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString()});
 const agent=await admin.ok('agents',{name:name+' agent',role:'Auditor'});return {org,asset,grant,agent}};
const A=await seed('Ops tenant A'),B=await seed('Ops tenant B');
const counts=()=>sql("SELECT (SELECT count(*) FROM organization)||'/'||(SELECT count(*) FROM asset)||'/'||(SELECT count(*) FROM engagement)||'/'||(SELECT count(*) FROM audit_event)||'/'||(SELECT count(*) FROM _prisma_migrations)");
const before=counts();compose(['run','--rm','migrate']);assert.equal(counts(),before);
assert.throws(()=>sql(`INSERT INTO mission(org,title,objective,asset_id,snapshot_id,engagement_id,agent_id,created_by) SELECT '${A.org.id}','x','y','${B.asset.id}','${B.asset.snapshot_id}','${B.grant.id}','${A.agent.id}',id FROM account LIMIT 1`),/violates foreign key/);
const scoped=q=>appSql(`BEGIN; SELECT set_config('aegis.org','${A.org.id}',true); ${q}; COMMIT;`);
assert.equal(scoped(`SELECT count(*) FROM asset WHERE id='${B.asset.id}'`).split('\n').pop(),'0');
assert.equal(scoped(`SELECT count(*) FROM asset WHERE id='${A.asset.id}'`).split('\n').pop(),'1');
assert.throws(()=>scoped(`INSERT INTO agent(org,name,role) VALUES('${B.org.id}','Injected','x')`),/row-level security/);
step('Re-running the migration service changed no rows. Composite foreign keys rejected a mission linking two tenants, and row-level security hid and refused another tenant\'s rows for the application role.');

// F-004: invalid, ended, expired and revoked sessions fail; administrators recover member identities.
await admin.ok('auth/switch',{org:A.org.id});
const forged=new Client();forged.cookie='__Host-aegis='+'0'.repeat(64);assert.equal((await forged.request('workspace')).status,401);
const temp=new Client();await temp.ok('auth/login',creds);const ended=temp.cookie;await temp.ok('auth/logout',{});
const replay=new Client();replay.cookie=ended;assert.equal((await replay.request('workspace')).status,401);
const ageing=new Client();await ageing.ok('auth/login',creds);
sql(`UPDATE session SET expires=now()-interval '1 second' WHERE token=encode(sha256('${ageing.cookie.split('=')[1]}'::bytea),'hex')`);
assert.equal((await ageing.request('workspace')).status,401);
const member={email:'operator-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};
await admin.ok('users',{...member,role:'SECURITY_ANALYST'});
const m1=new Client();await m1.ok('auth/login',member);
assert.equal((await admin.ok('users/sessions/revoke',{email:member.email})).revoked,1);assert.equal((await m1.request('workspace')).status,401);
const m2=new Client();await m2.ok('auth/login',member);
const replacement=randomBytes(18).toString('hex');
assert.deepEqual(await admin.ok('users/password',{email:member.email,password:replacement}),{reset:true,revoked:1});
assert.equal((await m2.request('workspace')).status,401);assert.equal((await new Client().request('auth/login',member)).status,401);
await new Client().ok('auth/login',{email:member.email,password:replacement});
assert.equal((await admin.request('users/password',{email:creds.email,password:replacement})).status,400);
await admin.ok('auth/switch',{org:B.org.id});await admin.ok('users',{email:'shared-'+suffix+'@aegis.invalid',password:replacement,role:'SECURITY_ANALYST'});
await admin.ok('auth/switch',{org:A.org.id});
assert.equal((await admin.request('users/password',{email:'shared-'+suffix+'@aegis.invalid',password:replacement})).status,404);
const trail=(await admin.ok('audit-logs')).map(e=>e.action);assert.ok(trail.includes('session.revoked')&&trail.includes('credential.reset'));
step('Forged, logged-out and expired sessions were rejected. Administrators revoked a member\'s sessions and reset the credential, which ended open sessions; resets were refused for themselves and for accounts outside the organization.');

// F-007: the periodic service token renews without exposing secrets.
const renewed=await admin.ok('system/secrets/renew',{});
assert.ok(renewed.ttl_seconds>=86000&&renewed.ttl_seconds<=86400,'Unexpected renewal TTL '+renewed.ttl_seconds);
const status=(await admin.ok('system/health/history')).secrets;assert.equal(status.store,'ready');assert.equal(status.periodic,true);
const token=readFileSync(process.env.AEGIS_VAULT_DIR+'/bao-token','utf8').trim();assert.ok(token.length>10);
const logs=compose(['logs','--no-color','api','openbao','event-relay']);assert.ok(!logs.includes(token),'Service token appeared in service logs');
assert.ok(!JSON.stringify(await admin.ok('system/health/history')).includes(token));
step('The periodic credential-store token renewed to a 24-hour period. The token value appeared in neither service logs nor API responses.');

// F-033: the review runtime reaches only its policy network and holds no host administration path.
const probe=`import socket,os,json
out={}
for host,port in [('postgres',5432),('openbao',8200),('object-storage',8333),('redis',6379),('rabbitmq',5672),('keycloak',8080),('ollama',11434)]:
    try: socket.create_connection((host,port),2).close(); out[host]='reachable'
    except Exception: out[host]='unreachable'
out['docker_socket']=os.path.exists('/var/run/docker.sock'); out['uid']=os.getuid()
try: open('/srv-write-test','w'); out['root_writable']=True
except OSError: out['root_writable']=False
print(json.dumps(out))`;
const reach=JSON.parse(compose(['exec','-T','agent-runtime','python','-c',probe]));
for(const host of ['postgres','openbao','object-storage','redis','rabbitmq','keycloak','ollama'])assert.equal(reach[host],'unreachable',host);
assert.equal(reach.docker_socket,false);assert.notEqual(reach.uid,0);assert.equal(reach.root_writable,false);
const unauth=compose(['exec','-T','agent-runtime','python','-c',"import urllib.request,urllib.error\ntry:\n urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8090/review',data=b'{}',headers={'content-type':'application/json'}));print(200)\nexcept urllib.error.HTTPError as e: print(e.code)"]);
assert.ok(['401','403'].includes(unauth.trim()),'Runtime accepted an unauthenticated review: '+unauth);
step('The review runtime ran as a non-root user on a read-only filesystem without a Docker socket, could not reach the database, vault, storage, cache, broker, identity or model services, and refused unauthenticated review requests.');

// F-030: control-plane interruption and duplicate event delivery publish each result once.
await admin.ok('auth/switch',{org:A.org.id});
const quiet=check=>async()=>{try{return await check()}catch{return false}};
const missionState=async id=>(await admin.ok('missions')).find(m=>m.id===id);
let interrupted;
compose(['pause','agent-runtime']);
try{
 interrupted=await admin.ok('missions',{title:'Interrupted review',objective:'Review the supplied laboratory snapshot.',engagement_id:A.grant.id,agent_id:A.agent.id});
 await admin.ok('missions/'+interrupted.id+'/approve',{});
 await until(async()=>(await missionState(interrupted.id)).state==='RUNNING',30000);
 compose(['kill','api']);
}finally{compose(['unpause','agent-runtime'])}
compose(['start','api']);
const finished=await until(quiet(async()=>{const m=await missionState(interrupted.id);if(['FAILED','CANCELLED'].includes(m.state))throw Error('Mission ended '+m.state);return m.state==='COMPLETED'&&m}),120000);
const tally=sql(`SELECT (SELECT count(*) FROM evidence WHERE mission_id='${finished.id}')||'/'||(SELECT count(*) FROM observation o JOIN evidence e ON e.id=o.evidence_id WHERE e.mission_id='${finished.id}')||'/'||(SELECT count(*) FROM audit_event WHERE subject='${finished.id}' AND action='mission.completed')||'/'||(SELECT attempt FROM mission WHERE id='${finished.id}')`).split('/').map(Number);
assert.deepEqual(tally.slice(0,3),[1,3,1],'Evidence, observations and completions after interruption: '+tally);assert.ok(tally[3]>=2,'The interrupted attempt was not retried');
const completion=sql(`SELECT id FROM outbox WHERE subject='${finished.id}' AND topic='mission.completed'`);
const notices=()=>sql(`SELECT count(*) FROM notification WHERE subject='${finished.id}' AND action='mission.completed'`);
await until(()=>notices()==='1',30000);
sql(`UPDATE outbox SET delivered=false WHERE id='${completion}'`);
await until(()=>sql(`SELECT delivered FROM outbox WHERE id='${completion}'`)==='t',30000);
await until(()=>!/aegis\.events\.\S+\s+[1-9]/.test(compose(['exec','-T','rabbitmq','rabbitmqctl','-q','list_queues','name','messages_ready'])),30000);
assert.equal(notices(),'1','A redelivered event produced a second notification');
step(`A review interrupted by killing the control plane was retried (attempt ${tally[3]}) and published exactly one evidence record, three observations and one completion. A redelivered completion event was consumed without a duplicate notification.`);

// F-084: removing a dependency degrades readiness observably and the transition is recorded and exported.
assert.equal((await admin.ok('system/health')).status,'ready');
compose(['stop','redis']);
try{
 const r=await until(async()=>{const x=await admin.request('system/health');return x.status===503&&await x.json()},30000);
 assert.equal(r.status,'degraded');assert.equal(r.cache,'unavailable');assert.equal(r.database,'ready');
 await until(async()=>(await admin.ok('system/health/history')).events.some(e=>e.dependency==='cache'&&e.status==='unavailable'),30000);
}finally{compose(['start','redis'])}
await until(async()=>(await admin.request('system/health')).status===200,60000);
await until(async()=>(await admin.ok('system/health/history')).events.some(e=>e.dependency==='cache'&&e.status==='ready'&&e.previous==='unavailable'),30000);
const scrape=await fetch(base+'/api/v1/system/metrics');assert.equal(scrape.status,401);
const metrics=compose(['exec','-T','prometheus','wget','-qO-','--header','Authorization: Bearer '+process.env.METRICS_TOKEN,'http://api:4000/api/v1/system/metrics']);
assert.match(metrics,/aegis_dependency_up\{dependency="cache"\} 1/);assert.match(metrics,/aegis_dependency_transitions_total\{dependency="cache"\} [1-9]/);assert.match(metrics,/# TYPE aegis_missions gauge/);
assert.ok(!metrics.includes(A.org.id)&&!metrics.includes(B.org.id),'Metrics exposed tenant identifiers');
const targets=await until(async()=>{const t=JSON.parse(compose(['exec','-T','prometheus','wget','-qO-','http://localhost:9090/api/v1/targets']));return t.data.activeTargets.find(x=>x.health==='up')&&t},60000);
assert.equal(targets.data.activeTargets[0].labels.job,'aegis-control-plane');
const rules=JSON.parse(compose(['exec','-T','prometheus','wget','-qO-','http://localhost:9090/api/v1/rules']));
assert.ok(rules.data.groups[0].rules.some(r=>r.name==='AegisDependencyUnavailable'));
step('Stopping the cache returned 503 with the cache marked unavailable and the transition recorded; recovery restored readiness and recorded the return. Unauthenticated metrics were refused, tenant identifiers were absent, and Prometheus scraped the control plane with the alert rules loaded.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['OPS-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('OPS-001 PASS');
