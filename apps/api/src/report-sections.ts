export type Observation={rule:string,title:string|null,expected:boolean,actual:boolean,passed:boolean,severity:string|null,state:string|null,guidance:string|null};
type Control={rule:string,expected:boolean,result:string,evidence_id:string|null,reason?:string|null,rules?:string[],reviewers?:string[],exception?:{reason:string,approved_by:string,expires_at:string}|null};
type Priority={rule:string,remediation:string|null,severity:string|null,score?:number|null};
export type ReportDocument={title:string,objective:string,scope:string,authorization:string,agent:string,sha256:string,evidence_id:string,assessed_at:string,limitations:string,
  observations:Observation[],kind?:'technical'|'executive'|'compliance',framework?:{name:string,version:string,controls:Control[],source_url?:string,license?:string,catalog_sha256?:string,scope?:string,totals?:Record<string,number>},
  summary?:{assessed:number,passed:number,confirmed_gaps:number,awaiting_review:number,business_impact:string,priorities:Priority[]}};

export type Impact={criticality:number|null,external:boolean|null,scores:Record<string,number|null>};
export function executive(observations:Observation[],impact?:Impact){
 const gaps=observations.filter(o=>!o.passed);
 const reviewed=gaps.filter(o=>o.state==='CONFIRMED'||o.state==='REMEDIATION_IN_PROGRESS');
 const priorities=reviewed.sort((a,b)=>Number(b.severity==='HIGH')-Number(a.severity==='HIGH')||a.rule.localeCompare(b.rule))
   .map(o=>({rule:o.rule,remediation:o.guidance,severity:o.severity}));
 return {assessed:observations.length,passed:observations.length-gaps.length,confirmed_gaps:reviewed.length,
   awaiting_review:gaps.filter(o=>!o.state||['PENDING_REVIEW','REOPENED'].includes(o.state)).length,
   business_impact:businessImpact(reviewed.length,impact),priorities:impact?prioritize(priorities,impact.scores):priorities};
}
// Unrecorded context is stated as missing rather than inferred.
function businessImpact(confirmed:number,impact?:Impact){
 if(!impact||impact.criticality===null)return 'Business impact has not been independently assessed for this snapshot.';
 const scored=Object.values(impact.scores).filter((s):s is number=>s!==null);
 return 'Recorded asset criticality is '+impact.criticality+' of 5 and the asset is '+(impact.external?'internet-facing':'internal')+'. '
  +(confirmed?confirmed+' confirmed gaps affect it'+(scored.length?'; the highest aegis-risk-v2 score is '+Math.max(...scored)+'.':'; no linked vulnerability provides a published score.'):'No confirmed gaps affect it.');
}
function prioritize(list:Priority[],scores:Record<string,number|null>){
 return list.map(p=>({...p,score:scores[p.rule]??null})).sort((a,b)=>(b.score??-1)-(a.score??-1)||Number(b.severity==='HIGH')-Number(a.severity==='HIGH')||a.rule.localeCompare(b.rule));
}

export function compliance(d:ReportDocument,catalog:Record<string,{field:string,expected:boolean}[]>){
 const assessed=new Map(d.observations.map(o=>[o.rule,o]));
 const controls=Object.entries(catalog).flatMap(([group,rules])=>rules.map(spec=>{
   const rule=group+'.'+spec.field, o=assessed.get(rule);
   let result='UNASSESSED';
   if(o)result=o.passed?'PASS':o.state==='FALSE_POSITIVE'?'FALSE_POSITIVE':['CONFIRMED','REMEDIATION_IN_PROGRESS'].includes(o.state??'')?'REVIEWED_GAP':'PENDING_REVIEW';
   return {rule,expected:spec.expected,result,evidence_id:o?d.evidence_id:null};
 })).sort((a,b)=>a.rule.localeCompare(b.rule));
 return {name:'AEGIS supplied configuration baseline',version:'1',controls};
}

export function reportLines(d:ReportDocument):string[]{
 const intro=[d.title,d.objective,'Authorized scope: '+d.scope,'Authorization: '+d.authorization,'Assessment agent: '+d.agent,
   'Collected: '+d.assessed_at,'Evidence: '+d.evidence_id,'SHA-256: '+d.sha256,''];
 const footer=['Assessment limitations',d.limitations];
 if(d.summary){
   const s=d.summary;return [...intro,'Executive summary',s.passed+' of '+s.assessed+' declared settings passed. '+s.confirmed_gaps+' gaps were confirmed and '+s.awaiting_review+' await review.',
   s.business_impact,'Remediation priorities',...(s.priorities.length?s.priorities.map(p=>p.severity+' | '+p.rule+(p.score!==undefined&&p.score!==null?' | aegis-risk-v2 '+p.score:'')+' | '+p.remediation):['No independently confirmed remediation priorities at generation time.']),...footer];
 }
 if(d.framework){const f=d.framework;
  return [...intro,f.name+' · version '+f.version,...(f.source_url?['Source: '+f.source_url+' · '+f.license+' · catalog SHA-256 '+f.catalog_sha256]:[]),
   ...(f.totals?[Object.entries(f.totals).map(([k,n])=>n+' '+k.toLowerCase().replace('_',' ')).join(', ')]:[]),
   ...f.controls.map(c=>c.rule+' | '+c.result+(c.rules?.length?' | rules '+c.rules.join(', '):'')+(c.reason?' | '+c.reason:'')+(c.evidence_id?' | '+c.evidence_id:'')
    +(c.reviewers?.length?' | reviewed by '+c.reviewers.join(', '):'')+(c.exception?' | exception approved by '+c.exception.approved_by+' until '+c.exception.expires_at+': '+c.exception.reason:'')),
   'Framework scope',f.scope??'This internal baseline covers declared settings. No external certification or exception approval was assessed.',...footer];}
 return [...intro,...d.observations.flatMap(o=>[o.rule+' | '+(o.passed?'PASS':'GAP')+(o.state?' | '+o.state:''),'Expected '+o.expected+'; observed '+o.actual+
  (o.severity?' | Severity '+o.severity+' | Confidence HIGH':''),o.guidance??'','']),...footer];
}
