import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/service-worker.js').catch((error) => {
    console.error('No se pudo registrar el Service Worker de pedidos:', error);
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
