'use client';
import {useState,useRef,useEffect,ReactNode} from 'react';
import {Check,ChevronDown,Trash2,X,CalendarDays,Plus,Minus} from 'lucide-react';
import {people,months,range,datesFor,short,iso,valid,span,period,periodLabel,bounds,freq,options,modes,total,origin,type Job,type Frequency} from '@/lib/plan';

export function Panel({heading,close,children}:{heading:string;close:()=>void;children:ReactNode}){
 const dlg=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=dlg.current!;el.showModal();document.body.style.overflow='hidden';return()=>{el.close(); document.body.style.overflow=''}},[]);
 return <dialog ref={dlg} aria-label={heading} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dlg.current)close()}}>
  <div className="sheet"><header><h2>{heading}</h2><button type="button" className="icon" aria-label="关闭" onClick={close}><X/></button></header>{children}</div>
 </dialog>
}
export function Avatar({person}:{person:number}){
 return <span className={'avatar a'+person} aria-hidden="true">{people[person]?.[0]}</span>
}
export function Select({value,onChange,choices,label,disabled=false}:{value:string;onChange:(key:string)=>void;choices:Record<string,string>;label:string;disabled?:boolean}){
 return <span className="select"><select aria-label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{Object.entries(choices).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select><ChevronDown size={16}/></span>
}
const starters:Record<Frequency,string>={daily:'daily',weekly:'1',monthly:'float',quarter:'qend',half:'hend',once:'once'};

const combos=['first','mid','last','other'];
export function Editor({job,all,month,day,write,close,busy,error,offline=false,deleting=false}:{offline?:boolean;deleting?:boolean;job:Job;all:Job[];month:number;day:number;write:(job:Job,del?:boolean)=>void;close:()=>void;busy:boolean;error:string}){
 const [j,set]=useState(job),[confirm,setConfirm]=useState(deleting),[specific,openSpecific]=useState(job.rules[0]==='float'&&!!job.id),[msg,tell]=useState('');
 const saved=useRef<Partial<Record<Frequency,Job>>>({});
 const update=(val:Partial<Job>)=>{set(o=>({...o,...val}));tell('')};
 const f=j.freq,k=j.rules[0],quarter=span(j)>1;
 const planned=months.flatMap(m=>datesFor(j,m,all).map(d=>iso(m,d)));
 const amount=total(j,all),unset=amount-planned.length;
 const from=j.rules.includes('receipt');
 const multi=j.rules.length>1;
 const change=(key:Frequency)=>{
  if(key===f)return;
  saved.current[f]=j;
  const last=saved.current[key];
  update({freq:key,rules:last?.rules||[starters[key]],date:last?.date||iso(month,day),overrides:last?.overrides||{},day:last?.day||10,tentative:last?.tentative||false})
 };
 function option(x:string){
  const canMix=f==='weekly'||combos.includes(x);
  if(j.rules.includes(x)&&j.rules.length===1)return;
  const rules=canMix?(f==='weekly'?options.weekly:combos).filter(t=>t===x?!j.rules.includes(t):j.rules.includes(t)):[x];
  update({rules,overrides:{},tentative:false});
 }
 function picked(key:string,label:string){
  const on=j.rules.includes(key);
  return <button type="button" key={key} className="choice" aria-pressed={on} onClick={()=>option(key)}>{on&&<Check size={15}/>}{label}</button>
 }
 function specificDate(i:number){
  const val=j.overrides[i]??(span(j)===1&&datesFor(j,i,all).length===1?iso(i,datesFor(j,i,all)[0]):'');
  return <label key={i} className="oneDate">{periodLabel(j,i)}<input type="date" {...bounds(j,i)} value={val} onChange={e=>update({overrides:{...j.overrides,[i]:e.target.value}})}/></label>
 }
 const extraOptions=['third','fifth','press',...(j.id==='seed1'&&all.some(a=>a.id==='seed0')?['receipt']:[])];
 const note=f==='daily'?'按全年工作日安排，包含调休上班日。':f==='weekly'?'可选多个星期，休息日自动跳过。':f==='once'?'':quarter?(k==='choose'?'暂时未定的日期可以留空。':(k.endsWith('end')?'按每期最后一个工作日安排。':'按每期第一个工作日安排。')):from?'按供数日期预排，实际收到数据当天核对。':k==='float'?'每月一次，可以按月补填日期。':k==='press'?'按每月 20 日预排，遇休息日顺延。':k==='third'||k==='fifth'?'按当月工作日计算。':'月初、月底按首末工作日。指定日遇休息日顺延，若跨月则提前到当月最后一个工作日。同日只排一次。';

 return <Panel heading={!j.id?'添加事项':'编辑事项'} close={close}>
 <form onSubmit={e=>{
  e.preventDefault();if(confirm||busy)return;if(!j.title.trim()){tell('请填写工作事项');return}
  if(f==='once'&&!valid(j.date)){tell('请选择 2027 年的日期');return}
  write({...j,body:j.body.trim(),file:j.file.trim(),date:f==='once'?j.date:'',title:j.title.trim()});
 }}>
 <div className="sheetBody"><fieldset className="editorSet" disabled={busy||confirm}>
 {offline&&<p className="offlineEdit">当前未连接。改动会先保存在本机，连接恢复后自动同步。</p>}
 <div className="fields"><label className="field">工作事项<input placeholder="填写事项名称" value={j.title} required maxLength={70} onChange={e=>update({title:e.target.value})}/></label>
 <label className="field">负责人<Select label="负责人" choices={{0:people[0],1:people[1],2:people[2]}} value={String(j.who)} onChange={n=>update({who:+n})}/></label></div>
 <label className="field">工作内容<textarea rows={3} maxLength={500} placeholder="简要说明要做的工作" value={j.body} onChange={e=>update({body:e.target.value})}/></label>
 <section className="schedule">
 <div className="between"><b><CalendarDays size={18}/>工作时间</b><strong>全年 {amount} {j.unit}</strong></div>
 <div className="freq">{(Object.keys(freq) as Frequency[]).map(key=><button type="button" key={key} aria-pressed={f===key} onClick={()=>change(key)}>{freq[key]}</button>)}</div>
 {f==='weekly'&&<div className="choices five">{options.weekly.map(key=>picked(key,'周'+'一二三四五'[+key-1]))}</div>}
 {f==='monthly'&&<><div className="choices five">{[...combos,'float'].map(t=>picked(t,modes[t as keyof typeof modes]))}</div>
 {j.rules.includes('other')&&<label className="dayPick">每月<Select label="每月几号" choices={Object.fromEntries(range(31).filter(x=>x!==15).map(x=>[x,x+' 日']))} value={String(j.day)} onChange={key=>update({day:+key,overrides:{}})}/></label>}
 <details open={extraOptions.includes(k)||undefined}><summary>更多时间选项</summary><div className="choices more">{extraOptions.map(t=>picked(t,modes[t as keyof typeof modes]))}</div></details></>}
 {quarter&&<><div className="choices">{options[f].map(t=>picked(t,modes[t as keyof typeof modes]))}</div>{k==='choose'&&<div className="periods">{range(12/span(j)).map(specificDate)}</div>}</>}
 {f==='once'&&<input type="date" aria-label="具体日期" required min="2027-01-01" max="2027-12-31" value={j.date} onChange={e=>update({date:e.target.value})}/>}
 {note&&<p className="note">{note}</p>}
 {f==='monthly'&&!from&&!multi&&<div className="custom"><button type="button" onClick={()=>openSpecific(!specific)} className="textBtn">{specific?<Minus size={16}/>:<Plus size={16}/>}按月调整日期</button>
 {specific&&<div className="periods">{months.map(specificDate)}</div>}</div>}
 <div className="dates" aria-live="polite"><label>{planned.length>4?'前 4 次':'计划日期'}</label>{planned.slice(0,4).map(x=><span key={x}>{short(x)}</span>)}{unset>0&&<small>{unset} 次待定</small>}</div>
 {f==='monthly'&&!from&&<label className="check"><input type="checkbox" checked={j.tentative} onChange={e=>update({tentative:e.target.checked})}/>日期为预排</label>}
 </section>
 <div className="fields materials"><label className="field">交付材料<input placeholder="选填" value={j.file} maxLength={120} onChange={e=>update({file:e.target.value})}/></label><label className="field">单位<Select label="单位" choices={{次:'次',期:'期'}} value={j.unit} onChange={x=>update({unit:x as Job['unit']})}/></label></div>
 </fieldset></div><footer>{(msg||error)&&<div role="alert">{msg||error}</div>}
 {confirm?<><strong>{job.rev===0?'移除本机新增的':'从大家的计划中删除'}「{job.title}」？{job.id==='seed0'&&all.some(v=>v.id==='seed1'&&v.rules.includes('receipt'))&&<small>关联的核对事项将保留原有时间安排，之后可单独调整。</small>}</strong><button type="button" className="light" disabled={busy} onClick={()=>setConfirm(false)}>返回</button><button type="button" className="danger" disabled={busy} onClick={()=>write(job,true)}>{busy?'删除中…':'确认删除'}</button></>:<>
 {j.id&&<button type="button" className="textBtn delete" disabled={busy} onClick={()=>setConfirm(true)}><Trash2 size={17}/>删除</button>}<button type="button" className="light" onClick={close}>取消</button><button type="submit" className="primary" disabled={busy}>{busy?'保存中…':offline?'保存到本机':'保存并同步'}</button></>}
 </footer></form>
 </Panel>
}
