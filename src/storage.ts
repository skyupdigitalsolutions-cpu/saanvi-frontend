import type { StoredCall } from './types';

const KEY = 'saanvi.callHistory';

export function loadHistory(): StoredCall[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredCall[]) : [];
  } catch {
    return [];
  }
}

export function saveCall(call: StoredCall): StoredCall[] {
  const next = [call, ...loadHistory()].slice(0, 25); // keep last 25
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full / unavailable — non-fatal */
  }
  return next;
}
