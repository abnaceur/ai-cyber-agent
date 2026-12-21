'use client';
import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,date,pretty,Row} from './client';
import {Badge,Form} from './ui';

// F-053: endpoint telemetry sources. The bearer is shown once.
export function TelemetrySources({d}:{d:Row}){
 const q=useQuery({queryKey:['telemetry'],queryFn:()=>api('telemetry/sources')});
 const [secret,setSecret]=useState<Row>();const [adding,setAdding]=useState(false);const can=d.permissions.includes('asset.create');
 if(!q.data)return null;
 return <section className="panel"><h2>Endpoint telemetry</h2>
  <p>Sensors post events to <code>/api/v1/telemetry/events</code> with their source bearer. Replays are idempotent and sources that miss two intervals are flagged.</p>
  {secret&&<div role="status"><p>Bearer for {secret.name}. Store it in the sensor now; it will not be shown again.</p><code>{secret.token}</code><button onClick={()=>setSecret(undefined)}>I have stored it</button></div>}
  {q.data.map((s:Row)=><div className="worker" key={s.id}><strong>{s.name}</strong> <Badge value={s.liveness}/>
   <p>{s.asset} · every {s.interval_seconds} s · {s.events} events · last seen {s.last_seen_at?date(s.last_seen_at):'never'}{s.silent_since?' · silent since '+date(s.silent_since):''}</p>
   {can&&s.status==='ACTIVE'&&<div className="actions"><button className="secondary" onClick={async()=>{setSecret({name:s.name,...await api('telemetry/sources/'+s.id+'/rotate',{})});await q.refetch()}}>Rotate {s.name} bearer</button>
    <button className="secondary" onClick={async()=>{await api('telemetry/sources/'+s.id+'/revoke',{});await q.refetch()}}>Revoke {s.name}</button></div>}</div>)}
  {can&&(adding?<Form action="Register source" fields={[{key:'name',label:'Source name'},{key:'asset',label:'Monitored asset',options:d.assets.map((a:Row)=>[a.id,a.name] as [string,string])},{key:'interval',label:'Expected interval (seconds)',type:'number',value:'300'}]}
    submit={async v=>{setSecret(await api('telemetry/sources',{name:v.name,asset_id:v.asset,interval_seconds:Number(v.interval)}));setAdding(false);await q.refetch()}}/>:<button onClick={()=>setAdding(true)}>Register telemetry source</button>)}
 </section>
}

// F-079: missed intervals, recoveries and drift between consecutive assessments.
export function MonitoringEvents(){
 const q=useQuery({queryKey:['monitoring'],queryFn:()=>api('monitoring/events')});
 if(!q.data)return null;
 const text=(m:Row)=>m.kind==='DRIFT'?m.detail.rule+' changed from '+(m.detail.from.passed?'pass':'gap')+' to '+(m.detail.to.passed?'pass':'gap')+' between assessments on '+date(m.detail.from.collected_at)+' and '+date(m.detail.to.collected_at)
  :m.kind==='INTERVAL_MISSED'?m.detail.source+' missed its '+m.detail.interval_seconds+' s interval; last seen '+(m.detail.last_seen_at?date(m.detail.last_seen_at):'never'):m.detail.source+' resumed reporting';
 return <section className="panel"><h2>Continuous monitoring</h2>{!q.data.length?<p>No missed intervals or drift recorded.</p>:
  <ul>{q.data.map((m:Row)=><li key={m.id}><Badge value={m.kind}/> {date(m.created_at)} · {m.asset} · {text(m)}</li>)}</ul>}</section>
}

// F-059: triage a new alert by dismissing it or joining an open incident.
export function AlertTriage({alert,d}:{alert:Row,d:Row}){
 const qc=useQueryClient();const open=(d.incidents??[]).filter((i:Row)=>i.state==='OPEN');
 if(alert.state!=='NEW'||!d.permissions.includes('finding.review'))return alert.dismissed_reason?<p>Dismissed: {alert.dismissed_reason}</p>:null;
 const post=async(body:object)=>{await api('alerts/'+alert.id+'/triage',body);await qc.invalidateQueries()};
 return <details><summary>Triage</summary>
  <Form action="Dismiss alert" fields={[{key:'reason',label:'Dismissal reason'}]} submit={v=>post({action:'dismiss',reason:v.reason})}/>
  {open.length>0&&<Form action="Add to incident" fields={[{key:'incident',label:'Open incident',options:open.map((i:Row)=>[i.id,i.title] as [string,string])}]} submit={v=>post({action:'link',incident_id:v.incident})}/>}
 </details>
}

// F-059: case timeline, assignment, decisions and closure with a resolution.
export function IncidentCase({incident,d}:{incident:Row,d:Row}){
 const qc=useQueryClient();const can=d.permissions.includes('finding.review');
 const t=useQuery({queryKey:['incident',incident.id],queryFn:()=>api('incidents/'+incident.id+'/timeline')});
 const people=useQuery({queryKey:['assignees'],queryFn:()=>api('incidents/assignees'),enabled:can});
 if(!t.data)return null;const inc=t.data.incident,open=inc.state==='OPEN';
 const post=async(path:string,body:object)=>{await api('incidents/'+incident.id+'/'+path,body);await t.refetch();await qc.invalidateQueries()};
 return <><h3>Case</h3><p>Owner {inc.owner_email} · assignee {inc.assignee_email??'unassigned'}{inc.resolution?' · '+pretty(inc.resolution)+' · closed by '+inc.closed_by_email:''}</p>
  <h3>Alerts</h3><ul>{t.data.alerts.map((a:Row)=><li key={a.id}>{a.title} · {pretty(a.severity)} · {a.source} · {date(a.observed_at)}</li>)}</ul>
  <h3>Timeline</h3><ol>{t.data.events.map((e:Row)=><li key={e.id}>{date(e.created_at)} · {pretty(e.kind)} · {e.actor??'system'}{e.body?' · '+e.body:''}</li>)}</ol>
  {can&&open&&<>{people.data&&<Form action="Assign" fields={[{key:'who',label:'Assignee',options:people.data.map((p:Row)=>[p.id,p.email] as [string,string]),value:inc.assignee??undefined}]} submit={v=>post('assign',{assignee:v.who})}/>}
   <Form action="Record decision" fields={[{key:'kind',label:'Decision type',options:[['NOTE','Note'],['CONTAINMENT','Containment'],['ESCALATION','Escalation']]},{key:'body',label:'Decision',type:'textarea'}]} submit={v=>post('events',{kind:v.kind,body:v.body})}/>
   <Form action="Close incident" fields={[{key:'resolution',label:'Resolution',options:[['TRUE_POSITIVE','True positive'],['FALSE_POSITIVE','False positive'],['BENIGN','Benign']]},{key:'summary',label:'Closure summary',type:'textarea'}]} submit={v=>post('close',{resolution:v.resolution,summary:v.summary})}/></>}
 </>
}

// F-034: what this agent did, from durable records.
export function AgentActivity({agent}:{agent:Row}){
 const q=useQuery({queryKey:['activity',agent.id],queryFn:()=>api('agents/'+agent.id+'/activity')});
 if(!q.data)return null;
 return <><h3>Activity</h3>
  {!q.data.executions.length?<p>No executions recorded.</p>:<ul>{q.data.executions.slice(0,10).map((x:Row)=><li key={x.mission_id}>{x.title} · {pretty(x.state)} · {x.duration_ms!==null?Math.round(x.duration_ms/100)/10+' s':'not finished'} · {x.task_attempts} task attempts{x.requests?' · '+x.requests+' model requests, '+(x.input_tokens??0)+' in / '+(x.output_tokens??0)+' out tokens':''}</li>)}</ul>}
  <details><summary>State transitions</summary><ol>{q.data.transitions.slice(0,50).map((e:Row)=><li key={e.id}>{date(e.created_at)} · {e.mission} · {e.subject==='task'?pretty(e.stage)+' task':'mission'} {e.from_state?pretty(e.from_state)+' → ':''}{pretty(e.to_state)}{e.attempt?' · attempt '+e.attempt:''}</li>)}</ol></details>
 </>
}
