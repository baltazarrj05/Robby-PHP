// Robby background worker: keeps the recording, stores macros, and plays them back.

const DEFAULTS = { timeout: 15000, stepDelay: 500 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- storage helpers ----------------
async function getRec() { return (await chrome.storage.local.get('rec')).rec || null; }
async function setRec(rec) { await chrome.storage.local.set({ rec }); }
async function getMacros() { return (await chrome.storage.local.get('macros')).macros || {}; }
async function setMacros(macros) { await chrome.storage.local.set({ macros }); }

// serialise writes so fast clicks don't overwrite each other
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.catch(() => {}).then(fn));

async function broadcastRec(tabId, rec) {
  const msg = {
    type: 'rec:state',
    recording: !!(rec && rec.active && rec.tabId === tabId),
    samples: rec ? rec.samples : {},
    count: rec ? rec.steps.length : 0,
  };
  try { await chrome.tabs.sendMessage(tabId, msg); } catch (e) { /* tab without content script */ }
}

async function setBadge(text, color) {
  await chrome.action.setBadgeText({ text });
  if (color) await chrome.action.setBadgeBackgroundColor({ color });
}

// ---------------- recording ----------------
async function startRecording({ tabId, name, samples }) {
  const tab = await chrome.tabs.get(tabId);
  const rec = {
    active: true,
    tabId,
    name: name || 'New task',
    samples: samples || {},
    steps: [{ type: 'navigate', url: tab.url, desc: 'Open start page' }],
  };
  // replace sample value inside the start URL too
  for (const [k, v] of Object.entries(rec.samples)) if (v) rec.steps[0].url = rec.steps[0].url.split(v).join(`{{${k}}}`);
  await setRec(rec);
  await setBadge('REC', '#ef4444');
  await broadcastRec(tabId, rec);
}

function sameTarget(a, b) {
  return a && b && a.css === b.css && a.dyn === b.dyn;
}

async function addStep(tabId, step) {
  const rec = await getRec();
  if (!rec || !rec.active || rec.tabId !== tabId) return;
  const last = rec.steps[rec.steps.length - 1];
  if (step.type === 'type' && last && last.type === 'type' && sameTarget(last.locator, step.locator)) {
    last.value = step.value; // merge repeated typing into one field
  } else {
    rec.steps.push(step);
  }
  await setRec(rec);
  await broadcastRec(tabId, rec);
}

async function stopRecording(save) {
  const rec = await getRec();
  if (!rec) return null;
  await setRec(null);
  await setBadge('');
  await broadcastRec(rec.tabId, null);
  if (!save || rec.steps.length <= 1) return null;
  const macros = await getMacros();
  const id = 'm' + Date.now();
  const variables = Object.keys(rec.samples).filter(Boolean);
  macros[id] = {
    id,
    name: rec.name,
    variables: variables.length ? variables : ['PPT'],
    steps: rec.steps,
    timeout: DEFAULTS.timeout,
    stepDelay: DEFAULTS.stepDelay,
    created: new Date().toISOString(),
  };
  await setMacros(macros);
  chrome.storage.local.set({ lastMacro: id });
  return id;
}

// record URLs typed into the address bar during a recording
chrome.webNavigation.onCommitted.addListener(async (d) => {
  if (d.frameId !== 0) return;
  if (!['typed', 'auto_bookmark', 'generated', 'keyword'].includes(d.transitionType)) return;
  enqueue(async () => {
    const rec = await getRec();
    if (!rec || !rec.active || rec.tabId !== d.tabId) return;
    let url = d.url;
    for (const [k, v] of Object.entries(rec.samples)) if (v) url = url.split(v).join(`{{${k}}}`);
    rec.steps.push({ type: 'navigate', url, desc: 'Go to URL' });
    await setRec(rec);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  enqueue(async () => {
    const rec = await getRec();
    if (rec && rec.tabId === tabId) await stopRecording(true);
  });
});

// ---------------- playback ----------------
let run = { running: false };
let abortRun = false;

function publishRun(patch) {
  run = { ...run, ...patch };
  chrome.storage.session.set({ run }).catch(() => {});
  chrome.runtime.sendMessage({ type: 'run:update', run }).catch(() => {});
}

function subst(str, vars) {
  if (typeof str !== 'string') return str;
  return str.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
}

async function waitForTabLoaded(tabId, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return;
    await sleep(200);
  }
}

function describeStep(step, vars) {
  const d = subst(step.desc || '', vars);
  switch (step.type) {
    case 'click': return `Click "${d}"`;
    case 'type': return `Type "${subst(step.value, vars)}" into "${d}"`;
    case 'select': return `Choose "${subst(step.optionText || step.value, vars)}" in "${d}"`;
    case 'key': return `Press ${[step.ctrl && 'Ctrl', step.alt && 'Alt', step.shift && 'Shift', step.key].filter(Boolean).join('+')}`;
    case 'navigate': return `Open ${subst(step.url, vars)}`;
    case 'wait': return `Wait ${step.ms} ms`;
    case 'waitFor': return `Wait for "${d}"`;
    default: return step.type;
  }
}

async function execStep(tabId, step, vars, macro) {
  if (step.type === 'navigate') {
    await chrome.tabs.update(tabId, { url: subst(step.url, vars) });
    await sleep(300);
    await waitForTabLoaded(tabId);
    return;
  }
  if (step.type === 'wait') { await sleep(Number(step.ms) || 1000); return; }

  const timeout = Number(step.timeout) || Number(macro.timeout) || DEFAULTS.timeout;
  const end = Date.now() + timeout;
  let lastErr = '';
  while (Date.now() < end) {
    if (abortRun) throw new Error('Stopped');
    try {
      const found = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        func: pageStep,
        args: [step, vars, 'find'],
      });
      const hits = found.filter((r) => r.result && r.result.found).sort((a, b) => b.result.score - a.result.score);
      if (hits.length) {
        if (step.type === 'waitFor') return;
        const [res] = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [hits[0].frameId] },
          func: pageStep,
          args: [step, vars, 'act'],
        });
        if (res && res.result && res.result.ok) return;
        lastErr = (res && res.result && res.result.error) || 'action failed';
      }
    } catch (e) {
      lastErr = e.message; // page navigating, frame gone, etc. -> retry
    }
    await sleep(300);
  }
  if (step.optional) return;
  throw new Error(`Could not ${describeStep(step, vars).toLowerCase()} (waited ${timeout / 1000}s)${lastErr ? ' – ' + lastErr : ''}`);
}

async function runMacro({ tabId, macroId, rows }) {
  const macros = await getMacros();
  const macro = macros[macroId];
  if (!macro) throw new Error('Task not found');
  abortRun = false;
  const results = [];
  publishRun({ running: true, macroName: macro.name, row: 0, totalRows: rows.length, step: 0, totalSteps: macro.steps.length, message: 'Starting…', error: null, results });
  await setBadge('RUN', '#2563eb');
  try {
    for (let r = 0; r < rows.length; r++) {
      const vars = {};
      macro.variables.forEach((n, i) => (vars[n] = (rows[r][i] ?? '').trim()));
      const label = Object.values(vars).join(', ');
      try {
        for (let s = 0; s < macro.steps.length; s++) {
          if (abortRun) throw new Error('Stopped');
          const step = macro.steps[s];
          if (step.disabled) continue;
          publishRun({ row: r + 1, step: s + 1, message: `[${label}] ${describeStep(step, vars)}` });
          await execStep(tabId, step, vars, macro);
          const delay = step.delayAfter != null && step.delayAfter !== '' ? Number(step.delayAfter) : Number(macro.stepDelay ?? DEFAULTS.stepDelay);
          await sleep(delay);
        }
        results.push({ value: label, ok: true });
      } catch (e) {
        results.push({ value: label, ok: false, error: `Step ${run.step}: ${e.message}` });
        publishRun({ results });
        if (abortRun || macro.stopOnError !== false) throw e;
      }
      publishRun({ results });
    }
    publishRun({ running: false, message: `Done ✔ ${results.filter((x) => x.ok).length}/${rows.length} completed`, results });
  } catch (e) {
    publishRun({ running: false, error: e.message, message: e.message === 'Stopped' ? 'Stopped by you' : `Failed at step ${run.step}: ${e.message}`, results });
  } finally {
    await setBadge('');
  }
}

// Runs INSIDE the web page (must be self-contained: no outside variables).
function pageStep(step, vars, mode) {
  const sub = (s) => (typeof s === 'string' ? s.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);
  const norm = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/"/g, '\\"'));
  const qsa = (sel, root = document) => { try { return [...root.querySelectorAll(sel)]; } catch (e) { return []; } };
  const labelOf = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria) return norm(aria);
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((e) => e.innerText).join(' ');
      if (norm(t)) return norm(t);
    }
    if (el.labels && el.labels.length) return norm(el.labels[0].innerText);
    return norm(el.placeholder || el.title || '');
  };
  const CLICKABLE = 'button,a,input,select,textarea,label,summary,[role=button],[role=menuitem],[role=tab],[role=option],[role=link],[role=checkbox],[role=radio],[role=gridcell],[role=row],[role=treeitem],[onclick]';

  function locate(loc) {
    if (!loc) return window === window.top ? { el: document.activeElement || document.body, score: 1 } : null;
    const pick = (els, idx) => { const v = els.filter(visible); return v.length ? v[Math.min(idx || 0, v.length - 1)] : null; };
    const text = sub(loc.text);
    const label = sub(loc.label);
    const byText = () => {
      if (!text) return null;
      const pool = qsa(loc.tag && loc.tag !== '*' ? loc.tag : CLICKABLE).filter(visible);
      return pool.find((e) => norm(e.innerText || e.value) === text) ||
        (loc.tag === '*' || !loc.tag ? qsa('body *').filter(visible).filter((e) => norm(e.innerText) === text).pop() : null) ||
        pool.find((e) => norm(e.innerText || e.value).includes(text));
    };
    const byLabel = () => {
      if (!label) return null;
      const pool = qsa(loc.tag && loc.tag !== '*' ? loc.tag : 'input,textarea,select,[contenteditable=true],button,[role]').filter(visible);
      return pool.find((e) => labelOf(e) === label) || pool.find((e) => labelOf(e).toLowerCase().includes(label.toLowerCase()));
    };
    const strategies = [];
    if (loc.textHasVar) strategies.push(['text', byText, 9]);
    if (loc.dyn) strategies.push(['dyn', () => {
      let els = qsa(`[data-dyn-controlname="${esc(loc.dyn)}"]`);
      if (loc.dynSub) els = els.map((e) => (e.matches(loc.dynSub) ? e : e.querySelector(loc.dynSub))).filter(Boolean);
      if (text && els.filter(visible).length > 1) {
        const t = els.filter(visible).find((e) => norm(e.innerText || e.value) === text);
        if (t) return t;
      }
      return pick(els, loc.dynIndex);
    }, 8]);
    if (loc.attr) strategies.push(['attr', () => pick(qsa(`[${loc.attr[0]}="${esc(loc.attr[1])}"]`)), 8]);
    if (loc.id) strategies.push(['id', () => { const e = document.getElementById(loc.id); return visible(e) ? e : null; }, 7]);
    if (loc.name) strategies.push(['name', () => pick(qsa(`${loc.tag || ''}[name="${esc(loc.name)}"]`)), 6]);
    if (label) strategies.push(['label', byLabel, 5]);
    if (text && !loc.textHasVar) strategies.push(['text', byText, 4]);
    if (loc.css) strategies.push(['css', () => pick(qsa(loc.css)), 3]);
    for (const [, fn, score] of strategies) {
      const el = fn();
      if (el) return { el, score };
    }
    return null;
  }

  const hit = locate(step.locator);
  const usable = hit && !(hit.el.disabled || hit.el.getAttribute('aria-disabled') === 'true') ;
  if (mode === 'find') return { found: !!(hit && (usable || step.type === 'waitFor')), score: hit ? hit.score : 0 };
  if (!hit) return { ok: false, error: 'element disappeared' };
  const el = hit.el;

  const fire = (type, init = {}) => {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, ...init };
    const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    return el.dispatchEvent(new Ctor(type, opts));
  };
  const setValue = (v) => {
    if (el.isContentEditable) { el.focus(); el.innerText = v; el.dispatchEvent(new InputEvent('input', { bubbles: true })); return; }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  try {
    if (step.type !== 'key') el.scrollIntoView({ block: 'center', inline: 'center' });
    switch (step.type) {
      case 'click': {
        fire('pointerover'); fire('mouseover');
        fire('pointerdown'); fire('mousedown');
        if (el.focus) el.focus({ preventScroll: true });
        fire('pointerup'); fire('mouseup');
        fire('click');
        return { ok: true };
      }
      case 'type': {
        el.focus();
        setValue(sub(step.value));
        el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' }));
        return { ok: true };
      }
      case 'select': {
        const want = sub(step.value);
        const wantText = sub(step.optionText);
        const opt = [...el.options].find((o) => o.value === want) || [...el.options].find((o) => norm(o.text) === wantText);
        if (!opt) return { ok: false, error: `option "${wantText || want}" not found` };
        setValue(opt.value);
        return { ok: true };
      }
      case 'key': {
        const target = step.locator ? el : document.activeElement || document.body;
        if (step.locator && target.focus && document.activeElement !== target) target.focus();
        const init = { bubbles: true, cancelable: true, key: step.key, code: step.code, keyCode: step.keyCode, which: step.keyCode, ctrlKey: !!step.ctrl, altKey: !!step.alt, shiftKey: !!step.shift, metaKey: !!step.meta };
        const notCancelled = target.dispatchEvent(new KeyboardEvent('keydown', init));
        if (step.key === 'Enter') target.dispatchEvent(new KeyboardEvent('keypress', init));
        target.dispatchEvent(new KeyboardEvent('keyup', init));
        if (notCancelled) {
          // imitate the browser's default action for a few keys
          if (step.key === 'Enter' && target.form && target.tagName === 'INPUT') {
            if (target.form.requestSubmit) target.form.requestSubmit(); else target.form.submit();
          } else if (step.key === 'Enter' && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
            target.click();
          } else if (step.key === 'Tab') {
            const f = qsa('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])').filter((e) => visible(e) && !e.disabled);
            const i = f.indexOf(target);
            const next = f[(i + (step.shift ? -1 : 1) + f.length) % f.length];
            if (next) next.focus();
          }
        }
        return { ok: true };
      }
      default:
        return { ok: false, error: 'unknown step type ' + step.type };
    }
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ---------------- messages ----------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case 'rec:status': {
        const rec = await getRec();
        const tabId = sender.tab && sender.tab.id;
        return {
          recording: !!(rec && rec.active && (tabId == null || rec.tabId === tabId)),
          samples: rec ? rec.samples : {},
          count: rec ? rec.steps.length : 0,
          name: rec ? rec.name : '',
          tabId: rec ? rec.tabId : null,
        };
      }
      case 'rec:start': return enqueue(() => startRecording(msg));
      case 'rec:step': return enqueue(() => addStep(sender.tab && sender.tab.id, msg.step));
      case 'rec:stop': return enqueue(() => stopRecording(msg.save));
      case 'run:start': {
        if (run.running) return { error: 'Already running' };
        runMacro(msg).catch((e) => publishRun({ running: false, message: e.message, error: e.message }));
        return { ok: true };
      }
      case 'run:stop': abortRun = true; return { ok: true };
      case 'run:status': return run;
    }
  })().then(sendResponse, (e) => sendResponse({ error: e.message }));
  return true;
});
