import {useState,useEffect,useRef,useMemo} from 'react';
import {Bell,Check,ChevronRight,ChevronDown,CalendarCheck2,Minus} from 'lucide-react';
import {Panel} from './Editor';
import {isDone,remainingDays,today,occurrences,ownerIds,ownerName,personOrder,short,periodLabel,origin,type Job,type Occ} from '@/lib/plan';
import {storageName} from '@/lib/sync';

export function titleFor(o:Occ,all:Job[]){
 if(!o.start)return (o.key.startsWith('p:')?periodLabel(origin(o.job,all),+o.key.slice(2))+' · ':'')+'待排期';
 return short(o.start)+(o.end&&o.end!==o.start?' – '+short(o.end):'');
}

export function Mark({done,action,label,busy,grouped=false,mixed=false}:{done:boolean;action:()=>void;label:string;busy:boolean;grouped?:boolean;mixed?:boolean}){
 const text=(grouped?'逐次查看完成进度，':done?'取消完成，':'标记完成，')+label;
 return <button className={'markTask'+(done?' yes':mixed?' some':'')} role={grouped?'button':'checkbox'} type="button" aria-checked={grouped?undefined:done} disabled={busy} title={text} aria-label={text} aria-haspopup={grouped?'dialog':undefined} onClick={action}>
   <span>{done?<Check strokeWidth={3} size={14}/>:grouped&&mixed?<Minus strokeWidth={2.6} size={13}/>:null}</span>
 </button>
}

export function Completion({slots,open}:{slots:Occ[];open:()=>void}){
 const n=slots.reduce((a,o)=>a+Number(isDone(o.job,o)),0),limit=slots.length;
 if(!limit)return <span>—</span>;
 const content=<><span>{limit===1?(n?'已完成':'未完成'):<><b>{n}</b> / {limit}</>}</span>{limit>1&&<ChevronDown size={14}/>}</>;
 return limit>1?<button className="percentDone" aria-label={'查看完成进度，'+slots[0].job.title+'，已完成'+n+'次，共'+limit+'次'} type="button" onClick={open}><span>{content}</span><progress max={limit} value={n}/></button>:<span className="oneStatus">{content}</span>
}

type ListProps={entries:Occ[];total:Occ[];all:Job[];busy:boolean;close:()=>void;toggle:(o:Occ)=>void;edit:(o:Occ)=>void;title:string;error:string};
export function ProgressList({entries,total,all,busy,close,toggle,edit,title,error}:ListProps){
 const count=total.filter(o=>isDone(o.job,o)).length;
 return <Panel heading="完成进度" close={close}>
  <section className="prBody">
   <div className="prTop"><h3>{title}</h3><span>已完成 {count} / {total.length}</span></div>
   <progress max={total.length||1} value={count}/>
   {error&&<div role="alert">{error}</div>}
   <div className="prRows">{entries.map(o=>{
    const done=isDone(o.job,o),date=titleFor(o,all);
    return <div className={'prRow'+(done?' finished':'')} key={o.key}>
     <Mark done={done} label={date} action={()=>toggle(o)} busy={busy}/>
     <button type="button" disabled={busy} onClick={()=>edit(o)}><span>{date}{o.job.title!==title&&<span>　{o.job.title}</span>}</span><span>{done?'已完成':'未完成'}</span><ChevronRight size={16}/></button>
    </div>
   })}</div>
  </section>
 </Panel>
}
type AlertItem={occ:Occ;days:number;id:string;count:number};
function alertsFor(all:Job[],member:number,day:string){
 if(member<0)return [];
 const out=new Map<string,AlertItem>();
 for(const j of all){
  if(!j.due&&!j.moves&&!j.exceptions)continue;
  for(const o of occurrences(j,all)){
   const v=o.job;
   if(!v.due||v.remind==null||!ownerIds(v).includes(member)||isDone(j,o))continue;
   const left=remainingDays(v.due,day);
   if(left===undefined||left>v.remind)continue;
   // Many occurrences may share one explicitly entered deadline.
   const id=JSON.stringify([j.id.replace(/^local-/,''),v.due,v.remind]);
   const item=out.get(id);
   if(!item)out.set(id,{id,occ:o,days:left,count:1});
   else item.count++;
  }
 }
 return [...out.values()].sort((a,b)=>a.days-b.days||a.occ.job.title.localeCompare(b.occ.job.title,'zh'));
}
function read(key:string){try{return localStorage.getItem(key)||''}catch{return ''}}
function save(key:string,value:string){try{localStorage.setItem(key,value)}catch{}}
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
export function ReminderCenter({team,all,paused,openTask,prompt}:{team:string;prompt:number;all:Job[];paused:boolean;openTask:(o:Occ,group:boolean)=>void}){
 const [prefix,bind]=useState(''),[member,choose]=useState(-1),[day,tick]=useState(today),[shown,show]=useState(false);
 const seen=useRef(new Set<string>());
 useEffect(()=>{
  let active=true;
  void storageName(team).then(name=>{
   if(!active)return;
   const key='planner-due-v1/'+name.slice(name.lastIndexOf(':')+1)+'/';
   const raw=read(key+'me');
   bind(key);choose(raw&&personOrder.includes(+raw)?+raw:-1);
  });
  const wake=()=>{if(!document.hidden)tick(today())};
  const timer=setInterval(wake,30000);
  document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake);
  return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake)};
 },[team]);
 const prompted=useRef(0);
 useEffect(()=>{
  if(!prefix||paused||prompt===prompted.current)return;
  prompted.current=prompt;
  if(member<0)show(true);
 },[prefix,prompt,paused,member]);
 const items=useMemo(()=>alertsFor(all,member,day),[all,member,day]);
 const identity=JSON.stringify(items.map(a=>a.id));
 useEffect(()=>{
  if(!prefix||member<0||!items.length||paused)return;
  let live=true;
  const inspect=async()=>{
   if(document.hidden||!live)return;
   const key=prefix+member;
   const ids=await Promise.all(items.map(a=>digest(day+':'+a.id)));
   if(!live||document.hidden)return;
   let prior:string[]=[];
   try{const value=JSON.parse(read(key));if(value?.day===day&&Array.isArray(value.ids))prior=value.ids}catch{}
   if(ids.every(s=>seen.current.has(member+'-'+s)||prior.includes(s)))return;
   ids.forEach(s=>seen.current.add(member+'-'+s));
   save(key,JSON.stringify({day,ids:[...new Set([...prior,...ids])]}));show(true);
  };
  void inspect();window.addEventListener('focus',inspect);document.addEventListener('visibilitychange',inspect);
  return ()=>{live=false;window.removeEventListener('focus',inspect);document.removeEventListener('visibilitychange',inspect)};
 },[prefix,member,day,identity,paused]);
 const name=member<0?'我的提醒':ownerName(member);
 return <>
  <button className="prBell" type="button" aria-label="我的提醒" title={name+' · 到期提醒'} onClick={()=>show(true)}><Bell size={17}/><span>{name}</span>{items.length>0&&<b>{items.length}</b>}</button>
  {shown&&<Panel heading="我的提醒" close={()=>show(false)}>
   <section className="prBody">
    <div className="prWho"><label htmlFor="pr-member">本机接收人</label>
     <select id="pr-member" value={member} disabled={!prefix} onChange={e=>{const i=+e.target.value;choose(i);save(prefix+'me',String(i))}}>
      <option value={-1}>{member<0?'选择我的姓名':'关闭本机提醒'}</option>
      {personOrder.map(i=><option key={i} value={i}>{ownerName(i)}</option>)}
     </select>
    </div>
    {member>=0&&<>{!items.length?<div className="prQuiet"><CalendarCheck2 size={28}/>暂无到期提醒</div>:<div className="dueNow">{items.map(({id,days,occ,count})=>
     <button key={id} type="button" onClick={()=>{show(false);openTask(occ,count>1)}}>
      <span><strong>{occ.job.title}</strong><span>{occ.job.due} 截止</span></span>
      <b className={days<0?'late':days===0?'nowDue':''}>{days<0?'已逾期 '+(-days)+' 天':days===0?'今天截止':'剩余 '+days+' 天'}</b><ChevronRight size={16}/>
     </button>
    )}</div>}</>}
   </section>
  </Panel>}
 </>
}
