import {inflateSync} from 'fflate';

// Read the ZIP index and only the selected XML parts. Embedded media and
// relationships outside the package are never opened, even for large files.
const maxPart=2*1024*1024,limit=12000;
const decoder=new TextDecoder('utf-8',{fatal:true});
function stop():never{throw Error('这份文件暂不能预览，请另存副本后打开。')}
const nodes=(root:Element|Document,name:string,n=500)=>Array.from(root.getElementsByTagNameNS('*',name)).slice(0,n);
const words=(root:Element)=>nodes(root,'t',250).filter(t=>t.parentElement?.localName!=='rPh').map(t=>t.textContent||'').join('').trim();
async function parts(file:File){
 const slice=async(start:number,len:number)=>{
  if(start<0||len<0||start+len>file.size||len>maxPart)stop();
  return new DataView(await file.slice(start,start+len).arrayBuffer());
 };
 const end=Math.min(65557,file.size),tail=await slice(file.size-end,end);
 let e=end-22;
 while(e>=0&&(tail.getUint32(e,true)!==0x06054b50||e+22+tail.getUint16(e+20,true)!==end))e--;
 if(e<0||tail.getUint32(e+4,true)!==0||tail.getUint16(e+10,true)>8000)stop();
 const dir=await slice(tail.getUint32(e+16,true),tail.getUint32(e+12,true));
 const index=new Map<string,number>();
 for(let i=0;i<dir.byteLength;){
  if(dir.getUint32(i,true)!==0x02014b50||index.size>=8000)stop();
  const len=dir.getUint16(i+28,true);
  const name=decoder.decode(new Uint8Array(dir.buffer,i+46,len));
  if(!name||index.has(name))stop();
  index.set(name,i);
  i+=46+len+dir.getUint16(i+30,true)+dir.getUint16(i+32,true);
 }
 let total=0;
 async function read(name:string){
  const i=index.get(name);
  if(i===undefined||dir.getUint16(i+8,true)&1)stop();
  const method=dir.getUint16(i+10,true),packed=dir.getUint32(i+20,true),length=dir.getUint32(i+24,true);
  if(!packed||!length||length>maxPart||(total+=length)>3*maxPart||length>packed*250)stop();
  const at=dir.getUint32(i+42,true),head=await slice(at,30);
  if(head.getUint32(0,true)!==0x04034b50||head.getUint16(8,true)!==method)stop();
  const input=new Uint8Array((await slice(at+30+head.getUint16(26,true)+head.getUint16(28,true),packed)).buffer);
  const bytes=method===8?inflateSync(input,new Uint8Array(length+1)):method===0?input:stop();
  if(bytes.length!==length)stop();
  const text=decoder.decode(bytes);
  if(/<!\s*(DOCTYPE|ENTITY)|<\?xml-stylesheet|\u0000/i.test(text)||(text.match(/</g)?.length??0)>75000)stop();
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.doctype||nodes(doc,'parsererror',1).length)stop();
  return doc;
 }
 return {read,has:(name:string)=>index.has(name)};
}

async function excerpt(file:File){
 const {read,has}=await parts(file);
 const paragraphs=(xml:Document)=>nodes(xml,'p',160).map(words).filter(Boolean).join('\n');
 if(/\.docx$/i.test(file.name))return paragraphs(await read('word/document.xml'));
 const slides=/\.pptx$/i.test(file.name);
 if(!slides&&!/\.xlsx$/i.test(file.name))stop();
 const base=slides?'ppt':'xl',book=slides?'presentation.xml':'workbook.xml';
 const main=await read(base+'/'+book);
 const rels=nodes(await read(base+'/_rels/'+book+'.rels'),'Relationship',8000);
 const list=nodes(main,slides?'sldId':'sheet',slides?6:1);
 const output:string[]=[];
 for(const entry of list){
  const id=Array.from(entry.attributes).find(a=>a.localName==='id'&&a.namespaceURI?.endsWith('/relationships'))?.value;
  const rel=rels.find(r=>r.getAttribute('Id')===id);
  if(!id||!rel||rel.getAttribute('TargetMode')==='External')stop();
  const target=(rel.getAttribute('Target')||'').replace(new RegExp('^/'+base+'/'),'');
  if(!(slides?/^slides\/slide\d+\.xml$/:/^worksheets\/sheet\d+\.xml$/).test(target))stop();
  const xml=await read(base+'/'+target);
  if(slides){
   const content=paragraphs(xml);
   if(content)output.push('第 '+(list.indexOf(entry)+1)+' 页\n'+content);
   continue;
  }
  const shared=has('xl/sharedStrings.xml')?nodes(await read('xl/sharedStrings.xml'),'si',20000):[];
  const rows=nodes(xml,'row',25).map(row=>{
   const cells:string[]=[];
   for(const cell of nodes(row,'c',18)){
    const key=cell.getAttribute('r')?.match(/^([A-R])\d+$/)?.[1];
    const pos=key?key.charCodeAt(0)-65:cells.length;
    const value=nodes(cell,'v',1)[0]?.textContent||'';
    const type=cell.getAttribute('t');
    cells[pos]=(type==='inlineStr'?words(cell):type==='s'&&/^\d+$/.test(value)?words(shared[+value]??stop()):value).slice(0,240);
   }
   return cells.join('  |  ').trim();
  }).filter(Boolean);
  if(rows.length)output.push([entry.getAttribute('name'),...rows].join('\n'));
 }
 return output.join('\n\n');
}

export async function officeText(file:File):Promise<string>{
 try{
  const text=(await excerpt(file)).trim();
  if(!text)stop();
  return '文字摘录\n\n'+text.slice(0,limit)+(text.length>limit?'…':'');
 }catch{return stop()}
}
