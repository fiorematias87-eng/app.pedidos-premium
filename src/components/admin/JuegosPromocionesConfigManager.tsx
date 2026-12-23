import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import type { JuegosPromocionesConfig } from '../../types/delivery';

const defaultConfig = {
  seccion_nombre: 'Juegos y Promociones',
  pestana_puntos_activa: true,
  pestana_promos_activa: true,
  pestana_invitados_activa: true,
};

export default function JuegosPromocionesConfigManager() {
  const [config, setConfig] = useState<JuegosPromocionesConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('juegos_promociones_config')
        .select('*')
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setConfig(data ? data as JuegosPromocionesConfig : { id: 0, ...defaultConfig });
      setLoadError(false);
    } catch (error) {
      console.error('Error cargando la configuración de Juegos y Promociones:', error);
      setLoadError(true);
      toast.error('No se pudo cargar la configuración de Juegos y Promociones.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const saveConfig = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const values = {
        seccion_nombre: config.seccion_nombre.trim() || defaultConfig.seccion_nombre,
        pestana_puntos_activa: config.pestana_puntos_activa,
        pestana_promos_activa: config.pestana_promos_activa,
        pestana_invitados_activa: config.pestana_invitados_activa,
        fecha_actualizacion: new Date().toISOString(),
      };
      const { data, error } = config.id
        ? await supabase.from('juegos_promociones_config').update(values).eq('id', config.id).select('*').single()
        : await supabase.from('juegos_promociones_config').insert(values).select('*').single();
      if (error) throw error;
      setConfig(data as JuegosPromocionesConfig);
      toast.success('Configuración de pestañas guardada.');
    } catch (error) {
      console.error('Error guardando la configuración de Juegos y Promociones:', error);
      toast.error('No se pudo guardar la configuración de pestañas.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4 border-t border-slate-700 pt-6">
      <div>
        <h3 className="text-lg font-bold text-white">Sección de la app cliente</h3>
        <p className="mt-1 text-sm text-slate-400">Configurá el nombre y las pestañas visibles usando juegos_promociones_config.</p>
      </div>
      {loading ? <p className="text-sm text-slate-400">Cargando configuración...</p> : loadError ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
          <p className="text-sm text-rose-200">No se pudo cargar la configuración desde Supabase.</p>
          <button type="button" onClick={() => void loadConfig()} className="min-h-10 rounded-full border border-rose-300/30 px-4 text-sm font-semibold text-rose-100">Reintentar</button>
        </div>
      ) : config ? (
        <div className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Nombre de la sección</span>
            <input value={config.seccion_nombre} onChange={(event) => setConfig({ ...config, seccion_nombre: event.target.value })} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
          </label>
          <div className="grid gap-2 sm:grid-cols-3">
            {([
              ['pestana_puntos_activa', 'Mis Puntos'],
              ['pestana_promos_activa', 'Promos y Combos'],
              ['pestana_invitados_activa', 'Invitá a un amigo'],
            ] as const).map(([field, label]) => (
              <button key={field} type="button" aria-pressed={config[field]} onClick={() => setConfig({ ...config, [field]: !config[field] })} className={`min-h-11 rounded-xl px-3 text-sm font-semibold transition ${config[field] ? 'bg-emerald-500 text-emerald-950' : 'bg-slate-700 text-slate-300'}`}>
                {label}: {config[field] ? 'ON' : 'OFF'}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => void saveConfig()} disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 disabled:cursor-wait disabled:opacity-60">
            {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar pestañas'}
          </button>
        </div>
      ) : null}
    </section>
  );
}
