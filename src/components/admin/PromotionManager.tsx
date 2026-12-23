import { useEffect, useMemo, useState } from 'react';
import { Loader2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import type { Promocion, PromocionProducto, Producto } from '../../types/delivery';

type PromotionDraft = Omit<Promocion, 'id' | 'precio' | 'productos'> & {
  id?: number;
  precio: string;
  productos: Array<{ producto_id: string; cantidad: string }>;
};

const todayDate = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const emptyDraft = (): PromotionDraft => ({
  nombre: '',
  descripcion: '',
  precio: '0',
  fecha_inicio: todayDate(),
  fecha_fin: todayDate(),
  activa: false,
  productos: [],
});

export default function PromotionManager({ products }: { products: Producto[] }) {
  const [promotions, setPromotions] = useState<Promocion[]>([]);
  const [draft, setDraft] = useState<PromotionDraft | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadPromotions = async () => {
    setLoading(true);
    try {
      const [{ data: promotionRows, error: promotionError }, { data: productRows, error: productError }] = await Promise.all([
        supabase.from('promos_fijas').select('*').order('fecha_creacion', { ascending: false }),
        supabase.from('promos_fijas_productos').select('promo_id,producto_id,cantidad'),
      ]);
      if (promotionError) throw promotionError;
      if (productError) throw productError;

      const rows = (productRows || []) as Array<PromocionProducto & { promo_id: number }>;
      setPromotions(((promotionRows || []) as Promocion[]).map((promotion) => ({
        ...promotion,
        productos: rows.filter((row) => row.promo_id === promotion.id),
      })));
    } catch (error) {
      console.error('Error cargando promociones:', error);
      toast.error('No se pudieron cargar las promociones. Verificá la migración de promociones.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPromotions();
  }, []);

  const filteredProducts = useMemo(() => {
    const normalized = productSearch.trim().toLocaleLowerCase();
    return products
      .filter((product) => product.disponible || draft?.productos?.some((item) => item.producto_id === product.id))
      .filter((product) => !normalized || product.nombre.toLocaleLowerCase().includes(normalized));
  }, [products, productSearch, draft?.productos]);

  const toggleProduct = (product: Producto) => {
    setDraft((current) => {
      if (!current) return current;
      const selected = current.productos;
      const exists = selected.some((item) => item.producto_id === product.id);
      return {
        ...current,
        productos: exists
          ? selected.filter((item) => item.producto_id !== product.id)
          : [...selected, { producto_id: product.id, cantidad: '1' }],
      };
    });
  };

  const savePromotion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    if (!draft.nombre.trim()) {
      toast.error('Ingresá el nombre de la promoción.');
      return;
    }
    if (draft.fecha_fin < draft.fecha_inicio) {
      toast.error('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (!draft.productos.length) {
      toast.error('Seleccioná al menos un producto existente del menú.');
      return;
    }
    const price = Number.parseFloat(draft.precio);
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Ingresá un precio promocional válido.');
      return;
    }

    setSaving(true);
    try {
      const values = {
        nombre: draft.nombre.trim(),
        descripcion: draft.descripcion.trim(),
        precio: price,
        fecha_inicio: draft.fecha_inicio,
        fecha_fin: draft.fecha_fin,
        activa: Boolean(draft.activa),
      };

      let promotionId = draft.id;
      if (promotionId) {
        const { error } = await supabase.from('promos_fijas').update(values).eq('id', promotionId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('promos_fijas').insert(values).select('id').single();
        if (error) throw error;
        promotionId = data.id;
      }

      const { error: deleteError } = await supabase.from('promos_fijas_productos').delete().eq('promo_id', promotionId);
      if (deleteError) throw deleteError;
      const { error: insertError } = await supabase.from('promos_fijas_productos').insert(
        (draft.productos || []).map((item) => ({
          promo_id: Number(promotionId),
          producto_id: item.producto_id,
          cantidad: Math.max(1, Math.floor(Number.parseFloat(item.cantidad) || 1)),
        }))
      );
      if (insertError) throw insertError;

      toast.success('Promoción guardada.');
      setDraft(null);
      setProductSearch('');
      await loadPromotions();
    } catch (error) {
      console.error('Error guardando promoción:', error);
      toast.error('No se pudo guardar la promoción.');
    } finally {
      setSaving(false);
    }
  };

  const togglePromotion = async (promotion: Promocion) => {
    try {
      const { error } = await supabase
        .from('promos_fijas')
        .update({ activa: !promotion.activa })
        .eq('id', promotion.id);
      if (error) throw error;
      setPromotions((current) => current.map((item) => item.id === promotion.id ? { ...item, activa: !item.activa } : item));
    } catch (error) {
      console.error('Error cambiando estado de promoción:', error);
      toast.error('No se pudo cambiar el estado de la promoción.');
    }
  };

  const deletePromotion = async (promotion: Promocion) => {
    if (!window.confirm(`¿Eliminar ${promotion.nombre}?`)) return;
    try {
      const { error } = await supabase.from('promos_fijas').delete().eq('id', promotion.id);
      if (error) throw error;
      setPromotions((current) => current.filter((item) => item.id !== promotion.id));
      toast.success('Promoción eliminada.');
    } catch (error) {
      console.error('Error eliminando promoción:', error);
      toast.error('No se pudo eliminar la promoción.');
    }
  };

  const editPromotion = (promotion: Promocion) => {
    setDraft({
      ...promotion,
      precio: String(promotion.precio),
      productos: (promotion.productos || []).map(({ producto_id, cantidad }) => ({ producto_id, cantidad: String(cantidad) })),
    });
    setProductSearch('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-bold text-white">Gestor de Promos Fijas</h3>
          <p className="mt-1 text-sm text-slate-400">Independientes del combo sugerido del carrito. Solo se pueden asociar productos que ya existen en el menú.</p>
        </div>
        <button
          type="button"
          onClick={() => setDraft(emptyDraft())}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
        >
          <Plus className="h-4 w-4" /> Nueva Promoción
        </button>
      </div>

      {draft ? (
        <form onSubmit={(event) => void savePromotion(event)} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-white">{draft.id ? 'Editar promoción' : 'Nueva promoción'}</h4>
            <button type="button" onClick={() => setDraft(null)} aria-label="Cerrar formulario" className="rounded-full p-2 text-slate-400 hover:bg-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Nombre</span>
              <input required value={draft.nombre} onChange={(event) => setDraft({ ...draft, nombre: event.target.value })} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Precio Promocional</span>
              <input required type="text" inputMode="numeric" value={draft.precio} onFocus={(event) => {
                if (event.currentTarget.value === '0') setDraft({ ...draft, precio: '' });
              }} onChange={(event) => setDraft({ ...draft, precio: event.target.value.replace(/\D/g, '') })} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Fecha de Inicio</span>
              <input required type="date" value={draft.fecha_inicio} onChange={(event) => setDraft({ ...draft, fecha_inicio: event.target.value })} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Fecha de Fin</span>
              <input required type="date" value={draft.fecha_fin} onChange={(event) => setDraft({ ...draft, fecha_fin: event.target.value })} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
            </label>
          </div>
          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Detalle de la promoción</span>
            <textarea value={draft.descripcion} onChange={(event) => setDraft({ ...draft, descripcion: event.target.value })} rows={2} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-amber-400" />
          </label>

          <div className="space-y-2">
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Buscar productos existentes..." className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 text-sm text-white outline-none focus:border-amber-400" />
            </label>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-700 p-2">
              {filteredProducts.length ? filteredProducts.map((product) => {
                const selected = draft.productos?.find((item) => item.producto_id === product.id);
                return (
                  <div key={product.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-800">
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-200">
                      <input type="checkbox" checked={Boolean(selected)} onChange={() => toggleProduct(product)} className="h-4 w-4 accent-amber-400" />
                      <span className="truncate">{product.nombre}{!product.disponible ? ' (No disponible)' : ''}</span>
                    </label>
                    {selected ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" aria-label={`Disminuir cantidad de ${product.nombre}`} onClick={() => setDraft({
                          ...draft,
                          productos: draft.productos.map((item) => item.producto_id === product.id
                            ? { ...item, cantidad: String(Math.max(1, (Number.parseFloat(item.cantidad) || 1) - 1)) }
                            : item),
                        })} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-white">
                          <Minus className="h-4 w-4" />
                        </button>
                        <input type="text" inputMode="numeric" aria-label={`Cantidad de ${product.nombre}`} value={selected.cantidad} onFocus={(event) => {
                          if (event.currentTarget.value === '0') {
                            setDraft({
                              ...draft,
                              productos: draft.productos.map((item) => item.producto_id === product.id ? { ...item, cantidad: '' } : item),
                            });
                          }
                        }} onBlur={() => setDraft((current) => current ? ({
                          ...current,
                          productos: current.productos.map((item) => item.producto_id === product.id
                            ? { ...item, cantidad: String(Math.max(1, Number.parseFloat(item.cantidad) || 1)) }
                            : item),
                        }) : current)} onChange={(event) => setDraft({
                          ...draft,
                          productos: draft.productos.map((item) => item.producto_id === product.id
                            ? { ...item, cantidad: event.target.value.replace(/\D/g, '') }
                            : item),
                        })} className="min-h-10 w-12 rounded-lg border border-slate-700 bg-slate-950 px-1 text-center text-white" />
                        <button type="button" aria-label={`Aumentar cantidad de ${product.nombre}`} onClick={() => setDraft({
                          ...draft,
                          productos: draft.productos.map((item) => item.producto_id === product.id
                            ? { ...item, cantidad: String((Number.parseFloat(item.cantidad) || 0) + 1) }
                            : item),
                        })} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-white">
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              }) : <p className="px-2 py-3 text-sm text-slate-500">No se encontraron productos disponibles.</p>}
            </div>
            <p className="text-xs text-slate-400">{draft.productos.length} productos seleccionados</p>
          </div>

          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-slate-200">
            <input type="checkbox" checked={draft.activa} onChange={(event) => setDraft({ ...draft, activa: event.target.checked })} className="h-4 w-4 accent-emerald-500" />
            Activar promoción
          </label>
          <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 disabled:opacity-60">
            {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar promoción'}
          </button>
        </form>
      ) : null}

      {loading ? <p className="text-sm text-slate-400">Cargando promociones...</p> : promotions.length ? (
        <div className="space-y-3">
          {promotions.map((promotion) => (
            <article key={promotion.id} className="flex flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-900/80 p-4 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={() => editPromotion(promotion)} className="min-w-0 flex-1 text-left">
                <span className="font-bold text-white">{promotion.nombre}</span>
                <span className="ml-2 font-semibold text-amber-300">{new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(promotion.precio))}</span>
                <span className="mt-1 block text-sm text-slate-400">{promotion.descripcion || 'Sin detalle'}</span>
                <span className="mt-1 block text-xs text-slate-500">{promotion.fecha_inicio} al {promotion.fecha_fin} · {promotion.productos?.length || 0} productos vinculados</span>
              </button>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => void togglePromotion(promotion)} aria-pressed={promotion.activa} className={`min-h-10 rounded-full px-4 text-xs font-extrabold ${promotion.activa ? 'bg-emerald-400 text-emerald-950' : 'bg-slate-700 text-slate-200'}`}>
                  {promotion.activa ? 'ON' : 'OFF'}
                </button>
                <button type="button" onClick={() => void deletePromotion(promotion)} aria-label={`Eliminar ${promotion.nombre}`} className="flex h-10 w-10 items-center justify-center rounded-full text-rose-300 hover:bg-rose-500/10">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">Todavía no hay promociones cargadas.</p>}
    </div>
  );
}
