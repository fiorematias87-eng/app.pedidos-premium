import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock3, RotateCcw, Truck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Pedido, Repartidor } from '../../types/delivery';

type KanbanOrdersProps = {
  orders: Pedido[];
  repartidores: Repartidor[];
  getTimeElapsed: (createdAt: string) => string;
  getAssignedDriverName: (order: Pedido) => string;
  handleAdvanceStatus: (order: Pedido, nextState: Pedido['estado']) => Promise<void>;
  handleAssignAndSend: (order: Pedido, driverId: string) => Promise<void>;
  handleQuickAssign: (order: Pedido) => Promise<void>;
  formatCurrency: (value: number) => string;
  assignDriverSelection: Record<string, string>;
  setAssignDriverSelection: React.Dispatch<React.SetStateAction<Record<string, string>>>;
};

type TabKey = 'nuevos' | 'cocina' | 'camino' | 'completados' | 'historial';

type TabConfig = {
  key: TabKey;
  label: string;
  filter: (order: Pedido) => boolean;
  badgeClass: string;
};

export default function KanbanOrders({
  orders,
  repartidores,
  getTimeElapsed,
  getAssignedDriverName,
  handleAdvanceStatus,
  handleAssignAndSend,
  handleQuickAssign,
  formatCurrency,
  assignDriverSelection,
  setAssignDriverSelection,
}: KanbanOrdersProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('nuevos');
  const [activeOrderIndex, setActiveOrderIndex] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  const getDelayBadge = (createdAt: string) => {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));

    if (minutes < 10) {
      return {
        label: `${minutes}m`,
        className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
      };
    }

    if (minutes < 20) {
      return {
        label: `${minutes}m`,
        className: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
      };
    }

    return {
      label: `${minutes}m`,
      className: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
    };
  };

  const tabs: TabConfig[] = useMemo(
    () => [
      {
        key: 'nuevos',
        label: '📥 Nuevos',
        filter: (order) => order.estado === 'pendiente',
        badgeClass: 'status-pending',
      },
      {
        key: 'cocina',
        label: '🍳 En Cocina',
        filter: (order) => order.estado === 'en_preparacion',
        badgeClass: 'status-preparing',
      },
      {
        key: 'camino',
        label: '🛵 En Camino',
        filter: (order) => order.estado === 'en_camino',
        badgeClass: 'bg-cyan-500/15 text-cyan-300',
      },
      {
        key: 'completados',
        label: '✅ Completados',
        filter: (order) => order.estado === 'completado',
        badgeClass: 'bg-emerald-500/15 text-emerald-300',
      },
      {
        key: 'historial',
        label: '🕘 Historial',
        filter: (order) => order.estado === 'completado',
        badgeClass: 'bg-slate-700/80 text-slate-300',
      },
    ],
    []
  );

  const visibleOrders = useMemo(() => {
    const activeConfig = tabs.find((tab) => tab.key === activeTab);
    if (!activeConfig) return [];
    return [...orders.filter(activeConfig.filter)].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [activeTab, orders, tabs]);

  useEffect(() => {
    setActiveOrderIndex((index) => Math.min(index, Math.max(visibleOrders.length - 1, 0)));
  }, [visibleOrders.length]);

  const isKitchenTab = activeTab === 'cocina';
  const isHistoryTab = activeTab === 'historial';
  const scrollToOrder = (index: number) => {
    const carousel = carouselRef.current;
    const card = carousel?.querySelectorAll<HTMLElement>('[data-order-card]')[index];
    if (!carousel || !card) return;
    const cardLeft = card.getBoundingClientRect().left - carousel.getBoundingClientRect().left + carousel.scrollLeft;
    carousel.scrollTo({
      left: cardLeft - (carousel.clientWidth - card.offsetWidth) / 2,
      behavior: 'smooth',
    });
    setActiveOrderIndex(index);
  };

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-20 rounded-2xl border border-slate-800 bg-slate-950/95 p-2.5 shadow-lg shadow-slate-950/30 backdrop-blur sm:p-3">
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {tabs.map((tab) => {
            const count = orders.filter(tab.filter).length;
            const isActive = tab.key === activeTab;
            const activeTone = tab.key === 'nuevos'
              ? 'bg-blue-600 text-white'
              : tab.key === 'cocina'
                ? 'status-preparing'
                : tab.key === 'camino'
                  ? 'bg-sky-400 text-slate-950'
                  : tab.key === 'completados'
                    ? 'status-ready'
                    : 'bg-violet-400 text-slate-950';
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setActiveOrderIndex(0);
                  if (carouselRef.current) carouselRef.current.scrollLeft = 0;
                }}
                className={`min-h-11 shrink-0 rounded-full px-3 py-2 text-sm font-semibold transition ${isActive ? activeTone : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
              >
                {tab.label}
                <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${isActive ? 'bg-slate-950/20 text-slate-950' : tab.badgeClass}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        {visibleOrders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/30 p-6 text-center text-sm text-slate-500">
            No hay pedidos en esta pestaña.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 px-1">
              <p className="text-sm font-semibold text-slate-200">Pedido {Math.min(activeOrderIndex + 1, visibleOrders.length)} de {visibleOrders.length}</p>
              <div className="flex items-center gap-1.5" aria-label="Indicadores de pedidos">
                {visibleOrders.map((order, index) => (
                  <button
                    key={order.id}
                    type="button"
                    aria-label={`Ver pedido ${index + 1}`}
                    aria-current={Math.min(activeOrderIndex, visibleOrders.length - 1) === index ? 'true' : undefined}
                    onClick={() => scrollToOrder(index)}
                    className="flex h-8 min-w-5 items-center justify-center"
                  >
                    <span className={`h-1.5 rounded-full transition-all duration-300 ${Math.min(activeOrderIndex, visibleOrders.length - 1) === index ? 'w-5 bg-cyan-300' : 'w-1.5 bg-slate-600'}`} />
                  </button>
                ))}
              </div>
            </div>

            <div
              ref={carouselRef}
              onScroll={(event) => {
                const container = event.currentTarget;
                const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-order-card]'));
                const viewportCenter = container.scrollLeft + container.clientWidth / 2;
                const nearestIndex = cards.reduce(
                  (nearest, card, index) => {
                    const cardCenter = container.scrollLeft + card.getBoundingClientRect().left - container.getBoundingClientRect().left + card.offsetWidth / 2;
                    const distance = Math.abs(cardCenter - viewportCenter);
                    return distance < nearest.distance ? { index, distance } : nearest;
                  },
                  { index: 0, distance: Number.POSITIVE_INFINITY }
                );
                setActiveOrderIndex(nearestIndex.index);
              }}
              className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 scroll-smooth"
              style={{ scrollbarWidth: 'none' }}
            >
              <AnimatePresence initial={false} mode="popLayout">
                {visibleOrders.map((order) => {
              const selectedDriver = order.repartidor_id || assignDriverSelection[order.id] || '';
              const isPending = order.estado === 'pendiente';
              const isInKitchen = order.estado === 'en_preparacion';
              const delayBadge = getDelayBadge(order.created_at);
              const statusValue = order.estado as string;
              const statusLabel = statusValue === 'pendiente'
                ? 'Pendiente'
                : statusValue === 'en_preparacion'
                  ? 'En preparación'
                  : statusValue === 'en_camino'
                    ? 'En reparto'
                    : statusValue === 'cancelado'
                      ? 'Cancelado'
                      : 'Entregado';
              const statusTone = statusValue === 'pendiente'
                ? 'border-slate-800 status-pending border-t-blue-600'
                : statusValue === 'en_preparacion'
                  ? 'border-slate-800 status-preparing'
                  : statusValue === 'cancelado'
                    ? 'border-slate-800 status-cancelled border-t-rose-400'
                    : statusValue === 'en_camino'
                      ? 'border-slate-800 bg-sky-500/5 border-t-sky-400'
                      : 'border-slate-800 status-ready border-t-emerald-400';
              const statusBadgeTone = statusValue === 'pendiente'
                ? 'status-pending'
                : statusValue === 'en_preparacion'
                  ? 'status-preparing'
                  : statusValue === 'cancelado'
                    ? 'status-cancelled'
                    : 'status-ready';
              const primaryAction = isPending
                ? { label: 'Pasar a Cocina', run: () => handleAdvanceStatus(order, 'en_preparacion') }
                : isInKitchen
                  ? { label: 'Asignar delivery', run: () => handleQuickAssign(order) }
                  : order.estado === 'en_camino'
                    ? { label: 'Marcar entregado', run: () => handleAdvanceStatus(order, 'completado') }
                    : isHistoryTab
                      ? { label: 'Restaurar a cocina', run: () => handleAdvanceStatus(order, 'en_preparacion') }
                      : null;

              return (
                <motion.article
                  key={order.id}
                  data-order-card
                  layout="position"
                  initial={{ opacity: 0, x: 48 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -56 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 30, opacity: { duration: 0.18 } }}
                  whileTap={{ scale: 0.995 }}
                  className={`relative min-w-0 flex-[0_0_90%] snap-center overflow-hidden rounded-2xl border border-t-2 bg-slate-950/90 p-4 shadow-xl shadow-slate-950/30 transition-colors sm:flex-[0_0_min(90%,560px)] ${statusTone}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-lg font-bold leading-tight text-white">{order.cliente_nombre}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>#{order.id?.slice(0, 8)}</span>
                        {order.origen === 'whatsapp' ? <span className="text-emerald-300">WhatsApp</span> : null}
                        <span className={`rounded-full border px-2 py-0.5 font-semibold ${delayBadge.className}`}>{delayBadge.label}</span>
                      </div>
                      <p className="mt-1 break-words text-xs text-slate-300">{order.cliente_telefono} · {order.cliente_direccion || 'Retiro'}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadgeTone}`}>{statusLabel}</span>
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-3 border-b border-slate-800/80 pb-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Total del pedido</p>
                      <p className="mt-0.5 text-xl font-extrabold leading-tight text-emerald-300">{formatCurrency(order.total)}</p>
                    </div>
                    <span className="pb-1 text-xs text-slate-400">{order.items?.length || 0} productos</span>
                  </div>

                  {order.notas ? <p className="mt-3 max-w-full whitespace-normal break-words rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200">📝 {order.notas}</p> : null}

                  <div className="mt-3">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Detalle del pedido</p>
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                      {order.items?.length ? order.items.map((it, i) => {
                        const imageUrl = it.imagen_url || (it as any).imagen || (it as any).foto || (it as any).img || (it as any).producto?.imagen_url || (it as any).producto?.imagen || (it as any).producto?.foto || null;
                        const notes = (it as any).notas || (it as any).observaciones || null;
                        const name = it.nombre || 'Producto';
                        const description = (it as any).descripcion || (it as any).producto?.descripcion || null;
                        const quantity = it.cantidad || 1;
                        const itemTotal = Number(it.precio || 0) * Number(quantity);
                        return (
                          <div key={`${order.id}-${i}`} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/65 p-2.5">
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 p-1">
                              <img
                                src={imageUrl || 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27250%27%3E%3Crect width=%27400%27 height=%27250%27 fill=%27%23222%27/%3E%3Ctext x=%2750%25%27 y=%2750%25%27 dominant-baseline=%27middle%27 text-anchor=%27middle%27 font-size=%2720%27 fill=%27%23aaa%27%3ESin imagen%3C/text%3E%3C/svg%3E'}
                                alt={name}
                                className="h-full w-full object-contain"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27250%27%3E%3Crect width=%27400%27 height=%27250%27 fill=%27%23222%27/%3E%3Ctext x=%2750%25%27 y=%2750%25%27 dominant-baseline=%27middle%27 text-anchor=%27middle%27 font-size=%2720%27 fill=%27%23aaa%27%3ESin imagen%3C/text%3E%3C/svg%3E';
                                }}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                                <span className="shrink-0 text-xs font-bold text-cyan-300">{quantity}x</span>
                                <span className="min-w-0 break-words text-sm font-bold leading-snug text-white">{name}</span>
                                <span className="shrink-0 text-sm font-semibold text-emerald-300">- {formatCurrency(itemTotal)}</span>
                              </div>
                              {description ? <p className="mt-1 whitespace-normal break-words text-xs leading-relaxed text-slate-300">{description}</p> : null}
                              {notes ? <p className="mt-1 whitespace-normal break-words text-[11px] font-medium text-sky-200">Nota: {notes}</p> : null}
                            </div>
                          </div>
                        );
                      }) : (
                        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 px-3 py-3 text-sm text-slate-500">
                          Sin productos cargados
                        </div>
                      )}
                    </div>
                  </div>

                  {order.estado === 'en_camino' ? (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-cyan-700/50 bg-cyan-500/10 px-3 py-2 text-sm text-cyan-200">
                      <Truck className="h-4 w-4" />
                      {getAssignedDriverName(order)}
                      <span className="ml-auto flex items-center gap-1 text-xs"><Clock3 className="h-3 w-3" /> En reparto</span>
                    </div>
                  ) : null}

                  {isKitchenTab ? (
                    <select
                      value={selectedDriver}
                      onChange={(e) => {
                        const value = e.target.value;
                        setAssignDriverSelection((prev) => ({ ...prev, [order.id]: value }));
                        if (value) {
                          void handleAssignAndSend(order, value);
                        }
                      }}
                      className="mt-3 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none"
                    >
                      <option value="">Asignar repartidor</option>
                      {repartidores.map((driver) => (
                        <option key={driver.id} value={driver.id}>{driver.nombre}</option>
                      ))}
                    </select>
                  ) : null}

                  {order.estado === 'completado' ? (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-700/50 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
                      <CheckCircle2 className="h-4 w-4" /> Completado
                    </div>
                  ) : null}

                  {primaryAction ? (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void primaryAction.run()}
                        className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
                      >
                        {isPending ? <ArrowRight className="h-4 w-4" /> : isKitchenTab ? <Truck className="h-4 w-4" /> : isHistoryTab ? <RotateCcw className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                        {primaryAction.label}
                      </button>
                      {!isHistoryTab ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`¿Cancelar el pedido de ${order.cliente_nombre}?`)) {
                              void handleAdvanceStatus(order, 'cancelado');
                            }
                          }}
                          className="min-h-11 rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/20"
                        >
                          <X className="mr-1 inline h-4 w-4" />
                          Cancelar
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </motion.article>
              );
                })}
              </AnimatePresence>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
