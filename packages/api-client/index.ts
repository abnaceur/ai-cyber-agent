import type {GetRoute,PostRoute,DeleteRoute} from './routes';
/** Same-origin browser client. Route names are generated from controller metadata. */
export class AegisClient{
 constructor(private readonly base='/api/v1/'){}
 private async send<T>(path:string,method:string,body?:unknown):Promise<T>{
  const response=await fetch(this.base+path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Aegis-Request':'1'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.message??'Request failed');
  return data;
 }
 get<T=unknown>(path:GetRoute){return this.send<T>(path,'GET')}
 post<T=unknown>(path:PostRoute,value:unknown={}){return this.send<T>(path,'POST',value)}
 delete<T=unknown>(path:DeleteRoute){return this.send<T>(path,'DELETE')}
}
