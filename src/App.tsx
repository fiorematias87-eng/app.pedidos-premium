import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Check } from 'lucide-react';
import AppRoutes from './routes';

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="top-center"
        offset={16}
        duration={1500}
        richColors={false}
        icons={{ success: <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" /> }}
        toastOptions={{
          duration: 1500,
          unstyled: true,
          closeButtonAriaLabel: 'Cerrar aviso',
          classNames: {
            toast: 'app-toast',
            title: 'app-toast-title',
            icon: 'app-toast-icon',
            closeButton: 'app-toast-close',
          },
          style: {
            width: 'min(280px, calc(100vw - 24px))',
            maxWidth: '280px',
            minHeight: '36px',
            backgroundColor: '#0f172a',
            color: '#ffffff',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            borderRadius: '9999px',
            boxShadow: '0 12px 32px rgba(2, 6, 23, 0.3)',
            padding: '6px 10px',
          },
        }}
      />
      <AppRoutes />
    </BrowserRouter>
  );
}
