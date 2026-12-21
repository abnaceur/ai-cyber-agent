import {readFile} from 'node:fs/promises';
import {ServiceUnavailableException} from '@nestjs/common';
export async function credential(org:string,id:string,method:'GET'|'POST'|'DELETE',value?:string):Promise<string|undefined>{
 const path='providers/'+org+'/'+id;
 try{
  const token=(await readFile('/run/secrets/provider-vault-token','utf8')).trim();
  if(!token)throw Error();
  const r=await fetch('http://openbao:8200/v1/aegis/data/'+path,{method,headers:{'content-type':'application/json','X-Vault-Token':token},
   body:method==='POST'?JSON.stringify({data:{value}}):undefined,redirect:'error',signal:AbortSignal.timeout(3000)});
  if(!r.ok)throw Error();
  if(method==='GET'){const result=await r.json() as any;if(typeof result.data?.data?.value!=='string')throw Error();return result.data.data.value}
 }catch{throw new ServiceUnavailableException('Provider credential store unavailable')}
}

// The service token is periodic. Renewal extends it without changing its value or policy.
let renewal:{renewed_at:string|null,ttl_seconds:number|null,error:string|null}={renewed_at:null,ttl_seconds:null,error:null};
async function vault(path:string,method:'GET'|'POST'){
 const token=(await readFile('/run/secrets/provider-vault-token','utf8')).trim();if(!token)throw Error('Token missing');
 const r=await fetch('http://openbao:8200/v1/'+path,{method,headers:{'X-Vault-Token':token,'content-type':'application/json'},body:method==='POST'?'{}':undefined,redirect:'error',signal:AbortSignal.timeout(3000)});
 if(!r.ok)throw Error('Vault returned '+r.status);return await r.json() as any;
}
export async function renewServiceToken(){
 try{const r=await vault('auth/token/renew-self','POST');renewal={renewed_at:new Date().toISOString(),ttl_seconds:Number(r.auth?.lease_duration??0),error:null}}
 catch{renewal={...renewal,error:'Renewal failed'};throw new ServiceUnavailableException('Provider credential store unavailable')}
 return {renewed_at:renewal.renewed_at,ttl_seconds:renewal.ttl_seconds};
}
export async function secretStatus(){
 try{const r=await vault('auth/token/lookup-self','GET');return {store:'ready',ttl_seconds:Number(r.data?.ttl??0),periodic:!!r.data?.period,renewed_at:renewal.renewed_at,last_error:renewal.error}}
 catch{return {store:'unavailable',ttl_seconds:null,periodic:null,renewed_at:renewal.renewed_at,last_error:renewal.error}}
}
export async function renewPeriodically(signal:AbortSignal){
 while(!signal.aborted){await renewServiceToken().catch(()=>console.error('Provider vault token renewal failed'));await new Promise(r=>setTimeout(r,3600000))}
}
