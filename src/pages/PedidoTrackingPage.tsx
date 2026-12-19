import React, { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Circle, Clock3, MapPin, Truck } from 'lucide-react';
import { normalizePedido, pedidosService } from '../services/pedidos.service';
import { supabase } from '../lib/supabase';
import type { Pedido } from '../types/delivery';

const steps = [
  { key: 'pendiente', label: 'Pendiente', icon: Clock3 },
  { key: 'en_preparacion', label: 'En Preparación', icon: Circle },
  { key: 'en_camino', label: 'En Camino', icon: Truck },
  { key: 'completado', label: 'Completado', icon: CheckCircle2 },
] as const;

const statusOrder: Record<string, number> = {
  pendiente: 0,
  en_preparacion: 1,
  en_camino: 2,
  completado: 3,
};

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);

export default function PedidoTrackingPage() {
  const { id } = useParams();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deliveryCountdown, setDeliveryCountdown] = useState(300);
  const [isSecuringInBag, setIsSecuringInBag] = useState(true);

  useEffect(() => {
    if (!id) {
      setIsLoading(false);
      setLoadError('No se encontró el identificador del pedido.');
      return;
    }
    let isMounted = true;
    const load = async () => {
      try {
        const data = await pedidosService.getPedido(id);
        if (isMounted) {
          if (data) {
            setPedido(data);
          } else {
            setLoadError('No se encontró el pedido solicitado.');
          }
        }
      } catch (error) {
        console.error('Error cargando el seguimiento del pedido:', error);
        if (isMounted) setLoadError('No se pudo cargar el seguimiento del pedido.');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    void load();

    const channel = supabase.channel(`tracking-${id}`);
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos', filter: `id=eq.${id}` }, (payload) => {
      try {
        const next = payload.new ?? payload.old;
        const nuevoPedidoNormalizado = normalizePedido(next as Partial<Pedido> | null);
        if (nuevoPedidoNormalizado) setPedido(nuevoPedidoNormalizado);
      } catch (error) {
        console.error('Error procesando actualización Realtime del pedido:', error);
        if (isMounted) setLoadError('Se recibió una actualización inválida del pedido.');
      }
    });
    channel.subscribe();

    return () => {
      isMounted = false;
      channel.unsubscribe();
    };
  }, [id]);

  const formatCountdown = (seconds: number) => {
    const total = Math.max(0, seconds);
    const minutes = String(Math.floor(total / 60)).padStart(2, '0');
    const secs = String(total % 60).padStart(2, '0');
    return `${minutes}:${secs}`;
  };

  useEffect(() => {
    if (!pedido) return;

    const driverName = pedido.repartidor_nombre || (pedido as any)?.repartidorNombre;
    const orderState = String(pedido.estado).toLowerCase();
    const isPackingState = ['asignado', 'en_preparacion'].includes(orderState);
    const isInTransit = orderState === 'en_camino';

    if (isInTransit) {
      setDeliveryCountdown(0);
      setIsSecuringInBag(false);
      return;
    }

    if (!isPackingState || !driverName) {
      setDeliveryCountdown(300);
      setIsSecuringInBag(true);
      return;
    }

    setDeliveryCountdown(300);
    setIsSecuringInBag(true);

    const timer = window.setInterval(() => {
      setDeliveryCountdown((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          setIsSecuringInBag(false);
          return 0;
        }
        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [pedido?.estado, pedido?.repartidor_nombre, (pedido as any)?.repartidorNombre]);

  const currentStep = useMemo(() => {
    if (!pedido) return 0;
    return statusOrder[pedido.estado] ?? 0;
  }, [pedido]);

  const assignedDriverName = pedido?.repartidor_nombre || (pedido as any)?.repartidorNombre || null;
  const driverDisplayName = assignedDriverName || 'nuestro repartidor';
  const orderState = String(pedido?.estado ?? '').toLowerCase();
  const isPackingState = ['asignado', 'en_preparacion'].includes(orderState);
  const isInTransit = orderState === 'en_camino';
  const showDeliveryCard = Boolean(pedido && assignedDriverName && (isPackingState || isInTransit));

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#020617] p-4 text-slate-100">
        <div className="mx-auto max-w-3xl rounded-[28px] border border-slate-800 bg-[#07111f] p-6">
          <p className="text-sm text-cyan-400">Cargando seguimiento...</p>
        </div>
      </div>
    );
  }

  if (loadError || !pedido) {
    return (
      <div className="min-h-screen bg-[#020617] p-4 text-slate-100">
        <div className="mx-auto max-w-3xl rounded-[28px] border border-rose-900/70 bg-[#07111f] p-6">
          <p className="text-sm text-rose-300">{loadError || 'No se pudo cargar el seguimiento del pedido.'}</p>
          <Link to="/" className="mt-4 inline-flex items-center gap-2 rounded-full border border-slate-700 px-3 py-2 text-sm text-slate-300">
            <ArrowLeft className="h-4 w-4" /> Volver al menú
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#020617] p-4 text-slate-100">
      <div className="mx-auto max-w-3xl rounded-[28px] border border-slate-800 bg-[#07111f] p-4 sm:p-6">
        <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-slate-700 px-3 py-2 text-sm text-slate-300">
          <ArrowLeft className="h-4 w-4" /> Volver al menú
        </Link>

        <div className="mt-4 rounded-[24px] border border-cyan-900/70 bg-slate-900/70 p-4">
          <p className="text-sm uppercase tracking-[0.3em] text-cyan-400">Seguimiento de pedido</p>
          <h1 className="mt-2 text-2xl font-semibold text-white">{pedido.cliente_nombre}</h1>
          <p className="mt-2 text-sm text-slate-400">{pedido.cliente_direccion}</p>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-[24px] border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-cyan-400">
              <Truck className="h-4 w-4" />
              <span className="text-sm font-semibold">Estado</span>
            </div>
            <div className="mt-3 space-y-3">
              {steps.map((step, index) => {
                const Icon = step.icon;
                const isActive = index <= currentStep;
                return (
                  <div key={step.key} className="flex items-center gap-3">
                    <div className={`rounded-full p-2 ${isActive ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-500'}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className={`text-sm font-medium ${isActive ? 'text-white' : 'text-slate-500'}`}>{step.label}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-[24px] border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-blue-600">
              <MapPin className="h-4 w-4" />
              <span className="text-sm font-semibold">Detalle</span>
            </div>
            <div className="mt-3 space-y-2">
              <p className="text-sm text-slate-400">Método de entrega: <span className="font-medium text-white">{pedido.metodo_entrega === 'retiro' ? 'Retiro' : 'Delivery'}</span></p>
              <p className="text-sm text-slate-400">Método de pago: <span className="font-medium text-white">{pedido.metodo_pago === 'transferencia' ? 'Transferencia' : 'Efectivo'}</span></p>
              <p className="text-sm text-slate-400">Total: <span className="font-medium text-white">{formatCurrency(pedido.total)}</span></p>
            </div>
          </div>
        </div>

        {showDeliveryCard ? (
          <div className="mt-4 rounded-2xl border border-gray-100 bg-white p-5 text-gray-900 shadow-xl">
            <div className="mb-5 flex items-center gap-3" aria-hidden="true">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-blue-100">
                <div className={`h-full rounded-full bg-blue-500 transition-all duration-700 ${isInTransit ? 'w-full' : 'w-2/3 animate-pulse'}`} />
              </div>
              <span className="h-2 w-2 animate-pulse rounded-full bg-blue-500" />
            </div>
            {isInTransit ? (
              <>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">Entrega en curso</p>
                <h2 className="mt-3 text-2xl font-semibold text-gray-900">¡En camino!</h2>
                <p className="mt-2 text-sm leading-6 text-gray-600">
                  <strong className="font-bold text-gray-900">{driverDisplayName}</strong> ya está acercándose a tu dirección. Tu pedido llegará pronto.
                </p>
              </>
            ) : isSecuringInBag ? (
              <>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">Preparando tu entrega</p>
                <h2 className="mt-3 text-xl font-semibold text-gray-900">¡Buenas noticias!</h2>
                <p className="mt-2 text-sm leading-6 text-gray-600">
                  <strong className="font-bold text-gray-900">{driverDisplayName}</strong> ya tiene tu pedido en sus manos. Está asegurándolo en su mochila térmica para que te llegue perfecto y calentito.
                </p>
                <div className="mt-5 flex items-center justify-between gap-4 rounded-xl bg-gray-50 px-4 py-3">
                  <span className="text-sm font-medium text-gray-600">Sale en</span>
                  <span className="font-mono text-3xl font-semibold tabular-nums text-gray-800 animate-pulse">
                    {formatCountdown(deliveryCountdown)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">Entrega preparada</p>
                <h2 className="mt-3 text-xl font-semibold text-gray-900">Tu pedido está listo</h2>
                <p className="mt-2 text-sm leading-6 text-gray-600">
                  <strong className="font-bold text-gray-900">{driverDisplayName}</strong> está por salir con tu pedido.
                </p>
              </>
            )}
          </div>
        ) : null}

        <div className="mt-4 rounded-[24px] border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-sm font-semibold text-white">Productos</p>
          <div className="mt-3 space-y-2">
            {pedido.items.map((item, index) => (
              <div key={`${item.nombre}-${index}`} className="flex items-center justify-between rounded-2xl bg-slate-950/80 px-3 py-2 text-sm text-slate-300">
                <span>{item.cantidad}× {item.nombre}</span>
                <span>{formatCurrency(item.precio * item.cantidad)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
