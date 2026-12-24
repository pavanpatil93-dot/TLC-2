import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Upload, Video } from 'lucide-react';
import { ShortsFeed } from '../features/shorts/ShortsFeed';
import { ShortsVerticalReelDeck } from '../features/shorts/ShortsVerticalReelDeck';
import { Dev05OperationalDeskPanel } from '../components/Dev05OperationalDeskPanel';
import { createShortsHttpLoader } from '../features/shorts/shortsHttpLoader';
import { createShortsActionLoader } from '../features/shorts/shortsActionLoader';
import type { AssociationResult } from '../features/shorts/shortsActionController.mjs';
import { apiRequest } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { UserRole } from '../types/tlc';

const loadPage = createShortsHttpLoader();
const loadAction = createShortsActionLoader();
const validId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id);
const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';

interface AdminShortItem {
  id: string;
  provider: string;
  contentId: string;
  version: number;
  updatedAt: string;
  record: {
    id: string;
    canonicalUrl: string;
    reviewStatus: string;
    publicationStatus: string;
    submitterId: string;
    reviewerId?: string | null;
    associations?: Array<{ type: string; id: string }>;
  };
}

const RIGHTS_BASES = [
  'TLC Field Team Verified',
  'Owner Authorized',
  'Developer Official Asset',
  'Broker Submitted (Restricted)',
] as const;

const VIDEO_CATEGORIES = [
  { value: 'property-tour', label: 'Property Tour' },
  { value: 'project-tour', label: 'Project Tour' },
  { value: 'coworking-tour', label: 'Coworking & Flex' },
  { value: 'broker-showcase', label: 'Broker Showcase' },
  { value: 'developer-launch', label: 'Developer Launch' },
  { value: 'market-update', label: 'Market Update' },
  { value: 'investment-opportunity', label: 'Investment Opportunity' },
] as const;

export const ShortsScreen: React.FC = () => {
  const {
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    properties,
    projects,
    openPropertyPage,
    openProjectPage,
    setRoute,
  } = useTlcStore();

  const [available, setAvailable] = useState<boolean | null>(null);
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [feedKey, setFeedKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Submission state
  const [showSubmit, setShowSubmit] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [assocType, setAssocType] = useState<'property' | 'project'>('project');
  const [assocId, setAssocId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Admin moderation state
  const [adminItems, setAdminItems] = useState<AdminShortItem[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [rightsBasis, setRightsBasis] = useState<(typeof RIGHTS_BASES)[number]>('TLC Field Team Verified');
  const [modCategory, setModCategory] = useState<string>('property-tour');
  const [busyVideoId, setBusyVideoId] = useState<string | null>(null);

  const canSubmit =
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

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const signal =
      typeof AbortSignal.any === 'function'
        ? AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
        : controller.signal;
    void fetch('/api/public/shorts/status', {
      signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    })
      .then(async (r) =>
        r.ok &&
        !r.redirected &&
        /^application\/json(?:;|$)/i.test(r.headers.get('content-type') ?? '')
          ? (await r.json()).available === true
          : false
      )
      .then((value) => {
        if (current) setAvailable(value);
      })
      .catch(() => {
        if (current) setAvailable(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [statusAttempt]);

  const loadAdminQueue = useCallback(async () => {
    if (!isStaffModerator || available !== true) return;
    setAdminLoading(true);
    try {
      const res = await apiRequest<{ items?: AdminShortItem[] }>('/api/admin/shorts?limit=100');
      if (res.ok && Array.isArray(res.data?.items)) {
        setAdminItems(res.data.items);
      }
    } catch {
      // Non-blocking
    } finally {
      setAdminLoading(false);
    }
  }, [isStaffModerator, available]);

  useEffect(() => {
    if (isStaffModerator && available === true) {
      void loadAdminQueue();
    }
  }, [isStaffModerator, available, loadAdminQueue]);

  const navigateAssociation = (result: AssociationResult) => {
    if (result.kind !== 'canonical-path') {
      setNotice('This associated listing or partner is not available in the public directory.');
      return;
    }
    const slug = result.path.split('/').pop() || '';
    if (!validId(slug)) return;
    if (result.type === 'property') {
      const found = properties.find(
        (p) => p.propertyCode.trim().toLowerCase() === slug.toLowerCase() || p.id === slug
      );
      openPropertyPage(found ?? slug);
    } else if (result.type === 'project') {
      const found = projects.find(
        (p) => p.id === slug || p.id.toLowerCase() === slug.toLowerCase()
      );
      openProjectPage(found ?? slug);
    }
  };

  const handleSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || submitting || !videoUrl.trim() || !assocId.trim()) return;
    setSubmitting(true);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiRequest<{ record?: { id: string } }>('/api/shorts/submissions', {
        method: 'POST',
        body: JSON.stringify({
          url: videoUrl.trim(),
          associations: [{ type: assocType, id: assocId.trim() }],
        }),
      });
      if (res.ok && res.data?.record?.id) {
        setNotice(`Short submitted (${res.data.record.id}) for TLC Admin rights & publication review.`);
        setVideoUrl('');
        setAssocId('');
        setShowSubmit(false);
        if (isStaffModerator) void loadAdminQueue();
      } else {
        setErrorMsg(res.message || 'Submission rejected. Check URL format and commercial association.');
      }
    } catch {
      setErrorMsg('Network error submitting Short.');
    } finally {
      setSubmitting(false);
    }
  };

  const runModeration = async (
    item: AdminShortItem,
    action: 'approve' | 'reject' | 'publish' | 'withdraw'
  ) => {
    if (!isStaffModerator || busyVideoId) return;
    setBusyVideoId(item.id);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiRequest<{ ok?: boolean }>('/api/admin/shorts/moderate', {
        method: 'POST',
        body: JSON.stringify({
          id: item.id,
          expectedVersion: item.version,
          action,
          ...(action === 'approve'
            ? { rightsBasis, commercialCategory: modCategory, embedAllowed: true }
            : {}),
        }),
      });
      if (res.ok) {
        setNotice(`Confirmed ${action} on ${item.id}.`);
        await loadAdminQueue();
        setFeedKey((k) => k + 1);
      } else {
        setErrorMsg(res.message || `Moderation (${action}) not confirmed.`);
      }
    } catch {
      setErrorMsg(`Network error moderating ${item.id}.`);
    } finally {
      setBusyVideoId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs font-semibold ${FOCUS_RING}`}
            onClick={() => setRoute('explore')}
          >
            Explore Commercial Properties
          </button>
          <a
            className={`min-h-11 inline-flex items-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs font-semibold ${FOCUS_RING}`}
            href={
              'https://wa.me/919766880099?text=' +
              encodeURIComponent('Hi TLC, I would like help finding a commercial property in Pune.')
            }
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp TLC Desk
          </a>
        </div>
        {canSubmit && available === true && (
          <button
            type="button"
            aria-expanded={showSubmit}
            onClick={() => setShowSubmit((v) => !v)}
            className={`min-h-11 inline-flex items-center gap-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3.5 text-xs font-semibold text-[#121619] ${FOCUS_RING}`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Submit Commercial Short / Reel</span>
          </button>
        )}
      </div>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-[#13291E] p-3 text-xs text-[#166534] dark:text-[#86EFAC]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-xs text-[#92400E] dark:text-[#FCD34D]">
          {errorMsg}
        </div>
      )}

      {showSubmit && canSubmit && available === true && (
        <form
          onSubmit={handleSubmission}
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <Video className="w-4 h-4 text-[#E96932]" />
            <span>Submit Commercial Short or Reel for TLC Review</span>
          </div>
          <p className="text-[#646D72] dark:text-[#9AA3A8]">
            Supports canonical YouTube Shorts, Instagram Reels, and Facebook Reels linked to an eligible Pune commercial property or project. All submissions require independent TLC Admin rights verification before public publication.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block sm:col-span-3 font-medium">
              Video HTTPS Link (YouTube Short / Instagram Reel / Facebook Reel)
              <input
                required
                type="url"
                placeholder="https://www.youtube.com/shorts/..."
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm ${FOCUS_RING}`}
              />
            </label>
            <label className="block font-medium">
              Association Type
              <select
                value={assocType}
                onChange={(e) => setAssocType(e.target.value as 'property' | 'project')}
                className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-sm ${FOCUS_RING}`}
              >
                <option value="project">Commercial Project</option>
                <option value="property">Commercial Property</option>
              </select>
            </label>
            <label className="block sm:col-span-2 font-medium">
              {assocType === 'project' ? 'Project ID (e.g. prj-cp-0197)' : 'Property Code or ID (e.g. CRI-0043)'}
              <input
                required
                type="text"
                list={assocType === 'project' ? 'tlc-shorts-projects' : 'tlc-shorts-properties'}
                value={assocId}
                onChange={(e) => setAssocId(e.target.value)}
                placeholder={assocType === 'project' ? 'prj-cp-0197' : 'CRI-0043'}
                className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm ${FOCUS_RING}`}
              />
              <datalist id="tlc-shorts-projects">
                {projects
                  .filter((p) => p.division === 'Commercial')
                  .slice(0, 100)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.officialName} ({p.locality})
                    </option>
                  ))}
              </datalist>
              <datalist id="tlc-shorts-properties">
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
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSubmit(false)}
              className={`min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-medium ${FOCUS_RING}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !videoUrl.trim() || !assocId.trim()}
              className={`min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 font-semibold text-[#121619] disabled:opacity-50 ${FOCUS_RING}`}
            >
              {submitting ? 'Submitting…' : 'Submit for Review'}
            </button>
          </div>
        </form>
      )}

      <Dev05OperationalDeskPanel moduleScope="shorts" refreshToken={feedKey} />

      {available === true && (
        <ShortsVerticalReelDeck onOperationalChange={() => setFeedKey((k) => k + 1)} />
      )}

      {available === true ? (
        <ShortsFeed
          key={feedKey}
          loadPage={loadPage}
          loadAction={loadAction}
          onNavigate={navigateAssociation}
        />
      ) : (
        <section
          className="rounded-2xl border border-[#E6E3DD] bg-white p-5 sm:p-6 dark:border-[#272E34] dark:bg-[#171C20] space-y-3"
          aria-labelledby="shorts-heading"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">
            <Video className="w-3.5 h-3.5" />
            <span>Rights-Verified Commercial Video Feed</span>
          </div>
          <h1 id="shorts-heading" className="text-xl sm:text-2xl font-bold text-[#202629] dark:text-[#F5F5F2]">
            TLC Shorts
          </h1>
          <p role="status" className="text-sm text-[#525A5F] dark:text-[#A5AEB4]">
            {available === null
              ? 'Checking video availability…'
              : 'Video publication is not available yet. Explore verified commercial properties instead.'}
          </p>
          {available === false && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className={`min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932] ${FOCUS_RING}`}
                onClick={() => {
                  setAvailable(null);
                  setStatusAttempt((value) => value + 1);
                }}
              >
                Retry video availability
              </button>
              <button
                type="button"
                className={`min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-sm font-semibold text-[#121619] ${FOCUS_RING}`}
                onClick={() => setRoute('projects')}
              >
                Browse Commercial Projects
              </button>
            </div>
          )}
        </section>
      )}

      {isStaffModerator && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#E96932]" />
              <h2 className="text-sm font-bold">TLC Shorts Moderation &amp; Rights Verification</h2>
            </div>
            {available === true && (
              <button
                type="button"
                disabled={adminLoading}
                onClick={() => void loadAdminQueue()}
                className={`min-h-11 inline-flex items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-medium ${FOCUS_RING}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${adminLoading ? 'animate-spin' : ''}`} />
                <span>Refresh Queue</span>
              </button>
            )}
          </div>
          <p className="text-[#646D72] dark:text-[#9AA3A8]">
            Approve, reject, publish, or withdraw videos against verified rights &amp; commercial eligibility evidence. Self-approval is blocked at the PostgreSQL transaction boundary.
          </p>

          {available !== true ? (
            <p role="status" className="text-xs text-[#92400E] dark:text-[#FCD34D]">
              Moderation queue will activate once the Shorts PostgreSQL migration (20261219100000_tlc_shorts_persistence.sql) is applied.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <label className="block font-medium">
                  Approval Usage Rights Basis
                  <select
                    value={rightsBasis}
                    onChange={(e) => setRightsBasis(e.target.value as typeof rightsBasis)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs ${FOCUS_RING}`}
                  >
                    {RIGHTS_BASES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block font-medium">
                  Commercial Category
                  <select
                    value={modCategory}
                    onChange={(e) => setModCategory(e.target.value)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs ${FOCUS_RING}`}
                  >
                    {VIDEO_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {adminItems.length === 0 ? (
                <p className="py-3 text-[#646D72] dark:text-[#9AA3A8]">
                  {adminLoading ? 'Loading submitted Shorts…' : 'No submitted Shorts in PostgreSQL yet.'}
                </p>
              ) : (
                <div className="space-y-2 pt-1">
                  {adminItems.map((item) => {
                    const rev = item.record.reviewStatus;
                    const pub = item.record.publicationStatus;
                    const isSelf = item.record.submitterId === activeAccount.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num">{item.id}</span>
                            <span className="px-1.5 py-0.5 rounded bg-[#ECE9E3] dark:bg-[#252C32] text-[10px]">
                              v{item.version} · {item.provider}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D] text-[10px]">
                              {rev} / {pub}
                            </span>
                          </div>
                          <a
                            href={item.record.canonicalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate underline text-[#646D72] dark:text-[#9AA3A8]"
                          >
                            {item.record.canonicalUrl}
                          </a>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {rev === 'Pending Review' && pub === 'Unpublished' && (
                            <>
                              <button
                                type="button"
                                disabled={busyVideoId === item.id || isSelf}
                                title={isSelf ? 'Second admin required (no self-approval)' : 'Approve rights & eligibility'}
                                onClick={() => void runModeration(item, 'approve')}
                                className={`min-h-11 rounded-lg bg-[#E96932] px-3 font-semibold text-[#121619] disabled:opacity-50 ${FOCUS_RING}`}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyVideoId === item.id || isSelf}
                                onClick={() => void runModeration(item, 'reject')}
                                className={`min-h-11 rounded-lg border border-red-400 px-3 font-semibold text-red-700 dark:text-red-300 disabled:opacity-50 ${FOCUS_RING}`}
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {rev === 'Approved' && pub === 'Unpublished' && (
                            <button
                              type="button"
                              disabled={busyVideoId === item.id || isSelf}
                              onClick={() => void runModeration(item, 'publish')}
                              className={`min-h-11 rounded-lg bg-[#16A34A] px-3 font-semibold text-white disabled:opacity-50 ${FOCUS_RING}`}
                            >
                              Publish Live
                            </button>
                          )}
                          {pub === 'Published' && (
                            <button
                              type="button"
                              disabled={busyVideoId === item.id}
                              onClick={() => void runModeration(item, 'withdraw')}
                              className={`min-h-11 rounded-lg border border-amber-500 px-3 font-semibold text-[#92400E] dark:text-[#FCD34D] disabled:opacity-50 ${FOCUS_RING}`}
                            >
                              Withdraw
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
};
