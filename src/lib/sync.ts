import {derive,from64,b64,AccessError,RejectedChange,remember} from './edition';
import {displayJobs,queueChange,validChanges,type Change} from './pending';
import {addNew,loadLive,decide,writeLive,detach,choose,type Remote,type Choice,type Head} from './live';
import {validate,type Job,type Snapshot} from './plan';
const scope='team-planner-2027/pending/v2';
const enc=(txt:string)=>new TextEncoder().encode(txt);
export type PendingState={items:Change[];reasons:Record<string,string>};
export type Operation={batch:Job[]}|{job:Job;del:boolean;prior:string}|{choice:Choice}|{remove:string}|{replace:string;rev:number};
export type Result=PendingState&{data:Snapshot;online:boolean;applied:number;local:boolean;forks:Head[][]};
const names=new Map<string,Promise<string>>();
export function storageName(link:string){
 if(!names.has(link))names.set(link,crypto.subtle.digest('SHA-256',enc(scope+link)).then(id=>scope+':'+b64(new Uint8Array(id))));
 return names.get(link)!;
}
export async function readDrafts(link:string){
 const name=await storageName(link);
 let text='';
 try{text=localStorage.getItem(name)||''}catch{return []}
 if(!text)return [];
 try{
  const {iv,salt,box}=JSON.parse(text);
  const k=await derive(link,from64(salt),scope);
  const value=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:enc(scope)},k,from64(box));
  const items=JSON.parse(new TextDecoder().decode(value));
  if(validChanges(items))return items;
 }catch{}
 throw Error('本机待同步的记录无法读取。请保留浏览器数据，换一个浏览器打开协作链接。');
}
async function persist(link:string,items:Change[]){
 if(!validChanges(items))throw Error('请核对工作事项、负责人和日期。');
 const name=await storageName(link);
 try{
  if(!items.length){localStorage.removeItem(name);return}
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const k=await derive(link,salt,scope);
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc(scope)},k,enc(JSON.stringify(items)));
  localStorage.setItem(name,JSON.stringify({iv:b64(iv),salt:b64(salt),box:b64(new Uint8Array(bytes))}));
 }catch{throw Error('本机无法保存改动。请允许网站存储数据或退出无痕模式后再试。')}
}
function record(items:Change[],op:Operation){
 if('choice' in op)return items;
 if('batch' in op)return op.batch.reduce((a,j)=>{if(j.id||j.rev||!validate(j))throw Error('请核对导入内容');return queueChange(a,j)},items);
 if('remove' in op)return items.filter(c=>c.key!==op.remove);
 if('replace' in op)return items.map(c=>c.key===op.replace?{...c,key:crypto.randomUUID(),job:{...c.job,rev:op.rev}}:c);
 const {job,del}=op;
 if(!validate(job))throw Error('请核对工作事项、负责人和日期。');
 const pending=items.find(c=>c.job.id===job.id);
 if((pending?.key||'')!==op.prior)
  throw Error('另一页修改了这项工作，请返回并刷新。');
 return queueChange(items,job,del);
}
let previous=Promise.resolve();
async function exclusive<T>(name:string,fn:()=>Promise<T>):Promise<T>{
 if(globalThis.navigator?.locks)return navigator.locks.request(name,fn);
 const task=previous.then(fn,fn);previous=task.then(()=>{},()=>{});return task;
}
export async function synchronize(link:string,base:Snapshot|null,action?:Operation,noNetwork=false):Promise<Result>{
 return exclusive(await storageName(link),async()=>{
  let items=await readDrafts(link),data=base,applied=0,local=false,remote:Remote|undefined;
  const reasons:Record<string,string>={};
  if(action&&data&&!('choice' in action)){
   const next=record(items,action);
   await persist(link,next);
   local=next.length<items.length;
   items=next;
  }
  const result=(online:boolean):Result=>{
   if(!data)throw Error('暂时无法获取计划。请检查网络或完整链接。');
   return {items,reasons,data,online,applied,local,forks:remote?.forks||[]};
  };
  if(noNetwork)return result(false);
  try{
   remote=await loadLive(link);
   if(action&&'choice' in action)remote=await choose(link,remote,action.choice);
   data=remote.data;
  }catch(e){if(e instanceof AccessError||!data||(action&&'choice' in action))throw e;return result(false)}
  // Keep uploads small. Persist every verified group before sending the next one.
  const imports=items.filter(c=>c.op==='save'&&c.job.id.startsWith('local-')&&decide(c,remote!).kind==='ready');
  if(imports.length>1){
   for(let n=0;n<imports.length;n+=20){
    const part=imports.slice(n,n+20);
    try{
     remote=await addNew(link,remote,part);data=remote.data;
     await remember(link,{data,time:Date.now()});
     items=items.filter(c=>!part.includes(c));await persist(link,items);applied+=part.length;
    }catch(e){
     if(e instanceof AccessError)throw e;
     if(e instanceof RejectedChange){for(const c of part)reasons[c.key]=e.message;return result(true)}
     return result(false);
    }
   }
  }
  const rank=(c:Change)=>Number(c.op==='delete'&&c.job.id==='seed0');
  for(const change of items.slice().sort((a,b)=>rank(a)-rank(b))){
   const decision=decide(change,remote);
   if(decision.kind==='conflict'){
    const localId=change.job.id;
    const stored=localId.startsWith('local-')&&data.jobs.find(j=>j.id===localId.slice(6));
    if(stored){
     // The create may already have arrived while we were editing locally.
     const adjusted={...change,job:{...change.job,id:stored.id,rev:1}};
     const next=items.map(item=>item.key===change.key?adjusted:item);
     await persist(link,next);items=next;
    }
    reasons[change.key]=decision.message;continue;
   }
   if(decision.kind==='ready'){
    try{
     if(change.op==='delete'&&change.job.id==='seed0'&&items.some(c=>c.job.id==='seed1')){
      reasons[change.key]='请先核对关联事项的改动。';continue;
     }
     remote=await writeLive(link,remote,change);
     data=remote.data;
    }catch(e){
     if(e instanceof AccessError)throw e;
     if(e instanceof RejectedChange){reasons[change.key]=e.message;continue}
     return result(false);
    }
   }
   const next:Change[]=items.filter(c=>c.key!==change.key);
   await remember(link,{data,time:Date.now()});
   await persist(link,next);
   items=next;applied++;
  }
  await remember(link,{data,time:Date.now()});
  return result(true);
 });
}
export function projected(data:Snapshot,items:Change[]){
 const jobs=displayJobs(data.jobs,items);
 const source=data.jobs.find(j=>j.id==='seed0');
 if(!source||!items.some(c=>c.job.id==='seed0'&&c.op==='delete'))return jobs;
 return jobs.map(j=>j.id==='seed1'&&j.rules.includes('receipt')?detach(source,j):j);
}


