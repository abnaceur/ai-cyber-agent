'use client';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,Row} from './client';

const kinds:Record<string,string>={ollama:'Ollama',compatible:'OpenAI-compatible',vllm:'vLLM',codex:'Codex account',claude:'Claude Code account'};
const tokens=(v:string)=>Number(v).toLocaleString();

// F-083: per-provider usage over a window, computed from the recorded requests.
export function ProviderUsage(){
 const [days,setDays]=useState('30');
 const q=useQuery({queryKey:['usage',days],queryFn:()=>api('providers/usage/summary?days='+days)});
 return <section className="panel"><h2>Provider usage</h2>
  <label>Window<select value={days} onChange={e=>setDays(e.target.value)}>{[['1','24 hours'],['7','7 days'],['30','30 days'],['90','90 days']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
  {q.isError?<p className="error" role="alert">Usage could not be loaded.</p>:!q.data?<p>Loading usage…</p>:!q.data.providers.length?<p>No interpretation requests in this window.</p>:
  <div className="tablewrap" tabIndex={0} role="region" aria-label="Usage by provider table"><table><caption className="sr-only">Usage by provider for the last {q.data.days} days</caption>
   <thead><tr><th scope="col">Provider</th><th scope="col">Requests</th><th scope="col">Completed</th><th scope="col">Failed or cancelled</th><th scope="col">Refused</th><th scope="col">Input tokens</th><th scope="col">Output tokens</th><th scope="col">Estimated cost</th><th scope="col">Mean / p95 latency</th></tr></thead>
   <tbody>{q.data.providers.map((r:Row)=><tr key={r.provider_name+r.agent_kind}>
    <th scope="row">{r.provider_name}<br/><small>{kinds[r.agent_kind]??r.agent_kind} · {r.location}</small></th>
    <td>{r.requests}</td><td>{r.completed}</td><td>{r.failed+r.cancelled}</td><td>{r.refused}</td>
    <td>{tokens(r.input_tokens)}{r.unreported_tokens>0&&<small> ({r.unreported_tokens} unreported)</small>}</td><td>{tokens(r.output_tokens)}</td>
    <td>{r.cost_usd===null?'Not reported':'$'+Number(r.cost_usd).toFixed(4)}</td><td>{r.mean_ms} / {r.p95_ms} ms</td>
   </tr>)}</tbody></table></div>}
 </section>
}
