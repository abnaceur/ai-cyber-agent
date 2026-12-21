'use client';
import * as Dialog from '@radix-ui/react-dialog';
import {X,ScanLine,ShieldCheck,ChevronRight,ArrowUpRight} from 'lucide-react';
import {useEffect,useState,FormEvent,ReactNode} from 'react';
import {api,pretty} from './client';
export function Brand(){return <div className="brand"><span className="logo"><ShieldCheck size={24}/></span><div>AEGIS <strong>NODE</strong><small>Security operations</small></div></div>}
export function Badge({value}:{value:string}){return <span className={'badge b-'+value.toLowerCase()}><i/>{pretty(value)}</span>}
export function Empty({title,body}:{title:string,body?:string}){return <div className="empty"><ScanLine size={23}/><strong>{title}</strong>{body&&<span>{body}</span>}</div>}
export function Modal({title,description,close,children}:{title:string,description?:string,close:()=>void,children:ReactNode}){
 // Return focus to the control that opened the dialog, which Radix cannot know without a Dialog.Trigger.
 const [opener]=useState(()=>typeof document==='undefined'?null:document.activeElement as HTMLElement|null);
 useEffect(()=>()=>{if(opener?.isConnected)setTimeout(()=>opener.focus(),0)},[opener]);
 return <Dialog.Root open onOpenChange={open=>{if(!open)close()}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog" onCloseAutoFocus={e=>e.preventDefault()} aria-describedby={description?'dialog-description':undefined}><div className="panelHead"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon" aria-label="Close dialog"><X size={18}/></Dialog.Close></div>{description&&<Dialog.Description id="dialog-description">{description}</Dialog.Description>}{children}</Dialog.Content></Dialog.Portal></Dialog.Root>}
export function Action({children,onClick}:{children:ReactNode,onClick:()=>void}){return <button className="textButton" onClick={onClick}>{children}<ArrowUpRight size={14}/></button>}
export type Field={key:string,label:string,type?:string,options?:[string,string][],value?:string,help?:string,optional?:boolean};
export function Form({fields,submit,action='Save',onError}:{fields:Field[],submit:(v:Record<string,string>)=>Promise<void>,action?:string,onError?:(e:string)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function send(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await submit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>)}catch(e){const msg=(e as Error).message;setError(msg);onError?.(msg)}finally{setBusy(false)}}
 return <form onSubmit={send} className="form">{fields.map(f=><label key={f.key}>{f.label}{f.options?<select name={f.key} defaultValue={f.value} required>{!f.options.length&&<option value="">No eligible records</option>}{f.options.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>:f.type==='textarea'?<textarea name={f.key} rows={4} defaultValue={f.value} required={!f.optional}/>:<input name={f.key} type={f.type??'text'} autoComplete={f.type==='password'?'new-password':'off'} defaultValue={f.value} minLength={f.type==='password'?14:undefined} required={!f.optional}/>}{f.help&&<small>{f.help}</small>}</label>)}{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy||fields.some(f=>f.options?.length===0)} className="primary">{busy?'Working…':action}<ChevronRight size={16}/></button></form>
}
export function Auth({configured,done,oidc}:{configured:boolean,oidc:boolean,done:()=>void}){
 return <main className="entry"><div className="entryPanel"><Brand/><div className="entryHeading"><div className="eyebrow">OPERATOR ACCESS</div><h1>{configured?'Sign in to your workspace':'Initialize your workspace'}</h1><p>{configured?'Use your organization account to open the command center.':'Create the first organization and its platform administrator.'}</p></div><Form fields={[...(!configured?[{key:'token',label:'Installation token',help:'Available on the host with make setup-token.'},{key:'organization',label:'Organization name'}]:[]),{key:'email',label:'Email address',type:'email'},{key:'password',label:'Password',type:'password',help:configured?undefined:'Use at least 14 characters.'}]} submit={async v=>{await api(configured?'auth/login':'auth/setup',v);done()}} action={configured?'Sign in':'Create workspace'}/>{configured&&oidc&&<a className="button oidc" href="/api/v1/auth/oidc/start">Sign in with Keycloak</a>}</div></main>
}
