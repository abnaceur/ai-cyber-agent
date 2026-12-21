import {expect,test,type APIRequestContext} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {login,reportPageErrors} from './signin';

const headers={'x-aegis-request':'1'};
const post=(client:APIRequestContext)=>async(path:string,data:object,status?:number)=>{
 const r=await client.post('/api/v1/'+path,{data,headers});
 if(status){expect(r.status(),path).toBe(status);return}
 expect(r.ok(),path+' '+r.status()).toBeTruthy();
 return r.json();
};
// Only hand-written flags are used here. Do not read the test runner's own settings.
const samples=[
 {kind:'linux-system',label:'Linux system',name:'Sample workstation · System',property:'Kernel log access restricted',
  fields:{fullAddressRandomization:true,restrictedKernelLog:false,protectedHardlinks:true,protectedSymlinks:true}},
 {kind:'linux-network',label:'Linux network',name:'Sample workstation · Network',property:'Accept redirects by default',
  fields:{ignoreBroadcastEcho:true,synCookiesOnOverflowOnly:true,defaultAcceptRedirects:true,defaultAcceptSourceRoute:false}},
];

test('Linux host · workspace switch, independent restricted snapshots, revocation and recovery',async({page,request})=>{
 if(!/^aegis-check-[a-z0-9]+$/.test(process.env.COMPOSE_PROJECT_NAME??''))throw Error('Requires a disposable installation');
 reportPageErrors(page);
 expect((await login(page.request,JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8')))).ok()).toBeTruthy();
 const operator=post(page.request),customer=post(request);
 const workspace=async()=>{
  const r=await page.request.get('/api/v1/workspace');expect(r.ok()).toBeTruthy();return r.json();
 };
 const home=(await workspace()).user;
 const org=await operator('organizations',{organization:'Host review '+randomUUID()});
 await page.goto('/#assets');
 const dialog=page.getByRole('dialog');
 async function switchWorkspace(id:string,name:string){
  await page.locator('.orgButton').click();
  await dialog.getByLabel('Your organizations').selectOption(id);
  await dialog.getByRole('button',{name:'Switch workspace'}).click();
  await expect(page.locator('.orgButton strong')).toHaveText(name);
  await expect(page.locator('h1')).toHaveText('Assets');
 }
 await switchWorkspace(org.id,org.name);
 const owner={email:randomUUID()+'@aegis.invalid',password:randomUUID()};
 await operator('users',{...owner,role:'CUSTOMER_ADMIN'});
 expect((await login(request,owner)).ok()).toBeTruthy();
 const agent=await operator('agents',{name:'Host configuration reviewer',role:'Local reviewer',capabilities:['snapshot.review'],data_policy:'local-only'});
 for(const sample of samples){
  const {kind,label,name,property,fields}=sample;
  const body=JSON.stringify(fields);
  await page.getByRole('button',{name:'Register asset',exact:true}).click();
  await dialog.getByLabel('Assessment category').selectOption({label});
  await expect(dialog.getByText('python3 scripts/host-snapshot.py '+kind.split('-')[1])).toBeVisible();
  const classification=dialog.getByLabel('Data classification');
  await expect(classification).toHaveValue('restricted');
  await expect(classification.locator('option')).toHaveCount(1);
  await dialog.getByLabel('Asset name').fill(name);
  const input=dialog.getByLabel('Configuration snapshot');
  await expect(input).toHaveValue('');
  await input.fill(JSON.stringify({...fields,extra:true}));
  await dialog.getByRole('button',{name:'Register asset'}).click();
  await expect(dialog.getByRole('alert')).toContainText('exact boolean fields');
  await input.fill(body);
  await dialog.getByRole('button',{name:'Register asset'}).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('row').filter({hasText:name})).toContainText(label);
  await page.getByRole('button',{name,exact:true}).click();
  await expect(dialog.getByText(property,{exact:true})).toBeVisible();
  await expect(dialog.getByLabel('Evidence type')).toHaveValue('document');
  await expect(dialog.getByText('No ownership verification has been requested.')).toBeVisible();
  await page.setViewportSize({width:375,height:812});
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.setViewportSize({width:1366,height:768});
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  for(const classification of ['confidential','internal'])await operator('assets',{name,kind,body,classification},400);
 }
 const {assets,engagements,missions,evidence}=await workspace();
 expect([assets.length,engagements.length,missions.length,evidence.length]).toEqual([2,0,0,0]);
 for(const a of assets){
  expect(a).toMatchObject({classification:'restricted',laboratory:false});
  const scope={asset_id:a.id,snapshot_id:a.snapshot_id,reference:'Synthetic configuration permission',expires:new Date(Date.now()+3600000).toISOString()};
  await operator('engagements',scope,403);
  await customer('engagements',scope,400);
  const verification=await operator('assets/'+a.id+'/ownership',{method:'document',subject:'Synthetic inventory',snapshot_id:a.snapshot_id,document:'Synthetic inventory record for '+a.name});
  const decision={decision:'approve',reason:'Synthetic inventory confirmed',valid_days:1};
  await operator('ownership/'+verification.id+'/review',decision,400);
  await customer('ownership/'+verification.id+'/review',decision);
  await customer('engagements',{...scope,snapshot_id:assets.find((other:any)=>other.id!==a.id).snapshot_id},404);
  // Cover revocation both before approval and after approval while dispatch waits for its window.
  const queued=a.kind==='linux-network';
  const grant=await customer('engagements',queued?{...scope,starts_at:new Date(Date.now()+600000).toISOString()}:scope);
  const mission={title:'Host review '+a.kind,objective:'Verify synthetic flags only',engagement_id:grant.id,agent_id:agent.id,deliverables:['compliance-report']};
  const held=await operator('missions',mission);
  expect(held.state).toBe('AWAITING_APPROVAL');
  if(queued){
   expect((await operator('missions/'+held.id+'/approve',{})).approved).toBe(true);
   expect((await workspace()).missions.find((m:any)=>m.id===held.id).state).toBe('QUEUED');
  }
  await customer('engagements/'+grant.id+'/revoke',{});
  expect((await workspace()).missions.find((m:any)=>m.id===held.id).state).toBe('CANCELLED');
  await operator('missions',mission,404);
  const fresh=await customer('engagements',scope);
  const m=await operator('missions',{...mission,engagement_id:fresh.id});
  expect((await operator('missions/'+m.id+'/approve',{})).approved).toBe(true);
  await expect.poll(async()=>(await workspace()).missions.find((x:any)=>x.id===m.id).state,{timeout:30000}).toBe('COMPLETED');
  const results=await workspace();
  expect(results.evidence.some((e:any)=>e.mission_id===held.id)).toBe(false);
  const ev=results.evidence.find((e:any)=>e.mission_id===m.id);
  const details=await (await page.request.get('/api/v1/evidence/'+ev.id)).json();
  expect(details.body).toBe(a.body);expect(details.integrity).toBe(true);
  expect(details.observations).toHaveLength(4);
  expect(details.observations.filter((x:any)=>!x.passed)).toHaveLength(1);
  expect(details.observations.every((x:any)=>x.rule.startsWith(a.kind+'.'))).toBe(true);
  const report=results.reports.find((r:any)=>r.mission_id===m.id);
  const doc=await (await page.request.get('/api/v1/reports/'+report.id+'/export/json')).json();
  expect(doc.framework.controls).toHaveLength(4);
  expect(doc.framework.controls.every((x:any)=>x.rule.startsWith(a.kind+'.'))).toBe(true);
  await page.getByRole('button',{name:a.name,exact:true}).click();
  await dialog.getByRole('button',{name:'Add snapshot revision'}).click();
  await expect(dialog.getByLabel('Configuration snapshot')).toHaveValue('');
  await dialog.getByLabel('Configuration snapshot').fill(JSON.stringify(JSON.parse(a.body),null,2));
  await dialog.getByRole('button',{name:'Save revision'}).click();
  await expect(dialog).toBeHidden();
  const revised=(await workspace()).assets.find((x:any)=>x.id===a.id);
  expect(revised.snapshot_id).not.toBe(a.snapshot_id);
  await customer('engagements',{...scope,snapshot_id:revised.snapshot_id},400);
 }
 await switchWorkspace(home.org,home.organization);
 for(const a of assets){
  await expect(page.getByRole('button',{name:a.name,exact:true})).toHaveCount(0);
  await operator('assets/'+a.id+'/snapshots',{body:a.body},404);
 }
 await switchWorkspace(org.id,org.name);
 await page.reload();
 for(const a of assets)await expect(page.getByRole('button',{name:a.name,exact:true})).toBeVisible();
 await customer('auth/logout',{});await operator('auth/logout',{});
});
