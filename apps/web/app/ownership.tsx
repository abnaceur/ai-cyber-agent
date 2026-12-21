'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,Row,short} from './client';
import {Badge,Empty,Form} from './ui';
import {hostScope} from './host-snapshot';

// F-037: ownership evidence for the asset's revisions, reviewed by a second member with a validity period.
export function AssetOwnership({asset,d}:{asset:Row,d:Row}){
 const can=(p:string)=>d.permissions.includes(p);
 const list=useQuery({queryKey:['ownership',asset.id],queryFn:()=>api('assets/'+asset.id+'/ownership')});
 const [method,setMethod]=useState(hostScope(asset.kind)?'document':'dns-txt'),[acting,setActing]=useState<{id:string,kind:'approve'|'reject'|'revoke'}>(),[error,setError]=useState('');
 const done=async()=>{setActing(undefined);setError('');await list.refetch()};
 async function check(id:string){setError('');try{await api('ownership/'+id+'/check',{});await list.refetch()}catch(e){setError((e as Error).message)}}
 return <><h3>Ownership verification</h3>
  {asset.laboratory?<p>This revision is a published laboratory fixture and needs no ownership evidence.</p>:<p>A customer administrator can authorize this revision only while an approved verification for it is current.</p>}
  {list.data?.length===0&&<p>No ownership verification has been requested.</p>}
  {list.data?.map((o:Row)=><div className="worker" key={o.id}>
   <strong>{o.method==='dns-txt'?'DNS record':'Ownership documents'} · {o.subject}</strong> <Badge value={o.current?'VERIFIED':o.status==='APPROVED'?'EXPIRED':o.status}/>
   <p>Revision {short(o.snapshot_id)}{o.snapshot_id===asset.snapshot_id?' (current)':''} · Requested by {o.requested_by} · {date(o.created_at)}</p>
   {o.challenge&&['PENDING','CHECKED'].includes(o.status)&&<details open={o.status==='PENDING'}><summary>Record to publish</summary>
    <p>Name <code style={{overflowWrap:'anywhere'}}>{o.challenge.name}</code><br/>Type TXT<br/>Value <code style={{overflowWrap:'anywhere'}}>{o.challenge.value}</code></p></details>}
   {o.check_result&&<p>Last DNS check · {o.check_result.matched?'Record found':'Record not found'} · {date(o.checked_at)}</p>}
   {o.document_sha256&&<p>Document SHA-256 <code style={{overflowWrap:'anywhere'}}>{o.document_sha256}</code></p>}
   {o.reviewed_by&&<p>Reviewed by {o.reviewed_by}{o.review_reason?' · '+o.review_reason:''}</p>}
   {o.valid_until&&<p>Valid {date(o.valid_from)} to {date(o.valid_until)}</p>}
   <div className="actions">
    {o.method==='dns-txt'&&['PENDING','CHECKED'].includes(o.status)&&can('asset.create')&&<button className="secondary" onClick={()=>check(o.id)}>Check DNS record</button>}
    {['PENDING','CHECKED'].includes(o.status)&&can('grant.issue')&&o.requested_by!==d.user.email&&<>
     <button onClick={()=>setActing({id:o.id,kind:'approve'})}>Approve ownership</button><button className="secondary" onClick={()=>setActing({id:o.id,kind:'reject'})}>Reject</button></>}
    {o.status==='APPROVED'&&can('grant.issue')&&<button className="secondary" onClick={()=>setActing({id:o.id,kind:'revoke'})}>Revoke verification</button>}
   </div>
   {['PENDING','CHECKED'].includes(o.status)&&can('grant.issue')&&o.requested_by===d.user.email&&<p role="status">You requested this verification. A different member must review it.</p>}
   {acting&&acting.id===o.id&&<Form key={acting.kind} action={acting.kind==='approve'?'Confirm approval':acting.kind==='reject'?'Confirm rejection':'Confirm revocation'}
    fields={[...(acting.kind==='approve'?[{key:'valid_days',label:'Valid for (days)',type:'number',help:o.method==='dns-txt'?'At most 90 days for DNS evidence.':'At most 365 days for documents.'}]:[]),
     {key:'reason',label:'Reason',type:'textarea',help:acting.kind==='revoke'?'Queued and pending work on this revision is cancelled unless another verification covers it.':'Recorded with your account in the audit trail.'}]}
    submit={async v=>{const kind=acting.kind;await api('ownership/'+o.id+'/'+(kind==='revoke'?'revoke':'review'),kind==='revoke'?{reason:v.reason}:kind==='approve'?{decision:'approve',valid_days:Number(v.valid_days),reason:v.reason}:{decision:'reject',reason:v.reason});await done()}}/>}
  </div>)}
  {error&&<p className="error" role="alert">{error}</p>}
  {!asset.laboratory&&can('asset.create')&&<><h4>Request verification of the current revision</h4>
   <label>Evidence type<select value={method} onChange={e=>setMethod(e.target.value)}><option value="dns-txt">DNS TXT record</option><option value="document">Ownership documents</option></select></label>
   <Form key={method} action="Request verification" fields={method==='dns-txt'?[{key:'subject',label:'Domain',help:'The platform issues a token to publish as a TXT record under this domain.'}]:
    [{key:'subject',label:'Evidence title',help:'For example, a registrar statement or a signed asset inventory.'},{key:'document',label:'Ownership evidence',type:'textarea',help:'Paste the text of the evidence. Up to 16 KiB; its digest is recorded. Never include credentials.'}]}
    submit={async v=>{await api('assets/'+asset.id+'/ownership',{method,...v,snapshot_id:asset.snapshot_id});await done()}}/></>}
 </>
}

// Customer portal: the customer administrator independently reviews ownership evidence their operator submitted.
export function OwnershipReview({me,refresh}:{me:string,refresh:()=>Promise<unknown>}){
 const q=useQuery({queryKey:['portal-ownership'],queryFn:()=>api('portal/ownership')});
 const [acting,setActing]=useState<{id:string,kind:'approve'|'reject'|'revoke'}>();
 return <section className="panel"><h2>Ownership verification</h2>
  <p>Confirm that each submitted asset revision belongs to your organization. A revision can be authorized only while its approved verification is current.</p>
  {q.isError&&<p className="error" role="alert">Ownership requests could not be loaded.</p>}
  {q.data?.length===0&&<Empty title="No ownership requests"/>}
  {q.data?.map((o:Row)=><article className="worker" key={o.id}>
   <strong>{o.asset_name} · {o.method==='dns-txt'?'DNS record':'Ownership documents'} · {o.subject}</strong> <Badge value={o.current?'VERIFIED':o.status}/>
   <p>Revision {short(o.snapshot_id)} · Requested by {o.requested_by} · {date(o.created_at)}</p>
   {o.document&&<><p>Submitted evidence · SHA-256 <code style={{overflowWrap:'anywhere'}}>{o.document_sha256}</code></p><pre>{o.document}</pre></>}
   {o.challenge&&<p>Record <code style={{overflowWrap:'anywhere'}}>{o.challenge.name}</code> TXT <code style={{overflowWrap:'anywhere'}}>{o.challenge.value}</code> · {o.check_result?(o.check_result.matched?'Found by the last check':'Not found by the last check'):'Not yet checked'}</p>}
   {o.valid_until&&<p>Valid {date(o.valid_from)} to {date(o.valid_until)} · Reviewed by {o.reviewed_by}</p>}
   <div className="actions">
    {['PENDING','CHECKED'].includes(o.status)&&o.requested_by!==me&&<><button onClick={()=>setActing({id:o.id,kind:'approve'})}>Approve ownership</button><button className="secondary" onClick={()=>setActing({id:o.id,kind:'reject'})}>Reject</button></>}
    {o.status==='APPROVED'&&<button className="secondary" onClick={()=>setActing({id:o.id,kind:'revoke'})}>Revoke verification</button>}
   </div>
   {acting&&acting.id===o.id&&<Form key={acting.kind} action={acting.kind==='approve'?'Confirm approval':acting.kind==='reject'?'Confirm rejection':'Confirm revocation'}
    fields={[...(acting.kind==='approve'?[{key:'valid_days',label:'Valid for (days)',type:'number',help:o.method==='dns-txt'?'At most 90 days for DNS evidence.':'At most 365 days for documents.'}]:[]),{key:'reason',label:'Reason',type:'textarea'}]}
    submit={async v=>{const kind=acting.kind;await api('ownership/'+o.id+'/'+(kind==='revoke'?'revoke':'review'),kind==='revoke'?{reason:v.reason}:kind==='approve'?{decision:'approve',valid_days:Number(v.valid_days),reason:v.reason}:{decision:'reject',reason:v.reason});
     setActing(undefined);await q.refetch();await refresh()}}/>}
  </article>)}
 </section>
}
