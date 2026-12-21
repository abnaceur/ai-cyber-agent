'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row} from './client';
import {Form,Modal} from './ui';

type Scope='organization'|'system'|'mission'|'worker';
type Target={id:string,name:string,suspended:boolean};
type Change={scope:Scope,target_id?:string,stopped:boolean};

export function ExecutionControls({org,global,refresh}:{org:string,global:boolean,refresh:()=>Promise<unknown>}){
 const query=useQuery({queryKey:['execution-controls',org],queryFn:()=>api('system/execution-controls'),refetchInterval:5000});
 const [scope,setScope]=useState<Scope>('organization'),[id,setId]=useState('');
 const [confirmation,setConfirmation]=useState<{change:Change,name:string}>();
 const data=query.data;
 if(!data)return <section className="panel"><h2>Execution control</h2><p role="status">{query.isError?'Execution controls unavailable.':'Loading execution controls…'}</p></section>;
 const specific=scope==='mission'||scope==='worker';
 const targets:Target[]=scope==='mission'?data.missions:data.workers;
 const selected=targets.find(t=>t.id===id);
 const stopped=specific?selected?.suspended:data.flags[scope];
 const inherited=(scope!=='system'&&data.flags.system)||(specific&&data.flags.organization);
 function choose(value:Scope){setScope(value);setId('')}
 return <section className="panel"><h2>Execution control</h2>
  <label>Stop scope<select value={scope} onChange={e=>choose(e.target.value as Scope)}>
   <option value="organization">Organization</option>{global&&<option value="system">Entire installation</option>}
   <option value="mission">Mission</option><option value="worker">Worker</option></select></label>
  {specific&&<label>{scope==='mission'?'Mission to control':'Worker to control'}<select value={id} onChange={e=>setId(e.target.value)}>
   <option value="">Select {scope}</option>{targets.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
  {inherited&&<p role="status">Execution is suspended by a broader stop.</p>}
  <button disabled={specific&&!selected} onClick={()=>setConfirmation({change:{scope,stopped:!stopped,...(specific?{target_id:id}:{})},
   name:specific?selected!.name:scope==='system'?'Entire installation':'This organization'})}>{stopped?'Resume execution':'Suspend execution'}</button>
  <h3>Execution control history</h3>
  {data.events.length===0&&<p>No control changes recorded.</p>}
  {data.events.map((event:Row)=><details key={event.id}><summary>{event.target_name} · {event.stopped?'Suspended':'Recovered'} · {date(event.created_at)}</summary>
   <p>{pretty(event.scope)} · {event.impact.reviews} external reviews cancelled{event.impact.assessments?' · Local diagnostics cancelled '+event.impact.assessments:''}</p>
   {(['missions','workers','schedules'] as const).map(group=>event.impact[group].length>0&&<div key={group}><strong>{pretty(group)}</strong>
    <ul>{event.impact[group].map((t:Target)=><li key={t.id}>{t.name}</li>)}</ul></div>)}</details>)}
  {confirmation&&<Modal title={confirmation.change.stopped?'Suspend execution':'Resume execution'} close={()=>setConfirmation(undefined)}>
   <p><strong>{confirmation.name}</strong></p><p>{confirmation.change.stopped?'Suspend new dispatch and cancel outstanding work in this scope.':'Allow newly authorized work in this scope. Cancelled jobs and disabled schedules stay inactive.'}</p>
   <Form fields={[]} action={confirmation.change.stopped?'Confirm suspension':'Confirm recovery'} submit={async()=>{
    await api('system/emergency-stop',confirmation.change);await Promise.all([query.refetch(),refresh()]);setConfirmation(undefined);
   }}/></Modal>}
 </section>;
}
