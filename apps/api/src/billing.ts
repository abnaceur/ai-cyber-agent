import {Permit} from './authorization';
import {Body,Controller,Get,HttpException,Param,Post,Query,Req} from '@nestjs/common';
import type {Request} from 'express';
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {audit,authTx,check,hash,one,Tx,uuid} from './store';

// ---------- F-091 service plans ----------
const quota=z.int().positive().nullable();
const planSchema=z.object({id:z.string().regex(/^[a-z-]+$/),name:z.string(),description:z.string(),monthly_cents:z.int().min(0),overage_mission_cents:z.int().min(0),included_missions:z.int().min(0).optional(),
 quotas:z.object({assets:quota,missions_per_month:quota,agents:quota,telemetry_sources:quota,retention_days_max:quota}).strict()}).strict();
const catalog=z.object({version:z.string(),currency:z.string().length(3),plans:z.array(planSchema).min(1)}).strict().parse(JSON.parse(readFileSync('apps/api/catalog/plans.json','utf8')));
export type Plan=z.infer<typeof planSchema>;
export const planById=(id:string)=>catalog.plans.find(p=>p.id===id)??catalog.plans[0];
type Kind='assets'|'missions_per_month'|'agents'|'telemetry_sources';
const counters:Record<Kind,string>={assets:'SELECT count(*)::int n FROM asset',agents:"SELECT count(*)::int n FROM agent WHERE lifecycle<>'RETIRED'",
 telemetry_sources:'SELECT count(*)::int n FROM telemetry_source WHERE revoked_at IS NULL',
 missions_per_month:"SELECT count(*)::int n FROM mission WHERE created_at>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'"};
const labels:Record<Kind,string>={assets:'assets',agents:'active agents',telemetry_sources:'telemetry sources',missions_per_month:'missions this month'};
async function usage(c:Tx){const out:Record<string,number>={};for(const k of Object.keys(counters) as Kind[])out[k]=(await one(c,counters[k])).n;return out}
/**
 * Rejects work beyond the organization's plan. A per-organization transaction lock serializes concurrent requests,
 * so a quota of N admits exactly N records no matter how requests interleave.
 */
export async function enforceQuota(c:Tx,org:string,kind:Kind,adding=1){
 await c.query("SELECT pg_advisory_xact_lock(hashtext('aegis.quota:'||$1::text))",[org]);
 const plan=planById((await one(c,'SELECT plan_id FROM organization WHERE id=$1',[org])).plan_id),limit=plan.quotas[kind];
 if(limit===null)return;
 const n=(await one(c,counters[kind])).n;
 if(n+adding>limit)throw new HttpException(`Plan limit reached: the ${plan.name} plan allows ${limit} ${labels[kind]}`,409);
}
export async function enforceRetention(c:Tx,org:string,days:number|null){
 const plan=planById((await one(c,'SELECT plan_id FROM organization WHERE id=$1',[org])).plan_id),max=plan.quotas.retention_days_max;
 if(max!==null&&(days===null||days>max))throw new HttpException(`Plan limit reached: the ${plan.name} plan keeps evidence for at most ${max} days`,409);
}

// ---------- F-092 billing ----------
const period=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const bounds=(p:string)=>{const [y,m]=p.split('-').map(Number);return {start:new Date(Date.UTC(y,m-1,1)),end:new Date(Date.UTC(y,m,1))}};
/** Priced usage for a closed period. Inputs are records with immutable creation times, so a rerun computes the same invoice. */
async function price(c:Tx,plan:Plan,p:string){
 const {start,end}=bounds(p);
 const missions=(await one(c,'SELECT count(*)::int n FROM mission WHERE created_at>=$1 AND created_at<$2',[start,end])).n;
 const evidence=(await one(c,'SELECT count(*)::int n FROM evidence WHERE created_at>=$1 AND created_at<$2',[start,end])).n;
 const lines=[{code:'plan',description:plan.name+' plan, '+p,quantity:1,unit_cents:plan.monthly_cents,amount_cents:plan.monthly_cents}];
 const over=Math.max(0,missions-(plan.included_missions??missions));
 if(over&&plan.overage_mission_cents)lines.push({code:'mission-overage',description:'Missions above the '+plan.included_missions+' included',quantity:over,unit_cents:plan.overage_mission_cents,amount_cents:over*plan.overage_mission_cents});
 return {lines,usage:{missions,evidence},total:lines.reduce((s,l)=>s+l.amount_cents,0)};
}

@Controller()
export class Billing {
 @Permit('workspace.read') @Get('plans') async plans(@Req() req:Request){
  return authTx(req,'workspace.read',async(c,i)=>{const o=await one(c,'SELECT plan_id,plan_changed_at,evidence_retention_days FROM organization WHERE id=$1',[i.org]);
   return {catalog_version:catalog.version,currency:catalog.currency,current:planById(o.plan_id),changed_at:o.plan_changed_at,usage:await usage(c),retention_days:o.evidence_retention_days,plans:catalog.plans}})
 }
 /** Installation operators assign plans. A downgrade below current usage is allowed but blocks new work until usage fits. */
 @Permit('organization.create') @Post('organizations/:id/plan') async assign(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
  const v=z.object({plan_id:z.string()}).strict().parse(body);check(catalog.plans.some(p=>p.id===v.plan_id),'Unknown plan');
  return authTx(req,'organization.create',async(c,i)=>{const o=await one(c,'UPDATE organization SET plan_id=$2,plan_changed_at=now() WHERE id=$1 RETURNING id,plan_id',[uuid.parse(id),v.plan_id]);
   await audit(c,i.org,i.actor,'organization.plan_changed',id);return o})
 }
 @Permit('member.manage') @Get('billing/invoices') async invoices(@Req() req:Request){
  return authTx(req,'member.manage',async c=>(await c.query('SELECT id,period,plan_id,currency,total_cents,usage,sha256,created_at FROM invoice ORDER BY period DESC')).rows)
 }
 @Permit('member.manage') @Get('billing/invoices/:id') async invoice(@Req() req:Request,@Param('id') id:string,@Query('format') format?:string){
  return authTx(req,'member.manage',async c=>{const r=await one(c,'SELECT i.*,o.name organization FROM invoice i JOIN organization o ON o.id=i.org WHERE i.id=$1',[uuid.parse(id)]);
   if(format!=='csv')return r;
   const q=(s:unknown)=>{const t=String(s);return /^[=+\-@\t\r]/.test(t)||/[",\n]/.test(t)?'"'+(/^[=+\-@\t\r]/.test(t)?"'":'')+t.replace(/"/g,'""')+'"':t};
   return {filename:'invoice-'+r.period+'.csv',body:['code,description,quantity,unit_cents,amount_cents',...r.lines.map((l:Record<string,unknown>)=>[l.code,l.description,l.quantity,l.unit_cents,l.amount_cents].map(q).join(',')),'total,,,,'+r.total_cents].join('\n')+'\n'};
  })
 }
 /** Generates the invoice for a closed period once. Repeated or concurrent runs return the same invoice. */
 @Permit('member.manage') @Post('billing/invoices') async run(@Req() req:Request,@Body() body:unknown){
  const v=z.object({period}).strict().parse(body);
  check(bounds(v.period).end.getTime()<=Date.now(),'Only closed billing periods can be invoiced');
  return authTx(req,'member.manage',async(c,i)=>{
   const existing=(await c.query('SELECT * FROM invoice WHERE period=$1',[v.period])).rows[0];if(existing)return {...existing,created:false};
   const plan=planById((await one(c,'SELECT plan_id FROM organization WHERE id=$1',[i.org])).plan_id);const p=await price(c,plan,v.period);
   const digest=hash(JSON.stringify([i.org,v.period,plan.id,catalog.version,catalog.currency,p.lines,p.total]));
   const r=(await c.query(`INSERT INTO invoice(org,period,plan_id,plan_version,currency,lines,total_cents,usage,sha256,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT(org,period) DO NOTHING RETURNING *`,[i.org,v.period,plan.id,catalog.version,catalog.currency,JSON.stringify(p.lines),p.total,p.usage,digest,i.actor])).rows[0];
   if(!r)return {...(await one(c,'SELECT * FROM invoice WHERE period=$1',[v.period])),created:false};
   await audit(c,i.org,i.actor,'billing.invoice_created',r.id);return {...r,created:true};
  })
 }
}
