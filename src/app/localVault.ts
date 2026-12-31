import {b64,derive} from '@/lib/edition';

export type LocalHandle=FileSystemFileHandle&{
 queryPermission?:(o:{mode:'read'})=>Promise<PermissionState>;
 requestPermission?:(o:{mode:'read'})=>Promise<PermissionState>;
};
export type FileMeta={id:string;name:string;size:number;jobId:string;slot:string;label:string;linked?:boolean};
export type NewFile={file:File;slot:string;label:string;handle?:LocalHandle};
type Entry=FileMeta&{type:string;modified:number};
type Box={salt:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;payload:ArrayBuffer};
const scope='team-planner-2027/local-files/v1';
const index='catalog',data='files',head='current';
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
   throw new VaultError('浏览器可用空间不足，无法保存附件关联。');
  throw new VaultError('无法读写本机附件，请检查浏览器存储权限并重试。');
 }finally{db?.close()}
}

// Listing never opens handles or requests permission. Older entries contain a sealed copy.
function read(db:IDBDatabase,id?:string){
 return new Promise<{catalog?:Box;file?:Box|LocalHandle}>((resolve,reject)=>{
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
const noPermission='未获读取权限，请允许读取或重新关联该文件。';
const notFound='原文件可能已移动、更名或删除，请重新关联。';
export async function currentFile(handle:LocalHandle):Promise<File>{
 try{
  const state=await handle.queryPermission?.({mode:'read'});
  if(state!=='granted'&&handle.requestPermission){
   if(await handle.requestPermission({mode:'read'})!=='granted')throw new VaultError(noPermission);
  }else if(state==='denied')throw new VaultError(noPermission);
  return await handle.getFile();
 }catch(e){
  if(e instanceof VaultError)throw e;
  if(e instanceof DOMException){
   if(['NotAllowedError','SecurityError','AbortError'].includes(e.name))throw new VaultError(noPermission);
   if(['NotFoundError','TypeMismatchError'].includes(e.name))throw new VaultError(notFound);
  }
  throw new VaultError('无法读取原文件，请检查文件是否可用或重新关联。');
 }
}
export async function getFile(link:string,meta:FileMeta):Promise<File>{
 return useDB(link,async db=>{
  const {catalog,file}=await read(db,meta.id);
  const item=(await openCatalog(link,catalog)).find(i=>i.id===meta.id&&i.jobId===meta.jobId);
  if(!item)throw new VaultError('这份本机附件已移除，请刷新后查看。');
  if(item.linked){
   if(!file||!('getFile' in file))throw new VaultError(notFound);
   const latest=await currentFile(file);
   if(latest.name!==item.name)throw new VaultError(notFound);
   return latest;
  }
  if(!file||!('payload' in file))throw new VaultError('找不到此前保存的本机附件。');
  const content=await unseal(link,item.id,file);
  return new File([content],item.name,{type:item.type,lastModified:item.modified});
 });
}

// Encrypt outside the transaction. Compare the catalog's random salt inside the
// same write transaction as every file mutation, so two tabs cannot lose edits.
function replace(db:IDBDatabase,expected:Box|undefined,next:Box,added:Map<string,LocalHandle>,removed:Set<string>){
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
   added.forEach((handle,id)=>files.add(handle,id));
   ledger.put(next,head);
   updated=true;
  };
 });
}

export async function commitFiles(link:string,jobId:string,added:NewFile[],removed:FileMeta[]):Promise<void>{
 if(!added.length&&!removed.length)return;
 if(!jobId||removed.some(m=>m.jobId!==jobId))throw new VaultError('请核对附件所属的工作事项。');
 const remove=new Set(removed.map(m=>m.id)),handles=new Map<string,LocalHandle>();
 const entries=added.map(({file,slot,label,handle})=>{
  if(!handle||handle.kind!=='file'||typeof handle.getFile!=='function'||handle.name!==file.name)
   throw new VaultError('请通过本机文件选择器重新关联文件。');
  const id=crypto.randomUUID();
  handles.set(id,handle);
  return {id,jobId,slot,label,linked:true,name:file.name,size:file.size,type:file.type,modified:file.lastModified};
 });
 await useDB(link,async db=>{
  for(let attempt=0;attempt<5;attempt++){
   const {catalog}=await read(db);
   const rows=await openCatalog(link,catalog);
   if(rows.filter(m=>m.jobId===jobId&&remove.has(m.id)).length!==remove.size)
    throw new VaultError('本机附件已变化，请重新打开该事项。');
   const next=[...rows.filter(m=>!remove.has(m.id)),...entries];
   const sealed=await seal(link,head,encode(JSON.stringify(next)).buffer);
   if(await replace(db,catalog,sealed,handles,remove))return;
  }
  throw new VaultError('其他页面正在修改本机附件，请稍后重试。');
 });
}
