'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row} from './client';
import {Badge} from './ui';

export function SystemHealth(){
 const query=useQuery({queryKey:['health-history'],queryFn:()=>api('system/health/history'),refetchInterval:10000});
 const [message,setMessage]=useState('');
 const data=query.data;
 if(!data)return <section className="panel"><h2>System health</h2><p role="status">{query.isError?'Health history unavailable.':'Loading system health…'}</p></section>;
 const hours=data.secrets.ttl_seconds?Math.round(data.secrets.ttl_seconds/3600):null;
 return <section className="panel"><h2>System health</h2>
  {Object.entries(data.current as Record<string,string>).map(([name,state])=><div className="resultRow" key={name}><span>{pretty(name)}</span><Badge value={state==='ready'?'READY':'FAILED'}/></div>)}
  <h3>Credential store</h3>
  <p role="status">{data.secrets.store==='ready'?`Service token valid for about ${hours} hours${data.secrets.periodic?' and renewed automatically':''}.`:'The credential store is unavailable.'}{data.secrets.last_error?' Last renewal failed.':''}</p>
  <button onClick={async()=>{setMessage('');try{await api('system/secrets/renew',{});setMessage('Service token renewed.');await query.refetch()}catch(e){setMessage((e as Error).message)}}}>Renew service token</button>
  {message&&<p role="status">{message}</p>}
  <h3>Recent transitions</h3>
  {data.events.length===0?<p>No dependency transitions recorded.</p>:data.events.slice(0,10).map((e:Row)=><p key={e.id}>{pretty(e.dependency)} · {pretty(e.previous)} → {pretty(e.status)} · {date(e.created_at)}</p>)}
 </section>
}
