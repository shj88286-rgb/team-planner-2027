import {createRoot} from 'react-dom/client';
import Board from '@/app/Board';
import '@/app/globals.css';
import '@/app/responsive.css';
import '@/app/workspace.css';
import '@/app/progress.css';
import {readDevice} from '@/app/trusted';
const root=createRoot(document.getElementById('root')!);
async function start(){
 const saved=await Promise.race([readDevice(),new Promise<string>(resolve=>setTimeout(()=>resolve(''),1500))]);
 root.render(<Board saved={saved} />);
}
void start();
