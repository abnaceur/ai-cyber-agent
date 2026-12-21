import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api, date, pretty, Row} from './client';
import {Field, Form} from './ui';

export function AgentMemory({agent,d}:{agent:Row,d:Row}){
 const [filter,setFilter]=useState(''),[adding,setAdding]=useState(false),[selected,setSelected]=useState('');
 const [category,setCategory]=useState('WORKING'),[mission,setMission]=useState(''),[error,setError]=useState('');
 const path='agents/'+agent.id+'/memory';
 const query=useQuery({queryKey:['memory',d.user.org,agent.id,filter],queryFn:()=>api(path+'?q='+encodeURIComponent(filter))});
 const history=useQuery({queryKey:['memory-history',d.user.org,selected],queryFn:()=>api('memory/'+selected+'/history'),enabled:!!selected});
 const configure=d.permissions.includes('agent.configure');
 const missions:Row[]=d.missions.filter((m:Row)=>m.agent_id===agent.id);
 const fields:Field[]=[category==='PROFESSIONAL'?{key:'content',label:'Catalog lesson',options:(query.data?.lessons??[]).map((s:string)=>[s,s])}:{key:'content',label:'Memory content',type:'textarea'},
  {key:'days',label:'Retention in days',type:'number',value:'30'}];
 if(category==='LONG_TERM')fields.push({key:'evidence_id',label:'Supporting evidence',options:d.evidence.filter((e:Row)=>e.mission_id===mission).map((e:Row)=>[e.id,e.sha256])});
 const item=query.data?.items.find((record:Row)=>record.id===selected);
 async function update(action:string,body?:unknown,method?:string){
  setError('');
  try{await api('memory/'+selected+action,body,method);await query.refetch();if(method==='DELETE')setSelected('');else await history.refetch()}catch(e){setError((e as Error).message)}
 }
 return <section><h3>Agent memory</h3>
  <label>Search memory<input value={filter} onChange={e=>setFilter(e.target.value)} maxLength={120}/></label>
  {query.isError&&<p role="alert">Memory could not be loaded.</p>}
  {query.data?.items.map((m:Row)=><button key={m.id} className="secondary" onClick={()=>{setSelected(m.id);setAdding(false);setError('')}}>{pretty(m.category)} · {m.content.slice(0,60)}</button>)}
  {query.data?.items.length===0&&<p>No matching memories.</p>}
  {configure&&<button onClick={()=>{setAdding(!adding);setSelected('');setMission(missions[0]?.id??'')}}>{adding?'Cancel entry':'Add memory'}</button>}
  {adding&&<><label>Memory category<select value={category} onChange={e=>setCategory(e.target.value)}>{['WORKING','MISSION','PROFESSIONAL','LONG_TERM'].map(k=><option key={k} value={k}>{pretty(k)}</option>)}</select></label>
  {category!=='PROFESSIONAL'&&<label>Assigned mission<select value={mission} onChange={e=>setMission(e.target.value)}>{missions.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>}
  {(category==='PROFESSIONAL'||mission)?<Form key={category+mission} fields={fields} action="Save memory" submit={async v=>{
   await api(path,{...v,days:Number(v.days),category,...(category==='PROFESSIONAL'?{}:{mission_id:mission})});setFilter('');setAdding(false);await query.refetch()
  }}/>:<p>Assign a mission to this agent to record private memory.</p>}</>}
  {item&&<><h4>{pretty(item.category)} memory</h4><p>{item.content}</p><p>{item.reviewer?'Reviewed':'Awaiting independent review'} · Expires {date(item.expires_at)}</p>
  {d.permissions.includes('finding.review')&&item.author!==d.user.actor&&!item.reviewer&&<button onClick={()=>update('/review',{revision:item.revision})}>Approve revision</button>}
  {configure&&<><Form key={item.id+item.revision} fields={[item.category==='PROFESSIONAL'?{key:'content',label:'Revised lesson',options:query.data.lessons.map((s:string)=>[s,s]),value:item.content}:{key:'content',label:'Revised content',type:'textarea',value:item.content}]} action="Save revision" submit={async v=>{await api('memory/'+item.id+'/revise',{...v,revision:item.revision});await query.refetch();await history.refetch()}}/>
  <button onClick={()=>update('',undefined,'DELETE')}>Remove memory and revisions</button></>}
  <h4>Revision history</h4>{history.data?.map((v:Row)=><p key={v.revision}>Version {v.revision} · {v.content}</p>)}</>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
