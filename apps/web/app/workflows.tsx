'use client';
import {MissionPlan,MissionRoom} from './collaboration';
import {AgentMemory} from './memory';
import {AssetOwnership} from './ownership';
import {HostSnapshot,hostScope} from './host-snapshot';
import {FindingRemediation} from './remediation';
import {RiskHistory} from './risk';
import {AgentCollections,AlertIntelligence,FindingScore} from './knowledge';
import {CustodyExport,FindingDuplicate,FrameworkReport} from './governance';
import {AgentActivity,AlertTriage,IncidentCase} from './soc';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Check,Download,ArrowRight} from 'lucide-react';
import {api,date,keys,Page,pretty,Row,short} from './client';
import {DefenseForm} from './defense';
import {Badge,Empty,Field,Form} from './ui';

type Props={page:Page,r?:Row,d:Row,finish:()=>Promise<void>};
const options=(rows:Row[],label:(r:Row)=>string):[string,string][]=>rows.map(r=>[r.id,label(r)]);
const text=(v:unknown)=>String(v??'—');
export function Create({page,d,finish,r}:Props){
 const [kind,setKind]=useState(r?.kind??'container');const [endpoint,setEndpoint]=useState('local-ollama');
 const [role,setRole]=useState(r?.role??'Configuration reviewer');
 const templates=useQuery({queryKey:['agent-templates'],queryFn:()=>api('agent-templates'),enabled:page==='Agent fleet'});
 const catalog=useQuery({queryKey:['catalog'],queryFn:()=>api('catalog'),enabled:page==='Assets'});
 const artifacts=useQuery({queryKey:['catalog-artifacts'],queryFn:()=>api('catalog/artifacts'),enabled:page==='Assets'});
 const endpoints=useQuery({queryKey:['endpoints'],queryFn:()=>api('providers/endpoints'),enabled:page==='Providers'});
 const models=useQuery({queryKey:['models',endpoint],queryFn:()=>api('providers/endpoints/'+endpoint+'/models'),enabled:page==='Providers',retry:false});
 const submit=async(path:string,value:unknown)=>{await api(path,value);await finish()};
 const providerChoices:[string,string][]=[['none','None · deterministic checks only'],...(d.providers??[]).filter((p:Row)=>p.enabled).map((p:Row)=>[p.id,p.name+' · '+p.model] as [string,string])];
 if(['Laboratory','Alert inbox','Knowledge','Risk register'].includes(page))return <DefenseForm page={page} d={d} finish={finish}/>;
 if(page==='Schedules')return <Form fields={[{key:'template_id',label:'Completed mission',options:options(d.missions.filter((m:Row)=>m.state==='COMPLETED'&&!m.suspended),m=>m.title)},{key:'interval_minutes',label:'Interval in minutes',type:'number',value:'1440'},{key:'next_run',label:'First run (UTC)',type:'datetime-local'}]} action="Schedule review" submit={v=>submit('schedules',{...v,interval_minutes:Number(v.interval_minutes),next_run:new Date(v.next_run+'Z').toISOString()})}/>;
 if(page==='Missions')return <MissionWizard d={d} finish={finish}/>;
 if(page==='Agent fleet')return <><label>Professional profile<select aria-label="Professional profile" value={role} onChange={e=>setRole(e.target.value)}><option value={r?.role??'Configuration reviewer'}>{r?.role??'Configuration reviewer'}</option>{Object.entries(templates.data??{}).map(([team,profiles])=><optgroup key={team} label={team}>{(profiles as string[]).filter(p=>p!==r?.role).map(p=><option key={p}>{p}</option>)}</optgroup>)}</select></label><Form key={role} fields={[{key:'name',label:'Agent name',value:r?.name},{key:'role',label:'Professional role',value:role},{key:'provider_id',label:'Peer-review intelligence',value:r?.provider_id??'none',options:providerChoices},{key:'fallback_provider_id',label:'Fallback provider',value:r?.fallback_provider_id??'none',options:providerChoices,help:'Used only when the primary provider is disabled. It must satisfy the same data policy.'},
  {key:'data_policy',label:'Data policy',value:r?.data_policy??'local-only',options:[['local-only','Local only · evidence never leaves the installation'],['cloud-permitted','Cloud permitted for non-restricted control outcomes']]},
  {key:'capabilities',label:'Capabilities',value:(r?.capabilities??['snapshot.review','evidence.review']).join(','),options:[['snapshot.review,evidence.review','Snapshot review and evidence interpretation'],['snapshot.review','Snapshot review only'],['evidence.review','Evidence interpretation only']]},
  ...(r&&['ACTIVE','PAUSED'].includes(r.lifecycle)?[{key:'enabled',label:'Availability',value:String(r.enabled),options:[['true','Active'],['false','Paused']] as [string,string][]}]:[])]} action={r?'Save configuration':'Register agent'}
  submit={v=>{const body={name:v.name,role:v.role,provider_id:v.provider_id==='none'?null:v.provider_id,fallback_provider_id:v.fallback_provider_id==='none'?null:v.fallback_provider_id,data_policy:v.data_policy,capabilities:v.capabilities.split(',')};
   return submit(r?'agents/'+r.id+'/configuration':'agents',r?{...body,enabled:'enabled' in v?v.enabled==='true':r.enabled,version:r.version}:body)}}/></>;
 if(page==='Assets'){
  if(catalog.isError)return <p role="alert">The review runtime is unavailable.</p>;
  if(!catalog.data)return <p>Loading snapshot schemas…</p>;
  const kinds=artifacts.data?.kinds??{};
  const artifact=kinds[kind],host=hostScope(kind);
  const rules=catalog.data[kind]??[];
  const body=host?'':r?.body??(artifact?'':JSON.stringify(Object.fromEntries(rules.map((x:Row)=>[x.field,x.expected])),null,2));
  const classifications:[string,string][]=[['restricted','Restricted · local processing only']];
  if(!host)classifications.unshift(['internal','Internal'],['confidential','Confidential']);
  const fields:Field[]=r?[]:[
   {key:'name',label:'Asset name'},
   {key:'classification',label:'Data classification',value:classifications[0][0],options:classifications}
  ];
  fields.push(artifact
   ?{key:'body',label:artifact.label,type:'textarea',value:body,help:artifact.input+'. Parsed only inside the isolated review runtime. Each revision receives its own digest and scope grant.'}
   :{key:'body',label:'Configuration snapshot (JSON)',type:'textarea',value:body,help:host
     ?'Registration saves this snapshot only. Each revision requires ownership verification and a separate grant before review.'
     :'Enter observed boolean settings. Each revision receives its own digest and scope grant.'});
  return <>
   {!r&&<label>Assessment category<select value={kind} onChange={e=>setKind(e.target.value)}>
    <optgroup label="Configuration snapshots">{Object.keys(catalog.data).filter(k=>!kinds[k]).map(k=><option key={k} value={k}>{hostScope(k)?.name??pretty(k)}</option>)}</optgroup>
    <optgroup label="Artifact reviews">{Object.keys(catalog.data).filter(k=>kinds[k]).map(k=><option key={k} value={k}>{kinds[k].label}</option>)}</optgroup>
   </select></label>}
   {host&&<HostSnapshot kind={kind}/>}
   <Form key={kind} fields={fields} submit={v=>submit(r?'assets/'+r.id+'/snapshots':'assets',r?v:{...v,kind})} action={r?'Save revision':'Register asset'}/>
  </>
 }
 if(page==='Engagements')return <Form fields={[{key:'asset',label:'Asset and snapshot',options:options(d.assets,r=>r.name+' · '+short(r.sha256))},{key:'reference',label:'Ownership and authorization reference',help:'Identify the customer approval document for this exact supplied snapshot.'},{key:'starts_at',label:'Window opens (UTC)',type:'datetime-local',value:new Date().toISOString().slice(0,16),help:'Approved work waits until the window opens.'},{key:'expires',label:'Authorization expiry',type:'date',value:new Date(Date.now()+7*86400000).toISOString().slice(0,10)}]} action="Authorize snapshot" submit={async v=>{const a=d.assets.find((r:Row)=>r.id===v.asset);await submit('engagements',{asset_id:a.id,snapshot_id:a.snapshot_id,reference:v.reference,starts_at:new Date(v.starts_at+'Z').toISOString(),expires:new Date(v.expires+'T23:59:59Z').toISOString()})}}/>;
 if(page==='Providers')return <><label>Approved endpoint<select value={endpoint} onChange={e=>setEndpoint(e.target.value)}>{(endpoints.data??[]).map((e:Row)=><option key={e.id} value={e.id}>{e.id} · {e.kind} · {e.location}</option>)}</select></label>{['codex-account','claude-account'].includes(endpoint)&&<p>This provider uses your organization’s <a href={'#settings/'+endpoint.split('-')[0]}>account sign-in</a>. Reviews send control identifiers and outcomes only.</p>}{models.isError&&<p>Model discovery unavailable. Check the endpoint and try again.</p>}<Form key={endpoint} fields={[{key:'name',label:'Connection name'},{key:'model',label:models.isError?'Model ID':'Installed model',options:models.isError?undefined:(models.data??[]).map((m:string)=>[m,m])}]} action="Register provider" submit={v=>submit('providers',{...v,endpoint})}/></>;
 return null
}
const deliverableSets:Record<string,[string,string[]]>={
 technical:['Evidence, findings and a technical report draft',['technical-report']],
 evidence:['Evidence and findings only',[]],
 all:['Evidence, findings, technical, executive and compliance drafts',['technical-report','executive-report','compliance-report']]};
function MissionWizard({d,finish}:{d:Row,finish:()=>Promise<void>}){
 const [step,setStep]=useState(0),[v,setV]=useState<Record<string,string>>({});
 const grants=d.engagements.filter((g:Row)=>!g.revoked&&Date.parse(g.expires)>Date.now());
 const groups:Field[][]=[
 [{key:'title',label:'Mission title'},{key:'objective',label:'Assessment objective',type:'textarea'}],
 [{key:'engagement_id',label:'Verified snapshot grant',options:options(grants,g=>g.asset+' · '+g.reference)}],
 [{key:'capability',label:'Assessment scope',options:[['snapshot.review','Read-only snapshot review']]}],
 [{key:'agent_id',label:'Assigned agent',options:options(d.agents.filter((a:Row)=>a.enabled),a=>a.name+' · '+a.role)}],
 [{key:'policy',label:'Execution policy',options:[['bounded','Isolated review · human approval · one snapshot']]}],
 [{key:'outputs',label:'Deliverables',options:Object.entries(deliverableSets).map(([k,[n]])=>[k,n])},
  {key:'expires_at',label:'Complete by (UTC)',type:'datetime-local',optional:true,help:'Leave empty to use the grant expiry. Work that has not started by then expires.'}],[]];
 const stages=['General information','Authorization','Assessment scope','Agent selection','Execution policy','Deliverables','Review and submit'];
 return <><div className="stepStrip">{stages.map((s,i)=><i key={s} className={i<=step?'done':''}/>)}</div><div className="eyebrow">STEP {step+1} OF 7</div><h3>{stages[step]}</h3>{step===6&&<dl><dt>Mission</dt><dd>{v.title}</dd><dt>Objective</dt><dd>{v.objective}</dd><dt>Authorization</dt><dd>{grants.find((g:Row)=>g.id===v.engagement_id)?.reference}</dd><dt>Assigned agent</dt><dd>{d.agents.find((a:Row)=>a.id===v.agent_id)?.name}</dd><dt>Deliverables</dt><dd>{deliverableSets[v.outputs]?.[0]}</dd><dt>Complete by</dt><dd>{v.expires_at?v.expires_at.replace('T',' ')+' UTC':'Grant expiry'}</dd><dt>Review requirement</dt><dd>Human approval before dispatch</dd></dl>}
 <Form key={step} fields={groups[step].map(f=>({...f,value:v[f.key]}))} action={step===6?'Submit for approval':'Continue'} submit={async values=>{if(step<6){setV({...v,...values});setStep(step+1)}else{await api('missions',{title:v.title,objective:v.objective,engagement_id:v.engagement_id,agent_id:v.agent_id,deliverables:deliverableSets[v.outputs]?.[1]??[],...(v.expires_at?{expires_at:new Date(v.expires_at+'Z').toISOString()}:{})});await finish()}}}/>{step>0&&<button className="link" onClick={()=>setStep(step-1)}>Back</button>}</>
}
export function Detail({page,r,d,finish,refresh,open}:{page:Page,r:Row,d:Row,finish:()=>Promise<void>,refresh:()=>Promise<unknown>,open:(p:Page,r:Row)=>void}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[edit,setEdit]=useState(false),[denying,setDenying]=useState(false);
 const ownRequest=d.separate_approval===true&&r.created_by===d.user.actor;
 const permitted=(p:string)=>d.permissions.includes(p);
 const url=keys[page]+'/'+r.id;
 const messages=useQuery({queryKey:['messages',r.id],queryFn:()=>api('missions/'+r.id+'/messages'),enabled:page==='Missions'});
 const ev=useQuery({queryKey:['evidence',r.id],queryFn:()=>api(url),enabled:page==='Evidence',staleTime:60000});
 const tasks=useQuery({queryKey:['tasks',r.id],queryFn:()=>api('missions/'+r.id+'/tasks'),enabled:page==='Missions'});
 const versions=useQuery({queryKey:['versions',r.id],queryFn:()=>api('agents/'+r.id+'/versions'),enabled:page==='Agent fleet'});
 const lifecycle=useQuery({queryKey:['lifecycle',r.id],queryFn:()=>api('agents/'+r.id+'/lifecycle'),enabled:page==='Agent fleet'});
 const history=useQuery({queryKey:['finding-history',r.id],queryFn:()=>api('findings/'+r.id+'/history'),enabled:page==='Findings'});
 const [transition,setTransition]=useState('');
 async function run(path:string,v:unknown={},method?:string){setBusy(true);setError('');try{const res=await api(path,v,method);if(res.approved===false||res.denied===false)throw Error(res.reason??'Policy denied this assessment');await finish()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 function button(name:string,path:string,v:unknown={},method?:string){return <button className="secondary" disabled={busy} onClick={()=>run(path,v,method)}>{name}</button>}
 if(edit)return <Create page={page} r={r} d={d} finish={finish}/>;
 return <><div className="detailMeta"><span className="mono">{short(r.id)}</span>{(r.state||r.status)&&<Badge value={r.state||r.status}/>}</div><dl>{Object.entries(r).filter(([k,v])=>!['id','org','lease','state','status','body','document','hash','previous'].includes(k)&&v!==null&&typeof v!=='object').map(([k,v])=><div key={k}><dt>{pretty(k)}</dt><dd>{k.endsWith('_at')||k==='expires'?date(String(v)):text(v)}</dd></div>)}</dl>
 {error&&<p role="alert" className="error">{error}</p>}<div className="actions">
 {['Approvals','Missions'].includes(page)&&(!r.state||r.state==='AWAITING_APPROVAL')&&permitted('mission.approve')&&!ownRequest&&<>{button('Approve execution','missions/'+r.id+'/approve')}<button className="secondary" disabled={busy} onClick={()=>setDenying(true)}>Deny request</button></>}
 {page==='Missions'&&['QUEUED','RUNNING','AWAITING_APPROVAL'].includes(r.state)&&permitted('mission.create')&&button('Cancel mission',url+'/cancel')}
 {page==='Missions'&&r.state==='COMPLETED'&&permitted('report.generate')&&<>{button('Generate report',url+'/reports')}{button('Executive report',url+'/reports',{kind:'executive'})}{button('Compliance report',url+'/reports',{kind:'compliance'})}</>}
 {page==='Engagements'&&!r.revoked&&permitted('grant.issue')&&button('Revoke authorization',url+'/revoke')}
 {page==='Agent fleet'&&permitted('agent.configure')&&r.lifecycle!=='RETIRED'&&<button onClick={()=>setEdit(true)}>Edit configuration</button>}
 {page==='Agent fleet'&&permitted('agent.configure')&&(({ACTIVE:['PAUSED','MAINTENANCE','RETIRED'],PAUSED:['ACTIVE','RETIRED'],MAINTENANCE:['ACTIVE','RETIRED']} as Record<string,string[]>)[r.lifecycle]??[]).map(s=><button key={s} className="secondary" disabled={busy} onClick={()=>setTransition(s)}>{({ACTIVE:'Activate',PAUSED:'Pause',MAINTENANCE:'Start maintenance',RETIRED:'Retire agent'} as Record<string,string>)[s]}</button>)}
 {page==='Evidence'&&permitted('evidence.hold')&&!r.purged_at&&(r.legal_hold?button('Release legal hold',url+'/release'):<button className="secondary" disabled={busy} onClick={()=>setTransition('HOLD')}>Place legal hold</button>)}
 {page==='Assets'&&permitted('asset.create')&&<button onClick={()=>setEdit(true)}>Add snapshot revision</button>}
 {page==='Findings'&&<button onClick={()=>{const e=d.evidence.find((e:Row)=>e.id===r.evidence_id);if(e)open('Evidence',e)}}>Inspect evidence</button>}
 {page==='Findings'&&permitted('finding.review')&&({PENDING_REVIEW:['CONFIRMED','FALSE_POSITIVE'],REOPENED:['CONFIRMED','FALSE_POSITIVE'],READY_FOR_VERIFICATION:['RESOLVED']}[r.state as string]??[]).map(s=><button key={s} disabled={busy} onClick={()=>run(url+'/review',{state:s})}>{pretty(s)}</button>)}
 {page==='Reports'&&<>{['pdf','json','html','csv'].map(f=><a className="button" key={f} href={'/api/v1/'+url+'/export/'+f}><Download size={14}/>{f.toUpperCase()}</a>)}{!r.published&&permitted('report.publish')&&button('Publish reviewed report',url+'/publish')}</>}
 {page==='Providers'&&permitted('provider.manage')&&<>{r.enabled&&button(['codex','claude'].includes(r.kind)?'Test account sign-in':'Test structured output',url+'/health')}{button(r.enabled?'Disable':'Enable',url+'/enabled',{enabled:!r.enabled})}{!r.enabled&&button('Remove connection',url,undefined,'DELETE')}</>}
 </div>
 {['Approvals','Missions'].includes(page)&&(!r.state||r.state==='AWAITING_APPROVAL')&&permitted('mission.approve')&&ownRequest&&<p role="status">You requested this mission. This organization requires a different reviewer to approve or deny it.</p>}
 {denying&&<><h3>Deny approval request</h3><Form fields={[{key:'reason',label:'Reason for denial',type:'textarea',help:'Recorded in the mission room and the audit trail.'}]} action="Confirm denial" submit={async v=>{
  const res=await api('missions/'+r.id+'/deny',v);if(res.denied===false)throw Error(res.reason);setDenying(false);await finish()
 }}/></>}
 {transition&&<><h3>{transition==='HOLD'?'Place legal hold':transition==='RETIRED'?'Retire agent':'Change lifecycle to '+pretty(transition)}</h3>
  {transition==='RETIRED'&&<p>Retirement is permanent. Queued and pending missions for this agent are cancelled and its schedules are disabled.</p>}
  {transition==='HOLD'&&<p>Held evidence is exempt from retention purges until the hold is released.</p>}
  <Form fields={[{key:'reason',label:'Reason',type:'textarea',help:'Recorded with your account in the audit trail.'}]} action="Confirm" submit={async v=>{
   await api(transition==='HOLD'?url+'/hold':'agents/'+r.id+'/lifecycle',transition==='HOLD'?v:{state:transition,reason:v.reason});setTransition('');await finish()}}/></>}
 {page==='Schedules'&&r.enabled&&permitted('mission.approve')&&button('Disable schedule',url+'/disable')}
 {page==='Schedules'&&!r.enabled&&permitted('mission.approve')&&<Form fields={[{key:'next_run',label:'Resume at (UTC)',type:'datetime-local'}]} action="Resume schedule" submit={async v=>{
  await api(url+'/resume',{next_run:new Date(v.next_run+'Z').toISOString()});await finish()
 }}/>}
 {page==='Missions'&&tasks.data&&<MissionPlan mission={r} d={d} tasks={tasks.data} refresh={async()=>{await tasks.refetch();await refresh()}}/>}
 {page==='Missions'&&tasks.data&&<><h3>Task dependencies</h3><div className="taskPlan">{tasks.data.filter((t:Row)=>!t.plan_key).map((t:Row)=><div key={t.id}><strong>{pretty(t.stage)}</strong><Badge value={t.state}/><small>{t.depends_on?'Depends on '+short(t.depends_on):'Entry task'} · {t.timeout_seconds}s</small></div>)}</div></>}
 {page==='Notifications'&&!r.acknowledged&&permitted('message.create')&&button('Acknowledge',url+'/acknowledge')}
 {page==='Alert inbox'&&r.state==='NEW'&&permitted('finding.review')&&button('Open investigation',url+'/investigate')}
 {page==='Laboratory'&&<><h3>Coverage results</h3><dl>{Object.entries(r.metrics).map(([k,v])=><div key={k}><dt>{pretty(k)}</dt><dd>{String(v)}</dd></div>)}</dl></>}
 {page==='Assets'&&(hostScope(r.kind)?<HostSnapshot kind={r.kind} body={r.body??''}/>:<pre>{r.body}</pre>)}
 {page==='Knowledge'&&<pre>{r.body}</pre>}
 {page==='Providers'&&permitted('provider.manage')&&['codex','claude'].includes(r.kind)&&<a href={'#settings/'+r.kind}>Manage account sign-in</a>}
 {page==='Providers'&&permitted('provider.manage')&&!['codex','claude','vllm'].includes(r.kind)&&<><h3>Provider credential</h3><Form fields={[{key:'value',label:'New credential',type:'password'}]} action="Store in OpenBao" submit={async v=>{await api(url+'/credential',v);await finish()}}/></>}
 {page==='Agent fleet'&&<AgentMemory agent={r} d={d}/>}
 {page==='Assets'&&<AssetOwnership key={r.id} asset={r} d={d}/>}
 {page==='Findings'&&<FindingRemediation key={r.id} finding={r} d={d}/>}
 {page==='Risk register'&&<RiskHistory key={r.id} risk={r}/>}
 {page==='Incidents'&&<IncidentCase key={'case'+r.id} incident={r} d={d}/>}
 {page==='Alert inbox'&&<AlertTriage key={'tri'+r.id} alert={r} d={d}/>}
 {page==='Agent fleet'&&<AgentActivity key={'act'+r.id} agent={r}/>}
 {page==='Findings'&&<FindingDuplicate key={'dup'+r.id} finding={r} d={d}/>}
 {page==='Evidence'&&permitted('evidence.read')&&<CustodyExport key={'cust'+r.id} evidence={r}/>}
 {page==='Missions'&&r.state==='COMPLETED'&&permitted('report.generate')&&<FrameworkReport key={'fr'+r.id} mission={r}/>}
 {page==='Findings'&&<FindingScore key={'score'+r.id} finding={r} d={d}/>}
 {page==='Alert inbox'&&<AlertIntelligence key={'intel'+r.id} alert={r}/>}
 {page==='Agent fleet'&&<AgentCollections key={'col'+r.id} agent={r} d={d}/>}
 {page==='Agent fleet'&&versions.data&&<><h3>Configuration history</h3>{versions.data.map((v:Row)=><p key={v.id}>Version {v.version} · {v.record.name} · {pretty(v.record.lifecycle??'ACTIVE')} · {v.actor_email??'System'} · {date(v.created_at)}</p>)}</>}
 {page==='Agent fleet'&&lifecycle.data?.length>0&&<><h3>Lifecycle history</h3>{lifecycle.data.map((e:Row)=><p key={e.id}>{pretty(e.from_state)} → {pretty(e.to_state)} · {e.reason} · {e.actor??'System'} · {date(e.created_at)}</p>)}</>}
 {page==='Findings'&&history.data&&<><h3>Review history</h3>{history.data.map((h:Row)=><p key={h.id}>{pretty(h.state)} · {h.actor??'Assessment'} · {date(h.created_at)}</p>)}</>}
 {page==='Evidence'&&ev.data?.purged?<><h3>Source snapshot</h3><p role="status">Source bytes were purged under the retention policy on {date(ev.data.purged_at)}. Observations remain.</p>{ev.data.observations.map((o:Row)=><div className="resultRow" key={o.id}><span>{o.field}</span><Badge value={o.passed?'PASSED':'GAP'}/></div>)}</>:page==='Evidence'&&(ev.isError?<p role="alert">Evidence unavailable.</p>:ev.data?<><h3>Source snapshot</h3><pre>{ev.data.body}</pre><p className="verified"><Check size={16}/>{ev.data.integrity?'SHA-256 verified':'Integrity check failed'}</p><h3>Observed controls</h3>{ev.data.observations.map((o:Row)=><div className="resultRow" key={o.id}><span>{o.field}</span><Badge value={o.passed?'PASSED':'GAP'}/></div>)}</>:<p>Verifying evidence…</p>)}
 {page==='Missions'&&r.state==='COMPLETED'&&permitted('mission.approve')&&<><h3>Independent AI review</h3><Form fields={[{key:'reviewer',label:'Review agent',options:options(d.agents.filter((a:Row)=>a.enabled&&a.provider_id&&a.id!==r.agent_id&&a.capabilities?.includes('evidence.review')),a=>a.name+(a.data_policy==='cloud-permitted'?' · Cloud permitted':' · Local only')),help:'Cloud reviewers may send control identifiers and pass or gap results to the signed-in account. Restricted evidence stays local.'}]} action="Request interpretation" submit={async v=>{await api('missions/'+r.id+'/peer-review',v);await messages.refetch()}}/></>}
 {page==='Missions'&&<MissionRoom key={'room'+r.id} mission={r} d={d} refresh={refresh}/>}
 </>
}
