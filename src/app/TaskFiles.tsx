import {useRef,useState,useEffect,type DragEvent} from 'react';
import {Download,FileText,Paperclip,Plus,X,RefreshCw} from 'lucide-react';
import {getFile,currentFile,type FileMeta,type NewFile,type LocalHandle} from './localVault';
import {officeText} from './officeText';
import {short,type Occ,type Scope} from '@/lib/plan';
import './taskFiles.css';
export const fileJob=(id:string)=>id.replace(/^local-/,'');
export type FileEdits={added:NewFile[];removed:FileMeta[]};
export const none=():FileEdits=>({added:[],removed:[]});
export const belongs=(f:FileMeta,o:Occ)=>!f.slot||o.key===f.slot||f.slot.startsWith('after:')&&o.key>=f.slot.slice(6);
const size=(n:number)=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';
const canPreview=(name:string)=>/\.(png|jpe?g|gif|webp|txt|csv|md|pdf|docx|xlsx|pptx)$/i.test(name);
type PickWindow=Window&{showOpenFilePicker?:(opts:{multiple:boolean;id:string})=>Promise<LocalHandle[]>};
type Preview={title:string;kind:'pic'|'pdf'|'text';url?:string;text?:string};
const download=(file:File)=>{
 const url=URL.createObjectURL(file.slice(0,file.size,'application/octet-stream'));
 const a=document.createElement('a');
 a.href=url;a.download=file.name;a.rel='noopener';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
};
const pickerAvailable=window.isSecureContext&&typeof (window as PickWindow).showOpenFilePicker==='function';
const unavailableHint='请用电脑端 Edge 或 Chrome 打开网页，关联本机文件。';
const errorText=(e:unknown)=>e instanceof Error&&/[一-龥]/.test(e.message)?e.message:'无法读取原文件，请重新关联。';
export function TaskFiles({team,saved,occ,scope,edits,setEdits,unavailable}:{
 team:string;saved:FileMeta[];occ?:Occ;scope:Scope;edits:FileEdits;setEdits:(x:FileEdits)=>void;unavailable:string;
}){
 const [message,warn]=useState(''),[preview,view]=useState<Preview>(),[picking,pick]=useState(false),[dragging,drag]=useState(false);
 const serial=useRef(0);
 const existing=saved.filter(m=>!edits.removed.some(f=>f.id===m.id));
 useEffect(()=>()=>{if(preview?.url)URL.revokeObjectURL(preview.url)},[preview]);
 useEffect(()=>()=>{serial.current++},[]);
 function clear(){serial.current++;view(undefined);warn('')}
 async function associate(request:()=>Promise<LocalHandle[]>,prior?:FileMeta){
  if(unavailable||picking)return;
  clear();pick(true);
  try{
   const handles=await request();
   if(!handles.length)return;
   if(handles.some(h=>h?.kind!=='file'))return warn('请选择文件，不能关联整个文件夹。');
   const once=occ&&scope!=='all',later=once&&scope==='future';
   const slot=prior?.slot??(once?(later?'after:':'')+occ.key:'');
   const label=prior?.label??(once?short(occ.start)+(later?'起':''):'');
   const names=new Set([...existing.filter(m=>m.id!==prior?.id&&m.slot===slot).map(m=>m.name),...edits.added.filter(m=>m.slot===slot).map(m=>m.file.name)]);
   const added:NewFile[]=[];
   for(const handle of handles){
    if(names.has(handle.name))return warn('已有同名附件，请使用“重新关联”更换原文件。');
    names.add(handle.name);
    added.push({handle,file:await currentFile(handle),slot,label});
   }
   setEdits({added:[...edits.added,...added],removed:prior?[...edits.removed,prior]:edits.removed});
  }catch(e){
   if(e instanceof DOMException&&e.name==='AbortError')return;
   warn(e instanceof DOMException&&e.name==='SecurityError'?unavailableHint:errorText(e));
  }finally{pick(false)}
 }
 function choose(prior?:FileMeta){
  if(!pickerAvailable){warn(unavailableHint);return}
  void associate(()=>(window as PickWindow).showOpenFilePicker!({multiple:!prior,id:'plan-local-docs'}),prior);
 }
 function drop(e:DragEvent<HTMLElement>){
  e.preventDefault();drag(false);
  if(e.currentTarget.closest('fieldset:disabled'))return;
  const items=Array.from(e.dataTransfer.items).filter(i=>i.kind==='file') as (DataTransferItem&{getAsFileSystemHandle?:()=>Promise<LocalHandle>})[];
  if(!items.length||items.some(i=>!i.getAsFileSystemHandle)){warn('请点击“关联原文件”选择文件。');return}
  void associate(()=>Promise.all(items.map(i=>i.getAsFileSystemHandle!())));
 }
 async function open(item:FileMeta|NewFile,save=false){
  clear();const ticket=serial.current;
  try{
   const file='file' in item?(item.handle?await currentFile(item.handle):item.file):await getFile(team,item);
   if(serial.current!==ticket)return;
   if(save||!canPreview(file.name))return download(file);
   const title=file.name+' · '+size(file.size);
   if(/\.(txt|csv|md)$/i.test(file.name)){
    const text=await file.slice(0,65536).text()+(file.size>65536?'\n…':'');
    if(serial.current===ticket)view({title,kind:'text',text});
   }else if(/\.(docx|xlsx|pptx)$/i.test(file.name)){
    const text=await officeText(file);
    if(serial.current===ticket)view({title:title+' · 文字预览',kind:'text',text});
   }else if(/\.pdf$/i.test(file.name)){
    const magic=await file.slice(0,5).text();
    if(ticket!==serial.current)return;
    if(magic!=='%PDF-'||navigator.pdfViewerEnabled===false)return warn('无法预览这份 PDF，请在电脑上打开原件。');
    view({title,kind:'pdf',url:URL.createObjectURL(file.slice(0,file.size,'application/pdf'))});
   }else{
    const ext=file.name.split('.').pop()!.toLowerCase();
    view({title,kind:'pic',url:URL.createObjectURL(file.slice(0,file.size,'image/'+(ext==='jpg'?'jpeg':ext)))});
   }
  }catch(e){if(serial.current===ticket)warn(errorText(e))}
 }
 function row(key:string,item:FileMeta|NewFile,remove:()=>void){
  const waiting='file' in item,file=waiting?item.file:item;
  const linked=waiting||item.linked,icon=canPreview(file.name);
  return <div className="tf-item" key={key}>
   <FileText size={18} aria-hidden/>
   <button type="button" title={file.name} aria-label={(icon?'预览':'下载')+file.name} className="tf-name" onClick={()=>void open(item)}><b>{file.name}</b>
    <small>{[item.label,linked?'本机原件':'原有副本',!linked||waiting?size(file.size):'',waiting?'待保存':''].filter(Boolean).join(' · ')}</small>
   </button>
   {!waiting&&pickerAvailable&&<button type="button" title="重新关联" aria-label={'重新关联 '+file.name} disabled={picking} onClick={()=>choose(item)}><RefreshCw size={15}/></button>}
   <button type="button" title="另存副本" aria-label={'保存副本 '+file.name} onClick={()=>void open(item,true)}><Download size={16}/></button>
   <button type="button" title={linked?'解除关联，保留电脑中的原文件':'移除浏览器里的副本'} aria-label={'移除 '+file.name} disabled={picking} onClick={()=>{clear();remove()}}><X size={17}/></button>
  </div>
 }
 return <section aria-label="本机附件" className={'taskFiles'+(dragging?' tf-drag':'')} onDrop={drop}
   onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='link';drag(true)}}}
   onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))drag(false)}}>
  <div className="tf-head"><b><Paperclip size={16}/>本机附件</b><span>{dragging?'松开即可关联':'仅本机可见'}</span>
   <button className="ed-subtle" type="button" disabled={!!unavailable||picking} title="只读关联，不上传原文件" onClick={()=>choose()}><Plus size={16}/>{picking?'正在关联…':'关联原文件'}</button>
  </div>
  {existing.filter(m=>!occ||scope==='all'||belongs(m,occ)).map(m=>row(m.id,m,()=>setEdits({...edits,removed:[...edits.removed,m]})))}
  {edits.added.map((p,i)=>row('new'+i,p,()=>setEdits({...edits,added:edits.added.filter((_,a)=>a!==i)})))}
  {preview&&<div className="tf-preview"><div className="tf-title">{preview.title}</div><button type="button" aria-label="关闭预览" onClick={clear}><X size={18}/></button>
   {preview.kind==='pic'?<img alt={preview.title} src={preview.url} onError={()=>{clear();warn('图片无法预览，请在电脑上打开原件。')}}/>:preview.kind==='pdf'?<iframe title="PDF 预览" referrerPolicy="no-referrer" src={preview.url}/>:<pre>{preview.text}</pre>}</div>}
  {!!edits.removed.length&&<button type="button" className="tf-undo" onClick={()=>{clear();setEdits(none())}}>撤销本次附件改动</button>}
  {(unavailable||message)&&<div role="alert">{unavailable||message}</div>}
 </section>
}
