import {useState,useEffect,useRef,useCallback,type DragEvent} from 'react';
import {CalendarDays,Rows3,GripVertical,Search,Plus,ChevronDown,ChevronUp,Link2,Check,X,ChevronLeft,Menu,CalendarClock as Clock,Repeat2,BriefcaseBusiness,ArrowUpRight,RotateCcw,Ellipsis,Upload,Download,Copy,CalendarClock,Video,ChevronRight,ArrowDownUp} from 'lucide-react';
import {PanelLeftClose,PanelLeftOpen,ArrowRight,Undo2,Paperclip,ShieldAlert} from 'lucide-react';
import {Editor,Select,Panel,scopes,DocAnchor} from './Editor';
import {docId,type DocLink} from '@/lib/plan';
import Calendar from './Calendar';

import {ImportDialog} from './Tools';
import {exportSheet} from '@/lib/files';
import {addDays,wd,people,ownerName,UNASSIGNED,ownerOptions,personOrder,ownerIds,color,kinds,kindOf,occurrences,months,yearOf,iso,days,short,today,changeOcc,period,periodLabel,origin,timing,blank,valid,validate,type Job,type Snapshot,type Occ,type Scope,type ViewProps} from '@/lib/plan';
import {SyncStatus,SyncNotices,WorkVersion} from './SnapshotView';
import {AccessError,parseInvite,bestCopy,clearSaved} from '@/lib/edition';
import {saveDevice,forgetDevice} from './trusted';
import {MonitorCheck,LogOut} from 'lucide-react';
import {projected,synchronize,readDrafts,type Operation} from '@/lib/sync';
import {sameJob,type Change} from '@/lib/pending';
import type {Head} from '@/lib/live';
const cols={title:'工作事项',body:'工作内容',time:'工作时间',who:'负责人'};
type Col=keyof typeof cols;
const standard=Object.keys(cols) as Col[];

const sizes={title:'minmax(160px,1.55fr)',body:'minmax(195px,3.2fr)',time:'minmax(125px,1.35fr)',who:'minmax(92px,1fr)'};
type Scale='年'|'季'|'月'|'周';
const years=Array.from({length:11},(_,i)=>2026+i);
const dateNow=today();
const urlParams=new URLSearchParams(location.search||(!location.hash&&history.state?.planView)||'');
const dateParam=urlParams.get('date')||'';
const initial=valid(dateParam)?dateParam:dateNow<'2026-01-01'?'2026-01-01':dateNow>'2036-12-31'?'2036-12-31':dateNow;
const views={year:'年',quarter:'季',month:'月',week:'周'} as const;
const initialScale=views[urlParams.get('scale') as keyof typeof views];
function pagePath(tab:number,date:string,scale:Scale){
 const params=new URLSearchParams();
 if(urlParams.has('v'))params.set('v',urlParams.get('v')!);
 params.set('date',date);
 if(!tab)params.set('view','plan');
 if(scale!=='月')params.set('scale',Object.keys(views).find(k=>views[k as keyof typeof views]===scale)!);
 return location.pathname+'?'+params.toString();
}

const labels={...kinds,waiting:'待排期'};
const typeIcons={routine:Repeat2,project:BriefcaseBusiness,urgent:Clock,meeting:Video,waiting:CalendarClock};
const tip=(a:string,b:string)=>!a?'待排期':short(a)+(b&&a!==b?' – '+short(b):'');
const orderKinds=['meeting','urgent','project','routine','waiting'] as const;
const tint=(i:number)=>({background:color(i)});
function linkedDocs(items:Occ[]){
 const docs=new Map<string,{doc:DocLink;dates:string[]}>();
 for(const o of items)for(const doc of o.job.links||[]){
  const id=docId(doc.url);
  if(!id)continue;
  const entry=docs.get(id)??{doc,dates:[] as string[]};
  entry.dates.push(o.start?short(o.start):o.key.startsWith('p:')?periodLabel(o.job,+o.key.slice(2)):'待排期');
  docs.set(id,entry);
 }
 return [...docs.values()].map(({doc,dates})=>({
  doc,date:dates.length===items.length?'':dates.length>2?dates[0]+'等'+dates.length+'次':dates.join('、')
 }));
}
function windowOf(date:string,scale:Scale){
 const [y,m,d]=date.split('-').map(Number),s=scale==='年'?1:scale==='季'?1+3*Math.floor((m-1)/3):m,e=scale==='年'?12:scale==='季'?s+2:m,mon=addDays(date,-wd(m,d,y));
 return scale==='周'?[mon,addDays(mon,6)]:[iso(s,1,y),iso(e,days(e,y).length,y)]
}
function shift(date:string,scale:Scale,step:number){
 if(scale==='周')return addDays(date,step*7);
 const [y,m,d]=date.split('-').map(Number);
 const first=new Date(Date.UTC(y,m-1+step*({'年':12,'月':1,'季':3})[scale],1));
 const nm=first.getUTCMonth()+1,ny=first.getUTCFullYear();
 return iso(nm,Math.min(d,days(nm,ny).length),ny)
}
type Order={cols:Col[];rows:string[]};
function move<T>(arr:T[],from:number,to:number){
 const copy=arr.slice();
 if(from<0||to<0||from>=arr.length||to>=arr.length)return copy;
 copy.splice(to,0,...copy.splice(from,1));return copy;
}
const explain=(e:unknown)=>e instanceof Error&&/[一-龥]/.test(e.message)?e.message:'连接暂时中断，请稍后重试。';
export default function Board({saved=''}:{saved?:string}={}){
 const [docJob,viewDocs]=useState('');
 const [showFiles,openFiles]=useState(false);
 const [data,setData]=useState<Snapshot|null>(null),[error,err]=useState(''),[busy,setBusy]=useState(false),[toast,setToast]=useState('');
 const [undo,setUndo]=useState<{before:Job;rev:number;prior:string}|null>(null);
 const notify=useCallback((message:string)=>{setUndo(null);setToast(message)},[]);
 const [tab,view]=useState(urlParams.get("view")==="plan"?0:1),[date,go]=useState(initial),[scale,setScale]=useState<Scale>(
  ['年','月','周'].includes(initialScale)||initialScale==='季'&&tab===0?initialScale:'月');
 const [wide,widen]=useState(()=>{try{return localStorage.getItem('planner-wide')==='1'}catch{return false}});
 const setWide=()=>{widen(!wide);try{localStorage.setItem('planner-wide',wide?'0':'1')}catch{}};
 const [picker,pick]=useState(false),[nav,setNav]=useState(false),[fold,collapse]=useState<string[]>([]),[expanded,expand]=useState<string[]>([]);
 const [traySlot,setTraySlot]=useState<HTMLDivElement|null>(null);
 const pickRef=useRef<HTMLDivElement>(null),searchRef=useRef<HTMLInputElement>(null);
 const [y,m,d]=date.split('-').map(Number);
 const [which,setOcc]=useState<Occ|undefined>(),[moving,setMoving]=useState<{o:Occ;a:string;b:string}|null>(null);
 const [imp,importing]=useState<'year'|'file'|null>(null),[arrange,sort]=useState(false);
 const [p,person]=useState('all'),[f,frequency]=useState('all'),[q,query]=useState('');
 const [panel,show]=useState<Job|null>(null),[order,setOrder]=useState<Order>({cols:standard,rows:[]}),[pop,open]=useState(false);
 const [mark,setMark]=useState(''),drag=useRef<{type:'col'|'row';id:string}|null>(null),popover=useRef<HTMLDivElement>(null);
 const [link,access]=useState(()=>location.hash?parseInvite(location.hash):saved);
 const [trusted,trust]=useState(!!saved&&saved===link);
 const [invalid,setInvalid]=useState(''),[checking,check]=useState(false);
 const [online,setOnline]=useState(false),[syncing,setSyncing]=useState(true),[deleting,setDeleting]=useState(false);
 const [itemsPending,queue]=useState<Change[]>([]),[reasons,reason]=useState<Record<string,string>>({});
 const [forks,setForks]=useState<Head[][]>([]);
 const last=useRef<Snapshot|null>(null),serial=useRef(0),locked=useRef(false),reloading=useRef(false),connected=useRef(false);
 const selected=useRef('');
 const run=useCallback(async(action?:Operation,manual=false)=>{
  if(locked.current||(!action&&reloading.current))return;
  if(!link){err('首次使用，请粘贴原协作链接');setSyncing(false);return}
  const n=++serial.current;
  if(action){locked.current=true;setBusy(true);err('')}
  reloading.current=true;
  if(manual||!last.current)setSyncing(true);
  try{
   if(!last.current){
    const [copy,changes]=await Promise.all([bestCopy(link),readDrafts(link)]);
    if(n!==serial.current)return;
    if(!copy)throw new AccessError('协作链接无效，请核对完整链接。');
    last.current=copy.data;setData(copy.data);queue(changes);err('');
   }
   const offline=navigator.onLine===false||!!(action&&!connected.current&&!('choice' in action));
   const result=await synchronize(link,last.current,action,offline);
   if(n!==serial.current)return;
   const {data:next,items,applied,online:live}=result;
   last.current=next;connected.current=live;
   setData(next);setOnline(live);queue(items);reason(result.reasons);
   if(live)setForks(result.forks);
   err('');
   if(action){
    show(null);setDeleting(false);setMoving(null);importing(null);setOcc(undefined);
    if(result.forks.length)notify('有不同版本，请核对后选择');
    else if(result.local)notify('已撤销本机改动');
    else if(items.length)notify(!live?'已存到本机，尚未同步':'请核对待同步的改动');
    else if('job' in action)notify(action.del?'已删除，团队计划已同步':'已保存，团队计划已同步');
    else notify('已更新团队计划');
   }else if(applied>0&&!items.length)notify('本机修改已同步');
   else if(manual)notify(live?'已获取最新计划':'连接暂未恢复，修改先存本机');
   return result;
  }catch(e){
   if(n!==serial.current)return;
   if(e instanceof AccessError){last.current=null;connected.current=false;setOnline(false);setData(null);clearSaved()}
   err(explain(e));
  }finally{
   if(action){locked.current=false;setBusy(false)}
   reloading.current=false;
   if(n===serial.current)setSyncing(false)
  }
 },[link]);
 const retry=()=>{void run(undefined,true)};

 useEffect(()=>{void run()},[run]);
 useEffect(()=>{
  if(panel||imp||moving||!link||busy)return;
  const focus=()=>{if(!document.hidden)void run()};
  const timer=setInterval(focus,45000);
  let timer2=0;
  if(itemsPending.length&&!online&&navigator.onLine)timer2=window.setTimeout(focus,8000);
  const storage=(ev:StorageEvent)=>{if(ev.key?.startsWith('team-planner-2027/pending/'))focus()};
  window.addEventListener('focus',focus);window.addEventListener('online',focus);window.addEventListener('storage',storage);document.addEventListener('visibilitychange',focus);
  return()=>{clearInterval(timer);clearTimeout(timer2);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',focus)};
 },[run,panel,imp,moving,link,busy,online,itemsPending.length]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>notify(''),undo?8500:3200);return()=>clearTimeout(t)},[toast,undo,notify]);
 useEffect(()=>{
  if(!data)return;
  const page=pagePath(tab,date,scale);
  if(trusted||!location.hash){
   history.replaceState({planView:page.slice(location.pathname.length)},'',location.pathname);
  }else if(page!==location.pathname+location.search)history.replaceState(null,'',page+location.hash);
 },[!!data,tab,date,scale,trusted]);
 useEffect(()=>{
  const onLinkChanged=()=>location.reload();
  window.addEventListener('hashchange',onLinkChanged);
  return()=>window.removeEventListener('hashchange',onLinkChanged)
 },[]);
 const key='plan-2027-layout-v2';
 useEffect(()=>{try{
  const o=JSON.parse(localStorage.getItem(key)||'null');
  if(o&&Array.isArray(o.cols)&&o.cols.length===4&&standard.every(c=>o.cols.includes(c))&&Array.isArray(o.rows))setOrder(o)
 }catch{}},[key]);
 useEffect(()=>{
  const off=(e:PointerEvent)=>{if(!popover.current?.contains(e.target as Node))open(false);if(!pickRef.current?.contains(e.target as Node))pick(false)};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){open(false);pick(false);setNav(false)}};
  document.addEventListener('pointerdown',off);document.addEventListener('keydown',esc);
  return()=>{document.removeEventListener('pointerdown',off);document.removeEventListener('keydown',esc)}
 },[]);
 const setLayout=(o:Order)=>{setOrder(o);try{localStorage.setItem(key,JSON.stringify(o))}catch{notify('本次排序仅在当前页面有效')}};
 const clear=()=>{person('all');frequency('all');query('')};

 const close=()=>{if(!locked.current){show(null);setDeleting(false);setMoving(null);setOcc(undefined);importing(null);err('');void run()}};

 const changeDate=(s:string)=>{if(valid(s))go(s)};
 if(!data)return <main className="gate"><div>
  <img src="./favicon.svg" width="46" height="46" alt=""/>
  <h1>工作计划管理</h1><p role="status">{error||'正在载入工作计划…'}</p>
  {error&&<form className="restoreLink" onSubmit={async e=>{
   e.preventDefault();
   if(checking)return;
   const form=new FormData(e.currentTarget);
   const route=parseInvite(String(form.get('invite')||''));
   if(!route){setInvalid('链接不完整，请复制原协作链接。');return}
   check(true);
   try{
    if(!await bestCopy(route)){setInvalid('未能验证，请核对原协作链接。');return}
    const remember=form.has('remember');
    if(remember)await saveDevice(route);
    history.replaceState(null,'',location.pathname);
    trust(remember||saved===route);
    err('');setSyncing(true);
    if(link===route)retry();else access(route);
   }catch{setInvalid('请取消勾选记住本机后重试。')}
   finally{check(false)}
  }}>
  <input type="password" name="invite" autoComplete="off" aria-label="完整协作链接" placeholder="粘贴完整协作链接" disabled={checking} onChange={()=>setInvalid('')}/>
  <label className="deviceChoice"><input type="checkbox" name="remember" disabled={checking}/>记住本机（仅限个人设备）</label>
  <button className="primary" disabled={checking} type="submit">{checking?'正在验证…':'打开计划'}</button>
  {invalid&&<span role="alert">{invalid}</span>}
  </form>}
  {error&&link&&<button className="textBtn" onClick={retry}>重新连接</button>}
 </div></main>;
 const everyJob=projected(data,itemsPending),jobs=everyJob.filter(j=>yearOf(j)===y);
 people.splice(0,people.length,...data.people);
 const copyTeamLink=async(short=false)=>{
  const address=location.origin+(short?location.pathname:pagePath(tab,date,scale)+'#'+link);
  const notice=short?'新设备首次使用需验证原协作链接':'拿到协作链接的人都能编辑';
  try{await navigator.clipboard.writeText(address);notify('已复制，'+notice)}
  catch{window.prompt(notice,address)}
 };
 const toggleDevice=async()=>{
  open(false);
  if(trusted){
   if(!confirm('取消记住并退出？下次需重新粘贴原协作链接。'))return;
   try{await forgetDevice();location.replace(location.pathname)}catch{notify('未能取消记住，请重试')}
  }else{
   if(!confirm('仅限个人设备。使用此浏览器的人均可查看和编辑计划，确定记住本机？'))return;
   try{await saveDevice(link);trust(true);notify('已记住本机，可收藏当前短网址')}catch{notify('浏览器未能保存，请继续使用原协作链接')}
  }
 };
 const ids=Array.from(new Set([...order.rows,...jobs.map(j=>j.id)])).filter(i=>jobs.some(j=>j.id===i));
 const all=ids.map(i=>jobs.find(j=>j.id===i)!);


 const [from,to]=windowOf(date,scale);
 const windowed=scale!=='年';
 const qstr=q.trim().toLowerCase();
 const byKindAndText=(j:Job)=>(f==='all'||f===kindOf(j))&&(!qstr||[j.title,j.body,j.file,j.place,...(j.links||[]).map(t=>t.name),...ownerIds(j).map(i=>ownerName(i)),...(j.parts||[]).map(t=>t.title),...timing(j,everyJob)].join(' ').toLowerCase().includes(qstr));
 const matches=(j:Job)=>(p==='all'||ownerIds(j).includes(+p))&&byKindAndText(j);
 const inView=(o:Occ)=>o.start?o.start<=to&&o.end>=from:o.key==='unset'||months.some(a=>iso(a,days(a,y).length,y)>=from&&iso(a,1,y)<=to&&o.key==='p:'+period(origin(o.job,all),a));
 const source=all.map(j=>{
   const slots=occurrences(j,all);
   const instances=slots.filter(inView);
   return {j,slots,instances};
 });
 const groups=source.map(({j,slots,instances})=>{
  const validSlots=slots.filter(o=>matches(o.job));
  const matching=instances.filter(o=>matches(o.job));
  const parts=(j.parts||[]).filter(t=>(p==='all'||t.who===+p)&&(!t.date?(!j.pendingMonth||instances.length>0):t.date<=to&&(t.end||t.date)>=from));
  const show=matching.length>0||(matches(j)&&parts.length>0);
  const active=matching.some(o=>o.start)||parts.some(t=>t.date);
  const group=active?kindOf(j):'waiting' as const;
  return {j,parts,instances:matching,show,group,validSlots}
 });
 const filtered=groups.filter(o=>o.show);
 const docGroup=docJob?filtered.find(g=>g.j.id===docJob):undefined;
 if(!order.rows.length&&windowed)filtered.sort((a,b)=>(a.instances.find(v=>v.start)?.start||'z').localeCompare(b.instances.find(v=>v.start)?.start||'z'));
 const list=filtered.map(g=>g.j);
 const events=groups.flatMap(g=>g.validSlots);
 // Adjacent December and January dates in the same grid must remain interactive.
 const calendarJobs=groups.filter(g=>g.validSlots.length||g.show).map(g=>g.j);
 if(tab&&(scale==='月'||scale==='周')&&(m===1||m===12)){
  const lo=scale==='周'?from:addDays(from,-wd(m,1,y));
  const hi=scale==='周'?to:addDays(to,6-wd(m,+to.slice(8),y));
  for(const j of everyJob){
   if(yearOf(j)===y||yearOf(j)<+lo.slice(0,4)||yearOf(j)>+hi.slice(0,4))continue;
   const adjacent=occurrences(j,everyJob).filter(o=>o.start&&o.start<=hi&&o.end>=lo&&matches(o.job));
   if(adjacent.length||matches(j)&&j.parts?.length)calendarJobs.push(j);
   events.push(...adjacent);
  }
 }
 const tally=(i:number)=>source.filter(g=>g.instances.some(o=>byKindAndText(o.job)&&ownerIds(o.job).includes(i))).length;
 const visibleOwners=p===String(UNASSIGNED)||tally(UNASSIGNED)>0?ownerOptions:personOrder;
 const toggled=(state:string[],key:string)=>state.includes(key)?state.filter(k=>k!==key):[...state,key];
 const resetFilters=()=>{clear();collapse([])};
 const chooseView=(n:number)=>{view(n);if(n===1&&scale==='季')setScale('月');setNav(false);sort(false);pick(false);open(false)};
 const selectPerson=(v:string)=>{person(p===v?'all':v);setNav(false);collapse([])};
 const chooseKind=(v:string)=>{frequency(f===v?'all':v);setNav(false);collapse([])};
 const changed=p!=='all'||f!=='all'||!!qstr;
 const weekCaption=from.slice(0,7)===to.slice(0,7)?short(from).slice(0,-1)+'–'+(+to.slice(8))+'日':tip(from,to);
 const weekCompact=from.slice(0,7)===to.slice(0,7)?weekCaption:from.slice(5).replace('-','/')+'–'+to.slice(5).replace('-','/');
 const caption=scale==='年'?y+'年':scale==='月'?y+'年'+m+'月':scale==='季'?y+'年 · 第'+'一二三四'[Math.floor((m-1)/3)]+'季度':weekCaption;
 const setCurrent=(s:string)=>{changeDate(s);pick(false);collapse([])}
 const nextDate=(i:number)=>shift(date,scale,i);
 const start=(e:DragEvent,type:'row'|'col',id:string)=>{drag.current={type,id};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id)};
 const end=()=>{drag.current=null;setMark('')};
 const transfer=(e:DragEvent,type:'row'|'col',id:string,drop=false)=>{
  const from=drag.current;if(!from||from.type!==type)return;
  e.preventDefault();setMark(id);
  if(!drop)return;
  if(type==='row')setLayout({...order,rows:[...move(ids,ids.indexOf(from.id),ids.indexOf(id)),...order.rows.filter(i=>!ids.includes(i))]});
  else setLayout({...order,cols:move(order.cols,order.cols.indexOf(from.id as Col),order.cols.indexOf(id as Col))});
  end()
 };
 const edit=(j:Job,del=false,o?:Occ)=>{
  if(locked.current)return;
  if(forks.some(g=>g[0].id===j.id)){notify('请先在页面上方核对不同版本');window.scrollTo({top:0,behavior:'smooth'});return}
  setOcc(o?.start&&!o.part?o:undefined);selected.current=itemsPending.find(c=>c.job.id===j.id)?.key||'';
  setDeleting(del);err('');show(everyJob.find(v=>v.id===j.id)||j);
 };
 const moveRow=(j:Job,delta:number)=>{const i=ids.indexOf(j.id);setLayout({...order,rows:[...move(ids,i,i+delta),...order.rows.filter(k=>!ids.includes(k))]})};

 const create=(s?:string)=>{
  const a=s||date;
  const [yy,mm,dd]=a.split('-').map(Number);
  if(!valid(a))return;
  if(yy!==y)changeDate(a);
  const j=blank(p==='all'?0:+p,mm,dd,yy);
  const kind=f in kinds?f as Job['kind']:'project';
  const monthly=!s&&kind==='routine';
  edit({...j,kind,freq:monthly?'monthly':'once',rules:[monthly?'first':'once'],date:a});
 };
 const submit=(j:Job,del=false,prior=selected.current)=>{
  if(locked.current)return;
  if(!validate(j)){err('请核对事项的负责人及起止时间');return}
  void run({job:j,del,prior}).then(r=>{if(r&&!del&&!j.id){if(!matches(j))resetFilters();if(['once','annual'].includes(j.freq)&&j.date)changeDate(j.date);if(['once','annual'].includes(j.freq)&&j.date)collapse([])}})
 };
 const write=(j:Job,del=false,scope:Scope='all')=>{
  if(scope!=='all'&&panel&&which&&j.id&&panel.id===j.id){
   try{submit(changeOcc(panel,which,j.date,j.end||j.date,scope,del,j))}catch(e){err(explain(e))}return;
  }
  submit(j,del,j.id?selected.current:'');
 };
 const applyMove=(o:Occ,a:string,b:string,scope:Scope)=>{
  const job=everyJob.find(j=>j.id===o.job.id);
  if(locked.current)return;
  if(!job||job.rev!==o.job.rev){setMoving(null);notify('这项工作已更新，请重新调整');return}
  if(forks.some(g=>g[0].id===job.id)){notify('请先核对不同版本');return}
  try{
   const updated=changeOcc(job,o,a,b,scope);
   if(!validate(updated))throw Error('请核对起止日期');
   if(scope!=='one'&&job.rules.includes('receipt')&&occurrences(updated,everyJob).length<occurrences(job,everyJob).length)
    throw Error('批量调整将跨出本年度，请改为仅调整本次');
   const prior=itemsPending.find(c=>c.job.id===job.id)?.key||'';
   void run({job:updated,del:false,prior}).then(result=>{
    if(!result||result.forks.length)return;
    const id=job.id.startsWith('local-')&&!result.items.some(c=>c.job.id===job.id)?job.id.slice(6):job.id;
    const pending=result.items.find(c=>c.job.id===id);
    if(pending&&result.reasons[pending.key])return;
    const saved=projected(result.data,result.items).find(j=>j.id===id);
    if(!saved||!sameJob(saved,updated))return;
    setToast((o.part?'分工已改期':'已改期')+' · '+tip(a,b)+(pending?'（待同步）':''));
    setUndo({before:{...job,id},rev:saved.rev,prior:pending?.key||''});
    if(!inView({...o,start:a,end:b}))changeDate(a);
   });
  }catch(e){if(moving)err(explain(e));else notify(explain(e))}
 };
 const undoMove=()=>{
  if(!undo||locked.current)return;
  const {before,rev,prior}=undo;
  const id=before.id;
  if(forks.some(group=>group[0].id===id)||everyJob.find(j=>j.id===id)?.rev!==rev||(itemsPending.find(c=>c.job.id===id)?.key||'')!==prior){
   notify('此项已更新，请核对后再改期');return
  }
  notify('');
  void run({job:{...before,rev},del:false,prior}).then(result=>{
   if(result&&!result.items.length&&!result.forks.length)notify('已撤销改期');
  })
 };
 const vp:ViewProps={jobs:calendarJobs,all:everyJob,events,date,onDate:changeDate,onAdd:create,busy,onEdit:(j,o)=>edit(j,false,o),onMove:(o,a,b)=>{
  if(!valid(a,yearOf(o.job))||!valid(b,yearOf(o.job))){notify('请选择事项所属年度内的日期');return}
  if(a===o.start&&b===o.end)return;
  err('');
  if(!o.start||o.part||['once','annual','unset'].includes(o.job.freq))applyMove(o,a,b,'one');
  else setMoving({o,a,b})
 }};

 const cell=(j:Job,c:Col,instances:Occ[],docs:ReturnType<typeof linkedDocs>)=>{
  const item=instances.length===1?instances[0].job:j;
  const n=j.parts?.length;
  const openItem=()=>edit(j,false,instances.length===1?instances[0]:undefined);
  if(c==='title'){
   return <div className="titleLine">{!!n&&<button className="openParts" aria-label="展开分工" aria-expanded={expanded.includes(j.id)} onClick={()=>expand(toggled(expanded,j.id))}><ChevronRight size={15}/></button>}<button className="jobTitle" onClick={openItem}>{item.title}{!!n&&<span className="subCount">{n}</span>}{itemsPending.some(t=>t.job.id===j.id)&&<em className="pendingMark">待同步</em>}</button>
    {!!docs.length&&<button type="button" className="doc-count" aria-label={'查看'+item.title+'的'+docs.length+'份文档'} title="查看金山文档" onClick={()=>viewDocs(j.id)}><Paperclip size={15}/>{docs.length}</button>}
   </div>;
  }
  if(c==='body'){
   const content=item.body||item.place||(docs.some(({doc})=>doc.name===item.file)?'':item.file);
   return <>
    {(content||!docs.length)&&<span className="bodyText" title={item.body}>{content||'—'}</span>}
    {!!docs.length&&<div className="row-docs">
     {docs.slice(0,3).map(({doc,date})=><div className="row-doc" key={doc.url}>
      <DocAnchor doc={doc}/>{date&&<span>{date}</span>}
     </div>)}
     {docs.length>3&&<button type="button" onClick={()=>viewDocs(j.id)}>查看全部 {docs.length} 份文档</button>}
    </div>}
   </>;
  }
  if(c==='who')return <div className="persons">{ownerIds(item).map(i=><button key={i} onClick={()=>selectPerson(String(i))}><i style={tint(i)}/>{ownerName(i)}</button>)}</div>;
  const [label,detail]=timing(j,all);
  const specific=windowed&&instances.length>0&&instances.length<=3&&j.freq!=='daily';
  const when=specific?instances.map(o=>!o.start&&scale==='季'&&o.key.startsWith('p:')&&['unset','monthly'].includes(j.freq)?o.key.slice(2)+'月待排期':tip(o.start,o.end)).join('、'):label;
  const desc=kindOf(item)==='meeting'&&item.startTime?[item.startTime,item.endTime].filter(Boolean).join('–'):specific||j.freq==='daily'?'':detail;
  return <button className="when" onClick={openItem} aria-label={j.title+'工作时间'}><span>{when}</span>{desc&&<span>{desc}</span>}</button>
 };
 const grid='30px '+order.cols.map(c=>sizes[c]).join(' ')+' 86px';
 const table=<section className="planTable" role="table" aria-label="工作计划">
 <div role="row" style={{gridTemplateColumns:grid}} className="row headings"><span/>{order.cols.map(c=><div role="columnheader" draggable key={c} onDragStart={e=>start(e,'col',c)} onDragOver={e=>transfer(e,'col',c)} onDrop={e=>transfer(e,'col',c,true)} onDragEnd={end} className={mark===c?'marked':''}>{cols[c]}</div>)}<div className="number" role="columnheader">{{'年':'全年','季':'季度','月':'本月','周':'本周'}[scale]}计划</div></div>
 {orderKinds.map(g=>{
  const rows=filtered.filter(r=>r.group===g);
  if(!rows.length)return null;
  const Icon=typeIcons[g];
  return <section className="collection" key={g} role="rowgroup">
   <button className="groupHeading" onClick={()=>collapse(toggled(fold,g))} aria-expanded={!fold.includes(g)}>
   <ChevronRight size={16}/><Icon size={16}/>{labels[g]}<span>{rows.length}</span></button>
   {!fold.includes(g)&&rows.map(({j,instances,parts})=>{
    const docs=linkedDocs(instances);
    return <div key={j.id} className="taskLine">
    <div role="row" className={'row dataRow'+(mark===j.id?' over':'')} style={{gridTemplateColumns:grid}} onDragOver={e=>transfer(e,'row',j.id)} onDrop={e=>transfer(e,'row',j.id,true)} onClick={e=>{if(!(e.target as HTMLElement).closest('a,button,.grip'))edit(j,false,instances.length===1?instances[0]:undefined)}}>
    <div className="grip" draggable onDragStart={e=>start(e,'row',j.id)} onDragEnd={end} title="拖动调整顺序"><GripVertical size={17}/></div>
     {order.cols.map(c=><div role="cell" key={c} className={'cell '+c}>{cell(j,c,instances,docs)}</div>)}
    <div className="number cell" role="cell">{g==='waiting'?'—':<><b>{instances.length}</b> {j.unit}</>}</div>
    {arrange&&<div className="rowMove"><button aria-label="上移事项" onClick={()=>moveRow(j,-1)} disabled={ids[0]===j.id}><ChevronUp size={18}/></button><button aria-label="下移事项" onClick={()=>moveRow(j,1)} disabled={ids[ids.length-1]===j.id}><ChevronDown size={18}/></button></div>}
    </div>
    {expanded.includes(j.id)&&<div className="subItems">{parts.map(t=><button key={t.id} onClick={()=>edit(j)}><i style={tint(t.who)}/><strong>{t.title}</strong><span>{tip(t.date,t.end)}</span><span>{ownerName(t.who)}</span></button>)}{!parts.length&&<button onClick={()=>edit(j)}>查看全部分工<ArrowUpRight size={14}/></button>}</div>}
   </div>})}
  </section>
 })}
 {!list.length&&<div className="empty"><CalendarClock size={30}/>{changed?'没有符合条件的工作':'这段时间暂无安排'}{changed?<button onClick={resetFilters}>清除筛选</button>:<button onClick={()=>importing('file')}>导入 Excel</button>}</div>}
 </section>;
 // Keep attachments discoverable even when the default calendar is on a different month.
 const directory=everyJob.flatMap(j=>{
  if(!j.links?.length&&![...Object.values(j.moves||{}),...Object.values(j.exceptions||{})].some(v=>v.patch?.links?.length))return [];
  const slots=occurrences(j,everyJob.filter(a=>yearOf(a)===yearOf(j)));
  const docs=linkedDocs(slots);
  const single=slots.length===1?slots[0]:null;
  const when=single?.start?short(single.start):single?.key.startsWith('p:')?periodLabel(j,+single.key.slice(2)):'';
  return docs.length?[{j,docs,when,sort:single?.start||yearOf(j)+'-'+String(j.pendingMonth||13).padStart(2,'0')+'-32'}]:[];
 }).sort((a,b)=>yearOf(b.j)-yearOf(a.j)||a.sort.localeCompare(b.sort));
 const countFiles=directory.reduce((n,g)=>n+g.docs.length,0);
 const fileButton=!!countFiles&&<button className="fileNav" aria-haspopup="dialog" aria-label="附件" onClick={()=>{setNav(false);open(false);pick(false);openFiles(true)}}><Paperclip size={18}/>附件<span>{countFiles}</span></button>;
 const navLinks=<nav aria-label="切换视图">{[1,0].map(i=>{const Icon=i?CalendarDays:Rows3;return <button key={i} data-view={i?'calendar':'list'} aria-pressed={tab===i} onClick={()=>chooseView(i)}><Icon size={19}/>{i?'工作日历':'工作计划'}</button>})}{fileButton}</nav>;
 const controls=<div className="cl-switch" role="group" aria-label="时间范围">
 {(tab?['年','月','周']:['年','季','月','周']).map(u=><button key={u} aria-pressed={scale===u} onClick={()=>{setScale(u as Scale);collapse([])}}>{u}</button>)}
 </div>;
 const account=<div className="account"><SyncStatus online={online} syncing={syncing||busy} count={itemsPending.length+forks.length} retry={retry}/><button className="teamLink" onClick={()=>void copyTeamLink()} aria-label="复制协作链接" title="复制协作链接，拿到链接的人都能编辑"><Link2 size={18}/></button></div>;
 return <>
 <div className={'desk'+(wide?' wide':'')}>
 {nav&&<button className="railMask" aria-label="关闭侧栏" onClick={()=>setNav(false)}/>}
 <aside className={'rail'+(nav?' isOpen':'')}>
  <div className="brand"><img src="./favicon.svg" alt=""/><div><b>{data.unitName}</b><span>{data.department}</span></div><button aria-label="收起侧栏" onClick={()=>setNav(false)}><X size={18}/></button></div>
  {navLinks}
  <div className="railFilter">
   <section className="people"><header>负责人<button className="railAll" aria-pressed={p==='all'} onClick={()=>selectPerson('all')}>全部</button></header>
    {visibleOwners.map(i=><button key={i} aria-pressed={p===String(i)} onClick={()=>selectPerson(String(i))}><i style={tint(i)}/>{ownerName(i)}<span>{p===String(i)?<Check size={16}/>:tally(i)}</span></button>)}
   </section>
   <section className="kindFilter"><header>工作类型<button className="railAll" aria-pressed={f==='all'} onClick={()=>chooseKind('all')}>全部</button></header>
   {(Object.keys(kinds) as Array<keyof typeof kinds>).map(k=>{const Icon=typeIcons[k];return <button key={k} onClick={()=>chooseKind(k)} aria-pressed={f===k}><Icon size={16}/>{kinds[k]}{f===k&&<Check size={16}/>}</button>})}
   </section>
  </div>
  <div className="railScape"/>{account}
 </aside>
 <main className="workspace">
  <div className="mobileTop"><button aria-label="筛选和成员" onClick={()=>setNav(true)}><Menu size={21}/></button>{navLinks}<button className="add" onClick={()=>create()} disabled={busy} aria-label="添加工作"><Plus size={18}/></button></div>
  <div className="workHead">
   <div className="query" role="search"><Search size={18} aria-hidden="true"/>
    <input placeholder="搜索事项、内容、负责人或附件" aria-label="搜索事项" autoComplete="off" ref={searchRef} value={q} onChange={e=>{query(e.target.value);collapse([])}} onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing)query('')}}/>
    {q&&<button type="button" aria-label="清空搜索" onClick={()=>{query('');searchRef.current?.focus()}}><X size={16}/></button>}
   </div>
   <div className="securityNote" role="note"><ShieldAlert size={17} aria-hidden="true"/><span>请严格遵守保密规定，严禁上传、发布或存储涉密信息。</span></div>
  </div>
  <header className="barTop">
   <button className="railToggle" type="button" onClick={setWide} title={wide?'展开侧栏':'收起侧栏'} aria-label={wide?'展开侧栏':'收起侧栏'} aria-expanded={!wide}>{wide?<PanelLeftOpen size={20}/>:<PanelLeftClose size={20}/>}</button>
   <div className="periodBox" ref={pickRef}>
    <button className="periodBtn" aria-label={'选择日期，当前'+caption} aria-expanded={picker} onClick={()=>pick(!picker)}><h1>{scale==='周'?<><span className="weekFull">{weekCaption}</span><span className="weekCompact">{weekCompact}</span></>:caption}</h1><ChevronDown size={17}/></button>
    {picker&&<div className="periodMenu"><div><button onClick={()=>changeDate(shift(date,'年',-1))} disabled={y===2026} aria-label="上一年"><ChevronLeft/></button>
     <Select label="切换年份" choices={Object.fromEntries(years.map(n=>[n,n+' 年']))} value={String(y)} onChange={v=>changeDate(iso(m,Math.min(d,days(m,+v).length),+v))}/>
     <button onClick={()=>changeDate(shift(date,'年',1))} disabled={y===2036} aria-label="下一年"><ChevronRight/></button></div>
     <section>{months.map(i=><button key={i} aria-pressed={m===i} onClick={()=>{setScale('月');setCurrent(iso(i,1,y))}}>{i}月</button>)}</section>
     <button onClick={()=>{setScale('年');pick(false)}}>查看全年</button><button className="pickToday" onClick={()=>{setScale('月');setCurrent(today())}}>今天</button></div>}
   </div>
   <div className="stepper">{[-1,1].map(i=><button key={i} aria-label={(i<0?'上':'下')+scale} disabled={!valid(nextDate(i))} onClick={()=>setCurrent(nextDate(i))}>{i<0?<ChevronLeft size={18}/>:<ChevronRight size={18}/>}</button>)}</div>
   <button className="now" onClick={()=>{setCurrent(today());if(scale==='年'||scale==='季')setScale('月')}}>今天</button>
   <div className="traySlot" ref={setTraySlot}/>
   <div className="flexfill"/>
   {wide&&fileButton}
   {controls}
 <div className="popAnchor" ref={popover}>
  <button className="config" title="更多操作" aria-label="更多操作" aria-expanded={pop} onClick={()=>open(!pop)}><Ellipsis size={20}/></button>
  {pop&&<div className="popover">
   <button onClick={()=>{open(false);err('');importing('file')}}><Upload/>导入 Excel</button>
   <button onClick={()=>{open(false);try{exportSheet(list,all,y)}catch{notify('未能导出，请重试')}}} disabled={!list.length}><Download/>导出当前计划</button>
   {y>2026&&<button onClick={()=>{open(false);err('');importing('year')}}><Copy/>沿用上年计划</button>}
   <button className="insideMobile" onClick={()=>{open(false);void copyTeamLink()}}><Link2/>复制协作链接</button>
   <button onClick={()=>{open(false);void copyTeamLink(true)}}><Link2/>复制短网址</button>
   <button disabled={busy} onClick={()=>void toggleDevice()}>{trusted?<><LogOut/>取消记住并退出</>:<><MonitorCheck/>记住本机</>}</button>
   {tab===0&&<><hr/><button onClick={()=>{open(false);sort(!arrange)}}><ArrowDownUp/>调整排列</button><button onClick={()=>{open(false);setLayout({cols:standard,rows:[]})}}><RotateCcw/>恢复默认排序</button></>}
  </div>}
 </div>

    <button className="primary add" disabled={busy} onClick={()=>create()}><Plus size={18}/>添加工作</button>
  </header>
  <div className="quickPeople" role="group" aria-label="按负责人筛选">
   <button aria-pressed={p==='all'} onClick={()=>selectPerson('all')}>全部</button>
   {visibleOwners.map(i=><button key={i} aria-pressed={p===String(i)} onClick={()=>selectPerson(String(i))}><i style={tint(i)}/>{ownerName(i)}</button>)}
  </div>
  {(changed||y>2027)&&<div className={'filterLine'+(p!=='all'&&!q&&f==='all'&&y<=2027?' personOnly':'')}>
   {p!=='all'&&<button onClick={()=>person('all')}><i style={tint(+p)}/>{ownerName(+p)}<X size={13}/></button>}
   {f!=='all'&&<button onClick={()=>frequency('all')}>{kinds[f as keyof typeof kinds]}<X size={13}/></button>}
   {changed&&<span>{list.length} 项</span>}
   {changed&&<button className="reset" onClick={resetFilters}>清除筛选</button>}
   {y>2027&&<span>暂按周一至周五安排</span>}
  </div>}
 <SyncNotices online={online} syncing={syncing} items={itemsPending} reasons={reasons} server={data.jobs} blocked={forks.map(g=>g[0].id)} discard={key=>void run({remove:key})} replace={(key,rev)=>void run({replace:key,rev})} busy={busy} retry={retry}/>
 {forks.map(g=><section className="syncNotice" key={g[0].id}><b>同一事项被同时修改，请选择要保留的版本</b>
  <div className="syncVersions compare">{g.map((v,i)=><div key={v.tag}>
   {v.job?<WorkVersion label={'版本 '+(i+1)} job={v.job} all={data.jobs}/>:<p>删除「{g.find(a=>a.job)?.job?.title||'该事项'}」</p>}
   <div className="syncActions"><button disabled={!online||busy||syncing} onClick={()=>{
    if(window.confirm('确认将此选择同步给所有人？其他版本将移除。'))void run({choice:{id:v.id,keep:v.tag,tags:g.map(a=>a.tag)}})
   }}>{v.job?'保留这个版本':'确认删除'}</button></div>
  </div>)}</div></section>)}

 {arrange&&!tab&&<div className="sortbox">{order.cols.map((c,i)=><div key={c}>{cols[c]}<button aria-label={cols[c]+'左移'} disabled={i===0} onClick={()=>setLayout({...order,cols:move(order.cols,i,i-1)})}><ChevronUp size={15}/></button><button aria-label={cols[c]+'右移'} disabled={i===3} onClick={()=>setLayout({...order,cols:move(order.cols,i,i+1)})}><ChevronDown size={15}/></button></div>)}<button onClick={()=>sort(false)}>完成</button></div>}
 {error&&!panel&&!imp&&!moving&&<div className="warning" role="alert">{error} <button onClick={retry}>重新载入</button></div>}

  <div className="surface">{tab?<Calendar {...vp} traySlot={traySlot} unit={scale==='季'?'月':scale} setUnit={setScale} owner={p} filterActive={changed} reset={resetFilters}/>:table}</div>
 </main>
 </div>
  {showFiles&&<Panel heading="全部附件" close={()=>openFiles(false)}>
   <div className="ed-doc-list fileDirectory">
    {directory.map(({j,when,docs})=><section key={j.id}>
     <div className="fileDate">{yearOf(j)}年{when}</div>
     <b>{j.title}</b>
     {docs.map(({doc,date})=><div className="ed-titlerow" key={doc.url}><DocAnchor doc={doc}/>{date&&<span>{date}</span>}</div>)}
    </section>)}
    {!directory.length&&'暂无附件'}
   </div>
  </Panel>}
  {docGroup&&<Panel heading="金山文档" close={()=>viewDocs('')}>
   <div className="ed-doc-list"><b>{docGroup.j.title}</b>
    {linkedDocs(docGroup.instances).map(({doc,date})=><div className="ed-titlerow" key={doc.url}><DocAnchor doc={doc}/>{date&&<span>{date}</span>}</div>)}
   </div>
  </Panel>}
  {panel&&<Editor key={panel.id} deleting={deleting} offline={!online&&!syncing} job={panel} all={yearOf(panel)===y?all:everyJob.filter(j=>yearOf(j)===yearOf(panel))} month={which?.start?+which.start.slice(5,7):m} day={which?.start?+which.start.slice(8):d} write={write} close={close} busy={busy} error={error} occ={which}/>}
 {moving&&<Panel heading="调整重复安排" close={close}><div className="moveDialog"><h3>{moving.o.job.title}</h3>
 <div className="moveDates"><span>{tip(moving.o.start,moving.o.end)}</span><ArrowRight size={20}/><b>{tip(moving.a,moving.b)}</b></div>
 {(['one','future','all'] as Scope[]).map(s=><button type="button" key={s} disabled={busy} onClick={()=>applyMove(moving.o,moving.a,moving.b,s)}>{scopes[s]}<ChevronRight size={17}/></button>)}{error&&<p role="alert">{error}</p>}</div></Panel>}
 {imp&&<ImportDialog year={y} all={all} previous={everyJob.filter(j=>yearOf(j)===y-1)} mode={imp} close={close} error={error} busy={busy} onApply={batch=>{if(batch.length)void run({batch}).then(r=>{if(r){clear();setScale('年');view(0)}})}}/>}
 {toast&&<div className="toast" role="status">{toast}{undo&&<button type="button" onClick={undoMove} disabled={busy}><Undo2 size={16}/>撤销改期</button>}</div>}
 </>
}
