import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import type { Categoria, ComboSugerido, Producto } from '../../types/delivery';

const COMBO_TRIGGER = 'Mila,Muzza';
const COMBO_NAME = 'Combo sugerido Mila/Muzza';

const formatErrorDetails = (error: unknown) => {
  const fields = typeof error === 'object' && error !== null
    ? error as { message?: unknown; code?: unknown; details?: unknown }
    : {};
  const message = fields.message ?? (error instanceof Error ? error.message : String(error));
  return [
    `message: ${String(message)}`,
    `code: ${String(fields.code ?? 'no informado')}`,
    `details: ${String(fields.details ?? 'no informado')}`,
  ].join('\n');
};

const todayDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

type ComboDraft = {
  id: number | null;
  activa: boolean;
  fecha_inicio: string;
  fecha_fin: string;
  producto_uno_id: string;
  producto_dos_id: string;
};

const emptyDraft = (): ComboDraft => ({
  id: null,
  activa: true,
  fecha_inicio: todayDate(),
  fecha_fin: todayDate(),
  producto_uno_id: '',
  producto_dos_id: '',
});

export default function CartComboManager({ products, categories }: { products: Producto[]; categories: Categoria[] }) {
  const [draft, setDraft] = useState<ComboDraft>(emptyDraft);
  const [savedDraft, setSavedDraft] = useState<ComboDraft>(emptyDraft());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const categorizedProductIds = new Set(
    categories.flatMap((category) => products
      .filter((product) => product.categoria_id === category.id)
      .map((product) => product.id))
  );
  const uncategorizedProducts = products.filter((product) => !categorizedProductIds.has(product.id));

  const loadConfig = async () => {
    setLoading(true);
    setOperationError(null);
    try {
      const { data: combo, error: comboError } = await supabase
        .from('combos_sugeridos')
        .select('*')
        .eq('producto_disparador', COMBO_TRIGGER)
        .order('fecha_creacion', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (comboError) throw comboError;
      if (!combo) {
        const empty = emptyDraft();
        setDraft(empty);
        setSavedDraft(empty);
        setLoadError(false);
        return;
      }

      const { data: productsRows, error: productsError } = await supabase
        .from('combos_sugeridos_productos')
        .select('producto_id,cantidad')
        .eq('combo_id', combo.id)
        .order('id', { ascending: true });
      if (productsError) throw productsError;

      const selectedProducts = (productsRows || []) as Array<{ producto_id: string; cantidad: number }>;
      const nextDraft = {
        id: Number(combo.id),
        activa: Boolean(combo.activa),
        fecha_inicio: String(combo.fecha_inicio),
        fecha_fin: String(combo.fecha_fin),
        producto_uno_id: selectedProducts[0]?.producto_id || '',
        producto_dos_id: selectedProducts[1]?.producto_id || '',
      };
      setDraft(nextDraft);
      setSavedDraft(nextDraft);
      setLoadError(false);
    } catch (error) {
      console.error('Error cargando el combo sugerido del carrito:', error);
      setLoadError(true);
      const errorDetails = formatErrorDetails(error);
      setOperationError(errorDetails);
      toast.error(errorDetails);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, [products]);

  const saveConfig = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;
    if (draft.fecha_fin < draft.fecha_inicio) {
      toast.error('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (!draft.producto_uno_id || !draft.producto_dos_id) {
      toast.error('Elegí los dos productos del combo.');
      return;
    }
    if (draft.producto_uno_id === draft.producto_dos_id) {
      toast.error('Elegí dos productos distintos para el combo.');
      return;
    }

    const selectedProductOne = products.find((product) => product.id === draft.producto_uno_id);
    const selectedProductTwo = products.find((product) => product.id === draft.producto_dos_id);
    if (!selectedProductOne || !selectedProductTwo) {
      toast.error('Elegí dos productos existentes.');
      return;
    }
    const selectedProducts = [selectedProductOne, selectedProductTwo]
      .filter((product): product is Producto => Boolean(product));
    savingRef.current = true;
    setSaving(true);
    setOperationError(null);
    try {
      const values = {
        nombre: COMBO_NAME,
        descripcion: 'Productos recomendados',
        precio: selectedProducts.reduce((sum, product) => sum + Number(product.precio), 0),
        producto_disparador: COMBO_TRIGGER,
        fecha_inicio: draft.fecha_inicio,
        fecha_fin: draft.fecha_fin,
        activa: draft.activa,
      };

      const { data: comboRow, error: comboSaveError } = await supabase
        .from('combos_sugeridos')
        .upsert({ ...values, ...(draft.id ? { id: draft.id } : {}) }, { onConflict: 'id' })
        .select('id')
        .single();
      if (comboSaveError) throw comboSaveError;
      const comboId = Number(comboRow.id);

      const { data: existingRows, error: existingRowsError } = await supabase
        .from('combos_sugeridos_productos')
        .select('id,producto_id')
        .eq('combo_id', comboId);
      if (existingRowsError) throw existingRowsError;

      const linkedRows = (existingRows || []) as Array<{ id: number; producto_id: string }>;
      const rowsToSave = selectedProducts.map((product) => {
        const existingRow = linkedRows.find((row) => row.producto_id === product.id);
        return {
          ...(existingRow ? { id: existingRow.id } : {}),
          combo_id: comboId,
          producto_id: product.id,
          cantidad: 1,
        };
      });
      const { error: productsSaveError } = await supabase
        .from('combos_sugeridos_productos')
        .upsert(rowsToSave, { onConflict: 'id' });
      if (productsSaveError) throw productsSaveError;

      const retainedIds = new Set(rowsToSave.flatMap((row) => row.id ? [row.id] : []));
      const staleRows = linkedRows.filter((row) => !retainedIds.has(row.id));
      for (const row of staleRows) {
        const { error } = await supabase.from('combos_sugeridos_productos').delete().eq('id', row.id);
        if (error) throw error;
      }

      const { error: duplicateDeleteError } = await supabase
        .from('combos_sugeridos')
        .delete()
        .eq('producto_disparador', COMBO_TRIGGER)
        .neq('id', comboId);
      if (duplicateDeleteError) throw duplicateDeleteError;

      toast.success('Combo sugerido guardado.');
      await loadConfig();
    } catch (error) {
      console.error('Error guardando el combo sugerido del carrito:', error);
      const errorDetails = formatErrorDetails(error);
      setOperationError(errorDetails);
      toast.error(errorDetails);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-lg font-bold text-white">COMBO SUGERIDO</h3>
        <p className="mt-1 text-sm text-slate-400">Es independiente de las Promos Fijas. Se sugiere solo al agregar una Mila o una Muzza.</p>
      </div>
      {operationError ? (
        <pre role="alert" className="whitespace-pre-wrap break-words rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">{operationError}</pre>
      ) : null}
      {loading ? <p className="text-sm text-slate-400">Cargando configuración...</p> : loadError ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
          <button type="button" onClick={() => void loadConfig()} className="min-h-10 rounded-full border border-rose-300/30 px-4 text-sm font-semibold text-rose-100">Reintentar</button>
        </div>
      ) : (
        <form onSubmit={(event) => void saveConfig(event)} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-white">Estado del combo sugerido</p>
              <p className="mt-1 text-xs text-slate-400">No modifica ni depende de las Promos Fijas.</p>
            </div>
            <button type="button" onClick={() => setDraft((current) => ({ ...current, activa: !current.activa }))} aria-pressed={draft.activa} className={`min-h-11 rounded-full px-5 text-sm font-extrabold transition ${draft.activa ? 'bg-emerald-400 text-emerald-950' : 'bg-slate-700 text-slate-200'}`}>
              {draft.activa ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Fecha de Inicio</span>
              <input required type="date" value={draft.fecha_inicio} onChange={(event) => setDraft((current) => ({ ...current, fecha_inicio: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Fecha de Fin</span>
              <input required type="date" value={draft.fecha_fin} onChange={(event) => setDraft((current) => ({ ...current, fecha_fin: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Producto recomendado 1</span>
              <select required value={draft.producto_uno_id} onChange={(event) => setDraft((current) => ({ ...current, producto_uno_id: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400">
                <option value="">Seleccionar producto existente</option>
                {categories.map((category) => {
                  const categoryProducts = products.filter((product) => product.categoria_id === category.id);
                  return categoryProducts.length ? (
                    <optgroup key={category.id} label={category.nombre}>
                      {categoryProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
                    </optgroup>
                  ) : null;
                })}
                {uncategorizedProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Producto recomendado 2</span>
              <select required value={draft.producto_dos_id} onChange={(event) => setDraft((current) => ({ ...current, producto_dos_id: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400">
                <option value="">Seleccionar producto existente</option>
                {categories.map((category) => {
                  const categoryProducts = products.filter((product) => product.categoria_id === category.id);
                  return categoryProducts.length ? (
                    <optgroup key={category.id} label={category.nombre}>
                      {categoryProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
                    </optgroup>
                  ) : null;
                })}
                {uncategorizedProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
              </select>
            </label>
          </div>

          <p className="text-sm text-slate-300">Los productos elegidos se recomendarán en el carrito al agregar una Mila o una Muzza.</p>
          <div className="flex gap-3 border-t border-slate-700 pt-4">
            <button type="button" onClick={() => setDraft(savedDraft)} disabled={saving || loading} className="min-h-12 flex-1 rounded-xl border border-slate-600 px-4 text-sm font-bold text-slate-200 disabled:opacity-60">
              Cancelar
            </button>
            <button type="submit" disabled={saving || !products.length} className="inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 disabled:cursor-wait disabled:opacity-60">
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
