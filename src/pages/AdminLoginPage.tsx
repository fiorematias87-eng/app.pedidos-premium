import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('fiorematias60@gmail.com');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!email.trim() || !password.trim()) {
      toast.error('Ingresá tu correo electrónico y contraseña.');
      return;
    }

    setLoading(true);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        throw signInError;
      }

      if (!data.session) {
        throw new Error('No se pudo crear la sesión de administrador.');
      }

      navigate('/admin', { replace: true });
    } catch (loginError: unknown) {
      const message = loginError instanceof Error ? loginError.message : 'Credenciales inválidas.';
      toast.error(message.includes('Invalid login credentials') || message.includes('invalid login credentials')
        ? 'Correo o contraseña incorrectos. Verificá tus datos e intentá nuevamente.'
        : 'No se pudo iniciar sesión. Intentá nuevamente.');
      console.error('Error en login administrativo:', loginError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <div className="w-full max-w-md overflow-hidden rounded-[28px] border border-slate-800 bg-slate-900/90 shadow-[0_30px_80px_rgba(15,23,42,0.75)] backdrop-blur">
        <div className="border-b border-slate-800 bg-slate-950/70 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-[#d4af37]/15 p-3 text-[#d4af37]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#d4af37]">Admin</p>
              <h1 className="text-xl font-semibold text-white">Acceso administrativo</h1>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-6">
          <label className="block">
            <span className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-300">
              <Mail className="h-4 w-4 text-[#d4af37]" />
              Correo electrónico
            </span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none transition focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
              placeholder="tu@email.com"
              autoComplete="email"
            />
          </label>

          <label className="block">
            <span className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-300">
              <LockKeyhole className="h-4 w-4 text-[#d4af37]" />
              Contraseña
            </span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none transition focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-2xl bg-[#d4af37] px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-[#e2c76f] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? 'Validando credenciales...' : 'Entrar al panel'}
          </button>
        </form>
      </div>
    </div>
  );
}
