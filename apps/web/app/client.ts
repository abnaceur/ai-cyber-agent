export type Row=Record<string,any>;
export const pages=['Command center','Missions','Approvals','Agent fleet','Providers','Assets','Engagements','Findings','Evidence','Reports','Audit trail','Alert inbox','Incidents','Laboratory','Knowledge','Risk register','Notifications','Schedules','Settings'] as const;
export type Page=typeof pages[number];
export const keys:Record<Page,string>={'Command center':'','Missions':'missions','Approvals':'approvals','Agent fleet':'agents','Providers':'providers','Assets':'assets','Engagements':'engagements','Findings':'findings','Evidence':'evidence','Reports':'reports','Audit trail':'audit-logs','Alert inbox':'alerts',Incidents:'incidents',Laboratory:'laboratory',Knowledge:'knowledge','Risk register':'risks',Notifications:'notifications',Schedules:'schedules','Settings':''};
export async function api(path:string,body?:unknown,method?:string){
 const verb=method??(body===undefined?'GET':'POST');
 const request=()=>fetch('/api/v1/'+path,{method:verb,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Aegis-Request':'1'},body:body===undefined?undefined:JSON.stringify(body)});
 const r=await request().catch(async error=>{
  // A network change can drop a read in flight. Never replay a mutation or retry an HTTP response.
  if(verb!=='GET'||!(error instanceof TypeError))throw error;
  await new Promise(resolve=>setTimeout(resolve,300));
  return request();
 });
 if(r.status===401&&path!=='auth/login')window.dispatchEvent(new Event('aegis:session-ended'));
 if(r.ok&&/^auth\/(login|logout|switch|setup)$/.test(path)&&typeof BroadcastChannel!=='undefined'){
  const channel=new BroadcastChannel('aegis-session');channel.postMessage('refresh');channel.close();
 }
 const data=await r.json();if(!r.ok)throw Error(data.message??'Request failed');return data;
}
export const pretty=(s:string)=>s.replaceAll('_',' ').toLowerCase().replace(/^\w/,v=>v.toUpperCase());
export const date=(s:string)=>new Date(s).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
export const short=(id:string)=>id?.slice(0,8).toUpperCase();
