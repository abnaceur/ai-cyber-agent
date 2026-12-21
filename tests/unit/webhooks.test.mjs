// F-093: dispatcher address filtering and the signature format receivers verify.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const {forbiddenAddress,sign}=await import('../../apps/api/src/dispatcher.ts');

test('private, loopback, link-local, metadata and mapped addresses are refused; public addresses pass',()=>{
 for(const a of ['127.0.0.1','10.1.2.3','172.20.0.1','192.168.1.1','169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','::1','::','fe80::1','fd00::1','::ffff:127.0.0.1','::ffff:10.0.0.1'])
  assert.equal(forbiddenAddress(a),true,a);
 for(const a of ['93.184.216.34','1.1.1.1','2606:4700:4700::1111','::ffff:8.8.8.8'])assert.equal(forbiddenAddress(a),false,a);
});
test('signature is t=<unix>,v1=HMAC-SHA256(secret, "t.body")',()=>{
 const body='{"id":"e"}';const header=sign('whsec_test',1700000000,body);
 assert.equal(header,'t=1700000000,v1='+createHmac('sha256','whsec_test').update('1700000000.'+body).digest('hex'));
});
