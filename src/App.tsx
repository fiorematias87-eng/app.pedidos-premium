import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Check } from 'lucide-react';
import AppRoutes from './routes';

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="bottom-center"
        offset={24}
        mobileOffset={{ bottom: 104 }}
        duration={2500}
        closeButton
        richColors={false}
        icons={{ success: <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" /> }}
        toastOptions={{
          duration: 2500,
          unstyled: true,
          closeButtonAriaLabel: 'Cerrar aviso',
          classNames: {
            toast: 'app-toast',
            title: 'app-toast-title',
            icon: 'app-toast-icon',
            closeButton: 'app-toast-close',
          },
          style: {
            width: 'min(320px, calc(100vw - 24px))',
            maxWidth: '320px',
            minHeight: '44px',
            backgroundColor: '#0f172a',
            color: '#ffffff',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            borderRadius: '9999px',
            boxShadow: '0 12px 32px rgba(2, 6, 23, 0.3)',
            padding: '8px 10px',
          },
        }}
      />
      <AppRoutes />
    </BrowserRouter>
  );
}
