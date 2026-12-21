import {interruptProviders} from './review-cancellation';
import {AsyncLocalStorage} from 'node:async_hooks';
import {Permit} from './authorization';
import {credential} from './secrets';
import {Body,Controller,Delete,Get,Param,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {audit,authTx,check,label,one,uuid} from './store';
type Message={role:'system'|'user',content:string};

export type Endpoint={kind:'ollama'|'compatible'|'vllm'|'codex'|'claude',url:string,key?:string,location:'local'|'cloud'};
// OpenAI and Anthropic are reached only through their official agent CLIs, signed in per organization with the
// organization's own account (F-015, F-016). No vendor API key path exists. Agent accounts are always cloud.
export const agentKinds=['codex','claude'] as const;
export const isAgent=(ep?:Endpoint)=>!!ep&&(agentKinds as readonly string[]).includes(ep.kind);
// Only the bundled Ollama service and endpoints an operator explicitly declares local count as local.
// Anything undeclared is treated as cloud. vLLM is a self-hosted server without accounts (F-014).
const endpointConfig=z.record(z.string().regex(/^[a-z0-9-]{1,40}$/).refine(k=>!['codex-account','claude-account','local-ollama'].includes(k),'Reserved endpoint name'),
 z.object({kind:z.enum(['ollama','compatible','vllm']),url:z.url(),
 key:z.string().regex(/^AEGIS_PROVIDER_[A-Z0-9_]+$/).optional(),location:z.enum(['local','cloud']).default('cloud')}).strict()
 .refine(e=>!(e.kind==='vllm'&&e.key),'vLLM endpoints are credential-free'));
export function endpoints():Record<string,Endpoint>{
 const config=endpointConfig.parse(JSON.parse(process.env.PROVIDER_ENDPOINTS??'{}'));
 return {...config,'local-ollama':{kind:'ollama',url:process.env.LOCAL_MODEL_URL!,location:'local'},
  'codex-account':{kind:'codex',url:'http://codex-connector:8095',location:'cloud'},
  'claude-account':{kind:'claude',url:'http://claude-connector:8096',location:'cloud'}}
}
const agentModels:Record<string,string[]>={codex:['default'],claude:['sonnet','opus','haiku']};
async function connector(ep:Endpoint,org:string,action:'start'|'status'|'disconnect'|'review',body?:object,signal?:AbortSignal){
 const timeout=AbortSignal.timeout(action==='review'?100000:28000);
 const r=await fetch(ep.url+'/'+org+'/'+action,{method:'POST',headers:{authorization:'Bearer '+process.env.CONNECTOR_TOKEN,'content-type':'application/json'},
  body:body?JSON.stringify(body):undefined,redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(action==='review'&&r.status===409)throw new AgentCancelled();
 check(r.ok,'Agent connector could not complete the request');return await r.json() as any
}
type AccountKind=typeof agentKinds[number];
const authStates=z.enum(['AUTHENTICATION_REQUIRED','AUTHENTICATION_PENDING','AUTHENTICATION_FAILED','AUTHENTICATION_EXPIRED','UNSUPPORTED_CREDENTIAL','AUTHENTICATED','DISCONNECTED']);
const accountShape=z.object({state:authStates,version:z.string().regex(/^\d+\.\d+\.\d+$/),
 signInEnds:z.iso.datetime().nullable().optional(),expiresAt:z.iso.datetime().optional(),completedDeviceSignIn:z.literal(true).optional()}).strict();
export async function agentStatus(kind:AccountKind,org:string,signal?:AbortSignal){
 return accountShape.parse(await connector(endpoints()[kind+'-account'],org,'status',undefined,signal))
}
export async function agentStart(org:string){
 const r=await connector(endpoints()['codex-account'],org,'start');
 if(r.state!=='AUTHENTICATION_PENDING')return accountShape.parse(r);
 return accountShape.extend({state:z.literal('AUTHENTICATION_PENDING'),expiresAt:z.iso.datetime(),
  verificationUrl:z.string().regex(/^https:\/\/(auth\.openai\.com|openai\.com|chatgpt\.com)\/[a-zA-Z0-9/_-]{1,100}$/),
  userCode:z.string().regex(/^[A-Z0-9-]{4,32}$/i)}).parse(r)
}
export async function agentDisconnect(kind:AccountKind,org:string){
 return accountShape.extend({state:z.literal('DISCONNECTED')}).parse(await connector(endpoints()[kind+'-account'],org,'disconnect'))
}
const usageShape=z.object({input_tokens:z.number().int().nonnegative().nullable(),output_tokens:z.number().int().nonnegative().nullable(),
 cost_usd:z.number().nonnegative().nullable(),duration_ms:z.number().int().nonnegative()}).strict();
export type Usage=z.infer<typeof usageShape>;
export class AgentCancelled extends Error{}
export class AgentRefused extends Error{constructor(readonly state:string){super('Agent account is not signed in')}}
/** One interpretation through an organization's signed-in agent account. Returns the schema output and usage. */
export async function agentReview(ep:Endpoint,org:string,model:string,outcomes:{control:string,result:string}[],signal?:AbortSignal){
 const r=await connector(ep,org,'review',{model,outcomes},signal);
 if(r.refused)throw new AgentRefused(z.string().max(40).parse(r.state));
 const v=z.object({state:z.literal('COMPLETED'),output:z.unknown(),usage:usageShape}).strict().parse(r);
 return {content:JSON.stringify(v.output),usage:v.usage}
}
export const endpointLocation=(key:string)=>endpoints()[key]?.location??'cloud';
async function request(ep:Endpoint,path:string,body?:any,secret?:string,signal?:AbortSignal){
 const headers:Record<string,string>={'content-type':'application/json'};
 if(ep.key||secret){const key=secret??(ep.key&&process.env[ep.key]);check(key,'Credential unavailable');headers.authorization='Bearer '+key}
 const r=await fetch(ep.url.replace(/\/$/,'')+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});
 check(r.ok,'Provider could not complete the request');return await r.json() as any
}

// Token counts the endpoint's own protocol reported for the most recent completion in this async context.
const tokens=new AsyncLocalStorage<{input:number|null,output:number|null}>();
const count=(v:unknown)=>Number.isInteger(v)&&(v as number)>=0?v as number:null;
function lastUsage(input:unknown,output:unknown){const s=tokens.getStore();if(s){s.input=count(input);s.output=count(output)}}
/** One structured completion through the endpoint's native protocol. Returns the raw JSON text. */
export async function structured(ep:Endpoint,model:string,messages:Message[],schema:object,secret?:string,signal?:AbortSignal,maxTokens=48){
 check(!isAgent(ep),'Agent accounts are reached through agentReview');
 if(ep.kind==='ollama'){const r=await request(ep,'/api/chat',{model,messages,format:schema,stream:false,options:{temperature:0,num_ctx:1024,num_predict:maxTokens,num_thread:2}},secret,signal);lastUsage(r.prompt_eval_count,r.eval_count);return String(r.message.content)}
 const r=await request(ep,'/v1/chat/completions',{model,messages,temperature:0,max_tokens:maxTokens*4,response_format:{type:'json_schema',json_schema:{name:'result',strict:true,schema}}},secret,signal);
 lastUsage(r.usage?.prompt_tokens,r.usage?.completion_tokens);return String(r.choices[0].message.content)
}
export async function probe(ep:Endpoint,model:string,secret?:string){
 const schema={type:'object',properties:{status:{type:'string',enum:['ready']}},required:['status'],additionalProperties:false};
 const content=await structured(ep,model,[{role:'user',content:'Return a JSON object with one field, status, equal to the string ready.'}],schema,secret,undefined,32);
 return z.object({status:z.literal('ready')}).strict().parse(JSON.parse(content))
}
@Controller()
export class Providers{
 @Permit('provider.manage') @Get('providers/endpoints') async list(@Req() req:Request){return authTx(req,'provider.manage',async()=>Object.entries(endpoints()).map(([id,e])=>({id,kind:e.kind,location:e.location})))}
 @Permit('provider.manage') @Get('providers/endpoints/:key/models') async discover(@Req() req:Request,@Param('key') key:string){return authTx(req,'provider.manage',async()=>{
  const ep=endpoints()[key];check(ep,'Endpoint not approved');
  if(isAgent(ep))return agentModels[ep.kind];
  const r=await request(ep,ep.kind==='ollama'?'/api/tags':'/v1/models');
  return z.array(z.string().max(200)).max(5000).parse(ep.kind==='ollama'?r.models.map((m:any)=>m.name):r.data.map((m:any)=>m.id))
 })}
 @Permit('provider.manage') @Post('providers') async add(@Req() req:Request,@Body() body:unknown){
  const v=z.object({name:label,endpoint:label,model:label}).strict().parse(body);
  return authTx(req,'provider.manage',async(c,i)=>{const ep=endpoints()[v.endpoint];check(Object.hasOwn(endpoints(),v.endpoint)&&ep,'Endpoint not approved');check(!isAgent(ep)||agentModels[ep.kind].includes(v.model),'Unsupported account model');const p=await one(c,'INSERT INTO provider(org,name,kind,endpoint_key,model) VALUES($1,$2,$3,$4,$5) RETURNING *',[i.org,v.name,ep.kind,v.endpoint,v.model]);
   await audit(c,i.org,i.actor,'provider.registered',p.id);return p})
 }
 @Permit('provider.manage') @Post('providers/:id/health') async test(@Req() req:Request,@Param('id') id:string){
  const p=await authTx(req,'provider.manage',c=>one(c,'SELECT * FROM provider WHERE id=$1 AND enabled',[uuid.parse(id)]));const start=Date.now();
  // An agent account is tested by its sign-in state alone; no evidence or prompt leaves the platform.
  let ok=false;try{if(isAgent(endpoints()[p.endpoint_key]))ok=(await agentStatus(endpoints()[p.endpoint_key].kind as 'codex'|'claude',p.org)).state==='AUTHENTICATED';else{await probe(endpoints()[p.endpoint_key],p.model,p.credential_ref?await credential(p.org,p.id,'GET'):undefined);ok=true}}catch{}
  return authTx(req,'provider.manage',async(c,i)=>{const r=await one(c,'UPDATE provider SET status=$2,latency_ms=$3,tested_at=now() WHERE id=$1 AND enabled AND review_generation=$4 RETURNING *',[id,ok?'READY':'DEGRADED',Date.now()-start,p.review_generation]);await audit(c,i.org,i.actor,'provider.health.'+r.status.toLowerCase(),id);return r})
 }
 @Permit('provider.manage') @Post('providers/:id/enabled') async enable(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const {enabled}=z.object({enabled:z.boolean()}).strict().parse(body);return authTx(req,'provider.manage',async(c,i)=>{const r=await one(c,"UPDATE provider SET enabled=$2,review_generation=review_generation+1,status=CASE WHEN $2 THEN 'UNTESTED' ELSE 'DISABLED' END WHERE id=$1 RETURNING *",[uuid.parse(id),enabled]);await audit(c,i.org,i.actor,'provider.configured',id);interruptProviders(i.org,[r.id]);return r})
 }
 @Permit('provider.manage') @Post('providers/:id/credential') async rotate(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const {value}=z.object({value:z.string().min(8).max(4096)}).strict().parse(body);
  return authTx(req,'provider.manage',async(c,i)=>{const ep=endpoints()[(await one(c,'SELECT endpoint_key FROM provider WHERE id=$1',[uuid.parse(id)])).endpoint_key];
   check(!isAgent(ep),'Agent accounts use their own sign-in, not stored credentials');check(ep?.kind!=='vllm','vLLM endpoints are credential-free');
   await credential(i.org,id,'POST',value);await c.query("UPDATE provider SET credential_ref=$2,review_generation=review_generation+1,status='UNTESTED' WHERE id=$1",[id,'providers/'+i.org+'/'+id]);
   await audit(c,i.org,i.actor,'provider.credential.rotated',id);interruptProviders(i.org,[id.toLowerCase()]);return {stored:true}
  })
 }
 @Permit('provider.manage') @Delete('providers/:id') async remove(@Req() req:Request,@Param('id') id:string){return authTx(req,'provider.manage',async(c,i)=>{const p=await one(c,'SELECT * FROM provider WHERE id=$1',[uuid.parse(id)]);check(!(await c.query('SELECT id FROM agent WHERE provider_id=$1 LIMIT 1',[id])).rowCount,'Unassign this provider before removal');if(p.credential_ref)await credential(i.org,id,'DELETE');await c.query('DELETE FROM provider WHERE id=$1',[id]);await audit(c,i.org,i.actor,'provider.removed',id);interruptProviders(i.org,[p.id]);return {ok:true}})}
}

// Sends only a bounded list of control outcomes. Policy permits a local endpoint for any classification, and an
// organization's signed-in agent account only for cloud-permitted reviewers and non-restricted evidence.
export async function summarizeControls(endpointKey:string,model:string,rows:{rule:string,passed:boolean}[],signal?:AbortSignal,secret?:string,org?:string):Promise<{next_step:'review_gaps'|'review_passes',usage?:Usage}>{
 const ep=endpoints()[endpointKey];if(!ep||(ep.location!=='local'&&!isAgent(ep)))throw Error('Review endpoint is not permitted');
 const outcomes=rows.map(r=>({control:r.rule,result:r.passed?'pass':'gap'}));
 const schema={type:'object',properties:{next_step:{type:'string',enum:['review_gaps','review_passes']}},required:['next_step'],additionalProperties:false};
 const messages:Message[]=[{role:'system',content:'Select review_gaps if a control has a gap, otherwise select review_passes. Return only the requested JSON.'},{role:'user',content:JSON.stringify(outcomes)}];
 const parse=(content:string)=>z.object({next_step:z.enum(['review_gaps','review_passes'])}).strict().parse(JSON.parse(content));
 if(isAgent(ep)){check(org,'Organization required');const r=await agentReview(ep,org,model,outcomes,signal);return {...parse(r.content),usage:r.usage}}
 const started=Date.now();const store={input:null as number|null,output:null as number|null};
 const content=await tokens.run(store,()=>structured(ep,model,messages,schema,secret,signal));
 return {...parse(content),usage:{input_tokens:store.input,output_tokens:store.output,cost_usd:null,duration_ms:Date.now()-started}};
}
