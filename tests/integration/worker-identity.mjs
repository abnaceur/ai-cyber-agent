// Private files belong to the disposable acceptance workspace. Only the public code enters the UI.
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {strict as assert} from 'node:assert';

function cli(args){
 const p=spawnSync('python3',['services/worker-manager/worker.py',...args],{encoding:'utf8'});
 assert.equal(p.status,0,p.stderr);
 return p.stdout.trim();
}
export function prepareWorker(org){
 const file=join(process.env.AEGIS_TEST_DIR,'worker-'+randomUUID()+'.json');
 const code=cli(['--url','https://localhost:'+process.env.AEGIS_PORT,'--prepare',file,'--organization',org]);
 return {code,file};
}
export function workerToken(file,id){
 const {org,secret}=JSON.parse(readFileSync(file,'utf8'));
 return [org,id,secret].join('.');
}
export function runWorker(file,id){
 cli(['--identity',file,'--worker',id,'--ca','.local/tls.crt','--once']);
}
