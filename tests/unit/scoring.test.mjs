// F-069: aegis-risk-v2 is deterministic and never invents unavailable inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
const {score,METHOD,cvss3}=await import('../../apps/api/src/scoring.ts');
test('full inputs give a reproducible score',()=>{
 const i={cvss:9.8,epss:0.2,kev:false,criticality:5,exposure:'external'};
 const a=score(i),b=score({...i});
 assert.deepEqual(a,b);assert.equal(a.method,METHOD);assert.equal(a.status,'SCORED');
 assert.equal(a.threat,0.6);assert.equal(a.context,1);assert.equal(a.score,5.9);
});
test('KEV listing sets threat to 1 regardless of EPSS',()=>{assert.equal(score({cvss:7.5,epss:0.01,kev:true,criticality:3,exposure:'internal'}).score,4.8)});
test('missing threat or context yields a labeled upper bound with unknown inputs listed',()=>{
 const r=score({cvss:8,epss:null,kev:null,criticality:null,exposure:null});
 assert.equal(r.status,'UPPER_BOUND');assert.equal(r.score,8);assert.equal(r.threat,null);assert.equal(r.context,null);
 assert.deepEqual(r.unknown,['kev_listed','epss_probability','asset_criticality','exposure']);
});
test('without a CVSS base the score is unknown, never estimated',()=>{
 const r=score({cvss:null,epss:0.9,kev:true,criticality:5,exposure:'external'});
 assert.equal(r.score,null);assert.equal(r.status,'UNKNOWN');assert.deepEqual(r.unknown,['cvss_base']);
});
test('CVSS v3.x base scores match the specification examples',()=>{
 assert.equal(cvss3('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H'),9.8);
 assert.equal(cvss3('CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:C/C:H/I:H/A:H'),9.9);
 assert.equal(cvss3('CVSS:3.0/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:N/A:N'),5.5);
 assert.equal(cvss3('CVSS:3.1/AV:N/AC:H/PR:N/UI:R/S:U/C:L/I:N/A:N'),3.1);
 assert.equal(cvss3('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N'),0);
 assert.equal(cvss3('CVSS:4.0/AV:N'),null);assert.equal(cvss3('CVSS:3.1/AV:X/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H'),null);
});
