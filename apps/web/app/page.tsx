'use client';
import {hostScope} from './host-snapshot';
import {AuditIntegrity} from './audit-integrity';
import {ProviderUsage} from './usage';
import {Integrations,NotificationPreferences} from './integrations';
import {FrameworksAndCollections,KnowledgeAnswer,KnowledgeFeeds,VulnerabilityLookup} from './knowledge';
import {BulkReview,ComplianceWorkspace} from './governance';
import {MonitoringEvents,TelemetrySources} from './soc';
import {Invoices,Onboarding,PlanUsage,Posture} from './commerce';
import {Marketplace,MissionTemplates,ToolRegistry} from './collaboration';
import {AiAssessment,DetectionRules,ReplayCoverage} from './laboratory';
import {OwnershipReview} from './ownership';
import {ExecutionControls} from './execution-controls';
import {ApprovalPolicy,EvidenceRetention} from './approval-policy';
import {SystemHealth} from './health-panel';
import {useEffect,useState} from 'react';
import {QueryClient,QueryClientProvider,useQuery,useQueryClient} from '@tanstack/react-query';
import {create} from 'zustand';
import {Activity,ArrowRight,ArrowUpRight,Bot,Boxes,ChevronDown,ChevronRight,ClipboardCheck,Command,FileCheck2,FileText,Flag,FolderLock,LayoutDashboard,LogOut,Menu,MonitorCog,Plus,Search,Settings2,Shield,ShieldCheck,SlidersHorizontal,SquareStack,Target,Workflow,X} from 'lucide-react';
import {api,date,keys,pages,Page,pretty,Row,short} from './client';
import {Auth,Badge,Brand,Empty,Form,Modal} from './ui';
import {Create,Detail} from './workflows';
import {AgentAccounts} from './agent-accounts';
import {Connections} from './connections';
import {Dashboard} from './dashboard';

const client=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
const icons:Record<Page,typeof Activity>={'Command center':LayoutDashboard,Missions:Target,Approvals:ClipboardCheck,'Agent fleet':Bot,Providers:Workflow,Assets:Boxes,Engagements:FolderLock,Findings:Flag,Evidence:FileCheck2,Reports:FileText,'Audit trail':Activity,'Alert inbox':Activity,Incidents:FolderLock,Laboratory:MonitorCog,Knowledge:SquareStack,'Risk register':Flag,Schedules:Target,Notifications:Flag,Settings:Settings2};
const groups:Record<string,Page[]>={Overview:['Command center','Approvals','Notifications'],Operations:['Missions','Schedules','Agent fleet','Assets','Engagements'],Investigation:['Findings','Evidence','Risk register','Reports'],Defense:['Alert inbox','Incidents','Laboratory','Knowledge'],Administration:['Providers','Audit trail','Settings']};
const descriptions:Record<Page,string>={'Command center':'Security posture and assessment operations across your workspace.',Missions:'Track scoped assessments from authorization to evidence review.',Approvals:'Review authorized scope before a mission can execute.','Agent fleet':'Manage persistent assessment identities and configuration history.',Providers:'Manage model connections and verify structured inference.',Assets:'Versioned configuration snapshots in your asset inventory.',Engagements:'Customer authorization for exact asset revisions.',Findings:'Review observed control gaps and verify remediation.',Evidence:'Inspect source snapshots and independently verify their integrity.',Reports:'Review, publish and export versioned assessment results.',Schedules:'Request recurring reviews against a fixed authorized snapshot.',Notifications:'Acknowledge delivery of security decisions and completed assessments.','Alert inbox':'Record and triage source-attributed security events.',Incidents:'Track alert investigations through closure.',Laboratory:'Compare synthetic telemetry with observed defensive detections.',Knowledge:'Search approved references with versioned provenance.','Risk register':'Track business impact, likelihood, treatment and acceptance expiry. Internal score = impact × likelihood (method v1).','Audit trail':'Chronological records of security decisions and workspace activity.',Settings:'Manage agent accounts, workspace access and execution policies.'};
const creation:Partial<Record<Page,[string,string]>>={Schedules:['Schedule review','mission.approve'],'Alert inbox':['Record alert','asset.create'],Laboratory:['Evaluate scenario','mission.create'],Knowledge:['Ingest reference','agent.configure'],'Risk register':['Assess risk','finding.review'],Missions:['New mission','mission.create'],'Agent fleet':['Register agent','agent.configure'],Assets:['Register asset','asset.create'],Engagements:['Authorize snapshot','grant.issue'],Providers:['Add provider','provider.manage']};
const columns:Record<string,string[]>={schedules:['title','interval_minutes','next_run','missed_intervals','enabled'],notifications:['action','subject','acknowledged','created_at'],alerts:['title','source','severity','state'],incidents:['title','owner_name','state','created_at'],laboratory:['scenario','version','created_at'],knowledge:['title','source_version','license','published_at'],risks:['title','owner_email','score','treatment','status'],missions:['title','agent','asset','state'],approvals:['title','asset','requested_by','created_at'],agents:['name','role','version','status'],providers:['name','model','kind','status'],assets:['name','kind','sha256','created_at'],engagements:['reference','asset','expires','revoked'],findings:['title','asset','severity','state'],evidence:['mission','asset','sha256','created_at'],reports:['title','kind','version','published','created_at'],'audit-logs':['action','subject','created_at']};
const useNav=create<{page:Page,setPage:(p:Page)=>void}>(set=>({page:'Command center',setPage:page=>set({page})}));
const slug=(s:string)=>s.toLowerCase().replaceAll(' ','-');
export default function Root(){return <QueryClientProvider client={client}><App/></QueryClientProvider>}
function App(){
 const status=useQuery({queryKey:['auth'],queryFn:()=>api('auth/status'),refetchOnWindowFocus:true,refetchInterval:q=>q.state.data?.user?5000:false});
 const user=status.data?.user;
 useEffect(()=>{
  const refresh=()=>void client.invalidateQueries({queryKey:['auth']});
  window.addEventListener('aegis:session-ended',refresh);
  window.addEventListener('pageshow',refresh);
  const channel=typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('aegis-session');
  if(channel)channel.onmessage=refresh;
  return ()=>{channel?.close();window.removeEventListener('aegis:session-ended',refresh);window.removeEventListener('pageshow',refresh)};
 },[]);
 useEffect(()=>{
  if(!user)return;
  if(user.role.startsWith('CUSTOMER_')){
   if(location.pathname!=='/portal'||location.hash)history.replaceState(null,'','/portal');
   document.title='Customer portal · AEGIS NODE';
  }else{
   if(location.pathname==='/portal')history.replaceState(null,'','/'+location.hash);
   document.title='AEGIS NODE · Security operations';
  }
 },[user]);
 if(status.isError)return <main className="entry"><section className="entryPanel"><Brand/><h1>Service unavailable</h1><button onClick={()=>status.refetch()}>Retry connection</button></section></main>;
 if(!status.data)return <main className="entry"><Brand/></main>;
 const done=()=>{client.removeQueries({predicate:query=>query.queryKey[0]!=='auth'});void status.refetch()};
 if(!status.data.user)return <Auth oidc={status.data.oidc} configured={status.data.configured} done={done}/>;
 return <SessionWorkspace key={[user.org,user.actor,user.role].join('/')} customer={user.role.startsWith('CUSTOMER_')} done={done}/>
}
function SessionWorkspace({customer,done}:{customer:boolean,done:()=>void}){
 const [cache]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}}));
 const logout=async()=>{await api('auth/logout',{});done()};
 return <QueryClientProvider client={cache}>{customer?<Portal logout={logout}/>:<Workspace logout={logout} switchUser={done}/>}</QueryClientProvider>
}
function Portal({logout}:{logout:()=>void}){
 const [leaving,setLeaving]=useState(false),[switchError,setSwitchError]=useState(false);
 async function switchAccount(){
  setLeaving(true);setSwitchError(false);
  try{await api('auth/logout',{});window.location.replace('/#settings')}
  catch{setSwitchError(true);setLeaving(false)}
 }

 const [grant,setGrant]=useState<Row|null>(null);const q=useQuery({queryKey:['portal'],queryFn:()=>api('portal')});const d=q.data;if(!d)return <main className="entry">{q.isError?'Customer portal unavailable':'Loading customer portal…'}</main>;
 return <main className="portal"><header><Brand/><button onClick={logout}>Sign out</button></header><div className="eyebrow">{d.user.organization}</div><h1>Customer portal</h1>
 <div className="portalAccess"><div><strong>{pretty(d.user.role)}</strong><p>Workspace settings require an operator account.</p></div>
  <button disabled={leaving} onClick={switchAccount}>Switch to operator sign-in <ArrowRight size={15}/></button>
  {switchError&&<p role="alert">Sign-out failed. Try again.</p>}
 </div>
 <section className="panel"><h2>Published reports</h2>{d.reports.map((r:Row)=><p key={r.id}><a href={'/api/v1/reports/'+r.id+'/export/pdf'}>{r.title} · {pretty(r.kind)} · Version {r.version} · PDF</a></p>)}{!d.reports.length&&<Empty title="No published reports"/>}</section><section className="panel"><h2>Reviewed findings and remediation</h2>{d.reviewed.map((f:Row)=><article key={f.mission_id+f.rule}><strong>{f.rule}</strong><p>{f.asset} · {pretty(f.severity)} · {pretty(f.state)}</p><p>{f.remediation}</p></article>)}{!d.reviewed.length&&<Empty title="No published findings"/>}</section><section className="panel"><h2>Assessments</h2>{d.assessments.map((m:Row)=><p key={m.id}><strong>{m.title}</strong> · {m.asset} · {pretty(m.state)}</p>)}{!d.assessments.length&&<Empty title="No assessments"/>}</section><section className="panel"><h2>Authorized assets</h2>{d.assets.map((a:Row)=><p key={a.id}>{a.name} · {a.kind} {d.user.role==='CUSTOMER_ADMIN'&&<button onClick={()=>setGrant(a)}>Authorize revision</button>}</p>)}{d.engagements.map((g:Row)=><div key={g.id} className="resultRow">{g.reference}<Badge value={g.revoked?'REVOKED':'REGISTERED'}/>{d.user.role==='CUSTOMER_ADMIN'&&!g.revoked&&<button onClick={async()=>{await api('engagements/'+g.id+'/revoke',{});await q.refetch()}}>Revoke scope</button>}</div>)}</section>{d.user.role==='CUSTOMER_ADMIN'&&<OwnershipReview me={d.user.email} refresh={()=>q.refetch()}/>}<NotificationPreferences portal/>{grant&&<Modal title="Authorize snapshot" close={()=>setGrant(null)}><p>Authorize read-only assessment of {grant.name}. Verify the source SHA-256 against your supplied configuration. The revision needs a current, approved ownership verification, and the authorization cannot outlast it.</p><pre>{grant.sha256}</pre><Form fields={[{key:'reference',label:'Customer authorization reference'},{key:'expires',label:'Authorization expiry',type:'date'}]} action="Approve scope" submit={async v=>{await api('engagements',{asset_id:grant.id,snapshot_id:grant.snapshot_id,reference:v.reference,expires:new Date(v.expires+'T23:59:59Z').toISOString()});setGrant(null);await q.refetch()}}/></Modal>}</main>
}
function Workspace({logout,switchUser}:{logout:()=>void,switchUser:()=>void}){
 const q=useQuery({queryKey:['workspace'],queryFn:()=>api('workspace'),refetchInterval:5000});
 const {page,setPage}=useNav();const [mobile,setMobile]=useState(false),[compact,setCompact]=useState(false),[palette,setPalette]=useState(false),[search,setSearch]=useState(''),[filter,setFilter]=useState(''),[modal,setModal]=useState<{type:'create'|'detail'|'org',page:Page,r?:Row}|null>(null),[theme,setTheme]=useState('dark');
 useEffect(()=>{const from=()=>{const p=pages.find(p=>slug(p)===location.hash.slice(1).split('/')[0]);setPage(p??'Command center');setFilter('');setModal(null);if(location.hash!=='#main')window.scrollTo(0,0)};from();window.addEventListener('hashchange',from);setTheme(localStorage.getItem('aegis-theme')??'dark');return ()=>window.removeEventListener('hashchange',from)},[setPage]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('aegis-theme',theme)},[theme]);
 useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearch('');setPalette(v=>!v)}};window.addEventListener('keydown',handle);return ()=>window.removeEventListener('keydown',handle)},[]);
 const go=(p:Page)=>{location.hash=slug(p);window.scrollTo(0,0);setPage(p);setFilter('');setMobile(false);setPalette(false);setModal(null)};
 const finish=async()=>{await q.refetch();setModal(current=>current===modal?null:current)};
 const detail=(p:Page,r:Row)=>setModal({type:'detail',page:p,r});
 if(!q.data)return <main className="entry"><div className="entryPanel"><Brand/><p>{q.isError?'Your session or workspace is unavailable.':'Loading workspace…'}</p>{q.isError&&<button onClick={logout}>Return to sign in</button>}</div></main>;
 const d=q.data;const can=(p:string)=>d.permissions.includes(p);const visible=(p:Page)=>(p!=='Providers'||can('provider.manage'))&&(p!=='Audit trail'||can('auditlog.read'));
 const nav=<><Brand/><button className="orgButton" onClick={()=>{setMobile(false);setModal({type:'org',page})}}><span className="orgIcon"><SquareStack size={17}/></span><span><small>Workspace</small><strong>{d.user.organization}</strong></span><ChevronDown size={14}/></button><nav aria-label="Workspace pages"><div className="navScroll">{Object.entries(groups).map(([g,items])=>items.some(p=>p!=='Settings'&&visible(p))&&<div key={g} className="navGroup"><div className="eyebrow">{g}</div>{items.filter(p=>p!=='Settings'&&visible(p)).map(p=>{const I=icons[p];return <button key={p} onClick={()=>go(p)} className={p===page?'selected':''} aria-current={p===page?'page':undefined} title={p}><I size={17}/><span>{p}</span>{p==='Approvals'&&!!d.approvals.length&&<b>{d.approvals.length}</b>}</button>})}</div>)}</div>
 <div className="navGroup settingsNav"><button onClick={()=>go('Settings')} aria-current={page==='Settings'?'page':undefined} className={page==='Settings'?'selected':''} title="Settings" aria-label="Settings"><Settings2 size={17}/><span>Settings</span></button></div>
 </nav><div className="account"><span className="avatar">{d.user.email[0].toUpperCase()}</span><span><strong>{d.user.email.split('@')[0]}</strong><small>{pretty(d.user.role)}</small></span><button className="icon" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={16}/></button></div></>;
 const createAt=page==='Command center'?'Missions':page;const action=creation[createAt];
 const activeRows=(d[keys[page]]??[]) as Row[];
 const selectedRow=modal?.type==='detail'?(d[keys[modal.page]] as Row[]|undefined)?.find(r=>r.id===modal.r?.id)??modal.r:undefined;
 const matches=activeRows.filter(r=>Object.values(r).some(v=>String(v).toLowerCase().includes(filter.toLowerCase())));
 return <div className={'shell '+(compact?'compact':'')}><a className="skip" href="#main" onClick={event=>{event.preventDefault();document.getElementById('main')?.focus({preventScroll:true});window.scrollTo(0,0)}}>Skip to content</a><aside className="sidebar">{nav}</aside><div className="mainCol"><header className="topbar"><button className="icon desktop" onClick={()=>setCompact(!compact)} aria-label="Toggle sidebar"><SlidersHorizontal size={18}/></button><button className="icon mobile" onClick={()=>setMobile(true)} aria-label="Open navigation"><Menu size={19}/></button><span className="crumb"><span>Workspace</span> <ChevronRight size={13}/><strong>{page}</strong></span><button className="searchButton" onClick={()=>{setSearch('');setPalette(true)}} aria-keyshortcuts="Control+K Meta+K"><Search size={15} aria-hidden/><span>Search workspace</span><kbd aria-hidden>⌘ K</kbd></button><button className="icon mobile" title="Settings" aria-label="Open settings" onClick={()=>go('Settings')}><Settings2 size={19}/></button></header>
 <main id="main" tabIndex={-1}><div className="heading"><div><div className="eyebrow mintText"><span className="tinyLine"/>{page==='Command center'?'OPERATIONS OVERVIEW':Object.entries(groups).find(([,items])=>items.includes(page))?.[0].toUpperCase()}</div><h1>{page}</h1><p>{descriptions[page]}</p></div>{action&&can(action[1])&&<button className="primary" onClick={()=>setModal({type:'create',page:createAt})}><Plus size={16}/>{action[0]}</button>}</div>
 {(d.org_stopped||d.global_stopped)&&<p className="warning" role="status">Execution suspended · New assessments require authorized recovery.</p>}
 {page==='Audit trail'&&can('auditlog.read')&&<AuditIntegrity key={d.user.org}/>}
 {page==='Providers'&&can('provider.manage')&&<><AgentAccounts key={'accounts'+d.user.org} org={d.user.org} compact refresh={()=>q.refetch()}/><ProviderUsage key={d.user.org}/></>}
 {page==='Notifications'&&<NotificationPreferences key={d.user.org} refresh={()=>q.refetch()}/>}
 {page==='Missions'&&<div className="settingGrid" key={'tpl'+d.user.org}><MissionTemplates d={d} refresh={()=>q.refetch()}/></div>}

 {page==='Laboratory'&&<div className="settingGrid" key={'lab'+d.user.org}><ReplayCoverage d={d}/><DetectionRules d={d}/><AiAssessment d={d}/></div>}
 {page==='Alert inbox'&&<div className="settingGrid" key={'soc'+d.user.org}><TelemetrySources d={d}/><MonitoringEvents/></div>}
 {page==='Findings'&&<BulkReview key={'bulk'+d.user.org} d={d}/>}
 {page==='Risk register'&&<ComplianceWorkspace key={'comp'+d.user.org} d={d}/>}
 {page==='Knowledge'&&<div className="settingGrid" key={d.user.org}><KnowledgeAnswer/><VulnerabilityLookup/><KnowledgeFeeds can={can('agent.configure')}/><FrameworksAndCollections d={d} can={can('agent.configure')}/></div>}
 {page==='Command center'?<><Onboarding d={d} go={go as never}/><Dashboard data={d} theme={theme} go={go} detail={detail}/><div className="settingGrid"><Posture go={go as never}/></div></>:page==='Settings'?<Preferences key={d.user.org} d={d} theme={theme} setTheme={setTheme} refresh={()=>q.refetch()} switchUser={switchUser}/>:<section className="panel"><div className="panelHead"><h2>{page}<span className="count">{activeRows.length}</span></h2><label className="filter"><Search size={15}/><input aria-label={'Filter '+page} value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter records"/></label></div>{matches.length?<div className="tablewrap"><table><thead><tr>{columns[keys[page]]?.map(k=><th key={k}>{pretty(k)}</th>)}</tr></thead><tbody>{matches.map(r=><tr key={r.id}>{columns[keys[page]].map((k,i)=><td key={k}>{i===0?<button className="recordLink" onClick={()=>detail(page,r)}>{String(r[k])}</button>:['state','status','severity'].includes(k)?<Badge value={r[k]}/>:page==='Assets'&&k==='kind'?(hostScope(r.kind)?.name??r.kind):k==='sha256'?<code>{short(r[k])}…</code>:k==='created_at'||k==='expires'?date(r[k]):typeof r[k]==='boolean'?(r[k]?'Yes':'No'):String(r[k]??'—')}</td>)}</tr>)}</tbody></table></div>:<Empty title={filter?'No matching records':'No '+page.toLowerCase()+' records yet'} body={filter?'Try another search term.':undefined}/>}</section>}
 <footer><span><ShieldCheck size={14}/> AEGIS NODE</span><span>Tenant-scoped workspace</span></footer></main></div>
 {mobile&&<Modal title="Workspace navigation" close={()=>setMobile(false)}><div className="drawer">{nav}</div></Modal>}
 {palette&&<Modal title="Search workspace" close={()=>setPalette(false)}><input aria-label="Search pages and records" autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search pages and records"/><div className="palette">{can('provider.manage')&&search&&['Codex account','Claude Code account'].filter(a=>a.toLowerCase().includes(search.toLowerCase())).map(a=><button key={a} onClick={()=>{setPalette(false);location.hash='settings/'+a.split(' ')[0].toLowerCase()}}>{a}<small>Settings</small></button>)}{pages.filter(p=>visible(p)&&p.toLowerCase().includes(search.toLowerCase())).map(p=><button key={p} onClick={()=>go(p)}>{p}<ArrowRight size={14}/></button>)}{search&&pages.filter(p=>keys[p]&&visible(p)).flatMap(p=>(d[keys[p]]??[]).filter((r:Row)=>String(r.name??r.title??r.reference??r.action??'').toLowerCase().includes(search.toLowerCase())).slice(0,5).map((r:Row)=><button key={p+r.id} onClick={()=>{setPalette(false);detail(p,r)}}>{r.name??r.title??r.reference??r.action}<small>{p}</small></button>))}</div></Modal>}
 {modal&&<Modal title={modal.type==='org'?'Switch organization':modal.type==='create'?(creation[modal.page]?.[0]??modal.page):(modal.r?.name??modal.r?.title??modal.r?.reference??modal.page+' record')} close={()=>setModal(null)}>{modal.type==='org'?<OrgSwitcher done={()=>{setModal(null);switchUser()}}/>:modal.type==='create'?<Create page={modal.page} d={d} finish={finish}/>:<Detail key={modal.page+modal.r!.id} page={modal.page} r={selectedRow!} d={d} finish={finish} refresh={()=>q.refetch()} open={detail}/>}</Modal>}
 </div>
}
function OrgSwitcher({done}:{done:()=>void}){const q=useQuery({queryKey:['organizations'],queryFn:()=>api('organizations')});return <Form fields={[{key:'org',label:'Your organizations',options:(q.data??[]).map((r:Row)=>[r.id,r.name])}]} action="Switch workspace" submit={async v=>{await api('auth/switch',v);done()}}/>}
function Preferences({d,theme,setTheme,refresh,switchUser}:{d:Row,theme:string,setTheme:(s:string)=>void,refresh:()=>Promise<unknown>,switchUser:()=>void}){
 const client=useQueryClient();
 const [dialog,setDialog]=useState('');const can=(p:string)=>d.permissions.includes(p);
 useEffect(()=>{
  const jump=()=>{
   if(!location.hash.startsWith('#settings/'))return;
   const target=document.getElementById(location.hash.slice(1));
   if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'start'})}
  };
  jump();window.addEventListener('hashchange',jump);
  return ()=>window.removeEventListener('hashchange',jump);
 },[]);
 const admin=can('member.manage'),controls=can('policy.manage'),agents=can('agent.configure');
 return <div className="settingsLayout">
  <div className="settingsLinks" role="group" aria-label="Settings sections">
   {can('provider.manage')&&<><a href="#settings/codex">Codex</a><a href="#settings/claude">Claude Code</a></>}
   {agents&&<a href="#settings/workers">Workers</a>}
   <a href="#settings/workspace">Workspace</a>
   {controls&&<a href="#settings/policy">Policies</a>}
   {admin&&<a href="#settings/integrations">Integrations</a>}
   <a href="#settings/plan">Service plan</a>
  </div>
  {can('provider.manage')&&<AgentAccounts org={d.user.org} refresh={refresh}/>}
  <div id="settings/workspace" tabIndex={-1} className="settingGrid">
   <section className="panel accessSummary" aria-labelledby="access-heading">
    <h2 id="access-heading">Your access</h2>
    <p><strong>{pretty(d.user.role)}</strong> · {d.user.organization}</p>
    <details><summary>{d.permissions.length} {d.permissions.length===1?'permission':'permissions'}</summary>
     <ul>{[...d.permissions].sort().map(permission=><li key={permission}><code>{permission}</code></li>)}</ul>
    </details>
   </section>
   <section className="panel"><h2>Appearance</h2><label>Theme<select value={theme} onChange={e=>setTheme(e.target.value)}>{['dark','light','system'].map(t=><option key={t}>{t}</option>)}</select></label></section>
   {admin&&<section className="panel"><h2>Organization access</h2><div className="actions"><button onClick={()=>setDialog('Add member')}>Add member</button>{can('organization.create')&&<button onClick={()=>setDialog('Create organization')}>Create organization</button>}</div></section>}
   {admin&&<section className="panel"><h2>Federated identity</h2><p>Link a Keycloak subject to an existing member.</p><button onClick={()=>setDialog('Link identity')}>Link identity</button></section>}
  </div>
  {agents&&<div className="settingGrid" id="settings/workers" tabIndex={-1}><Connections org={d.user.org}/></div>}
  {controls&&<div id="settings/policy" tabIndex={-1} className="settingGrid">
   <ApprovalPolicy enabled={d.separate_approval===true} refresh={refresh}/>
   <EvidenceRetention days={d.evidence_retention_days??null} refresh={refresh}/>
   <ExecutionControls org={d.user.org} global={can('system.emergency_stop')} refresh={refresh}/>
   <SystemHealth/>
  </div>}
  {admin&&<div id="settings/integrations" tabIndex={-1} className="settingGrid"><Integrations/></div>}
  <div className="settingsPair settingGrid"><Marketplace d={d}/><ToolRegistry d={d}/></div>
  <div id="settings/plan" tabIndex={-1} className="settingsPair settingGrid"><PlanUsage d={d}/><Invoices d={d}/></div>
 {dialog&&<Modal title={dialog} close={()=>setDialog('')}>{dialog==='Link identity'?<Form fields={[{key:'email',label:'Member email',type:'email'},{key:'subject',label:'Keycloak user ID'}]} submit={async v=>{await api('auth/oidc/link',v);setDialog('')}}/>:dialog==='Add member'?<Form fields={[{key:'email',label:'Member email',type:'email'},{key:'password',label:'Initial password',type:'password'},{key:'role',label:'Role',options:['ORGANIZATION_ADMIN','SECURITY_DIRECTOR','MISSION_MANAGER','SECURITY_ANALYST','AGENT_OPERATOR','SECURITY_REVIEWER','COMPLIANCE_AUDITOR','CUSTOMER_ADMIN','CUSTOMER_VIEWER'].map(r=>[r,pretty(r)])}]} submit={async v=>{await api('users',v);setDialog('')}}/>:<Form fields={[{key:'organization',label:'Organization name'}]} submit={async v=>{await api('organizations',v);client.invalidateQueries({queryKey:['organizations']});setDialog('')}}/>}</Modal>}</div>
}
