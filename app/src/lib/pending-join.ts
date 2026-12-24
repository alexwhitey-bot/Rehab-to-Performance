// Remembers an athlete's or guardian's invitation link while they create an
// account or sign in, so they don't have to find the link again afterwards.

import { sessionStorageAdapter } from './secure-storage';

const KEY = 'pending-join';

export async function readPendingJoin(): Promise<string | null> {
  const token = await sessionStorageAdapter.getItem(KEY).catch(() => null);
  return token && isJoinToken(token) ? token : null;
}

export async function savePendingJoin(token: string | null): Promise<void> {
  if (token && isJoinToken(token)) await sessionStorageAdapter.setItem(KEY, token);
  else await sessionStorageAdapter.removeItem(KEY);
}

export function isJoinToken(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}
