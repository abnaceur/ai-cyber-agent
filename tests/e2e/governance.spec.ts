import {test,expect,type Page} from '@playwright/test';
import {login,reportPageErrors} from './signin';
test.beforeEach(async({page})=>reportPageErrors(page));
import {readFileSync} from 'node:fs';

async function signIn(page:Page){
 const auth=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS!,'utf8'));
 const session=await login(page.request,auth);expect(session.ok()).toBeTruthy();
}

const poster=(page:Page)=>async(path:string,data:object)=>{const r=await page.request.post('/api/v1/'+path,{headers:{'x-aegis-request':'1'},data});expect(r.ok(),path+' '+r.status()).toBeTruthy();return r.json()};
// A published laboratory fixture with a privileged container, reviewed by a fresh agent, yields findings without customer attestation.
async function seedFinding(page:Page,stamp:number){
 const post=poster(page);
 const agent=await post('agents',{name:'Remediation browser '+stamp,role:'Infrastructure auditor'});
 const asset=await post('assets',{name:'Remediation fixture '+stamp,kind:'container',body:'{"privileged":true,"readOnlyRoot":false,"runAsNonRoot":true}'});
 const grant=await post('engagements',{asset_id:asset.id,snapshot_id:asset.snapshot_id,reference:'Browser synthetic fixture authorization',expires:new Date(stamp+86400000).toISOString()});
 const mission=await post('missions',{title:'Remediation browser review '+stamp,objective:'Review the supplied lab snapshot.',engagement_id:grant.id,agent_id:agent.id});
 await post('missions/'+mission.id+'/approve',{});
 let found:{id:string,asset_id:string,title:string}[]=[];
 await expect.poll(async()=>{found=((await (await page.request.get('/api/v1/findings')).json()) as typeof found).filter(f=>f.asset_id===asset.id);return found.length},{timeout:30000}).toBeGreaterThan(0);
 return found;
}

test('Providers · register, test, disable and remove a connection',async({page})=>{
 await signIn(page);await page.goto('/#providers');
 await page.getByRole('button',{name:'Add provider'}).click();const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Connection name').fill('Browser provider');
 await expect(dialog.getByLabel('Installed model').locator('option').first()).toBeAttached();
 await dialog.getByRole('button',{name:'Register provider'}).click();await expect(dialog).toBeHidden();
 await page.getByRole('button',{name:'Browser provider',exact:true}).click();
 await dialog.getByRole('button',{name:'Test structured output'}).click();
 await expect(page.getByRole('row').filter({hasText:'Browser provider'})).toContainText(/Ready|Degraded/);
 await page.getByRole('button',{name:'Browser provider',exact:true}).click();
 await dialog.getByRole('button',{name:'Disable'}).click();
 await expect(page.getByRole('row').filter({hasText:'Browser provider'})).toContainText('Disabled');
 await page.getByRole('button',{name:'Browser provider',exact:true}).click();
 await dialog.getByRole('button',{name:'Remove connection'}).click();
 await expect(page.getByRole('row').filter({hasText:'Browser provider'})).toHaveCount(0);
});

test('Agent lifecycle · pause, resume and retire with recorded reasons',async({page})=>{
 await signIn(page);await page.goto('/#agent-fleet');
 await page.getByRole('button',{name:'Register agent'}).click();const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Agent name').fill('Lifecycle browser agent');
 await dialog.getByLabel('Capabilities').selectOption('snapshot.review');
 await dialog.getByRole('button',{name:'Register agent'}).click();await expect(dialog).toBeHidden();
 const row=page.getByRole('row').filter({hasText:'Lifecycle browser agent'});
 await page.getByRole('button',{name:'Lifecycle browser agent',exact:true}).click();
 await dialog.getByRole('button',{name:'Pause'}).click();await dialog.getByLabel('Reason').fill('Credential review');await dialog.getByRole('button',{name:'Confirm'}).click();
 await expect(row).toContainText('Paused');
 await page.getByRole('button',{name:'Lifecycle browser agent',exact:true}).click();
 await expect(dialog.getByRole('button',{name:'Start maintenance'})).toHaveCount(0);
 await expect(dialog.getByText(/Active → Paused · Credential review/)).toBeVisible();
 await dialog.getByRole('button',{name:'Retire agent'}).click();
 await expect(dialog.getByText(/Retirement is permanent/)).toBeVisible();
 await dialog.getByLabel('Reason').fill('Replaced');await dialog.getByRole('button',{name:'Confirm'}).click();
 await expect(row).toContainText('Retired');
 await page.getByRole('button',{name:'Lifecycle browser agent',exact:true}).click();
 await expect(dialog.getByRole('button',{name:'Edit configuration'})).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'Activate'})).toHaveCount(0);
});

test('Settings · evidence retention and approval policy panels at 320 px',async({page})=>{
 await signIn(page);await page.setViewportSize({width:320,height:568});await page.goto('/#settings');
 const panel=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Evidence retention'})});
 await panel.getByRole('button',{name:'Change retention'}).click();const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Retention period in days').fill('3650');await dialog.getByRole('button',{name:'Save retention'}).click();
 await expect(dialog).toBeHidden();await expect(panel).toContainText('3650 days');
 await panel.getByRole('button',{name:'Change retention'}).click();await dialog.getByLabel('Retention period in days').fill('');
 await dialog.getByRole('button',{name:'Save retention'}).click();await expect(panel).toContainText('retained until an administrator');
 await expect(page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Approval policy'})})).toContainText('may approve a mission they requested');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Providers · usage summary and agent account sign-in status',async({page})=>{
 await signIn(page);await page.goto('/#providers');
 const usage=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Provider usage'})});
 await usage.getByLabel('Window').selectOption('1');
 await expect(usage.getByText('No interpretation requests in this window.').or(usage.getByRole('table'))).toBeVisible();
 await page.goto('/#settings');
 const claude=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Claude Code account'})});
 await claude.getByText('Operator sign-in command').click();
 await expect(claude.getByText(/make agent-login AGENT=claude ORG=[0-9a-f-]{36}/)).toBeVisible();
 await claude.getByRole('button',{name:'Check authentication'}).click();
 await expect(claude.getByText(/authentication required/i)).toBeVisible();
 await expect(claude.getByRole('button',{name:'Sign out'})).toHaveCount(0);
 // The application offers no field that could take a Claude code or token.
 await expect(claude.locator('input,textarea')).toHaveCount(0);
});

test('Assets · ownership evidence is requested by one member and approved by another',async({page,browser})=>{
 await signIn(page);
 const headers={'x-aegis-request':'1'};
 const name='Browser ownership '+Date.now();
 const asset=await page.request.post('/api/v1/assets',{headers,data:{name,kind:'identity',body:'{"mfaRequired":false,"sharedAccounts":true}'}});expect(asset.ok()).toBeTruthy();
 const owner={email:'browser-owner-'+Date.now()+'@aegis.invalid',password:'Owner-'+Date.now()+'-pass'};
 expect((await page.request.post('/api/v1/users',{headers,data:{...owner,role:'CUSTOMER_ADMIN'}})).ok()).toBeTruthy();
 await page.goto('/#assets');await page.getByRole('button',{name,exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByText('No ownership verification has been requested.')).toBeVisible();
 await dialog.getByLabel('Evidence type').selectOption('document');
 await dialog.getByLabel('Evidence title').fill('Synthetic registrar statement');
 await dialog.getByLabel('Ownership evidence').fill('Synthetic registrar statement naming the browser laboratory as owner.');
 await dialog.getByRole('button',{name:'Request verification'}).click();
 await expect(dialog.getByText(/Ownership documents · Synthetic registrar statement/)).toBeVisible();
 await expect(dialog.getByText('You requested this verification. A different member must review it.')).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Approve ownership'})).toHaveCount(0);
 // A DNS request shows the exact record to publish.
 await dialog.getByLabel('Evidence type').selectOption('dns-txt');
 await dialog.getByLabel('Domain').fill('browser.example.test');
 await dialog.getByRole('button',{name:'Request verification'}).click();
 await expect(dialog.getByText('_aegis-ownership.browser.example.test')).toBeVisible();
 await expect(dialog.getByText(/aegis-ownership=[A-Za-z0-9_-]{32}/)).toBeVisible();
 // The customer administrator reviews in their own session.
 const reviewer=await browser.newPage();
 expect((await login(reviewer.request,owner)).ok()).toBeTruthy();
 await reviewer.goto('/portal');
 const queue=reviewer.locator('section.panel').filter({has:reviewer.getByRole('heading',{name:'Ownership verification'})});
 const documents=queue.locator('article').filter({hasText:name+' · Ownership documents'});
 await expect(documents.getByText('Synthetic registrar statement naming the browser laboratory as owner.')).toBeVisible();
 await documents.getByRole('button',{name:'Approve ownership'}).click();
 await documents.getByLabel('Valid for (days)').fill('30');
 await documents.getByLabel('Reason').fill('Registrar statement matches the asset');
 await documents.getByRole('button',{name:'Confirm approval'}).click();
 await expect(documents.getByText(/Reviewed by browser-owner-/)).toBeVisible();
 await expect(documents.getByRole('button',{name:'Revoke verification'})).toBeVisible();
 // With current ownership evidence, the customer administrator authorizes the revision in the portal.
 await reviewer.locator('p').filter({hasText:name}).getByRole('button',{name:'Authorize revision'}).click();
 const grant=reviewer.getByRole('dialog');
 await grant.getByLabel('Customer authorization reference').fill('Browser ownership authorization');
 await grant.getByLabel('Authorization expiry').fill(new Date(Date.now()+5*86400000).toISOString().slice(0,10));
 await grant.getByRole('button',{name:'Approve scope'}).click();await expect(grant).toBeHidden();
 await expect(reviewer.getByText('Browser ownership authorization')).toBeVisible();
 await reviewer.close();
 // The operator sees the approved, current verification on the asset.
 await page.reload();await page.getByRole('button',{name,exact:true}).click();
 await expect(page.getByRole('dialog').locator('.worker').filter({hasText:'Ownership documents'}).getByText(/Reviewed by browser-owner-/)).toBeVisible();
});

test('Findings · confirm, plan a corrective action with an owner, complete it and trace it to evidence',async({page})=>{
 await signIn(page);
 const stamp=Date.now(),post=poster(page);await seedFinding(page,stamp);
 const owner={email:'browser-remediation-'+stamp+'@aegis.invalid',password:'Remediate-'+stamp+'-pass'};await post('users',{...owner,role:'SECURITY_ANALYST'});
 await page.goto('/#findings');
 const dialog=page.getByRole('dialog');
 const open=()=>page.getByRole('row').filter({hasText:'Remediation fixture '+stamp}).getByRole('button').first().click();
 await open();
 await expect(dialog.getByText('Confirm the finding before planning remediation.')).toBeVisible();
 await dialog.getByRole('button',{name:'Confirmed',exact:true}).click();
 await expect(dialog).toHaveCount(0);await open();
 await dialog.getByRole('button',{name:'Add corrective action'}).click();
 await dialog.getByLabel('Corrective action').fill('Remove the privileged flag from the pod specification.');
 await dialog.getByLabel('Owner email').fill(owner.email);
 await dialog.getByRole('button',{name:'Record action'}).click();
 await expect(dialog.getByText('Remove the privileged flag from the pod specification.')).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Remediation in progress'})).toHaveCount(0);
 await expect(dialog.getByText(new RegExp('Owner '+owner.email.replace(/[.]/g,'\\.')+' · Due '))).toBeVisible();
 await dialog.getByRole('button',{name:'Mark done'}).click();
 await dialog.getByLabel('Note').fill('Specification updated.');
 await dialog.getByRole('button',{name:'Confirm'}).click();
 await expect(dialog.getByText(/Completed /)).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Mark done'})).toHaveCount(0);
 await dialog.getByText('Action history').click();
 await expect(dialog.getByText(/In progress → Done · Specification updated\.|Open → Done · Specification updated\./)).toBeVisible();
 await expect(dialog.getByRole('heading',{name:'Evidence trail'})).toBeVisible();
 await expect(dialog.getByText(/Confirmed · Evidence .* · Gap observed/)).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/finding-remediation.png'});
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('row').filter({hasText:'Remediation fixture '+stamp}).filter({hasText:'Remediation in progress'})).toHaveCount(1);
});

test('Risk register · assign an owner, accept with a justification and inspect the history',async({page})=>{
 await signIn(page);
 const stamp=Date.now(),post=poster(page);const [finding]=await seedFinding(page,stamp);
 await post('findings/'+finding.id+'/review',{state:'CONFIRMED'});
 const owner={email:'browser-risk-'+stamp+'@aegis.invalid',password:'Risk-'+stamp+'-pass'};await post('users',{...owner,role:'SECURITY_ANALYST'});
 await page.goto('/#risk-register');
 const dialog=page.getByRole('dialog');
 const record=async(fill:(d:typeof dialog)=>Promise<void>)=>{await page.getByRole('button',{name:'Assess risk',exact:true}).click();await dialog.getByLabel('Reviewed finding').selectOption(finding.id);await fill(dialog);await dialog.getByRole('button',{name:'Save risk assessment'}).click()};
 await record(async d=>{await d.getByLabel('Business impact (1–5)').selectOption('4');await d.getByLabel('Likelihood (1–5)').selectOption('3');await d.getByLabel('Risk owner email').fill(owner.email)});
 await expect(dialog).toHaveCount(0);
 const row=page.getByRole('row').filter({hasText:finding.title}).filter({hasText:owner.email});await expect(row).toHaveCount(1);await expect(row).toContainText('12');
 // Acceptance without a justification is refused in the form.
 await record(async d=>{await expect(d.getByText(/already has a risk owned by/)).toBeVisible();await expect(d.getByLabel('Business impact (1–5)')).toHaveValue('4');await expect(d.getByLabel('Likelihood (1–5)')).toHaveValue('3');await d.getByLabel('Risk treatment').selectOption('ACCEPT')});
 await expect(dialog.getByText('Give a justification for accepting this risk')).toBeVisible();
 await dialog.getByLabel('Justification').fill('Network policy blocks the path until the rebuild ships.');
 await dialog.getByRole('button',{name:'Save risk assessment'}).click();await expect(dialog).toHaveCount(0);
 await row.getByRole('button').first().click();
 await expect(dialog.getByText(new RegExp('Owner '+owner.email.replace(/[.]/g,'\\.')+' · Score'))).toBeVisible();
 await expect(dialog.getByRole('heading',{name:'Treatment history'})).toBeVisible();
 await expect(dialog.getByText(/Mitigate · Impact 4 × likelihood 3 = 12/)).toBeVisible();
 await expect(dialog.getByText(/Accept · Impact 4 × likelihood 3 = 12 · Review by .* · Network policy blocks the path until the rebuild ships\./)).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/risk-history.png'});
});

test('Settings · create a scoped API credential and a webhook, see each secret once, and mute a notification topic',async({page})=>{
 await signIn(page);
 const post=poster(page);
 const {id}=await post('integrations/credentials',{name:'Archived browser reader',scopes:['workspace.read'],expires_days:1});
 await post('integrations/credentials/'+id+'/revoke',{});
 await page.goto('/#settings');
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Integrations',exact:true})});
 const archived=panel.getByRole('group',{name:'Archived browser reader',exact:true});
 await expect(archived.getByRole('status')).toHaveText('Revoked');
 await panel.getByRole('button',{name:'Create API credential'}).click();
 await panel.getByLabel('Credential name').fill('Browser SIEM reader');
 await panel.getByLabel('Scope report.read').selectOption('yes');
 await panel.getByRole('button',{name:'Create credential'}).click();
 const shown=panel.getByLabel('API credential');await expect(shown).toHaveText(/^aegis_pat_[A-Za-z0-9_-]{43}$/);
 const token=(await shown.textContent())!;
 const read=async()=> (await page.request.get('/api/v1/findings',{headers:{authorization:'Bearer '+token}})).status();
 expect(await read()).toBe(200);
 await panel.getByRole('button',{name:'I have stored it'}).click();await expect(panel.getByLabel('API credential')).toHaveCount(0);
 await expect(panel.getByText('workspace.read, report.read')).toBeVisible();
 await page.reload();await expect(page.locator('body')).not.toContainText(token);
 const reader=panel.getByRole('group',{name:'Browser SIEM reader',exact:true});
 const status=reader.getByRole('status'),revoke=reader.getByRole('button',{name:'Revoke Browser SIEM reader'});
 await expect(status).toHaveText('Active');
 const revokeUrl='**/api/v1/integrations/credentials/*/revoke';
 await page.route(revokeUrl,route=>route.fulfill({status:503,json:{message:'Temporary failure'}}),{times:1});
 await revoke.click();
 await expect(panel.getByRole('alert')).toContainText('Could not confirm');
 await expect(status).toHaveText('Active');expect(await read()).toBe(200);
 let sends=0,release!:()=>void;
 const wait=new Promise<void>(resolve=>{release=resolve});
 await page.route(revokeUrl,async route=>{sends++;await wait;await route.continue()});
 const committed=page.waitForResponse(r=>r.url().endsWith('/revoke')&&r.request().method()==='POST');
 await revoke.click();
 try{
  await expect(status).toHaveText('Revoking…');await expect(revoke).toBeDisabled();
  await expect(archived.getByRole('status')).toHaveText('Revoked');
 }finally{release()}
 expect((await committed).ok()).toBeTruthy();
 expect(await read()).toBe(401);
 await expect(status).toHaveText('Revoked');await expect(revoke).toHaveCount(0);
 await expect(panel.getByRole('alert')).toHaveCount(0);
 expect(sends).toBe(1);
 await panel.getByRole('button',{name:'Add webhook endpoint'}).click();
 await panel.getByLabel('Endpoint name').fill('Browser SIEM');await panel.getByLabel('HTTPS URL').fill('https://siem.example.test/aegis');
 await panel.getByRole('button',{name:'Add endpoint'}).click();
 await expect(panel.getByLabel('Signing secret')).toHaveText(/^whsec_/);
 await panel.getByRole('button',{name:'I have stored it'}).click();
 await expect(panel.getByText(/https:\/\/siem\.example\.test\/aegis · mission\.completed, report\.published, security\.\*/)).toBeVisible();
 // The change commits, but the first status refresh fails. Recover with a read only.
 let writes=0;
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/state'))writes++});
 await page.route('**/api/v1/integrations',route=>route.fulfill({status:503,json:{message:'Unavailable'}}),{times:1});
 await panel.getByRole('button',{name:'Disable Browser SIEM'}).click();
 await expect(panel.getByRole('alert')).toContainText('Current integration status is unavailable');
 await expect(panel.getByRole('button',{name:'Disable Browser SIEM'})).toHaveCount(0);
 await panel.getByRole('button',{name:'Refresh integrations'}).click();
 await expect(panel.getByRole('button',{name:'Enable Browser SIEM'})).toBeVisible();expect(writes).toBe(1);
 await page.screenshot({path:'docs/testing/screenshots/integrations.png',fullPage:true});
 await page.goto('/#notifications');
 const prefs=page.locator('section').filter({has:page.getByRole('heading',{name:'Notification preferences'})});
 const box=prefs.getByLabel('Security alert received');await expect(box).toBeChecked();
 await page.route('**/api/v1/notifications/preferences',route=>route.fulfill({status:403,json:{message:'Preference change refused'}}),{times:1});
 await box.click();
 await expect(prefs.getByRole('alert')).toHaveText('Preference change refused');
 await expect(box).toBeChecked();await expect(box).toBeEnabled();
 await box.uncheck();await expect(box).toBeEnabled();await expect(box).not.toBeChecked();
 await page.reload();await expect(prefs.getByLabel('Security alert received')).not.toBeChecked();
 await box.check();await expect(box).toBeEnabled();await expect(box).toBeChecked();
});

test('Knowledge · upload vulnerability records, look one up with history and ask a cited question',async({page})=>{
 await signIn(page);
 const stamp=Date.now(),post=poster(page);
 await post('knowledge',{title:'Privileged container guidance '+stamp,source_url:'https://kb.example.test/privileged-'+stamp,body:'Privileged containers can reach host devices.\n\nRemove the privileged flag and grant only needed capabilities.',source_version:'1',published_at:'2026-12-01T00:00:00Z',license:'original'});
 await page.goto('/#knowledge');
 const feeds=page.locator('section').filter({has:page.getByRole('heading',{name:'Sources and ingestion'})});
 const id='SYN-2026-'+String(stamp).slice(-5);
 const doc=JSON.stringify([{id,aliases:['CVE-2026-'+String(stamp).slice(-6)],summary:'Synthetic browser record',modified:'2026-12-01T00:00:00Z',severity:[{type:'CVSS_V3',score:'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H'}]}]);
 await feeds.getByRole('button',{name:'Upload a document'}).click();
 await feeds.getByLabel('Document kind').selectOption('osv');await feeds.getByLabel('Original source URL').fill('https://intel.example.test/browser');
 await feeds.getByLabel('Document content').fill(doc);await feeds.getByRole('button',{name:'Ingest document'}).click();
 await expect(feeds.getByText(/Ingestion Applied · 1 new, 0 revised, 0 unchanged/)).toBeVisible();
 await feeds.getByRole('button',{name:'Upload a document'}).click();
 await feeds.getByLabel('Document kind').selectOption('osv');await feeds.getByLabel('Original source URL').fill('https://intel.example.test/browser');
 await feeds.getByLabel('Document content').fill(doc);await feeds.getByRole('button',{name:'Ingest document'}).click();
 await expect(feeds.getByText(/Ingestion Unchanged · 0 new, 0 revised, 1 unchanged/)).toBeVisible();
 const lookup=page.locator('section').filter({has:page.getByRole('heading',{name:'Vulnerability lookup'})});
 await lookup.getByLabel('Identifier or alias').fill(id);await lookup.getByRole('button',{name:'Look up'}).click();
 await expect(lookup.getByText('CVSS 9.8 · CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H')).toBeVisible();
 await expect(lookup.getByText(/Revision 1 · modified .* · https:\/\/intel\.example\.test\/browser · Original · SHA-256/)).toBeVisible();
 const ask=page.locator('section').filter({has:page.getByRole('heading',{name:'Ask the knowledge base'})});
 await ask.getByLabel('Question').fill('How do I fix privileged containers?');await ask.getByRole('button',{name:'Ask'}).click();
 await expect(ask.getByRole('status')).toContainText(/\[1\]/,{timeout:90000});
 await expect(ask.getByRole('link',{name:'https://kb.example.test/privileged-'+stamp})).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/knowledge.png',fullPage:true});
});

test('Findings · bulk review, then export the evidence chain of custody',async({page})=>{
 await signIn(page);
 const stamp=Date.now();const found=await seedFinding(page,stamp);
 await page.goto('/#findings');
 const bulk=page.locator('section').filter({has:page.getByRole('heading',{name:'Bulk review'})});
 for(const f of found)await bulk.getByLabel(f.title+' · Remediation fixture '+stamp).check();
 await bulk.getByRole('button',{name:'Confirm selected'}).click();
 await expect(bulk.getByRole('status')).toHaveText(found.length+' findings marked confirmed.');
 const dialog=page.getByRole('dialog');
 await page.getByRole('row').filter({hasText:'Remediation fixture '+stamp}).getByRole('button').first().click();
 await dialog.getByRole('button',{name:'Inspect evidence'}).click();
 const file=page.waitForEvent('download');
 await dialog.getByRole('button',{name:'Export custody history'}).click();
 expect((await file).suggestedFilename()).toMatch(/^custody-.*\.json$/);
 await expect(dialog.getByRole('status')).toContainText(/1 accesses · 1 integrity checks \(0 failed\) · export SHA-256/);
 await expect(dialog.getByText(/Collected · control plane/)).toBeVisible();
 await page.screenshot({path:'docs/testing/screenshots/custody.png',fullPage:true});
});
