import type { Speaker, TranscriptTurn } from './types';

export const money = (n: number): string => '₹' + (Number(n) || 0).toFixed(2);

export const dur = (s: number): string => {
  s = Number(s) || 0;
  const m = Math.floor(s / 60);
  return m ? `${m}m ${s % 60}s` : `${s}s`;
};

/** Call timer, e.g. 00:07, 02:35, 1:04:09. */
export const clock = (ms: number): string => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/**
 * Gemini streams transcription in tiny fragments ("Hello! This", "is Saanvi", ...).
 * Merge consecutive fragments from the same speaker into one turn so the UI reads
 * as clean bubbles instead of one line per word-group.
 */
export function groupLines(lines: string[]): TranscriptTurn[] {
  const turns: TranscriptTurn[] = [];
  for (const raw of lines) {
    const isCaller = /^CALLER:/i.test(raw);
    const who: Speaker = isCaller ? 'caller' : 'saanvi';
    const text = raw.replace(/^(CALLER:|SAANVI:)\s*/i, '').trim();
    if (!text) continue;
    const last = turns[turns.length - 1];
    if (last && last.who === who) {
      last.text += (last.text.endsWith(' ') ? '' : ' ') + text;
    } else {
      turns.push({ who, text });
    }
  }
  return turns;
}
