import { validate, type Job } from './plan';

export type Change = { job: Job; op: 'save' | 'delete'; key: string };
type Decision = { kind: 'ready'; job: Job } | { kind: 'done' } | { kind: 'conflict'; message: string };

function copy(job: Job): Job {
  return { ...job, rules: [...job.rules], overrides: { ...job.overrides }, months:job.months?.slice(),doneKeys:job.doneKeys?.slice() };
}

export function validChanges(value: unknown): value is Change[] {
  if (!Array.isArray(value)) return false;
  const keys = new Set<string>(), ids = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return false;
    const { job, op, key } = entry;
    if (typeof key !== 'string' || !key.trim() || key.length > 128 || keys.has(key)) return false;
    if (op !== 'save' && op !== 'delete') return false;
    if (typeof job?.freq !== 'string' || !validate(job) || !Number.isSafeInteger(job.rev)) return false;
    if (!job.id.trim() || ids.has(job.id)) return false;
    if (job.id.startsWith('local-') ? job.rev !== 0 || op === 'delete' : job.rev === 0) return false;
    keys.add(key);
    ids.add(job.id);
  }
  return true;
}

export function queueChange(arr: Change[], job: Job, del = false): Change[] {
  const id = job.id || 'local-' + crypto.randomUUID();
  const index = arr.findIndex(c => c.job.id === id);
  const local = id.startsWith('local-');
  if (local && del) return arr.filter(c => c.job.id !== id);
  // Preserve the first edit's revision even if a refresh has brought in newer data.
  const rev = local ? 0 : arr[index]?.job.rev ?? job.rev;
  const change: Change = {
    job: { ...copy(job), id, rev }, op: del ? 'delete' : 'save', key: crypto.randomUUID(),
  };
  if (index < 0) return [...arr, change];
  return arr.map((c, i) => i === index ? change : c);
}

export function displayJobs(server: Job[], queue: Change[]): Job[] {
  const jobs = new Map(server.map(job => [job.id, copy(job)]));
  for (const { job, op } of queue) {
    if (op === 'delete') jobs.delete(job.id);
    else jobs.set(job.id, copy(job));
  }
  return Array.from(jobs.values());
}

// Match exactly the fields persisted by the server, including its whitespace handling.
function content(j: Job): string {
  return JSON.stringify([j.who, j.title.trim(), j.body.trim(), j.file.trim(), j.unit,
    j.freq,j.rules,j.day,j.date,j.overrides,j.tentative,j.year??2027,j.kind,j.owners,j.end,j.parts,j.startTime,j.endTime,j.url,j.place,j.moves,j.exceptions,j.pendingMonth,j.months,j.links||[],
    j.source||'',j.issued||'',j.due||'',j.remind,[...(j.doneKeys||[])].sort()]);
}

export function sameJob(a:Job,b:Job){return content(a)===content(b)}

export function prepare(change: Change, server: Job[]): Decision {
  if (!validChanges([change])) return { kind: 'conflict', message: '请核对工作事项、负责人和日期。' };
  const { job, op } = change;
  if (job.id.startsWith('local-')) {
    const target = content(job);
    return server.some(j => content(j) === target)
      ? { kind: 'done' } : { kind: 'ready', job: { ...copy(job), id: '', rev: 0 } };
  }
  const current = server.find(j => j.id === job.id);
  if (!current) return op === 'delete' ? { kind: 'done' }
    : { kind: 'conflict', message: '这项工作已被删除，请核对后再决定是否新增。' };
  if (op === 'save' && content(current) === content(job)) return { kind: 'done' };
  if (current.rev !== job.rev) return { kind: 'conflict', message: '这项工作已有更新，请核对最新内容后再修改。' };
  if (op === 'save' && job.rules.includes('receipt') && !server.some(j => j.id === 'seed0')) {
    return { kind: 'conflict', message: '供数事项已移除，请重新选择时间。' };
  }
  return { kind: 'ready', job: copy(job) };
}

