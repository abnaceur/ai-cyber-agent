'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,Row} from './client';
import {Badge,Form,Modal} from './ui';

type Dialog={kind:'enroll'}|{kind:'rotate'|'revoke',worker:Row};

export function Connections({org}:{org:string}){
 const workers=useQuery({queryKey:['workers',org],queryFn:()=>api('workers'),refetchInterval:5000});
 const [dialog,setDialog]=useState<Dialog>();
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function act(path:string){
  setBusy(true);setError('');
  try{await api(path,{});await workers.refetch()}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function save(path:string,body:Record<string,string>){
  await api(path,body);await workers.refetch();setDialog(undefined)
 }
 return <><section className="panel workerPanel"><h2>External review workers</h2>
  <p>Enroll an outbound worker for a fixed evidence-integrity test.</p>
  <button onClick={()=>setDialog({kind:'enroll'})}>Enroll worker</button>
  {workers.data?.map((w:Row)=><div className="worker" key={w.id}>
   <strong>{w.name}</strong> <Badge value={w.status}/>
   <p>Worker ID <code style={{overflowWrap:'anywhere'}}>{w.id}</code></p>
   <p>Last heartbeat · {w.heartbeat?date(w.heartbeat):'Awaiting connection'}</p>
   <details><summary>Worker details</summary>
    <p>Execution location · {w.location}</p>
    <p>Capability · Verify fixture digest</p>
    <p>Execution limit · One in-memory review at a time</p>
    {w.inventory?<><p>{w.inventory.os} · {w.inventory.architecture} · Python {w.inventory.python}</p>
     <p>Logical CPUs · {w.inventory.logical_cpus??'Unreported'}<br/>Host memory · {w.inventory.memory_mib===undefined?'Unreported':w.inventory.memory_mib+' MiB'}
      <br/>Declared GPUs · {w.inventory.declared_gpus??'Unreported'}</p></>:<p>Hardware inventory awaits a supported heartbeat.</p>}
   </details>
   <p>Last review · {w.last_review??'No result'}</p>
   {w.enabled&&<div className="actions">
    <button disabled={busy||w.status==='SUSPENDED'} onClick={()=>act('workers/'+w.id+'/test')}>Request review</button>
    <button onClick={()=>setDialog({kind:'rotate',worker:w})}>Rotate credential</button>
    <button onClick={()=>setDialog({kind:'revoke',worker:w})}>Revoke worker</button>
   </div>}
  </div>)}</section>
 {error&&<p className="error" role="alert">{error}</p>}
 {dialog&&<Modal title={dialog.kind==='enroll'?'Enroll worker':dialog.kind==='rotate'?'Rotate worker credential':'Revoke worker'} close={()=>setDialog(undefined)}>
  {dialog.kind==='revoke'?<><p>Revoke {dialog.worker.name} and cancel its outstanding reviews.</p>
   <Form fields={[]} action="Confirm revocation" submit={()=>save('workers/'+dialog.worker.id+'/revoke',{})}/></>:
   <><p>On the worker, generate a pairing code for this organization. The code expires in ten minutes.</p>
    <p>Organization ID <code style={{overflowWrap:'anywhere'}}>{org}</code></p>
    <details><summary>Worker commands</summary>
     <p>Generate the code on the worker using a new file in a private directory.</p>
     <code style={{overflowWrap:'anywhere'}}>python3 services/worker-manager/worker.py --prepare worker-key --organization {org} --url {window.location.origin}</code>
     <p>After approval, use the ID shown in Settings to connect.</p>
     <code style={{overflowWrap:'anywhere'}}>python3 services/worker-manager/worker.py --identity worker-key --worker WORKER_ID --ca /path/to/ca.crt</code>
    </details>
    {dialog.kind==='rotate'&&<p>Approving the new code disconnects the previous credential for {dialog.worker.name}.</p>}
    <Form fields={[...(dialog.kind==='enroll'?[{key:'name',label:'Worker name'},{key:'location',label:'Execution location',options:[['remote','Remote'],['local','Local']] as [string,string][]}]:[]),{key:'pairing_code',label:'Public pairing code'}]}
      action={dialog.kind==='enroll'?'Approve enrollment':'Approve rotation'}
      submit={v=>save(dialog.kind==='enroll'?'workers':'workers/'+dialog.worker.id+'/rotate',v)}/>
   </>}
 </Modal>}</>
}
