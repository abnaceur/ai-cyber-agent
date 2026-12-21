import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {login,reportPageErrors} from './signin';

test.beforeEach(async({page})=>{
 if(!/^aegis-check-[a-z0-9]+$/.test(process.env.COMPOSE_PROJECT_NAME??''))throw Error('Requires a disposable installation');
 reportPageErrors(page);
 const user=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
 expect((await login(page.request,user)).ok()).toBeTruthy();
});

test('The current workspace lists effective access, with a fresh shell and a working skip link',async({page})=>{
 for(const path of ['/','/portal']){
  const response=await page.request.get(path);
  expect(response.ok()).toBeTruthy();
  expect(response.headers()['cache-control']).toContain('private');
  expect(response.headers()['cache-control']).toContain('no-store');
 }
 const workspace=await (await page.request.get('/api/v1/workspace')).json();
 const access=page.getByRole('region',{name:'Your access'});
 for(const width of [320,1024]){
  await page.setViewportSize({width,height:768});
  await page.goto('/#settings/workspace');
  await expect(access).toBeInViewport();
  await expect(access).toContainText('Super admin');
  await expect(access).toContainText(workspace.user.organization);
  await access.locator('summary').click();
  await expect(access.locator('li code')).toHaveText([...workspace.permissions].sort());
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await access.locator('summary').click();
  await page.getByRole('link',{name:'Skip to content'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.locator('h1')).toHaveText('Settings');
  await expect(page).toHaveURL(/#settings\/workspace$/);
 }
});

test('An unsigned organization can configure account providers and receives a refusal without publishing',async({page})=>{
 const post=async(path:string,data:object)=>{
  const result=await page.request.post('/api/v1/'+path,{headers:{'x-aegis-request':'1'},data});
  expect(result.ok(),path+' '+result.status()).toBeTruthy();
  return result.json();
 };
 const get=async(path:string)=>{
  const result=await page.request.get('/api/v1/'+path);expect(result.ok()).toBeTruthy();return result.json();
 };
 const {id:org}=await post('organizations',{organization:'Account UI '+randomUUID()});
 await post('auth/switch',{org});
 for(const kind of ['codex','claude'])expect((await post(kind+'/status',{})).state).toBe('AUTHENTICATION_REQUIRED');
 const auditor=await post('agents',{name:'Fixture auditor',role:'Configuration reviewer'});
 const asset=await post('assets',{name:'Account UI sample',kind:'container',classification:'internal',body:readFileSync('laboratory/fixtures/container-baseline.json','utf8')});
 const grant=await post('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Disposable synthetic review',expires:new Date(Date.now()+3600000).toISOString()});
 const mission=await post('missions',{title:'Account UI review',objective:'Review the supplied fixture.',engagement_id:grant.id,agent_id:auditor.id});
 await post('missions/'+mission.id+'/approve',{});
 await expect.poll(async()=> (await get('missions'))[0].state,{timeout:30000}).toBe('COMPLETED');
 await page.goto('/#providers');
 const dialog=page.getByRole('dialog');
 const navigate=async(name:string)=>{
  await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  await expect(page.locator('h1')).toHaveText(name);
 };
 for(const [kind,model] of [['codex','default'],['claude','sonnet']]){
  const name=kind+' account connection',reviewer=kind+' independent reviewer';
  await navigate('Providers');
  await page.getByRole('button',{name:'Add provider',exact:true}).click();
  await dialog.getByLabel('Approved endpoint').selectOption(kind+'-account');
  await expect(dialog.getByRole('link',{name:'account sign-in'})).toHaveAttribute('href','#settings/'+kind);
  await dialog.getByLabel('Installed model').selectOption(model);
  await dialog.getByLabel('Connection name').fill(name);
  await dialog.getByRole('button',{name:'Register provider'}).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button',{name,exact:true}).click();
  await expect(dialog.getByLabel('New credential')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Test account sign-in'}).click();
  await expect(page.getByRole('row').filter({hasText:name})).toContainText('Degraded');
  await page.getByRole('button',{name,exact:true}).click();
  await dialog.getByRole('link',{name:'Manage account sign-in'}).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[id="settings/'+kind+'"]')).toBeInViewport();
  await navigate('Agent fleet');
  await page.getByRole('button',{name:'Register agent',exact:true}).click();
  await dialog.getByLabel('Agent name').fill(reviewer);
  await dialog.getByLabel('Peer-review intelligence').selectOption({label:name+' · '+model});
  await dialog.getByLabel('Capabilities').selectOption('evidence.review');
  await dialog.getByRole('button',{name:'Register agent',exact:true}).click();
  await expect(dialog.getByRole('alert')).toContainText('local-only');
  await dialog.getByRole('combobox',{name:'Data policy',exact:true}).selectOption('cloud-permitted');
  await dialog.getByRole('button',{name:'Register agent',exact:true}).click();
  await expect(dialog).toBeHidden();
  await navigate('Missions');
  await page.getByRole('button',{name:'Account UI review',exact:true}).click();
  await dialog.getByLabel('Review agent').selectOption({label:reviewer+' · Cloud permitted'});
  await expect(dialog).toContainText('Restricted evidence stays local');
  await dialog.getByRole('button',{name:'Request interpretation'}).click();
  await expect(dialog.getByRole('alert')).toContainText('not signed in',{timeout:20000});
  await page.keyboard.press('Escape');
  expect((await get('missions/'+mission.id+'/messages')).filter((m:{interpretation:boolean})=>m.interpretation)).toHaveLength(0);
  const records=(await get('providers/usage')).filter((r:{agent_kind:string})=>r.agent_kind===kind);
  expect(records.map((r:{outcome:string})=>r.outcome)).toEqual(['REFUSED']);
 }
});

test('An analyst sees their own effective permissions without account management controls',async({page})=>{
 const analyst={email:randomUUID()+'@aegis.invalid',password:randomUUID()};
 const headers={'x-aegis-request':'1'};
 const invited=await page.request.post('/api/v1/users',{headers,data:{...analyst,role:'SECURITY_ANALYST'}});
 expect(invited.ok()).toBeTruthy();
 await page.request.post('/api/v1/auth/logout',{headers,data:{}});
 expect((await login(page.request,analyst)).ok()).toBeTruthy();
 let accountRequests=0;
 page.on('request',r=>{if(/\/api\/v1\/(codex|claude)\//.test(r.url()))accountRequests++});
 await page.goto('/#settings/codex');
 await expect(page.locator('h1')).toHaveText('Settings');
 const access=page.getByRole('region',{name:'Your access'});
 await expect(access).toContainText('Security analyst');
 await access.locator('summary').click();
 const permissions=JSON.parse(readFileSync('apps/api/roles.json','utf8')).SECURITY_ANALYST;
 await expect(access.locator('li code')).toHaveText(permissions.sort());
 await expect(page.getByRole('button',{name:'Add member',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Providers',exact:true})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:/Codex account|Claude Code account/})).toHaveCount(0);
 await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog');
 await palette.getByRole('textbox').fill('Codex');
 await expect(palette.getByRole('button',{name:/Codex account/})).toHaveCount(0);
 expect(accountRequests).toBe(0);
 for(const kind of ['codex','claude']){
  expect((await page.request.post('/api/v1/'+kind+'/status',{headers,data:{}})).status()).toBe(403);
 }
});
