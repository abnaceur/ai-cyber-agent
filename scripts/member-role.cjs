// Run only inside the API service. Authenticate the current administrator through the normal
// login flow. Read the private login file on stdin so credentials never enter process arguments.
const {readFileSync}=require('node:fs');
const {z}=require('zod');
const {audit,authTx,db,roles,permits}=require('./apps/api/dist/store.js');
const permissions=require('./apps/api/roles.json');
const endpoint='http://127.0.0.1:4000/api/v1/auth/';
function post(action,body,cookie=''){
 return fetch(endpoint+action,{method:'POST',headers:{'x-aegis-request':'1','content-type':'application/json',cookie},
  redirect:'error',body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
}
async function main(){
 const [org,email,from,to]=z.tuple([z.uuid(),z.email(),z.enum(roles),z.enum(roles)]).parse(process.argv.slice(1));
 const login=await post('login',JSON.parse(readFileSync(0,'utf8')));
 if(!login.ok)throw Error('Administrator sign-in failed');
 const cookie=login.headers.get('set-cookie').split(';')[0];
 try{
  const result=await authTx({headers:{cookie}},'member.manage',async(c,i)=>{
   if(i.org!==org||i.role!=='SUPER_ADMIN'||i.credential||from===to)throw Error('Invalid administrator or scope');
   const {rows:[member]}=await c.query(`SELECT m.actor,m.role FROM membership m JOIN account a ON a.id=m.actor
    WHERE m.org=$1 AND a.email=$2 AND m.actor<>$3 FOR UPDATE OF m`,[i.org,email.toLowerCase(),i.actor]);
   if(!member||member.role!==from)throw Error('Member or role mismatch');
   const changed=await c.query('UPDATE membership SET role=$1 WHERE org=$2 AND actor=$3 AND role=$4 RETURNING role',[to,org,member.actor,from]);
   if(changed.rowCount!==1)throw Error('Transition failed');
   // Never silently promote a cookie, including a session which can switch back from a different tenant.
   const sessions=await c.query('DELETE FROM session WHERE actor=$1',[member.actor]);
   const tokens=await c.query('UPDATE api_credential SET revoked_at=now(),revoked_by=$1 WHERE org=$2 AND created_by=$3 AND revoked_at IS NULL',[i.actor,org,member.actor]);
   await audit(c,org,i.actor,'member.role.'+from.toLowerCase()+'.'+to.toLowerCase(),member.actor);
   const role=changed.rows[0].role;
   return {previous:from,role,permissions:permissions[role].length,providerManagement:permits({role},'provider.manage'),
    sessionsEnded:sessions.rowCount,credentialsRevoked:tokens.rowCount};
  });
  console.log(JSON.stringify(result));
 }finally{
  const logout=await post('logout',{},cookie);
  if(!logout.ok)throw Error('Logout failed');
 }
}
main().catch(()=>{console.error('Role change could not be verified. Check administrator sign-in, organization, member and expected role.');process.exitCode=1}).finally(()=>db.end());
