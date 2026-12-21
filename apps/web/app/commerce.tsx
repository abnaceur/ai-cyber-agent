'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,Row} from './client';
import {Badge,Form} from './ui';

const money=(cents:number,currency:string)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(cents/100);

// F-011: posture with a stated method, a 30-day trend and drill-down counts.
export function Posture({go}:{go:(page:never)=>void}){
 const q=useQuery({queryKey:['command-center'],queryFn:()=>api('command-center'),refetchInterval:30000});if(!q.data)return null;
 const {posture,trend,counts}=q.data;const scored=trend.filter((t:Row)=>t.score!==null);
 return <section className="panel"><div className="panelHead"><div><div className="eyebrow">POSTURE</div><h2>Security posture</h2></div></div>
  {posture.score===null?<p>No assessed controls yet. Posture appears after the first completed assessment.</p>:<p><strong className="postureScore">{posture.score}%</strong> {posture.passed} of {posture.assessed} assessed controls pass</p>}
  <details><summary>How posture is calculated</summary><p>{posture.method}</p></details>
  {scored.length>0&&<table aria-label="Posture over 30 days"><thead><tr><th>Day</th><th>Score</th><th>Assessed</th></tr></thead><tbody>{scored.slice(-7).map((t:Row)=><tr key={t.day}><td>{t.day}</td><td>{t.score}%</td><td>{t.assessed}</td></tr>)}</tbody></table>}
  <p>{Object.entries(counts).filter(([k])=>['open_incidents','new_alerts'].includes(k)).map(([k,v])=><button key={k} className="link" onClick={()=>go((v as Row).page as never)}>{(v as Row).n} {k==='open_incidents'?'open incidents':'new alerts'}</button>)}</p>
 </section>
}

// F-099: guided setup ending in an evidence-backed laboratory assessment.
export function Onboarding({d,go}:{d:Row,go:(page:never)=>void}){
 const q=useQuery({queryKey:['onboarding'],queryFn:()=>api('onboarding'),refetchInterval:x=>x.state.data?.example&&!x.state.data.complete?5000:false});
 const [error,setError]=useState('');const [hidden,setHidden]=useState(false);
 if(!q.data||q.data.complete||hidden)return null;
 const can=['mission.create','asset.create','grant.issue'].every(p=>d.permissions.includes(p));
 return <section className="panel" aria-label="Setup guide"><div className="panelHead"><div><div className="eyebrow">GET STARTED</div><h2>Setup guide</h2></div><button className="link" onClick={()=>setHidden(true)}>Hide for now</button></div>
  <ol className="steps">{q.data.steps.map((s:Row)=><li key={s.key}><Badge value={s.done?'DONE':'TO DO'}/> {s.done?s.title:<button className="link" onClick={()=>go(s.page as never)}>{s.title}</button>}</li>)}</ol>
  {q.data.example?<p>Example assessment: <Badge value={q.data.example.state}/>{q.data.example.state==='AWAITING_APPROVAL'&&<> · <button className="link" onClick={()=>go('Approvals' as never)}>Approve it</button></>}{q.data.example.state==='COMPLETED'&&<> · <button className="link" onClick={()=>go('Evidence' as never)}>Open the evidence</button></>}</p>
   :can&&<><p>Run a safe example on the shipped laboratory fixture. It creates an asset, a one-day grant and a mission for you to approve.</p>
    <button onClick={async()=>{setError('');try{await api('onboarding/example',{});await q.refetch()}catch(e){setError((e as Error).message)}}}>Create example assessment</button></>}
  {error&&<p role="alert">{error}</p>}
 </section>
}

// F-091: the current plan, its quotas and usage.
export function PlanUsage({d}:{d:Row}){
 const q=useQuery({queryKey:['plans'],queryFn:()=>api('plans')});if(!q.data)return null;
 const {current,usage,currency}=q.data;const rows:[string,string][]=[['assets','Assets'],['missions_per_month','Missions this month'],['agents','Active agents'],['telemetry_sources','Telemetry sources']];
 return <section className="panel"><h2>Service plan</h2><p><strong>{current.name}</strong> · {current.monthly_cents?money(current.monthly_cents,currency)+' per month':'No charge'} · {current.description}</p>
  <table><thead><tr><th>Quota</th><th>Used</th><th>Limit</th></tr></thead><tbody>{rows.map(([k,n])=><tr key={k}><td>{n}</td><td>{usage[k]}</td><td>{current.quotas[k]??'Unlimited'}</td></tr>)}
   <tr><td>Evidence retention</td><td>{q.data.retention_days??'Indefinite'}{q.data.retention_days?' days':''}</td><td>{current.quotas.retention_days_max?current.quotas.retention_days_max+' days':'Unlimited'}</td></tr></tbody></table>
  {d.permissions.includes('organization.create')&&<Form action="Change plan" fields={[{key:'plan',label:'Plan for this organization',value:current.id,options:q.data.plans.map((p:Row)=>[p.id,p.name] as [string,string])}]}
   submit={async v=>{await api('organizations/'+d.user.org+'/plan',{plan_id:v.plan});await q.refetch()}}/>}
 </section>
}

// F-092: immutable invoices, one per closed period.
export function Invoices({d}:{d:Row}){
 const q=useQuery({queryKey:['invoices'],queryFn:()=>api('billing/invoices'),enabled:d.permissions.includes('member.manage')});const [error,setError]=useState('');
 if(!q.data)return null;
 const last=new Date();last.setUTCDate(1);last.setUTCMonth(last.getUTCMonth()-1);const prev=last.toISOString().slice(0,7);
 const download=async(id:string)=>{const f=await api('billing/invoices/'+id+'?format=csv');const url=URL.createObjectURL(new Blob([f.body],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=f.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)};
 return <section className="panel"><h2>Invoices</h2><p>Invoices are generated once per closed month and never change.</p>{error&&<p role="alert">{error}</p>}
  {!q.data.length&&<p>No invoices yet.</p>}
  {q.data.length>0&&<table><thead><tr><th>Period</th><th>Plan</th><th>Missions</th><th>Total</th><th>Created</th><th></th></tr></thead><tbody>{q.data.map((r:Row)=><tr key={r.id}><td>{r.period}</td><td>{r.plan_id}</td><td>{r.usage.missions}</td><td>{money(Number(r.total_cents),r.currency)}</td><td>{date(r.created_at)}</td><td><button className="link" onClick={()=>download(r.id)}>Download {r.period}</button></td></tr>)}</tbody></table>}
  <Form action="Generate invoice" fields={[{key:'period',label:'Billing period',value:prev,help:'A closed month, YYYY-MM'}]} onError={setError} submit={async v=>{setError('');await api('billing/invoices',{period:v.period});await q.refetch()}}/>
 </section>
}
