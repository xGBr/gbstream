import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './fonts.css';
import './index.css';
import {showAppWindow} from './utils/appWindow';

createRoot(document.getElementById('root')!).render(<App />);

// A janela nasce escondida (sem o flash branco do WebView2) e só aparece com a interface pronta
showAppWindow();
