'use client';
import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,date,pretty,Row,short} from './client';
import {Badge,Form} from './ui';

// F-071: corrective actions for a finding, traceable to the observations that confirmed and resolved it.
export function FindingRemediation({finding,d}:{finding:Row,d:Row}){
 const can=d.permissions.includes('finding.review');
 const queries=useQueryClient();
 const q=useQuery({queryKey:['remediation',finding.id,finding.state],queryFn:()=>api('findings/'+finding.id+'/remediation')});
 const [acting,setActing]=useState<{id:string,kind:'DONE'|'CANCELLED'|'IN_PROGRESS'|'owner'}>();
 const [adding,setAdding]=useState(false);
 const done=async()=>{setActing(undefined);setAdding(false);await queries.invalidateQueries()};
 if(!q.data)return <p>{q.isError?'Remediation could not be loaded.':'Loading remediation…'}</p>;
 const plannable=['CONFIRMED','REOPENED','REMEDIATION_IN_PROGRESS'].includes(q.data.finding.state);
 return <><h3>Remediation</h3>
  <p>SLA for {pretty(q.data.finding.severity)} findings · {q.data.sla_days} days. Completing an action does not resolve the finding; a passing reassessment does.</p>
  {!q.data.actions.length&&<p>No corrective actions recorded.</p>}
  {q.data.actions.map((a:Row)=><div className="worker" key={a.id}>
   <strong>{a.action}</strong> <Badge value={a.overdue?'OVERDUE':a.status}/>
   <p>Owner {a.owner} · Due {date(a.due_at)}{a.beyond_sla?' · Beyond SLA ('+date(a.sla_due_at)+')':''}{a.completed_at?' · Completed '+date(a.completed_at):''}</p>
   <details><summary>Action history</summary>{a.events.map((e:Row,n:number)=><p key={n}>{e.from_status?pretty(e.from_status)+' → ':''}{pretty(e.to_status)}{e.owner?' · Owner '+e.owner:''}{e.note?' · '+e.note:''} · {e.actor??'System'} · {date(e.created_at)}</p>)}</details>
   {can&&['OPEN','IN_PROGRESS'].includes(a.status)&&<div className="actions">
    {a.status==='OPEN'&&<button className="secondary" onClick={()=>setActing({id:a.id,kind:'IN_PROGRESS'})}>Start work</button>}
    <button className="secondary" onClick={()=>setActing({id:a.id,kind:'DONE'})}>Mark done</button>
    <button className="secondary" onClick={()=>setActing({id:a.id,kind:'owner'})}>Reassign</button>
    <button className="secondary" onClick={()=>setActing({id:a.id,kind:'CANCELLED'})}>Cancel action</button>
   </div>}
   {acting&&acting.id===a.id&&<Form key={acting.kind} action="Confirm"
    fields={[...(acting.kind==='owner'?[{key:'owner',label:'New owner email'}]:[]),{key:'note',label:acting.kind==='CANCELLED'||acting.kind==='owner'?'Reason':'Note',type:'textarea',optional:acting.kind==='DONE'||acting.kind==='IN_PROGRESS'}]}
    submit={async v=>{const kind=acting.kind;const body:Record<string,string>={};if(v.note)body.note=v.note;
     if(kind==='owner')await api('remediation/'+a.id+'/owner',{owner:v.owner,note:v.note});else await api('remediation/'+a.id+'/status',{status:kind,...body});await done()}}/>}
  </div>)}
  {can&&plannable&&(adding?<Form action="Record action" fields={[{key:'action',label:'Corrective action',type:'textarea'},{key:'owner',label:'Owner email',help:'A member of this organization.'},
    {key:'due',label:'Due date (UTC)',type:'date',optional:true,help:'Leave empty to use the SLA for this severity.'}]}
    submit={async v=>{await api('findings/'+finding.id+'/remediation',{action:v.action,owner:v.owner,...(v.due?{due_at:new Date(v.due+'T23:59:59Z').toISOString()}:{})});await done()}}/>:
   <button onClick={()=>setAdding(true)}>Add corrective action</button>)}
  {can&&!plannable&&<p>Confirm the finding before planning remediation.</p>}
  <h3>Evidence trail</h3>{q.data.evidence.map((e:Row,n:number)=><p key={n}>{pretty(e.state)} · Evidence {short(e.evidence_id)} · {e.passed?'Passing observation':'Gap observed'} · {date(e.created_at)}</p>)}
 </>
}
