export type EstadoPedido = 'pendiente' | 'en_preparacion' | 'en_camino' | 'completado' | 'entregado' | 'cancelado';

export interface TiendaConfig {
  id: string;
  nombre: string;
  descripcion?: string;
  subtitulo?: string | null;
  logo_url?: string | null;
  portada_url?: string | null;
  direccion?: string | null;
  telefono?: string | null;
  banco?: string | null;
  titular_nombre?: string | null;
  titular_cuit?: string | null;
  cbu_cvu?: string | null;
  alias?: string | null;
  abierto?: boolean | null;
  hora_apertura?: string | null;
  hora_cierre?: string | null;
  puntos_juego_activo?: boolean | null;
  puntos_requeridos?: number | null;
  puntos_premio_producto_id?: string | null;
  updated_at?: string | null;
}

export interface PromocionProducto {
  id?: number;
  promo_id?: number;
  producto_id: string;
  cantidad: number;
  producto?: Pick<Producto, 'id' | 'nombre'> | null;
}

export interface Promocion {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number;
  fecha_inicio: string;
  fecha_fin: string;
  activa: boolean;
  productos?: PromocionProducto[];
}

export interface ComboSugeridoProducto {
  id?: number;
  combo_id?: number;
  producto_id: string;
  cantidad: number;
}

export interface ComboSugerido {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number;
  producto_disparador: string;
  activa: boolean;
  fecha_inicio: string;
  fecha_fin: string;
  productos?: ComboSugeridoProducto[];
}

export interface JuegosPromocionesConfig {
  id: number;
  seccion_nombre: string;
  pestana_puntos_activa: boolean;
  pestana_promos_activa: boolean;
  pestana_invitados_activa: boolean;
  fecha_actualizacion?: string | null;
}

export interface Categoria {
  id: string;
  nombre: string;
  orden: number;
  activa: boolean;
}

export interface VarianteProducto {
  id: string;
  nombre: string;
  precio: number;
  descripcion?: string | null;
  foto?: string | null;
  categoria?: string | null;
}

export interface Producto {
  id: string;
  categoria_id: string;
  nombre: string;
  descripcion: string;
  precio: number;
  variantes?: VarianteProducto[] | null;
  imagen_url?: string | null;
  disponible: boolean;
  updated_at?: string | null;
}

export interface Repartidor {
  id: string;
  nombre: string;
  telefono: string;
  estado: 'disponible' | 'ocupado' | 'inactivo';
  foto_perfil?: string | null;
  foto_portada?: string | null;
  usuario?: string | null;
  pin?: string | null;
  activo?: boolean;
}

export interface Pedido {
  id: string;
  cliente_nombre: string;
  cliente_telefono: string;
  cliente_direccion: string;
  items: Array<{
    nombre: string;
    cantidad: number;
    precio: number;
    imagen_url?: string | null;
  }>;
  subtotal: number;
  costo_envio: number;
  total: number;
  estado: EstadoPedido;
  origen?: 'web' | 'whatsapp' | 'admin' | null;
  repartidor_id?: string | null;
  repartidor_nombre?: string | null;
  entre_calles?: string | null;
  notas?: string | null;
  metodo_entrega?: 'delivery' | 'retiro' | null;
  metodo_pago?: 'efectivo' | 'transferencia' | null;
  paga_con?: string | null;
  created_at: string;
  updated_at?: string | null;
  lat?: number | null;
  lng?: number | null;
}
