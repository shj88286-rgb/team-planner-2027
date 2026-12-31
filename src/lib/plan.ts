export const people = ['','','',''];
export const personOrder=[3,1,2,0];
// A pending assignment is a status, never a member of the shared roster.
export const UNASSIGNED=-1;
export const ownerOptions=[...personOrder,UNASSIGNED];
export const ownerName=(i:number)=>i===UNASSIGNED?'待分配':people[i];
export const color=(i:number)=>i===UNASSIGNED?'#68798d':['#8366ad','#4276c4','#16867b','#be6436'][i]||'#547491';
export const kinds = {routine:'常规工作',project:'专项工作',urgent:'临时工作',meeting:'会议活动'};
export type Kind=keyof typeof kinds;
export type DocLink={name:string;url:string};
export const maxDocs=3;
// Allow KDocs shares and the read-only attachment viewer. A sheet can contain many files.
export function docId(url:string){
 if(typeof url!=='string'||url.length>256||/\s/.test(url))return '';
 const file=/^https:\/\/www\.kdocs\.cn\/office\/(?:s|f)\/([a-zA-Z0-9_-]{5,80})\?sub_file_id=([a-zA-Z0-9_-]{5,80})&attachment_store_type=upload_ks3&disablePlugins&readonly$/.exec(url);
 if(file)return 'file:'+file[1]+':'+file[2];
 return /^https:\/\/(?:www\.)?kdocs\.cn\/l\/([a-zA-Z0-9_-]{5,80})(?:\?R=[A-Za-z0-9_+\/=%-]{1,128})?$/.exec(url)?.[1]||'';
}
export function validDocs(links:DocLink[]){
 return Array.isArray(links)&&links.length<=maxDocs&&links.every(v=>v&&typeof v.name==='string'&&!!v.name.trim()&&v.name.length<=60&&!/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/.test(v.name)&&!!docId(v.url))
   &&new Set(links.map(v=>docId(v.url))).size===links.length;
}
export type Part={id:string;title:string;who:number;date:string;end:string};
export type Occ={job:Job;start:string;end:string;key:string;part?:Part};
export type ViewProps={jobs:Job[];all:Job[];events:Occ[];date:string;onDate:(date:string)=>void;onEdit:(job:Job,occ?:Occ)=>void;onAdd:(date:string)=>void;onMove:(occ:Occ,start:string,end:string)=>void;busy:boolean};
// Older viewers whitelist keys in patch. Keep deadline overrides beside it
// so an older tab can still open a series edited by a newer one.
type Details={source?:string;issued?:string;due?:string;remind?:number|null};
type Fields=Omit<Partial<Job>,keyof Details>&Details;
type Variation={start?:string;end?:string;skip?:boolean;offset?:number;length?:number;patch?:Partial<Job>;details?:Details};
export type Scope='one'|'future'|'all';
export const freq = { daily:'每个工作日', weekly:'每周', monthly:'每月', quarter:'每季度', half:'每半年', annual:'每年',once:'指定日期',unset:'待排期' };
export type Frequency = keyof typeof freq;
export const modes = { 'first':'月初', 'mid':'15日', 'last':'月底', 'other':'其他日期', 'float':'待排期', 'receipt':'收到数据当天', 'third':'第 3 个工作日', 'fifth':'第 5 个工作日','press':'定稿前', 'qstart':'季初', 'qend':'季末', 'hstart':'期初', 'hend':'期末', 'choose':'自选或待定' };
export type Job = {
 links?:DocLink[];
 source?:string;issued?:string;due?:string;remind?:number;doneKeys?:string[];
 year?:number;owners?:number[];kind?:Kind;end?:string;parts?:Part[];startTime?:string;endTime?:string;place?:string;url?:string;
 pendingMonth?:number;months?:number[];
 moves?:Record<string,Variation>;exceptions?:Record<string,Variation>;
 id:string; rev:number; title:string; body:string; who:number; file:string; unit:'次'|'期'; freq:Frequency;
 rules:string[]; day:number; date:string; overrides:Record<string,string>; tentative:boolean;
};
export type Snapshot = { jobs:Job[]; people:string[]; unitName:string; department:string };
export const range=(n:number)=>Array.from({length:n},(_,i)=>i+1);
export const months=range(12);
export function monthLabel(selection?:number[]){
 if(!selection||selection.length===12)return '每月';
 const ordered=months.filter(m=>selection.includes(m));
 if(ordered.length===6&&ordered.every(m=>m%2===0))return '双月';
 if(ordered.length===6&&ordered.every(m=>m%2===1))return '单月';
 return ordered.join('、')+'月';
}

export const kindOf=(j:Job):Kind=>j.kind||(['once','unset'].includes(j.freq)?'project':'routine');
export const ownerIds=(j:Job)=>ownerOptions.filter(i=>(j.owners?.length?j.owners.includes(i):i===j.who)||j.parts?.some(p=>p.who===i));
export const yearOf=(j:Job)=>j.year??2027;
export const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
export const addDays=(s:string,n:number)=>new Date(Date.parse(s+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const delta=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
function realDay(s:unknown):s is string {
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith('0000'))return false;
 const t=Date.parse(s+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s;
}
export function remainingDays(due?:string,asOf=today()):number|undefined{
 return realDay(due)&&realDay(asOf)?delta(asOf,due):undefined;
}
export const wd=(m:number,d:number,y=2027)=>(new Date(Date.UTC(y,m-1,d)).getUTCDay()+6)%7;
export const days=(m:number,y=2027)=>range(new Date(Date.UTC(y,m,0)).getUTCDate());
// 国务院办公厅 2026、2027 年部分节假日安排。未公布的年份按周一至周五预排。
const rest:Record<number,number[][]>={2027:[[1,1,3],[2,5,13],[4,3,5],[5,1,5],[6,9,9],[9,15,15],[10,1,7]],2026:[[1,1,3],[2,15,23],[4,4,6],[5,1,5],[6,19,21],[9,25,27],[10,1,7]]};
const shifts:Record<number,string[]>={2027:['1-31','2-14','5-8','9-26','10-9'],2026:['1-4','2-14','2-28','5-9','9-20','10-10']};
export const holiday=(m:number,d:number,y=2027)=>(rest[y]||[]).some(([a,b,c])=>m===a&&d>=b&&d<=c);
export const extra=(m:number,d:number,y=2027)=>(shifts[y]||[]).includes(m+'-'+d);
export const work=(m:number,d:number,y=2027)=>extra(m,d,y)||(!holiday(m,d,y)&&wd(m,d,y)<5);
const cache=new Map<number,number[][]>();
export function businessFor(y:number){if(!cache.has(y))cache.set(y,[[],...months.map(m=>days(m,y).filter(d=>work(m,d,y)))]);return cache.get(y)!}
export const business=businessFor(2027);
export const iso=(m:number,d:number,y=2027)=>y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
export const valid=(s:string,y=Number(s?.slice?.(0,4)))=>!!s&&typeof s==='string'&&y>=2026&&y<=2036&&months.includes(+s.slice(5,7))&&days(+s.slice(5,7),y).includes(+s.slice(8))&&s===iso(+s.slice(5,7),+s.slice(8),y);
export const short=(s:string)=>s?(+s.slice(5,7))+'月'+(+s.slice(8))+'日':'待排期';
export const dayName=(m:number,d:number,y=2027)=>'周'+'一二三四五六日'[wd(m,d,y)];
export const span=(j:Job)=>j.freq==='quarter'?3:j.freq==='half'?6:j.freq==='annual'?12:1;
export const period=(j:Job,m:number)=>Math.ceil(m/span(j));
// Completion follows the original occurrence through a drag, not the
// calendar cell it lands in. A single slot per period can also be undated.
function doneKey(j:Job,o:Occ){
 if(o.part)return 'part:'+o.part.id;
 if(['once','unset','annual'].includes(j.freq))return 'single';
 if(j.rules.length===1&&!j.rules.includes('receipt')&&['monthly','quarter','half'].includes(j.freq)&&valid(o.key))
   return 'p:'+period(j,+o.key.slice(5,7));
 return o.key;
}
export function isDone(j:Job,o:Occ):boolean{
 return !!j.doneKeys&&(j.doneKeys.includes(doneKey(j,o))||!!o.part&&j.doneKeys.includes('single'));
}
export function setDone(j:Job,o:Occ,value:boolean):Job{
 if(isDone(j,o)===value)return j;
 const keys=new Set(j.doneKeys),key=doneKey(j,o);
 if(value)keys.add(key);
 else{
   keys.delete(key);
   if(o.part&&keys.delete('single'))for(const part of j.parts||[])if(part.id!==o.part.id)keys.add('part:'+part.id);
 }
 return {...j,doneKeys:keys.size?[...keys].sort():undefined};
}
export function periodLabel(j:Job,n:number){return span(j)===3?'第'+'一二三四'[n-1]+'季度':span(j)===6?['上半年','下半年'][n-1]:span(j)===12?'全年':n+'月'}
export function bounds(j:Job,n:number){const m=span(j)*n,y=yearOf(j);return {min:iso(m-span(j)+1,1,y),max:iso(m,days(m,y).length,y)}}
export const origin=(j:Job,jobs:Job[])=>j.rules.includes('receipt')?jobs.find(x=>x.id==='seed0'&&yearOf(x)===yearOf(j))||j:j;
function baseDates(j:Job,m:number,jobs:Job[]=[]):number[]{
 const z=origin(j,jobs),y=yearOf(z),w=businessFor(y)[m],k=z.rules[0],idx=period(z,m);
 if(z.freq==='daily')return w;
 if(z.freq==='weekly')return w.filter(d=>z.rules.includes(String(wd(m,d,y)+1)));
 if(z.freq==='unset')return [];
 if(z.freq==='once'||z.freq==='annual')return valid(z.date)&&+z.date.slice(5,7)===m?[+z.date.slice(8)]:[];
 if(Object.hasOwn(z.overrides,idx)){
  const x=z.overrides[idx];
  return x&&+x.slice(5,7)===m?[+x.slice(8)]:[];
 }
 if(span(z)>1){
  if(k==='choose')return [];
  return k.endsWith('start')?((m-1)%span(z)===0?[w[0]]:[]):(m%span(z)===0?[w[w.length-1]]:[]);
 }
 const map:Record<string,number>={first:w[0],mid:w.find(x=>x>=15)!,last:w[w.length-1],third:w[2],fifth:w[4],press:w.find(x=>x>=20)!,other:w.find(x=>x>=z.day)||w[w.length-1]};
 return Array.from(new Set(z.rules.map(k=>map[k]).filter(Boolean))).sort((a,b)=>a-b);
}
function basePending(j:Job,m:number,jobs:Job[]=[]){
 const z=origin(j,jobs);
 if(!['quarter','monthly','half'].includes(z.freq))return false;
 const v=z.overrides[period(z,m)];
 return v!==undefined?!v:['float','choose','receipt'].includes(z.rules[0]);
}
// Pending periods have no actual date. Use their period end for ordering
// series changes, including older exceptions saved with a p:N key.
const referenceDate=(j:Job,key:string)=>key.startsWith('p:')?bounds(j,+key.slice(2)).max:key;
const fieldsOf=(row?:Variation):Fields=>({...row?.patch,...row?.details});
function withFields(row:Variation,{source,issued,due,remind,...patch}:Fields):Variation{
 const details=Object.fromEntries(Object.entries({source,issued,due,remind}).filter(([,v])=>v!==undefined));
 return {...row,patch,details:Object.keys(details).length?details:undefined};
}
function applyFields(j:Job,fields:Fields):Job{
 const {remind,...rest}=fields;
 // A null reminder in a scoped override explicitly disables the inherited value.
 return {...j,...rest,...(remind===undefined?{}:{remind:remind??undefined})};
}

export function occurrences(j:Job,all:Job[]=[]):Occ[]{
 const z=origin(j,all),y=yearOf(j);
 let base:Occ[]=[];
 if(z!==j)base=occurrences(z,all).map(o=>({...o,job:j}));
 else if(j.freq==='unset')base.push({job:j,start:'',end:'',key:j.pendingMonth?'p:'+j.pendingMonth:'unset'});
 else for(const m of months){
  if(j.freq==='monthly'&&j.months&&!j.months.includes(m))continue;
  for(const d of baseDates(j,m,all)){
   const start=iso(m,d,y),end=(j.freq==='once'||j.freq==='annual')&&j.end?j.end:start;
   base.push({job:j,start,end,key:start});
  }
  if((m-1)%span(j)===0&&basePending(j,m,all))base.push({job:j,start:'',end:'',key:'p:'+period(j,m)});
 }
 if(!j.moves&&!j.exceptions)return base;
 const edits=Object.entries(j.exceptions||{}).map(([key,v])=>[referenceDate(z,key),v] as const).sort(([a],[b])=>a.localeCompare(b));
 const out:Occ[]=[];
 for(const o of base){
  const patch:Fields={};
  let start=o.start,end=o.end,skip=false,offset=0,length:number|undefined;
  // Undated periods participate in series edits without acquiring a made-up date.
  const reference=referenceDate(z,o.key);
  for(const [key,v] of edits){if(key>reference)continue;
    Object.assign(patch,v.patch,v.details);skip=skip||!!v.skip;
    if(v.offset!==undefined)offset=v.offset;
    if(v.length!==undefined)length=v.length;
  }
  if(start&&offset){start=addDays(start,offset);end=addDays(end,offset)}
  if(start&&length!==undefined)end=addDays(start,length);
  const single=j.moves?.[o.key];
  if(single){Object.assign(patch,single.patch,single.details);if(single.start)start=single.start;if(single.end)end=single.end;skip=skip||!!single.skip}
  if(skip||(start&&(!valid(start,y)||!valid(end,y)||start>end)))continue;
  out.push({...o,job:Object.keys(patch).length?applyFields(j,patch):j,start,end});
 }
 return out.sort((a,b)=>a.start.localeCompare(b.start))
}
// Keep an occurrence in its original period even after a move across months.
export function periodOccurrence(j:Job,n:number,planned=occurrences(j)){
 const {min,max}=bounds(j,n);
 return planned.find(o=>o.key==='p:'+n||(o.key>=min&&o.key<=max));
}
export function changePeriodDate(j:Job,n:number,start:string):Job{
 const {min,max}=bounds(j,n),o=periodOccurrence(j,n);
 if(!o)throw Error('该期安排已取消');
 if(start===o.start)return j;
 if(start&&(!valid(start,yearOf(j))||start<min||start>max))throw Error('请安排在'+periodLabel(j,n)+'内');
 if(start&&o.start&&(j.exceptions||j.moves?.[o.key]||j.moves?.[start])){
   // A date edit must not change the key of an existing exception or
   // reapply an earlier series shift to the user's chosen date.
   return changeOcc(j,o,start,addDays(start,delta(o.start,o.end)),'one');
 }
 if(start&&!o.start)return changeOcc(j,o,start,start,'one');
 const overrides={...j.overrides,[n]:start};
 if(!start&&(j.moves?.[o.key]||j.exceptions)){
   const moves={...j.moves};
   delete moves[o.key];
   moves['p:'+n]=withFields({length:delta(o.start,o.end)},changedFields(j,o.job));
   return {...j,overrides,moves};
 }
 return {...j,overrides};
}
export function datesFor(j:Job,m:number,jobs:Job[]=[]){return occurrences(j,jobs).filter(o=>o.start&&+o.start.slice(5,7)===m).map(o=>+o.start.slice(8))}
export function pending(j:Job,m:number,jobs:Job[]=[]){return occurrences(j,jobs).some(o=>!o.start&&(o.key==='unset'||o.key==='p:'+period(origin(j,jobs),m)))}
export function count(j:Job,m:number,jobs:Job[]=[]){return datesFor(j,m,jobs).length+Number(span(j)===1&&pending(j,m,jobs))}
export function total(j:Job,jobs:Job[]=[]){return occurrences(j,jobs).length}
export function timing(j:Job,jobs:Job[]=[]):[string,string]{
 const r=j.rules,k=r[0],f=j.freq;
 if(k==='receipt'){const src=origin(j,jobs);return [src===j?'按需':timing(src,jobs)[0],'收到数据当天']}
 if(f==='daily')return ['每个工作日','含调休上班日'];
 if(f==='unset')return [j.pendingMonth?j.pendingMonth+'月待排期':'待排期',''];
 if(f==='annual')return ['每年一次',short(j.date)+(j.end&&j.end!==j.date?'至'+short(j.end):'')];
 if(f==='once')return [short(j.date)+(j.end&&j.end!==j.date?'至'+short(j.end):''),j.startTime?j.startTime+(j.endTime?'–'+j.endTime:''):''];
 if(f==='weekly')return ['每周'+['','一次','两次','三次','四次','五次'][r.length],r.map(i=>'周'+'一二三四五'[+i-1]).join('、')];
 if(span(j)>1){
  const open=range(12/span(j)).filter(i=>basePending(j,i*span(j))).length;
  return [freq[f]+'一次',k==='choose'?(open===12/span(j)?'待排期':open?open+' 次待定':'按期指定'):({qstart:'季初',qend:'季末',hstart:'1月、7月初',hend:'6月、12月底'} as Record<string,string>)[k]];
 }
 const names:Record<string,string>={...modes,other:j.day+'日',press:'定稿前',float:Object.values(j.overrides).some(Boolean)?'按月安排':'待排期'};
 const pos:Record<string,number>={first:0,mid:15,last:32,other:j.day};
 const label=r.slice().sort((a,b)=>pos[a]-pos[b]).map(x=>names[x]).join('、');
 if(j.months&&j.months.length<12){
  const title=monthLabel(j.months);
  if(k!=='float')return [title,label];
  const slots=occurrences(j,jobs),waiting=slots.filter(o=>!o.start).length;
  return [title,waiting===slots.length?'待排期':waiting?waiting+' 次待排期':'已排期'];
 }
 return ['每月'+['','一次','两次','三次','四次'][r.length],label];
}
export const options:Record<Frequency,string[]>={daily:['daily'],weekly:['1','2','3','4','5'],monthly:['first','mid','last','other','float','third','fifth','press'],quarter:['qstart','qend','choose'],half:['hstart','hend','choose'],once:['once'],annual:['annual'],unset:['unset']};
export function blank(who:number,m:number,d:number,year=2027):Job{return {year,id:'',rev:0,title:'',body:'',who,file:'',unit:'次',freq:'monthly',rules:['float'],date:iso(m,d,year),day:10,overrides:{},tentative:false}}
function validDetails({source,issued,due,remind}:Job){
 if(source!==undefined&&(typeof source!=='string'||source.length>80||/[\u0000-\u001f\u007f]/.test(source)))return false;
 if([issued,due].some(d=>d!==undefined&&d!==''&&!realDay(d))||issued&&due&&issued>due)return false;
 return remind===undefined||!!due&&Number.isInteger(remind)&&remind>=0&&remind<=3650;
}
export function validate(j:Job){
 if(!j||typeof j!=='object'||!ownerOptions.includes(j.who)||!['次','期'].includes(j.unit)||!Object.hasOwn(options,j.freq))return false;
 if(![j.title,j.body,j.file,j.id,j.date].every(x=>typeof x==='string')||!j.title.trim()||j.title.length>70||j.body.length>500||j.file.length>120||j.id.length>80||j.date.length>10)return false;
 if(!Number.isInteger(j.rev)||j.rev<0||typeof j.tentative!=='boolean'||!Number.isInteger(j.day)||j.day<1||j.day>31)return false;
 const y=yearOf(j);
 if(!Number.isInteger(y)||y<2026||y>2036||j.kind&&!Object.hasOwn(kinds,j.kind))return false;
 if(!validDetails(j))return false;
 if(j.doneKeys!==undefined&&(!Array.isArray(j.doneKeys)||j.doneKeys.length>512||new Set(j.doneKeys).size!==j.doneKeys.length||
   j.doneKeys.some(k=>typeof k!=='string'||!(k==='single'||/^part:.{1,100}$/.test(k)||/^p:(?:[1-9]|1[012])$/.test(k)||valid(k,y)))))return false;
 if(j.pendingMonth!==undefined&&(j.freq!=='unset'||!months.includes(j.pendingMonth)))return false;
 if(j.months!==undefined&&(j.freq!=='monthly'||!Array.isArray(j.months)||!j.months.length||j.months.length>12||new Set(j.months).size!==j.months.length||!j.months.every(m=>months.includes(m))))return false;
 if((j.freq==='once'||j.freq==='annual')&&!valid(j.date,y))return false;
 if(j.end&&(!valid(j.end,y)||j.end<j.date))return false;
 if(j.owners&&(!Array.isArray(j.owners)||j.owners.some(i=>!ownerOptions.includes(i))||
   (j.owners.length>0&&(!j.owners.includes(j.who)||(j.owners.includes(UNASSIGNED)&&j.owners.length>1)))))return false;
 if(j.parts&&(!Array.isArray(j.parts)||j.parts.some(p=>!p||!p.title?.trim()||!p.id||!ownerOptions.includes(p.who)||p.date&&!valid(p.date,y)||p.end&&(!valid(p.end,y)||p.end<p.date))))return false;
 if(j.url&&!/^https?:\/\//i.test(j.url))return false;
 if(j.links!==undefined&&!validDocs(j.links))return false;
 if([j.startTime,j.endTime,j.url,j.place].some(v=>v!==undefined&&(typeof v!=='string'||v.length>2048)))return false;
 const detailEdits:{date:string;details:Details;single:boolean}[]=[];
 for(const d of [j.moves,j.exceptions])if(d)for(const [key,row] of Object.entries(d)){
   if(!(valid(key,y)||/^p:(?:[1-9]|1[012])$/.test(key))||!row||typeof row!=='object'||row.start&&!valid(row.start,y)||row.end&&!valid(row.end,y)||row.offset!==undefined&&(!Number.isInteger(row.offset)||Math.abs(row.offset)>366))return false;
   if(row.patch&&(!Object.keys(row.patch).every(k=>modifiable.includes(k))||!validate({...j,...row.patch,moves:undefined,exceptions:undefined})))return false;
   if(row.details!==undefined){
     if(!row.details||typeof row.details!=='object'||Array.isArray(row.details)||!Object.keys(row.details).every(k=>['source','issued','due','remind'].includes(k)))return false;
     detailEdits.push({date:referenceDate(j,key),details:row.details,single:d===j.moves});
   }
 }
 // Validate each effective deadline, including inherited changes from earlier periods.
 let inherited=j;
 for(const edit of detailEdits.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.single)-Number(b.single))){
   const effective=applyFields(inherited,edit.details);
   if(!validDetails(effective))return false;
   if(!edit.single)inherited=effective;
 }
 if(!Array.isArray(j.rules)||!j.rules.length||new Set(j.rules).size!==j.rules.length||!j.rules.every(k=>typeof k==='string'&&(options[j.freq].includes(k)||(j.freq==='monthly'&&j.id==='seed1'&&k==='receipt'))))return false;
 if(j.rules.length>1&&j.freq!=='weekly'&&!j.rules.every(k=>['first','last','mid','other'].includes(k)))return false;
 if(!j.overrides||Array.isArray(j.overrides)||typeof j.overrides!=='object')return false;
 return Object.entries(j.overrides).every(([n,x])=>{
  if(!range(12/span(j)).map(String).includes(n))return false;
  const {min,max}=bounds(j,+n);
  return x===''||(valid(x)&&x>=min&&x<=max);
 });
}

const modifiable=['who','owners','title','body','kind','unit','file','startTime','endTime','place','url','links'];
function changedFields(original:Job,values:Job){
 const patch:Fields={};
 for(const k of ['source','issued','due'] as const)if((original[k]||'')!==(values[k]||''))patch[k]=values[k]||'';
 if(original.remind!==values.remind||patch.due==='')patch.remind=values.remind??null;
 for(const name of modifiable){
   if(name==='who'||name==='owners')continue;
   if(name==='links'){
     // An empty array removes inherited links from a single occurrence.
     if(JSON.stringify(original.links||[])!==JSON.stringify(values.links||[]))patch.links=values.links||[];
     continue;
   }
   const k=name as keyof Job;
   if((values[k]??'')!==(original[k]??''))Object.assign(patch,{[name]:values[k]??''});
 }
 // Treat a single owner and the optional multi-owner list as one assignment.
 const old=original.owners?.length?original.owners:[original.who];
 const ids=values.owners?.length?values.owners:[values.who];
 const same=JSON.stringify(ids)===JSON.stringify(old);
 if(values.who!==original.who||!same){
   const next=same?[values.who]:ids;
   patch.who=next[0];patch.owners=[...next];
 }
 return patch;
}
// Remove only superseded fields. Dates, cancellations, and unrelated
// changes must survive both series-wide and "from here" edits.
function clearFields(j:Job,fields:Fields,from=''):Job{
 const names=Object.keys(fields) as (keyof Job)[];
 if(!names.length)return j;
 const clear=(rows:Job['moves'])=>{
   if(!rows)return rows;
   const copy={...rows};
   for(const [key,row] of Object.entries(rows)){
     const patch=fieldsOf(row);
     if(referenceDate(j,key)<from||!names.some(name=>Object.hasOwn(patch,name)))continue;
     for(const name of names)delete patch[name];
     copy[key]=withFields(row,patch);
   }
   return copy;
 };
 return {...j,moves:clear(j.moves),exceptions:clear(j.exceptions)};
}
export function changeSeriesValues(original:Job,values:Job):Job{
 return clearFields(values,changedFields(original,values));
}
export function changeOcc(job:Job,occ:Occ,start:string,end:string,scope:Scope,del=false,values?:Job):Job{
 const y=yearOf(job);
 const waiting=!start&&!end&&!occ.start&&occ.key.startsWith('p:')&&!['once','unset','annual'].includes(job.freq);
 if(!del&&!waiting&&(!valid(start,y)||!valid(end,y)||start>end))throw Error('请选择本年度内的有效日期');
 if(occ.part){
  const parts=job.parts?.map(p=>p.id===occ.part!.id?{...p,date:start,end}:p);
  const dates=parts?.flatMap(p=>[p.date,p.end]).filter(Boolean).sort()||[];
  if(job.freq==='unset'&&dates.length)return {...job,pendingMonth:undefined,parts,freq:'once',rules:['once'],date:dates[0],end:dates.at(-1)};
  return {...job,parts,date:start<job.date?start:job.date,end:end>(job.end||job.date)?end:job.end};
 }
 const offset=!del&&occ.start?delta(occ.start,start):0;
 if(['once','unset','annual'].includes(job.freq)){
   const moving=!!offset&&occ.end&&delta(occ.end,end)===offset;
   const parts=moving?job.parts?.map(p=>({...p,date:p.date?addDays(p.date,offset):'',end:p.end?addDays(p.end,offset):''})):job.parts;
   if(parts?.some(p=>p.date&&(p.date<start||(p.end||p.date)>end)))throw Error('请先调整超出时间范围的子任务');
   return {...job,pendingMonth:undefined,parts,date:start,end,freq:job.freq==='annual'?'annual':'once',rules:job.freq==='annual'?['annual']:['once']};
 }
 if(!del&&start&&!occ.start&&occ.key.startsWith('p:')){
   if(values)job=changeOcc(job,occ,'','',scope,false,values);
   const n=Number(occ.key.substring(2)),{min,max}=bounds(job,n);
   if(start<min||start>max)throw Error('请安排在'+periodLabel(job,n)+'内');
   const assigned={...job,overrides:{...job.overrides,[n]:start}};
   if(job.rules.includes('receipt'))return {...job,moves:{...job.moves,[occ.key]:{...job.moves?.[occ.key],start,end}}};
   const pendingMove=job.moves?.[occ.key];
   if(start===end&&!job.exceptions&&!pendingMove)return assigned;
   const moves={...job.moves};
   if(pendingMove?.length&&start===end)end=addDays(start,pendingMove.length);
   if(!valid(end,y))throw Error('请选择本年度内的有效日期');
   delete moves[occ.key];
   moves[start]=withFields({...moves[start],start,end},fieldsOf(pendingMove));
   return {...assigned,moves};
 }
 const patch=values&&!del?changedFields(occ.job,values):{};
 const retime=!del&&(occ.start!==start||occ.end!==end);
 if(scope==='one'){
   const v=job.moves?.[occ.key];
   const row=del?{skip:true}:withFields({...v,...(retime?{start,end}:{})},{...fieldsOf(v),...patch});
   return {...job,moves:{...job.moves,[occ.key]:row}};
 }
 const k=scope==='all'?iso(1,1,y):referenceDate(job,occ.key);
 const clean=clearFields(job,patch,k);
 const exceptions={...clean.exceptions},moves={...clean.moves};
 const anchor=exceptions[k];
 const row:Variation=del?{skip:true}:withFields({...anchor},{...fieldsOf(anchor),...patch});
 // Changing only text or ownership must not change any date or duration.
 if(retime){
   const prev=Object.entries(exceptions).filter(([d,v])=>referenceDate(job,d)<=k&&v.offset!==undefined).sort(([a],[b])=>referenceDate(job,b).localeCompare(referenceDate(job,a)))[0]?.[1];
   if(offset)row.offset=(prev?.offset||0)+offset;
   const length=delta(start,end),resized=length!==delta(occ.start,occ.end);
   if(resized)row.length=length;
   for(const [d,v] of Object.entries(exceptions))if(referenceDate(job,d)>k){
     if(offset&&v.offset!==undefined)exceptions[d]={...v,offset:v.offset+offset};
     if(resized&&v.length!==undefined)exceptions[d]={...exceptions[d],length};
   }
 }
 // Apply the requested changes to the selected occurrence even if it already
 // had its own override. Preserve its unrelated fields.
 const local=moves[occ.key];
 if(!del&&local){
   const next={...local};
   if(retime&&(local.start||local.end)){next.start=start;next.end=end}
   moves[occ.key]=local.patch||local.details?withFields(next,{...fieldsOf(local),...patch}):next;
 }
 exceptions[k]=row;
 const next={...job,moves,exceptions};
 if(!del&&occurrences(next).length<occurrences(job).length&&!job.rules.includes('receipt'))throw Error('批量调整将跨出本年度，请改为仅调整本次');
 return next;
}

// Keep compatibility with older encrypted snapshots without bringing their document URLs into a new task.
export function withoutDocs(j:Job):Job{
 if(!j.links&&![...Object.values(j.moves||{}),...Object.values(j.exceptions||{})].some(v=>v.patch?.links))return j;
 const out=structuredClone(j);delete out.links;
 for(const rows of [out.moves,out.exceptions])for(const v of Object.values(rows||{}))if(v.patch)delete v.patch.links;
 return out;
}
