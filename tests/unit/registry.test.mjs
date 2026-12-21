import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('100 permanent unique feature IDs with documented scope, prerequisites and verification',()=>{
 const sections=readFileSync('features.md','utf8').split(/^## F-/m).slice(1);
 assert.equal(sections.length,100);
 sections.forEach((s,i)=>{assert.equal(s.slice(0,3),String(i+1).padStart(3,'0'));for(const field of ['Description','Priority','Status','Dependencies','Functional Requirements','Technical Requirements','UI/UX Requirements','Security Requirements','Acceptance Criteria','Automated Tests','Implementation References','Known Limitations','Verification Evidence','Last Updated'])assert.ok(s.includes('### '+field+'\n'),field);assert.match(s,/### Status\n(?:NOT_STARTED|IN_PROGRESS|IMPLEMENTED|TESTING|COMPLETED|BLOCKED|FAILED|DEFERRED)\b/)})
});
test('API inventory includes authenticated evidence and external lease routes',()=>{
 const schema=JSON.parse(readFileSync('docs/api/openapi.json'));
 assert.deepEqual(schema.paths['/evidence/{id}'].get.security,[{sessionCookie:[]}]);
 assert.deepEqual(schema.paths['/worker-channel/result'].post.security,[{workerBearer:[]}]);
 assert.ok(Object.keys(schema.paths).length>=45)
});

test('every API route declares its access rule and only credential endpoints are public',()=>{
 const schema=JSON.parse(readFileSync('docs/api/openapi.json'));
 const publicRoutes=[];
 for(const [path,ops] of Object.entries(schema.paths))for(const [method,op] of Object.entries(ops)){
  assert.ok(op['x-access'],method+' '+path+' has no declared access');
  if(op['x-access']==='public')publicRoutes.push(method+' '+path);
 }
 // Metrics bypass the session guard but require the deployment's metrics bearer token (tests/integration/operations.mjs).
 assert.deepEqual(publicRoutes.sort(),['get /auth/oidc/callback','get /auth/oidc/start','get /auth/status','get /system/health','get /system/metrics','post /auth/login','post /auth/logout','post /auth/setup','post /telemetry/events','post /worker-channel/poll','post /worker-channel/result']);
});

test('every authenticated mutating route writes an attributable audit event',async()=>{
 const ts=(await import('typescript')).default;const {readdirSync}=await import('node:fs');
 // Read-only queries sent as POST (verification, matching, answering), and handlers whose audit happens in a named helper that is itself checked below.
 const delegated={'missions':'createMission','checkpoint/verify':null,'workers':'approvePairing','workers/:id/rotate':'approvePairing','missions/:id/reports':'draftReport','notifications/preferences':'setPref','portal/notifications/preferences':'setPref','knowledge/ingest':'runJob','findings/review-bulk':'reviewFinding','findings/:id/review':'reviewFinding','intelligence/match':null,'knowledge/answer':null};
 const helpers={approvePairing:'apps/api/src/worker-pairing.ts',draftReport:'apps/api/src/reports.ts',setPref:'apps/api/src/integrations.ts',runJob:'apps/api/src/intelligence-kb.ts',reviewFinding:'apps/api/src/operations.ts',createMission:'apps/api/src/operations.ts'};
 const missing=[];
 for(const file of readdirSync('apps/api/src').filter(f=>f.endsWith('.ts'))){
  const sf=ts.createSourceFile(file,readFileSync('apps/api/src/'+file,'utf8'),ts.ScriptTarget.Latest,true);
  for(const cls of sf.statements.filter(ts.isClassDeclaration))for(const m of cls.members.filter(ts.isMethodDeclaration)){
   const decs=(ts.getDecorators(m)??[]).map(d=>d.expression).filter(ts.isCallExpression);
   const route=decs.find(e=>['Post','Delete'].includes(e.expression.getText()));const access=decs.find(e=>['Permit','Public','Session'].includes(e.expression.getText()));
   if(!route||access?.expression.getText()==='Public')continue;
   const path=route.arguments[0]?.text;const calls=new Set();const walk=n=>{if(ts.isCallExpression(n))calls.add(n.expression.getText());ts.forEachChild(n,walk)};walk(m.body);
   if(calls.has('audit'))continue;
   if(path in delegated&&(delegated[path]===null||calls.has(delegated[path])))continue;
   missing.push(file+' '+path);
  }
 }
 assert.deepEqual(missing,[]);
 for(const [name,file] of Object.entries(helpers))assert.match(readFileSync(file,'utf8'),new RegExp('export async function '+name+'[\\s\\S]*?await audit\\('));
});
test('artifact types in the API match the runtime adapters and control catalog',()=>{
 const api=[...readFileSync('apps/api/src/artifacts.ts','utf8').matchAll(/^ '([a-z-]+)':\{label:/gm)].map(m=>m[1]).sort();
 const runtime=readFileSync('services/agent-runtime/adapters.py','utf8');
 const adapters=[...runtime.slice(runtime.indexOf('ADAPTERS = {'),runtime.indexOf('}',runtime.indexOf('ADAPTERS = {'))).matchAll(/"([a-z-]+)": [a-z_]+/g)].map(m=>m[1]).sort();
 const controls=readFileSync('services/agent-runtime/controls.py','utf8');
 assert.equal(api.length,12);assert.deepEqual(api,adapters);
 for(const kind of api)assert.ok(controls.includes('\n    "'+kind+'": ['),kind);
});

test('the nine delivery phases cover the registry exactly once in dependency order',()=>{
 const registry=readFileSync('features.md','utf8');
 const phases=registry.split('## Delivery phases')[1].split('## Acceptance scenarios')[0]
   .split('\n').filter(line=>/^\| \d+ \|/.test(line));
 assert.deepEqual(phases.map(s=>Number(s.split('|')[1])),[1,2,3,4,5,6,7,8,9]);
 const all=phases.flatMap(line=>line.match(/F-\d{3}/g)??[]);
 assert.equal(all.length,100);
 const order=new Map(all.map((id,i)=>[id,i]));
 assert.equal(order.size,100);
 for(const section of registry.split(/^## F-/m).slice(1)){
  const id='F-'+section.slice(0,3);
  assert.ok(order.has(id),id);
  const dependencies=section.split('### Dependencies\n')[1].split('###')[0].match(/F-\d{3}/g)??[];
  for(const earlier of dependencies)assert.ok(order.get(earlier)<order.get(id),earlier+' must precede '+id);
 }
 const rows=registry.split('## Acceptance scenarios')[1].split('## F-001')[0];
 assert.deepEqual([...rows.matchAll(/^\| (AT-\d{3}) \| .+ \|$/gm)].map(m=>m[1]),Array.from({length:20},(_,i)=>'AT-'+String(i+1).padStart(3,'0')));
});
