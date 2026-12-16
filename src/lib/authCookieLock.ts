export const AUTH_COOKIE_LOCK_NAME = 'tlc-auth-cookie-rotation-v1';
export interface AuthCookieLock {
  request<T>(name: string, options: { mode: 'exclusive' }, callback: () => Promise<T>): Promise<T>;
}

/** Never retry outside the lock after acquisition or callback failure.
 * Unsupported browsers keep existing same-tab serialization.
 */
export function withAuthCookieLock<T>(
  operation: () => Promise<T>,
  locks: AuthCookieLock | undefined = typeof navigator !== 'undefined' ? navigator.locks : undefined,
): Promise<T> {
  if (!locks || typeof locks.request !== 'function') return operation();
  return locks.request(AUTH_COOKIE_LOCK_NAME, { mode: 'exclusive' }, operation);
}
