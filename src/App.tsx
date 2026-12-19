import { useEffect, useMemo, useRef, useState } from 'react';
import { getHealth, getCosts, getLiveTranscript, initiateCall, getAgents } from './api';
import { useInterval } from './hooks';
import { money, dur, clock, groupLines } from './format';
import { loadHistory, saveCall } from './storage';
import PhoneCard from './PhoneCard';
import type { Costs, LiveTranscript, CallStatus, CallPhase, StoredCall, AgentId, AgentInfo } from './types';
import { FALLBACK_AGENTS } from './types';

const RING_TIMEOUT_MS = 60_000; // give up on "Ringing" after a minute
const AUTO_RESET_MS = 10_000;   // after a call ends, go back to the dial pad on its own
const isDone = (p: CallPhase) => p === 'ended' || p === 'noanswer' || p === 'failed';

const friendlyError = (msg: string): string => {
  if (/429/.test(msg)) return 'FreJun is limiting calls right now (429). Wait a minute and try again.';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Could not reach the server. Check that the backend is online.';
  return msg.length > 160 ? msg.slice(0, 160) + '…' : msg;
};

type Health = 'checking' | 'online' | 'offline';

export default function App() {
  const [health, setHealth] = useState<Health>('checking');
  const [costs, setCosts] = useState<Costs | null>(null);
  const [tx, setTx] = useState<LiveTranscript>({ status: 'idle', lines: [] });
  const [phone, setPhone] = useState('+919731851791');
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [agents, setAgents] = useState<AgentInfo[]>(FALLBACK_AGENTS);
  const [agent, setAgent] = useState<AgentId>(() => {
    try { return localStorage.getItem('saanvi.agent') || 'skyup'; } catch { return 'skyup'; }
  });
  // Companies come from the server, so a new company file shows up here automatically.
  useEffect(() => {
    getAgents().then((r) => {
      if (!r.agents?.length) return;
      setAgents(r.agents);
      setAgent((cur) => (r.agents.some((a) => a.id === cur) ? cur : r.default || r.agents[0].id));
    }).catch(() => {});
  }, []);
  const pickAgent = (a: AgentId) => { setAgent(a); try { localStorage.setItem('saanvi.agent', a); } catch { /* ignore */ } };
  const [callError, setCallError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [history, setHistory] = useState<StoredCall[]>(() => loadHistory());
  const [openId, setOpenId] = useState<string | null>(null);

  const prevStatus = useRef<CallStatus>('idle');
  // Timing. Server times are used when the backend sends them (accurate across refresh);
  // otherwise we fall back to when this page saw the change.
  const ringStartedAt = useRef(0);
  const ringEndBaseline = useRef<number | undefined>(undefined);
  const connectedAtLocal = useRef(0);
  const endedAtLocal = useRef(0);
  const clockOffset = useRef(0); // serverNow - Date.now()
  const boxRef = useRef<HTMLDivElement>(null);

  const refreshCosts = () => { getCosts().then(setCosts).catch(() => {}); };

  // initial load
  useEffect(() => {
    getHealth().then(() => setHealth('online')).catch(() => setHealth('offline'));
    refreshCosts();
  }, []);

  // pollers
  useInterval(() => { getHealth().then(() => setHealth('online')).catch(() => setHealth('offline')); }, 10000);
  useInterval(refreshCosts, 15000);
  useInterval(() => {
    getLiveTranscript().then((t) => {
      if (t.serverNow) clockOffset.current = t.serverNow - Date.now();
      setTx(t);
    }).catch(() => {});
  }, 1000);

  // Tick the on-screen timer while a call is in progress.
  const ticking = phase === 'dialing' || phase === 'ringing' || phase === 'connected' || isDone(phase);
  const doneAt = useRef(0);

  // Call finished (ended / no answer / failed): refresh the stats now, then
  // return to the dial pad automatically unless the user taps "Call again".
  useEffect(() => {
    if (!isDone(phase)) return;
    doneAt.current = Date.now();
    setNow(Date.now());
    refreshCosts();
    const again = setTimeout(refreshCosts, 4000); // FreJun's cost webhook can arrive a few seconds late
    const back = setTimeout(() => setPhase((p) => (isDone(p) ? 'idle' : p)), AUTO_RESET_MS);
    return () => { clearTimeout(again); clearTimeout(back); };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const resetInSec = isDone(phase) ? Math.max(0, Math.ceil((AUTO_RESET_MS - (now - doneAt.current)) / 1000)) : 0;
  useInterval(() => setNow(Date.now()), ticking ? 250 : null);

  // Drive the phone card from the backend call status.
  useEffect(() => {
    if (tx.status === 'live' && phase !== 'connected') {
      connectedAtLocal.current = Date.now();
      setPhase('connected');
      return;
    }
    if (phase === 'connected' && tx.status === 'ended') {
      endedAtLocal.current = Date.now();
      setPhase('ended');
      return;
    }
    if (phase === 'ringing' && tx.endCount !== undefined && ringEndBaseline.current !== undefined
        && tx.endCount > ringEndBaseline.current) {
      setPhase('noanswer'); // FreJun reported the call finished before anyone picked up
    }
  }, [tx]); // eslint-disable-line react-hooks/exhaustive-deps

  // No pickup within a minute -> stop showing "Ringing".
  useEffect(() => {
    if (phase !== 'ringing') return;
    const left = RING_TIMEOUT_MS - (Date.now() - ringStartedAt.current);
    const id = setTimeout(() => setPhase((p) => (p === 'ringing' ? 'noanswer' : p)), Math.max(0, left));
    return () => clearTimeout(id);
  }, [phase]);

  const serverNowEst = now + clockOffset.current;
  const talkStart = tx.startedAt || 0;
  const elapsedMs =
    phase === 'connected'
      ? (talkStart ? serverNowEst - talkStart : now - connectedAtLocal.current)
      : phase === 'ended'
      ? (talkStart && tx.endedAt && tx.endedAt >= talkStart
          ? tx.endedAt - talkStart
          : endedAtLocal.current - connectedAtLocal.current)
      : phase === 'ringing' || phase === 'dialing'
      ? now - ringStartedAt.current
      : 0;

  const turns = useMemo(() => groupLines(tx.lines), [tx.lines]);

  // On call completion: refresh stats + store the finished transcript.
  useEffect(() => {
    if (prevStatus.current === 'live' && tx.status === 'ended') {
      refreshCosts();
      if (turns.length) {
        const durMs = tx.startedAt && tx.endedAt && tx.endedAt >= tx.startedAt
          ? tx.endedAt - tx.startedAt
          : Date.now() - connectedAtLocal.current;
        const call: StoredCall = {
          id: String(Date.now()), endedAt: Date.now(), turns,
          number: phone.trim(), durationSec: Math.round(durMs / 1000),
        };
        setHistory(saveCall(call));
      }
    }
    prevStatus.current = tx.status;
  }, [tx.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // autoscroll transcript
  useEffect(() => {
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  }, [turns.length]);

  const onCall = async () => {
    const to = phone.replace(/\s+/g, '');
    if (!to || !(phase === 'idle' || isDone(phase))) return;
    setCallError('');
    ringStartedAt.current = Date.now();
    ringEndBaseline.current = tx.endCount;
    setNow(Date.now());
    setPhase('dialing');
    try {
      await initiateCall(to, agent);
      setPhase((p) => (p === 'dialing' ? 'ringing' : p));
    } catch (e) {
      setCallError(friendlyError(e instanceof Error ? e.message : String(e)));
      setPhase('failed');
    }
  };

  const statusPill =
    tx.status === 'live'
      ? { cls: 'pill ok live', text: phase === 'connected' ? `Live · ${clock(elapsedMs)}` : 'Live call' }
      : phase === 'ringing' || phase === 'dialing'
      ? { cls: 'pill ring live', text: 'Ringing' }
      : tx.status === 'ended'
      ? { cls: 'pill bad', text: 'Disconnected' }
      : { cls: 'pill', text: 'Ready' };

  const calls = costs?.calls ?? [];

  return (
    <div className="wrap">
      <header>
        <div className="brand"><span className="dot" /> Saanvi</div>
        <span className={'pill ' + (health === 'online' ? 'ok' : health === 'offline' ? 'bad' : '')}>
          <span className="ind" />
          {health === 'online' ? 'Online' : health === 'offline' ? 'Offline' : 'checking…'}
        </span>
      </header>

      <div className="grid">
        <PhoneCard
          phase={phase}
          number={phone}
          onNumber={setPhone}
          onCall={onCall}
          onReset={() => setPhase('idle')}
          resetInSec={resetInSec}
          agent={agent}
          agents={agents}
          onAgent={pickAgent}
          elapsedMs={elapsedMs}
          error={callError}
        />

        <section className="card">
          <h3>Session</h3>
          <div className="stat"><span className="k">Total spent</span><span className="v">{costs ? money(costs.totalSpent) : '—'}</span></div>
          <div className="stat"><span className="k">Last call</span><span className="v">{calls.length ? money(calls[0].total) : '—'}</span></div>
          <div className="stat"><span className="k">Last call duration</span><span className="v">{calls.length ? clock(calls[0].durationSec * 1000) : '—'}</span></div>
          <div className="stat"><span className="k">Total talk time</span><span className="v">{calls.length ? clock((costs?.totalSec ?? calls.reduce((a, c) => a + c.durationSec, 0)) * 1000) : '—'}</span></div>
          <div className="stat"><span className="k">Calls</span><span className="v">{calls.length}</span></div>
          {costs?.rates && (
            <div className="rates">Rates: Gemini {money(costs.rates.geminiPerMin)}/min · FreJun {money(costs.rates.frejunPerMin)}/min</div>
          )}
        </section>
      </div>

      <section className="card tcard">
        <div className="thead">
          <h3 style={{ margin: 0 }}>Live transcript</h3>
          <span className={statusPill.cls}><span className="ind" />{statusPill.text}</span>
        </div>
        <div className="tbox" ref={boxRef}>
          {turns.length === 0 ? (
            <div className="tempty">Transcript will appear here when a call starts.</div>
          ) : (
            turns.map((t, i) => (
              <div key={i} className={'tline ' + t.who}>
                <span className="who">{t.who === 'caller' ? 'Caller' : 'Saanvi'}</span>
                <span className="say">{t.text}</span>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="card tcard">
        <h3>Recent calls</h3>
        {calls.length === 0 ? (
          <div className="empty">No calls yet.</div>
        ) : (
          <ul className="calls">
            {calls.slice(0, 20).map((c, i) => (
              <li key={i}>
                <span><span className="to">{c.to || '—'}</span><br /><span className="meta">{dur(c.durationSec)}{c.t ? ' · ' + new Date(c.t).toLocaleString() : ''}</span></span>
                <span className="to">{money(c.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {history.length > 0 && (
        <section className="card tcard">
          <h3>Saved transcripts</h3>
          <ul className="calls">
            {history.map((h) => (
              <li key={h.id} style={{ display: 'block' }}>
                <button className="link" onClick={() => setOpenId(openId === h.id ? null : h.id)}>
                  {new Date(h.endedAt).toLocaleString()}
                  {h.durationSec !== undefined && <> · {clock(h.durationSec * 1000)}</>} · {h.turns.length} turns {openId === h.id ? '▲' : '▼'}
                </button>
                {openId === h.id && (
                  <div className="tbox" style={{ height: 'auto', maxHeight: 240, marginTop: 10 }}>
                    {h.turns.map((t, i) => (
                      <div key={i} className={'tline ' + t.who}>
                        <span className="who">{t.who === 'caller' ? 'Caller' : 'Saanvi'}</span>
                        <span className="say">{t.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
