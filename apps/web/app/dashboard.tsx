'use client';
import {useState} from 'react';
import dynamic from 'next/dynamic';
import {Activity,ArrowUpRight,Bot,ClipboardCheck,Flag,Layers,ShieldCheck,Target} from 'lucide-react';
import {Page,Row,short,pretty} from './client';
import {Action,Badge,Empty} from './ui';
const Chart=dynamic(()=>import('./chart'),{ssr:false});
type Props={data:Row,go:(p:Page)=>void,detail:(p:Page,r:Row)=>void,theme:string};
export function Dashboard({data:d,go,detail,theme}:Props){
 const [days,setDays]=useState(7);
 const metrics=[{title:'Open findings',n:d.findings.filter((f:Row)=>!['RESOLVED','FALSE_POSITIVE','DUPLICATE'].includes(f.state)).length,icon:Flag,color:'amber',page:'Findings',sub:'Across assessed assets'},
 {title:'Active missions',n:d.missions.filter((m:Row)=>['RUNNING','QUEUED','AWAITING_APPROVAL'].includes(m.state)).length,icon:Target,page:'Missions',color:'blue',sub:'Including approval queue'},
 {title:'Available agents',n:d.agents.filter((a:Row)=>a.status==='AVAILABLE').length,icon:Bot,color:'mint',page:'Agent fleet',sub:'Ready for assignment'},
 {title:'Pending approvals',n:d.approvals.length,icon:ClipboardCheck,color:'lilac',page:'Approvals',sub:'Awaiting a decision'}];
 const since=new Date(Date.now()-(days-1)*86400000).toISOString().slice(0,10);
 const recent=d.trend.filter((r:Row)=>r.day>=since);const passed=recent.reduce((s:number,r:Row)=>s+r.passed,0),gaps=recent.reduce((s:number,r:Row)=>s+r.gaps,0);
 return <><div className="metrics">{metrics.map(m=><button className="metric" key={m.title} onClick={()=>go(m.page as Page)}><span className={'metricIcon '+m.color}><m.icon size={18}/></span><span className="metricTitle">{m.title}</span><strong>{String(m.n).padStart(2,'0')}</strong><small>{m.sub}</small><ArrowUpRight className="metricArrow" size={14}/></button>)}</div>
 <div className="visualGrid"><section className="panel"><div className="panelHead"><div><div className="eyebrow">ASSESSMENT TELEMETRY</div><h2>Control outcomes</h2></div><select aria-label="Assessment time range" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></div><div className="legend"><span><i className="greenDot"/>{passed} passed</span><span><i className="goldDot"/>{gaps} gaps</span></div>{passed+gaps?<Chart rows={d.trend} days={days} theme={theme}/>:<Empty title="No observations in this period" body="Completed assessments supply the daily totals."/>}</section>
 <section className="panel"><div className="panelHead"><div><div className="eyebrow">REVIEW QUEUE</div><h2>Needs attention</h2></div><ClipboardCheck size={18} className="muted"/></div>
 {d.approvals.slice(0,2).map((r:Row)=><button key={r.id} className="queueItem" onClick={()=>detail('Approvals',r)}><span className="tile amber"><ClipboardCheck size={17}/></span><span><strong>{r.title}</strong><small>Scope approval required</small></span><ArrowUpRight size={15}/></button>)}
 {d.findings.filter((r:Row)=>r.state==='PENDING_REVIEW').slice(0,Math.max(1,3-d.approvals.length)).map((r:Row)=><button key={r.id} className="queueItem" onClick={()=>detail('Findings',r)}><span className="tile blue"><Flag size={17}/></span><span><strong>{r.title}</strong><small>{pretty(r.severity)} severity · Evidence review</small></span><ArrowUpRight size={15}/></button>)}
 {!d.approvals.length&&!d.findings.some((r:Row)=>r.state==='PENDING_REVIEW')&&<Empty title="Review queue clear" body="Approvals and unreviewed findings appear here."/>}</section></div>
 <section className="panel"><div className="panelHead"><div><div className="eyebrow">OPERATIONS</div><h2>Recent missions</h2></div><Action onClick={()=>go('Missions')}>View missions</Action></div>{d.missions.length?<div className="tablewrap"><table><thead><tr><th>Mission</th><th>Assigned agent</th><th>Asset</th><th>Status</th></tr></thead><tbody>{d.missions.slice(0,5).map((r:Row)=><tr key={r.id}><td><button className="recordLink" onClick={()=>detail('Missions',r)}>{r.title}</button><small className="mono">{short(r.id)}</small></td><td>{r.agent}</td><td>{r.asset}</td><td><Badge value={r.state}/></td></tr>)}</tbody></table></div>:<Empty title="No missions yet" body="Register an asset, authorize its snapshot and assign a review agent."/>}</section></>
}
