import React, { useEffect, useRef, useState } from 'react';
import type { Producto } from '../../types/delivery';

type PremiumCarouselProps = {
  products: Producto[];
  formatCurrency: (value: number) => string;
};

export default function PremiumCarousel({ products, formatCurrency }: PremiumCarouselProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const slides = products.slice(0, 8);

  const scrollToSlide = (slide: HTMLElement, carousel: HTMLDivElement) => {
    const slideLeft = slide.getBoundingClientRect().left - carousel.getBoundingClientRect().left + carousel.scrollLeft;
    carousel.scrollTo({
      left: slideLeft - (carousel.clientWidth - slide.offsetWidth) / 2,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(slides.length - 1, 0)));
  }, [slides.length]);

  useEffect(() => {
    if (slides.length < 2 || isInteracting) return;

    const timer = window.setInterval(() => {
      const nextIndex = (activeIndex + 1) % slides.length;
      const carousel = carouselRef.current;
      const nextSlide = carousel?.querySelectorAll<HTMLElement>('[data-premium-slide]')[nextIndex];
      if (!carousel || !nextSlide) return;

      scrollToSlide(nextSlide, carousel);
      setActiveIndex(nextIndex);
    }, 4000);

    return () => window.clearInterval(timer);
  }, [activeIndex, isInteracting, slides.length]);

  useEffect(() => () => {
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
  }, []);

  if (!slides.length) return null;

  return (
    <section aria-label="Productos destacados" className="overflow-hidden">
      <div
        ref={carouselRef}
        className="premium-carousel flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain py-3"
        onScroll={(event) => {
          const carousel = event.currentTarget;
          const center = carousel.scrollLeft + carousel.clientWidth / 2;
          const slides = Array.from(carousel.querySelectorAll<HTMLElement>('[data-premium-slide]'));
          const nearest = slides.reduce(
            (result, slide, index) => {
              const distance = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - center);
              return distance < result.distance ? { index, distance } : result;
            },
            { index: 0, distance: Number.POSITIVE_INFINITY }
          );
          setActiveIndex(nearest.index);
        }}
        onPointerDown={() => {
          if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
          setIsInteracting(true);
        }}
        onPointerUp={() => {
          resumeTimerRef.current = window.setTimeout(() => setIsInteracting(false), 4000);
        }}
        onPointerCancel={() => {
          resumeTimerRef.current = window.setTimeout(() => setIsInteracting(false), 4000);
        }}
      >
        {slides.map((product, index) => (
          <article
            key={product.id}
            data-premium-slide
            data-active={index === activeIndex}
            className="premium-slide relative h-56 overflow-hidden rounded-2xl sm:h-72"
          >
            {product.imagen_url ? (
              <img src={product.imagen_url} alt={product.nombre} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="premium-slide-image absolute inset-0" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-7">
              <p className="text-sm font-medium text-white/80">{formatCurrency(product.precio)}</p>
              <h2 className="mt-1 text-xl font-bold sm:text-2xl">{product.nombre}</h2>
              {product.descripcion ? <p className="mt-1 line-clamp-2 text-sm text-white/80">{product.descripcion}</p> : null}
            </div>
          </article>
        ))}
      </div>
      {slides.length > 1 ? (
        <nav aria-label="Indicadores de productos destacados" className="mt-1 flex justify-center gap-1">
          {slides.map((product, index) => (
            <button
              key={product.id}
              type="button"
              aria-label={`Ver ${product.nombre}`}
              aria-current={index === activeIndex ? 'true' : undefined}
              onClick={() => {
                const slide = carouselRef.current?.querySelectorAll<HTMLElement>('[data-premium-slide]')[index];
                if (!slide || !carouselRef.current) return;
                scrollToSlide(slide, carouselRef.current);
                setActiveIndex(index);
              }}
              className="flex h-8 min-w-5 items-center justify-center"
            >
              <span className={`h-1.5 rounded-full transition-all duration-300 ${index === activeIndex ? 'w-6' : 'w-1.5'}`} style={{ backgroundColor: index === activeIndex ? 'var(--color-primary)' : 'var(--color-border)' }} />
            </button>
          ))}
        </nav>
      ) : null}
    </section>
  );
}
