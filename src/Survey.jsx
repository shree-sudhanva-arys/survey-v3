import { useCallback, useEffect, useRef, useState } from 'react';
import {
  STEPS, TOTAL_QUESTIONS, PROGRESS, QUESTION_LABELS, Q1_OPTIONS, CITIES,
  Q4_OPTIONS, Q4_LAST, BUDGET_OPTIONS, BRAND_OPTIONS, BRAND_OTHER, BRAND_NONE,
  Q7_OPTIONS, Q7_LAST, Q7B_OPTIONS, Q8_OPTIONS, Q12_OPTIONS, Q10_OPTIONS,
  CONSENT_TEXT, DEFAULT_SETTINGS,
} from './config.js';
import {
  getDeviceId, getDraftId, setDraftId, isDone, markDone, clearLocalSurveyState,
} from './lib/store.js';
import {
  initSurvey, startSurvey, queueProgress, flushProgress, completeSurvey, resetSurvey,
} from './lib/api.js';
import { shuffle, inr, lakh, deviceType } from './lib/util.js';

const NO_BACK = ['intro', 'q1', 'reveal', 'thanks'];

function Logo({ className = 'mark' }) {
  return <img className={className} src="/logo.png" alt="ARYS" width="118" height="160" />;
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function Choice({ options, value, onPick, isDisabled }) {
  return (
    <div className="choices">
      {options.map((o) => {
        const id = typeof o === 'string' ? o : o.id;
        const label = typeof o === 'string' ? o : (o.label ?? o.id);
        const on = Array.isArray(value) ? value.includes(id) : value === id;
        const disabled = isDisabled ? isDisabled(id, on) : false;
        return (
          <button key={id} type="button" disabled={disabled} className={'pill' + (on ? ' on' : '')} onClick={() => onPick(id)}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

function CityPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const list = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    list.current?.scrollIntoView({ block: 'nearest' });
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="dd" ref={wrap}>
      <button type="button" className="dd-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {value || 'Choose a city'}
      </button>
      {open && (
        <ul className="dd-list" role="listbox" ref={list}>
          {CITIES.map((c) => (
            <li key={c} role="option" aria-selected={value === c} className={value === c ? 'on' : ''}
              onClick={() => { onChange(c); setOpen(false); }}>
              {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Scale({ value, onPick, lo, hi }) {
  return (
    <>
      <div className="scale">
        {Array.from({ length: 11 }, (_, i) => (
          <button key={i} type="button" className={'pill num' + (value === i ? ' on' : '')} onClick={() => onPick(i)}>
            {i}
          </button>
        ))}
      </div>
      <div className="scale-ends">
        <span>0 {lo}</span>
        <span>10 {hi}</span>
      </div>
    </>
  );
}

export default function Survey() {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [gate, setGate] = useState(null);
  const [r, setR] = useState(null);
  const [step, setStep] = useState('intro');
  const [starting, setStarting] = useState(false);
  const [startErr, setStartErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [resetting, setResetting] = useState(false);
  const rRef = useRef(null);
  const enteredAt = useRef(Date.now());
  const hp = useRef('');
  const nextHandler = useRef(null);
  const navTimer = useRef(null);
  const canTestReset = import.meta.env.DEV || new URLSearchParams(window.location.search).get('test') === '1';

  const handleResetTest = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      if (navTimer.current) {
        clearTimeout(navTimer.current);
        navTimer.current = null;
      }
      await resetSurvey(getDeviceId());
    } catch (err) {
      console.warn('Reset request failed:', err.message);
    } finally {
      clearLocalSurveyState();
      rRef.current = null;
      setR(null);
      setGate(null);
      setStep('intro');
      setStartErr('');
      setSubmitErr('');
      setResetting(false);
      load();
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    try {
      if (isDone()) {
        setGate('done');
        return;
      }
      const deviceId = getDeviceId();
      const draftId = getDraftId();
      const data = await initSurvey(deviceId, draftId);
      if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
      if (data.gate) {
        if (data.gate === 'done') markDone(draftId || 'done');
        setGate(data.gate);
      } else if (data.resume) {
        const resumed = data.resume.step === 'q6' ? { ...data.resume, step: 'q7' } : data.resume;
        setDraftId(resumed.id);
        rRef.current = resumed;
        setR(resumed);
        setStep(resumed.step || 'q1');
        enteredAt.current = Date.now();
      }
    } catch (err) {
      setLoadErr(err.message || 'Could not load survey. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Flush any debounced partial saves if the rider leaves or backgrounds the tab.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushProgress();
    };
    const onPageHide = () => flushProgress();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  const syncRemote = useCallback((doc, patch, immediate = false) => {
    if (!doc || hp.current) return;
    queueProgress({
      id: doc.id,
      deviceId: doc.deviceId,
      website: hp.current,
      patch,
    }, immediate);
  }, []);

  // Close out time on the current screen and add it to the response.
  const closeTiming = (cur) => {
    const t = Date.now() - enteredAt.current;
    enteredAt.current = Date.now();
    return { ...cur.timings, [step]: (cur.timings[step] || 0) + t };
  };

  const update = useCallback((patch, immediate = false) => {
    const cur = rRef.current;
    if (!cur) return;
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    rRef.current = next;
    setR(next);
    syncRemote(next, patch, immediate);
  }, [syncRemote]);

  const go = (to, patch = {}) => {
    const cur = rRef.current;
    const reached = cur.reached.includes(to) ? cur.reached : [...cur.reached, to];
    const timings = closeTiming(cur);
    const fullPatch = { ...patch, timings, step: to, reached };
    const next = { ...cur, ...fullPatch, updatedAt: Date.now() };
    rRef.current = next;
    setR(next);
    setStep(to);
    window.scrollTo(0, 0);
    syncRemote(next, fullPatch, true);
  };

  const advance = (patch = {}, answers = {}) => {
    const cur = rRef.current;
    const to = STEPS[STEPS.indexOf(step) + 1];
    const status = cur.status === 'started' && step !== 'q1' ? 'partial' : cur.status;
    go(to, { ...patch, status, answers: { ...cur.answers, ...answers } });
  };

  const setAnswer = (key, val) => {
    const cur = rRef.current;
    update({ answers: { ...cur.answers, [key]: val } });
  };

  const pickAndGo = (key, val, patch = {}) => {
    const cur = rRef.current;
    const answers = { ...cur.answers, [key]: val };
    const next = { ...cur, ...patch, answers, updatedAt: Date.now() };
    rRef.current = next;
    setR(next);
    if (navTimer.current) clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => {
      navTimer.current = null;
      advance({ ...patch }, { [key]: val });
    }, 180);
  };

  const back = () => {
    if (navTimer.current) {
      clearTimeout(navTimer.current);
      navTimer.current = null;
    }
    const cur = rRef.current;
    if (step === 'q9' && cur.q9.trail.length > 0) {
      update({ q9: { ...cur.q9, trail: cur.q9.trail.slice(0, -1) } }, true);
      return;
    }
    const to = STEPS[STEPS.indexOf(step) - 1];
    go(to);
  };

  // Block browser Back while on the reveal page.
  useEffect(() => {
    if (step !== 'reveal') return undefined;
    window.history.pushState(null, '', window.location.href);
    const onPop = () => window.history.pushState(null, '', window.location.href);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [step]);

  // Enter moves on.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
      if (nextHandler.current) {
        e.preventDefault();
        nextHandler.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Build and persist an option order once per screen, reuse on back/resume.
  const orderFor = (key, build) => {
    const cur = rRef.current;
    if (cur.orders[key]) return cur.orders[key];
    const order = build();
    queueMicrotask(() => update({ orders: { ...rRef.current.orders, [key]: order } }));
    return order;
  };

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setStartErr('');
    try {
      const params = new URLSearchParams(window.location.search);
      const res = await startSurvey({
        deviceId: getDeviceId(),
        src: params.get('src') || '',
        device: deviceType(),
        website: hp.current,
      });
      const fresh = res.response;
      if (!hp.current) setDraftId(fresh.id);
      rRef.current = fresh;
      setR(fresh);
      enteredAt.current = Date.now();
      setStep('q1');
      window.scrollTo(0, 0);
    } catch (err) {
      if (err.code === 'paused' || err.code === 'done' || err.code === 'limited') {
        if (err.code === 'done') markDone(getDraftId() || 'done');
        setGate(err.code);
      } else {
        setStartErr(err.message || 'Could not start survey. Please try again.');
      }
    } finally {
      setStarting(false);
    }
  };

  const finish = async (contact) => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitErr('');
    try {
      const cur = rRef.current;
      const timings = closeTiming(cur);
      const reached = cur.reached.includes('thanks') ? cur.reached : [...cur.reached, 'thanks'];
      const res = await completeSurvey({
        id: cur.id,
        deviceId: cur.deviceId,
        website: hp.current,
        patch: {
          answers: cur.answers,
          q9: cur.q9,
          orders: cur.orders,
          timings,
          reached,
        },
        contact,
      });
      if (!hp.current) markDone(cur.id);
      const doneDoc = res.response || { ...cur, status: 'completed', step: 'thanks', reached, timings };
      rRef.current = doneDoc;
      setR(doneDoc);
      setStep('thanks');
      window.scrollTo(0, 0);
    } catch (err) {
      console.error('[survey submit error]', err);
      if (err.code === 'done') {
        markDone(getDraftId() || 'done');
        setGate('done');
      } else {
        setSubmitErr(err.message || 'Could not submit survey. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetProp = canTestReset ? { onReset: handleResetTest, resetting } : {};

  if (loading) return <Shell footer {...resetProp}><Msg title="Loading..." body="" /></Shell>;
  if (loadErr) {
    return (
      <Shell footer {...resetProp}>

        <div className="grow" />
        <h1>Connection error</h1>
        <p className="muted">{loadErr}</p>
        <button type="button" className="cta" onClick={load}>Retry</button>
      </Shell>
    );
  }
  if (gate === 'done') return <Shell footer {...resetProp}><Msg title="You've already answered." body="One response per device. Thank you." /></Shell>;
  if (gate === 'paused') return <Shell footer {...resetProp}><Msg title="This survey is paused." body="Please check back soon." /></Shell>;
  if (gate === 'limited') return <Shell footer {...resetProp}><Msg title="Too many attempts." body="Please try again in an hour." /></Shell>;

  const cls = r?.cls || '150-200';
  const vals = settings.values[cls] || settings.values['150-200'];
  const progress = ((PROGRESS[step] ?? 0) / TOTAL_QUESTIONS) * 100;
  const showBack = r && !NO_BACK.includes(step);

  nextHandler.current = null;

  let body = null;
  const a = r?.answers || {};

  if (step === 'intro') {
    nextHandler.current = start;
    body = (
      <>

        <div className="grow" />
        <h1>{TOTAL_QUESTIONS} questions. 4 minutes. We're building this for you.</h1>
        {startErr && <p className="err">{startErr}</p>}
        <button className="cta" disabled={starting} onClick={start}>
          {starting ? 'Starting...' : 'Start Survey'}
        </button>
        <div className="grow" />
      </>
    );
  }

  if (step === 'q1') {
    body = (
      <>
        <h1>What do you ride right now?</h1>
        <Choice
          options={Q1_OPTIONS}
          value={a.q1}
          onPick={(id) => {
            const o = Q1_OPTIONS.find((x) => x.id === id);
            pickAndGo('q1', id, { geared: o.geared, cls: o.cls });
          }}
        />
      </>
    );
  }

  if (step === 'q2') {
    const age = a.age ?? '';
    const n = Number(age);
    const valid = age !== '' && Number.isInteger(n) && n >= 16 && n <= 80;
    const next = () => valid && advance({}, { age: n, city: a.city || '' });
    nextHandler.current = next;
    body = (
      <>
        <h1>Quick one: your age, and where you live.</h1>
        <label className="field">
          <span>Age</span>
          <input type="number" inputMode="numeric" min="16" max="80" value={age} placeholder="16 to 80"
            onChange={(e) => setAnswer('age', e.target.value)} autoFocus />
        </label>
        {age !== '' && !valid && <p className="err">Enter an age between 16 and 80.</p>}
        <div className="field">
          <span>City (optional)</span>
          <CityPicker value={a.city || ''} onChange={(c) => setAnswer('city', c)} />
        </div>
        <button className="cta" disabled={!valid} onClick={next}>OK</button>
      </>
    );
  }

  if (step === 'q3') {
    body = (
      <>
        <h1>Your next bike: how likely is it to be electric?</h1>
        <Scale value={a.q3} onPick={(v) => pickAndGo('q3', v)} lo="never" hi="definitely" />
      </>
    );
  }

  if (step === 'q4') {
    const order = orderFor('q4', () => [...shuffle(Q4_OPTIONS), Q4_LAST]);
    const selected = Array.isArray(a.q4) ? a.q4 : (a.q4 ? [a.q4] : []);
    const atMax = selected.length >= 3 && !selected.includes(Q4_LAST);
    const toggle = (id) => {
      let nextList;
      if (id === Q4_LAST) {
        nextList = selected.includes(Q4_LAST) ? [] : [Q4_LAST];
      } else {
        const clean = selected.filter((x) => x !== Q4_LAST);
        if (clean.includes(id)) nextList = clean.filter((x) => x !== id);
        else if (clean.length < 3) nextList = [...clean, id];
        else return;
      }
      setAnswer('q4', nextList);
    };
    const next = () => selected.length > 0 && advance({}, { q4: selected });
    nextHandler.current = next;
    body = (
      <>
        <h1>Be honest. What puts you off electric bikes?</h1>
        <p className="muted small" style={{ marginTop: -20, marginBottom: 20 }}>
          Pick up to 3 ({selected.length}/3)
        </p>
        <Choice
          options={order}
          value={selected}
          isDisabled={(id, on) => atMax && !on && id !== Q4_LAST}
          onPick={toggle}
        />
        <button type="button" className="cta" disabled={selected.length === 0} onClick={next}>OK</button>
      </>
    );
  }

  if (step === 'budget') {
    body = (
      <>
        <h1>What's your budget for your next bike, on-road?</h1>
        <Choice options={BUDGET_OPTIONS} value={a.budget} onPick={(id) => pickAndGo('budget', id)} />
      </>
    );
  }

  if (step === 'brands') {
    const order = orderFor('brands', () => [...shuffle(BRAND_OPTIONS), BRAND_OTHER, BRAND_NONE]);
    const selected = Array.isArray(a.brands) ? a.brands : [];
    const hasOther = selected.includes(BRAND_OTHER);
    const otherText = a.brandsOther || '';
    const toggle = (id) => {
      if (id === BRAND_NONE) {
        const nextList = selected.includes(BRAND_NONE) ? [] : [BRAND_NONE];
        update({ answers: { ...a, brands: nextList, brandsOther: '' } });
        return;
      }
      const clean = selected.filter((x) => x !== BRAND_NONE);
      const nextList = clean.includes(id) ? clean.filter((x) => x !== id) : [...clean, id];
      const nextOther = nextList.includes(BRAND_OTHER) ? otherText : '';
      update({ answers: { ...a, brands: nextList, brandsOther: nextOther } });
    };
    const canContinue = selected.length > 0 && (!hasOther || otherText.trim().length > 0);
    const next = () => {
      if (!canContinue) return;
      advance({}, { brands: selected, brandsOther: hasOther ? otherText.trim() : '' });
    };
    nextHandler.current = next;
    body = (
      <>
        <h1>Which electric motorcycle brands do you know?</h1>
        <p className="muted small" style={{ marginTop: -20, marginBottom: 20 }}>
          Tick all that apply
        </p>
        <Choice options={order} value={selected} onPick={toggle} />
        {hasOther && (
          <label className="field" style={{ marginTop: 18 }}>
            <span>Other brand</span>
            <input
              value={otherText}
              maxLength={120}
              placeholder="Type brand name"
              onChange={(e) => setAnswer('brandsOther', e.target.value)}
              autoFocus
            />
          </label>
        )}
        <button type="button" className="cta" disabled={!canContinue} onClick={next}>OK</button>
      </>
    );
  }

  if (step === 'reveal') {
    nextHandler.current = () => advance();
    body = (
      <div className="reveal">
        <h1>Now a different kind of electric motorcycle.</h1>
        <p>Pull the clutch. Drop the gear. Let go, and the bike hits.</p>
        <p>The surge, the shifts and the engine braking you love on a geared bike. Fully electric, instant torque, no fuel.</p>
        <p>Clutch and gears are two separate switches. Keep both, keep one, or switch both off and just twist and go.</p>
        <p>Same price as a plain electric bike. Same warranty.</p>
        <button className="cta" onClick={() => advance()}>Continue</button>
      </div>
    );
  }

  if (step === 'q5') {
    body = (
      <>
        <h1>Would this be your next bike at {lakh(vals.P)} on-road?</h1>
        <Scale value={a.q5} onPick={(v) => pickAndGo('q5', v)} lo="no chance" hi="definitely" />
      </>
    );
  }

  if (step === 'q7') {
    const order = orderFor('q7', () => [...shuffle(Q7_OPTIONS.map((o) => o.id)), 'none']);
    const all = [...Q7_OPTIONS, Q7_LAST];
    const list = order.map((id) => all.find((o) => o.id === id));
    body = (
      <>
        <h1>Same budget. Which one are you riding home?</h1>
        <Choice
          options={list}
          value={a.q7}
          onPick={(id) => {
            if (navTimer.current) {
              clearTimeout(navTimer.current);
              navTimer.current = null;
            }
            if (id === 'petrol') {
              update({ answers: { ...a, q7: id } }, true);
            } else {
              const { q7b, ...rest } = a;
              const next = { ...rRef.current, answers: { ...rest, q7: id }, updatedAt: Date.now() };
              rRef.current = next;
              setR(next);
              navTimer.current = setTimeout(() => {
                navTimer.current = null;
                advance({}, { q7: id });
              }, 180);
            }
          }}
        />
        {a.q7 === 'petrol' && (
          <div className="followup">
            <h2>Petrol's gone. Now which one?</h2>
            <Choice
              options={Q7B_OPTIONS}
              value={a.q7b}
              onPick={(id) => {
                if (navTimer.current) clearTimeout(navTimer.current);
                const next = { ...rRef.current, answers: { ...a, q7: 'petrol', q7b: id }, updatedAt: Date.now() };
                rRef.current = next;
                setR(next);
                navTimer.current = setTimeout(() => {
                  navTimer.current = null;
                  advance({}, { q7: 'petrol', q7b: id });
                }, 180);
              }}
            />
          </div>
        )}
      </>
    );
  }

  if (step === 'q8') {
    const order = orderFor('q8', () => shuffle(Q8_OPTIONS));
    body = (
      <>
        <h1>Your bike, your rules. How would you run it?</h1>
        <Choice options={order} value={a.q8} onPick={(id) => pickAndGo('q8', id)} />
      </>
    );
  }

  if (step === 'q9') {
    const steps = settings.q9Steps;
    const q9 = r.q9;
    let start9 = q9.start;
    if (start9 === null) {
      const pool = steps.slice(1, -1);
      start9 = pool[Math.floor(Math.random() * pool.length)];
      queueMicrotask(() => update({ q9: { ...rRef.current.q9, start: start9 } }));
    }
    const nextIdx = (price, ans) => steps.indexOf(price) + (ans === 'Yes' ? 1 : -1);
    let price = start9;
    if (q9.trail.length === 1) {
      const t = q9.trail[0];
      price = steps[nextIdx(t.price, t.answer)];
    }
    const answer = (ans) => {
      if (navTimer.current) {
        clearTimeout(navTimer.current);
        navTimer.current = null;
      }
      const trail = [...q9.trail, { price, answer: ans }];
      const base = { ...rRef.current.q9, start: start9, trail };
      if (trail.length === 1) {
        const ni = nextIdx(price, ans);
        if (ni >= 0 && ni < steps.length) {
          update({ q9: base }, true);
          return;
        }
      }
      const next = { ...rRef.current, q9: base, updatedAt: Date.now() };
      rRef.current = next;
      setR(next);
      navTimer.current = setTimeout(() => {
        navTimer.current = null;
        advance({ q9: base });
      }, 180);
    };
    body = (
      <>
        <h1>Say it cost more than a plain electric bike. Still in at +{inr(price)}?</h1>
        <div className="choices row">
          <button className="pill" onClick={() => answer('Yes')}>Yes</button>
          <button className="pill" onClick={() => answer('No')}>No</button>
        </div>
      </>
    );
  }

  if (step === 'q11') {
    body = (
      <>
        <h1>Same bike, same price. But it's from a big two-wheeler brand you already know. How likely would you buy it?</h1>
        <Scale value={a.q11} onPick={(v) => pickAndGo('q11', v)} lo="no chance" hi="definitely" />
      </>
    );
  }

  if (step === 'q12') {
    const order = orderFor('q12', () => shuffle(Q12_OPTIONS));
    const selected = Array.isArray(a.q12) ? a.q12 : [];
    const atMax = selected.length >= 3;
    const toggle = (id) => {
      let nextList;
      if (selected.includes(id)) nextList = selected.filter((x) => x !== id);
      else if (selected.length < 3) nextList = [...selected, id];
      else return;
      setAnswer('q12', nextList);
    };
    const next = () => selected.length > 0 && advance({}, { q12: selected });
    nextHandler.current = next;
    body = (
      <>
        <h1>What would make you comfortable buying from a company you don't know?</h1>
        <p className="muted small" style={{ marginTop: -20, marginBottom: 20 }}>
          Pick up to 3 ({selected.length}/3)
        </p>
        <Choice
          options={order}
          value={selected}
          isDisabled={(id, on) => atMax && !on}
          onPick={toggle}
        />
        <button type="button" className="cta" disabled={selected.length === 0} onClick={next}>OK</button>
      </>
    );
  }

  if (step === 'q10') {
    body = <Q10 key="q10" a={a} setAnswer={(k, v) => update({ answers: { ...rRef.current.answers, [k]: v } }, true)}
      submitting={submitting} submitErr={submitErr}
      onDone={(contact) => {
        finish(contact);
      }} setNext={(fn) => { nextHandler.current = fn; }} />;
  }

  if (step === 'thanks') {
    body = <Thanks r={r} update={update} />;
  }

  // The last answer on q10 for "Nothing" should complete the survey, not advance blindly.
  const isHero = step === 'intro' || step === 'thanks';
  return (
    <Shell
      onBack={showBack ? back : null}
      progress={isHero ? undefined : progress}
      label={QUESTION_LABELS[step] || ''}
      footer={isHero}
      topAlign={step === 'q2'}
      {...resetProp}
    >
      {body}
      <input className="hp" tabIndex={-1} autoComplete="new-password" aria-hidden="true" name="arys_hp_field"
        data-lpignore="true" data-1p-ignore="true"
        onChange={(e) => { hp.current = e.target.value; }} />
    </Shell>
  );
}

function Q10({ a, setAnswer, onDone, setNext, submitting, submitErr }) {
  const [c, setC] = useState({ name: '', phone: '', email: '', consent: false });
  const [err, setErr] = useState('');
  const nothingTimer = useRef(null);
  const picked = a.q10;
  const wantsContact = picked && picked !== 'Nothing';
  const submit = () => {
    if (!picked || submitting) return;
    const phone = c.phone.replace(/\D/g, '').slice(-10);
    const any = c.name.trim() || c.phone.trim() || c.email.trim();
    if (c.phone.trim() && phone.length !== 10) return setErr('Enter a 10-digit phone number.');
    if (c.email.trim() && !/^\S+@\S+\.\S+$/.test(c.email.trim())) return setErr('Enter a valid email.');
    if (any && !c.consent) return setErr('Tick the box to share your details.');
    setErr('');
    onDone(any ? { name: c.name.trim(), phone: c.phone.trim() ? phone : '', email: c.email.trim(), consentAt: new Date().toISOString() } : null);
  };
  setNext(wantsContact ? submit : null);
  const shownErr = err || submitErr;
  return (
    <>
      <h1>If this launched tomorrow, what would you do?</h1>
      <Choice
        options={Q10_OPTIONS}
        value={picked}
        onPick={(id) => {
          if (submitting) return;
          if (nothingTimer.current) {
            clearTimeout(nothingTimer.current);
            nothingTimer.current = null;
          }
          setAnswer('q10', id);
          if (id === 'Nothing') {
            nothingTimer.current = setTimeout(() => {
              nothingTimer.current = null;
              onDone(null);
            }, 180);
          }
        }}
      />
      {!wantsContact && shownErr && <p className="err">{shownErr}</p>}
      {wantsContact && (
        <div className="followup">
          <label className="field"><span>Name</span>
            <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoComplete="name" /></label>
          <label className="field"><span>Phone</span>
            <input value={c.phone} inputMode="tel" onChange={(e) => setC({ ...c, phone: e.target.value })} autoComplete="tel" /></label>
          <label className="field"><span>Email</span>
            <input value={c.email} type="email" onChange={(e) => setC({ ...c, email: e.target.value })} autoComplete="email" /></label>
          <label className="consent">
            <input type="checkbox" checked={c.consent} onChange={(e) => setC({ ...c, consent: e.target.checked })} />
            <span>{CONSENT_TEXT}</span>
          </label>
          {shownErr && <p className="err">{shownErr}</p>}
          <button type="button" className="cta" disabled={submitting} onClick={submit}>
            {submitting ? 'Saving...' : 'Done'}
          </button>
        </div>
      )}
    </>
  );
}

function Thanks({ r, update }) {
  const [text, setText] = useState(r?.answers?.openText || '');
  const [sent, setSent] = useState(false);
  const send = () => {
    update({ answers: { ...(r?.answers || {}), openText: text.trim() } }, true);
    setSent(true);
  };
  return (
    <>

      <div className="grow" />
      <h1>Thank You!</h1>
      {sent ? (
        <p className="muted">Got it. You can close this page.</p>
      ) : (
        <>
          <label className="field">
            <span>Anything that would stop you buying it?</span>
            <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" className="cta" onClick={send}>Send</button>
        </>
      )}
    </>
  );
}

function Msg({ title, body }) {
  return (
    <>

      <div className="grow" />
      <h1>{title}</h1>
      {body && <p className="muted">{body}</p>}
    </>
  );
}

const Footer = () => (
  <footer><p className="footer">
    <span>© 2026</span>
    <Logo className="footer-logo" />
    <span>All rights reserved.</span>
  </p></footer>
);

function Shell({ children, onBack, progress, label, footer = false, topAlign = false, onReset, resetting = false }) {
  return (
    <div className="shell">
      <div className="top">
        {onBack ? (
          <button type="button" className="back" onClick={onBack} aria-label="Back"><BackIcon /></button>
        ) : (
          <span className="back-space" />
        )}
        {progress !== undefined && (
          <div className="prog">
            <div className="track">
              <div className="fill" style={{ width: progress + '%' }}><i /></div>
            </div>
            <div className="plabel">{label || '\u00a0'}</div>
          </div>
        )}
      </div>
      <main className={topAlign ? 'top-align' : ''}>{children}</main>
      {footer && <Footer />}
      {onReset && (
        <div className="test-bar">
          <button type="button" className="reset-btn" disabled={resetting} onClick={onReset}>
            {resetting ? 'Clearing...' : 'Clear test data'}
          </button>
        </div>
      )}
    </div>
  );
}