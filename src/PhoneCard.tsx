import type { CallPhase, AgentId, AgentInfo } from './types';
import { clock } from './format';

const KEYS: [string, string][] = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];

const PhoneIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1l-2.2 2.2Z" />
  </svg>
);

interface Props {
  phase: CallPhase;
  number: string;
  onNumber: (n: string) => void;
  onCall: () => void;
  onReset: () => void;
  elapsedMs: number;   // ringing time while ringing, talk time while connected/ended
  error: string;
  resetInSec: number;  // countdown before the card returns to the dial pad by itself
  agent: AgentId;
  agents: AgentInfo[];
  onAgent: (a: AgentId) => void;
}

export default function PhoneCard({ phase, number, onNumber, onCall, onReset, elapsedMs, error, resetInSec, agent, agents, onAgent }: Props) {
  const press = (k: string) => onNumber(number + k);
  const back = () => onNumber(number.slice(0, -1));

  if (phase === 'idle') {
    return (
      <section className="card phone">
        <h3>Call me now</h3>
        <div className="agent-pick" role="radiogroup" aria-label="Agent">
          {agents.map((a) => (
            <button key={a.id} role="radio" aria-checked={agent === a.id}
              className={'agent-opt' + (agent === a.id ? ' on' : '')} onClick={() => onAgent(a.id)}>
              {a.label}
            </button>
          ))}
        </div>
        <input
          className="dial-display"
          type="tel"
          value={number}
          onChange={(e) => onNumber(e.target.value.replace(/[^\d+*#\s]/g, ''))}
          onKeyDown={(e) => { if (e.key === 'Enter') onCall(); }}
          placeholder="+91 98765 43210"
          aria-label="Phone number"
        />
        <div className="keypad">
          {KEYS.map(([d, sub]) => (
            <button
              key={d}
              className="key"
              onClick={() => press(d)}
              // long-press 0 for "+" like a real phone
              onContextMenu={(e) => { if (d === '0') { e.preventDefault(); press('+'); } }}
            >
              <span className="d">{d}</span>
              <span className="sub">{sub}</span>
            </button>
          ))}
        </div>
        <div className="dial-actions">
          <span />
          <button className="call-btn" onClick={onCall} disabled={!number.trim()} aria-label="Call">
            <PhoneIcon />
          </button>
          <button className="back-btn" onClick={back} disabled={!number} aria-label="Delete digit">⌫</button>
        </div>
      </section>
    );
  }

  const label: Record<Exclude<CallPhase, 'idle'>, string> = {
    dialing: 'Calling…',
    ringing: 'Ringing…',
    connected: 'Connected',
    ended: 'Call ended',
    noanswer: 'No answer',
    failed: 'Call failed',
  };
  const ringing = phase === 'dialing' || phase === 'ringing';
  const done = phase === 'ended' || phase === 'noanswer' || phase === 'failed';

  return (
    <section className={`card phone on-call ${phase}`}>
      <h3>{phase === 'connected' ? 'On call' : 'Call'}</h3>
      <div className="call-screen">
        <div className={'avatar' + (ringing ? ' ringing' : '') + (phase === 'connected' ? ' live' : '')}>
          <span>S</span>
        </div>
        <div className="call-who">Saanvi · {agents.find((a) => a.id === agent)?.label ?? agent} → {number}</div>
        <div className="call-state">{label[phase]}</div>

        {phase === 'connected' && <div className="call-timer">{clock(elapsedMs)}</div>}
        {phase === 'ringing' && <div className="call-sub">{clock(elapsedMs)}</div>}
        {phase === 'ended' && <div className="call-sub">Duration {clock(elapsedMs)}</div>}
        {phase === 'noanswer' && <div className="call-sub">The call was not picked up.</div>}
        {phase === 'failed' && <div className="call-err">{error}</div>}

        {phase === 'connected' && (
          <div className="eq" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        )}
        {phase === 'connected' && <div className="call-hint">Hang up from your phone to end the call.</div>}
      </div>
      {done && (
        <>
          <div className="done-actions">
            <button className="retry" onClick={onCall}>
              <PhoneIcon /> {phase === 'ended' ? 'Call again' : 'Try again'}
            </button>
            <button className="secondary" onClick={onReset}>Dial pad</button>
          </div>
          <div className="reset-note">Returning to the dial pad in {resetInSec}s</div>
        </>
      )}
    </section>
  );
}
