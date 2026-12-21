import {Permit,Public,Session} from './authorization';
import {rateLimit} from './cache';
import {Body,Controller,Get,Post,Req,Res,UnauthorizedException,HttpException} from '@nestjs/common';
import type {Request,Response} from 'express';
import {z} from 'zod';
import {audit,authTx,bindOrg,check,cookie,db,equal,hash,issueSession,label,one,passwordHash,roles,sessionToken,transaction,Tx,who} from './store';

const emailField=z.email().max(254).transform(v=>v.toLowerCase());
const credentials=z.object({email:emailField,password:z.string().min(14).max(256)});
const createOrg=z.object({organization:label});
// Identity recovery stays inside the administrator's organization: an account that belongs to another
// organization, a platform administrator or a federated identity cannot be reset from here.
async function member(c:Tx,org:string,email:string){
 const a=await one(c,`SELECT a.id,a.email,m.role,(SELECT count(*) FROM membership x WHERE x.actor=a.id AND x.org<>$1)::int other,
  EXISTS(SELECT 1 FROM federated_identity f WHERE f.actor=a.id) federated FROM account a JOIN membership m ON m.actor=a.id AND m.org=$1 WHERE a.email=$2`,[org,email]);
 return a;
 }
@Controller()
export class AuthController {
 @Public() @Get('auth/status') async status(@Req() req:Request){
  const configured=(await db.query('SELECT EXISTS(SELECT 1 FROM account) configured')).rows[0].configured;
  try{return {configured,oidc:process.env.OIDC_ENABLED==='true',user:await who(req)}}catch(e){if(e instanceof UnauthorizedException)return {configured,oidc:process.env.OIDC_ENABLED==='true',user:null};throw e}
 }
 @Public() @Post('auth/setup') async setup(@Body() body:unknown,@Req() req:Request,@Res({passthrough:true}) res:Response){
  await rateLimit('setup',20);const v=credentials.extend({token:z.string().max(200),organization:label}).strict().parse(body);
  if(!equal(v.token,process.env.BOOTSTRAP_TOKEN!))throw new UnauthorizedException('Setup token invalid');
  const token=await transaction(async c=>{
   await c.query('SELECT id FROM installation FOR UPDATE');
   check(!(await c.query('SELECT 1 FROM account LIMIT 1')).rowCount,'Installation already configured');
   const org=await one(c,'INSERT INTO organization(name) VALUES($1) RETURNING id',[v.organization]);
   await bindOrg(c,org.id);
   const a=await one(c,'INSERT INTO account(email,password_hash) VALUES($1,$2) RETURNING id',[v.email,await passwordHash(v.password)]);
   await c.query("INSERT INTO membership VALUES($1,$2,'SUPER_ADMIN')",[org.id,a.id]);
   await audit(c,org.id,a.id,'organization.initialized',org.id);return issueSession(c,a.id,org.id);
  });res.setHeader('Set-Cookie',cookie(token));return {ok:true}
 }
 @Public() @Post('auth/login') async login(@Body() body:unknown,@Res({passthrough:true}) res:Response){
  const v=credentials.strict().parse(body);await rateLimit('login:'+hash(v.email),20);await rateLimit('global',120);
  const token=await transaction(async c=>{
   const a=(await c.query("SELECT a.*,m.org FROM account a JOIN membership m ON m.actor=a.id WHERE a.email=$1 AND NOT EXISTS(SELECT 1 FROM federated_identity f WHERE f.actor=a.id) ORDER BY (m.role='SUPER_ADMIN') DESC,m.org LIMIT 1",[v.email])).rows[0];
   const derived=await passwordHash(v.password,a?.password_hash.split('.')[0]??'00000000000000000000000000000000');
   if(!a||!equal(derived,a.password_hash))throw new UnauthorizedException('Invalid credentials');
   await bindOrg(c,a.org);await audit(c,a.org,a.id,'session.created',a.id);
   return issueSession(c,a.id,a.org)
  });res.setHeader('Set-Cookie',cookie(token));return {ok:true}
 }
 @Public() @Post('auth/logout') async logout(@Req() req:Request,@Res({passthrough:true}) res:Response){
  await transaction(async c=>{
   const ended=(await c.query('DELETE FROM session WHERE token=$1 RETURNING org,actor',[hash(sessionToken(req))])).rows[0];
   if(ended){await bindOrg(c,ended.org);await audit(c,ended.org,ended.actor,'session.ended',ended.actor)}
  });res.setHeader('Set-Cookie',cookie('',0));return {ok:true}
 }
 @Permit('organization.create') @Post('organizations') async organization(@Req() req:Request,@Body() body:unknown){
  const v=createOrg.strict().parse(body);
  return authTx(req,'organization.create',async(c,i)=>{
   const org=await one(c,'INSERT INTO organization(name) VALUES($1) RETURNING id,name',[v.organization]);
   await c.query("INSERT INTO membership VALUES($1,$2,'ORGANIZATION_ADMIN')",[org.id,i.actor]);
   await audit(c,i.org,i.actor,'organization.created',org.id);return org;
  });
 }
 @Session() @Get('organizations') async organizations(@Req() req:Request){const i=await who(req);return (await db.query('SELECT o.id,o.name,m.role FROM membership m JOIN organization o ON o.id=m.org WHERE m.actor=$1 ORDER BY o.name',[i.actor])).rows}
 @Session() @Post('auth/switch') async switch(@Req() req:Request,@Body() body:unknown,@Res({passthrough:true}) res:Response){
  const i=await who(req);const {org}=z.object({org:z.uuid()}).strict().parse(body);
  const token=await transaction(async c=>{
   await one(c,'SELECT 1 FROM membership WHERE org=$1 AND actor=$2',[org,i.actor]);
   const removed=await c.query('DELETE FROM session WHERE token=$1 AND actor=$2 AND expires>now()',[hash(sessionToken(req)),i.actor]);
   if(!removed.rowCount)throw new UnauthorizedException('Session expired');
   await bindOrg(c,org);await audit(c,org,i.actor,'session.switched',i.actor);return issueSession(c,i.actor,org)
  });res.setHeader('Set-Cookie',cookie(token));return {ok:true}
 }
 @Permit('member.manage') @Post('users') async member(@Req() req:Request,@Body() body:unknown){
  const v=credentials.extend({role:z.enum(roles)}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{
   check(v.role!=='SUPER_ADMIN','Platform administrators require bootstrap');
   const a=await one(c,'INSERT INTO account(email,password_hash) VALUES($1,$2) RETURNING id,email',[v.email,await passwordHash(v.password)]);
   await c.query('INSERT INTO membership VALUES($1,$2,$3)',[i.org,a.id,v.role]);await audit(c,i.org,i.actor,'membership.created',a.id);return a
  })
 }
 @Permit('member.manage') @Post('users/sessions/revoke') async revokeSessions(@Req() req:Request,@Body() body:unknown){
  const v=z.object({email:z.email().max(254)}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{const a=await member(c,i.org,v.email.toLowerCase());
   const ended=await c.query('DELETE FROM session WHERE actor=$1 AND org=$2',[a.id,i.org]);
   await audit(c,i.org,i.actor,'session.revoked',a.id);return {revoked:ended.rowCount}})
 }
 @Permit('member.manage') @Post('users/password') async resetPassword(@Req() req:Request,@Body() body:unknown){
  const v=z.object({email:z.email().max(254),password:z.string().min(14).max(256)}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{const a=await member(c,i.org,v.email.toLowerCase());
   check(a.id!==i.actor,'Change your own password through your identity provider or a second administrator');
   check(a.role!=='SUPER_ADMIN'&&a.other===0,'This account belongs to another organization or the platform and cannot be reset here');
   check(!a.federated,'Federated identities recover through their identity provider');
   await c.query('UPDATE account SET password_hash=$2 WHERE id=$1',[a.id,await passwordHash(v.password)]);
   const ended=await c.query('DELETE FROM session WHERE actor=$1',[a.id]);
   await audit(c,i.org,i.actor,'credential.reset',a.id);return {reset:true,revoked:ended.rowCount}})
 }
}
