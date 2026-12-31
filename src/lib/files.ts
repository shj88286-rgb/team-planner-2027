import {detach} from './live';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {type Job,type Kind,type Occ,isDone,occurrences,remainingDays,short,ownerName,UNASSIGNED,personOrder,kindOf,kinds,blank,validate,timing,origin,withoutDocs} from './plan';

type Item={job:Job;warning?:string};
const aliases={
 title:['工作事项','事项名称','事项','工作名称','任务名称','任务','工作任务','计划事项','重点工作','工作项目','事项标题','工作主题'],
 body:['工作内容','具体工作','任务内容','工作描述','具体内容','详细内容','工作安排','主要工作内容','主要内容','具体措施','工作要求','备注'],
 time:['工作时间','时间安排','计划时间','执行时间','工作周期','工作频率','频率','周期','完成时间','日期','计划日期','时间','安排时间'],
 owners:['负责人','负责人姓名','责任人','责任人员','主要负责人','牵头人','经办人','责任者','参与人员','责任同事','姓名','分工'],
 kind:['工作类型','工作性质','事项类型','工作类别','任务类型','类型','类别','性质'],
 date:['起始日期','开始日期','计划开始日期','开始时间日期','起始时间','起始日','开始日'],
 end:['结束日期','截止日期','计划结束日期','完成日期','截止时间','结束日','截至日期'],
 file:['交付材料','交付物','工作成果','产出','交付成果','成果形式','成果','输出材料'],
 unit:['单位','计量单位','全年计划','全年次数'],
 parts:['子任务','分项工作','工作分工'],
 startTime:['开始时间','会议开始时间','起始时刻'],
 endTime:['结束时间','会议结束时间','结束时刻'],
 place:['地点','会议地点','活动地点','地址'],
 url:['会议链接','线上会议链接','链接','入会链接'],
 meta:['排期明细']
} as const;
type Column=keyof typeof aliases;
const keys=Object.keys(aliases) as Column[];
const titles=keys.map(k=>aliases[k][0]);
function label(value:string){
 const norm=value.replace(/[\s＊*：:·]/g,'').replace(/[（(].*?[)）]/g,'');
 return keys.find(k=>(aliases[k] as readonly string[]).includes(norm));
}
const all=(doc:Document|Element,name:string)=>Array.from(doc.getElementsByTagNameNS('*',name));
function parse(bytes:Uint8Array){
 const source=strFromU8(bytes);
 if(/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('仅支持标准 Excel 文件。');
 const doc=new DOMParser().parseFromString(source,'application/xml');
 if(all(doc,'parsererror').length)throw Error('Excel 内容不完整，请重新保存文件。');
 return doc;
}
function rich(el:Element){
 return all(el,'t').filter(v=>v.parentElement?.localName!=='rPh').map(t=>t.textContent||'').join('').trim();
}
const pad=(n:number)=>String(n).padStart(2,'0');
const calendar=(n:number,use1904:boolean)=>new Date((Math.floor(n)-(use1904?24107:25569))*86400000).toISOString().slice(0,10);
function toDate(text:string,y:number,use1904:boolean,month=0):string{
 const s=text.trim();
 if(/^\d{5}(?:\.\d+)?$/.test(s))return calendar(+s,use1904);
 const a=s.match(/^(?:(\d{4})[年.\/\-])?(\d{1,2})[月.\/\-](\d{1,2})(?:日|号)?(?:T.*|\s+.*)?$/);
 if(a)return (a[1]||y)+'-'+pad(+a[2])+'-'+pad(+a[3]);
 if(month&&/^\d{1,2}[号日]?$/.test(s))return y+'-'+pad(month)+'-'+pad(parseInt(s));
 return '';
}
function hm(s:string){
 if(!s)return '';
 if(/^0?\.\d+$/.test(s)){
  const n=Math.round(+s*1440);
  return pad(Math.floor(n/60))+':'+pad(n%60);
 }
 const a=s.match(/^(\d{1,2})[:：](\d{2})(?:[:：]\d{2})?$/);
 return a?pad(+a[1])+':'+a[2]:s;
}
const missing=(s:string)=>!s||/^(待定|日期待定|时间待定|待排期|未定|待安排|暂无|暂未确定|待确认|[-—/]+)$/.test(s);
function names(s:string,w:string[]){
 const source=s.trim();
 if(source==='待分配')return [UNASSIGNED];
 if(/^(全体|全部|全员|所有人|全体人员|全体成员|全体员工)$/.test(source))return [...personOrder];
 const found=personOrder.filter(n=>ownerName(n)&&source.includes(ownerName(n)));
 const other=found.reduce((t,n)=>t.replaceAll(ownerName(n),''),source).replace(/[\s，、,;；/和及与+|｜&]+/g,'');
 if(!found.length||other)w.push(other?'无法识别负责人'+other.slice(0,25):'缺少负责人');
 return found;
}
function schedule(j:Job,row:Record<Column,string>,year:number,use1904:boolean,w:string[]){
 const raw=row.time.replace(/\s+/g,''),t=raw.replace(/每个/g,'每').replace(/号/g,'日');
 const first=row.date||toDate(row.startTime,year,use1904),last=row.end||toDate(row.endTime,year,use1904);
 let start=toDate(first,year,use1904),end=toDate(last,year,use1904,+start.slice(5,7));
 if((!missing(first)&&!start)||(!missing(last)&&!end))w.push('请核对起止日期');
 if(!start&&!end){
  start=toDate(row.time,year,use1904);
  if(!start){
   const parts=t.match(/^((?:\d{4}[年./-])?\d{1,2}[月./-]\d{1,2}日?)(?:至|到|[~～—–-]+)(.+)$/);
   if(parts){
    start=toDate(parts[1],year,use1904);end=toDate(parts[2],year,use1904,+start.slice(5,7));
    if(!end)w.push('结束日期无法识别');
   }
  }
 }
 const put=(f:Job['freq'],rules:string[])=>{j.freq=f;j.rules=rules};
 j.date='';j.end='';j.overrides={};
 if(/每工作日|每日|每天|工作日一次/.test(t)&&!t.includes('月'))put('daily',['daily']);
 else if(/每周|每星期|周[一二三四五六日]/.test(t)){
  const rules=[...new Set(Array.from(t.replace(/每(?:周|星期)[一二三四五六七两]次/g,'').matchAll(/(?:周|星期|、)([一二三四五六日天])/g),x=>String('一二三四五六日'.indexOf(x[1].replace('天','日'))+1)))];
  if(rules.length)put('weekly',rules);else put('unset',['unset']);
 }else if(/每季|季初|季末|季度一次/.test(t))put('quarter',[t.includes('初')?'qstart':t.includes('末')?'qend':'choose']);
 else if(/每半年|半年一次/.test(t))put('half',[t.includes('初')?'hstart':t.includes('末')?'hend':'choose']);
 else if(/每月|月初|月末|月底|月中|定稿前|首个工作日|第[三五35]个工作日/.test(t)){
  const rules:string[]=[];
  if(/月初|首个工作日|第[一1]个工作日/.test(t))rules.push('first');
  if(/月中|15日/.test(t))rules.push('mid');
  if(/月末|月底|最后一个工作日/.test(t))rules.push('last');
  if(/第[三3]个工作日/.test(t))rules.push('third');
  if(/第[五5]个工作日/.test(t))rules.push('fifth');
  if(t.includes('定稿前'))rules.push('press');
  const ds=[...new Set(Array.from(t.matchAll(/(\d{1,2})日/g),x=>+x[1]).filter(x=>x!==15))];
  if(ds.length>1)w.push('存在多个自选日期，请拆分填写');
  if(ds.length){j.day=ds[0];rules.push('other')}
  put('monthly',rules.length?rules:['float']);
 }else if(t.includes('每年')&&(start||toDate(t.replace(/^每年(?:一次)?[·，,、]?/,''),year,use1904))){j.date=start||toDate(t.replace(/^每年(?:一次)?[·，,、]?/,''),year,use1904);put('annual',['annual']);
 }else if(start||end){
  j.date=start||end;j.end=end||j.date;
  put('once',['once']);
 }else put('unset',['unset']);
 const dates=[j.date,j.end];
 if(dates.some(x=>x&&!x.startsWith(String(year)+'-')))w.push('日期不属于'+year+'年');
 if(j.freq==='unset'&&!missing(t)&&!/按需|临时|不定期|单次|一次性|收到数据当天|仅一次/.test(t)&&/\d+[月日./-]/.test(t))w.push('工作时间无法识别');
}
function fromCells(row:Record<Column,string>,year:number,use1904:boolean):Item {
 const w:string[]=[];
 if(!row.title)w.push('缺少工作事项');
 const own=names(row.owners,w);
 const j=blank(own[0]??-1,1,1,year);
 Object.assign(j,{year,title:row.title,body:row.body,owners:own,who:own[0]??-1,file:row.file,unit:row.unit.includes('期')?'期':'次',tentative:false});
 const original=JSON.stringify([row.time,row.date,row.end]);
 let meta:any=null;
 if(row.meta){
  try{const m=JSON.parse(row.meta);if(m.v===1&&m.year===year&&m.fields===original)meta=m}catch{w.push('排期明细损坏')}
 }
 if(meta){
  const saved=meta.schedule;
  if(!saved||typeof saved!=='object')w.push('排期信息无效');
  else for(const k of scheduleKeys)if(Object.hasOwn(saved,k))Object.assign(j,{[k]:saved[k]});
 }else schedule(j,row,year,use1904,w);
 if(j.freq==='unset'&&/每周|每年|每季|每月|半年/.test(row.time)&&!row.kind)row.kind='常规工作';
 const fallback:Kind=j.freq==='once'||j.freq==='unset'?'project':'routine';
 j.kind=/常规|日常|例行|周期/.test(row.kind)?'routine':/临时|紧急/.test(row.kind)?'urgent':/会议|活动/.test(row.kind)?'meeting':/专项|单次|一次性|项目/.test(row.kind)?'project':row.place||row.url||/会议/.test(row.title)?'meeting':fallback;
 if(row.kind&&!/常规|日常|例行|周期|临时|紧急|会议|活动|专项|单次|一次性|项目/.test(row.kind))w.push('工作类型无法识别');
 if(j.kind==='meeting'){
  j.place=row.place;j.url=row.url;
  j.startTime=toDate(row.startTime,year,use1904)?'':hm(row.startTime);
  j.endTime=toDate(row.endTime,year,use1904)?'':hm(row.endTime);
  if([j.startTime,j.endTime].some(s=>s&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s))||j.startTime&&j.endTime&&j.date===j.end&&j.endTime<=j.startTime)w.push('请核对会议时间');
 }

 if(row.parts){
  j.parts=row.parts.split(/\r?\n/).filter(t=>t.trim()).map(line=>{
   const seg=line.split('｜');
   if(seg.length<4)w.push('请核对子任务');
   const [name,a,b]=seg.splice(-3),ids=names(name||'',w);
   if(ids.length!==1)w.push('每项分工需指定一位负责人');
   return {id:crypto.randomUUID(),title:seg.join('｜'),who:ids[0]??-1,date:a||'',end:b||a||''};
  });
 }
 if(!w.length){try{if(!validate(j))w.push('请核对日期、负责人或内容长度')}catch{w.push('排期明细无效')}}
 return {job:withoutDocs(j),warning:w.length?[...new Set(w)].join('，'):undefined};
}

const scheduleKeys=['date','end','freq','rules','day','tentative','overrides','moves','exceptions','pendingMonth','months'] as const;
const FIRST_ROW=25,MAX_ROWS=500,MAX_BYTES=5*1024*1024;
const letter=(i:number)=>String.fromCharCode(65+i);
function colIndex(v:string){
 let n=0;for(const c of v.toUpperCase().match(/^[A-Z]+/)?.[0]||'')n=n*26+c.charCodeAt(0)-64;
 return n-1;
}

export async function readSheet(file:File,year:number):Promise<Item[]>{
 if(!/\.xlsx$/i.test(file.name)||file.size>MAX_BYTES)throw Error('请选择 5 MB 以内的 .xlsx 工作簿。');
 let pages:Record<string,Uint8Array>;
 try{
  let total=0;
  pages=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
   if(!/^xl\/(?:workbook\.xml|sharedStrings\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)$/.test(f.name))return false;
   total+=f.originalSize;
   if(total>16*1024*1024)throw Error('size');
   return true;
  }});
 }catch{throw Error('无法打开工作簿，请检查文件大小、格式或密码。')}
 if(!pages['xl/workbook.xml'])throw Error('工作簿格式不完整。');
 const wb=parse(pages['xl/workbook.xml']);
 const use1904=['1','true'].includes(all(wb,'workbookPr')[0]?.getAttribute('date1904')||'');
 const rel=pages['xl/_rels/workbook.xml.rels'];
 const targets=new Map((rel?all(parse(rel),'Relationship'):[]).map(e=>[e.getAttribute('Id'),e.getAttribute('Target')]));
 const shared=pages['xl/sharedStrings.xml']?all(parse(pages['xl/sharedStrings.xml']),'si').map(rich):[];
 const sheetNames=all(wb,'sheet');
 if(sheetNames.length>60)throw Error('工作表过多，请单独保存待导入的工作表。');
 for(const [i,tab] of sheetNames.entries()){
  if(['hidden','veryHidden'].includes(tab.getAttribute('state')||''))continue;
  const key=tab.getAttribute('r:id')||tab.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
  const target=targets.get(key)||'worksheets/sheet'+(i+1)+'.xml';
  const xml=pages[target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'')];
  if(!xml)continue;
  const doc=parse(xml);
  const out:Item[]=[];let cols=new Map<number,Column>();
  for(const [ri,row] of all(doc,'row').entries()){
   if(!cols.size&&ri>=FIRST_ROW)break;
   const cells=all(row,'c').map((c,j)=>{
    const index=c.hasAttribute('r')?colIndex(c.getAttribute('r')||''):j;
    const type=c.getAttribute('t'),v=all(c,'v')[0]?.textContent?.trim()||'';
    const text=type==='s'&&v?shared[Number(v)]||'':type==='inlineStr'?rich(c):v;
    return {index,text};
   });
   if(!cols.size){
    const h=new Map<number,Column>();
    cells.forEach(c=>{const k=label(c.text);if(k&&![...h.values()].includes(k))h.set(c.index,k)});
    if([...h.values()].includes('title')&&h.size>=2)cols=h;
    continue;
   }
   const rec=Object.fromEntries(keys.map(k=>[k,''])) as Record<Column,string>;
   for(const c of cells){const k=cols.get(c.index);if(k)rec[k]=c.text}
   if(!keys.some(k=>k!=='meta'&&rec[k]))continue;
   if(label(rec.title)==='title'&&label(rec.owners)==='owners')continue;
   if(out.length>=MAX_ROWS)throw Error('单次导入最多 500 项，请分批导入。');
   const item=fromCells(rec,year,use1904);
   if(item.warning)item.warning='第'+(row.getAttribute('r')||ri+1)+'行 '+item.warning;
   out.push(item);
  }
  if(out.length)return out;
 }
 throw Error('未找到计划内容，请检查「工作事项」「负责人」等表头。');
}

const escapeXml=(v:string)=>v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const xls='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pack='http://schemas.openxmlformats.org/package/2006/';
const styles='<styleSheet xmlns="'+xls+'"><fonts count="2"><font><sz val="11"/><color rgb="FF1B3551"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF163E72"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F6FB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">'+[0,1,2].map(i=>'<xf numFmtId="0" fontId="'+(i===1?1:0)+'" fillId="'+(i===1?2:i===2?3:0)+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1" horizontal="left" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
function toCells(j:Job,all:Job[],year:number){
 const source=origin(j,all);
 const time=timing(j,all).filter(Boolean).join(' · ');
 const date=['once','annual'].includes(j.freq)?j.date:'',end=j.freq==='once'?j.end||j.date:'';
 const resolved=source===j?j:detach(source,j);
 const schedule=Object.fromEntries(scheduleKeys.map(k=>[k,resolved[k]]));
 if((schedule.rules as string[]).includes('receipt'))Object.assign(schedule,{rules:['unset'],freq:'unset',date:'',end:''});
 const meta=JSON.stringify({v:1,year,fields:JSON.stringify([time,date,end]),schedule});
 if(meta.length>32767)throw Error('单项排期明细过多，请缩小导出范围。');
 return [j.title,j.body,time,(j.owners?.length?j.owners:[j.who]).map(i=>ownerName(i)).join('、'),kinds[kindOf(j)],date,end,j.file,j.unit,
  (j.parts||[]).map(p=>[p.title.replace(/[\r\n]/g,' '),ownerName(p.who),p.date,p.end].join('｜')).join('\n'),
  j.startTime||'',j.endTime||'',j.place||'',j.url||'',meta];
}
export function exportSheet(jobs:Job[],all:Job[],year:number,selection?:Map<string,Occ[]>):void{
 const rows=[[...titles.slice(0,-1),'是否完成','任务来源','发文日期','截止日期','剩余天数','到期提醒',titles[titles.length-1]],...jobs.map(j=>{
  const cells=toCells(j,all,year),slots=selection?.get(j.id)??occurrences(j,all);
  const count=slots.filter(o=>isDone(j,o)).length;
  const status=slots.length>1?count+' / '+slots.length+' '+j.unit:!slots.length?'':count?'已完成':'未完成';
  const values=(f:(v:Job)=>string)=>{
   const list=slots.map(o=>f(o.job));
   if(!slots.length)return f(j);
   if(new Set(list).size<=1)return list[0];
   const rows=slots.map((o,i)=>list[i]?((o.start?short(o.start):o.key.startsWith('p:')?'第'+o.key.slice(2)+'期':'待排期')+'　'+list[i]):'').filter(Boolean);
   return rows.join('\n');
  };
  const left=(v:Job)=>{const n=remainingDays(v.due);return n===undefined?'':n<0?'逾期 '+(-n)+' 天':n===0?'今天截止':n+' 天'};
  return [...cells.slice(0,-1),status,values(v=>v.source||''),values(v=>v.issued||''),values(v=>v.due||''),values(left),values(v=>v.remind==null?'':v.remind?'提前 '+v.remind+' 天':'截止当天'),cells[cells.length-1]];
 })];
 const widths=[32,60,32,24,16,18,18,28,10,56,16,16,27,38,18,25,22,22,20,23,12];
 const cols=widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"'+(i===widths.length-1?' hidden="1" collapsed="1"':i>=15?' hidden="1" outlineLevel="1"':'')+'/>').join('');
 const data=rows.map((row,r)=>{
  const lines=Math.max(...row.slice(0,-1).map((v,i)=>v.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(l.replace(/[^\x00-\x7f]/g,'xx').length/(widths[i]-4))),0)));
  const height=r===0?31:Math.max(38,Math.min(400,lines*19+12));
  return '<row r="'+(r+1)+'" ht="'+height+'" customHeight="1">'+row.map((value,i)=>'<c r="'+letter(i)+(r+1)+'" s="'+(r===0?1:r%2===0?2:0)+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(value)+'</t></is></c>').join('')+'</row>';
 }).join('');
 const book:Record<string,Uint8Array>={};
 const xml=(name:string,body:string)=>{book[name]=strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+body)};
 xml('[Content_Types].xml','<Types xmlns="'+pack+'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 xml('_rels/.rels','<Relationships xmlns="'+pack+'relationships"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 xml('xl/workbook.xml','<workbook xmlns="'+xls+'" xmlns:r="'+office+'"><sheets><sheet name="'+year+'年工作计划" sheetId="1" r:id="rId1"/></sheets></workbook>');
 xml('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+pack+'relationships"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+office+'/styles" Target="styles.xml"/></Relationships>');
 xml('xl/styles.xml',styles);
 xml('xl/worksheets/sheet1.xml','<worksheet xmlns="'+xls+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+data+'</sheetData><autoFilter ref="A1:'+letter(widths.length-2)+rows.length+'"/><pageSetup orientation="landscape" paperSize="9" fitToHeight="0" fitToWidth="1"/></worksheet>');
 const url=URL.createObjectURL(new Blob([new Uint8Array(zipSync(book,{level:5}))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 const el=document.createElement('a');
 el.download=year+'年工作计划.xlsx';el.href=url;
 document.body.appendChild(el);el.click();el.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
