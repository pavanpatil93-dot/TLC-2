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
