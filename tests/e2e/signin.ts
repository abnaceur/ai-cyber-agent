import {expect,type APIRequestContext,type Page} from '@playwright/test';
// The API allows 20 sign-ins per account per minute. The suite signs in more often than that, so a 429 waits for the window to reset.
const headers={'x-aegis-request':'1'};
export async function login(request:APIRequestContext,data:{email:string,password:string}){
 for(let attempt=0;;attempt++){const r=await request.post('/api/v1/auth/login',{headers,data});if(r.status()!==429||attempt>=2)return r;await new Promise(f=>setTimeout(f,61000))}
}
export async function signInForm(page:Page,account:{email:string,password:string}){
 reportPageErrors(page);
 for(let attempt=0;;attempt++){
  await page.goto('/');await page.getByLabel('Email address').fill(account.email);await page.getByLabel('Password',{exact:true}).fill(account.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  const limited=page.getByRole('alert').filter({hasText:'Try again in one minute'});const home=page.getByRole('heading',{name:'Command center',exact:true});
  await expect(home.or(limited)).toBeVisible();
  if(await home.isVisible()||attempt>=2)return expect(home).toBeVisible();
  await page.waitForTimeout(61000);
 }
}
// Client exceptions are printed so a failed page in a long run can be diagnosed from the log.
export function reportPageErrors(page:Page){page.on('pageerror',e=>console.error('PAGEERROR '+e.message+'\n'+(e.stack??'').split('\n').slice(0,6).join('\n')))}
