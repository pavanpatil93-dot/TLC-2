import { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';
import { getOnlineStatus, subscribeOnlineStatus } from '../pwa/connectivity';

export function OfflineNotice() {
  const online = useSyncExternalStore(subscribeOnlineStatus, getOnlineStatus, () => true);
  if (online) return null;
  return (
    <div role="status" className="flex items-start gap-2 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200 text-xs mb-3 no-print">
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>You're offline. Displayed property availability may be out of date. Reconnect before confirming availability or submitting changes.</span>
    </div>
  );
}
