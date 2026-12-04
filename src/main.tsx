import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installGlobalErrorHooks } from './utils/errorLogger';

installGlobalErrorHooks();

createRoot(document.getElementById('root')!).render(<App />);
