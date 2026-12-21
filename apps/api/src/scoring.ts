// F-069 scoring method aegis-risk-v2. Pure and versioned: the same inputs always give the same result,
// and inputs that are not available are reported as unknown instead of being guessed.
export const METHOD='aegis-risk-v2';
export type Inputs={cvss:number|null,epss:number|null,kev:boolean|null,criticality:number|null,exposure:'internal'|'external'|null};
export type Factor={name:string,kind:'official'|'contextual',value:number|boolean|string|null,known:boolean};
export type Scored={method:string,score:number|null,upper_bound:boolean,status:'SCORED'|'UPPER_BOUND'|'UNKNOWN',threat:number|null,context:number|null,inputs:Factor[],unknown:string[]};

const round=(n:number,d:number)=>Math.round(n*10**d)/10**d;
export function score(i:Inputs):Scored{
 const inputs:Factor[]=[
  {name:'cvss_base',kind:'official',value:i.cvss,known:i.cvss!==null},
  {name:'kev_listed',kind:'official',value:i.kev,known:i.kev!==null},
  {name:'epss_probability',kind:'official',value:i.epss,known:i.epss!==null},
  {name:'asset_criticality',kind:'contextual',value:i.criticality,known:i.criticality!==null},
  {name:'exposure',kind:'contextual',value:i.exposure,known:i.exposure!==null}];
 const unknown=inputs.filter(f=>!f.known).map(f=>f.name);
 // KEV listing is decisive; otherwise EPSS scales threat; with neither the factor is unknown.
 const threat=i.kev===true?1:i.epss!==null?round(0.5+0.5*i.epss,4):null;
 const context=i.criticality!==null&&i.exposure!==null?round((0.6+0.1*(i.criticality-1))*(i.exposure==='external'?1:0.8),4):null;
 if(i.cvss===null)return {method:METHOD,score:null,upper_bound:false,status:'UNKNOWN',threat,context,inputs,unknown};
 const upper=threat===null||context===null;
 return {method:METHOD,score:round(i.cvss*(threat??1)*(context??1),1),upper_bound:upper,status:upper?'UPPER_BOUND':'SCORED',threat,context,inputs,unknown};
}

// ---------- CVSS v3.x base score (FIRST specification, section 7) ----------
const W={AV:{N:.85,A:.62,L:.55,P:.2},AC:{L:.77,H:.44},UI:{N:.85,R:.62},CIA:{H:.56,L:.22,N:0}} as const;
function roundup(x:number){const i=Math.round(x*100000);return i%10000===0?i/100000:(Math.floor(i/10000)+1)/10}
export function cvss3(vector:string):number|null{
 const m=/^CVSS:3\.[01]\/(.+)$/.exec(vector.trim());if(!m)return null;
 const v=Object.fromEntries(m[1].split('/').map(p=>p.split(':')));
 const need=['AV','AC','PR','UI','S','C','I','A'];if(!need.every(k=>typeof v[k]==='string'))return null;
 const av=(W.AV as Record<string,number>)[v.AV],ac=(W.AC as Record<string,number>)[v.AC],ui=(W.UI as Record<string,number>)[v.UI];
 const changed=v.S==='C';if(!['U','C'].includes(v.S))return null;
 const pr=({N:.85,L:changed?.68:.62,H:changed?.5:.27} as Record<string,number>)[v.PR];
 const [c,i,a]=[v.C,v.I,v.A].map(x=>(W.CIA as Record<string,number>)[x]);
 if([av,ac,ui,pr,c,i,a].some(x=>x===undefined))return null;
 const iss=1-(1-c)*(1-i)*(1-a);
 const impact=changed?7.52*(iss-0.029)-3.25*Math.pow(iss-0.02,15):6.42*iss;
 const exploit=8.22*av*ac*pr*ui;
 if(impact<=0)return 0;
 return roundup(Math.min((changed?1.08:1)*(impact+exploit),10));
}

