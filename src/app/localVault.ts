import {b64,derive} from '@/lib/edition';

export type FileMeta={id:string;name:string;size:number;jobId:string;slot:string;label:string};
export type NewFile={file:File;slot:string;label:string};
type Entry=FileMeta&{type:string;modified:number};
type Box={salt:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;payload:ArrayBuffer};
const scope='team-planner-2027/local-files/v1';
const index='catalog',data='files',head='current';
const MB=1024*1024;
const encode=(s:string)=>new TextEncoder().encode(s);
class VaultError extends Error{}

async function seal(link:string,id:string,plain:ArrayBuffer):Promise<Box>{
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await derive(link,salt,scope);
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(scope+'/'+id)},key,plain);
 return {salt,iv,payload};
}
async function unseal(link:string,id:string,box:Box){
 const key=await derive(link,box.salt,scope);
 return crypto.subtle.decrypt({name:'AES-GCM',iv:box.iv,additionalData:encode(scope+'/'+id)},key,box.payload);
}
async function openCatalog(link:string,box?:Box):Promise<Entry[]>{
 if(!box)return [];
 const plain=await unseal(link,head,box);
 return JSON.parse(new TextDecoder().decode(plain));
}

async function useDB<T>(link:string,fn:(db:IDBDatabase)=>Promise<T>):Promise<T>{
 if(!link)throw new VaultError('请先打开团队计划。');
 let db:IDBDatabase|undefined;
 try{
  const tenant=await crypto.subtle.digest('SHA-256',encode(scope+'/'+link));
  db=await new Promise<IDBDatabase>((resolve,reject)=>{
   const req=indexedDB.open(scope+'/'+b64(new Uint8Array(tenant)),1);
   req.onupgradeneeded=()=>{req.result.createObjectStore(index);req.result.createObjectStore(data)};
   req.onerror=()=>reject(req.error);
   let blocked=false;
   req.onblocked=()=>{blocked=true;reject(new VaultError('请关闭其他工作计划页面后重试。'))};
   req.onsuccess=()=>{
    if(blocked){req.result.close();return}
    req.result.onversionchange=()=>req.result.close();
    resolve(req.result);
   };
  });
  return await fn(db);
 }catch(e){
  if(e instanceof VaultError)throw e;
  if(e instanceof DOMException&&e.name==='QuotaExceededError')
   throw new VaultError('浏览器可用空间不足，请先在本机备份并移除不需要的附件。');
  throw new VaultError('无法读写本机附件，请检查浏览器存储权限并重试。');
 }finally{db?.close()}
}

// Reading the catalog never loads file bytes. A download reads only the chosen file.
function read(db:IDBDatabase,id?:string){
 return new Promise<{catalog?:Box;file?:Box}>((resolve,reject)=>{
  const tx=db.transaction(id?[index,data]:[index],'readonly');
  const catalog=tx.objectStore(index).get(head);
  const file=id?tx.objectStore(data).get(id):undefined;
  tx.oncomplete=()=>resolve({catalog:catalog.result,file:file?.result});
  tx.onabort=()=>reject(tx.error);
 });
}
export async function listFiles(link:string):Promise<FileMeta[]>{
 return useDB(link,async db=>{
  const rows=await openCatalog(link,(await read(db)).catalog);
  return rows.map(({type,modified,...info})=>info);
 });
}
export async function getFile(link:string,meta:FileMeta):Promise<File>{
 return useDB(link,async db=>{
  const {catalog,file}=await read(db,meta.id);
  const item=(await openCatalog(link,catalog)).find(i=>i.id===meta.id&&i.jobId===meta.jobId);
  if(!file||!item)throw new VaultError('这份本机附件已移除，请刷新后查看。');
  const content=await unseal(link,item.id,file);
  return new File([content],item.name,{type:item.type,lastModified:item.modified});
 });
}

// Encrypt outside the transaction. Compare the catalog's random salt inside the
// same write transaction as every file mutation, so two tabs cannot lose edits.
function replace(db:IDBDatabase,expected:Box|undefined,next:Box,added:Map<string,Box>,removed:Set<string>){
 return new Promise<boolean>((resolve,reject)=>{
  const tx=db.transaction([index,data],'readwrite');
  const ledger=tx.objectStore(index),files=tx.objectStore(data);
  const req=ledger.get(head);
  let updated=false;
  tx.onabort=()=>reject(tx.error);
  tx.oncomplete=()=>resolve(updated);
  req.onsuccess=()=>{
   const current:Box|undefined=req.result;
   if((current&&b64(current.salt))!==(expected&&b64(expected.salt)))return;
   removed.forEach(id=>files.delete(id));
   added.forEach((box,id)=>files.add(box,id));
   ledger.put(next,head);
   updated=true;
  };
 });
}

export async function commitFiles(link:string,jobId:string,added:NewFile[],removed:FileMeta[]):Promise<void>{
 if(!added.length&&!removed.length)return;
 if(!jobId||removed.some(m=>m.jobId!==jobId))throw new VaultError('请核对附件所属的工作事项。');
 for(const {file} of added){
  if(!file.name.trim()||!file.size)throw new VaultError('请选择有内容的文件。');
  if(file.size>20*MB)throw new VaultError('单个附件不能超过 20 MB。');
 }
 const remove=new Set(removed.map(m=>m.id)),boxes=new Map<string,Box>();
 const entries=added.map(({file,slot,label})=>({
  id:crypto.randomUUID(),jobId,slot,label,name:file.name,size:file.size,type:file.type,modified:file.lastModified
 }));
 await useDB(link,async db=>{
  for(let attempt=0;attempt<5;attempt++){
   const {catalog}=await read(db);
   const rows=await openCatalog(link,catalog);
   if(rows.filter(m=>m.jobId===jobId&&remove.has(m.id)).length!==remove.size)
    throw new VaultError('本机附件已变化，请重新打开该事项。');
   const next=[...rows.filter(m=>!remove.has(m.id)),...entries];
   if(next.filter(m=>m.jobId===jobId).length>10)throw new VaultError('每个事项最多保存 10 个本机附件。');
   if(next.reduce((n,m)=>n+m.size,0)>256*MB)throw new VaultError('本机附件总量不能超过 256 MB。');
   for(const [i,{id}] of entries.entries()){
    if(!boxes.has(id))boxes.set(id,await seal(link,id,await added[i].file.arrayBuffer()));
   }
   const sealed=await seal(link,head,encode(JSON.stringify(next)).buffer);
   if(await replace(db,catalog,sealed,boxes,remove))return;
  }
  throw new VaultError('其他页面正在修改本机附件，请稍后重试。');
 });
}
