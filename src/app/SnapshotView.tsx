'use client';
import { RefreshCw } from 'lucide-react';
import { ownerIds, ownerName, short, timing, type Job } from '@/lib/plan';
import { displayJobs, prepare, type Change } from '@/lib/pending';
import './snapshot.css';

type StatusProps = {
  online: boolean;
  syncing: boolean;
  count: number;
  retry: () => void;
};

export function SyncStatus({online, syncing, count, retry}: StatusProps) {
  const state = syncing ? '正在连接' : count ? '待同步' : online ? '已同步' : '本机';
  const action = online ? '刷新工作计划' : '重新连接';
  return <button className="syncStatus" type="button" title={action}
    aria-label={state + '，' + action} aria-busy={syncing} disabled={syncing}
    data-state={state} onClick={retry}>
    <i aria-hidden="true"/>{state}<RefreshCw size={14} aria-hidden="true"/>
  </button>;
}

type NoticesProps = Omit<StatusProps, 'count'> & {
  items: Change[];
  reasons: Record<string,string>;
  server: Job[];
  blocked?:string[];
  discard: (key:string) => void;
  replace: (key:string, rev:number) => void;
  busy: boolean;
};

export function WorkVersion({label,job,all}:{label:string;job:Job;all:Job[]}) {
  const dates = Object.entries(job.overrides).map(([n,date]) =>
    date ? short(date) : '第' + n + (job.freq==='quarter'?'季度':job.freq==='half'?'个半年':'月') + '待定');
  return <section className="workVersion">
    <span>{label}</span>
    <strong>{job.title}</strong>
      <div>{ownerIds(job).map(i=>ownerName(i)).join('、')} · {timing(job,all).filter(Boolean).join(' · ')}</div>
    {dates.length>0 && <div>{dates.join('、')}</div>}
    {job.parts?.map(p=><div key={p.id}>{p.title} · {ownerName(p.who)} · {short(p.date)}</div>)}
    {job.place&&<div>{job.place} {job.startTime} {job.endTime}</div>}
    {job.body && <p>{job.body}</p>}
    {job.file && <div>交付材料　{job.file}</div>}
    {job.links?.map(doc=><div key={doc.url}>金山文档　{doc.name}</div>)}
  </section>;
}

export function SyncNotices({online,syncing,items,reasons,server,blocked=[],discard,replace,busy,retry}: NoticesProps) {
  if ((online || syncing) && !items.length) return null;
  const local = displayJobs(server,items);
  const needsReview = items.some(item=>!!reasons[item.key]);
  const locked = busy || syncing;
  return <aside className="syncNotice" aria-label="同步情况">
    <div className="syncNoticeHead">
      <div role="status">
        <strong>{online ? (needsReview?'有修改需要核对':'正在同步') : '暂未连接'}</strong>
        <span>{!online ? '可继续填写。修改先保存在本机，恢复连接后自动同步。'
          : needsReview ? '请展开查看，选择要保留的内容。'
          : '修改已保存在本机，同步后其他人可见。'}</span>
      </div>
      <button type="button" onClick={retry} disabled={locked}>{syncing?'连接中…':online?'重新同步':'重新连接'}</button>
    </div>
    {items.length>0 && <details className="syncList" key={String(needsReview)} open={needsReview}>
      <summary>{items.length} 项修改待同步</summary>
      {items.map(item=>{
        const {job,key,op} = item;
        const remote = server.find(j=>j.id===job.id);
        const reason = reasons[key];
        const remove = op==='delete', adding = job.id.startsWith('local-');
        const compare = !!reason && !!remote;
        const stale = online && !blocked.includes(job.id) && compare && remote && remote.rev!==job.rev &&
          prepare({...item,job:{...job,rev:remote.rev}}, server).kind==='ready';
        const undo = remove ? '撤销删除' : adding ? '放弃新增' : '放弃本机修改';
        return <article className="syncItem" key={key}>
          {reason && <p className="syncReason">{reason}</p>}
          <div className={'syncVersions'+(compare?' compare':'')}>
            <WorkVersion label={remove?'本机待删除':adding?'本机新增':'本机修改'} job={job} all={local}/>
            {compare && remote && <WorkVersion label={online?'团队当前版本':'上次获取的团队版本'} job={remote} all={server}/>}
          </div>
          <div className="syncActions">
            <button type="button" disabled={locked} onClick={()=>{
              if (window.confirm('确定' + undo + '“' + job.title + '”吗？团队计划不会因此改变。')) discard(key);
            }}>{undo}</button>
            {stale && remote && <button type="button" className="syncReplace" disabled={locked} onClick={()=>{
              const question = remove ? '确定删除团队已更新的“' + remote.title + '”吗？'
                : '确定用本机内容覆盖团队已更新的“' + remote.title + '”吗？';
              if (window.confirm(question + '这会影响所有人的计划。')) replace(key,remote.rev);
            }}>{remove?'仍要删除团队事项':'用本机版本覆盖'}</button>}
          </div>
        </article>;
      })}
    </details>}
  </aside>;
}
