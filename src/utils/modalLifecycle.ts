export type ModalDismissReason = 'escape' | 'button' | 'backdrop' | 'form';

export interface ModalOptions {
  initialFocus?: HTMLElement;
  canDismiss?: () => boolean;
  onDismiss?: (reason: ModalDismissReason) => void;
}

const activeDialogs = new WeakSet<HTMLDialogElement>();

/** Own one connected native dialog per lifecycle. Native showModal supplies inertness
 * and focus containment. The caller supplies an accessible name and calls dispose
 * before unmount. Route backdrop/close buttons through requestDismiss; do not call
 * native close() directly for user dismissal. Programmatic disposal is unconditional. */
export function openModal(dialog: HTMLDialogElement, options: ModalOptions = {}) {
  if (!dialog.isConnected || dialog.open || activeDialogs.has(dialog)) {
    throw new Error('A connected, closed dialog is required');
  }
  const doc = dialog.ownerDocument;
  const opener = doc.activeElement;
  let active = true;

  function cleanup() {
    if (!active) return;
    active = false;
    activeDialogs.delete(dialog);
    dialog.removeEventListener('cancel', onCancel);
    dialog.removeEventListener('close', onClose);
    dialog.removeEventListener('submit', onSubmit);
  }

  function restoreFocus() {
    // Native close normally restores focus. Never steal focus from a new target.
    if (opener instanceof HTMLElement && opener.isConnected &&
        (doc.activeElement === doc.body || dialog.contains(doc.activeElement))) {
      opener.focus({ preventScroll: true });
    }
  }

  function dispose() {
    if (!active) return;
    cleanup();
    if (dialog.open) dialog.close();
    restoreFocus();
  }

  function requestDismiss(reason: ModalDismissReason = 'button'): boolean {
    if (!active || !dialog.open || options.canDismiss?.() === false) return false;
    dispose();
    options.onDismiss?.(reason);
    return true;
  }

  function onCancel(event: Event) {
    event.preventDefault();
    requestDismiss('escape');
  }

  function onClose() {
    // A native programmatic close is not a user dismissal. Ignore stale close events.
    if (dialog.open) return;
    cleanup();
    restoreFocus();
  }

  function onSubmit(event: SubmitEvent) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const override = event.submitter?.getAttribute('formmethod');
    if ((override ?? form.method).toLowerCase() !== 'dialog') return;
    event.preventDefault();
    requestDismiss('form');
  }

  activeDialogs.add(dialog);
  dialog.addEventListener('cancel', onCancel);
  dialog.addEventListener('close', onClose);
  dialog.addEventListener('submit', onSubmit);
  try {
    dialog.showModal();
    if (options.initialFocus && dialog.contains(options.initialFocus)) {
      options.initialFocus.focus({ preventScroll: true });
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return { requestDismiss, dispose };
}
