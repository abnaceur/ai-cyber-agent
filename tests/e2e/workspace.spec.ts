import {expect,test} from '@playwright/test';
import {login as loginRequest,signInForm} from './signin';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
const cred=()=>JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
const routes=['Command center','Missions','Approvals','Agent fleet','Providers','Assets','Engagements','Findings','Evidence','Reports','Audit trail','Settings','Laboratory','Alert inbox','Incidents','Knowledge','Risk register','Notifications','Schedules'];
const sizes=[[320,568],[375,812],[430,932],[768,1024],[1024,768],[1280,800],[1920,1080],[2560,1440]];
test.beforeEach(async({page})=>{
 await signInForm(page,cred());
});
test('AT-018 · Every implemented internal workspace at all eight viewports',async({page})=>{
 mkdirSync('docs/testing/screenshots',{recursive:true});const verified:string[]=[];
 for(const [width,height] of sizes){await page.setViewportSize({width,height});
  for(const name of routes){await page.evaluate(slug=>{location.hash=slug},name.toLowerCase().replaceAll(' ','-'));
   await expect(page.locator('h1')).toHaveText(name);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' '+width).toBe(true);verified.push(name+' '+width+'×'+height);
   if(name==='Command center'){await expect(page.getByRole('heading',{name:'Recent missions'})).toBeVisible();await page.locator('canvas').first().waitFor({state:'visible'});await page.screenshot({path:'docs/testing/screenshots/workspace-'+width+'.png',animations:'disabled'})}
  }
 }
 writeFileSync((process.env.AEGIS_BROWSER_METRICS??'docs/testing/results')+'/responsive.json',JSON.stringify(verified,null,2));
});
test('Registration, scope, mission wizard, review and report export through the UI',async({page})=>{
 const nav=async(name:string)=>{await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();await expect(page.locator('h1')).toHaveText(name)};
 const dialog=page.getByRole('dialog');
 await nav('Agent fleet');await page.getByRole('button',{name:'Register agent',exact:true}).click();await dialog.getByLabel('Agent name').fill('Browser reviewer');await dialog.getByRole('button',{name:'Register agent',exact:true}).click();
 await nav('Assets');await page.getByRole('button',{name:'Register asset',exact:true}).click();await dialog.getByLabel('Asset name').fill('Browser fixture');await dialog.getByLabel('Configuration snapshot').fill('{"privileged":false,"readOnlyRoot":true,"runAsNonRoot":true}');await dialog.getByRole('button',{name:'Register asset',exact:true}).click();
 await nav('Engagements');await page.getByRole('button',{name:'Authorize snapshot'}).click();await dialog.getByLabel('Asset and snapshot').selectOption({index:0});await dialog.getByLabel('Ownership and authorization reference').fill('Browser synthetic fixture grant');await dialog.getByRole('button',{name:'Authorize snapshot'}).click();
 await nav('Missions');await page.getByRole('button',{name:'New mission'}).click();
 await dialog.getByLabel('Mission title').fill('Browser evidence review');await dialog.getByLabel('Assessment objective').fill('Verify the supplied hardened fixture.');
 for(let n=0;n<6;n++)await dialog.getByRole('button',{name:'Continue'}).click();
 await dialog.getByRole('button',{name:'Submit for approval'}).click();
 await page.getByRole('button',{name:'Browser evidence review',exact:true}).click();await dialog.getByRole('button',{name:'Approve execution'}).click();
 const row=page.getByRole('row').filter({hasText:'Browser evidence review'});await expect(row).toContainText('Completed',{timeout:20000});
 await row.getByRole('button').click();await dialog.getByLabel('Review note').fill('Browser review completed.');await dialog.getByRole('button',{name:'Add note'}).click();await expect(dialog.getByText('Browser review completed.',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Generate report'}).click();await nav('Reports');const listed=page.getByRole('button',{name:'Browser evidence review',exact:true});await expect(listed).toHaveCount(2);await listed.first().click();
 const file=page.waitForEvent('download');await dialog.getByRole('link',{name:'PDF',exact:true}).click();expect((await file).suggestedFilename()).toMatch(/\.pdf$/);
 await dialog.getByRole('button',{name:'Publish reviewed report'}).click();
});
test('Command palette, mobile navigation, themes and accessibility',async({page})=>{
 await page.keyboard.press('Control+k');const dlg=page.getByRole('dialog');await expect(dlg).toBeVisible();await dlg.getByRole('textbox').fill('Settings');await dlg.getByRole('button',{name:'Settings',exact:true}).click();
 for(const theme of ['light','dark','system']){await page.getByRole('combobox',{name:'Theme',exact:true}).selectOption(theme);await expect(page.locator('html')).toHaveAttribute('data-theme',theme)}
 await page.getByRole('combobox',{name:'Theme',exact:true}).selectOption('dark');await page.setViewportSize({width:375,height:812});await page.getByRole('button',{name:'Open navigation'}).click();await dlg.getByRole('button',{name:'Command center',exact:true}).click();
 const a=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();expect(a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
});
test('Customer portal excludes internal pages and lists published reports',async({page})=>{
 await page.getByRole('button',{name:'Sign out',exact:true}).click();
 const login={email:'portal-ui@aegis.invalid',password:crypto.randomUUID()};const c=await loginRequest(page.context().request,cred());expect(c.ok()).toBeTruthy();
 const member=await page.context().request.post('/api/v1/users',{headers:{'x-aegis-request':'1'},data:{...login,role:'CUSTOMER_VIEWER'}});expect(member.ok()).toBeTruthy();await page.context().clearCookies();
 await page.goto('/');await page.getByLabel('Email address').fill(login.email);await page.getByLabel('Password',{exact:true}).fill(login.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.locator('h1')).toHaveText('Customer portal');await expect(page.getByRole('link').first()).toHaveAttribute('href',/export\/pdf/);
 await expect(page.getByRole('heading',{name:'Reviewed findings and remediation'})).toBeVisible();await expect(page.getByText('container.privileged',{exact:true})).toBeVisible();
 for(const [width,height] of sizes){await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}
});
