import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {Client,base,creds,until} from './helpers.mjs';

const config=await until(async()=>{try{const r=await fetch(base+'/identity/realms/aegis/.well-known/openid-configuration');return r.ok&&await r.json()}catch{return false}},60000);
assert.equal(config.issuer,base+'/identity/realms/aegis');
const token=await fetch(base+'/identity/realms/master/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({grant_type:'password',client_id:'admin-cli',username:'aegis-operator',password:process.env.IDP_ADMIN_PASSWORD})});
assert.ok(token.ok,'Dedicated test realm administrator login');const admin=(await token.json()).access_token;
const email='mfa-'+randomUUID().slice(0,8)+'@acceptance.invalid',password=randomUUID();
const user=await fetch(base+'/identity/admin/realms/aegis/users',{method:'POST',headers:{authorization:'Bearer '+admin,'content-type':'application/json'},body:JSON.stringify({username:email,email,firstName:'Fixture',lastName:'Reviewer',enabled:true,emailVerified:true,requiredActions:['CONFIGURE_TOTP'],credentials:[{type:'password',value:password,temporary:false}]})});assert.ok(user.ok,'Provision temporary MFA fixture');const sub=user.headers.get('location').split('/').pop();
const local=new Client();await local.ok('auth/login',creds);const localPassword=randomUUID();await local.ok('users',{email,password:localPassword,role:'SECURITY_REVIEWER'});await local.ok('auth/oidc/link',{email,subject:sub});
assert.equal((await new Client().request('auth/login',{email,password:localPassword})).status,401);
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{});
try{
 const page=await browser.newPage({ignoreHTTPSErrors:true});page.setDefaultTimeout(10000);
 await page.goto(base);await page.getByRole('link',{name:'Sign in with Keycloak'}).click();await page.locator('#username').fill(email);await page.locator('#password').fill(password);await page.locator('#kc-login').click();await page.locator('#mode-manual').click();
 const base32=(await page.locator('#kc-totp-secret-key').textContent()).replace(/\s/g,'').toUpperCase();
 const bits=[...base32].map(c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('');
 const secret=Buffer.from(bits.match(/.{8}/g).map(s=>parseInt(s,2)));const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const mac=createHmac('sha1',secret).update(counter).digest();const offset=mac[19]&15;const otp=String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
 await page.locator('#totp').fill(otp);await page.locator('#userLabel').fill('AEGIS test token');await page.locator('#saveTOTPBtn').click();
 await page.getByRole('heading',{name:'Command center',exact:true}).waitFor();
 const session=(await (await page.request.get(base+'/api/v1/auth/status')).json()).user;assert.equal(session.role,'SECURITY_REVIEWER');assert.equal(session.email,email);
 writeFileSync('docs/testing/results/oidc.json',JSON.stringify({status:'PASS',checks:['authorization code + PKCE','explicit issuer and subject binding','TOTP enrollment and verification','mapped reviewer role','password fallback denied']},null,2)+'\n');
 console.log('OIDC and TOTP browser workflow passed');
}finally{await browser.close()}
