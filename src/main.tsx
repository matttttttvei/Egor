import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

(window as unknown as { __ARCHIVE_VITE_BOOTED__?: boolean }).__ARCHIVE_VITE_BOOTED__ = true;

const rootEl = document.getElementById('root')!;
rootEl.removeAttribute('data-standalone');

createRoot(rootEl).render(<App />);
