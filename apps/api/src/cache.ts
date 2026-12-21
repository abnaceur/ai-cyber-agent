import {HttpException,ServiceUnavailableException} from '@nestjs/common';
import {createClient} from 'redis';
const cache=createClient({url:process.env.REDIS_URL,disableOfflineQueue:true,socket:{connectTimeout:2000,reconnectStrategy:delay=>Math.min(1000,delay*100)}});
cache.on('error',()=>{});
export async function startCache(){await cache.connect()}
export async function cacheReady(){await cache.ping()}
export async function rateLimit(key:string,max:number){
 let count;
 try{count=await cache.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",{keys:['aegis:login:'+key],arguments:[]})}
 catch{throw new ServiceUnavailableException('Login rate limiter unavailable')}
 if(Number(count)>max)throw new HttpException('Try again in one minute',429)
}
