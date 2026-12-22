import {createRoot} from 'react-dom/client';
import Board from '@/app/Board';
import '@/app/globals.css';
import '@/app/responsive.css';
createRoot(document.getElementById('root')!).render(<Board />);
