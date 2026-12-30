import {createRoot} from 'react-dom/client';
import { installEmbeddedLocalServer } from './services/embeddedLocalServer.js';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import './index.css';

installEmbeddedLocalServer();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="Pineapple Plus Application Encountered an Issue">
    <App />
  </ErrorBoundary>
);
