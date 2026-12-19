import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BellRing, ChevronDown, ChevronUp, CircleDollarSign, ClipboardList, Home, ImageIcon, Landmark, Loader2, LogOut, MoreHorizontal, Package, PackageCheck, Sparkles, Truck, UserRound, Wallet, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { pedidosService } from '../services/pedidos.service';
import { uploadImage } from '../lib/uploadImage';
import { supabase } from '../lib/supabase';
import { QRCodeSVG } from 'qrcode.react';
import TicketComanda from '../components/admin/TicketComanda';
import KanbanOrders from '../components/admin/KanbanOrders';
import type { Categoria, EstadoPedido, Pedido, Producto, Repartidor, TiendaConfig } from '../types/delivery';

const initialConfig: TiendaConfig = {
  id: 'store',
  nombre: 'Lo de Fiore',
  descripcion: 'Rotisería y Comidas',
  subtitulo: 'Rotisería y Comidas',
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

function normalizeTiendaConfig(raw: any): TiendaConfig {
  if (!raw) return initialConfig;
  return {
    id: raw.id || 'store',
    nombre: raw.nombre || raw.nombre_tienda || raw.nombre_tienda || '',
    descripcion: raw.descripcion || raw.subtitulo || '',
    subtitulo: raw.subtitulo || raw.descripcion || '',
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

const metricCards = [
  { title: 'Ventas hoy', icon: CircleDollarSign },
  { title: 'Pedidos nuevos', icon: BellRing },
  { title: 'Pedidos hoy', icon: ClipboardList },
  { title: 'Ticket promedio', icon: Wallet },
];

type TodayMetrics = {
  ventasHoy: number;
  pedidosHoy: number;
  ticketPromedio: number;
};

const buildTodayMetrics = (pedidos: Array<Pick<Pedido, 'estado' | 'total' | 'created_at'>>): TodayMetrics => {
  const hoyArgentina = new Date().toLocaleDateString('es-AR', { timeZone: 'America/Buenos_Aires' });
  const pedidosDelDia = pedidos.filter((pedido) => {
    const fechaArgentina = new Date(pedido.created_at).toLocaleDateString('es-AR', { timeZone: 'America/Buenos_Aires' });
    return fechaArgentina === hoyArgentina && pedido.estado !== 'cancelado';
  });
  const ventasHoy = pedidosDelDia.reduce((sum, pedido) => sum + Number(pedido.total || 0), 0);
  const pedidosHoy = pedidosDelDia.length;
  const ticketPromedio = pedidosDelDia.length ? Math.round(ventasHoy / pedidosDelDia.length) : 0;

  return { ventasHoy, pedidosHoy, ticketPromedio };
};

  

type ProductFormState = {
  nombre: string;
  descripcion: string;
  precio: string;
  categoria_id: string;
  imagen_url: string;
  disponible: boolean;
};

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
  handleSaveProducto: (e?: React.FormEvent) => Promise<boolean>;
  handleDeleteProduct: (id: string) => Promise<void>;
  handleToggleProduct: (product: Producto, value: boolean) => Promise<void>;
  handleUpload: (field: 'logo_url' | 'portada_url' | 'imagen_url', file: File | null) => Promise<void>;
  uploadingField: string | null;
  handleNuevoProductoBtn: () => void;
};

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
  handleSaveProducto,
  handleDeleteProduct,
  handleToggleProduct,
  handleUpload,
  uploadingField,
  handleNuevoProductoBtn,
}: ProductSectionProps) {
  const [productTab, setProductTab] = useState<'list' | 'create'>('list');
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

  const productEditor = (
    <div className="rounded-2xl border border-cyan-500/25 bg-slate-900/90 p-4 shadow-lg shadow-slate-950/30">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">{formTitle}</p>
          <h3 className="mt-1 text-base font-semibold text-white">{isEditing ? 'Editá el producto seleccionado' : 'Crea un nuevo producto'}</h3>
        </div>
        <button
          type="button"
          onClick={() => {
            handleNuevoProductoBtn();
            setProductTab('list');
          }}
          className="min-h-11 shrink-0 rounded-xl border border-slate-700 px-3 text-sm text-slate-300 transition hover:bg-slate-800"
        >
          Cerrar
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <input
          value={activeProduct.nombre}
          onChange={(e) => updateActiveProduct({ nombre: e.target.value })}
          className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-400"
          placeholder="Nombre"
        />
        <input
          value={activeProduct.precio?.toString() || ''}
          onChange={(e) => updateActiveProduct({ precio: e.target.value })}
          className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-400"
          placeholder="Precio"
        />
        <textarea
          value={activeProduct.descripcion}
          onChange={(e) => updateActiveProduct({ descripcion: e.target.value })}
          className="min-h-24 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-400 sm:col-span-2"
          placeholder="Descripción"
        />
        <select
          value={activeProduct.categoria_id}
          onChange={(e) => updateActiveProduct({ categoria_id: e.target.value })}
          className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-400"
        >
          <option value="">Seleccioná categoría</option>
          {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.nombre}</option>)}
        </select>
        <label className="min-h-11 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-300">
          <input
            type="checkbox"
            checked={Boolean(activeProduct.disponible)}
            onChange={(e) => updateActiveProduct({ disponible: e.target.checked })}
          />
          Disponible
        </label>
        <label className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-slate-300 sm:col-span-2">
          <span className="mb-2 block text-slate-400">Foto del producto</span>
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
            className="w-full text-slate-300"
          />
          {editingProductFile ? <div className="mt-2 text-sm text-slate-300">Archivo seleccionado. Se cargará al guardar.</div> : null}
          {(currentProductImage || activeProduct.imagen_url) ? <img src={currentProductImage || activeProduct.imagen_url} alt="Preview producto" className="mt-3 h-24 w-24 rounded-xl bg-slate-900 object-contain" /> : null}
        </label>
        <button
          onClick={async (e) => {
            if (await handleSaveProducto(e)) setProductTab('list');
          }}
          className="theme-button min-h-11 w-full px-4 py-3 text-sm sm:col-span-2"
        >
          {isEditing ? 'Guardar cambios' : 'Crear producto'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/50">
        <div className="flex gap-2 border-b border-slate-800 p-3">
          <button type="button" onClick={() => setProductTab('list')} aria-pressed={productTab === 'list'} className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold ${productTab === 'list' ? 'bg-cyan-600 text-white' : 'bg-white text-slate-600'}`}>
            Mis Productos
          </button>
          <button
            type="button"
            onClick={() => {
              if (productTab !== 'create') handleNuevoProductoBtn();
              setProductTab('create');
            }}
            aria-pressed={productTab === 'create'}
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold ${productTab === 'create' ? 'bg-cyan-600 text-white' : 'bg-white text-slate-600'}`}
          >
            Crear Nuevo
          </button>
        </div>
        <div>
          <div className="min-h-0">
            <div className="max-h-[68dvh] overflow-y-auto border-t border-slate-800">
              <div className={`${productTab === 'list' ? 'sticky top-0 z-10' : 'hidden'} border-b border-slate-800 bg-slate-950/95 p-3 shadow-md shadow-slate-950/30 backdrop-blur`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Mis Productos · {filteredProducts.length}</h2>
                    <p className="text-xs text-slate-400">Buscá, filtrá y editá el catálogo</p>
                  </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-[1.3fr_0.7fr]">
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-cyan-400"
                    placeholder="Buscar producto..."
                  />
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-400"
                  >
                    <option value="all">Todas las categorías</option>
                    <option value="orphan">Sin categoría</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>{category.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              {productTab === 'create' ? productEditor : (
              <div className="space-y-2 p-3">
                {filteredProducts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/80 p-4 text-sm text-slate-400">No hay productos para mostrar.</div>
                ) : (
                  filteredProducts.map((product) => {
                    const categoryName = categories.find((category) => category.id === product.categoria_id)?.nombre || 'Sin categoría';
                    return (
                      <div key={product.id} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3 shadow-sm shadow-slate-950/20">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                            {product.imagen_url ? (
                              <img src={product.imagen_url} alt={product.nombre} className="h-full w-full object-contain" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[9px] uppercase text-slate-500">Sin foto</div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-semibold text-white">{product.nombre}</p>
                            <p className="mt-0.5 text-sm font-bold text-emerald-300">{formatCurrency(product.precio)}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">{categoryName}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProductId(product.id);
                              setEditingProduct(product);
                              setCurrentProductImage(product.imagen_url || null);
                              setEditingProductFile(null);
                              setProductTab('create');
                            }}
                            className="min-h-11 shrink-0 rounded-xl bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
                          >
                            ✏️ Editar
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-800/80 pt-2">
                          <button
                            type="button"
                            onClick={() => void handleToggleProduct(product, !product.disponible)}
                            className={`min-h-11 rounded-xl px-3 text-xs font-semibold transition ${product.disponible ? 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' : 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'}`}
                          >
                            {product.disponible ? '✅ Disponible' : '🚫 Sin stock'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProduct(product.id)}
                            className="min-h-11 rounded-xl bg-rose-500/10 px-3 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                          >
                            🗑️ Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminPanel() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Pedido[]>([]);
  const [assignDriverSelection, setAssignDriverSelection] = useState<Record<string, string>>({});
  const [config, setConfig] = useState<TiendaConfig>(initialConfig);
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
  const [pulse, setPulse] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    pedidos: true,
    productos: true,
    comercio: false,
    local: false,
    puntos: false,
    categorias: false,
    configuracion: false,
  });
  const sectionsCarouselRef = useRef<HTMLDivElement>(null);
  const [activeSectionSlide, setActiveSectionSlide] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [newCategory, setNewCategory] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [newProduct, setNewProduct] = useState({ nombre: '', descripcion: '', precio: '', categoria_id: '', imagen_url: '', disponible: true });
  const [editingProduct, setEditingProduct] = useState<Partial<Producto> | null>(null);
  const [newDriver, setNewDriver] = useState({ nombre: '', telefono: '', estado: 'disponible' as Repartidor['estado'] });
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null);
  const [editingDriver, setEditingDriver] = useState<Partial<Repartidor>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [portadaFile, setPortadaFile] = useState<File | null>(null);
  const [editingProductFile, setEditingProductFile] = useState<File | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [currentProductImage, setCurrentProductImage] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [savingConfigSection, setSavingConfigSection] = useState<'brand' | 'bank' | 'hours' | 'game' | null>(null);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [driverForm, setDriverForm] = useState({ nombre: '', telefono: '', usuario: '', pin: '' });
  const [todayMetrics, setTodayMetrics] = useState<TodayMetrics>({ ventasHoy: 0, pedidosHoy: 0, ticketPromedio: 0 });
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [mobileTab, setMobileTab] = useState<'inicio' | 'pedidos' | 'productos' | 'mas'>('inicio');
  const [mobileMoreSection, setMobileMoreSection] = useState<string | null>(null);

  useEffect(() => {
    document.title = config.nombre ? `${config.nombre} | Admin` : 'Panel de administración';
  }, [config.nombre]);

  const fetchStoreConfig = async () => {
    const { data, error } = await supabase.from('tienda_config').select('id,nombre,descripcion,subtitulo,direccion,telefono,logo_url,portada_url,banco,titular_nombre,titular_cuit,cbu_cvu,alias,abierto,hora_apertura,hora_cierre,puntos_juego_activo,puntos_requeridos,puntos_premio_producto_id').eq('id', 'store').single();
    if (error && error.code !== 'PGRST116') {
      console.error('Error leyendo tienda_config:', error);
      return;
    }
    if (data) {
      setConfig(normalizeTiendaConfig(data));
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
    setCategories(data || []);
  };

  const fetchAdminData = async () => {
    const [{ data: catData, error: catErr }, { data: prodData, error: prodErr }] = await Promise.all([
      supabase.from('categorias').select('*').order('orden', { ascending: true }),
      supabase.from('productos').select('*, categorias(*)').order('created_at', { ascending: false }),
    ]);

    if (!catErr && catData) {
      setCategories(catData);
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

    if (resConfig.data) setConfig(normalizeTiendaConfig(resConfig.data));
    if (resCats.data) setCategories(resCats.data as Categoria[]);
    if (resProds.data) setProducts(resProds.data as Producto[]);
  };

  const refreshOrders = async () => {
    try {
      const pedidos = await pedidosService.getPedidosForAdmin();
      setOrders(pedidos);
    } finally {
      setOrdersLoading(false);
    }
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
    if (allOrdersSelected) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(visibleOrderIds);
    }
  };

  const toggleSelectOrder = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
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
      toast.success('Estado actualizado');
      void loadHistory(historyPage);
    } catch (err) {
      console.error(err);
      toast.error('No se pudo actualizar estado');
    }
  };

  const handleArchiveOld = async () => {
    if (!confirm('¿Seguro? Esto eliminará pedidos antiguos de la base de datos o pedidos completados/cancelados.')) return;
    try {
      const months = 6;
      const { data, error } = await pedidosService.archiveOldOrders(months);

      if (error) {
        console.error('Error borrando pedidos antiguos:', error);
        if (error.code === '42501' || String(error.message).toLowerCase().includes('permission')) {
          window.alert('No se pudo limpiar historial: se requieren permisos de DELETE en Supabase o se debe ajustar la política RLS.');
        } else {
          toast.error('No se pudo limpiar historial');
        }
        return;
      }

      const deletedCount = (data || []).length;
      toast.success(`Se eliminaron ${deletedCount} pedidos`);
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

  useEffect(() => {
    if (categories.length > 0 && !newProduct.categoria_id) {
      setNewProduct((prev) => ({ ...prev, categoria_id: categories[0].id }));
    }
  }, [categories]);

  const playAttentionTone = () => {
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.value = 0.15;
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.15);
      oscillator.onended = () => ctx.close();
    } catch {
      // No audio support
    }
  };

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
  const ticketPromedio = todayMetrics.ticketPromedio;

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
      let finalLogo = currentData?.logo_url || '';
      let finalPortada = currentData?.portada_url || '';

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
      toast.success('Cambios de identidad guardados con éxito ✅');
    } catch {
      toast.error('No se pudieron guardar los cambios de identidad');
    } finally {
      setSavingConfigSection(null);
    }
  };

  const handleSaveBankConfig = async () => {
    setSavingConfigSection('bank');
    try {
      const currentData = await loadStoreConfigRow();
      let finalLogo = currentData?.logo_url || '';
      let finalPortada = currentData?.portada_url || '';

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
      toast.success('Datos bancarios guardados con éxito ✅');
    } catch {
      toast.error('No se pudieron guardar los datos bancarios');
    } finally {
      setSavingConfigSection(null);
    }
  };

  const handleSaveStoreHours = async () => {
    const storeName = config.nombre.trim();
    if (!storeName) {
      toast.error('Ingresá el nombre del local');
      return;
    }

    setSavingConfigSection('hours');
    try {
      const { data, error } = await supabase
        .from('tienda_config')
        .update({
          nombre: storeName,
          abierto: Boolean(config.abierto),
          hora_apertura: config.hora_apertura || null,
          hora_cierre: config.hora_cierre || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', config.id || 'store')
        .select('*')
        .single();

      if (error) throw error;
      if (data) setConfig(normalizeTiendaConfig(data));
      toast.success('Nombre, horarios y estado del local guardados ✅');
    } catch (error) {
      console.error('Error guardando horarios del local:', error);
      toast.error('No se pudieron guardar los horarios del local');
    } finally {
      setSavingConfigSection(null);
    }
  };

  const handleSavePointsConfig = async () => {
    setSavingConfigSection('game');
    try {
      const pointsRequired = Math.max(1, Math.floor(Number(config.puntos_requeridos) || 1));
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
      if (data) setConfig(normalizeTiendaConfig(data));
      toast.success('Configuración del Club de Puntos guardada ✅');
    } catch (error) {
      console.error('Error guardando Club de Puntos:', error);
      toast.error('No se pudo guardar la configuración del Club de Puntos');
    } finally {
      setSavingConfigSection(null);
    }
  };

  const accreditCustomerPoints = async (order: Pedido) => {
    const phone = order.cliente_telefono?.trim();
    if (!phone) return;

    const earnedPoints = Math.floor(Number(order.total || 0) * 0.01);
    if (!Number.isFinite(earnedPoints) || earnedPoints <= 0) return;

    const { data: customerPoints, error: lookupError } = await supabase
      .from('puntos_clientes')
      .select('id, puntos')
      .eq('cliente_telefono', phone)
      .maybeSingle();

    if (lookupError) throw lookupError;

    if (customerPoints) {
      const { error } = await supabase
        .from('puntos_clientes')
        .update({ puntos: Number(customerPoints.puntos || 0) + earnedPoints })
        .eq('id', customerPoints.id);
      if (error) throw error;
      return;
    }

    const { error } = await supabase
      .from('puntos_clientes')
      .insert({ cliente_telefono: phone, puntos: earnedPoints });
    if (error) throw error;
  };

  const handleCreateCategory = async () => {
    if (!newCategory.trim()) return;
    await pedidosService.createCategory({ nombre: newCategory.trim(), orden: categories.length + 1, activa: true });
    setNewCategory('');
    await fetchAdminData();
  };

  const handleUpdateCategory = async (id: string, nombre: string) => {
    if (!nombre.trim()) return;
    await pedidosService.updateCategory(id, { nombre: nombre.trim() });
    setEditingCategoryId(null);
    setEditingCategoryName('');
    await fetchAdminData();
  };

  const handleDeleteCategory = async (id: string) => {
    await pedidosService.deleteCategory(id);
    await fetchAdminData();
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
      });
      setNewProduct({ nombre: '', descripcion: '', precio: '', categoria_id: categories[0]?.id || '', imagen_url: '', disponible: true });
      await fetchAdminData();
      toast.success('Producto creado con éxito ✅');
    } catch {
      toast.error('No se pudo crear el producto');
    } finally {
      setCreatingProduct(false);
    }
  };

  const resetFormulario = () => {
    setNewProduct({ nombre: '', descripcion: '', precio: '', categoria_id: categories[0]?.id || '', imagen_url: '', disponible: true });
    setEditingProduct(null);
    setEditingProductId(null);
    setEditingProductFile(null);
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
    await pedidosService.deleteProduct(id);
    await fetchAdminData();
  };

  const handleSaveProducto = async (e?: React.FormEvent): Promise<boolean> => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    const isEditingLocal = Boolean(editingProductId);
    const active = isEditingLocal ? ({ ...newProduct, ...editingProduct } as ProductFormState & Partial<Producto>) : newProduct;

    if (!active.nombre || !String(active.nombre).trim()) {
      toast.error('Completá el nombre del producto');
      return false;
    }
    if (!active.categoria_id) {
      toast.error('Seleccioná una categoría');
      return false;
    }
    const precioNum = Number(active.precio);
    if (!Number.isFinite(precioNum)) {
      toast.error('El precio debe ser un número válido');
      return false;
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
          toast.error('Error al subir la nueva imagen.');
          return false;
        }

        const { data: publicUrlData } = supabase.storage
          .from('productos')
          .getPublicUrl(filePath);

        imageUrl = publicUrlData.publicUrl;
      } catch (err) {
        console.error('Error subiendo imagen:', err);
        toast.error('No se pudo subir la imagen');
        return false;
      } finally {
        setUploadingField(null);
      }
    }

    const payload: Partial<Producto> = {
      nombre: String(active.nombre).trim(),
      descripcion: active.descripcion || undefined,
      precio: precioNum,
      categoria_id: active.categoria_id || undefined,
      imagen_url: imageUrl,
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
      return true;
    } catch (err: any) {
      console.error('Error guardando producto:', err);
      toast.error(`No se pudo guardar el producto: ${err.message || 'Error desconocido'}`);
      return false;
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
          toast.error('No se pudo subir la imagen');
          return;
        }
        if (editingProduct?.id) {
          setEditingProduct((prev) => ({ ...prev, imagen_url: publicUrl } as Partial<Producto>));
        } else {
          setNewProduct((prev) => ({ ...prev, imagen_url: publicUrl }));
        }
        toast.success('Imagen lista para guardar ✅');
      } catch {
        toast.error('No se pudo subir la imagen');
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
      const isDeliveredTransition = next === 'entregado' || next === 'completado';
      const wasAlreadyDelivered = order.estado === 'entregado' || order.estado === 'completado';
      if (isDeliveredTransition && !wasAlreadyDelivered) {
        try {
          await accreditCustomerPoints(order);
          toast.success('Estado actualizado y puntos acreditados ✅');
        } catch (pointsError) {
          console.error('Error acreditando puntos del cliente:', pointsError);
          toast.error('Estado actualizado, pero no se pudieron acreditar los puntos');
        }
        return;
      }
      toast.success('Estado actualizado');
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Error detallado de Supabase:', error);
      alert(`Error al cambiar estado: ${errorMessage}`);
      toast.error(`No se pudo actualizar el estado: ${errorMessage}`);
      if (original) {
        setOrders((prev) => prev.map((item) => (item.id === order.id ? original : item)));
      }
    }
  };

  const handleAssignDriver = async (order: Pedido, repartidorId: string) => {
    if (!repartidorId) return;
    const driver = repartidores.find((item) => item.id === repartidorId);
    const original = orders.find((item) => item.id === order.id);
    const optimistic = {
      ...order,
      repartidor_id: repartidorId,
      repartidor_nombre: driver?.nombre || order.repartidor_nombre || null,
      estado: 'en_camino' as EstadoPedido,
      updated_at: new Date().toISOString(),
    };
    setOrders((prev) => prev.map((item) => (item.id === order.id ? optimistic : item)));

    try {
      await pedidosService.updatePedido(order.id, {
        estado: 'en_camino',
        repartidor_id: repartidorId,
      });
      toast.success('Repartidor asignado');
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Error detallado de Supabase:', error);
      alert(`Error al asignar repartidor: ${errorMessage}`);
      toast.error(`No se pudo asignar el repartidor: ${errorMessage}`);
      if (original) {
        setOrders((prev) => prev.map((item) => (item.id === order.id ? original : item)));
      }
    }
  };

  const handleAssignAndSend = async (order: Pedido, repartidorId: string) => {
    if (!repartidorId) {
      toast.error('Elegí un repartidor para enviar el pedido');
      return;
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
      toast.success('Pedido enviado al repartidor ✅');
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Error detallado de Supabase:', error);
      alert(`Error al enviar pedido: ${errorMessage}`);
      toast.error(`No se pudo asignar el repartidor. Revirtiendo... ${errorMessage}`);
      if (original) {
        setOrders((prev) => prev.map((item) => (item.id === order.id ? original : item)));
      }
    }
  };

  const handleQuickAssign = async (order: Pedido) => {
    const availableDriver = repartidores.find((driver) => driver.estado === 'disponible');
    if (!availableDriver) {
      toast.error('No hay repartidores disponibles para asignar rápidamente');
      return;
    }

    await handleAssignAndSend(order, availableDriver.id);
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
  const productSectionProps: ProductSectionProps = {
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
    handleSaveProducto,
    handleDeleteProduct,
    handleToggleProduct,
    handleUpload,
    uploadingField,
    handleNuevoProductoBtn,
  };
  const liveOrders = orders
    .filter((order) => !['completado', 'entregado', 'cancelado'].includes(order.estado))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const newOrdersCount = orders.filter((order) => order.estado === 'pendiente').length;
  const mobileSections = [
    { key: 'comercio', label: 'Información del comercio', icon: UserRound },
    { key: 'local', label: 'Configuración del local', icon: Landmark },
    { key: 'puntos', label: 'Club de puntos', icon: Sparkles },
    { key: 'categorias', label: 'Categorías', icon: PackageCheck },
    { key: 'configuracion', label: 'Configuración de tienda', icon: Landmark },
  ];

  return (
    <div className="admin-theme min-h-dvh" data-mobile-tab={mobileTab} data-mobile-section={mobileMoreSection || ''} data-mobile-section-open={mobileMoreSection ? 'true' : 'false'}>
      <style>{`
        @media screen {
          .print-only { display: none; }
        }

        @media print {
          @page { size: 80mm auto; margin: 0; }
          body * { visibility: hidden !important; }
          .print-ticket-container, .print-ticket-container * { visibility: visible !important; }
          .print-ticket-container { display: block !important; position: absolute !important; left: 0 !important; top: 0 !important; width: 80mm !important; min-height: 0 !important; padding: 4mm !important; margin: 0 !important; background: white !important; color: black !important; font-family: 'Courier New', Courier, monospace !important; box-sizing: border-box !important; }
          .print-ticket-copy { break-inside: avoid !important; page-break-inside: avoid !important; }
          .print-ticket-copy-label { margin: 0 0 8px !important; font-size: 12px !important; font-weight: 700 !important; text-align: center !important; }
          .print-ticket-separator { margin: 12px 0 !important; font-size: 12px !important; line-height: 1 !important; text-align: center !important; white-space: nowrap !important; }
          .ticket-print { width: 100% !important; font-size: 12px !important; color: black !important; }
          .ticket-header, .ticket-section, .ticket-footer { margin-bottom: 10px !important; }
          .ticket-title { font-size: 16px !important; font-weight: 700 !important; margin-bottom: 4px !important; }
          .ticket-subtitle { font-size: 12px !important; margin-bottom: 4px !important; text-transform: uppercase !important; letter-spacing: 0.1em !important; }
          .ticket-meta, .ticket-row, .ticket-product-row { font-size: 11px !important; line-height: 1.3 !important; }
          .ticket-product-name { display: inline-block !important; width: 60% !important; word-break: break-word !important; }
          .ticket-product-qty, .ticket-product-total { display: inline-block !important; width: 18% !important; text-align: right !important; }
          .ticket-total { font-size: 13px !important; font-weight: 700 !important; }
          .ticket-divider { border-top: 1px dashed black !important; margin: 8px 0 !important; }
          .ticket-notes { white-space: pre-wrap !important; }
          button, a, input, select, textarea, nav, header, footer, .rounded-[32px], .border, .bg-[#07111f] { display: none !important; }
        }
      `}</style>
      <aside className="admin-sidebar fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-8 px-5 py-8 lg:flex">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/60">Panel premium</p>
          <h2 className="mt-2 text-xl font-bold text-white">{config.nombre || 'Lo de Fiore'}</h2>
        </div>
        <nav aria-label="Navegación principal" className="flex flex-col gap-2">
          <a href="#admin-home" className="rounded-xl px-3 py-3 text-sm text-white/80 hover:bg-white/10"><Home className="mr-3 inline h-4 w-4" />Inicio</a>
          <a href="#admin-orders" className="rounded-xl px-3 py-3 text-sm text-white/80 hover:bg-white/10"><ClipboardList className="mr-3 inline h-4 w-4" />Pedidos</a>
          <a href="#admin-products" className="rounded-xl px-3 py-3 text-sm text-white/80 hover:bg-white/10"><Package className="mr-3 inline h-4 w-4" />Productos</a>
          <a href="#admin-settings" className="rounded-xl px-3 py-3 text-sm text-white/80 hover:bg-white/10"><MoreHorizontal className="mr-3 inline h-4 w-4" />Más</a>
        </nav>
        <button type="button" onClick={() => void handleLogout()} className="mt-auto flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-white/75 hover:bg-white/10">
          <LogOut className="h-4 w-4" />Cerrar sesión
        </button>
      </aside>
      <div id="admin-home" className="mx-auto max-w-6xl px-2 py-2 pb-20 sm:px-6 sm:py-4 md:pb-4 lg:mr-8 lg:ml-[17rem] lg:px-8">
        <div className="theme-card rounded-3xl border border-cyan-950/70 bg-[#07111f] p-3 shadow-[0_16px_48px_rgba(2,6,23,0.45)] sm:rounded-[32px] sm:p-6">
          <div className="admin-header -mx-3 -mt-3 flex flex-wrap items-center justify-between gap-3 rounded-t-3xl border-b border-slate-800 px-3 py-4 sm:-mx-6 sm:-mt-6 sm:px-6">
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-cyan-400 md:text-sm md:tracking-[0.3em]">Panel de administración</p>
              <h1 className="mt-1 text-lg font-semibold text-white md:text-2xl">{config.nombre || 'Lo de Fiore'} • Centro de control</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { setShowOrdersModal(true); void loadHistory(1); }}
                className="hidden min-h-11 items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 md:flex"
              >
                <span className="text-lg">📜</span>
                Gestión de Pedidos
              </button>
              <button
                type="button"
                onClick={() => setShowDriverModal(true)}
                className="hidden min-h-11 items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 md:flex"
              >
                <Truck className="h-4 w-4 text-cyan-400" />
                Repartidores
              </button>
              <div className={`hidden min-h-11 items-center gap-2 rounded-full border border-slate-700 px-3 py-2 md:flex ${pulse ? 'bg-sky-500/10' : 'bg-slate-900'}`}>
                <BellRing className="h-4 w-4 text-sky-400" />
                <span className="text-sm text-slate-300">Actualización en vivo</span>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="hidden min-h-11 items-center gap-2 rounded-full border border-red-900/60 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-200 transition hover:bg-red-500/20 md:flex"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          </div>

          {showDriverModal ? (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-3">
              <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-4 shadow-2xl">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Gestión de repartidores</p>
                    <p className="text-xs text-slate-400">Agregá, revisá o borrá conductores</p>
                  </div>
                  <button type="button" onClick={() => setShowDriverModal(false)} className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800 text-slate-300">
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
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { label: 'Todos', value: '' },
                      { label: 'Pendiente', value: 'pendiente' },
                      { label: 'En preparación', value: 'en_preparacion' },
                      { label: 'En camino', value: 'en_camino' },
                      { label: 'Completado', value: 'completado' },
                      { label: 'Cancelado', value: 'cancelado' },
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
                    <div className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3 text-sm text-slate-200">
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <span>{selectedOrderIds.length} pedidos seleccionados</span>
                        <button
                          type="button"
                          onClick={handleDeleteSelectedOrders}
                          className="inline-flex items-center rounded-2xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-500"
                        >
                          🗑️ Eliminar seleccionados
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="mt-4">
                  <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80">
                    <table className="w-full table-auto text-sm">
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
                            <td className="px-3 py-2">{h.cliente_nombre}</td>
                            <td className="px-3 py-2">{h.cliente_direccion}{h.entre_calles ? ` — ${h.entre_calles}` : ''}</td>
                            <td className="px-3 py-2">{h.items?.length || 0}</td>
                            <td className="px-3 py-2 text-right">{formatCurrency(h.total)}</td>
                            <td className="px-3 py-2">{h.estado}</td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => setSelectedTicketOrder(h)} className="min-h-11 rounded-lg bg-slate-800 px-2 py-1 text-xs text-slate-200">🖨️ Re-imprimir</button>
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
                    <button onClick={() => void handleArchiveOld()} className="min-h-11 rounded-lg bg-rose-600 px-3 py-2 text-sm text-white">🗑️ Limpiar historial antiguo</button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {selectedTicketOrder ? (
            <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4">
              <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-white">Re-imprimir Ticket</p>
                  <div className="flex items-center gap-2">
                    <button onClick={() => { window.print(); }} className="min-h-11 rounded-lg bg-cyan-600 px-3 py-2 text-sm text-white">Imprimir</button>
                    <button onClick={() => setSelectedTicketOrder(null)} className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800 text-slate-300"><X className="h-4 w-4" /></button>
                  </div>
                </div>
                <div className="mt-4 bg-white p-3 text-black print-ticket-container">
                  <div className="print-ticket-copy">
                    <div className="print-ticket-copy-label">* COPIA CAJA *</div>
                    <TicketComanda order={selectedTicketOrder} config={config} />
                  </div>
                  <div className="print-ticket-separator">----------------------</div>
                  <div className="print-ticket-copy">
                    <div className="print-ticket-copy-label">* COPIA ENVIOS *</div>
                    <TicketComanda order={selectedTicketOrder} config={config} />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div className="admin-mobile-content md:hidden">
            {mobileTab === 'inicio' ? (
              <>
                <div className="theme-card flex items-center justify-between gap-3 px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-slate-500">Ventas hoy</p>
                    <p className="truncate text-base font-bold text-slate-900">{formatCurrency(ventasHoy)}</p>
                  </div>
                  <span className="h-9 border-l border-slate-200" aria-hidden="true" />
                  <div className="min-w-0 flex-1 text-right">
                    <p className="text-[11px] font-medium text-slate-500">Pedidos nuevos</p>
                    <p className="text-base font-bold text-slate-900">{newOrdersCount}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileTab('pedidos')}
                  className="theme-button mx-auto mt-3 flex min-h-10 w-3/5 max-w-xs items-center justify-center px-4 text-xs uppercase tracking-wide"
                >
                  Ver pedidos nuevos
                </button>
                <section className="mt-5">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">Pedidos en vivo</h2>
                    <span className="text-xs text-slate-500">{liveOrders.length} activos</span>
                  </div>
                  <div className="theme-card divide-y divide-slate-200 overflow-hidden">
                    {ordersLoading ? (
                      Array.from({ length: 5 }).map((_, index) => (
                        <div key={index} className="flex items-center gap-3 px-3 py-3" aria-hidden="true">
                          <div className="h-8 w-8 animate-pulse rounded-full bg-slate-200" />
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="h-3 w-2/3 animate-pulse rounded bg-slate-200" />
                            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100" />
                          </div>
                          <div className="h-8 w-16 animate-pulse rounded-full bg-slate-200" />
                        </div>
                      ))
                    ) : liveOrders.length === 0 ? (
                      <div className="px-4 py-8 text-center">
                        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                          <ClipboardList className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-semibold text-slate-800">Sin pedidos nuevos</p>
                        <p className="mt-1 text-xs text-slate-500">Los pedidos activos van a aparecer acá.</p>
                      </div>
                    ) : liveOrders.slice(0, 12).map((order) => {
                      const statusLabel = order.estado === 'pendiente' ? 'Pendiente' : order.estado === 'en_preparacion' ? 'En preparación' : 'En reparto';
                      const statusStyle = order.estado === 'pendiente' ? 'status-pending' : order.estado === 'en_preparacion' ? 'status-preparing' : 'status-ready';
                      return (
                        <article key={`${order.id}-${order.estado}`} className="flex animate-[fade-in_180ms_ease-out] items-center gap-2.5 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-slate-500">#{order.id.slice(0, 6)}</span>
                              <span className="truncate text-sm font-semibold text-slate-900">{order.cliente_nombre}</span>
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800">{formatCurrency(order.total)}</span>
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle}`}>{statusLabel}</span>
                              <time className="ml-auto text-[10px] text-slate-500">
                                {new Date(order.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
                              </time>
                            </div>
                          </div>
                          {order.estado === 'pendiente' ? (
                            <button type="button" onClick={() => void handleStatusChange(order, 'en_preparacion')} className="theme-button min-h-9 shrink-0 px-3 text-xs">
                              Aceptar
                            </button>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : null}
            {mobileTab === 'pedidos' ? (
              <div className="mt-3">
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Pedido</th>
                        <th className="px-4 py-3">Cliente</th>
                        <th className="px-4 py-3">Hora</th>
                        <th className="px-4 py-3">Total</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {ordersLoading ? Array.from({ length: 5 }).map((_, index) => (
                        <tr key={index}>
                          {Array.from({ length: 6 }).map((__, cell) => <td key={cell} className="px-4 py-4"><div className="h-4 animate-pulse rounded bg-slate-100" /></td>)}
                        </tr>
                      )) : liveOrders.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Sin pedidos nuevos</td></tr>
                      ) : liveOrders.slice(0, 20).map((order) => (
                        <tr key={order.id} className="transition-colors hover:bg-slate-50">
                          <td className="px-4 py-3 font-semibold text-slate-700">#{order.id.slice(0, 8)}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{order.cliente_nombre}</td>
                          <td className="px-4 py-3 text-slate-500">{new Date(order.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{formatCurrency(order.total)}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${order.estado === 'pendiente' ? 'status-pending' : order.estado === 'en_preparacion' ? 'status-preparing' : 'status-ready'}`}>
                              {order.estado === 'pendiente' ? 'Pendiente' : order.estado === 'en_preparacion' ? 'En preparación' : 'En reparto'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {order.estado === 'pendiente' ? (
                              <button type="button" onClick={() => void handleStatusChange(order, 'en_preparacion')} className="theme-button min-h-9 px-3 text-xs">Aceptar</button>
                            ) : order.estado === 'en_preparacion' ? (
                              <select aria-label={`Asignar repartidor al pedido ${order.id}`} value={order.repartidor_id || ''} onChange={(event) => { if (event.target.value) void handleAssignDriver(order, event.target.value); }} className="min-h-9 rounded-lg border px-2 text-xs">
                                <option value="">Asignar repartidor</option>
                                {repartidores.map((driver) => <option key={driver.id} value={driver.id}>{driver.nombre}</option>)}
                              </select>
                            ) : <span className="text-xs text-slate-500">{getAssignedDriverName(order)}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
            {mobileTab === 'productos' ? <div className="mt-3"><ProductSection {...productSectionProps} /></div> : null}
            {mobileTab === 'mas' ? (
              mobileMoreSection ? (
                <div className="mb-3 flex items-center gap-3 rounded-xl bg-white px-2 py-2 shadow-sm">
                  <button type="button" onClick={() => { setMobileMoreSection(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600" aria-label="Volver a Más">
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <h2 className="text-sm font-semibold text-slate-900">{mobileSections.find(({ key }) => key === mobileMoreSection)?.label}</h2>
                </div>
              ) : (
                <nav aria-label="Más opciones" className="theme-card mt-3 divide-y divide-slate-200 overflow-hidden">
                  {mobileSections.map(({ key, label, icon: Icon }) => (
                    <button key={key} type="button" onClick={() => { setExpanded((prev) => ({ ...prev, [key]: true })); setMobileMoreSection(key); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-medium text-slate-800">
                      <Icon className="h-5 w-5 text-cyan-500" />
                      <span className="flex-1">{label}</span>
                      <ChevronDown className="h-4 w-4 -rotate-90 text-slate-400" />
                    </button>
                  ))}
                  <button type="button" onClick={() => { setShowDriverModal(true); }} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-medium text-slate-800">
                    <Truck className="h-5 w-5 text-cyan-500" />
                    <span>Gestión de repartidores</span>
                    <ChevronDown className="ml-auto h-4 w-4 -rotate-90 text-slate-400" />
                  </button>
                  <button type="button" onClick={() => { setShowOrdersModal(true); void loadHistory(1); }} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-medium text-slate-800">
                    <ClipboardList className="h-5 w-5 text-cyan-500" />
                    <span>Historial de pedidos</span>
                    <ChevronDown className="ml-auto h-4 w-4 -rotate-90 text-slate-400" />
                  </button>
                  <button type="button" onClick={() => void handleLogout()} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-medium text-slate-800">
                    <LogOut className="h-5 w-5 text-cyan-500" />
                    <span>Cerrar sesión</span>
                  </button>
                </nav>
              )
            ) : null}
          </div>
          <nav aria-label="Navegación inferior" className="admin-mobile-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 md:hidden">
            {[
              { key: 'inicio' as const, label: 'Inicio', icon: Home },
              { key: 'pedidos' as const, label: 'Pedidos', icon: ClipboardList },
              { key: 'productos' as const, label: 'Productos', icon: Package },
              { key: 'mas' as const, label: 'Más', icon: MoreHorizontal },
            ].map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-current={mobileTab === key ? 'page' : undefined}
                onClick={() => {
                  setMobileTab(key);
                  setMobileMoreSection(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500"
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            ))}
          </nav>

          <div className="admin-sections-view">
          <div className="mt-4 mb-2 hidden items-center justify-between gap-3 sm:mt-6 md:flex">
            <h2 className="text-lg font-semibold text-white sm:text-xl">Secciones del panel</h2>
            <p className="text-xs text-slate-400">Deslizá para ver más →</p>
          </div>
          <div
            ref={sectionsCarouselRef}
            aria-label="Secciones del panel de administración"
            role="region"
            tabIndex={0}
            onScroll={(event) => {
              const carousel = event.currentTarget;
              const slides = Array.from(carousel.querySelectorAll<HTMLElement>('[data-carousel-slide]'));
              const start = carousel.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(carousel).paddingLeft || '0');
              const closestSlide = slides.reduce(
                (closest, slide, index) => {
                  const distance = Math.abs(slide.getBoundingClientRect().left - start);
                  return distance < closest.distance ? { index, distance } : closest;
                },
                { index: 0, distance: Number.POSITIVE_INFINITY }
              );
              setActiveSectionSlide(closestSlide.index);
            }}
            className="-mx-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-3 pb-2 snap-x snap-mandatory scroll-smooth md:mx-0 md:overflow-visible md:px-0 md:pb-0 md:snap-none"
          >
            <div className="flex w-full items-start gap-3 md:flex-col">
              <div id="admin-orders" data-carousel-slide data-admin-section="pedidos" className="min-w-0 flex-[0_0_100%] snap-start md:w-full md:flex-none">
                <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 shadow-sm">
                  <button onClick={() => toggleSection('pedidos')} className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-4 text-left text-white">
                    <span className="flex items-center gap-2 text-base font-semibold"><CircleDollarSign className="h-4 w-4 text-sky-300" />📦 Flujo de pedidos</span>
                    {expanded['pedidos'] ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                  </button>
                  {expanded['pedidos'] ? (
                    <div className="border-t border-slate-800 px-3 py-3 sm:px-4 sm:py-4">
                      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                        {metricCards.map((card) => {
                          const Icon = card.icon;
                          const value = card.title === 'Ventas hoy'
                            ? formatCurrency(ventasHoy)
                            : card.title === 'Pedidos nuevos'
                              ? newOrdersCount
                              : card.title === 'Pedidos hoy'
                                ? pedidosHoy
                                : formatCurrency(ticketPromedio);
                          return (
                            <div key={card.title} className="theme-card min-w-0 p-3">
                              <div className="flex min-w-0 items-center gap-2 text-slate-500">                              <Icon className="h-4 w-4 shrink-0 text-cyan-500" /><span className="text-xs leading-tight">{card.title}</span></div>
                              <p className="mt-2 break-words text-lg font-bold leading-tight text-slate-900">{value}</p>
                            </div>
                          );
                        })}
                      </div>
                      <KanbanOrders orders={orders} repartidores={repartidores} getTimeElapsed={getTimeElapsed} getAssignedDriverName={getAssignedDriverName} handleAdvanceStatus={handleStatusChange} handleAssignAndSend={handleAssignAndSend} handleQuickAssign={handleQuickAssign} formatCurrency={formatCurrency} assignDriverSelection={assignDriverSelection} setAssignDriverSelection={setAssignDriverSelection} />
                    </div>
                  ) : null}
                </div>
              </div>

              {[
              { key: 'productos', title: '🛍️ Gestión de productos', icon: Sparkles, content: <ProductSection {...productSectionProps} /> },
              {
                key: 'comercio',
                title: '👤 Información del comercio',
                icon: UserRound,
                content: (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-3">
                      <textarea value={config.descripcion || ''} onChange={(e) => setConfig({ ...config, descripcion: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Descripción" />
                      <input value={config.subtitulo || ''} onChange={(e) => setConfig({ ...config, subtitulo: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Subtítulo / categoría" />
                      <input value={config.direccion || ''} onChange={(e) => setConfig({ ...config, direccion: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Dirección" />
                      <input value={config.telefono || ''} onChange={(e) => setConfig({ ...config, telefono: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Teléfono" />
                      <button onClick={() => void handleSaveBrandingConfig()} className="flex items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950">{savingConfigSection === 'brand' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar Cambios'}</button>
                    </div>
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-400">Actualizá la identidad del comercio para que quede visible en la tienda y en la vista de delivery.</div>
                  </div>
                ),
              },
              {
                key: 'local',
                title: '🏪 Configuración del Local',
                icon: Landmark,
                content: (
                  <div className="space-y-4">
                    <label className="block space-y-2 text-sm text-slate-300">
                      <span className="block font-medium">Nombre del local</span>
                      <input value={config.nombre} onChange={(e) => setConfig((prev) => ({ ...prev, nombre: e.target.value }))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" placeholder="Nombre del local" />
                    </label>
                    <div className="flex flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div><p className="text-sm font-semibold text-white">Estado del local</p><p className="mt-1 text-xs text-slate-400">Controla si los clientes pueden realizar pedidos.</p></div>
                      <button type="button" onClick={() => setConfig((prev) => ({ ...prev, abierto: !prev.abierto }))} className={`inline-flex items-center justify-center rounded-full px-4 py-3 text-sm font-bold transition ${config.abierto ? 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400' : 'bg-rose-500 text-white hover:bg-rose-400'}`} aria-pressed={Boolean(config.abierto)}>{config.abierto ? '🟢 LOCAL ABIERTO' : '🔴 LOCAL CERRADO'}</button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-2 text-sm text-slate-300"><span className="block font-medium">Hora de apertura</span><input type="time" value={config.hora_apertura || ''} onChange={(e) => setConfig((prev) => ({ ...prev, hora_apertura: e.target.value }))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" /></label>
                      <label className="space-y-2 text-sm text-slate-300"><span className="block font-medium">Hora de cierre</span><input type="time" value={config.hora_cierre || ''} onChange={(e) => setConfig((prev) => ({ ...prev, hora_cierre: e.target.value }))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" /></label>
                    </div>
                    <button type="button" onClick={() => void handleSaveStoreHours()} disabled={savingConfigSection === 'hours'} className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-wait disabled:opacity-70 sm:w-auto">{savingConfigSection === 'hours' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar configuración'}</button>
                  </div>
                ),
              },
              { key: 'puntos', title: '🎮 Club de Puntos', icon: Sparkles, content: <div className="space-y-4"><div className="flex flex-col gap-3 rounded-2xl border border-cyan-900/70 bg-cyan-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-white">Centro de control del juego</p><p className="mt-1 text-xs text-slate-400">Premiá la fidelidad de tus clientes con cada pedido entregado.</p></div><button type="button" onClick={() => setConfig((prev) => ({ ...prev, puntos_juego_activo: !prev.puntos_juego_activo }))} className={`rounded-full px-4 py-3 text-sm font-bold transition ${config.puntos_juego_activo ? 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`} aria-pressed={Boolean(config.puntos_juego_activo)}>{config.puntos_juego_activo ? '🟢 JUEGO ACTIVO' : '⚪ JUEGO INACTIVO'}</button></div><div className="grid gap-3 md:grid-cols-2"><label className="space-y-2 text-sm text-slate-300"><span className="block font-medium">Puntos requeridos para el premio</span><input type="number" min="1" step="1" value={config.puntos_requeridos ?? 100} onChange={(e) => setConfig((prev) => ({ ...prev, puntos_requeridos: Number(e.target.value) }))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" /></label><label className="space-y-2 text-sm text-slate-300"><span className="block font-medium">Producto premio</span><select value={config.puntos_premio_producto_id || ''} onChange={(e) => setConfig((prev) => ({ ...prev, puntos_premio_producto_id: e.target.value || null }))} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20"><option value="">Seleccionar producto</option>{products.filter((product) => product.disponible).map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}</select></label></div><button type="button" onClick={() => void handleSavePointsConfig()} disabled={savingConfigSection === 'game'} className="theme-button inline-flex min-h-11 w-full items-center justify-center gap-2 px-4 py-3 text-sm disabled:cursor-wait disabled:opacity-70 sm:w-auto">{savingConfigSection === 'game' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar Club de Puntos'}</button></div> },
              { key: 'categorias', title: '📚 Estructura de secciones (categorías)', icon: PackageCheck, content: <div className="space-y-3"><div className="flex gap-2"><input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="flex-1 rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Agregar categoría" /><button onClick={handleCreateCategory} className="theme-button min-h-11 px-4 py-3 text-sm">Agregar</button></div><div className="space-y-2">{categories.map((category, index) => <div key={category.id} className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/70 px-3 py-3 text-sm"><div className="flex items-center gap-2"><span>{['🍕','🥟','🍔'][index % 3]}</span><span>{category.nombre}</span></div><div className="flex gap-2"><button onClick={() => { setEditingCategoryId(category.id); setEditingCategoryName(category.nombre); }} className="min-h-11 rounded-full bg-slate-800 px-3 py-1 text-xs">Editar</button><button onClick={() => { void handleDeleteCategory(category.id); }} className="min-h-11 rounded-full bg-rose-500/15 px-3 py-1 text-xs text-rose-300">Eliminar</button></div></div>)}</div>{editingCategoryId ? <div className="flex gap-2"><input value={editingCategoryName} onChange={(e) => setEditingCategoryName(e.target.value)} className="flex-1 rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" /><button onClick={() => { void handleUpdateCategory(editingCategoryId, editingCategoryName); }} className="theme-button min-h-11 px-4 py-3 text-sm">Guardar</button></div> : null}</div> },
              { key: 'configuracion', title: '⚙️ Configuración de tienda', icon: Landmark, content: <div className="grid gap-3 md:grid-cols-2"><div className="space-y-3"><label className="rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm"><span className="mb-2 block text-slate-400">Logo del comercio</span><input type="file" accept="image/*" onChange={(e) => void handleUpload('logo_url', e.target.files?.[0] || null)} className="w-full text-slate-300" />{uploadingField === 'logo_url' ? <div className="mt-2 flex items-center gap-2 text-cyan-400"><Loader2 className="h-4 w-4 animate-spin" />Subiendo imagen...</div> : null}{config.logo_url ? <img src={config.logo_url} alt="Preview logo" className="mt-3 h-20 w-full rounded-2xl object-cover" /> : null}</label><label className="rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm"><span className="mb-2 block text-slate-400">Portada</span><input type="file" accept="image/*" onChange={(e) => void handleUpload('portada_url', e.target.files?.[0] || null)} className="w-full text-slate-300" />{uploadingField === 'portada_url' ? <div className="mt-2 flex items-center gap-2 text-cyan-400"><Loader2 className="h-4 w-4 animate-spin" />Subiendo imagen...</div> : null}{config.portada_url ? <img src={config.portada_url} alt="Preview portada" className="mt-3 h-24 w-full rounded-2xl object-cover" /> : null}</label></div><div className="space-y-3"><input value={config.banco || ''} onChange={(e) => setConfig({ ...config, banco: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Banco" /><input value={config.titular_nombre || ''} onChange={(e) => setConfig({ ...config, titular_nombre: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Titular" /><input value={config.titular_cuit || ''} onChange={(e) => setConfig({ ...config, titular_cuit: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="CUIT / CUIL" /><input value={config.alias || ''} onChange={(e) => setConfig({ ...config, alias: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="Alias" /><input value={config.cbu_cvu || ''} onChange={(e) => setConfig({ ...config, cbu_cvu: e.target.value })} className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm outline-none" placeholder="CBU / CVU" /><button onClick={() => void handleSaveBankConfig()} className="theme-button flex min-h-11 items-center justify-center gap-2 px-4 py-3 text-sm">{savingConfigSection === 'bank' ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : 'Guardar Cambios'}</button></div></div> },
            ].map((section) => {
              const Icon = section.icon;
              const isOpen = expanded[section.key];
              const iconTone = section.key === 'productos'
                ? 'text-violet-300'
                : section.key === 'comercio'
                  ? 'text-sky-300'
                  : section.key === 'local'
                    ? 'text-sky-300'
                    : section.key === 'puntos'
                      ? 'text-sky-300'
                      : section.key === 'categorias'
                        ? 'text-cyan-300'
                        : 'text-blue-300';
              return (
                <div key={section.key} id={section.key === 'productos' ? 'admin-products' : section.key === 'local' ? 'admin-settings' : undefined} data-carousel-slide data-admin-section={section.key} className="min-w-0 flex-[0_0_100%] snap-start md:w-full md:flex-none">
                  <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 shadow-sm sm:rounded-[24px]">
                    <button onClick={() => toggleSection(section.key)} className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left text-white sm:py-4">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold leading-snug"><Icon className={`h-4 w-4 shrink-0 ${iconTone}`} /><span className="break-words">{section.title}</span></span>
                      {isOpen ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                    </button>
                    {isOpen ? <div className="border-t border-slate-800 px-4 py-4">{section.content}</div> : null}
                  </div>
                </div>
              );
              })}
          </div>
          </div>
          <nav aria-label="Navegar secciones del panel" className="hidden">
            {['Flujo de pedidos', 'Productos', 'Información del comercio', 'Configuración del local', 'Club de puntos', 'Categorías', 'Configuración de tienda'].map((label, index) => (
              <button
                key={label}
                type="button"
                aria-label={`Ir a ${label}`}
                aria-current={activeSectionSlide === index ? 'true' : undefined}
                onClick={() => {
                  setActiveSectionSlide(index);
                  sectionsCarouselRef.current?.querySelectorAll<HTMLElement>('[data-carousel-slide]')[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
                }}
                className="flex h-11 w-9 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <span className={`h-2 rounded-full transition-all duration-300 ${activeSectionSlide === index ? 'w-5 bg-cyan-300' : 'w-2 bg-slate-600 hover:bg-cyan-400'}`} />
              </button>
            ))}
          </nav>
          </div>

          <div className="mt-5 hidden flex-col items-stretch gap-3 sm:mt-6 sm:flex-row sm:items-end sm:justify-end md:flex">
            <div className="flex w-full max-w-xs flex-col items-center justify-center rounded-xl border border-gray-700/50 bg-gray-800/40 p-5 text-center backdrop-blur-sm sm:mt-4">
              <h3 className="text-sm font-semibold text-gray-200 mb-1">QR de tu Tienda</h3>
              <p className="text-[11px] text-gray-400 mb-4 font-normal">Pon este código en tus mesas o folletos para que los clientes hagan sus pedidos.</p>
              <div className="bg-white p-3 rounded-lg shadow-inner">
                <QRCodeSVG value={urlTienda} size={160} title="QR Tienda" />
              </div>
              <span className="text-[10px] text-brand-500 font-medium mt-3 break-all max-w-[220px] select-all cursor-pointer">
                {urlTienda}
              </span>
            </div>
            <button onClick={() => void handleSaveBrandingConfig()} className="theme-button min-h-11 px-4 py-3 text-sm">Guardar cambios globales</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatCurrency(value: number) {
  return `$ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
}
