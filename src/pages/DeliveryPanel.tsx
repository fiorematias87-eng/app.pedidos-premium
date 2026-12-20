import React, { useEffect, useMemo, useState } from 'react';
import { Bell, ChevronDown, ChevronRight, LogOut, MapPin, MessageCircle, Phone, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { pedidosService } from '../services/pedidos.service';
import { supabase } from '../lib/supabase';
import { uploadImage } from '../lib/uploadImage';
import { calculateCashChange, formatCurrency } from '../utils/formatters';
import type { Pedido, Repartidor } from '../types/delivery';
import EmptyState from '../components/common/EmptyState';

const getMapsUrl = (direccion: string, localidad: string = 'Florencio Varela') => {
  const query = encodeURIComponent(`${direccion}, ${localidad}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
};

const getWhatsAppUrl = (telefono: string) => {
  const numLimpio = telefono.replace(/\D/g, '');
  const phoneFormatted = numLimpio.startsWith('54') ? numLimpio : `549${numLimpio}`;
  return `https://wa.me/${phoneFormatted}`;
};

export default function DeliveryPanel() {
  const [orders, setOrders] = useState<Pedido[]>([]);
  const [repartidores, setRepartidores] = useState<Repartidor[]>([]);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [tab, setTab] = useState<'mine' | 'kitchen' | 'peers'>('mine');
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sessionDriver, setSessionDriver] = useState<Repartidor | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const refreshOrders = async () => {
    const pedidos = await pedidosService.getPedidos();
    setOrders(pedidos);
  };

  useEffect(() => {
    const load = async () => {
      try {
        const storedToken = localStorage.getItem('delivery_auth_token');
        if (!storedToken) {
          setLoading(false);
          return;
        }

        const [drivers, pedidos] = await Promise.all([pedidosService.getRepartidores(), pedidosService.getPedidos()]);
        setRepartidores(drivers || []);
        setOrders(pedidos || []);

        const persisted = localStorage.getItem('delivery_driver_id');
        const activeDriver = (drivers || []).find((driver) => driver.id === persisted) || (drivers && drivers[0]) || null;
        if (activeDriver) {
          setSelectedDriverId(activeDriver.id);
          setSessionDriver(activeDriver);
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Error cargando datos del DeliveryPanel:', error);
        toast.error('No se pudieron cargar los datos. Revisá la consola para más detalles.');
      } finally {
        setLoading(false);
      }
    };

    void load();

    const channel = supabase.channel('pedidos_realtime');

    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, async (payload) => {
        // eslint-disable-next-line no-console
        console.log('[REALTIME][pedidos_realtime]', payload);
        await refreshOrders();
      })
      .subscribe((status) => {
        // eslint-disable-next-line no-console
        console.log('[REALTIME][pedidos_realtime][status]', status);
      });

    const handleOnline = () => {
      // eslint-disable-next-line no-console
      console.log('[REALTIME] navigator online, refreshing orders');
      void refreshOrders();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      void supabase.removeChannel(channel);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const kitchenCount = useMemo(
    () => orders.filter((order) => order.estado === 'en_preparacion').length,
    [orders]
  );
  const assignedOrders = useMemo(
    () => orders.filter((order) => order.estado === 'en_camino' && (selectedDriverId ? order.repartidor_id === selectedDriverId : true)),
    [orders, selectedDriverId]
  );
  const availableOrders = useMemo(
    () => orders.filter(
      (order) => order.estado === 'pendiente' && !order.repartidor_id
    ),
    [orders]
  );
  const todayTotal = useMemo(() => {
    const today = new Date().toDateString();
    return orders
      .filter((order) => new Date(order.created_at).toDateString() === today && order.estado !== 'cancelado')
      .reduce((total, order) => total + Number(order.total || 0), 0);
  }, [orders]);
  const selectedDriver = sessionDriver || repartidores.find((driver) => driver.id === selectedDriverId) || null;

  useEffect(() => {
    if (selectedDriverId) {
      localStorage.setItem('delivery_driver_id', selectedDriverId);
    }
  }, [selectedDriverId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
        Cargando panel de repartidor...
      </div>
    );
  }

  if (!sessionDriver) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-6 text-center">
          <h2 className="text-lg font-semibold text-white">Sesión no iniciada</h2>
          <p className="mt-2 text-sm text-slate-400">Parece que no hay un repartidor logueado. Iniciá sesión para acceder al panel.</p>
          <div className="mt-4 flex justify-center">
            <a href="/delivery/login" className="rounded-2xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white">Ir al Login</a>
          </div>
        </div>
      </div>
    );
  }

  const handleDelivery = async (order: Pedido) => {
    const original = orders.find((o) => o.id === order.id);
    const optimistic = { ...(order as Pedido), estado: 'completado', updated_at: new Date().toISOString() };
    setOrders((prev) => prev.map((o) => (o.id === order.id ? optimistic : o)));
    try {
      await pedidosService.updatePedido(order.id, { estado: 'completado' });
      toast.success('Pedido marcado como completado');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      console.error('Error updating pedido:', err);
      toast.error(`No se pudo actualizar pedido: ${msg}`);
      if (original) setOrders((prev) => prev.map((o) => (o.id === original.id ? original : o)));
    }
  };

  const handleUploadRepartidorAsset = async (
    event: React.ChangeEvent<HTMLInputElement>,
    field: 'foto_perfil' | 'foto_portada'
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!selectedDriver) {
      toast.error('Seleccioná un repartidor antes de subir una imagen');
      return;
    }

    setIsUploadingAsset(true);
    try {
      const publicUrl = await uploadImage(file, `repartidores/${selectedDriver.id}/${field}`, 'repartidores_assets');
      if (!publicUrl) {
        toast.error('No se pudo subir la imagen. Intentá nuevamente.');
        return;
      }

      try {
        const updatedDriver = await pedidosService.updateRepartidor(selectedDriver.id, {
          [field]: publicUrl,
        });
        setRepartidores((prev) => prev.map((driver) => (driver.id === selectedDriver.id ? updatedDriver : driver)));
        setSessionDriver((prev) => (prev && prev.id === updatedDriver.id ? updatedDriver : prev));
        toast.success('Imagen cargada y perfil actualizado ✅');
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Error al actualizar repartidor en DB:', err);
        toast.error('No se pudo guardar la información del repartidor. Intentá nuevamente.');
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Error subiendo activo de repartidor:', error);
      toast.error('Error al subir la imagen del repartidor');
    } finally {
      setIsUploadingAsset(false);
      event.target.value = '';
    }
  };

  const handleTakeOrder = async (order: Pedido) => {
    if (!selectedDriverId) {
      toast.error('Seleccioná primero un repartidor');
      return;
    }
    const original = orders.find((o) => o.id === order.id);
    const optimistic = { ...(order as Pedido), repartidor_id: selectedDriverId, estado: 'en_camino', updated_at: new Date().toISOString() };
    setOrders((prev) => prev.map((o) => (o.id === order.id ? optimistic : o)));
    try {
      await pedidosService.updatePedido(order.id, { repartidor_id: selectedDriverId, estado: 'en_camino' });
      toast.success('Pedido tomado');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      console.error('Error assigning order:', err);
      toast.error(`No se pudo asignar pedido: ${msg}`);
      if (original) setOrders((prev) => prev.map((o) => (o.id === original.id ? original : o)));
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('delivery_auth_token');
    localStorage.removeItem('delivery_driver_id');
    window.location.assign('/delivery/login');
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden overscroll-x-none bg-[#08090b] p-3 text-white">
      <style>{`
        .kitchen-scrollbar {
          scrollbar-width: thin;
          scrollbar-color: #51451f #08090b;
        }
        .kitchen-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        .kitchen-scrollbar::-webkit-scrollbar-track {
          background: #08090b;
          border-radius: 999px;
        }
        .kitchen-scrollbar::-webkit-scrollbar-thumb {
          background: #51451f;
          border-radius: 999px;
        }
        .kitchen-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #8b742c;
        }
      `}</style>
      <div className="mx-auto w-full max-w-md min-w-0">
        {/* Header */}
        <div className="overflow-hidden rounded-2xl border border-[#d4af37]/25 bg-[#111318] shadow-[0_8px_24px_rgba(0,0,0,0.28)]">
          <div className="flex items-center gap-3 p-3">
            <button
              type="button"
              onClick={() => setProfileOpen((open) => !open)}
              aria-label="Abrir Mi Perfil"
              aria-expanded={profileOpen}
              className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[#d4af37]/50 bg-[#08090b]"
            >
              {selectedDriver?.foto_perfil ? (
                <img src={selectedDriver.foto_perfil} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center text-xl text-[#d4af37]">👤</span>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-semibold">Hola, {selectedDriver?.nombre || 'Repartidor'}</h1>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Repartidor • En línea
              </p>
            </div>
            <Bell className="h-5 w-5 shrink-0 text-[#d4af37]" aria-label="Notificaciones" />
          </div>

          {profileOpen ? (
            <div className="border-t border-[#d4af37]/15 px-3 pb-3 pt-2">
              <h2 className="mb-2 text-sm font-semibold text-[#e2c76b]">Mi Perfil</h2>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-[#d4af37]/20 bg-[#08090b] p-2 text-xs text-slate-200">
                  <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[#d4af37]/30 bg-slate-900">
                    {selectedDriver?.foto_perfil ? <img src={selectedDriver.foto_perfil} alt="" className="h-full w-full object-cover" /> : null}
                  </span>
                  <span className="min-w-0">Foto de Perfil</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleUploadRepartidorAsset(e, 'foto_perfil')} />
                </label>
                <label className="flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-[#d4af37]/20 bg-[#08090b] p-2 text-xs text-slate-200">
                  <span className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-[#d4af37]/30 bg-slate-900">
                    {selectedDriver?.foto_portada ? <img src={selectedDriver.foto_portada} alt="" className="h-full w-full object-cover" /> : null}
                  </span>
                  <span className="min-w-0">Foto de Portada</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleUploadRepartidorAsset(e, 'foto_portada')} />
                </label>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <p className="truncate rounded-lg bg-white/5 px-2 py-1.5 text-slate-300">Nombre: {selectedDriver?.nombre || 'Repartidor'}</p>
                <p className="truncate rounded-lg bg-white/5 px-2 py-1.5 text-slate-300">Teléfono: {selectedDriver?.telefono || 'No indicado'}</p>
              </div>
              {isUploadingAsset ? <p className="mt-2 text-xs text-slate-400">Subiendo imagen...</p> : null}
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 flex min-h-9 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-slate-200 transition hover:border-rose-400/40 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                Cerrar sesión
              </button>
            </div>
          ) : null}
        </div>

        {/* Tabs */}
        <div className="mt-3">
          <div className="flex min-w-0 gap-1.5">
            <button onClick={() => setTab('mine')} className={`min-w-0 flex-1 rounded-xl border px-1.5 py-2 text-[11px] font-semibold ${tab === 'mine' ? 'border-[#d4af37]/40 bg-[#d4af37]/15 text-[#f0d978]' : 'border-white/5 bg-[#111318] text-slate-400'}`}>
              Mis Pedidos
            </button>
            <button onClick={() => setTab('kitchen')} className={`min-w-0 flex-1 rounded-xl border px-1.5 py-2 text-[11px] font-semibold ${tab === 'kitchen' ? 'border-[#d4af37]/40 bg-[#d4af37]/15 text-[#f0d978]' : 'border-white/5 bg-[#111318] text-slate-400'}`}>
              Monitor de Cocina
            </button>
            <button onClick={() => setTab('peers')} className={`min-w-0 flex-1 rounded-xl border px-1.5 py-2 text-[11px] font-semibold ${tab === 'peers' ? 'border-[#d4af37]/40 bg-[#d4af37]/15 text-[#f0d978]' : 'border-white/5 bg-[#111318] text-slate-400'}`}>
              Compañeros
            </button>
          </div>
        </div>

          <div className="mt-3 min-w-0">
            {tab === 'mine' ? (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl border border-[#d4af37]/20 bg-[#111318] px-3 py-2">
                  <p className="text-xs font-semibold text-slate-300">{assignedOrders.length} pedidos activos</p>
                  <p className="text-xs font-semibold text-[#e2c76b]">Hoy {formatCurrency(todayTotal)}</p>
                </div>
                {!assignedOrders.length ? (
                  <div className="rounded-xl border border-dashed border-[#d4af37]/20 bg-[#111318] p-6 text-center">
                    <Truck className="mx-auto mb-2 h-8 w-8 text-[#d4af37]/50" />
                    <p className="text-sm font-semibold text-slate-300">Sin pedidos asignados</p>
                    <p className="mt-1 text-xs text-slate-500">Los pedidos aparecerán aquí cuando estén en camino.</p>
                  </div>
                ) : null}
                {assignedOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  return (
                    <article key={order.id} className="min-w-0 overflow-hidden rounded-xl border border-[#d4af37]/20 bg-[#111318] shadow-[0_6px_18px_rgba(0,0,0,0.2)]">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                        className="flex w-full min-w-0 items-center gap-2.5 p-3 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-300">Pedido #{order.id?.slice(0, 8)}</span>
                            <span className="shrink-0 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">En camino</span>
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold text-white">{order.cliente_nombre}</p>
                          <p className="truncate text-xs text-slate-400">{order.cliente_direccion || 'Retiro'}{order.entre_calles ? ` · ${order.entre_calles}` : ''}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="text-right text-sm font-bold text-[#e2c76b]">{formatCurrency(order.total)}</span>
                          {isExpanded ? <ChevronDown className="h-4 w-4 text-[#d4af37]" /> : <ChevronRight className="h-4 w-4 text-[#d4af37]" />}
                        </div>
                      </button>

                      {isExpanded ? (
                        <div className="space-y-2.5 border-t border-[#d4af37]/15 px-3 pb-3 pt-2.5">
                          <div className="space-y-1">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Productos</p>
                            {order.items?.length ? order.items.map((product, itemIndex) => (
                              <div key={`${order.id}-${itemIndex}`} className="flex min-w-0 items-center justify-between gap-2 text-xs">
                                <span className="min-w-0 truncate text-slate-200">{product.cantidad} × {product.nombre}</span>
                                <span className="shrink-0 text-slate-400">{formatCurrency(product.precio * product.cantidad)}</span>
                              </div>
                            )) : <p className="text-xs text-slate-500">Sin productos cargados</p>}
                          </div>

                          <p className="text-[11px] text-slate-400">
                            Pedido recibido a las {new Date(order.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
                          </p>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="min-w-0 rounded-lg border border-[#d4af37]/15 bg-[#08090b] p-2 text-[11px]">
                              <p className="font-semibold text-[#e2c76b]">Cobro</p>
                              <p className="mt-0.5 truncate text-slate-300">{order.metodo_pago === 'efectivo' ? 'Efectivo' : 'Pago realizado'}</p>
                              <p className="truncate text-slate-400">
                                {order.metodo_pago === 'efectivo'
                                  ? `Vuelto ${formatCurrency(calculateCashChange(order.paga_con, order.subtotal, order.costo_envio))}`
                                  : 'Transferencia / Mercado Pago'}
                              </p>
                            </div>
                            <div className="min-w-0 rounded-lg border border-[#d4af37]/15 bg-[#08090b] p-2 text-[11px]">
                              <p className="font-semibold text-[#e2c76b]">Observaciones</p>
                              <p className="mt-0.5 line-clamp-2 text-slate-300">{order.notas || 'Sin observaciones'}</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            <a href={getMapsUrl(`${order.cliente_direccion || ''} ${order.entre_calles || ''}`)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-[#d4af37]/20 bg-[#08090b] px-1 text-[11px] font-semibold text-slate-200">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#d4af37]" /> GPS
                            </a>
                            {order.cliente_telefono ? (
                              <a href={getWhatsAppUrl(order.cliente_telefono)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-1 text-[11px] font-semibold text-emerald-200">
                                <MessageCircle className="h-3.5 w-3.5 shrink-0" /> WhatsApp
                              </a>
                            ) : (
                              <button type="button" disabled className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-emerald-400/10 bg-emerald-500/5 px-1 text-[11px] font-semibold text-emerald-200/40">
                                <MessageCircle className="h-3.5 w-3.5 shrink-0" /> WhatsApp
                              </button>
                            )}
                            {order.cliente_telefono ? (
                              <a href={`tel:${order.cliente_telefono}`} className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-[#d4af37]/20 bg-[#08090b] px-1 text-[11px] font-semibold text-slate-200">
                                <Phone className="h-3.5 w-3.5 shrink-0 text-[#d4af37]" /> Llamar
                              </a>
                            ) : (
                              <button type="button" disabled className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-[#d4af37]/10 bg-[#08090b] px-1 text-[11px] font-semibold text-slate-500">
                                <Phone className="h-3.5 w-3.5 shrink-0" /> Llamar
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDelivery(order)}
                            className="flex min-h-9 w-full items-center justify-center rounded-lg bg-[#d4af37] px-3 text-xs font-bold text-[#17140a] transition hover:bg-[#e2c76b]"
                          >
                            Marcar Completado
                          </button>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </section>
            ) : tab === 'kitchen' ? (
              <div className="max-h-[70vh] overflow-y-auto pr-2 kitchen-scrollbar">
                <div className="space-y-3">
                  {orders.filter((o) => o.estado === 'en_preparacion').map((order) => (
                    <div key={order.id} className="rounded-xl border border-[#d4af37]/20 bg-[#111318] p-3 shadow-[0_8px_20px_rgba(0,0,0,0.2)]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] uppercase tracking-[0.25em] text-[#d4af37]">#{order.id?.slice(0, 8)}</p>
                          <p className="mt-1 text-sm font-semibold text-white">{order.cliente_nombre}</p>
                          <p className="text-xs text-slate-400">{order.cliente_direccion || 'Retiro'}{order.entre_calles ? ` — ${order.entre_calles}` : ''}</p>
                        </div>
                        <span className="rounded-full bg-orange-500/10 px-2.5 py-1 text-[11px] font-semibold text-orange-300">Cocina</span>
                      </div>

                      <div className="mt-3 space-y-2">
                        {order.items?.length ? (
                          order.items.map((product, itemIndex) => (
                            <div key={`${order.id}-${itemIndex}`} className="flex items-center gap-2 rounded-xl border border-[#d4af37]/10 bg-[#08090b] px-2 py-2">
                              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-slate-800">
                                <img
                                  src={(product as any).imagen_url || '/placeholder-food.png'}
                                  alt={product.nombre}
                                  className="h-full w-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <p className="truncate text-sm font-semibold text-white">{product.nombre}</p>
                                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-400">x{product.cantidad}</span>
                                </div>
                                {product.notas || (product as any).observaciones ? (
                                  <p className="mt-1 truncate text-xs text-amber-300">{(product as any).notas || (product as any).observaciones}</p>
                                ) : null}
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className="text-sm text-slate-500">Sin productos cargados</p>
                        )}
                      </div>

                      {order.notas ? (
                        <div className="mt-3 rounded-xl border border-[#d4af37]/15 bg-[#08090b] px-3 py-2 text-xs text-slate-200">
                          <p className="font-semibold text-[#e2c76b]">Notas del pedido</p>
                          <p className="mt-1 text-slate-200">{order.notas}</p>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {repartidores.map((driver) => {
                  const assigned = orders.filter(o => o.repartidor_id === driver.id && o.estado === 'en_camino');
                  return (
                    <div key={driver.id} className="flex items-center justify-between rounded-xl border border-[#d4af37]/20 bg-[#111318] p-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{driver.nombre}</p>
                        <p className="text-xs text-slate-400">Asignados: {assigned.length}</p>
                      </div>
                      <div className="text-xs text-slate-400">{assigned.slice(0,3).map(a => <div key={a.id}>#{a.id?.slice(0,6)} {formatCurrency(a.total)}</div>)}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        {/* Footer */}
        <div className="mt-8 text-center text-xs text-slate-500 pb-4">
          <p>Última actualización: {new Date().toLocaleTimeString('es-AR')}</p>
        </div>
      </div>
    </div>
  );
}
