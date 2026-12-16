// One registration per page. A waiting update is advisory, never auto-activated.
type WorkerState = 'idle' | 'registering' | 'ready' | 'waiting' | 'unavailable';
let state: WorkerState = 'idle';
let registrationPromise: Promise<ServiceWorkerRegistration | undefined> | undefined;
const listeners = new Set<(state: WorkerState) => void>();
const observed = new WeakSet<ServiceWorker>();
function setState(next: WorkerState) {
  if (state === next) return;
  state = next;
  listeners.forEach(listener => listener(state));
}
export function workerState(): WorkerState { return state; }
export function subscribeWorker(fn: (state: WorkerState) => void) {
  listeners.add(fn);
  fn(state);
  return () => { listeners.delete(fn); };
}
export function registerPwaWorker(container: ServiceWorkerContainer): Promise<ServiceWorkerRegistration | undefined> {
  if (registrationPromise) return registrationPromise;
  setState('registering');
  registrationPromise = Promise.resolve().then(() => container.register('/sw.js', { scope: '/', updateViaCache: 'none' }))
    .then(registration => {
      const refresh = () => {
        const installing = registration.installing;
        if (installing && !observed.has(installing)) {
          observed.add(installing);
          installing.addEventListener('statechange', refresh);
        }
        // A first installation has no existing controller. Do not advertise it as an update.
        setState(registration.waiting && container.controller ? 'waiting' : 'ready');
      };
      registration.addEventListener('updatefound', refresh);
      container.addEventListener('controllerchange', refresh);
      refresh();
      return registration;
    }).catch(() => {
      setState('unavailable');
      registrationPromise = undefined;
      return undefined;
    });
  return registrationPromise;
}
