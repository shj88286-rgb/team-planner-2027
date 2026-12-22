export const people = ['','',''];
export const freq = { daily:'每个工作日', weekly:'每周', monthly:'每月', quarter:'每季度', half:'每半年', once:'仅一次' };
export type Frequency = keyof typeof freq;
export const modes = { 'first':'月初', 'mid':'15日', 'last':'月底', 'other':'其他日期', 'float':'日期待定', 'receipt':'收到数据当天', 'third':'第 3 个工作日', 'fifth':'第 5 个工作日','press':'定稿前', 'qstart':'季初', 'qend':'季末', 'hstart':'期初', 'hend':'期末', 'choose':'自选或待定' };
export type Job = {
 id:string; rev:number; title:string; body:string; who:number; file:string; unit:'次'|'期'; freq:Frequency;
 rules:string[]; day:number; date:string; overrides:Record<string,string>; tentative:boolean;
};
export type Snapshot = { jobs:Job[]; people:string[]; unitName:string; department:string };
export const range=(n:number)=>Array.from({length:n},(_,i)=>i+1);
export const months=range(12);
export const wd=(m:number,d:number)=>(new Date(Date.UTC(2027,m-1,d)).getUTCDay()+6)%7;
export const days=(m:number)=>range(new Date(Date.UTC(2027,m,0)).getUTCDate());
export const holiday=(m:number,d:number)=>[[1,1,3],[2,5,13],[4,3,5],[5,1,5],[6,9,9],[9,15,15],[10,1,7]].some(([a,b,c])=>m===a&&d>=b&&d<=c);
export const extra=(m:number,d:number)=>['1-31','2-14','5-8','9-26','10-9'].includes(m+'-'+d);
export const work=(m:number,d:number)=>extra(m,d)||(!holiday(m,d)&&wd(m,d)<5);
export const business=[[],...months.map(m=>days(m).filter(d=>work(m,d)))];
export const iso=(m:number,d:number)=>'2027-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
export const valid=(s:string)=>!!s&&typeof s==='string'&&months.includes(+s.slice(5,7))&&days(+s.slice(5,7)).includes(+s.slice(8))&&s===iso(+s.slice(5,7),+s.slice(8));
export const short=(s:string)=>s?(+s.slice(5,7))+'月'+(+s.slice(8))+'日':'日期待定';
export const dayName=(m:number,d:number)=>'周'+'一二三四五六日'[wd(m,d)];
export const span=(j:Job)=>j.freq==='quarter'?3:j.freq==='half'?6:1;
export const period=(j:Job,m:number)=>Math.ceil(m/span(j));
export function periodLabel(j:Job,n:number){
 return span(j)===3?'第'+'一二三四'[n-1]+'季度':span(j)===6?['上半年','下半年'][n-1]:n+'月';
}
export function bounds(j:Job,n:number){const m=span(j)*n;return {min:iso(m-span(j)+1,1),max:iso(m,days(m).length)}}
export const origin=(j:Job,jobs:Job[])=>j.rules.includes('receipt')?jobs.find(x=>x.id==='seed0')||j:j;
export function datesFor(j:Job,m:number,jobs:Job[]=[]):number[]{
 const z=origin(j,jobs),w=business[m],k=z.rules[0],idx=period(z,m);
 if(z.freq==='daily')return w;
 if(z.freq==='weekly')return w.filter(d=>z.rules.includes(String(wd(m,d)+1)));
 if(z.freq==='once')return valid(z.date)&&+z.date.slice(5,7)===m?[+z.date.slice(8)]:[];
 if(Object.hasOwn(z.overrides,idx)){
  const x=z.overrides[idx];
  return x&&+x.slice(5,7)===m?[+x.slice(8)]:[];
 }
 if(span(z)>1){
  if(k==='choose')return [];
  return k.endsWith('start')?((m-1)%span(z)===0?[w[0]]:[]):(m%span(z)===0?[w[w.length-1]]:[]);
 }
 const map:Record<string,number>={first:w[0],mid:w.find(x=>x>=15)!,last:w[w.length-1],third:w[2],fifth:w[4],press:w.find(x=>x>=20)!,other:w.find(x=>x>=z.day)||w[w.length-1]};
 return Array.from(new Set(z.rules.map(k=>map[k]).filter(Boolean))).sort((a,b)=>a-b);
}
export function pending(j:Job,m:number,jobs:Job[]=[]){
 const z=origin(j,jobs);
 if(!['quarter','monthly','half'].includes(z.freq))return false;
 const v=z.overrides[period(z,m)];
 return v!==undefined?!v:['float','choose','receipt'].includes(z.rules[0]);
}
export function count(j:Job,m:number,jobs:Job[]=[]){
 const z=origin(j,jobs);
 return datesFor(j,m,jobs).length+Number(span(z)===1&&pending(j,m,jobs));
}
export function total(j:Job,jobs:Job[]=[]):number{
 const z=origin(j,jobs);
 if(span(z)>1)return 12/span(z);
 return months.reduce((n,m)=>n+count(j,m,jobs),0);
}
export function timing(j:Job,jobs:Job[]=[]):[string,string]{
 const r=j.rules,k=r[0],f=j.freq;
 if(k==='receipt'){const src=origin(j,jobs);return [src===j?'按需':timing(src,jobs)[0],'收到数据当天']}
 if(f==='daily')return ['每个工作日','含调休上班日'];
 if(f==='once')return ['仅一次',short(j.date)];
 if(f==='weekly')return ['每周'+['','一次','两次','三次','四次','五次'][r.length],r.map(i=>'周'+'一二三四五'[+i-1]).join('、')];
 if(span(j)>1){
  const open=range(12/span(j)).filter(i=>pending(j,i*span(j))).length;
  return [freq[f]+'一次',k==='choose'?(open===12/span(j)?'日期待定':open?open+' 次待定':'按期指定'):({qstart:'季初',qend:'季末',hstart:'1月、7月初',hend:'6月、12月底'} as Record<string,string>)[k]];
 }
 const names:Record<string,string>={...modes,other:j.day+'日',press:'定稿前',float:Object.values(j.overrides).some(Boolean)?'按月安排':'日期待定'};
 const pos:Record<string,number>={first:0,mid:15,last:32,other:j.day};
 const label=r.slice().sort((a,b)=>pos[a]-pos[b]).map(x=>names[x]).join('、');
 return ['每月'+['','一次','两次','三次','四次'][r.length],label];
}
export const options:Record<Frequency,string[]>={daily:['daily'],weekly:['1','2','3','4','5'],monthly:['first','mid','last','other','float','third','fifth','press'],quarter:['qstart','qend','choose'],half:['hstart','hend','choose'],once:['once']};
export function blank(who:number,m:number,d:number):Job{return {id:'',rev:0,title:'',body:'',who,file:'',unit:'次',freq:'monthly',rules:['float'],date:iso(m,d),day:10,overrides:{},tentative:false}}
export function validate(j:Job){
 if(!j||typeof j!=='object'||![0,1,2].includes(j.who)||!['次','期'].includes(j.unit)||!Object.hasOwn(options,j.freq))return false;
 if(![j.title,j.body,j.file,j.id,j.date].every(x=>typeof x==='string')||!j.title.trim()||j.title.length>70||j.body.length>500||j.file.length>120||j.id.length>80||j.date.length>10)return false;
 if(!Number.isInteger(j.rev)||j.rev<0||typeof j.tentative!=='boolean'||!Number.isInteger(j.day)||j.day<1||j.day>31)return false;
 if(j.freq==='once'&&!valid(j.date))return false;
 if(!Array.isArray(j.rules)||!j.rules.length||new Set(j.rules).size!==j.rules.length||!j.rules.every(k=>typeof k==='string'&&(options[j.freq].includes(k)||(j.freq==='monthly'&&j.id==='seed1'&&k==='receipt'))))return false;
 if(j.rules.length>1&&j.freq!=='weekly'&&!j.rules.every(k=>['first','last','mid','other'].includes(k)))return false;
 if(!j.overrides||Array.isArray(j.overrides)||typeof j.overrides!=='object')return false;
 return Object.entries(j.overrides).every(([n,x])=>{
  if(!range(12/span(j)).map(String).includes(n))return false;
  const {min,max}=bounds(j,+n);
  return x===''||(valid(x)&&x>=min&&x<=max);
 });
}
