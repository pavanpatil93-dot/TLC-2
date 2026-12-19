import { useEffect, useState } from 'react';
import { ShortsFeed } from '../features/shorts/ShortsFeed';
import { createShortsHttpLoader } from '../features/shorts/shortsHttpLoader';
import { createShortsActionLoader } from '../features/shorts/shortsActionLoader';
import type { AssociationResult } from '../features/shorts/shortsActionController.mjs';
import { useTlcStore } from '../store/useTlcStore';

// Stable transports avoid restarting the feed/player on ordinary store renders.
const loadPage = createShortsHttpLoader();
const loadAction = createShortsActionLoader();

export function ShortsScreen() {
  const { openPropertyPage, openProjectPage, setRoute } = useTlcStore();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    void fetch('/api/public/shorts/status', {
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
      headers: { Accept: 'application/json' },
    }).then(async response => {
      if (!response.ok || response.redirected || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) return false;
      const body = await response.json();
      return body?.ok === true && body.available === true;
    }).then(result => {
      if (!controller.signal.aborted) setAvailable(result);
    }).catch(() => {
      if (!controller.signal.aborted) setAvailable(false);
    });
    return () => controller.abort();
  }, [attempt]);

  const navigate = (result: AssociationResult) => {
    if (result.kind === 'canonical-path') {
      const path = result.type === 'property'
        ? /^\/properties\/([a-z0-9][a-z0-9_-]{0,127})$/.exec(result.path)
        : result.type === 'project' ? /^\/projects\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/.exec(result.path) : null;
      if (path) {
        if (result.type === 'property') openPropertyPage(path[1]);
        else openProjectPage(path[1]);
        return;
      }
    }
    setNotice('This associated listing or partner is not available in the public directory.');
  };

  return <div className="space-y-3">
    {available === true ? <ShortsFeed loadPage={loadPage} loadAction={loadAction} onNavigate={navigate} /> :
      <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 dark:border-[#272E34] dark:bg-[#171C20]" aria-labelledby="shorts-heading">
        <h1 id="shorts-heading" className="text-xl font-bold">TLC Shorts</h1>
        <p role="status" className="mt-2 text-sm">{available === null ? 'Checking video availability…' : 'Video publication is not available yet. Explore verified commercial properties instead.'}</p>
        {available === false && <button type="button" className="mt-3 min-h-11 rounded-lg border px-4 text-sm font-semibold" onClick={() => { setAvailable(null); setAttempt(value => value + 1); }}>Retry video availability</button>}
      </section>}
    <button type="button" className="min-h-11 rounded-lg border px-4 text-sm font-semibold" onClick={() => setRoute('explore')}>Explore commercial properties</button>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
  </div>;
}
