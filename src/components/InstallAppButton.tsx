import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { installState, subscribeInstall, requestInstall } from '../pwa/install';
import { workerState, subscribeWorker } from '../pwa/workerLifecycle';

export function InstallAppButton() {
  const [state, setState] = useState(installState);
  const [showHelp, setShowHelp] = useState(false);
  const [worker, setWorker] = useState(workerState);
  useEffect(() => subscribeWorker(setWorker), []);
  useEffect(() => subscribeInstall(setState), []);
  // Some browsers support manual installation without firing beforeinstallprompt.
  if (state.installed && worker !== 'waiting') return null;
  const updateNotice = worker === 'waiting' ? <p role="status" className="text-xs leading-relaxed">An app update is ready. Finish your work and close all TLC windows before reopening.</p> : null;
  if (state.installed) return updateNotice;
  return <div className="space-y-1">
    <button type="button" disabled={state.busy} aria-busy={state.busy} onClick={() => {
      if (state.busy) return;
      if (state.prompt) {
        setShowHelp(true);
        void requestInstall().then(outcome => { if (outcome === 'accepted') setShowHelp(false); }).catch(() => setShowHelp(true));
      }
      else setShowHelp(v => !v);
    }} className="w-full flex items-center gap-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] min-h-11 px-3 py-2 text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-60" aria-expanded={showHelp}>
      <Download className="w-4 h-4 shrink-0" /> {state.busy ? 'Installing…' : 'Install TLC App'}
    </button>
    {updateNotice}
    {showHelp && !state.busy && <p role="status" className="text-xs leading-relaxed"> {state.ios ? 'Open this site in Safari, tap Share, then Add to Home Screen. If shown, enable Open as Web App, then tap Add.' : 'In Chrome or Edge, open the browser menu and look for Install app or Add to Home screen. In Safari on Mac, use File > Add to Dock if available. If your browser does not offer installation, use the website normally.'}</p>}
  </div>;
}
