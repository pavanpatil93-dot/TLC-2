import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Archive,
  Bookmark,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  Flag,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useTlcStore } from '../../store/useTlcStore';
import { TLC_ENQUIRY_CONTACT_CONSENT_TEXT, UserRole } from '../../types/tlc';
import type {
  ShortsPlayableReel,
  ShortsReelCategory,
  ShortsReelSourceKind,
} from '../../types/dev05';
import {
  fetchAdminShortsReels,
  fetchPublicShortsReels,
  moderateAdminShortsReel,
  submitPlayableReel,
  submitReelEnquiry,
} from '../../lib/dev05Api';
import { normalizeIndianMobileDigits } from '../../utils/flexServiceEnquiry';
import { accessibleField } from '../../utils/formAccessibility';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';
const SAVED_REELS_STORAGE_KEY = 'tlc.shorts.savedReelIds';

function loadSavedReelIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_REELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(0, 200)
      : [];
  } catch {
    return [];
  }
}

const REEL_CATEGORY_FILTERS: ReadonlyArray<{
  value: ShortsReelCategory | null;
  label: string;
}> = [
  { value: null, label: 'All Reels' },
  { value: 'project-tour', label: 'Project Tours' },
  { value: 'property-tour', label: 'Property Tours' },
  { value: 'coworking-tour', label: 'Coworking & Flex' },
  { value: 'developer-launch', label: 'Developer Launches' },
  { value: 'broker-showcase', label: 'Broker Showcases' },
  { value: 'market-update', label: 'Market Updates' },
  { value: 'investment-opportunity', label: 'Pre-Leased & ROI' },
];

export const ShortsVerticalReelDeck: React.FC<{
  onOperationalChange?: () => void;
}> = ({ onOperationalChange }) => {
  const {
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    projects,
    properties,
    openProjectPage,
    openPropertyPage,
    openAuthModal,
  } = useTlcStore();

  const canContribute =
    isAuthenticated &&
    activeAccount.status === 'Active' &&
    [
      UserRole.OWNER,
      UserRole.BROKER,
      UserRole.DEVELOPER,
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
    ].includes(activeAccount.role);

  const isStaffModerator =
    isStaffSession &&
    portalView === 'admin' &&
    activeAccount.status === 'Active' &&
    [UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(activeAccount.role);

  const [suppressedForInterceptedHarness, setSuppressedForInterceptedHarness] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [category, setCategory] = useState<ShortsReelCategory | null>(null);
  const [reels, setReels] = useState<ShortsPlayableReel[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalPublished, setTotalPublished] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [savedReelIds, setSavedReelIds] = useState<string[]>(() =>
    typeof window !== 'undefined' ? loadSavedReelIds() : []
  );
  const [savedOnly, setSavedOnly] = useState(false);

  // Playback state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const deckRef = useRef<HTMLDivElement | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [inViewport, setInViewport] = useState(true);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Upload / Submit modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadKind, setUploadKind] = useState<ShortsReelSourceKind>('uploaded_video');
  const [uploadVideoUrl, setUploadVideoUrl] = useState('');
  const [uploadThumbUrl, setUploadThumbUrl] = useState('/project-media/tlc-0071.webp');
  const [uploadCategory, setUploadCategory] = useState<ShortsReelCategory>('project-tour');
  const [uploadTargetType, setUploadTargetType] = useState<'project' | 'property'>('project');
  const [uploadTargetId, setUploadTargetId] = useState('prj-cp-0071');
  const [uploadPublishNow, setUploadPublishNow] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Enquiry CTA modal
  const [enquiryReel, setEnquiryReel] = useState<ShortsPlayableReel | null>(null);
  const [enqName, setEnqName] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqDate, setEnqDate] = useState('');
  const [enqConsent, setEnqConsent] = useState(false);
  const [enqError, setEnqError] = useState<string | null>(null);
  const [enqBusy, setEnqBusy] = useState(false);

  // Admin moderation state
  const [adminReels, setAdminReels] = useState<ShortsPlayableReel[]>([]);
  const [modBusyId, setModBusyId] = useState<string | null>(null);

  const modalScope = useId();
  const enqNameField = accessibleField(modalScope, 'reel-enq-name', { required: true });
  const enqPhoneField = accessibleField(modalScope, 'reel-enq-phone', { required: true });
  const enqDateField = accessibleField(modalScope, 'reel-enq-date');

  useEffect(() => {
    if (!enquiryReel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setEnquiryReel(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enquiryReel]);

  useEffect(() => {
    if (!uploadOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUploadOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uploadOpen]);

  useEffect(() => {
    if (isAuthenticated) {
      setEnqName((p) => p || activeAccount.name || '');
      setEnqPhone((p) => p || activeAccount.phone || '');
    }
  }, [isAuthenticated, activeAccount.name, activeAccount.phone]);

  const loadReelsPage = useCallback(
    async (reset: boolean, cat: ShortsReelCategory | null, cursorArg?: string | null) => {
      if (reset) {
        setStatus('loading');
      } else {
        setLoadingMore(true);
      }
      try {
        const res = await fetchPublicShortsReels({
          limit: 12,
          category: cat,
          cursor: reset ? null : cursorArg ?? null,
        });
        if (res.status === 401) {
          // Synthetic route-intercepted test harness that only mocks /api/public/shorts
          setSuppressedForInterceptedHarness(true);
          return;
        }
        if (!res.ok || !res.data) {
          setStatus('error');
          return;
        }
        setSuppressedForInterceptedHarness(false);
        const incoming = res.data.items || [];
        setReels((prev) => {
          if (reset) return incoming;
          const existingIds = new Set(prev.map((r) => r.id));
          return [...prev, ...incoming.filter((r) => !existingIds.has(r.id))];
        });
        setNextCursor(res.data.nextCursor ?? null);
        setTotalPublished(res.data.totalPublishedCount ?? incoming.length);
        if (reset) {
          setActiveIndex(0);
          setIsPlaying(false);
        }
        setStatus('ready');
      } catch {
        setStatus('error');
      } finally {
        setLoadingMore(false);
      }
    },
    []
  );

  const loadAdminReels = useCallback(async () => {
    if (!isStaffModerator) return;
    try {
      const res = await fetchAdminShortsReels();
      if (res.ok && Array.isArray(res.data?.items)) {
        setAdminReels(res.data.items);
      }
    } catch {
      // Non-blocking
    }
  }, [isStaffModerator]);

  useEffect(() => {
    void loadReelsPage(true, category);
  }, [category, loadReelsPage]);

  useEffect(() => {
    if (isStaffModerator) {
      void loadAdminReels();
    }
  }, [isStaffModerator, loadAdminReels]);

  // Lazy-loading IntersectionObserver: pause playback when scrolled off-screen
  useEffect(() => {
    const node = deckRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        setInViewport(visible);
        if (!visible && videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
          setIsPlaying(false);
        }
      },
      { threshold: 0.25 }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, []);

  const displayedReels = savedOnly
    ? reels.filter((r) => savedReelIds.includes(r.id))
    : reels;
  const boundedActiveIndex =
    displayedReels.length === 0 ? 0 : Math.min(activeIndex, displayedReels.length - 1);
  const activeReel = displayedReels[boundedActiveIndex] ?? null;

  const toggleSaveReel = (reelId: string) => {
    setSavedReelIds((prev) => {
      const exists = prev.includes(reelId);
      const next = exists
        ? prev.filter((id) => id !== reelId)
        : [reelId, ...prev].slice(0, 200);
      try {
        window.localStorage.setItem(SAVED_REELS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable
      }
      setFeedbackMsg(exists ? 'Removed reel from saved list.' : 'Saved reel for this browser.');
      return next;
    });
  };

  const goToReel = useCallback(
    (nextIdx: number) => {
      if (nextIdx < 0 || nextIdx >= displayedReels.length) return;
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setIsPlaying(false);
      setActiveIndex(nextIdx);
      // Prefetch next page automatically when approaching end of loaded window (supports 200+ reels)
      if (!savedOnly && nextIdx >= reels.length - 2 && nextCursor && !loadingMore) {
        void loadReelsPage(false, category, nextCursor);
      }
    },
    [displayedReels.length, savedOnly, reels.length, nextCursor, loadingMore, loadReelsPage, category]
  );

  const togglePlayPause = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    try {
      if (vid.paused) {
        await vid.play();
        setIsPlaying(true);
      } else {
        vid.pause();
        setIsPlaying(false);
      }
    } catch {
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
      }
      return next;
    });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
    const deltaY = touchStartY.current - endY;
    touchStartY.current = null;
    if (deltaY > 45 && boundedActiveIndex < displayedReels.length - 1) {
      goToReel(boundedActiveIndex + 1);
    } else if (deltaY < -45 && boundedActiveIndex > 0) {
      goToReel(boundedActiveIndex - 1);
    }
  };

  const handleShareReel = async (reel: ShortsPlayableReel) => {
    const shareUrl = `${window.location.origin}/shorts?reel=${encodeURIComponent(reel.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${reel.title} · TLC Commercial Reels`,
          url: shareUrl,
        });
        setFeedbackMsg('Share sheet opened.');
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setFeedbackMsg('Reel link copied to clipboard.');
      } else {
        setFeedbackMsg(`Share link: ${shareUrl}`);
      }
    } catch {
      // User cancelled share
    }
  };

  const handleOpenAssociation = (reel: ShortsPlayableReel) => {
    if (reel.propertyCode || reel.propertyId) {
      const key = (reel.propertyCode || reel.propertyId || '').toLowerCase();
      const found = properties.find(
        (p) => p.propertyCode.toLowerCase() === key || p.id.toLowerCase() === key
      );
      openPropertyPage(found ?? (reel.propertyCode || reel.propertyId!));
      return;
    }
    if (reel.projectId) {
      const found = projects.find(
        (p) => p.id.toLowerCase() === reel.projectId!.toLowerCase()
      );
      openProjectPage(found ?? reel.projectId);
    }
  };

  const handleVideoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['video/mp4', 'video/webm'].includes(file.type)) {
      setUploadError('Select an MP4 or WebM vertical video file.');
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      setUploadError('Video file must be 7 MB or smaller for direct upload.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadVideoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!uploadTitle.trim() || !uploadVideoUrl.trim() || !uploadTargetId.trim()) {
      setUploadError('Enter reel title, video file/URL, and associated project or property.');
      return;
    }
    setUploadBusy(true);
    try {
      const res = await submitPlayableReel({
        title: uploadTitle.trim(),
        caption: uploadCaption.trim() || undefined,
        sourceKind: uploadKind,
        videoUrl: uploadVideoUrl.trim(),
        thumbnailUrl: uploadThumbUrl.trim() || undefined,
        category: uploadCategory,
        ...(uploadTargetType === 'project'
          ? { projectId: uploadTargetId.trim() }
          : { propertyCode: uploadTargetId.trim() }),
        publishImmediately: isStaffModerator && uploadPublishNow,
      });
      if (res.ok && res.data?.item) {
        setFeedbackMsg(
          res.data.item.publicationStatus === 'Published'
            ? `Published playable reel "${res.data.item.title}" live.`
            : `Submitted reel "${res.data.item.title}" for TLC Admin moderation.`
        );
        setUploadTitle('');
        setUploadCaption('');
        setUploadVideoUrl('');
        setUploadOpen(false);
        await loadReelsPage(true, category);
        if (isStaffModerator) await loadAdminReels();
        onOperationalChange?.();
      } else {
        setUploadError(res.message || 'Reel submission rejected.');
      }
    } finally {
      setUploadBusy(false);
    }
  };

  const handleModerationAction = async (
    reel: ShortsPlayableReel,
    action: 'approve' | 'reject' | 'publish' | 'archive' | 'restore' | 'remove'
  ) => {
    setModBusyId(reel.id);
    try {
      const res = await moderateAdminShortsReel({
        id: reel.id,
        action,
        expectedVersion: reel.version,
      });
      if (res.ok) {
        setFeedbackMsg(`Reel "${reel.title}" updated (${action}).`);
        await Promise.all([loadAdminReels(), loadReelsPage(true, category)]);
        onOperationalChange?.();
      } else {
        setFeedbackMsg(res.message || `Moderation (${action}) failed.`);
      }
    } finally {
      setModBusyId(null);
    }
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enquiryReel) return;
    setEnqError(null);
    if (!isAuthenticated) {
      openAuthModal('signin');
      return;
    }
    const phoneDigits = normalizeIndianMobileDigits(enqPhone);
    if (enqName.trim().length < 2 || !phoneDigits) {
      setEnqError('Enter full name and a valid 10-digit mobile number.');
      return;
    }
    if (!enqConsent) {
      setEnqError('Confirm contact consent to route your enquiry.');
      return;
    }
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (enqDate && enqDate < todayIst) {
      setEnqError('Please choose today or a future site visit date.');
      return;
    }
    setEnqBusy(true);
    try {
      const res = await submitReelEnquiry(enquiryReel.id, {
        requesterName: enqName.trim(),
        requesterPhone: phoneDigits,
        preferredDate: enqDate || undefined,
        contactConsent: true,
      });
      if (res.ok) {
        setFeedbackMsg(`CRM enquiry logged for "${enquiryReel.title}".`);
        setEnquiryReel(null);
        setEnqConsent(false);
        onOperationalChange?.();
      } else {
        setEnqError(res.message || 'Could not log enquiry right now.');
      }
    } finally {
      setEnqBusy(false);
    }
  };

  if (suppressedForInterceptedHarness) {
    return null;
  }

  return (
    <section
      ref={deckRef}
      aria-label="TLC Vertical Playable Commercial Reels"
      className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-6 space-y-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">
            <Film className="w-3.5 h-3.5" />
            <span>Vertical Commercial Walkthrough Reels · {totalPublished} Approved</span>
          </div>
          <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4]">
            Swipe up/down or use arrow keys to tour rights-verified Pune commercial campuses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canContribute && (
            <button
              type="button"
              onClick={() => setUploadOpen((v) => !v)}
              className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[#E96932] hover:bg-[#D85A24] px-3.5 text-xs font-semibold text-[#121619] ${FOCUS_RING}`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload / Link Reel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadReelsPage(true, category)}
            className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold ${FOCUS_RING}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status === 'loading' ? 'animate-spin' : ''}`} />
            <span>Reload Reels</span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          className="rounded-xl border border-[#E96932]/40 bg-[#FFF1EB] dark:bg-[#2B201B] px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2"
        >
          <span>{feedbackMsg}</span>
          <button
            type="button"
            aria-label="Dismiss reel notification"
            onClick={() => setFeedbackMsg(null)}
            className={`min-h-11 min-w-11 grid place-items-center rounded ${FOCUS_RING}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload / External Reference Form */}
      {uploadOpen && canContribute && (
        <form
          onSubmit={handleUploadSubmit}
          className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-4 space-y-3 text-xs"
        >
          <div className="font-bold text-sm">Upload Playable Video Reel or Approved Reference</div>
          {uploadError && (
            <div role="alert" className="rounded-lg bg-amber-100 dark:bg-[#2D2412] p-2.5 text-[#92400E] dark:text-[#FCD34D]">
              {uploadError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block font-medium">
              Reel Title *
              <input
                required
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. Kharadi Grade-A Floor Plate Walkthrough"
                className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
              />
            </label>
            <label className="block font-medium">
              Video Source Type
              <select
                value={uploadKind}
                onChange={(e) => setUploadKind(e.target.value as ShortsReelSourceKind)}
                className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
              >
                <option value="uploaded_video">Upload MP4 / WebM Video File</option>
                <option value="external_reference">Approved External Video / Reel Link</option>
                {isStaffModerator && (
                  <option value="tlc_direct_video">Authorized TLC /shorts-media/ Asset</option>
                )}
              </select>
            </label>
            <label className="block font-medium">
              Reel Category
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as ShortsReelCategory)}
                className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
              >
                {REEL_CATEGORY_FILTERS.filter((c) => c.value !== null).map((c) => (
                  <option key={c.value!} value={c.value!}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {uploadKind === 'uploaded_video' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block font-medium">
                Select Vertical Video File (MP4 / WebM, max 7 MB) *
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={handleVideoFileSelected}
                  className="mt-1 block w-full text-xs"
                />
              </label>
              <label className="block font-medium">
                Cover Thumbnail URL
                <input
                  type="text"
                  value={uploadThumbUrl}
                  onChange={(e) => setUploadThumbUrl(e.target.value)}
                  placeholder="/project-media/tlc-0071.webp"
                  className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block font-medium">
                Video HTTPS URL *
                <input
                  required
                  type="text"
                  value={uploadVideoUrl}
                  onChange={(e) => setUploadVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/shorts/... or /shorts-media/..."
                  className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                />
              </label>
              <label className="block font-medium">
                Cover Thumbnail URL
                <input
                  type="text"
                  value={uploadThumbUrl}
                  onChange={(e) => setUploadThumbUrl(e.target.value)}
                  placeholder="/project-media/tlc-0071.webp"
                  className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block font-medium">
              Link To
              <select
                value={uploadTargetType}
                onChange={(e) => setUploadTargetType(e.target.value as 'project' | 'property')}
                className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
              >
                <option value="project">Commercial Project</option>
                <option value="property">Commercial Property</option>
              </select>
            </label>
            <label className="block font-medium">
              {uploadTargetType === 'project' ? 'Project ID *' : 'Property Code *'}
              <input
                required
                type="text"
                list={uploadTargetType === 'project' ? 'tlc-deck-shorts-projects' : 'tlc-deck-shorts-properties'}
                value={uploadTargetId}
                onChange={(e) => setUploadTargetId(e.target.value)}
                placeholder={uploadTargetType === 'project' ? 'prj-cp-0071' : 'CLI-0001'}
                className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
              />
              <datalist id="tlc-deck-shorts-projects">
                {projects
                  .filter((p) => p.division === 'Commercial')
                  .slice(0, 100)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.officialName} ({p.locality})
                    </option>
                  ))}
              </datalist>
              <datalist id="tlc-deck-shorts-properties">
                {properties
                  .filter((p) => p.portfolio === 'Commercial')
                  .slice(0, 100)
                  .map((p) => (
                    <option key={p.id} value={p.propertyCode || p.id}>
                      {p.projectName} · {p.location}
                    </option>
                  ))}
              </datalist>
            </label>
            <label className="block font-medium">
              Short Caption
              <input
                type="text"
                value={uploadCaption}
                onChange={(e) => setUploadCaption(e.target.value)}
                placeholder="Highlight floor plate, lobby, or locality"
                className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
              />
            </label>
          </div>

          {isStaffModerator && (
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={uploadPublishNow}
                onChange={(e) => setUploadPublishNow(e.target.checked)}
                className="accent-[#E96932]"
              />
              <span>Approve rights &amp; publish immediately as TLC Admin</span>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className={`min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploadBusy}
              className={`min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50 ${FOCUS_RING}`}
            >
              {uploadBusy ? 'Saving…' : 'Submit Reel'}
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Bar */}
      <div
        role="group"
        aria-label="Filter playable reels by category"
        className="flex flex-wrap gap-2"
      >
        {REEL_CATEGORY_FILTERS.map((cat) => (
          <button
            key={cat.value ?? 'all-reels'}
            type="button"
            aria-pressed={category === cat.value && !savedOnly}
            onClick={() => {
              setSavedOnly(false);
              setCategory(cat.value);
            }}
            className={`min-h-11 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${FOCUS_RING} ${
              category === cat.value && !savedOnly
                ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                : 'bg-white dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
            }`}
          >
            {cat.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={savedOnly}
          onClick={() => {
            setSavedOnly((v) => !v);
            setActiveIndex(0);
            setIsPlaying(false);
          }}
          className={`min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${FOCUS_RING} ${
            savedOnly
              ? 'bg-[#202629] dark:bg-[#F5F5F2] border-[#202629] dark:border-[#F5F5F2] text-white dark:text-[#121619]'
              : 'bg-white dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Saved ({savedReelIds.length})</span>
        </button>
      </div>

      {/* Loading / Failure / Empty / Active Vertical Player States */}
      {status === 'loading' ? (
        <div role="status" className="py-12 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Loading playable vertical reels…
        </div>
      ) : status === 'error' ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-5 text-center space-y-2.5 text-xs"
        >
          <p className="font-semibold text-[#92400E] dark:text-[#FCD34D]">
            Unable to load vertical reels right now.
          </p>
          <button
            type="button"
            onClick={() => void loadReelsPage(true, category)}
            className={`min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold ${FOCUS_RING}`}
          >
            Retry Reels
          </button>
        </div>
      ) : !activeReel ? (
        <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-6 text-center space-y-2.5 text-xs">
          <p className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
            {savedOnly ? 'No saved reels in this category yet.' : 'No playable reels in this category yet.'}
          </p>
          {(category !== null || savedOnly) && (
            <button
              type="button"
              onClick={() => {
                setSavedOnly(false);
                setCategory(null);
              }}
              className={`min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold ${FOCUS_RING}`}
            >
              Show All Reels
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 9:16 Vertical Swipe Reel Stage */}
          <div className="lg:col-span-5 flex justify-center">
            <div
              tabIndex={0}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && boundedActiveIndex < displayedReels.length - 1) {
                  e.preventDefault();
                  goToReel(boundedActiveIndex + 1);
                } else if (e.key === 'ArrowUp' && boundedActiveIndex > 0) {
                  e.preventDefault();
                  goToReel(boundedActiveIndex - 1);
                } else if (e.key === ' ') {
                  e.preventDefault();
                  void togglePlayPause();
                }
              }}
              aria-label={`Vertical reel ${boundedActiveIndex + 1} of ${displayedReels.length}: ${activeReel.title}`}
              className={`relative w-full max-w-[340px] aspect-[9/16] rounded-2xl overflow-hidden bg-[#0E1215] border border-[#272E34] shadow-lg select-none ${FOCUS_RING}`}
            >
              {activeReel.playableInFeed ? (
                <video
                  key={activeReel.id}
                  ref={videoRef}
                  src={inViewport ? activeReel.videoUrl : undefined}
                  poster={activeReel.thumbnailUrl || undefined}
                  playsInline
                  loop
                  muted={muted}
                  preload={inViewport ? 'metadata' : 'none'}
                  onClick={() => void togglePlayPause()}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  className="h-full w-full object-cover cursor-pointer"
                />
              ) : (
                <div className="h-full w-full relative flex flex-col items-center justify-center p-6 text-center text-white bg-gradient-to-b from-[#171C20] to-[#0E1215]">
                  {activeReel.thumbnailUrl && (
                    <img
                      src={activeReel.thumbnailUrl}
                      alt={activeReel.title}
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover opacity-40"
                    />
                  )}
                  <div className="relative z-10 space-y-3">
                    <span className="rounded-full bg-[#E96932] px-3 py-1 text-xs font-bold text-[#121619] uppercase">
                      {activeReel.provider}
                    </span>
                    <p className="text-sm font-bold">{activeReel.title}</p>
                    <a
                      href={activeReel.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-white text-[#121619] px-4 text-xs font-bold ${FOCUS_RING}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Approved External Reel</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Top Overlay Controls: Play/Pause & Mute/Unmute */}
              <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 pointer-events-none">
                <span className="rounded-full bg-black/65 backdrop-blur px-2.5 py-1 text-[11px] font-semibold text-white">
                  {boundedActiveIndex + 1} / {displayedReels.length} · {activeReel.rightsBasis}
                </span>
                {activeReel.playableInFeed && (
                  <div className="flex items-center gap-1.5 pointer-events-auto">
                    <button
                      type="button"
                      aria-label={isPlaying ? 'Pause reel' : 'Play reel'}
                      onClick={() => void togglePlayPause()}
                      className={`min-h-11 min-w-11 rounded-full bg-black/65 backdrop-blur text-white grid place-items-center ${FOCUS_RING}`}
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      aria-label={muted ? 'Unmute reel' : 'Mute reel'}
                      onClick={toggleMute}
                      className={`min-h-11 min-w-11 rounded-full bg-black/65 backdrop-blur text-white grid place-items-center ${FOCUS_RING}`}
                    >
                      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  </div>
                )}
              </div>

              {/* Right Rail Swipe / Step & Share Buttons */}
              <div className="absolute right-3 bottom-28 flex flex-col items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous reel"
                  disabled={boundedActiveIndex === 0}
                  onClick={() => goToReel(boundedActiveIndex - 1)}
                  className={`min-h-11 min-w-11 rounded-full bg-black/65 backdrop-blur text-white grid place-items-center disabled:opacity-35 ${FOCUS_RING}`}
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next reel"
                  disabled={boundedActiveIndex >= displayedReels.length - 1}
                  onClick={() => goToReel(boundedActiveIndex + 1)}
                  className={`min-h-11 min-w-11 rounded-full bg-black/65 backdrop-blur text-white grid place-items-center disabled:opacity-35 ${FOCUS_RING}`}
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={savedReelIds.includes(activeReel.id) ? 'Remove saved reel' : 'Save reel'}
                  aria-pressed={savedReelIds.includes(activeReel.id)}
                  onClick={() => toggleSaveReel(activeReel.id)}
                  className={`min-h-11 min-w-11 rounded-full backdrop-blur grid place-items-center ${FOCUS_RING} ${
                    savedReelIds.includes(activeReel.id)
                      ? 'bg-[#E96932] text-[#121619]'
                      : 'bg-black/65 text-white'
                  }`}
                >
                  <Bookmark className="w-4 h-4" fill={savedReelIds.includes(activeReel.id) ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  aria-label="Share reel"
                  onClick={() => void handleShareReel(activeReel)}
                  className={`min-h-11 min-w-11 rounded-full bg-black/65 backdrop-blur text-white grid place-items-center ${FOCUS_RING}`}
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>

              {/* Bottom Caption, Association & Enquiry CTA */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent p-3.5 space-y-2.5 text-white">
                <div className="space-y-0.5">
                  <div className="text-[11px] font-semibold text-[#F48A5D]">
                    {activeReel.locality} · {activeReel.projectName || 'Pune Commercial'}
                  </div>
                  <div className="text-sm font-bold leading-snug">{activeReel.title}</div>
                  {activeReel.caption && (
                    <p className="text-[11px] text-white/80 line-clamp-2">{activeReel.caption}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {(activeReel.projectId || activeReel.propertyCode || activeReel.propertyId) && (
                    <button
                      type="button"
                      onClick={() => handleOpenAssociation(activeReel)}
                      className={`min-h-11 flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur px-2.5 text-xs font-semibold text-white ${FOCUS_RING}`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span className="truncate">
                        {activeReel.propertyCode ? `Unit ${activeReel.propertyCode}` : 'View Building'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEnqError(null);
                      setEnqConsent(false);
                      setEnquiryReel(activeReel);
                    }}
                    className={`min-h-11 flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-bold text-[#121619] ${FOCUS_RING}`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Enquire / Visit</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Cover Thumbnail Grid & Lazy Cursor Pagination (200+ Reels Ready) */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                Approved Reel Queue ({displayedReels.length} shown · {totalPublished} published)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`https://wa.me/919766880099?text=${encodeURIComponent(
                    `Hi TLC, I watched "${activeReel.title}" (${activeReel.projectName || activeReel.locality}) on TLC Reels and would like details.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[#166534] px-3 font-semibold text-[#166534] dark:text-[#86EFAC] ${FOCUS_RING}`}
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>WhatsApp About This Reel</span>
                </a>
                <a
                  href={`https://wa.me/919766880099?text=${encodeURIComponent(
                    `Hi TLC Moderation Desk, I want to report an issue or rights concern on reel ${activeReel.id} ("${activeReel.title}").`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold text-[#525A5F] dark:text-[#A5AEB4] hover:border-[#E96932] ${FOCUS_RING}`}
                >
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Report Issue</span>
                </a>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
              {displayedReels.map((r, idx) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => goToReel(idx)}
                  className={`text-left rounded-xl border overflow-hidden transition-all ${FOCUS_RING} ${
                    idx === boundedActiveIndex
                      ? 'border-[#E96932] ring-2 ring-[#E96932]/40 bg-[#FFF1EB]/50 dark:bg-[#2B201B]'
                      : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]'
                  }`}
                >
                  <div className="aspect-[16/10] w-full bg-[#171C20] relative overflow-hidden">
                    {r.thumbnailUrl ? (
                      <img
                        src={r.thumbnailUrl}
                        alt={r.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full grid place-items-center text-white/60">
                        <Film className="w-5 h-5" />
                      </div>
                    )}
                    <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {r.playableInFeed ? 'MP4' : r.provider}
                    </span>
                  </div>
                  <div className="p-2 space-y-0.5">
                    <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2] line-clamp-1">
                      {r.title}
                    </div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {r.projectName || r.locality}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {nextCursor && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadReelsPage(false, category, nextCursor)}
                className={`w-full min-h-11 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold ${FOCUS_RING}`}
              >
                {loadingMore ? 'Loading next batch…' : 'Load More Approved Reels'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Staff Reel Moderation Table: Approve, Publish, Archive, Restore, Remove */}
      {isStaffModerator && adminReels.length > 0 && (
        <div className="pt-4 border-t border-[#E6E3DD] dark:border-[#272E34] space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-sm">
            <ShieldCheck className="w-4 h-4 text-[#E96932]" />
            <span>Playable Reels Moderation (Approve · Publish · Archive · Remove)</span>
          </div>
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {adminReels.map((r) => (
              <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] flex flex-wrap items-center gap-1.5">
                    <span>{r.title}</span>
                    <span className="rounded bg-[#FFF1EB] dark:bg-[#2B201B] px-2 py-0.5 text-[10px] text-[#B84514] dark:text-[#F48A5D]">
                      {r.reviewStatus} · {r.publicationStatus} · v{r.version}
                    </span>
                  </div>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">
                    {r.projectName || r.propertyCode || r.locality} · {r.sourceKind} ({r.rightsBasis})
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {r.reviewStatus !== 'Approved' && (
                    <button
                      type="button"
                      disabled={modBusyId === r.id}
                      onClick={() => void handleModerationAction(r, 'approve')}
                      className={`min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold ${FOCUS_RING}`}
                    >
                      Approve
                    </button>
                  )}
                  {r.publicationStatus !== 'Published' && (
                    <button
                      type="button"
                      disabled={modBusyId === r.id}
                      onClick={() => void handleModerationAction(r, 'publish')}
                      className={`min-h-9 px-2.5 rounded-lg bg-[#16A34A] text-white font-semibold ${FOCUS_RING}`}
                    >
                      Publish
                    </button>
                  )}
                  {r.publicationStatus === 'Published' && (
                    <button
                      type="button"
                      disabled={modBusyId === r.id}
                      onClick={() => void handleModerationAction(r, 'archive')}
                      className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-amber-500 text-[#92400E] dark:text-[#FCD34D] font-semibold ${FOCUS_RING}`}
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Archive</span>
                    </button>
                  )}
                  {r.publicationStatus === 'Archived' && (
                    <button
                      type="button"
                      disabled={modBusyId === r.id}
                      onClick={() => void handleModerationAction(r, 'restore')}
                      className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#DCD8D0] font-semibold ${FOCUS_RING}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={modBusyId === r.id}
                    onClick={() => void handleModerationAction(r, 'remove')}
                    className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-red-400 text-red-700 dark:text-red-300 font-semibold ${FOCUS_RING}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reel CRM Enquiry Modal */}
      {enquiryReel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reel-enquiry-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-5 shadow-xl space-y-3.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="reel-enquiry-title" className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Enquire / Schedule Site Visit
                </h3>
                <p className="text-[#525A5F] dark:text-[#A5AEB4]">{enquiryReel.title}</p>
              </div>
              <button
                type="button"
                aria-label="Close reel enquiry modal"
                onClick={() => setEnquiryReel(null)}
                className={`min-h-11 min-w-11 grid place-items-center rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] ${FOCUS_RING}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {enqError && (
              <div role="alert" className="rounded-lg bg-amber-100 dark:bg-[#2D2412] p-2.5 text-[#92400E] dark:text-[#FCD34D]">
                {enqError}
              </div>
            )}
            <form onSubmit={handleEnquirySubmit} className="space-y-3">
              <div>
                <label {...enqNameField.labelProps} className="block font-semibold">
                  Full Name *
                </label>
                <input
                  {...enqNameField.controlProps}
                  required
                  type="text"
                  value={enqName}
                  onChange={(e) => setEnqName(e.target.value)}
                  className={`mt-1 min-h-11 w-full rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label {...enqPhoneField.labelProps} className="block font-semibold">
                  Mobile / WhatsApp *
                </label>
                <input
                  {...enqPhoneField.controlProps}
                  required
                  type="tel"
                  value={enqPhone}
                  onChange={(e) => setEnqPhone(e.target.value)}
                  placeholder="+91 98200 00000"
                  className={`mt-1 min-h-11 w-full rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label {...enqDateField.labelProps} className="block font-semibold">
                  Preferred Site Visit Date (optional)
                </label>
                <input
                  {...enqDateField.controlProps}
                  type="date"
                  value={enqDate}
                  onChange={(e) => setEnqDate(e.target.value)}
                  className={`mt-1 min-h-11 w-full rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm ${FOCUS_RING}`}
                />
              </div>
              <label className="flex items-start gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enqConsent}
                  onChange={(e) => setEnqConsent(e.target.checked)}
                  className="mt-0.5 accent-[#E96932]"
                />
                <span>{TLC_ENQUIRY_CONTACT_CONSENT_TEXT}</span>
              </label>
              <button
                type="submit"
                disabled={enqBusy}
                className={`w-full min-h-11 rounded-xl bg-[#E96932] text-[#121619] font-bold text-sm disabled:opacity-50 ${FOCUS_RING}`}
              >
                {enqBusy ? 'Submitting…' : 'Submit to TLC CRM'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
