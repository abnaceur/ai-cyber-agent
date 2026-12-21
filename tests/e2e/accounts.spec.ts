import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {login,reportPageErrors} from './signin';

const admin=()=>JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
const headers={'x-aegis-request':'1'};
test.beforeEach(async({page})=>{
 reportPageErrors(page);
 expect((await login(page.request,admin())).ok()).toBeTruthy();
});

test('Settings stays visible and opens account controls on desktop and mobile',async({page})=>{
 for(const [width,height] of [[1366,768],[1024,768],[768,1024],[390,844],[320,568]]){
  await page.setViewportSize({width,height});
  await page.goto('/');await expect(page.locator('h1')).toHaveText('Command center');
  const settings=width>900?page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}):page.getByRole('button',{name:'Open settings'});
  await expect(settings).toBeInViewport({ratio:1});await settings.click();
  await expect(page.locator('h1')).toHaveText('Settings');
  const start=page.getByRole('button',{name:'Start device sign-in'});
  await expect(start).toBeInViewport();
  await page.getByRole('link',{name:'Claude Code',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Claude Code account'})).toBeInViewport();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Claude Code account'})).toBeInViewport();
  await page.keyboard.press('Control+k');const palette=page.getByRole('dialog');
  await palette.getByRole('textbox').fill('Codex');await palette.getByRole('button',{name:/Codex account/}).click();
  await expect(start).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('Portal switch signs the customer out and opens settings only for an operator',async({page})=>{
 const viewer={email:randomUUID()+'@aegis.invalid',password:randomUUID()};
 const added=await page.request.post('/api/v1/users',{headers,data:{...viewer,role:'CUSTOMER_VIEWER'}});
 expect(added.ok()).toBeTruthy();
 await page.request.post('/api/v1/auth/logout',{headers,data:{}});
 expect((await login(page.request,viewer)).ok()).toBeTruthy();
 await page.goto('/#settings/codex');
 await expect(page.locator('h1')).toHaveText('Customer portal');
 await expect(page.getByText('Customer viewer',{exact:true})).toBeVisible();
 await expect(page.getByRole('navigation')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Start device sign-in'})).toHaveCount(0);
 expect((await page.request.post('/api/v1/codex/status',{headers,data:{}})).status()).toBe(403);
 await page.getByRole('button',{name:'Switch to operator sign-in'}).click();
 await expect(page.getByLabel('Email address')).toBeVisible();
 expect((await (await page.request.get('/api/v1/auth/status')).json()).user).toBeNull();
 await page.getByLabel('Email address').fill(admin().email);
 await page.getByLabel('Password',{exact:true}).fill(admin().password);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.locator('h1')).toHaveText('Settings');
 await expect(page.getByRole('button',{name:'Start device sign-in'})).toBeInViewport();
 await expect(page).toHaveURL(/\/#settings$/);
});

test('A host administrator changes a membership, expires old sessions and the new login reaches Settings',async({page})=>{
 if(!process.env.COMPOSE_PROJECT_NAME?.startsWith('aegis-check-'))throw Error('Requires disposable project');
 const member={email:randomUUID()+'@aegis.invalid',password:randomUUID()};
 const {user}=await (await page.request.get('/api/v1/auth/status')).json();
 const add=await page.request.post('/api/v1/users',{headers,data:{...member,role:'CUSTOMER_VIEWER'}});
 expect(add.ok()).toBeTruthy();
 const transition=(org:string,from:string,role:string,credentials=admin())=>spawnSync('docker',
  ['compose','exec','-T','api','node','-e',readFileSync('scripts/member-role.cjs','utf8'),'--',org,member.email,from,role],
  {input:JSON.stringify(credentials),encoding:'utf8',timeout:20000});
 await page.request.post('/api/v1/auth/logout',{headers,data:{}});
 expect((await login(page.request,member)).ok()).toBeTruthy();
 await page.goto('/portal');await expect(page.locator('h1')).toHaveText('Customer portal');
 expect(transition(user.org,'CUSTOMER_VIEWER','SUPER_ADMIN',member).status).toBe(1);
 expect(transition(randomUUID(),'CUSTOMER_VIEWER','SUPER_ADMIN').status).toBe(1);
 expect(transition(user.org,'ORGANIZATION_ADMIN','SUPER_ADMIN').status).toBe(1);
 expect((await page.request.get('/api/v1/workspace')).status()).toBe(403);
 const done=transition(user.org,'CUSTOMER_VIEWER','SUPER_ADMIN');
 expect(done.status).toBe(0);
 expect(JSON.parse(done.stdout)).toMatchObject({role:'SUPER_ADMIN',providerManagement:true});
 expect((await page.request.get('/api/v1/workspace')).status()).toBe(401);
 await page.reload();await expect(page.getByLabel('Email address')).toBeVisible();
 await page.getByLabel('Email address').fill(member.email);
 await page.getByLabel('Password',{exact:true}).fill(member.password);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.locator('h1')).toHaveText('Command center');await expect(page).toHaveURL(/\/$/);
 const permissionList=JSON.parse(readFileSync('apps/api/roles.json','utf8')).SUPER_ADMIN;
 const workspace=await (await page.request.get('/api/v1/workspace')).json();
 expect(workspace.permissions.sort()).toEqual(permissionList.sort());
 await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Codex account'})).toBeVisible();
 expect((await (await page.request.get('/api/v1/audit/verify')).json()).verified).toBe(true);
 const created=await page.request.post('/api/v1/integrations/credentials',{headers,
  data:{name:'Disposable member access',scopes:['workspace.read'],expires_days:1}});
 expect(created.ok()).toBeTruthy();
 const {token}=await created.json();
 const scoped=()=>page.request.get('/api/v1/workspace',{headers:{authorization:'Bearer '+token}});
 const credentials=await scoped();
 expect(credentials.status()).toBe(200);
 expect((await credentials.json()).permissions).toEqual(['workspace.read']);
 const demote=transition(user.org,'SUPER_ADMIN','CUSTOMER_VIEWER');
 expect(demote.status).toBe(0);
 expect(JSON.parse(demote.stdout).credentialsRevoked).toBe(1);
 expect((await scoped()).status()).toBe(401);
 expect((await page.request.get('/api/v1/workspace')).status()).toBe(401);
 await expect(page.getByLabel('Email address')).toBeVisible({timeout:12000});
 await page.getByLabel('Email address').fill(member.email);
 await page.getByLabel('Password',{exact:true}).fill(member.password);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.locator('h1')).toHaveText('Customer portal');
 await expect(page.getByRole('heading',{name:'Codex account'})).toHaveCount(0);
});

test('Settings recovers a dropped read and keeps a pending device challenge only until completion',async({page})=>{
 let reads=0,checks=0,starts=0,disconnects=0;
 let state='AUTHENTICATION_REQUIRED';
 const expiresAt=new Date(Date.now()+120000).toISOString();
 const panel=page.locator('[id="settings/codex"]');
 const button=(name:string)=>panel.getByRole('button',{name,exact:true});
 await page.route('**/api/v1/workspace',route=>++reads===1?route.abort('connectionreset'):route.continue());
 // Simulated device data never contacts a vendor or an installed account.
 await page.route('**/api/v1/codex/*',async route=>{
  const action=route.request().url().split('/').pop();
  if(action==='status'){
   if(++checks===1)return route.abort('connectionreset');
   return route.fulfill({json:{state,...(state==='AUTHENTICATION_PENDING'?{expiresAt}:{})}});
  }
  if(action==='start'){
   starts++;state='AUTHENTICATION_PENDING';
   return route.fulfill({json:{state,expiresAt,userCode:'EXAMPLE',verificationUrl:'https://example.invalid/device'}});
  }
  if(action==='disconnect'){
   disconnects++;state='DISCONNECTED';
   return route.fulfill({json:{state}});
  }
  await route.abort();
 });
 await page.goto('/#settings');
 await expect(panel.getByRole('status')).toContainText('Unavailable');
 await expect(button('Start device sign-in')).toHaveCount(0);
 expect(reads).toBeGreaterThanOrEqual(2);expect(checks).toBe(1);
 await button('Check authentication').click();
 await button('Start device sign-in').click();
 await expect(panel.locator('#device-code')).toHaveText('EXAMPLE');
 await expect.poll(()=>checks,{timeout:10000}).toBeGreaterThanOrEqual(3);
 await expect(panel.locator('#device-code')).toHaveText('EXAMPLE');
 await button('Cancel sign-in').click();
 await page.getByRole('dialog').getByRole('button',{name:'Continue sign-in'}).click();
 expect(disconnects).toBe(0);
 state='AUTHENTICATED';
 await button('Check authentication').click();
 await expect(panel.locator('#device-code')).toHaveCount(0);
 await expect(panel.getByRole('status')).toContainText('Authenticated');
 expect(starts).toBe(1);
 await button('Disconnect account').click();
 await page.getByRole('dialog').getByRole('button',{name:'Keep signed in'}).click();
 expect(disconnects).toBe(0);
 await button('Disconnect account').click();
 await page.getByRole('dialog').getByRole('button',{name:'Confirm disconnect'}).click();
 await expect(panel.getByRole('status')).toContainText('Disconnected');
 expect(disconnects).toBe(1);
});
