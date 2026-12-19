import type { Costs, LiveTranscript, AgentInfo } from './types';

// Backend base URL — from env, else the Railway deployment. Trailing slash stripped.
export const BACKEND = (
  (import.meta.env.VITE_BACKEND_URL as string | undefined) ||
  'https://saanvi-production-3563997a.up.railway.app'
).replace(/\/+$/, '');

export const FROM_NUMBER = '+918065978608';

async function getJSON<T>(path: string): Promise<T> {
  const r = await fetch(BACKEND + path, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

export const getHealth = () => getJSON<{ status: string }>('/health');
export const getCosts = () => getJSON<Costs>('/costs');
export const getAgents = () => getJSON<{ default: string; agents: AgentInfo[] }>('/agents');
export const getLiveTranscript = () => getJSON<LiveTranscript>('/live-transcript');

export async function initiateCall(toNumber: string, agent: string): Promise<void> {
  const r = await fetch(BACKEND + '/api/v1/calls/initiate-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromNumber: FROM_NUMBER, toNumber, agent }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(text || `HTTP ${r.status}`);
}
