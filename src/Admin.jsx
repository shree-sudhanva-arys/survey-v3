import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BRAND_TRAP, CLASS_LABELS, DEFAULT_SETTINGS, Q7_LAST, Q7_OPTIONS, Q7B_OPTIONS, Q10_OPTIONS,
} from './config.js';
import {
  adminLogin, adminLogout, fetchAdminDashboard, saveAdminSettings,
  archiveAdminResponses, downloadAdminCsv,
} from './lib/api.js';
import { inr } from './lib/util.js';

const Q7_LABELS = Object.fromEntries([...Q7_OPTIONS, Q7_LAST].map((o) => [o.id, o.label]));
const Q7B_LABELS = Object.fromEntries(Q7B_OPTIONS.map((o) => [o.id, o.label]));
const BRAND_LABELS = { [BRAND_TRAP]: `${BRAND_TRAP} (invented check)` };
const STEP_LABELS = {
  q1: 'Q1 Ride',
  q2: 'Q2 Age & City',
  q3: 'Q3 Pre-reveal EV',
  q4: 'Q4 Objections',
  budget: 'Q5 Budget',
  brands: 'Q6 Brands',
  reveal: 'Reveal',
  q5: 'Q7 Post-reveal',
  q7: 'Q8 Choice',
  q8: 'Q9 Switch',
  q9: 'Q10 Price',
  q11: 'Q11 Big brand',
  q12: 'Q12 Comfort',
  q10: 'Q13 Launch',
};

const PALETTES = {
  cyan: { accent: '#22d3ee', fill: 'linear-gradient(90deg, #06b6d4, #22d3ee)' },
  emerald: { accent: '#34d399', fill: 'linear-gradient(90deg, #10b981, #34d399)' },
  violet: { accent: '#a78bfa', fill: 'linear-gradient(90deg, #8b5cf6, #a78bfa)' },
  amber: { accent: '#fbbf24', fill: 'linear-gradient(90deg, #f59e0b, #fbbf24)' },
  rose: { accent: '#fb7185', fill: 'linear-gradient(90deg, #f43f5e, #fb7185)' },
  blue: { accent: '#60a5fa', fill: 'linear-gradient(90deg, #3b82f6, #60a5fa)' },
};

const MULTI_FILLS = [
  'linear-gradient(90deg, #06b6d4, #22d3ee)',
  'linear-gradient(90deg, #10b981, #34d399)',
  'linear-gradient(90deg, #8b5cf6, #a78bfa)',
  'linear-gradient(90deg, #f59e0b, #fbbf24)',
  'linear-gradient(90deg, #3b82f6, #60a5fa)',
  'linear-gradient(90deg, #f43f5e, #fb7185)',
];

function mapRows(rows, labels) {
  return (rows || []).map(([k, n]) => [labels[k] || k, n]);
}

function fmtSec(sec) {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return '—';
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

function totalTimingSec(r) {
  if (typeof r.durationSec === 'number') return r.durationSec;
  const sumMs = Object.values(r.timings || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  return sumMs > 0 ? Math.round(sumMs / 1000) : null;
}

function fmtDate(val) {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return String(val);
  }
}

function KpiCard({ label, value, sub, accent = 'cyan', progress }) {
  const color = PALETTES[accent]?.accent || PALETTES.cyan.accent;
  return (
    <div className="kpi" style={{ '--kpi-accent': color }}>
      <span className="kpi-label">{label}</span>
      <b>{value}</b>
      <span className="kpi-sub">{sub}</span>
      {progress !== undefined && (
        <div className="kpi-bar">
          <div style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
    </div>
  );
}

function Bars({ title, rows, note, pctBase, palette = 'cyan', multi = false, maxVal }) {
  const total = pctBase ?? ((rows || []).reduce((s, [, n]) => s + n, 0) || 1);
  const pal = PALETTES[palette] || PALETTES.cyan;
  return (
    <section className="card" style={{ '--card-accent': pal.accent }}>
      <div className="card-head">
        <h3><span className="dot" />{title}</h3>
      </div>
      {(!rows || rows.length === 0) && <p className="muted small">No data yet.</p>}
      {(rows || []).map(([label, n, pct, countText], i) => {
        const p = pct !== undefined
          ? pct
          : maxVal
            ? (n / (maxVal || 1)) * 100
            : (n / (total || 1)) * 100;
        const right = countText || `${n} · ${Math.round(p)}%`;
        const fill = multi ? MULTI_FILLS[i % MULTI_FILLS.length] : pal.fill;
        return (
          <div className="brow" key={label}>
            <div className="blabel">
              <span>{label}</span>
              <span>{right}</span>
            </div>
            <div className="btrack">
              <div style={{ width: `${Math.min(100, Math.max(0, p))}%`, '--bar-fill': fill }} />
            </div>
          </div>
        );
      })}
      {note && <p className="muted small" style={{ marginTop: 10, marginBottom: 0 }}>{note}</p>}
    </section>
  );
}

function ScorePairCard({ title, accent, labelA, labelB, sep = '→', allStats, gearedStats }) {
  const renderBlock = (label, aVal, bVal, delta, count) => {
    const d = delta === null || delta === undefined ? null : Math.round(delta * 10) / 10;
    const cls = d === null ? 'flat' : d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
    const sign = d > 0 ? '+' : '';
    return (
      <div className="lift-box">
        <span className="muted small">{label} ({count} paired)</span>
        <div className="lift-scores">
          <span>{labelA} <b>{aVal !== null && aVal !== undefined ? aVal.toFixed(1) : '—'}</b></span>
          <span className="muted">{sep}</span>
          <span>{labelB} <b>{bVal !== null && bVal !== undefined ? bVal.toFixed(1) : '—'}</b></span>
          <span className={`lift-delta ${cls}`}>{d !== null ? `${sign}${d.toFixed(1)}` : '—'}</span>
        </div>
      </div>
    );
  };

  return (
    <section className="card" style={{ '--card-accent': accent }}>
      <div className="card-head">
        <h3><span className="dot" />{title}</h3>
      </div>
      <div className="lift-grid">
        {renderBlock('All respondents', allStats.a, allStats.b, allStats.delta, allStats.count)}
        {renderBlock('Geared petrol riders', gearedStats.a, gearedStats.b, gearedStats.delta, gearedStats.count)}
      </div>
    </section>
  );
}

function IntentLiftCard({ shift }) {
  return (
    <ScorePairCard
      title="Reveal Impact (Q3 pre-reveal vs Q7 post-reveal, 0–10)"
      accent={PALETTES.emerald.accent}
      labelA="Q3"
      labelB="Q7"
      allStats={{ a: shift?.q3Avg, b: shift?.q5Avg, delta: shift?.delta, count: shift?.pairedCount || 0 }}
      gearedStats={{
        a: shift?.gearedQ3Avg,
        b: shift?.gearedQ5Avg,
        delta: shift?.gearedDelta,
        count: shift?.gearedPairedCount || 0,
      }}
    />
  );
}

function BrandDiscountCard({ discount }) {
  return (
    <ScorePairCard
      title="New-Brand Discount (Q7 this bike − Q11 big brand, 0–10)"
      accent={PALETTES.violet.accent}
      labelA="Q7"
      labelB="Q11"
      sep="vs"
      allStats={{
        a: discount?.q7Avg,
        b: discount?.q11Avg,
        delta: discount?.discount,
        count: discount?.pairedCount || 0,
      }}
      gearedStats={{
        a: discount?.gearedQ7Avg,
        b: discount?.gearedQ11Avg,
        delta: discount?.gearedDiscount,
        count: discount?.gearedPairedCount || 0,
      }}
    />
  );
}

export default function Admin() {
  const [authState, setAuthState] = useState('checking');
  const [pw, setPw] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoadErr('');
    try {
      const res = await fetchAdminDashboard();
      setData(res);
      setAuthState('ready');
    } catch (err) {
      if (err.status === 401) {
        setData(null);
        setAuthState('login');
      } else {
        setLoadErr(err.message || 'Could not load dashboard.');
        setAuthState((prev) => (prev === 'checking' ? 'ready' : prev));
      }
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleLogin = async () => {
    if (!pw || loggingIn) return;
    setLoggingIn(true);
    setLoginErr('');
    try {
      await adminLogin(pw);
      setPw('');
      await loadDashboard();
    } catch (err) {
      setLoginErr(err.message || 'Incorrect passcode.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await adminLogout();
    } catch {
      /* ignore */
    }
    setData(null);
    setAuthState('login');
  };

  if (authState === 'checking') {
    return (
      <div className="shell admin login-shell">
        <header><img className="mark small" src="/logo.png" alt="ARYS" width="30" height="40" /></header>
        <main><p className="muted">Loading...</p></main>
      </div>
    );
  }

  if (authState === 'login') {
    return (
      <div className="shell admin login-shell">
        <header><img className="mark small" src="/logo.png" alt="ARYS" width="30" height="40" /></header>
        <main>
          <h1 style={{ marginBottom: 20 }}>Admin</h1>
          <label className="field"><span>Passcode</span>
            <input
              type="password"
              value={pw}
              autoFocus
              onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
            />
          </label>
          {loginErr && <p className="err">{loginErr}</p>}
          <button type="button" className="cta" disabled={loggingIn || !pw} onClick={handleLogin}>
            {loggingIn ? 'Checking...' : 'Enter'}
          </button>
        </main>
      </div>
    );
  }

  return (
    <Dashboard
      data={data}
      loadErr={loadErr}
      onRefresh={loadDashboard}
      onUnauthorized={() => {
        setData(null);
        setAuthState('login');
      }}
      onLogout={handleLogout}
    />
  );
}

function OverviewTab({ data, summary, charts }) {
  const responses = data?.responses || [];
  const completionRate = summary.started ? Math.round((summary.completed / summary.started) * 100) : 0;
  const quotaPct = settingsQuotaPct(summary.completed, data?.settings?.quota);
  const gearedPct = summary.started ? Math.round((summary.gearedCount / summary.started) * 100) : 0;

  const timingRows = (charts.timingAvg || []).map(([label, sec]) => [label, sec, undefined, `${sec}s`]);
  const maxTiming = Math.max(1, ...(charts.timingAvg || []).map(([, s]) => s));

  const q9Rows = (charts.q9 || []).map((item) => [
    inr(item.price),
    item.yes,
    item.pct,
    `${item.yes}/${item.total} · ${Math.round(item.pct)}%`,
  ]);

  const feedbacks = responses
    .filter((r) => r.answers?.openText)
    .map((r) => ({
      id: r.id,
      text: r.answers.openText,
      q1: r.answers.q1 || 'Unknown',
      city: r.answers.city || '',
      at: r.completedAt || r.updatedAt,
    }));

  const otherBrands = responses
    .filter((r) => r.answers?.brandsOther)
    .map((r) => ({
      id: r.id,
      text: r.answers.brandsOther,
      q1: r.answers.q1 || 'Unknown',
      city: r.answers.city || '',
      at: r.completedAt || r.updatedAt,
    }));

  return (
    <>
      <div className="stats">
        <KpiCard
          label="Started"
          value={summary.started}
          sub={`${summary.partial || 0} partial · ${completionRate}% completion`}
          accent="cyan"
          progress={completionRate}
        />
        <KpiCard
          label="Completed / Quota"
          value={`${summary.completed} / ${data?.settings?.quota || 0}`}
          sub={`${quotaPct}% of target quota`}
          accent="emerald"
          progress={quotaPct}
        />
        <KpiCard
          label="Avg Time"
          value={`${summary.avgMin.toFixed(1)}m`}
          sub={`${summary.under60s} under 60s · ${summary.brandTrapCount || 0} false brand`}
          accent="amber"
        />
        <KpiCard
          label="Geared & Leads"
          value={`${gearedPct}%`}
          sub={`${summary.contactsCount} contacts · ${summary.duplicatePhone} dup phone`}
          accent="violet"
          progress={gearedPct}
        />
      </div>

      <IntentLiftCard shift={data?.intentShift} />
      <BrandDiscountCard discount={data?.brandDiscount} />

      <div className="adm-grid">
        <Bars title="Funnel" rows={charts.funnel} pctBase={summary.started || 1} palette="cyan" note="Screens reached (% of started)." />
        <Bars title="Avg time per screen" rows={timingRows} maxVal={maxTiming} palette="amber" note="Mean seconds spent on each screen." />
      </div>

      <div className="adm-grid">
        <Bars
          title="Q4 EV objections"
          rows={charts.q4}
          pctBase={summary.q4Respondents || 1}
          palette="rose"
          note="Up to 3 choices per rider (% of Q4 respondents)."
        />
        <Bars title="Q5 Next-bike budget" rows={charts.budget} palette="amber" multi />
      </div>

      <div className="adm-grid">
        <Bars
          title="Q6 EV motorcycle brands known"
          rows={mapRows(charts.brands, BRAND_LABELS)}
          pctBase={summary.brandsRespondents || 1}
          palette="cyan"
          note={`Tick all (% of Q6 respondents). ${BRAND_TRAP} is the invented attention-check brand.`}
        />
        <Bars
          title="Q12 Comfort with unknown brand"
          rows={charts.q12}
          pctBase={summary.q12Respondents || 1}
          palette="emerald"
          note="Up to 3 choices per rider (% of Q12 respondents)."
        />
      </div>

      <div className="adm-grid">
        <Bars title="Q8 Riding home" rows={mapRows(charts.q7, Q7_LABELS)} palette="emerald" multi />
        <Bars title="Q8b Petrol removed" rows={mapRows(charts.q7b, Q7B_LABELS)} palette="blue" multi />
      </div>

      <div className="adm-grid">
        <Bars title="Q9 How they'd run it" rows={charts.q8} palette="violet" multi />
        <Bars title="Q10 Yes rate by price" rows={q9Rows} palette="emerald" multi />
      </div>

      <div className="adm-grid">
        <Bars title="Q13 Launch day" rows={charts.q10} palette="violet" multi />
        <Bars title="Count by Q1 class" rows={charts.byClass} palette="blue" />
      </div>

      <div className="adm-grid">
        <Bars title="Count by age band" rows={charts.byAge} palette="amber" />
        <Bars title="Count by city" rows={charts.byCity} palette="cyan" />
      </div>

      <div className="adm-grid">
        <Bars title="Device & source" rows={[...(charts.byDevice || []), ...(charts.bySrc || []).map(([k, v]) => [`src: ${k}`, v])]} palette="blue" multi />
        <section className="card" style={{ '--card-accent': PALETTES.cyan.accent }}>
          <div className="card-head">
            <h3><span className="dot" />Q6 "Other" brands ({otherBrands.length})</h3>
          </div>
          {otherBrands.length === 0 ? (
            <p className="muted small">No "Other" brand entries yet.</p>
          ) : (
            <div className="feedback-list">
              {otherBrands.map((b) => (
                <div className="feedback-item" key={b.id}>
                  <div>{b.text}</div>
                  <div className="feedback-meta">
                    <span>{b.q1}{b.city ? ` · ${b.city}` : ''}</span>
                    <span>{fmtDate(b.at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card" style={{ '--card-accent': PALETTES.rose.accent }}>
        <div className="card-head">
          <h3><span className="dot" />Open feedback ({feedbacks.length})</h3>
        </div>
        {feedbacks.length === 0 ? (
          <p className="muted small">No open-ended feedback yet.</p>
        ) : (
          <div className="feedback-list">
            {feedbacks.map((f) => (
              <div className="feedback-item" key={f.id}>
                <div>{f.text}</div>
                <div className="feedback-meta">
                  <span>{f.q1}{f.city ? ` · ${f.city}` : ''}</span>
                  <span>{fmtDate(f.at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function settingsQuotaPct(completed, quota) {
  if (!quota) return 0;
  return Math.round((completed / quota) * 100);
}

function ResponseDrawer({ response, index, total, onClose, onNav }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0) onNav(index - 1);
      if (e.key === 'ArrowRight' && index < total - 1) onNav(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, total, onClose, onNav]);

  if (!response) return null;
  const a = response.answers || {};
  const timingEntries = Object.entries(response.timings || {}).map(([k, ms]) => [
    STEP_LABELS[k] || k.toUpperCase(),
    Math.round((Number(ms) || 0) / 100) / 10,
  ]);
  const maxT = Math.max(1, ...timingEntries.map(([, s]) => s));
  const totalSec = totalTimingSec(response);
  const brandDiscount = typeof a.q5 === 'number' && typeof a.q11 === 'number' ? a.q5 - a.q11 : null;
  const brandsDisplay = Array.isArray(a.brands) && a.brands.length
    ? a.brands.map((b) => (b === 'Other' && a.brandsOther ? `Other (${a.brandsOther})` : b)).join(', ')
    : (a.brands || '—');

  return (
    <div className="adm-drawer-bg" onClick={onClose}>
      <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="adm-drawer-head">
          <div>
            <span className={`tag ${response.status}`}>{response.status}</span>{' '}
            {response.geared && <span className="tag geared">Geared</span>}{' '}
            {(response.flags || []).map((f) => <span className="tag flag" key={f}>{f}</span>)}
            <div className="mono muted" style={{ marginTop: 6 }}>{response.id}</div>
          </div>
          <div className="actions">
            <button type="button" className="reset-btn" disabled={index <= 0} onClick={() => onNav(index - 1)}>Prev</button>
            <button type="button" className="reset-btn" disabled={index >= total - 1} onClick={() => onNav(index + 1)}>Next</button>
            <button type="button" className="reset-btn" onClick={onClose}>Close</button>
          </div>
        </div>

        <section className="card" style={{ '--card-accent': PALETTES.cyan.accent }}>
          <div className="card-head"><h3><span className="dot" />Session & Metadata</h3></div>
          <dl className="adm-kv">
            <dt>Started</dt><dd>{fmtDate(response.startedAt)}</dd>
            <dt>Completed</dt><dd>{fmtDate(response.completedAt)}</dd>
            <dt>Total time spent</dt><dd><b>{fmtSec(totalSec)}</b></dd>
            <dt>Current / last step</dt><dd>{response.step || '—'}</dd>
            <dt>Device / Source</dt><dd>{response.device || '—'} · {response.src || 'direct'}</dd>
            <dt>Ride Class</dt><dd>{response.cls ? (CLASS_LABELS[response.cls] || response.cls) : '—'}</dd>
          </dl>
        </section>

        <section className="card" style={{ '--card-accent': PALETTES.amber.accent }}>
          <div className="card-head">
            <h3><span className="dot" />Time spent per screen ({fmtSec(totalSec)})</h3>
          </div>
          {timingEntries.length === 0 ? (
            <p className="muted small">No screen timings recorded.</p>
          ) : (
            timingEntries.map(([label, sec], i) => (
              <div className="brow" key={label}>
                <div className="blabel">
                  <span>{label}</span>
                  <span>{sec}s</span>
                </div>
                <div className="btrack">
                  <div style={{ width: `${(sec / maxT) * 100}%`, '--bar-fill': MULTI_FILLS[i % MULTI_FILLS.length] }} />
                </div>
              </div>
            ))
          )}
        </section>

        <section className="card" style={{ '--card-accent': PALETTES.violet.accent }}>
          <div className="card-head"><h3><span className="dot" />Answers</h3></div>
          <dl className="adm-kv">
            <dt>Q1 Ride</dt><dd>{a.q1 || '—'}</dd>
            <dt>Q2 Age / City</dt><dd>{a.age || '—'}{a.city ? ` · ${a.city}` : ''}</dd>
            <dt>Q3 Pre-reveal EV</dt><dd>{a.q3 ?? '—'}</dd>
            <dt>Q4 Off-put</dt><dd>{Array.isArray(a.q4) ? (a.q4.length ? a.q4.join(', ') : '—') : (a.q4 || '—')}</dd>
            <dt>Q5 Budget</dt><dd>{a.budget || '—'}</dd>
            <dt>Q6 Brands known</dt><dd>{brandsDisplay}</dd>
            <dt>Q7 Post-reveal EV</dt><dd>{a.q5 ?? '—'}</dd>
            <dt>Q8 Riding home</dt><dd>{a.q7 ? (Q7_LABELS[a.q7] || a.q7) : '—'}</dd>
            <dt>Q8b Petrol gone</dt><dd>{a.q7b ? (Q7B_LABELS[a.q7b] || a.q7b) : '—'}</dd>
            <dt>Q9 Switch mode</dt><dd>{a.q8 || '—'}</dd>
            <dt>Q10 Price ladder</dt>
            <dd>
              {response.q9?.start !== null && response.q9?.start !== undefined ? `Start +${inr(response.q9.start)}` : '—'}
              {(response.q9?.trail || []).length > 0 && (
                <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {response.q9.trail.map((t, idx) => (
                    <span className={`tag ${t.answer === 'Yes' ? 'completed' : 'flag'}`} key={idx}>
                      +{inr(t.price)}: {t.answer}
                    </span>
                  ))}
                </div>
              )}
            </dd>
            <dt>Q11 Big brand</dt><dd>{a.q11 ?? '—'}</dd>
            <dt>New-brand discount</dt><dd>{brandDiscount !== null ? `${brandDiscount > 0 ? '+' : ''}${brandDiscount}` : '—'}</dd>
            <dt>Q12 Trust builders</dt><dd>{Array.isArray(a.q12) ? (a.q12.length ? a.q12.join(', ') : '—') : (a.q12 || '—')}</dd>
            <dt>Q13 Launch</dt><dd>{a.q10 || '—'}</dd>
            <dt>Open text</dt><dd>{a.openText || '—'}</dd>
          </dl>
        </section>

        <section className="card" style={{ '--card-accent': PALETTES.blue.accent }}>
          <div className="card-head"><h3><span className="dot" />Option orders shown</h3></div>
          <dl className="adm-kv">
            <dt>Q4</dt><dd className="small muted">{(response.orders?.q4 || []).join(' | ') || '—'}</dd>
            <dt>Q6 Brands</dt><dd className="small muted">{(response.orders?.brands || []).join(' | ') || '—'}</dd>
            <dt>Q8 (db q7)</dt><dd className="small muted">{(response.orders?.q7 || []).join(' | ') || '—'}</dd>
            <dt>Q9 (db q8)</dt><dd className="small muted">{(response.orders?.q8 || []).join(' | ') || '—'}</dd>
            <dt>Q12</dt><dd className="small muted">{(response.orders?.q12 || []).join(' | ') || '—'}</dd>
          </dl>
        </section>
      </aside>
    </div>
  );
}

function ResponsesTab({ responses }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [rider, setRider] = useState('all');
  const [flag, setFlag] = useState('all');
  const [selectedIdx, setSelectedIdx] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (responses || []).filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (rider === 'geared' && !r.geared) return false;
      if (rider === 'other' && r.geared) return false;
      if (flag !== 'all' && !(r.flags || []).includes(flag)) return false;
      if (!q) return true;
      const q4Text = Array.isArray(r.answers?.q4) ? r.answers.q4.join(' ') : r.answers?.q4;
      const brandsText = Array.isArray(r.answers?.brands) ? r.answers.brands.join(' ') : r.answers?.brands;
      const q12Text = Array.isArray(r.answers?.q12) ? r.answers.q12.join(' ') : r.answers?.q12;
      const hay = [
        r.id, r.answers?.q1, r.answers?.city, q4Text, r.answers?.budget,
        brandsText, r.answers?.brandsOther, q12Text, r.answers?.q10, r.answers?.openText, r.src,
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [responses, search, status, rider, flag]);

  return (
    <>
      <div className="adm-filters">
        <input
          placeholder="Search ID, ride, city, budget, brands, launch, feedback..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setSelectedIdx(null); }}
        />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setSelectedIdx(null); }}>
          <option value="all">All statuses</option>
          <option value="completed">Completed</option>
          <option value="partial">Partial</option>
          <option value="started">Started</option>
        </select>
        <select value={rider} onChange={(e) => { setRider(e.target.value); setSelectedIdx(null); }}>
          <option value="all">All riders</option>
          <option value="geared">Geared petrol</option>
          <option value="other">Other / non-petrol</option>
        </select>
        <select value={flag} onChange={(e) => { setFlag(e.target.value); setSelectedIdx(null); }}>
          <option value="all">All flags</option>
          <option value="fast_under_60s">Under 60s</option>
          <option value="duplicate_phone">Duplicate phone</option>
          <option value="false_brand_claim">False brand claim</option>
        </select>
      </div>

      <p className="muted small" style={{ marginBottom: 10 }}>
        Showing {filtered.length} of {(responses || []).length} response(s). Click any row to inspect answers & per-screen time spent.
      </p>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Started</th>
              <th>Status</th>
              <th>Ride (Q1)</th>
              <th>Age / City</th>
              <th>Budget (Q5)</th>
              <th>Q3 → Q7 → Q11</th>
              <th>Q8 Choice</th>
              <th>Q13 Launch</th>
              <th>Time</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan="10" className="muted">No matching responses.</td></tr>
            ) : (
              filtered.map((r, idx) => {
                const a = r.answers || {};
                const tSec = totalTimingSec(r);
                return (
                  <tr
                    key={r.id}
                    className={`clickable${selectedIdx === idx ? ' selected' : ''}`}
                    onClick={() => setSelectedIdx(idx)}
                  >
                    <td>{fmtDate(r.startedAt)}</td>
                    <td><span className={`tag ${r.status}`}>{r.status}</span></td>
                    <td>
                      {a.q1 || '—'}{' '}
                      {r.geared && <span className="tag geared">Geared</span>}
                    </td>
                    <td>{a.age || '—'}{a.city ? ` · ${a.city}` : ''}</td>
                    <td>{a.budget || '—'}</td>
                    <td>{a.q3 ?? '—'} → {a.q5 ?? '—'} → {a.q11 ?? '—'}</td>
                    <td>{a.q7 || '—'}</td>
                    <td>{a.q10 || '—'}</td>
                    <td><b>{fmtSec(tSec)}</b></td>
                    <td>
                      {(r.flags || []).length === 0
                        ? <span className="muted">—</span>
                        : r.flags.map((f) => <span className="tag flag" key={f} style={{ marginRight: 4 }}>{f}</span>)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedIdx !== null && (
        <ResponseDrawer
          response={filtered[selectedIdx]}
          index={selectedIdx}
          total={filtered.length}
          onClose={() => setSelectedIdx(null)}
          onNav={(nextIdx) => setSelectedIdx(nextIdx)}
        />
      )}
    </>
  );
}

function ContactsTab({ contacts, onExportContacts, busy }) {
  const [search, setSearch] = useState('');
  const [intent, setIntent] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (contacts || []).filter((c) => {
      if (intent !== 'all' && c.q10 !== intent) return false;
      if (!q) return true;
      const hay = [c.name, c.phone, c.email, c.city, c.q1, c.responseId, c.q10].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [contacts, search, intent]);

  return (
    <>
      <div className="adm-filters">
        <input
          placeholder="Search name, phone, email, city, response ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={intent} onChange={(e) => setIntent(e.target.value)}>
          <option value="all">All Q13 intents</option>
          {Q10_OPTIONS.filter((o) => o !== 'Nothing').map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        <button type="button" className="pill accent" disabled={!!busy} onClick={onExportContacts}>
          {busy === 'contacts' ? 'Exporting...' : 'Export contacts CSV'}
        </button>
      </div>

      <p className="muted small" style={{ marginBottom: 10 }}>
        Showing {filtered.length} of {(contacts || []).length} consented contact(s) from <span className="mono">contacts_v3</span>.
      </p>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>Email</th>
              <th>Intent (Q13)</th>
              <th>Ride / City</th>
              <th>Consented</th>
              <th>Response ID</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan="7" className="muted">No contacts recorded yet.</td></tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.responseId}>
                  <td><b>{c.name || <span className="muted">—</span>}</b></td>
                  <td>
                    {c.phone ? <a className="link-clean" href={`tel:${c.phone}`}>{c.phone}</a> : <span className="muted">—</span>}
                    {c.duplicatePhone && <span className="tag flag" style={{ marginLeft: 6 }}>dup</span>}
                  </td>
                  <td>{c.email ? <a className="link-clean" href={`mailto:${c.email}`}>{c.email}</a> : <span className="muted">—</span>}</td>
                  <td>{c.q10 ? <span className="tag intent">{c.q10}</span> : '—'}</td>
                  <td>{c.q1 || '—'}{c.city ? ` · ${c.city}` : ''}</td>
                  <td>{fmtDate(c.consentAt)}</td>
                  <td className="mono muted">{c.responseId}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SettingsTab({
  settings, setSettings, stepsText, setStepsText, completedCount,
  archiveCount, busy, onSave, onArchive,
}) {
  const setVal = (cls, k, v) => {
    setSettings((prev) => ({
      ...prev,
      values: {
        ...prev.values,
        [cls]: { ...prev.values[cls], [k]: v === '' ? '' : Number(v) },
      },
    }));
  };

  return (
    <div className="adm-grid">
      <section className="card" style={{ '--card-accent': PALETTES.cyan.accent }}>
        <div className="card-head"><h3><span className="dot" />Survey Controls</h3></div>
        <label className="field"><span>Quota (completes)</span>
          <input
            type="number"
            min="1"
            value={settings.quota}
            onChange={(e) => setSettings({ ...settings, quota: e.target.value === '' ? '' : Number(e.target.value) })}
          />
        </label>
        <p className="muted small">{completedCount} of {settings.quota || 0} completed</p>
        <label className="consent">
          <input
            type="checkbox"
            checked={settings.paused}
            onChange={(e) => setSettings({ ...settings, paused: e.target.checked })}
          />
          <span>Pause survey (blocks new starts & incomplete resumes)</span>
        </label>
        <label className="field"><span>Q10 price steps (comma separated, lowest first)</span>
          <input value={stepsText} onChange={(e) => setStepsText(e.target.value)} />
        </label>
        <button type="button" className="cta" disabled={!!busy} onClick={onSave}>
          {busy === 'save' ? 'Saving...' : 'Save settings'}
        </button>
      </section>

      <section className="card" style={{ '--card-accent': PALETTES.violet.accent }}>
        <div className="card-head"><h3><span className="dot" />Values by Q1 Class & Archive</h3></div>
        <div className="vrow vhead">
          <span>Class</span>
          <span>P (Rs)</span>
          <span>A (km)</span>
          <span>B (Rs)</span>
          <span>C (kg)</span>
        </div>
        {Object.keys(CLASS_LABELS).map((cls) => (
          <div className="vrow" key={cls}>
            <span>{CLASS_LABELS[cls]}</span>
            {['P', 'A', 'B', 'C'].map((k) => (
              <input
                key={k}
                type="number"
                aria-label={`${CLASS_LABELS[cls]} ${k}`}
                placeholder={k}
                value={settings.values[cls]?.[k] ?? ''}
                onChange={(e) => setVal(cls, k, e.target.value)}
              />
            ))}
          </div>
        ))}
        <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <p className="muted small" style={{ marginBottom: 10 }}>
            Move all live responses to <span className="mono">archive_v3</span> without deleting them ({archiveCount} archived).
          </p>
          <button type="button" className="pill" disabled={!!busy} onClick={onArchive}>
            {busy === 'archive' ? 'Archiving...' : `Archive live responses (${archiveCount} archived)`}
          </button>
        </div>
      </section>
    </div>
  );
}

function Dashboard({ data, loadErr, onRefresh, onUnauthorized, onLogout }) {
  const [tab, setTab] = useState('overview');
  const [settings, setSettings] = useState(data?.settings || DEFAULT_SETTINGS);
  const [stepsText, setStepsText] = useState((data?.settings?.q9Steps || DEFAULT_SETTINGS.q9Steps).join(', '));
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    if (data?.settings) {
      setSettings(data.settings);
      setStepsText((data.settings.q9Steps || []).join(', '));
    }
  }, [data]);

  const handleErr = (err, fallback) => {
    if (err.status === 401) {
      onUnauthorized();
      return;
    }
    setMsg({ type: 'err', text: err.message || fallback });
  };

  const summary = data?.summary || {
    started: 0, completed: 0, partial: 0, avgMin: 0, under60s: 0,
    gearedCount: 0, duplicatePhone: 0, contactsCount: 0, archiveCount: 0,
  };
  const charts = data?.charts || {};

  const save = async () => {
    if (busy) return;
    const parsedSteps = stepsText
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((x) => !Number.isNaN(x) && x >= 0)
      .sort((a, b) => a - b);

    setBusy('save');
    setMsg({ type: '', text: '' });
    try {
      const res = await saveAdminSettings({ ...settings, q9Steps: parsedSteps });
      if (res.settings) {
        setSettings(res.settings);
        setStepsText(res.settings.q9Steps.join(', '));
      }
      setMsg({ type: 'ok', text: 'Settings saved.' });
      await onRefresh();
    } catch (err) {
      handleErr(err, 'Could not save settings.');
    } finally {
      setBusy('');
    }
  };

  const exportCsv = async (type) => {
    if (busy) return;
    setBusy(type);
    setMsg({ type: '', text: '' });
    try {
      await downloadAdminCsv(type);
    } catch (err) {
      handleErr(err, `Could not export ${type} CSV.`);
    } finally {
      setBusy('');
    }
  };

  const archive = async () => {
    if (busy) return;
    if (!window.confirm('Move all current responses to the archive? Nothing is deleted.')) return;
    setBusy('archive');
    setMsg({ type: '', text: '' });
    try {
      const res = await archiveAdminResponses();
      setMsg({ type: 'ok', text: `Archived ${res.archived} response(s).` });
      await onRefresh();
    } catch (err) {
      handleErr(err, 'Could not archive responses.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="shell admin">
      <header className="admin-head">
        <div className="admin-brand">
          <img className="mark small" src="/logo.png" alt="ARYS" width="30" height="40" />
          <span>Rider Survey V3 · Analytics</span>
        </div>
        <button type="button" className="reset-btn" onClick={onLogout}>Log out</button>
      </header>
      <main>
        <div className="admin-top-bar">
          <h1>Survey V3 {settings.paused && <span className="badge">Paused</span>}</h1>
          <div className="actions">
            <button type="button" className="pill accent" disabled={!!busy} onClick={() => exportCsv('answers')}>
              {busy === 'answers' ? 'Exporting...' : 'Export answers CSV'}
            </button>
            <button type="button" className="pill accent" disabled={!!busy} onClick={() => exportCsv('contacts')}>
              {busy === 'contacts' ? 'Exporting...' : 'Export contacts CSV'}
            </button>
            <button type="button" className="pill" disabled={!!busy} onClick={onRefresh}>Refresh</button>
          </div>
        </div>

        <nav className="adm-tabs" aria-label="Admin sections">
          <button type="button" className={`adm-tab${tab === 'overview' ? ' on' : ''}`} onClick={() => setTab('overview')}>
            Overview
          </button>
          <button type="button" className={`adm-tab${tab === 'responses' ? ' on' : ''}`} onClick={() => setTab('responses')}>
            Responses <span className="cnt">{(data?.responses || []).length}</span>
          </button>
          <button type="button" className={`adm-tab${tab === 'contacts' ? ' on' : ''}`} onClick={() => setTab('contacts')}>
            Contacts <span className="cnt">{(data?.contacts || []).length}</span>
          </button>
          <button type="button" className={`adm-tab${tab === 'settings' ? ' on' : ''}`} onClick={() => setTab('settings')}>
            Settings
          </button>
        </nav>

        {loadErr && <p className="err">{loadErr}</p>}
        {msg.text && <p className={msg.type === 'err' ? 'err' : 'ok-note'}>{msg.text}</p>}

        {tab === 'overview' && <OverviewTab data={data} summary={summary} charts={charts} />}
        {tab === 'responses' && <ResponsesTab responses={data?.responses || []} />}
        {tab === 'contacts' && (
          <ContactsTab
            contacts={data?.contacts || []}
            onExportContacts={() => exportCsv('contacts')}
            busy={busy}
          />
        )}
        {tab === 'settings' && (
          <SettingsTab
            settings={settings}
            setSettings={setSettings}
            stepsText={stepsText}
            setStepsText={setStepsText}
            completedCount={summary.completed}
            archiveCount={summary.archiveCount}
            busy={busy}
            onSave={save}
            onArchive={archive}
          />
        )}
      </main>
    </div>
  );
}
