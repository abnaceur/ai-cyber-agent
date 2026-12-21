// APPROVAL-001: attributable denial and separation of mission requester and approver.
// Runs against an installation whose administrator credentials are in AEGIS_TEST_CREDS.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {Client,creds,until} from './helpers.mjs';

const admin=new Client(),reviewer=new Client(),outsider=new Client();
const fixture=readFileSync('laboratory/fixtures/container-baseline.json','utf8');
const notes=[];
const step=(text)=>{notes.push(text);console.log('·',text)};
const mission=async(client,id)=>(await client.ok('missions')).find(m=>m.id===id);
const denied=async(response,status)=>{assert.equal(response.status,status);await response.json()};

if(!(await admin.ok('auth/status')).configured)await admin.ok('auth/setup',{...creds,organization:'Approval laboratory',token:process.env.BOOTSTRAP_TOKEN});
await admin.ok('auth/login',creds);
await outsider.ok('auth/login',creds);
const suffix=randomBytes(4).toString('hex');
const org=await admin.ok('organizations',{organization:'Approval separation '+suffix});
await admin.ok('auth/switch',{org:org.id});

const asset=await admin.ok('assets',{name:'Separation fixture',kind:'container',body:fixture});
const grant=await admin.ok('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Synthetic fixture authorization '+suffix,expires:new Date(Date.now()+86400000).toISOString()});
const agent=await admin.ok('agents',{name:'Sentinel',role:'Configuration auditor'});
const request=title=>admin.ok('missions',{title,objective:'Review the supplied laboratory snapshot.',engagement_id:grant.id,agent_id:agent.id});

// Denial is attributable, terminal and closes the task graph.
const first=await request('Denied request');
await denied(await admin.request('missions/'+first.id+'/deny',{reason:'no'}),400);
assert.deepEqual(await admin.ok('missions/'+first.id+'/deny',{reason:'Change window not agreed'}),{denied:true});
const closed=await mission(admin,first.id);
assert.equal(closed.state,'DENIED');assert.equal(closed.decision_reason,'Change window not agreed');assert.ok(closed.denied_by&&closed.decided_at&&!closed.approved_by);
assert.ok((await admin.ok('missions/'+first.id+'/tasks')).every(t=>t.state==='DENIED'));
assert.ok((await admin.ok('missions/'+first.id+'/messages')).some(m=>m.body==='Approval denied: Change window not agreed'));
await denied(await admin.request('missions/'+first.id+'/approve',{}),400);
assert.ok(!(await admin.ok('approvals')).some(a=>a.id===first.id));
step('A reviewer denial recorded its reason, closed the task graph and blocked later approval.');

// Separation cannot be required without a second approver.
await denied(await admin.request('organization/approval-policy',{separate_approval:true}),400);
const member={email:'reviewer-'+suffix+'@aegis.invalid',password:randomBytes(18).toString('hex')};
await admin.ok('users',{...member,role:'SECURITY_REVIEWER'});
assert.deepEqual(await admin.ok('organization/approval-policy',{separate_approval:true}),{separate_approval:true});
assert.equal((await admin.ok('workspace')).separate_approval,true);
step('Separation required a second approving member before it could be enabled.');

// The requester cannot decide on their own request.
const second=await request('Separated request');
const pending=(await admin.ok('approvals')).find(a=>a.id===second.id);
assert.equal(pending.requested_by,creds.email);
const self=await admin.ok('missions/'+second.id+'/approve',{});
assert.equal(self.approved,false);assert.match(self.reason,/different reviewer/);
assert.equal((await admin.ok('missions/'+second.id+'/deny',{reason:'Self withdrawal attempt'})).denied,false);
assert.equal((await mission(admin,second.id)).state,'AWAITING_APPROVAL');
const trail=await admin.ok('audit-logs');
assert.equal(trail.filter(e=>e.subject===second.id&&e.action==='approval.separation.denied').length,2);
assert.ok(trail.some(e=>e.action==='approval.separation.required'));
step('The requester was refused both decisions and each refusal was audited.');

// Least privilege and tenant isolation.
await reviewer.ok('auth/login',member);
await denied(await reviewer.request('organization/approval-policy',{separate_approval:false}),403);
await denied(await outsider.request('missions/'+second.id+'/deny',{reason:'Cross-tenant attempt'}),404);
await denied(await outsider.request('missions/'+second.id+'/approve',{}),404);
step('A reviewer could not change the policy and another tenant could not see the request.');

// An independent reviewer approves and execution proceeds under the policy.
assert.deepEqual(await reviewer.ok('missions/'+second.id+'/approve',{}),{approved:true});
const done=await until(async()=>{const m=await mission(admin,second.id);if(['FAILED','CANCELLED'].includes(m.state))throw Error('Mission ended '+m.state+' '+m.error);return m.state==='COMPLETED'&&m});
assert.equal(done.approved_by,(await reviewer.ok('auth/status')).user.actor);
step('An independent reviewer approved and the mission completed through every policy check.');

// Relaxing the policy is attributable and restores single-operator approval.
assert.deepEqual(await admin.ok('organization/approval-policy',{separate_approval:false}),{separate_approval:false});
const third=await request('Single operator request');
assert.deepEqual(await admin.ok('missions/'+third.id+'/approve',{}),{approved:true});
assert.ok((await admin.ok('audit-logs')).some(e=>e.action==='approval.separation.relaxed'));
step('Relaxing separation was audited and self-approval resumed.');

const file=process.env.AEGIS_TEST_DIR?process.env.AEGIS_TEST_DIR+'/api-results.json':null;
const results=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
results['APPROVAL-001']={status:'PASS',note:notes.join(' ')};
if(file)writeFileSync(file,JSON.stringify(results,null,2));
console.log('APPROVAL-001 PASS');
