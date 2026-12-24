import { useEffect, useRef, useState, useMemo, type CSSProperties, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Video, X, Plus, CircleDashed, GripVertical } from 'lucide-react';
import { type Occ, type ViewProps, addDays, today, short, people, ownerIds, kindOf, color, iso, days, work, extra, holiday, wd, valid, period, delta } from '@/lib/plan';
import './calendar.css';

type Unit = '年'|'月'|'周';
type Drag = { origin:string; item:Occ; mode:'start'|'end'|'move'; x:number; y:number; active:boolean };
type Preview = { start:string; end:string; x:number; y:number; tone:string };
const weeks='一二三四五六日'.split('');
const nums=(n:number)=>Array.from({length:n},(_,i)=>i);
const parts=(s:string)=>s.split('-').map(Number);
function dayInfo(s:string) {
 const [y,m,d]=parts(s);
 return {n:d,rest:!work(m,d,y),tag:extra(m,d,y)?'班':holiday(m,d,y)?'休':'',w:wd(m,d,y)};
}
const idFor=(o:Occ)=>o.job.id+'/'+o.key;
const users=(o:Occ)=>o.part?[o.part.who]:ownerIds(o.job);
const names=(o:Occ)=>users(o).map(i=>people[i]).join('、');
const title=(o:Occ)=>o.part?.title||o.job.title;
const tone=(o:Occ)=>users(o).length>1?'#516e8a':color(users(o)[0]);
const paint=(tone:string)=>({'--event-tone':tone,'--event-bg':tone+'17'} as CSSProperties);
const meetings=(o:Occ)=>!o.part&&kindOf(o.job)==='meeting';
const time=(o:Occ)=>o.job.startTime&&!o.part?o.job.startTime+(o.job.endTime?'–'+o.job.endTime:''):'';
const span=(s:string,e:string)=>short(s)+(s===e?'':' – '+short(e));
const label=(o:Occ)=>[o.part?o.job.title+' · '+o.part.title:o.job.title, names(o), o.start?span(o.start,o.end):'待排期',time(o),o.job.place].filter(Boolean).join('　');
const ranked=(o:Occ)=>o.job.freq==='daily'?4:o.start<o.end?0:meetings(o)?1:2;
const sortEvents=(a:Occ,b:Occ)=>ranked(a)-ranked(b)||a.start.localeCompare(b.start)||b.end.localeCompare(a.end)||time(a).localeCompare(time(b));
function inMonth(o:Occ,m:number) {
 const n=Number(o.key.match(/^p:(\d+)/)?.[1]);
 if(!n)return true;
 return period(o.job,m)===n;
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
export default function Calendar({jobs,events,date,onDate,onEdit,onMove,onAdd,busy}:ViewProps) {
 const [unit,setUnit]=useState<Unit>('月'), [tray,setTray]=useState(false);
 const [zoom,setZoom]=useState(''),[pick,setPick]=useState(''), [preview,setPreview]=useState<Preview|null>(null);
 const [y,m,d]=parts(date);
 const now=today(),first=iso(m,1,y),start=addDays(date,-wd(m,d,y)), weekEnd=addDays(start,6);
 const root=useRef<HTMLElement>(null),dialog=useRef<HTMLDialogElement>(null),moving=useRef<Drag|null>(null),skip=useRef(false);
 useEffect(()=>{if(zoom&&!dialog.current?.open)dialog.current?.showModal()},[zoom]);
 useEffect(()=>{setPick('');setZoom('')},[date,unit]);
 const {planned,waiting,index}=useMemo(()=>{
  const sub:Occ[]=jobs.flatMap(job=>(job.parts||[]).map(part=>({job,part,key:'part:'+part.id,start:part.date,end:part.end||part.date})));
  const data=[...events,...sub];
  const planned=data.filter(o=>o.start).sort(sortEvents),waiting=data.filter(o=>!o.start&&inMonth(o,m));
  const index=new Map<string,Occ[]>();
  for(const o of planned){
   let a=o.start<iso(1,1,y)?iso(1,1,y):o.start;
   const b=o.end>iso(12,31,y)?iso(12,31,y):o.end;
   for(;a<=b;a=addDays(a,1)){
    if(!index.has(a))index.set(a,[]);
    index.get(a)!.push(o);
   }
  }
  return {planned,waiting,index};
 },[jobs,events,m,y]);
 const selected=waiting.find(o=>idFor(o)===pick);
 const go=(s:string)=>{if(!valid(s))return;setZoom('');onDate(s)};
 const jump=(inc:number)=>{
  if(unit==='周')go(addDays(date,inc*7));
  else {
   const next=new Date(Date.UTC(y+(unit==='年'?inc:0),m-1+(unit==='月'?inc:0),1)), nm=next.getUTCMonth()+1,ny=next.getUTCFullYear();
   go(iso(nm,Math.min(d,days(nm,ny).length),ny));
  }
 };
 const open=(o:Occ)=>{setZoom('');onEdit(o.job,o)};
 const create=(s:string)=>{
  setZoom('');
  if(selected){onMove(selected,s,s);setPick('');return}
  onAdd(s);
 };
 const getDay=(x:number,y:number)=>{
  const e=document.elementsFromPoint(x,y).find(n=>n.hasAttribute('data-cal-date')&&root.current?.contains(n));
  return e?.getAttribute('data-cal-date')||'';
 };
 const cancel=()=>{moving.current=null;setPreview(null)};
 useEffect(()=>{
  const fn=(e:KeyboardEvent)=>{if(e.key==='Escape'){cancel();setPick('');setTray(false)}};
  window.addEventListener('keydown',fn);
  return ()=>window.removeEventListener('keydown',fn);
 },[]);
 const begin=(e:PointerEvent<HTMLButtonElement>,item:Occ,origin?:string)=>{
  skip.current=false;
  if(e.pointerType==='touch'||e.button!==0||busy)return;
  const mode=(e.target as HTMLElement).dataset.handle as Drag['mode']||'move';
  moving.current={origin:origin??getDay(e.clientX,e.clientY),item,mode,x:e.clientX,y:e.clientY,active:false};
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const drag=(e:PointerEvent,release=false)=>{
  const a=moving.current;
  if(!a)return;
  const x=e.clientX,y=e.clientY;
  if(!a.active&&Math.hypot(x-a.x,y-a.y)<5){if(release)cancel();return}
  a.active=true;skip.current=true;
  const target=getDay(x,y);
  if(!target){setPreview(null);if(release)cancel();return}
  const o=a.item;
  let s=o.start,t=o.end;
  if(!s)s=t=target;
  else if(a.mode==='start')s=target<t?target:t;
  else if(a.mode==='end')t=target>s?target:s;
  else {
   const shift=delta(a.origin||s,target);
   s=addDays(s,shift);t=addDays(t,shift);
  }
  if(release){
   cancel();
   if(s!==o.start||t!==o.end){setPick('');onMove(o,s,t)}
  } else setPreview({start:s,end:t,x:Math.max(10,Math.min(x+12,window.innerWidth-205)),y:Math.min(y+16,window.innerHeight-46),tone:tone(o)});
 };
 const activate=(f:()=>void)=>{if(!skip.current)f();skip.current=false};
 const agenda=(s:string,mobile=false)=><div className={'cl-agenda'+(mobile?' cl-slim':'')} key={s}>
  <header><strong>{short(s)}　周{weeks[dayInfo(s).w]}</strong>
  <button aria-label={'新增'+short(s)+'事项'} onClick={()=>create(s)}><Plus size={16}/>{selected?'排到当天':'新增'}</button>
  {!mobile&&<button aria-label="关闭" onClick={()=>setZoom('')}><X size={18}/></button>}</header>
  <div>{(index.get(s)||[]).map(o=><button key={idFor(o)} style={paint(tone(o))} title={label(o)} onClick={()=>open(o)}>
   <span><b>{meetings(o)&&<Video size={15}/>}{title(o)}</b><span>{[time(o),o.start!==o.end&&span(o.start,o.end),names(o),o.job.place].filter(Boolean).join(' · ')}</span></span>
   <ChevronRight size={16}/>
  </button>)}</div>
 </div>;
 const caption=unit==='年'?y+'年':unit==='月'?y+'年'+m+'月':span(start,weekEnd);
 const isWeek=unit==='周';
 const displayFirst=isWeek?start:addDays(first,-wd(m,1,y));
 const rows=isWeek?1:Math.ceil((wd(m,1,y)+days(m,y).length)/7);
 const drawRow=(r:number)=>{
  const week=addDays(displayFirst,7*r),end=addDays(week,6),bars=pack(planned,week,end);
  const peak=bars.reduce((v,b)=>Math.max(v,b.row+1),0);
  const shown=isWeek?Math.max(1,peak):Math.min(3,Math.max(2,peak));
  const overflow=nums(7).map(i=>bars.filter(b=>b.row>=shown&&b.start<=i&&b.end>=i).length);
  return <div key={week} className="cl-row" style={{'--rows':shown,'--more':overflow.some(Boolean)?'24px':'7px'} as CSSProperties}>
   {nums(7).map(i=>{
    const s=addDays(week,i), info=dayInfo(s),out=(!isWeek&&parts(s)[1]!==m)||parts(s)[0]!==y;
    const hit=preview&&preview.start<=s&&preview.end>=s;
    const count=index.get(s)?.length||0;
    return <button type="button" key={s} className={'cl-day'+(info.rest?' cl-rest':'')+(out?' cl-out':'')+(s===now?' cl-current':'')+(hit?' cl-hit':'')}
     disabled={!valid(s)} aria-label={short(s)+' '+count+'项工作'} data-cal-date={valid(s,y)?s:undefined} style={{gridColumn:i+1,'--hit':preview?.tone} as CSSProperties}
     onClick={()=>{
      if(out&&!selected){go(s);return}
      if(!valid(s,y))return;
      if(!selected&&window.matchMedia('(max-width:760px)').matches&&count){setZoom(s);return}
      create(s)
     }}>
     <span><b>{info.n}</b>{info.tag&&<em>{info.tag}</em>}</span><Plus size={15}/>
    </button>
   })}
   {bars.filter(b=>b.row<shown).map(({item:o,start:i,end:j,row})=>{
    const left=o.start<week,right=o.end>end,wide=j>i;
    return <button key={idFor(o)} aria-label={label(o)} title={label(o)} className={'cl-bar'+(left?' cl-from':'')+(right?' cl-to':'')+(wide?' cl-wide':'')+(kindOf(o.job)==='urgent'?' cl-urgent':'')}
     style={{...paint(tone(o)),gridColumn:(i+1)+' / '+(j+2),gridRow:row+2}}
     onClick={()=>activate(()=>open(o))} onPointerDown={e=>begin(e,o)} onLostPointerCapture={cancel}>
     {!left&&<span className="cl-handle" data-handle="start"/>}
     <span className="cl-subject">{meetings(o)&&<Video size={14}/>}{time(o)&&<strong>{isWeek||wide?time(o):o.job.startTime}</strong>}<b>{title(o)}</b></span>
     <span className="cl-owners">{names(o)}</span>
     {isWeek&&!wide&&o.job.place&&<span className="cl-place">{o.job.place}</span>}
     {!right&&<span className="cl-handle" data-handle="end"/>}
    </button>
   })}
   {overflow.map((v,i)=>v>0&&<button key={i} className="cl-more" style={{gridColumn:i+1,gridRow:shown+2}} onClick={()=>setZoom(addDays(week,i))}>+{v} 项</button>)}
  </div>;
 };

 const drawYear=()=> <div className="cl-year">{nums(12).map(n=>{
   const k=n+1;
   return <section key={k}>
    <button className="cl-month-title" onClick={()=>{go(iso(k,1,y));setUnit('月')}}>{k}月 <ChevronRight size={15}/></button>
    <div className="cl-mini">
     {weeks.map(x=><span key={x}>{x}</span>)}
     {days(k,y).map(day=>{
      const s=iso(k,day,y),info=dayInfo(s),list=index.get(s)||[],load=list.filter(o=>o.job.freq!=='daily').length;
      const label=short(s)+(list.length?'\n'+list.map(o=>[time(o),title(o),names(o)].filter(Boolean).join(' ')).join('\n'):'');
      return <button key={day} style={day===1?{gridColumnStart:info.w+1}:undefined} className={'cl-heat'+Math.min(4,load)+(info.rest?' cl-rest':'')+(s===now?' cl-current':'')}
       title={label} aria-label={label} onClick={()=>{go(s);setUnit('月')}}>
       {day}{list.some(meetings)&&<i/>}
      </button>
     })}
    </div>
   </section>
 })}</div>;
 const offset=unit==='周'?7:1;
 const back=y===2026&&(unit==='年'||(unit==='月'?m===1:addDays(date,-offset)<'2026-01-01'));
 const next=y===2036&&(unit==='年'||(unit==='月'?m===12:addDays(date,offset)>'2036-12-31'));
 return <section ref={root} className={'cl-surface '+(isWeek?'cl-week':'cl-month')+(preview?' cl-moving':'')+(selected?' cl-choosing':'')} aria-label="工作日历"
   onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)} onPointerCancel={cancel}>
   <header className="cl-head">
    <h2 aria-live="polite">{caption}</h2>
    <button className="cl-nav" aria-label={'上'+unit} onClick={()=>jump(-1)} disabled={back}><ChevronLeft size={17}/></button>
    <button className="cl-nav" aria-label={'下'+unit} onClick={()=>jump(1)} disabled={next}><ChevronRight size={17}/></button>
    <button className="cl-now" onClick={()=>{go(now);if(unit==='年')setUnit('月')}}>今天</button>
    <div className="cl-push"/>
    {unit!=='年'&&waiting.length>0&&<button className="cl-wait" aria-expanded={tray} onClick={()=>{setTray(!tray);setPick('')}}>
     <CircleDashed size={15}/>待排期 <b>{waiting.length}</b>
    </button>}
    <div className="cl-switch">{(['年','月','周'] as const).map(u=>
     <button key={u} aria-pressed={unit===u} onClick={()=>setUnit(u)}>{u}</button>
    )}</div>
   </header>
   {unit==='年'?drawYear():<>
    {tray&&waiting.length>0&&<div className="cl-tray">
     {waiting.map(o=><button key={idFor(o)} aria-pressed={selected===o} style={paint(tone(o))} onPointerDown={e=>begin(e,o,'')} onLostPointerCapture={cancel}
      onClick={()=>activate(()=>setPick(selected===o?'':idFor(o)))} title={label(o)}><GripVertical size={14}/>{title(o)}<span>{names(o)}</span></button>)}
     {selected&&<button className="cl-cancel" onClick={()=>setPick('')}>请选择日期 <X size={14}/></button>}
    </div>}
    <div className="cl-grid">
     <div className="cl-labels">{weeks.map(x=><span key={x}>周{x}</span>)}</div>
     {nums(rows).map(drawRow)}
    </div>
    {isWeek&&<div className="cl-smallweek">{nums(7).map(n=>addDays(start,n)).filter(s=>parts(s)[0]===y).map(s=>agenda(s,true))}</div>}
   </>}
   {preview&&<div className="cl-preview" style={{left:preview.x,top:preview.y,backgroundColor:preview.tone}}>{span(preview.start,preview.end)}</div>}
   {zoom&&<dialog ref={dialog} className="cl-dialog" onClose={()=>setZoom('')} onClick={e=>{if(e.target===e.currentTarget)setZoom('')}}>
    {agenda(zoom)}
   </dialog>}
 </section>;
}
