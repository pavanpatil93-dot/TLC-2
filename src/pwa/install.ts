type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallState = { installed: boolean; prompt: boolean; ios: boolean; busy: boolean };
let pending: InstallPrompt | null = null;
let installedEvent = false;
let busy = false;
const seenPrompts = new WeakSet<Event>();
const listeners = new Set<(state: InstallState) => void>();
const display = window.matchMedia('(display-mode: standalone)');
const overlay = window.matchMedia('(display-mode: window-controls-overlay)');

function inInstalledWindow(): boolean {
  return display.matches || overlay.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function installState(): InstallState {
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const installed = installedEvent || inInstalledWindow();
  return { installed, prompt: !installed && !busy && pending !== null, ios, busy };
}
function notify() { const state = installState(); listeners.forEach(fn => fn(state)); }
function reconcileDisplay() {
  if (inInstalledWindow()) pending = null;
  notify();
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  if (seenPrompts.has(event)) return;
  seenPrompts.add(event);
  if (installedEvent || inInstalledWindow() || busy || pending) return;
  pending = event as InstallPrompt;
  notify();
});
window.addEventListener('appinstalled', () => { installedEvent = true; pending = null; notify(); });
for (const media of new Set([display, overlay])) {
  if (media.addEventListener) media.addEventListener('change', reconcileDisplay);
  else media.addListener(reconcileDisplay);
}
window.addEventListener('pageshow', reconcileDisplay);
window.addEventListener('focus', reconcileDisplay);
export function subscribeInstall(fn: (state: InstallState) => void) {
  listeners.add(fn); fn(installState()); return () => { listeners.delete(fn); };
}
export async function requestInstall() {
  if (busy || installedEvent || inInstalledWindow()) return;
  const event = pending;
  if (!event) return;
  pending = null;
  busy = true;
  notify();
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } finally {
    busy = false;
    notify();
  }
}
