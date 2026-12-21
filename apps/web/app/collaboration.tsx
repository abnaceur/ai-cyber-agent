'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row,short} from './client';
import {Badge,Form} from './ui';

const kinds:[string,string][]=[['NOTE','Note'],['CLARIFICATION_REQUEST','Clarification request'],['PROPOSAL','Proposal'],['REVIEW_REQUEST','Review request']];
const proposals:[string,string][]=[['reassess','Reassess the asset'],['remediate','Plan remediation'],['escalate_to_incident','Escalate to an incident'],['request_evidence','Request more evidence'],['close_finding','Close a finding']];

// F-025, F-026 and F-027: participants, typed messages with evidence references, decisions and the memory given as context.
export function MissionRoom({mission,d,refresh}:{mission:Row,d:Row,refresh:()=>Promise<unknown>}){
 const id=mission.id,can=d.permissions.includes('message.create');
 const messages=useQuery({queryKey:['messages',id],queryFn:()=>api('missions/'+id+'/messages')});
 const people=useQuery({queryKey:['participants',id],queryFn:()=>api('missions/'+id+'/participants')});
 const context=useQuery({queryKey:['context',id],queryFn:()=>api('missions/'+id+'/context')});
 const candidates=useQuery({queryKey:['candidates',id],queryFn:()=>api('missions/'+id+'/candidates'),enabled:can});
 const [kind,setKind]=useState('NOTE'),[refs,setRefs]=useState<string[]>([]),[reply,setReply]=useState<Row>();
 const evidence=(d.evidence??[]).filter((e:Row)=>e.mission_id===id);
 const reload=async()=>{await Promise.all([messages.refetch(),people.refetch(),candidates.refetch()]);await refresh()};
 const me=d.user.id??d.user.actor;
 const fields=[...(reply?[]:[{key:'kind',label:'Message type',options:kinds,value:kind}]),{key:'body',label:reply?'Answer':kind==='NOTE'?'Review note':'Message',type:'textarea'},
  ...(kind==='PROPOSAL'&&!reply?[{key:'action',label:'Proposed action',options:proposals}]:[]),
  ...(kind==='REVIEW_REQUEST'&&!reply?[{key:'addressee',label:'Reviewer',options:(people.data??[]).filter((p:Row)=>p.kind==='member').map((p:Row)=>[p.id,p.name] as [string,string])}]:[])];
 return <>
  <h3>Participants</h3>
  <ul>{people.data?.map((p:Row)=><li key={p.id}>{p.name} · {pretty(p.role)} · {p.kind}{can&&p.role!=='OWNER'&&<> <button className="link" onClick={async()=>{await api('missions/'+id+'/participants/'+p.id+'/remove',{});await reload()}}>Remove {p.name}</button></>}</li>)}</ul>
  {can&&candidates.data&&(candidates.data.members.length+candidates.data.agents.length>0)&&<details><summary>Invite a participant</summary>
   <Form action="Invite" fields={[{key:'who',label:'Member or agent',options:[...candidates.data.members.map((m:Row)=>['m:'+m.id,m.name] as [string,string]),...candidates.data.agents.map((a:Row)=>['a:'+a.id,a.name+' (agent)'] as [string,string])]},{key:'role',label:'Role',options:[['CONTRIBUTOR','Contributor'],['OBSERVER','Observer']]}]}
    submit={async v=>{const [t,x]=v.who.split(':');await api('missions/'+id+'/participants',{...(t==='m'?{actor:x}:{agent_id:x}),role:v.role});await reload()}}/></details>}
  {context.data?.length>0&&<details><summary>Memory given as context ({context.data.length})</summary><ul>{context.data.map((m:Row)=><li key={m.memory_id}>{pretty(m.category)} · revision {m.revision} · {m.reason}: {m.content}</li>)}</ul></details>}
  <h3>Mission room</h3>
  {messages.data?.map((m:Row)=><div className="message" key={m.id}><strong>{m.author}</strong> <small>{pretty(m.kind)} · {date(m.created_at)}</small>{m.status&&<> <Badge value={m.status}/></>}
   <p>{m.body}</p>
   {m.proposal&&<small>Proposed action: {proposals.find(p=>p[0]===m.proposal.action)?.[1]}</small>}
   {m.evidence_ids?.length>0&&<small> Evidence {m.evidence_ids.map(short).join(', ')}</small>}
   {m.evidence_id&&<small>Evidence {short(m.evidence_id)}</small>}
   {m.resolved_by&&<small> · decided by {m.resolved_by}</small>}
   {can&&m.status==='OPEN'&&m.kind==='CLARIFICATION_REQUEST'&&<button className="link" onClick={()=>{setReply(m);setKind('CLARIFICATION')}}>Answer</button>}
   {can&&m.status==='OPEN'&&['PROPOSAL','REVIEW_REQUEST'].includes(m.kind)&&String(m.actor)!==String(me)&&<span>
    <button className="secondary" onClick={async()=>{await api('messages/'+m.id+'/resolve',{decision:'ACCEPTED'});await reload()}}>Accept</button>
    <button className="secondary" onClick={async()=>{await api('messages/'+m.id+'/resolve',{decision:'DECLINED'});await reload()}}>Decline</button></span>}
  </div>)}
  {can&&<>
   {reply&&<p>Answering: {reply.body} <button className="link" onClick={()=>{setReply(undefined);setKind('NOTE')}}>Cancel</button></p>}
   {!reply&&<label>Message type<select value={kind} onChange={e=>setKind(e.target.value)}>{kinds.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>}
   {evidence.length>0&&<fieldset><legend>Evidence references</legend>{evidence.map((e:Row)=><label key={e.id}><input type="checkbox" checked={refs.includes(e.id)} onChange={x=>setRefs(x.target.checked?[...refs,e.id]:refs.filter(r=>r!==e.id))}/> Evidence {short(e.id)}</label>)}</fieldset>}
   <Form key={kind+(reply?.id??'')} fields={fields.filter(f=>f.key!=='kind')} action={reply?'Send answer':kind==='NOTE'?'Add note':'Post message'} submit={async v=>{
    const k=reply?'CLARIFICATION':kind;
    await api('missions/'+id+'/messages',{kind:k,body:v.body,evidence_ids:refs,...(reply?{reply_to:reply.id}:{}),...(k==='PROPOSAL'?{proposal:{action:v.action}}:{}),...(k==='REVIEW_REQUEST'?{addressee:v.addressee}:{})});
    setRefs([]);setReply(undefined);setKind('NOTE');await reload()}}/>
  </>}
 </>
}

const actions:[string,string][]=[['summarize_findings','Summarize findings'],['collect_evidence','Collect evidence'],['map_controls','Map controls'],['compile_summary','Compile summary']];
/** Plan lines: key action [after dep1,dep2] [by agent name] */
export function parsePlan(text:string,agents:Row[]){
 return text.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
  const m=/^([a-z][a-z0-9-]*)\s+([a-z_]+)(?:\s+after\s+([a-z0-9-,\s]+?))?(?:\s+by\s+(.+))?$/.exec(l);if(!m)throw new Error('Could not read the plan line: '+l);
  const agent=m[4]?agents.find(a=>a.name===m[4].trim()):undefined;if(m[4]&&!agent)throw new Error('Unknown agent '+m[4]);
  return {key:m[1],action:m[2],depends_on:m[3]?m[3].split(',').map(s=>s.trim()).filter(Boolean):[],...(agent?{agent_id:agent.id}:{})};
 });
}
// F-029: submit a dependency plan before approval and follow its execution.
export function MissionPlan({mission,d,tasks,refresh}:{mission:Row,d:Row,tasks:Row[],refresh:()=>Promise<unknown>}){
 const planned=tasks.filter(t=>t.plan_key);
 const canPlan=mission.state==='AWAITING_APPROVAL'&&!planned.length&&d.permissions.includes('mission.create');
 return <>{planned.length>0&&<><h3>Delegated plan</h3><table><thead><tr><th>Task</th><th>Action</th><th>Agent</th><th>After</th><th>State</th><th>Result</th></tr></thead><tbody>
  {planned.map(t=><tr key={t.id}><td>{t.plan_key}</td><td>{actions.find(a=>a[0]===t.action)?.[1]}</td><td>{t.agent}</td><td>{t.plan_depends_on.join(', ')||'—'}</td><td><Badge value={t.state}/></td>
   <td>{t.failure??(t.result?summary(t.result):'—')}</td></tr>)}</tbody></table></>}
  {canPlan&&<details><summary>Plan delegated tasks</summary><p>One task per line: key, action, optional "after" dependencies and optional "by" agent. Actions: {actions.map(a=>a[0]).join(', ')}.</p>
   <Form action="Submit plan" fields={[{key:'plan',label:'Plan',type:'textarea',help:'For example: findings summarize_findings'}]} submit={async v=>{await api('missions/'+mission.id+'/plan',{tasks:parsePlan(v.plan,d.agents)});await refresh()}}/></details>}
 </>
}
const summary=(r:Row)=>r.by_severity?Object.entries(r.by_severity).map(([k,v])=>k+' '+v).join(', ')||'No findings':r.evidence?r.evidence.length+' evidence records':r.rules?r.rules.length+' rules':r.inputs?'Combined '+Object.keys(r.inputs).join(', '):'Done';

// F-095: versioned mission templates that carry no scope.
export function MissionTemplates({d,refresh}:{d:Row,refresh:()=>Promise<unknown>}){
 const q=useQuery({queryKey:['templates'],queryFn:()=>api('mission-templates')});const [using,setUsing]=useState<Row>();
 const grants=(d.engagements??[]).filter((g:Row)=>!g.revoked&&new Date(g.expires)>new Date());
 if(!q.data)return null;
 return <section className="panel"><h2>Mission templates</h2><p>Templates copy an objective and plan into a new mission. Scope always comes from the grant you choose.</p>
  {q.data.map((t:Row)=><div className="worker" key={t.id}><strong>{t.name} v{t.version}</strong> {t.retired&&<Badge value="RETIRED"/>}<p>{t.objective}</p><small>{t.plan.length} planned tasks · {t.missions} missions</small>
   {!t.retired&&d.permissions.includes('mission.create')&&<button className="secondary" onClick={()=>setUsing(t)}>Use {t.name} v{t.version}</button>}
   {!t.retired&&d.permissions.includes('agent.configure')&&<button className="link" onClick={async()=>{await api('mission-templates/'+t.id+'/retire',{});await q.refetch()}}>Retire</button>}</div>)}
  {using&&<Form action="Create mission from template" fields={[{key:'title',label:'Mission title',value:using.name},{key:'engagement',label:'Authorization grant',options:grants.map((g:Row)=>[g.id,g.reference+' · '+g.asset] as [string,string])},{key:'agent',label:'Agent',options:d.agents.filter((a:Row)=>a.lifecycle==='ACTIVE').map((a:Row)=>[a.id,a.name] as [string,string])}]}
   submit={async v=>{await api('mission-templates/'+using.id+'/instantiate',{title:v.title,engagement_id:v.engagement,agent_id:v.agent});setUsing(undefined);await q.refetch();await refresh()}}/>}
  {d.permissions.includes('agent.configure')&&<details><summary>New template version</summary><Form action="Save template" fields={[{key:'name',label:'Template name'},{key:'objective',label:'Objective',type:'textarea'},{key:'plan',label:'Plan (optional)',type:'textarea',optional:true,help:'Same format as mission plans, without agents'}]}
   submit={async v=>{await api('mission-templates',{name:v.name,objective:v.objective,plan:v.plan?.trim()?parsePlan(v.plan,[]):[]});await q.refetch()}}/></details>}
 </section>
}

// F-039: tool manifests bound to the fixed review adapters, reviewed by a second member.
export function ToolRegistry({d}:{d:Row}){
 const q=useQuery({queryKey:['tools'],queryFn:()=>api('tools')});if(!q.data)return null;
 const me=d.user.id??d.user.actor;
 return <section className="panel"><h2>Security tool registry</h2>
  {!q.data.length&&<p>No tools registered.</p>}
  {q.data.map((t:Row)=><div className="worker" key={t.id}><strong>{t.name} {t.version}</strong> <Badge value={t.status}/><p>{t.adapter} · {t.asset_kinds.join(', ')} · {t.license} · {t.cpu_millicores}m CPU, {t.memory_mb} MB, {t.timeout_seconds}s</p>
   <small>Submitted by {t.submitted_by_email}{t.reviewed_by_email?' · reviewed by '+t.reviewed_by_email:''}</small>
   {t.status==='SUBMITTED'&&d.permissions.includes('policy.manage')&&String(t.submitted_by)!==String(me)&&<span><button className="secondary" onClick={async()=>{await api('tools/'+t.id+'/review',{decision:'APPROVED'});await q.refetch()}}>Approve {t.name}</button><button className="secondary" onClick={async()=>{await api('tools/'+t.id+'/review',{decision:'REJECTED'});await q.refetch()}}>Reject {t.name}</button></span>}</div>)}
  {d.permissions.includes('agent.configure')&&<details><summary>Submit a tool manifest</summary><Form action="Submit tool" fields={[{key:'name',label:'Tool name'},{key:'version',label:'Version',value:'1.0.0'},{key:'adapter',label:'Adapter',options:[['snapshot.v1','Configuration snapshot'],['artifact.v1','Artifact review']]},
   {key:'kinds',label:'Asset kinds',help:'Comma separated, for example container'},{key:'license',label:'License',options:['Apache-2.0','MIT','BSD-3-Clause','MPL-2.0','GPL-3.0-only'].map(l=>[l,l] as [string,string])},{key:'cpu',label:'CPU millicores',value:'500'},{key:'memory',label:'Memory MB',value:'256'},{key:'timeout',label:'Timeout seconds',value:'60'}]}
   submit={async v=>{await api('tools',{name:v.name,version:v.version,adapter:v.adapter,asset_kinds:v.kinds.split(',').map(s=>s.trim()).filter(Boolean),input_schema:v.adapter,output_schema:'observations.v1',license:v.license,cpu_millicores:Number(v.cpu),memory_mb:Number(v.memory),timeout_seconds:Number(v.timeout)});await q.refetch()}}/></details>}
 </section>
}

// F-094: the shipped integration catalog. Only reviewed, compatible entries can be enabled.
export function Marketplace({d}:{d:Row}){
 const q=useQuery({queryKey:['integration-catalog'],queryFn:()=>api('integrations/catalog')});const [error,setError]=useState('');if(!q.data)return null;
 const can=d.permissions.includes('agent.configure');
 return <section className="panel"><h2>Integration marketplace</h2><p>Catalog {q.data.catalog_version} · platform {q.data.platform}</p>{error&&<p role="alert">{error}</p>}
  {q.data.entries.map((e:Row)=><div className="worker" key={e.id}><strong>{e.name} {e.version}</strong> <Badge value={e.enablement?'ENABLED':!e.reviewed?'UNREVIEWED':!e.compatible?'INCOMPATIBLE':'AVAILABLE'}/>
   <p>{e.summary}</p><small>{pretty(e.kind)} · {e.contents.rules?e.contents.rules.join(', '):e.contents.feed+' feed every '+e.contents.interval_hours+' h'}{e.reviewer?' · reviewed by '+e.reviewer:''}{!e.compatible?' · needs platform '+e.min_platform:''}</small>
   {can&&!e.enablement&&e.reviewed&&e.compatible&&<button onClick={async()=>{setError('');try{await api('integrations/catalog/'+e.id+'/enable',{});await q.refetch()}catch(x){setError((x as Error).message)}}}>Enable {e.name}</button>}
   {can&&e.enablement&&<button className="secondary" onClick={async()=>{await api('integrations/enablements/'+e.enablement.id+'/disable',{});await q.refetch()}}>Disable {e.name}</button>}</div>)}
 </section>
}
