import {useRef,useState} from 'react';
import {Download,FileText,Paperclip,Plus,X,Eye} from 'lucide-react';
import {getFile,type FileMeta,type NewFile} from './localVault';
import {short,type Occ,type Scope} from '@/lib/plan';
import './taskFiles.css';
export const fileJob=(id:string)=>id.replace(/^local-/,'');
export type FileEdits={added:NewFile[];removed:FileMeta[]};
export const none=():FileEdits=>({added:[],removed:[]});
export const belongs=(f:FileMeta,o:Occ)=>!f.slot||o.key===f.slot||f.slot.startsWith('after:')&&o.key>=f.slot.slice(6);
const size=(n:number)=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const canPreview=(name:string)=>/\.(png|jpe?g|gif|webp|txt|csv)$/i.test(name);
const download=(file:File)=>{
 const url=URL.createObjectURL(new Blob([file],{type:'application/octet-stream'}));
 const a=document.createElement('a');
 a.href=url;a.download=file.name;a.rel='noopener';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
};
export function TaskFiles({team,saved,occ,scope,edits,setEdits,unavailable}:{
 team:string;saved:FileMeta[];occ?:Occ;scope:Scope;edits:FileEdits;setEdits:(x:FileEdits)=>void;unavailable:string;
}){
 const picker=useRef<HTMLInputElement>(null);
 const [message,warn]=useState(''),[preview,view]=useState<{name:string;pic?:string;text?:string}>();
 const existing=saved.filter(m=>!edits.removed.some(f=>m.id===f.id));
 const count=existing.length+edits.added.length;
 function add(files:File[]){
  if(!files.length)return;
  if(files.length+count>10)return warn('每项工作最多保存 10 个附件。');
  if(files.some(f=>!f.size||f.size>20*1024*1024))return warn('请选用非空文件，每个不超过 20 MB。');
  const once=occ&&scope!=='all',later=once&&scope==='future';
  const slot=once?(later?'after:':'')+occ.key:'';
  const label=once?short(occ.start)+(later?'起':''):'';
  const names=new Set([...existing.filter(m=>m.slot===slot).map(m=>m.name),...edits.added.filter(m=>m.slot===slot).map(m=>m.file.name)]);
  for(const f of files){if(names.has(f.name))return warn('已有同名附件。替换时请先移除旧文件。');names.add(f.name)}
  warn('');setEdits({...edits,added:[...edits.added,...files.map(file=>({file,slot,label}))]});
 }
 async function open(item:FileMeta|File,save=false){
  try{
   warn('');
   const file=item instanceof File?item:await getFile(team,item);
   if(save||!canPreview(file.name))return download(file);
   if(/\.(txt|csv)$/i.test(file.name)){
    view({name:file.name,text:await file.slice(0,65536).text()+(file.size>65536?'\n…':'')});
   }else{
    const r=new FileReader();
    const ext=file.name.split('.').pop()!.toLowerCase();
    r.onload=()=>view({name:file.name,pic:String(r.result)});
    r.onerror=()=>warn('无法预览，请下载后打开。');
    r.readAsDataURL(new Blob([file],{type:'image/'+(ext==='jpg'?'jpeg':ext)}));
   }
  }catch(e){warn(e instanceof Error?e.message:'请重新打开本机附件。')}
 }
 function row(key:string,file:File|FileMeta,label:string,pending:boolean,drop:()=>void){
  const icon=canPreview(file.name);
  return <div className="tf-item" key={key}>
   <FileText size={18} aria-hidden/>
   <button type="button" title={file.name} aria-label={(icon?'预览':'下载')+file.name} className="tf-name" onClick={()=>void open(file)}><b>{file.name}</b>
    <small>{[label,size(file.size),pending?'待保存':''].filter(Boolean).join(' · ')}</small>
   </button>
   {icon&&<button type="button" title="预览" aria-label={'查看'+file.name} onClick={()=>void open(file)}><Eye size={16}/></button>}
   <button type="button" title="下载" aria-label={'保存副本 '+file.name} onClick={()=>void open(file,true)}><Download size={16}/></button>
   <button type="button" title="移除" aria-label={'移除 '+file.name} onClick={()=>{view(undefined);warn('');drop()}}><X size={17}/></button>
  </div>
 }
 return <section aria-label="本机附件" className="taskFiles">
  <div className="tf-head"><b><Paperclip size={16}/>本机附件</b><span>仅此浏览器可见</span>
   <input ref={picker} type="file" hidden multiple aria-label="选择本机附件" onChange={e=>{add(Array.from(e.currentTarget.files||[]));e.currentTarget.value=''}}/>
   <button className="ed-subtle" type="button" disabled={!!unavailable||count>=10} title="每项最多 10 个文件，单个不超过 20 MB" onClick={()=>picker.current?.click()}><Plus size={16}/>添加文件</button>
  </div>
  {existing.filter(m=>!occ||scope==='all'||belongs(m,occ)).map(m=>row(m.id,m,m.label,false,()=>setEdits({...edits,removed:[...edits.removed,m]})))}
  {edits.added.map((p,i)=>row('new'+i,p.file,p.label,true,()=>setEdits({...edits,added:edits.added.filter((_,a)=>a!==i)})))}
  {preview&&<div className="tf-preview"><button type="button" aria-label="关闭预览" onClick={()=>view(undefined)}><X size={18}/></button>
   {preview.pic?<img alt={preview.name} src={preview.pic}/>:<pre>{preview.text}</pre>}</div>}
  {!!edits.removed.length&&<button type="button" className="tf-undo" onClick={()=>{warn('');setEdits({...edits,removed:[]})}}>撤销移除（{edits.removed.length}）</button>}
  {(unavailable||message)&&<div role="alert">{unavailable||message}</div>}
 </section>
}
