import {useLayoutEffect,useMemo,useRef,useState,type PointerEvent as Pt,type CSSProperties} from 'react';
import {ChevronLeft,ChevronRight,ChevronDown,CalendarClock,ChevronsDownUp,ChevronsUpDown} from 'lucide-react';
import {people,ownerIds,kindOf,color,today,iso,work,wd,days,period as periodNumber,origin,addDays,short,holiday,extra,type ViewProps,type Occ,type Job} from '@/lib/plan';
import './timeline.css';

type Scale='week'|'month'|'quarter';
const zooms={week:'周',month:'月',quarter:'季'} as const;
const dayDiff=(a:string,b:string)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
const clamp=(d:string,a:string,b:string)=>d<a?a:d>b?b:d;
function period(date:string,mode:Scale){
 const [y,m,d]=date.split('-').map(Number);
 const week=mode==='week',q=mode==='quarter',n=q?Math.ceil(m/3)*3:m;
 const first=week?addDays(date,-wd(m,d,y)):iso(q?n-2:n,1,y);
 const last=week?addDays(first,6):iso(n,days(n,y).length,y);
 const shift=(i:number)=>week?addDays(date,i*7):new Date(Date.UTC(y,m-1+(q?3:1)*i,1)).toISOString().slice(0,10);
 const start=first<iso(1,1,y)?iso(1,1,y):first,end=last>iso(12,31,y)?iso(12,31,y):last;
 const title=week?short(start)+' – '+short(end):y+'年'+(q?'第'+'一二三四'[n/3-1]+'季度':m+'月');
 const list=Array.from({length:dayDiff(end,start)+1},(_,index)=>{
  const value=addDays(start,index),[,mm,dd]=value.split('-').map(Number);
  return {value,mm,dd,dow:wd(mm,dd,y),off:!work(mm,dd,y),flag:extra(mm,dd,y)?'班':holiday(mm,dd,y)?'休':''};
 });
 return {start,end,title,list,shift};
}
type Row={job:Job;id:string;label:string;owners:number[];child:boolean;last:boolean;items:Occ[];pending?:Occ};
type Mode='start'|'end'|'move';
type Pos={start:string;end:string};
type Drag={x:number;left:number;size:number;mode:Mode;item:Occ;next:Pos;changed:boolean;row:string};
function personData(row:Row){
 const ids=row.owners;
 const names=ids.map(i=>people[i]);
 return <span className="tl-people" title={names.join('、')}>
  {ids.length===1?<><i style={{background:color(ids[0])}}/>{names[0]}</>:ids.map(i=><span key={i} style={{color:color(i),background:color(i)+'18'}}>{people[i]?.[0]}</span>)}
 </span>;
}
function lanes(items:Occ[]){
 const ends:string[]=[];
 const entries=items.map(item=>{
  let i=ends.findIndex(v=>v<item.start);
  if(i<0)i=ends.length;
  ends[i]=item.end;
  return {item,i};
 });
 return {entries,count:Math.max(1,ends.length)};
}

export default function Timeline({jobs,all,events,date,onDate,onEdit,onAdd,onMove,busy}:ViewProps){
 const [mode,zoom]=useState<Scale>('month'),[closed,collapse]=useState<Set<string>>(new Set());
 const [ghost,preview]=useState<(Pos&{item:Occ;row:string})|null>(null);
 const pointer=useRef<Drag|null>(null),scroll=useRef<HTMLDivElement>(null),track=useRef<HTMLDivElement>(null);
 const suppress=useRef(false);
 const {start,end,list,title,shift}=useMemo(()=>period(date,mode),[date,mode]);
 const year=+date.slice(0,4),isQ=mode==='quarter',isW=mode==='week',len=list.length,now=today();
 const rows=useMemo(()=>{
  const result:Row[]=[];
  const inView=(ev:Occ)=>ev.start&&ev.start<=end&&ev.end>=start;
  const byJob=new Map<string,Occ[]>();
  for(const ev of events){
   if(ev.start&&!inView(ev))continue;
   const arr=byJob.get(ev.job.id)||[];
   arr.push(ev);byJob.set(ev.job.id,arr);
  }
  for(const job of jobs){
   const allEvents=byJob.get(job.id)||[];
   const scheduled=allEvents.filter(o=>o.start).sort((a,b)=>a.start.localeCompare(b.start));
   const parts=(job.parts||[]).map(part=>({job,start:part.date,end:part.end||part.date,key:'part:'+part.id,part}));
   const visibleParts=parts.filter(p=>!p.start||inView(p));
   const pending=allEvents.find(ev=>!ev.start&&(ev.key==='unset'||list.some(d=>ev.key==='p:'+periodNumber(origin(job,all),d.mm))));
   if(!scheduled.length&&!pending&&!visibleParts.length)continue;
   result.push({job,id:job.id,label:job.title,owners:ownerIds(job),child:false,last:false,items:scheduled,pending});
   if(!closed.has(job.id))visibleParts.forEach((ev,i)=>result.push({
    job,id:job.id+'/'+ev.part.id,label:ev.part.title,owners:[ev.part.who],child:true,last:i===visibleParts.length-1,
    items:ev.start?[ev]:[],pending:ev.start?undefined:ev
   }));
  }
  return result;
 },[events,all,jobs,start,end,list,closed]);
 const groups=rows.filter(r=>!r.child&&r.job.parts?.length);
 const expanded=groups.some(r=>!closed.has(r.id));
 useLayoutEffect(()=>{
  const view=scroll.current,body=track.current;
  if(!view||!body)return;
  const left=body.offsetLeft;
  const pos=dayDiff(date,start)/len;
  view.scrollLeft=Math.max(0,pos*body.offsetWidth-(view.clientWidth-left)/2);
 },[start,mode,date,len]);
 function toggle(id:string){collapse(cur=>{const n=new Set(cur);if(n.has(id))n.delete(id);else n.add(id);return n})}
 function begin(e:Pt<HTMLButtonElement>,item:Occ,row:string){
  suppress.current=false;
  if(e.button!==0||busy||!e.isPrimary||!scroll.current||!track.current)return;
  const hit=(e.target as HTMLElement).dataset.edge as Mode;
  const size=track.current.clientWidth/len;
  pointer.current={x:e.clientX,left:scroll.current.scrollLeft,size,mode:hit||'move',item,next:item,changed:false,row};
  e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e:Pt<HTMLButtonElement>){
  const s=pointer.current,v=scroll.current;if(!s||!v||!e.isPrimary)return;
  const dx=e.clientX-s.x;
  if(!s.changed&&Math.abs(dx)<5)return;
  const rect=v.getBoundingClientRect();
  if(e.clientX>rect.right-22)v.scrollLeft+=8;
  else if(e.clientX<rect.left+(track.current?.offsetLeft||0)+18)v.scrollLeft-=8;
  const by=Math.round((dx+v.scrollLeft-s.left)/s.size);
  const low=iso(1,1,year),high=iso(12,31,year);
  let a=s.item.start,b=s.item.end;
  if(s.mode==='move'){
   const diff=Math.max(dayDiff(low,a),Math.min(dayDiff(high,b),by));
   a=addDays(a,diff);b=addDays(b,diff);
  }else if(s.mode==='start')a=clamp(addDays(a,by),low,b);
  else b=clamp(addDays(b,by),a,high);
  s.changed=true;s.next={start:a,end:b};
  preview({item:s.item,row:s.row,start:a,end:b});
 }
 function stop(e:Pt<HTMLButtonElement>,commit:boolean){
  if(!e.isPrimary)return;
  const s=pointer.current;pointer.current=null;preview(null);
  if(!s?.changed)return;
  suppress.current=true;
  if(commit&&(s.next.start!==s.item.start||s.next.end!==s.item.end))onMove(s.item,s.next.start,s.next.end);
 }
 const justify=(a:string,b:string)=>{
  const from=dayDiff(clamp(a,start,end),start),to=dayDiff(clamp(b,start,end),start)+1;
  return {left:(100*from/len)+'%',width:(100*(to-from)/len)+'%'};
 };
 function taskbar(row:Row,ev:Occ,lane:number){
  const active=ghost?.row===row.id&&ghost.item.key===ev.key;
  const a=active?ghost.start:ev.start,b=active?ghost.end:ev.end;
  const width=dayDiff(clamp(b,start,end),clamp(a,start,end))+1;
  const meeting=kindOf(ev.job)==='meeting'&&!row.child;
  const labelText=ev.part?.title||ev.job.title;
  const owners=ev.part?[ev.part.who]:ownerIds(ev.job);
  const tone=owners.length===1?color(owners[0]):'#56748e';
  const text=short(a)+(a===b?'':' – '+short(b))+(meeting&&ev.job.startTime?' '+ev.job.startTime:'');
  const label=[labelText,owners.map(i=>people[i]).join('、'),text].join(' · ');
  const compact=!isW&&width<(isQ?8:3),single=width===1;
  return <button key={ev.key} type="button" role="button" aria-label={label} title={label} disabled={busy}
   className={'tl-bar'+(compact?' tiny':'')+(single?' single':'')+(meeting?' meet':'')+(active?' moving':'')+(a<start?' prior':'')+(b>end?' beyond':'')}
   style={{...justify(a,b),top:10+lane*31,'--tl-color':tone,'--tl-pale':tone+'20'} as CSSProperties}
   onPointerDown={e=>begin(e,ev,row.id)} onPointerMove={move}
   onPointerCancel={e=>stop(e,false)} onPointerUp={e=>stop(e,true)}
   onClick={e=>{if(e.detail&&suppress.current){suppress.current=false;return}onEdit(row.job,ev)}}>
    <span className="tl-fill">
     {meeting&&(!compact||!isQ)&&<CalendarClock size={14}/>}
     {!compact&&<span>{meeting&&ev.job.startTime&&isW?ev.job.startTime+' ':''}{row.child||width>(isQ?14:5)||isW?labelText:text}</span>}
    </span>
    {a>=start&&<i data-edge="start"/>}{b<=end&&<i data-edge="end"/>}
  </button>
 }
 const gap=isW?62:isQ?9:26;
 const mapCols={gridTemplateColumns:'repeat('+len+',minmax(0,1fr))'};
 return <section className={'tl-root tl-'+mode} aria-label="协作时间轴">
  <div className="tl-toolbar">
   <h2>{title}</h2>
   <button type="button" disabled={shift(-1)<"2026-01-01"} aria-label="上一时段" onClick={()=>onDate(shift(-1))}><ChevronLeft size={17}/></button>
   <button type="button" disabled={shift(1)>"2036-12-31"} aria-label="下一时段" onClick={()=>onDate(shift(1))}><ChevronRight size={17}/></button>
   <button type="button" className="tl-now" onClick={()=>onDate(now)}>今天</button>
   <div className="tl-zoom">{(Object.keys(zooms) as Scale[]).map(k=><button type="button" key={k} aria-pressed={k===mode} onClick={()=>zoom(k)}>{zooms[k]}</button>)}</div>
  </div>
  <div ref={scroll} className="tl-scroll" tabIndex={0}>
   <div className="tl-board" style={{minWidth:'calc(var(--tl-left) + '+len*gap+'px)'}}>
    <div className="tl-axis">
     <div className="tl-left tl-label">
      {groups.length>0&&<button type="button" aria-label={expanded?'全部收起':'全部展开'} onClick={()=>collapse(expanded?new Set(groups.map(r=>r.id)):new Set())}>
       {expanded?<ChevronsDownUp size={16}/>:<ChevronsUpDown size={16}/>}</button>}
      <b>工作事项</b><span>负责人</span>
     </div>
     <div ref={track} className="tl-dates" style={mapCols}>
      {isQ&&list.filter(v=>v.dd===1).map(v=><span className="tl-monthMark" key={v.value} style={{gridColumn:'span '+days(v.mm,year).length}}>{v.mm}月</span>)}
      {list.map(v=><button key={v.value} type="button" title={short(v.value)+(v.flag?' '+v.flag:'')+' · 新增事项'} aria-label={short(v.value)+'新增事项'}
       className={'tl-date'+(v.off?' off':'')+(now===v.value?' current':'')+(v.dd===1?' isFirst':'')}
       onClick={()=>onAdd(v.value)}>
       {!isQ&&<span>{v.flag||(isW?'周':'')+'一二三四五六日'[v.dow]}</span>}
       {(!isQ||[1,8,15,22,29].includes(v.dd))&&<b>{v.dd}</b>}
      </button>)}
     </div>
    </div>
    <div className="tl-body">
     <div className="tl-lines" aria-hidden="true" style={mapCols}>
      {list.map(v=><span key={v.value} className={(v.off?'off ':'')+(v.value===now?'current ':'')+(v.dd===1?'isFirst':'')}/>)}
     </div>
     {rows.map(r=>{
      const kids=!r.child&&!!r.job.parts?.length;
      const shade=r.owners.length===1?color(r.owners[0]):'#56748e';
      const {entries,count}=lanes(r.items);
      return <div key={r.id} className={'tl-row'+(r.child?' child':'')+(kids?' group':'')+(r.last?' last':'')}
       style={{'--tl-color':shade,'--tl-pale':shade+'20',minHeight:20+count*31} as CSSProperties}>
       <div className="tl-left">
        {kids?<button type="button" className="tl-fold" onClick={()=>toggle(r.id)} aria-label={(closed.has(r.id)?'展开':'收起')+r.label} aria-expanded={!closed.has(r.id)}>
         {closed.has(r.id)?<ChevronRight size={16}/>:<ChevronDown size={16}/>}</button>:r.child?<i className="tl-branch"/>:null}
        <button type="button" className="tl-name" title={r.label} onClick={()=>onEdit(r.job,r.child?r.items[0]||r.pending:undefined)}>{r.label}</button>
        {personData(r)}
       </div>
       <div className="tl-track" onClick={e=>{
         if(e.target!==e.currentTarget||busy)return;
         const rect=e.currentTarget.getBoundingClientRect();
         const index=Math.min(len-1,Math.max(0,Math.floor(len*(e.clientX-rect.left)/rect.width)));
         onAdd(list[index].value);
       }}>
        {r.pending&&!r.items.length&&<button type="button" className="tl-unset" onClick={()=>onEdit(r.job,r.pending)}>待排期</button>}
        {entries.map(({item,i})=>taskbar(r,item,i))}
       </div>
      </div>;
     })}
     {!rows.length&&<div className="tl-clear">本期暂无工作安排</div>}
    </div>
   </div>
  </div>
  {ghost&&<output className="tl-feedback">{short(ghost.start)}{ghost.start!==ghost.end?' – '+short(ghost.end):''}</output>}
 </section>
}

