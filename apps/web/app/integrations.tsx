'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row} from './client';
import {Badge,Form} from './ui';

// F-093: scoped API credentials and signed webhooks. Secrets appear once, immediately after creation or rotation.
export function Integrations(){
 const q=useQuery({queryKey:['integrations'],queryFn:()=>api('integrations')});
 const [secret,setSecret]=useState<{id:string,label:string,value:string}>();
 const [adding,setAdding]=useState<''|'credential'|'webhook'>('');
 const [pending,setPending]=useState(''),[error,setError]=useState('');
 const act=async(path:string,body:unknown={})=>{
  if(pending)return;
  setPending(path);setError('');
  try{
   const r=await api(path,body);
   if(r.secret)setSecret({id:r.id,label:'Signing secret',value:r.secret});
   if(r.revoked)setSecret(s=>s&&path==='integrations/credentials/'+s.id+'/revoke'?undefined:s);
  }catch{
   setError('Could not confirm this change. Check the current status before trying again.');
  }finally{
   // A lost response can still mean the change committed. Read once, never replay the action.
   await q.refetch();setPending('');
  }
 };
 const d=q.data;
 return <section className="panel"><h2>Integrations</h2>
  {secret&&<div role="status" className="worker"><strong>{secret.label}</strong><p>Copy this value now. It is not shown again.</p><code aria-label={secret.label}>{secret.value}</code> <button className="secondary" onClick={()=>setSecret(undefined)}>I have stored it</button></div>}
  {error&&<p className="error" role="alert">{error}</p>}
  {q.isError?<div role="alert"><p>Current integration status is unavailable.</p>
   <button className="secondary" disabled={q.isFetching} onClick={()=>q.refetch()}>Refresh integrations</button></div>
   :!d?<p>Loading integrations…</p>:<>
  <h3>API credentials</h3>
  <p>Credentials act for you with the selected scopes only. They cannot approve, authorize, publish or manage members.</p>
  {!d.credentials.length&&<p>No API credentials.</p>}
  {d.credentials.map((k:Row)=>{
   const path='integrations/credentials/'+k.id+'/revoke',revoking=pending===path;
   return <div className="worker" key={k.id} role="group" aria-label={k.name}>
    <strong>{k.name}</strong> <span role="status">{revoking?'Revoking…':<Badge value={k.status}/>}</span>
    <p>{k.scopes.join(', ')} · Expires {date(k.expires_at)} · {k.last_used_at?'Last used '+date(k.last_used_at):'Never used'} · Created by {k.created_by}</p>
    {k.status==='ACTIVE'&&<button className="secondary" disabled={!!pending} onClick={()=>act(path)}>Revoke {k.name}</button>}
   </div>
  })}
  {adding==='credential'?<Form action="Create credential" fields={[{key:'name',label:'Credential name'},
    ...d.scopes.map((s:string)=>({key:'scope:'+s,label:'Scope '+s,options:[['no','Not granted'],['yes','Granted']] as [string,string][],value:s==='workspace.read'?'yes':'no'})),
    {key:'days',label:'Expires after (days)',type:'number',value:'90',help:'At most 365 days.'}]}
   submit={async v=>{const scopes=d.scopes.filter((s:string)=>v['scope:'+s]==='yes');const r=await api('integrations/credentials',{name:v.name,scopes,expires_days:Number(v.days)});
    setSecret({id:r.id,label:'API credential',value:r.token});setAdding('');await q.refetch()}}/>:<button disabled={!!pending||!!secret} onClick={()=>{setError('');setAdding('credential')}}>Create API credential</button>}
  <h3>Webhooks</h3>
  {!d.configured&&<p role="status">Webhook delivery needs WEBHOOK_KEY in the installation configuration.</p>}
  <p>Events are signed with X-Aegis-Signature (t, v1 = HMAC-SHA256 of "t.body") and carry X-Aegis-Event-Id for deduplication. Reject timestamps older than five minutes.</p>
  {!d.webhooks.length&&<p>No webhook endpoints.</p>}
  {d.webhooks.map((w:Row)=><div className="worker" key={w.id}><strong>{w.name}</strong> <Badge value={w.enabled?'ENABLED':'DISABLED'}/>
   <p>{w.url} · {w.topics.join(', ')} · Secret version {w.secret_version}</p>
   <div className="actions"><button className="secondary" disabled={!!pending} onClick={()=>act('integrations/webhooks/'+w.id+'/state',{enabled:!w.enabled})}>{w.enabled?'Disable':'Enable'} {w.name}</button>
    <button className="secondary" disabled={!!pending||!!secret||!!adding} onClick={()=>act('integrations/webhooks/'+w.id+'/rotate')}>Rotate secret for {w.name}</button></div>
   <details><summary>Recent deliveries for {w.name}</summary>
    {d.deliveries.filter((x:Row)=>x.endpoint_id===w.id).slice(0,20).map((x:Row)=><p key={x.id}>{pretty(x.topic.replaceAll('.','_'))} · <Badge value={x.status}/> · {x.attempts} attempt{x.attempts===1?'':'s'}{x.last_status?' · HTTP '+x.last_status:''}{x.last_error?' · '+x.last_error:''} · {date(x.created_at)}
     {x.status!=='PENDING'&&<button className="secondary" disabled={!!pending} onClick={()=>act('integrations/deliveries/'+x.id+'/replay')}>Replay</button>}</p>)}
   </details></div>)}
  {adding==='webhook'?<Form action="Add endpoint" fields={[{key:'name',label:'Endpoint name'},{key:'url',label:'HTTPS URL',type:'url'},
    {key:'topics',label:'Topics',value:'mission.completed, report.published, security.*',help:'Comma-separated. Use prefix.* for a family: mission, report, finding, remediation, risk, security, execution, ownership, incident.'}]}
   submit={async v=>{const r=await api('integrations/webhooks',{name:v.name,url:v.url,topics:v.topics.split(',').map(s=>s.trim()).filter(Boolean)});
    setSecret({id:r.id,label:'Signing secret',value:r.secret});setAdding('');await q.refetch()}}/>:<button disabled={!!pending||!!secret} onClick={()=>{setError('');setAdding('webhook')}}>Add webhook endpoint</button>}
  </>}
 </section>
}

// F-080 / F-081: each member chooses which notification topics appear in their own feed.
export function NotificationPreferences({portal=false,refresh}:{portal?:boolean,refresh?:()=>unknown}){
 const path=portal?'portal/notifications':'notifications/preferences';
 const q=useQuery({queryKey:['notification-preferences',portal],queryFn:()=>api(path)});
 const [shown,setShown]=useState<Record<string,boolean>>({}),[error,setError]=useState('');
 if(!q.data)return null;
 // The box reflects the choice immediately; a failed save restores the stored value and explains why.
 const toggle=async(topic:string,muted:boolean)=>{setShown(s=>({...s,[topic]:!muted}));setError('');
  try{await api(portal?'portal/notifications/preferences':'notifications/preferences',{topic,muted});await q.refetch();await refresh?.()}
  catch(e){setError((e as Error).message)}finally{setShown(s=>{const n={...s};delete n[topic];return n})}};
 return <section className="panel"><h2>{portal?'Notifications':'Notification preferences'}</h2>
  {portal&&(q.data.notifications.length?q.data.notifications.map((n:Row)=><p key={n.id}>{pretty(n.action.replaceAll('.','_'))} · {date(n.created_at)}</p>):<p>No notifications.</p>)}
  <fieldset><legend>Show in my feed</legend>
   {q.data.preferences.map((p:Row)=><label key={p.topic} className="check"><input type="checkbox" disabled={p.topic in shown} checked={shown[p.topic]??!p.muted} onChange={e=>toggle(p.topic,!e.target.checked)}/> {pretty(p.topic.replaceAll('.','_'))}</label>)}
  </fieldset>
  {error&&<p className="error" role="alert">{error}</p>}
 </section>
}
