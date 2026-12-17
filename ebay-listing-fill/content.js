// Runs on ebay.co.uk. Takes the job the popup saved and fills the listing form.
// It NEVER submits or lists the item: any button that would do that is refused.

(() => {
  'use strict';
  if (window.__ebayListingFillLoaded) return;
  window.__ebayListingFillLoaded = true;

  const JOB = 'ebayFillJob';
  const LOG = 'ebayFillLog';
  const PRELIST_URL = 'https://www.ebay.co.uk/sl/prelist/suggest';
  const FORBIDDEN = /^(list it|list item|list now|list your item|list with|submit|publish|revise it|relist)\b/i;

  // ---------- small helpers ----------
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  let running = false;

  // ---------- logging ----------
  // LOG is the Progress box in the popup (this run only). RUNS keeps the last 10 runs
  // in full, with extra detail lines and page snapshots, for "Download logs".
  const RUNS = 'ebayFillRuns';
  let RUN_ID = null;
  let runWrite = Promise.resolve();

  function addToRun(line, snap) {
    if (!RUN_ID) return runWrite;
    const id = RUN_ID;
    runWrite = runWrite.then(async () => {
      const { [RUNS]: runs = [] } = await chrome.storage.local.get(RUNS);
      const r = runs.find(x => x.id === id);
      if (!r) return;
      if (line) { r.lines.push(line); if (r.lines.length > 3000) r.lines.splice(0, r.lines.length - 3000); }
      if (snap) { r.snaps.push(snap); if (r.snaps.length > 8) r.snaps.shift(); }
      await chrome.storage.local.set({ [RUNS]: runs });
    }).catch(() => {});
    return runWrite;
  }

  async function log(msg) {
    console.log('[eBay listing fill]', msg);
    const line = `${new Date().toLocaleTimeString()}  ${msg}`;
    const { [LOG]: lines = [] } = await chrome.storage.local.get(LOG);
    lines.push(line);
    await chrome.storage.local.set({ [LOG]: lines.slice(-300) });
    await addToRun(line);
  }

  // detail for the saved log only (not the Progress box)
  async function debug(msg) {
    console.log('[eBay listing fill] ·', msg);
    await addToRun(`${new Date().toLocaleTimeString()}      · ${msg}`);
  }

  // a copy of the page's fields, saved into the run log
  async function snapshot(label) {
    let text = '';
    try { text = self.ebayPageLayout ? self.ebayPageLayout() : '(layout code not loaded)'; } catch (e) { text = 'snapshot failed: ' + e.message; }
    await addToRun(null, { at: new Date().toLocaleTimeString(), label, text });
  }

  const desc = el => !el ? 'nothing' : `<${el.tagName.toLowerCase()}${el.getAttribute('name') ? ' name="' + el.getAttribute('name') + '"' : ''}${el.className && typeof el.className === 'string' ? ' class="' + el.className.split(' ').slice(0, 2).join(' ') + '"' : ''}> "${String(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50)}"`;

  async function getJob() { return (await chrome.storage.local.get(JOB))[JOB]; }
  async function saveJob(job) { await chrome.storage.local.set({ [JOB]: job }); }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  async function waitFor(fn, timeout = 6000, step = 200) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try { const v = fn(); if (v) return v; } catch (e) { /* keep waiting */ }
      await sleep(step);
    }
    return null;
  }

  function textOf(el) {
    if (el instanceof HTMLSelectElement) return norm(el.selectedOptions[0] ? el.selectedOptions[0].textContent : '');
    return norm(el.innerText || el.textContent || el.value || el.getAttribute('aria-label') || '');
  }

  // ---------- options: show the pointer / use real mouse & keyboard ----------
  const OPTS = { show: true, real: true };

  // Asks the extension's background page for a real (trusted) click or keypress.
  async function real(msg) {
    try { const r = await chrome.runtime.sendMessage(msg); return !!(r && r.ok); } catch (e) { return false; }
  }

  function pointFor(el) {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + Math.min(r.width / 2, 120)), y: Math.round(r.top + Math.min(r.height / 2, 40)) };
  }

  // the real click only goes ahead if that point on screen really is this element
  function hitAt(el, x, y) {
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    const h = document.elementFromPoint(x, y);
    if (!h) return null;
    if (h === el || el.contains(h)) return h;
    if (h.tagName === 'LABEL' && h.control === el) return h;
    if (el.tagName === 'LABEL' && el.control === h) return h;
    return null;
  }

  function isForbidden(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (!e.matches('button, a, [role=button], input[type=submit]')) continue;
      if (FORBIDDEN.test(textOf(e)) || FORBIDDEN.test(norm(e.getAttribute('aria-label')))) return true;
    }
    return false;
  }

  // A pointer that moves to each field while the job runs, so you can follow along.
  async function showStep(el) {
    if (!OPTS.show || !el || !el.isConnected) return;
    try {
      const d = document;
      let cur = d.getElementById('__ebf_cursor');
      if (!cur) {
        cur = d.createElement('div');
        cur.id = '__ebf_cursor';
        cur.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#2563eb" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
        cur.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;transition:left .35s ease,top .35s ease;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))';
        cur.style.left = innerWidth / 2 + 'px';
        cur.style.top = innerHeight / 2 + 'px';
        d.documentElement.appendChild(cur);
        await sleep(30);
      }
      const { x, y } = pointFor(el);
      cur.style.left = x - 3 + 'px';
      cur.style.top = y - 2 + 'px';
      await sleep(380);
    } catch (e) { /* never let the pointer break a step */ }
  }

  function hidePointer() {
    const cur = document.getElementById('__ebf_cursor');
    if (cur) cur.remove();
  }

  async function click(el) {
    if (!el) return false;
    const t = textOf(el);
    if (FORBIDDEN.test(t) || FORBIDDEN.test(norm(el.getAttribute('aria-label'))) || isForbidden(el)) throw new Error(`Refused to click "${t}": the extension never lists the item.`);
    if (el.type === 'submit' && el.form && /list|submit|publish/i.test(t)) throw new Error(`Refused to click submit "${t}".`);
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    await showStep(el);
    if (OPTS.real) {
      await sleep(100);
      const { x, y } = pointFor(el);
      const hit = hitAt(el, x, y);
      if (hit && !isForbidden(hit) && await real({ type: 'real-click', x, y })) return true;
      await debug(`real click not used on ${desc(el)}: the spot at ${x},${y} is ${desc(document.elementFromPoint(x, y))}; used a simulated click`);
    }
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
    el.click();
    return true;
  }

  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Sets the value, and if the page didn't take it, types it like a person.
  async function typeInto(el, value) {
    el.scrollIntoView({ block: 'center' });
    await showStep(el);
    if (OPTS.real && el.matches('input, textarea')) {
      await sleep(100);
      const { x, y } = pointFor(el);
      if (hitAt(el, x, y) && await real({ type: 'real-click', x, y })) {
        el.focus();
        if (await real({ type: 'real-type', text: value })) {
          await sleep(250);
          if (el.value === value) { el.dispatchEvent(new Event('blur', { bubbles: true })); el.blur(); return true; }
        }
      }
    }
    el.focus();
    setNativeValue(el, value);
    await sleep(200);
    if (el.value !== value) {
      el.focus();
      el.select && el.select();
      document.execCommand('insertText', false, value);
      await sleep(200);
    }
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    el.blur();
    return el.value === value;
  }

  async function pressEnter(el) {
    if (OPTS.real && el && document.activeElement === el && await real({ type: 'real-key', key: 'Enter' })) return;
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    }
  }

  const CONTROLS = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select, button, [role=combobox], [contenteditable=true]';

  // Finds a visible element whose own text is exactly / starts with the given text.
  // exact: whole text equals; otherwise the text contains it.
  function findText(text, { root = document, exact = true, selector = '*' } = {}) {
    const t = norm(text);
    const all = [...root.querySelectorAll(selector)].filter(e => {
      if (!visible(e) || ['SCRIPT', 'STYLE'].includes(e.tagName)) return false;
      const own = norm(e.innerText || e.textContent);
      return exact ? own === t : own.includes(t);
    });
    // smallest (deepest) match
    all.sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
    return all[0] || null;
  }

  function buttonByText(texts, root = document) {
    for (const text of [].concat(texts)) {
      const t = norm(text);
      const els = [...root.querySelectorAll('button, a, [role=button], [role=option], [role=menuitem], [role=menuitemradio], [role=radio], label')]
        .filter(visible);
      const hit = els.find(e => textOf(e) === t) || els.find(e => textOf(e).startsWith(t));
      if (hit) return hit;
    }
    return null;
  }

  // Finds the form control that belongs to a label such as "Item title" or "Brand".
  function fieldByLabel(labels, root = document) {
    for (const label of [].concat(labels)) {
      const t = norm(label);
      const controls = [...root.querySelectorAll(CONTROLS)].filter(visible);
      // aria-label, placeholder, name
      let hit = controls.find(e => [e.getAttribute('aria-label'), e.getAttribute('placeholder'), e.getAttribute('name')]
        .some(a => a && norm(a) === t));
      if (hit) return hit;
      // aria-labelledby
      hit = controls.find(e => {
        const ids = (e.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
        return ids.some(id => { const l = document.getElementById(id); return l && norm(l.textContent) === t; });
      });
      if (hit) return hit;
      // <label>
      for (const lab of root.querySelectorAll('label')) {
        if (norm(lab.textContent) !== t && !norm(lab.textContent).startsWith(t + ' ')) continue;
        const el = lab.htmlFor ? document.getElementById(lab.htmlFor) : lab.querySelector(CONTROLS);
        if (el && visible(el)) return el;
      }
      // plain text followed by a control in the same block
      const textEl = findText(label, { root });
      if (textEl) {
        let box = textEl;
        for (let i = 0; i < 5 && box; i++) {
          const near = [...box.querySelectorAll(CONTROLS)].filter(visible)
            .find(e => e !== textEl && (textEl.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING || e.contains(textEl)));
          if (near) return near;
          box = box.parentElement;
        }
      }
    }
    return null;
  }

  // The block of the page under a heading such as "ITEM SPECIFICS".
  function section(names) {
    for (const name of [].concat(names)) {
      const h = findText(name, { selector: 'h1,h2,h3,h4,h5,[role=heading],legend,span,div,p,strong' });
      if (!h) continue;
      let box = h;
      for (let i = 0; i < 6 && box.parentElement; i++) {
        box = box.parentElement;
        if (box.matches('form, body, main')) break;
        if (box.querySelector(CONTROLS)) return box;
      }
      return h.parentElement || null;
    }
    return null;
  }

  function popupRoots() {
    return [...document.querySelectorAll('[role=dialog], [role=listbox], [role=menu], [aria-modal=true], [class*="menu"], [class*="flyout"], [class*="popover"], [class*="overlay"], [class*="lightbox"], [class*="drawer"]')]
      .filter(visible);
  }

  const OPTION = '[role=option], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=radio], li, label, button';

  // Looks for the option in the dropdown that is open now: near its search box,
  // else in an open popup, else any element with an option role. Never the trigger.
  function optionMatch(value, { input, trigger } = {}) {
    const sq = x => norm(x).replace(/^select\s+/, '').replace(/[\s()]/g, '');
    const t = sq(value);
    const pick = els => {
      els = els.filter(e => visible(e) && e !== trigger && !e.contains(trigger) && !(trigger && trigger.contains(e)) && !e.matches('input'));
      const hits = els.filter(e => sq(textOf(e)) === t);
      // deepest match, then the clickable thing around it
      const leaf = hits.find(e => !hits.some(o => o !== e && e.contains(o)));
      if (!leaf) return null;
      return leaf.closest('button, [role=option], [role=menuitemradio], [role=menuitem], [role=radio], label, li, a') || leaf;
    };
    if (input) {
      let box = input.parentElement;
      for (let i = 0; i < 7 && box; i++, box = box.parentElement) {
        // stop once we have climbed out of this one item specific's row
        if (trigger && [...box.querySelectorAll('[name^="attributes."]')].some(e => e !== trigger)) break;
        const hit = pick([...box.querySelectorAll(OPTION + ', span, div, p')]);
        if (hit) return hit;
      }
    }
    for (const root of popupRoots()) {
      const hit = pick([...root.querySelectorAll(OPTION)]);
      if (hit) return hit;
    }
    return pick([...document.querySelectorAll('[role=option], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]')]);
  }

  function visibleInputs() {
    return [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden])')].filter(visible);
  }

  function closePopups() {
    for (const el of [document.activeElement, document.body]) {
      if (el) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
    }
  }

  // Chooses a value in an eBay dropdown / combobox (or a real <select>).
  async function choose(trigger, value, { custom = false } = {}) {
    if (!trigger) return false;
    if (trigger instanceof HTMLSelectElement) {
      const opt = [...trigger.options].find(o => norm(o.textContent) === norm(value) || norm(o.value) === norm(value))
        || [...trigger.options].find(o => norm(o.textContent).startsWith(norm(value)));
      if (!opt) return false;
      setNativeValue(trigger, opt.value);
      return true;
    }
    const before = new Set(visibleInputs());
    await click(trigger);
    await sleep(500);
    // the search box that opened with the dropdown, else the focused one, else the trigger itself
    let input = visibleInputs().find(e => !before.has(e)) || null;
    const act = document.activeElement;
    if (!input && act && act !== document.body && act.matches('input:not([type=checkbox]):not([type=radio])')) input = act;
    if (!input && trigger.matches('input')) input = trigger;
    // search for the value; if eBay lists it differently ("16 GB" for "16GB"), try other spellings
    const searches = [...new Set([value, value.replace(/(\d)\s*([A-Za-z])/g, '$1 $2'), value.split(/[\s(]/)[0]])];
    let opt = null;
    for (const term of input ? searches : [value]) {
      if (input) { await typeInto(input, term); input.focus(); await sleep(700); }
      opt = await waitFor(() => optionMatch(value, { input, trigger }), term === searches[0] ? 2500 : 1500);
      await debug(`  dropdown: search box ${desc(input)}, searched "${term}" → ${opt ? 'option ' + desc(opt) : 'no matching option'}`);
      if (opt) break;
    }
    if (input && !opt && custom) { await typeInto(input, value); input.focus(); await sleep(700); }
    if (!opt && custom && input) {
      // eBay's "Add custom value" item next to the search box
      let box = input.parentElement;
      for (let i = 0; i < 5 && box && !opt; i++, box = box.parentElement) {
        const hits = [...box.querySelectorAll('button, [role=option], li, a, label, span, div')]
          .filter(e => visible(e) && /^add custom value\b|^add "/i.test((e.innerText || '').trim()) && (e.innerText || '').length < 80);
        const leaf = hits.find(e => !hits.some(o => o !== e && e.contains(o)));
        if (leaf) opt = leaf.closest('button, [role=option], li, a, label') || leaf;
      }
    }
    if (!opt && custom) {
      opt = [...document.querySelectorAll('button, [role=option], li, a, label')].filter(visible)
        .filter(e => e !== trigger && !(e.innerText || '').includes('\n'))
        .find(e => /add custom|custom value|enter your own|use "/i.test(e.innerText || '') || norm(e.innerText).startsWith(`add "${norm(value)}`));
    }
    if (opt) {
      await debug(`  dropdown: clicking ${desc(opt)}`);
      await click(opt);
      await sleep(400);
      // a checkbox-style option list may need "Done": only one right next to this dropdown
      let box = (input || opt).parentElement;
      for (let i = 0; i < 5 && box; i++, box = box.parentElement) {
        const done = [...box.querySelectorAll('button')].find(e => visible(e) && /^(done|apply)$/i.test((e.innerText || '').trim()));
        if (done) { await click(done); break; }
      }
      return true;
    }
    if (input && custom) { await pressEnter(input); await sleep(400); return norm(textOf(trigger)).includes(norm(value)) || norm(input.value) === norm(value); }
    closePopups();
    return false;
  }

  function banner(text, colour) {
    let b = document.getElementById('ebay-listing-fill-banner');
    if (!b) {
      b = document.createElement('div');
      b.id = 'ebay-listing-fill-banner';
      b.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:380px;padding:12px 14px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;color:#fff;box-shadow:0 4px 16px rgba(0,0,0,.3);white-space:pre-wrap;cursor:pointer';
      b.title = 'Click to close';
      b.onclick = () => b.remove();
      document.body.appendChild(b);
    }
    b.style.background = colour || '#0654ba';
    b.textContent = text;
  }

  // ---------- page detection ----------
  function onListingForm() {
    return document.querySelector('input[name="title"]') || fieldByLabel(['Item title']);
  }

  // ---------- steps before the form: prelist search, match, condition ----------
  function catRe(d) {
    return new RegExp(d.categoryRe || d.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  const leafOf = t => String(t || '').split('>').pop().replace(/\s+/g, ' ').trim();

  // eBay's Category panel on the "List an item" page (shown when there's no catalogue match)
  async function prelistCategory(job) {
    const d = job.data;
    const pane = [...document.querySelectorAll('input[aria-label="Enter a category value"], input[placeholder="Enter a category value"]')].find(visible);
    const catButton = document.querySelector('button.category-button, button[aria-label*="Edit category" i]');
    const noneSelected = catButton && /^none selected$/i.test(catButton.innerText.trim());
    if (!pane && !noneSelected) return false;
    const cardsNow = () => [...document.querySelectorAll('button.se-field-card__body, [class*="field-card"] button, button[name]')]
      .filter(b => visible(b) && /^\d+$/.test(b.getAttribute('name') || '') && b.innerText.trim());
    if (!d.category) {
      // a part with no known category: take eBay's top suggestion if it's a computer part, else wait for the user
      if (!pane) return noneSelected ? 'wait' : false;
      if (!job.catAutoTried) {
        job.catAutoTried = true; await saveJob(job);
        const sug = cardsNow().find(b => /^computers\/tablets & networking\s*>/i.test(b.innerText.trim()));
        await debug(`category panel; suggestions: ${cardsNow().filter(b => />/.test(b.innerText)).map(b => b.innerText.trim().replace(/\s+/g, ' ')).join(' | ') || 'none'}`);
        if (sug) {
          const name = sug.innerText.trim().replace(/\s+/g, ' ');
          await log(`Choosing eBay's suggested category: ${name} (check it's right)`);
          d.flags = (d.flags || []).concat(`Category was eBay's suggestion: ${name}. Check it's right.`);
          await saveJob(job);
          await click(sug);
          await sleep(1500);
          const done = [...document.querySelectorAll('button')].find(b => visible(b) && /^done$/i.test(b.innerText.trim()));
          if (done) { await click(done); await sleep(1000); }
          job.noMatchClicks = 0; await saveJob(job);
          return true;
        }
      }
      // search eBay's category panel with words from the line, take the first computer category
      if (!job.catKwDone && (d.categoryKeywords || []).length) {
        job.catKwDone = true; await saveJob(job);
        const isComputer = b => /^computers\/tablets & networking\s*>/i.test(b.innerText.trim());
        const typeRe = d.wantedRe ? new RegExp(d.wantedRe, 'i') : null;
        for (const kw of d.categoryKeywords.slice(0, 4)) {
          await log(`Searching eBay's categories for "${kw}"`);
          await typeInto(pane, kw); pane.focus(); await pressEnter(pane);
          const found = await waitFor(() => cardsNow().filter(isComputer), 5000);
          const list = found || [];
          await debug(`"${kw}" → ${list.map(b => leafOf(b.innerText)).join(' | ') || 'no computer categories'}`);
          const pick = (typeRe && list.find(b => typeRe.test(leafOf(b.innerText)))) || list[0];
          if (!pick) continue;
          const name = pick.innerText.trim().replace(/\s+/g, ' ');
          await log(`Choosing category: ${name} (check it's right)`);
          d.flags = (d.flags || []).concat(`Category was found by searching eBay for "${kw}": ${name}. Check it's right.`);
          await saveJob(job);
          await click(pick); await sleep(1500);
          const done = [...document.querySelectorAll('button')].find(b => visible(b) && /^done$/i.test(b.innerText.trim()));
          if (done) { await click(done); await sleep(1000); }
          job.noMatchClicks = 0; await saveJob(job);
          return true;
        }
        if (pane.value) { await typeInto(pane, ''); await sleep(800); }
      }
      if (!job.catWaitLogged) {
        job.catWaitLogged = true; await saveJob(job);
        await log("eBay wants a category and none of its suggestions is a computer part: pick one in eBay's panel and click Done. It carries on by itself (waits up to 5 minutes).");
        banner("eBay listing fill: pick the category in eBay's panel and click Done. It carries on by itself.", '#b35c00');
      }
      return 'wait';
    }
    if ((job.catTries || 0) >= 6) return false;
    job.catTries = (job.catTries || 0) + 1;
    await saveJob(job);
    if (!pane) { await log('Opening the category panel'); await click(catButton); return true; }
    const re = catRe(d);
    const cards = cardsNow;
    const fits = b => re.test(leafOf(b.innerText));
    await debug(`category panel; looking for /${re.source}/; shown: ${cards().filter(b => />/.test(b.innerText)).map(b => leafOf(b.innerText)).join(' | ') || 'none'}`);
    let card = cards().find(fits);
    if (!card && d.categorySearch && !job.catSearched) {
      job.catSearched = true; await saveJob(job);
      await log(`Searching categories for "${d.categorySearch}"`);
      await typeInto(pane, d.categorySearch);
      pane.focus();
      await pressEnter(pane);
      card = await waitFor(() => cards().find(fits), 5000);
      await debug(`after searching: ${cards().filter(b => />/.test(b.innerText)).map(b => leafOf(b.innerText)).join(' | ') || 'none'}`);
    }
    if (!card) {
      // not found: fall back to eBay's own suggestion (or wait for the user), never stop here
      await log(`eBay's category list doesn't show "${d.category}"`);
      d.flags = (d.flags || []).concat(`eBay's category list didn't show "${d.category}". Check the category.`);
      job.data = Object.assign({}, d, { category: '', categoryRe: '', categorySearch: '', wantedCategory: d.category, wantedRe: d.categoryRe });
      if (pane.value) { await typeInto(pane, ''); await sleep(1500); }
      await saveJob(job);
      return prelistCategory(job);
    }
    await log(`Choosing category: ${card.innerText.trim().replace(/\s+/g, ' ').slice(0, 120)}`);
    await click(card);
    await sleep(1500);
    const chosen = catButton && !/none selected/i.test(catButton.innerText);
    const done = [...document.querySelectorAll('button')].find(b => visible(b) && /^done$/i.test(b.innerText.trim()));
    if (done && (chosen || !cards().some(b => re.test(b.innerText)))) { await click(done); await sleep(1000); }
    job.noMatchClicks = 0;   // allow "Continue without match" again now a category is set
    await saveJob(job);
    return true;
  }

  // The "Used" choice on eBay's condition picker (radio, label or button), if one is showing.
  function usedChoice() {
    const cands = [...document.querySelectorAll('input[type=radio], [role=radio], label, button, [role=option], li')];
    for (const e of cands) {
      let t = textOf(e);
      if (e.matches('input[type=radio]')) {
        const lab = (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)) || e.closest('label');
        t = lab ? textOf(lab) : norm(e.value);
        if (!(visible(e) || (lab && visible(lab)))) continue;
        if (t === 'used' || /^used\b/.test(t) && !/^used\s*[-–]\s*(like new|acceptable|good|very good)/.test(t) && t.length < 120) return lab && visible(lab) ? lab : e;
        continue;
      }
      if (!visible(e)) continue;
      if (t === 'used' || (/^used\s/.test(t) && t.length < 120 && !/without|match/.test(t))) return e;
    }
    return null;
  }

  function describePage() {
    const dialogs = popupRoots().filter(r => r.matches('[role=dialog], [aria-modal=true]'))
      .map(r => norm(r.innerText).slice(0, 80));
    const buttons = [...document.querySelectorAll('button, [role=button], a.btn, input[type=submit]')].filter(visible)
      .map(textOf).filter(t => t && t.length < 40);
    return `page ${location.pathname}; dialogs: ${dialogs.join(' | ') || 'none'}; buttons: ${[...new Set(buttons)].slice(0, 25).join(' / ')}`;
  }

  async function prelistStep(job) {
    // condition picker (a pop-up or a step on the page) shown before the form
    const used = usedChoice();
    if (used && /condition/i.test(document.body.innerText)) {
      const scope = used.closest('[role=dialog], [aria-modal=true], form, section') || document;
      if (!job.conditionClicks || job.conditionClicks < 3) {
        job.conditionClicks = (job.conditionClicks || 0) + 1;
        await saveJob(job);
        await log('Choosing condition: Used');
        await click(used);
        await sleep(600);
      }
      const go = buttonByText(['Continue to listing', 'Continue', 'Done', 'Next', 'Confirm'], scope)
        || buttonByText(['Continue to listing']);
      if (go && !/without|match/i.test(textOf(go))) {
        await log(`Clicking "${go.innerText.trim()}"`);
        await click(go);
      }
      return true;
    }

    // search box on the "what are you selling" page (not eBay's main header search)
    if (/^\/sl\/prelist\/suggest/.test(location.pathname) && (job.searchTries || 0) < 3) {
      const box = [...document.querySelectorAll('input[type=search], input[type=text], input:not([type])')]
        .filter(e => visible(e) && e.id !== 'gh-ac' && !e.closest('#gh, header, [role=banner]'))
        .find(e => /tell us|what are you selling|keyword|search|title|isbn|mpn/i.test(
          [e.placeholder, e.getAttribute('aria-label'), e.name, e.id].join(' '))) ||
        [...document.querySelectorAll('input[type=search], input[type=text], input:not([type])')]
          .find(e => visible(e) && e.id !== 'gh-ac' && !e.closest('#gh, header, [role=banner]'));
      if (box) {
        job.searchTries = (job.searchTries || 0) + 1;
        job.searched = true;
        await saveJob(job);
        await log(`Searching for ${job.data.part}`);
        await typeInto(box, job.data.part);
        box.focus();
        const scope = box.closest('form') || box.parentElement.parentElement.parentElement || document;
        const btn = buttonByText(['Search', 'Get started', 'Continue'], scope) || buttonByText(['Search', 'Get started']);
        if (btn) await click(btn); else await pressEnter(box);
        await sleep(1500);
        if (/^\/sl\/prelist\/suggest/.test(location.pathname) && norm(box.value) === norm(job.data.part)) await pressEnter(box);
        return true;
      }
    }

    // the Category panel must have a category before eBay lets you carry on
    const cat = await prelistCategory(job);
    if (cat) return cat;

    // product match results: carry on without a catalogue match so eBay's
    // product data doesn't overwrite the spec. Click it at most twice.
    const noMatch = buttonByText(['Continue without match', 'Continue without a match', "Can't find a match"]);
    if (noMatch && (job.noMatchClicks || 0) < 2) {
      job.noMatchClicks = (job.noMatchClicks || 0) + 1;
      await saveJob(job);
      await log('Continuing without a catalogue match');
      await click(noMatch);
      return true;
    }

    // category suggestion list
    if (job.data.category && !job.categoryPicked) {
      const cat = findText(job.data.category, { exact: false, selector: 'label, [role=radio], [role=option], li, a' });
      if (cat && /prelist|category/i.test(location.href + document.title)) {
        job.categoryPicked = true;
        await saveJob(job);
        await log(`Choosing category ${job.data.category}`);
        await click(cat);
        await sleep(400);
        const go = buttonByText(['Continue', 'Done', 'Select']);
        if (go && !/without|match/i.test(textOf(go))) await click(go);
        return true;
      }
    }
    if (!job.findMatchClicked) {
      const findMatch = buttonByText(['Find a match']);
      if (findMatch) { job.findMatchClicked = true; await saveJob(job); await click(findMatch); return true; }
    }
    return false;
  }

  // ---------- description ----------
  const escHtml = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function descEditor() {
    const fr = document.querySelector('iframe#se-rte-frame__summary, iframe[aria-label="Description"]')
      || [...((section(['Description']) || document).querySelectorAll('iframe'))].find(visible);
    try {
      const doc = fr && fr.contentDocument;
      if (!doc || !doc.body) return null;
      return doc.body.isContentEditable || doc.designMode === 'on' ? doc.body : (doc.querySelector('[contenteditable=true]') || doc.body);
    } catch (e) { return null; }   // cross-origin: can't read it
  }

  function descriptionShown(d) {
    const ed = descEditor();
    if (ed && norm(ed.innerText || ed.textContent).includes(norm(d.title))) return true;
    const ta = htmlBox();
    return !!(ta && norm(ta.value).includes(norm(escHtml(d.title))));
  }

  // the HTML source box that appears when "Show HTML code" is ticked
  function htmlBox() {
    const sec = section(['Description']) || document;
    return [...sec.querySelectorAll('textarea')].find(e => visible(e) && !/condition/i.test(e.name + e.id))
      || [...document.querySelectorAll('textarea')].find(e => visible(e) && /description|html|rte/i.test(e.name + ' ' + e.id + ' ' + e.className) && !/condition/i.test(e.name + e.id));
  }

  async function fillDescription(d) {
    const html = d.description.split('\n').map(escHtml).join('<br>');
    // 1. eBay's "Show HTML code" view: an ordinary text box, which eBay keeps reliably
    const toggle = document.querySelector('input[name="descriptionEditorMode"]');
    if (toggle) {
      const lab = toggle.id && document.querySelector(`label[for="${CSS.escape(toggle.id)}"]`);
      const flip = async () => { (lab && visible(lab) ? lab : toggle).click(); await sleep(1000); };
      if (!toggle.checked) await flip();
      const ta = await waitFor(htmlBox, 4000);
      if (ta) {
        await typeInto(ta, html);
        ta.dispatchEvent(new Event('change', { bubbles: true }));
        ta.dispatchEvent(new Event('blur', { bubbles: true }));
        await sleep(600);
        const inSource = norm(ta.value).includes(norm(escHtml(d.title)));
        if (toggle.checked) await flip();          // back to the normal view, which picks up the HTML
        await sleep(800);
        const ed = descEditor();
        if (ed && norm(ed.innerText).includes(norm(d.title))) return true;
        if (!ed && inSource) return true;            // can't read the editor, but the source holds it
        await log('  description: the HTML view took it but the normal view didn\'t show it; trying the editor directly');
      } else {
        await log('  description: "Show HTML code" didn\'t show a text box');
        if (toggle.checked) await flip();
      }
    }
    // 2. the editor itself
    const ed = descEditor();
    if (!ed) return false;
    const doc = ed.ownerDocument;
    ed.focus();
    doc.execCommand('selectAll', false, null);
    if (!doc.execCommand('insertHTML', false, html)) ed.innerHTML = html;
    for (const type of ['input', 'keyup', 'change', 'blur']) ed.dispatchEvent(new Event(type, { bubbles: true }));
    await sleep(500);
    return norm(ed.innerText).includes(norm(d.title));
  }

  // ---------- the listing form ----------
  async function fillForm(job) {
    const d = job.data;
    const problems = [];
    const step = async (name, fn) => {
      try {
        const ok = await fn();
        await log(`${ok === false ? '✗' : '✓'} ${name}`);
        if (ok === false) problems.push(name);
      } catch (e) {
        await log(`✗ ${name}: ${e.message}`);
        problems.push(name);
      }
      await sleep(300);
    };

    await step(`Title: ${d.title}`, async () => {
      const el = document.querySelector('input[name="title"]') || fieldByLabel(['Item title', 'Title']);
      return !!el && await typeInto(el, d.title);
    });

    if (d.category) {
      await step(`Category: ${d.category}`, async () => {
        const re = catRe(d);
        const catBtn = () => document.querySelector('button[name="categoryId"]');
        const shown = () => { const c = catBtn(); const sec = section(['Item category']); return (c && re.test(leafOf(c.innerText))) || (!c && sec && re.test(sec.innerText)); };
        if (shown()) return true;
        const beforeInputs = new Set(visibleInputs());
        const beforeEls = new Set([...document.querySelectorAll('body *')].filter(visible));
        const edit = document.querySelector('button[aria-label="Edit Item category"]') || catBtn() || buttonByText(['Edit'], section(['Item category']) || document);
        if (!edit) return false;
        await click(edit);
        await sleep(1500);
        // the category option: text that appeared after clicking Edit and names the category
        const findCat = () => {
          const hits = [...document.querySelectorAll('button, a, label, li, span, div, p, [role=option], [role=radio]')]
            .filter(e => visible(e) && !beforeEls.has(e) && e !== catBtn() && re.test(leafOf(e.innerText)) && (e.innerText || '').length < 250);
          const leaf = hits.find(e => !hits.some(o => o !== e && e.contains(o)));
          return leaf && (leaf.closest('button, a, label, li, [role=option], [role=radio], [role=button]') || leaf);
        };
        let opt = findCat();
        if (!opt) {
          const search = await waitFor(() => visibleInputs().find(e => !beforeInputs.has(e)), 3000);
          if (search) {
            await typeInto(search, d.categorySearch || d.category.replace(/\s*\(.*\)\s*/, ' ').trim());
            search.focus();
            await pressEnter(search);
            opt = await waitFor(findCat, 2500);
            if (!opt) {
              const go = [...document.querySelectorAll('button')].find(e => visible(e) && !beforeEls.has(e) && (/^search$/i.test(e.innerText.trim()) || e.getAttribute('aria-label') === 'Search'));
              if (go) await click(go);
              opt = await waitFor(findCat, 5000);
            }
          }
        }
        if (!opt) {
          await log(`  category list didn't show "${d.category}"`);
        } else {
          await click(opt);
          await sleep(1200);
          const done = [...document.querySelectorAll('button')].find(e => visible(e) && !beforeEls.has(e) && /^(done|save|confirm|select|apply)$/i.test(e.innerText.trim()));
          if (done) { await click(done); await sleep(1200); }
        }
        await waitFor(shown, 5000);
        if (!shown()) {
          // close whatever is still open from the category pop-up
          const close = [...document.querySelectorAll('button')].find(e => visible(e) && !beforeEls.has(e) && /close|cancel/i.test(e.getAttribute('aria-label') || e.innerText));
          if (close) await click(close); else closePopups();
          return false;
        }
        await sleep(2000); // eBay reloads the item specifics for the new category
        return true;
      });
    }

    await step('Condition: Used', async () => {
      const sec = section(['Condition', 'Item condition']) || document;
      const ctl = fieldByLabel(['Item condition', 'Condition'], sec) || buttonByText(['Select condition'], sec);
      if (ctl && /^used\b/.test(textOf(ctl))) return true;
      if (ctl) return choose(ctl, 'Used');
      const radio = buttonByText(['Used'], sec);
      return radio ? await click(radio) : false;
    });

    await step(`Condition description: ${d.conditionDescription}`, async () => {
      const el = document.querySelector('textarea[name*="condition" i], input[name*="conditiondescription" i]')
        || fieldByLabel(['Condition description', 'Item condition description', 'Describe the condition']);
      return !!el && await typeInto(el, d.conditionDescription);
    });

    // Item specifics: eBay loads this section a little after the form, so wait for it
    // and only builds the fields once that part of the page is scrolled into view
    const specCtls = () => [...document.querySelectorAll('button[name^="attributes."], input[name^="attributes."]')];
    await debug(`item specifics before scrolling: ${specCtls().length} fields`);
    for (let tries = 0; tries < 3 && specCtls().length === 0; tries++) {
      const head = findText('Item specifics', { selector: 'h1,h2,h3,h4,[role=heading]' });
      if (head) head.scrollIntoView({ block: 'start' });
      else window.scrollBy(0, innerHeight * 0.8);
      await waitFor(() => specCtls().length > 0, 5000);
    }
    if (!specCtls().length) await log('  item specifics fields haven\'t appeared on the page');
    await sleep(1000);
    await debug(`item specifics fields: ${specCtls().map(e => e.getAttribute('name').slice(11) + '=' + JSON.stringify((e.value || e.innerText || '').trim())).join(', ')}`);
    const specSec = section(['Item specifics']) || document;
    for (const label of ['Show more', 'See more', 'Show all', 'Additional (optional)', 'Optional']) {
      const more = buttonByText([label], specSec);
      if (more && /show|see|optional/i.test(more.innerText) && more.getAttribute('aria-expanded') !== 'true') { try { await click(more); await sleep(500); } catch (e) { /* ignore */ } }
    }
    const sqv = x => norm(x).replace(/[\s()]/g, '');
    const specCtl = name => document.querySelector(`button[name="attributes.${CSS.escape(name)}"], input[name="attributes.${CSS.escape(name)}"]`)
      || fieldByLabel([name], specSec) || fieldByLabel([name]);
    const ownCtl = name => document.querySelector(`button[name="attributes.${CSS.escape(name)}"], input[name="attributes.${CSS.escape(name)}"]`);
    // a specific eBay may call by another name on this form ("Wattage" / "Output Power")
    for (const sp of d.specifics) {
      const names = sp[2] && sp[2].names;
      if (!names) continue;
      const found = names.find(n => ownCtl(n));
      if (found && found !== sp[0]) { await debug(`${sp[0]}: eBay calls it "${found}" here`); sp[0] = found; }
    }
    const specValue = name => { const c = specCtl(name); return !c ? '' : c.matches('input') ? c.value : (c.innerText || ''); };
    const closeDropdown = async name => {
      const c = specCtl(name);
      if (c && c.getAttribute('aria-expanded') === 'true') {
        closePopups(); await sleep(300);
        if (c.getAttribute('aria-expanded') === 'true') { c.click(); await sleep(300); }
      }
    };
    // the row of one item specific (its label, dropdown and "Suggested" buttons)
    const specRow = ctl => {
      let row = ctl;
      while (row.parentElement && ![...row.parentElement.querySelectorAll('[name^="attributes."]')].some(e => e !== ctl)) row = row.parentElement;
      return row;
    };
    const has = (name, value) => sqv(specValue(name)) === sqv(value);

    // Fields never filled from the title: they need facts the line doesn't give
    const SKIP_FIELDS = /warranty|colou?r|country|region of manufacture|modified|bundle|prop 65|non-domestic|height|width|length|depth|weight|year|\bean\b|upc|isbn|gtin|unit quantity|unit type|california|signed|personali[sz]ed|vintage|handmade|theme|character|franchise|custom label|sku/i;
    const STOPV = /^(yes|no|new|used|other|others|unknown|none|n\/a|na|not applicable|does not apply|unbranded|generic|see description|see title|standard|single|multi|various|mixed)$/i;
    const hay = `${d.title} ${d.spec}`;
    // Is this value written in the user's title/spec (as whole words)? "715 W" matches "715W".
    const inTitle = v => {
      v = String(v || '').trim();
      // two-letter codes (AC, DC, LC) only as a capitalised word in the title
      if (/^[A-Z]{2}$/.test(v)) return new RegExp(`(?<![A-Za-z0-9])${v}(?![A-Za-z0-9])`).test(hay);
      if (v.length < 3 || v.length > 80 || STOPV.test(v)) return false;
      if (!/[a-z]/i.test(v) && !/^\d{3,}$/.test(v.replace(/[\s.,]/g, ''))) return false;
      const pat = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
        .replace(/(\d)(?=[a-z])/gi, '$1\\s*').replace(/([a-z])(?=\d)/gi, '$1\\s*');
      return new RegExp(`(?<![a-z0-9])${pat}(?![a-z0-9])`, 'i').test(hay);
    };
    const fromTitle = [];   // [name, value] eBay offered and the title supports

    async function trySpecific(name, value, opts) {
      let ctl = opts && opts.optional ? ownCtl(name) : specCtl(name);
      if (!ctl) {
        // it may be further down, or behind "Show more"
        const more = buttonByText(['Show more'], specSec);
        if (more && more.getAttribute('aria-expanded') !== 'true') { await click(more); await sleep(800); }
        ctl = await waitFor(() => (opts && opts.optional ? ownCtl(name) : specCtl(name)), opts && opts.optional ? 1200 : 3000);
      }
      if (!ctl && opts && opts.optional) { await debug(`${name}: not on eBay's form for this category, skipped`); return 'skip'; }
      if (!ctl) { await log(`  ${name}: field not found on the page`); return false; }
      ctl.scrollIntoView({ block: 'center' });
      await debug(`${name}: field ${desc(ctl)}; want "${value}"`);
      if (has(name, value)) return true;
      if (ctl.matches('input')) { await typeInto(ctl, value); return has(name, value); }
      // 1. eBay's "Suggested:" button under the field
      const chip = [...specRow(ctl).querySelectorAll('button, a')].find(e => e !== ctl && visible(e) && sqv(e.innerText) === sqv(value));
      if (chip) { await click(chip); await sleep(800); await debug(`${name}: clicked eBay's suggested "${chip.innerText.trim()}" → shows "${specValue(name).trim()}"`); if (has(name, value)) return true; }
      // 2. the dropdown
      await choose(ctl, value, { custom: !(opts && opts.custom === false) });
      await sleep(600);
      await closeDropdown(name);
      await sleep(300);
      await debug(`${name}: after the dropdown it shows "${specValue(name).trim()}"${has(name, value) ? ' ✓' : ' ✗'}`);
      return has(name, value);
    }

    // 3. the "Brand: HP / Type: DDR4 SDRAM" tick-boxes eBay shows at the top of item specifics
    async function applyExtracted(failed) {
      const boxes = [...document.querySelectorAll('input[name="extracted-attribute-selector"]')];
      if (!boxes.length) { await debug('eBay shows no suggested specifics (tick-boxes) on this page'); return; }
      const info = boxes.map(bx => {
        const lab = bx.id && document.querySelector(`label[for="${CSS.escape(bx.id)}"]`);
        const txt = (lab ? lab.innerText : bx.closest('label') ? bx.closest('label').innerText : '').trim();
        const name = bx.id.replace(/^extracted-attribute-selector-/, '') || txt.split(':')[0].trim();
        return { bx, lab, name, value: txt.replace(/^[^:]*:\s*/, '') };
      });
      await debug(`eBay's suggested specifics: ${info.map(i => `${i.name}: ${i.value} [${i.bx.checked ? 'ticked' : 'not ticked'}]`).join(' | ')}`);
      const ours = new Set(d.specifics.map(([n]) => n));
      const titled = i => !ours.has(i.name) && !SKIP_FIELDS.test(i.name) && !specValue(i.name).trim() && inTitle(i.value);
      const want = info.filter(i => failed.some(([n, v]) => n === i.name && sqv(v) === sqv(i.value)) || titled(i));
      if (!want.length) { await debug('none of them match the spec'); return; }
      for (const i of want) if (titled(i)) fromTitle.push([i.name, i.value]);
      const before = Object.fromEntries(d.specifics.map(([n]) => [n, specValue(n)]));
      const allNames = [...document.querySelectorAll('[name^="attributes."]')].map(e => e.getAttribute('name').slice(11));
      const beforeAll = Object.fromEntries(allNames.map(n => [n, specValue(n)]));
      for (const i of info) {
        const on = want.includes(i);
        if (i.bx.checked !== on) { (i.lab && visible(i.lab) ? i.lab : i.bx).click(); await sleep(150); }
      }
      let box = boxes[0].parentElement, apply = null;
      for (let k = 0; k < 8 && box && !apply; k++, box = box.parentElement) {
        apply = [...box.querySelectorAll('button')].find(e => visible(e) && /^apply/i.test((e.innerText || '').trim()));
      }
      if (!apply) { await log('  no Apply button next to eBay\'s suggested specifics'); return; }
      await log(`  using eBay's suggested values for: ${want.map(i => i.name).join(', ')}`);
      await debug(`ticked before Apply: ${info.filter(i => i.bx.checked).map(i => i.name).join(', ') || 'none'}; clicking ${desc(apply)}`);
      await click(apply);
      await sleep(2000);
      await debug(`after Apply: ${allNames.map(n => `${n}=${JSON.stringify(specValue(n).trim())}`).join(', ')}`);
      const extra = allNames.filter(n => !want.some(i => i.name === n) && !d.specifics.some(([m]) => m === n) && specValue(n) !== beforeAll[n]);
      if (extra.length) {
        const msg = `eBay also filled ${extra.map(n => `${n}: ${specValue(n)}`).join(', ')}. Your spec doesn't say that: check or clear it.`;
        await log('  ⚠ ' + msg);
        d.flags = (d.flags || []).concat(msg);
      }
      void before;
    }

    // when a field still fails, note how its dropdown is built so it can be fixed
    async function diagnose(name, value) {
      const ctl = specCtl(name);
      if (!ctl || ctl.matches('input')) return;
      const beforeIn = new Set(visibleInputs());
      await click(ctl); await sleep(700);
      const input = visibleInputs().find(e => !beforeIn.has(e));
      if (input) { await typeInto(input, value); input.focus(); await sleep(1200); }
      let box = (input || ctl).parentElement;
      for (let k = 0; k < 3 && box && box.parentElement; k++) box = box.parentElement;
      const bits = [...box.querySelectorAll('*')].filter(e => visible(e) && (e.innerText || '').trim() && (e.innerText || '').length < 60 && e.children.length < 3)
        .slice(0, 18).map(e => `${e.tagName.toLowerCase()}${e.getAttribute('role') ? '[' + e.getAttribute('role') + ']' : ''}.${String(e.className || '').split(' ').slice(0, 2).join('.')}"${e.innerText.trim().replace(/\s+/g, ' ')}"`);
      await log(`  ${name} dropdown: input=${input ? input.name || input.placeholder : 'none'}; ${bits.join(' ')}`);
      closePopups(); await sleep(300); await closeDropdown(name);
    }

    const ok = {};
    // first: eBay's own suggested values, where they exactly match the spec
    try {
      const unset = d.specifics.filter(([n, v]) => specCtl(n) && !has(n, v));
      await applyExtracted(unset);
    } catch (e) { await log('  suggested values: ' + e.message); }
    for (const [name, value, opts] of d.specifics) {
      try { ok[name] = await trySpecific(name, value, opts); } catch (e) { ok[name] = false; await log(`  ${name}: ${e.message}`); }
    }
    let failed = d.specifics.filter(([n]) => !ok[n]);
    if (failed.length) {
      try { await applyExtracted(failed); } catch (e) { await log('  suggested values: ' + e.message); }
      for (const [n, v] of failed) ok[n] = has(n, v);
      failed = d.specifics.filter(([n]) => !ok[n]);
      for (const [n, v] of failed) { try { await diagnose(n, v); } catch (e) { /* ignore */ } }
    }
    // every other empty item specific: pick eBay's own option if your title states it
    const optionTexts = (input, trigger) => {
      let box = (input || trigger).parentElement, best = null;
      for (let i = 0; i < 7 && box; i++, box = box.parentElement) {
        if ([...box.querySelectorAll('[name^="attributes."]')].some(e => e !== trigger)) break;
        best = box;
      }
      if (!best) return [];
      const texts = [...best.querySelectorAll('*')]
        .filter(e => e !== trigger && !trigger.contains(e) && !e.matches('input, textarea, select, script, style') && visible(e) &&
          ![...e.children].some(c => (c.innerText || '').trim()))
        .map(e => (e.innerText || '').trim().replace(/\s+/g, ' '))
        .filter(t => t.length >= 2 && t.length <= 80 && !/^(add custom value|enter your own|done|apply|cancel|close|suggested|selected|popular|search|clear|show more|see all|frequently selected)\b/i.test(t));
      return [...new Set(texts)];
    };
    async function fillFromTitle() {
      const ours = new Set(d.specifics.map(([n]) => n));
      for (const ctl of specCtls().slice(0, 40)) {
        const name = ctl.getAttribute('name').slice(11);
        if (ours.has(name) || SKIP_FIELDS.test(name) || specValue(name).trim() || !ctl.matches('button')) continue;
        const live = await getJob();
        if (!live || !live.active) return;   // stopped
        ctl.scrollIntoView({ block: 'center' });
        const before = new Set(visibleInputs());
        await click(ctl); await sleep(800);
        const input = visibleInputs().find(e => !before.has(e)) || null;
        const texts = optionTexts(input, ctl);
        const matches = texts.filter(inTitle).sort((a, b) => b.length - a.length);
        const best = matches[0];
        await debug(`${name}: eBay offers ${texts.length} option(s)${texts.length ? ' (' + texts.slice(0, 10).join(' | ') + (texts.length > 10 ? ' …' : '') + ')' : ''}; ${best ? `"${best}" is in your title` : 'none is in your title'}`);
        let opt = best && optionMatch(best, { input, trigger: ctl });
        if (opt) {
          await click(opt); await sleep(500);
          // a multi-choice list stays open: tick the other values the title names too (3925 and 3945)
          if (ctl.getAttribute('aria-expanded') === 'true' && input && visible(input)) {
            for (const more of matches.slice(1)) {
              const o = optionMatch(more, { input, trigger: ctl });
              if (o && !/selected|checked/i.test((o.getAttribute('aria-checked') || '') + (o.getAttribute('aria-selected') || '') + o.className)) { await click(o); await sleep(400); }
            }
          }
          let box = (input || opt).parentElement;
          for (let i = 0; i < 5 && box; i++, box = box.parentElement) {
            const done = [...box.querySelectorAll('button')].find(e => visible(e) && /^(done|apply)$/i.test((e.innerText || '').trim()));
            if (done) { await click(done); break; }
          }
        }
        await closeDropdown(name); closePopups(); await sleep(300);
        const shown = specValue(name).trim();
        if (best && shown && matches.some(m => sqv(shown).includes(sqv(m)))) fromTitle.push([name, shown]);
      }
    }
    try { await fillFromTitle(); } catch (e) { await debug('filling from the title: ' + e.message); }
    for (const [n, v] of fromTitle) await log(`✓ ${n}: ${v} (eBay's option, taken from your title)`);
    if (fromTitle.length) d.flags = (d.flags || []).concat(`Taken from your title (eBay's own options): ${fromTitle.map(([n, v]) => `${n}: ${v}`).join(', ')}. Check they're right.`);

    for (const [name, value] of d.specifics) {
      if (ok[name] === 'skip') await log(`– ${name}: ${value} (eBay's form has no ${name} box for this category; it's in the description)`);
      else await step(`${name}: ${value}`, async () => ok[name]);
    }

    await step('Description', () => fillDescription(d));

    await step('Format: Buy it now', async () => {
      const sec = section(['Pricing', 'Price']) || document;
      const ctl = fieldByLabel(['Format', 'Listing format'], sec) || fieldByLabel(['Format', 'Listing format']);
      if (!ctl) return /buy it now/i.test(document.body.innerText);
      if (/buy it now|fixed price/i.test(textOf(ctl))) return true;
      if (await choose(ctl, 'Buy it now') || await choose(ctl, 'Fixed price')) return true;
      return /buy it now/i.test(textOf(ctl));
    });

    await step(`Price: £${d.price}`, async () => {
      const el = document.querySelector('input[name="price"], input[name*="binPrice" i], input[name*="buyItNow" i]')
        || fieldByLabel(['Buy it now price', 'Item price', 'Price']);
      return !!el && await typeInto(el, d.price);
    });

    await step(`Quantity: ${d.qty}`, async () => {
      const el = document.querySelector('input[name="quantity"]') || fieldByLabel(['Quantity', 'Available quantity']);
      return !!el && await typeInto(el, d.qty);
    });

    const priceEl = document.querySelector('input[name="price"]') || fieldByLabel(['Buy it now price', 'Item price', 'Price']);
    if (priceEl) priceEl.scrollIntoView({ block: 'center' });

    job.problems = problems;
    await snapshot(`part ${(job.index || 0) + 1} (${d.part}) after filling`);
    const n = job.queue ? job.queue.length : 1;
    const idx = job.index || 0;
    job.results = job.results || [];
    job.results[idx] = { part: d.part, problems, flags: d.flags || [] };
    const flags = (d.flags || []).map(f => '⚠ ' + f).join('\n');
    const tag = n > 1 ? `Part ${idx + 1}/${n} (${d.part}): ` : '';
    if (problems.length) await log(`${tag}finished with ${problems.length} to fill by hand: ${problems.join(' · ')}`);
    else await log(`${tag}all filled.`);

    if (!job.saveForLater) {
      job.active = false; job.finishedAt = Date.now(); await saveJob(job);
      if (problems.length) banner(`eBay listing fill: done, NOT listed.\nFill by hand: ${problems.join(', ')}.${flags ? '\n' + flags : ''}\nCheck everything, then list it yourself.`, '#b35c00');
      else banner(`eBay listing fill: all filled, NOT listed.${flags ? '\n' + flags : ''}\nCheck price and quantity, then list it yourself.`, '#0b7a33');
      return;
    }

    // Save for later, then go on to the next part
    if (!descriptionShown(d)) {
      await log('  description is empty again: filling it once more before saving');
      if (!(await fillDescription(d))) {
        problems.push('Description');
        job.results[idx].problems = problems;
        await log('  ✗ Description still empty: paste it yourself (Copy description in the popup).');
      }
      await sleep(500);
    }
    const saveBtn = document.querySelector('button[aria-label="Save for later"]') || buttonByText(['Save for later']);
    if (!saveBtn) {
      job.active = false; await saveJob(job);
      await log('Couldn\'t find the "Save for later" button: stopped here so nothing is lost. Save it yourself, then run the remaining parts.');
      banner('eBay listing fill: couldn\'t find "Save for later". Stopped. Save this one yourself.', '#b35c00');
      return;
    }
    job.saving = true;
    await saveJob(job);
    await log(`${tag}clicking Save for later`);
    const urlBefore = location.href;
    await click(saveBtn);
    // if eBay moves to another page, this script stops here and run() carries on after the reload
    const saved = await waitFor(() => location.href !== urlBefore || !saveBtn.isConnected || !visible(saveBtn)
      || [...document.querySelectorAll('[role=alert], [role=status], [aria-live]')].some(e => /saved|draft/i.test(e.innerText || '')), 15000);
    if (!saved) {
      job.saving = false; job.active = false; await saveJob(job);
      await log('Couldn\'t confirm "Save for later" worked (eBay may be showing an error on the page). Stopped so nothing is lost.');
      banner('eBay listing fill: couldn\'t confirm Save for later. Stopped: check the page.', '#b35c00');
      return;
    }
    await sleep(1500);
    await nextPart(await getJob());
  }

  // After a part is saved: start the next one, or finish with a summary.
  async function nextPart(job) {
    if (!job) return;
    const n = job.queue ? job.queue.length : 1;
    const idx = job.index || 0;
    job.saving = false;
    await log(`${n > 1 ? `Part ${idx + 1}/${n}` : 'Listing'} saved for later.`);
    if (!job.queue || idx + 1 >= n) {
      job.active = false; job.finishedAt = Date.now();
      await saveJob(job);
      const res = job.results || [];
      const lines = (job.queue || [job.data]).map((it, i) => {
        const r = res[i];
        if (!r) return `${i + 1}. ${it.part}: not done`;
        const bits = [];
        if (r.problems.length) bits.push('fill by hand: ' + r.problems.join(', '));
        if (r.flags.length) bits.push(`${r.flags.length} warning${r.flags.length > 1 ? 's' : ''}`);
        return `${i + 1}. ${it.part}: saved${bits.length ? ' · ' + bits.join(' · ') : ' ✓'}`;
      });
      await log('All done. Nothing was listed: find them under Drafts / Saved for later.\n' + lines.join('\n'));
      const anyIssue = res.some(r => r && (r.problems.length || r.flags.length));
      banner(`eBay listing fill: ${n} part${n > 1 ? 's' : ''} saved for later, NOT listed.\n${lines.join('\n')}`, anyIssue ? '#b35c00' : '#0b7a33');
      return;
    }
    const next = idx + 1;
    Object.assign(job, {
      index: next, data: job.queue[next], startedAt: Date.now(), active: true, needNewListing: true,
      searched: false, searchTries: 0, noMatchClicks: 0, conditionClicks: 0, catTries: 0, catAutoTried: false, catWaitLogged: false, catSearched: false, catKwDone: false, restarts: 0,
      categoryPicked: false, findMatchClicked: false, problems: [],
    });
    await saveJob(job);
    await log(`Part ${next + 1}/${n}: ${job.data.title}`);
    location.href = PRELIST_URL;
  }

  // ---------- driver ----------
  async function run() {
    if (running) return;
    running = true;
    try {
      let job = await getJob();
      if (!job || !job.active) return;
      OPTS.show = job.showSteps !== false;
      OPTS.real = job.realInput !== false;
      RUN_ID = job.runId || null;
      await debug(`page ${location.pathname} · part ${(job.index || 0) + 1} ${job.data.part} · real mouse ${OPTS.real ? 'on' : 'off'} · pointer ${OPTS.show ? 'on' : 'off'} · v${chrome.runtime.getManifest().version}`);
      if (job.saving) { await nextPart(job); return; }   // the page changed after Save for later
      if (Date.now() - job.startedAt > 20 * 60 * 1000) { await log('Job older than 20 minutes: stopped.'); job.active = false; await saveJob(job); return; }
      if (job.needNewListing) {
        // never fill a form that is already open (it could be the part just saved)
        if (!/^\/sl\/prelist/.test(location.pathname)) { await log('Opening a new listing'); location.href = PRELIST_URL; return; }
        job.needNewListing = false; await saveJob(job);
      }
      const n = job.queue ? job.queue.length : 1;
      banner(`eBay listing fill: working on ${n > 1 ? `part ${(job.index || 0) + 1} of ${n}: ` : ''}${job.data.part}…`);
      let idle = 0;
      const waitUntil = Date.now() + 5 * 60 * 1000;
      for (let i = 0; i < 25; i++) {
        job = await getJob();
        if (!job || !job.active) return;
        if (await waitFor(onListingForm, 1500)) { await sleep(1500); await fillForm(job); return; }
        if (!/ebay\.co\.uk$/.test(location.hostname)) return;
        if (!/^\/(sl|lstng)/.test(location.pathname)) {
          await log('Opening a new listing');
          location.href = PRELIST_URL;
          return;
        }
        const acted = await prelistStep(job);
        if (acted === 'wait' && Date.now() < waitUntil) { i--; idle = 0; await sleep(2000); continue; }
        if (!acted) idle++; else idle = 0;
        if (idle >= 6) break;
        await sleep(acted ? 2500 : 1500);
      }
      if (!(job.restarts >= 1) && !job.catWaitLogged) {
        await log('Not getting anywhere on this page: ' + describePage());
        await snapshot('before starting this part again');
        Object.assign(job, { restarts: 1, needNewListing: true, searched: false, searchTries: 0, noMatchClicks: 0, conditionClicks: 0,
          catTries: 0, catAutoTried: false, catSearched: false, catKwDone: false, categoryPicked: false, findMatchClicked: false });
        await saveJob(job);
        await log('Starting this part again with a new listing');
        location.href = PRELIST_URL;
        return;
      }
      await log('Got stuck before the listing form. What the page shows: ' + describePage());
      await snapshot('stuck before the listing form');
      await log('Do that step yourself (e.g. pick condition Used and Continue to listing); the form fills by itself once it opens. Or click "Fill" again.');
      banner('eBay listing fill: stuck before the listing form. Do this step yourself, then click Fill again in the extension.', '#b35c00');
    } catch (e) {
      await log('Error: ' + e.message);
      await debug('error detail: ' + (e.stack || e).toString().slice(0, 800));
      await snapshot('page when the error happened');
    } finally {
      running = false;
      // hand the mouse and keyboard back once the job is over
      const j = await getJob();
      if (!j || !j.active) { hidePointer(); await real({ type: 'real-done' }); }
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg && msg.type === 'ebay-fill-run') { run(); reply({ ok: true }); }
  });

  run();
})();
