'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row,short} from './client';
import {Badge,Form} from './ui';

const kinds:[string,string][]=[['osv','OSV vulnerability records (JSON)'],['kev','CISA KEV catalog (JSON)'],['epss','EPSS scores (CSV)'],['indicators','Indicator feed (JSON)'],['controls','Framework control catalog (JSON)']];
const licenses:[string,string][]=[['original','Original'],['public-domain','Public domain'],['permitted-excerpt','Permitted excerpt']];

// F-064: subscribed feeds, uploads and the ingestion history.
export function KnowledgeFeeds({can}:{can:boolean}){
 const q=useQuery({queryKey:['feeds'],queryFn:()=>api('knowledge/feeds')});
 const [mode,setMode]=useState<''|'feed'|'upload'>('');const [result,setResult]=useState<Row>();
 if(!q.data)return null;
 return <section className="panel"><h2>Sources and ingestion</h2>
  <p>Documents are validated, hashed and versioned. Unchanged material adds nothing; changes append a revision.</p>
  {q.data.feeds.map((f:Row)=><div className="worker" key={f.id}><strong>{pretty(f.kind)} feed</strong> <Badge value={f.enabled?'ENABLED':'DISABLED'}/>
   <p>{f.url} · every {f.interval_hours} h · next {date(f.next_fetch_at)}</p>
   {can&&<div className="actions"><button className="secondary" onClick={async()=>{await api('knowledge/feeds/'+f.id+'/state',{refresh:true});await q.refetch()}}>Refresh {f.kind} feed now</button>
    <button className="secondary" onClick={async()=>{await api('knowledge/feeds/'+f.id+'/state',{enabled:!f.enabled});await q.refetch()}}>{f.enabled?'Disable':'Enable'} {f.kind} feed</button></div>}</div>)}
  {result&&<p role="status">Ingestion {pretty(result.status)}{result.reason?': '+result.reason:''} · {result.created} new, {result.revised} revised, {result.unchanged} unchanged.</p>}
  {can&&(mode==='feed'?<Form action="Subscribe" fields={[{key:'kind',label:'Feed kind',options:kinds},{key:'url',label:'Feed HTTPS URL',type:'url'},{key:'license',label:'License',options:licenses},{key:'hours',label:'Refresh interval (hours)',type:'number',value:'24'}]}
    submit={async v=>{await api('knowledge/feeds',{kind:v.kind,url:v.url,license:v.license,interval_hours:Number(v.hours)});setMode('');await q.refetch()}}/>:
   mode==='upload'?<Form action="Ingest document" fields={[{key:'kind',label:'Document kind',options:kinds},{key:'source_url',label:'Original source URL',type:'url'},{key:'license',label:'License',options:licenses},{key:'content',label:'Document content',type:'textarea'}]}
    submit={async v=>{setResult(await api('knowledge/ingest',{kind:v.kind,source_url:v.source_url,license:v.license,content:v.content}));setMode('');await q.refetch()}}/>:
   <div className="actions"><button onClick={()=>setMode('feed')}>Subscribe to a feed</button><button className="secondary" onClick={()=>setMode('upload')}>Upload a document</button></div>)}
  <details><summary>Ingestion history</summary>{q.data.jobs.map((j:Row)=><p key={j.id}>{date(j.created_at)} · {pretty(j.kind)} · <Badge value={j.status}/> · {j.source_url}{j.reason?' · '+j.reason:''}{j.status!=='REJECTED'&&j.created_count!==null?' · '+j.created_count+' new, '+j.revised_count+' revised, '+j.unchanged_count+' unchanged':''}{j.sha256?' · SHA-256 '+short(j.sha256):''}</p>)}</details>
 </section>
}

// F-062: vulnerability lookup with history and citations.
export function VulnerabilityLookup(){
 const [id,setId]=useState('');const [found,setFound]=useState<Row|null>();const [error,setError]=useState('');
 return <section className="panel"><h2>Vulnerability lookup</h2>
  <form className="form" onSubmit={async e=>{e.preventDefault();setError('');try{setFound(await api('knowledge/vulnerabilities/'+encodeURIComponent(id.trim())))}catch{setFound(null);setError('No record for this identifier.')}}}>
   <label>Identifier or alias<input value={id} onChange={e=>setId(e.target.value)} placeholder="CVE-2026-12345" required/></label><button>Look up</button></form>
  {error&&<p role="status">{error}</p>}
  {found&&<><h3>{found.identifier}{found.aliases.length?' ('+found.aliases.join(', ')+')':''}</h3>
   <p>{found.current.summary}</p>
   <p>CVSS {found.current.cvss_score??'not scored'}{found.current.cvss_vector?' · '+found.current.cvss_vector:''}{found.current.cwe.length?' · '+found.current.cwe.join(', '):''}</p>
   {found.signals.map((s:Row)=><p key={s.kind}>{s.kind==='kev'?'Listed in KEV on '+s.observed_on:'EPSS '+s.value+' on '+s.observed_on} · {s.source_url}</p>)}
   <h3>History</h3>{found.history.map((h:Row)=><p key={h.revision}>Revision {h.revision} · modified {date(h.modified_at)} · {h.source_url} · {pretty(h.license)} · SHA-256 {short(h.sha256)}</p>)}</>}
 </section>
}

// F-065: answers that cite only retrieved, authorized sources.
export function KnowledgeAnswer(){
 const [a,setA]=useState<Row>();
 return <section className="panel"><h2>Ask the knowledge base</h2>
  <Form action="Ask" fields={[{key:'question',label:'Question'}]} submit={async v=>setA(await api('knowledge/answer',{question:v.question}))}/>
  {a&&<div role="status">{a.mode==='NONE'?<p>{a.notice}</p>:<><p><Badge value={a.mode}/> {a.notice??''}</p><p>{a.answer}</p>
   <ol>{a.citations.map((c:Row)=><li key={c.n} value={c.n}>{c.title} · version {c.source_version} · <a href={c.source_url} rel="noreferrer noopener" target="_blank">{c.source_url}</a> · SHA-256 {short(c.sha256)}</li>)}</ol></>}</div>}
 </section>
}

// F-063 and F-035: framework controls with attribution, and approved collections.
export function FrameworksAndCollections({d,can}:{d:Row,can:boolean}){
 const fw=useQuery({queryKey:['frameworks'],queryFn:()=>api('knowledge/frameworks')});
 const col=useQuery({queryKey:['collections'],queryFn:()=>api('knowledge/collections')});
 const [adding,setAdding]=useState(false);
 return <><section className="panel"><h2>Framework controls</h2>
   {!fw.data?.length&&<p>No framework catalogs ingested. Upload a catalog you are licensed to use.</p>}
   {fw.data?.map((x:Row)=><p key={x.id}><strong>{x.framework} {x.version} · {x.control_id}</strong> {x.title} · {pretty(x.license)} · {x.source_url}{x.rules.length?' · Maps to '+x.rules.join(', '):''}</p>)}
  </section>
  <section className="panel"><h2>Knowledge collections</h2>
   {col.data?.map((k:Row)=><div className="worker" key={k.id}><strong>{k.name}</strong> <Badge value={k.status}/><p>{k.documents.length} documents · {k.agents.length} agents · created by {k.created_by}{k.approved_by?' · approved by '+k.approved_by:''}</p>
    {can&&k.status==='DRAFT'&&k.created_by!==d.user.email&&<button className="secondary" onClick={async()=>{await api('knowledge/collections/'+k.id+'/status',{status:'ACTIVE'});await col.refetch()}}>Approve {k.name}</button>}
    {can&&k.status==='DRAFT'&&k.created_by===d.user.email&&<p>A different member must approve this collection.</p>}
    {can&&k.status==='ACTIVE'&&<button className="secondary" onClick={async()=>{await api('knowledge/collections/'+k.id+'/status',{status:'RETIRED'});await col.refetch()}}>Retire {k.name}</button>}</div>)}
   {can&&(adding?<Form action="Create collection" fields={[{key:'name',label:'Collection name'},{key:'docs',label:'Documents',options:d.knowledge.map((k:Row)=>[k.id,k.title] as [string,string])}]}
     submit={async v=>{await api('knowledge/collections',{name:v.name,document_ids:[v.docs]});setAdding(false);await col.refetch()}}/>:<button onClick={()=>setAdding(true)}>Create collection</button>)}
  </section></>
}

// F-069: the published score for a finding, with every input and its source.
export function FindingScore({finding,d}:{finding:Row,d:Row}){
 const can=d.permissions.includes('finding.review');
 const q=useQuery({queryKey:['score',finding.id],queryFn:()=>api('findings/'+finding.id+'/score')});
 if(!q.data)return null;const s=q.data;
 const post=async(path:string,body:object)=>{await api('findings/'+finding.id+'/'+path,body);await q.refetch()};
 return <><h3>Risk score ({s.method})</h3>
  <p>{s.score===null?'Unknown':s.score} <Badge value={s.status}/>{s.reason?' · '+s.reason:''}{s.status==='UPPER_BOUND'?' · Missing inputs were not estimated; this is the highest the score can be.':''}</p>
  {s.results.map((r:Row)=><div key={r.vulnerability}><p><strong>{r.vulnerability}</strong> · {r.score??'Unknown'} · threat {r.threat??'unknown'} · context {r.context??'unknown'}</p>
   <ul>{r.inputs.map((i:Row)=><li key={i.name}>{pretty(i.name)} ({i.kind}): {i.known?String(i.value):'unknown'}</li>)}</ul>
   {can&&<button className="secondary" onClick={()=>post('vulnerabilities',{identifier:r.vulnerability,linked:false})}>Unlink {r.vulnerability}</button>}</div>)}
  {can&&<details><summary>Link a vulnerability or record context</summary>
   <Form action="Link vulnerability" fields={[{key:'identifier',label:'Vulnerability identifier'}]} submit={v=>post('vulnerabilities',{identifier:v.identifier.trim()})}/>
   <Form action="Record context" fields={[{key:'criticality',label:'Asset criticality (1–5)',options:['1','2','3','4','5'].map(n=>[n,n] as [string,string]),value:'3'},{key:'exposure',label:'Exposure',options:[['internal','Internal'],['external','Internet-facing']]}]}
    submit={v=>post('context',{criticality:Number(v.criticality),exposure:v.exposure})}/></details>}
 </>
}

// F-054: indicator matches recorded for an alert.
export function AlertIntelligence({alert}:{alert:Row}){
 const q=useQuery({queryKey:['alert-intel',alert.id],queryFn:()=>api('alerts/'+alert.id+'/intelligence')});
 if(!q.data||!q.data.observables.length)return null;
 return <><h3>Threat intelligence</h3>
  <p>Observables: {q.data.observables.map((o:Row)=>o.type+' '+o.value).join(', ')}</p>
  {!q.data.matches.length?<p>No currently valid indicator matched.</p>:q.data.matches.map((m:Row,n:number)=><p key={n}>{m.type} {m.value} · confidence {m.confidence}{m.description?' · '+m.description:''} · {m.source_url} version {m.source_version} · valid until {date(m.valid_until)}</p>)}
 </>
}

// F-035: collections assigned to an agent.
export function AgentCollections({agent,d}:{agent:Row,d:Row}){
 const col=useQuery({queryKey:['collections'],queryFn:()=>api('knowledge/collections')});
 if(!col.data)return null;const can=d.permissions.includes('agent.configure');
 const set=async(id:string,assigned:boolean)=>{await api('agents/'+agent.id+'/collections',{collection_id:id,assigned});await col.refetch()};
 const active=col.data.filter((k:Row)=>k.status==='ACTIVE');
 return <><h3>Knowledge collections</h3>
  {!active.length?<p>No approved collections.</p>:active.map((k:Row)=>{const on=k.agents.includes(agent.id);return <label key={k.id} className="check"><input type="checkbox" checked={on} disabled={!can} onChange={()=>set(k.id,!on)}/> {k.name}</label>})}
 </>
}
