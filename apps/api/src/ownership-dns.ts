// F-037 DNS challenge. Kept free of framework code so it can be tested directly.
import {Resolver} from 'node:dns/promises';

export const challengeName=(d:string)=>'_aegis-ownership.'+d;
export const challengeValue=(token:string)=>'aegis-ownership='+token;

/** Resolves the challenge record through the given resolvers. Only the match and the record count are kept. */
export async function checkDns(name:string,token:string,servers:string[]){
 const resolver=new Resolver({timeout:3000,tries:2});resolver.setServers(servers);
 let records:string[][]=[];
 try{records=await resolver.resolveTxt(challengeName(name))}catch(e:any){if(!['ENOTFOUND','ENODATA'].includes(e?.code))throw e}
 return {name:challengeName(name),matched:records.some(r=>r.join('')===challengeValue(token)),records:Math.min(records.length,100)};
}
