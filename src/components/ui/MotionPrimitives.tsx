import React, { useEffect, useRef, useState } from 'react';

const MAX_TILT_DEG = 4.5;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function supportsHoverPointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export interface Tilt3DCardProps {
  children: React.ReactNode;
  className?: string;
  maxTiltDeg?: number;
}

/**
 * Executive CSS 3D perspective card wrapper with pointer-tracked tilt (capped at ±4.5°),
 * diagonal hover light-sheen, and elevation lift. Disables tilt on touch-only devices and
 * when prefers-reduced-motion is active. Fully SSR-safe.
 */
export const Tilt3DCard: React.FC<Tilt3DCardProps> = ({
  children,
  className = '',
  maxTiltDeg = MAX_TILT_DEG,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState<string | undefined>(undefined);
  const cap = Math.min(Math.max(maxTiltDeg, 0), MAX_TILT_DEG);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!supportsHoverPointer() || prefersReducedMotion()) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    const rotateY = Number((px * 2 * cap).toFixed(2));
    const rotateX = Number((-py * 2 * cap).toFixed(2));
    setTransform(`translate3d(0, -4px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`);
  };

  const handleMouseLeave = () => {
    setTransform(undefined);
  };

  return (
    <div className="tlc-tilt-stage">
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={transform ? { transform } : undefined}
        className={`tlc-tilt-card ${className}`.trim()}
      >
        {children}
        <span aria-hidden="true" className="tlc-tilt-sheen" />
      </div>
    </div>
  );
};

export interface RevealOnScrollProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

/**
 * Lightweight, SSR-safe IntersectionObserver scroll-reveal wrapper.
 * Triggers once per element and honors prefers-reduced-motion.
 */
export const RevealOnScroll: React.FC<RevealOnScrollProps> = ({
  children,
  className = '',
  delayMs = 0,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(
    () => typeof window === 'undefined' || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (visible) return;
    if (prefersReducedMotion()) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`tlc-reveal ${visible ? 'tlc-reveal--visible' : ''} ${className}`.trim()}
    >
      {children}
    </div>
  );
};

export interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Counts up smoothly on scroll-into-view in the browser while rendering the
 * final static number cleanly during SSR.
 */
export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  suffix = '',
  prefix = '',
  durationMs = 900,
  className = '',
}) => {
  const safeTarget = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const ref = useRef<HTMLSpanElement | null>(null);
  const [display, setDisplay] = useState(safeTarget);
  const startedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || prefersReducedMotion()) {
      setDisplay(safeTarget);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setDisplay(safeTarget);
      return;
    }

    const startAnimation = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const startTime = performance.now();
      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / Math.max(durationMs, 1), 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(eased * safeTarget));
        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          setDisplay(safeTarget);
        }
      };
      requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          startAnimation();
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [safeTarget, durationMs]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`.trim()}>
      {prefix}
      {display.toLocaleString('en-IN')}
      {suffix}
    </span>
  );
};

export interface ShimmerCardProps {
  className?: string;
}

export const ShimmerCard: React.FC<ShimmerCardProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden ${className}`.trim()}
  >
    <div className="h-44 w-full tlc-shimmer-card" />
    <div className="p-4 space-y-2.5">
      <div className="h-4 w-3/4 rounded-md tlc-shimmer-card" />
      <div className="h-3 w-1/2 rounded-md tlc-shimmer-card" />
      <div className="h-8 w-full rounded-xl tlc-shimmer-card mt-2" />
    </div>
  </div>
);
