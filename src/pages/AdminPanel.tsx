import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, BellOff, BellRing, ChevronDown, ChevronUp, CircleDollarSign, ClipboardList, Clock3, ImageIcon, Landmark, Loader2, LogOut, MoreHorizontal, PackageCheck, Pencil, Printer, Settings, Smartphone, Sparkles, Tags, Trash2, Truck, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { pedidosService } from '../services/pedidos.service';
import { uploadImage } from '../lib/uploadImage';
import { supabase } from '../lib/supabase';
import { QRCodeSVG } from 'qrcode.react';
import TicketComanda from '../components/admin/TicketComanda';
import KanbanOrders from '../components/admin/KanbanOrders';
import PromotionManager from '../components/admin/PromotionManager';
import CartComboManager from '../components/admin/CartComboManager';
import JuegosPromocionesConfigManager from '../components/admin/JuegosPromocionesConfigManager';
import type { Categoria, EstadoPedido, Pedido, Producto, Repartidor, TiendaConfig, VarianteProducto } from '../types/delivery';

const initialConfig: TiendaConfig = {
  id: 'store',
  nombre: 'Lo de Fiore',
  descripcion: 'Rotisería y Comidas',
  subtitulo: '',
  direccion: 'Río Dulce 657, Florencio Varela',
  telefono: '1122334455',
  banco: 'Santander',
  titular_nombre: 'Lo de Fiore SRL',
  titular_cuit: '30-12345678-9',
  alias: 'lodefiore.mercadopago',
  cbu_cvu: '0000003100000000000000',
  abierto: true,
  hora_apertura: '19:30',
  hora_cierre: '23:00',
  puntos_juego_activo: false,
  puntos_requeridos: 100,
  puntos_premio_producto_id: null,
};

const normalizeCategoryName = (value: string) => {
  const trimmed = value.trim().toLocaleLowerCase('es-AR');
  return trimmed ? `${trimmed[0].toLocaleUpperCase('es-AR')}${trimmed.slice(1)}` : '';
};

const getOrderStatusLabel = (status: EstadoPedido) => ({
  pendiente: 'Nuevo',
  en_preparacion: 'En Cocina',
  en_camino: 'En Camino',
  completado: 'Completado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}[status]);

function normalizeTiendaConfig(raw: any): TiendaConfig {
  if (!raw) return initialConfig;
  return {
    id: raw.id || 'store',
    nombre: raw.nombre || raw.nombre_tienda || raw.nombre_tienda || '',
    descripcion: !raw.descripcion || raw.descripcion.trim().toLocaleLowerCase('es-AR') === 'rotisería'
      ? 'Rotisería y Comidas'
      : raw.descripcion,
    subtitulo: raw.subtitulo || '',
    direccion: raw.direccion || '',
    telefono: raw.telefono || raw.phone || '',
    logo_url: raw.logo_url || raw.logo || '',
    portada_url: raw.portada_url || raw.portada || '',
    banco: raw.banco || '',
    titular_nombre: raw.titular_nombre || '',
    titular_cuit: raw.titular_cuit || '',
    alias: raw.alias || '',
    cbu_cvu: raw.cbu_cvu || raw.cbu || '',
    abierto: raw.abierto ?? true,
    hora_apertura: raw.hora_apertura || '19:30',
    hora_cierre: raw.hora_cierre || '23:00',
    puntos_juego_activo: raw.puntos_juego_activo ?? false,
    puntos_requeridos: Number(raw.puntos_requeridos) || 100,
    puntos_premio_producto_id: raw.puntos_premio_producto_id || null,
  } as TiendaConfig;
}

const normalizeClientPhone = (value: string) => {
  let phone = value.replace(/\D/g, '');
  if (!phone.startsWith('54')) {
    if (phone.startsWith('15')) phone = phone.substring(2);
    phone = `549${phone}`;
  }
  return phone;
};

type TodayMetrics = {
  ventasHoy: number;
  ventasAyer: number;
  pedidosHoy: number;
  pedidosAyer: number;
  entregadosHoy: number;
  weeklySales: Array<{ date: string; day: string; total: number }>;
};

type OrderNotificationPayload = {
  customerName: string;
  total: string;
  orderId?: string;
  url: string;
};

const buildTodayMetrics = (pedidos: Array<Pick<Pedido, 'estado' | 'total' | 'created_at'>>): TodayMetrics => {
  const dateKeyInArgentina = (value: string | Date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(value));
    const year = parts.find((part) => part.type === 'year')?.value || '';
    const month = parts.find((part) => part.type === 'month')?.value || '';
    const day = parts.find((part) => part.type === 'day')?.value || '';
    return `${year}-${month}-${day}`;
  };
  const hoyArgentina = dateKeyInArgentina(new Date());
  const ayerDate = new Date(`${hoyArgentina}T12:00:00Z`);
  ayerDate.setUTCDate(ayerDate.getUTCDate() - 1);
  const ayerArgentina = ayerDate.toISOString().slice(0, 10);
  const pedidosDelDia = pedidos.filter((pedido) => {
    return dateKeyInArgentina(pedido.created_at) === hoyArgentina && pedido.estado !== 'cancelado';
  });
  const pedidosDelDiaAnterior = pedidos.filter((pedido) => {
    return dateKeyInArgentina(pedido.created_at) === ayerArgentina && pedido.estado !== 'cancelado';
  });
  const ventasCompletadasHoy = pedidosDelDia.filter((pedido) => pedido.estado === 'completado' || pedido.estado === 'entregado');
  const ventasCompletadasAyer = pedidosDelDiaAnterior.filter((pedido) => pedido.estado === 'completado' || pedido.estado === 'entregado');
  const ventasHoy = ventasCompletadasHoy.reduce((sum, pedido) => sum + Number(pedido.total || 0), 0);
  const ventasAyer = ventasCompletadasAyer.reduce((sum, pedido) => sum + Number(pedido.total || 0), 0);
  const pedidosHoy = pedidosDelDia.length;
  const pedidosAyer = pedidosDelDiaAnterior.length;
  const entregadosHoy = pedidosDelDia.filter((pedido) => pedido.estado === 'completado' || pedido.estado === 'entregado').length;

  const [year, month, day] = hoyArgentina.split('-').map(Number);
  const todayUtc = new Date(Date.UTC(year, month - 1, day, 12));
  const weekdayOffset = (todayUtc.getUTCDay() + 6) % 7;
  const weekStart = new Date(todayUtc.getTime() - weekdayOffset * 24 * 60 * 60 * 1000);
  const weeklySales = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart.getTime() + index * 24 * 60 * 60 * 1000);
    return {
      date: date.toISOString().slice(0, 10),
      day: new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'short' }).format(date).replace('.', ''),
      total: 0,
    };
  });
  const weeklyTotals = new Map(weeklySales.map((entry) => [entry.date, entry]));
  pedidos.forEach((pedido) => {
    if (pedido.estado !== 'completado' && pedido.estado !== 'entregado') return;
    const entry = weeklyTotals.get(dateKeyInArgentina(pedido.created_at));
    if (entry) entry.total += Number(pedido.total || 0);
  });

  return { ventasHoy, ventasAyer, pedidosHoy, pedidosAyer, entregadosHoy, weeklySales };
};

  

type ProductFormState = {
  nombre: string;
  descripcion: string;
  precio: string;
  categoria_id: string;
  imagen_url: string;
  disponible: boolean;
  variantes: VarianteProducto[];
};

const createVariantId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `variant-${Date.now()}-${Math.random().toString(36).slice(2)}`;

type ProductSectionProps = {
  categories: Categoria[];
  products: Producto[];
  filteredProducts: Producto[];
  search: string;
  selectedCategory: string;
  setSearch: (value: string) => void;
  setSelectedCategory: (value: string) => void;
  newProduct: ProductFormState;
  setNewProduct: React.Dispatch<React.SetStateAction<ProductFormState>>;
  editingProduct: Partial<Producto> | null;
  setEditingProduct: React.Dispatch<React.SetStateAction<Partial<Producto> | null>>;
  editingProductId: string | null;
  setEditingProductId: React.Dispatch<React.SetStateAction<string | null>>;
  currentProductImage: string | null;
  setCurrentProductImage: React.Dispatch<React.SetStateAction<string | null>>;
  editingProductFile: File | null;
  setEditingProductFile: React.Dispatch<React.SetStateAction<File | null>>;
  variantImageFiles: Record<string, File>;
  setVariantImageFiles: React.Dispatch<React.SetStateAction<Record<string, File>>>;
  handleSaveProducto: (e?: React.FormEvent) => Promise<void>;
  handleDeleteProduct: (id: string) => Promise<void>;
  handleToggleProduct: (product: Producto, value: boolean) => Promise<void>;
  handleUpload: (field: 'logo_url' | 'portada_url' | 'imagen_url', file: File | null) => Promise<void>;
  uploadingField: string | null;
  handleNuevoProductoBtn: () => void;
};

function ProductThumbnail({ imageUrl, name, className }: { imageUrl?: string | null; name: string; className: string }) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => setImageFailed(false), [imageUrl]);

  return (
    <div className={`flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-orange-50 ${className}`}>
      {imageUrl && !imageFailed ? (
        <img src={imageUrl} alt={name} onError={() => setImageFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-orange-700" aria-label={`Sin foto: ${name}`}>
          <ImageIcon className="h-4 w-4" aria-hidden="true" />
          <span className="text-sm font-extrabold leading-none">{name.trim().charAt(0).toLocaleUpperCase() || '?'}</span>
        </span>
      )}
    </div>
  );
}

function ProductSection({
  categories,
  products,
  filteredProducts,
  search,
  selectedCategory,
  setSearch,
  setSelectedCategory,
  newProduct,
  setNewProduct,
  editingProduct,
  setEditingProduct,
  editingProductId,
  setEditingProductId,
  currentProductImage,
  setCurrentProductImage,
  editingProductFile,
  setEditingProductFile,
  variantImageFiles,
  setVariantImageFiles,
  handleSaveProducto,
  handleDeleteProduct,
  handleToggleProduct,
  handleUpload,
  uploadingField,
  handleNuevoProductoBtn,
}: ProductSectionProps) {
  const [productTab, setProductTab] = useState<'list' | 'create'>('list');
  const [variantDraft, setVariantDraft] = useState<VarianteProducto | null>(null);
  const [variantPhotoFile, setVariantPhotoFile] = useState<File | null>(null);
  const [variantPhotoRemoved, setVariantPhotoRemoved] = useState(false);
  const [expandedVariantId, setExpandedVariantId] = useState<string | null>(null);
  const [variantModalViewport, setVariantModalViewport] = useState<{ height: number; offsetTop: number } | null>(null);
  const isEditing = Boolean(editingProductId || editingProduct?.id);
  const formTitle = isEditing ? 'Editar producto' : 'Nuevo producto';
  const activeProduct = isEditing
    ? ({ ...newProduct, ...editingProduct } as ProductFormState & Partial<Producto>)
    : newProduct;
  type ActiveProductChange = Partial<ProductFormState> | Partial<Producto>;
  const updateActiveProduct = (changes: ActiveProductChange) => {
    if (isEditing) {
      setEditingProduct((prev: Partial<Producto> | null) => ({ ...(prev || {}), ...(changes as Partial<Producto>) } as Partial<Producto>));
    } else {
      setNewProduct((prev: ProductFormState) => ({ ...prev, ...(changes as Partial<ProductFormState>) }));
    }
  };
  const activeVariants = activeProduct.variantes || [];
  const updateVariant = (id: string, changes: Partial<VarianteProducto>) => {
    updateActiveProduct({ variantes: activeVariants.map((variant) => variant.id === id ? { ...variant, ...changes } : variant) });
  };
  const removeVariant = (id: string) => {
    updateActiveProduct({ variantes: activeVariants.filter((variant) => variant.id !== id) });
    setVariantImageFiles((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };
  const moveVariant = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= activeVariants.length) return;
    const reordered = [...activeVariants];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
    updateActiveProduct({ variantes: reordered });
  };
  const duplicateVariant = (index: number) => {
    if (activeVariants.length >= 6) return;
    const source = activeVariants[index];
    const duplicate = { ...source, id: createVariantId() };
    const next = [...activeVariants];
    next.splice(index + 1, 0, duplicate);
    updateActiveProduct({ variantes: next });
    const sourceFile = variantImageFiles[source.id];
    if (sourceFile) setVariantImageFiles((previous) => ({ ...previous, [duplicate.id]: sourceFile }));
  };
  const openNewVariant = () => {
    if (activeVariants.length >= 6) return;
    setVariantDraft({ id: createVariantId(), nombre: '', precio: 0, descripcion: '', foto: '', categoria: '' });
    setVariantPhotoFile(null);
    setVariantPhotoRemoved(false);
  };
  const openEditVariant = (variant: VarianteProducto) => {
    setVariantDraft({ ...variant });
    setVariantPhotoFile(variantImageFiles[variant.id] || null);
    setVariantPhotoRemoved(false);
  };
  const saveVariantDraft = (event: React.FormEvent) => {
    event.preventDefault();
    if (!variantDraft || !variantDraft.nombre.trim()) return;
    const isExistingVariant = activeVariants.some((variant) => variant.id === variantDraft.id);
    if (isExistingVariant) {
      updateVariant(variantDraft.id, variantDraft);
    } else {
      updateActiveProduct({ variantes: [...activeVariants, variantDraft] });
    }
    if (variantPhotoFile) {
      setVariantImageFiles((previous) => ({ ...previous, [variantDraft.id]: variantPhotoFile }));
    } else if (variantPhotoRemoved) {
      setVariantImageFiles((previous) => {
        const next = { ...previous };
        delete next[variantDraft.id];
        return next;
      });
    }
    setExpandedVariantId(variantDraft.id);
    setVariantDraft(null);
    setVariantPhotoFile(null);
    setVariantPhotoRemoved(false);
  };
  const cancelVariantEdit = () => {
    setVariantDraft(null);
    setVariantPhotoFile(null);
    setVariantPhotoRemoved(false);
  };

  useEffect(() => {
    if (!variantDraft || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const updateViewport = () => setVariantModalViewport({ height: viewport.height, offsetTop: viewport.offsetTop });
    updateViewport();
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
    return () => {
      viewport.removeEventListener('resize', updateViewport);
      viewport.removeEventListener('scroll', updateViewport);
    };
  }, [Boolean(variantDraft)]);

  const productEditor = (
    <div className="rounded-2xl border border-orange-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">{formTitle}</p>
          <h3 className="mt-1 text-base font-semibold text-slate-950">{isEditing ? 'Editá el producto seleccionado' : 'Crea un nuevo producto'}</h3>
        </div>
        <button
          type="button"
          onClick={() => {
            handleNuevoProductoBtn();
            setProductTab('list');
          }}
          className="min-h-11 shrink-0 rounded-xl border border-slate-300 px-3 text-sm text-slate-700 transition hover:bg-slate-50"
        >
          Cerrar
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <input
          value={activeProduct.nombre}
          onChange={(e) => updateActiveProduct({ nombre: e.target.value })}
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-orange-600"
          placeholder="Nombre"
        />
        <input
          value={activeProduct.precio?.toString() || ''}
          onChange={(e) => updateActiveProduct({ precio: e.target.value })}
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-orange-600"
          placeholder="Precio"
        />
        <textarea
          value={activeProduct.descripcion}
          onChange={(e) => updateActiveProduct({ descripcion: e.target.value })}
          className="min-h-24 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-orange-600 sm:col-span-2"
          placeholder="Descripción"
        />
        <select
          value={activeProduct.categoria_id}
          onChange={(e) => updateActiveProduct({ categoria_id: e.target.value })}
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-orange-600"
        >
          <option value="">Seleccioná categoría</option>
          {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.nombre}</option>)}
        </select>
        <label className="min-h-11 flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={Boolean(activeProduct.disponible)}
            onChange={(e) => updateActiveProduct({ disponible: e.target.checked })}
          />
          Disponible
        </label>
        <label className="rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-700 sm:col-span-2">
          <span className="mb-2 block text-slate-600">Foto del producto</span>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (!file) return;
              if (currentProductImage?.startsWith('blob:')) {
                URL.revokeObjectURL(currentProductImage);
              }
              setEditingProductFile(file);
              setCurrentProductImage(URL.createObjectURL(file));
            }}
            className="w-full text-slate-700"
          />
          {editingProductFile ? <div className="mt-2 text-sm text-slate-700">Archivo seleccionado. Se cargará al guardar.</div> : null}
          {(currentProductImage || activeProduct.imagen_url) ? <ProductThumbnail imageUrl={currentProductImage || activeProduct.imagen_url} name={activeProduct.nombre || 'Producto'} className="mt-3 h-24 w-24" /> : null}
        </label>
        <section className="min-w-0 space-y-2 rounded-xl border border-orange-200 bg-orange-50/50 p-3 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-slate-900">Variantes (opcional)</h4>
              <p className="text-xs text-slate-600">Hasta 6 opciones</p>
            </div>
            <button type="button" onClick={openNewVariant} disabled={activeVariants.length >= 6} data-compact-action className="shrink-0 rounded-lg bg-orange-700 px-3 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
              + Agregar variante
            </button>
          </div>
          {activeVariants.length ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
              {activeVariants.map((variant, index) => {
                const isExpanded = expandedVariantId === variant.id;
                const hasPhoto = Boolean(variant.foto || variantImageFiles[variant.id]);
                return (
                  <article key={variant.id} className="min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5 px-2 py-1">
                      <button
                        type="button"
                        data-variant-toggle
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedVariantId((current) => current === variant.id ? null : variant.id)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-1 text-left hover:bg-slate-50"
                      >
                        <span className="min-w-0 truncate text-sm font-semibold text-slate-900">{variant.nombre || `Variante ${index + 1}`}</span>
                        <span className="shrink-0 text-sm font-semibold text-slate-700">{formatCurrency(Number(variant.precio) || 0)}</span>
                        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      <button type="button" data-compact-action onClick={() => openEditVariant(variant)} aria-label={`Editar ${variant.nombre || `variante ${index + 1}`}`} title="Editar" className="flex w-8 items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-orange-50">
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button" data-compact-action onClick={() => removeVariant(variant.id)} aria-label={`Borrar ${variant.nombre || `variante ${index + 1}`}`} title="Borrar" className="flex w-8 items-center justify-center rounded-md border border-red-200 text-red-700 hover:bg-red-50">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {isExpanded ? (
                      <div className="grid min-w-0 gap-2 border-t border-slate-100 bg-slate-50 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <div className="min-w-0 space-y-1 text-xs text-slate-600">
                          <p className="break-words"><span className="font-semibold text-slate-800">Descripción:</span> {variant.descripcion?.trim() || 'Sin descripción'}</p>
                          {variant.categoria?.trim() ? <p className="break-words"><span className="font-semibold text-slate-800">Categoría:</span> {variant.categoria}</p> : null}
                          {variantImageFiles[variant.id] ? <p className="break-all">Foto nueva: {variantImageFiles[variant.id].name}</p> : null}
                          {hasPhoto ? <p className="font-medium text-orange-800">Tiene foto</p> : <p>Sin foto</p>}
                        </div>
                        {variant.foto && !variantImageFiles[variant.id] ? <ProductThumbnail imageUrl={variant.foto} name={variant.nombre || 'Variante'} className="h-14 w-14" /> : null}
                        <div className="flex flex-wrap gap-1 sm:col-span-2">
                          <button type="button" data-compact-action onClick={() => moveVariant(index, -1)} disabled={index === 0} aria-label="Subir variante" className="rounded-md border border-slate-300 px-2 text-[11px] text-slate-700 disabled:opacity-40">Subir</button>
                          <button type="button" data-compact-action onClick={() => moveVariant(index, 1)} disabled={index === activeVariants.length - 1} aria-label="Bajar variante" className="rounded-md border border-slate-300 px-2 text-[11px] text-slate-700 disabled:opacity-40">Bajar</button>
                          <button type="button" data-compact-action onClick={() => duplicateVariant(index)} disabled={activeVariants.length >= 6} className="rounded-md border border-orange-300 px-2 text-[11px] font-semibold text-orange-800 disabled:opacity-40">Duplicar</button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-500">Todavía no hay variantes.</p>}
        </section>
        <button
          onClick={(e) => void handleSaveProducto(e)}
          type="button"
          data-product-save
          disabled={Boolean(uploadingField)}
          className="min-h-11 w-full rounded-xl bg-orange-700 px-4 py-3 text-sm font-bold text-white transition hover:bg-orange-800 disabled:cursor-wait disabled:opacity-60 sm:col-span-2"
        >
          {isEditing ? 'Guardar Cambios' : '+ Crear Producto'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {variantDraft ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-4"
          style={variantModalViewport ? { top: `${variantModalViewport.offsetTop}px`, bottom: 'auto', height: `${variantModalViewport.height}px` } : undefined}
          onClick={cancelVariantEdit}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-variant-title"
            onSubmit={saveVariantDraft}
            onClick={(event) => event.stopPropagation()}
            style={variantModalViewport ? { maxHeight: `${Math.max(120, variantModalViewport.height - 24)}px` } : undefined}
            className="my-auto max-h-[calc(100dvh-1.5rem)] w-full min-w-0 max-w-lg space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:space-y-4 sm:rounded-3xl sm:p-5"
          >
            <div>
              <h3 id="new-variant-title" className="text-lg font-bold text-slate-950">{activeVariants.some((variant) => variant.id === variantDraft.id) ? 'Editar variante' : 'Nueva variante'}</h3>
              <p className="mt-1 text-sm text-slate-600">Completá los datos de esta opción.</p>
            </div>
            <label className="block space-y-1 text-sm font-medium text-slate-700">
              Nombre
              <input
                required
                value={variantDraft.nombre}
                onChange={(event) => setVariantDraft((current) => current ? { ...current, nombre: event.target.value } : current)}
                className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 text-base text-slate-950 outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-100"
                placeholder="Ej: Doble carne"
              />
            </label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">
              Precio
              <input
                type="number"
                min="0"
                step="any"
                required
                value={variantDraft.precio}
                onChange={(event) => setVariantDraft((current) => current ? { ...current, precio: event.target.value === '' ? 0 : Number(event.target.value) } : current)}
                className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 text-base text-slate-950 outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-100"
              />
            </label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">
              Descripción opcional
              <textarea
                value={variantDraft.descripcion || ''}
                onChange={(event) => setVariantDraft((current) => current ? { ...current, descripcion: event.target.value } : current)}
                className="min-h-20 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-base text-slate-950 outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-100"
              />
            </label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">
              Categoría opcional
              <input
                value={variantDraft.categoria || ''}
                onChange={(event) => setVariantDraft((current) => current ? { ...current, categoria: event.target.value } : current)}
                className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 text-base text-slate-950 outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-100"
                placeholder="Ej: Combo familiar"
              />
            </label>
            <div className="min-w-0 space-y-2 text-sm font-medium text-slate-700">
              <label className="block space-y-1">
                Foto opcional
                <input type="file" accept="image/*" onChange={(event) => setVariantPhotoFile(event.target.files?.[0] || null)} className="block w-full min-w-0 text-base" />
              </label>
              {variantPhotoFile ? <p className="break-all text-xs text-slate-500">Se cargará: {variantPhotoFile.name}</p> : null}
              {variantDraft.foto && !variantPhotoRemoved ? <ProductThumbnail imageUrl={variantDraft.foto} name={variantDraft.nombre || 'Variante'} className="h-16 w-16" /> : null}
              {variantDraft.foto || variantPhotoFile ? (
                <button
                  type="button"
                  data-compact-action
                  onClick={() => {
                    setVariantDraft((current) => current ? { ...current, foto: '' } : current);
                    setVariantPhotoFile(null);
                    setVariantPhotoRemoved(true);
                  }}
                  className="rounded-lg border border-slate-300 px-3 text-xs text-slate-700"
                >
                  Quitar foto
                </button>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={cancelVariantEdit} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">
                Cancelar
              </button>
              <button type="submit" className="min-h-11 rounded-xl bg-orange-700 px-4 text-sm font-bold text-white">
                Guardar
              </button>
            </div>
          </form>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button type="button" onClick={() => setProductTab('list')} className={`min-h-11 rounded-xl px-4 text-sm font-bold ${productTab === 'list' ? 'bg-orange-700 text-white' : 'bg-slate-100 text-slate-700'}`}>Mis Productos</button>
        <button
          type="button"
          onClick={() => {
            handleNuevoProductoBtn();
            setProductTab('create');
          }}
          className={`min-h-11 rounded-xl px-4 text-sm font-bold ${productTab === 'create' ? 'bg-orange-700 text-white' : 'bg-slate-100 text-slate-700'}`}
        >
          Crear Nuevo
        </button>
      </div>

      {productTab === 'create' ? (
        <div className="max-w-3xl">{productEditor}</div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input value={search} onChange={(event) => setSearch(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-orange-600" placeholder="Buscar producto..." />
            <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} className="min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:w-64">
              <option value="all">Todas las categorías</option>
              <option value="orphan">Sin categoría</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
            </select>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {filteredProducts.length === 0 ? <p className="p-5 text-sm text-slate-600">No hay productos para mostrar.</p> : filteredProducts.map((product) => {
              const categoryName = categories.find((category) => category.id === product.categoria_id)?.nombre || 'Sin categoría';
              return (
                <article key={product.id} className="flex flex-col gap-2 border-b border-slate-100 px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-3 sm:px-4">
                    <ProductThumbnail imageUrl={product.imagen_url} name={product.nombre} className="h-12 w-12" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-950">{product.nombre}</p>
                    <p className="truncate text-xs text-slate-600">{categoryName}</p>
                  </div>
                  <p data-price className="shrink-0 text-sm font-extrabold text-slate-950">{formatCurrency(product.precio)}</p>
                  <button type="button" onClick={() => void handleToggleProduct(product, !product.disponible)} className={`min-h-10 shrink-0 rounded-lg px-2 text-[10px] font-bold sm:px-3 sm:text-xs ${product.disponible ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>{product.disponible ? 'Ocultar' : 'Mostrar'}</button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProductId(product.id);
                      setEditingProduct(product);
                      setCurrentProductImage(product.imagen_url || null);
                      setEditingProductFile(null);
                      setVariantImageFiles({});
                      setProductTab('create');
                    }}
                    className="min-h-10 shrink-0 rounded-lg bg-orange-700 px-3 text-xs font-bold text-white"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`¿Eliminar ${product.nombre}? Esta acción no se puede deshacer.`)) {
                        void handleDeleteProduct(product.id);
                      }
                    }}
                    className="min-h-10 shrink-0 rounded-lg bg-red-600 px-3 text-xs font-bold text-white"
                  >
                    Eliminar
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

type StoreDataTab = 'datos' | 'pagos' | 'horarios';

type StoreDataSectionProps = {
  config: TiendaConfig;
  setConfig: React.Dispatch<React.SetStateAction<TiendaConfig>>;
  selectedTab: StoreDataTab;
  setSelectedTab: React.Dispatch<React.SetStateAction<StoreDataTab>>;
  saveDatos: () => void;
  savePagos: () => void;
  saveHorarios: () => void;
  savingConfigSection: 'brand' | 'bank' | 'hours' | 'game' | null;
  uploadingField: string | null;
  handleUpload: (field: 'logo_url' | 'portada_url', file: File | null) => Promise<void>;
  storeUrl: string;
};

function StoreDataSection({
  config,
  setConfig,
  selectedTab,
  setSelectedTab,
  saveDatos,
  savePagos,
  saveHorarios,
  savingConfigSection,
  uploadingField,
  handleUpload,
  storeUrl,
}: StoreDataSectionProps) {
  const tabs: Array<{ id: StoreDataTab; label: string }> = [
    { id: 'datos', label: 'Datos' },
    { id: 'pagos', label: 'Pagos' },
    { id: 'horarios', label: 'Horarios' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" aria-label="Secciones de datos del local">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={selectedTab === tab.id}
            onClick={() => setSelectedTab(tab.id)}
            className={`min-h-11 rounded-xl px-5 text-sm font-bold transition ${selectedTab === tab.id ? 'bg-orange-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-orange-50'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {selectedTab === 'datos' ? (
        <div className="space-y-5">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-2 text-sm font-medium text-slate-700 md:col-span-2">
              Nombre del local
              <input value={config.nombre} onChange={(event) => setConfig((prev) => ({ ...prev, nombre: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="Nombre del local" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Descripción
              <input value={config.descripcion || 'Rotisería y Comidas'} onChange={(event) => setConfig((prev) => ({ ...prev, descripcion: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Rubro del local
              <input value={config.subtitulo || ''} onChange={(event) => setConfig((prev) => ({ ...prev, subtitulo: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Teléfono
              <input value={config.telefono || ''} onChange={(event) => setConfig((prev) => ({ ...prev, telefono: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="Teléfono" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Dirección
              <input value={config.direccion || ''} onChange={(event) => setConfig((prev) => ({ ...prev, direccion: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="Dirección" />
            </label>
            <label className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm font-medium text-slate-700">
              Logo
              <input type="file" accept="image/*" onChange={(event) => void handleUpload('logo_url', event.target.files?.[0] || null)} className="block w-full text-sm" />
              {uploadingField === 'logo_url' ? <span className="block text-xs text-orange-700">Subiendo imagen...</span> : null}
              {config.logo_url ? <img src={config.logo_url} alt="Vista previa del logo" className="h-20 w-20 rounded-full object-cover" /> : null}
            </label>
            <label className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm font-medium text-slate-700">
              Foto de portada
              <input type="file" accept="image/*" onChange={(event) => void handleUpload('portada_url', event.target.files?.[0] || null)} className="block w-full text-sm" />
              {uploadingField === 'portada_url' ? <span className="block text-xs text-orange-700">Subiendo imagen...</span> : null}
              {config.portada_url ? <img src={config.portada_url} alt="Vista previa de portada" className="h-24 w-full rounded-xl object-cover" /> : null}
            </label>
          </div>
          <button type="button" onClick={saveDatos} disabled={savingConfigSection === 'brand' || Boolean(uploadingField)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-700 px-5 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60">
            {savingConfigSection === 'brand' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar datos'}
          </button>
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
            <div className="admin-qr-surface w-fit rounded-lg bg-white p-3 shadow-inner">
              <QRCodeSVG value={storeUrl} size={112} title="QR de la tienda" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">QR de tu tienda</h3>
              <p className="mt-1 text-xs text-slate-600">Compartí este código para que tus clientes puedan hacer pedidos.</p>
              <p className="mt-2 break-all text-xs text-slate-500">{storeUrl}</p>
            </div>
          </div>
        </div>
      ) : null}

      {selectedTab === 'pagos' ? (
        <div className="space-y-4">
          <div>
            <h3 className="font-semibold text-slate-900">Transferencia bancaria</h3>
            <p className="mt-1 text-sm text-slate-600">El checkout también permite pagos en efectivo. Estos datos se muestran para transferencias.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <input value={config.banco || ''} onChange={(event) => setConfig((prev) => ({ ...prev, banco: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="Banco" aria-label="Banco" />
            <input value={config.titular_nombre || ''} onChange={(event) => setConfig((prev) => ({ ...prev, titular_nombre: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="Titular" aria-label="Titular de la cuenta" />
            <input value={config.titular_cuit || ''} onChange={(event) => setConfig((prev) => ({ ...prev, titular_cuit: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="CUIT / CUIL" aria-label="CUIT o CUIL" />
            <input value={config.alias || ''} onChange={(event) => setConfig((prev) => ({ ...prev, alias: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" placeholder="Alias" aria-label="Alias de transferencia" />
            <input value={config.cbu_cvu || ''} onChange={(event) => setConfig((prev) => ({ ...prev, cbu_cvu: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600 md:col-span-2" placeholder="CBU / CVU" aria-label="CBU o CVU" />
          </div>
          <button type="button" onClick={savePagos} disabled={savingConfigSection === 'bank'} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-700 px-5 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60">
            {savingConfigSection === 'bank' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar pagos'}
          </button>
        </div>
      ) : null}

      {selectedTab === 'horarios' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-sm font-semibold text-slate-900">Estado del local</p><p className="mt-1 text-xs text-slate-600">Controla si los clientes pueden realizar pedidos.</p></div>
            <button type="button" onClick={() => setConfig((prev) => ({ ...prev, abierto: !prev.abierto }))} className={`min-h-11 rounded-full px-4 text-sm font-bold transition ${config.abierto ? 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400' : 'bg-rose-500 text-white hover:bg-rose-400'}`} aria-pressed={Boolean(config.abierto)}>
              {config.abierto ? 'LOCAL ABIERTO' : 'LOCAL CERRADO'}
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-medium text-slate-700">Hora de apertura<input type="time" value={config.hora_apertura || ''} onChange={(event) => setConfig((prev) => ({ ...prev, hora_apertura: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" /></label>
            <label className="space-y-2 text-sm font-medium text-slate-700">Hora de cierre<input type="time" value={config.hora_cierre || ''} onChange={(event) => setConfig((prev) => ({ ...prev, hora_cierre: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-orange-600" /></label>
          </div>
          <button type="button" onClick={saveHorarios} disabled={savingConfigSection === 'hours'} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-700 px-5 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60">
            {savingConfigSection === 'hours' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar horarios'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function AdminPanel() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Pedido[]>([]);
  const ordersRef = useRef<Pedido[]>([]);
  const [assignDriverSelection, setAssignDriverSelection] = useState<Record<string, string>>({});
  const [assigningDriverOrders, setAssigningDriverOrders] = useState<Record<string, boolean>>({});
  const [readyToDispatchOrders, setReadyToDispatchOrders] = useState<Record<string, boolean>>({});
  const [config, setConfig] = useState<TiendaConfig>(initialConfig);
  const [pointsRequiredInput, setPointsRequiredInput] = useState(String(initialConfig.puntos_requeridos));
  const [categories, setCategories] = useState<Categoria[]>([]);
  const [products, setProducts] = useState<Producto[]>([]);
  const [repartidores, setRepartidores] = useState<Repartidor[]>([]);
  const [showOrdersModal, setShowOrdersModal] = useState(false);
  const [historyFilters, setHistoryFilters] = useState({ search: '', fechaDesde: '', fechaHasta: '', estado: '' });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLimit] = useState(20);
  const [historyCount, setHistoryCount] = useState<number | null>(null);
  const [historyData, setHistoryData] = useState<Pedido[]>([]);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedTicketOrder, setSelectedTicketOrder] = useState<Pedido | null>(null);
  const [pendingTicketDispatch, setPendingTicketDispatch] = useState<Pedido | null>(null);
  const [pulse, setPulse] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersLoadError, setOrdersLoadError] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => window.localStorage.getItem('admin_order_sound_enabled') !== 'false');
  const [testingNotification, setTestingNotification] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [ordersFocusSignal, setOrdersFocusSignal] = useState(0);
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [activeAdminNav, setActiveAdminNav] = useState('pedidos');
  const [adminView, setAdminView] = useState('pedidos');
  const [localDataTab, setLocalDataTab] = useState<'datos' | 'pagos' | 'horarios'>('datos');
  const [productFormRevision, setProductFormRevision] = useState(0);
  const orderAudioRef = useRef<HTMLAudioElement | null>(null);
  const statusChangeAudioRef = useRef<HTMLAudioElement | null>(null);
  const recentStatusSoundsRef = useRef<Map<string, { status: EstadoPedido; playedAt: number }>>(new Map());
  const returnToHistoryAfterTicketRef = useRef(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    pedidos: true,
    productos: true,
    comercio: false,
    local: false,
    puntos: false,
    categorias: false,
    configuracion: false,
  });
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [newCategory, setNewCategory] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [categorySaving, setCategorySaving] = useState(false);
  const editingCategoryInputRef = useRef<HTMLInputElement | null>(null);
  const [newProduct, setNewProduct] = useState<ProductFormState>({ nombre: '', descripcion: '', precio: '', categoria_id: '', imagen_url: '', disponible: true, variantes: [] });
  const [editingProduct, setEditingProduct] = useState<Partial<Producto> | null>(null);
  const [newDriver, setNewDriver] = useState({ nombre: '', telefono: '', estado: 'disponible' as Repartidor['estado'] });
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null);
  const [editingDriver, setEditingDriver] = useState<Partial<Repartidor>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [portadaFile, setPortadaFile] = useState<File | null>(null);
  const [editingProductFile, setEditingProductFile] = useState<File | null>(null);
  const [variantImageFiles, setVariantImageFiles] = useState<Record<string, File>>({});
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [currentProductImage, setCurrentProductImage] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [savingConfigSection, setSavingConfigSection] = useState<'brand' | 'bank' | 'hours' | 'game' | null>(null);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [driverForm, setDriverForm] = useState({ nombre: '', telefono: '', usuario: '', pin: '' });
  const [todayMetrics, setTodayMetrics] = useState<TodayMetrics>({ ventasHoy: 0, ventasAyer: 0, pedidosHoy: 0, pedidosAyer: 0, entregadosHoy: 0, weeklySales: [] });
  const savedPointsSettingsRef = useRef({
    puntos_juego_activo: initialConfig.puntos_juego_activo,
    puntos_requeridos: initialConfig.puntos_requeridos,
    puntos_premio_producto_id: initialConfig.puntos_premio_producto_id,
  });
  const soundEnabledRef = useRef(soundEnabled);
  ordersRef.current = orders;

  useEffect(() => {
    document.title = config.nombre ? `${config.nombre} | Admin` : 'ComandasYa | Admin';
  }, [config.nombre]);

  useEffect(() => {
    setPointsRequiredInput(String(config.puntos_requeridos ?? 100));
  }, [config.puntos_requeridos]);

  useEffect(() => {
    if (editingCategoryId) {
      editingCategoryInputRef.current?.focus();
      editingCategoryInputRef.current?.select();
    }
  }, [editingCategoryId]);

  useEffect(() => {
    if (!moreOpen && !editingCategoryId) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [moreOpen, editingCategoryId]);

  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    window.localStorage.setItem('admin_order_sound_enabled', String(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    const audio = new Audio('/sounds/notificacion.mp3');
    audio.preload = 'auto';
    audio.volume = 0.8;
    audio.load();
    orderAudioRef.current = audio;

    const unlockAlerts = () => {
      if (!audio || audio.error || audio.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      audio.muted = true;
      void audio.play().then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        window.removeEventListener('pointerdown', unlockAlerts);
        window.removeEventListener('keydown', unlockAlerts);
      }).catch((error: unknown) => {
        audio.muted = false;
        console.error('No se pudo habilitar el audio de pedidos:', error);
      });
    };
    window.addEventListener('pointerdown', unlockAlerts);
    window.addEventListener('keydown', unlockAlerts);

    return () => {
      window.removeEventListener('pointerdown', unlockAlerts);
      window.removeEventListener('keydown', unlockAlerts);
      audio.pause();
      orderAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const audio = new Audio('/sounds/carrusel.mp3');
    audio.preload = 'auto';
    audio.volume = 0.5;
    audio.load();
    statusChangeAudioRef.current = audio;

    const unlockStatusAudio = () => {
      if (audio.error || audio.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      audio.muted = true;
      void audio.play().then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        window.removeEventListener('pointerdown', unlockStatusAudio);
        window.removeEventListener('keydown', unlockStatusAudio);
      }).catch((error: unknown) => {
        audio.muted = false;
        console.error('No se pudo habilitar el audio de cambios de estado:', error);
      });
    };
    window.addEventListener('pointerdown', unlockStatusAudio);
    window.addEventListener('keydown', unlockStatusAudio);

    return () => {
      window.removeEventListener('pointerdown', unlockStatusAudio);
      window.removeEventListener('keydown', unlockStatusAudio);
      audio.pause();
      statusChangeAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    const permissionRequested = window.localStorage.getItem('admin_notification_permission_requested');
    if (permissionRequested) return;
    window.localStorage.setItem('admin_notification_permission_requested', 'true');
    void Notification.requestPermission().catch((error) => {
      console.error('No se pudo solicitar permiso para notificaciones:', error);
    });
  }, []);

  const fetchStoreConfig = async () => {
    const { data, error } = await supabase.from('tienda_config').select('id,nombre,descripcion,subtitulo,direccion,telefono,logo_url,portada_url,banco,titular_nombre,titular_cuit,cbu_cvu,alias,abierto,hora_apertura,hora_cierre,puntos_juego_activo,puntos_requeridos,puntos_premio_producto_id').eq('id', 'store').single();
    if (error && error.code !== 'PGRST116') {
      console.error('Error leyendo tienda_config:', error);
      return;
    }
    if (data) {
      const nextConfig = normalizeTiendaConfig(data);
      setConfig(nextConfig);
      setPointsRequiredInput(String(nextConfig.puntos_requeridos));
      savedPointsSettingsRef.current = {
        puntos_juego_activo: nextConfig.puntos_juego_activo,
        puntos_requeridos: nextConfig.puntos_requeridos,
        puntos_premio_producto_id: nextConfig.puntos_premio_producto_id,
      };
    }
  };

  const fetchProductos = async () => {
    const { data, error } = await supabase.from('productos').select('*').order('created_at', { ascending: false });
    if (error) {
      console.error('Error leyendo productos:', error);
      return;
    }
    console.log('Productos encontrados:', data);
    setProducts(data || []);
  };

  const fetchCategorias = async () => {
    const { data, error } = await supabase.from('categorias').select('*').order('orden', { ascending: true });
    if (error) {
      console.error('Error leyendo categorias:', error);
      return;
    }
    setCategories((data || []).map((category) => ({ ...category, nombre: normalizeCategoryName(category.nombre) })));
  };

  const fetchAdminData = async () => {
    const [{ data: catData, error: catErr }, { data: prodData, error: prodErr }] = await Promise.all([
      supabase.from('categorias').select('*').order('orden', { ascending: true }),
      supabase.from('productos').select('*, categorias(*)').order('created_at', { ascending: false }),
    ]);

    if (!catErr && catData) {
      setCategories(catData.map((category) => ({ ...category, nombre: normalizeCategoryName(category.nombre) })));
    } else if (catErr) {
      console.error('Error leyendo categorias:', catErr);
    }

    if (!prodErr && prodData) {
      setProducts(prodData as Producto[]);
    } else if (prodErr) {
      console.error('Error leyendo productos:', prodErr);
    }
  };

  const loadAllData = async () => {
    const [resConfig, resCats, resProds] = await Promise.all([
      supabase.from('tienda_config').select('*').eq('id', 'store').maybeSingle(),
      supabase.from('categorias').select('*').order('orden', { ascending: true }),
      supabase.from('productos').select('*, categorias(*)').order('created_at', { ascending: false }),
    ]);

    if (resConfig.data) {
      const nextConfig = normalizeTiendaConfig(resConfig.data);
      setConfig(nextConfig);
      setPointsRequiredInput(String(nextConfig.puntos_requeridos));
      savedPointsSettingsRef.current = {
        puntos_juego_activo: nextConfig.puntos_juego_activo,
        puntos_requeridos: nextConfig.puntos_requeridos,
        puntos_premio_producto_id: nextConfig.puntos_premio_producto_id,
      };
    }
    if (resCats.data) setCategories((resCats.data as Categoria[]).map((category) => ({ ...category, nombre: normalizeCategoryName(category.nombre) })));
    if (resProds.data) setProducts(resProds.data as Producto[]);
  };

  const refreshOrders = async () => {
    try {
      const pedidos = await pedidosService.getPedidosForAdmin();
      setOrders(pedidos);
      setOrdersLoadError(false);
    } catch (error) {
      console.error('Error cargando pedidos:', error);
      setOrdersLoadError(true);
      toast.error('No se pudieron cargar los pedidos');
    } finally {
      setOrdersLoading(false);
    }
  };

  const playStatusChangeSound = (orderId: string, nextStatus: EstadoPedido) => {
    if (!soundEnabledRef.current) return;
    const now = Date.now();
    recentStatusSoundsRef.current.forEach((sound, id) => {
      if (now - sound.playedAt >= 1500) recentStatusSoundsRef.current.delete(id);
    });
    const previousSound = recentStatusSoundsRef.current.get(orderId);
    if (previousSound?.status === nextStatus && now - previousSound.playedAt < 1500) return;
    recentStatusSoundsRef.current.set(orderId, { status: nextStatus, playedAt: now });
    const audio = statusChangeAudioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    audio.volume = 0.5;
    void audio.play().catch((error) => {
      console.warn('No se pudo reproducir el sonido del cambio de estado:', error);
    });
  };

  // --- Historial avanzado modal helpers (moved inside component)
  const loadHistory = async (page = 1, overrideFilters?: Partial<typeof historyFilters>) => {
    setHistoryLoading(true);
    try {
      const pageNum = Math.max(1, Number(page || 1));
      let from = (pageNum - 1) * historyLimit;
      const filters = { ...historyFilters, ...(overrideFilters || {}) };

      if (historyCount && typeof historyCount === 'number') {
        const lastPage = Math.max(1, Math.ceil(historyCount / historyLimit));
        if (pageNum > lastPage) {
          page = lastPage;
          from = (page - 1) * historyLimit;
        }
      }

      const fechaDesdeRaw = typeof filters.fechaDesde === 'string' ? filters.fechaDesde.trim() : '';
      const fechaHastaRaw = typeof filters.fechaHasta === 'string' ? filters.fechaHasta.trim() : '';
      const fechaDesdeParam = fechaDesdeRaw ? `${fechaDesdeRaw}T00:00:00.000Z` : null;
      const fechaHastaParam = fechaHastaRaw ? `${fechaHastaRaw}T23:59:59.999Z` : null;

      const searchParam = typeof filters.search === 'string' && filters.search.trim() ? filters.search.trim() : null;
      const estadoParam = typeof filters.estado === 'string' && filters.estado.trim() && filters.estado.toLowerCase() !== 'todos' ? filters.estado.trim() : null;

      const { pedidos, count } = await pedidosService.obtenerHistorialAvanzado({
        page: page || pageNum,
        limit: historyLimit,
        search: searchParam,
        fechaDesde: fechaDesdeParam,
        fechaHasta: fechaHastaParam,
        estado: estadoParam,
      } as any);

      setHistoryData(pedidos || []);
      setHistoryCount(count ?? null);
      setHistoryPage(page || pageNum);
      clearSelectedOrders();
    } catch (err) {
      console.error('Error cargando historial:', err);
      toast.error('No se pudo cargar historial de pedidos');
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleChangeHistoryFilter = (changes: Partial<typeof historyFilters>, reload = false) => {
    if (changes.estado === 'completados') {
      changes = { ...changes, estado: 'completado' };
    }
    setHistoryFilters((prev) => {
      const next = { ...prev, ...(changes as any) };
      if (reload) {
        void loadHistory(1, next);
      }
      return next;
    });
  };

  const visibleOrderIds = historyData.map((order) => order.id).filter(Boolean) as string[];
  const allOrdersSelected = visibleOrderIds.length > 0 && visibleOrderIds.every((id) => selectedOrderIds.includes(id));

  const toggleSelectAllOrders = () => {
    if (!visibleOrderIds.length) return;
    if (allOrdersSelected) {
      setSelectedOrderIds([]);
      toast.success('Selección limpiada', { id: 'history-selection' });
    } else {
      setSelectedOrderIds(visibleOrderIds);
      toast.success(`${visibleOrderIds.length} pedidos seleccionados`, { id: 'history-selection' });
    }
  };

  const toggleSelectOrder = (orderId: string) => {
    const isSelected = selectedOrderIds.includes(orderId);
    const nextSelectedOrderIds = isSelected
      ? selectedOrderIds.filter((id) => id !== orderId)
      : [...selectedOrderIds, orderId];
    setSelectedOrderIds(nextSelectedOrderIds);
    const selectionCount = nextSelectedOrderIds.length;
    toast.success(
      selectionCount ? `${selectionCount} ${selectionCount === 1 ? 'pedido seleccionado' : 'pedidos seleccionados'}` : 'Selección limpiada',
      { id: 'history-selection' }
    );
  };

  const clearSelectedOrders = () => setSelectedOrderIds([]);

  const handleDeleteSelectedOrders = async () => {
    if (!selectedOrderIds.length) return;
    if (!confirm(`¿Seguro que querés eliminar ${selectedOrderIds.length} pedidos seleccionados?`)) return;

    try {
      const { deletedCount } = await pedidosService.eliminarPedidos(selectedOrderIds);
      toast.success(`Se eliminaron ${deletedCount} pedidos`);
      clearSelectedOrders();
      void loadTodayMetrics();
      await loadHistory(1);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : 'No se pudo eliminar pedidos seleccionados';
      toast.error(message);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!confirm('¿Seguro que querés eliminar este pedido?')) return;

    try {
      const { deletedCount } = await pedidosService.eliminarPedidos([orderId]);
      toast.success(`Se eliminó ${deletedCount} pedido`);
      clearSelectedOrders();
      void loadTodayMetrics();
      await loadHistory(1);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : 'No se pudo eliminar el pedido';
      toast.error(message);
    }
  };

  // Debounce search term changes to auto-refresh history while typing
  useEffect(() => {
    const term = historyFilters.search || '';
    const handler = setTimeout(() => {
      // trigger search only when typing stops
      void loadHistory(1);
    }, 400);

    return () => clearTimeout(handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyFilters.search]);

  const handleChangeOrderState = async (orderId: string, nextState: EstadoPedido) => {
    try {
      await pedidosService.updatePedido(orderId, { estado: nextState });
      playStatusChangeSound(orderId, nextState);
      toast.success('Estado actualizado');
      void loadTodayMetrics();
      void loadHistory(historyPage);
    } catch (err) {
      console.error(err);
      toast.error('No se pudo actualizar estado');
    }
  };

  const handleArchiveOld = async () => {
    if (!confirm('¿Limpiar el historial antiguo? Esta acción es permanente y eliminará pedidos completados/cancelados de hace más de 6 meses.')) return;
    if (!confirm('Confirmación final: ¿querés eliminar esos pedidos permanentemente?')) return;
    try {
      const months = 6;
      const { data, error } = await pedidosService.archiveOldOrders(months);

      if (error) {
        console.error('Error borrando pedidos antiguos:', error);
        if (error.code === '42501' || String(error.message).toLowerCase().includes('permission')) {
          toast.error('No se pudo limpiar historial: se requieren permisos de DELETE en Supabase o se debe ajustar la política RLS.');
        } else {
          toast.error('No se pudo limpiar historial');
        }
        return;
      }

      const deletedCount = (data || []).length;
      toast.success(`Se eliminaron ${deletedCount} pedidos`);
      void loadTodayMetrics();
      await loadHistory(1);
    } catch (err) {
      console.error(err);
      toast.error('No se pudo limpiar historial');
    }
  };

  useEffect(() => {
    const load = async () => {
      await loadAllData();
      
      // Carga inmediata de repartidores desde Supabase
      const { data: driversData, error: driversError } = await supabase
        .from('repartidores')
        .select('*')
        .order('nombre', { ascending: true });
      
      if (driversError) {
        console.error('Error cargando repartidores:', driversError);
      } else if (driversData) {
        setRepartidores(driversData as Repartidor[]);
      }

      await refreshOrders();
      await loadTodayMetrics();
    };

    void load();

    const ordersChannel = supabase
      .channel('pedidos_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, async (payload) => {
        // eslint-disable-next-line no-console
        console.log('[REALTIME][pedidos_realtime]', payload);
        if (payload.eventType === 'INSERT' && (payload.new as Pedido).estado === 'pendiente') {
          const newOrder = payload.new as Pedido;
          if (soundEnabledRef.current) playAttentionTone();
          const itemSummary = newOrder.items?.map((item) => `${item.nombre} x${item.cantidad || 1}`).join(', ') || 'Pedido sin detalle';
          const notificationTotal = formatCurrency(Number(newOrder.total || 0));
          toast('Nuevo pedido', {
            description: `${newOrder.cliente_nombre || 'Cliente'} · ${notificationTotal}`,
            duration: 3000,
            action: {
              label: 'Ver',
              onClick: () => openOrderInList(newOrder.id),
            },
          });
          if ('Notification' in window && Notification.permission === 'granted') {
            void sendOrderNotification({
              customerName: newOrder.cliente_nombre || 'Cliente',
              total: notificationTotal,
              orderId: newOrder.id,
              url: `${window.location.origin}/admin?pedido=${encodeURIComponent(newOrder.id)}`,
              body: itemSummary,
            }).catch((error: unknown) => {
              console.error('No se pudo mostrar la notificación del sistema:', error);
            });
          }
        }
        if (payload.eventType === 'UPDATE') {
          const updatedOrder = payload.new as Partial<Pedido>;
          const previousOrder = payload.old as Partial<Pedido>;
          const previousStatus = previousOrder.estado
            || ordersRef.current.find((order) => order.id === updatedOrder.id)?.estado;
          if (updatedOrder.id && updatedOrder.estado && previousStatus && previousStatus !== updatedOrder.estado) {
            playStatusChangeSound(updatedOrder.id, updatedOrder.estado);
          }
        }
        await refreshOrders();
        await loadTodayMetrics();
        setPulse(true);
        window.setTimeout(() => setPulse(false), 800);
      })
      .subscribe((status) => {
        // eslint-disable-next-line no-console
        console.log('[REALTIME][pedidos_realtime][status]', status);
      });

    // Suscripción en tiempo real a repartidores
    const driversChannel = supabase
      .channel('repartidores-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'repartidores' }, async (payload) => {
        // eslint-disable-next-line no-console
        console.log('[REALTIME][repartidores-realtime]', payload);
        const { data: driversData } = await supabase.from('repartidores').select('*').order('nombre', { ascending: true });
        if (driversData) {
          setRepartidores(driversData as Repartidor[]);
        }
      })
      .subscribe((status) => {
        // eslint-disable-next-line no-console
        console.log('[REALTIME][repartidores-realtime][status]', status);
      });

    const handleOnline = () => {
      // eslint-disable-next-line no-console
      console.log('[REALTIME] navigator online, refreshing orders and metrics');
      void refreshOrders();
      void loadTodayMetrics();
    };
    window.addEventListener('online', handleOnline);

    const publicChannel = pedidosService.subscribeToPublicAll({
      storeConfig: (nextConfig) => {
        setConfig(normalizeTiendaConfig(nextConfig));
      },
      categories: () => {
        void fetchAdminData();
      },
      products: () => {
        void fetchAdminData();
      },
    });

    return () => {
      void supabase.removeChannel(ordersChannel);
      void supabase.removeChannel(driversChannel);
      void supabase.removeChannel(publicChannel);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const playAttentionTone = () => {
    const preloadedAudio = orderAudioRef.current;
    if (!preloadedAudio) {
      console.error('No se precargó el sonido de pedido nuevo.');
      return;
    }

    preloadedAudio.currentTime = 0;
    preloadedAudio.volume = 0.8;
    void preloadedAudio.play().then(() => {
      console.log('sonando mp3');
    }).catch((error: unknown) => {
      console.error('No se pudo reproducir el sonido de pedido nuevo:', error);
    });
  };

  function openOrderInList(orderId: string) {
    setAdminView('pedidos');
    setActiveAdminNav('pedidos');
    setFocusOrderId(orderId);
    setOrdersFocusSignal((previous) => previous + 1);
    setExpanded((previous) => ({ ...previous, pedidos: true }));
    setMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const sendOrderNotification = async (payload: OrderNotificationPayload & { body?: string }) => {
    const title = 'Nuevo pedido';
    const body = payload.body
      ? `${payload.customerName} - ${payload.body} - ${payload.total}`
      : `${payload.customerName} - ${payload.total}`;
    const data = { url: payload.url, orderId: payload.orderId };

    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready;
      if (registration.active) {
        registration.active.postMessage({
          type: 'SHOW_ORDER_NOTIFICATION',
          notification: { title, body, data },
        });
        return;
      }
    }

    const notification = new Notification(title, {
      body,
      icon: '/icons/admin-192.svg',
      tag: payload.orderId || 'admin-test-notification',
      data,
    });
    notification.onclick = () => {
      notification.close();
      window.focus();
      if (payload.orderId) openOrderInList(payload.orderId);
      else navigate('/admin');
    };
    window.setTimeout(() => notification.close(), 8000);
  };

  const handleTestMobileNotification = async () => {
    if (!('Notification' in window)) {
      toast.error('Este navegador no permite notificaciones. Probá con Chrome en Android.');
      return;
    }

    setTestingNotification(true);
    try {
      let permission = Notification.permission;
      if (permission === 'default') {
        permission = await Notification.requestPermission();
      }
      if (permission !== 'granted') {
        toast.error('Permití las notificaciones para este sitio desde los ajustes de Chrome.');
        return;
      }

      if (soundEnabledRef.current) playAttentionTone();
      await sendOrderNotification({
        customerName: 'Prueba de notificación',
        total: formatCurrency(1000),
        url: `${window.location.origin}/admin`,
      });
      toast.success(soundEnabledRef.current
        ? 'Notificación enviada con sonido.'
        : 'Notificación enviada. El sonido está silenciado.');
    } catch (error) {
      console.error('Error al probar notificación en el celular:', error);
      toast.error('No se pudo enviar la notificación de prueba.');
    } finally {
      setTestingNotification(false);
    }
  };

  useEffect(() => {
    const orderId = new URLSearchParams(window.location.search).get('pedido');
    if (!orderId) return;
    openOrderInList(orderId);
    navigate('/admin', { replace: true });
  }, []);

  const handleAdvanceStatus = async (order: Pedido, nextState: EstadoPedido) => {
    await handleStatusChange(order, nextState);
  };

  const filteredProducts = useMemo(() => {
    const normalized = search.toLowerCase().trim();
    return products.filter((producto) => {
      const matchesCategory = selectedCategory === 'all' || (selectedCategory === 'orphan' ? !producto.categoria_id : producto.categoria_id === selectedCategory);
      const matchesSearch = !normalized || producto.nombre.toLowerCase().includes(normalized) || producto.descripcion.toLowerCase().includes(normalized);
      return matchesCategory && matchesSearch;
    });
  }, [products, search, selectedCategory]);

  const loadTodayMetrics = async () => {
    try {
      const { data, error } = await supabase
        .from('pedidos')
        .select('id,total,estado,created_at');

      if (error) throw error;
      setTodayMetrics(buildTodayMetrics((data || []) as Array<Pick<Pedido, 'estado' | 'total' | 'created_at'>>));
    } catch (error) {
      console.error('Error cargando métricas del día:', error);
    }
  };

  const ventasHoy = todayMetrics.ventasHoy;
  const pedidosHoy = todayMetrics.pedidosHoy;

  const persistConfig = async (nextConfig: TiendaConfig) => {
    const { error } = await supabase.from('tienda_config').update(
      {
        nombre: nextConfig.nombre,
        descripcion: nextConfig.descripcion,
        subtitulo: nextConfig.subtitulo,
        direccion: nextConfig.direccion,
        telefono: nextConfig.telefono,
        logo_url: nextConfig.logo_url,
        portada_url: nextConfig.portada_url,
        banco: nextConfig.banco,
        titular_nombre: nextConfig.titular_nombre,
        titular_cuit: nextConfig.titular_cuit,
        cbu_cvu: nextConfig.cbu_cvu,
        alias: nextConfig.alias,
        abierto: nextConfig.abierto,
        hora_apertura: nextConfig.hora_apertura,
        hora_cierre: nextConfig.hora_cierre,
        puntos_juego_activo: nextConfig.puntos_juego_activo,
        puntos_requeridos: nextConfig.puntos_requeridos,
        puntos_premio_producto_id: nextConfig.puntos_premio_producto_id,
        updated_at: new Date().toISOString(),
      }
    ).eq('id', 'store');

    if (error) {
      console.error('Error guardando tienda_config:', error);
      throw error;
    }
    return nextConfig;
  };

  const uploadBrandAsset = async (field: 'logo_url' | 'portada_url', file: File | null) => {
    if (!file) return null;
    setUploadingField(field);
    try {
      const publicUrl = await uploadImage(file, 'config');
      setConfig((prev) => ({ ...prev, [field]: publicUrl } as TiendaConfig));
      return publicUrl;
    } finally {
      setUploadingField(null);
    }
  };

  const loadStoreConfigRow = async () => {
    const { data, error } = await supabase.from('tienda_config').select('id,nombre,descripcion,subtitulo,direccion,telefono,logo_url,portada_url,banco,titular_nombre,titular_cuit,cbu_cvu,alias,abierto,hora_apertura,hora_cierre,puntos_juego_activo,puntos_requeridos,puntos_premio_producto_id').eq('id', 'store').maybeSingle();
    if (error) {
      console.error('Error cargando tienda_config actual:', error);
      return null;
    }
    return data as TiendaConfig | null;
  };

  const handleSaveBrandingConfig = async () => {
    setSavingConfigSection('brand');
    try {
      const currentData = await loadStoreConfigRow();
      let finalLogo = currentData?.logo_url || config.logo_url || '';
      let finalPortada = currentData?.portada_url || config.portada_url || '';

      if (logoFile) {
        const uploadedLogo = await uploadImage(logoFile, 'config');
        if (uploadedLogo) finalLogo = uploadedLogo;
      }
      if (portadaFile) {
        const uploadedPortada = await uploadImage(portadaFile, 'config');
        if (uploadedPortada) finalPortada = uploadedPortada;
      }

      const nextConfig = {
        ...config,
        logo_url: finalLogo,
        portada_url: finalPortada,
      } as TiendaConfig;
      await persistConfig(nextConfig);
      setConfig(nextConfig);
      setLogoFile(null);
      setPortadaFile(null);
      await loadAllData();
      toast.success('Datos del local guardados con éxito ✅');
    } catch {
      const message = 'No se pudieron guardar los datos del local';
      toast.error(message);
    } finally {
      setSavingConfigSection(null);
    }
  };

  const handleSaveBankConfig = async () => {
    setSavingConfigSection('bank');
    try {
      const currentData = await loadStoreConfigRow();
      let finalLogo = currentData?.logo_url || config.logo_url || '';
      let finalPortada = currentData?.portada_url || config.portada_url || '';

      if (logoFile) {
        const uploadedLogo = await uploadImage(logoFile, 'config');
        if (uploadedLogo) finalLogo = uploadedLogo;
      }
      if (portadaFile) {
        const uploadedPortada = await uploadImage(portadaFile, 'config');
        if (uploadedPortada) finalPortada = uploadedPortada;
      }

      const nextConfig = {
        ...config,
        logo_url: finalLogo,
        portada_url: finalPortada,
      } as TiendaConfig;
      await persistConfig(nextConfig);
      setConfig(nextConfig);
      setLogoFile(null);
      setPortadaFile(null);
      await loadAllData();
      toast.success('Datos de pago guardados con éxito ✅');
    } catch {
      const message = 'No se pudieron guardar los datos de pago';
      toast.error(message);
    } finally {
      setSavingConfigSection(null);
    }
  };

  const handleSaveStoreHours = async () => {
    setSavingConfigSection('hours');
    try {
      const { data, error } = await supabase
        .from('tienda_config')
        .update({
          abierto: Boolean(config.abierto),
          hora_apertura: config.hora_apertura || null,
          hora_cierre: config.hora_cierre || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', config.id || 'store')
        .select('*')
        .single();

      if (error) throw error;
      if (data) {
        setConfig((prev) => ({
          ...prev,
          abierto: data.abierto,
          hora_apertura: data.hora_apertura,
          hora_cierre: data.hora_cierre,
          updated_at: data.updated_at,
        }));
      }
      toast.success('Horarios y estado del local guardados ✅');
    } catch (error) {
      console.error('Error guardando horarios del local:', error);
      const message = 'No se pudieron guardar los horarios del local';
      toast.error(message);
    } finally {
      setSavingConfigSection(null);
    }
  };

  const handleSavePointsConfig = async () => {
    if (savingConfigSection) return;
    const parsedPointsRequired = Number.parseInt(pointsRequiredInput, 10);
    if (!Number.isFinite(parsedPointsRequired) || parsedPointsRequired < 1) {
      toast.error('Indicá cuántos puntos se necesitan para el premio.');
      return;
    }
    if (config.puntos_juego_activo && !products.some((product) => product.disponible && product.id === config.puntos_premio_producto_id)) {
      toast.error('Elegí un producto disponible para el premio de puntos.');
      return;
    }
    setSavingConfigSection('game');
    try {
      const pointsRequired = Math.floor(parsedPointsRequired);
      const { data, error } = await supabase
        .from('tienda_config')
        .update({
          puntos_juego_activo: Boolean(config.puntos_juego_activo),
          puntos_requeridos: pointsRequired,
          puntos_premio_producto_id: config.puntos_premio_producto_id || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'store')
        .select('*')
        .single();

      if (error) throw error;
      if (data) {
        const nextConfig = normalizeTiendaConfig(data);
        setConfig(nextConfig);
        setPointsRequiredInput(String(nextConfig.puntos_requeridos));
        savedPointsSettingsRef.current = {
          puntos_juego_activo: nextConfig.puntos_juego_activo,
          puntos_requeridos: nextConfig.puntos_requeridos,
          puntos_premio_producto_id: nextConfig.puntos_premio_producto_id,
        };
      }
      toast.success('Configuración de Juegos y Promociones guardada ✅');
    } catch (error) {
      console.error('Error guardando Juegos y Promociones:', error);
      const message = 'No se pudo guardar la configuración de Juegos y Promociones';
      toast.error(message);
    } finally {
      setSavingConfigSection(null);
    }
  };

  const accreditCustomerPoints = async (order: Pedido) => {
    const rawPhone = order.cliente_telefono || '';
    if (!rawPhone.replace(/\D/g, '')) return;
    const phone = normalizeClientPhone(rawPhone);

    const earnedPoints = Math.floor(Number(order.total || 0) * 0.01);
    if (!Number.isFinite(earnedPoints) || earnedPoints <= 0) return;

    const { error } = await supabase
      .from('historial_puntos')
      .insert({ telefono_cliente: phone, puntos: earnedPoints, motivo: 'Puntos por pedido entregado' });
    if (error) throw error;
  };

  const handleCreateCategory = async () => {
    const nombre = normalizeCategoryName(newCategory);
    if (!nombre) {
      toast.error('Ingresá el nombre de la categoría.');
      return;
    }
    setCategorySaving(true);
    try {
      await pedidosService.createCategory({ nombre, orden: categories.length + 1, activa: true });
      setNewCategory('');
      await fetchAdminData();
      toast.success('Categoría guardada');
    } catch (error) {
      console.error('Error creando categoría:', error);
      toast.error('No se pudo guardar la categoría.');
    } finally {
      setCategorySaving(false);
    }
  };

  const handleUpdateCategory = async (id: string, nombre: string) => {
    const normalizedName = normalizeCategoryName(nombre);
    if (!normalizedName) {
      toast.error('Ingresá el nombre de la categoría.');
      return;
    }
    setCategorySaving(true);
    try {
      await pedidosService.updateCategory(id, { nombre: normalizedName });
      await fetchAdminData();
      setEditingCategoryId(null);
      setEditingCategoryName('');
      toast.success('Categoría guardada');
    } catch (error) {
      console.error('Error actualizando categoría:', error);
      toast.error('No se pudo guardar la categoría.');
    } finally {
      setCategorySaving(false);
    }
  };

  const handleMoveCategory = async (category: Categoria, direction: -1 | 1) => {
    const currentIndex = categories.findIndex((item) => item.id === category.id);
    const target = categories[currentIndex + direction];
    if (!target) return;
    try {
      await pedidosService.updateCategory(category.id, { orden: target.orden });
      await pedidosService.updateCategory(target.id, { orden: category.orden });
      await fetchAdminData();
    } catch (error) {
      console.error('Error reordenando categorías:', error);
      toast.error('No se pudo guardar el orden de las categorías.');
      await fetchAdminData();
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await pedidosService.deleteCategory(id);
      await fetchAdminData();
      toast.success('Categoría eliminada');
    } catch (error) {
      console.error('Error eliminando categoría:', error);
      toast.error('No se pudo eliminar la categoría.');
    }
  };

  const handleCreateProduct = async () => {
    if (!newProduct.nombre.trim() || !newProduct.precio || !newProduct.categoria_id) {
      toast.error('Completá nombre, precio y categoría para crear el producto');
      return;
    }

    const precio = Number(newProduct.precio);
    if (Number.isNaN(precio)) {
      toast.error('El precio debe ser un número válido');
      return;
    }

    try {
      setCreatingProduct(true);
      await pedidosService.createProduct({
        nombre: newProduct.nombre.trim(),
        descripcion: newProduct.descripcion,
        precio,
        categoria_id: newProduct.categoria_id,
        imagen_url: newProduct.imagen_url || null,
        disponible: newProduct.disponible,
        variantes: newProduct.variantes,
      });
      setNewProduct({ nombre: '', descripcion: '', precio: '', categoria_id: '', imagen_url: '', disponible: true, variantes: [] });
      await fetchAdminData();
      toast.success('Producto creado con éxito ✅');
    } catch {
      toast.error('No se pudo crear el producto');
    } finally {
      setCreatingProduct(false);
    }
  };

  const resetFormulario = () => {
    setNewProduct({ nombre: '', descripcion: '', precio: '', categoria_id: categories[0]?.id || '', imagen_url: '', disponible: true, variantes: [] });
    setEditingProduct(null);
    setEditingProductId(null);
    setEditingProductFile(null);
    setVariantImageFiles({});
    if (currentProductImage?.startsWith('blob:')) {
      URL.revokeObjectURL(currentProductImage);
    }
    setCurrentProductImage(null);
  };

  const handleNuevoProductoBtn = () => {
    resetFormulario();
  };

  const handleUpdateProduct = async (id: string) => {
    if (!editingProduct) {
      toast.error('No hay producto seleccionado para editar');
      return;
    }
    if (!editingProduct.nombre || !String(editingProduct.nombre).trim()) {
      toast.error('Completá el nombre del producto');
      return;
    }
    if (!editingProduct.categoria_id) {
      toast.error('Seleccioná una categoría');
      return;
    }

    const precioNum = Number(editingProduct.precio);
    if (!Number.isFinite(precioNum)) {
      toast.error('El precio debe ser un número válido');
      return;
    }

    const updates: Partial<Producto> = {
      nombre: String(editingProduct.nombre).trim(),
      descripcion: editingProduct.descripcion,
      precio: precioNum,
      categoria_id: editingProduct.categoria_id,
      variantes: editingProduct.variantes || [],
      disponible: Boolean(editingProduct.disponible),
      updated_at: new Date().toISOString(),
    };

    if (editingProductFile) {
      setUploadingField('imagen_url');
      try {
        const publicUrl = await uploadImage(editingProductFile, 'productos');
        if (!publicUrl) {
          toast.error('No se pudo subir la nueva imagen');
          return;
        }
        updates.imagen_url = publicUrl;
      } catch (error) {
        console.error('Error subiendo imagen de producto:', error);
        toast.error('No se pudo subir la nueva imagen');
        return;
      } finally {
        setUploadingField(null);
      }
      setEditingProductFile(null);
    } else {
      updates.imagen_url = editingProduct.imagen_url || null;
    }

    try {
      const { error } = await supabase.from('productos').update(updates).eq('id', id);
      if (error) throw error;
      toast.success('Producto actualizado con éxito ✅');
      setEditingProduct(null);
      await fetchAdminData();
    } catch (err) {
      console.error('Error actualizando producto:', err);
      toast.error('No se pudo actualizar el producto');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await pedidosService.deleteProduct(id);
      await fetchAdminData();
      toast.success('Producto eliminado');
    } catch (error) {
      console.error('Error eliminando producto:', error);
      toast.error('No se pudo eliminar el producto');
    }
  };

  const handleSaveProducto = async (e?: React.FormEvent) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    const isEditingLocal = Boolean(editingProductId);
    const active = isEditingLocal ? ({ ...newProduct, ...editingProduct } as ProductFormState & Partial<Producto>) : newProduct;

    if (!active.nombre || !String(active.nombre).trim()) {
      const message = 'Completá el nombre del producto';
      toast.error(message);
      return;
    }
    if (!active.categoria_id) {
      const message = 'Seleccioná una categoría';
      toast.error(message);
      return;
    }
    const precioNum = Number(active.precio);
    if (!Number.isFinite(precioNum)) {
      const message = 'El precio debe ser un número válido';
      toast.error(message);
      return;
    }
    const activeVariants = active.variantes || [];
    if (activeVariants.length > 6) {
      toast.error('Un producto puede tener como máximo 6 variantes.');
      return;
    }
    if (activeVariants.some((variant) => !variant.nombre.trim() || !Number.isFinite(Number(variant.precio)))) {
      toast.error('Completá el nombre y un precio válido para cada variante.');
      return;
    }

    let imageUrl = currentProductImage || active.imagen_url || null;
    if (editingProductFile) {
      setUploadingField('imagen_url');
      try {
        const fileExt = editingProductFile.name.split('.').pop() || 'jpg';
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}.${fileExt}`;
        const filePath = `productos/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('productos')
          .upload(filePath, editingProductFile, { upsert: true });

        if (uploadError) {
          console.error('Error subiendo imagen:', uploadError);
          const message = 'Error al subir la nueva imagen.';
          toast.error(message);
          return;
        }

        const { data: publicUrlData } = supabase.storage
          .from('productos')
          .getPublicUrl(filePath);

        imageUrl = publicUrlData.publicUrl;
      } catch (err) {
        console.error('Error subiendo imagen:', err);
        const message = 'No se pudo subir la imagen';
        toast.error(message);
        return;
      } finally {
        setUploadingField(null);
      }
    }

    const variantsWithPhotos: VarianteProducto[] = [];
    try {
      for (const variant of activeVariants) {
        const file = variantImageFiles[variant.id];
        if (!file) {
          variantsWithPhotos.push(variant);
          continue;
        }

        setUploadingField(`variante:${variant.id}`);
        const photoUrl = await uploadImage(file, 'productos', 'productos');
        if (!photoUrl) {
          toast.error(`No se pudo subir la foto de la variante "${variant.nombre}".`);
          return;
        }
        variantsWithPhotos.push({ ...variant, foto: photoUrl });
      }
    } finally {
      setUploadingField(null);
    }

    const payload: Partial<Producto> = {
      nombre: String(active.nombre).trim(),
      descripcion: active.descripcion || undefined,
      precio: precioNum,
      categoria_id: active.categoria_id || undefined,
      imagen_url: imageUrl,
      variantes: variantsWithPhotos,
      disponible: Boolean(active.disponible),
      updated_at: new Date().toISOString(),
    };

    try {
      if (isEditingLocal && editingProductId) {
        const { error } = await supabase.from('productos').update(payload).eq('id', editingProductId);
        if (error) throw error;
        toast.success('Producto actualizado con éxito ✅');
      } else {
        const { error } = await supabase.from('productos').insert([payload]);
        if (error) throw error;
        toast.success('Producto creado con éxito ✅');
      }
      resetFormulario();
      setEditingProductFile(null);
      await loadAllData();
      setAdminView('productos');
      setProductFormRevision((revision) => revision + 1);
    } catch (err: any) {
      console.error('Error guardando producto:', err);
      const message = `No se pudo guardar el producto: ${err.message || 'Error desconocido'}`;
      toast.error(message);
    }
  };

  const handleToggleProduct = async (product: Producto, value: boolean) => {
    await pedidosService.updateProduct(product.id, { disponible: value });
    setProducts(await pedidosService.getProducts());
  };

  const refreshRepartidores = async () => {
    const { data, error } = await supabase.from('repartidores').select('*').order('nombre', { ascending: true });
    if (error) {
      console.error('Error cargando repartidores:', error);
      return;
    }
    setRepartidores((data || []) as Repartidor[]);
  };

  const handleCreateDriver = async (driver: Partial<Repartidor>) => {
    const payload = {
      ...driver,
      activo: driver.activo ?? true,
      estado: driver.estado || 'disponible',
    };

    const { error } = await supabase.from('repartidores').insert([payload]).select().single();

    if (error) {
      console.error('Error creando repartidor:', error);
      throw error;
    }

    await refreshRepartidores();
  };

  const handleUpdateDriver = async (id: string, updates: Partial<Repartidor>) => {
    const { data, error } = await supabase
      .from('repartidores')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error actualizando repartidor:', error);
      throw error;
    }

    if (data) {
      await refreshRepartidores();
    }
  };

  const handleDeleteDriver = async (id: string) => {
    const { error } = await supabase
      .from('repartidores')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error eliminando repartidor:', error);
      throw error;
    }

    await refreshRepartidores();
  };

  const handleUpload = async (field: 'logo_url' | 'portada_url' | 'imagen_url', file: File | null) => {
    if (!file) return;
    if (field === 'imagen_url') {
      setUploadingField(field);
      try {
        const publicUrl = await uploadImage(file, 'imagenes');
        if (!publicUrl) {
          const message = 'No se pudo subir la imagen';
          toast.error(message);
          return;
        }
        if (editingProduct?.id) {
          setEditingProduct((prev) => ({ ...prev, imagen_url: publicUrl } as Partial<Producto>));
        } else {
          setNewProduct((prev) => ({ ...prev, imagen_url: publicUrl }));
        }
        toast.success('Imagen lista para guardar ✅');
      } catch {
        const message = 'No se pudo subir la imagen';
        toast.error(message);
      } finally {
        setUploadingField(null);
      }
      return;
    }

    if (field === 'logo_url') {
      setLogoFile(file);
    } else if (field === 'portada_url') {
      setPortadaFile(file);
    }

    const previewUrl = URL.createObjectURL(file);
    setConfig((prev) => ({ ...prev, [field]: previewUrl } as TiendaConfig));
    toast.success('Archivo seleccionado. Guardá para subirlo al guardar identidad.');
  };

  const handleStatusChange = async (order: Pedido, next: EstadoPedido) => {
    const original = orders.find((item) => item.id === order.id);
    const optimistic = { ...order, estado: next, updated_at: new Date().toISOString() };
    setOrders((prev) => prev.map((item) => (item.id === order.id ? optimistic : item)));

    try {
      await pedidosService.updatePedido(order.id, { estado: next });
      playStatusChangeSound(order.id, next);
      void loadTodayMetrics();
      const isDeliveredTransition = next === 'entregado' || next === 'completado';
      const wasAlreadyDelivered = order.estado === 'entregado' || order.estado === 'completado';
      if (isDeliveredTransition && !wasAlreadyDelivered) {
        try {
          await accreditCustomerPoints(order);
        } catch (pointsError) {
          console.error('Error acreditando puntos del cliente:', pointsError);
          toast.error('Estado actualizado, pero no se pudieron acreditar los puntos');
        }
        return;
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Error detallado de Supabase:', error);
      toast.error(`No se pudo actualizar el estado: ${errorMessage}`);
      if (original) {
        setOrders((prev) => prev.map((item) => (item.id === order.id ? original : item)));
      }
    }
  };

  const handleAssignDriver = async (order: Pedido, repartidorId: string) => {
    if (!repartidorId) return;
    const driver = repartidores.find((item) => item.id === repartidorId);
    setAssigningDriverOrders((previous) => ({ ...previous, [order.id]: true }));
    try {
      await pedidosService.updatePedido(order.id, { repartidor_id: repartidorId });
      setOrders((previous) => previous.map((item) => item.id === order.id
        ? { ...item, repartidor_id: repartidorId, repartidor_nombre: driver?.nombre || null, updated_at: new Date().toISOString() }
        : item));
      setReadyToDispatchOrders((previous) => {
        const next = { ...previous };
        delete next[order.id];
        return next;
      });
      toast.success('Repartidor asignado. Imprimí el ticket antes de enviarlo.');
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Error detallado de Supabase:', error);
      toast.error(`No se pudo asignar el repartidor: ${errorMessage}`);
      setAssignDriverSelection((previous) => {
        const next = { ...previous };
        delete next[order.id];
        return next;
      });
    } finally {
      setAssigningDriverOrders((previous) => {
        const next = { ...previous };
        delete next[order.id];
        return next;
      });
    }
  };

  const handleAssignAndSend = async (order: Pedido, repartidorId: string): Promise<boolean> => {
    if (!repartidorId) {
      toast.error('Elegí un repartidor para enviar el pedido');
      return false;
    }

    const driver = repartidores.find((item) => item.id === repartidorId);
    const original = orders.find((item) => item.id === order.id);
    const optimistic = {
      ...order,
      repartidor_id: repartidorId,
      repartidor_nombre: driver?.nombre || null,
      estado: 'en_camino' as EstadoPedido,
      updated_at: new Date().toISOString(),
    };

    setOrders((prev) => prev.map((item) => (item.id === order.id ? optimistic : item)));
    try {
      await pedidosService.updatePedido(order.id, {
        estado: 'en_camino',
        repartidor_id: repartidorId,
      });
      playStatusChangeSound(order.id, 'en_camino');
      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Error detallado de Supabase:', error);
      toast.error(`No se pudo asignar el repartidor. Revirtiendo... ${errorMessage}`);
      if (original) {
        setOrders((prev) => prev.map((item) => (item.id === order.id ? original : item)));
      }
      return false;
    }
  };

  const handleQuickAssign = async (order: Pedido) => {
    const availableDriver = repartidores.find((driver) => driver.estado === 'disponible');
    if (!availableDriver) {
      toast.error('No hay repartidores disponibles para asignar rápidamente');
      return;
    }

    setAssignDriverSelection((previous) => ({ ...previous, [order.id]: availableDriver.id }));
    await handleAssignDriver(order, availableDriver.id);
  };

  const handlePrepareTicket = (order: Pedido) => {
    if (!order.repartidor_id) {
      toast.error('Asigná un repartidor antes de imprimir el ticket');
      return;
    }
    returnToHistoryAfterTicketRef.current = false;
    setPendingTicketDispatch(order);
    setSelectedTicketOrder(order);
  };

  const closeTicketPreview = () => {
    setPendingTicketDispatch(null);
    setSelectedTicketOrder(null);
    if (returnToHistoryAfterTicketRef.current) {
      returnToHistoryAfterTicketRef.current = false;
      setShowOrdersModal(true);
      void loadHistory(historyPage);
    }
  };

  const handlePrintTicket = () => {
    const orderToDispatch = pendingTicketDispatch;
    const onAfterPrint = () => {
      window.removeEventListener('afterprint', onAfterPrint);
      if (orderToDispatch?.repartidor_id) {
        setReadyToDispatchOrders((previous) => ({ ...previous, [orderToDispatch.id]: true }));
      }
      closeTicketPreview();
    };

    window.addEventListener('afterprint', onAfterPrint, { once: true });
    try {
      window.print();
    } catch (error) {
      window.removeEventListener('afterprint', onAfterPrint);
      console.error('No se pudo abrir la ventana de impresión:', error);
      toast.error('No se pudo abrir la ventana de impresión');
    }
  };

  const openReprintTicket = (order: Pedido) => {
    returnToHistoryAfterTicketRef.current = true;
    setPendingTicketDispatch(null);
    setSelectedTicketOrder(order);
    setShowOrdersModal(false);
  };

  const handleDispatchOrder = async (order: Pedido) => {
    const driverId = order.repartidor_id;
    if (!driverId) {
      toast.error('Asigná un repartidor antes de enviar el pedido');
      return;
    }
    if (await handleAssignAndSend(order, driverId)) {
      setReadyToDispatchOrders((previous) => {
        const next = { ...previous };
        delete next[order.id];
        return next;
      });
    }
  };

  const getAssignedDriverName = (order: Pedido) => {
    return repartidores.find((driver) => driver.id === order.repartidor_id)?.nombre || 'Sin asignar';
  };

  const isToday = (value: string) => {
    const date = new Date(value);
    const now = new Date();
    return date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  };

  const getTimeElapsed = (createdAt: string): string => {
    const now = new Date();
    const orderTime = new Date(createdAt);
    const diffMs = now.getTime() - orderTime.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 60) return `${diffMins}m`;
    const diffHours = Math.floor(diffMins / 60);
    return `${diffHours}h ${diffMins % 60}m`;
  };

  const toggleSection = (key: string) => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const navigateAdminSection = (view: string, section?: string, navKey?: string) => {
    setAdminView(view);
    setActiveAdminNav(navKey || view);
    if (section) setExpanded((previous) => ({ ...previous, [section]: true }));
    setMoreOpen(false);
    if (view === 'repartidores') {
      setShowDriverModal(true);
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateDriverFromModal = async () => {
    const nombre = driverForm.nombre.trim();
    const telefono = driverForm.telefono.trim();
    const usuario = driverForm.usuario.trim();
    const pin = driverForm.pin.trim();

    if (!nombre || !telefono || !usuario || !pin) {
      toast.error('Completá nombre, teléfono, usuario y PIN');
      return;
    }

    if (!/^\d{4,6}$/.test(pin)) {
      toast.error('El PIN debe tener entre 4 y 6 dígitos numéricos');
      return;
    }

    try {
      await handleCreateDriver({ nombre, telefono, usuario, pin, estado: 'disponible', activo: true });
      setDriverForm({ nombre: '', telefono: '', usuario: '', pin: '' });
      setShowDriverModal(false);
      toast.success('Repartidor agregado');
    } catch {
      toast.error('No se pudo crear el repartidor');
    }
  };

  const handleDeleteDriverFromModal = async (driverId: string) => {
    try {
      await handleDeleteDriver(driverId);
      toast.success('Repartidor eliminado');
    } catch {
      toast.error('No se pudo eliminar el repartidor');
    }
  };

  const handleToggleDriverActive = async (driver: Repartidor) => {
    try {
      await handleUpdateDriver(driver.id, { activo: !driver.activo });
      toast.success(driver.activo ? 'Repartidor desactivado' : 'Repartidor activado');
    } catch {
      toast.error('No se pudo cambiar el estado del repartidor');
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      navigate('/admin/login');
    } catch (error) {
      console.error('Error haciendo logout:', error);
      toast.error('No se pudo cerrar sesión');
    }
  };

  const tiendaInfo = config;
  const idTienda = config?.id || tiendaInfo?.id || '';
  const urlTienda = `${window.location.origin}/`;
  const pendingOrdersCount = orders.filter((order) => order.estado === 'pendiente').length;
  const activeRepartidores = repartidores.filter((driver) => driver.activo !== false && driver.estado !== 'inactivo');
  const weeklySalesTotal = todayMetrics.weeklySales.reduce((sum, entry) => sum + entry.total, 0);
  const weeklySalesMax = Math.max(0, ...todayMetrics.weeklySales.map((entry) => entry.total));
  const weeklySalesPoints = todayMetrics.weeklySales.map((entry, index) => {
    const x = todayMetrics.weeklySales.length > 1 ? (index / (todayMetrics.weeklySales.length - 1)) * 680 + 10 : 350;
    const y = weeklySalesMax ? 76 - (entry.total / weeklySalesMax) * 62 : 76;
    return `${x},${y}`;
  });

  return (
    <div id="admin-dashboard" className="min-h-dvh w-full min-w-0 overflow-x-hidden bg-slate-950 text-slate-100">
      <style>{`
        #admin-dashboard { color: #f8fafc; min-width: 0; max-width: 100%; overflow-x: hidden; touch-action: pan-y; }
        #admin-dashboard button, #admin-dashboard input, #admin-dashboard textarea, #admin-dashboard select, #admin-dashboard img { max-width: 100%; }
        #admin-dashboard button { min-height: 48px; }
        #admin-dashboard button[data-variant-toggle] { min-height: 2.5rem !important; height: 2.5rem; }
        #admin-dashboard button[data-history-print] { width: 2rem; min-width: 2rem; height: 2rem; min-height: 2rem !important; padding: 0.25rem; }
        #admin-dashboard input:not([type="checkbox"]), #admin-dashboard textarea, #admin-dashboard select { font-size: 16px !important; }
        #admin-dashboard [data-admin-nav-target] { scroll-margin-top: 10rem; }
        #admin-dashboard .print-ticket-container { width: 100%; color: #111; }
        #admin-dashboard .ticket-print { font-family: Arial, sans-serif; font-size: 14px; line-height: 1.45; color: #111; }
        #admin-dashboard .ticket-row { display: flex; justify-content: space-between; gap: 8px; margin: 3px 0; }
        #admin-dashboard .ticket-row span:last-child { overflow-wrap: anywhere; text-align: right; }
        #admin-dashboard .ticket-title { font-size: 18px; font-weight: 800; }
        #admin-dashboard .ticket-product-row { display: flex; gap: 5px; font-size: 14px; }
        #admin-dashboard .ticket-product-name { min-width: 0; flex: 1; overflow-wrap: anywhere; }
        #admin-dashboard .ticket-product-total { white-space: nowrap; }
        @media (max-width: 1023px) {
        #admin-dashboard { padding-bottom: calc(5.5rem + env(safe-area-inset-bottom)); }
        #admin-dashboard [data-admin-nav-target] { scroll-margin-top: 11rem; }
        }
        @media screen {
          .print-only { display: none; }
        }

        @media print {
          @page { size: 80mm auto; margin: 0; }
          body * { visibility: hidden !important; }
          .print-ticket-container, .print-ticket-container * { visibility: visible !important; }
          .print-ticket-container { display: block !important; position: absolute !important; left: 0 !important; top: 0 !important; width: 80mm !important; min-height: 0 !important; padding: 4mm !important; margin: 0 !important; background: white !important; color: black !important; font-family: 'Courier New', Courier, monospace !important; box-sizing: border-box !important; }
          .print-ticket-copy { break-inside: avoid !important; page-break-inside: avoid !important; }
          .print-ticket-copy-label { margin: 0 0 10px !important; font-size: 20px !important; font-weight: 900 !important; text-align: center !important; }
          .print-ticket-separator { margin: 14px 0 !important; border-top: 1px dashed black !important; padding-top: 8px !important; font-size: 12px !important; line-height: 1 !important; text-align: center !important; white-space: nowrap !important; }
          .ticket-print { width: 100% !important; font-size: 12px !important; color: black !important; }
          .ticket-header, .ticket-section, .ticket-footer { margin-bottom: 10px !important; }
          .ticket-title { font-size: 18px !important; font-weight: 700 !important; margin-bottom: 4px !important; }
          .ticket-subtitle { font-size: 12px !important; margin-bottom: 4px !important; text-transform: uppercase !important; letter-spacing: 0.1em !important; }
          .ticket-meta, .ticket-row, .ticket-product-row { font-size: 12px !important; line-height: 1.35 !important; }
          .ticket-product-name { display: inline-block !important; width: 60% !important; word-break: break-word !important; }
          .ticket-product-qty, .ticket-product-total { display: inline-block !important; width: 18% !important; text-align: right !important; }
          .ticket-total { font-size: 13px !important; font-weight: 700 !important; }
          .ticket-divider { border-top: 1px dashed black !important; margin: 8px 0 !important; }
          .ticket-notes { white-space: pre-wrap !important; }
          button, a, input, select, textarea, nav, header, footer, .rounded-[32px], .border, .bg-[#07111f] { display: none !important; }
        }
      `}</style>
      <div className="w-full max-w-none min-w-0 px-3 py-3 sm:px-6 sm:py-6 lg:py-5 lg:pr-8 lg:pl-64">
        <div className="min-w-0 rounded-3xl border border-orange-100 bg-white p-4 shadow-xl shadow-slate-900/5 sm:rounded-[32px] sm:p-7">
          <div id="admin-home" className="static -mx-4 -mt-4 border-b border-slate-200 bg-white px-3 pb-2 pt-2 sm:-mx-7 sm:-mt-7 sm:px-7 sm:pb-3 sm:pt-5">
          <div className="flex min-w-0 items-center justify-between gap-2 pb-2 sm:gap-3 sm:pb-3">
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-base font-bold leading-tight text-slate-950 sm:text-lg">ComandasYa · {config.nombre || 'Centro de control'}</h1>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label={soundEnabled ? 'Silenciar sonido de pedidos' : 'Activar sonido de pedidos'}
                aria-pressed={soundEnabled}
                onClick={() => setSoundEnabled((enabled) => !enabled)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-semibold shadow-sm sm:px-3 ${soundEnabled ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-100 text-slate-600'}`}
              >
                {soundEnabled ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                <span className="hidden sm:inline">{soundEnabled ? 'Sonido activo' : 'Sonido silenciado'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleTestMobileNotification()}
                disabled={testingNotification}
                className="hidden min-h-8 items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-800 shadow-sm transition hover:bg-sky-100 sm:inline-flex sm:px-3 sm:text-xs"
              >
                <Smartphone className="h-4 w-4 shrink-0" />
                {testingNotification ? 'Probando...' : 'Probar notificación en celu'}
              </button>
              <button
                type="button"
                onClick={() => { setShowOrdersModal(true); void loadHistory(1); }}
                className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-orange-50 sm:flex"
              >
                <span className="text-lg">📜</span>
                Gestión de Pedidos
              </button>
              <div className={`flex min-h-8 items-center gap-1 rounded-full border border-slate-200 px-2 py-1 shadow-sm sm:min-h-12 sm:gap-2 sm:px-4 sm:py-2 ${pulse ? 'bg-amber-50' : 'bg-white'}`}>
                <BellRing className="h-3 w-3 text-amber-600 sm:h-4 sm:w-4" />
                <span className="text-xs font-medium text-slate-700 sm:text-sm">En vivo</span>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="hidden items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 sm:flex"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:hidden">
            <article id="admin-mobile-sales" className="min-w-0 rounded-2xl border border-amber-400/40 bg-slate-900 px-3 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Ventas hoy</p>
              <p className="mt-1 break-words text-base font-black leading-tight text-white">{formatCurrency(ventasHoy)}</p>
              <p className="mt-1 text-[10px] font-semibold text-slate-400">{pedidosHoy} pedidos</p>
            </article>
            <article className={`admin-new-orders-card flex min-w-0 flex-col justify-between rounded-2xl border px-3 py-3 ${pendingOrdersCount ? 'admin-new-order-pulse' : ''}`}>
              <p className="text-[10px] font-extrabold uppercase tracking-wide">Nuevos pedidos</p>
              <p aria-live="polite" className="mt-1 text-3xl font-black leading-none text-white">{pendingOrdersCount}</p>
              <span className="mt-1 text-[10px] font-semibold">Requieren atención</span>
            </article>
            <button
              type="button"
              onClick={() => {
                setAdminView('pedidos');
                setActiveAdminNav('pedidos');
                setMoreOpen(false);
                setFocusOrderId(null);
                setOrdersFocusSignal((previous) => previous + 1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              data-primary-action
              className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-orange-700 px-3 py-2 text-sm font-extrabold text-white shadow-sm transition hover:bg-orange-800"
            >
              <ClipboardList className="h-4 w-4" />
              ATENDER PEDIDOS NUEVOS
            </button>
          </div>
          <section aria-label="Resumen operativo" className="mt-4 hidden grid-cols-3 gap-3 sm:grid">
            {[
              { label: 'Ventas hoy', value: formatCurrency(todayMetrics.ventasHoy), delta: todayMetrics.ventasHoy - todayMetrics.ventasAyer },
              { label: 'Pedidos hoy', value: todayMetrics.pedidosHoy, delta: todayMetrics.pedidosHoy - todayMetrics.pedidosAyer },
              { label: 'Pedidos en curso', value: orders.filter((order) => order.estado === 'en_preparacion' || order.estado === 'en_camino').length, delta: null },
            ].map((metric) => (
              <article key={metric.label} className="admin-metric-card min-w-0 rounded-2xl border px-4 py-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide">{metric.label}</p>
                  {metric.delta === null ? <span className="admin-live-indicator">EN VIVO</span> : (
                    <span className={`flex items-center gap-0.5 text-xs font-bold ${metric.delta > 0 ? 'text-emerald-400' : metric.delta < 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                      {metric.delta > 0 ? <ArrowUpRight className="h-4 w-4" /> : metric.delta < 0 ? <ArrowDownRight className="h-4 w-4" /> : null}
                      {metric.delta > 0 ? '+' : ''}{metric.label === 'Ventas hoy' ? formatCurrency(metric.delta) : metric.delta}
                    </span>
                  )}
                </div>
                <p className="mt-2 break-words text-2xl font-black leading-tight text-white sm:text-4xl">{metric.value}</p>
                {metric.delta !== null ? <p className="mt-1 text-xs text-slate-400">vs. ayer</p> : null}
              </article>
            ))}
          </section>
          </div>

          {showDriverModal ? (
            <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-100 px-3 py-4 sm:px-6 sm:py-6">
              <div className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Gestión de repartidores</p>
                    <p className="text-xs text-slate-400">Agregá, revisá o borrá conductores</p>
                  </div>
                  <button type="button" onClick={() => { setShowDriverModal(false); setAdminView('pedidos'); setActiveAdminNav('pedidos'); }} className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800 text-slate-300">
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Agregar nuevo</p>
                    <div className="space-y-2">
                      <input value={driverForm.nombre} onChange={(e) => setDriverForm((prev) => ({ ...prev, nombre: e.target.value }))} placeholder="Nombre" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none" />
                      <input value={driverForm.telefono} onChange={(e) => setDriverForm((prev) => ({ ...prev, telefono: e.target.value }))} placeholder="Teléfono" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none" />
                      <input value={driverForm.usuario} onChange={(e) => setDriverForm((prev) => ({ ...prev, usuario: e.target.value }))} placeholder="Usuario" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none" />
                      <input value={driverForm.pin} onChange={(e) => setDriverForm((prev) => ({ ...prev, pin: e.target.value.replace(/\D/g, '').slice(0, 6) }))} placeholder="PIN (4-6 dígitos)" inputMode="numeric" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none" />
                      <button type="button" onClick={() => void handleCreateDriverFromModal()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-3 py-2 text-sm font-semibold text-white">
                        <Plus className="h-4 w-4" />
                        Agregar repartidor
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Listado actual</p>
                    <div className="space-y-2">
                      {repartidores.length === 0 ? (
                        <p className="text-sm text-slate-500">No hay repartidores cargados.</p>
                      ) : repartidores.map((driver) => (
                        <div key={driver.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
                          <div>
                            <p className="text-sm font-semibold text-white">{driver.nombre}</p>
                            <p className="text-xs text-slate-400">{driver.telefono || 'Sin teléfono'} • {driver.usuario || 'Sin usuario'}</p>
                            <p className="text-[11px] text-slate-500">{driver.activo === false ? 'Desactivado' : 'Activo'}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => void handleToggleDriverActive(driver)} className="min-h-11 rounded-lg border border-slate-700 px-2 py-1 text-xs font-semibold text-slate-300">
                              {driver.activo === false ? 'Activar' : 'Desactivar'}
                            </button>
                            <button type="button" onClick={() => void handleDeleteDriverFromModal(driver.id)} className="min-h-11 rounded-lg bg-rose-500/15 px-2 py-1 text-xs font-semibold text-rose-300">
                              Borrar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {showOrdersModal ? (
            <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 p-4">
              <div className="w-full max-w-6xl rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-2xl">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Gestión e Historial Avanzado de Pedidos</p>
                    <p className="text-xs text-slate-400">Consultas server-side, filtros y acciones en lote</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setShowOrdersModal(false)} className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800 text-slate-300"><X className="h-4 w-4" /></button>
                  </div>
                </div>

                <div className="mt-4 space-y-4">
                  <section aria-label="Resumen de ventas" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {[
                        { label: 'Ventas Hoy', value: formatCurrency(todayMetrics.ventasHoy) },
                        { label: 'Ventas Semana', value: formatCurrency(weeklySalesTotal) },
                        { label: 'Pedidos Completados', value: todayMetrics.entregadosHoy },
                      ].map((metric) => (
                        <article key={metric.label} className="min-w-0 rounded-lg border border-slate-800 bg-slate-900 px-3 py-3">
                          <p className="break-words text-xs font-bold uppercase tracking-wide text-slate-300">{metric.label}</p>
                          <p className="mt-1 break-words text-base font-black text-amber-300 sm:text-lg">{metric.value}</p>
                        </article>
                      ))}
                    </div>
                    <div className="mt-3 min-w-0">
                      <svg role="img" aria-label="Gráfico de ventas de la semana" viewBox="0 0 700 92" preserveAspectRatio="none" className="h-20 w-full">
                        {[20, 45, 70].map((y) => <line key={y} x1="0" x2="700" y1={y} y2={y} stroke="#2563eb" strokeOpacity="0.4" strokeDasharray="4 7" />)}
                        {weeklySalesPoints.length ? <polyline points={weeklySalesPoints.join(' ')} fill="none" stroke="#d4af37" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /> : null}
                        {weeklySalesPoints.map((point, index) => {
                          const [cx, cy] = point.split(',');
                          return <circle key={todayMetrics.weeklySales[index].date} cx={cx} cy={cy} r="4" fill="#f4d675" stroke="#08111f" strokeWidth="2" />;
                        })}
                      </svg>
                      <div className="grid min-w-0 grid-cols-7 gap-1 text-[10px] sm:text-xs">
                        {todayMetrics.weeklySales.map((entry) => (
                          <span key={entry.date} className="min-w-0 text-center text-slate-300" title={`${entry.day}: ${formatCurrency(entry.total)}`}>
                            <span className="block capitalize">{entry.day}</span><b className="block break-words text-slate-100">{entry.total ? formatCurrency(entry.total) : '—'}</b>
                          </span>
                        ))}
                      </div>
                    </div>
                  </section>

                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { label: 'Nuevos', value: 'pendiente' },
                      { label: 'En Cocina', value: 'en_preparacion' },
                      { label: 'En Camino', value: 'en_camino' },
                      { label: 'Completados', value: 'completado' },
                      { label: 'Cancelado', value: 'cancelado' },
                      { label: 'Todos', value: '' },
                    ].map((filter) => (
                      <button
                        key={filter.value}
                        type="button"
                        onClick={() => handleChangeHistoryFilter({ estado: filter.value }, true)}
                        className={`min-h-11 rounded-full px-3 py-1.5 text-sm font-medium transition ${historyFilters.estado === filter.value ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="relative">
                      <input
                        value={historyFilters.search}
                        onChange={(e) => handleChangeHistoryFilter({ search: e.target.value })}
                        placeholder="Buscar por cliente o dirección"
                        className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 pr-10 text-sm outline-none"
                      />
                      {historyFilters.search ? (
                        <button
                          type="button"
                          onClick={() => handleChangeHistoryFilter({ search: '' })}
                          className="absolute right-1 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-800 text-slate-400 hover:bg-slate-700"
                        >
                          ✕
                        </button>
                      ) : null}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={historyFilters.fechaDesde}
                        onChange={(e) => handleChangeHistoryFilter({ fechaDesde: e.target.value }, true)}
                        className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none"
                      />
                      <input
                        type="date"
                        value={historyFilters.fechaHasta}
                        onChange={(e) => handleChangeHistoryFilter({ fechaHasta: e.target.value }, true)}
                        className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none"
                      />
                    </div>

                    <select
                      value={historyFilters.estado}
                      onChange={(e) => handleChangeHistoryFilter({ estado: e.target.value }, true)}
                      className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none"
                    >
                      <option value="">Todos</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="en_preparacion">En preparación</option>
                      <option value="en_camino">En camino</option>
                      <option value="completado">Completado</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                  </div>

                  {selectedOrderIds.length > 0 ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleDeleteSelectedOrders}
                        className="inline-flex min-h-9 items-center rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                      >
                        🗑️ Eliminar seleccionados ({selectedOrderIds.length})
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="mt-4">
                  <div className="space-y-2 xl:hidden">
                    {historyLoading ? <p className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-center text-sm text-slate-400">Cargando...</p> : null}
                    {!historyLoading && historyData.length === 0 ? <p className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-center text-sm text-slate-400">Sin resultados</p> : null}
                    {!historyLoading ? historyData.map((h) => (
                      <article key={h.id} className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex min-w-0 items-center gap-2 text-sm font-bold text-white">
                            <input
                              type="checkbox"
                              checked={Boolean(h.id && selectedOrderIds.includes(h.id))}
                              onChange={() => h.id && toggleSelectOrder(h.id)}
                              className="h-4 w-4 shrink-0 rounded border-slate-600 bg-slate-950 text-cyan-500"
                            />
                            <span className="truncate">#{h.id?.slice(0, 8)}</span>
                          </label>
                          <span className="shrink-0 text-right text-xs font-bold text-amber-300">{formatCurrency(h.total)}</span>
                        </div>
                        <dl className="mt-2 grid grid-cols-1 gap-y-1 text-xs">
                          <div><dt className="inline text-slate-500">Fecha: </dt><dd className="inline text-slate-200">{new Date(h.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd></div>
                          <div><dt className="inline text-slate-500">Cliente: </dt><dd className="inline break-words text-slate-200">{h.cliente_nombre}</dd></div>
                          <div><dt className="inline text-slate-500">Dirección: </dt><dd className="inline break-words text-slate-200">{h.cliente_direccion}{h.entre_calles ? ` — ${h.entre_calles}` : ''}</dd></div>
                          <div><dt className="inline text-slate-500">Productos: </dt><dd className="inline break-words text-slate-200">{h.items?.map((item) => `${item.cantidad}× ${item.nombre}`).join(', ') || '—'}</dd></div>
                        </dl>
                        <div className="mt-3 flex items-center gap-2">
                          <span className="mr-auto rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-200">{getOrderStatusLabel(h.estado)}</span>
                          <button type="button" onClick={() => openReprintTicket(h)} aria-label={`Reimprimir pedido ${h.id?.slice(0, 8)}`} title="Reimprimir ticket" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-800 px-3 text-slate-200"><Printer className="h-4 w-4" /></button>
                          <select value={h.estado} aria-label={`Cambiar estado del pedido ${h.id?.slice(0, 8)}`} onChange={(e) => void handleChangeOrderState(h.id, e.target.value as EstadoPedido)} className="min-h-11 min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200">
                            <option value="pendiente">Pendiente</option>
                            <option value="en_preparacion">En preparación</option>
                            <option value="en_camino">En camino</option>
                            <option value="completado">Completado</option>
                          </select>
                          <button type="button" onClick={() => h.id && handleDeleteOrder(h.id)} aria-label={`Eliminar pedido ${h.id?.slice(0, 8)}`} className="min-h-11 rounded-lg bg-rose-600 px-3 text-xs text-white">🗑️</button>
                        </div>
                      </article>
                    )) : null}
                  </div>
                  <div className="hidden overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80 xl:block">
                    <table className="w-full table-fixed text-xs">
                      <colgroup>
                        <col className="w-9" /><col className="w-20" /><col className="w-32" /><col className="w-28" />
                        <col className="w-36" /><col className="w-44" /><col className="w-24" /><col className="w-24" /><col className="w-52" />
                      </colgroup>
                      <thead className="text-xs text-slate-400">
                        <tr>
                          <th className="w-12 px-3 py-2 text-left">
                            <input
                              type="checkbox"
                              checked={allOrdersSelected}
                              onChange={toggleSelectAllOrders}
                              className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-500"
                            />
                          </th>
                          <th className="px-3 py-2 text-left">ID</th>
                          <th className="px-3 py-2 text-left">Fecha</th>
                          <th className="px-3 py-2 text-left">Cliente</th>
                          <th className="px-3 py-2 text-left">Dirección</th>
                          <th className="px-3 py-2 text-left">Productos</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-left">Estado</th>
                          <th className="px-3 py-2 text-left">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyLoading ? (
                          <tr><td colSpan={9} className="px-3 py-4 text-center text-slate-400">Cargando...</td></tr>
                        ) : historyData.length === 0 ? (
                          <tr><td colSpan={9} className="px-3 py-4 text-center text-slate-400">Sin resultados</td></tr>
                        ) : historyData.map((h) => (
                          <tr key={h.id} className="border-t border-slate-800">
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={Boolean(h.id && selectedOrderIds.includes(h.id))}
                                onChange={() => h.id && toggleSelectOrder(h.id)}
                                className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-500"
                              />
                            </td>
                            <td className="px-3 py-2 truncate max-w-[120px]">#{h.id?.slice(0,8)}</td>
                            <td className="px-3 py-2">{new Date(h.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                            <td className="truncate px-3 py-2" title={h.cliente_nombre}>{h.cliente_nombre}</td>
                            <td className="truncate px-3 py-2" title={h.cliente_direccion}>{h.cliente_direccion}{h.entre_calles ? ` — ${h.entre_calles}` : ''}</td>
                            <td className="px-3 py-2" title={h.items?.map((item) => `${item.cantidad}× ${item.nombre}`).join(', ')}>
                              <span className="line-clamp-2">{h.items?.map((item) => `${item.cantidad}× ${item.nombre}`).join(', ') || '—'}</span>
                            </td>
                            <td className="px-3 py-2 text-right">{formatCurrency(h.total)}</td>
                            <td className="px-3 py-2">{getOrderStatusLabel(h.estado)}</td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <button type="button" data-history-print onClick={() => openReprintTicket(h)} aria-label={`Reimprimir pedido ${h.id?.slice(0, 8)}`} title="Reimprimir ticket" className="inline-flex items-center justify-center rounded-lg bg-slate-800 text-slate-200"><Printer className="h-4 w-4" /></button>
                                <button type="button" onClick={() => h.id && handleDeleteOrder(h.id)} className="min-h-11 rounded-lg bg-rose-600 px-2 py-1 text-xs text-white hover:bg-rose-500">🗑️</button>
                                <select value={h.estado} onChange={(e) => void handleChangeOrderState(h.id, e.target.value as EstadoPedido)} className="min-h-11 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200">
                                  <option value="pendiente">Pendiente</option>
                                  <option value="en_preparacion">En preparación</option>
                                  <option value="en_camino">En camino</option>
                                  <option value="completado">Completado</option>
                                </select>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button onClick={() => { if (historyPage > 1) { void loadHistory(historyPage - 1); } }} className="min-h-11 rounded-lg border border-slate-700 px-3 py-2 text-sm">Anterior</button>
                      <button onClick={() => { void loadHistory(historyPage + 1); }} className="min-h-11 rounded-lg border border-slate-700 px-3 py-2 text-sm">Siguiente</button>
                    </div>
                    <div className="text-sm text-slate-400">Página {historyPage}{historyCount ? ` de ${Math.max(1, Math.ceil(historyCount / historyLimit))}` : ''}</div>
                  </div>

                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button onClick={() => void loadHistory(1)} className="min-h-11 rounded-lg border border-slate-700 px-3 py-2 text-sm">Actualizar</button>
                    <details className="relative">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-rose-500/40 px-3 py-2 text-sm font-semibold text-rose-200">Acciones avanzadas</summary>
                      <button type="button" onClick={() => void handleArchiveOld()} className="absolute bottom-full right-0 mb-2 min-h-11 w-56 rounded-lg bg-rose-700 px-3 py-2 text-left text-sm font-semibold text-white shadow-xl">
                        Limpiar historial antiguo…
                      </button>
                    </details>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {selectedTicketOrder ? (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
              <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-white">{pendingTicketDispatch ? 'Ticket para el repartidor' : 'Re-imprimir ticket'}</p>
                  <button type="button" aria-label="Cerrar vista previa" onClick={closeTicketPreview} className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800 text-slate-300"><X className="h-4 w-4" /></button>
                </div>
                <div className="mt-3 min-h-0 flex-1 overflow-auto bg-white p-3 text-black print-ticket-container">
                  <div className="print-ticket-copy">
                    <div className="print-ticket-copy-label">COPIA LOCAL</div>
                    <TicketComanda order={selectedTicketOrder} config={config} />
                  </div>
                  <div className="print-ticket-separator">✂ - - - - - - - - - - - - - - - - - - - - -</div>
                  <div className="print-ticket-copy">
                    <div className="print-ticket-copy-label">COPIA CLIENTE</div>
                    <TicketComanda order={selectedTicketOrder} config={config} />
                  </div>
                </div>
                <div className="mt-3 flex shrink-0 gap-3 border-t border-slate-700 pt-3">
                  <button type="button" onClick={closeTicketPreview} className="min-h-12 flex-1 rounded-xl border border-slate-600 px-4 text-sm font-bold text-slate-200">Cancelar</button>
                  <button type="button" onClick={handlePrintTicket} className="min-h-12 flex-[2] rounded-xl bg-amber-400 px-4 text-base font-extrabold text-slate-950">IMPRIMIR</button>
                </div>
              </div>
            </div>
          ) : null}

          <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-200 bg-white shadow-sm lg:flex" aria-label="Navegación del administrador">
            <div className="border-b border-slate-200 px-5 py-5">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange-700">Administración</p>
              <p className="mt-1 truncate text-lg font-extrabold text-slate-950">{config.nombre || 'Tu local'}</p>
            </div>
            <nav className="custom-scrollbar flex-1 space-y-1 overflow-y-auto p-3">
              {[
                { id: 'pedidos', label: 'Pedidos', icon: ClipboardList, target: 'pedidos', section: 'pedidos' },
                { id: 'productos', label: 'Productos', icon: PackageCheck, target: 'productos', section: 'productos' },
                { id: 'repartidores', label: 'Repartidores', icon: Truck, target: 'repartidores' },
                { id: 'puntos', label: 'Club de Puntos', icon: Sparkles, target: 'puntos', section: 'puntos' },
                { id: 'pagos', label: 'Pagos', icon: CircleDollarSign, target: 'datos-local', tab: 'pagos' as const },
                { id: 'horarios', label: 'Horarios', icon: Clock3, target: 'datos-local', tab: 'horarios' as const },
                { id: 'ajustes', label: 'Ajustes', icon: Settings, target: 'datos-local', tab: 'datos' as const },
              ].map(({ id, label, icon: Icon, target, section, tab }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (tab) setLocalDataTab(tab);
                        navigateAdminSection(target, section, id);
                  }}
                  aria-current={activeAdminNav === id ? 'page' : undefined}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${activeAdminNav === id ? 'bg-orange-100 text-orange-800' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                  {id === 'pedidos' && pendingOrdersCount > 0 ? <span className="ml-auto rounded-full bg-red-700 px-2 py-0.5 text-xs font-extrabold text-white">{pendingOrdersCount}</span> : null}
                </button>
              ))}
              <div className="my-3 border-t border-slate-800" />
              <button type="button" onClick={() => navigateAdminSection('categorias', 'categorias', 'categorias')} aria-current={activeAdminNav === 'categorias' ? 'page' : undefined} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${activeAdminNav === 'categorias' ? 'bg-orange-100 text-orange-800' : 'text-slate-700 hover:bg-slate-100'}`}>
                <Tags className="h-4 w-4 shrink-0" />Categorías
              </button>
            </nav>
            <button type="button" onClick={() => void handleLogout()} className="m-3 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-red-700 hover:bg-red-50">
              <LogOut className="h-4 w-4" />Cerrar sesión
            </button>
          </aside>

          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden">
            {moreOpen ? (
              <div className="absolute inset-x-2 bottom-full mb-2 max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                {[
                  { id: 'repartidores', label: 'Repartidores y delivery', icon: Truck, target: 'repartidores' },
                  { id: 'puntos', label: 'Club de Puntos', icon: Sparkles, target: 'puntos', section: 'puntos' },
                  { id: 'pagos', label: 'Pagos', icon: CircleDollarSign, target: 'datos-local', tab: 'pagos' as const },
                  { id: 'horarios', label: 'Horarios', icon: Clock3, target: 'datos-local', tab: 'horarios' as const },
                  { id: 'ajustes', label: 'Ajustes e información del local', icon: Landmark, target: 'datos-local', tab: 'datos' as const },
                  { id: 'categorias', label: 'Categorías', icon: Tags, target: 'categorias', section: 'categorias' },
                ].map(({ id, label, icon: Icon, target, section, tab }) => (
                  <button key={id} type="button" onClick={() => { if (tab) setLocalDataTab(tab); navigateAdminSection(target, section, id); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-orange-50">
                    <Icon className="h-4 w-4 text-slate-600" />{label}
                  </button>
                ))}
                <button type="button" onClick={() => { setMoreOpen(false); setShowOrdersModal(true); void loadHistory(1); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-orange-50">
                  <ClipboardList className="h-4 w-4 text-slate-600" />Gestión e historial de pedidos
                </button>
                <button type="button" onClick={() => { setMoreOpen(false); void handleLogout(); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50">
                  <LogOut className="h-4 w-4" />Cerrar sesión
                </button>
              </div>
            ) : null}
            <nav aria-label="Navegación principal" className="mx-auto grid max-w-xl grid-cols-4 gap-1">
              {[
                { id: 'pedidos', label: 'Pedidos', icon: ClipboardList, target: 'pedidos', section: 'pedidos' },
                { id: 'productos', label: 'Productos', icon: PackageCheck, target: 'productos', section: 'productos' },
              ].map(({ id, label, icon: Icon, target, section }) => (
                <button key={id} type="button" onClick={() => navigateAdminSection(target, section, id)} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold ${activeAdminNav === id ? 'bg-orange-100 text-orange-800' : 'text-slate-600'}`}>
                  <Icon className="h-4 w-4" />{label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setActiveAdminNav('ventas');
                  setShowOrdersModal(true);
                  void loadHistory(1);
                  setMoreOpen(false);
                }}
                aria-current={activeAdminNav === 'ventas' ? 'page' : undefined}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold ${activeAdminNav === 'ventas' ? 'bg-orange-100 text-orange-800' : 'text-slate-600'}`}
              >
                <CircleDollarSign className="h-4 w-4" />Ventas
              </button>
              <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold ${moreOpen ? 'bg-orange-100 text-orange-800' : 'text-slate-600'}`}>
                <MoreHorizontal className="h-4 w-4" />Más
              </button>
            </nav>
          </div>

          {adminView === 'pedidos' ? (
            <section id="admin-section-pedidos" data-admin-nav-target className="mt-6 min-w-0 scroll-mt-24">
              <div className="mb-3">
                <h2 className="text-xl font-bold text-slate-950 sm:text-2xl">Gestión de Pedidos</h2>
                <p className="mt-1 text-sm text-slate-600">{pendingOrdersCount} pedidos nuevos · {pedidosHoy} pedidos hoy · {formatCurrency(ventasHoy)} recaudado</p>
              </div>
              <KanbanOrders orders={orders} repartidores={repartidores} getTimeElapsed={getTimeElapsed} getAssignedDriverName={getAssignedDriverName} handleAdvanceStatus={handleStatusChange} handleAssignDriver={handleAssignDriver} handleQuickAssign={handleQuickAssign} onPrepareTicket={handlePrepareTicket} assigningDriverOrders={assigningDriverOrders} readyToDispatchOrders={readyToDispatchOrders} onDispatchOrder={(order) => void handleDispatchOrder(order)} formatCurrency={formatCurrency} assignDriverSelection={assignDriverSelection} setAssignDriverSelection={setAssignDriverSelection} activeDrivers={activeRepartidores} deliveredToday={todayMetrics.entregadosHoy} openingHours={{ opening: config.hora_apertura || '19:30', closing: config.hora_cierre || '23:00' }} focusNewOrdersSignal={ordersFocusSignal} focusOrderId={focusOrderId} ordersLoading={ordersLoading} ordersError={ordersLoadError} onViewHistory={() => { setShowOrdersModal(true); void loadHistory(1); }} onRetryOrders={() => { setOrdersLoading(true); void refreshOrders(); }} />
            </section>
          ) : null}

              {[
              { key: 'productos', title: 'Mis Productos', icon: Sparkles, content: <ProductSection key={productFormRevision} categories={categories} products={products} filteredProducts={filteredProducts} search={search} selectedCategory={selectedCategory} setSearch={setSearch} setSelectedCategory={setSelectedCategory} newProduct={newProduct} setNewProduct={setNewProduct} editingProduct={editingProduct} setEditingProduct={setEditingProduct} editingProductId={editingProductId} setEditingProductId={setEditingProductId} currentProductImage={currentProductImage} setCurrentProductImage={setCurrentProductImage} editingProductFile={editingProductFile} setEditingProductFile={setEditingProductFile} variantImageFiles={variantImageFiles} setVariantImageFiles={setVariantImageFiles} handleSaveProducto={handleSaveProducto} handleDeleteProduct={handleDeleteProduct} handleToggleProduct={handleToggleProduct} handleUpload={handleUpload} uploadingField={uploadingField} handleNuevoProductoBtn={handleNuevoProductoBtn} /> },
              {
                key: 'datos-local',
                title: 'Datos del local',
                icon: Landmark,
                content: (
                  <StoreDataSection
                    config={config}
                    setConfig={setConfig}
                    selectedTab={localDataTab}
                    setSelectedTab={setLocalDataTab}
                    saveDatos={() => void handleSaveBrandingConfig()}
                    savePagos={() => void handleSaveBankConfig()}
                    saveHorarios={() => void handleSaveStoreHours()}
                    savingConfigSection={savingConfigSection}
                    uploadingField={uploadingField}
                    handleUpload={handleUpload}
                    storeUrl={urlTienda}
                  />
                ),
              },
              {
                key: 'puntos',
                title: '🎮 Juegos y Promociones',
                icon: Sparkles,
                content: (
                  <div className="space-y-8">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminView('pedidos');
                        setActiveAdminNav('pedidos');
                        setMoreOpen(window.matchMedia('(max-width: 1023px)').matches);
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-600 px-4 text-sm font-bold text-slate-200"
                    >
                      <ArrowLeft className="h-4 w-4" /> Atrás
                    </button>
                    <div className="space-y-4">
                      <div className="flex flex-col gap-3 rounded-2xl border border-cyan-900/70 bg-cyan-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-white">Mis Puntos</p>
                          <p className="mt-1 text-xs text-slate-400">Premiá la fidelidad de tus clientes con cada pedido entregado.</p>
                        </div>
                        <button type="button" onClick={() => setConfig((prev) => ({ ...prev, puntos_juego_activo: !prev.puntos_juego_activo }))} className={`rounded-full px-4 py-3 text-sm font-bold transition ${config.puntos_juego_activo ? 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`} aria-pressed={Boolean(config.puntos_juego_activo)}>
                          {config.puntos_juego_activo ? '🟢 JUEGO ACTIVO' : '⚪ JUEGO INACTIVO'}
                        </button>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="space-y-2 text-sm text-slate-300">
                          <span className="block font-medium">Puntos requeridos para el premio</span>
                          <input type="text" inputMode="numeric" value={pointsRequiredInput} onFocus={(event) => {
                            if (event.currentTarget.value === '0') setPointsRequiredInput('');
                          }} onChange={(event) => setPointsRequiredInput(event.target.value.replace(/\D/g, ''))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" />
                        </label>
                        <label className="space-y-2 text-sm text-slate-300">
                          <span className="block font-medium">Producto premio</span>
                          <select value={config.puntos_premio_producto_id || ''} onChange={(event) => setConfig((prev) => ({ ...prev, puntos_premio_producto_id: event.target.value || null }))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20">
                            <option value="">Seleccionar producto</option>
                            {products.filter((product) => product.disponible).map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
                          </select>
                        </label>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => {
                            setConfig((previous) => ({ ...previous, ...savedPointsSettingsRef.current }));
                            setPointsRequiredInput(String(savedPointsSettingsRef.current.puntos_requeridos || 100));
                          }}
                          disabled={savingConfigSection === 'game'}
                          className="min-h-12 rounded-2xl border border-slate-600 px-5 text-sm font-semibold text-slate-200 disabled:opacity-60"
                        >
                          Cancelar
                        </button>
                        <button type="button" onClick={() => void handleSavePointsConfig()} disabled={savingConfigSection === 'game'} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-wait disabled:opacity-70">
                          {savingConfigSection === 'game' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar'}
                        </button>
                      </div>
                    </div>
                    <JuegosPromocionesConfigManager />
                    <div className="border-t border-slate-700 pt-6"><PromotionManager products={products} /></div>
                  </div>
                ),
              },
              {
                key: 'categorias',
                title: '📚 Estructura de secciones (categorías)',
                icon: PackageCheck,
                content: (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <input
                        value={newCategory}
                        onChange={(event) => setNewCategory(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleCreateCategory();
                          }
                        }}
                        className="min-h-12 w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-base outline-none"
                        placeholder="Agregar categoría"
                        aria-label="Agregar categoría"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreateCategory()}
                        disabled={categorySaving}
                        className="min-h-12 w-full rounded-2xl bg-amber-400 px-4 py-3 text-base font-bold text-slate-950 disabled:opacity-60"
                      >
                        {categorySaving ? 'Guardando...' : '+ Agregar categoría'}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {categories.map((category, index) => (
                        <div key={category.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-900/70 px-3 py-3 text-base sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-3">
                            <span aria-hidden="true">{['🍕', '🥟', '🍔'][index % 3]}</span>
                            <span className="break-words font-semibold text-white">{category.nombre}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => void handleMoveCategory(category, -1)} disabled={index === 0} aria-label={`Subir ${category.nombre}`} className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white disabled:opacity-40">
                              <ChevronUp className="h-6 w-6" />
                            </button>
                            <button type="button" onClick={() => void handleMoveCategory(category, 1)} disabled={index === categories.length - 1} aria-label={`Bajar ${category.nombre}`} className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white disabled:opacity-40">
                              <ChevronDown className="h-6 w-6" />
                            </button>
                            <button type="button" onClick={() => { setEditingCategoryId(category.id); setEditingCategoryName(category.nombre); }} className="min-h-12 rounded-full bg-slate-800 px-3 text-sm font-semibold text-white">Editar</button>
                            <button type="button" onClick={() => { void handleDeleteCategory(category.id); }} className="min-h-12 rounded-full bg-rose-500/15 px-3 text-sm font-semibold text-rose-200">Eliminar</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ),
              },
            ].filter((section) => section.key === adminView).map((section) => {
              const Icon = section.icon;
              const iconTone = section.key === 'productos'
                ? 'text-violet-300'
                : section.key === 'datos-local'
                  ? 'text-sky-300'
                  : section.key === 'puntos'
                    ? 'text-amber-300'
                    : section.key === 'categorias'
                      ? 'text-orange-300'
                      : 'text-blue-300';
              return (
                <div key={section.key} id={`admin-section-${section.key}`} data-admin-nav-target className="min-w-0 scroll-mt-24">
                  <div className="mb-4 flex items-center gap-2">
                    <Icon className={`h-5 w-5 shrink-0 ${iconTone}`} />
                    <h2 className="text-xl font-bold text-slate-950 sm:text-2xl">{section.title}</h2>
                  </div>
                  <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-[24px] sm:p-5">{section.content}</div>
                </div>
              );
              })}

          {adminView === 'puntos' ? (
            <div className="mt-4 min-w-0 rounded-2xl border border-slate-700 bg-slate-950 p-3 shadow-sm sm:rounded-[24px] sm:p-5">
              <CartComboManager products={products} categories={categories} />
            </div>
          ) : null}

          {editingCategoryId ? (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-editor-title"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-slate-900 shadow-2xl"
          >
            <div className="min-h-0 overflow-y-auto p-5">
              <h3 id="category-editor-title" className="text-lg font-bold text-white">Editar categoría</h3>
              <label htmlFor="category-name" className="mt-4 block text-sm font-semibold text-slate-200">Nombre completo</label>
              <input
                id="category-name"
                ref={editingCategoryInputRef}
                value={editingCategoryName}
                onChange={(event) => setEditingCategoryName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void handleUpdateCategory(editingCategoryId, editingCategoryName);
                  }
                }}
                className="mt-2 min-h-12 w-full rounded-xl border border-slate-600 bg-slate-950 px-3 text-base text-white outline-none focus:border-amber-400"
              />
            </div>
            <div className="sticky bottom-0 flex shrink-0 gap-3 border-t border-slate-700 bg-slate-900 p-4">
              <button
                type="button"
                onClick={() => { setEditingCategoryId(null); setEditingCategoryName(''); }}
                disabled={categorySaving}
                className="min-h-12 flex-1 rounded-xl border border-slate-600 px-4 text-sm font-bold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleUpdateCategory(editingCategoryId, editingCategoryName)}
                disabled={categorySaving}
                className="min-h-12 flex-1 rounded-xl bg-amber-400 px-4 text-sm font-bold text-slate-950 disabled:opacity-60"
              >
                {categorySaving ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </section>
            </div>
          ) : null}

        </div>
      </div>
    </div>
  );
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}
