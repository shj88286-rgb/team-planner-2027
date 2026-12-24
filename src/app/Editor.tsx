'use client';
import {useState,useRef,useEffect,type ReactNode,type CSSProperties} from 'react';
import {Check,ChevronDown,Trash2,X,CalendarDays,Plus,Copy,ListTree,CircleAlert,ExternalLink,Video} from 'lucide-react';
import {ownerName,UNASSIGNED,ownerOptions,personOrder,ownerIds,kinds,kindOf,color,range,short,iso,yearOf,span,periodLabel,bounds,options,modes,occurrences,type Job,type Frequency,type Occ,type Part} from '@/lib/plan';
import './panels.css';

type Scope='one'|'future'|'all';
type Props={
  offline?:boolean;deleting?:boolean;job:Job;all:Job[];month:number;day:number;occ?:Occ;
  write:(job:Job,del?:boolean,scope?:Scope)=>void;close:()=>void;busy:boolean;error:string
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

const starters:Record<Frequency,string>={daily:'daily',weekly:'1',monthly:'float',quarter:'qend',half:'hend',once:'once',annual:'annual',unset:'unset'};
const combine=['first','mid','last','other'];
const scopes={one:'仅本次',future:'本次及以后',all:'全部'};
const schedules:Record<Frequency,string>={once:'指定日期',unset:'待排期',daily:'每个工作日',weekly:'每周',monthly:'每月',quarter:'每季度',half:'每半年',annual:'每年'};
const ordinary=(f:Frequency)=>f==='once'||f==='unset';
const hasDay=(f:Frequency)=>f==='once'||f==='annual';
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

function Segment<T extends string>({choices,value,onChange,label}:{choices:Record<T,string>;value:T;onChange:(v:T)=>void;label:string}){
 return <div className="ed-segments" role="group" aria-label={label} style={{gridTemplateColumns:'repeat('+Object.keys(choices).length+',minmax(0,1fr))'}}>
  {(Object.keys(choices) as T[]).map(v=><button key={v} type="button" aria-pressed={v===value} onClick={()=>onChange(v)}>{choices[v]}</button>)}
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
 return <section className="ed-section">
  <div className="ed-titlerow">
   <b><ListTree size={18}/>工作分工</b>
   <button type="button" className="ed-subtle" onClick={()=>update({parts:[...parts,{id:crypto.randomUUID(),title:'',who:job.who,date:job.date||'',end:job.end||job.date||''}]})}><Plus size={16}/>添加子任务</button>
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

export function Editor({job,all,month,day,write,close,busy,error,offline=false,deleting=false,occ}:Props){
 const year=yearOf(job),min=year+'-01-01',max=year+'-12-31',fallback=iso(month,day,year);
 const canScope=!!(job.id&&occ?.start&&!ordinary(job.freq)&&job.freq!=='annual'&&!occ.part);
 const current=canScope&&occ?{...job,...occ.job,id:job.id,rev:job.rev,date:occ.start,end:occ.end}:job;
 const [j,set]=useState<Job>(current),[scope,setScope]=useState<Scope>(canScope?'one':'all'),[confirm,setConfirm]=useState(deleting);
 const [specific,openSpecific]=useState(false),[msg,tell]=useState(''),[changed,mark]=useState(false);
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
  if(value==='all'||scope==='all'){
   if(changed&&!window.confirm('切换修改范围会放弃当前未保存的修改，继续吗？'))return;
   set(value==='all'?job:current);drafts.current={};openSpecific(false);mark(false);
  }
  setScope(value);tell('');
 };
 function change(key:Frequency,extra:Partial<Job>={}){
  if(key===f){update(extra);return}
  if(!ordinary(key)&&j.parts?.length){tell('有子任务的事项可以选择指定日期或待排期。');return}
  drafts.current[f]=j;
  const prev=drafts.current[key],use=hasDay(key),day0=use?(prev?.date||j.date||fallback):'';
  update({kind,freq:key,rules:prev?.rules||[starters[key]],date:day0,end:hasDay(key)?(prev?.end||day0):'',
   overrides:prev?.overrides||{},day:prev?.day||10,tentative:prev?.tentative||false,
   moves:prev?.moves,exceptions:prev?.exceptions,...extra});
  openSpecific(false);
 }
 function changeKind(next:keyof typeof kinds){
  if(kind===next)return;
  const v:Partial<Job>={kind:next};
  if(!j.id&&!single&&!j.parts?.length&&next!=='routine'&&f==='monthly'&&k==='float'&&!Object.keys(j.overrides).length){
   change('once',v);
  }else update(v);
 }
 function pick(x:string){
  if(j.rules.includes(x)&&j.rules.length===1)return;
  const rules=f==='weekly'||combine.includes(x)?(f==='weekly'?options.weekly:combine).filter(t=>t===x?!j.rules.includes(t):j.rules.includes(t)):[x];
  update({rules,overrides:{},tentative:false,moves:undefined,exceptions:undefined});
 }
 function choice(key:string,label?:string){
  const on=j.rules.includes(key);
  return <button type="button" key={key} className="ed-opt" aria-pressed={on} onClick={()=>pick(key)}>{label||(key==='choose'?'自选日期':key==='float'?'按月指定':modes[key as keyof typeof modes])}</button>
 }
 function periodInput(i:number){
  const bound=bounds(j,i);
  const value=j.overrides[i]??planned.find(v=>v.start>=bound.min&&v.start<=bound.max)?.start??'';
  return <label key={i} className="ed-period">{periodLabel(j,i)}<input type="date" className="ed-date" {...bound} value={value} onChange={e=>update({overrides:{...j.overrides,[i]:e.target.value}})}/></label>
 }
 function duplicate(){
  const base=single?{...j,freq:'once' as const,rules:['once'],overrides:{},moves:undefined,exceptions:undefined}
   :from?{...j,rules:['float'],overrides:{},moves:undefined,exceptions:undefined}:j;
  update({...base,id:'',rev:0,title:base.title.slice(0,66)+'（副本）',parts:base.parts?.map(p=>({...p,id:crypto.randomUUID()}))});
  setScope('all');drafts.current={};
  requestAnimationFrame(()=>{title.current?.focus();title.current?.select()});
 }
 function submit(){
  if(busy||confirm)return;
  if(!j.title.trim())return tell('请填写事项名称');
  if(!ownerList.length)return tell('请选择负责人');
  if((single||hasDay(f))&&(!j.date||j.date<min||j.date>max))return tell('请选择'+year+'年的日期');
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
  write({...j,title:j.title.trim(),body:j.body.trim(),file:j.file.trim(),parts:parts.length?parts:undefined,
   who:ownerList[0],owners:ownerList.length>1?ownerList:undefined,
   date:single||hasDay(f)?j.date:'',end:single||hasDay(f)?j.end||j.date:'',
   startTime:meeting?j.startTime:undefined,endTime:meeting?j.endTime:undefined,
   place:meeting?j.place?.trim():undefined,url:meeting?j.url?.trim():undefined},false,scope);
 }

 const toggleOwner=(n:number)=>{
  const ids=ownerList.includes(UNASSIGNED)?[n]:ownerList.includes(n)?ownerList.filter(id=>id!==n):[...ownerList,n];
  update({owners:ids,who:ids[0]??j.who});
 };
 const dated=planned.filter(x=>x.start);
 const activeScope=!!j.id&&canScope;
 const scopeControls=activeScope&&<Segment choices={scopes} value={scope} label="修改范围" onChange={selected}/>;
 const peopleTitle=meeting?'参会人员':'负责人';
 return <Panel heading={confirm?'删除事项':!j.id?'新增事项':'编辑事项'} close={close}
   tools={!!j.id&&!confirm&&<button type="button" className="ed-subtle" disabled={busy} onClick={duplicate}><Copy size={15}/>复制事项</button>}>
  <form className="ed-form" onSubmit={e=>{e.preventDefault();submit()}}>
   <fieldset className="ed-fields" disabled={busy||confirm}>
    {offline&&<div className="ed-info">暂未连接，修改将保存在本机。</div>}
    {!confirm&&scopeControls}
    <Segment choices={kinds} value={kind} label="工作类型" onChange={changeKind}/>
    <label className="ed-field">{meeting?'会议名称':'工作事项'}<input ref={title} placeholder={meeting?'填写会议名称':'填写事项名称'} value={j.title} required maxLength={70} onChange={e=>update({title:e.target.value})}/></label>
    <label className="ed-field">{meeting?'会议安排':'工作内容'}<textarea rows={Math.min(6,Math.max(2,j.body.split("\n").length+Math.floor(j.body.length/48)))} maxLength={500} placeholder={meeting?'议程与参会要求':'填写工作内容'} value={j.body} onChange={e=>update({body:e.target.value})}/></label>
    <div className="ed-block" role="group" aria-label={peopleTitle}>
     <div className="ed-titlerow"><span className="ed-label">{peopleTitle}</span>
      <div className="ed-assign">
       <button type="button" className="ed-subtle ed-unassigned" aria-pressed={ownerList.includes(UNASSIGNED)} onClick={()=>update({who:UNASSIGNED,owners:undefined})}>{ownerList.includes(UNASSIGNED)&&<Check size={14}/>}待分配</button>
       <button type="button" className="ed-subtle" onClick={()=>{const ids=ownerList.length===personOrder.length?[]:j.who===UNASSIGNED?[...personOrder]:[j.who,...personOrder.filter(k=>k!==j.who)];update({owners:ids,who:ids[0]??j.who})}}>{ownerList.length===personOrder.length?'取消全选':'全选'}</button>
      </div>
     </div>
     <div className="ed-options">{personOrder.map(n=>{
      const tone=color(n),on=ownerList.includes(n);
      return <button className="ed-opt ed-member" type="button" key={n} aria-pressed={on} onClick={()=>toggleOwner(n)}
        style={{'--tone':tone,'--stripe':tone,'--fill':tone+'10'} as CSSProperties}>
        {on?<Check size={15}/>:<i/>}{ownerName(n)}
      </button>
     })}</div>
    </div>
    <section className="ed-section">
     <div className="ed-titlerow"><b><CalendarDays size={18}/>{meeting?'会议时间':'工作时间'}</b>
     {single?<strong>{short(occ!.start)}</strong>:!ordinary(f)&&<strong>全年 {planned.length} {j.unit}</strong>}</div>
     {!single&&<div className="ed-options" role="group" aria-label="重复频率">{(Object.keys(schedules) as Frequency[]).map(key=>
      <button className="ed-opt" type="button" key={key} aria-pressed={f===key} onClick={()=>change(key)}>{schedules[key]}</button>)}</div>}
     {(single||hasDay(f))&&<div className={single||hasDay(f)?'ed-split':'ed-block'}>
      <label className="ed-field">{single||hasDay(f)?'开始日期':'具体日期'}<input type="date" required min={min} max={max} value={j.date} onChange={e=>{
       const date=e.target.value;
       update({date,end:!date||!j.end||j.end===j.date||j.end<date?date:j.end,...(single?{}:{moves:undefined,exceptions:undefined})});
      }}/></label>
      {(single||hasDay(f))&&<label className="ed-field">结束日期<input type="date" min={j.date||min} max={max} value={j.end||j.date} onChange={e=>update({end:e.target.value||j.date})}/></label>}
     </div>}
     {!single&&f==='weekly'&&<div className="ed-options ed-five">{options.weekly.map(key=>choice(key,'周'+'一二三四五六日'[+key-1]))}</div>}
     {!single&&f==='monthly'&&<>
      <div className="ed-options ed-five">{[...combine,'float'].map(t=>choice(t))}</div>
      {j.rules.includes('other')&&<label className="ed-field">每月几号<Select label="每月几号" choices={Object.fromEntries(range(31).filter(x=>x!==15||j.day===15).map(x=>[x,x+' 日']))} value={String(j.day)} onChange={key=>update({day:+key,overrides:{},moves:undefined,exceptions:undefined})}/></label>}
      <details className="ed-extra" open={extraOptions.includes(k)||undefined}><summary>其他安排</summary><div className="ed-options ed-two">{extraOptions.map(t=>choice(t))}</div></details>
     </>}
     {!single&&(f==='quarter'||f==='half')&&<div className="ed-options ed-three">{options[f].map(t=>choice(t))}</div>}
     {!single&&!from&&j.rules.length===1&&(f==='monthly'||f==='quarter'||f==='half')&&<>
      <div className="ed-titlerow">
       <button type="button" className="ed-subtle" aria-expanded={specific} onClick={()=>openSpecific(!specific)}>
        {step===1?'按月调整日期':step===3?'按季度调整日期':'按半年调整日期'}<ChevronDown size={16} style={specific?{transform:'rotate(180deg)'}:undefined}/>
       </button>
       <label className="ed-ck"><input type="checkbox" checked={j.tentative} onChange={e=>update({tentative:e.target.checked})}/>预排</label>
      </div>
      {specific&&<div className="ed-periods">{range(12/step).map(periodInput)}</div>}
     </>}
     {!single&&!ordinary(f)&&f!=='annual'&&<div className="ed-preview" aria-live="polite">{dated.slice(0,3).map(x=><span key={x.key}>{short(x.start)}</span>)}{dated.length>3&&'…'}{planned.length>dated.length&&<em>{planned.length-dated.length} 次待排期</em>}</div>}
     {meeting&&<>
      <div className="ed-split">
       <label className="ed-field">开始时间<input type="time" value={j.startTime||''} onChange={e=>update({startTime:e.target.value})}/></label>
       <label className="ed-field">结束时间<input type="time" value={j.endTime||''} onChange={e=>update({endTime:e.target.value})}/></label>
      </div>
      {conflict&&<div className="ed-warning" role="status"><CircleAlert size={17}/>{conflict}</div>}
     </>}
    </section>
    {meeting&&<section className="ed-section">
     <div className="ed-titlerow"><b><Video size={18}/>参会方式</b>
      {safeLink(j.url)&&<a className="ed-link" target="_blank" rel="noopener noreferrer" href={safeLink(j.url)}><ExternalLink size={16}/>进入会议</a>}
     </div>
     <label className="ed-field">会议地点<input maxLength={120} value={j.place||''} onChange={e=>update({place:e.target.value})} placeholder="填写会议室或地点"/></label>
     <label className="ed-field">线上会议链接<input type="url" maxLength={800} autoComplete="off" value={j.url||''} onChange={e=>update({url:e.target.value})} placeholder="https://"/></label>
    </section>}
    {!single&&ordinary(f)&&<Parts job={j} update={update} min={min} max={max}/>}
    {(!meeting||j.file)&&<div className="ed-split ed-material">
     <label className="ed-field">交付材料<input maxLength={120} value={j.file} placeholder="选填" onChange={e=>update({file:e.target.value})}/></label>
     <label className="ed-field">单位<Select label="单位" choices={{次:'次',期:'期'}} value={j.unit} onChange={x=>update({unit:x as Job['unit']})}/></label>
    </div>}
   </fieldset>
   <footer className="ed-foot">
    {(msg||error)&&<div className="ed-error" role="alert">{msg||error}</div>}
    {confirm?<div className="ed-confirm">
     <p>{job.rev===0?'移除本机新增的':'从团队计划中删除'}「{job.title}」？{job.id==='seed0'&&scope==='all'&&all.some(v=>v.id==='seed1'&&v.rules.includes('receipt'))&&<small>关联的核对事项将保留原有时间安排。</small>}</p>
     {scopeControls}
     <div className="ed-inline">
      <button type="button" className="ed-cancel" disabled={busy} onClick={()=>setConfirm(false)}>返回</button>
      <button type="button" className="ed-danger" disabled={busy} onClick={()=>write(job,true,scope)}>{busy?'删除中…':'确认删除'}</button>
     </div>
    </div>:<>
     {!!j.id&&<button type="button" className="ed-remove" disabled={busy} onClick={()=>{tell('');setConfirm(true)}}><Trash2 size={16}/>删除</button>}
     <button type="button" className="ed-cancel" disabled={busy} onClick={close}>取消</button>
     <button type="submit" className="ed-save" disabled={busy}>{busy?'保存中…':offline?'保存到本机':'保存并同步'}</button>
    </>}
   </footer>
  </form>
 </Panel>
}
