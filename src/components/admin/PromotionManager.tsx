import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import type { Promocion, PromocionProducto, Producto } from '../../types/delivery';

type PromotionDraft = Omit<Promocion, 'id' | 'precio' | 'productos'> & {
  id?: number;
  precio: string;
  productos: Array<{ producto_id: string; cantidad: string }>;
};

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

const formatPromotionDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
  }).replace('.', '');
};

const normalizeProductLinks = (items: Array<{ producto_id: string; cantidad: string | number }>) =>
  items
    .map((item) => ({
      producto_id: item.producto_id,
      cantidad: Math.max(1, Math.floor(Number.parseFloat(String(item.cantidad)) || 1)),
    }))
    .sort((left, right) => left.producto_id.localeCompare(right.producto_id));

const sameProductLinks = (
  left: Array<{ producto_id: string; cantidad: string | number }>,
  right: Array<{ producto_id: string; cantidad: string | number }>
) => {
  const normalizedLeft = normalizeProductLinks(left);
  const normalizedRight = normalizeProductLinks(right);
  return normalizedLeft.length === normalizedRight.length
    && normalizedLeft.every((item, index) =>
      item.producto_id === normalizedRight[index].producto_id
      && item.cantidad === normalizedRight[index].cantidad
    );
};

export default function PromotionManager({ products }: { products: Producto[] }) {
  const [promotions, setPromotions] = useState<Promocion[]>([]);
  const [draft, setDraft] = useState<PromotionDraft | null>(null);
  const [promotionToDelete, setPromotionToDelete] = useState<Promocion | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const promotionFormRef = useRef<HTMLFormElement | null>(null);
  const promotionNameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!draft && !promotionToDelete) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [Boolean(draft), Boolean(promotionToDelete)]);

  useEffect(() => {
    if (draft) window.requestAnimationFrame(() => promotionNameRef.current?.focus());
  }, [Boolean(draft)]);

  const loadPromotions = async () => {
    setLoading(true);
    setOperationError(null);
    try {
      const [
        { data: promotionRows, error: promotionError },
        { data: productRows, error: productError },
        { data: menuProducts, error: menuProductsError },
      ] = await Promise.all([
        supabase.from('promos_fijas').select('*').order('fecha_creacion', { ascending: false }),
        supabase.from('promos_fijas_productos').select('id,promo_id,producto_id,cantidad'),
        supabase.from('productos').select('id,nombre'),
      ]);
      if (promotionError) throw promotionError;
      if (productError) throw productError;
      if (menuProductsError) throw menuProductsError;

      const rows = (productRows || []) as Array<PromocionProducto & { id: number; promo_id: number }>;
      const productsById = new Map(((menuProducts || []) as Array<Pick<Producto, 'id' | 'nombre'>>).map((product) => [product.id, product]));
      setPromotions(((promotionRows || []) as Promocion[]).map((promotion) => ({
        ...promotion,
        productos: rows
          .filter((row) => row.promo_id === promotion.id)
          .map((row) => {
            const product = productsById.get(row.producto_id);
            return { ...row, producto: product ? { id: product.id, nombre: product.nombre } : null };
          }),
      })));
    } catch (error) {
      console.error('Error cargando promociones:', error);
      const errorDetails = formatErrorDetails(error);
      setOperationError(errorDetails);
      toast.error(errorDetails);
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

  const changeProductQuantity = (productId: string, quantity: string) => {
    setDraft((current) => current ? ({
      ...current,
      productos: current.productos.map((item) => item.producto_id === productId
        ? { ...item, cantidad: quantity }
        : item),
    }) : current);
  };

  const removeProduct = (productId: string) => {
    setDraft((current) => current ? ({
      ...current,
      productos: current.productos.filter((item) => item.producto_id !== productId),
    }) : current);
  };

  const normalizeProductQuantity = (productId: string) => {
    setDraft((current) => current ? ({
      ...current,
      productos: current.productos.map((item) => item.producto_id === productId
        ? { ...item, cantidad: String(Math.max(1, Number.parseFloat(item.cantidad) || 1)) }
        : item),
    }) : current);
  };

  const savePromotion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;
    if (!draft) return;
    if (!draft.nombre.trim()) {
      toast.error('Ingresá el nombre de la promoción.');
      return;
    }
    if (draft.fecha_fin < draft.fecha_inicio) {
      toast.error('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    const isNewPromotion = draft.id === undefined;
    const previousPromotion = isNewPromotion
      ? undefined
      : promotions.find((promotion) => promotion.id === draft.id);
    if (!isNewPromotion && !previousPromotion) {
      toast.error('No se encontró la promoción original para actualizar.');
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

    savingRef.current = true;
    setSaving(true);
    setOperationError(null);
    try {
      const values = {
        nombre: draft.nombre.trim(),
        descripcion: draft.descripcion.trim(),
        precio: price,
        fecha_inicio: draft.fecha_inicio,
        fecha_fin: draft.fecha_fin,
        activa: Boolean(draft.activa),
      };

      let promotionId: number;
      if (draft.id !== undefined) {
        promotionId = draft.id;
        const { data: updatedRows, error } = await supabase
          .from('promos_fijas')
          .update(values)
          .eq('id', promotionId)
          .select('id');
        if (error) throw error;
        if (updatedRows?.length !== 1) {
          const message = updatedRows?.length === 0
            ? 'UPDATE no tocó ninguna fila, posible problema de RLS o id'
            : `UPDATE devolvió ${updatedRows?.length ?? 0} filas; se esperaba 1.`;
          setOperationError(message);
          toast.error(message);
          return;
        }
      } else {
        const { data, error } = await supabase.from('promos_fijas').insert(values).select('id').single();
        if (error) throw error;
        promotionId = data.id;
      }

      const previousProducts = previousPromotion?.productos || [];
      const productLinksChanged = isNewPromotion || !sameProductLinks(draft.productos, previousProducts);
      if (productLinksChanged) {
        const rowsToInsert = normalizeProductLinks(draft.productos).map((item) => ({
          promo_id: promotionId,
          producto_id: item.producto_id,
          cantidad: item.cantidad,
        }));

        if (rowsToInsert.length) {
          const { error: insertError } = await supabase
            .from('promos_fijas_productos')
            .insert(rowsToInsert);
          if (insertError) {
            if (isNewPromotion) {
              const { error: rollbackError } = await supabase
                .from('promos_fijas')
                .delete()
                .eq('id', promotionId);
              if (rollbackError) {
                console.error('Error revirtiendo la promoción nueva:', rollbackError);
                setOperationError(formatErrorDetails(rollbackError));
              }
            }
            throw insertError;
          }
        }

        const previousProductIds = previousProducts
          .map((item) => item.id)
          .filter((id): id is number => typeof id === 'number');
        if (previousProductIds.length) {
          const { error: deleteError } = await supabase
            .from('promos_fijas_productos')
            .delete()
            .eq('promo_id', promotionId)
            .in('id', previousProductIds);
          if (deleteError) throw deleteError;
        }
      }

      toast.success('Promoción guardada.');
      setDraft(null);
      setProductSearch('');
      await loadPromotions();
    } catch (error) {
      console.error('Error guardando promoción:', error);
      const errorDetails = formatErrorDetails(error);
      setOperationError((current) => current
        ? `${errorDetails}\nError al revertir:\n${current}`
        : errorDetails);
      toast.error(errorDetails);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const togglePromotion = async (promotion: Promocion) => {
    setOperationError(null);
    try {
      const { error } = await supabase
        .from('promos_fijas')
        .update({ activa: !promotion.activa })
        .eq('id', promotion.id);
      if (error) throw error;
      setPromotions((current) => current.map((item) => item.id === promotion.id ? { ...item, activa: !item.activa } : item));
    } catch (error) {
      console.error('Error cambiando estado de promoción:', error);
      const errorDetails = formatErrorDetails(error);
      setOperationError(errorDetails);
      toast.error(errorDetails);
    }
  };

  const deletePromotion = async (promotion: Promocion) => {
    setDeletingId(promotion.id);
    setOperationError(null);
    try {
      const { error } = await supabase.from('promos_fijas').delete().eq('id', promotion.id);
      if (error) throw error;
      setPromotions((current) => current.filter((item) => item.id !== promotion.id));
      setPromotionToDelete(null);
      toast.success('Promoción eliminada.');
    } catch (error) {
      console.error('Error eliminando promoción:', error);
      const errorDetails = formatErrorDetails(error);
      setOperationError(errorDetails);
      toast.error(errorDetails);
    } finally {
      setDeletingId(null);
    }
  };

  const editPromotion = (promotion: Promocion) => {
    setDraft({
      ...promotion,
      precio: String(promotion.precio),
      productos: (promotion.productos || []).map(({ producto_id, cantidad }) => ({ producto_id, cantidad: String(cantidad) })),
    });
    setProductSearch('');
    setOperationError(null);
  };

  const cancelEditing = () => {
    setDraft(null);
    setOperationError(null);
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
          onClick={() => {
            setDraft(emptyDraft());
            setOperationError(null);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
        >
          <Plus className="h-4 w-4" /> Nueva Promoción
        </button>
      </div>

      {operationError ? (
        <pre role="alert" className="whitespace-pre-wrap break-words rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">{operationError}</pre>
      ) : null}

      {draft ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-3 sm:p-5" role="presentation">
        <form ref={promotionFormRef} onSubmit={(event) => void savePromotion(event)} role="dialog" aria-modal="true" aria-labelledby="promotion-form-title" className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl sm:max-h-[calc(100dvh-2.5rem)]">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <h4 id="promotion-form-title" className="font-semibold text-white">{draft.id ? `Editar ${draft.nombre}` : 'Nueva promoción'}</h4>
            <button type="button" onClick={cancelEditing} aria-label="Cerrar formulario" className="rounded-full p-2 text-slate-400 hover:bg-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm text-slate-300">
              <span className="block">Nombre</span>
              <input ref={promotionNameRef} required value={draft.nombre} onChange={(event) => setDraft({ ...draft, nombre: event.target.value })} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white outline-none focus:border-amber-400" />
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

          <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
            <h5 className="text-sm font-semibold text-white">Productos incluidos</h5>
            {draft.productos.length ? (
              <ul className="space-y-2">
                {draft.productos.map((item) => {
                  const product = products.find((candidate) => candidate.id === item.producto_id);
                  const name = product?.nombre || `Producto ${item.producto_id}`;
                  const quantity = Number.parseFloat(item.cantidad) || 0;
                  return (
                    <li key={item.producto_id} className="flex min-h-12 items-center gap-2 rounded-lg bg-slate-900 p-2">
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-100">{name}</span>
                      <button type="button" aria-label={`Disminuir cantidad de ${name}`} onClick={() => changeProductQuantity(item.producto_id, String(Math.max(1, quantity - 1)))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-white">
                        <Minus className="h-5 w-5" />
                      </button>
                      <input type="text" inputMode="numeric" aria-label={`Cantidad de ${name}`} value={item.cantidad} onFocus={(event) => {
                        if (event.currentTarget.value === '0') changeProductQuantity(item.producto_id, '');
                      }} onChange={(event) => changeProductQuantity(item.producto_id, event.target.value.replace(/\D/g, ''))} onBlur={() => normalizeProductQuantity(item.producto_id)} className="min-h-11 w-14 rounded-lg border border-slate-700 bg-slate-950 px-1 text-center text-white" />
                      <button type="button" aria-label={`Aumentar cantidad de ${name}`} onClick={() => changeProductQuantity(item.producto_id, String(quantity + 1))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-white">
                        <Plus className="h-5 w-5" />
                      </button>
                      <button type="button" aria-label={`Quitar ${name}`} onClick={() => removeProduct(item.producto_id)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-200">
                        <X className="h-5 w-5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-sm text-slate-400">Todavía no agregaste productos.</p>}
          </div>

          <div className="space-y-2">
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Buscar productos existentes..." className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 text-sm text-white outline-none focus:border-amber-400" />
            </label>
            <div className="max-h-60 space-y-1 overflow-y-auto rounded-xl border border-slate-700 p-2">
              {filteredProducts.length ? filteredProducts.map((product) => {
                const selected = draft.productos?.find((item) => item.producto_id === product.id);
                return (
                  <label key={product.id} className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-slate-200 hover:bg-slate-800">
                      <input type="checkbox" checked={Boolean(selected)} onChange={() => toggleProduct(product)} className="h-4 w-4 accent-amber-400" />
                      <span className="truncate">{product.nombre}{!product.disponible ? ' (No disponible)' : ''}</span>
                  </label>
                );
              }) : <p className="px-2 py-3 text-sm text-slate-500">No se encontraron productos disponibles.</p>}
            </div>
            <p className="text-xs text-slate-400">{draft.productos.length} productos seleccionados</p>
          </div>

          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-slate-200">
            <input type="checkbox" checked={draft.activa} onChange={(event) => setDraft({ ...draft, activa: event.target.checked })} className="h-4 w-4 accent-emerald-500" />
            Activar promoción
          </label>
          </div>
          <div className="flex shrink-0 gap-3 border-t border-slate-700 bg-slate-950 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
            <button type="button" onClick={cancelEditing} disabled={saving} className="min-h-12 flex-1 rounded-xl border border-slate-600 px-4 text-sm font-bold text-slate-200 disabled:opacity-60">Cancelar</button>
            <button type="submit" disabled={saving} aria-busy={saving} className="inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 disabled:cursor-wait disabled:opacity-60">
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : draft.id ? 'Guardar cambios' : 'Guardar promoción'}
            </button>
          </div>
        </form>
        </div>
      ) : null}

      {loading ? <p className="text-sm text-slate-400">Cargando promociones...</p> : promotions.length ? (
        <div className="space-y-3">
          {[...promotions].sort((left, right) => left.nombre.localeCompare(right.nombre, 'es-AR', { numeric: true })).map((promotion) => (
            <article key={promotion.id} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
              <div className="space-y-2">
                <h4 className="text-xl font-extrabold text-white">{promotion.nombre}</h4>
                <p className="whitespace-pre-wrap break-words text-sm text-slate-300">{promotion.descripcion || 'Sin descripción.'}</p>
                <p className="text-2xl font-extrabold text-amber-300">
                  {new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(promotion.precio))}
                </p>
                <p className="text-sm text-slate-400">
                  {formatPromotionDate(promotion.fecha_inicio)} al {formatPromotionDate(promotion.fecha_fin)}
                </p>
                <div className="space-y-1 border-t border-slate-700 pt-3">
                  <p className="text-sm font-semibold text-slate-200">Productos adentro:</p>
                  {promotion.productos?.length ? (
                    <ul className="space-y-1 text-sm text-slate-300">
                      {promotion.productos.map((item) => (
                        <li key={`${promotion.id}-${item.producto_id}`}>
                          {Math.max(1, Number(item.cantidad) || 1)}x {item.producto?.nombre || `Producto ${item.producto_id}`}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-amber-200">Sin productos vinculados. Asociá productos reales antes de guardar esta promo.</p>
                      <button type="button" onClick={() => editPromotion(promotion)} className="min-h-11 rounded-lg border border-amber-400/40 px-3 text-sm font-bold text-amber-200">Vincular productos</button>
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-slate-700 pt-3">
                <button type="button" onClick={() => editPromotion(promotion)} aria-label={`Editar ${promotion.nombre}`} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-sky-400/30 bg-sky-400/10 text-xs font-bold text-sky-100 hover:bg-sky-400/20">
                  <Pencil className="h-5 w-5" />
                  EDITAR
                </button>
                <button type="button" onClick={() => setPromotionToDelete(promotion)} aria-label={`Borrar ${promotion.nombre}`} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-rose-400/30 bg-rose-400/10 text-xs font-bold text-rose-100 hover:bg-rose-400/20">
                  <Trash2 className="h-5 w-5" />
                  BORRAR
                </button>
                <button type="button" onClick={() => void togglePromotion(promotion)} aria-label={promotion.activa ? `Ocultar ${promotion.nombre} del cliente` : `Mostrar ${promotion.nombre} en el cliente`} aria-pressed={promotion.activa} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border text-xs font-bold ${promotion.activa ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20' : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
                  {promotion.activa ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                  {promotion.activa ? 'VISIBLE' : 'OCULTA'}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">Todavía no hay promociones cargadas.</p>}
      {promotionToDelete ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-4 sm:items-center" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-promotion-title" className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <h4 id="delete-promotion-title" className="text-lg font-bold text-white">Borrar promoción</h4>
            <p className="text-sm text-slate-300">¿Seguro querés borrar {promotionToDelete.nombre}?</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setPromotionToDelete(null)} disabled={deletingId === promotionToDelete.id} className="min-h-12 rounded-xl border border-slate-600 px-4 text-sm font-bold text-slate-100 disabled:opacity-50">
                No, cancelar
              </button>
              <button type="button" onClick={() => void deletePromotion(promotionToDelete)} disabled={deletingId === promotionToDelete.id} className="min-h-12 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white disabled:opacity-60">
                {deletingId === promotionToDelete.id ? 'Borrando...' : 'Sí, borrar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
