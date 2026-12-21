import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {instruction,output,run,schema,scratch,serve,usage} from '../agent-connector/runtime.mjs';

const version='2.1.341';
const bin=process.env.CLAUDE_BIN??'/srv/node_modules/.bin/claude';
const root=process.env.AGENT_HOME??'/var/lib/aegis-agents';
const clean={PATH:process.env.PATH,DISABLE_AUTOUPDATER:'1',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'};
const reported=execFileSync(bin,['--version'],{encoding:'utf8',env:{...clean,HOME:'/tmp'},stdio:['ignore','pipe','ignore']}).trim();
if(!reported.startsWith(version+' '))throw Error('Unsupported Claude Code version');

// Only the unmodified CLI manages its account. No vendor credential variable is inherited.
function invoke(org,args,options){
 const dir=join(root,org);
 mkdirSync(dir,{recursive:true,mode:0o700});
 return run(bin,args,{env:{...clean,HOME:dir,CLAUDE_CONFIG_DIR:dir},cwd:dir,...options});
}
async function status(org,signal){
 const {out,code}=await invoke(org,['auth','status'],{signal});
 const s=JSON.parse(out);
 if(s.loggedIn===false&&s.authMethod==='none'&&(code===0||code===1))return {state:'AUTHENTICATION_REQUIRED',version,signInEnds:null};
 if(code!==0||s.loggedIn!==true)throw Error('Unknown account status');
 if(s.authMethod!=='claude.ai'||s.apiProvider!=='firstParty')return {state:'UNSUPPORTED_CREDENTIAL',version,signInEnds:null};
 const end=s.loginExpiresAt;
 const expires=typeof end==='number'?new Date(end<1e12?end*1000:end):new Date(typeof end==='string'?end:NaN);
 const signInEnds=Number.isFinite(expires.getTime())?expires.toISOString():null;
 return {state:signInEnds&&expires.getTime()<=Date.now()?'AUTHENTICATION_EXPIRED':'AUTHENTICATED',version,signInEnds};
}
async function account(org,action,signal){
 if(action==='status')return status(org,signal);
 const logout=await invoke(org,['auth','logout'],{timeout:12000});
 if(logout.code!==0||(await status(org)).state!=='AUTHENTICATION_REQUIRED')throw Error('Disconnect not confirmed');
 return {state:'DISCONNECTED',version};
}
async function review(org,{prompt,model},signal){
 return scratch(async cwd=>{
  const started=Date.now();
  const {code,out}=await invoke(org,['-p',prompt,'--restricted','--tools','','--strict-mcp-config','--disable-slash-commands','--no-chrome',
   '--no-session-persistence','--max-turns','2','--model',model,'--system-prompt',instruction,
   '--output-format','json','--json-schema',JSON.stringify(schema)],{timeout:90000,signal,cwd});
  const result=JSON.parse(out);
  if(code!==0||result.is_error!==false||result.type!=='result')throw Error('Review failed');
  return {state:'COMPLETED',output:output(result.structured_output??JSON.parse(result.result)),
   usage:usage(result.usage,result.total_cost_usd,started)};
 });
}
serve({port:8096,models:['sonnet','opus','haiku'],account,review});
