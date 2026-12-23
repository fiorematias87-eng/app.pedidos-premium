import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import type { ComboSugeridoConfig, Producto } from '../../types/delivery';

const todayDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const emptyConfig = (): ComboSugeridoConfig => ({
  id: 'cart',
  activa: false,
  fecha_inicio: todayDate(),
  fecha_fin: todayDate(),
  coca_producto_id: null,
  postre_producto_id: null,
});

export default function CartComboManager({ products }: { products: Producto[] }) {
  const [config, setConfig] = useState<ComboSugeridoConfig>(emptyConfig);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const cocaProducts = useMemo(
    () => products.filter((product) => product.disponible && product.nombre.toLocaleLowerCase().includes('coca')),
    [products]
  );
  const dessertProducts = useMemo(
    () => products.filter((product) => product.disponible && /postre|flan|helado|bud[ií]n|torta|brownie|mousse|chocotorta|tiramis[uú]/i.test(product.nombre)),
    [products]
  );

  const loadConfig = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('combo_sugerido_config')
        .select('*')
        .eq('id', 'cart')
        .maybeSingle();
      if (error) throw error;
      if (data) setConfig(data as ComboSugeridoConfig);
      setLoadError(false);
    } catch (error) {
      console.error('Error cargando el combo sugerido del carrito:', error);
      setLoadError(true);
      toast.error('No se pudo cargar el combo sugerido. Verificá la migración correspondiente.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const saveConfig = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (config.fecha_fin < config.fecha_inicio) {
      toast.error('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (config.activa && (!config.coca_producto_id || !config.postre_producto_id)) {
      toast.error('Elegí una Coca y un postre existentes antes de activar el combo.');
      return;
    }

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('combo_sugerido_config')
        .upsert({
          ...config,
          id: 'cart',
          updated_at: new Date().toISOString(),
        }, { onConflict: 'id' })
        .select('*')
        .single();
      if (error) throw error;
      setConfig(data as ComboSugeridoConfig);
      toast.success('Combo sugerido del carrito guardado.');
    } catch (error) {
      console.error('Error guardando el combo sugerido del carrito:', error);
      toast.error('No se pudo guardar el combo sugerido.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-lg font-bold text-white">Combo Sugerido en Carrito</h3>
        <p className="mt-1 text-sm text-slate-400">Es independiente de las Promos Fijas. Se sugiere solo al agregar una Mila o una Muzza.</p>
      </div>
      {loading ? <p className="text-sm text-slate-400">Cargando configuración...</p> : loadError ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
          <p className="text-sm text-rose-200">No se pudo cargar la configuración del combo sugerido.</p>
          <button type="button" onClick={() => void loadConfig()} className="min-h-10 rounded-full border border-rose-300/30 px-4 text-sm font-semibold text-rose-100">Reintentar</button>
        </div>
      ) : (
        <form onSubmit={(event) => void saveConfig(event)} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-white">Estado del combo sugerido</p>
              <p className="mt-1 text-xs text-slate-400">No modifica ni depende de las Promos Fijas.</p>
            </div>
            <button
              type="button"
              onClick={() => setConfig((current) => ({ ...current, activa: !current.activa }))}
              aria-pressed={config.activa}
              className={`min-h-11 rounded-full px-5 text-sm font-extrabold transition ${config.activa ? 'bg-emerald-400 text-emerald-950' : 'bg-slate-700 text-slate-200'}`}
            >
              {config.activa ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Fecha de Inicio</span>
              <input required type="date" value={config.fecha_inicio} onChange={(event) => setConfig((current) => ({ ...current, fecha_inicio: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Fecha de Fin</span>
              <input required type="date" value={config.fecha_fin} onChange={(event) => setConfig((current) => ({ ...current, fecha_fin: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Producto Coca</span>
              <select required={config.activa} value={config.coca_producto_id || ''} onChange={(event) => setConfig((current) => ({ ...current, coca_producto_id: event.target.value || null }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400">
                <option value="">Seleccionar producto existente</option>
                {cocaProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Producto Postre</span>
              <select required={config.activa} value={config.postre_producto_id || ''} onChange={(event) => setConfig((current) => ({ ...current, postre_producto_id: event.target.value || null }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400">
                <option value="">Seleccionar producto existente</option>
                {dessertProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
              </select>
            </label>
          </div>

          <p className="text-sm text-slate-300">La app mostrará: <strong className="text-amber-300">¿Completás tu combo? Agregá 1 Coca + 1 Postre</strong>. No se sugieren papas fritas.</p>
          <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 disabled:cursor-wait disabled:opacity-60">
            {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar combo sugerido'}
          </button>
        </form>
      )}
    </section>
  );
}
