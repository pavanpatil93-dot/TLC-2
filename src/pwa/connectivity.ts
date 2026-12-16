// Connectivity is advisory: navigator.onLine does not prove server reachability.
export function getOnlineStatus(): boolean {
  return navigator.onLine !== false;
}
export function subscribeOnlineStatus(listener: () => void): () => void {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}


// Reconnection is not proof of fresh inventory. Probe only after observed loss,
// or an explicit retry. No credentials, private payloads, persistence or write replay.
export type ConnectionState = 'idle' | 'offline' | 'checking' | 'unavailable' | 'reconnected';
let state: ConnectionState = getOnlineStatus() ? 'idle' : 'offline';
const subscribers = new Set<() => void>();
let active: { controller: AbortController; timer: ReturnType<typeof setTimeout> } | null = null;
function publish(next: ConnectionState) {
  if (state === next) return;
  state = next;
  subscribers.forEach(fn => fn());
}
function cancel() {
  const request = active;
  active = null;
  if (request) {
    clearTimeout(request.timer);
    request.controller.abort();
  }
}
export function getConnectionState(): ConnectionState { return state; }
function offline() { cancel(); publish('offline'); }
export function retryConnection(): void {
  if (!subscribers.size || active) return;
  if (!getOnlineStatus()) { offline(); return; }
  const controller = new AbortController();
  const request = { controller, timer: setTimeout(() => {
    if (active !== request) return;
    cancel();
    publish(getOnlineStatus() ? 'unavailable' : 'offline');
  }, 5000) };
  active = request;
  publish('checking');
  void (async () => {
    let healthy = false;
    try {
      const response = await fetch('/api/health', {
        method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { Accept: 'application/json' }, signal: controller.signal
      });
      if (response.ok && /application\/json/i.test(response.headers.get('content-type') || '')) {
        const result = await response.json();
        healthy = result?.ok === true && result?.service === 'the-leasing-company-api' &&
          result?.integrations?.databaseConnected === true;
      }
    } catch { /* network or invalid response: remain unverified */ }
    if (active !== request) return;
    clearTimeout(request.timer);
    active = null;
    publish(!getOnlineStatus() ? 'offline' : healthy ? 'reconnected' : 'unavailable');
  })();
}
function reconcile() {
  if (!getOnlineStatus()) offline();
  else if (state === 'offline') retryConnection();
}
function online() {
  if (state === 'offline' || state === 'unavailable') retryConnection();
  else reconcile();
}
export function dismissReconnectNotice() {
  if (state === 'reconnected') publish('idle');
}
export function subscribeConnection(listener: () => void): () => void {
  subscribers.add(listener);
  if (subscribers.size === 1) {
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    window.addEventListener('pageshow', reconcile);
    window.addEventListener('focus', reconcile);
    reconcile();
  }
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) {
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
      window.removeEventListener('pageshow', reconcile);
      window.removeEventListener('focus', reconcile);
      cancel();
      if (state === 'checking') state = 'offline';
    }
  };
}
