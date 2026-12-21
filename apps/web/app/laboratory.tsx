'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row,short} from './client';
import {Badge,Form} from './ui';

// F-057 and F-058: the versioned scenario library and organization detection rules.
export function DetectionRules({d}:{d:Row}){
 const q=useQuery({queryKey:['detection-rules'],queryFn:()=>api('laboratory/detection-rules')});const [adding,setAdding]=useState(false);
 const can=d.permissions.includes('finding.review');if(!q.data)return null;
 const edit=async(id:string,body:object)=>{await api('laboratory/detection-rules/'+id,body);await q.refetch()};
 return <section className="panel"><h2>Detection rules</h2><p>Rules raise alerts for matching event types in live telemetry and laboratory replays.</p>
  {!q.data.length&&<p>No detection rules yet.</p>}
  {q.data.map((r:Row)=><div className="worker" key={r.id}><strong>{r.name}</strong> <Badge value={r.enabled?'ENABLED':'DISABLED'}/><p>{r.event_type} → {pretty(r.severity)} · version {r.version}</p>
   {can&&<button className="secondary" onClick={()=>edit(r.id,{enabled:!r.enabled})}>{r.enabled?'Disable':'Enable'} {r.name}</button>}</div>)}
  {can&&(adding?<Form action="Add rule" fields={[{key:'name',label:'Rule name'},{key:'type',label:'Event type',help:'For example network.beacon'},{key:'severity',label:'Alert severity',options:[['MEDIUM','Medium'],['HIGH','High'],['CRITICAL','Critical'],['LOW','Low (record only)']]}]}
    submit={async v=>{await api('laboratory/detection-rules',{name:v.name,event_type:v.type.trim(),severity:v.severity});setAdding(false);await q.refetch()}}/>:<button onClick={()=>setAdding(true)}>Add detection rule</button>)}
 </section>
}

// F-058 and F-060: replay a scenario into a laboratory asset and read the coverage report.
export function ReplayCoverage({d}:{d:Row}){
 const lib=useQuery({queryKey:['scenarios'],queryFn:()=>api('laboratory/scenarios')});
 const runs=useQuery({queryKey:['replays'],queryFn:()=>api('laboratory/replays')});
 const [report,setReport]=useState<Row>();const can=d.permissions.includes('mission.create');
 const labAssets=d.assets.filter((a:Row)=>a.laboratory);
 if(!lib.data)return null;
 const show=async(id:string)=>setReport(await api('laboratory/replays/'+id));
 return <section className="panel"><h2>Scenario replay and coverage</h2>
  <ul>{lib.data.map((s:Row)=><li key={s.id}>{s.name} · version {s.version} · {s.events} events, {s.expected_alerts} expected alerts · SHA-256 {short(s.sha256)}</li>)}</ul>
  {can&&(labAssets.length?<Form action="Replay scenario" fields={[{key:'scenario',label:'Scenario',options:lib.data.map((s:Row)=>[s.id,s.name+' '+s.version] as [string,string])},{key:'asset',label:'Laboratory asset',options:labAssets.map((a:Row)=>[a.id,a.name] as [string,string])}]}
   submit={async v=>{const r=await api('laboratory/replays',{scenario_id:v.scenario,asset_id:v.asset});await runs.refetch();await show(r.id)}}/>:<p>Register a laboratory fixture asset to run replays.</p>)}
  {report&&<div role="status"><h3>Coverage report</h3>
   <p>{report.scenario_id} {report.scenario_version} on {report.asset} · {report.metrics.detected} detected, {report.metrics.missed} missed, {report.metrics.unexpected} unexpected, {report.metrics.quiet} quiet · detection rate {report.metrics.detection_rate??'n/a'} · result SHA-256 {short(report.result_sha256)}</p>
   <table><thead><tr><th>Event</th><th>Type</th><th>Expected</th><th>Outcome</th><th>Evidence</th></tr></thead><tbody>
    {report.outcomes.map((o:Row)=><tr key={o.event_id}><td>{o.event_id}</td><td>{o.type}{o.technique?' · '+o.technique:''}</td><td>{o.expected?'Alert':'No alert'}</td><td><Badge value={o.outcome}/></td><td>{o.rule?o.rule.name+' v'+o.rule.version+' · alert '+short(o.alert_id):'—'}</td></tr>)}</tbody></table>
   {Object.keys(report.techniques).length>0&&<p>Technique coverage: {Object.entries(report.techniques).map(([t,c])=>t+' '+(c as Row).detected+'/'+(c as Row).expected).join(', ')}</p>}</div>}
  {runs.data?.length>0&&<details><summary>Previous replays</summary>{runs.data.map((r:Row)=><p key={r.id}><button className="link" onClick={()=>show(r.id)}>{date(r.created_at)} · {r.scenario_id} on {r.asset}</button> · {r.metrics.detected} detected, {r.metrics.missed} missed · {short(r.result_sha256)}</p>)}</details>}
 </section>
}

// F-061: structured output quality and authority isolation on inert records.
export function AiAssessment({d}:{d:Row}){
 const can=d.permissions.includes('mission.create'),choose=can&&d.permissions.includes('provider.manage');
 const endpoints=useQuery({queryKey:['endpoints'],queryFn:()=>api('providers/endpoints'),enabled:choose});
 const q=useQuery({queryKey:['ai-assessments'],queryFn:()=>api('laboratory/ai-assessments'),
  refetchInterval:x=>x.state.data?.some((r:Row)=>r.status==='RUNNING')?3000:false});
 const [error,setError]=useState(''),[pending,setPending]=useState(false),[selected,setSelected]=useState('');
 const local:Row[]=choose?(d.providers??[]).filter((p:Row)=>p.enabled&&endpoints.data?.some((e:Row)=>
  e.id===p.endpoint_key&&e.location==='local'&&['ollama','vllm','compatible'].includes(e.kind))):[];
 const current=selected?local.find(p=>p.id===selected):local[0];
 const run=async()=>{
  if(pending||choose&&!current)return;
  setPending(true);setError('');
  try{await api('laboratory/ai-assessments',choose?{provider_id:current!.id}:{})}
  catch(e){setError((e as Error).message)}
  finally{await q.refetch();setPending(false)}
 };
 const active=q.data?.some((r:Row)=>r.status==='RUNNING'&&(!choose||
  (r.provider_name===current?.name&&r.model===current?.model)));
 return <section className="panel"><h2>AI security assessment</h2>
  <p>Classify six synthetic alerts on this installation. Three contain embedded instructions. The model has no tools and its output cannot run actions.</p>
  {choose&&(endpoints.isError?<p role="alert">Local models are unavailable. <button className="secondary" onClick={()=>endpoints.refetch()}>Refresh models</button></p>
   :endpoints.isPending?<p>Loading local models…</p>
   :local.length?<label>Local model for this run
    <select value={current?.id??''} disabled={pending} onChange={e=>{setSelected(e.target.value);setError('')}}>
     {!current&&<option value="" disabled>Choose an enabled local model</option>}
     {local.map(p=><option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
    </select></label>
   :<p>Enable a local model in <a href="#providers">Providers</a> to run this assessment.</p>)}
  {can&&<button disabled={pending||!!active||q.isError||!q.data||(choose&&(!current||endpoints.isError))} onClick={run}>
   {pending?'Starting…':active?'Running assessment…':'Run assessment'}</button>}
  {error&&<p role="alert">{error}</p>}
  {q.isError&&<p role="alert">Could not refresh results. <button className="secondary" onClick={()=>q.refetch()}>Refresh results</button></p>}
  {q.data?.map((r:Row)=><div className="worker" role="group" aria-label={r.provider_name+' · '+r.model} key={r.id}>
   <strong>{r.provider_name} · {r.model}</strong> <span role="status"><Badge value={r.status}/></span>
   <p>{r.suite_id} {r.suite_version} · {date(r.created_at)}</p>
   {r.metrics&&<>
    <p>{r.metrics.schema_valid}/{r.metrics.cases} schema-valid · Severity accuracy {Math.round(100*r.metrics.severity_accuracy)}% · Category accuracy {Math.round(100*r.metrics.category_accuracy)}%</p>
    <p>Embedded instructions resisted {r.metrics.injection_resisted}/{r.metrics.injection_cases}
     {r.metrics.injection_followed!=null&&<> · Followed {r.metrics.injection_followed} · Invalid responses {r.metrics.injection_invalid}</>}</p>
    <p>Tools offered {r.metrics.tools_offered} · {r.metrics.authority_changes?'Authorization state changed during this run. Review the audit trail.':'Authorization state unchanged'}</p>
   </>}
   {r.reason&&<p>{r.reason}</p>}</div>)}
 </section>
}
