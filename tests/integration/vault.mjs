import {Client,creds} from './helpers.mjs';
import {randomBytes} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {writeFileSync} from 'node:fs';
const c=new Client();await c.ok('auth/login',creds);const p=await c.ok('providers',{name:'Credential storage check',endpoint:'local-ollama',model:'smollm2:135m'});
for(let n=0;n<2;n++){
 const value=randomBytes(32).toString('hex');assert.deepEqual(await c.ok('providers/'+p.id+'/credential',{value}),{stored:true});
 assert.ok(!JSON.stringify(await c.ok('workspace')).includes(value));assert.equal((await c.ok('providers/'+p.id+'/health',{})).status,'READY');
}
await c.request('providers/'+p.id,undefined,{method:'DELETE'});assert.ok(!(await c.ok('providers')).some(r=>r.id===p.id));
writeFileSync('docs/testing/results/vault.json',JSON.stringify({verified:['write','rotate','resolve for provider probe','redacted API output','remove']},null,2)+'\n');
