'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ExternalLink,RefreshCw} from 'lucide-react';
import {api,date,pretty,Row} from './client';
import {Badge,Modal} from './ui';

type Kind='codex'|'claude';
type Action='status'|'start'|'disconnect';
type State={state:string,version?:string,signInEnds?:string,userCode?:string,verificationUrl?:string,expiresAt?:string};

const messages:Record<string,string>={
 AUTHENTICATION_FAILED:'The last sign-in did not finish. Start a new sign-in to try again.',
 AUTHENTICATION_EXPIRED:'The device code expired. Request a new code to continue.',
 UNSUPPORTED_CREDENTIAL:'Sign out and use this organization’s own account. API keys are not supported.',
 DISCONNECTED:'The account is disconnected.'
};

function Account({kind,org,last,refresh,compact}:{kind:Kind,org:string,last?:Row,refresh:()=>void,compact:boolean}){
 const codex=kind==='codex';
 const title=codex?'Codex account':'Claude Code account';
 const [account,setAccount]=useState<State>();
 const [error,setError]=useState('');
 const [busy,setBusy]=useState<Action>();
 const [confirm,setConfirm]=useState(false);
 const sequence=useRef(0);
 const check=useCallback(async(action:Action)=>{
  const id=++sequence.current;
  setBusy(action);
  try{
   const result:State=await api(kind+'/'+action,{});
   if(id!==sequence.current)return;
   // Keep the short-lived code only in this panel and only while its challenge is pending.
   setAccount(prev=>result.state==='AUTHENTICATION_PENDING'&&action==='status'&&prev?.userCode&&
    prev.expiresAt===result.expiresAt?{...prev,...result}:result);
   setError('');
  }catch(e){
   if(id!==sequence.current)return;
   setError((e as Error).message);
   setAccount(undefined);
  }finally{if(id===sequence.current)setBusy(undefined)}
 },[kind]);
 useEffect(()=>{void check('status');return ()=>{sequence.current++}},[check]);
 const pending=account?.state==='AUTHENTICATION_PENDING';
 const ready=account?.state==='AUTHENTICATED';
 useEffect(()=>{
  if(!pending||busy)return;
  const timer=setTimeout(()=>void check('status'),4000);
  return ()=>clearTimeout(timer);
 },[pending,busy,check]);
 useEffect(()=>{
  if(!pending||!account?.expiresAt)return;
  const delay=Date.parse(account.expiresAt)-Date.now();
  const timer=setTimeout(()=>setAccount(a=>a?.state==='AUTHENTICATION_PENDING'?{state:'AUTHENTICATION_EXPIRED'}:a),Math.max(0,delay));
  return ()=>clearTimeout(timer);
 },[pending,account?.expiresAt]);
 return <section className="panel agentAccount" id={'settings/'+kind} tabIndex={-1}>
  <div className="accountHeading"><h2>{title}</h2>
   <span role="status">{account?<Badge value={account.state}/>:error?<Badge value="UNAVAILABLE"/>:'Checking…'}</span>
  </div>
  {!compact&&<p>{codex?'Use this organization’s ChatGPT account. Reviews count toward its plan.':'Use Claude Code in the server terminal. Complete sign-in there and keep the code private.'}</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  {!compact&&account&&messages[account.state]&&<p>{messages[account.state]}</p>}
  {!compact&&!codex&&account&&!ready&&<details><summary>Operator sign-in command</summary>
   <pre>make agent-login AGENT=claude ORG={org}</pre>
   <p>Run this in the project directory, then check authentication here.</p>
  </details>}
  {pending&&account.userCode&&<div className="deviceChallenge">
   <p>Enter this code only on the OpenAI verification page.</p>
   <code id="device-code">{account.userCode}</code>
   {account.expiresAt&&<p>Expires {date(account.expiresAt)} · Checking automatically</p>}
   <a href={account.verificationUrl} target="_blank" rel="noopener noreferrer">Open verification page <ExternalLink size={14}/></a>
  </div>}
  {account?.signInEnds&&<p>Sign-in ends · <time dateTime={account.signInEnds}>{new Date(account.signInEnds).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time></p>}
  <div className="actions">
   {compact?<a href={'#settings/'+kind}>Manage sign-in <ExternalLink size={14}/></a>:<>
    {codex&&account&&!ready&&!account.userCode&&account.state!=='UNSUPPORTED_CREDENTIAL'&&<button className="primary" disabled={!!busy} onClick={()=>check('start')}>{busy==='start'?'Starting…':pending?'Show device code':'Start device sign-in'}</button>}
    {ready&&<a href="#providers">Manage providers</a>}
    {(pending||ready||account?.state==='UNSUPPORTED_CREDENTIAL')&&<button disabled={!!busy} onClick={()=>setConfirm(true)}>{pending?'Cancel sign-in':codex?'Disconnect account':'Sign out'}</button>}
   </>}
   <button disabled={!!busy} onClick={()=>check('status')}><RefreshCw size={14} aria-hidden/>Check authentication</button>
  </div>
  <div className="accountMeta">{account?.version&&<span>CLI {account.version}</span>}
   <span>{last?'Last review · '+pretty(last.outcome)+' · '+date(last.created_at):'No recent reviews'}</span>
  </div>
  {confirm&&account&&<Modal title={pending?'Cancel Codex sign-in?':'Disconnect the '+title+'?'} close={()=>setConfirm(false)}
   description={'This signs out '+(codex?'Codex':'Claude Code')+' for everyone in this organization and stops its active reviews. An operator will need to sign in again.'}>
   <div className="actions">
    <button onClick={()=>setConfirm(false)}>{pending?'Continue sign-in':'Keep signed in'}</button>
    <button disabled={!!busy} onClick={async()=>{setConfirm(false);await check('disconnect');refresh()}}>{pending?'Cancel sign-in':'Confirm disconnect'}</button>
   </div>
  </Modal>}
 </section>
}

export function AgentAccounts({org,refresh,compact=false}:{org:string,refresh:()=>void,compact?:boolean}){
 const usage=useQuery({queryKey:['account-usage',org],queryFn:()=>api('providers/usage'),refetchInterval:30000});
 return <div className="settingsPair">
  {(['codex','claude'] as const).map(kind=><Account key={org+kind} kind={kind} org={org} compact={compact} refresh={refresh}
   last={usage.data?.find((r:Row)=>r.agent_kind===kind)}/>)}
  {usage.isError&&<p role="alert" className="error">Recent account usage is unavailable.</p>}
 </div>
}
