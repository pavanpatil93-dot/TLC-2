import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { installState, subscribeInstall, requestInstall } from '../pwa/install';

export function InstallAppButton() {
  const [state, setState] = useState(installState);
  const [showHelp, setShowHelp] = useState(false);
  useEffect(() => subscribeInstall(setState), []);
  if (state.installed || (!state.prompt && !state.ios && !showHelp)) return null;
  return <div className="space-y-1">
    <button type="button" onClick={() => {
      if (state.prompt) {
        setShowHelp(true);
        void requestInstall().then(outcome => { if (outcome === 'accepted') setShowHelp(false); }).catch(() => setShowHelp(true));
      }
      else setShowHelp(v => !v);
    }} className="w-full flex items-center gap-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-2 text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]" aria-expanded={showHelp}>
      <Download className="w-4 h-4 shrink-0" /> Install TLC App
    </button>
    {showHelp && <p role="status" className="text-xs leading-relaxed"> {state.ios ? 'Open this site in Safari, tap Share, then Add to Home Screen. Tap Add to finish.' : 'Use your browser menu to install this site if installation is available.'}</p>}
  </div>;
}
