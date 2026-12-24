import {useState,useEffect,useRef,useCallback,type DragEvent} from 'react';
import {CalendarDays,ChartGantt,Rows3,GripVertical,Search,Plus,ChevronDown,ChevronUp,Link2,Check,X,Pencil,Trash2,RotateCcw,Ellipsis,Upload,Download,Copy,CalendarClock,Video,ChevronRight,Filter,ArrowDownUp} from 'lucide-react';
import {Editor,Select,Panel} from './Editor';
import Calendar from './Calendar';
import Timeline from './Timeline';
import {ImportDialog} from './Tools';
import {exportSheet} from '@/lib/files';
import {people,personOrder,ownerIds,color,kinds,kindOf,occurrences,months,yearOf,iso,days,short,today,changeOcc,period,periodLabel,origin,timing,blank,valid,validate,type Job,type Snapshot,type Occ,type Scope,type ViewProps} from '@/lib/plan';
import {SyncStatus,SyncNotices,WorkVersion} from './SnapshotView';
import {AccessError,parseInvite,bestCopy,clearSaved} from '@/lib/edition';
import {projected,synchronize,readDrafts,type Operation} from '@/lib/sync';
import type {Change} from '@/lib/pending';
import type {Head} from '@/lib/live';
const cols={title:'工作事项',body:'工作内容',time:'工作时间',who:'负责人'};
type Col=keyof typeof cols;
const standard=Object.keys(cols) as Col[];

const sizes={title:'minmax(185px,1.6fr)',body:'minmax(210px,3.1fr)',time:'minmax(150px,1.45fr)',who:'minmax(98px,1fr)'};
const views=['工作计划','工作日历','协作时间轴'];
const years=Array.from({length:11},(_,i)=>2026+i);
const dateNow=today();
const initial=dateNow<'2027-01-01'?'2027-01-04':dateNow>'2036-12-31'?'2036-12-31':dateNow;
const periods=Object.fromEntries([['all','全年'],...[1,2,3,4].map((n)=>['q'+n,'第'+'一二三四'[n-1]+'季度']),...months.map(n=>['m'+n,n+'月'])]);
const typeList={all:'全部类型',...kinds,unscheduled:'待排期'};
const tint=(i:number)=>({background:color(i)});
type Order={cols:Col[];rows:string[]};
function move<T>(arr:T[],from:number,to:number){
 const copy=arr.slice();
 if(from<0||to<0||from>=arr.length||to>=arr.length)return copy;
 copy.splice(to,0,...copy.splice(from,1));return copy;
}
const explain=(e:unknown)=>e instanceof Error&&/[一-龥]/.test(e.message)?e.message:'连接暂时中断，请稍后重试。';
export default function Board(){
 const [data,setData]=useState<Snapshot|null>(null),[error,err]=useState(''),[busy,setBusy]=useState(false),[toast,notify]=useState('');

 const [tab,view]=useState(0),[date,go]=useState(initial),[range,setRange]=useState('all');
 const [y,m,d]=date.split('-').map(Number);
 const [which,setOcc]=useState<Occ|undefined>(),[moving,setMoving]=useState<{o:Occ;a:string;b:string}|null>(null);
 const [imp,importing]=useState<'year'|'file'|null>(null),[arrange,sort]=useState(false);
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
  const timer=setInterval(focus,30000);
  let timer2=0;
  if(itemsPending.length&&!online&&navigator.onLine)timer2=window.setTimeout(focus,8000);
  const storage=(ev:StorageEvent)=>{if(ev.key?.startsWith('team-planner-2027/pending/'))focus()};
  window.addEventListener('focus',focus);window.addEventListener('online',focus);window.addEventListener('storage',storage);document.addEventListener('visibilitychange',focus);
  return()=>{clearInterval(timer);clearTimeout(timer2);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',focus)};
 },[run,panel,imp,moving,link,busy,online,itemsPending.length]);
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

 const close=()=>{if(!locked.current){show(null);setDeleting(false);setMoving(null);setOcc(undefined);importing(null);err('');void run()}};
 const changeDate=(s:string)=>{if(valid(s)){go(s);if(+s.slice(0,4)!==y){setRange('all');clear()}}};
 if(!data)return <main className="gate"><div>
  <img src="./favicon.svg" width="46" height="46" alt=""/>
  <h1>工作计划管理</h1><p role="status">{error||'正在载入工作计划…'}</p>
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
 const everyJob=projected(data,itemsPending),jobs=everyJob.filter(j=>yearOf(j)===y);
 people.splice(0,people.length,...data.people);
 const copyTeamLink=async()=>{
  const link=location.origin+location.pathname+'#'+parseInvite(location.hash);
  try{await navigator.clipboard.writeText(link);notify('已复制链接，拿到链接的人都能编辑')}
  catch{window.prompt('复制协作链接，拿到链接的人都能编辑',link)}
 };
 const ids=Array.from(new Set([...order.rows,...jobs.map(j=>j.id)])).filter(i=>jobs.some(j=>j.id===i));
 const all=ids.map(i=>jobs.find(j=>j.id===i)!);

 const qstr=q.trim().toLowerCase();
 const criterion=(j:Job)=>(p==='all'||ownerIds(j).includes(Number(p)))&&(f==='all'||f==='unscheduled'||f===kindOf(j))&&(!qstr||[j.title,j.body,j.file,j.place,...ownerIds(j).map(i=>people[i]),...(j.parts||[]).map(t=>t.title),...timing(j,all)].join(' ').toLowerCase().includes(qstr));
 const windowed=tab===0&&range!=='all';
 const mo=+range.slice(1),monthStart=range.startsWith('q')?mo*3-2:mo,monthEnd=range.startsWith('q')?mo*3:mo;
 const from=windowed?iso(monthStart,1,y):iso(1,1,y),to=windowed?iso(monthEnd,days(monthEnd,y).length,y):iso(12,31,y);
 const visible=(o:Occ)=>o.start?f!=='unscheduled'&&o.start<=to&&o.end>=from:(!windowed||o.key==='unset'||months.some(a=>a>=monthStart&&a<=monthEnd&&o.key==='p:'+period(origin(o.job,all),a)));
 const groups=all.map(j=>{
   const instances=occurrences(j,all).filter(o=>visible(o)&&criterion(o.job));
   const matching=criterion(j);
   const pendingPart=j.parts?.some(x=>!x.date);
   return {j,instances,show:instances.length||matching&&((!windowed&&f!=='unscheduled')||pendingPart||j.parts?.some(t=>t.date&&t.date<=to&&t.end>=from&&f!=='unscheduled'))}
 }).filter(t=>t.show);
 if(windowed&&!order.rows.length)groups.sort((a,b)=>(a.instances.find(v=>v.start)?.start||'z').localeCompare(b.instances.find(v=>v.start)?.start||'z'));
 const list=groups.map(v=>v.j),events=groups.flatMap(v=>v.instances);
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
  setDeleting(del);err('');show(all.find(v=>v.id===j.id)||j);
 };
 const moveRow=(j:Job,delta:number)=>{const i=ids.indexOf(j.id);setLayout({...order,rows:[...move(ids,i,i+delta),...order.rows.filter(k=>!ids.includes(k))]})};

 const create=(s?:string)=>{
  const a=s||(!tab&&windowed?from:date);
  const [yy,mm,dd]=a.split('-').map(Number);
  if(!valid(a))return;
  if(yy!==y)changeDate(a);
  const j=blank(p==='all'?0:+p,mm,dd,yy);
  const kind=f in kinds?f as Job['kind']:s?'urgent':'project';
  const unset=!s&&tab===0;
  edit({...j,kind,freq:unset?'unset':'once',rules:[unset?'unset':'once'],date:unset?'':a});
 };
 const submit=(j:Job,del=false,prior=selected.current)=>{
  if(locked.current)return;
  if(!validate(j)){err('请核对事项的负责人及起止时间');return}
  void run({job:j,del,prior}).then(r=>{if(r&&!del&&!j.id){clear();if(['once','annual'].includes(j.freq)&&j.date)changeDate(j.date);if(windowed)setRange('all')}})
 };
 const write=(j:Job,del=false,scope:Scope='all')=>{
  if(scope!=='all'&&panel&&which&&j.id&&panel.id===j.id){
   try{submit(changeOcc(panel,which,j.date,j.end||j.date,scope,del,j))}catch(e){err(explain(e))}return;
  }
  submit(j,del,j.id?selected.current:'');
 };
 const applyMove=(o:Occ,a:string,b:string,scope:Scope)=>{
  const job=all.find(j=>j.id===o.job.id);
  if(!job||locked.current)return;
  if(job.rev!==o.job.rev){setMoving(null);notify('这项工作已更新，请重新调整');return}
  if(forks.some(g=>g[0].id===job.id)){notify('请先核对不同版本');return}
  try{
   const updated=changeOcc(job,o,a,b,scope);
   if(!validate(updated))throw Error('请核对起止日期');
   submit(updated,false,itemsPending.find(c=>c.job.id===job.id)?.key||'');
  }catch(e){notify(explain(e));setMoving(null)}
 };
 const vp:ViewProps={jobs:list,all,events,date,onDate:changeDate,onAdd:create,busy,onEdit:(j,o)=>edit(j,false,o),onMove:(o,a,b)=>{
  if(!valid(a,y)||!valid(b,y)){notify('请选择本年度内的日期');return}
  if(!o.start||o.part||['once','annual','unset'].includes(o.job.freq))applyMove(o,a,b,'one');
  else setMoving({o,a,b})
 }};
 const cell=(j:Job,c:Col,instances:Occ[])=>{
  const kind=kindOf(j),n=j.parts?.length;
  if(c==='title')return <button onClick={()=>edit(j)} className="jobTitle"><b>{j.title}</b><span className={'typeLabel '+kind}>{kind==='meeting'&&<Video size={13}/>}{kinds[kind]}{n?' · '+n+' 项分工':''}</span>{itemsPending.some(t=>t.job.id===j.id)&&<span className="pendingMark">待同步</span>}</button>;
  if(c==='body')return <span className="bodyText">{j.body||j.place||j.file||'—'}</span>;
  if(c==='who')return <div className="persons">{ownerIds(j).map(i=><button key={i} onClick={()=>person(p===String(i)?'all':String(i))}><i style={tint(i)}/>{people[i]}</button>)}</div>;
  const [label,detail]=timing(j,all);
  const dates=instances.map(o=>o.start?short(o.start)+(o.end!==o.start?'—'+short(o.end):''):'待排期');
  const specifics=windowed&&dates.length<=3&&j.freq!=='daily'&&j.freq!=='once'&&j.freq!=='annual';
  return <button className="when" onClick={()=>edit(j)} aria-label={j.title+'工作时间'}><span>{specifics?dates.join('、'):label}</span>
   {!specifics&&detail&&j.freq!=='daily'?<span>{detail}{j.tentative?' · 预排':''}</span>:null}</button>
 };
 const grid='35px '+order.cols.map(c=>sizes[c]).join(' ')+' 86px 88px';
 return <>
 <header className="top"><div className="wrap">
  <div className="brand"><img src="./favicon.svg" alt=""/><b>{data.unitName}</b><i/><span>{data.department}</span></div>
  <div className="account"><SyncStatus online={online} syncing={syncing||busy} count={itemsPending.length+forks.length} retry={retry}/><button className="teamLink" onClick={copyTeamLink} aria-label="复制协作链接" title="拿到链接的人都能查看和编辑"><Link2 size={16}/><span>复制协作链接</span></button></div>
 </div></header>
 <div className="mast"><div className="land"/><div className="wrap"><div className="mastTitle">
 <h1>工作计划管理</h1><Select label="切换年份" choices={Object.fromEntries(years.map(n=>[n,n+' 年']))} value={String(y)} onChange={v=>changeDate(iso(m,Math.min(d,days(m,+v).length),+v))}/></div>
 <nav aria-label="工作计划视图">{views.map((v,i)=>{const Icon=[Rows3,CalendarDays,ChartGantt][i];return <button key={i} aria-pressed={i===tab} onClick={()=>{if(i&&windowed)changeDate(from);view(i);open(false)}}><Icon size={18}/>{v}</button>})}</nav>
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

 <div className="toolbar">
 <div className="people" role="group" aria-label="按负责人筛选">
 <button aria-pressed={p==='all'} onClick={()=>person('all')}>全部成员</button>
 {personOrder.map(i=><button key={i} aria-pressed={p===String(i)} onClick={()=>person(p===String(i)?'all':String(i))}><i style={tint(i)}/>{people[i]}</button>)}
 </div>
 <div className="controls">
 <label className="search"><Search size={17}/><input aria-label="搜索事项" placeholder="搜索工作事项" value={q} onChange={e=>query(e.target.value)}/>{q&&<button aria-label="清空搜索" onClick={()=>query('')}><X size={15}/></button>}</label>
 {tab===0&&<Select label="筛选时间" value={range} choices={periods} onChange={setRange}/>}
 <Select label="工作类型筛选" value={f} choices={typeList} onChange={frequency}/>
 <button className="primary add" disabled={busy} onClick={()=>create()}><Plus size={19}/>新增事项</button>
 <div className="popAnchor" ref={popover}>
  <button className="config" title="更多操作" aria-label="更多操作" aria-expanded={pop} onClick={()=>open(!pop)}><Ellipsis size={20}/></button>
  {pop&&<div className="popover">
   <button onClick={()=>{open(false);err('');importing('file')}}><Upload/>导入 Excel</button>
   <button onClick={()=>{open(false);try{exportSheet(list,all,y)}catch{notify('未能导出，请重试')}}} disabled={!list.length}><Download/>导出当前计划</button>
   {y>2026&&<button onClick={()=>{open(false);err('');importing('year')}}><Copy/>沿用上年计划</button>}
   {tab===0&&<><hr/><button onClick={()=>{open(false);sort(!arrange)}}><ArrowDownUp/>调整排列</button><button onClick={()=>{open(false);setLayout({cols:standard,rows:[]})}}><RotateCcw/>恢复默认排序</button></>}
  </div>}
 </div>
 </div></div>
 {arrange&&!tab&&<div className="sortbox">{order.cols.map((c,i)=><div key={c}>{cols[c]}<button aria-label={cols[c]+'左移'} disabled={i===0} onClick={()=>setLayout({...order,cols:move(order.cols,i,i-1)})}><ChevronUp size={15}/></button><button aria-label={cols[c]+'右移'} disabled={i===3} onClick={()=>setLayout({...order,cols:move(order.cols,i,i+1)})}><ChevronDown size={15}/></button></div>)}<button onClick={()=>sort(false)}>完成</button></div>}
 {error&&!panel&&!imp&&!moving&&<div className="warning" role="alert">{error} <button onClick={retry}>重新载入</button></div>}
 <div className="surface">
 {tab===1?<Calendar {...vp}/>:tab===2?<Timeline {...vp}/>:<section className="planTable" role="table" aria-label="工作计划">
 <div role="row" style={{gridTemplateColumns:grid}} className="row headings"><span/>{order.cols.map(c=><div role="columnheader" draggable key={c} onDragStart={e=>start(e,'col',c)} onDragOver={e=>transfer(e,'col',c)} onDrop={e=>transfer(e,'col',c,true)} onDragEnd={end} className={mark===c?'marked':''}>{cols[c]}</div>)}<div className="number" role="columnheader">{!windowed?'全年计划':range[0]==='q'?'季度计划':'本月计划'}</div><div role="columnheader" className="operationHead">操作</div></div>
 {groups.map(({j,instances})=><div key={j.id} role="row" className={'row dataRow'+(mark===j.id?' over':'')} style={{gridTemplateColumns:grid}} onDragOver={e=>transfer(e,'row',j.id)} onDrop={e=>transfer(e,'row',j.id,true)}>
  <div className="grip" draggable onDragStart={e=>start(e,'row',j.id)} onDragEnd={end} title="拖动调整顺序"><GripVertical size={17}/></div>
  {order.cols.map(c=><div role="cell" key={c} className={'cell '+c}><label>{cols[c]}</label>{cell(j,c,instances)}</div>)}
  <div className="number cell" role="cell"><label>计划</label><b>{instances.length}</b>{j.unit}</div>
  <div className="rowControls" role="cell"><button aria-label={'编辑'+j.title} title="编辑事项" className="icon" onClick={()=>edit(j)}><Pencil/></button><button aria-label={'删除'+j.title} className="icon removeJob" title="删除事项" onClick={()=>edit(j,true)}><Trash2/></button></div>

  {arrange&&<div className="rowMove"><button aria-label="上移事项" onClick={()=>moveRow(j,-1)} disabled={ids[0]===j.id}><ChevronUp size={18}/></button><button aria-label="下移事项" onClick={()=>moveRow(j,1)} disabled={ids[ids.length-1]===j.id}><ChevronDown size={18}/></button></div>}
 </div>)}
 {!list.length&&<div className="empty"><CalendarClock size={30}/>{jobs.length?'没有符合条件的工作':y+' 年暂无计划'}{jobs.length?<button onClick={()=>{clear();setRange('all')}}>清除筛选</button>:<button onClick={()=>importing('file')}>导入 Excel</button>}</div>}
 </section>}</div>
 <footer className="foot"><span>共 {list.length} 项工作</span>{y>2027&&<span>暂按周一至周五预排</span>}{(q||f!=='all'||p!=='all'||windowed)&&<button onClick={()=>{clear();setRange('all')}}>清除筛选</button>}</footer>
 </main>
 {panel&&<Editor key={panel.id} deleting={deleting} offline={!online&&!syncing} job={panel} all={all} month={m} day={d} write={write} close={close} busy={busy} error={error} occ={which}/>}
 {moving&&<Panel heading="调整重复事项" close={close}><div className="moveDialog"><h3>{moving.o.job.title}</h3>
 <p>{short(moving.o.start)} → {short(moving.a)}{moving.b!==moving.a?' — '+short(moving.b):''}</p>
 {(['one','future','all'] as Scope[]).map((s,i)=><button key={s} disabled={busy} onClick={()=>applyMove(moving.o,moving.a,moving.b,s)}>{['仅本次','本次及以后','全部'][i]}<ChevronRight size={17}/></button>)}{error&&<p role="alert">{error}</p>}</div></Panel>}
 {imp&&<ImportDialog year={y} all={all} previous={everyJob.filter(j=>yearOf(j)===y-1)} mode={imp} close={close} error={error} busy={busy} onApply={batch=>{if(batch.length)void run({batch}).then(r=>{if(r){clear();setRange('all');view(0)}})}}/>}
 {toast&&<div className="toast" role="status">{toast}</div>}
 </>
}


