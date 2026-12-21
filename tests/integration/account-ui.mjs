// Read-only browser verification for the installed, signed-in laboratory. No new review,
// challenge or account disconnect. Capture only the account panels, never the login UI.
import {chromium,expect} from '@playwright/test';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash,X509Certificate} from 'node:crypto';
import assert from 'node:assert/strict';

assert.ok(process.env.NODE_EXTRA_CA_CERTS&&process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','Run make verify-account-ui with the installation certificate');
const url='https://localhost:'+(process.env.AEGIS_PORT??'8743');
assert.match(url,/^https:\/\/localhost:\d{1,5}$/);
const cert=new X509Certificate(readFileSync(process.env.NODE_EXTRA_CA_CERTS));
const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
const results='docs/testing/results/',screens='docs/testing/screenshots/';
const verification=JSON.parse(readFileSync(results+'agents-live.json','utf8'));
const details={checked_at:new Date().toISOString(),viewports:[],account_panels:[],interpretations:0,status:'FAIL'};
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--ignore-certificate-errors-spki-list='+pin]});
const page=await browser.newPage({baseURL:url,viewport:{width:1366,height:768},serviceWorkers:'block'});
const errors=[];
page.on('pageerror',()=>errors.push('page error'));
await page.route('**/*',route=>{
 const request=route.request(),target=new URL(request.url());
 if(target.origin===url&&(request.method()==='GET'||
     (request.method()==='POST'&&/^\/api\/v1\/(codex|claude)\/status$/.test(target.pathname))))return route.continue();
 errors.push('Unexpected browser request');return route.abort();
});
let cookie='';
const call=async(path,body)=>fetch(url+'/api/v1/'+path,{method:body?'POST':'GET',redirect:'error',
 headers:{'x-aegis-request':'1','content-type':'application/json',cookie},body,signal:AbortSignal.timeout(15000)});
const get=async path=>{const r=await call(path);assert.ok(r.ok);return r.json()};
try{
 mkdirSync(screens,{recursive:true});
 const login=await call('auth/login',readFileSync(process.env.AEGIS_TEST_CREDS??'.local/operator.json','utf8'));
 assert.ok(login.ok,'Operator sign-in failed');
 const session=/^__Host-aegis=([a-f0-9]{64});/.exec(login.headers.get('set-cookie')??'');
 assert.ok(session,'Missing session');
 cookie='__Host-aegis='+session[1];
 await page.context().addCookies([{name:'__Host-aegis',value:session[1],url,secure:true,httpOnly:true,sameSite:'Strict'}]);
 const workspace=await get('workspace');
 assert.ok(workspace.user.org===verification.organization&&workspace.user.role==='SUPER_ADMIN');
 const permissions=JSON.parse(readFileSync('apps/api/roles.json','utf8')).SUPER_ADMIN;
 assert.deepEqual(workspace.permissions.sort(),permissions.sort());
 details.role=workspace.user.role;details.permissions=permissions.length;
 for(const route of ['','portal']){
  const shell=await fetch(url+'/'+route,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.ok(shell.ok);
  assert.match(shell.headers.get('cache-control')??'',/\bprivate\b/);
  assert.match(shell.headers.get('cache-control')??'',/\bno-store\b/);
 }
 details.private_html=true;
 await page.goto('/portal');
 await expect(page.locator('h1')).toHaveText('Command center');
 await expect(page).toHaveURL(/\/$/);
 const entries=Object.entries(verification.accounts).filter(([,r])=>r.status==='PASS_SIGNED_IN');
 assert.ok(entries.length>0);
 for(const [width,height] of [[1366,768],[1024,768],[768,1024],[390,844],[320,568]]){
  await page.setViewportSize({width,height});
  const settings=width>900?page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}):page.getByRole('button',{name:'Open settings'});
  await expect(settings).toBeInViewport();await settings.click();
  await expect(page.locator('h1')).toHaveText('Settings');
  for(const [kind] of entries){
   const panel=page.locator('[id="settings/'+kind+'"]');
   await expect(panel.getByRole('status')).toContainText('Authenticated',{timeout:25000});
   await expect(panel.locator('input,textarea,#device-code')).toHaveCount(0);
   await expect(panel).toContainText('Last review · Completed');
   if(!details.account_panels.includes(kind))details.account_panels.push(kind);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  details.viewports.push(width+'×'+height);
  if(width===1366||width===390){
   const clip=await page.locator('.mainCol').boundingBox();
   const bottom=await page.locator('.settingsPair').first().boundingBox();
   assert.equal(await page.locator('#device-code').count(),0);
   await page.screenshot({path:screens+'account-settings-'+width+'.png',animations:'disabled',fullPage:true,
    clip:{x:clip.x,y:0,width:clip.width,height:Math.ceil(bottom.y+bottom.height+12)}});
   if(width===1366)await page.screenshot({path:screens+'settings-navigation.png',animations:'disabled',
    mask:[page.locator('.orgButton strong,.account strong,.avatar')],maskColor:'#263448'});
  }
  const access=page.getByRole('region',{name:'Your access'});
  await page.getByRole('link',{name:'Workspace',exact:true}).click();
  await expect(access).toBeInViewport();
  await expect(access).toContainText('Super admin');
  await access.locator('summary').click();
  assert.deepEqual(await access.locator('li code').allTextContents(),permissions);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===1366&&workspace.user.organization==='Operations laboratory')
   await access.screenshot({path:screens+'workspace-access.png',animations:'disabled'});
  await access.locator('summary').click();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(settings).toBeInViewport({ratio:1});
  await page.locator('a.skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(/#settings\/workspace$/);
 }
 details.visible_permissions=permissions.length;
 details.settings_after_scroll=true;
 details.skip_link_preserved_route=true;
 await page.setViewportSize({width:1366,height:768});
 const go=async name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
 await go('Providers');
 for(const [kind] of entries){
  const provider=workspace.providers.find(p=>p.kind===kind&&p.status==='READY');
  assert.ok(provider);
  await page.getByRole('button',{name:provider.name,exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('button',{name:'Test account sign-in'})).toBeVisible();
  await expect(dialog.getByLabel('New credential')).toHaveCount(0);
  await page.keyboard.press('Escape');
 }
 await go('Missions');
 for(const [kind,report] of entries){
  const mission=workspace.missions.find(m=>m.id===report.mission);assert.equal(mission.state,'COMPLETED');
  await page.getByRole('button',{name:mission.title,exact:true}).click();
  const message=page.locator('.message').filter({hasText:kind==='codex'?'Codex reviewer':'Claude reviewer'});
  await expect(message).toContainText('[Cloud agent account] AI interpretation');
  await expect(message).toContainText(report.evidence.slice(0,8).toUpperCase());
  await page.keyboard.press('Escape');details.interpretations++;
 }
 details.audit_verified=(await get('audit/verify')).verified;
 assert.ok(details.audit_verified&&errors.length===0);
 details.status='PASS';
}finally{
 if(cookie&&!(await call('auth/logout','{}').catch(()=>null))?.ok){details.status='FAIL';process.exitCode=1}
 await browser.close();
 writeFileSync(results+'account-ui.json',JSON.stringify(details,null,2)+'\n');
 console.log('ACCOUNT-UI '+details.status);
}
