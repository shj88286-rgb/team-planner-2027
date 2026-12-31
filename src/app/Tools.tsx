import {useState} from 'react';
import {FileUp,Check} from 'lucide-react';
import {Panel} from './Editor';
import {detach} from '@/lib/live';
import {origin} from '@/lib/plan';
import {readSheet} from '@/lib/files';
import {yearOf,blank,ownerName,ownerIds,kindOf,validate,iso,valid,kinds,timing,type Job} from '@/lib/plan';

type Row={job:Job;warning?:string};
export function carry(src:Job,year:number,prior:Job[]):Job{
 const base=src.rules.includes('receipt')?prior.find(j=>j.id==='seed0'):src;
 const dt=base?.date?String(year)+base.date.slice(4):'';
 const end=base?.end?String(year)+base.end.slice(4):'';
 const next:Job={...src,id:'',rev:0,year,day:base?.day||src.day,date:dt,end:end||undefined,freq:base?.freq||'unset',rules:base?.rules||['unset'],overrides:{},moves:undefined,exceptions:undefined,parts:src.parts?.map(t=>({...t,id:crypto.randomUUID(),date:'',end:''}))};
 next.months=base?.months;next.pendingMonth=base?.pendingMonth;
 // A new year reuses the schedule, not the previous year's shared documents.
 delete next.links;
 if(!base||['once','unset'].includes(next.freq)||next.freq==='annual'&&!valid(dt,year)){
  next.date='';next.end='';next.freq='unset';next.rules=['unset']
 }
 return next;
}
function signature(j:Job){return [j.title?.trim(),ownerIds(j).join(','),j.freq,...(j.rules||[]),j.rules.includes('other')?j.day:'',j.freq==='once'||j.freq==='annual'?j.date:'',j.end||'',j.startTime||'',j.pendingMonth,j.months&&j.months.length<12?j.months.slice().sort((a,b)=>a-b).join(','):''].join('|')}
export function ImportDialog({mode,year,all,previous,close,error,busy,onApply}:{mode:'file'|'year';year:number;all:Job[];previous:Job[];close:()=>void;error:string;busy:boolean;onApply:(jobs:Job[])=>void}){
 const review=(rows:Row[])=>{
  const seen=new Set(all.map(j=>signature(j.rules.includes('receipt')?detach(origin(j,all),j):j)));
  return rows.map(({job,warning})=>{
    if(warning||!validate(job)||yearOf(job)!==year)return {job,warning:warning||'请核对内容和年份'};
    const key=signature(job);if(seen.has(key))return {job,warning:'已有同名同人同时间的事项'};
    seen.add(key);return {job,warning:''}
  })
 };
 const [rows,setRows]=useState(()=>mode==='year'?review(previous.filter(j=>kindOf(j)==='routine').map(j=>({job:carry(j,year,previous)}))):[]);
 const [chosen,select]=useState<number[]>([]),[reading,loading]=useState(false),[alert,warn]=useState('');
 const available=rows.flatMap((r,i)=>r.warning?[]:[i]);
 const pick=async(f?:File)=>{
  if(!f)return;loading(true);select([]);setRows([]);warn('');
  try{const a=review(await readSheet(f,year));setRows(a);if(!a.length)warn('未找到工作事项')}
  catch(e){warn(e instanceof Error&&/[一-龥]/.test(e.message)?e.message:'无法读取，请检查 Excel 文件')}
  finally{loading(false)}
 };
 return <Panel heading={mode==='year'?'沿用 '+(year-1)+' 年常规工作':'导入 '+year+' 年计划'} close={close}>
 <div className="imp-body">
 {mode==='file'&&<label className="fileZone"><FileUp size={24}/>{reading?'正在读取…':rows.length?'重新选择 Excel 文件':'选择 Excel 文件'}<input type="file" disabled={busy||reading} accept=".xlsx" onChange={e=>{void pick(e.target.files?.[0]);e.target.value=''}}/></label>}
 {mode==='year'&&!rows.length&&<p>上年暂无可沿用的常规工作</p>}
 {rows.length>0&&<><label className="imp-all"><input type="checkbox" disabled={busy||!available.length} checked={!!available.length&&chosen.length===available.length} onChange={e=>select(e.target.checked?available:[])}/>全部选择<span>可导入 {available.length} 项</span></label>
 {rows.map(({job:j,warning},i)=><label key={i} className={'imp-item'+(warning?' flagged':'')}><input type="checkbox" disabled={busy||!!warning} checked={chosen.includes(i)} onChange={e=>select(e.target.checked?[...chosen,i]:chosen.filter(n=>n!==i))}/><div>
 <b>{j.title||'缺少工作事项'}</b>
 <div>{warning||[ownerIds(j).map(n=>ownerName(n)).join('、'),kinds[kindOf(j)],...timing(j,rows.map(r=>r.job))].filter(Boolean).join(' · ')}</div>
 {j.body&&!warning&&<p>{j.body}</p>}</div></label>)}</>}
 {(alert||error)&&<p role="alert">{alert||error}</p>}
 </div>
 <div className="imp-foot"><button disabled={busy} onClick={close}>取消</button><button className="primary" disabled={busy||!chosen.length} onClick={()=>onApply(rows.flatMap(({job},n)=>chosen.includes(n)?[{...job,id:'',rev:0}]:[]))}>{busy?'正在导入…':'确认导入 '+chosen.length+' 项'}</button></div>
 </Panel>
}
