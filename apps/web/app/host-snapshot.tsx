'use client';

const scopes={
 'linux-system':{
  name:'Linux system',
  capture:'python3 scripts/host-snapshot.py system',
  description:'Address randomization, kernel log access and file link protections on this host.',
  fields:{
   fullAddressRandomization:'Full address randomization',
   restrictedKernelLog:'Kernel log access restricted',
   protectedHardlinks:'Hard link protection',
   protectedSymlinks:'Symbolic link protection',
  },
 },
 'linux-network':{
  name:'Linux network',
  capture:'python3 scripts/host-snapshot.py network',
  description:'IPv4 settings and interface defaults on this host. Individual interfaces, firewall rules and other devices are outside this snapshot.',
  fields:{
   ignoreBroadcastEcho:'Ignore broadcast echo requests',
   synCookiesOnOverflowOnly:'TCP SYN cookies on overflow only',
   defaultAcceptRedirects:'Accept redirects by default',
   defaultAcceptSourceRoute:'Accept source routes by default',
  },
 },
};

export function hostScope(kind:string){
 return Object.hasOwn(scopes,kind)?scopes[kind as keyof typeof scopes]:undefined;
}

export function HostSnapshot({kind,body}:{kind:string,body?:string}){
 const scope=hostScope(kind);
 if(!scope)return null;
 if(body===undefined)return <section>
  <p>{scope.description}</p>
  <p>Run this command in the project folder on the target Linux machine and paste its JSON output below.</p>
  <pre>{scope.capture}</pre>
 </section>;
 if(!body)return <p>The source snapshot is unavailable.</p>;
 let flags:Record<string,unknown>;
 try{flags=JSON.parse(body)}catch{return <p role="alert">Could not read this snapshot.</p>}
 return <section>
  <h3>{scope.name} snapshot</h3>
  <p>{scope.description}</p>
  <dl>{Object.entries(scope.fields).map(([key,label])=><div key={key}><dt>{label}</dt>
   <dd>{flags?.[key]===true?'Yes':flags?.[key]===false?'No':'Unknown'}</dd></div>)}</dl>
  <details><summary>Recorded JSON</summary><pre>{body}</pre></details>
 </section>
}
