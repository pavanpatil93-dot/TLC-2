type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallState = { installed: boolean; prompt: boolean; ios: boolean };
let pending: InstallPrompt | null = null;
let installedEvent = false;
const listeners = new Set<(state: InstallState) => void>();
const display = window.matchMedia('(display-mode: standalone)');
export function installState(): InstallState {
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  return { installed: installedEvent || display.matches || nav.standalone === true, prompt: pending !== null, ios };
}
function notify() { const state = installState(); listeners.forEach(fn => fn(state)); }
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  pending = event as InstallPrompt;
  notify();
});
window.addEventListener('appinstalled', () => { installedEvent = true; pending = null; notify(); });
if (display.addEventListener) display.addEventListener('change', notify);
else display.addListener(notify);
export function subscribeInstall(fn: (state: InstallState) => void) {
  listeners.add(fn); fn(installState()); return () => { listeners.delete(fn); };
}
export async function requestInstall() {
  const event = pending;
  if (!event) return;
  pending = null;
  notify();
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } finally { notify(); }
}
