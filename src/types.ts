export type CallStatus = 'idle' | 'live' | 'ended';

export interface LiveTranscript {
  status: CallStatus;
  lines: string[];
  // Present on the updated backend (callState.ts); optional so older backends still work.
  startedAt?: number;   // server epoch ms when the caller picked up
  endedAt?: number;     // server epoch ms when the call ended
  endCount?: number;    // increments on every call end (incl. not answered)
  serverNow?: number;   // server clock at response time
}

/** What the phone card shows. */
export type CallPhase = 'idle' | 'dialing' | 'ringing' | 'connected' | 'ended' | 'noanswer' | 'failed';

export interface CallCost {
  to: string;
  durationSec: number;
  total: number;
  geminiCost: number;
  frejunCost: number;
  t?: number;            // epoch ms when recorded
}

export interface Costs {
  totalSpent: number;
  totalSec?: number;                                       // newer backend only
  rates?: { geminiPerMin: number; frejunPerMin: number };
  calls: CallCost[];                                       // newest first
}

export type Speaker = 'caller' | 'saanvi';

export interface TranscriptTurn {
  who: Speaker;
  text: string;
}

export interface StoredCall {
  id: string;
  endedAt: number;       // epoch ms
  turns: TranscriptTurn[];
  number?: string;
  durationSec?: number;
}

export type AgentId = string;
export interface AgentInfo { id: AgentId; label: string }
// Used until the server's /agents list loads (or if it can't be reached).
export const FALLBACK_AGENTS: AgentInfo[] = [
  { id: 'skyup', label: 'SkyUp Digital' },
  { id: 'vucare', label: 'VU Care Services' },
];
