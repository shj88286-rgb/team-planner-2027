'use client';
import {useState,useRef,useEffect,type ReactNode,type CSSProperties} from 'react';
import {Check,ChevronDown,Trash2,X,CalendarDays,Plus,Copy,ListTree,CircleAlert,ExternalLink,Video,Repeat2,CalendarClock,Files,type LucideIcon} from 'lucide-react';
import {ownerName,UNASSIGNED,ownerOptions,personOrder,ownerIds,kinds,kindOf,color,range,months,monthLabel,short,iso,yearOf,span,periodLabel,bounds,origin,options,modes,occurrences,changePeriodDate,periodOccurrence,changeSeriesValues,remainingDays,type Job,type Frequency,type Occ,type Part,type Kind,type Scope} from '@/lib/plan';
import './panels.css';
import {TaskFiles,none,type FileEdits} from './TaskFiles';
import type {FileMeta} from './localVault';

type Props={
  offline?:boolean;deleting?:boolean;job:Job;all:Job[];month:number;day:number;occ?:Occ;
  focusFiles?:boolean;team:string;savedFiles:FileMeta[];fileError:string;
  doneState?:boolean;
  write:(job:Job,del?:boolean,scope?:Scope,files?:FileEdits,localOnly?:boolean,completed?:boolean)=>void;close:()=>void;busy:boolean;error:string
};

export function Panel({heading,close,children,tools}:{heading:string;close:()=>void;children:ReactNode;tools?:ReactNode}){
 const dlg=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const el=dlg.current!,prev=document.body.style.overflow;
  el.showModal();document.body.style.overflow='hidden';
  return()=>{el.close();document.body.style.overflow=prev};
 },[]);
 return <dialog className="ed-drawer" ref={dlg} aria-label={heading} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dlg.current)close()}}>
  <div className="ed-surface">
   <header className="ed-bar"><h2>{heading}</h2><div className="ed-inline">{tools}<button type="button" className="ed-close" aria-label="关闭" onClick={close}><X size={19}/></button></div></header>
   {children}
  </div>
 </dialog>
}
export function Avatar({person}:{person:number}){
 return <span className={'avatar a'+person} aria-hidden="true">{ownerName(person)?.[0]}</span>
}
export function Select({value,onChange,choices,label,disabled=false}:{value:string;onChange:(key:string)=>void;choices:Record<string,string>;label:string;disabled?:boolean}){
 return <span className="select"><select aria-label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{Object.entries(choices).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select><ChevronDown size={16}/></span>
}

const starters:Record<Frequency,string>={daily:'daily',weekly:'1',monthly:'first',quarter:'qend',half:'hend',once:'once',annual:'annual',unset:'unset'};
const combine=['first','mid','last','other'];
export const scopes:Record<Scope,string>={one:'仅本次',future:'从本次起',all:'全部重复安排'};
const typeIcons:Record<Kind,LucideIcon>={routine:Repeat2,project:CalendarDays,urgent:CalendarClock,meeting:Video};
const schedules:Record<Frequency,string>={once:'单次安排',unset:'待排期',daily:'每个工作日',weekly:'每周',monthly:'每月',quarter:'每季度',half:'每半年',annual:'每年'};
const ordinary=(f:Frequency)=>f==='once'||f==='unset';
const standalone=(f:Frequency)=>ordinary(f)||f==='annual';
const hasDay=(f:Frequency)=>f==='once'||f==='annual';
const monthChoices=Object.fromEntries([['0','不指定'],...months.map(m=>[m,m+'月'])]);
const activeOwners=(j:Job)=>j.owners??[j.who];
function safeLink(input=''){
 try{
  const u=new URL(input.trim());
  return u.protocol==='https:'||u.protocol==='http:'?u.href:'';
 }catch{return ''}
}

function collision(j:Job,all:Job[],planned:Occ[],skip:string){
 if(kindOf(j)!=='meeting'||!j.startTime||!j.endTime)return '';
 for(const other of all){
  if(other.id===skip||yearOf(other)!==yearOf(j))continue;
  for(const b of occurrences(other,all)){
   const v=b.job;
   if(!b.start||kindOf(v)!=='meeting'||!v.startTime||!v.endTime)continue;
   const names=ownerIds(v).filter(n=>n!==UNASSIGNED&&activeOwners(j).includes(n)).map(n=>ownerName(n));
   if(!names.length)continue;
   for(const a of planned){
    if(!a.start||a.start>b.end||a.end<b.start)continue;
    if(a.start+'T'+j.startTime<b.end+'T'+v.endTime&&a.end+'T'+j.endTime>b.start+'T'+v.startTime){
     return names.join('、')+'在'+short(b.start)+' '+v.startTime+' 已有会议「'+v.title+'」';
    }
   }
  }
 }
 return '';
}

function Segment<T extends string>({choices,value,onChange,label,icons}:{choices:Partial<Record<T,string>>;value:T;onChange:(v:T)=>void;label:string;icons?:Record<T,LucideIcon>}){
 return <div className="ed-segments" role="group" aria-label={label}>
  {(Object.keys(choices) as T[]).map(v=>{
   const Icon:LucideIcon|undefined=icons?.[v];
   return <button key={v} type="button" aria-pressed={v===value} onClick={()=>onChange(v)}>{Icon&&<Icon size={17} aria-hidden/>}{choices[v]}</button>
  })}
 </div>
}

function Parts({job,update,min,max}:{job:Job;update:(v:Partial<Job>)=>void;min:string;max:string}){
 const parts=job.parts||[];
 const patch=(id:string,value:Partial<Part>)=>{
  const next=parts.map(p=>p.id===id?{...p,...value}:p);
  const dates=next.flatMap(p=>[p.date,p.end]).filter(s=>s&&s>=min&&s<=max).sort();
  const change:Partial<Job>={parts:next};
  if(job.freq==='once'&&dates.length){
   if(dates[0]<job.date)change.date=dates[0];
   if(dates[dates.length-1]>(job.end||job.date))change.end=dates[dates.length-1];
   else if(change.date&&!job.end)change.end=job.date;
  }
  update(change);
 };
 return <section className="ed-parts">
  <div className="ed-titlerow">
   {!!parts.length&&<b><ListTree size={17}/>工作分工</b>}
   <button type="button" className="ed-subtle" onClick={()=>update({parts:[...parts,{id:crypto.randomUUID(),title:'',who:job.who,date:job.date||'',end:job.end||job.date||''}]})}><Plus size={17}/>添加子任务</button>
  </div>
  {parts.map((p,i)=><div key={p.id} className="ed-part">
   <div className="ed-part-title">
    <span>{String(i+1).padStart(2,'0')}</span>
    <label className="ed-field"><input aria-label={'子任务'+(i+1)} required maxLength={70} placeholder="子任务名称" value={p.title} onChange={e=>patch(p.id,{title:e.target.value})}/></label>
    <label className="ed-field"><span className="select"><select aria-label={'子任务'+(i+1)+'负责人'} value={p.who} onChange={e=>patch(p.id,{who:+e.target.value})}>{ownerOptions.map(k=><option key={k} value={k}>{ownerName(k)}</option>)}</select><ChevronDown size={16}/></span></label>
    <button type="button" className="ed-part-delete" aria-label={'删除子任务'+(i+1)} onClick={()=>update({parts:parts.filter(v=>v.id!==p.id)})}><Trash2 size={16}/></button>
   </div>
   <div className="ed-split">
    <label className="ed-field">开始日期<input type="date" aria-label={'子任务'+(i+1)+'开始日期'} min={min} max={max} value={p.date} onChange={e=>{const date=e.target.value;patch(p.id,{date,end:!date||!p.end||p.end===p.date||p.end<date?date:p.end})}}/></label>
    <label className="ed-field">结束日期<input type="date" aria-label={'子任务'+(i+1)+'结束日期'} min={p.date||min} max={max} value={p.end} onChange={e=>patch(p.id,{date:p.date||e.target.value,end:e.target.value})}/></label>
   </div>
  </div>)}
 </section>
}

const sources=['领导交办','OA流程','邮箱'];
const alertDays=[0,1,3,7];
function TaskDetails({j,update}:{j:Job;update:(v:Partial<Job>)=>void}){
 const [ownSource,customSource]=useState(!!j.source&&!sources.includes(j.source));
 const [manual,manualDays]=useState(j.remind!=null&&!alertDays.includes(j.remind));
 const left=remainingDays(j.due);
 const dateStatus=left===undefined?'—':left<0?'已逾期 '+(-left)+' 天':!left?'今天截止':left+' 天';
 return <details className="ed-extra ed-details" onInvalidCapture={e=>{e.currentTarget.open=true}}>
  <summary>任务详情<ChevronDown size={16}/></summary>
  <div className="ed-block ed-detailsFields">
   <div className={'ed-split'+(!ownSource?' ed-full':'')}>
    <label className="ed-field">任务来源<Select label="任务来源" value={ownSource?'other':j.source||''}
     choices={{'':'未选择',...Object.fromEntries(sources.map(v=>[v,v])),other:'自定义'}}
     onChange={v=>{customSource(v==='other');update({source:v==='other'||!v?undefined:v})}}/></label>
    {ownSource&&<label className="ed-field">自定义来源<input maxLength={80} required pattern=".*\S.*" value={j.source||''} placeholder="填写来源" onChange={e=>update({source:e.target.value})}/></label>}
   </div>
   <div className="ed-split">
    <label className="ed-field">发文日期<input type="date" min="0001-01-01" max="9999-12-31" value={j.issued||''} onChange={e=>update({issued:e.target.value||undefined})}/></label>
    <label className="ed-field">截止日期<input type="date" min={j.issued||'0001-01-01'} max="9999-12-31" value={j.due||''} onChange={e=>{
     const due=e.target.value||undefined;
     if(!due)manualDays(false);
     update({due,remind:due?j.remind:undefined});
    }}/></label>
   </div>
   <div className="ed-split">
    <label className="ed-field">剩余天数<output className={'ed-left'+(left!==undefined&&left<=0?' ed-expiring':'')}>{dateStatus}</output></label>
    <label className="ed-field">到期提醒<Select label="到期提醒" disabled={!j.due}
     value={manual?'custom':j.remind==null?'off':'d'+j.remind}
     choices={{off:'不提醒',d0:'截止当天',d1:'提前 1 天',d3:'提前 3 天',d7:'提前 7 天',custom:'自定义天数'}}
     onChange={v=>{manualDays(v==='custom');update({remind:v==='off'?undefined:v==='custom'?j.remind??2:+v.slice(1)})}}/></label>
   </div>
   {manual&&!!j.due&&<label className="ed-field ed-manualAlert">提前<input type="number" aria-label="提前天数" min={0} max={3650} step={1} required value={j.remind??''}
    onChange={e=>update({remind:e.target.value===''?undefined:e.target.valueAsNumber})}/>天提醒</label>}
  </div>
 </details>
}

export function Editor({focusFiles=false,team,savedFiles,fileError,job,all,month,day,write,close,busy,error,offline=false,deleting=false,occ,doneState}:Props){
 const year=yearOf(job),min=year+'-01-01',max=year+'-12-31',fallback=iso(month,day,year);
 const canScope=!!(job.id&&occ&&(occ.start||occ.key.startsWith('p:'))&&!standalone(job.freq)&&!occ.part);
 const pending=canScope&&occ&&!occ.start?+occ.key.slice(2):0;
 const series=origin(job,all);
 const limits=pending?bounds(series,pending):{min,max};
 const current=canScope&&occ?{...job,...occ.job,id:job.id,rev:job.rev,date:occ.start,end:occ.end}:job;
 const [j,set]=useState<Job>(current),[scope,setScope]=useState<Scope>(canScope?'one':'all'),[confirm,setConfirm]=useState(deleting);
 const [specific,openSpecific]=useState(false),[msg,tell]=useState(''),[changed,mark]=useState(false);
 const [edits,setEdits]=useState<FileEdits>(none);
 const hasEdits=!!(edits.added.length||edits.removed.length);
 const [checked,setChecked]=useState<boolean>();
 const showDone=(doneState!==undefined||!j.id)&&(standalone(j.freq)||scope==='one');
 const initialDone=!!(j.id&&doneState&&standalone(j.freq)===standalone(job.freq));
 const completed=showDone&&checked!==initialDone?checked:undefined;
 const onlyFiles=!!j.id&&!changed&&completed===undefined&&hasEdits;
 const [material,setMaterial]=useState(!!current.file||current.unit!=='次');
 const attachmentBlock=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!focusFiles)return;const t=requestAnimationFrame(()=>{attachmentBlock.current?.scrollIntoView({block:'center'});attachmentBlock.current?.querySelector('button')?.focus({preventScroll:true})});return()=>cancelAnimationFrame(t)},[focusFiles]);
 const title=useRef<HTMLInputElement>(null);
 const drafts=useRef<Partial<Record<Frequency,Job>>>({});
 const update=(v:Partial<Job>)=>{set(o=>({...o,...v}));tell('');mark(true)};
 const f=j.freq,k=j.rules[0],kind=kindOf(j),meeting=kind==='meeting',single=scope!=='all';
 const ownerList=activeOwners(j);
 const planned=single?[{job:j,start:j.date,end:j.end||j.date,key:occ?.key||''}]:occurrences(j,all);
 const conflict=meeting?collision(j,all,planned,j.id):'';
 const step=span(j),from=j.rules.includes('receipt');
 const extraOptions=['third','fifth','press',...(j.id==='seed1'&&all.some(a=>a.id==='seed0')?['receipt']:[])];
 const selected=(value:Scope)=>{
  if(value===scope)return;
  if(hasEdits&&!window.confirm('切换范围会放弃未保存的附件改动，继续吗？'))return;
  if(completed!==undefined&&!window.confirm('切换修改范围会放弃本次完成状态的修改，继续吗？'))return;
  if(value==='all'||scope==='all'){
   if(changed&&!window.confirm('切换修改范围会放弃当前未保存的修改，继续吗？'))return;
   const next=value==='all'?job:current;
   set(next);setMaterial(!!next.file||next.unit!=='次');drafts.current={};openSpecific(false);mark(false);
  }
  setChecked(undefined);setEdits(none());setScope(value);tell('');
 };
 function change(key:Frequency,extra:Partial<Job>={}){
  if(key===f){update(extra);return}
  if(!ordinary(key)&&j.parts?.length){tell('含子任务的工作请选择“单次安排”或“待排期”。');return}
  drafts.current[f]=j;
  const prev=drafts.current[key],use=hasDay(key),day0=use?(prev?.date||j.date||(j.pendingMonth?'':fallback)):'';
  const day=Number((j.date||fallback).slice(-2));
  if(!standalone(key))setChecked(undefined);
  update({kind,freq:key,rules:prev?.rules||[starters[key]],date:day0,end:use?(prev?.end||day0):'',
   doneKeys:standalone(key)&&standalone(f)?j.doneKeys:prev?.doneKeys,
   pendingMonth:key==='unset'?(prev?prev.pendingMonth:Number(j.date?.slice(5,7))||month):undefined,
   months:key==='monthly'?prev?.months:undefined,
   overrides:prev?.overrides||{},day:prev?.day||day,tentative:prev?.tentative||false,
   moves:prev?.moves,exceptions:prev?.exceptions,...extra});
  openSpecific(false);
 }
 function changeKind(next:Kind){
  if(kind===next)return;
  if(!single&&!j.parts?.length){
   if(next==='routine'&&!j.id&&f==='once')return change('monthly',{kind:next});
  }
  update({kind:next});
 }
 function pick(x:string){
  if(j.rules.includes(x)&&j.rules.length===1)return;
  const rules=f==='weekly'||combine.includes(x)?(f==='weekly'?options.weekly:combine).filter(t=>t===x?!j.rules.includes(t):j.rules.includes(t)):[x];
  update({rules,months:x==='receipt'?undefined:j.months,overrides:{},tentative:false,moves:undefined,exceptions:undefined});
 }
 function toggleMonth(m:number){
  const chosen=j.months||months;
  const next=months.filter(i=>i===m?!chosen.includes(i):chosen.includes(i));
  if(!next.length)return tell('请至少选择一个月份');
  update({months:next.length===12?undefined:next});
 }
 function choice(key:string,label?:string){
  const on=j.rules.includes(key);
  return <button type="button" key={key} className="ed-opt" aria-pressed={on} onClick={()=>pick(key)}>{label||(key==='choose'?'自选日期':key==='float'?'逐月排期':modes[key as keyof typeof modes])}</button>
 }
 function periodInput(i:number){
  const bound=bounds(j,i);
  const item=periodOccurrence(j,i,planned),value=item?.start??'';
  if(!item)return <div className="ed-period" key={i}>{periodLabel(j,i)}<span>已取消</span></div>;
  const limits={min:value&&value<bound.min?value:bound.min,max:value>bound.max?value:bound.max};
  return <label key={i} className="ed-period">{periodLabel(j,i)}<input type="date" className="ed-date" {...limits} value={value}
   onChange={e=>{try{update(changePeriodDate(j,i,e.target.value))}catch(err){tell((err as Error).message)}}}/></label>
 }
 function duplicate(){
  if(hasEdits&&!window.confirm('复制工作时不会带入本机附件。放弃本次附件修改？'))return;
  setEdits(none());
  const base=single?{...j,freq:j.date?'once' as const:'unset' as const,rules:[j.date?'once':'unset'],pendingMonth:!j.date&&span(series)===1?pending:undefined,months:undefined,overrides:{},moves:undefined,exceptions:undefined}
   :from?{...j,rules:['float'],overrides:{},moves:undefined,exceptions:undefined}:j;
  const copy=structuredClone(base);
  const clear=(v:Partial<Job>)=>{delete v.doneKeys;delete v.issued;delete v.due;delete v.remind};
  clear(copy);
  for(const group of [copy.exceptions,copy.moves])for(const row of Object.values(group||{})){
   if(row.patch)clear(row.patch);
   if(row.details)row.details=row.details.source!==undefined?{source:row.details.source}:undefined;
  }
  setChecked(undefined);
  update({...copy,id:'',rev:0,doneKeys:undefined,issued:undefined,due:undefined,remind:undefined,title:base.title.slice(0,66)+'（副本）',parts:base.parts?.map(p=>({...p,id:crypto.randomUUID()}))});
  setScope('all');drafts.current={};
  requestAnimationFrame(()=>{title.current?.focus();title.current?.select()});
 }
 function submit(){
  if(busy||confirm)return;
  if(onlyFiles){write(job,false,'all',edits,true);return}
  if(!j.title.trim())return tell('请填写事项名称');
  if(!ownerList.length)return tell('请选择负责人');
  if(j.issued&&j.due&&j.due<j.issued)return tell('截止日期不能早于发文日期');
  if((single||hasDay(f))&&!(pending&&single&&!j.date)&&(!j.date||j.date<min||j.date>max))return tell('请选择'+year+'年的日期');
  if((single||hasDay(f))&&j.end&&j.end<j.date)return tell('结束日期不能早于开始日期');
  if(meeting){
   if(!!j.startTime!==!!j.endTime)return tell('请同时填写会议开始和结束时间');
   if(j.startTime&&j.endTime&&(!j.end||j.date===j.end)&&j.startTime>=j.endTime)return tell('结束时间应晚于开始时间');
   if(j.url?.trim()&&!safeLink(j.url))return tell('请输入以 https:// 或 http:// 开头的会议链接');
  }
  const parts=(j.parts||[]).map(p=>({...p,title:p.title.trim(),end:p.end||p.date}));
  for(const p of parts){
   if(!p.title)return tell('请填写子任务名称');
   if(p.date&&p.end<p.date)return tell('子任务结束日期不能早于开始日期');
   if(f==='once'&&p.date&&(p.date<j.date||p.end>(j.end||j.date)))return tell('请将子任务日期调整到工作时间内');
  }
  if(j.id&&!single&&(job.freq!==f||job.day!==j.day||job.rules.join()!==j.rules.join())&&
   [job.overrides,job.moves,job.exceptions].some(v=>v&&Object.keys(v).length)&&
   !window.confirm('更改重复规则会重新排期，原先单独调整的日期和内容可能丢失。继续保存吗？'))return;
  const result:Job={...j,title:j.title.trim(),body:j.body.trim(),file:j.file.trim(),parts:parts.length?parts:undefined,
   who:ownerList[0],owners:ownerList.length>1?ownerList:undefined,source:j.source?.trim()||undefined,
   date:single||hasDay(f)?j.date:'',end:single||hasDay(f)?j.end||j.date:'',
   startTime:meeting?j.startTime:undefined,endTime:meeting?j.endTime:undefined,
   place:meeting?j.place?.trim():undefined,url:meeting?j.url?.trim():undefined};
  write(scope==='all'&&job.id&&job.id===result.id?changeSeriesValues(job,result):result,false,scope,edits,false,completed);
 }

 const toggleOwner=(n:number)=>{
  const ids=ownerList.includes(UNASSIGNED)?[n]:ownerList.includes(n)?ownerList.filter(id=>id!==n):[...ownerList,n];
  update({owners:ids,who:ids[0]??j.who});
 };
 const dated=planned.filter(x=>x.start);
 const activeScope=!!j.id&&canScope;
 const scopeControls=activeScope&&<div className={'ed-block ed-scope'+(pending?' ed-scopePending':'')}>
  <div className="ed-titlerow">
   <span className="ed-label">{confirm?'删除范围':'修改范围'}</span>
   <span className="ed-occ"><Repeat2 size={16}/>{schedules[job.freq]} · {pending?periodLabel(series,pending)+'待排期':short(occ!.start)}</span>
  </div>
  <Segment choices={pending?{one:scopes.one,all:scopes.all}:scopes} value={scope} label={confirm?'删除范围':'修改范围'} onChange={selected}/>
 </div>;
 const peopleTitle=meeting?'参会人员':'负责人';
 const canSplit=!single&&ordinary(f);
 const hasParts=!!j.parts?.length;
 const dateLabel=single?'本次日期':'工作时间';
 const scheduleChoices=hasParts?{once:schedules.once,unset:schedules.unset}:schedules;
 const showMaterials=!meeting||!!j.file||j.unit!=='次';
 const toggleAll=()=>{
  const ids=ownerList.length===personOrder.length?[]:j.who===UNASSIGNED?[...personOrder]:[j.who,...personOrder.filter(k=>k!==j.who)];
  update({owners:ids,who:ids[0]??j.who});
 };
 return <Panel heading={confirm?'删除工作':!j.id?'添加工作':'编辑工作'} close={close}
   tools={!!j.id&&!confirm&&<button type="button" className="ed-subtle" disabled={busy} onClick={duplicate}><Copy size={16}/>复制工作</button>}>
  <form className="ed-form editor" onSubmit={e=>{e.preventDefault();submit()}}>
   {confirm?<fieldset className="ed-fields ed-confirm" disabled={busy}>
    <p>{job.rev===0?'移除本机新增的':'从团队计划中删除'}「{single?current.title:job.title}」？</p>
    {scopeControls}
    {scope==='all'&&savedFiles.length>0&&<p>将解除附件关联，电脑上的原文件会保留。{savedFiles.some(m=>!m.linked)&&'浏览器里原有的附件副本会一并移除。'}</p>}
    {job.id==='seed0'&&scope==='all'&&all.some(v=>v.id==='seed1'&&v.rules.includes('receipt'))&&<div className="ed-info">关联的核对事项将保留原有时间安排。</div>}
   </fieldset>:<fieldset className="ed-fields" disabled={busy}>
    {offline&&<div className="ed-info">暂未连接，修改将保存在本机。</div>}
    {scopeControls}
    <div className="ed-field ed-title">
     <div className="ed-titlerow">
      <label htmlFor="ed-taskName">{meeting?'会议名称':'事项名称'}</label>
      {showDone&&<label className="ed-completion"><input type="checkbox" checked={checked??initialDone} onChange={e=>setChecked(e.target.checked)}/>{standalone(f)?'已完成':'本次已完成'}</label>}
     </div>
     <input id="ed-taskName" ref={title} placeholder={meeting?'填写会议名称':'填写事项名称'} value={j.title} required maxLength={70}
      onChange={e=>update({title:e.target.value})}/>
    </div>
    <label className="ed-field">{meeting?'会议安排':'工作内容'}
     <textarea rows={Math.min(6,Math.max(2,j.body.split("\n").length+Math.floor(j.body.length/48)))} maxLength={500}
      placeholder={meeting?'议程与参会要求':'填写工作内容'} value={j.body} onChange={e=>update({body:e.target.value})}/>
    </label>
    <div className="ed-block ed-kinds">
     <span className="ed-label">工作类型</span>
     <Segment choices={kinds} icons={typeIcons} value={kind} label="工作类型" onChange={changeKind}/>
    </div>

    <section className="ed-block ed-when" aria-label={dateLabel}>
     {!single&&<div className="ed-titlerow">
      <span className="ed-label">{dateLabel}</span>
      <Select label="重复频率" value={f} choices={scheduleChoices} onChange={v=>change(v as Frequency)}/>
     </div>}
     {!single&&f==='unset'&&<div className="ed-titlerow">
      <span className="ed-label">所属月份</span>
      <Select label="所属月份" value={String(j.pendingMonth||0)} choices={monthChoices} onChange={v=>update({pendingMonth:+v||undefined})}/>
     </div>}
     {(single||hasDay(f))&&<div className="ed-split">
      <label className="ed-field">开始日期<input type="date" required={!(pending&&single)} min={single?limits.min:min} max={single?limits.max:max} value={j.date} onChange={e=>{
       const date=e.target.value;
       update({date,end:!date||!j.end||j.end===j.date||j.end<date?date:j.end,...(single?{}:{moves:undefined,exceptions:undefined})});
      }}/></label>
      <label className="ed-field">结束日期<input type="date" disabled={!!(pending&&single&&!j.date)} min={j.date||min} max={max} value={j.end||j.date} onChange={e=>update({end:e.target.value||j.date})}/></label>
     </div>}
     {!single&&f==='weekly'&&<div className="ed-options ed-five" role="group" aria-label="每周安排">{options.weekly.map(key=>choice(key,'周'+'一二三四五六日'[+key-1]))}</div>}
     {!single&&f==='monthly'&&<>
      <div className="ed-options ed-five ed-months" role="group" aria-label="每月安排">{[...combine,'float'].map(t=>choice(t))}</div>
      {j.rules.includes('other')&&<label className="ed-field ed-rule-day">每月几号<Select label="每月几号" choices={Object.fromEntries(range(31).filter(x=>x!==15||j.day===15).map(x=>[x,x+' 日']))} value={String(j.day)} onChange={key=>update({day:+key,overrides:{},moves:undefined,exceptions:undefined})}/></label>}
      <details className="ed-extra ed-dates" open={extraOptions.includes(k)||undefined}>
       <summary>{j.months?'执行月份 · '+monthLabel(j.months):'执行月份与特殊日期'}<ChevronDown size={15}/></summary>
       {!from&&<div className="ed-options ed-monthList" role="group" aria-label="执行月份">{months.map(m=>
        <button type="button" className="ed-opt" key={m} aria-pressed={!j.months||j.months.includes(m)} onClick={()=>toggleMonth(m)}>{m}月</button>
       )}</div>}
       <div className="ed-options ed-two">{extraOptions.map(t=>choice(t))}</div>
      </details>
     </>}
     {!single&&(f==='quarter'||f==='half')&&<div className="ed-options ed-three">{options[f].map(t=>choice(t))}</div>}
     {!single&&!from&&j.rules.length===1&&(f==='monthly'||f==='quarter'||f==='half')&&<>
      <div className="ed-titlerow">
       <button type="button" className="ed-subtle" aria-expanded={specific} onClick={()=>openSpecific(!specific)}>
        {step===1?'按月调整日期':step===3?'按季度调整日期':'按半年调整日期'}<ChevronDown size={16} style={specific?{transform:'rotate(180deg)'}:undefined}/>
       </button>
      </div>
      {specific&&<div className="ed-periods">{(j.months||range(12/step)).map(periodInput)}</div>}
     </>}
     {!single&&!ordinary(f)&&f!=='annual'&&<div className="ed-preview" aria-live="polite">
      <strong>全年 {planned.length} {j.unit}</strong>
      {!!dated.length&&<span>{dated.slice(0,3).map(x=>short(x.start)).join('、')}{dated.length>3?'…':''}</span>}
      {planned.length>dated.length&&<span>{planned.length-dated.length} 次待排期</span>}
     </div>}
     {meeting&&<>
      <div className="ed-split">
       <label className="ed-field">开始时间<input type="time" value={j.startTime||''} onChange={e=>update({startTime:e.target.value})}/></label>
       <label className="ed-field">结束时间<input type="time" value={j.endTime||''} onChange={e=>update({endTime:e.target.value})}/></label>
      </div>
      {conflict&&<div className="ed-warning" role="status"><CircleAlert size={17}/>{conflict}</div>}
     </>}
    </section>

    <div className="ed-block ed-assignBlock" role="group" aria-label={peopleTitle}>
     <div className="ed-titlerow">
      <span className="ed-label">{peopleTitle}</span>
      <div className="ed-assign">
       <button type="button" className="ed-subtle ed-unassigned" aria-pressed={ownerList.includes(UNASSIGNED)} onClick={()=>update({who:UNASSIGNED,owners:undefined})}>{ownerList.includes(UNASSIGNED)&&<Check size={14}/>}待分配</button>
       <button type="button" className="ed-subtle" onClick={toggleAll}>{ownerList.length===personOrder.length?'取消全选':'全选'}</button>
      </div>
     </div>
     <div className="ed-options ed-owners">{personOrder.map(n=>{
      const on=ownerList.includes(n);
      return <button className="ed-member" type="button" key={n} aria-pressed={on} onClick={()=>toggleOwner(n)}
        style={{'--stripe':color(n)} as CSSProperties}>
        <i aria-hidden>{on&&<Check size={12}/>}</i>{ownerName(n)}
      </button>
     })}</div>
    </div>
    {meeting&&<section className="ed-block ed-meeting">
     <div className="ed-titlerow"><span className="ed-label">参会方式</span>
      {safeLink(j.url)&&<a className="ed-link" target="_blank" rel="noopener noreferrer" href={safeLink(j.url)}><ExternalLink size={16}/>进入会议</a>}
     </div>
     <div className="ed-split">
      <label className="ed-field">会议地点<input maxLength={120} value={j.place||''} onChange={e=>update({place:e.target.value})} placeholder="会议室或地点"/></label>
      <label className="ed-field">线上会议链接<input type="url" maxLength={800} autoComplete="off" value={j.url||''} onChange={e=>update({url:e.target.value})} placeholder="https://"/></label>
     </div>
    </section>}
    <TaskDetails key={scope+'-'+j.id} j={j} update={update}/>
    <div ref={attachmentBlock} className="ed-attachBlock">
    <TaskFiles team={team} occ={canScope&&!pending?occ:undefined} scope={scope} saved={j.id?savedFiles:[]} edits={edits} setEdits={setEdits} unavailable={fileError}/>
    </div>
    {(canSplit||showMaterials)&&<div className={'ed-more'+(hasParts||material?' is-open':'')}>
     {canSplit&&<Parts job={j} update={update} min={min} max={max}/>}
     {showMaterials&&<div className="ed-block">
      <button type="button" className="ed-subtle" aria-expanded={material} onClick={()=>setMaterial(!material)}>
       <Files size={16}/>交付材料<ChevronDown size={15}/>
      </button>
      {material&&<div className="ed-split ed-material">
       <label className="ed-field">交付材料<input maxLength={120} value={j.file} placeholder="填写交付材料" onChange={e=>update({file:e.target.value})}/></label>
       <label className="ed-field">单位<Select label="单位" choices={{次:'次',期:'期'}} value={j.unit} onChange={x=>update({unit:x as Job['unit']})}/></label>
      </div>}
     </div>}
    </div>}
   </fieldset>}
   <footer className="ed-foot">
    {(msg||error)&&<div className="ed-error" role="alert">{msg||error}</div>}
    {confirm?<div className="ed-inline">
     <button type="button" className="ed-cancel" disabled={busy} onClick={()=>setConfirm(false)}>返回</button>
     <button type="button" className="ed-danger" disabled={busy} onClick={()=>write(job,true,scope)}>{busy?'删除中…':'确认删除'}</button>
    </div>:<>
     {!!j.id&&<button type="button" className="ed-remove" disabled={busy} onClick={()=>{tell('');setConfirm(true)}}><Trash2 size={16}/>删除</button>}
     <button type="button" className="ed-cancel" disabled={busy} onClick={close}>取消</button>
     <button type="submit" className="ed-save" disabled={busy}>{busy?'保存中…':onlyFiles?'保存本机附件':offline?'保存到本机':hasEdits?'保存工作和本机附件':'保存并同步'}</button>
    </>}
   </footer>
  </form>
 </Panel>
}
