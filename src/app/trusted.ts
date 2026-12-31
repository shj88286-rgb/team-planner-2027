import {parseInvite} from '@/lib/edition';

// Opt-in convenience for a trusted browser, not an identity check. Same-origin
// scripts and anyone using that browser profile can access a remembered team.
const storeName='trusted';
const deviceName='team-planner-2027/device/v1';
type Saved={key:CryptoKey;iv:Uint8Array<ArrayBuffer>;payload:ArrayBuffer};
const scope=()=>new TextEncoder().encode(deviceName+'|'+location.origin);
async function transaction(action:'read'|'write'|'forget',saved?:Saved):Promise<Saved|undefined>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open(deviceName,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(storeName);
  req.onsuccess=()=>resolve(req.result);
  req.onerror=req.onblocked=()=>reject(Error('Storage unavailable'));
 });
 try{
  return await new Promise<Saved|undefined>((resolve,reject)=>{
   const tx=db.transaction(storeName,action==='read'?'readonly':'readwrite');
   const store=tx.objectStore(storeName);
   const req=action==='read'?store.get('team'):action==='write'?store.put(saved,'team'):store.delete('team');
   tx.oncomplete=()=>resolve(action==='read'?req.result:undefined);
   tx.onabort=()=>reject(Error('Storage failed'));
  });
 }finally{db.close()}
}
export async function readDevice(){
 try{
  const saved=await transaction('read');
  if(!saved)return '';
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv,additionalData:scope()},saved.key,saved.payload);
  return parseInvite(new TextDecoder().decode(raw));
 }catch{return ''}
}
export async function saveDevice(invite:string){
 if(!invite||parseInvite(invite)!==invite)throw Error('Invalid invite');
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:scope()},key,new TextEncoder().encode(invite));
 await transaction('write',{key,iv,payload});
}
export const forgetDevice=()=>transaction('forget');
