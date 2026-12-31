import { Fragment, useEffect, useRef, useState, useMemo, type CSSProperties, type PointerEvent } from 'react';
import {createPortal} from 'react-dom';
import { ChevronRight, Paperclip, Video, X, Plus, CircleDashed, GripVertical } from 'lucide-react';
import { type Occ, type ViewProps, addDays, today, short, ownerName, ownerIds, kindOf, color, iso, days, work, extra, holiday, wd, valid, period, delta, yearOf } from '@/lib/plan';
import './calendar.css';

type Unit = '年'|'月'|'周';
type Drag = { pointer:number; origin:string; item:Occ; mode:'start'|'end'|'move'; x:number; y:number; active:boolean };
type Preview = { start:string; end:string; tone:string; item:Occ; invalid:boolean };
const weeks='一二三四五六日'.split('');
const nums=(n:number)=>Array.from({length:n},(_,i)=>i);
const parts=(s:string)=>s.split('-').map(Number);
const compactScreen='(max-width:760px)';
function dayInfo(s:string) {
 const [y,m,d]=parts(s);
 return {n:d,rest:!work(m,d,y),tag:extra(m,d,y)?'班':holiday(m,d,y)?'休':'',w:wd(m,d,y)};
}
const idFor=(o:Occ)=>o.job.id+'/'+o.key;
const users=(o:Occ)=>o.part?[o.part.who]:ownerIds(o.job);
const names=(o:Occ)=>users(o).map(i=>ownerName(i)).join('、');
const title=(o:Occ)=>o.part?.title||o.job.title;
const tone=(o:Occ)=>color(users(o)[0]);
const bands=(c:string[],alpha='')=>c.length===1?c[0]+alpha:'linear-gradient(90deg,'+c.map((s,i)=>s+alpha+' '+(100*i/c.length)+'% '+(100*(i+1)/c.length)+'%').join(',')+')';
function paint(o:Occ){
 const tones=users(o).map(color);
 const t=tone(o);
 return {'--event-tone':t,'--event-bg':bands(tones,tones.length===1?'1a':'25'),'--stripe':bands(tones),'--event-ink':tones.length>1?'#203950':'color-mix(in srgb,'+t+' 69%, #102442)'} as CSSProperties
}
function ownerCount(o:Occ){return users(o).length}
const meetings=(o:Occ)=>!o.part&&kindOf(o.job)==='meeting';
const time=(o:Occ)=>o.job.startTime&&!o.part?o.job.startTime+(o.job.endTime?'–'+o.job.endTime:''):'';
const span=(s:string,e:string)=>short(s)+(s===e?'':' – '+short(e));
const label=(o:Occ)=>[o.part?o.job.title+' · '+o.part.title:o.job.title, names(o), o.start?o.start.slice(0,4)+'年'+span(o.start,o.end):'待排期',time(o),o.job.place].filter(Boolean).join('　');
const ranked=(o:Occ)=>o.job.freq==='daily'?4:o.start<o.end?0:meetings(o)?1:2;
const sortEvents=(a:Occ,b:Occ)=>ranked(a)-ranked(b)||a.start.localeCompare(b.start)||b.end.localeCompare(a.end)||time(a).localeCompare(time(b));
function inMonth(o:Occ,m:number) {
 if(o.part&&o.job.pendingMonth)return o.job.pendingMonth===m;
 const n=Number(o.key.match(/^p:(\d+)/)?.[1]);
 if(!n)return true;
 return period(o.job,m)===n;
}

// Anchor a move to the day underneath the pointer, including continuation rows.
function proposal(a:Drag,target:string):Preview {
 const {item,origin,mode}=a;
 let {start,end}=item;
 if(!start)start=end=target;
 else if(mode==='start')start=target<end?target:end;
 else if(mode==='end')end=target>start?target:start;
 else {
  const shift=delta(origin||start,target);
  start=addDays(start,shift);
  end=addDays(end,shift);
 }
 const year=yearOf(item.job);
 return {item,start,end,tone:tone(item),invalid:!valid(target,year)||!valid(start,year)||!valid(end,year)};
}

// Reserve one lane for a continuous bar across all of its dates in a week.
function pack(list:Occ[],first:string,last:string) {
 const used:number[]=[];
 return list.filter(o=>o.start<=last&&o.end>=first).map(item=>{
  const start=Math.max(0,delta(first,item.start)), end=Math.min(6,delta(first,item.end));
  const mask=((1<<(end-start+1))-1)<<start;
  let row=0;
  while(used[row]&mask)row++;
  used[row]=(used[row]||0)|mask;
  return {item,start,end,row};
 });
}
type CalendarProps=ViewProps & {isDone:(o:Occ)=>boolean;onToggle:(o:Occ)=>void;hideDone:boolean;onFiles?:(o:Occ)=>void;hasFiles?:(o:Occ)=>boolean;unit:Unit;setUnit:(u:Unit)=>void;owner:string;filterActive:boolean;reset:()=>void;traySlot?:HTMLElement|null};
export default function Calendar({isDone,onToggle,hideDone,onFiles,hasFiles,jobs,events,date,onDate,onEdit,onMove,onAdd,busy,unit,setUnit,owner,filterActive,reset,traySlot}:CalendarProps) {
 const [tray,setTray]=useState(false);
 const [compact,setCompact]=useState(()=>typeof window!=='undefined'&&window.matchMedia(compactScreen).matches);
 const [zoom,setZoom]=useState(''),[pick,setPick]=useState(''), [preview,setPreview]=useState<Preview|null>(null);
 const [y,m,d]=parts(date);
 const now=today(),first=iso(m,1,y),start=addDays(date,-wd(m,d,y));
 const isWeek=unit==='周';
 const displayFirst=isWeek?start:addDays(first,-wd(m,1,y));
 const rows=isWeek?1:Math.ceil((wd(m,1,y)+days(m,y).length)/7);
 const rangeStart=unit==='年'?iso(1,1,y):displayFirst;
 const rangeEnd=unit==='年'?iso(12,31,y):addDays(displayFirst,rows*7-1);
 const dateLabel=(s:string)=>(s.slice(0,4)===String(y)?'':s.slice(0,4)+'年')+short(s);
 const root=useRef<HTMLElement>(null),dialog=useRef<HTMLDialogElement>(null),moving=useRef<Drag|null>(null),skip=useRef(false);
 const cursor=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const query=window.matchMedia(compactScreen);
  const update=()=>setCompact(query.matches);
  query.addEventListener('change',update);
  return ()=>query.removeEventListener('change',update);
 },[]);
 useEffect(()=>{if(zoom&&!dialog.current?.open)dialog.current?.showModal()},[zoom]);
 useEffect(()=>{moving.current=null;setPreview(null);setPick('');setZoom('');setTray(false)},[date,unit,owner,compact]);
 const {planned,waiting,undated,index}=useMemo(()=>{
  const sub:Occ[]=jobs.flatMap(job=>(job.parts||[]).map(part=>({job,part,key:'part:'+part.id,start:part.date,end:part.end||part.date})));
  const details=sub.filter(o=>(owner==='all'||o.part?.who===+owner)&&(!hideDone||!isDone(o)));
  // A parent occupies one lane. A dated subtask also gets a lane when its parent has no dates.
  const orphan=details.filter(o=>o.start&&!events.some(a=>a.job.id===o.job.id&&a.start&&a.start<=o.start&&a.end>=o.end));
  const planned=[...events,...orphan].filter(o=>o.start&&o.start<=rangeEnd&&o.end>=rangeStart).sort(sortEvents);
  const undated=[...events,...details].filter(o=>!o.start&&yearOf(o.job)===y);
  const waiting=undated.filter(o=>inMonth(o,m));
  const index=new Map<string,Occ[]>();
  for(const o of planned){
   let a=o.start<rangeStart?rangeStart:o.start;
   const b=o.end>rangeEnd?rangeEnd:o.end;
   for(;a<=b;a=addDays(a,1)){
    if(!index.has(a))index.set(a,[]);
    index.get(a)!.push(o);
   }
  }
  return {planned,waiting,undated,index};
 },[jobs,events,m,y,owner,rangeStart,rangeEnd,hideDone,isDone]);
 const packed=useMemo(()=>unit==='年'?[]:nums(rows).map(r=>{
  const week=addDays(displayFirst,7*r),end=addDays(week,6),bars=pack(planned,week,end);
  const peak=bars.reduce((v,b)=>Math.max(v,b.row+1),1);
  const shown=isWeek?peak:Math.min(compact?2:4,peak);
  const overflow=nums(7).map(i=>bars.filter(b=>b.row>=shown&&b.start<=i&&b.end>=i).length);
  return {week,end,bars:bars.filter(b=>b.row<shown),shown,overflow};
 }),[unit,rows,displayFirst,planned,isWeek,compact]);
 const selected=waiting.find(o=>idFor(o)===pick);
 const go=(s:string)=>{if(!valid(s))return;setZoom('');setPick('');onDate(s)};
 const open=(o:Occ)=>{setZoom('');setPick('');onEdit(o.job,o)};
 const create=(s:string)=>{
  if(!valid(s)||busy)return;
  setZoom('');
  if(selected){onMove(selected,s,s);setPick('');return}
  onAdd(s);
 };
 const getDay=(x:number,y:number)=>{
  const e=document.elementsFromPoint(x,y).find(n=>n.hasAttribute('data-cal-date')&&root.current?.contains(n));
  return e?.getAttribute('data-cal-date')||'';
 };
 const cancel=()=>{
  if(moving.current)skip.current=true;
  moving.current=null;
  setPreview(null);
 };
 useEffect(()=>{
  const fn=(e:KeyboardEvent)=>{if(e.key==='Escape'){cancel();setPick('');setTray(false)}};
  window.addEventListener('keydown',fn);
  window.addEventListener('blur',cancel);
  return ()=>{window.removeEventListener('keydown',fn);window.removeEventListener('blur',cancel)};
 },[]);
 const begin=(e:PointerEvent<HTMLButtonElement>,item:Occ,origin?:string)=>{
  if(!e.isPrimary||e.button!==0||busy||moving.current)return;
  const mode=(e.target as Element).closest<HTMLElement>('[data-handle]')?.dataset.handle as Drag['mode']||'move';
  moving.current={pointer:e.pointerId,origin:origin??getDay(e.clientX,e.clientY),item,mode,x:e.clientX,y:e.clientY,active:false};
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const hover=(a:Drag)=>{
  const target=getDay(a.x,a.y);
  const next=target?proposal(a,target):null;
  setPreview(prev=>prev?.start===next?.start&&prev?.end===next?.end&&prev?.invalid===next?.invalid?prev:next);
 };
 // While captured, the pointer can stay still at a viewport edge as the page scrolls.
 const scrollEdge=(a:Drag)=>{
  if(moving.current!==a||!root.current)return;
  const edge=48,dy=a.y<edge?-9:a.y>window.innerHeight-edge?9:0;
  if(dy){
   const before=window.scrollY;
   window.scrollBy(0,dy);
   if(before!==window.scrollY)hover(a);
  }
  requestAnimationFrame(()=>scrollEdge(a));
 };
 const drag=(e:PointerEvent,release=false)=>{
  const a=moving.current;
  if(!a||a.pointer!==e.pointerId)return;
  const x=e.clientX,y=e.clientY,touch=e.pointerType==='touch';
  if(!a.active){
   if(Math.hypot(x-a.x,y-a.y)<(touch?10:5)){
    if(release)moving.current=null;
    return;
   }
   a.active=true;
   skip.current=true;
   if(!release)requestAnimationFrame(()=>scrollEdge(a));
  }
  a.x=x;a.y=y;
  if(release){
   const target=getDay(x,y);
   cancel();
   if(!target||busy)return;
   const {item,start,end,invalid}=proposal(a,target);
   if(!invalid&&(start!==item.start||end!==item.end)){setPick('');onMove(item,start,end)}
   return;
  }
  if(cursor.current){
   const left=Math.max(8,Math.min(x+(touch?-92:14),window.innerWidth-208));
   const top=Math.max(8,Math.min(y+(touch&&y>80?-72:18),window.innerHeight-68));
   cursor.current.style.transform='translate3d('+left+'px,'+top+'px,0)';
  }
  hover(a);
 };
 const hit=(s:string)=>preview&&!preview.invalid&&preview.start<=s&&preview.end>=s;
 // Keep the checkbox separate from the edit/drag button so checking a task never moves it.
 const check=(o:Occ,style?:CSSProperties)=>{
  const done=isDone(o),action=(done?'取消完成':'标为完成')+' · '+label(o);
  return <label className="cl-check" title={action} style={style}>
   <input type="checkbox" aria-label={action} checked={done} disabled={busy} onChange={()=>{setPick('');onToggle(o)}}/>
  </label>
 };
 const partsOn=(o:Occ,s:string):Occ[]=>o.part?[]:(o.job.parts||[])
  .filter(p=>p.date&&p.date<=s&&(p.end||p.date)>=s&&(owner==='all'||+owner===p.who))
  .map(part=>({job:o.job,part,key:'part:'+part.id,start:part.date,end:part.end||part.date}))
  .filter(t=>!hideDone||!isDone(t));
 const agenda=(s:string,mobile=false)=><div className={'cl-agenda'+(mobile?' cl-slim':'')+(hit(s)?' cl-hit':'')} key={s}
   data-cal-date={mobile?s:undefined} style={{'--hit':preview?.tone} as CSSProperties}>
  <header><strong>{dateLabel(s)}　周{weeks[dayInfo(s).w]}</strong>
  <button aria-label={(selected?'排到':'新增')+dateLabel(s)+(selected?'':'事项')} onClick={()=>create(s)}><Plus size={16}/>{selected?'排到当天':'新增'}</button>
  {!mobile&&<button aria-label="关闭" onClick={()=>setZoom('')}><X size={18}/></button>}</header>
  <div>{(index.get(s)||[]).map(o=><Fragment key={idFor(o)}><div className="cl-job">{check(o)}<button data-owner-count={ownerCount(o)} data-done={isDone(o)||undefined} style={paint(o)} title={label(o)} onClick={()=>open(o)}
   onPointerDown={mobile?e=>{if((e.target as Element).closest('[data-handle]'))begin(e,o,s)}:undefined}>
   {mobile&&<span className="cl-grip" data-handle="move" title="拖动改期"><GripVertical size={17}/></span>}
   <span><b>{meetings(o)&&<Video size={15}/>}{title(o)}</b><span>{[time(o),o.start!==o.end&&span(o.start,o.end),names(o),o.job.place].filter(Boolean).join(' · ')}</span>
   </span>
   {mobile&&s===o.end?<span className="cl-grip" data-handle="end" title="拖动调整结束日期"><ChevronRight size={16}/></span>:<ChevronRight size={16}/>}
  </button></div>
   {partsOn(o,s).map(t=><div key={idFor(t)} className="cl-job cl-subjob">{check(t)}
    <button data-owner-count={1} data-done={isDone(t)||undefined} style={paint(t)} title={label(t)} onClick={()=>open(t)}>
     <b>{names(t)} · {title(t)}</b><ChevronRight size={15}/>
    </button>
   </div>)}
  </Fragment>)}
  {!index.get(s)?.length&&<button className="cl-clear" onClick={()=>create(s)}>{dayInfo(s).rest?'休息日':'暂无安排'}</button>}</div>
 </div>;

 const drawRow=({week,end,bars,shown,overflow}:typeof packed[number])=>{
  return <div key={week} className="cl-row" style={{'--rows':shown,'--more':overflow.some(Boolean)?'24px':'5px'} as CSSProperties}>
   {nums(7).map(i=>{
    const s=addDays(week,i), info=dayInfo(s),out=(!isWeek&&parts(s)[1]!==m)||parts(s)[0]!==y;
    const count=index.get(s)?.length||0;
    const addLabel=(selected?'排到':'新增')+dateLabel(s)+(selected?'':'事项');
    return <Fragment key={s}><button type="button" className={'cl-day'+(info.rest?' cl-rest':'')+(out?' cl-out':'')+(s===now?' cl-current':'')+(s===date?' cl-focus':'')+(hit(s)?' cl-hit':'')}
     disabled={!valid(s)} aria-label={dateLabel(s)+' '+count+'项工作'+(selected?'，排到当天':!out&&!count?'，新增事项':'')} aria-current={s===now?'date':undefined}
     data-cal-date={valid(s)?s:undefined} style={{gridColumn:i+1,'--hit':preview?.tone} as CSSProperties}
     onClick={()=>{
      if(out&&!selected){go(s);return}
      if(selected||!count)create(s);
      else if(compact)go(s);
      else setZoom(s);
     }}>
     <span><b>{info.n}</b>{info.tag&&<em>{info.tag}</em>}</span>
    </button>
    {valid(s)&&!compact&&<button type="button" className="cl-add" style={{gridColumn:i+1}} aria-label={addLabel} title={addLabel}
     tabIndex={count||out?0:-1} onClick={()=>create(s)}><Plus size={16}/></button>}</Fragment>
   })}
   {bars.map(({item:o,start:i,end:j,row})=>{
    const left=o.start<week,right=o.end>end,wide=j>i;
    const position={gridColumn:(i+1)+' / '+(j+2),gridRow:row+2};
    return <Fragment key={idFor(o)}>
    {!compact&&check(o,position)}
    <button aria-label={label(o)} title={label(o)} className={'cl-bar'+(left?' cl-from':'')+(right?' cl-to':'')+(wide?' cl-wide':'')+(kindOf(o.job)==='urgent'?' cl-urgent':'')}
     data-owner-count={ownerCount(o)} data-done={isDone(o)||undefined} style={{...paint(o),...position}}
     data-source={preview?.item===o||undefined} onClick={e=>{
      if(onFiles&&(e.target as Element).closest('.localClip')){setZoom('');setPick('');onFiles(o)}else open(o)
     }} onPointerDown={e=>{if(!(e.target as Element).closest('.localClip'))begin(e,o)}}>
     {!left&&<span className="cl-handle" data-handle="start"/>}
     <span className="cl-subject">{hasFiles?.(o)&&<Paperclip className="localClip" size={13} aria-label="有本机附件"/>}{meetings(o)&&<Video size={14}/>}{time(o)&&<strong>{isWeek||wide?time(o):o.job.startTime}</strong>}<b>{title(o)}</b></span>
     <span className="cl-owners">{names(o)}</span>
     {isWeek&&!wide&&o.job.place&&<span className="cl-place">{o.job.place}</span>}
     {!right&&<span className="cl-handle" data-handle="end"/>}
    </button></Fragment>
   })}
   {overflow.map((v,i)=>v>0&&<button key={i} className="cl-more" style={{gridColumn:i+1,gridRow:shown+2}}
    aria-label={dateLabel(addDays(week,i))+'还有'+v+'项，查看全部'} aria-haspopup="dialog" onClick={()=>setZoom(addDays(week,i))}>+{v} 项</button>)}
  </div>;
 };

 const drawYear=()=> <div className="cl-year">{nums(12).map(n=>{
   const k=n+1;
   const count=undated.filter(o=>inMonth(o,k)&&(o.job.pendingMonth||o.job.freq==='monthly')).length;
   return <section key={k}>
    <button className="cl-month-title" onClick={()=>{go(iso(k,1,y));setUnit('月')}}>{k}月 {count>0&&<span>待排期 {count}</span>}<ChevronRight size={15}/></button>
    <div className="cl-mini">
     {weeks.map(x=><span key={x}>{x}</span>)}
     {days(k,y).map(day=>{
      const s=iso(k,day,y),info=dayInfo(s),list=index.get(s)||[],active=list.filter(o=>!isDone(o));
      const load=active.filter(o=>o.job.freq!=='daily').length,team=active.find(o=>ownerCount(o)>1);
      const label=short(s)+(list.length?'\n'+list.map(o=>[isDone(o)&&'已完成',time(o),title(o),names(o)].filter(Boolean).join(' ')).join('\n'):'');
      return <button key={day} style={day===1?{gridColumnStart:info.w+1}:undefined} className={'cl-heat'+Math.min(4,load)+(info.rest?' cl-rest':'')+(s===now?' cl-current':'')+(list.length&&!active.length?' cl-finished':'')}
       title={label} aria-label={label} onClick={()=>{go(s);setUnit('月')}}>
       {day}{active.some(meetings)&&<i/>}{team?<span className="sharedDay" style={{background:bands(users(team).map(color))}}/>:!load&&active.length>0&&<span className="dailyDot" style={{background:tone(active[0])}}/>}
      </button>
     })}
    </div>
   </section>
 })}</div>;
 const pendingButton=unit!=='年'&&waiting.length>0?<button className="cl-wait" aria-expanded={tray} onClick={()=>{setTray(!tray);setPick('')}}>
   <CircleDashed size={16}/>待排期 <b>{waiting.length}</b><ChevronRight size={15}/>
  </button>:null;
 return <section ref={root} className={'cl-surface '+(isWeek?'cl-week':'cl-month')+(preview?' cl-moving':'')+(selected?' cl-choosing':'')} aria-label="工作日历"
   onPointerDownCapture={e=>{if(e.isPrimary&&!moving.current)skip.current=false}}
   onClickCapture={e=>{if(skip.current&&e.detail){e.preventDefault();e.stopPropagation();skip.current=false}}}
   onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)}
   onPointerCancel={e=>{if(moving.current?.pointer===e.pointerId)cancel()}}
   onLostPointerCapture={e=>{if(moving.current?.pointer===e.pointerId)cancel()}}>
   {traySlot&&createPortal(pendingButton,traySlot)}
   {pendingButton}
    {filterActive&&!waiting.length&&!planned.length&&<div className="cl-nomatch">没有符合条件的工作 <button onClick={reset}>清除筛选</button></div>}
   {unit==='年'?drawYear():<>
    {tray&&waiting.length>0&&<div className="cl-tray">
     {waiting.map(o=><div className="cl-job" key={idFor(o)}>{check(o)}<button aria-pressed={selected===o} data-owner-count={ownerCount(o)} data-done={isDone(o)||undefined} style={paint(o)} onPointerDown={e=>begin(e,o,'')}
      onClick={()=>setPick(selected===o?'':idFor(o))} title={label(o)}><GripVertical size={14}/><b>{title(o)}</b><span>{names(o)}</span></button></div>)}
     {selected&&<button className="cl-cancel" onClick={()=>setPick('')}>请选择日期 <X size={14}/></button>}
    </div>}
    {(!isWeek||!compact)&&<div className="cl-grid" style={{'--weeks':rows} as CSSProperties}>
     <div className="cl-labels">{weeks.map(x=><span key={x}>周{x}</span>)}</div>
     {packed.map(drawRow)}
    </div>}
    {compact&&<div className="cl-smallweek">{isWeek?nums(7).map(n=>addDays(start,n)).filter(s=>valid(s)).map(s=>agenda(s,true)):agenda(date,true)}</div>}
   </>}
   <div className="cl-preview" ref={cursor} aria-hidden="true">
    {preview&&<><b>{title(preview.item)}</b>{preview.invalid?('仅可排在'+yearOf(preview.item.job)+'年内'):span(preview.start,preview.end)}</>}
   </div>
   {zoom&&<dialog ref={dialog} className="cl-dialog" aria-label={dateLabel(zoom)+'全部工作'} onClose={()=>setZoom('')} onClick={e=>{if(e.target===e.currentTarget)setZoom('')}}>
    {agenda(zoom)}
   </dialog>}
 </section>;
}
