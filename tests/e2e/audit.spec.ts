import {expect,test} from '@playwright/test';
import {login,signInForm} from './signin';
import {readFileSync} from 'node:fs';
test('Audit trail · export and compare a signed checkpoint on mobile',async({page})=>{
 const account=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
 expect((await login(page.request,account)).ok()).toBeTruthy();
 await page.setViewportSize({width:320,height:568});await page.goto('/#audit-trail');
 await page.getByRole('button',{name:'Verify chain'}).click();await expect(page.getByText(/^Chain verified\./)).toBeVisible();
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Audit integrity'})});
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Save checkpoint'}).click();
 const file=await (await download).path();expect(file).toBeTruthy();const picker=page.getByLabel('Compare saved checkpoint');
 await picker.setInputFiles(file!);await expect(page.getByText(/^Checkpoint matches\./)).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await panel.screenshot({path:'docs/testing/screenshots/audit-checkpoint.png'});
 await picker.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('invalid')});
 await expect(panel.getByRole('alert')).toHaveText('Choose a valid JSON checkpoint.');
});
