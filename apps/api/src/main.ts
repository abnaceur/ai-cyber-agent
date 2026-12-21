import 'reflect-metadata';
import {AccessGuard,Permit} from './authorization';
import {ArgumentsHost,Catch,Controller,ExceptionFilter,Get,HttpException,Module,Req} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {json,Request,Response,NextFunction} from 'express';
import {ZodError} from 'zod';
import {randomUUID} from 'node:crypto';
import {AuthController} from './auth';
import {correlation} from './audit-format';
import {AuditVerification} from './audit';
import {Operations,lists} from './operations';
import {AgentUsage,Claude,Codex} from './codex';
import {Ownership} from './ownership';
import {Remediation} from './remediation';
import {Risks} from './risk';
import {Integrations} from './integrations';
import {KnowledgeBase} from './intelligence-kb';
import {Custody} from './custody';
import {Findings} from './findings';
import {Compliance} from './compliance';
import {SecurityOperations} from './soc';
import {Laboratory} from './laboratory';
import {Collaboration} from './collaboration';
import {Plans} from './plans';
import {Billing} from './billing';
import {CommandCenter} from './command';
import {Oidc} from './oidc';
import {Intelligence} from './intelligence';
import {Defense} from './defense';
import {startCache} from './cache';
import {Memory} from './memory';
import {EmergencyControls} from './emergency';
import {Planning} from './planning';
import {Workers} from './workers';
import {Providers} from './providers';
import {Reports} from './reports';
import {runQueue} from './execution';
import {countRequests,Health,monitorHealth} from './health';
import {renewPeriodically} from './secrets';
import {db,who,authTx,permits} from './store';

@Catch()
class Errors implements ExceptionFilter{
 catch(error:any,host:ArgumentsHost){
  const res=host.switchToHttp().getResponse<Response>();
  const status=error instanceof HttpException?error.getStatus():error instanceof ZodError?400:error.code==='23505'?409:error.code==='23514'?400:500;
  if(status===500)console.error('Request failed',res.getHeader('x-request-id'),error.constructor.name,error.code??'');
  res.status(status).json({message:error instanceof HttpException?error.message:error instanceof ZodError?'Invalid request fields':status===409?'Record already exists':status===400?'Request violates a data rule':'Service request failed',correlation_id:res.getHeader('x-request-id')})
 }
}
@Controller()
class Collections{}
for(const [key,sql] of Object.entries(lists)){
 const permission=key==='audit-logs'?'auditlog.read':key==='providers'?'provider.manage':'workspace.read';
 const read=async function(req:Request){return authTx(req,permission,async c=>(await c.query(sql+' LIMIT 500')).rows)};
 Object.defineProperty(Collections.prototype,key,{value:read});Req()(Collections.prototype,key,0);
 Permit(permission)(Collections.prototype,key,Object.getOwnPropertyDescriptor(Collections.prototype,key)!);
 Get(key)(Collections.prototype,key,Object.getOwnPropertyDescriptor(Collections.prototype,key)!);
}
@Module({controllers:[AuthController,Health,EmergencyControls,Planning,Memory,Defense,Intelligence,Oidc,Codex,Claude,AgentUsage,Ownership,Remediation,Risks,Integrations,KnowledgeBase,Custody,Findings,Compliance,SecurityOperations,Laboratory,Collaboration,Plans,Billing,CommandCenter,Workers,Providers,Reports,AuditVerification,Operations,Collections]})class App{}
async function main(){
 for(const name of ['DATABASE_URL','BOOTSTRAP_TOKEN','AUDIT_KEY','RUNTIME_TOKEN','PUBLIC_ORIGIN','RUNTIME_URL','POLICY_URL'])if(!process.env[name])throw Error('Missing setting '+name);
 const app=await NestFactory.create(App,{bodyParser:false,logger:['warn','error']});app.setGlobalPrefix('api/v1');app.useGlobalFilters(new Errors());app.useGlobalGuards(new AccessGuard());
 app.use((req:Request,res:Response,next:NextFunction)=>{
  const requestId=randomUUID();res.setHeader('x-request-id',requestId);res.setHeader('cache-control','no-store');res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!/^Bearer aegis_(pat|tel)_/.test(req.headers.authorization??'')&&(req.headers['x-aegis-request']!=='1'||(req.headers.origin&&req.headers.origin!==process.env.PUBLIC_ORIGIN)))return res.status(403).json({message:'Request origin denied'});
  correlation.run(requestId,next)
 });
 await startCache();app.use(countRequests);app.use('/api/v1/knowledge/ingest',json({limit:'6mb'}));app.use('/api/v1/telemetry/events',json({limit:'1mb'}));app.use(json({limit:'32kb'}));await app.listen(4000,'0.0.0.0');
 const stop=new AbortController();void runQueue(stop.signal);void monitorHealth(stop.signal);
 if(process.env.VAULT_RENEWAL!=='off')void renewPeriodically(stop.signal);
 process.once('SIGTERM',async()=>{stop.abort();await app.close();await db.end()});
}
void main();
