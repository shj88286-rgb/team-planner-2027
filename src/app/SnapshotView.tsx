'use client';
import {CalendarDays, RefreshCw} from 'lucide-react';
import {Avatar, Panel} from './Editor';
import {datesFor, origin, people, periodLabel, range, span, timing, total, type Job} from '@/lib/plan';
import './snapshot.css';

export function SnapshotBanner({time,retry,retrying}:{time:number;retry:()=>void;retrying:boolean}) {
  const date=new Date(time);
  const stamp=Number.isFinite(date.getTime()) && time>0
    ? new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'numeric',day:'numeric',
        hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date)
    : '';
  return <div className="snapshotBanner">
    <div role="status">
      <strong>只读副本</strong>
      {stamp && <time dateTime={date.toISOString()} title="北京时间">{stamp}</time>}
      <span>恢复连接后可编辑</span>
    </div>
    <button type="button" onClick={retry} disabled={retrying} aria-busy={retrying}>
      <RefreshCw size={15} aria-hidden="true"/>{retrying?'连接中…':'重新连接'}
    </button>
  </div>;
}

export function SnapshotView({job,all,close}:{job:Job;all:Job[];close:()=>void}) {
  const source=origin(job,all);
  const width=span(source);
  const periods=range(12/width).map(n=>{
    const dates=range(width).flatMap(i=>{
      const m=(n-1)*width+i;
      return datesFor(job,m,all).map(d=>width===1?String(d):m+'月'+d+'日');
    });
    const value=dates.length?dates.join('、')+(width===1?'日':''):'日期待定';
    const tentative=dates.length>0 && (job.rules.includes('receipt') ||
      (source.tentative && !source.overrides[n]));
    return {label:periodLabel(source,n),dates,value,tentative};
  });
  return <Panel heading="事项详情" close={close}>
    <article className="sheetBody snapshotDetail">
      <div className="between"><span className="person"><Avatar person={job.who}/>{people[job.who]}</span>
        <span>只读</span></div>
      <h3>{job.title}</h3>
      <section><h4>工作内容</h4><p>{job.body||'—'}</p></section>
      {job.file && <section><h4>交付材料</h4><p>{job.file}</p></section>}
      <section className="snapshotTime">
        <div className="between"><h4><CalendarDays size={17} aria-hidden="true"/>工作时间</h4>
          <strong>全年 {total(job,all)} {job.unit}</strong></div>
        <p>{timing(job,all).filter(Boolean).join(' · ')}</p>
        {source.freq!=='once' && <dl>{periods.map(({label,dates,value,tentative})=>
          <div key={label}>
            <dt>{label}</dt>
            <dd>{dates.length>6
              ? <details><summary>{dates.length} {job.unit} · 查看日期</summary><p>{value}</p></details>
              : value}{tentative&&<small>预排</small>}</dd>
          </div>
        )}</dl>}
      </section>
    </article>
  </Panel>;
}
