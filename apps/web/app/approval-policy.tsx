'use client';
import {useState} from 'react';
import {api} from './client';
import {Form,Modal} from './ui';

export function ApprovalPolicy({enabled,refresh}:{enabled:boolean,refresh:()=>Promise<unknown>}){
 const [confirming,setConfirming]=useState(false);
 return <section className="panel"><h2>Approval policy</h2>
  <p role="status">{enabled?'A different reviewer must approve or deny each mission request.':'A reviewer may approve a mission they requested.'}</p>
  <p>Scheduled occurrences are requested by the schedule issuer. The policy is checked again at every dispatch.</p>
  <button onClick={()=>setConfirming(true)}>{enabled?'Allow self-approval':'Require a separate approver'}</button>
  {confirming&&<Modal title={enabled?'Allow self-approval':'Require a separate approver'} close={()=>setConfirming(false)}>
   <p>{enabled?'Requesters will be able to approve their own missions.':'Queued missions that their requester approved will be denied at dispatch. At least two members must be able to approve missions.'}</p>
   <Form fields={[]} action={enabled?'Confirm change':'Require separation'} submit={async()=>{
    await api('organization/approval-policy',{separate_approval:!enabled});await refresh();setConfirming(false)
   }}/>
  </Modal>}
 </section>
}

export function EvidenceRetention({days,refresh}:{days:number|null,refresh:()=>Promise<unknown>}){
 const [editing,setEditing]=useState(false);
 return <section className="panel"><h2>Evidence retention</h2>
  <p role="status">{days?`Archived evidence is purged ${days} days after collection unless it is on legal hold.`:'Evidence is retained until an administrator sets a retention period.'}</p>
  <p>Purging removes archived source bytes. Observations, findings and the audit trail remain.</p>
  <button onClick={()=>setEditing(true)}>Change retention</button>
  {editing&&<Modal title="Evidence retention" close={()=>setEditing(false)}>
   <Form fields={[{key:'days',label:'Retention period in days',type:'number',value:days?String(days):'',help:'Leave empty to retain indefinitely. Between 1 and 3650 days.',optional:true}]} action="Save retention" submit={async v=>{
    const value=v.days.trim()===''?null:Number(v.days);
    await api('organization/retention',{evidence_retention_days:value});await refresh();setEditing(false)
   }}/>
  </Modal>}
 </section>
}
