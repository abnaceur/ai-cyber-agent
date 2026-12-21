import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {strict as assert} from 'node:assert';
export const base='https://localhost:'+process.env.AEGIS_PORT;
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export const creds=JSON.parse(readFileSync(process.env.AEGIS_TEST_CREDS,'utf8'));
export class Client{
 cookie='';
 async request(path,body,options={}){
  const r=await fetch(base+'/api/v1/'+path,{method:options.method??(body===undefined?'GET':'POST'),headers:{'x-aegis-request':'1','content-type':'application/json',cookie:this.cookie,...options.headers},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'});
  const next=r.headers.get('set-cookie');if(next)this.cookie=next.split(';')[0];return r
 }
 async ok(path,body,options){
  const r=await this.request(path,body,options);const v=await r.json();assert.ok(r.ok,path+' · '+r.status+' · '+v.message);return v
 }
}
export function compose(args,opts={}){
 const r=spawnSync('docker',['compose',...args],{encoding:'utf8',...opts});
 if(r.status!==0)throw Error('Compose failed: '+(r.stderr??'').slice(-450));
 return r.stdout.trim()
}
export async function until(check,timeout=35000){
 const start=Date.now();while(Date.now()-start<timeout){const result=await check();if(result)return result;await sleep(400)}throw Error('Condition timed out')
}
