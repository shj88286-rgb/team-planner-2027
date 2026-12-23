'use client';
import {useState,useEffect,useRef,useCallback,type DragEvent} from 'react';
import {CalendarDays,CalendarRange,Rows3,Settings2,GripVertical,Search,Plus,ChevronDown,ChevronUp,ChevronRight,ChevronLeft,Link2,Check,X,Pencil,Trash2,RotateCcw,ListFilter} from 'lucide-react';
import {Editor,Select,Avatar} from './Editor';
import {business,people,months,work,datesFor,count,days,wd,dayName,extra,holiday,total,timing,origin,span,pending,period,periodLabel,blank,freq,type Snapshot,type Job} from '@/lib/plan';

import {SyncStatus,SyncNotices,WorkVersion} from './SnapshotView';
import {AccessError,parseInvite,bestCopy,clearSaved} from '@/lib/edition';
import {projected,synchronize,readDrafts,type Operation} from '@/lib/sync';
import type {Change} from '@/lib/pending';
import type {Head} from '@/lib/live';
const cols={title:'工作事项',body:'工作内容',time:'工作时间',who:'负责人'};
type Col=keyof typeof cols;
const standard=Object.keys(cols) as Col[];
const sizes={title:'minmax(158px,1.5fr)',body:'minmax(230px,3.75fr)',time:'minmax(134px,1.21fr)',who:'minmax(106px,1fr)'};
const views=['全年计划','月度安排','工作日历'];
type Order={cols:Col[];rows:string[]};
function move<T>(arr:T[],from:number,to:number){
 const copy=arr.slice();
 if(from<0||to<0||from>=arr.length||to>=arr.length)return copy;
 copy.splice(to,0,...copy.splice(from,1));return copy;
}
const explain=(e:unknown)=>e instanceof Error&&/[一-龥]/.test(e.message)?e.message:'连接暂时中断，请稍后重试。';
function byDate(j:Job,m:number,jobs:Job[]){
 const d=datesFor(j,m,jobs);
 if(origin(j,jobs).freq==='daily')return '含调休上班日';
 return d.length?d.join('、')+'日':'日期待定';
}
const freqChoices={all:'全部时间',...freq,first:'月初',mid:'每月15日',last:'月底',float:'日期待定'};
export default function Board(){
 const [data,setData]=useState<Snapshot|null>(null),[error,err]=useState(''),[busy,setBusy]=useState(false),[toast,notify]=useState('');
 const [tab,view]=useState(0),[m,month]=useState(1),[d,day]=useState(4);
 const [p,person]=useState('all'),[f,frequency]=useState('all'),[q,query]=useState('');
 const [panel,show]=useState<Job|null>(null),[order,setOrder]=useState<Order>({cols:standard,rows:[]}),[pop,open]=useState(false);
 const [mark,setMark]=useState(''),drag=useRef<{type:'col'|'row';id:string}|null>(null),popover=useRef<HTMLDivElement>(null);
 const link=parseInvite(location.hash);
 const [invalid,setInvalid]=useState(false);
 const [online,setOnline]=useState(false),[syncing,setSyncing]=useState(true),[deleting,setDeleting]=useState(false);
 const [itemsPending,queue]=useState<Change[]>([]),[reasons,reason]=useState<Record<string,string>>({});
 const [forks,setForks]=useState<Head[][]>([]);
 const last=useRef<Snapshot|null>(null),serial=useRef(0),locked=useRef(false),reloading=useRef(false),connected=useRef(false);
 const selected=useRef('');
 const run=useCallback(async(action?:Operation,manual=false)=>{
  if(locked.current||(!action&&reloading.current))return;
  if(!link){err('请粘贴小组分享的完整协作链接。');setSyncing(false);return}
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
    show(null);setDeleting(false);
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
 useEffect(()=>{void run();const today=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Shanghai'}));if(today.getFullYear()===2027){month(today.getMonth()+1);day(today.getDate())}},[run]);
 useEffect(()=>{
  if(panel||!link||busy)return;
  const focus=()=>{if(!document.hidden)void run()};
  const timer=setInterval(focus,30000);
  let timer2=0;
  if(itemsPending.length&&!online&&navigator.onLine)timer2=window.setTimeout(focus,900);
  const storage=(ev:StorageEvent)=>{if(ev.key?.startsWith('team-planner-2027/pending/'))focus()};
  window.addEventListener('focus',focus);window.addEventListener('online',focus);window.addEventListener('storage',storage);document.addEventListener('visibilitychange',focus);
  return()=>{clearInterval(timer);clearTimeout(timer2);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',focus)};
 },[run,panel,link,busy,online,itemsPending.length]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>notify(''),2600);return()=>clearTimeout(t)},[toast]);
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
  const off=(e:PointerEvent)=>{if(!popover.current?.contains(e.target as Node))open(false)};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')open(false)};
  document.addEventListener('pointerdown',off);document.addEventListener('keydown',esc);
  return()=>{document.removeEventListener('pointerdown',off);document.removeEventListener('keydown',esc)}
 },[]);
 const setLayout=(o:Order)=>{setOrder(o);try{localStorage.setItem(key,JSON.stringify(o))}catch{notify('本次排序仅在当前页面有效')}};
 const clear=()=>{person('all');frequency('all');query('')};
 const changeMonth=(v:number)=>{month(v);day(business[v][0])};
 const close=()=>{if(!locked.current){show(null);setDeleting(false);err('');void run()}};
 const write=async(job:Job,del=false)=>{
  if(locked.current)return;
  const res=await run({job,del,prior:selected.current});
  if(!res||del)return;
  clear();
  const tasks=projected(res.data,res.items);
  if(tab){
   const target=count(job,m,tasks)?m:months.find(mo=>count(job,mo,tasks))||m;
   month(target);day(datesFor(job,target,tasks)[0]||business[target][0])
  }
 };
 if(!data)return <main className="gate"><div>
  <img src="./favicon.svg" width="46" height="46" alt=""/>
  <h1>2027 年工作计划</h1><p role="status">{error||'正在载入工作计划…'}</p>
  {error&&<form className="restoreLink" onSubmit={e=>{
   e.preventDefault();
   const route=parseInvite(String(new FormData(e.currentTarget).get('invite')||''));
   if(!route){setInvalid(true);return}
   history.replaceState(null,'',location.pathname+'#'+route);location.reload();
  }}>
  <input type="password" name="invite" autoComplete="off" aria-label="完整协作链接" placeholder="粘贴完整链接，包含 # 后的内容" onChange={()=>setInvalid(false)}/>
  <button className="primary" type="submit">打开计划</button>
  {invalid&&<span role="alert">链接不完整，请让同事重新复制协作链接。</span>}
  </form>}
  {error&&link&&<button className="textBtn" onClick={retry}>重新连接</button>}
 </div></main>;
 const jobs=projected(data,itemsPending);
 people.splice(0,people.length,...data.people);
 const personChoices=Object.fromEntries([['all','全部负责人'],...people.map(p=>[p,p])]);
 const copyTeamLink=async()=>{
  const link=location.origin+location.pathname+'#'+parseInvite(location.hash);
  try{await navigator.clipboard.writeText(link);notify('已复制链接，拿到链接的人都能编辑')}
  catch{window.prompt('复制协作链接，拿到链接的人都能编辑',link)}
 };
 const ids=Array.from(new Set([...order.rows,...jobs.map(j=>j.id)])).filter(i=>jobs.some(j=>j.id===i));
 const all=ids.map(i=>jobs.find(j=>j.id===i)!);
 const items=all.filter(j=>{
  const z=origin(j,all);
  return (p==='all'||people[j.who]===p)&&(f==='all'||f===z.freq||z.rules.includes(f)||(f==='float'&&(tab?pending(z,m):months.some(n=>pending(z,n)))))&&[j.title,j.body,j.file,people[j.who],...timing(j,all)].join(' ').toLowerCase().includes(q.trim().toLowerCase());
 });
 const list=tab?items.filter(j=>count(j,m,all)>0):items;
 const unset=tab?items.filter(j=>pending(j,m,all)&&span(origin(j,all))>1):[];
 const daily=(v:number)=>list.filter(j=>datesFor(j,m,all).includes(v));
 const start=(e:DragEvent,type:'row'|'col',id:string)=>{drag.current={type,id};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id)};
 const end=()=>{drag.current=null;setMark('')};
 const transfer=(e:DragEvent,type:'row'|'col',id:string,drop=false)=>{
  const from=drag.current;if(!from||from.type!==type)return;
  e.preventDefault();setMark(id);
  if(!drop)return;
  if(type==='row')setLayout({...order,rows:move(ids,ids.indexOf(from.id),ids.indexOf(id))});
  else setLayout({...order,cols:move(order.cols,order.cols.indexOf(from.id as Col),order.cols.indexOf(id as Col))});
  end()
 };
 const edit=(j:Job,del=false)=>{
  if(locked.current)return;
  if(forks.some(g=>g[0].id===j.id)){notify('请先在页面上方核对不同版本');window.scrollTo({top:0,behavior:'smooth'});return}
  selected.current=itemsPending.find(c=>c.job.id===j.id)?.key||'';
  setDeleting(del);err('');show(j);
 };
 const moveRow=(j:Job,delta:number)=>{const i=ids.indexOf(j.id);setLayout({...order,rows:move(ids,i,i+delta)})};
 const cell=(j:Job,c:Col)=>{
  if(c==='title')return <button onClick={()=>edit(j)} className="jobTitle">{j.title}{itemsPending.some(c=>c.job.id===j.id)&&<small className="pendingMark">待同步</small>}</button>;
  if(c==='body')return <span className="bodyText">{j.body||'—'}</span>;
  if(c==='who')return <span className="person"><Avatar person={j.who}/>{people[j.who]}</span>;
  const [label,detail]=timing(j,all);
  const pre=origin(j,all).tentative;
  return <button className="when" onClick={()=>edit(j)} aria-label={j.title+'工作时间'}><span>{label}</span><small>{tab?byDate(j,m,all):detail}{pre&&!(j.overrides[m]&&tab)?' · 预排':''}</small></button>
 };
 const agenda=(j:Job)=><button key={j.id} className="agendaItem" onClick={()=>edit(j)}><span className={'bar a'+j.who}/><span><b>{j.title}</b><small>{people[j.who]}{j.tentative&&!j.overrides[m]?' · 预排':''}</small></span><Pencil size={15}/></button>;
 const grid='32px '+order.cols.map(c=>sizes[c]).join(' ')+' minmax(86px,.8fr) 78px';
 return <>
 <header className="top"><div className="wrap">
  <div className="brand"><img src="./favicon.svg" alt=""/><b>{data.unitName}</b><i/><span>{data.department}</span></div>
  <div className="account"><SyncStatus online={online} syncing={syncing||busy} count={itemsPending.length+forks.length} retry={retry}/><button className="teamLink" onClick={copyTeamLink} aria-label="复制协作链接" title="拿到协作链接的人都能查看和编辑全部事项"><Link2 size={17}/><span>复制协作链接</span></button></div>
 </div></header>
 <div className="mast"><div className="land"></div><div className="wrap">
 <h1><span>2027</span> 年工作计划</h1>
 <nav aria-label="工作计划视图">{views.map((v,i)=>{const Icon=[Rows3,CalendarRange,CalendarDays][i];return <button key={i} aria-pressed={i===tab} onClick={()=>{view(i);open(false)}}><Icon size={18}/>{v}</button>})}</nav>
 </div></div>
 <main className="wrap">
 <SyncNotices online={online} syncing={syncing} items={itemsPending} reasons={reasons} server={data.jobs} blocked={forks.map(g=>g[0].id)} discard={key=>void run({remove:key})} replace={(key,rev)=>void run({replace:key,rev})} busy={busy} retry={retry}/>
 {forks.map(g=><section className="syncNotice" key={g[0].id}><b>同一事项被同时修改，请选择要保留的版本</b>
  <div className="syncVersions compare">{g.map((v,i)=><div key={v.tag}>
   {v.job?<WorkVersion label={'版本 '+(i+1)} job={v.job} all={data.jobs}/>:<p>删除「{g.find(a=>a.job)?.job?.title||'该事项'}」</p>}
   <div className="syncActions"><button disabled={!online||busy||syncing} onClick={()=>{
    if(window.confirm('确认将此选择同步给所有人？其他版本将移除。'))void run({choice:{id:v.id,keep:v.tag,tags:g.map(a=>a.tag)}})
   }}>{v.job?'保留这个版本':'确认删除'}</button></div>
  </div>)}</div></section>)}
 <div className="tools">
  {tab!==0&&<div className="month"><button aria-label="上月" disabled={m===1} className="icon" onClick={()=>changeMonth(m-1)}><ChevronLeft/></button><Select label="月份" choices={Object.fromEntries(months.map(n=>[n,n+' 月']))} value={String(m)} onChange={v=>changeMonth(+v)}/><button className="icon" aria-label="下月" onClick={()=>changeMonth(m+1)} disabled={m===12}><ChevronRight/></button></div>}
  <label className="search"><Search size={18}/><input aria-label="搜索事项、内容或姓名" placeholder="搜索事项、内容或姓名" value={q} onChange={e=>query(e.target.value)}/>{q&&<button aria-label="清空搜索" onClick={()=>query('')}><X size={15}/></button>}</label>
  <div className="filters"><Select label="按负责人筛选" value={p} choices={personChoices} onChange={person}/><Select label="按工作时间筛选" value={f} choices={freqChoices} onChange={frequency}/></div>
  <div className="actions">
  {tab!==2&&<div className="popAnchor" ref={popover}><button className="config" aria-label="排列设置" aria-expanded={pop} onClick={()=>open(!pop)}><Settings2 size={18}/><span>排列设置</span></button>
   {pop&&<div className="popover"><div className="between"><b>列顺序</b><button className="textBtn" onClick={()=>{setLayout({cols:standard,rows:[]});open(false)}}><RotateCcw size={15}/>恢复默认</button></div>
   {order.cols.map((c,i)=><div key={c} className="reorder">{cols[c]}<button aria-label={cols[c]+'左移'} className="icon" disabled={i===0} onClick={()=>setLayout({...order,cols:move(order.cols,i,i-1)})}><ChevronUp/></button><button aria-label={cols[c]+'右移'} className="icon" disabled={i===3} onClick={()=>setLayout({...order,cols:move(order.cols,i,i+1)})}><ChevronDown/></button></div>)}
   <p className="note">排列仅影响你在本设备上的视图。</p></div>}
  </div>}
  <button className="primary add" disabled={busy} onClick={()=>edit(blank(p!=='all'?people.indexOf(p):0,m,d))}><Plus size={20}/>添加事项</button>
  </div>
 </div>
 {(p!=='all'||f!=='all'||q)&&<div className="filterInfo"><ListFilter size={16}/>筛选出 {list.length} 项工作<button className="textBtn" onClick={clear}>清除筛选</button></div>}
 {error&&!panel&&<div role="alert">{error} <button className="textBtn" onClick={retry}>重新载入</button></div>}
 {tab===2?<section className="calendar">
  <div className="monthGrid">
   <div className="weekdays">{'一二三四五六日'.split('').map(x=><span key={x}>周{x}</span>)}</div>
   <div className="datesGrid">{days(m).map(v=>{
    const events=daily(v),rest=!work(m,v),badge=extra(m,v)?'班':holiday(m,v)?'休':'';
    return <button key={v} style={v===1?{gridColumnStart:wd(m,v)+1}:undefined} onClick={()=>day(v)} aria-label={m+'月'+v+'日 '+events.length+'项工作'} aria-pressed={v===d} className={'dateCell'+(rest?' rest':'')}><span>{v}{badge&&<small>{badge}</small>}</span>
    <span className="compact">{events.length||''}</span><div className="eventNames">{[...events].sort((a,b)=>Number(a.freq==='daily')-Number(b.freq==='daily')).slice(0,2).map(j=><span key={j.id} className={'a'+j.who}>{j.title}</span>)}{events.length>2&&<small>另 {events.length-2} 项</small>}</div></button>
   })}</div>
   <div className="legend">{people.map((pr,i)=><span key={pr}><i className={'a'+i}/>{pr}</span>)}</div>
  </div>
  <aside><h2>{m} 月 {d} 日 <small>{dayName(m,d)}</small></h2>{daily(d).length?daily(d).map(agenda):<p className="note">{work(m,d)?'这一天暂无安排':'休息日'}</p>}
  {list.some(j=>pending(j,m,all))&&<><h3>本月待定</h3>{list.filter(j=>pending(j,m,all)).map(agenda)}</>}</aside>
 </section>:<section className="planTable" role="table" aria-label={views[tab]}>
 <div role="row" style={{gridTemplateColumns:grid}} className="row headings"><span/>{order.cols.map(c=><div role="columnheader" draggable key={c} onDragStart={e=>start(e,'col',c)} onDragOver={e=>transfer(e,'col',c)} onDrop={e=>transfer(e,'col',c,true)} onDragEnd={end} className={mark===c?'marked':''}>{cols[c]}</div>)}<div className="number" role="columnheader">{tab?'本月计划':'全年计划'}</div><div role="columnheader" className="operationHead">操作</div></div>
 {list.map(j=><div key={j.id} role="row" className={'row dataRow'+(mark===j.id?' over':'')} style={{gridTemplateColumns:grid}} onDragOver={e=>transfer(e,'row',j.id)} onDrop={e=>transfer(e,'row',j.id,true)}>
  <div className="grip" draggable onDragStart={e=>start(e,'row',j.id)} onDragEnd={end} title="拖动调整顺序"><GripVertical size={17}/></div>
  {order.cols.map(c=><div role="cell" key={c} className={'cell '+c}><label>{cols[c]}</label>{cell(j,c)}</div>)}
  <div className="number cell" role="cell"><label>{tab?'本月计划':'全年计划'}</label><b>{tab?count(j,m,all):total(j,all)}</b>{j.unit}</div>
  <div className="rowControls" role="cell"><button aria-label={'编辑'+j.title} title="编辑事项" className="icon" onClick={()=>edit(j)}><Pencil/></button><button aria-label={'删除'+j.title} className="icon removeJob" title="删除事项" onClick={()=>edit(j,true)}><Trash2/></button></div>
  <div className="rowMove"><button aria-label="上移事项" className="icon" onClick={()=>moveRow(j,-1)} disabled={ids[0]===j.id}><ChevronUp/></button><button aria-label="下移事项" className="icon" onClick={()=>moveRow(j,1)} disabled={ids[ids.length-1]===j.id}><ChevronDown/></button></div>
 </div>)}
 {!list.length&&<div className="empty">当前没有符合条件的工作</div>}
 </section>}
 {unset.map(j=><div className="pending" key={j.id}>{periodLabel(origin(j,all),period(origin(j,all),m))}待安排<button className="textBtn" onClick={()=>edit(j)}>{j.title}</button> {people[j.who]}</div>)}
 <div className="foot"><span>{tab?m+' 月 · '+business[m].length+' 个工作日':'全年 '+business.flat().length+' 个工作日'}　共 {list.length} 项工作</span>{tab!==2&&<span>拖动表头调整列顺序，拖动左侧手柄调整事项顺序</span>}</div>
 </main>
 {panel?<Editor key={panel.id} deleting={deleting} offline={!online&&!syncing} job={panel} all={all} month={m} day={d} write={write} close={close} busy={busy} error={error}/>:null}
 {toast&&<div className="toast" role="status"><Check size={18}/>{toast}</div>}
 </>
}
