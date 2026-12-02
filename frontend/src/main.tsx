import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { ReportViewer } from './components/ReportViewer';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.location.pathname.startsWith('/report/') ? <ReportViewer /> : <App />}
  </StrictMode>
);
