// F-037: the DNS ownership challenge over the real DNS wire protocol, against a local resolver.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSocket} from 'node:dgram';
const {checkDns,challengeName}=await import('../../apps/api/src/ownership-dns.ts');

// Minimal authoritative responder: answers TXT queries from a fixed zone, NXDOMAIN otherwise.
function resolver(zone){
 const socket=createSocket('udp4');
 socket.on('message',(q,from)=>{
  let i=12;const labels=[];while(q[i]){labels.push(q.subarray(i+1,i+1+q[i]).toString());i+=q[i]+1}
  const name=labels.join('.').toLowerCase();const question=q.subarray(12,i+5);const records=zone[name]??null;
  const header=Buffer.alloc(12);q.copy(header,0,0,2);header.writeUInt16BE(0x8180|(records?0:3),2);header.writeUInt16BE(1,4);header.writeUInt16BE(records?.length??0,6);
  const answers=(records??[]).map(r=>{const parts=[].concat(r).map(s=>Buffer.concat([Buffer.from([Buffer.byteLength(s)]),Buffer.from(s)]));const data=Buffer.concat(parts);
   const rr=Buffer.alloc(12);rr.writeUInt16BE(0xc00c,0);rr.writeUInt16BE(16,2);rr.writeUInt16BE(1,4);rr.writeUInt32BE(60,6);rr.writeUInt16BE(data.length,10);return Buffer.concat([rr,data])});
  socket.send(Buffer.concat([header,question,...answers]),from.port,from.address);
 });
 return new Promise(r=>socket.bind(0,'127.0.0.1',()=>r({server:'127.0.0.1:'+socket.address().port,close:()=>socket.close()})));
}

test('DNS ownership challenge matches only the exact token at the named domain',async()=>{
 const token='A'.repeat(32);
 const dns=await resolver({
  [challengeName('owned.example')]:['unrelated=1','aegis-ownership='+token],
  [challengeName('split.example')]:[['aegis-ownership=','A'.repeat(32)]],
  [challengeName('other.example')]:['aegis-ownership='+'B'.repeat(32)],
  [challengeName('prefix.example')]:['aegis-ownership='+token+'x']});
 try{
  assert.deepEqual(await checkDns('owned.example',token,[dns.server]),{name:'_aegis-ownership.owned.example',matched:true,records:2});
  assert.equal((await checkDns('split.example',token,[dns.server])).matched,true,'TXT character-strings are joined');
  assert.equal((await checkDns('other.example',token,[dns.server])).matched,false,'Another token does not match');
  assert.equal((await checkDns('prefix.example',token,[dns.server])).matched,false,'A longer value does not match');
  assert.deepEqual(await checkDns('missing.example',token,[dns.server]),{name:'_aegis-ownership.missing.example',matched:false,records:0});
 }finally{dns.close()}
});
