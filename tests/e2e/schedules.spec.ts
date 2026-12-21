import {expect,test} from '@playwright/test';
import {login,signInForm} from './signin';
import {readFileSync} from 'node:fs';

test('Schedules · create, disable and explicitly resume with a new time',async({page})=>{
 const auth=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
 const session=await login(page.request,auth);
 expect(session.ok()).toBeTruthy();
 await page.goto('/#schedules');
 await page.getByRole('button',{name:'Schedule review',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Completed mission').selectOption({label:'Recover interrupted review'});
 await dialog.getByLabel('Interval in minutes').fill('487');
 const at=new Date(Date.now()+2*3600000).toISOString().slice(0,16);
 await dialog.getByLabel('First run (UTC)').fill(at);
 await dialog.getByRole('button',{name:'Schedule review',exact:true}).click();
 const row=page.getByRole('row').filter({hasText:'487'});
 await row.getByRole('button').click();await dialog.getByRole('button',{name:'Disable schedule'}).click();
 await row.getByRole('button').click();await expect(dialog.getByText('Disabled by operator')).toBeVisible();
 await dialog.getByLabel('Resume at (UTC)').fill(at);
 await page.screenshot({path:'docs/testing/screenshots/schedule-recovery.png',animations:'disabled'});
 let releaseRefresh!:()=>void;
 const refreshGate=new Promise<void>(resolve=>{releaseRefresh=resolve});
 await page.route('**/api/v1/workspace',async route=>{await refreshGate;await route.continue()});
 const refreshing=page.waitForRequest(r=>r.url().endsWith('/api/v1/workspace'));
 const resumed=page.waitForResponse(r=>r.url().endsWith('/resume'));
 try{
  await dialog.getByRole('button',{name:'Resume schedule'}).click();
  expect((await resumed).ok()).toBe(true);
  await refreshing;
  await expect(dialog).toBeVisible();
 }finally{releaseRefresh()}
 await expect(dialog).toBeHidden();
 await page.unroute('**/api/v1/workspace');
 await row.getByRole('button').click();await expect(dialog.getByRole('button',{name:'Disable schedule'})).toBeVisible();
});
