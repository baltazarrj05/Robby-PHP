importScripts('shared.js', 'templates.js');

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
  if (!Robby.allowed(tab.url)) throw new Error('Recording only works on Dynamics 365 pages (https://….dynamics.com).');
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
  await setBadge('REC', '#D92D20');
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
  if (d.frameId !== 0 || !Robby.allowed(d.url)) return;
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

let showSteps = true; // animate pointer/highlight and show the status bar in the page

function publishRun(patch) {
  run = { ...run, ...patch };
  chrome.storage.session.set({ run }).catch(() => {});
  chrome.runtime.sendMessage({ type: 'run:update', run }).catch(() => {});
  if (run.tabId != null && showSteps) {
    const last = (run.results || [])[(run.results || []).length - 1];
    chrome.tabs.sendMessage(run.tabId, {
      type: 'play:status',
      run: { running: run.running, row: run.row, totalRows: run.totalRows, step: run.step, totalSteps: run.totalSteps, message: run.message, error: run.error, last },
    }, { frameId: 0 }).catch(() => {});
  }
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
  const d = subst(step.desc || (step.locator && (step.locator.label || step.locator.text)) || '', vars);
  switch (step.type) {
    case 'click': return step.locator && step.locator.row ? `Click "${d || 'link'}" in the row with ${subst(step.locator.row, vars)}` : `Click "${d}"`;
    case 'type': return `Type "${subst(step.value, vars)}" into "${d}"`;
    case 'select': return `Choose "${subst(step.optionText || step.value, vars)}" in "${d}"`;
    case 'toggle': return `Set "${d}" to ${step.value === false || step.value === 'false' ? 'No' : 'Yes'}`;
    case 'key': return `Press ${[step.ctrl && 'Ctrl', step.alt && 'Alt', step.shift && 'Shift', step.key].filter(Boolean).join('+')}`;
    case 'navigate': return `Open ${subst(step.url, vars)}`;
    case 'wait': return `Wait ${step.ms} ms`;
    case 'waitTitle': return /[(?]/.test(step.pattern || '') && step.desc ? `Wait for the ${subst(step.desc, vars)} to open` : `Wait for the "${subst(step.pattern, vars).replace(/^\^/, '')}" page to open`;
    case 'waitFor': return step.pattern ? `Wait for text "${subst(step.pattern, vars)}"` : `Wait for "${d}"`;
    case 'capture': return `Read ${step.saveAs || 'result'}${step.pattern ? ` ("${step.pattern}")` : ` from "${d}"`}`;
    case 'check': if (step.test === 'valueNot') return `Check "${d}" is ${(step.values || []).join(' / ')}`;
      if (step.test === 'title') return /[(?]/.test(step.pattern || '') && step.desc ? `Check the ${subst(step.desc, vars)} is open` : `Check the "${subst(step.pattern, vars).replace(/^\^/, '')}" page is open`;
      return `Check ${step.test === 'textVisible' ? `page shows "${subst(step.pattern, vars)}"` : step.test === 'textMissing' ? `page shows "${subst(step.pattern, vars)}"` : step.test === 'varEmpty' || step.test === 'varFilled' ? `${step.var} ${step.test === 'varEmpty' ? 'is empty' : 'is filled in'}` : `"${d}"`}`;
    default: return step.type;
  }
}

// run pageStep in every frame and return the results that found something, best first
async function inFrames(tabId, step, vars, mode) {
  const res = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: pageStep, args: [step, vars, mode] });
  const hits = res.filter((r) => r.result && r.result.found).sort((a, b) => (b.result.score || 0) - (a.result.score || 0));
  hits.disabled = res.some((r) => r.result && r.result.disabled);
  return hits;
}

// poll until fn returns a non-null value or time runs out
async function poll(timeout, fn) {
  const end = Date.now() + timeout;
  let lastErr = '';
  while (true) {
    if (abortRun) throw new Error('Stopped');
    try {
      const v = await fn();
      if (v != null) return { value: v };
    } catch (e) { lastErr = e.message; }
    if (Date.now() >= end) return { timedOut: true, lastErr };
    await sleep(250);
  }
}

async function execStep(tabId, step, vars, macro, prev) {
  const timeout = Number(step.timeout) || (step.optional ? 5000 : Number(macro.timeout) || DEFAULTS.timeout);

  if (step.type === 'navigate') {
    const url = subst(step.url, vars);
    if (!Robby.allowed(url)) throw new Error(`Blocked for safety: this extension only opens Dynamics 365 pages (https://….dynamics.com), not ${url}`);
    await chrome.tabs.update(tabId, { url });
    await sleep(300);
    await waitForTabLoaded(tabId);
    return;
  }
  if (step.type === 'wait') { await sleep(Number(step.ms) || 1000); return; }

  // ---- wait until the tab title shows the next page has opened ----
  if (step.type === 'waitTitle') {
    let re;
    try { re = new RegExp(subst(step.pattern, vars), 'i'); } catch (e) { re = new RegExp(subst(step.pattern, vars).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
    const r = await poll(timeout, async () => (re.test((await chrome.tabs.get(tabId)).title || '') ? true : null));
    if (r.timedOut && !step.optional) throw new Error(step.message ? `${subst(step.message, vars)} (waited ${timeout / 1000}s)` : `The "${subst(step.pattern, vars).replace(/^\^/, '')}" page did not open (waited ${timeout / 1000}s)`);
    return;
  }

  // ---- read text / value into a variable (e.g. the wave number) ----
  if (step.type === 'capture' || (step.type === 'waitFor' && step.pattern)) {
    const mode = step.pattern ? 'text' : 'read';
    const r = await poll(timeout, async () => {
      const hits = await inFrames(tabId, step, vars, mode);
      return hits.length ? hits[0].result.value : null;
    });
    if (r.timedOut) {
      if (step.optional) return step.type === 'capture' ? { missed: true } : undefined;
      throw new Error(`Could not ${describeStep(step, vars)} (waited ${timeout / 1000}s)`);
    }
    return step.type === 'capture' ? { capture: r.value } : undefined;
  }

  // ---- if / skip logic ----
  if (step.type === 'check') {
    const t = Number(step.timeout) || 4000;
    const wanted = (step.values || []).map((v) => subst(String(v), vars).trim().toLowerCase());
    let cond;
    if (step.test === 'title') {
      let re;
      try { re = new RegExp(subst(step.pattern, vars), 'i'); } catch (e) { re = /$^/; }
      cond = re.test((await chrome.tabs.get(tabId)).title || '');
    } else if (step.test === 'varEmpty') cond = !String(vars[step.var] || '').trim();
    else if (step.test === 'varFilled') cond = !!String(vars[step.var] || '').trim();
    else if (step.test === 'valueNot') {
      // keep reading the field until it shows one of the wanted values; condition = it never did
      let lastSeen = null;
      const r = await poll(t, async () => {
        const hits = await inFrames(tabId, step, vars, 'read');
        if (!hits.length) return null;
        const raw = String(hits[0].result.value || '').trim();
        lastSeen = raw;
        const v = raw.toLowerCase();
        return wanted.some((w) => v === w || v.startsWith(w + ' ')) ? 'yes' : null;
      });
      cond = r.timedOut;
      if (cond && step.then === 'fail') {
        throw new Error(subst(step.message || 'Check failed', vars) + (lastSeen != null ? ` – it shows "${lastSeen}"` : ` – could not find "${(step.locator && step.locator.label) || 'the field'}" on screen`));
      }
    } else {
      const mode = step.test === 'textVisible' || step.test === 'textMissing' ? 'text' : 'read';
      const r = await poll(t, async () => {
        const hits = await inFrames(tabId, step, vars, mode);
        if (!hits.length) return null;
        if (step.test === 'valueIn') {
          const v = String(hits[0].result.value || '').trim().toLowerCase();
          // F&O shows "DHL-DHLN" or "DHL-DHLN DHL Next Day"
          return wanted.some((w) => v === w || v.startsWith(w + ' ') || v.startsWith(w + ':')) ? 'yes' : 'no';
        }
        return 'yes';
      });
      const seen = !r.timedOut && r.value === 'yes';
      cond = step.test === 'missing' || step.test === 'textMissing' ? !seen : seen;
    }
    if (!cond) return;
    if (step.then === 'stop') return { stop: true };
    if (step.then === 'fail') throw new Error(subst(step.message || 'Check failed', vars));
    return { skip: Number(step.count) || 1 };
  }

  // ---- click / type / select / toggle / key ----
  let info = null;
  let greyed = false;
  const started = Date.now();
  let retabbed = false;
  const prevIsTab = prev && prev.type === 'click' && prev.locator && (prev.locator.role === 'tab' || /\btab$/i.test(prev.desc || ''));
  const r = await poll(timeout, async () => {
    const hits = await inFrames(tabId, step, vars, 'find');
    if (!hits.length) {
      greyed = hits.disabled;
      // F&O sometimes ignores a tab click while busy: click the tab once more
      if (prevIsTab && !retabbed && Date.now() - started > 6000) {
        retabbed = true;
        try { await execStep(tabId, prev, vars, macro); } catch (e) { /* keep waiting for the button */ }
      }
      return null;
    }
    if (step.type === 'waitFor') return true;
    const frameId = hits[0].frameId;
    // real mouse/keyboard (like Claude in Chrome) for the main page; simulated events otherwise
    if (wantReal && dbgTab !== tabId && (await dbgAttach(tabId))) await sleep(500);
    const real = dbgTab === tabId && frameId === 0 && ['click', 'type', 'toggle', 'key'].includes(step.type);
    const [res] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: pageStep, args: [step, vars, real ? 'prep' : 'act', { show: showSteps }] });
    const out = res && res.result;
    if (!out || !out.ok) throw new Error((out && out.error) || 'action failed');
    if (real && !out.skip) {
      if (!Robby.allowed((await chrome.tabs.get(tabId)).url)) { await dbgDetach(); throw new Error('The tab left Dynamics 365 – stopped for safety'); }
      await realAction(step, vars, out);
    }
    info = { ...(out.info || {}), how: real ? 'real' : 'simulated' };
    return true;
  });
  if (r.timedOut && !step.optional) {
    if (greyed) throw new Error(`Could not ${describeStep(step, vars)}: it is on screen but greyed out (waited ${timeout / 1000}s)`);
    if (step.message) throw new Error(`${subst(step.message, vars)} (waited ${timeout / 1000}s)`);
    throw new Error(`Could not ${describeStep(step, vars)} (waited ${timeout / 1000}s)${r.lastErr ? ' – ' + r.lastErr : ''}`);
  }
  return info ? { info } : undefined;
}

// ---------------- real mouse & keyboard (Chrome DevTools input, trusted events) ----------------
let dbgTab = null;
let wantReal = false;
chrome.debugger.onDetach.addListener((src) => { if (src.tabId === dbgTab) dbgTab = null; });
async function dbgAttach(tabId) {
  if (dbgTab === tabId) return true;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!Robby.allowed(tab.url)) return false; // never take control of a non-Dynamics tab
    await chrome.debugger.attach({ tabId }, '1.3');
    dbgTab = tabId;
    return true;
  } catch (e) {
    if (/already attached/i.test(e.message)) { dbgTab = tabId; return true; }
    return false;
  }
}
async function dbgDetach() {
  if (dbgTab == null) return;
  const t = dbgTab;
  dbgTab = null;
  try { await chrome.debugger.detach({ tabId: t }); } catch (e) { /* already gone */ }
}
const cdp = (method, params) => chrome.debugger.sendCommand({ tabId: dbgTab }, method, params);

async function realClick(x, y) {
  // move onto the element and rest briefly first, like a person does
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - 6, y: y - 4 });
  await sleep(60);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(150);
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(70);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}
async function realKey(k, commands) {
  const mods = (k.alt ? 1 : 0) | (k.ctrl ? 2 : 0) | (k.meta ? 4 : 0) | (k.shift ? 8 : 0);
  const plain = !k.ctrl && !k.alt && !k.meta;
  const text = k.key === 'Enter' ? '\r' : k.key.length === 1 && plain ? k.key : undefined;
  const code = k.code || (k.key.length === 1 ? 'Key' + k.key.toUpperCase() : k.key);
  const vk = k.keyCode || ({ Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, ArrowDown: 40, ArrowUp: 38, F2: 113, F5: 116 }[k.key]) || (k.key.length === 1 ? k.key.toUpperCase().charCodeAt(0) : 0);
  const base = { key: k.key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods };
  await cdp('Input.dispatchKeyEvent', { ...base, type: text ? 'keyDown' : 'rawKeyDown', text, unmodifiedText: text, commands });
  await cdp('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
}
async function realAction(step, vars, p) {
  if (step.type === 'click' || step.type === 'toggle') return realClick(p.x, p.y);
  if (step.type === 'key') return realKey(step);
  if (step.type === 'type') {
    const text = subst(step.value, vars);
    const inField = (mode) => chrome.scripting.executeScript({ target: { tabId: dbgTab, frameIds: [0] }, func: pageStep, args: [step, vars, mode] }).then(([r]) => (r && r.result) || {});
    const typeIt = async () => {
      await sleep(120);
      // a dropdown/lookup from the previous field can swallow the click: put the cursor in this field ourselves
      await inField('focus');
      await realKey({ key: 'a', code: 'KeyA', keyCode: 65, ctrl: true }, ['selectAll']);
      if (text) await cdp('Input.insertText', { text });
      else await realKey({ key: 'Delete' });
      await sleep(200);
      return String((await inField('readField')).value ?? '');
    };
    await realClick(p.x, p.y);
    const same = (v) => v.trim().toLowerCase() === text.trim().toLowerCase();
    let v = await typeIt();
    if (!same(v)) v = await typeIt(); // one retry
    if (!same(v)) throw new Error(`"${subst(step.desc || '', vars)}" shows "${v}" instead of "${text}" – stopped so nothing wrong gets saved`);
  }
}

async function addHistory(entry) {
  const { history = [] } = await chrome.storage.local.get('history');
  history.unshift({ time: new Date().toISOString(), ...entry });
  await chrome.storage.local.set({ history: history.slice(0, 1000) });
}

// jobs: [{ macroId, line }]
// When a step fails: screenshot + what was visible, so the problem can be seen afterwards
async function diagnose(tabId) {
  const out = {};
  try {
    const tab = await chrome.tabs.get(tabId);
    out.url = tab.url;
    out.title = tab.title;
    if (tab.active) {
      const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 60 });
      const shotId = 's' + Date.now();
      const { shots = {} } = await chrome.storage.local.get('shots');
      shots[shotId] = shot;
      const keep = Object.keys(shots).sort().slice(-30);
      await chrome.storage.local.set({ shots: Object.fromEntries(keep.map((k) => [k, shots[k]])) });
      out.shotId = shotId;
    }
  } catch (e) { /* ignore */ }
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        return [...document.querySelectorAll('button,[role=tab],[role=button],[role=menuitem],a,[role=link]')]
          .filter(vis).map((e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim())
          .filter((t) => t && t.length < 40);
      },
    });
    out.seen = [...new Set(res.flatMap((r) => r.result || []))].slice(0, 80);
  } catch (e) { /* ignore */ }
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        return [...document.querySelectorAll('[role=alert],[role=status],[class*="messageBar" i],[class*="message-bar" i],[class*="notification" i],[class*="infolog" i]')]
          .filter(vis).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter((t) => t && t.length < 400);
      },
    });
    out.messages = [...new Set(res.flatMap((r) => r.result || []))].slice(0, 10);
  } catch (e) { /* ignore */ }
  return out;
}

// Steps after which starting again from the top would repeat something that can't be undone.
// A run of these tasks that fails later than this step can be resumed from the failed step instead.
const COMMIT_STEP = { 'so-manual-pps': 'Generate picking list', 'to-bybox-pps': 'Generate picking list', 'to-manual-pps': 'Generate picking list', 'closing-po': 'Confirm' };
const isTabClick = (x) => !!x && x.type === 'click' && !!x.locator && (x.locator.role === 'tab' || /\btab$/i.test(x.desc || ''));
function commitIndex(macro) {
  const t = COMMIT_STEP[macro.templateId];
  return t ? macro.steps.findIndex((x) => x.type === 'click' && x.locator && x.locator.text === t) : -1;
}

async function runJobs({ tabId, jobs, startAt }) {
  const macros = await getMacros();
  abortRun = false;
  const results = [];
  const prefs = await chrome.storage.local.get(['showSteps', 'realInput']);
  showSteps = prefs.showSteps !== false;
  wantReal = prefs.realInput !== false;
  if (wantReal && (await dbgAttach(tabId))) await sleep(500); // let the "debugging" bar settle
  publishRun({ tabId, running: true, macroName: '', row: 0, totalRows: jobs.length, step: 0, totalSteps: 0, message: 'Starting…', error: null, results });
  await setBadge('RUN', '#5B3EA6');
  let stopAll = false;
  try {
    for (let r = 0; r < jobs.length && !stopAll; r++) {
      const job = jobs[r];
      const macro = macros[job.macroId];
      if (!macro) { results.push({ value: job.line, task: '?', ok: false, error: 'Task not found' }); continue; }
      const vars = Robby.parseLine(job.line, macro);
      // resuming: bring back what the first try had read off the screen (e.g. the TO number)
      if (job.vars && typeof job.vars === 'object') for (const [k, v] of Object.entries(job.vars)) if (typeof v === 'string' && !(k in vars && vars[k])) vars[k] = v;
      const captured = {};
      const trace = [];
      const first = r === 0 && startAt ? startAt : 0;
      if (first) trace.push(`(resumed from step ${first + 1})`);
      let lastRun = first ? macro.steps.slice(0, first).reverse().find((x) => !x.disabled) || null : null;
      let at = first;
      publishRun({ macroName: macro.name, row: r + 1, step: 0, totalSteps: macro.steps.length });
      let entry;
      try {
        for (let s = first; s < macro.steps.length; s++) {
          if (abortRun) throw new Error('Stopped');
          at = s;
          const step = macro.steps[s];
          if (step.disabled) continue;
          publishRun({ step: s + 1, message: `[${job.line}] ${describeStep(step, vars)}` });
          const out = await execStep(tabId, step, vars, macro, lastRun);
          lastRun = step;
          const i = out && out.info;
          trace.push(`${s + 1}. ${describeStep(step, vars)}${i ? ` → ${i.how} ${i.tag}${i.text ? ` "${i.text}"` : ''}${i.label ? ` [${i.label}]` : ''}` : ''}${out && out.skip ? ` → skipped next ${out.skip}` : ''}`);
          if (out && out.capture != null) {
            const key = step.saveAs || 'RESULT';
            captured[key] = out.capture;
            vars[key] = out.capture;
          }
          if (out && out.missed) {
            captured[step.saveAs || 'RESULT'] = 'not seen on screen – check F&O';
            trace[trace.length - 1] += ' → not seen on screen';
          }
          if (out && out.stop) break;
          if (out && out.skip) s += out.skip;
          const delay = step.delayAfter != null && step.delayAfter !== '' ? Number(step.delayAfter) : Number(macro.stepDelay ?? DEFAULTS.stepDelay);
          if (delay) await sleep(delay);
        }
        entry = { value: job.line, task: macro.name, ok: true, captured, trace };
      } catch (e) {
        entry = { value: job.line, task: macro.name, ok: false, error: `Step ${run.step}: ${e.message}`, captured, trace };
        const ci = commitIndex(macro);
        if (ci >= 0 && at > ci) {
          // start from the tab click just before the failed button (clicking a tab again is harmless)
          let from = at;
          for (let k = at - 1; k > ci; k--) { const x = macro.steps[k]; if (x.disabled) continue; if (isTabClick(x)) from = k; break; }
          at = from;
          const keep = {};
          for (const [k, v] of Object.entries(vars)) if (typeof v === 'string') keep[k] = v;
          Object.assign(entry, { macroId: macro.id, resumeAt: at, passed: macro.steps[ci].locator.text, vars: keep, rev: macro.rev || 1, nSteps: macro.steps.length });
        }
        if (e.message !== 'Stopped') Object.assign(entry, await diagnose(tabId));
        if (abortRun || macro.stopOnError !== false) stopAll = true;
      }
      entry.id = `${Date.now()}-${r}`;
      results.push(entry);
      publishRun({ results });
      await addHistory(entry);
    }
    const okN = results.filter((x) => x.ok).length;
    const failed = results.find((x) => !x.ok);
    publishRun({
      running: false,
      error: failed ? failed.error : null,
      message: abortRun ? 'Stopped by you' : failed ? `Stopped: ${failed.value} – ${failed.error}` : `Done ✔ ${okN}/${jobs.length} completed`,
      results,
    });
  } finally {
    await setBadge('');
    await dbgDetach();
  }
}

// Runs INSIDE the web page (must be self-contained: no outside variables).
// mode: 'find' | 'act' | 'read' (element value) | 'text' (regex on page text)
async function pageStep(step, vars, mode, ui) {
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
  const valueOf = (el) => {
    if (el.tagName === 'SELECT') { const o = el.options[el.selectedIndex]; return o ? norm(o.text) : ''; }
    if ('value' in el && typeof el.value === 'string' && el.tagName !== 'BUTTON' && el.tagName !== 'LI') return el.value;
    if (el.getAttribute('aria-checked')) return el.getAttribute('aria-checked') === 'true' ? 'Yes' : 'No';
    return norm(el.innerText);
  };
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
  const CLICKABLE = 'button,a,input,select,textarea,label,summary,[role=button],[role=menuitem],[role=menuitemcheckbox],[role=tab],[role=option],[role=link],[role=checkbox],[role=switch],[role=radio],[role=gridcell],[role=row],[role=treeitem],[onclick]';
  const LINKISH = 'a,[role=link],.dyn-hyperlink,[class*="hyperlink"],input[class*="hyperlink"]';

  // ---- text search across the page (message bars, status texts) ----
  if (mode === 'text') {
    if (!document.body) return { found: false };
    let re;
    try { re = new RegExp(sub(step.pattern), 'i'); } catch (e) { re = new RegExp(sub(step.pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
    const fieldText = [...document.querySelectorAll('input,textarea,select')]
      .filter((e) => visible(e) && e.type !== 'password' && e.type !== 'hidden')
      .map((e) => (e.tagName === 'SELECT' ? (e.options[e.selectedIndex] || {}).text || '' : e.value))
      .filter(Boolean).join('\n');
    const m = ((document.body.innerText || '') + '\n' + fieldText).match(re);
    return m ? { found: true, score: 1, value: m[1] != null ? m[1] : m[0] } : { found: false };
  }

  function locate(loc) {
    if (!loc) return window === window.top ? { el: document.activeElement || document.body, score: 1 } : null;
    const pick = (els, idx) => { const v = els.filter(visible); return v.length ? v[Math.min(idx || 0, v.length - 1)] : null; };
    const text = sub(loc.text);
    const label = sub(loc.label);

    // pool of candidate elements for text matching, preferring the recorded role
    const textPool = () => {
      const sels = [];
      if (loc.role) sels.push(`[role="${loc.role}"]`);
      if (loc.tag && loc.tag !== '*') sels.push(loc.tag);
      sels.push('button,[role=button],[role=tab],[role=menuitem],a,[role=link],[role=option]', CLICKABLE);
      const seen = new Set(); const out = [];
      for (const s of sels) for (const e of qsa(s)) if (!seen.has(e) && visible(e)) { seen.add(e); out.push(e); }
      return out;
    };
    const textOf = (e) => norm(e.innerText || e.value || e.getAttribute('aria-label') || '');
    // when two buttons share a name (e.g. "OK" in a dialog and in the pop-up on top of it), use the one that is on top
    const onTop = (e) => {
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return !!hit && (e === hit || e.contains(hit) || hit.contains(e));
    };
    const topFirst = (els) => els.map((e, i) => [e, onTop(e) ? 0 : 1, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((a) => a[0]);
    const byText = () => {
      if (!text) return null;
      const pool = topFirst(textPool());
      const lc = text.toLowerCase();
      return pool.find((e) => textOf(e) === text) ||
        pool.find((e) => textOf(e).toLowerCase() === lc) ||
        topFirst(qsa('body *').filter(visible).filter((e) => !e.children.length && norm(e.innerText) === text).map((e) => e.closest(CLICKABLE) || e))[0] ||
        (loc.exact ? null : pool.find((e) => textOf(e).includes(text)));
    };
    const byLabel = () => {
      if (!label) return null;
      const lc = label.toLowerCase();
      let pool = qsa(loc.tag && loc.tag !== '*' ? loc.tag : 'input,textarea,select,[contenteditable=true],[role=switch],[role=checkbox],[role=combobox],[role=textbox],button,[role]').filter(visible);
      if (loc.scope) {
        const scopes = qsa('[role=dialog],[class*="dialog"],form,section,[role=region],[role=group]').filter((s) => visible(s) && norm(s.innerText).toLowerCase().includes(sub(loc.scope).toLowerCase()));
        if (scopes.length) pool = pool.filter((e) => scopes.some((s) => s.contains(e)));
      }
      return pool.find((e) => labelOf(e).toLowerCase() === lc) || pool.find((e) => labelOf(e).toLowerCase().includes(lc));
    };
    // grid rows: find the row containing a value (e.g. the PPT number), then the element inside it
    const byRow = () => {
      const want = sub(loc.row);
      if (!want) return null;
      const rowText = (r) => norm(r.innerText) + ' ' + qsa('input', r).map((i) => i.value).join(' ');
      let rows = qsa('[role=row],tr').filter((r) => visible(r) && rowText(r).includes(want));
      rows = rows.filter((r) => !rows.some((o) => o !== r && r.contains(o))); // innermost
      if (!rows.length) return null;
      const row = rows[0];
      if (loc.inRow) {
        const el = pick(qsa(loc.inRow, row), loc.inRowIndex);
        if (el) return el;
      }
      if (text) {
        const el = qsa('*', row).filter(visible).find((e) => norm(e.innerText || e.value) === text);
        if (el) return el;
      }
      // prefer the link whose value looks like the wanted number (e.g. sales order PNLD-IC-000004712, not customer/item)
      if (loc.prefer) {
        let re; try { re = new RegExp(loc.prefer, 'i'); } catch (e) { re = null; }
        if (re) {
          const val = (e) => norm(e.tagName === 'INPUT' ? e.value : e.innerText);
          const links = qsa(LINKISH, row).filter(visible).filter((e) => re.test(val(e)));
          if (links.length) return links[0];
          const any = qsa('input,a,[role=link],[role=gridcell],span,div', row).filter((e) => visible(e) && (e.tagName === 'INPUT' || !e.children.length) && re.test(val(e)));
          if (any.length) return any[0];
        }
      }
      return pick(qsa(LINKISH, row)) || (loc.allowRow ? row : null);
    };

    const strategies = [];
    if (loc.row) strategies.push([byRow, 10]);
    if (loc.textHasVar) strategies.push([byText, 9]);
    if (loc.dyn) strategies.push([() => {
      let els = qsa(`[data-dyn-controlname="${esc(loc.dyn)}"]`);
      if (loc.dynSub) els = els.map((e) => (e.matches(loc.dynSub) ? e : e.querySelector(loc.dynSub))).filter(Boolean);
      if (text && els.filter(visible).length > 1) {
        const t = els.filter(visible).find((e) => norm(e.innerText || e.value) === text);
        if (t) return t;
      }
      return pick(els, loc.dynIndex);
    }, 8]);
    if (loc.attr) strategies.push([() => pick(qsa(`[${loc.attr[0]}="${esc(loc.attr[1])}"]`)), 8]);
    if (loc.id) strategies.push([() => { const e = document.getElementById(loc.id); return visible(e) ? e : null; }, 7]);
    if (loc.name) strategies.push([() => pick(qsa(`${loc.tag && loc.tag !== '*' ? loc.tag : ''}[name="${esc(loc.name)}"]`)), 6]);
    if (label) strategies.push([byLabel, 5]);
    if (text && !loc.textHasVar) strategies.push([byText, 4]);
    if (loc.css) strategies.push([() => pick(qsa(loc.css)), 3]);
    for (const [fn, score] of strategies) {
      const el = fn();
      if (el) return { el, score };
    }
    return null;
  }

  // F&O is still working ("Please wait. We're processing your request.") -> don't touch anything yet
  if (window === window.top && (mode === 'find' || mode === 'prep' || mode === 'act')) {
    const pageText = document.body ? document.body.innerText : '';
    if (/please wait\.?\s*we.?re processing your request/i.test(pageText)) {
      return mode === 'find' ? { found: false, busy: true } : { ok: false, error: 'F&O is still processing' };
    }
  }

  const hit = locate(step.locator);
  if (mode === 'read') return hit ? { found: true, score: hit.score, value: valueOf(hit.el) } : { found: false };
  if (mode === 'focus' || mode === 'readField') {
    if (!hit) return { ok: false };
    // the element found may be a wrapper (e.g. F&O's Filter box): use the input inside it
    const f = hit.el.matches('input,textarea,select,[contenteditable=true]') ? hit.el : hit.el.querySelector('input,textarea,[contenteditable=true]') || hit.el;
    if (mode === 'readField') return { ok: true, value: valueOf(f) };
    if (document.activeElement !== f && f.focus) f.focus();
    try { if (f.select) f.select(); } catch (e) { /* not selectable */ }
    return { ok: document.activeElement === f };
  }
  const usable = hit && !(hit.el.disabled || hit.el.getAttribute('aria-disabled') === 'true');
  if (mode === 'find') return { found: !!(hit && (usable || step.type === 'waitFor')), score: hit ? hit.score : 0, disabled: !!hit && !usable };
  if (!hit) return { ok: false, error: 'element disappeared' };
  const el = hit.el;

  const fire = (type, init = {}) => {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, ...init };
    const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    return el.dispatchEvent(new Ctor(type, opts));
  };
  const click = () => {
    fire('pointerover'); fire('mouseover');
    fire('pointerdown'); fire('mousedown');
    if (el.focus) el.focus({ preventScroll: true });
    fire('pointerup'); fire('mouseup');
    fire('click');
  };
  const setValue = (v) => {
    if (el.isContentEditable) { el.focus(); el.innerText = v; el.dispatchEvent(new InputEvent('input', { bubbles: true })); return; }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // ---- show what is happening: moving pointer, highlight box, click ripple, typing bubble ----
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = async () => {
    const d = document;
    const add = (html) => { const t = d.createElement('div'); t.innerHTML = html; const n = t.firstChild; d.documentElement.appendChild(n); return n; };
    if (!d.getElementById('__fo_play_style')) {
      const st = d.createElement('style');
      st.id = '__fo_play_style';
      st.textContent = `@keyframes __foRip{from{transform:translate(-50%,-50%) scale(.2);opacity:.9}to{transform:translate(-50%,-50%) scale(1);opacity:0}}
#__fo_cursor{position:fixed;z-index:2147483647;pointer-events:none;transition:left .35s ease,top .35s ease;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
.__fo_box{position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #6941C6;border-radius:6px;background:rgba(105,65,198,.12);transition:opacity .4s}
.__fo_rip{position:fixed;z-index:2147483646;pointer-events:none;width:46px;height:46px;border-radius:50%;background:rgba(105,65,198,.45);animation:__foRip .6s ease-out forwards}
.__fo_bub{position:fixed;z-index:2147483647;pointer-events:none;background:#1D1B24;color:#fff;font:600 13px system-ui,sans-serif;padding:5px 10px;border-radius:9px;box-shadow:0 3px 10px rgba(0,0,0,.3);max-width:380px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:opacity .4s}`;
      (d.head || d.documentElement).appendChild(st);
    }
    let cur = d.getElementById('__fo_cursor');
    if (!cur) {
      cur = add('<div id="__fo_cursor"><svg viewBox="0 0 24 24" width="28" height="28"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#6941C6" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg></div>');
      cur.style.left = innerWidth / 2 + 'px';
      cur.style.top = innerHeight / 2 + 'px';
      await pause(30);
    }
    const isPage = el === d.body || el === d.documentElement;
    const r = el.getBoundingClientRect();
    const x = isPage ? innerWidth / 2 : r.left + Math.min(r.width / 2, 120);
    const y = isPage ? innerHeight / 2 : r.top + r.height / 2;
    let box = null;
    if (!isPage) {
      box = add('<div class="__fo_box"></div>');
      Object.assign(box.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
    }
    cur.style.left = x - 3 + 'px';
    cur.style.top = y - 2 + 'px';
    await pause(380);
    let label = '';
    if (step.type === 'type') label = '⌨ ' + sub(step.value);
    else if (step.type === 'select') label = '☰ ' + sub(step.optionText || step.value);
    else if (step.type === 'toggle') label = step.value === false || step.value === 'false' ? '○ No' : '● Yes';
    else if (step.type === 'key') label = '⌨ ' + [step.ctrl && 'Ctrl', step.alt && 'Alt', step.shift && 'Shift', step.key].filter(Boolean).join('+');
    if (label) {
      const bub = add('<div class="__fo_bub"></div>');
      bub.textContent = label;
      bub.style.left = Math.max(4, Math.min(x, innerWidth - 300)) + 'px';
      bub.style.top = (y + 22 > innerHeight - 40 ? y - 46 : y + 22) + 'px';
      setTimeout(() => { bub.style.opacity = '0'; setTimeout(() => bub.remove(), 450); }, 1300);
    }
    if (step.type === 'click' || step.type === 'toggle' || step.type === 'select') {
      const rip = add('<div class="__fo_rip"></div>');
      rip.style.left = x + 'px';
      rip.style.top = y + 'px';
      setTimeout(() => rip.remove(), 700);
    }
    if (box) setTimeout(() => { box.style.opacity = '0'; setTimeout(() => box.remove(), 450); }, 900);
  };

  const info = {
    tag: el.tagName.toLowerCase(),
    text: norm(el.tagName === 'INPUT' ? el.value : el.innerText).slice(0, 50),
    label: labelOf(el).slice(0, 40),
  };

  try {
    if (step.type !== 'key') el.scrollIntoView({ block: 'center', inline: 'center' });
    if (ui && ui.show) { try { await show(); } catch (e) { /* never let the animation break a step */ } }

    // sections like F&O's "Line details": only click when collapsed, so we never close an open one
    if (step.onlyIfCollapsed) {
      const ex = el.getAttribute('aria-expanded') != null ? el : el.closest('[aria-expanded]') || el.querySelector('[aria-expanded]');
      if (ex && ex.getAttribute('aria-expanded') === 'true') return { ok: true, info: { ...info, text: info.text + ' (already open)' }, skip: true };
    }

    // 'prep': get everything ready and tell the background where to click with the real mouse
    if (mode === 'prep') {
      let tgt = el;
      if (step.type === 'key') { if (step.locator && el.focus) el.focus(); return { ok: true, info }; }
      if (step.type === 'toggle') {
        const want = !(step.value === false || step.value === 'false' || step.value === 'No');
        const sw = el.matches('input[type=checkbox],[role=switch],[role=checkbox],[aria-checked]') ? el : el.querySelector('input[type=checkbox],[role=switch],[role=checkbox],[aria-checked]') || el;
        const isOn = sw.type === 'checkbox' ? sw.checked : sw.getAttribute('aria-checked') === 'true';
        if (isOn === want) return { ok: true, info, skip: true };
        tgt = sw;
      }
      const r = tgt.getBoundingClientRect();
      // aim at the visible text, like a person would: in F&O grids only the link text opens the record,
      // a click on the empty part of a wide cell just selects the row
      const textX = () => {
        if (tgt.matches('input,textarea') && tgt.value && !['checkbox', 'radio'].includes(tgt.type)) {
          const cs = getComputedStyle(tgt);
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.font = cs.font || `${cs.fontSize} ${cs.fontFamily}`;
          const w = ctx.measureText(tgt.value).width;
          const padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
          const padR = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
          const inner = r.width - padL - padR;
          if (!(w > 0) || w >= inner) return null;
          const start = cs.textAlign === 'right' || cs.textAlign === 'end' ? r.right - padR - w : cs.textAlign === 'center' ? r.left + padL + (inner - w) / 2 : r.left + padL;
          return start + Math.min(w / 2, 60);
        }
        if (step.type === 'click' && tgt.textContent && tgt.textContent.trim()) {
          const rg = document.createRange();
          rg.selectNodeContents(tgt);
          const tr = rg.getBoundingClientRect();
          if (tr.width > 0 && tr.right > r.left && tr.left < r.right) return Math.max(r.left + 2, Math.min(r.right - 2, tr.left + Math.min(tr.width / 2, 60)));
        }
        return null;
      };
      // only for clicks (links, buttons). When clicking into a field to type, never aim at its text:
      // F&O shows some field values as links (e.g. Mode of delivery "Ship" opens the Modes of delivery page)
      let x = null;
      if (step.type === 'click') { try { x = textX(); } catch (e) { x = null; } }
      if (x == null) x = r.left + Math.min(r.width / 2, 120);
      const y = r.top + r.height / 2;
      const bar = document.getElementById('__fo_play_bar');
      if (bar && document.elementFromPoint(x, y) === bar) { bar.style.visibility = 'hidden'; setTimeout(() => (bar.style.visibility = ''), 1500); }
      return { ok: true, info, x, y };
    }

    switch (step.type) {
      case 'click': click(); return { ok: true, info };
      case 'type': {
        el.focus();
        if (el.select) try { el.select(); } catch (e) {}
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
      case 'toggle': {
        const want = !(step.value === false || step.value === 'false' || step.value === 'No');
        const sw = el.matches('input[type=checkbox],[role=switch],[role=checkbox],[aria-checked]') ? el : el.querySelector('input[type=checkbox],[role=switch],[role=checkbox],[aria-checked]') || el;
        const isOn = sw.type === 'checkbox' ? sw.checked : sw.getAttribute('aria-checked') === 'true';
        if (isOn !== want) { if (sw !== el) sw.click(); else click(); }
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
          if (step.key === 'Enter' && target.form && target.tagName === 'INPUT') {
            if (target.form.requestSubmit) target.form.requestSubmit(); else target.form.submit();
          } else if (step.key === 'Enter' && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
            target.click();
          } else if (step.key === 'Tab') {
            const f = qsa('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])').filter((e) => visible(e) && !e.disabled);
            const i = f.indexOf(target);
            const next = f[(i + (step.shift ? -1 : 1) + f.length) % f.length];
            if (next) next.focus();
            if (target.dispatchEvent) target.dispatchEvent(new Event('change', { bubbles: true }));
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

// ---------------- install starter tasks ----------------
async function installTemplates(force) {
  const macros = await getMacros();
  let n = 0;
  for (const t of self.ROBBY_TEMPLATES || []) {
    const exists = Object.values(macros).some((m) => m.templateId === t.templateId);
    if (exists && !force) continue;
    const id = 'm' + Date.now() + '_' + n++;
    macros[id] = { ...JSON.parse(JSON.stringify(t)), id, created: new Date().toISOString() };
  }
  await setMacros(macros);
  await chrome.storage.local.set({ knownTemplates: (self.ROBBY_TEMPLATES || []).map((t) => t.templateId) });
  return n;
}
// On update: add starter tasks that are new in this version (never re-adds one you deleted)
const OLD_TEMPLATES = ['so-dhl-release', 'to-dhl-release', 'to-bybox-pps', 'so-manual-pps', 'closing-po'];
async function addNewTemplates() {
  const { knownTemplates } = await chrome.storage.local.get('knownTemplates');
  const known = knownTemplates || OLD_TEMPLATES;
  const macros = await getMacros();
  let n = 0;
  for (const t of self.ROBBY_TEMPLATES || []) {
    if (known.includes(t.templateId) || Object.values(macros).some((m) => m.templateId === t.templateId)) continue;
    const id = 'm' + Date.now() + '_' + n++;
    macros[id] = { ...JSON.parse(JSON.stringify(t)), id, created: new Date().toISOString() };
  }
  await setMacros(macros);
  await chrome.storage.local.set({ knownTemplates: [...new Set([...known, ...(self.ROBBY_TEMPLATES || []).map((t) => t.templateId)])] });
}
// On update: bring the starter tasks' trigger patterns up to date (their steps are left as you edited them).
async function refreshTemplatePatterns() {
  const macros = await getMacros();
  for (const m of Object.values(macros)) {
    const t = (self.ROBBY_TEMPLATES || []).find((x) => x.templateId === m.templateId);
    if (!t) continue;
    Object.assign(m, { pattern: t.pattern, example: t.example, order: t.order });
    if (m.name.startsWith('PO – Serial + POD')) m.name = t.name;
    // rev 2: release with check + one retry (replace everything from the tab click before Release)
    if ((m.rev || 1) < 2 && (t.rev || 1) >= 2 && ['so-dhl-release', 'to-dhl-release'].includes(m.templateId)) {
      const isRel = (x) => x.type === 'click' && x.locator && x.locator.text === 'Release to warehouse';
      const mi = m.steps.findIndex(isRel);
      const ti = t.steps.findIndex(isRel);
      if (mi > 0 && ti > 0) m.steps = m.steps.slice(0, mi - 1).concat(JSON.parse(JSON.stringify(t.steps.slice(ti - 1))));
      m.rev = 2;
    }
    // rev 14: PO – click the PO a second time after 4 s instead of 15 s (the first click often only selects the cell)
    if ((m.rev || 1) < 14 && (t.rev || 1) >= 14 && m.templateId === 'closing-po') {
      for (const x of m.steps) if (x.type === 'waitFor' && x.optional && x.locator && x.locator.text === 'Line details' && Number(x.timeout) === 15000) x.timeout = 4000;
    }
    // rev 13: PO – F&O keeps the "All purchase orders" tab title on the PO page, so look for "Line details" instead
    if ((m.rev || 1) < 13 && (t.rev || 1) >= 13 && m.templateId === 'closing-po') {
      const isRow = (x) => x.type === 'click' && x.locator && x.locator.row;
      const i = m.steps.findIndex(isRow), ti = t.steps.findIndex(isRow);
      const nx = m.steps[i + 1];
      const block = () => JSON.parse(JSON.stringify(t.steps.slice(ti, ti + 5)));
      if (i >= 0 && ti >= 0) {
        if (nx && nx.type === 'waitTitle' && /All purchase orders/.test(nx.pattern || '')) m.steps.splice(i, 5, ...block()); // from v1.8.3/1.8.4
        else if (!(nx && nx.type === 'waitFor' && nx.locator && nx.locator.text === 'Line details')) m.steps.splice(i, nx && nx.type === 'waitFor' ? 2 : 1, ...block()); // from older
      }
      m.rev = 13;
    }
    // rev 12: PO – check the purchase order opened (not still on the list), click it again if not
    if ((m.rev || 1) < 12 && (t.rev || 1) >= 12 && m.templateId === 'closing-po') {
      const isRow = (x) => x.type === 'click' && x.locator && x.locator.row;
      const i = m.steps.findIndex(isRow), ti = t.steps.findIndex(isRow);
      if (i >= 0 && ti >= 0 && !(m.steps[i + 1] && m.steps[i + 1].type === 'waitTitle')) {
        const n = m.steps[i + 1] && m.steps[i + 1].type === 'waitFor' ? 2 : 1; // the old "wait for the PO number" step goes too
        m.steps.splice(i, n, ...JSON.parse(JSON.stringify(t.steps.slice(ti, ti + 5))));
      }
    }
    // rev 11: SO tasks check the sales order page opened, and click the link a second time if not
    if ((m.rev || 1) < 11 && (t.rev || 1) >= 11 && ['so-dhl-release', 'so-manual-pps'].includes(m.templateId)) {
      const isRow = (x) => x.type === 'click' && x.locator && x.locator.row;
      const i = m.steps.findIndex(isRow), ti = t.steps.findIndex(isRow);
      if (i >= 0 && ti >= 0 && !(m.steps[i + 1] && m.steps[i + 1].type === 'waitTitle')) m.steps.splice(i, 1, ...JSON.parse(JSON.stringify(t.steps.slice(ti, ti + 5))));
    }
    // rev 10: SO pick pack ship – both "post without printing" pop-ups: wait for them, press OK, check they closed
    if ((m.rev || 1) < 10 && (t.rev || 1) >= 10 && m.templateId === 'so-manual-pps') {
      const isGen = (x) => x.type === 'click' && x.locator && x.locator.text === 'Generate picking list';
      const isReg = (x) => x.type === 'click' && x.locator && x.locator.text === 'Picking list registration';
      const isTrk = (x) => x.type === 'type' && x.locator && x.locator.label === 'Tracking number';
      const cp = (a) => JSON.parse(JSON.stringify(a));
      const ti = t.steps.findIndex(isTrk), mi = m.steps.findIndex(isTrk);
      if (ti >= 0 && mi >= 0) m.steps.splice(mi, m.steps.length - mi, ...cp(t.steps.slice(ti)));
      const a = m.steps.findIndex(isGen), b = m.steps.findIndex(isReg);
      const ta = t.steps.findIndex(isGen), tb = t.steps.findIndex(isReg);
      if (a >= 0 && b > a && ta >= 0 && tb > ta) m.steps.splice(a, b - a + 1, ...cp(t.steps.slice(ta, tb + 1)));
      m.rev = 10;
    }
    // rev 9: SO pick pack ship – wait for the posting dialog, answer the "post without printing" pop-up, make sure it closed
    if ((m.rev || 1) < 9 && (t.rev || 1) >= 9 && m.templateId === 'so-manual-pps') {
      const isGen = (x) => x.type === 'click' && x.locator && x.locator.text === 'Generate picking list';
      const isReg = (x) => x.type === 'click' && x.locator && x.locator.text === 'Picking list registration';
      const a = m.steps.findIndex(isGen), b = m.steps.findIndex(isReg);
      const ta = t.steps.findIndex(isGen), tb = t.steps.findIndex(isReg);
      if (a >= 0 && b > a && ta >= 0 && tb > ta) m.steps.splice(a, b - a + 1, ...JSON.parse(JSON.stringify(t.steps.slice(ta, tb + 1))));
    }
    // rev 8: PO – serial goes in Line details > Product > Serial number (replace the whole serial block)
    if ((m.rev || 1) < 8 && (t.rev || 1) >= 8 && m.templateId === 'closing-po') {
      const isChk = (x) => x.type === 'check' && x.test === 'varEmpty' && x.var === 'SERIAL';
      const isTrk = (x) => x.type === 'type' && x.locator && x.locator.label === 'Tracking number';
      const a = m.steps.findIndex(isChk), b = m.steps.findIndex(isTrk);
      const ta = t.steps.findIndex(isChk), tb = t.steps.findIndex(isTrk);
      if (a >= 0 && b > a && ta >= 0 && tb > ta) m.steps.splice(a, b - a, ...JSON.parse(JSON.stringify(t.steps.slice(ta, tb))));
      m.rev = 8;
    }
    // rev 7: PO – press Tab after the serial so its lookup closes before the tracking number is typed
    if ((m.rev || 1) < 7 && (t.rev || 1) >= 7 && m.templateId === 'closing-po') {
      const si = m.steps.findIndex((x) => x.type === 'type' && x.locator && x.locator.label === 'Serial number');
      const nx = m.steps[si + 1];
      if (si >= 0 && !(nx && nx.type === 'key' && nx.key === 'Tab')) {
        m.steps.splice(si + 1, 0, { type: 'key', key: 'Tab', code: 'Tab', keyCode: 9, locator: null, desc: 'focused field' });
        const ce = m.steps.find((x) => x.type === 'check' && x.test === 'varEmpty' && x.var === 'SERIAL');
        if (ce) ce.count = (Number(ce.count) || 2) + 1;
      }
    }
    // rev 6: handling-status check reads the Handling status field (was: searched page text for "Completed")
    if ((m.rev || 1) < 6 && (t.rev || 1) >= 6 && ['to-bybox-pps', 'so-manual-pps'].includes(m.templateId)) {
      const tc = t.steps.find((x) => x.type === 'check' && x.test === 'valueNot');
      m.steps = m.steps.map((x) => (x.type === 'check' && x.test === 'textMissing' && x.pattern === 'Completed' && tc ? JSON.parse(JSON.stringify(tc)) : x));
    }
    // rev 5: TO tasks click the TO number a second time if the Transfer orders page didn't open
    if ((m.rev || 1) < 5 && (t.rev || 1) >= 5 && ['to-dhl-release', 'to-bybox-pps'].includes(m.templateId)) {
      const w = m.steps.findIndex((x) => x.type === 'waitTitle');
      const tw = t.steps.findIndex((x) => x.type === 'waitTitle');
      if (w > 0 && tw > 0 && !(m.steps[w + 1] && m.steps[w + 1].test === 'title')) {
        m.steps.splice(w, 1, ...JSON.parse(JSON.stringify(t.steps.slice(tw, tw + 4))));
      }
    }
    // rev 4: click Refresh after going Back, so "Ship transfer order" / "Post packing slip" are enabled
    if ((m.rev || 1) < 4 && (t.rev || 1) >= 4 && ['to-bybox-pps', 'so-manual-pps'].includes(m.templateId)) {
      const isRefresh = (x) => x.locator && x.locator.label === 'Refresh';
      const tr = t.steps.find(isRefresh);
      const bi = m.steps.findIndex((x) => x.type === 'click' && x.locator && x.locator.label === 'Back');
      if (tr && bi >= 0 && !m.steps.some(isRefresh)) m.steps.splice(bi + 1, 0, JSON.parse(JSON.stringify(tr)));
      const ts = t.steps.find((x) => x.type === 'capture' && x.saveAs === 'STATUS');
      if (ts && !m.steps.some((x) => x.saveAs === 'STATUS')) m.steps.push(JSON.parse(JSON.stringify(ts)));
    }
    // rev 3: TO tasks wait for the "Transfer orders" page before clicking the TO number there
    if ((m.rev || 1) < 3 && (t.rev || 1) >= 3 && ['to-dhl-release', 'to-bybox-pps'].includes(m.templateId)) {
      const i = m.steps.findIndex((x) => x.type === 'click' && x.locator && x.locator.row);
      const tw = t.steps.find((x) => x.type === 'waitTitle');
      if (i >= 0 && tw && !(m.steps[i + 1] && m.steps[i + 1].type === 'waitTitle')) m.steps.splice(i + 1, 0, JSON.parse(JSON.stringify(tw)));
    }
    m.rev = Math.max(m.rev || 1, t.rev || 1);
    // wave-number step: looser match, and a missing message no longer fails the run
    const tw = t.steps.find((x) => x.type === 'capture' && x.saveAs === 'WAVE');
    if (tw) for (const ms of m.steps) if (ms.type === 'capture' && ms.saveAs === 'WAVE') Object.assign(ms, { pattern: tw.pattern, optional: tw.optional, timeout: tw.timeout });
    // copy "which link in the row" hints onto existing starter steps
    for (const ts of t.steps) {
      if (!ts.locator || !ts.locator.prefer) continue;
      for (const ms of m.steps) if (ms.locator && ms.locator.row && !ms.locator.prefer && ms.desc === ts.desc && ms.type === ts.type) ms.locator.prefer = ts.locator.prefer;
    }
    // ByBox: F&O Tracking ID gets "ByBox <number>" (you only type the number)
    if (m.templateId === 'to-bybox-pps') {
      for (const s of m.steps) if (s.type === 'type' && s.locator && s.locator.label === 'Tracking ID' && s.value === '{{TRACKING}}') s.value = 'ByBox {{TRACKING}}';
    }
  }
  await setMacros(macros);
}
chrome.runtime.onInstalled.addListener((d) => {
  if (d.reason === 'install') installTemplates(false);
  if (d.reason === 'update') refreshTemplatePatterns().then(addNewTemplates);
});

// ---------------- messages ----------------
// Only the extension's own pages (popup, editor, log) may start runs or change tasks.
// Content scripts (which only run on Dynamics 365) may only report recorded steps, picks and Stop.
const EXT_ONLY = ['rec:start', 'run:start', 'run:resume', 'pick:start', 'templates:install'];
const FROM_PAGE = ['rec:status', 'rec:step', 'rec:stop', 'pick:done', 'run:stop'];
function senderOk(msg, sender) {
  if (sender.id !== chrome.runtime.id) return false;
  const isExtPage = String(sender.url || '').startsWith(chrome.runtime.getURL(''));
  if (isExtPage) return true;
  return FROM_PAGE.includes(msg.type) && Robby.allowed(sender.url);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !senderOk(msg, sender)) return false;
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
        runJobs(msg).catch((e) => publishRun({ running: false, message: e.message, error: e.message }));
        return { ok: true };
      }
      case 'run:resume': {
        // carry on a failed run from the step it stopped at, on the F&O page as it is now
        if (run.running) return { error: 'Already running' };
        const { history = [] } = await chrome.storage.local.get('history');
        const h = history.find((x) => x.id === msg.id);
        if (!h || h.resumeAt == null) return { error: 'This run can’t be resumed' };
        const macro = (await getMacros())[h.macroId];
        if (!macro) return { error: 'The task for this run no longer exists' };
        // the task's steps changed since that run (e.g. an update), so the step number no longer fits: finish by hand
        if ((h.rev || 1) !== (macro.rev || 1) || (h.nSteps && h.nSteps !== macro.steps.length)) return { error: 'The task was updated since this run – please finish this one by hand' };
        const tab = await Robby.findTab(Robby.host(macro));
        if (!tab) return { error: 'Open the F&O page with this order first' };
        await chrome.tabs.update(tab.id, { active: true });
        await chrome.windows.update(tab.windowId, { focused: true });
        runJobs({ tabId: tab.id, jobs: [{ macroId: macro.id, line: h.value, vars: h.vars }], startAt: h.resumeAt })
          .catch((e) => publishRun({ running: false, message: e.message, error: e.message }));
        return { ok: true };
      }
      case 'run:stop': abortRun = true; return { ok: true };
      case 'run:status': return run;
      case 'pick:start': {
        const macros = await getMacros();
        const macro = macros[msg.macroId];
        if (!macro) return { error: 'Task not found' };
        const host = Robby.host(macro);
        let tab = await Robby.findTab(host);
        if (!tab) [tab] = (await chrome.tabs.query({})).filter((t) => Robby.allowed(t.url));
        if (!tab) return { error: 'Open the F&O page in a tab first.' };
        await chrome.storage.local.set({ pick: { macroId: msg.macroId, stepIndex: msg.stepIndex, tabId: tab.id, editorTabId: sender.tab && sender.tab.id } });
        await chrome.tabs.update(tab.id, { active: true });
        await chrome.windows.update(tab.windowId, { focused: true });
        const step = macro.steps[msg.stepIndex];
        try {
          await chrome.tabs.sendMessage(tab.id, { type: 'pick:arm', label: `step ${msg.stepIndex + 1}: ${describeStep(step, {})}`, samples: msg.samples || {}, preferField: ['type', 'toggle', 'select', 'check', 'capture'].includes(step.type) });
        } catch (e) { return { error: 'Reload the F&O tab once (F5), then try again.' }; }
        return { ok: true };
      }
      case 'pick:done': {
        const { pick } = await chrome.storage.local.get('pick');
        if (!pick) return;
        await chrome.storage.local.remove('pick');
        try { await chrome.tabs.sendMessage(pick.tabId, { type: 'pick:disarm' }); } catch (e) {}
        if (msg.cancel) return;
        const macros = await getMacros();
        const step = macros[pick.macroId] && macros[pick.macroId].steps[pick.stepIndex];
        if (!step) return;
        step.locator = msg.locator;
        step.desc = msg.desc;
        await setMacros(macros);
        if (pick.editorTabId) {
          try {
            const et = await chrome.tabs.get(pick.editorTabId);
            await chrome.tabs.update(et.id, { active: true });
            await chrome.windows.update(et.windowId, { focused: true });
          } catch (e) {}
        }
        chrome.runtime.sendMessage({ type: 'pick:result', macroId: pick.macroId, stepIndex: pick.stepIndex }).catch(() => {});
        return { ok: true };
      }
      case 'templates:install': return installTemplates(!!msg.force);
    }
  })().then(sendResponse, (e) => sendResponse({ error: e.message }));
  return true;
});
