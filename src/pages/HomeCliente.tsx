import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Banknote, ChevronLeft, ChevronRight, Clock, Copy, CreditCard, Gift, MapPin, Plus, Search, ShoppingCart, Store, TicketPercent, Truck, Users, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import { toast } from 'sonner';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { pedidosService } from '../services/pedidos.service';
import { supabase } from '../lib/supabase';
import type { Categoria, ComboSugerido, JuegosPromocionesConfig, Producto, Promocion, PromocionProducto, TiendaConfig, VarianteProducto } from '../types/delivery';

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);

const normalizeCategoryName = (value: string) => {
  const trimmed = value.trim().toLocaleLowerCase('es-AR');
  return trimmed ? `${trimmed[0].toLocaleUpperCase('es-AR')}${trimmed.slice(1)}` : '';
};

type CartItem = {
  id: string;
  nombre: string;
  descripcion?: string;
  precio: number;
  cantidad: number;
  esPremio?: boolean;
  esPromocion?: boolean;
};

type FlyingCartItem = {
  id: number;
  startX: number;
  startY: number;
  deltaX: number;
  deltaY: number;
  imagenUrl?: string | null;
};

type DeliveryMethod = 'delivery' | 'retiro';
type PaymentMethod = 'efectivo' | 'transferencia';

const limpiarTelefono = (tel: string) => {
  let limpio = tel.replace(/\D/g, '');
  if (!limpio.startsWith('54')) {
    if (limpio.startsWith('15')) limpio = limpio.substring(2);
    limpio = '549' + limpio;
  }
  return limpio;
};

const getArgentinaDate = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value || '';
  const month = parts.find((part) => part.type === 'month')?.value || '';
  const day = parts.find((part) => part.type === 'day')?.value || '';
  return `${year}-${month}-${day}`;
};

type CheckoutCustomerData = {
  nombre: string;
  telefono: string;
  direccion: string;
  notas: string;
  entre_calles: string;
};

const getStoredCheckoutCustomerData = (): CheckoutCustomerData => {
  if (typeof window === 'undefined') {
    return { nombre: '', telefono: '', direccion: '', notas: '', entre_calles: '' };
  }

  try {
    const saved = window.localStorage.getItem('datos_cliente_checkout');
    if (!saved) return { nombre: '', telefono: '', direccion: '', notas: '', entre_calles: '' };

    const parsed = JSON.parse(saved) as Partial<CheckoutCustomerData>;
    return {
      nombre: parsed.nombre || '',
      telefono: parsed.telefono || '',
      direccion: parsed.direccion || '',
      notas: parsed.notas || '',
      entre_calles: parsed.entre_calles || '',
    };
  } catch (error) {
    console.error('Error al parsear datos de localStorage', error);
    return { nombre: '', telefono: '', direccion: '', notas: '', entre_calles: '' };
  }
};

const getStoredReferralCode = () => {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem('codigo_invitacion_referido') || '';
  } catch (error) {
    console.error('No se pudo leer el código de invitación guardado:', error);
    return '';
  }
};

const storeReferralCode = (code: string) => {
  try {
    window.localStorage.setItem('codigo_invitacion_referido', code);
  } catch (error) {
    console.error('No se pudo guardar el código de invitación:', error);
  }
};

const clearStoredReferralCode = () => {
  try {
    window.localStorage.removeItem('codigo_invitacion_referido');
  } catch (error) {
    console.error('No se pudo quitar el código de invitación guardado:', error);
  }
};

const storeCustomerInviteCode = (phone: string, code: string) => {
  try {
    window.localStorage.setItem(`codigo_invitacion_cliente_${phone}`, code);
  } catch (error) {
    console.error('No se pudo guardar el código propio de invitación:', error);
  }
};

const pendingReferralStorageKey = (phone: string) => `invitacion_pendiente_${phone}`;

const getPendingReferral = (phone: string): { code: string; orderId: string } | null => {
  try {
    const saved = window.localStorage.getItem(pendingReferralStorageKey(phone));
    if (!saved) return null;
    const parsed = JSON.parse(saved) as { code?: string; orderId?: string };
    return parsed.code && parsed.orderId ? { code: parsed.code, orderId: parsed.orderId } : null;
  } catch (error) {
    console.error('No se pudo leer la invitación pendiente:', error);
    return null;
  }
};

const storePendingReferral = (phone: string, code: string, orderId: string) => {
  try {
    window.localStorage.setItem(pendingReferralStorageKey(phone), JSON.stringify({ code, orderId }));
  } catch (error) {
    console.error('No se pudo guardar la invitación pendiente:', error);
  }
};

const clearPendingReferral = (phone: string) => {
  try {
    window.localStorage.removeItem(pendingReferralStorageKey(phone));
  } catch (error) {
    console.error('No se pudo quitar la invitación pendiente:', error);
  }
};

type ProductImageSlide = {
  url: string;
  alt: string;
};

const getProductImageSlides = (product: Producto): ProductImageSlide[] => {
  const images = [
    product.imagen_url ? { url: product.imagen_url, alt: product.nombre } : null,
    ...(product.variantes || []).map((variant) => variant.foto?.trim()
      ? { url: variant.foto.trim(), alt: `${product.nombre} - ${variant.nombre}` }
      : null),
  ].filter((image): image is ProductImageSlide => Boolean(image));

  return images.filter((image, index) => images.findIndex((candidate) => candidate.url === image.url) === index);
};

function ProductCardImageCarousel({
  product,
  onOpen,
  onSlideChange,
}: {
  product: Producto;
  onOpen: () => void;
  onSlideChange: () => void;
}) {
  const images = getProductImageSlides(product);
  const carouselRef = useRef<HTMLDivElement>(null);
  const activeSlideRef = useRef(0);
  const [activeSlide, setActiveSlide] = useState(0);

  const scrollToSlide = (index: number) => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    carousel.scrollTo({ left: index * carousel.clientWidth, behavior: 'smooth' });
  };

  return (
    <div
      ref={carouselRef}
      onScroll={(event) => {
        const carousel = event.currentTarget;
        if (!carousel.clientWidth) return;
        const nextSlide = Math.round(carousel.scrollLeft / carousel.clientWidth);
        if (activeSlideRef.current === nextSlide) return;
        activeSlideRef.current = nextSlide;
        setActiveSlide(nextSlide);
        onSlideChange();
      }}
      className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain touch-pan-y"
      style={{ scrollbarWidth: 'none' }}
    >
      {images.length > 0 ? images.map((image, index) => (
        <button
          key={`${image.url}-${index}`}
          type="button"
          onClick={onOpen}
          aria-label={`Ver foto ${index + 1} de ${product.nombre}`}
          className="relative flex h-full w-full flex-none snap-center items-center justify-center bg-[#d4af37]/15 text-[#d4af37]"
        >
          <span className="text-4xl" aria-hidden="true">🍕</span>
          <img
            src={image.url}
            alt={image.alt}
            className="absolute inset-0 h-full w-full object-cover"
            onError={(event) => {
              event.currentTarget.style.display = 'none';
            }}
          />
        </button>
      )) : (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Ver información de ${product.nombre}`}
          className="flex h-full w-full flex-none items-center justify-center bg-[#d4af37]/15 text-4xl text-[#d4af37]"
        >
          🍕
        </button>
      )}
      {images.length > 1 ? (
        <>
          <button
            type="button"
            aria-label="Foto anterior"
            onClick={(event) => {
              event.stopPropagation();
              scrollToSlide(Math.max(0, activeSlide - 1));
            }}
            disabled={activeSlide === 0}
            className="absolute left-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/65 text-white disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Foto siguiente"
            onClick={(event) => {
              event.stopPropagation();
              scrollToSlide(Math.min(images.length - 1, activeSlide + 1));
            }}
            disabled={activeSlide === images.length - 1}
            className="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/65 text-white disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      ) : null}
    </div>
  );
}

export default function HomeCliente() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const referralCodeFromUrl = searchParams.get('ref')?.trim().toUpperCase() || null;
  const [savedReferralCode, setSavedReferralCode] = useState(getStoredReferralCode);
  const [referralCodeConsumed, setReferralCodeConsumed] = useState(false);
  const referralCodeForCheckout = referralCodeConsumed ? '' : referralCodeFromUrl || savedReferralCode;
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeStoreSection, setActiveStoreSection] = useState<'menu' | 'juegos'>('menu');
  const [activeGameTab, setActiveGameTab] = useState<'puntos' | 'promos' | 'amigo'>('puntos');
  const [todayArgentina, setTodayArgentina] = useState(getArgentinaDate);
  const [promotions, setPromotions] = useState<Promocion[]>([]);
  const [promotionLoadError, setPromotionLoadError] = useState(false);
  const [cartComboConfig, setCartComboConfig] = useState<ComboSugerido | null>(null);
  const [cartComboProducts, setCartComboProducts] = useState<Array<{ product: Producto; cantidad: number }>>([]);
  const [cartComboLoadError, setCartComboLoadError] = useState(false);
  const [juegosConfig, setJuegosConfig] = useState<JuegosPromocionesConfig | null>(null);
  const [juegosConfigLoadError, setJuegosConfigLoadError] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [invitedFriends, setInvitedFriends] = useState(0);
  const [invitePoints, setInvitePoints] = useState(0);
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [inviteStatsPhone, setInviteStatsPhone] = useState('');
  const [pointsLoadError, setPointsLoadError] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const initialCheckoutData = getStoredCheckoutCustomerData();
  const [cliente, setCliente] = useState(initialCheckoutData.nombre);
  const [telefono, setTelefono] = useState(initialCheckoutData.telefono);
  const [direccion, setDireccion] = useState(initialCheckoutData.direccion);
  const [notas, setNotas] = useState(initialCheckoutData.notas);
  const [entreCalles, setEntreCalles] = useState(initialCheckoutData.entre_calles || '');
  const [config, setConfig] = useState<TiendaConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const categoriesCarouselRef = useRef<HTMLDivElement>(null);
  const [activeCategoryIndex, setActiveCategoryIndex] = useState(0);
  const [categoryCarouselStartPadding, setCategoryCarouselStartPadding] = useState(0);
  const [categoryCarouselEndPadding, setCategoryCarouselEndPadding] = useState(32);
  const selectedCategoryRef = useRef('all');
  const categoryCenterFrameRef = useRef<number | null>(null);
  const categoryTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressCategoryClickUntilRef = useRef(0);
  const categoryWheelLockedRef = useRef(false);
  const categoryWheelTimeoutRef = useRef<number | null>(null);
  const productGridTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressProductGridClickUntilRef = useRef(0);
  const [activeBannerSlide, setActiveBannerSlide] = useState(0);
  const bannerSlideRef = useRef(0);
  const [flyingCartItems, setFlyingCartItems] = useState<FlyingCartItem[]>([]);
  const cartButtonRef = useRef<HTMLButtonElement>(null);
  const addSoundRef = useRef<HTMLAudioElement | null>(null);
  const nextFlyingItemId = useRef(0);

  function normalizeTiendaConfig(raw: any): TiendaConfig | null {
    if (!raw) return null;
    return {
      id: raw.id || 'store',
      nombre: raw.nombre || raw.nombre_tienda || '',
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
  const [categories, setCategories] = useState<Categoria[]>([]);
  const [products, setProducts] = useState<Producto[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Producto | null>(null);
  const [selectedProductVariantId, setSelectedProductVariantId] = useState<string | null>(null);
  const [activeProductSlide, setActiveProductSlide] = useState(0);
  const activeProductSlideRef = useRef(0);
  const [addToast, setAddToast] = useState<{ nombre: string; id: number } | null>(null);
  const [cartPulse, setCartPulse] = useState(0);
  const productDetailsCarouselRef = useRef<HTMLDivElement>(null);
  const carouselSoundRef = useRef<HTMLAudioElement | null>(null);
  const carouselSoundUnlockRef = useRef<Promise<void> | null>(null);
  const carouselSoundUnlockedRef = useRef(false);
  const lastCarouselSoundAtRef = useRef(0);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transferencia');
  const [cashAmount, setCashAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [misPuntos, setMisPuntos] = useState(0);
  const [premioAgregado, setPremioAgregado] = useState(false);
  const [cargandoCanje, setCargandoCanje] = useState(false);
  const { scrollY } = useScroll();
  const headerOpacity = useTransform(scrollY, [0, 120], [1, 0]);
  const isStoreClosed = config?.abierto === false;
  const puntosRequeridos = Number(config?.puntos_requeridos || 0);
  const productoPremio = products.find((product) => product.id === config?.puntos_premio_producto_id) || null;
  const juegoDePuntosActivo = config?.puntos_juego_activo === true && Boolean(productoPremio) && puntosRequeridos > 0;
  const activePromotions = useMemo(
    () => promotions.filter((promotion) =>
      promotion.activa
      && promotion.fecha_inicio <= todayArgentina
      && promotion.fecha_fin >= todayArgentina
    ),
    [promotions, todayArgentina]
  );
  const cartSuggestedComboProducts = cartComboProducts.filter(({ product }) =>
    !cart.some((item) => String(item.id) === product.id)
  );
  const cartComboIsActive = Boolean(
    cartComboConfig?.activa
    && cartComboConfig.fecha_inicio <= todayArgentina
    && cartComboConfig.fecha_fin >= todayArgentina
    && cartSuggestedComboProducts.length
  );
  const gameSectionName = juegosConfig?.seccion_nombre || 'Juegos y Promociones';
  const gameTabs = useMemo(() => [
    { id: 'puntos' as const, label: 'Mis Puntos', icon: Gift, visible: juegosConfig?.pestana_puntos_activa ?? true },
    { id: 'promos' as const, label: 'Promos y Combos', icon: TicketPercent, visible: juegosConfig?.pestana_promos_activa ?? true },
    { id: 'amigo' as const, label: 'Invitá a un amigo', icon: Users, visible: juegosConfig?.pestana_invitados_activa ?? true },
  ].filter((tab) => tab.visible), [
    juegosConfig?.pestana_puntos_activa,
    juegosConfig?.pestana_promos_activa,
    juegosConfig?.pestana_invitados_activa,
  ]);

  useEffect(() => {
    if (!gameTabs.length) {
      if (activeStoreSection === 'juegos') setActiveStoreSection('menu');
      return;
    }
    if (!gameTabs.some((tab) => tab.id === activeGameTab)) {
      setActiveGameTab(gameTabs[0].id);
    }
  }, [activeGameTab, activeStoreSection, gameTabs]);
  const cartHasMilaOrMuzza = cart.some((item) => {
    const itemText = `${item.nombre} ${item.descripcion || ''}`.toLocaleLowerCase();
    return itemText.includes('mila') || itemText.includes('muzza') || itemText.includes('muzzarella');
  });
  const categoryOptions = [{ id: 'all', nombre: 'Todo' }, ...categories.map(({ id, nombre }) => ({ id, nombre }))];
  const productVariants = selectedProduct?.variantes || [];
  const photoVariants = productVariants.filter((variant) => Boolean(variant.foto?.trim()));
  const textVariants = productVariants.filter((variant) => !variant.foto?.trim());
  const selectedTextVariant = textVariants.find((variant) => variant.id === selectedProductVariantId) || null;
  const bannerSlides = useMemo(() => {
    const slides: ProductImageSlide[] = [];
    if (config?.portada_url) slides.push({ url: config.portada_url, alt: 'Portada' });
    products.forEach((product) => slides.push(...getProductImageSlides(product)));
    return slides.filter((image, index) => slides.findIndex((candidate) => candidate.url === image.url) === index);
  }, [config?.portada_url, products]);

  useEffect(() => {
    if (!referralCodeFromUrl) return;
    setReferralCodeConsumed(false);
    setSavedReferralCode(referralCodeFromUrl);
    storeReferralCode(referralCodeFromUrl);
  }, [referralCodeFromUrl]);

  useEffect(() => {
    document.title = config?.nombre ? `${config.nombre} | Tienda` : 'Lo de Fiore | Tienda';
  }, [config?.nombre]);

  useEffect(() => {
    const carousel = categoriesCarouselRef.current;
    if (!carousel) return;

    const updateCarouselPadding = () => {
      const categories = carousel.querySelectorAll<HTMLElement>('[data-category-slide]');
      const firstCategory = categories.item(0);
      const lastCategory = categories.item(categories.length - 1);
      if (!firstCategory || !lastCategory) return;
      const gap = Number.parseFloat(window.getComputedStyle(carousel).columnGap) || 0;
      const nextStartPadding = Math.max(
        0,
        Math.ceil((carousel.clientWidth - firstCategory.offsetWidth) / 2 - gap)
      );
      const nextEndPadding = Math.max(
        0,
        Math.ceil((carousel.clientWidth - lastCategory.offsetWidth) / 2 - gap)
      );
      setCategoryCarouselStartPadding((current) =>
        current === nextStartPadding ? current : nextStartPadding
      );
      setCategoryCarouselEndPadding((current) =>
        current === nextEndPadding ? current : nextEndPadding
      );
    };

    updateCarouselPadding();
    const resizeObserver = new ResizeObserver(updateCarouselPadding);
    resizeObserver.observe(carousel);
    const categories = carousel.querySelectorAll<HTMLElement>('[data-category-slide]');
    if (categories.length > 0) {
      resizeObserver.observe(categories.item(0));
      resizeObserver.observe(categories.item(categories.length - 1));
    }
    return () => resizeObserver.disconnect();
  }, [categories.length, isLoading, selectedCategory]);

  useEffect(() => {
    const audio = new Audio('/sounds/agregar.mp3');
    audio.preload = 'auto';
    audio.volume = 0.15;
    addSoundRef.current = audio;

    return () => {
      audio.pause();
      addSoundRef.current = null;
    };
  }, []);

  useEffect(() => {
    const audio = new Audio('/sounds/carrusel.mp3');
    audio.preload = 'auto';
    audio.volume = 0.2;
    carouselSoundRef.current = audio;

    const unlockCarouselSound = () => {
      if (carouselSoundUnlockedRef.current || carouselSoundUnlockRef.current) return;

      audio.muted = true;
      audio.currentTime = 0;
      carouselSoundUnlockRef.current = audio.play()
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
          carouselSoundUnlockedRef.current = true;
        })
        .catch((error: unknown) => {
          audio.muted = false;
          carouselSoundUnlockRef.current = null;
          console.warn('No se pudo habilitar el sonido del carrusel:', error);
        });
    };

    window.addEventListener('pointerdown', unlockCarouselSound, true);
    window.addEventListener('touchstart', unlockCarouselSound, true);
    window.addEventListener('keydown', unlockCarouselSound, true);

    return () => {
      window.removeEventListener('pointerdown', unlockCarouselSound, true);
      window.removeEventListener('touchstart', unlockCarouselSound, true);
      window.removeEventListener('keydown', unlockCarouselSound, true);
      audio.pause();
      carouselSoundRef.current = null;
      carouselSoundUnlockRef.current = null;
      carouselSoundUnlockedRef.current = false;
    };
  }, []);

  const playCarouselSound = useCallback(() => {
    const audio = carouselSoundRef.current;
    const unlockPromise = carouselSoundUnlockRef.current;
    if (!audio || !unlockPromise) return;

    const now = Date.now();
    if (now - lastCarouselSoundAtRef.current < 150) return;
    lastCarouselSoundAtRef.current = now;

    void unlockPromise.then(() => {
      if (!carouselSoundUnlockedRef.current) return;
      audio.muted = false;
      audio.volume = 0.2;
      audio.pause();
      audio.currentTime = 0;
      return audio.play();
    }).catch((error: unknown) => {
      console.warn('No se pudo reproducir el sonido del carrusel:', error);
    });
  }, []);

  useEffect(() => {
    bannerSlideRef.current = 0;
    setActiveBannerSlide(0);
    if (bannerSlides.length < 2) return;

    const interval = window.setInterval(() => {
      const nextSlide = (bannerSlideRef.current + 1) % bannerSlides.length;
      bannerSlideRef.current = nextSlide;
      setActiveBannerSlide(nextSlide);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [bannerSlides]);

  useEffect(() => () => {
    if (categoryCenterFrameRef.current !== null) {
      window.cancelAnimationFrame(categoryCenterFrameRef.current);
    }
    if (categoryWheelTimeoutRef.current !== null) {
      window.clearTimeout(categoryWheelTimeoutRef.current);
    }
  }, []);

  useEffect(() => {
    const savedData = getStoredCheckoutCustomerData();
    if (savedData.nombre || savedData.telefono || savedData.direccion || savedData.notas) {
      setCliente(savedData.nombre);
      setTelefono(savedData.telefono);
      setDireccion(savedData.direccion);
      setNotas(savedData.notas);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        'datos_cliente_checkout',
        JSON.stringify({ nombre: cliente, telefono, direccion, notas, entre_calles: entreCalles })
      );
    }
  }, [cliente, telefono, direccion, notas]);

  useEffect(() => {
    const phone = telefono.trim();
    setPremioAgregado(false);
    setCart((prev) => prev.filter((item) => !item.esPremio));
    if (!phone) {
      setMisPuntos(0);
      setPointsLoadError(false);
      setPremioAgregado(false);
      return;
    }

    const telefonoBusqueda = limpiarTelefono(telefono);

    let isCurrent = true;
    const loadCustomerPoints = async () => {
      const { data, error } = await supabase
        .from('historial_puntos')
        .select('puntos')
        .eq('telefono_cliente', telefonoBusqueda);

      if (!isCurrent) return;
      if (error) {
        console.error('Error leyendo puntos del cliente:', error);
        setPointsLoadError(true);
        return;
      }
      setMisPuntos((data || []).reduce((total, entry) => total + Number(entry.puntos || 0), 0));
      setPointsLoadError(false);
    };

    void loadCustomerPoints();
    return () => {
      isCurrent = false;
    };
  }, [telefono]);

  useEffect(() => {
    const interval = window.setInterval(() => setTodayArgentina(getArgentinaDate()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const loadPromotions = async () => {
    const [{ data: promotionRows, error: promotionError }, { data: productRows, error: productError }] = await Promise.all([
      supabase.from('promos_fijas').select('*').eq('activa', true),
      supabase.from('promos_fijas_productos').select('promo_id,producto_id,cantidad'),
    ]);
    if (promotionError) throw promotionError;
    if (productError) throw productError;

    const rows = (productRows || []) as Array<PromocionProducto & { promo_id: number }>;
    setPromotions(((promotionRows || []) as Promocion[]).map((promotion) => ({
      ...promotion,
      productos: rows.filter((row) => row.promo_id === promotion.id),
    })));
    setPromotionLoadError(false);
  };

  const loadCartComboConfig = async () => {
    const { data: combo, error: comboError } = await supabase
      .from('combos_sugeridos')
      .select('*')
      .eq('producto_disparador', 'Mila,Muzza')
      .order('fecha_creacion', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (comboError) throw comboError;

    const currentDate = getArgentinaDate();
    if (!combo || !combo.activa || combo.fecha_inicio > currentDate || combo.fecha_fin < currentDate) {
      setCartComboConfig(null);
      setCartComboProducts([]);
      setCartComboLoadError(false);
      return;
    }

    const { data: productRows, error: productError } = await supabase
      .from('combos_sugeridos_productos')
      .select('combo_id,producto_id,cantidad')
      .eq('combo_id', combo.id);
    if (productError) throw productError;

    const linkedProducts = (productRows || []) as Array<{ combo_id: number; producto_id: string; cantidad: number }>;
    const productIds = [...new Set(linkedProducts.map((item) => item.producto_id))];
    if (!productIds.length) {
      setCartComboProducts([]);
      setCartComboConfig({
        ...(combo as ComboSugerido),
        productos: linkedProducts,
      });
      setCartComboLoadError(false);
      return;
    }

    const { data: recommendedProductRows, error: recommendedProductsError } = await supabase
      .from('productos')
      .select('*')
      .in('id', productIds);
    if (recommendedProductsError) throw recommendedProductsError;

    const productsById = new Map(
      ((recommendedProductRows || []) as Producto[]).map((product) => [product.id, product])
    );
    setCartComboProducts(linkedProducts.flatMap((item) => {
      const product = productsById.get(item.producto_id);
      return product ? [{ product, cantidad: Math.max(1, Number(item.cantidad) || 1) }] : [];
    }));
    setCartComboConfig({
      ...(combo as ComboSugerido),
      productos: linkedProducts.filter((item) => item.combo_id === combo.id),
    });
    setCartComboLoadError(false);
  };

  useEffect(() => {
    void loadCartComboConfig().catch((error) => {
      console.error('Error cargando el combo sugerido del carrito:', error);
      setCartComboLoadError(true);
    });

    const channel = supabase.channel('public:cart-suggested-combo');
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'combos_sugeridos' }, () => {
      void loadCartComboConfig().catch((error) => {
        console.error('Error actualizando el combo sugerido del carrito:', error);
        setCartComboLoadError(true);
      });
    });
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'combos_sugeridos_productos' }, () => {
      void loadCartComboConfig().catch((error) => {
        console.error('Error actualizando los productos del combo sugerido:', error);
        setCartComboLoadError(true);
      });
    });
    void channel.subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, [todayArgentina]);

  const loadJuegosConfig = async () => {
    const { data, error } = await supabase
      .from('juegos_promociones_config')
      .select('*')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    setJuegosConfig(data as JuegosPromocionesConfig | null);
    setJuegosConfigLoadError(false);
  };

  useEffect(() => {
    void loadJuegosConfig().catch((error) => {
      console.error('Error cargando la configuración de Juegos y Promociones:', error);
      setJuegosConfigLoadError(true);
    });

    const channel = supabase.channel('public:juegos-promociones-config');
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'juegos_promociones_config' }, () => {
      void loadJuegosConfig().catch((error) => {
        console.error('Error actualizando la configuración de Juegos y Promociones:', error);
        setJuegosConfigLoadError(true);
      });
    });
    void channel.subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const loadAllData = async () => {
      try {
        const [resConfig, resCats, resProds] = await Promise.all([
          supabase.from('tienda_config').select('id,nombre,descripcion,subtitulo,direccion,telefono,logo_url,portada_url,banco,titular_nombre,titular_cuit,alias,cbu_cvu,abierto,hora_apertura,hora_cierre,puntos_juego_activo,puntos_requeridos,puntos_premio_producto_id').eq('id', 'store').maybeSingle(),
          supabase.from('categorias').select('*').order('orden', { ascending: true }),
          supabase.from('productos').select('*').order('created_at', { ascending: false }),
        ]);

        if (resConfig.data) setConfig(normalizeTiendaConfig(resConfig.data));
        if (resCats.data) setCategories((resCats.data as Categoria[]).filter((item) => item.activa).map((item) => ({ ...item, nombre: normalizeCategoryName(item.nombre) })));
        if (resProds.data) setProducts((resProds.data as Producto[]).filter((item) => item.disponible));
      } catch (error) {
        console.error('Error cargando datos de la tienda:', error);
      } finally {
        setIsLoading(false);
      }
    };

    void loadAllData();
    void loadPromotions().catch((error) => {
      console.error('Error cargando promociones:', error);
      setPromotionLoadError(true);
    });

    const channel = supabase.channel('public:all');
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'tienda_config', filter: 'id=eq.store' }, (payload) => {
      if (payload.new) {
        setConfig(normalizeTiendaConfig(payload.new));
      }
    });
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'categorias' }, () => {
      void supabase.from('categorias').select('*').order('orden', { ascending: true }).then((result) => {
        if (result.data) setCategories((result.data as Categoria[]).filter((item) => item.activa).map((item) => ({ ...item, nombre: normalizeCategoryName(item.nombre) })));
      });
    });
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, () => {
      void supabase.from('productos').select('*').order('created_at', { ascending: false }).then((result) => {
        if (result.data) setProducts((result.data as Producto[]).filter((item) => item.disponible));
      });
    });
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'promos_fijas' }, () => {
      void loadPromotions().catch((error) => {
        console.error('Error actualizando promociones:', error);
        setPromotionLoadError(true);
      });
    });
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'promos_fijas_productos' }, () => {
      void loadPromotions().catch((error) => {
        console.error('Error actualizando productos de promociones:', error);
        setPromotionLoadError(true);
      });
    });

    void channel.subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const telefonoActual = telefono.trim() ? limpiarTelefono(telefono) : '';
    if (!telefonoActual) return;

    const channel = supabase.channel('public:historial-puntos');
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'historial_puntos', filter: `telefono_cliente=eq.${telefonoActual}` }, async () => {
      const { data, error } = await supabase.from('historial_puntos').select('puntos').eq('telefono_cliente', telefonoActual);
      if (error) {
        console.error('Error actualizando los puntos del cliente:', error);
        setPointsLoadError(true);
        return;
      }
      setMisPuntos((data || []).reduce((total, entry) => total + Number(entry.puntos || 0), 0));
      setPointsLoadError(false);
    });
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'invitaciones', filter: `telefono_invitador=eq.${telefonoActual}` }, async () => {
      const { data, error } = await supabase.rpc('get_invite_stats', {
        p_telefono_invitador: telefonoActual,
      });
      if (error) {
        console.error('Error actualizando las estadísticas de invitaciones:', error);
        return;
      }
      const stats = Array.isArray(data) ? data[0] : data;
      setInvitedFriends(Number(stats?.amigos_invitados || 0));
      setInvitePoints(Number(stats?.puntos_ganados || 0));
    });
    void channel.subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, [telefono]);

  const filteredProducts = useMemo(() => {
    const normalized = search.toLowerCase().trim();
    return products.filter((producto) => {
      const matchesCategory = Boolean(normalized) || selectedCategory === 'all' || producto.categoria_id === selectedCategory;
      const matchesSearch = !normalized || producto.nombre.toLowerCase().includes(normalized) || producto.descripcion.toLowerCase().includes(normalized);
      return matchesCategory && matchesSearch;
    });
  }, [products, search, selectedCategory]);

  const centerCategory = (index: number) => {
    if (categoryCenterFrameRef.current !== null) {
      window.cancelAnimationFrame(categoryCenterFrameRef.current);
    }

    categoryCenterFrameRef.current = window.requestAnimationFrame(() => {
      const carousel = categoriesCarouselRef.current;
      const category = carousel?.querySelectorAll<HTMLElement>('[data-category-slide]')[index];
      if (!carousel || !category) return;

      const categoryRect = category.getBoundingClientRect();
      const carouselRect = carousel.getBoundingClientRect();
      const categoryLeft = categoryRect.left - carouselRect.left + carousel.scrollLeft;
      carousel.scrollTo({
        left: categoryLeft + categoryRect.width / 2 - carousel.clientWidth / 2,
        behavior: 'smooth',
      });
      categoryCenterFrameRef.current = null;
    });
  };

  const scrollToCategory = (index: number) => {
    if (!categoryOptions[index]) return;
    setActiveCategoryIndex(index);
    const categoryId = categoryOptions[index].id;
    if (selectedCategoryRef.current !== categoryId) {
      selectedCategoryRef.current = categoryId;
      setSelectedCategory(categoryId);
      playCarouselSound();
    }
    centerCategory(index);
  };

  const moveCategoryBy = (step: number) => {
    const currentIndex = categoryOptions.findIndex(({ id }) => id === selectedCategoryRef.current);
    const nextIndex = Math.max(0, Math.min(categoryOptions.length - 1, currentIndex + step));
    if (nextIndex !== currentIndex) scrollToCategory(nextIndex);
  };

  const handleCategoryTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    categoryTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleCategoryTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = categoryTouchStartRef.current;
    categoryTouchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    suppressCategoryClickUntilRef.current = Date.now() + 400;
    moveCategoryBy(deltaX < 0 ? 1 : -1);
  };

  const handleCategoryWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.shiftKey ? event.deltaY : 0;
    if (!delta) return;

    event.preventDefault();
    if (!categoryWheelLockedRef.current) {
      categoryWheelLockedRef.current = true;
      moveCategoryBy(delta > 0 ? 1 : -1);
    }
    if (categoryWheelTimeoutRef.current !== null) {
      window.clearTimeout(categoryWheelTimeoutRef.current);
    }
    categoryWheelTimeoutRef.current = window.setTimeout(() => {
      categoryWheelLockedRef.current = false;
      categoryWheelTimeoutRef.current = null;
    }, 500);
  };

  const openProductInfo = (producto: Producto) => {
    setSelectedProduct(producto);
    setSelectedProductVariantId(null);
    activeProductSlideRef.current = 0;
    setActiveProductSlide(0);
  };

  const handleProductSlideChange = (index: number) => {
    if (activeProductSlideRef.current === index) return;
    activeProductSlideRef.current = index;
    setActiveProductSlide(index);
    playCarouselSound();
  };

  const scrollToProductSlide = (index: number) => {
    const carousel = productDetailsCarouselRef.current;
    if (!carousel) return;
    carousel.scrollTo({ left: index * carousel.clientWidth, behavior: 'smooth' });
    if (index > 0) setSelectedProductVariantId(null);
  };

  useEffect(() => {
    if (!selectedProduct) return;
    activeProductSlideRef.current = 0;
    setActiveProductSlide(0);
    productDetailsCarouselRef.current?.scrollTo({ left: 0, behavior: 'auto' });
  }, [selectedProduct?.id]);

  const handleProductGridTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    productGridTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleProductGridTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = productGridTouchStartRef.current;
    productGridTouchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    const currentIndex = categoryOptions.findIndex(({ id }) => id === selectedCategoryRef.current);
    const nextIndex = Math.max(
      0,
      Math.min(categoryOptions.length - 1, currentIndex + (deltaX < 0 ? 1 : -1))
    );
    if (nextIndex === currentIndex) return;

    suppressProductGridClickUntilRef.current = Date.now() + 400;
    scrollToCategory(nextIndex);
  };

  const addToCart = (
    producto: Producto,
    variante: VarianteProducto | null = null,
    isVariantSelection = false,
    sourceButton?: HTMLButtonElement
  ) => {
    if (isStoreClosed) {
      toast.error('El local está cerrado en este momento.');
      return;
    }

    const audio = addSoundRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      void audio.play().catch((error) => {
        console.warn('No se pudo reproducir el sonido de agregar al carrito:', error);
      });
    }

    const cartButton = cartButtonRef.current;
    if (sourceButton && cartButton) {
      const sourceRect = sourceButton.getBoundingClientRect();
      const cartRect = cartButton.getBoundingClientRect();
      const animationId = nextFlyingItemId.current++;
      setFlyingCartItems((previous) => [
        ...previous,
        {
          id: animationId,
          startX: sourceRect.left + sourceRect.width / 2 - 24,
          startY: sourceRect.top + sourceRect.height / 2 - 24,
          deltaX: cartRect.left + cartRect.width / 2 - (sourceRect.left + sourceRect.width / 2),
          deltaY: cartRect.top + cartRect.height / 2 - (sourceRect.top + sourceRect.height / 2),
          imagenUrl: producto.imagen_url,
        },
      ]);
    }

    const itemName = isVariantSelection ? `${producto.nombre} - ${variante?.nombre || 'x1'}` : producto.nombre;
    const itemPrice = variante?.precio ?? producto.precio;
    setCart((prev) => {
      const existing = prev.find((item) => item.id === producto.id && item.nombre === itemName && item.precio === itemPrice && !item.esPremio);
      if (existing) return prev.map((item) => (item.id === producto.id && item.nombre === itemName && item.precio === itemPrice && !item.esPremio ? { ...item, cantidad: item.cantidad + 1 } : item));
      return [...prev, { id: producto.id, nombre: itemName, descripcion: producto.descripcion, precio: itemPrice, cantidad: 1 }];
    });
    setAddToast((previous) => ({ nombre: itemName, id: (previous?.id || 0) + 1 }));
    setCartPulse((previous) => previous + 1);
    if (typeof navigator !== 'undefined') {
      try {
        navigator.vibrate?.(30);
      } catch (error) {
        console.warn('No se pudo activar la vibración del dispositivo:', error);
      }
    }
  };

  const addPromotionToCart = (promotion: Promocion) => {
    if (isStoreClosed) {
      toast.error('El local está cerrado en este momento.');
      return;
    }

    setCart((previous) => {
      const promotionCartId = String(promotion.id);
      const existing = previous.find((item) => item.id === promotionCartId && item.esPromocion);
      if (existing) {
        return previous.map((item) => item.id === promotionCartId && item.esPromocion
          ? { ...item, cantidad: item.cantidad + 1 }
          : item);
      }
      return [...previous, {
        id: promotionCartId,
        nombre: promotion.nombre,
        descripcion: promotion.descripcion,
        precio: Number(promotion.precio),
        cantidad: 1,
        esPromocion: true,
      }];
    });
    setAddToast((previous) => ({ nombre: promotion.nombre, id: (previous?.id || 0) + 1 }));
    setCartPulse((previous) => previous + 1);
  };

  const addCartSuggestedCombo = () => {
    if (isStoreClosed) {
      toast.error('El local está cerrado en este momento.');
      return;
    }

    const suggestedProducts = cartSuggestedComboProducts;
    if (!suggestedProducts.length) {
      toast.error('El combo sugerido no tiene productos disponibles.');
      return;
    }

    setCart((previous) => suggestedProducts.reduce((nextCart, { product, cantidad }) => {
      if (nextCart.some((item) => String(item.id) === product.id)) return nextCart;
      return [...nextCart, {
        id: product.id,
        nombre: product.nombre,
        descripcion: product.descripcion,
        precio: product.precio,
        cantidad,
      }];
    }, previous));
    setAddToast((previous) => ({
      nombre: suggestedProducts.map(({ product }) => product.nombre).join(' + '),
      id: (previous?.id || 0) + 1,
    }));
    setCartPulse((previous) => previous + 1);
  };

  const loadInviteDetails = async () => {
    const phone = telefono.trim() ? limpiarTelefono(telefono) : '';
    if (phone.length < 8) {
      toast.error('Ingresá un teléfono válido para consultar tus invitaciones.');
      return;
    }

    setLoadingInvite(true);
    try {
      const { data: codeData, error: codeError } = await supabase.rpc('get_or_create_invite_code', {
        p_telefono_invitador: phone,
        p_nombre: cliente.trim(),
      });
      if (codeError) throw codeError;
      const code = String(codeData || '');
      if (!code) throw new Error('No se recibió un código de invitación.');

      const { data: statsData, error: statsError } = await supabase.rpc('get_invite_stats', {
        p_telefono_invitador: phone,
      });
      if (statsError) throw statsError;
      const stats = Array.isArray(statsData) ? statsData[0] : statsData;
      setInviteCode(code);
      setInvitedFriends(Number(stats?.amigos_invitados || 0));
      setInvitePoints(Number(stats?.puntos_ganados || 0));
      setInviteStatsPhone(phone);
      storeCustomerInviteCode(phone, code);
    } catch (error) {
      console.error('Error cargando código y estadísticas de invitación:', error);
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar tu código. Intentá nuevamente.');
    } finally {
      setLoadingInvite(false);
    }
  };

  const shareInviteOnWhatsApp = () => {
    if (!inviteCode) return;
    const invitationLink = `${window.location.origin}/?ref=${encodeURIComponent(inviteCode)}`;
    const message = `Bajate la app y pedí acá, nos dan puntos a los dos\n${invitationLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    if (!addToast) return;
    const timeout = window.setTimeout(() => setAddToast(null), 2000);
    return () => window.clearTimeout(timeout);
  }, [addToast]);

  const agregarPremioGratis = async () => {
    if (!juegoDePuntosActivo || !productoPremio || premioAgregado || cargandoCanje || misPuntos < puntosRequeridos) return;

    const clienteTelefono = limpiarTelefono(telefono);
    if (!clienteTelefono) {
      toast.error('Ingresa tu teléfono para canjear el premio.');
      return;
    }

    setCargandoCanje(true);
    try {
      const { data, error } = await supabase.rpc('redeem_customer_points', {
        p_telefono_cliente: clienteTelefono,
        p_puntos: puntosRequeridos,
      });
      if (error) throw error;

      setCart((prev) => [...prev, { id: productoPremio.id, nombre: productoPremio.nombre, descripcion: productoPremio.descripcion, precio: 0, cantidad: 1, esPremio: true }]);
      setMisPuntos(Number(data));
      setPremioAgregado(true);
      toast.success(`Premio agregado: ${productoPremio.nombre} 🎁`);
    } catch (error) {
      console.error('Error persistiendo el canje de puntos:', error);
      toast.error('No se pudo canjear el premio. Intenta nuevamente.');
    } finally {
      setCargandoCanje(false);
    }
  };

  const updateQuantity = (itemIndex: number, delta: number) => {
    setCart((prev) =>
      prev.flatMap((item, index) => {
        if (index !== itemIndex) return [item];
        const nextQuantity = item.cantidad + delta;
        return nextQuantity > 0 ? [{ ...item, cantidad: nextQuantity }] : [];
      })
    );
  };

  const subtotal = cart.reduce((sum, item) => sum + item.precio * item.cantidad, 0);
  const envio = subtotal > 0 ? (deliveryMethod === 'delivery' ? 1500 : 0) : 0;
  const total = subtotal + envio;
  const cartItemCount = cart.reduce((sum, item) => sum + item.cantidad, 0);

  const copyValue = async (value: string, field: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(field === 'alias' ? 'Alias copiado al portapapeles 📋' : 'CBU copiado al portapapeles 📋');
    } catch {
      toast.error('No se pudo copiar el dato.');
    }
  };

  const sanitizeWhatsAppPhone = (phoneRaw: string) => {
    let cleanPhone = phoneRaw.replace(/\D/g, '');
    if (!cleanPhone) return '';
    if (cleanPhone.startsWith('0')) cleanPhone = cleanPhone.substring(1);
    if (cleanPhone.startsWith('15')) cleanPhone = `11${cleanPhone.substring(2)}`;
    if (!cleanPhone.startsWith('549') && cleanPhone.length >= 10) {
      cleanPhone = `549${cleanPhone}`;
    }
    return cleanPhone;
  };

  const buildOrderData = (params: {
    cliente: string;
    telefono: string;
    direccion: string;
    notas: string;
    entre_calles?: string;
    cart: CartItem[];
    subtotal: number;
    envio: number;
    total: number;
    deliveryMethod: DeliveryMethod;
    paymentMethod: PaymentMethod;
    cashAmount: string;
    whatsappNumber: string;
  }) => {
    const nombreCliente = params.cliente.trim() || 'Cliente General';
    const telefonoIngresado = params.telefono.trim();
    const telefonoCliente = telefonoIngresado ? limpiarTelefono(telefonoIngresado) : '';
    const direccionCliente = params.direccion.trim() || 'Retira en local';
    const pagoLabel = params.paymentMethod === 'efectivo' ? 'Efectivo' : 'Transferencia';
    const tipoEntrega = params.deliveryMethod === 'delivery' ? 'Delivery' : 'Retiro';
    const detalle = params.cart
      .filter((item) => !item.esPremio)
      .map((item) => `• ${item.cantidad}x ${item.nombre} ($${item.precio * item.cantidad})`)
      .join('\n');
    const premio = params.cart.find((item) => item.esPremio);

    return {
      pedidoData: {
        cliente: nombreCliente,
        cliente_nombre: nombreCliente,
        cliente_telefono: telefonoCliente,
        cliente_direccion: direccionCliente,
        entre_calles: params.entre_calles || null,
        items: params.cart.map((item) => ({
          ...item,
          descripcion: item.descripcion || '',
        })),
        subtotal: params.subtotal,
        costo_envio: params.envio,
        total: Number(params.total) || 0,
        metodo_pago: params.paymentMethod,
        paga_con: params.paymentMethod === 'efectivo' ? String(Number.parseFloat(params.cashAmount)) : pagoLabel,
        estado: 'pendiente' as const,
        origen: 'whatsapp' as const,
        repartidor_id: null,
        repartidor_nombre: null,
        notas: params.notas || null,
        created_at: new Date().toISOString(),
      },
      buildWaUrl: (pedidoId: string) => {
        const premioDetalle = premio
          ? `\n🎁 ¡PREMIO CANJEADO! 1x ${premio.nombre} ($0)`
          : '';
        const pagoDetalle = params.paymentMethod === 'efectivo'
          ? `${pagoLabel}\n💵 *Paga con:* ${formatCurrency(Number.parseFloat(params.cashAmount))}\n💵 *Vuelto:* ${formatCurrency(Number.parseFloat(params.cashAmount) - params.total)}`
          : pagoLabel;
        const comprobante = params.paymentMethod === 'transferencia'
          ? '\n\n⚠️ *PEGUE SU COMPROBANTE AQUÍ* ⚠️\nPor favor enviá la foto de tu transferencia para confirmar tu pedido.'
          : '';
        const mensaje = `*NUEVO PEDIDO* 🛒\n\n${detalle}${premioDetalle}\n\n*Subtotal:* $${params.subtotal}\n*Envío:* $${params.envio}\n*Total:* $${params.total}\n\n*Datos:*\nNombre: ${nombreCliente}\nTeléfono: ${telefonoCliente}\nDirección: ${direccionCliente}${params.entre_calles ? `\nEntre calles: ${params.entre_calles}` : ''}\nEntrega: ${tipoEntrega}\nPago: ${pagoDetalle}\n\nNotas: ${params.notas || 'N/A'}${comprobante}\n\n📍 Sigue la preparación y el mapa de tu repartidor en tiempo real aquí:\n${window.location.origin}/pedido/${pedidoId}`;
        return `https://api.whatsapp.com/send?phone=${params.whatsappNumber}&text=${encodeURIComponent(mensaje)}`;
      },
    };
  };

  const handleEnviarWhatsApp = async () => {
    if (submitting || isStoreClosed) {
      if (isStoreClosed) toast.error('El local está cerrado en este momento.');
      return;
    }
    setSubmitting(true);

    try {
      // Validación de carrito
      if (!cart || cart.length === 0) {
        toast.error('El carrito está vacío.');
        return;
      }

      // Validación de datos del cliente
      if (!telefono.trim()) {
        toast.error('Por favor, ingresa tu teléfono.');
        return;
      }
      if (deliveryMethod === 'delivery' && !direccion.trim()) {
        toast.error('Por favor, ingresa tu dirección de entrega.');
        return;
      }
      if (paymentMethod === 'efectivo' && (!cashAmount.trim() || !Number.isFinite(Number.parseFloat(cashAmount)))) {
        toast.error('Ingresa con cuánto vas a pagar en efectivo.');
        return;
      }

      const num = sanitizeWhatsAppPhone(config?.telefono || '');
      if (!num) {
        toast.error('El comercio no tiene un número de WhatsApp configurado.');
        return;
      }

      const { pedidoData, buildWaUrl } = buildOrderData({
        cliente,
        telefono,
        direccion,
        entre_calles: entreCalles,
        notas,
        cart,
        subtotal,
        envio,
        total,
        deliveryMethod,
        paymentMethod,
        cashAmount,
        whatsappNumber: num,
      });

      try {
        const created = await pedidosService.createPedido(pedidoData);
        const pedidoId = created.id;
        if (!pedidoId) {
          throw new Error('El pedido se guardó sin un ID válido.');
        }
        toast.success(`Pedido guardado #${created.id?.slice(0, 8) || 'OK'}`);
        setCart([]);
        setPremioAgregado(false);
        setIsCartOpen(false);
        window.open(buildWaUrl(pedidoId), '_blank');

        const customerPhone = limpiarTelefono(telefono);
        const pendingReferral = getPendingReferral(customerPhone);
        const referralCodeToProcess = pendingReferral?.code || referralCodeForCheckout;
        const referralOrderId = pendingReferral?.orderId || pedidoId;
        if (referralCodeToProcess) {
          if (!pendingReferral) {
            storePendingReferral(customerPhone, referralCodeToProcess, referralOrderId);
          }
          try {
            const { error: referralError } = await supabase.rpc('process_invitation_first_order', {
              p_codigo_invitador: referralCodeToProcess,
              p_telefono_invitado: customerPhone,
              p_pedido_id: referralOrderId,
            });
            if (referralError) throw referralError;
            clearPendingReferral(customerPhone);
            setSavedReferralCode('');
            setReferralCodeConsumed(true);
            clearStoredReferralCode();
            if (searchParams.has('ref')) {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete('ref');
              setSearchParams(nextParams, { replace: true });
            }
          } catch (referralError) {
            console.error('Error procesando la invitación después del primer pedido:', referralError);
            toast.error('El pedido se guardó, pero no se pudo registrar la invitación. Conservamos el código para reintentar.');
          }
        }

        try {
          const { data: codeData, error: codeError } = await supabase.rpc('get_or_create_invite_code', {
            p_telefono_invitador: customerPhone,
            p_nombre: cliente.trim(),
          });
          if (codeError) throw codeError;
          const ownInviteCode = String(codeData || '');
          if (!ownInviteCode) throw new Error('No se recibió el código de invitación.');
          setInviteCode(ownInviteCode);
          setInviteStatsPhone(customerPhone);
          storeCustomerInviteCode(customerPhone, ownInviteCode);
          const { data: statsData, error: statsError } = await supabase.rpc('get_invite_stats', {
            p_telefono_invitador: customerPhone,
          });
          if (statsError) throw statsError;
          const stats = Array.isArray(statsData) ? statsData[0] : statsData;
          setInvitedFriends(Number(stats?.amigos_invitados || 0));
          setInvitePoints(Number(stats?.puntos_ganados || 0));
        } catch (inviteError) {
          console.error('Error creando el código de invitación después del pedido:', inviteError);
        }
      } catch (insertError) {
        console.error('Excepción al guardar el pedido en Supabase:', insertError);
        toast.error('No se pudo guardar el pedido. Intenta nuevamente.');
      }
    } catch (error) {
      console.error('Error al procesar checkout:', error);
      const errorMsg = error instanceof Error ? error.message : 'Ocurrió un error desconocido.';
      toast.error(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await handleEnviarWhatsApp();
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0f172a] text-slate-100">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#d4af37]/30 border-t-[#d4af37]" aria-label="Cargando tienda" />
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#0f172a] text-slate-100">
      <div className="flex min-h-screen w-full min-w-0 flex-col">
        <div className="w-full min-w-0 bg-[#0f172a]">
          <motion.div style={{ opacity: headerOpacity }}>
            <div className="relative">
              <div className="relative h-56 w-full overflow-hidden bg-gradient-to-br from-[#d4af37]/20 via-slate-900 to-[#f59e0b]/10">
                {bannerSlides.length > 0 ? (
                  <AnimatePresence mode="sync" initial={false}>
                    <motion.img
                      key={bannerSlides[activeBannerSlide]?.url}
                      src={bannerSlides[activeBannerSlide]?.url}
                      alt={bannerSlides[activeBannerSlide]?.alt || 'Imagen de la tienda'}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.6 }}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  </AnimatePresence>
                ) : null}
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-transparent to-transparent" />
              <div className="absolute left-1/2 top-[140px] flex h-24 w-24 -translate-x-1/2 items-center justify-center rounded-full border border-[#d4af37] bg-[#0f172a]">
                {config?.logo_url ? <img src={config.logo_url} alt="Logo" className="h-full w-full rounded-full object-cover" /> : <div className="text-3xl font-semibold text-[#d4af37]">LF</div>}
              </div>
            </div>
          </motion.div>

          <div className="min-w-0 pb-24">
            <section className="min-w-0">
              <motion.div style={{ opacity: headerOpacity }} className="flex min-w-0 flex-col items-center px-4 pb-3 pt-14 text-center">
                <h1 className="break-words text-3xl font-bold text-white sm:text-4xl">{config?.nombre || 'Lo de Fiore'}</h1>
                <p className="mt-1 text-sm text-slate-300 sm:text-base">{config?.descripcion || 'Rotisería y Comidas'}</p>
                {config?.subtitulo ? <p className="mt-1 max-w-full truncate text-sm text-slate-300 sm:text-base">{config.subtitulo}</p> : null}
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-[#d4af37]" />{config?.direccion || 'Río Dulce 657, Florencio Varela'}</span>
                  <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /><span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />Horario de hoy: {config?.hora_apertura || '19:00'} hs a {config?.hora_cierre || '23:00'} hs</span>
                </div>
              </motion.div>

              <div className="sticky top-0 z-30 min-w-0 bg-[#0f172a]/95 backdrop-blur-md">
                  <nav aria-label="Secciones de la tienda" className="grid grid-cols-2 gap-2 border-b border-[#d4af37]/15 px-3 py-2 sm:px-5">
                    <button type="button" onClick={() => setActiveStoreSection('menu')} aria-current={activeStoreSection === 'menu' ? 'page' : undefined} className={`min-h-11 rounded-full px-3 text-sm font-bold transition ${activeStoreSection === 'menu' ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                      Menú
                    </button>
                    {gameTabs.length ? (
                      <button type="button" onClick={() => setActiveStoreSection('juegos')} aria-current={activeStoreSection === 'juegos' ? 'page' : undefined} className={`min-h-11 rounded-full px-3 text-sm font-bold transition ${activeStoreSection === 'juegos' ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                        {gameSectionName}
                      </button>
                    ) : null}
                  </nav>
                  {activeStoreSection === 'menu' ? (
                    <>
                  <label className="mx-3 flex min-w-0 items-center gap-2 border-b border-slate-700/80 px-2 py-2 sm:mx-5">
                    <Search className="h-5 w-5 text-slate-400" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar producto por nombre..." className="min-w-0 flex-1 bg-transparent text-base text-slate-100 outline-none placeholder:text-slate-500" />
                  </label>
                  <div className="border-y border-[#d4af37]/10">
                    <div
                      ref={categoriesCarouselRef}
                      onTouchStart={handleCategoryTouchStart}
                      onTouchEnd={handleCategoryTouchEnd}
                      onTouchCancel={() => {
                        categoryTouchStartRef.current = null;
                      }}
                      onWheel={handleCategoryWheel}
                      className="flex snap-x snap-mandatory gap-5 overflow-x-auto overscroll-x-none scroll-smooth py-2 touch-pan-y"
                      style={{ scrollbarWidth: 'none' }}
                    >
                      <span aria-hidden="true" className="flex-none" style={{ width: categoryCarouselStartPadding }} />
                      {categoryOptions.map((category, index) => (
                        <button
                          key={category.id}
                          data-category-slide
                          onClick={() => {
                            if (Date.now() >= suppressCategoryClickUntilRef.current) {
                              scrollToCategory(index);
                            }
                          }}
                          className={`min-h-10 flex-none snap-center whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-all duration-300 ease-out ${selectedCategory === category.id ? 'z-10 scale-110 bg-[#d4af37] font-bold text-slate-950 shadow-lg shadow-[#d4af37]/25' : 'bg-slate-800 text-white hover:bg-slate-700'}`}
                        >
                          {category.nombre}
                        </button>
                      ))}
                      <span aria-hidden="true" className="flex-none" style={{ width: categoryCarouselEndPadding }} />
                    </div>
                  </div>
                    </>
                  ) : (
                    <nav aria-label={gameSectionName} className="flex gap-2 overflow-x-auto px-3 py-2 sm:px-5">
                      {gameTabs.map(({ id, label, icon: Icon }) => (
                        <button key={id} type="button" onClick={() => setActiveGameTab(id)} aria-current={activeGameTab === id ? 'page' : undefined} className={`inline-flex min-h-10 flex-none items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${activeGameTab === id ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                          <Icon className="h-4 w-4" />{label}
                        </button>
                      ))}
                    </nav>
                  )}
                </div>

                {activeStoreSection === 'menu' ? (
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={selectedCategory}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: 'easeOut' }}
                      onTouchStart={handleProductGridTouchStart}
                      onTouchEnd={handleProductGridTouchEnd}
                      onTouchCancel={() => {
                        productGridTouchStartRef.current = null;
                      }}
                      className="grid grid-cols-2 gap-3 p-3 touch-pan-y sm:grid-cols-3 sm:gap-4 sm:p-4"
                    >
                      {(filteredProducts || []).length === 0 ? (
                        <div className="col-span-full flex min-h-52 flex-col items-center justify-center gap-2 px-6 text-center text-sm text-slate-400">
                          <span className="text-3xl" aria-hidden="true">🍕</span>
                          <p>{search.trim() ? 'No se encontraron productos para tu búsqueda' : 'Por ahora no hay productos en esta categoría'}</p>
                        </div>
                      ) : (filteredProducts || []).map((producto) => (
                        <article key={producto.id} className="group relative aspect-[4/5] min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-md shadow-black/25">
                          <ProductCardImageCarousel
                            product={producto}
                            onOpen={() => {
                              if (Date.now() >= suppressProductGridClickUntilRef.current) {
                                openProductInfo(producto);
                              }
                            }}
                            onSlideChange={playCarouselSound}
                          />
                          <div className="pointer-events-none absolute left-2 top-2 z-10 rounded-full border border-[#d4af37]/70 bg-black/60 px-2 py-1 text-[11px] font-medium leading-tight text-[#d4af37] backdrop-blur-md">
                            Info
                          </div>
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-3 pr-14 pt-12">
                            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white sm:text-base">{producto.nombre}</h3>
                            <p className="mt-1 text-base font-semibold leading-tight text-[#e5c65c]">{formatCurrency(producto.precio)}</p>
                            {producto.variantes?.length ? (
                              <p className="mt-1 text-[11px] font-medium text-[#e5c65c]">Ver opciones &gt;</p>
                            ) : null}
                          </div>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            transition={{ duration: 0.16, ease: 'easeOut' }}
                            onClick={(event) => {
                              if (Date.now() < suppressProductGridClickUntilRef.current) return;
                              if (producto.variantes?.length) {
                                openProductInfo(producto);
                              } else {
                                addToCart(producto, null, false, event.currentTarget);
                              }
                            }}
                            disabled={isStoreClosed}
                            aria-label={isStoreClosed ? 'Local cerrado' : producto.variantes?.length ? `Ver opciones de ${producto.nombre}` : `Agregar ${producto.nombre} al carrito`}
                            className="absolute bottom-3 right-3 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[#f2d879]/80 bg-[#d4af37]/90 text-slate-950 shadow-md shadow-black/40 transition-colors hover:bg-[#e2c76f] disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-500 disabled:opacity-70"
                          >
                            <Plus className="h-5 w-5" strokeWidth={2.25} />
                          </motion.button>
                        </article>
                      ))}
                    </motion.div>
                  </AnimatePresence>
                ) : (
                  <div className="mx-auto min-h-[50vh] w-full max-w-3xl px-4 py-5">
                    {juegosConfigLoadError ? (
                      <p role="alert" className="mb-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">No se pudo cargar la configuración de Juegos y Promociones.</p>
                    ) : null}
                    {activeGameTab === 'puntos' ? (
                      <section className="space-y-4 rounded-3xl border border-[#d4af37]/25 bg-slate-900/80 p-5 text-center shadow-xl shadow-black/20">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#d4af37]/15 text-[#f2d879]">
                          <Gift className="h-7 w-7" />
                        </div>
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#d4af37]">Mis Puntos</p>
                          <h2 className="mt-2 text-3xl font-extrabold text-white">{misPuntos} puntos</h2>
                          <p className="mt-2 text-sm text-slate-300">
                            {juegoDePuntosActivo
                              ? `Canjeá ${puntosRequeridos} puntos por ${productoPremio?.nombre} gratis.`
                              : 'Sumá puntos con tus pedidos y consultá tu saldo desde tu teléfono.'}
                          </p>
                        </div>
                        {pointsLoadError ? <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">No se pudo consultar el historial de puntos. Revisá tu conexión e intentá nuevamente.</p> : null}
                        {juegoDePuntosActivo ? (
                          <div className="space-y-2 text-left">
                            <div className="flex justify-between text-xs font-semibold text-slate-300">
                              <span>Progreso al premio</span>
                              <span>{Math.min(misPuntos, puntosRequeridos)} / {puntosRequeridos}</span>
                            </div>
                            <div className="h-3 overflow-hidden rounded-full bg-slate-700">
                              <div className="h-full rounded-full bg-gradient-to-r from-[#d4af37] to-amber-300 transition-all" style={{ width: `${Math.min(100, (misPuntos / puntosRequeridos) * 100)}%` }} />
                            </div>
                          </div>
                        ) : null}
                        {juegoDePuntosActivo && misPuntos >= puntosRequeridos && !premioAgregado ? (
                          <button type="button" onClick={() => void agregarPremioGratis()} disabled={premioAgregado || cargandoCanje} className="min-h-11 rounded-full bg-[#d4af37] px-5 py-2 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
                            Agregar Premio Gratis al Pedido
                          </button>
                        ) : null}
                        {!telefono.trim() ? <p className="text-xs text-slate-400">Ingresá tu teléfono en el checkout para consultar tus puntos.</p> : null}
                      </section>
                    ) : null}
                    {activeGameTab === 'promos' ? (
                      <section className="space-y-4">
                        <div>
                          <h2 className="text-2xl font-bold text-white">Promos y Combos</h2>
                          <p className="mt-1 text-sm text-slate-400">Promociones vigentes para disfrutar en tu pedido.</p>
                        </div>
                        {promotionLoadError ? (
                          <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-center">
                            <p className="text-sm text-rose-200">No se pudieron cargar las promociones.</p>
                            <button type="button" onClick={() => void loadPromotions().catch((error) => {
                              console.error('Error reintentando cargar promociones:', error);
                              setPromotionLoadError(true);
                            })} className="min-h-10 rounded-full border border-rose-300/30 px-4 text-sm font-semibold text-rose-100">
                              Reintentar
                            </button>
                          </div>
                        ) : activePromotions.length ? activePromotions.map((promotion) => (
                          <article key={promotion.id} className="rounded-3xl border border-[#d4af37]/25 bg-slate-900/80 p-4 shadow-lg shadow-black/15 sm:p-5">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <h3 className="text-lg font-bold text-white">{promotion.nombre}</h3>
                                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-300">{promotion.descripcion}</p>
                                <p className="mt-2 text-xs text-slate-500">Vigente hasta el {promotion.fecha_fin}</p>
                              </div>
                              <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                                <p className="text-xl font-extrabold text-[#f2d879]">{formatCurrency(Number(promotion.precio))}</p>
                                <button type="button" onClick={() => addPromotionToCart(promotion)} disabled={isStoreClosed} className="min-h-11 rounded-full bg-[#d4af37] px-5 text-sm font-bold text-slate-950 transition hover:bg-[#e2c76f] disabled:cursor-not-allowed disabled:opacity-60">
                                  Agregar al pedido
                                </button>
                              </div>
                            </div>
                          </article>
                        )) : (
                          <p className="rounded-2xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">No hay promociones vigentes en este momento.</p>
                        )}
                      </section>
                    ) : null}
                    {activeGameTab === 'amigo' ? (
                      <section className="space-y-4 rounded-3xl border border-[#d4af37]/25 bg-slate-900/80 p-5 shadow-xl shadow-black/20">
                        <div className="text-center">
                          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#d4af37]/15 text-[#f2d879]">
                            <Users className="h-7 w-7" />
                          </div>
                          <h2 className="mt-3 text-2xl font-bold text-white">Invitá a un amigo</h2>
                          <p className="mt-2 text-sm leading-6 text-slate-300">Compartí tu código. Cuando tu amigo haga su primer pedido, reciben 15 puntos cada uno.</p>
                        </div>
                        <label className="block space-y-2 text-sm text-slate-300">
                          <span>Tu teléfono</span>
                          <input type="tel" inputMode="tel" value={telefono} onChange={(event) => setTelefono(event.target.value)} placeholder="Ej: 11 1234 5678" className="min-h-12 w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 text-white outline-none focus:border-[#d4af37]" />
                        </label>
                        {!inviteCode || inviteStatsPhone !== limpiarTelefono(telefono) ? (
                          <button type="button" onClick={() => void loadInviteDetails()} disabled={loadingInvite} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#d4af37] px-5 text-sm font-bold text-slate-950 disabled:opacity-60">
                            {loadingInvite ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-950/30 border-t-slate-950" />Consultando...</> : 'Ver mi código'}
                          </button>
                        ) : (
                          <>
                            <div className="rounded-2xl border border-slate-700 bg-slate-950 p-4 text-center">
                              <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Tu código</p>
                              <p className="mt-1 text-2xl font-extrabold tracking-[0.2em] text-[#f2d879]">{inviteCode}</p>
                            </div>
                            <button type="button" onClick={shareInviteOnWhatsApp} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-bold text-emerald-950 hover:bg-emerald-400">
                              Compartir por WhatsApp
                            </button>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="rounded-2xl border border-slate-700 bg-slate-950 p-4 text-center">
                                <p className="text-2xl font-extrabold text-white">{invitedFriends}</p>
                                <p className="mt-1 text-xs text-slate-400">Amigos con primer pedido</p>
                              </div>
                              <div className="rounded-2xl border border-slate-700 bg-slate-950 p-4 text-center">
                                <p className="text-2xl font-extrabold text-white">{invitePoints}</p>
                                <p className="mt-1 text-xs text-slate-400">Puntos ganados</p>
                              </div>
                            </div>
                            <button type="button" onClick={() => void loadInviteDetails()} disabled={loadingInvite} className="min-h-10 w-full rounded-full border border-slate-700 text-sm font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-60">
                              Actualizar estadísticas
                            </button>
                          </>
                        )}
                        {referralCodeForCheckout ? <p className="text-center text-xs text-emerald-300">Tu primer pedido se vinculará al código de invitación {referralCodeForCheckout}.</p> : null}
                      </section>
                    ) : null}
                  </div>
                )}
            </section>

            </div>
          </div>

          {flyingCartItems.map((item) => (
            <motion.div
              key={item.id}
              initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              animate={{ x: item.deltaX, y: item.deltaY, scale: [1, 0.8, 0.25], opacity: [1, 1, 0] }}
              transition={{ duration: 0.6, ease: 'easeIn' }}
              onAnimationComplete={() => setFlyingCartItems((previous) => previous.filter(({ id }) => id !== item.id))}
              className="pointer-events-none fixed z-[70] flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-[#f2d879] bg-slate-950 text-2xl shadow-lg shadow-black/40"
              style={{ left: item.startX, top: item.startY }}
              aria-hidden="true"
            >
              {item.imagenUrl ? (
                <img src={item.imagenUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span>🍕</span>
              )}
            </motion.div>
          ))}
          <motion.button
            ref={cartButtonRef}
            key={cartPulse}
            type="button"
            onClick={() => setIsCartOpen(true)}
            disabled={isStoreClosed}
            aria-label={`Abrir carrito${cartItemCount ? `, ${cartItemCount} productos` : ''}`}
            animate={cartPulse ? { y: [0, -10, 0], scale: [1, 1.12, 1] } : { y: 0, scale: 1 }}
            transition={{ duration: 0.42, ease: 'easeOut' }}
            className="fixed bottom-[90px] right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#d4af37] text-slate-950 shadow-lg shadow-black/35 transition-colors hover:bg-[#e2c76f] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ShoppingCart className="h-6 w-6" strokeWidth={2.25} />
            {cartItemCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#0f172a] bg-white px-1 text-[10px] font-bold leading-none text-slate-950">
                {cartItemCount}
              </span>
            ) : null}
          </motion.button>
          <AnimatePresence>
            {addToast ? (
              <motion.button
                type="button"
                key={addToast.id}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                onClick={() => {
                  setSelectedProduct(null);
                  setIsCartOpen(true);
                }}
                className="fixed bottom-[158px] left-1/2 z-50 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-full border border-[#f2d879]/70 bg-[#d4af37] px-4 py-2.5 text-center text-xs font-semibold text-slate-950 shadow-lg shadow-black/30"
              >
                Agregaste {addToast.nombre} x1 - Ver carrito
              </motion.button>
            ) : null}
          </AnimatePresence>
          <AnimatePresence>
            {selectedProduct ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-40 overflow-y-auto bg-[#0f172a]"
                role="dialog"
                aria-modal="true"
                aria-label={`Información de ${selectedProduct.nombre}`}
              >
                <div className="mx-auto min-h-full w-full max-w-2xl pb-8">
                  <div
                    ref={productDetailsCarouselRef}
                    onScroll={(event) => {
                      const carousel = event.currentTarget;
                      if (!carousel.clientWidth) return;
                      const nextSlide = Math.round(carousel.scrollLeft / carousel.clientWidth);
                      handleProductSlideChange(nextSlide);
                      if (nextSlide > 0) setSelectedProductVariantId(null);
                    }}
                    className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth"
                    style={{ scrollbarWidth: 'none' }}
                  >
                    {Array.from({ length: 1 + photoVariants.length }, (_, slideIndex) => {
                      const photoVariant = slideIndex > 0 ? photoVariants[slideIndex - 1] : null;
                      const slideVariant = photoVariant || (slideIndex === 0 ? selectedTextVariant : null);
                      const slideImage = photoVariant?.foto || selectedProduct.imagen_url;
                      const slideName = slideVariant ? `${selectedProduct.nombre} - ${slideVariant.nombre}` : selectedProduct.nombre;
                      const slidePrice = slideVariant?.precio ?? selectedProduct.precio;
                      const slideDescription = slideVariant?.descripcion?.trim() || selectedProduct.descripcion || 'Sin descripción disponible.';

                      return (
                        <section key={photoVariant?.id || `${selectedProduct.id}-principal`} className="w-full flex-none snap-center">
                          <div className="relative">
                            <div className="flex h-[42vh] min-h-64 items-center justify-center bg-[#d4af37]/15 text-[#d4af37]">
                              <span className="text-6xl" aria-hidden="true">🍕</span>
                            </div>
                            {slideImage ? (
                              <img
                                src={slideImage}
                                alt={slideName}
                                className="absolute inset-0 h-full w-full object-cover"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            ) : null}
                            <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-transparent to-black/20" />
                            <button
                              type="button"
                              onClick={() => setSelectedProduct(null)}
                              className="absolute left-4 top-4 flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/65 px-3 py-2 text-sm text-white backdrop-blur-sm"
                            >
                              <ArrowLeft className="h-4 w-4" /> Volver
                            </button>
                            {photoVariants.length > 0 && activeProductSlide === slideIndex ? (
                              <>
                                {slideIndex > 0 ? (
                                  <button
                                    type="button"
                                    aria-label="Variante anterior"
                                    onClick={() => scrollToProductSlide(slideIndex - 1)}
                                    className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-slate-950/60 text-white backdrop-blur-sm"
                                  >
                                    <ChevronLeft className="h-5 w-5" />
                                  </button>
                                ) : null}
                                {slideIndex < photoVariants.length ? (
                                  <button
                                    type="button"
                                    aria-label="Variante siguiente"
                                    onClick={() => scrollToProductSlide(slideIndex + 1)}
                                    className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-slate-950/60 text-white backdrop-blur-sm"
                                  >
                                    <ChevronRight className="h-5 w-5" />
                                  </button>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                          <div className="space-y-4 px-5 pb-6 pt-4">
                            <h2 className="text-2xl font-bold text-white">{slideName}</h2>
                            <p className="inline-flex rounded-full bg-[#d4af37] px-3 py-1 text-sm font-bold text-slate-950">{formatCurrency(slidePrice)}</p>
                            <p className="whitespace-pre-wrap text-sm leading-7 text-slate-300">{slideDescription}</p>
                            {slideVariant?.categoria?.trim() ? <p className="text-xs text-slate-400">Categoría: {slideVariant.categoria}</p> : null}
                            {slideIndex === 0 && productVariants.length > 0 ? (
                              <div className="space-y-2">
                                <p className="text-sm font-semibold text-slate-200">Elegí tu opción:</p>
                                <div className="flex flex-wrap gap-2">
                                  {[{ id: null as string | null, nombre: 'x1', precio: selectedProduct.precio }, ...textVariants].map((option) => {
                                    const isSelected = option.id === selectedProductVariantId;
                                    return (
                                      <button
                                        key={option.id || `${selectedProduct.id}-principal`}
                                        type="button"
                                        onClick={() => setSelectedProductVariantId(option.id)}
                                        className={`rounded-full border px-3 py-2 text-xs font-semibold transition ${isSelected ? 'border-[#d4af37] bg-[#d4af37] text-slate-950' : 'border-slate-600 bg-slate-800 text-slate-200 hover:border-[#d4af37]/70'}`}
                                      >
                                        {option.nombre} - {formatCurrency(option.precio)}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                            <button
                              type="button"
                              onClick={(event) => addToCart(selectedProduct, slideVariant, productVariants.length > 0, event.currentTarget)}
                              disabled={isStoreClosed}
                              className="w-full rounded-full bg-[#d4af37] px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg transition hover:bg-[#e2c76f] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Agregar al carrito
                            </button>
                          </div>
                        </section>
                      );
                    })}
                  </div>
                  {photoVariants.length > 0 ? (
                    <div className="flex justify-center gap-2 pb-6" aria-label="Opciones de variante">
                      {Array.from({ length: 1 + photoVariants.length }, (_, slideIndex) => (
                        <button
                          key={slideIndex}
                          type="button"
                          aria-label={`Ver opción ${slideIndex + 1}`}
                          onClick={() => scrollToProductSlide(slideIndex)}
                          className={`h-2.5 rounded-full transition-all ${activeProductSlide === slideIndex ? 'w-6 bg-[#d4af37]' : 'w-2.5 bg-slate-600'}`}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
          {isCartOpen ? (
            <div className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm" onClick={() => setIsCartOpen(false)}>
              <div className="absolute inset-0 overflow-y-auto bg-[#0f172a] p-4 sm:p-6" onClick={(event) => event.stopPropagation()}>
                <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-between space-y-4 py-2 touch-pan-y">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#d4af37]">Tu pedido</p>
                        <h2 className="text-xl font-semibold text-white">Resumen y checkout</h2>
                      </div>
                      <button onClick={() => setIsCartOpen(false)} className="rounded-full border border-slate-700 p-2 text-slate-300">
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {cart.length ? (
                      <div className="space-y-4">
                        <div className="space-y-3">
                          {(cart || []).map((item, itemIndex) => (
                            <div key={`${item.id}-${itemIndex}`} className="flex items-center justify-between rounded-3xl border border-slate-700/80 bg-slate-900 px-4 py-4">
                              <div>
                                <p className="font-semibold text-white">{item.nombre}</p>
                                <p className="mt-1 text-sm text-slate-400">{item.cantidad} × {formatCurrency(item.precio)}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button onClick={() => updateQuantity(itemIndex, -1)} className="h-12 w-12 rounded-3xl border border-[#d4af37]/20 bg-slate-800 text-2xl font-semibold text-[#d4af37]">−</button>
                                <span className="min-w-[32px] text-center text-sm font-semibold text-white">{item.cantidad}</span>
                                <button onClick={() => updateQuantity(itemIndex, 1)} className="h-12 w-12 rounded-3xl border border-[#d4af37]/20 bg-slate-800 text-2xl font-semibold text-[#d4af37]">+</button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {cartHasMilaOrMuzza && cartComboLoadError ? (
                          <p role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">No se pudo cargar la configuración del combo sugerido.</p>
                        ) : cartComboIsActive && cartHasMilaOrMuzza ? (
                          <section className="space-y-3 rounded-3xl border border-[#d4af37]/25 bg-[#d4af37]/5 p-4">
                            <h3 className="text-base font-bold text-[#f2d879]">¿Completás tu pedido? Agregá estos productos</h3>
                            <ul className="space-y-1 text-sm text-slate-300">
                              {cartSuggestedComboProducts.map(({ product, cantidad }) => (
                                <li key={product.id}>{cantidad} × {product.nombre}</li>
                              ))}
                            </ul>
                            <button type="button" onClick={addCartSuggestedCombo} disabled={isStoreClosed} className="min-h-11 w-full rounded-full bg-[#d4af37] px-4 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-60">
                              Agregar productos al pedido
                            </button>
                          </section>
                        ) : null}

                        {juegoDePuntosActivo && misPuntos >= puntosRequeridos && !premioAgregado ? (
                          <button type="button" onClick={() => void agregarPremioGratis()} disabled={premioAgregado || cargandoCanje} className="w-full rounded-3xl border border-[#f5df8e]/50 bg-gradient-to-r from-[#d4af37] to-[#f59e0b] px-4 py-4 text-sm font-bold text-slate-950 shadow-lg shadow-[#d4af37]/15 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
                            [ Agregar Premio Gratis al Pedido ]
                          </button>
                        ) : null}

                        <div className="rounded-3xl border border-[#d4af37]/15 bg-slate-900/70 p-4">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <button onClick={() => setDeliveryMethod('delivery')} className={`flex w-full items-center justify-center gap-2 rounded-3xl px-4 py-4 text-sm ${deliveryMethod === 'delivery' ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                              <Truck className="h-5 w-5" /> Delivery
                            </button>
                            <button onClick={() => setDeliveryMethod('retiro')} className={`flex w-full items-center justify-center gap-2 rounded-3xl px-4 py-4 text-sm ${deliveryMethod === 'retiro' ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                              <Store className="h-5 w-5" /> Retiro
                            </button>
                          </div>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <button onClick={() => setPaymentMethod('efectivo')} className={`flex w-full items-center justify-center gap-2 rounded-3xl px-4 py-4 text-sm ${paymentMethod === 'efectivo' ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                              <Banknote className="h-5 w-5" /> Efectivo
                            </button>
                            <button onClick={() => setPaymentMethod('transferencia')} className={`flex w-full items-center justify-center gap-2 rounded-3xl px-4 py-4 text-sm ${paymentMethod === 'transferencia' ? 'bg-[#d4af37] text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                              <CreditCard className="h-5 w-5" /> Transferencia
                            </button>
                          </div>
                        </div>

                        <form onSubmit={handleCheckout} className="space-y-4">
                          {paymentMethod === 'efectivo' ? (
                            <label className="block space-y-2 text-sm text-slate-300">
                              <span>¿Con cuánto pagás? $ ____</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                required
                                value={cashAmount}
                                onChange={(event) => setCashAmount(event.target.value.replace(/\D/g, ''))}
                                className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#d4af37]/60"
                                placeholder="Ej: 20.000"
                              />
                            </label>
                          ) : null}

                          <div className="grid gap-3 sm:grid-cols-2">
                            <input value={cliente} onChange={(e) => setCliente(e.target.value)} className="rounded-3xl border border-slate-700 bg-slate-950 px-4 py-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#d4af37]/60" placeholder="Tu nombre" />
                            <input value={telefono} onChange={(e) => setTelefono(e.target.value)} className="rounded-3xl border border-slate-700 bg-slate-950 px-4 py-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#d4af37]/60" placeholder="Teléfono" />
                          </div>
                          {deliveryMethod === 'delivery' ? <input value={direccion} onChange={(e) => setDireccion(e.target.value)} className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#d4af37]/60" placeholder="Dirección de entrega" /> : null}
                          {deliveryMethod === 'delivery' ? (
                            <input
                              value={entreCalles}
                              onChange={(e) => setEntreCalles(e.target.value)}
                              className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#d4af37]/60"
                              placeholder="Entre calles / Referencia (Ej: Entre San Martín y Belgrano)"
                            />
                          ) : null}
                          <textarea value={notas} onChange={(e) => setNotas(e.target.value)} className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#d4af37]/60" placeholder="Notas del pedido" rows={4} />

                          {paymentMethod === 'transferencia' ? (
                            <div className="rounded-3xl border border-[#d4af37]/25 bg-[#d4af37]/5 p-4 text-sm text-slate-200">
                              <p className="font-semibold">Datos para transferir</p>
                              <div className="mt-3 space-y-3">
                                {config?.banco ? <div className="flex items-center justify-between rounded-2xl bg-slate-900/70 px-3 py-2"><span>Banco</span><span className="font-medium">{config.banco}</span></div> : null}
                                {config?.titular_nombre ? <div className="flex items-center justify-between rounded-2xl bg-slate-900/70 px-3 py-2"><span>Titular</span><span className="font-medium">{config.titular_nombre}</span></div> : null}
                                {config?.alias ? <div className="flex items-center justify-between rounded-2xl bg-slate-900/70 px-3 py-2"><span>Alias</span><div className="flex items-center gap-2"><span className="font-medium">{config.alias}</span><button type="button" onClick={() => void copyValue(config.alias || '', 'alias')} className="rounded-full border border-[#d4af37]/30 p-1.5 text-[#d4af37]"><Copy className="h-3.5 w-3.5" /></button></div></div> : null}
                                {config?.cbu_cvu ? <div className="flex items-center justify-between rounded-2xl bg-slate-900/70 px-3 py-2"><span>CBU / CVU</span><div className="flex items-center gap-2"><span className="font-medium">{config.cbu_cvu}</span><button type="button" onClick={() => void copyValue(config.cbu_cvu || '', 'cbu')} className="rounded-full border border-[#d4af37]/30 p-1.5 text-[#d4af37]"><Copy className="h-3.5 w-3.5" /></button></div></div> : null}
                              </div>
                            </div>
                          ) : null}

                          <div className="rounded-3xl border border-[#d4af37]/15 bg-slate-900/70 p-4">
                            <div className="flex items-center justify-between text-sm text-slate-400"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                            <div className="mt-3 flex items-center justify-between text-sm text-slate-400"><span>Envío</span><span>{formatCurrency(envio)}</span></div>
                            <div className="mt-3 flex items-center justify-between border-t border-[#d4af37]/20 pt-3 text-base font-semibold text-white"><span>Total</span><span>{formatCurrency(total)}</span></div>
                          </div>

                          <button type="submit" disabled={submitting || isStoreClosed} className="w-full rounded-3xl bg-[#d4af37] px-5 py-4 text-base font-semibold text-slate-950 shadow-lg shadow-[#d4af37]/10 transition hover:bg-[#e2c76f] disabled:cursor-not-allowed disabled:opacity-70">
                            {submitting ? 'Procesando...' : isStoreClosed ? 'Local cerrado' : 'Enviar pedido por WhatsApp 📲'}
                          </button>
                        </form>
                      </div>
                    ) : (
                      <div className="rounded-3xl border border-dashed border-slate-700 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
                        Tu carrito está vacío. Elegí algunos productos para comenzar.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {isStoreClosed ? (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="store-closed-title">
              <div className="w-full max-w-md overflow-hidden rounded-[32px] border border-[#d4af37]/25 bg-[#111827] text-slate-100 shadow-2xl shadow-black/40">
                <div className="relative flex h-28 items-center justify-center overflow-hidden bg-gradient-to-br from-[#d4af37] via-[#b8860b] to-slate-900">
                  <div className="absolute -right-8 -top-12 h-36 w-36 rounded-full border-[18px] border-white/10" />
                  <div className="absolute -bottom-16 -left-8 h-36 w-36 rounded-full border-[18px] border-white/10" />
                  <span className="relative text-5xl" aria-hidden="true">🌙</span>
                </div>
                <div className="p-6 text-center sm:p-8">
                  <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#d4af37]">Cocina en pausa</p>
                  <h2 id="store-closed-title" className="mt-3 text-2xl font-bold text-white">¡Hola!</h2>
                  <p className="mt-3 text-base leading-7 text-slate-300">
                    Local Cerrado. Nuestro horario de atención es de <strong className="font-bold text-white">{config?.hora_apertura}</strong> a <strong className="font-bold text-white">{config?.hora_cierre}</strong> hs. ¡Te esperamos!
                  </p>
                </div>
              </div>
            </div>
          ) : null}
      </div>
    </div>
  );
}
