import {ConflictException} from '@nestjs/common';
import {z} from 'zod';
import {audit,check,equal,hash,Identity,one,Tx,uuid} from './store';

export const pairingCode=z.string().max(125).regex(/^AN1\.[a-f0-9-]{36}\.[a-f0-9]{8}\.[a-f0-9]{64}$/);

function publicCode(org:string, issued:string, secret:string) {
  const commitment=hash(['aegis-worker-v1',org,issued,secret].join('.'));
  return ['AN1',org,issued,commitment].join('.');
}

export function verifiesWorker(stored:string,org:string,secret:string) {
  if(!stored.startsWith('p1.'))return equal(stored,hash(secret));
  const [,issued,fingerprint]=stored.split('.');
  return equal(fingerprint,hash(publicCode(org,issued,secret)));
}

type Approval={name:string,location:'local'|'remote'}|{id:string};
export async function approvePairing(c:Tx,actor:Identity,code:string,target:Approval) {
  const [,org,issued]=code.split('.');
  check(uuid.safeParse(org).success&&org===actor.org,'Pairing code belongs to another organization');
  const age=Date.now()/1000-parseInt(issued,16);
  check(age>=-30&&age<600,'Pairing code has expired or its clock is ahead');
  const fingerprint=hash(code);
  const verifier=['p1',issued,fingerprint].join('.');
  const purpose='id' in target?'rotate':'enroll';
  const used=(await c.query(`SELECT p.purpose,w.id,w.name,w.location,w.enabled,w.token_hash FROM worker_pairing p
    JOIN worker w ON w.id=p.worker_id WHERE p.org=$1 AND p.fingerprint=$2`,[org,fingerprint])).rows[0];
  if(used){
    const sameTarget='id' in target?used.id===target.id:(used.name===target.name&&used.location===target.location);
    if(sameTarget&&used.enabled&&used.purpose===purpose&&used.token_hash===verifier)return {id:used.id};
    throw new ConflictException('Pairing code has already been used');
  }
  let id:string;
  if('id' in target){
    id=(await one(c,'UPDATE worker SET token_hash=$2,heartbeat=null,platform=null,inventory=null WHERE id=$1 AND enabled RETURNING id',[target.id,verifier])).id;
    await c.query(`UPDATE worker_review SET state=CASE WHEN attempt>=3 THEN 'FAILED' ELSE 'QUEUED' END,
      lease=null,expires=null WHERE worker_id=$1 AND state='RUNNING'`,[id]);
  }else{
    id=(await one(c,'INSERT INTO worker(org,name,token_hash,location) VALUES($1,$2,$3,$4) RETURNING id',[org,target.name,verifier,target.location])).id;
  }
  await c.query('INSERT INTO worker_pairing(org,fingerprint,worker_id,purpose) VALUES($1,$2,$3,$4)',[org,fingerprint,id,purpose]);
  await audit(c,org,actor.actor,purpose==='rotate'?'worker.rotated':'worker.enrolled',id);
  return {id};
}
