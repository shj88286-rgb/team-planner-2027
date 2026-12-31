import channel from './channel.json';
import {derive,original,b64,from64,AccessError,RejectedChange,validPlan} from './edition';
import {occurrences,validate,type Job,type Snapshot} from './plan';
import {prepare,type Change} from './pending';
import {unzlibSync} from 'fflate';

const scope='team-planner-2027/link/v3',payload='team-planner-2027/item/v3';
const enc=(s:string)=>new TextEncoder().encode(s);
const unbox=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
type Channel={ns:string;auth:string};
type Node={id:string;rev:number;time:number;created:number;job:Job|null;change:string};
export type Head=Node&{tag:string};
export type Remote={data:Snapshot;index:Map<string,Head[]>;forks:Head[][];basis:Map<string,Job>};
export type Choice={id:string;keep:string;tags:string[]};
const roots=new Map<string,Promise<{room:Channel;seed:Snapshot;cipher:CryptoKey}>>();
function connect(link:string){
 if(!roots.has(link))roots.set(link,(async()=>{
  const salt=from64(channel.salt);
  const [k,seed,cipher]=await Promise.all([derive(link,salt,scope),original(link),derive(link,salt,payload)]);
  if(!seed)throw new AccessError('协作链接无效，请核对完整链接。');
  const room=unbox(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(channel.iv),additionalData:enc(scope)},k,from64(channel.box))) as Channel;
  if(!/^p[a-f0-9]{32}$/.test(room.ns)||!room.auth)throw new AccessError('协作链接无效。');
  return {room,seed:seed.data,cipher};
 })());
 return roots.get(link)!;
}
// One additional encrypted collection. Existing entries stay at their
// original address, including the two linked monthly jobs.
const extraPath='series-27-a',extraPrefix='rs27-';
const inSeries=(id:string)=>id.startsWith(extraPrefix);
async function exchange(room:Channel,patch?:Record<string,string|null>,series=false){
 const controller=new AbortController();
 const cancel=setTimeout(()=>controller.abort(),12000);
 try{
  const resp=await fetch('https://mantledb.sh/v2/'+room.ns+'/'+(series?extraPath:'plan'),{
   method:patch?'PATCH':'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',
   signal:controller.signal,headers:{'X-Mantle-Key':room.auth,...(patch?{'Content-Type':'application/json'}:{})},
   body:patch?JSON.stringify(patch):undefined
  });
  if(resp.status===413||resp.status===403)throw new RejectedChange('共享空间已满或暂不可写，请保留本机改动。');
  if(!resp.ok)throw Error('同步服务暂时不可用。');
  return await resp.json();
 }finally{clearTimeout(cancel)}
}
const revision=()=>{const [lo,hi]=crypto.getRandomValues(new Uint32Array(2));return 2+lo+(hi&0x7ffff)*4294967296};
async function seal(cipher:CryptoKey,doc:Node,patch:Record<string,string|null>,base?:Job){
 const tag=crypto.randomUUID();
 const iv=crypto.getRandomValues(new Uint8Array(12));
 // Every revision stands alone relative to its immutable original. A cleared
 // field must never inherit the original value after the next refresh.
 let stored:unknown=doc;
 if(base&&doc.job){
  const job=doc.job;
  const keys=Object.keys({...base,...job}) as (keyof Job)[];
  const delta=Object.fromEntries(keys.filter(k=>JSON.stringify(base[k])!==JSON.stringify(job[k])).map(k=>[k,job[k]??null]));
  stored={...doc,job:undefined,delta};
 }
 const box=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc(payload+'/'+tag)},cipher,enc(JSON.stringify(stored)));
 patch[tag]=b64(iv)+b64(new Uint8Array(box));
}
async function decode(cipher:CryptoKey,tag:string,value:unknown,basis:Map<string,Job>):Promise<Head>{
 if(typeof value!=='string'||!/^[a-f0-9-]{36}$/.test(tag))throw Error('数据格式有误。');
 const record=unbox(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(value.slice(0,16)),additionalData:enc(payload+'/'+tag)},cipher,from64(value.slice(16)))) as Node&{delta?:Partial<Job>};
 if(record.delta){
   const base=basis.get(record.id);
   if(!base||record.job!==undefined)throw Error('找不到原始安排。');
   record.job=Object.fromEntries(Object.entries({...base,...record.delta}).filter(([,v])=>v!==null)) as Job;
   delete record.delta;
 }
 const {job,id,rev,created,time,change}=record;
 if(typeof id!=='string'||!id||!Number.isSafeInteger(rev)||rev<=1||!Number.isSafeInteger(created)||!Number.isSafeInteger(time)||!change||
    (job!==null&&(!validate(job)||job.id!==id||job.rev!==rev)))throw Error('请检查同步记录。');
 return {...record,tag};
}
// The original rows in the collection are one encrypted snapshot. Subsequent
// edits and removals use the same independently versioned records as other jobs.
async function readSeries(cipher:CryptoKey,box:unknown){
 if(typeof box!=='string')throw Error('工作计划未加载完整，请重试。');
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(box.slice(0,16)),additionalData:enc(payload+'/'+extraPath)},cipher,from64(box.slice(16)));
 const bytes=unzlibSync(new Uint8Array(plain),new Uint8Array(128*1024));
 const jobs:Job[]=JSON.parse(new TextDecoder().decode(bytes));
 if(!Array.isArray(jobs)||!jobs.length||new Set(jobs.map(j=>j.id)).size!==jobs.length||
    !jobs.every(j=>validate(j)&&j.rev===1&&inSeries(j.id)&&j.year===2027))throw Error('请核对常规工作记录。');
 return jobs;
}
// Fields are independent. Concurrent edits to the same revision leave both heads for review.
export async function loadLive(link:string):Promise<Remote>{
 const {room,seed,cipher}=await connect(link);
 const [raw,series]=await Promise.all([exchange(room),exchange(room,undefined,true)]);
 if(raw?.v!==3||series?.v!==3)throw Error('无法确认共享计划的版本。');
 const batch=await readSeries(cipher,series.base);
 const basis=new Map(batch.map(j=>[j.id,j]));
 const heads=await Promise.all([raw,series].flatMap((table,i)=>Object.keys(table).filter(t=>t!=='v'&&!(i&&t==='base')).map(async t=>{
  const h=await decode(cipher,t,table[t],basis);
  if(inSeries(h.id)!==!!i)throw Error('请检查同步记录。');
  return h;
 })));
 const index=new Map<string,Head[]>(),forks:Head[][]=[];
 for(const head of heads){
  const group=index.get(head.id)||[];
  group.push(head);index.set(head.id,group);
 }
 const rows=new Map([...seed.jobs,...batch].map((job,i)=>[job.id,{job,created:i}]));
 for(const [id,group] of index){
  group.sort((a,b)=>Number(!a.job)-Number(!b.job)||a.time-b.time||a.tag.localeCompare(b.tag));
  if(group.length>1)forks.push(group);
  const first=group[0];
  if(!first.job)rows.delete(id);
  else rows.set(id,{job:first.job,created:first.created});
 }
 const jobs=[...rows.values()].sort((a,b)=>a.created-b.created||a.job.id.localeCompare(b.job.id)).map(r=>r.job);
 const data={...seed,jobs};
 if(!validPlan(data))throw Error('工作安排未能通过检查。');
 return {data,index,forks,basis};
}
export function decide(change:Change,current:Remote){
 const local=change.job.id.startsWith('local-');
 const id=local?change.job.id.slice(6):change.job.id;
 const group=current.index.get(id)||[];
 if(group.some(row=>row.change===change.key))return {kind:'done'} as const;
 if(group.length>1)return {kind:'conflict',message:'同一项工作有不同版本，请先选择要保留的版本。'} as const;
 if(local&&group.length)return {kind:'conflict',message:'新增事项已同步过，请核对在线版本。'} as const;
 return prepare(change,current.data.jobs);
}
export async function choose(link:string,current:Remote,choice:Choice){
 const group=current.index.get(choice.id)||[];
 if(!group.some(g=>g.tag===choice.keep)||group.length!==choice.tags.length||!group.every(h=>choice.tags.includes(h.tag)))
  throw new RejectedChange('内容已变化，请刷新后重新选择。');
 const {room,cipher}=await connect(link);
 const patch:Record<string,string|null>=Object.fromEntries(group.map(h=>[h.tag,null]));
 const chosen=group.find(h=>h.tag===choice.keep)!;
 const rev=revision();
 let job=chosen.job&&{...chosen.job,rev};
 if(job?.rules.includes('receipt')&&!current.data.jobs.some(j=>j.id==='seed0')){
  const independent=group.find(g=>g.job&&!g.job.rules.includes('receipt'))?.job;
  if(!independent)throw new RejectedChange('请先选择独立的时间安排。');
  job=detach(independent,job);
 }
 await seal(cipher,{time:Date.now(),id:choice.id,change:crypto.randomUUID(),job,rev,created:chosen.created},patch,current.basis.get(choice.id));
 await exchange(room,patch,inSeries(choice.id));
 return loadLive(link);
}
export function detach(source:Job,other:Job):Job{
 // The follow-up inherits timing only. Never copy the supplier's title,
 // assignments, meeting details or other content overrides.
 const detached:Job={...other,freq:source.freq,rules:[...source.rules],day:source.day,date:source.date,tentative:source.tentative,overrides:{...source.overrides},end:source.end,pendingMonth:source.pendingMonth,months:source.months};
 if(!source.moves&&!source.exceptions)return detached;
 const exceptions={...other.exceptions},moves={...other.moves};
 let sourceOffset=0,ownOffset=0,ownLength:number|undefined;
 const keys=new Set([...Object.keys(source.exceptions||{}),...Object.keys(exceptions)]);
 for(const date of [...keys].sort()){
  const src=source.exceptions?.[date],own=other.exceptions?.[date];
  const combined={...own};
  if(src?.skip)combined.skip=true;
  sourceOffset=src?.offset??sourceOffset;
  ownOffset=own?.offset??ownOffset;
  ownLength=own?.length??ownLength;
  if(src?.offset!==undefined||own?.offset!==undefined)combined.offset=sourceOffset+ownOffset;
  if(src?.length!==undefined)combined.length=ownLength??src.length;
  if(Object.keys(combined).length)exceptions[date]=combined;
 }
 if(source.moves){
  const linked=occurrences(other,[{...source,id:'seed0'}]);
  const byKey=new Map(linked.map(o=>[o.key,o]));
  for(const [date,src] of Object.entries(source.moves)){
   const occurrence=byKey.get(date);
   if(src.skip)moves[date]={...moves[date],skip:true};
   else if(src.start||src.end)moves[date]=occurrence?
    {...moves[date],start:occurrence.start,end:occurrence.end}:{...moves[date],skip:true};
  }
 }
 if(Object.keys(moves).length)detached.moves=moves;
 if(Object.keys(exceptions).length)detached.exceptions=exceptions;
 return detached;
}
export async function writeLive(link:string,current:Remote,change:Change){
 const {room,seed,cipher}=await connect(link);
 const patch:Record<string,string|null>={};
 const time=Date.now();
 const save=async(j:Job,remove:boolean,key:string)=>{
  const id=j.id.replace(/^local-/,'');
  const prior=current.index.get(id)||[];
  if(prior.length>1)throw new RejectedChange('关联事项有多个版本，请先核对。');
  if(prior[0])patch[prior[0].tag]=null;
  const rev=revision(),s=inSeries(id)?seed.jobs.length+Number(id.slice(extraPrefix.length))-1:seed.jobs.findIndex(v=>v.id===id);
  const job=remove?null:{...j,id,rev};
  const created=prior[0]?.created??(s<0?time:s);
  await seal(cipher,{id,rev,created,time,change:key,job},patch,current.basis.get(id));
 };
 if(change.op==='delete'&&change.job.id==='seed0'){
  const linked=current.data.jobs.find(j=>j.id==='seed1'&&j.rules.includes('receipt'));
  if(linked)await save(detach(change.job,linked),false,crypto.randomUUID());
 }
 await save(change.job,change.op==='delete',change.key);
 await exchange(room,patch,inSeries(change.job.id.replace(/^local-/,'')));
 const next=await loadLive(link);
 if(decide(change,next).kind!=='done')throw Error('在线结果尚未确认。');
 return next;
}


// Only new, prevalidated items can enter this path. Existing keys are never removed.
export async function addNew(link:string,current:Remote,changes:Change[]){
 const {room,cipher}=await connect(link);
 const patch:Record<string,string|null>={},now=Date.now();
 await Promise.all(changes.map(async (c,i)=>{
   if(c.op!=='save'||!c.job.id.startsWith('local-')||decide(c,current).kind!=='ready')throw new RejectedChange('计划已更新，请重新核对');
   const id=c.job.id.slice(6),rev=revision();
   await seal(cipher,{id,rev,created:now+i,time:now,change:c.key,job:{...c.job,id,rev}},patch);
 }));
 await exchange(room,patch);
 const after=await loadLive(link);
 if(changes.some(c=>decide(c,after).kind!=='done'))throw Error('仍有待确认的更改');
 return after;
}

