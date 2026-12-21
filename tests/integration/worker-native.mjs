// F-021. Use native Python storage and the production Nest workers controller with a fresh
// private PostgreSQL cluster. No operator account, production DB or remote network is used.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:https';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {Module} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import pg from 'pg';

const require=createRequire(import.meta.url);
const windows=process.platform==='win32';
const os={linux:'Linux',darwin:'macOS',win32:'Windows'}[process.platform];
assert.ok(os,'Run on Linux, macOS or Windows');
const python=process.env.PYTHON??(windows?'python':'python3');
const tmp=mkdtempSync(join(tmpdir(),'aegis-native-'));
const root='services/worker-manager';
const fingerprint=createHash('sha256');
for(const f of readdirSync(root).filter(f=>f.endsWith('.py')).sort()){
 fingerprint.update(f+'\0'+readFileSync(join(root,f),'utf8').replaceAll('\r\n','\n'));
}
const report={suite:'WORKER-NATIVE',checked_at:new Date().toISOString(),os,architecture:process.arch,
 database:process.argv.includes('--docker')?'Disposable PostgreSQL container':'Native disposable PostgreSQL cluster',
 worker_sha256:fingerprint.digest('hex'),storage:windows?'current-user DPAPI':'POSIX 0600',steps:[],status:'FAIL'};
const step=description=>{report.steps.push(description);console.log(description)};
const rand=()=>randomBytes(32).toString('hex');
const password=rand(),appPassword=rand();
const exec=(program,args,opts={})=>execFileSync(program,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:90000,...opts}).trim();
const ca=join(tmp,'cert.pem'),key=join(tmp,'key.pem');
function tls(){
 const config=join(tmp,'tls.cnf');
 writeFileSync(config,'[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\n');
 const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe';
 exec(windows&&existsSync(gitSSL)?gitSSL:'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-config',config,'-out',ca,'-keyout',key]);
 return {cert:readFileSync(ca),key:readFileSync(key)};
}

let stopDb,db,app;
async function localCluster(){
 if(process.argv.includes('--docker')){
  const image=readFileSync('docker-compose.yml','utf8').match(/image: (postgres:16-bookworm@sha256:[a-f0-9]{64})/)[1];
  const id=exec('docker',['run','--rm','-d','--publish','127.0.0.1::5432','-e','POSTGRES_PASSWORD',image],
   {env:{...process.env,POSTGRES_PASSWORD:password}});
  stopDb=()=>exec('docker',['stop','-t','2',id]);
  const port=Number(exec('docker',['port',id,'5432/tcp']).split(':').at(-1));
  for(let n=0;n<100;n++){
   try{exec('docker',['exec',id,'pg_isready','-h','127.0.0.1','-U','postgres']);return port}
   catch{await delay(300)}
  }
  throw Error('PostgreSQL did not become ready');
 }
 const pgBin=process.env.PG_BIN||'';
 const pgCtl=join(pgBin,'pg_ctl');
 const pwfile=join(tmp,'pg-pass'),dir=join(tmp,'database');
 writeFileSync(pwfile,password+'\n',{mode:0o600});
 const listener=createServer();
 await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
 const port=listener.address().port;
 await new Promise(resolve=>listener.close(resolve));
 exec(join(pgBin,'initdb'),['-D',dir,'-U','postgres','--pwfile',pwfile,'-A','scram-sha-256','--encoding=UTF8','--locale=C']);
 rmSync(pwfile);
 exec(pgCtl,['-D',dir,'-l',join(tmp,'postgres.log'),'-o','-p '+port+' -h 127.0.0.1'+(windows?'':" -k ''"),'-w','start']);
 stopDb=()=>exec(pgCtl,['-D',dir,'-m','fast','-w','stop']);
 return port;
}
async function setup(port){
 const admin=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres',password});
 await admin.connect();
 try{
  await admin.query("CREATE ROLE aegis_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '"+appPassword+"'");
  for(const folder of readdirSync('infrastructure/migrations').filter(f=>/^\d{4}_/.test(f)).sort()){
   await admin.query(readFileSync('infrastructure/migrations/'+folder+'/migration.sql','utf8'));
  }
 }finally{await admin.end()}
 process.env.DATABASE_URL='postgresql://aegis_app:'+appPassword+'@127.0.0.1:'+port+'/postgres';
 process.env.AUDIT_KEY=rand();
 const store=require('../../apps/api/dist/store.js');
 db=store.db;
 const {Workers}=require('../../apps/api/dist/workers.js');
 const {AccessGuard}=require('../../apps/api/dist/authorization.js');
 class TestApp{}
 Module({controllers:[Workers]})(TestApp);
 const httpsOptions=tls();
 app=await NestFactory.create(TestApp,{httpsOptions,logger:false,abortOnError:false});
 app.setGlobalPrefix('api/v1');app.useGlobalGuards(new AccessGuard());
 await app.listen(0,'127.0.0.1');
 const base=await app.getUrl();
 async function tenant(){
  const org=randomUUID(),actor=randomUUID();
  const token=await store.transaction(async c=>{
   await c.query('INSERT INTO organization(id,name) VALUES($1,$2)',[org,'Native worker test']);
   await c.query('INSERT INTO account(id,email,password_hash) VALUES($1,$2,$3)',[actor,actor+'@aegis.invalid','disabled']);
   await c.query("INSERT INTO membership VALUES($1,$2,'ORGANIZATION_ADMIN')",[org,actor]);
   return store.issueSession(c,actor,org);
  },org);
  const call=(path,body,expected)=>new Promise((resolve,reject)=>{
   const req=request(base+'/api/v1/'+path,{method:body?'POST':'GET',ca:httpsOptions.cert,
    headers:{cookie:'__Host-aegis='+token,'content-type':'application/json','x-aegis-request':'1'}},res=>{
    let output='';res.on('data',d=>output+=d);
    res.on('end',()=>{
     if(res.statusCode!==(expected??(body?201:200)))return reject(Error('Unexpected worker API response'));
     resolve(JSON.parse(output));
    });
   });
   req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
  });
  return {org,call};
 }
 return {base,tenant};
}

// Spawn a real process so the TLS server can handle its requests while we wait.
function worker(args,expected=0){
 return new Promise((resolve,reject)=>{
  const child=spawn(python,[join(root,'worker.py'),...args],{stdio:['ignore','pipe','pipe'],timeout:25000,
   env:{...process.env,NO_PROXY:'127.0.0.1',no_proxy:'127.0.0.1'}});
  let output='',errors='';
  child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>errors+=d);
  child.on('error',reject);
  child.on('close',status=>{
   if(status!==expected||(expected===1&&!errors.includes('HTTP 401'))||(!args.includes('--prepare')&&!args.includes('--show-pairing')&&output))
    return reject(Error('Worker exit or output mismatch'));
   resolve(output.trim());
  });
 });
}

async function verify(){
 report.python=exec(python,['-c','import platform; print(platform.python_version())']);
 assert.match(report.python,/^3\.(1[1-9]|[2-9]\d)\.\d+$/);
 const {base,tenant}=await setup(await localCluster());
 const {org,call}=await tenant(),other=await tenant();
 const prepare=async file=>{
  const proof=await worker(['--prepare',file,'--organization',org,'--url',base]);
  if(!/^AN1\.[0-9a-f-]{36}\.[a-f0-9]{8}\.[a-f0-9]{64}$/.test(proof)||proof!==await worker(['--show-pairing',file]))
   throw Error('Unable to reopen native proof');
  return proof;
 };
 const first=join(tmp,'identity'),next=join(tmp,'replacement');
 const pairing_code=await prepare(first);
 const enrollment={name:'Native '+os,location:'remote',pairing_code};
 await other.call('workers',enrollment,400);
 const {id}=await call('workers',enrollment);
 const read=async()=> (await call('workers')).find(w=>w.id===id);
 assert.equal((await read()).status,'AWAITING_CONNECTION');
 assert.equal((await other.call('workers')).length,0);
 step('Native identity reopened, foreign enrollment denied and own enrollment approved');
 const poll=(file,code)=>worker(['--once','--identity',file,'--worker',id,'--ca',ca,'--gpu-count','0'],code);
 await call('workers/'+id+'/test',{});
 await poll(first);
 const current=await read();
 assert.equal(current.inventory.os,os);assert.equal(current.inventory.python,report.python);
 assert.equal(current.inventory.declared_gpus,0);assert.equal(current.status,'AVAILABLE');
 assert.equal(current.last_review,'COMPLETED');
 step('Trusted TLS heartbeat, native inventory and independently verified digest completed');
 await call('workers/'+id+'/test',{});
 await call('workers/'+id+'/rotate',{pairing_code:await prepare(next)});
 await poll(first,1);
 await poll(next);
 assert.equal((await read()).last_review,'COMPLETED');
 step('Old identity denied and queued work completed after rotation');
 await call('workers/'+id+'/revoke',{});
 await poll(next,1);
 assert.equal((await read()).status,'REVOKED');
 step('Revoked worker could not reconnect');
 report.status='PASS';
}

try{await verify()}catch(error){
 // Never print DB connection strings, worker arguments, CLI output or identity data.
 console.error('WORKER-NATIVE failed after '+report.steps.length+' steps ('+error.name+', '+error.stack?.split('\n').find(l=>l.includes('worker-native.mjs:'))?.trim()+')');
 process.exitCode=1;
}finally{
 try{await app?.close();await db?.end()}finally{
  try{stopDb?.()}finally{rmSync(tmp,{recursive:true,force:true,maxRetries:4})}
 }
 mkdirSync('test-results',{recursive:true});
 writeFileSync('test-results/worker-native.json',JSON.stringify(report,null,2)+'\n');
 mkdirSync('docs/testing/results',{recursive:true});
 writeFileSync('docs/testing/results/worker-'+os.toLowerCase()+'.json',JSON.stringify(report,null,2)+'\n');
 console.log(os+' WORKER-NATIVE '+report.status);
}
