import boxed from './publication.json';
import {validate,type Snapshot} from './plan';

export type Edition={time:number;data:Snapshot};
type Envelope={v:number;salt:string;iv:string;sealed:string};
const namespace='team-planner-2027/view/v1';
const cacheKey='team-planner-2027:sealed:v1';
const encode=(s:string)=>new TextEncoder().encode(s);
export const from64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const b64=(bytes:Uint8Array)=>{
 let out='';
 for(let start=0;start<bytes.length;start+=8192)out+=String.fromCharCode(...bytes.subarray(start,start+8192));
 return btoa(out);
};
export function validPlan(value:Snapshot){
 return !!value&&Array.isArray(value.people)&&[3,4].includes(value.people.length)&&value.people.every(p=>typeof p==='string')&&
 typeof value.unitName==='string'&&typeof value.department==='string'&&Array.isArray(value.jobs)&&value.jobs.every(j=>validate(j));
}
export function parseInvite(raw:string):string{
 return (raw.trim().match(/(?:^|#)([a-fA-F0-9]{48})(?=$|[^a-z0-9])/i)?.[1]||'').toLowerCase();
}
export async function derive(link:string,salt:Uint8Array,scope=namespace){
 const base=await crypto.subtle.importKey('raw',encode(link),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(salt),info:encode(scope)},base,{name:'AES-GCM',length:256},false,['decrypt','encrypt']);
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
 if(saved&&(!published||saved.time>published.time))return published?{...saved,data:{...saved.data,people:published.data.people}}:saved;
 return published;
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
export const original=(link:string)=>openBox(link,boxed);
export class AccessError extends Error{}
export class RejectedChange extends Error{}

