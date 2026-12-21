import {Permit,Public} from './authorization';
import {Body,Controller,Get,Post,Query,Req,Res,UnauthorizedException} from '@nestjs/common';
import {createHash,randomBytes} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import type {Request,Response} from 'express';
import {z} from 'zod';
import {audit,authTx,bindOrg,check,cookie,db,hash,issueSession,one,transaction} from './store';
const fresh=()=>randomBytes(32).toString('base64url');
const issuer=()=>process.env.PUBLIC_ORIGIN+'/identity/realms/aegis';
const internal='http://keycloak:8080/identity/realms/aegis/protocol/openid-connect';
const callback=()=>process.env.PUBLIC_ORIGIN+'/api/v1/auth/oidc/callback';
const keys=createRemoteJWKSet(new URL(internal+'/certs'));
@Controller('auth/oidc')
export class Oidc {
 @Permit('member.manage') @Post('link') async link(@Req() req:Request,@Body() body:unknown){
  const v=z.object({email:z.email(),subject:z.uuid()}).strict().parse(body);
  return authTx(req,'member.manage',async(c,i)=>{
   const a=await one(c,'SELECT a.id FROM account a JOIN membership m ON m.actor=a.id WHERE m.org=$1 AND a.email=$2 AND (a.id=$3 OR NOT EXISTS(SELECT 1 FROM membership other WHERE other.actor=a.id AND other.org<>$1))',[i.org,v.email.toLowerCase(),i.actor]);
   check(a.id===i.actor || !(await c.query("SELECT 1 FROM membership WHERE actor=$1 AND role='SUPER_ADMIN'",[a.id])).rowCount,'Platform identity requires self-link');
   await c.query('INSERT INTO federated_identity VALUES($1,$2,$3)',[issuer(),v.subject,a.id]);await audit(c,i.org,i.actor,'identity.linked',a.id);return {ok:true}
  })
 }
 @Public() @Get('start') async start(@Res() res:Response){
  check(process.env.OIDC_ENABLED==='true','OIDC profile disabled');
  const state=fresh(),browser=fresh(),nonce=fresh(),verifier=fresh();const challenge=createHash('sha256').update(verifier).digest('base64url');
  await db.query('DELETE FROM login_challenge WHERE expires<now()');
  await db.query("INSERT INTO login_challenge VALUES($1,$2,$3,$4,now()+interval '5 minutes')",[hash(state),hash(browser),nonce,verifier]);
  res.setHeader('Set-Cookie','__Host-aegis-oidc='+browser+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=300');
  res.redirect(issuer()+'/protocol/openid-connect/auth?'+new URLSearchParams({client_id:'aegis-console',redirect_uri:callback(),scope:'openid',response_type:'code',code_challenge_method:'S256',code_challenge:challenge,state,nonce}))
 }
 @Public() @Get('callback') async callback(@Req() req:Request,@Query('state') state:string,@Query('code') code:string,@Res() res:Response){
  check(process.env.OIDC_ENABLED==='true','OIDC profile disabled');
  const browser=/__Host-aegis-oidc=([\w-]+)/.exec(req.headers.cookie??'')?.[1]??'';
  const row=(await db.query('DELETE FROM login_challenge WHERE state_hash=$1 AND browser_hash=$2 AND expires>now() RETURNING *',[hash(z.string().max(100).parse(state)),hash(browser)])).rows[0];
  if(!row)throw new UnauthorizedException('Login challenge expired');
  const r=await fetch(internal+'/token',{method:'POST',body:new URLSearchParams({grant_type:'authorization_code',client_id:'aegis-console',redirect_uri:callback(),code:z.string().max(4096).parse(code),code_verifier:row.verifier}),signal:AbortSignal.timeout(5000),redirect:'error'});
  if(!r.ok)throw new UnauthorizedException('Identity provider rejected the code');
  const {id_token}=await r.json() as {id_token:string};const {payload}=await jwtVerify(id_token,keys,{issuer:issuer(),audience:'aegis-console',algorithms:['RS256']});
  if(payload.nonce!==row.nonce||!payload.sub)throw new UnauthorizedException('Identity could not be verified');
  const session=await transaction(async c=>{
   const a=await one(c,'SELECT m.org,m.actor FROM federated_identity f JOIN membership m ON m.actor=f.actor WHERE issuer=$1 AND subject=$2 ORDER BY org LIMIT 1',[issuer(),payload.sub]);
   await bindOrg(c,a.org);await audit(c,a.org,a.actor,'session.oidc',a.actor);return issueSession(c,a.actor,a.org)
  });
  res.setHeader('Set-Cookie',[cookie(session),'__Host-aegis-oidc=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0']);res.redirect('/')
 }
}
