import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { ResolvedDisplayPhoto } from '../utils/projectMedia';
import './slider.css';

export function useVisible<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (!window.IntersectionObserver) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, visible };
}

export function usePlayback(count: number, index: number, advance: () => void, blocked = false) {
  const { ref, visible } = useVisible<HTMLDivElement>();
  const latest = useRef(advance);
  useEffect(() => {
    latest.current = advance;
  });
  const [paused, setPaused] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  const [hover, setHover] = useState(false);
  // Respect a newly enabled OS reduced-motion preference without auto-resuming
  // when it is disabled. Users can still explicitly choose to play.
  useEffect(() => {
    if (!window.matchMedia) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setPaused(true);
    };
    if (preference.addEventListener) {
      preference.addEventListener('change', onChange);
      return () => preference.removeEventListener('change', onChange);
    }
    preference.addListener(onChange);
    return () => preference.removeListener(onChange);
  }, []);
  useEffect(() => {
    if (!visible || paused || hover || blocked || count < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !document.querySelector('dialog[open]')) latest.current();
    }, 5500);
    return () => clearInterval(timer);
  }, [count, index, visible, paused, hover, blocked]);
  return {
    stage: {
      ref,
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
      // Keyboard focus must stop autoplay until the user explicitly restarts it.
      // Pointer focus does not toggle playback before a click on the play control.
      onFocusCapture: (event: React.FocusEvent<HTMLDivElement>) => {
        if (event.target.matches(':focus-visible')) setPaused(true);
      },
    },
    control: count > 1 && (
      <button
        type="button"
        aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
        className="absolute top-2.5 right-12 z-10 grid size-8 place-items-center rounded-lg bg-black/65 text-white"
        onClick={() => setPaused(value => !value)}
      >
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
    ),
  };
}

// Keep the last loaded frame under the new photo while it downloads and slides in.
export function SlidingPhoto(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [loaded, setLoaded] = useState<string>();
  const [previous, setPrevious] = useState<string>();
  return (
    <>
      {(loaded !== props.src ? loaded : previous) && (
        <img
          aria-hidden="true"
          alt=""
          referrerPolicy="no-referrer"
          src={loaded !== props.src ? loaded : previous}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
      )}
      <img
        {...props}
        key={props.src}
        onLoad={() => {
          if (loaded !== props.src) {
            setPrevious(loaded);
            setLoaded(props.src);
          }
        }}
        onAnimationEnd={() => setPrevious(undefined)}
        className={
          props.className +
          ' relative ' +
          (props.src !== loaded ? 'opacity-0' : previous ? 'tlc-slide' : '')
        }
      />
    </>
  );
}

export function PhotoSlider({
  photos,
  title,
  open,
  fallbackUrl,
}: {
  photos: ResolvedDisplayPhoto[];
  title: string;
  open: () => void;
  fallbackUrl?: string;
}) {
  const [bad, setBad] = useState<string[]>([]);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  useEffect(() => {
    setFallbackFailed(false);
  }, [fallbackUrl]);
  const seen = new Set(bad);
  const available = photos.filter((p) => p.url && !seen.has(p.url) && seen.add(p.url));
  const unitPhotos = available.filter(photo => !photo.isInherited);
  const list = unitPhotos.length ? unitPhotos : available.slice(0, 1);
  const count = list.length;
  const current = index % (count || 1);
  const photo = list[current];
  const next = () => setIndex((current + 1) % count);
  const { stage, control } = usePlayback(count, current, next);
  const showFallback = !photo && Boolean(fallbackUrl && !fallbackFailed);
  return (
    <div {...stage} className="absolute inset-0 touch-pan-y">
      <button
        type="button"
        className="size-full block relative"
        aria-label={'Open ' + title}
        onClick={open}
        onTouchStart={(e) => {
          start.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (start.current === null || count < 2) return;
          const dx = e.changedTouches[0].clientX - start.current;
          start.current = null;
          if (Math.abs(dx) > 40) {
            e.preventDefault();
            setIndex((current + (dx < 0 ? 1 : count - 1)) % count);
          }
        }}
      >
        {photo ? (
          <>
            <SlidingPhoto
              src={photo.url}
              alt={photo.caption || title + ' · ' + photo.category}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setBad((old) => [...old, photo.url])}
              className={/floor\s*plan|layout|document|brochure|rera/i.test(photo.category || '') ? 'size-full object-contain p-1.5 bg-[#F4F2EE] dark:bg-[#121619]' : 'size-full object-cover'}
            />
            {(photo.isInherited || count > 1) && (
              <span className="absolute bottom-2 left-3 rounded bg-black/75 px-2 py-1 text-[10px] text-white">
                {photo.isInherited
                  ? (photo.inheritedBadgeText?.includes('impression') ? photo.inheritedBadgeText : 'Building photo · Unit photos on request')
                  : `${current + 1}/${count}`}
              </span>
            )}
          </>
        ) : showFallback ? (
          <>
            <img
              src={fallbackUrl}
              alt={`${title} (Representative Image)`}
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={() => setFallbackFailed(true)}
              className="size-full object-cover"
            />
            <span className="absolute bottom-2 left-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
              Representative Image
            </span>
          </>
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#F4F2EE] via-[#ECE8E0] to-[#E2DDD4] dark:from-[#1A2025] dark:via-[#14191D] dark:to-[#101418] text-xs font-medium text-[#646D72] dark:text-[#9AA3A8]">
            <span>Photos on request</span>
          </span>
        )}
      </button>
      {control}
      {count > 1 && (
        <div className="absolute bottom-1 right-2 flex rounded-full bg-black/60">
          {list.map(
            (p, i) =>
              Math.abs(i - Math.max(2, Math.min(count - 3, current))) <= 2 && (
                <button
                  type="button"
                  key={p.url}
                  aria-label={'Photo ' + (i + 1)}
                  aria-current={i === current}
                  onClick={() => setIndex(i)}
                  className="grid h-7 w-5 place-items-center"
                >
                  <span
                    className={'size-1.5 rounded-full ' + (i === current ? 'bg-white' : 'bg-white/40')}
                  />
                </button>
              ),
          )}
        </div>
      )}
    </div>
  );
}
