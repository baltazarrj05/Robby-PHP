// Robby recorder: runs in every page/frame, watches what you do while recording
// and sends each action to the background worker as a "step".
(() => {
  if (window.__robbyRecorder) return;
  window.__robbyRecorder = true;

  const OVERLAY_ID = '__robby_overlay__';
  const IS_TOP = window === window.top;
  let recording = false;
  let samples = {}; // { PPT: "12345" } -> typed "12345" becomes "{{PPT}}"
  let pending = null; // text field currently being typed into

  // ---------- helpers ----------
  const norm = (t) => (t || '').replace(/\s+/g, ' ').trim();

  function templatize(value) {
    if (typeof value !== 'string' || !value) return value;
    const entries = Object.entries(samples)
      .filter(([, s]) => s && String(s).trim())
      .sort((a, b) => String(b[1]).length - String(a[1]).length);
    let out = value;
    for (const [name, sample] of entries) out = out.split(String(sample).trim()).join(`{{${name}}}`);
    return out;
  }

  function stableId(id) {
    return id && id.length < 60 && !/\d/.test(id) && !/[:]/.test(id);
  }

  function cssPath(el) {
    const parts = [];
    let depth = 0;
    while (el && el.nodeType === 1 && depth < 7) {
      if (el.id && stableId(el.id)) {
        parts.unshift('#' + CSS.escape(el.id));
        break;
      }
      let part = el.tagName.toLowerCase();
      const name = el.getAttribute('name');
      if (name) part += `[name="${CSS.escape(name)}"]`;
      else if (el.parentElement) {
        const same = [...el.parentElement.children].filter((c) => c.tagName === el.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(el) + 1})`;
      }
      parts.unshift(part);
      if (el.tagName === 'BODY') break;
      el = el.parentElement;
      depth++;
    }
    return parts.join(' > ');
  }

  function labelOf(el) {
    if (!el || !el.getAttribute) return '';
    const aria = el.getAttribute('aria-label');
    if (aria) return norm(aria);
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((e) => e.innerText).join(' ');
      if (norm(t)) return norm(t);
    }
    if (el.labels && el.labels.length) return norm(el.labels[0].innerText);
    if (el.placeholder) return norm(el.placeholder);
    if (el.title) return norm(el.title);
    return '';
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  const CLICKABLE =
    'button,a,input,select,textarea,label,summary,[role=button],[role=menuitem],[role=tab],[role=option],[role=link],[role=checkbox],[role=radio],[role=gridcell],[role=row],[role=treeitem],[onclick]';

  // Build several ways to find this element again later.
  function buildLocator(el) {
    const loc = { tag: el.tagName.toLowerCase() };
    const role = el.getAttribute('role');
    if (role) loc.role = role;

    // Dynamics 365 / many enterprise apps use stable control names
    const dynEl = el.closest('[data-dyn-controlname]');
    if (dynEl) {
      loc.dyn = dynEl.getAttribute('data-dyn-controlname');
      if (dynEl !== el) loc.dynSub = el.tagName.toLowerCase() + (role ? `[role="${role}"]` : '');
      const all = [...document.querySelectorAll(`[data-dyn-controlname="${CSS.escape(loc.dyn)}"]`)].filter(visible);
      loc.dynIndex = Math.max(0, all.indexOf(dynEl));
    }
    for (const attr of ['data-testid', 'data-test', 'data-qa', 'data-automation-id']) {
      const v = el.getAttribute(attr);
      if (v) { loc.attr = [attr, v]; break; }
    }
    if (el.id && stableId(el.id)) loc.id = el.id;
    const name = el.getAttribute('name');
    if (name) loc.name = name;
    const label = labelOf(el);
    if (label) loc.label = templatize(label);
    const text = el.tagName === 'SELECT' ? '' : norm(el.innerText || (el.type === 'button' || el.type === 'submit' ? el.value : ''));
    if (text && text.length <= 80) {
      loc.text = templatize(text);
      if (loc.text !== text) loc.textHasVar = true;
    }
    if (el.tagName === 'INPUT') loc.type = el.type;
    loc.css = cssPath(el);

    // Clicked inside a grid row that contains the sample PPT number?
    // Then remember "the element in the row with {{PPT}}" instead of a fixed row position.
    const row = el.closest('[role=row],tr');
    if (row) {
      const rowText = norm(row.innerText) + ' ' + [...row.querySelectorAll('input')].map((i) => i.value).join(' ');
      const hit = Object.entries(samples)
        .filter(([, v]) => v && String(v).trim())
        .find(([, v]) => rowText.includes(String(v).trim()));
      if (hit) {
        loc.row = `{{${hit[0]}}}`;
        const role2 = el.getAttribute('role');
        loc.inRow = loc.dyn && el.closest('[data-dyn-controlname]') && row.contains(el.closest('[data-dyn-controlname]'))
          ? `[data-dyn-controlname="${CSS.escape(loc.dyn)}"]` + (loc.dynSub ? ' ' + loc.dynSub : '')
          : el.tagName.toLowerCase() + (role2 ? `[role="${role2}"]` : '');
        const same = [...row.querySelectorAll(loc.inRow)].filter(visible);
        loc.inRowIndex = Math.max(0, same.indexOf(el));
      }
    }
    return loc;
  }

  function describe(el, loc) {
    return loc.label || loc.text || loc.dyn || loc.name || loc.id || loc.tag;
  }

  function send(step) {
    try {
      chrome.runtime.sendMessage({ type: 'rec:step', step }, () => void chrome.runtime.lastError);
    } catch (e) { /* extension reloaded */ }
  }

  const isTextField = (el) =>
    el &&
    ((el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type)) ||
      el.tagName === 'TEXTAREA' ||
      el.isContentEditable);

  // Never record secrets: password fields, card numbers, one-time codes
  const isSecret = (el) =>
    !!el && ((el.type || '').toLowerCase() === 'password' ||
      /(^|\s)(current-password|new-password|one-time-code|cc-\w+)/i.test(el.getAttribute && (el.getAttribute('autocomplete') || '')));

  const inOverlay = (el) => el && el.closest && el.closest('#' + OVERLAY_ID);

  function flush() {
    if (!pending) return;
    const { el, loc } = pending;
    pending = null;
    if (isSecret(el)) return;
    const value = el.isContentEditable ? el.innerText : el.value;
    send({ type: 'type', locator: loc, value: templatize(value), desc: describe(el, loc) });
  }

  // ---------- event listeners ----------
  window.addEventListener('click', (e) => {
    if (!recording || !e.isTrusted || inOverlay(e.target)) return;
    const target = e.target.closest ? e.target.closest(CLICKABLE) || e.target : e.target;
    if (pending && pending.el !== target) flush();
    if (target.tagName === 'SELECT' || target.tagName === 'OPTION') return; // handled on change
    const loc = buildLocator(target);
    const sw = target.closest('[role=switch],[role=checkbox],input[type=checkbox]');
    if (sw) {
      // record the state it will have AFTER this click (native checkboxes have already flipped at this point)
      const on = sw.type === 'checkbox' ? sw.checked : sw.getAttribute('aria-checked') !== 'true';
      send({ type: 'toggle', locator: loc, value: on, desc: describe(target, loc) });
      return;
    }
    send({ type: 'click', locator: loc, desc: describe(target, loc) });
  }, true);

  window.addEventListener('input', (e) => {
    if (!recording || !e.isTrusted || inOverlay(e.target)) return;
    const el = e.target;
    if (!isTextField(el) || isSecret(el)) return;
    if (pending && pending.el !== el) flush();
    if (!pending) pending = { el, loc: buildLocator(el) };
  }, true);

  window.addEventListener('change', (e) => {
    if (!recording || inOverlay(e.target)) return;
    if (!e.isTrusted && e.target.tagName !== 'SELECT') return;
    const el = e.target;
    if (el.tagName === 'SELECT') {
      const loc = buildLocator(el);
      const opt = el.options[el.selectedIndex];
      send({ type: 'select', locator: loc, value: templatize(el.value), optionText: opt ? norm(opt.text) : '', desc: describe(el, loc) });
    } else if (pending && pending.el === el) flush();
  }, true);

  window.addEventListener('focusout', (e) => {
    if (recording && pending && pending.el === e.target) flush();
  }, true);

  const SPECIAL_KEYS = ['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'F2', 'F5', 'Delete'];
  window.addEventListener('keydown', (e) => {
    if (!recording || !e.isTrusted || inOverlay(e.target)) return;
    const withMod = (e.ctrlKey || e.altKey || e.metaKey) && e.key.length === 1;
    if (!SPECIAL_KEYS.includes(e.key) && !withMod) return;
    // Arrow keys / Delete only matter outside text fields (e.g. dropdowns, grids)
    if (['ArrowDown', 'ArrowUp', 'Delete'].includes(e.key) && isTextField(e.target) && !e.target.getAttribute('aria-expanded')) return;
    flush();
    const el = e.target === document.body || e.target === document.documentElement ? null : e.target;
    const loc = el ? buildLocator(el) : null;
    send({
      type: 'key', key: e.key, code: e.code, keyCode: e.keyCode,
      ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey,
      locator: loc, desc: el ? describe(el, loc) : 'page',
    });
  }, true);

  window.addEventListener('beforeunload', () => { if (recording) flush(); });

  // ---------- overlay (top frame only) ----------
  function showOverlay(count) {
    if (!IS_TOP) return;
    let host = document.getElementById(OVERLAY_ID);
    if (!recording) { if (host) host.remove(); return; }
    if (!host) {
      host = document.createElement('div');
      host.id = OVERLAY_ID;
      host.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <style>
          .b{font:600 13px/1 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;background:#1D1B24;color:#fff;padding:7px 7px 7px 14px;border-radius:999px;
             box-shadow:0 10px 30px rgba(0,0,0,.28),0 0 0 1px rgba(255,255,255,.06) inset;display:flex;align-items:center;gap:10px;cursor:default;user-select:none}
          .d{width:10px;height:10px;border-radius:50%;background:#F04438;animation:p 1.4s infinite}
          @keyframes p{0%{box-shadow:0 0 0 0 rgba(240,68,56,.6)}70%{box-shadow:0 0 0 8px rgba(240,68,56,0)}100%{box-shadow:0 0 0 0 rgba(240,68,56,0)}}
          button{font:600 12px/1 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;border:0;border-radius:999px;padding:7px 12px;background:#fff;color:#1D1B24;cursor:pointer}
          button:hover{background:#F2F1F6}
        </style>
        <div class="b"><span class="d"></span><span class="t">Recording</span><button>Stop & save</button></div>`;
      root.querySelector('button').addEventListener('click', (ev) => {
        ev.stopPropagation();
        flush();
        setTimeout(() => chrome.runtime.sendMessage({ type: 'rec:stop', save: true }, () => void chrome.runtime.lastError), 150);
      });
      (document.body || document.documentElement).appendChild(host);
    }
    host.shadowRoot.querySelector('.t').textContent = `Recording · ${count || 0} steps`;
  }

  function setState(s) {
    const was = recording;
    recording = !!(s && s.recording);
    samples = (s && s.samples) || {};
    if (was && !recording) flush();
    if (document.body) showOverlay(s && s.count);
    else document.addEventListener('DOMContentLoaded', () => showOverlay(s && s.count), { once: true });
  }

  // ---------- re-teach a step: "click the element this step should use" ----------
  const PICK_ID = '__robby_pick__';
  let picking = null;
  let pickBox = null;

  function pickTarget(t) {
    if (!t || !t.closest) return t;
    if (picking.preferField) {
      const f = t.closest('input,textarea,select,[contenteditable=true],[role=switch],[role=checkbox],[role=combobox],[role=textbox]');
      if (f) return f;
    }
    return t.closest(CLICKABLE) || t;
  }
  function onPickMove(e) {
    if (!picking || inOverlay(e.target) || (e.target.closest && e.target.closest('#' + PICK_ID))) return;
    const r = pickTarget(e.target).getBoundingClientRect();
    if (!pickBox) {
      pickBox = document.createElement('div');
      pickBox.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #5B3EA6;background:rgba(91,62,166,.12);border-radius:6px;box-shadow:0 0 0 4px rgba(91,62,166,.18);transition:all .05s';
      document.documentElement.appendChild(pickBox);
    }
    Object.assign(pickBox.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px', display: 'block' });
  }
  function block(e) {
    if (!picking || (e.target.closest && e.target.closest('#' + PICK_ID))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function onPickClick(e) {
    if (!picking || (e.target.closest && e.target.closest('#' + PICK_ID))) return;
    block(e);
    const el = pickTarget(e.target);
    const loc = buildLocator(el);
    chrome.runtime.sendMessage({ type: 'pick:done', locator: loc, desc: describe(el, loc) }, () => void chrome.runtime.lastError);
  }
  function onPickKey(e) {
    if (picking && e.key === 'Escape') { block(e); chrome.runtime.sendMessage({ type: 'pick:done', cancel: true }, () => void chrome.runtime.lastError); }
  }
  const PICK_EVENTS = [['mousemove', onPickMove], ['pointerdown', block], ['mousedown', block], ['pointerup', block], ['mouseup', block], ['click', onPickClick], ['dblclick', block], ['keydown', onPickKey]];
  function armPick(msg) {
    disarmPick();
    picking = msg;
    samples = msg.samples || {};
    PICK_EVENTS.forEach(([t, f]) => window.addEventListener(t, f, true));
    if (IS_TOP) {
      const bar = document.createElement('div');
      bar.id = PICK_ID;
      bar.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;font:600 13px/1.2 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;background:#5B3EA6;color:#fff;padding:10px 16px;border-radius:999px;box-shadow:0 10px 30px rgba(61,40,120,.35)';
      bar.textContent = `Click the element for "${msg.label}"  ·  Esc to cancel`;
      document.documentElement.appendChild(bar);
    }
  }
  function disarmPick() {
    if (!picking) return;
    picking = null;
    samples = {};
    PICK_EVENTS.forEach(([t, f]) => window.removeEventListener(t, f, true));
    if (pickBox) { pickBox.remove(); pickBox = null; }
    const bar = document.getElementById(PICK_ID);
    if (bar) bar.remove();
  }

  // ---------- status bar while a task is running ----------
  const PLAY_ID = '__fo_play_bar';
  let playHideTimer = null;
  function showPlay(run) {
    if (!IS_TOP || !document.documentElement) return;
    let host = document.getElementById(PLAY_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = PLAY_ID;
      host.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:2147483647;';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <style>
          .w{position:relative;overflow:hidden;border-radius:14px;box-shadow:0 12px 34px rgba(0,0,0,.3),0 0 0 1px rgba(255,255,255,.06) inset;background:#1D1B24}
          .b{font:600 13px/1.2 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:#fff;padding:9px 9px 11px 14px;display:flex;align-items:center;gap:10px;max-width:min(760px,92vw);min-width:320px}
          .d{flex:none;width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:2px solid rgba(196,181,253,.35);border-top-color:#C4B5FD;animation:sp .8s linear infinite}
          .ok .d{border:0;background:#12B76A url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 12.5l4 4L18 8'/%3E%3C/svg%3E") center/12px no-repeat;animation:none}
          .bad .d{border:0;background:#F04438 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round'%3E%3Cpath d='M12 7v6M12 17h.01'/%3E%3C/svg%3E") center/12px no-repeat;animation:none}
          @keyframes sp{to{transform:rotate(360deg)}}
          .t{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;color:#E9E7F0}
          .n{flex:none;color:#C4B5FD;font-weight:700;font-variant-numeric:tabular-nums}
          .ok .n{color:#6CE9A6}.bad .n{color:#FDA29B}
          button{flex:none;font:600 12px/1 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;border:0;border-radius:8px;padding:7px 11px;cursor:pointer;background:rgba(255,255,255,.1);color:#fff}
          button:hover{background:rgba(255,255,255,.18)}
          button.s{background:#F04438}button.s:hover{background:#D92D20}
          .p{position:absolute;left:0;bottom:0;height:3px;background:linear-gradient(90deg,#7B5CD6,#C4B5FD);transition:width .3s;width:0}
          .ok .p,.bad .p{display:none}
        </style>
        <div class="w"><div class="b"><span class="d"></span><span class="n"></span><span class="t"></span><button class="s">Stop</button><button class="x" title="Close">✕</button></div><div class="p"></div></div>`;
      root.querySelector('.s').onclick = () => chrome.runtime.sendMessage({ type: 'run:stop' }, () => void chrome.runtime.lastError);
      root.querySelector('.x').onclick = () => host.remove();
      document.documentElement.appendChild(host);
    }
    const root = host.shadowRoot;
    const bar = root.querySelector('.w');
    clearTimeout(playHideTimer);
    bar.className = 'w' + (run.running ? '' : run.error ? ' bad' : ' ok');
    root.querySelector('.p').style.width = run.running && run.totalSteps ? `${Math.round((100 * Math.max(0, run.step - 1)) / run.totalSteps)}%` : '0';
    root.querySelector('.s').style.display = run.running ? '' : 'none';
    root.querySelector('.x').style.display = run.running ? 'none' : '';
    if (run.running) {
      root.querySelector('.n').textContent = `${run.totalRows > 1 ? `${run.row}/${run.totalRows} · ` : ''}Step ${run.step}/${run.totalSteps}`;
      root.querySelector('.t').textContent = run.message || '';
    } else {
      const cap = run.last && run.last.captured ? Object.entries(run.last.captured).map(([k, v]) => `${k} ${v}`).join(', ') : '';
      root.querySelector('.n').textContent = run.error ? 'Stopped' : 'Done';
      root.querySelector('.t').textContent = String(run.message || '').replace(/^(Done|Stopped)\s*[✔✖]?\s*[:–-]?\s*/, '') + (cap && !run.error ? ` · ${cap}` : '');
      const cursor = document.getElementById('__fo_cursor');
      if (cursor) cursor.remove();
      if (!run.error) playHideTimer = setTimeout(() => host.remove(), 10000);
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'play:status') showPlay(msg.run);
    if (msg && msg.type === 'rec:state') setState(msg);
    if (msg && msg.type === 'pick:arm') armPick(msg);
    if (msg && msg.type === 'pick:disarm') disarmPick();
  });
  try {
    chrome.runtime.sendMessage({ type: 'rec:status' }, (res) => {
      if (chrome.runtime.lastError) return;
      setState(res);
    });
  } catch (e) { /* ignore */ }
})();
