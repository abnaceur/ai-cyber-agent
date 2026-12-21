'use client';
import {useState} from 'react';
import {api} from './client';

type Result={verified:boolean,checked:number,reason?:string,first_invalid?:string};
const failures:Record<string,string>={invalid_event:'The recorded event failed its integrity check.',changed_prefix:'The saved checkpoint differs from this history.',missing_prefix:'This history ends before the saved checkpoint.'};

export function AuditIntegrity(){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 async function perform(action:()=>Promise<void>){
  setBusy(true);setStatus('');setError('');
  try{await action()}catch(e){setError(e instanceof Error?e.message:'Verification failed.')}finally{setBusy(false)}
 }
 function show(result:Result,compared:boolean){
  if(result.verified)setStatus((compared?'Checkpoint matches. ':'Chain verified. ')+result.checked+' events checked.');
  else setError((failures[result.reason??'']??'Verification failed.')+(result.first_invalid?' Event '+result.first_invalid:''));
 }
 async function download(){
  const receipt=await api('audit/checkpoint');
  const url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='audit-'+receipt.organization+'-'+receipt.count+'.json';link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),5000);
  setStatus('Checkpoint saved for '+receipt.count+' events.');
 }
 async function compare(file:File){
  if(file.size>4096)throw Error('Choose a checkpoint file of 4 KiB or less.');
  let receipt;try{receipt=JSON.parse(await file.text())}catch{throw Error('Choose a valid JSON checkpoint.')}
  show(await api('audit/checkpoint/verify',receipt),true);
 }
 return <section className="panel"><h2>Audit integrity</h2>
  <p>Keep a checkpoint outside this installation to detect missing history after a restore.</p>
  <div className="actions">
   <button disabled={busy} onClick={()=>perform(async()=>show(await api('audit/verify'),false))}>Verify chain</button>
   <button disabled={busy} onClick={()=>perform(download)}>Save checkpoint</button>
  </div>
  <label>Compare saved checkpoint<input type="file" accept="application/json,.json" disabled={busy}
   onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void perform(()=>compare(file))}}/></label>
  <p role="status">{busy?'Checking audit history…':status}</p>{error&&<p className="error" role="alert">{error}</p>}
 </section>
}
