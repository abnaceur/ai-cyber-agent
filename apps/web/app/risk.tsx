'use client';
import {useQuery} from '@tanstack/react-query';
import {api,date,pretty,Row} from './client';
import {Badge} from './ui';

// F-070: the owner, review date and complete treatment history of one risk.
export function RiskHistory({risk}:{risk:Row}){
 const q=useQuery({queryKey:['risk-history',risk.id,risk.updated_at],queryFn:()=>api('risks/'+risk.id+'/history')});
 if(!q.data)return <p>{q.isError?'Risk history could not be loaded.':'Loading risk history…'}</p>;
 const r=q.data;
 return <><h3>Risk ownership</h3>
  <p>Owner {r.owner} · Score {r.score} <Badge value={r.status}/>{r.accept_until?' · Review by '+date(r.accept_until):''}</p>
  {r.status==='REVIEW_DUE'&&<p role="status">The acceptance review date has passed. Renew the acceptance with a justification or change the treatment.</p>}
  <h3>Treatment history</h3>
  {r.events.map((e:Row,n:number)=><p key={n}>{date(e.created_at)} · {pretty(e.treatment)} · Impact {e.impact} × likelihood {e.likelihood} = {e.score}{e.accept_until?' · Review by '+date(e.accept_until):''} · Owner {e.owner}{e.reason?' · '+e.reason:''} · {e.actor??'System'}</p>)}
 </>
}
