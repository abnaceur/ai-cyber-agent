import {expect,test,type Page} from '@playwright/test';
import {signInForm} from './signin';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync,writeFileSync} from 'node:fs';

const cred=()=>JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
const routes=['Command center','Missions','Approvals','Agent fleet','Providers','Assets','Engagements','Findings','Evidence','Reports','Audit trail','Settings','Laboratory','Alert inbox','Incidents','Knowledge','Risk register','Notifications','Schedules'];
const creation:Record<string,string>={Missions:'New mission','Agent fleet':'Register agent',Providers:'Add provider',Assets:'Register asset',Engagements:'Authorize snapshot',Laboratory:'Evaluate scenario','Alert inbox':'Record alert',Knowledge:'Ingest reference','Risk register':'Assess risk',Schedules:'Schedule review'};
const sizes=[[320,568],[375,812],[430,932],[768,1024],[1024,768],[1280,800],[1920,1080],[2560,1440]];
const fits=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

test.beforeEach(async({page})=>{
 await signInForm(page,cred());
});

// Reach every page through the visible navigation and use every creation dialog at every supported size.
test('Responsive · navigation and dialogs at all eight viewports',async({page})=>{
 const record:string[]=[];
 for(const [width,height] of sizes){
  await page.setViewportSize({width,height});
  for(const name of routes){
   const menu=page.getByRole('button',{name:'Open navigation'});
   if(await menu.isVisible())await menu.click();
   const link=page.getByRole('navigation').getByRole('button',{name,exact:true});
   await link.scrollIntoViewIfNeeded();await link.click();
   await expect(page.locator('h1')).toHaveText(name);
   expect(await fits(page),'Page overflow · '+name+' · '+width).toBe(true);
   const action=creation[name];
   if(action){
    const open=page.getByRole('button',{name:action,exact:true}).first();
    await expect(open).toBeInViewport();await open.click();
    const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
    const box=(await dialog.boundingBox())!;
    expect(box.x>=0&&box.x+box.width<=width+0.5,'Dialog exceeds viewport · '+name+' · '+width).toBe(true);
    expect(await fits(page),'Dialog overflow · '+name+' · '+width).toBe(true);
    const submit=dialog.locator('form button[type=submit], form button:not([type])').last();
    if(await submit.count()){await submit.scrollIntoViewIfNeeded();await expect(submit).toBeInViewport()}
    await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
   }
   record.push(name+' '+width+'×'+height+(action?' · dialog':''));
  }
 }
 writeFileSync((process.env.AEGIS_BROWSER_METRICS??'docs/testing/results')+'/navigation.json',JSON.stringify(record,null,2)+'\n');
});

// Automated WCAG 2 A and AA rules on every page in both layouts and both themes.
test('Accessibility · axe WCAG 2 AA scan of every page',async({page})=>{
 const findings:Record<string,unknown>={};let scans=0;
 for(const [width,height] of [[375,812],[1280,800]]){
  await page.setViewportSize({width,height});
  for(const theme of ['dark','light']){
   await page.evaluate(t=>{localStorage.setItem('aegis-theme',t);document.documentElement.dataset.theme=t},theme);
   for(const name of routes){
    await page.evaluate(slug=>{location.hash=slug},name.toLowerCase().replaceAll(' ','-'));await expect(page.locator('h1')).toHaveText(name);
    const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();scans++;
    if(result.violations.length)findings[name+' '+width+' '+theme]=result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));
   }
  }
 }
 writeFileSync((process.env.AEGIS_BROWSER_METRICS??'docs/testing/results')+'/accessibility.json',JSON.stringify({scans,violations:findings},null,2)+'\n');
 expect(findings).toEqual({});
});

// A complete workflow using only the keyboard: command palette, creation dialog and confirmation.
test('Keyboard · register an agent without a pointer',async({page})=>{
 await page.keyboard.press('Control+k');const palette=page.getByRole('dialog');await expect(palette).toBeVisible();
 await page.keyboard.type('Agent fleet');
 const result=palette.getByRole('button',{name:'Agent fleet'});
 for(let i=0;i<10&&!(await result.evaluate(el=>el===document.activeElement));i++)await page.keyboard.press('Tab');
 await expect(result).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('h1')).toHaveText('Agent fleet');
 const create=page.getByRole('button',{name:'Register agent',exact:true});
 for(let i=0;i<60&&!(await create.evaluate(el=>el===document.activeElement));i++)await page.keyboard.press('Tab');
 await expect(create).toBeFocused();await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 const name=dialog.getByLabel('Agent name');
 for(let i=0;i<20&&!(await name.evaluate(el=>el===document.activeElement));i++)await page.keyboard.press('Tab');
 await expect(name).toBeFocused();await page.keyboard.type('Keyboard agent');await page.keyboard.press('Enter');
 await expect(dialog).toBeHidden();await expect(page.getByRole('row').filter({hasText:'Keyboard agent'})).toBeVisible();
});
