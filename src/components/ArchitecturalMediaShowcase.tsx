import { SlidingPhoto, usePlayback } from './PhotoSlider';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PropertyMediaItem } from '../types/tlc';
import { ResolvedDisplayPhoto } from '../utils/projectMedia';
import { REPRESENTATIVE_IMAGE_LABEL } from '../lib/fallbackMedia';

interface ArchitecturalMediaShowcaseProps {
  mode: 'property' | 'project';
  title: string;
  subtitle?: string;
  propertyCode?: string;
  actualUnitPhotos?: ResolvedDisplayPhoto[];
  projectBuildingPhotos?: ResolvedDisplayPhoto[];
  projectGallery?: PropertyMediaItem[];
  towerGalleries?: Record<string, PropertyMediaItem[]>;
  aspectClassName?: string;
  fallbackUrl?: string | null;
  onLightboxChange?: (isOpen: boolean) => void;
}

interface NormalizedSlide {
  id: string;
  url: string;
  category: string;
  caption?: string;
  groupKey: string;
  groupLabel: string;
  isInherited: boolean;
  provenanceLabel: string;
  towerName?: string;
}

export const ArchitecturalMediaShowcase: React.FC<ArchitecturalMediaShowcaseProps> = ({
  mode,
  title,
  subtitle,
  propertyCode,
  actualUnitPhotos = [],
  projectBuildingPhotos = [],
  projectGallery = [],
  towerGalleries = {},
  aspectClassName = 'aspect-[16/10] sm:aspect-[16/9]',
  fallbackUrl = null,
  onLightboxChange,
}) => {
  const [activeScope, setActiveScope] = useState<string>('ALL');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [zoomed, setZoomed] = useState<boolean>(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [galleryFocused, setGalleryFocused] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const towerNames = useMemo(() => Object.keys(towerGalleries), [towerGalleries]);

  const allSlides: NormalizedSlide[] = useMemo(() => {
    if (mode === 'property') {
      const unitSlides: NormalizedSlide[] = actualUnitPhotos.map((item) => ({
        id: item.id,
        url: item.url,
        category: item.category,
        caption: item.caption,
        groupKey: 'UNIT',
        groupLabel: 'Actual Unit',
        isInherited: false,
        provenanceLabel: 'Actual Unit Photograph',
        towerName: item.towerName,
      }));
      const buildingSlides: NormalizedSlide[] = projectBuildingPhotos.map((item) => ({
        id: item.id,
        url: item.url,
        category: item.category,
        caption: item.caption,
        groupKey: 'PROJECT',
        groupLabel: 'Project & Building',
        isInherited: true,
        provenanceLabel: item.inheritedBadgeText || 'Project Photograph — Not Actual Unit',
        towerName: item.towerName,
      }));
      return [...unitSlides, ...buildingSlides];
    }

    const commonSlides: NormalizedSlide[] = projectGallery.map((m) => ({
      id: m.id,
      url: m.url,
      category: m.category,
      caption: m.caption,
      groupKey: 'COMMON',
      groupLabel: 'Common Campus',
      isInherited: false,
      provenanceLabel: 'Common Project & Amenities',
    }));

    const towerSlides: NormalizedSlide[] = towerNames.flatMap((tName) =>
      (towerGalleries[tName] ?? []).map((m) => ({
        id: m.id,
        url: m.url,
        category: m.category,
        caption: m.caption,
        groupKey: `TOWER:${tName}`,
        groupLabel: tName,
        isInherited: false,
        provenanceLabel: `${tName} · ${m.category}`,
        towerName: tName,
      }))
    );

    return [...commonSlides, ...towerSlides];
  }, [mode, actualUnitPhotos, projectBuildingPhotos, projectGallery, towerGalleries, towerNames]);

  const scopeTabs = useMemo(() => {
    if (mode === 'property') {
      const tabs: { key: string; label: string; count: number }[] = [
        { key: 'ALL', label: 'All Media', count: allSlides.length },
      ];
      if (actualUnitPhotos.length > 0) {
        tabs.push({ key: 'UNIT', label: 'Actual Unit', count: actualUnitPhotos.length });
      }
      if (projectBuildingPhotos.length > 0) {
        tabs.push({
          key: 'PROJECT',
          label: 'Project & Building',
          count: projectBuildingPhotos.length,
        });
      }
      return tabs;
    }

    const tabs: { key: string; label: string; count: number }[] = [
      { key: 'ALL', label: 'All Galleries', count: allSlides.length },
      { key: 'COMMON', label: 'Common Campus', count: projectGallery.length },
    ];
    for (const tName of towerNames) {
      tabs.push({
        key: `TOWER:${tName}`,
        label: tName,
        count: (towerGalleries[tName] ?? []).length,
      });
    }
    return tabs;
  }, [
    mode,
    allSlides.length,
    actualUnitPhotos.length,
    projectBuildingPhotos.length,
    projectGallery.length,
    towerNames,
    towerGalleries,
  ]);

  const filteredSlides = useMemo(() => {
    if (activeScope === 'ALL') return allSlides;
    return allSlides.filter((s) => s.groupKey === activeScope);
  }, [allSlides, activeScope]);

  const safeIndex =
    filteredSlides.length > 0 ? Math.min(activeIndex, filteredSlides.length - 1) : 0;
  const activeSlide = filteredSlides[safeIndex] ?? null;

  useEffect(() => {
    setActiveScope('ALL');
    setActiveIndex(0);
    setLightboxOpen(false);
    setZoomed(false);
    setTouchStartX(null);
    setFailedUrls({});
  }, [title, propertyCode, mode]);

  useEffect(() => {
    if (activeScope !== 'ALL' && !allSlides.some(slide => slide.groupKey === activeScope)) {
      setActiveScope('ALL');
      setActiveIndex(0);
    }
  }, [activeScope, allSlides]);

  useEffect(() => {
    setZoomed(false);
  }, [activeSlide?.id]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const controls = Array.from(dialogRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
      if (!controls.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [lightboxOpen]);

  useEffect(() => {
    onLightboxChange?.(lightboxOpen);
  }, [lightboxOpen, onLightboxChange]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxOpen(false);
        setZoomed(false);
      } else if (e.key === 'ArrowLeft' && filteredSlides.length > 1) {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + filteredSlides.length) % filteredSlides.length);
      } else if (e.key === 'ArrowRight' && filteredSlides.length > 1) {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % filteredSlides.length);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [lightboxOpen, filteredSlides.length]);

  const markUrlFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const goPrev = () => {
    if (filteredSlides.length <= 1) return;
    setActiveIndex((i) => (i - 1 + filteredSlides.length) % filteredSlides.length);
  };

  const goNext = () => {
    if (filteredSlides.length <= 1) return;
    setActiveIndex((i) => (i + 1) % filteredSlides.length);
  };

  const playback = usePlayback(filteredSlides.length, safeIndex, goNext, lightboxOpen || touchStartX != null || galleryFocused);
  return (
    <section onFocusCapture={() => setGalleryFocused(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setGalleryFocused(false); }} className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
      {/* Header & Scope Filter Switcher */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-[#E96932] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
              {mode === 'property'
                ? 'Property & building photos'
                : 'Project & tower gallery'}
            </h2>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
              {mode === 'property'
                ? `${actualUnitPhotos.length} Actual Unit Photo(s) · ${projectBuildingPhotos.length} Shared Project Photo(s)`
                : `${projectGallery.length} Common Photo(s)${
                    towerNames.length > 0 ? ` · ${towerNames.length} Tower Galleries` : ''
                  }`}
            </p>
          </div>
        </div>

        {scopeTabs.length > 1 && (
          <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
            {scopeTabs.filter(tab => tab.key === 'ALL' || tab.count > 0).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => { setActiveScope(tab.key); setActiveIndex(0); }}
                aria-pressed={activeScope === tab.key}
                className={`min-h-11 px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  activeScope === tab.key
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Architectural Stage */}
      <div className="p-2.5 sm:p-5 space-y-3">
        {activeSlide ? (
          <>
            <div
              {...playback.stage}
              onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
              onTouchCancel={() => setTouchStartX(null)}
              onTouchEnd={(e) => {
                if (touchStartX == null || filteredSlides.length <= 1) { setTouchStartX(null); return; }
                const endX = e.changedTouches[0]?.clientX ?? touchStartX;
                const delta = endX - touchStartX;
                if (delta > 40) goPrev();
                else if (delta < -40) goNext();
                setTouchStartX(null);
              }}
              className={`relative w-full ${aspectClassName} rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619] group select-none touch-pan-y`}
            >
              <div className="absolute right-0 top-10 z-10">{playback.control}</div>
              {!failedUrls[activeSlide.url] ? (
                <SlidingPhoto
                  key={activeSlide.url}
                  src={activeSlide.url}
                  alt={activeSlide.caption || `${title} — ${activeSlide.category}`}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  onError={() => markUrlFailed(activeSlide.url)}
                  onClick={() => setLightboxOpen(true)}
                  className="w-full h-full object-cover cursor-zoom-in motion-safe:transition-transform motion-safe:duration-300"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#646D72] dark:text-[#9AA3A8] bg-gradient-to-br from-[#F4F2EE] to-[#EAE6DF] dark:from-[#161B20] dark:to-[#111518]">
                  <Building2 className="w-8 h-8 mb-2 opacity-60 text-[#E96932]" />
                  <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {title}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    {activeSlide.category} · Image preview temporarily unavailable
                  </div>
                </div>
              )}

              {/* Bottom gradient scrim for caption legibility */}
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
                aria-hidden="true"
              />

              {/* Top Provenance Indicator & Lightbox Trigger */}
              <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2 pointer-events-none">
                <div
                  className={`pointer-events-auto max-w-[82%] px-2.5 py-1 rounded-md text-[11px] font-semibold backdrop-blur-xs flex flex-wrap items-center gap-1.5 ${
                    activeSlide.isInherited
                      ? 'bg-black/80 text-white'
                      : mode === 'property'
                        ? 'bg-[#15803D]/90 text-white'
                        : 'bg-black/75 text-white'
                  }`}
                >
                  <span>{activeSlide.provenanceLabel}</span>
                  <span className="opacity-80">· {activeSlide.category}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Open fullscreen gallery lightbox"
                  className="pointer-events-auto inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 px-2.5 rounded-md bg-black/75 hover:bg-black/90 text-white text-[11px] font-semibold backdrop-blur-xs transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Expand</span>
                </button>
              </div>

              {/* Prev / Next Navigation */}
              {filteredSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goPrev();
                    }}
                    aria-label="Previous photograph"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    aria-label="Next photograph"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}

              {/* Bottom Caption & Frame Counter */}
              <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 pointer-events-none">
                <div className="min-w-0 text-white text-xs font-medium truncate">
                  {activeSlide.caption || `${title} — ${activeSlide.category}`}
                </div>
                <div className="px-2.5 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono-num shrink-0">
                  {safeIndex + 1} / {filteredSlides.length}
                </div>
              </div>
            </div>

            <div className="flex items-start justify-between gap-2 text-xs"><p className="min-w-0 break-words text-[#525A5F] dark:text-[#B4BDC2]">{activeSlide.caption || activeSlide.category}</p><span className="shrink-0 text-[#646D72] dark:text-[#9AA3A8]">Photo {safeIndex + 1} of {filteredSlides.length}</span></div>
            {/* Thumbnail Filmstrip(s) */}
            {mode === 'property' ? (
              <div className="grid grid-cols-1 gap-2.5">
                {/* Strip A: Actual Unit Photographs */}
                <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#15803D] dark:text-[#4ADE80]">
                      Actual Unit Photographs ({actualUnitPhotos.length})
                    </span>
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">
                      {propertyCode ? `Exclusive to ${propertyCode}` : 'Unit-specific interior & floor views'}
                    </span>
                  </div>
                  {actualUnitPhotos.length > 0 ? (
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {actualUnitPhotos.map((item) => {
                        const slideIdx = filteredSlides.findIndex((s) => s.id === item.id && s.groupKey === 'UNIT');
                        const isSelected = slideIdx === safeIndex && activeScope !== 'PROJECT';
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-label={`View ${item.category} photo`}
                            aria-pressed={isSelected}
                            onClick={() => {
                              if (slideIdx >= 0) setActiveIndex(slideIdx);
                              else { setActiveScope('ALL'); setActiveIndex(Math.max(0, allSlides.findIndex(s => s.id === item.id && s.groupKey === 'UNIT'))); }
                            }}
                            className={`relative h-14 w-24 sm:h-16 sm:w-28 rounded-lg overflow-hidden border-2 shrink-0 transition-all bg-[#F4F2EE] dark:bg-[#171C20] ${
                              isSelected
                                ? 'border-[#16A34A]'
                                : 'border-transparent opacity-75 hover:opacity-100'
                            }`}
                          >
                            {!failedUrls[item.url] ? (
                              <img
                                src={item.url}
                                alt={item.caption || item.category}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                onError={() => markUrlFailed(item.url)}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-[#737C82]">
                                Unavailable
                              </div>
                            )}
                            <span className="absolute bottom-0 inset-x-0 bg-[#15803D]/90 text-white text-[9px] font-medium px-1 py-0.5 truncate">
                              {item.category}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      No actual interior photographs uploaded for {propertyCode || 'this unit'} yet. Approved building &amp; project photographs are separated below for reference only.
                    </p>
                  )}
                </div>

                {/* Strip B: Shared Project & Building Photographs */}
                {projectBuildingPhotos.length > 0 && (
                  <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                        Shared Project &amp; Building Photographs ({projectBuildingPhotos.length})
                      </span>
                      <span className="text-[#B45309] dark:text-[#FCD34D] font-medium">
                        Building Reference Only — Not Actual Unit Interior
                      </span>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {projectBuildingPhotos.map((item) => {
                        const slideIdx = filteredSlides.findIndex((s) => s.id === item.id && s.groupKey === 'PROJECT');
                        const isSelected = slideIdx === safeIndex && activeScope !== 'UNIT';
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-label={`View ${item.category} photo`}
                            aria-pressed={isSelected}
                            onClick={() => {
                              if (slideIdx >= 0) setActiveIndex(slideIdx);
                              else { setActiveScope('ALL'); setActiveIndex(Math.max(0, allSlides.findIndex(s => s.id === item.id && s.groupKey === 'PROJECT'))); }
                            }}
                            className={`relative h-14 w-24 sm:h-16 sm:w-28 rounded-lg overflow-hidden border-2 shrink-0 transition-all bg-[#F4F2EE] dark:bg-[#171C20] ${
                              isSelected
                                ? 'border-[#E96932]'
                                : 'border-transparent opacity-75 hover:opacity-100'
                            }`}
                          >
                            {!failedUrls[item.url] ? (
                              <img
                                src={item.url}
                                alt={item.caption || item.category}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                onError={() => markUrlFailed(item.url)}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-[#737C82]">
                                Unavailable
                              </div>
                            )}
                            <span className="absolute bottom-0 inset-x-0 bg-black/80 text-white text-[9px] font-medium px-1 py-0.5 truncate">
                              {item.towerName ? `${item.towerName} · ` : ''}
                              {item.category}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              filteredSlides.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {filteredSlides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      aria-label={`View photo ${idx + 1}: ${slide.category}`}
                      aria-pressed={idx === safeIndex}
                      onClick={() => setActiveIndex(idx)}
                      className={`relative h-14 w-24 sm:h-16 sm:w-28 rounded-lg overflow-hidden border-2 shrink-0 transition-all bg-[#F4F2EE] dark:bg-[#121619] ${
                        idx === safeIndex
                          ? 'border-[#E96932]'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      {!failedUrls[slide.url] ? (
                        <img
                          src={slide.url}
                          alt={slide.caption || slide.category}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onError={() => markUrlFailed(slide.url)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-[#737C82]">
                          Unavailable
                        </div>
                      )}
                      <span className="absolute bottom-0 inset-x-0 bg-black/80 text-white text-[9px] font-medium px-1 py-0.5 truncate">
                        {slide.towerName ? `${slide.towerName} · ` : ''}
                        {slide.category}
                      </span>
                    </button>
                  ))}
                </div>
              )
            )}
          </>
        ) : fallbackUrl && !failedUrls[fallbackUrl] ? (
          <div className={`relative w-full ${aspectClassName} rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619]`}>
            <img
              src={fallbackUrl}
              alt={`${title} (${REPRESENTATIVE_IMAGE_LABEL})`}
              loading="lazy"
              decoding="async"
              onError={() => markUrlFailed(fallbackUrl)}
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
              {REPRESENTATIVE_IMAGE_LABEL}
            </span>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-gradient-to-br from-[#FAF9F6] via-[#F4F2EE] to-[#ECE8E0] dark:from-[#1A2025] dark:via-[#14191D] dark:to-[#101418] p-8 text-center space-y-2">
            <Camera className="w-7 h-7 text-[#737C82] mx-auto opacity-70" />
            <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
              {mode === 'property' ? 'Photos on request' : 'No gallery photos available'}
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto leading-relaxed">
              {mode === 'property'
                ? 'Request a guided site visit to inspect the unit firsthand.'
                : 'Approved building elevation, lobby, and amenity photographs added by TLC will automatically appear here.'}
            </p>
          </div>
        )}
      </div>

      {/* Fullscreen Studio Lightbox */}
      {lightboxOpen && activeSlide && (
        <div
          ref={dialogRef}
          className="fixed inset-0 z-[70] bg-[#0B0E11]/95 backdrop-blur-sm flex flex-col justify-between p-3 sm:p-5 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} photography lightbox`}
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-3 text-white">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    activeSlide.isInherited
                      ? 'bg-[#B45309] text-white'
                      : mode === 'property'
                        ? 'bg-[#15803D] text-white'
                        : 'bg-[#E96932] text-[#121619]'
                  }`}
                >
                  {activeSlide.provenanceLabel}
                </span>
                <span className="text-white/80 font-medium">{activeSlide.category}</span>
                <span className="font-mono-num text-white/60">
                  {safeIndex + 1} / {filteredSlides.length}
                </span>
              </div>
              <div className="mt-1 text-sm font-semibold truncate">
                {title}
                {subtitle ? <span className="text-white/60 font-normal"> · {subtitle}</span> : null}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Fit photo to screen' : 'Zoom photo'}
                aria-pressed={zoomed}
                disabled={Boolean(failedUrls[activeSlide.url])}
                className="inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors"
              >
                {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{zoomed ? 'Fit Frame' : 'Zoom 1.5x'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomed(false);
                }}
                ref={closeRef}
                aria-label="Close lightbox"
                className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Center Image Stage */}
          <div
            onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
            onTouchCancel={() => setTouchStartX(null)}
              onTouchEnd={(e) => {
              if (touchStartX == null || filteredSlides.length <= 1) { setTouchStartX(null); return; }
              const endX = e.changedTouches[0]?.clientX ?? touchStartX;
              const delta = endX - touchStartX;
              if (delta > 40) goPrev();
              else if (delta < -40) goNext();
              setTouchStartX(null);
            }}
            className="relative min-h-0 flex-1 my-3 flex items-center justify-center overflow-hidden select-none"
          >
            {!failedUrls[activeSlide.url] ? (
              <img
                src={activeSlide.url}
                alt={activeSlide.caption || `${title} — ${activeSlide.category}`}
                referrerPolicy="no-referrer"
                onError={() => markUrlFailed(activeSlide.url)}
                onClick={() => setZoomed((z) => !z)}
                className={`max-h-full max-w-full rounded-lg object-contain motion-safe:transition-transform motion-safe:duration-300 cursor-pointer ${
                  zoomed ? 'scale-150' : 'scale-100'
                }`}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-white/75 space-y-2">
                <Building2 className="w-10 h-10 text-[#E96932]" />
                <p className="text-xs">Photograph temporarily unavailable</p>
              </div>
            )}

            {filteredSlides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous photo"
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center border border-white/15"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next photo"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center border border-white/15"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Bottom Caption & Thumbnail Strip */}
          <div className="space-y-2.5">
            {activeSlide.caption && (
              <div className="text-center text-xs text-white/85">{activeSlide.caption}</div>
            )}
            {filteredSlides.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto py-1">
                {filteredSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`View photo ${idx + 1}: ${slide.category}`}
                    aria-pressed={idx === safeIndex}
                    onClick={() => setActiveIndex(idx)}
                    className={`relative h-12 w-20 rounded-md overflow-hidden border-2 shrink-0 transition-all ${
                      idx === safeIndex
                        ? 'border-[#E96932] opacity-100'
                        : 'border-transparent opacity-50 hover:opacity-90'
                    }`}
                  >
                    {!failedUrls[slide.url] ? (
                      <img
                        src={slide.url}
                        alt={slide.category}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-white/10" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
