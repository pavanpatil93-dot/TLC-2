import { useSyncExternalStore } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { getConnectionState, subscribeConnection, retryConnection, dismissReconnectNotice, type ConnectionState } from '../pwa/connectivity';

const messages: Record<Exclude<ConnectionState, 'idle'>, string> = {
  offline: "You're offline. Displayed property availability may be out of date. Reconnect before confirming availability or submitting changes.",
  checking: 'Connection detected. Checking TLC service availability. Previously displayed information may still be out of date.',
  unavailable: 'TLC service is not yet confirmed reachable. Check your connection and retry before relying on inventory or submitting changes.',
  reconnected: 'TLC service is responding. Refresh the relevant screen before relying on previously displayed information. No changes were automatically resubmitted.'
};

export function OfflineNotice() {
  const state = useSyncExternalStore(subscribeConnection, getConnectionState, () => 'idle' as ConnectionState);
  if (state === 'idle') return null;
  const Icon = state === 'offline' ? WifiOff : RefreshCw;
  return (
    <div className="flex items-start flex-wrap gap-2 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200 text-xs mb-3 no-print">
      <Icon className="w-4 h-4 shrink-0 mt-1" aria-hidden="true" />
      <span role="status" className="flex-1 min-w-0 pt-1">{messages[state]}</span>
      {state === 'unavailable' && <button type="button" className="min-h-11 px-3 underline font-medium" onClick={retryConnection}>Retry connection</button>}
      {state === 'reconnected' && <button type="button" className="min-h-11 px-3 underline font-medium" onClick={dismissReconnectNotice}>Dismiss</button>}
    </div>
  );
}
