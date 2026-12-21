// Read-only installed build check. Only public HTML, static bundles and source files.
// No workspace sign-in, connector request, installation secret or Docker environment dump.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';

const deployedPath=path=>path.endsWith('/agent-login')?'/usr/local/bin/agent-login':path.replace(/^services\//,'');
const run=(cmd,args,input)=>execFileSync(cmd,args,{encoding:'utf8',input,timeout:30000,stdio:['pipe','pipe','pipe']}).trim();
const compose=(args,input)=>run('docker',['compose',...args],input);
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

// Executed with the same fixed source roots locally and inside a Node service.
function sourceHashes(fs,crypto,roots){
 const result={};
 function visit(file){
  const info=fs.lstatSync(file);
  if(info.isDirectory()){
   for(const name of fs.readdirSync(file).sort())visit(file+'/'+name);
  }else{
   if(!info.isFile())throw Error('Expected regular source files');
   result[file]=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  }
 }
 roots.forEach(visit);return result;
}
const hashInContainer=(service,paths)=>JSON.parse(compose(['exec','-T',service,'node','-e',
 "const fs=require('node:fs');console.log(JSON.stringify(("+sourceHashes.toString()+")(fs,require('node:crypto'),JSON.parse(fs.readFileSync(0,'utf8')))))"
],JSON.stringify(paths)));

export function compare(service,source,deployed){
 const paths=new Set([...Object.keys(source),...Object.keys(deployed)]);
 if(!paths.size||[...paths].some(name=>source[name]!==deployed[name]))throw Error(service+' differs from the checkout or served build');
 return {files:paths.size,all_matched:true};
}

export function assetsIn(html){
 const assets=new Set();
 for(const [,url] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"<> ?]+\.(?:js|css))(?:\?[^"]*)?"/g)){
  const name=decodeURIComponent(url);
  if(!/^\/_next\/static\/[\w.~\/()\[\]-]+$/.test(name)||name.split('/').some(p=>p==='..'||p==='.'))throw Error('Invalid static asset path');
  assets.add(url);
 }
 if(!['.css','.js'].every(ext=>[...assets].some(url=>url.endsWith(ext))))throw Error('Missing scripts or styles');
 return [...assets];
}

async function check(report){
 const port=process.env.AEGIS_PORT??'8743';
 assert.match(port,/^\d{1,5}$/);
 assert.ok(process.env.NODE_EXTRA_CA_CERTS&&process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','Use the installation certificate');
 report.host='https://localhost:'+port;
 const get=async path=>{
  const res=await fetch(report.host+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,200);return res;
 };
 const sources={
  web:['apps/web/app','apps/web/package.json','apps/web/next.config.js','apps/web/next-env.d.ts','apps/web/postcss.config.mjs','apps/web/tsconfig.json'],
  api:['apps/api/src','apps/api/catalog','apps/api/roles.json','apps/api/package.json','apps/api/tsconfig.json','laboratory/ai-assessment']
 };
 const running=compose(['--profile','*','ps','--services','--status','running']).split('\n');
 for(const name of ['codex-connector','claude-connector']){
  if(!running.includes(name))continue;
  sources[name]=['services/agent-connector','services/'+name+'/server.mjs'];
  if(name==='claude-connector')sources[name].push('services/claude-connector/agent-login');
 }
 report.sources={};
 for(const [service,paths] of Object.entries(sources)){
  report.component=service;
  const roots=paths.map(deployedPath);
  const deployed=hashInContainer(service,roots);
  const local=Object.fromEntries(Object.entries(sourceHashes(fs,crypto,paths)).map(([p,sha])=>
   [deployedPath(p),sha]));
  report.sources[service]=compare(service,local,deployed);
 }
 report.component='opa';
 const scratch=fs.mkdtempSync('.local/policy-check-');
 try{
  const id=compose(['ps','-q','opa']);assert.match(id,/^[a-f0-9]{12,64}$/);
  run('docker',['cp',id+':/rules/.',scratch]);
  const rules=directory=>Object.fromEntries(fs.readdirSync(directory).filter(f=>f.endsWith('.rego')).map(f=>[f,digest(fs.readFileSync(directory+'/'+f))]));
  report.sources.opa=compare('opa',rules('infrastructure/policies'),rules(scratch));
 }finally{fs.rmSync(scratch,{recursive:true,force:true})}
 const served={};report.pages={};
 for(const path of ['/','/portal']){
  report.component=path;
  const res=await get(path),cache=res.headers.get('cache-control')??'';
  assert.match(cache,/\bprivate\b/);assert.match(cache,/\bno-store\b/);
  const links=assetsIn(await res.text());
  for(const link of links){
   const file='apps/web/.next/'+decodeURIComponent(link).slice('/_next/'.length);
   if(Object.hasOwn(served,file))continue;
   const asset=await get(link);assert.match(asset.headers.get('cache-control')??'',/\bimmutable\b/);
   served[file]=digest(new Uint8Array(await asset.arrayBuffer()));
  }
  report.pages[path]={private_no_store:true,styles_and_scripts:links.length};
 }
 report.component='web assets';
 const names=Object.keys(served);
 compare('web assets',served,hashInContainer('web',names));
 const count=ext=>names.filter(p=>p.endsWith(ext)).length;
 report.static_files={scripts:count('.js'),styles:count('.css'),matched_container_sha256:true,immutable:true};
 report.status='PASS';delete report.component;
}
if(import.meta.main){
 const report={checked_at:new Date().toISOString(),status:'FAIL',component:'installation'};
 try{await check(report);console.log('SERVED-UI PASS · '+(report.static_files.scripts+report.static_files.styles)+' static files verified')}
 catch{console.error('SERVED-UI FAIL · Check the certificate and running build for '+report.component);process.exitCode=1}
 fs.mkdirSync('docs/testing/results',{recursive:true});
 fs.writeFileSync('docs/testing/results/served-ui.json',JSON.stringify(report,null,2)+'\n');
}
