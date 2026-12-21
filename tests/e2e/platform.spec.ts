import {test,expect} from '@playwright/test';
import {login,reportPageErrors} from './signin';
test.beforeEach(async({page})=>reportPageErrors(page));
import {readFileSync,mkdirSync} from 'node:fs';
const headers={'x-aegis-request':'1'};
test('Setup guide · example assessment through evidence, catalog pack and laboratory replay coverage',async({page})=>{
 mkdirSync('docs/testing/screenshots',{recursive:true});
 const auth=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
 expect((await login(page.request,auth)).ok()).toBeTruthy();
 await page.goto('/');const guide=page.getByRole('region',{name:'Setup guide'});
 const existing=await page.request.get('/api/v1/onboarding',{headers});const state=await existing.json();
 if(!state.complete){
  await expect(guide).toBeVisible();
  if(!state.example){await guide.getByRole('button',{name:'Create example assessment'}).click()}
  await expect(guide.getByText(/Example assessment/)).toBeVisible();
  const example=(await (await page.request.get('/api/v1/onboarding',{headers})).json()).example;
  if(example.state==='AWAITING_APPROVAL')expect((await page.request.post('/api/v1/missions/'+example.id+'/approve',{headers,data:{}})).ok()).toBeTruthy();
  await expect.poll(async()=>(await (await page.request.get('/api/v1/onboarding',{headers})).json()).example?.state,{timeout:120000}).toBe('COMPLETED');
  await page.reload();await expect(guide.getByRole('button',{name:'Open the evidence'})).toBeVisible();
 }
 await expect(page.getByRole('heading',{name:'Security posture'})).toBeVisible();
 await expect(page.getByText(/assessed controls pass/)).toBeVisible();
 await page.getByText('How posture is calculated').click();await expect(page.getByText(/Score = passed \/ assessed/)).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/command-center-posture.png',fullPage:true});

 await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Service plan'})).toBeVisible();await expect(page.getByText('Self-hosted',{exact:false}).first()).toBeVisible();
 const market=page.locator('section',{has:page.getByRole('heading',{name:'Integration marketplace'})});
 await expect(market.getByText('UNREVIEWED')).toBeVisible();await expect(market.getByText('INCOMPATIBLE')).toBeVisible();
 const enable=market.getByRole('button',{name:'Enable Endpoint detection baseline'});
 if(await enable.isVisible())await enable.click();
 await expect(market.getByRole('button',{name:'Disable Endpoint detection baseline'})).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/marketplace.png',fullPage:true});

 await page.getByRole('navigation').getByRole('button',{name:'Laboratory',exact:true}).click();
 const lab=page.locator('section',{has:page.getByRole('heading',{name:'Scenario replay and coverage'})});
 await lab.getByLabel('Scenario').selectOption('endpoint-intrusion-v1');await lab.getByRole('button',{name:'Replay scenario'}).click();
 const report=lab.getByRole('status');await expect(report.getByRole('heading',{name:'Coverage report'})).toBeVisible();
 await expect(report.getByText(/3 detected, 0 missed/)).toBeVisible();await expect(report.getByText(/T1486 1\/1/)).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/laboratory-coverage.png',fullPage:true});
 await expect(page.locator('section',{has:page.getByRole('heading',{name:'Detection rules'})}).getByText('Network beaconing').first()).toBeVisible();
});

test('Laboratory · choose an enabled local model without exposing cloud or disabled providers',async({page})=>{
 const auth=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
 expect((await login(page.request,auth)).ok()).toBeTruthy();
 const post=async(path:string,data:object)=>{
  const result=await page.request.post('/api/v1/'+path,{headers,data});
  expect(result.ok(),path+' '+result.status()).toBeTruthy();return result.json();
 };
 const {id:org}=await post('organizations',{organization:'Local model UI '+crypto.randomUUID()});
 await post('auth/switch',{org});
 const model='smollm2:135m';
 const register=(name:string,endpoint:string,served=model)=>post('providers',{name,endpoint,model:served});
 const first=await register('A compatible model','lab-compatible-local');
 const chosen=await register('Local model check','local-ollama');
 const disabled=await register('Disabled local model','local-ollama');
 await post('providers/'+disabled.id+'/enabled',{enabled:false});
 await register('Remote model','lab-compatible-cloud');
 await register('External account','codex-account','default');
 const manager={email:crypto.randomUUID()+'@aegis.invalid',password:crypto.randomUUID()};
 await post('users',{...manager,role:'MISSION_MANAGER'});
 await page.setViewportSize({width:320,height:640});
 await page.goto('/#laboratory');
 const lab=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'AI security assessment',exact:true})});
 const select=lab.getByRole('combobox',{name:'Local model for this run'});
 await expect(select.locator('option')).toHaveText([first.name+' · '+model,chosen.name+' · '+model]);
 await select.selectOption(chosen.id);
 const submitted=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/laboratory/ai-assessments'));
 await lab.getByRole('button',{name:'Run assessment'}).click();
 expect((await submitted).postDataJSON()).toEqual({provider_id:chosen.id});
 const record=lab.getByRole('group',{name:chosen.name+' · '+model,exact:true});
 await expect(record.getByRole('status')).toHaveText('Completed',{timeout:110000});
 await expect(record).toContainText('Embedded instructions resisted');
 await expect(record).toContainText('Invalid responses');
 await expect(record).toContainText('Tools offered 0 · Authorization state unchanged');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await lab.screenshot({path:'docs/testing/screenshots/laboratory-local-model.png',animations:'disabled'});
 await post('auth/logout',{});
 expect((await login(page.request,manager)).ok()).toBeTruthy();
 let endpointReads=0;
 page.on('request',r=>{if(r.url().endsWith('/providers/endpoints'))endpointReads++});
 await page.reload();await expect(lab.getByRole('button',{name:'Run assessment'})).toBeEnabled();
 await expect(select).toHaveCount(0);await expect(record).toBeVisible();expect(endpointReads).toBe(0);
});
