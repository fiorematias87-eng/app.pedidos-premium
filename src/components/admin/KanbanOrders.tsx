import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronDown, Clock3, Inbox, MapPin, Search, Truck } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Pedido, Repartidor } from '../../types/delivery';
import { calculateCashChange, parseNumericAmount } from '../../utils/formatters';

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
  weeklySales: Array<{ date: string; day: string; total: number }>;
  activeDrivers: Repartidor[];
  focusNewOrdersSignal?: number;
  focusOrderId?: string | null;
  ordersLoading: boolean;
  ordersError: boolean;
  onViewHistory: () => void;
  onRetryOrders: () => void;
};

type StatusFilter = 'todos' | 'nuevos' | 'cocina' | 'camino' | 'completados';
type StatusStyle = { label: string; badge: string; card: string; edge: string; surface: string };

const statusStyles: Record<Pedido['estado'], StatusStyle> = {
  pendiente: { label: 'PENDIENTE', badge: 'bg-orange-600 text-white', card: 'border-amber-400 bg-yellow-100 border-l-orange-600', edge: 'border-l-orange-600', surface: 'bg-yellow-100' },
  en_preparacion: { label: 'EN COCINA', badge: 'bg-orange-800 text-white', card: 'border-amber-300 bg-yellow-100 border-l-amber-700', edge: 'border-l-amber-700', surface: 'bg-yellow-100' },
  en_camino: { label: 'EN CAMINO', badge: 'bg-blue-700 text-white', card: 'border-blue-300 bg-blue-50 border-l-blue-700', edge: 'border-l-blue-700', surface: 'bg-blue-50' },
  completado: { label: 'COMPLETADO', badge: 'bg-green-700 text-white', card: 'border-green-300 bg-green-50 border-l-green-700', edge: 'border-l-green-700', surface: 'bg-green-50' },
  entregado: { label: 'ENTREGADO', badge: 'bg-green-700 text-white', card: 'border-green-300 bg-green-50 border-l-green-700', edge: 'border-l-green-700', surface: 'bg-green-50' },
  cancelado: { label: 'CANCELADO', badge: 'bg-red-700 text-white', card: 'border-red-300 bg-red-50 border-l-red-700', edge: 'border-l-red-700', surface: 'bg-red-50' },
};

const statusFilters: Array<{ key: StatusFilter; label: string }> = [
  { key: 'todos', label: 'Todos' },
  { key: 'nuevos', label: 'Nuevos' },
  { key: 'cocina', label: 'En Cocina' },
  { key: 'camino', label: 'En Camino' },
  { key: 'completados', label: 'Completados' },
];

const filterOrdersByStatus = (order: Pedido, filter: StatusFilter) => {
  if (filter === 'todos') return true;
  if (filter === 'nuevos') return order.estado === 'pendiente';
  if (filter === 'cocina') return order.estado === 'en_preparacion';
  if (filter === 'camino') return order.estado === 'en_camino';
  if (filter === 'completados') return order.estado === 'completado' || order.estado === 'entregado';
  return order.estado === 'completado' || order.estado === 'entregado';
};

const getNextAction = (order: Pedido) => {
  if (order.estado === 'pendiente') return { label: 'ACEPTAR', icon: ArrowRight, tone: 'bg-green-700 hover:bg-green-800', next: 'en_preparacion' as const };
  if (order.estado === 'en_preparacion') return { label: 'MARCAR ENVIADO', icon: Truck, tone: 'bg-blue-700 hover:bg-blue-800', next: null };
  if (order.estado === 'en_camino') return { label: 'MARCAR ENTREGADO', icon: CheckCircle2, tone: 'bg-green-700 hover:bg-green-800', next: 'entregado' as const };
  return null;
};

function OrderDetails({
  order,
  repartidores,
  selectedDriver,
  getAssignedDriverName,
  handleAdvanceStatus,
  handleAssignAndSend,
  setAssignDriverSelection,
  formatCurrency,
  showRestore,
}: {
  order: Pedido;
  repartidores: Repartidor[];
  selectedDriver: string;
  getAssignedDriverName: (order: Pedido) => string;
  handleAdvanceStatus: KanbanOrdersProps['handleAdvanceStatus'];
  handleAssignAndSend: KanbanOrdersProps['handleAssignAndSend'];
  setAssignDriverSelection: KanbanOrdersProps['setAssignDriverSelection'];
  formatCurrency: KanbanOrdersProps['formatCurrency'];
  showRestore: boolean;
}) {
  return (
    <div className="space-y-3 border-t border-slate-200 px-3 py-3 text-left sm:px-4">
      <div className="flex items-start gap-2 text-sm text-slate-800">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <div className="min-w-0">
          <p className="break-words font-medium">{order.cliente_direccion || 'Retiro en el local'}</p>
          {order.entre_calles ? <p className="mt-0.5 text-xs text-slate-600">Entre calles: {order.entre_calles}</p> : null}
          {order.cliente_telefono ? <a href={`tel:${order.cliente_telefono}`} className="mt-0.5 inline-block text-xs font-semibold text-blue-700">{order.cliente_telefono}</a> : null}
        </div>
      </div>

      {order.notas ? <p className="rounded-lg border border-amber-400 bg-yellow-100 px-3 py-2 text-sm font-semibold text-amber-950">📝 {order.notas}</p> : null}

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {order.items?.length ? order.items.map((item, index) => {
          const itemDetails = item as typeof item & {
            descripcion?: string | null;
            foto?: string | null;
            imagen?: string | null;
            img?: string | null;
            notas?: string | null;
            observaciones?: string | null;
            producto?: { descripcion?: string | null; imagen?: string | null; imagen_url?: string | null; foto?: string | null };
          };
          const imageUrl = item.imagen_url || itemDetails.imagen || itemDetails.foto || itemDetails.img || itemDetails.producto?.imagen_url || itemDetails.producto?.imagen || itemDetails.producto?.foto;
          const notes = itemDetails.notas || itemDetails.observaciones;
          const description = itemDetails.descripcion || itemDetails.producto?.descripcion;
          return (
            <div key={`${order.id}-${index}`} className="flex min-w-0 items-center gap-2 px-3 py-2 text-sm">
              {imageUrl ? <img src={imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white object-contain" /> : null}
              <div className="min-w-0 flex-1">
                <p className="break-words text-slate-800"><strong className="mr-1 text-slate-950">{item.cantidad || 1}×</strong>{item.nombre || 'Producto'}</p>
                {description ? <p className="mt-0.5 break-words text-xs text-slate-600">{description}</p> : null}
                {notes ? <p className="mt-0.5 break-words rounded bg-yellow-100 px-2 py-1 text-xs font-semibold text-amber-950">Nota: {notes}</p> : null}
              </div>
              <span data-price className="shrink-0 font-semibold text-slate-900">{formatCurrency(Number(item.precio || 0) * Number(item.cantidad || 1))}</span>
            </div>
          );
        }) : <p className="px-3 py-2 text-sm text-slate-600">Sin productos cargados</p>}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {order.origen === 'whatsapp' ? <span className="font-semibold text-green-700">Origen: WhatsApp</span> : null}
        <span>Subtotal: {formatCurrency(Number(order.subtotal || 0))}</span>
        <span>Pago: {order.metodo_pago === 'efectivo' ? 'Efectivo' : 'Transferencia'}</span>
        <span>Envío: {formatCurrency(Number(order.costo_envio || 0))}</span>
        {order.metodo_pago === 'efectivo' ? <span>Paga con: {formatCurrency(parseNumericAmount(order.paga_con))}</span> : null}
        {order.metodo_pago === 'efectivo' ? <span>Cambio: {formatCurrency(calculateCashChange(order.paga_con, order.subtotal, order.costo_envio))}</span> : null}
        {order.estado === 'en_camino' ? <span>Repartidor: {getAssignedDriverName(order)}</span> : null}
      </div>

      {order.estado === 'en_preparacion' ? (
        <label className="block text-xs font-semibold text-slate-700">
          Asignar repartidor
          <select
            value={selectedDriver}
            onChange={(event) => {
              const value = event.target.value;
              setAssignDriverSelection((previous) => ({ ...previous, [order.id]: value }));
              if (value) void handleAssignAndSend(order, value);
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Seleccionar repartidor</option>
            {repartidores.map((driver) => <option key={driver.id} value={driver.id}>{driver.nombre}</option>)}
          </select>
        </label>
      ) : null}

      {order.estado === 'pendiente' || order.estado === 'en_preparacion' ? (
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`¿Cancelar el pedido de ${order.cliente_nombre}?`)) {
              void handleAdvanceStatus(order, 'cancelado');
            }
          }}
          className="min-h-10 rounded-lg border border-red-600 bg-white px-3 py-1.5 text-sm font-bold text-red-700 hover:bg-red-50"
        >
          Cancelar pedido
        </button>
      ) : null}
      {showRestore ? (
        <button
          type="button"
          onClick={() => void handleAdvanceStatus(order, 'en_preparacion')}
          className="min-h-10 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          Restaurar a cocina
        </button>
      ) : null}
    </div>
  );
}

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
  weeklySales,
  activeDrivers,
  focusNewOrdersSignal = 0,
  focusOrderId = null,
  ordersLoading,
  ordersError,
  onViewHistory,
  onRetryOrders,
}: KanbanOrdersProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [search, setSearch] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [sentFeedbackOrderIds, setSentFeedbackOrderIds] = useState<Set<string>>(() => new Set());
  const sentFeedbackTimers = useRef<Map<string, number>>(new Map());

  useEffect(() => () => {
    sentFeedbackTimers.current.forEach((timer) => window.clearTimeout(timer));
    sentFeedbackTimers.current.clear();
  }, []);

  const showSentFeedback = (orderId: string) => {
    setSentFeedbackOrderIds((previous) => new Set(previous).add(orderId));
    const previousTimer = sentFeedbackTimers.current.get(orderId);
    if (previousTimer) window.clearTimeout(previousTimer);
    const timer = window.setTimeout(() => {
      setSentFeedbackOrderIds((previous) => {
        const next = new Set(previous);
        next.delete(orderId);
        return next;
      });
      sentFeedbackTimers.current.delete(orderId);
    }, 1000);
    sentFeedbackTimers.current.set(orderId, timer);
  };

  useEffect(() => {
    if (focusNewOrdersSignal > 0) {
      setSearch(focusOrderId || '');
      setStatusFilter('nuevos');
      setExpandedOrderId(focusOrderId);
    }
  }, [focusNewOrdersSignal, focusOrderId]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return [...orders]
      .filter((order) => filterOrdersByStatus(order, statusFilter))
      .filter((order) => !query || order.cliente_nombre.toLocaleLowerCase().includes(query) || order.id.toLocaleLowerCase().includes(query))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [orders, search, statusFilter]);

  const runPrimaryAction = (order: Pedido) => {
    const action = getNextAction(order);
    if (!action) return;
    if (action.next) {
      void handleAdvanceStatus(order, action.next);
    } else {
      showSentFeedback(order.id);
      void handleQuickAssign(order);
    }
  };

  const renderOrderContents = (order: Pedido, compact = false) => {
    const status = statusStyles[order.estado];
    const createdTime = new Date(order.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

    return (
      <span className={compact ? 'grid min-w-0 grid-cols-[2.4rem_minmax(0,1fr)_auto] grid-rows-2 items-center gap-x-1 gap-y-1 px-2 py-2 text-left' : 'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-3 text-left'}>
          <span className={`shrink-0 text-[10px] font-bold text-slate-600 sm:text-xs ${compact ? 'col-start-1 row-start-1' : ''}`}>#{order.id.slice(0, 5)}</span>
          <span className={`min-w-0 truncate font-bold text-slate-950 ${compact ? 'col-start-2 row-start-1 text-xs' : 'flex-1 basis-24 text-sm'}`}>{order.cliente_nombre}</span>
          <span data-price className={`shrink-0 font-black text-black ${compact ? 'col-start-3 row-start-1 text-sm' : 'text-base'}`}>{formatCurrency(order.total)}</span>
          <span data-order-status-badge className={`shrink-0 rounded-full px-1.5 py-1 text-center font-extrabold leading-none text-white ${compact ? 'col-span-2 col-start-1 row-start-2 max-w-[5.2rem] text-[9px] sm:text-[10px]' : 'text-[10px]' } ${status.badge}`}>{status.label}</span>
          <span className={`flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-slate-600 ${compact ? 'col-start-3 row-start-2 justify-end' : ''}`}><Clock3 className="h-3 w-3" />{createdTime}{compact ? <ChevronDown className={`ml-0.5 h-3 w-3 transition ${expandedOrderId === order.id ? 'rotate-180' : ''}`} /> : null}</span>
          {!compact ? <span className="ml-auto shrink-0 text-xs text-slate-500">{getTimeElapsed(order.created_at)}</span> : null}
      </span>
    );
  };

  const renderDetails = (order: Pedido) => (
    <OrderDetails
      order={order}
      repartidores={repartidores}
      selectedDriver={order.repartidor_id || assignDriverSelection[order.id] || ''}
      getAssignedDriverName={getAssignedDriverName}
      handleAdvanceStatus={handleAdvanceStatus}
      handleAssignAndSend={handleAssignAndSend}
      setAssignDriverSelection={setAssignDriverSelection}
      formatCurrency={formatCurrency}
      showRestore={order.estado === 'completado' || order.estado === 'entregado'}
    />
  );

  const renderPrimaryAction = (order: Pedido, compact = false) => {
    const action = getNextAction(order);
    if (!action) return null;
    const showSentFeedbackState = sentFeedbackOrderIds.has(order.id);
    return (
      <motion.button
        type="button"
        data-primary-action
        data-compact-action={compact ? '' : undefined}
        onClick={() => runPrimaryAction(order)}
        animate={showSentFeedbackState ? { scale: [1, 0.95, 1.08, 1] } : { scale: 1 }}
        transition={{ duration: showSentFeedbackState ? 0.45 : 0.18, ease: 'easeOut' }}
        className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold text-white transition-colors ${showSentFeedbackState ? 'admin-sent-feedback' : action.tone} ${compact ? 'h-12 w-[4.75rem] min-h-0 flex-col gap-0.5 px-1 text-[10px] leading-tight' : 'w-full sm:text-sm'}`}
        aria-label={`${action.label}: ${order.cliente_nombre}`}
        title={action.label}
      >
        <action.icon className={`shrink-0 ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'}`} />
        {action.label}
      </motion.button>
    );
  };

  const maxWeeklySales = Math.max(0, ...weeklySales.map((entry) => entry.total));

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <label className="relative block min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre o N°"
            aria-label="Buscar pedidos por nombre o número"
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        <div className="flex flex-wrap gap-1.5">
          {statusFilters.map((filter) => {
            const count = orders.filter((order) => filterOrdersByStatus(order, filter.key)).length;
            const active = statusFilter === filter.key;
            const style = filter.key === 'nuevos' ? 'bg-orange-600' : filter.key === 'cocina' ? 'bg-orange-800' : filter.key === 'camino' ? 'bg-blue-700' : filter.key === 'completados' ? 'bg-green-700' : 'bg-slate-700';
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setStatusFilter(filter.key)}
                className={`min-h-9 rounded-full px-3 py-1.5 text-xs font-bold transition ${active ? `${style} text-white` : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                {filter.label}<span className={`ml-1.5 font-bold ${active ? '' : 'text-slate-500'}`}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between px-1 text-sm text-slate-700">
        <span className="font-semibold">{filteredOrders.length} {filteredOrders.length === 1 ? 'pedido' : 'pedidos'} en vivo</span>
      </div>

      {ordersError ? (
        <div className="flex justify-center">
          <button type="button" onClick={onRetryOrders} className="min-h-9 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-50">Reintentar</button>
        </div>
      ) : ordersLoading ? (
        <div aria-label="Cargando pedidos" aria-busy="true" className="space-y-2">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="flex min-h-[4.5rem] items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 animate-pulse">
              <span className="h-10 w-10 rounded-lg bg-slate-200" />
              <span className="flex-1 space-y-2">
                <span className="block h-3 w-2/5 rounded bg-slate-200" />
                <span className="block h-3 w-1/4 rounded bg-slate-100" />
              </span>
              <span className="h-8 w-20 rounded-lg bg-slate-200" />
            </div>
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        statusFilter === 'nuevos' && !search.trim() ? (
          <div className="rounded-2xl border border-orange-200 bg-white px-5 py-9 text-center shadow-sm sm:py-12">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-orange-700">
              <Inbox className="h-8 w-8" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-slate-950">Sin pedidos nuevos, ¡todo al día!</h3>
            <p className="mt-1 text-sm text-slate-600">Cuando entre un pedido, lo vas a ver acá.</p>
            <button type="button" onClick={onViewHistory} className="mt-5 min-h-11 rounded-xl bg-orange-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-800">
              Ver historial
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
            No hay pedidos que coincidan con estos filtros.
          </div>
        )
      ) : null}

      {!ordersLoading && !ordersError && filteredOrders.length > 0 ? <div className="space-y-1.5 lg:hidden">
        <AnimatePresence initial={false}>
          {filteredOrders.map((order) => {
            const status = statusStyles[order.estado];
            const isExpanded = expandedOrderId === order.id;
            return (
              <motion.article
                key={order.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className={`overflow-hidden rounded-xl border border-l-[6px] shadow-sm transition-colors duration-700 ease-in-out ${sentFeedbackOrderIds.has(order.id) ? 'admin-sent-feedback-card' : status.card} ${order.estado === 'pendiente' ? 'ring-2 ring-orange-400/40' : ''}`}
              >
                <div className={`grid min-w-0 items-center ${getNextAction(order) ? 'grid-cols-[minmax(0,1fr)_5rem]' : 'grid-cols-1'}`}>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                    className="min-h-0 min-w-0 text-left"
                  >
                    {renderOrderContents(order, true)}
                  </button>
                  {getNextAction(order) ? <div className="flex h-full items-center justify-center border-l border-slate-200/80">{renderPrimaryAction(order, true)}</div> : null}
                </div>
                <AnimatePresence initial={false}>
                  {isExpanded ? (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: 'easeInOut' }} className="overflow-hidden">
                      {renderDetails(order)}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div> : null}

      {!ordersLoading && !ordersError && filteredOrders.length > 0 ? <div className="hidden items-start gap-4 lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(17rem,0.9fr)]">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3">
            <h3 className="text-base font-extrabold text-slate-950">Pedidos en Vivo</h3>
          </div>
          {filteredOrders.length ? (
            <table className="w-full table-fixed border-collapse text-left">
              <colgroup>
                <col className="w-[15%]" />
                <col className="w-[25%]" />
                <col className="w-[17%]" />
                <col className="w-[18%]" />
                <col className="w-[25%]" />
              </colgroup>
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-2 py-2">Pedido</th>
                  <th className="px-2 py-2">Cliente</th>
                  <th className="px-2 py-2">Total</th>
                  <th className="px-2 py-2">Estado</th>
                  <th className="px-2 py-2">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => {
                  const status = statusStyles[order.estado];
                  const expanded = expandedOrderId === order.id;
                  return (
                    <React.Fragment key={order.id}>
                      <tr className={`border-b border-slate-200 ${order.estado === 'pendiente' ? 'ring-1 ring-inset ring-orange-400/40' : ''}`}>
                        <td className={`border-l-[6px] px-2 py-2 transition-colors duration-700 ease-in-out ${sentFeedbackOrderIds.has(order.id) ? 'admin-sent-feedback-card' : `${status.edge} ${status.surface}`}`}>
                          <button type="button" aria-expanded={expanded} onClick={() => setExpandedOrderId(expanded ? null : order.id)} className="flex min-h-0 w-full items-center gap-1 text-left">
                            <span className="truncate text-[11px] font-extrabold text-slate-900">#{order.id.slice(0, 6)}</span>
                            <ChevronDown className={`h-3 w-3 shrink-0 text-slate-600 transition ${expanded ? 'rotate-180' : ''}`} />
                          </button>
                          <span className="mt-0.5 block text-[9px] text-slate-600">{new Date(order.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</span>
                        </td>
                        <td className="min-w-0 px-2 py-2">
                          <span className="block truncate text-xs font-bold text-slate-950">{order.cliente_nombre}</span>
                          <span className="block truncate text-[10px] text-slate-600">{order.cliente_telefono}</span>
                        </td>
                        <td className="px-2 py-2 text-sm font-extrabold text-black">{formatCurrency(order.total)}</td>
                        <td className="px-1 py-2">
                          <span data-order-status-badge className={`inline-block max-w-full rounded-full px-2 py-1 text-center text-[9px] font-extrabold leading-tight text-white ${status.badge}`}>{status.label}</span>
                        </td>
                        <td className="px-2 py-2">{renderPrimaryAction(order)}</td>
                      </tr>
                      {expanded ? <tr><td colSpan={5} className="border-b border-slate-200 bg-slate-50"><AnimatePresence initial={false}><motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: 'easeInOut' }} className="overflow-hidden">{renderDetails(order)}</motion.div></AnimatePresence></td></tr> : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="p-6 text-center text-sm text-slate-600">No hay pedidos para mostrar.</p>}
        </section>

        <aside className="min-w-0 space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-950">Ventas de la semana</h3>
                <p className="text-xs text-slate-500">Lunes a domingo</p>
              </div>
              <span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-bold text-orange-800">ARS</span>
            </div>
            <div role="img" aria-label="Gráfico de ventas diarias de esta semana" className="grid h-36 grid-cols-7 gap-2">
              {weeklySales.map((entry) => (
                <div key={entry.date} className="flex min-w-0 flex-col items-center justify-end gap-1">
                  <span className="text-center text-[9px] font-semibold text-slate-700" title={formatCurrency(entry.total)}>{entry.total ? `${Math.round(entry.total / 1000)}k` : '—'}</span>
                  <div className="flex h-24 w-full items-end rounded-t-md bg-orange-50">
                    <div className="w-full rounded-t-md bg-orange-500 transition-all" style={{ height: `${maxWeeklySales ? Math.max(5, (entry.total / maxWeeklySales) * 100) : 5}%` }} />
                  </div>
                  <span className="text-[9px] font-semibold capitalize text-slate-600">{entry.day}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-slate-950">Repartidores activos</h3>
              <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-extrabold text-green-800">{activeDrivers.length}</span>
            </div>
            {activeDrivers.length ? (
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {activeDrivers.map((driver) => (
                  <div key={driver.id} className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{driver.nombre}</p>
                      <p className="truncate text-xs text-slate-600">{driver.telefono || 'Sin teléfono'}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-extrabold text-white ${driver.estado === 'disponible' ? 'bg-green-700' : 'bg-orange-800'}`}>
                      {driver.estado === 'disponible' ? 'DISPONIBLE' : 'OCUPADO'}
                    </span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-slate-600">No hay repartidores activos.</p>}
          </section>
        </aside>
      </div> : null}
    </div>
  );
}
