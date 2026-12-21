import {CreateBucketCommand,DeleteObjectCommand,GetObjectCommand,HeadBucketCommand,PutObjectCommand,S3Client} from '@aws-sdk/client-s3';
import {ServiceUnavailableException} from '@nestjs/common';
import {hash,one,Tx} from './store';
const bucket='aegis-evidence';
const storage=new S3Client({region:'us-east-1',endpoint:'http://object-storage:8333',forcePathStyle:true,maxAttempts:2,
 requestHandler:{connectionTimeout:2000,requestTimeout:5000},credentials:{accessKeyId:'aegis-storage',secretAccessKey:process.env.OBJECT_PASSWORD!}});
export async function storageReady(){
 try{await storage.send(new HeadBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(2500)})}
 catch(error:any){
  if(error.$metadata?.httpStatusCode!==404)throw error;
  try{await storage.send(new CreateBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(3000)})}catch(createError:any){if(createError.name!=='BucketAlreadyOwnedByYou')throw createError}
 }
}
export async function archive(c:Tx,org:string,evidence:string,body:string,digest:string){
 const key=org+'/'+evidence+'/'+digest+'.json';
 await storageReady();
 if(hash(body)!==digest)throw new ServiceUnavailableException('Source integrity check failed');
 await storage.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:Buffer.from(body),ContentType:'application/json',Metadata:{sha256:digest}}),{abortSignal:AbortSignal.timeout(5000)});
 await c.query('INSERT INTO evidence_artifact(org,evidence_id,object_key,sha256) VALUES($1,$2,$3,$4)',[org,evidence,key,digest]);return key
}
export async function verifyArtifact(c:Tx,e:any){
 let key=(await c.query('SELECT object_key FROM evidence_artifact WHERE evidence_id=$1',[e.id])).rows[0]?.object_key;
 try{
  if(!key)key=await archive(c,e.org,e.id,e.body,e.sha256);
  const response=await storage.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(5000)});
  if(!response.Body||Number(response.ContentLength)>8192)throw Error('Unexpected artifact size');
  const bytes=await response.Body.transformToByteArray();const body=Buffer.from(bytes).toString('utf8');if(hash(body)!==e.sha256||body!==e.body)throw Error('Artifact mismatch');
  return {body,storage_ref:'s3://'+bucket+'/'+key,integrity:true}
 }catch{throw new ServiceUnavailableException('Protected artifact could not be verified')}
}
export async function removeArtifact(key:string){
 await storage.send(new DeleteObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(5000)});
}
