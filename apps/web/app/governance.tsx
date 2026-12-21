'use client';
import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,date,pretty,Row,short} from './client';
import {Badge,Form} from './ui';

// F-068: link a finding to the canonical finding it repeats, or unlink it.
export function FindingDuplicate({finding,d}:{finding:Row,d:Row}){
 const qc=useQueryClient();const [error,setError]=useState('');
 if(!d.permissions.includes('finding.review'))return null;
 const post=async(body:object)=>{setError('');try{await api('findings/'+finding.id+'/duplicate',body);await qc.invalidateQueries()}catch(e){setError((e as Error).message)}};
 if(finding.state==='DUPLICATE'){const of=d.findings.find((f:Row)=>f.id===finding.duplicate_of);
  return <><h3>Duplicate</h3><p>Duplicates {of?of.title+' on '+of.asset:finding.duplicate_of}: {finding.duplicate_reason}</p>
   <Form action="Unlink duplicate" fields={[{key:'reason',label:'Reason for unlinking'}]} submit={v=>post({of:null,reason:v.reason})}/>{error&&<p role="alert">{error}</p>}</>}
 const candidates=d.findings.filter((f:Row)=>f.id!==finding.id&&f.rule===finding.rule&&f.state!=='DUPLICATE');
 if(!candidates.length||!['PENDING_REVIEW','REOPENED','CONFIRMED'].includes(finding.state))return null;
 return <details><summary>Mark as duplicate</summary>
  <Form action="Link duplicate" fields={[{key:'of',label:'Canonical finding',options:candidates.map((f:Row)=>[f.id,f.title+' · '+f.asset+' · '+pretty(f.state)] as [string,string])},{key:'reason',label:'Why these are the same issue'}]}
   submit={v=>post({of:v.of,reason:v.reason})}/>{error&&<p role="alert">{error}</p>}</details>
}

// F-068: review several open findings at once; the request is all-or-nothing.
export function BulkReview({d}:{d:Row}){
 const qc=useQueryClient();const [picked,setPicked]=useState<string[]>([]);const [msg,setMsg]=useState('');
 const open=d.findings.filter((f:Row)=>['PENDING_REVIEW','REOPENED'].includes(f.state));
 if(!d.permissions.includes('finding.review')||!open.length)return null;
 const run=async(state:string)=>{setMsg('');try{const r=await api('findings/review-bulk',{ids:picked,state});setMsg(r.reviewed+' findings marked '+pretty(state).toLowerCase()+'.');setPicked([]);await qc.invalidateQueries()}catch(e){setMsg((e as Error).message)}};
 return <section className="panel"><h2>Bulk review</h2><p>Every selected finding must allow the decision, or none change.</p>
  <fieldset><legend>Findings awaiting review</legend>{open.map((f:Row)=><label className="check" key={f.id}><input type="checkbox" checked={picked.includes(f.id)}
   onChange={e=>setPicked(p=>e.target.checked?[...p,f.id]:p.filter(x=>x!==f.id))}/> {f.title} · {f.asset}</label>)}</fieldset>
  <div className="actions"><button disabled={!picked.length} onClick={()=>run('CONFIRMED')}>Confirm selected</button><button className="secondary" disabled={!picked.length} onClick={()=>run('FALSE_POSITIVE')}>Mark selected false positive</button></div>
  {msg&&<p role="status">{msg}</p>}</section>
}

// F-055: export the chain of custody as a signed-off JSON document.
export function CustodyExport({evidence}:{evidence:Row}){
 const [doc,setDoc]=useState<Row>();
 const run=async()=>{const r=await api('evidence/'+evidence.id+'/custody');setDoc(r);
  const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='custody-'+evidence.id+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)};
 return <><h3>Chain of custody</h3><button className="secondary" onClick={run}>Export custody history</button>
  {doc&&<div role="status"><p>{doc.events.length} events · {doc.summary.accesses} accesses · {doc.summary.integrity_checks} integrity checks ({doc.summary.integrity_failures} failed) · export SHA-256 {short(doc.sha256)}</p>
   <ol>{doc.events.map((e:Row)=><li key={e.seq}>{date(e.created_at)} · {pretty(e.event)} · {e.actor}{e.detail?' · '+e.detail:''}</li>)}</ol></div>}</>
}

// F-073: assess an asset against an ingested framework version, and manage exceptions.
export function ComplianceWorkspace({d}:{d:Row}){
 const fw=useQuery({queryKey:['frameworks'],queryFn:()=>api('knowledge/frameworks')});
 const ex=useQuery({queryKey:['exceptions'],queryFn:()=>api('compliance/exceptions')});
 const [sel,setSel]=useState<{asset:string,fw:string}>();const [result,setResult]=useState<Row>();const [error,setError]=useState('');
 const versions=[...new Map((fw.data??[]).map((x:Row)=>[x.framework+'\u0000'+x.version,x])).values()] as Row[];
 const can=(p:string)=>d.permissions.includes(p);
 const assess=async(asset:string,key:string)=>{setError('');const [name,version]=key.split('\u0000');
  try{setResult(await api('assets/'+asset+'/compliance?framework='+encodeURIComponent(name)+'&version='+encodeURIComponent(version)));setSel({asset,fw:key})}catch(e){setError((e as Error).message)}};
 const decide=async(id:string,body:object,path='decision')=>{await api('compliance/exceptions/'+id+'/'+path,body);await ex.refetch();if(sel)await assess(sel.asset,sel.fw)};
 if(!versions.length)return <section className="panel"><h2>Framework compliance</h2><p>Ingest a framework catalog under Knowledge to assess assets against it.</p></section>;
 return <section className="panel"><h2>Framework compliance</h2>
  <Form action="Assess" fields={[{key:'asset',label:'Asset',options:d.assets.map((a:Row)=>[a.id,a.name] as [string,string])},{key:'fw',label:'Framework version',options:versions.map(v=>[v.framework+'\u0000'+v.version,v.framework+' '+v.version] as [string,string])}]}
   submit={v=>assess(v.asset,v.fw)}/>
  {error&&<p role="alert">{error}</p>}
  {result&&<div role="status"><p>{result.name} {result.version} · {Object.entries(result.totals).map(([k,n])=>n+' '+pretty(k).toLowerCase()).join(', ')} · {result.evidence_id?'evidence '+short(result.evidence_id)+' from '+date(result.assessed_at):'no completed assessment'}</p>
   {result.controls.map((c:Row)=><div className="worker" key={c.control_id}><strong>{c.control_id}</strong> {c.title} <Badge value={c.result}/>
    <p>{c.rules.length?'Rules '+c.rules.join(', '):''}{c.reason?' · '+c.reason:''}{c.reviewers.length?' · reviewed by '+c.reviewers.join(', '):''}{c.exception?' · exception by '+c.exception.approved_by+' until '+date(c.exception.expires_at):''}</p>
    {c.result==='GAP'&&can('finding.review')&&!ex.data?.some((x:Row)=>x.control_id===c.control_id&&x.asset_id===result.asset_id&&['PENDING','APPROVED'].includes(x.status))&&
     <details><summary>Request exception for {c.control_id}</summary><Form action="Request exception" fields={[{key:'reason',label:'Justification',type:'textarea'},{key:'expires',label:'Expires on',type:'date'}]}
      submit={async v=>{const id=fw.data.find((x:Row)=>x.control_id===c.control_id&&x.framework===result.name&&x.version===result.version).id;
       await api('compliance/exceptions',{control_id:id,asset_id:result.asset_id,reason:v.reason,expires_at:new Date(v.expires+'T23:59:59Z').toISOString()});await ex.refetch()}}/></details>}</div>)}</div>}
  <h3>Exceptions</h3>{!ex.data?.length?<p>No exceptions requested.</p>:ex.data.map((x:Row)=><div className="worker" key={x.id}><strong>{x.control_id} · {x.asset}</strong> <Badge value={x.expired?'EXPIRED':x.status}/>
   <p>{x.reason} · requested by {x.requested_by}{x.decided_by?' · decided by '+x.decided_by:''} · expires {date(x.expires_at)}</p>
   {can('policy.manage')&&x.status==='PENDING'&&(x.requested_by===d.user.email?<p>A different member must decide this exception.</p>:
    <div className="actions"><button onClick={()=>decide(x.id,{decision:'APPROVED'})}>Approve exception for {x.control_id}</button><button className="secondary" onClick={()=>decide(x.id,{decision:'REJECTED'})}>Reject exception for {x.control_id}</button></div>)}
   {can('policy.manage')&&x.status==='APPROVED'&&!x.expired&&<button className="secondary" onClick={()=>decide(x.id,{},'revoke')}>Revoke exception for {x.control_id}</button>}</div>)}
 </section>
}

// F-076: generate a compliance report against a selected framework version.
export function FrameworkReport({mission}:{mission:Row}){
 const fw=useQuery({queryKey:['frameworks'],queryFn:()=>api('knowledge/frameworks')});const qc=useQueryClient();const [msg,setMsg]=useState('');
 const versions=[...new Map((fw.data??[]).map((x:Row)=>[x.framework+'\u0000'+x.version,x])).values()] as Row[];
 if(!versions.length)return null;
 return <details><summary>Framework compliance report</summary><Form action="Generate framework report" fields={[{key:'fw',label:'Framework version',options:versions.map(v=>[v.framework+'\u0000'+v.version,v.framework+' '+v.version] as [string,string])}]}
  submit={async v=>{const [name,version]=v.fw.split('\u0000');const r=await api('missions/'+mission.id+'/reports',{kind:'compliance',framework:{name,version}});setMsg('Version '+r.version+' drafted.');await qc.invalidateQueries()}}/>{msg&&<p role="status">{msg}</p>}</details>
}
