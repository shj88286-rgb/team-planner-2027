import boxed from './publication.json';
import {validate,type Snapshot} from './plan';

export type Edition={time:number;data:Snapshot};
type Envelope={v:number;salt:string;iv:string;sealed:string};
const namespace='team-planner-2027/view/v1';
const cacheKey='team-planner-2027:sealed:v1';
const encode=(s:string)=>new TextEncoder().encode(s);
const from64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const b64=(bytes:Uint8Array)=>{
 let out='';
 for(let start=0;start<bytes.length;start+=8192)out+=String.fromCharCode(...bytes.subarray(start,start+8192));
 return btoa(out);
};
export function validPlan(value:Snapshot){
 return !!value&&Array.isArray(value.people)&&value.people.length===3&&value.people.every(p=>typeof p==='string')&&
 typeof value.unitName==='string'&&typeof value.department==='string'&&Array.isArray(value.jobs)&&value.jobs.every(j=>validate(j));
}
export function parseInvite(raw:string):string{
 return (raw.trim().match(/(?:^|#)([a-fA-F0-9]{48})(?=$|[^a-z0-9])/i)?.[1]||'').toLowerCase();
}
async function derive(link:string,salt:Uint8Array){
 const base=await crypto.subtle.importKey('raw',encode(link),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(salt),info:encode(namespace)},base,{name:'AES-GCM',length:256},false,['decrypt','encrypt']);
}
async function openBox(link:string,box:Envelope):Promise<Edition|null>{
 try{
  if(!box||box.v!==1||!link)return null;
  const key=await derive(link,from64(box.salt));
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(box.iv),additionalData:encode(namespace)},key,from64(box.sealed));
  const e=JSON.parse(new TextDecoder().decode(bytes)) as Edition;
  return Number.isSafeInteger(e.time)&&e.time>0&&validPlan(e.data)?e:null;
 }catch{return null}
}
export async function bestCopy(link:string){
 let stored=null;
 try{stored=JSON.parse(localStorage.getItem(cacheKey)||'null')}catch{}
 const [published,saved]=await Promise.all([openBox(link,boxed),openBox(link,stored)]);
 return saved&&(!published||saved.time>published.time)?saved:published;
}
let serial=0;
export function clearSaved(){
 serial++;
 try{localStorage.removeItem(cacheKey)}catch{}
}
export async function remember(link:string,copy:Edition){
 const n=++serial;
 try{
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await derive(link,salt);
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(namespace)},key,encode(JSON.stringify(copy)));
  if(n===serial)localStorage.setItem(cacheKey,JSON.stringify({v:1,salt:b64(salt),iv:b64(iv),sealed:b64(new Uint8Array(bytes))}));
 }catch{/* Storage may be unavailable in private browsing. The bundled copy still works. */}
}
const endpoint='https://huazhong-plan-2027.shj88286.chatgpt.site/api/plan';
export class AccessError extends Error{}
export async function requestPlan(link:string,payload?:{op:'save'|'delete';job:Snapshot['jobs'][number]},legacy=false):Promise<Snapshot>{
 if(!link)throw new AccessError('请使用小组分享的完整协作链接打开。');
 const ctrl=new AbortController();
 const stop=setTimeout(()=>ctrl.abort(),payload?16000:6000);
 try{
  const response=await fetch(endpoint,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:ctrl.signal,
   ...(legacy?{headers:{'X-Plan-Link':link}}:{
    method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify({access:link,...(payload||{op:'read'})})
   })
  });
  const data=await response.json() as Snapshot & {error?:string};
  if(!response.ok){
   if(response.status===403 && data.error?.includes('协作链接无效'))throw new AccessError('协作链接无效，请核对完整链接。');
   throw Error(data.error||'暂时无法获取计划');
  }
  if(!validPlan(data))throw Error('未能读取工作计划。');
  return data;
 }finally{clearTimeout(stop)}
}
export async function loadLive(link:string){
 try{return await requestPlan(link)}
 catch(e){if(e instanceof AccessError)throw e;return requestPlan(link,undefined,true)}
}
