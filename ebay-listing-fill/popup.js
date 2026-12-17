'use strict';

const $ = id => document.getElementById(id);
const PRELIST_URL = 'https://www.ebay.co.uk/sl/prelist/suggest';
let items = [];      // one built item per line
let current = null;  // the item shown in the preview
let selected = 0;

function row(table, name, value) {
  const tr = table.insertRow();
  tr.insertCell().textContent = name;
  tr.insertCell().textContent = value;
}

function buildItems() {
  const lines = $('line').value.split('\n').filter(l => l.trim());
  const single = lines.length === 1;
  return lines.map((line, i) => {
    const r = EbayParse.build(line, { brand: single ? $('brand').value : '' });
    r.lineNo = i + 1;
    if (!r.error && single && $('category').value.trim()) {
      r.category = $('category').value.trim();
      r.categoryRe = r.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      r.categorySearch = r.category.replace(/\s*\(.*\)\s*/, ' ').trim();
    }
    if (!r.error && (!r.price || !r.qty)) r.error = 'price or quantity missing';
    if (r.error) r.raw = line.trim().slice(0, 40);
    return r;
  });
}

function render() {
  $('error').textContent = '';
  items = buildItems();
  const multi = items.length > 1;
  $('multiNote').hidden = !multi;
  $('brand').disabled = $('category').disabled = multi;
  if (selected >= items.length) selected = 0;

  // list of parts
  const t = $('parts'); t.innerHTML = ''; t.hidden = !multi;
  items.forEach((r, i) => {
    const tr = t.insertRow();
    if (r.error) tr.className = 'bad';
    if (i === selected) tr.className += ' sel';
    tr.insertCell().textContent = `${i + 1}.`;
    tr.insertCell().textContent = r.error ? `${r.raw}…  ✗ ${r.error}` : `${r.part}  £${r.price} × ${r.qty}${r.flags.length ? '  ⚠' + r.flags.length : ''}`;
    tr.onclick = () => { selected = i; render(); };
  });
  const bad = items.filter(r => r.error);
  if (bad.length) $('error').textContent = bad.length === 1 && !multi ? bad[0].error : `Line ${bad.map(r => r.lineNo).join(', ')}: needs PART ⇥ spec ⇥ qty ⇥ £price`;

  const r = items[selected];
  if (!r || r.error) { current = null; $('preview').hidden = true; setButtons(); saveDraft(); return; }
  if (!multi) {
    if (!$('brand').value && r.brand) $('brand').placeholder = r.brand + ' (from part number)';
    if (!$('category').value) $('category').placeholder = r.category || "leave eBay's choice";
  }
  current = r;
  $('title').textContent = (multi ? `Part ${selected + 1}: ` : '') + r.title;
  $('titleLen').textContent = `${r.title.length}/80`;
  const s = $('summary'); s.innerHTML = '';
  row(s, 'Category', r.category || "(eBay's choice)");
  row(s, 'Condition', `${r.condition} · ${r.conditionDescription}`);
  row(s, 'Price / Qty', `£${r.price} · ${r.qty} · ${r.format}`);
  row(s, 'Photos', 'none (add them yourself if you want)');
  const sp = $('specifics'); sp.innerHTML = '';
  r.specifics.forEach(([n, v, o]) => row(sp, n, v + (o && o.custom ? '  (custom value)' : '')));
  $('description').textContent = r.description;
  const f = $('flags'); f.innerHTML = '';
  r.flags.forEach(x => { const li = document.createElement('li'); li.textContent = x; f.appendChild(li); });
  $('preview').hidden = false;
  setButtons();
  saveDraft();
}

function saveDraft() {
  chrome.storage.local.set({ ebayFillDraft: { line: $('line').value, brand: $('brand').value, category: $('category').value } });
}

function setButtons() {
  const ok = items.length > 0 && items.every(r => !r.error);
  $('fill').disabled = !ok;
  $('mode').textContent = items.length > 1
    ? `Fills each part, clicks Save for later, then starts the next.`
    : items.length === 1 ? 'Fills the listing and leaves it open for you to check. (Paste several lines to save each one for later.)' : '';
  $('fill').textContent = items.length > 1 ? `Fill ${items.length} eBay listings, one after another` : 'Fill eBay listing in this tab';
  $('copyTitle').disabled = !current;
  $('copyDesc').disabled = !current;
}

async function fill() {
  if (!items.length || items.some(r => r.error)) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const job = {
    active: true, startedAt: Date.now(), searched: false,
    queue: items, index: 0, data: items[0], results: [],
    showSteps: $('showSteps').checked,
    realInput: $('realInput').checked,
    saveForLater: items.length > 1,   // one part: leave it open; several: Save for later after each
    needNewListing: items.length > 1,
  };
  const v = chrome.runtime.getManifest().version;
  const head = items.length > 1 ? `Started ${items.length} parts (v${v}). Part 1/${items.length}: ${items[0].title}` : `Started (v${v}): ${items[0].title}`;
  // a full record of this run, kept with the last 10 runs for "Download logs"
  job.runId = Date.now().toString(36);
  const { ebayFillRuns: runs = [] } = await chrome.storage.local.get('ebayFillRuns');
  runs.push({
    id: job.runId, started: new Date().toString(), version: chrome.runtime.getManifest().version,
    options: `real mouse & keyboard ${job.realInput ? 'on' : 'off'}, pointer ${job.showSteps ? 'on' : 'off'}`,
    lines: items.map((r, i) => `  line ${i + 1}: ${r.part} | ${r.spec} | ${r.qty} | £${r.price}  →  ${r.title} · ${r.category || "eBay's category"} · ${r.specifics.map(([n, v]) => n + ': ' + v).join(', ')}`)
      .concat(`${new Date().toLocaleTimeString()}  ${head}`),
    snaps: [],
  });
  while (runs.length > 10) runs.shift();
  await chrome.storage.local.set({ ebayFillJob: job, ebayFillRuns: runs, ebayFillLog: [`${new Date().toLocaleTimeString()}  ${head}`] });

  if (!tab || !/^https:\/\/www\.ebay\.co\.uk\//.test(tab.url || '')) {
    // not on eBay: open a new listing in this tab; the page script picks the job up
    await chrome.tabs.update(tab.id, { url: PRELIST_URL });
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'ebay-fill-run' });
  } catch (e) {
    // page was open before the extension was installed/reloaded
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  }
}

async function copy(text, btn) {
  await navigator.clipboard.writeText(text);
  const old = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = old; }, 1200);
}

function showLog(lines) {
  $('log').textContent = (lines && lines.length) ? lines.join('\n') : 'Nothing run yet.';
  $('log').scrollTop = $('log').scrollHeight;
}

$('line').addEventListener('input', render);
$('brand').addEventListener('input', render);
$('category').addEventListener('input', render);
$('fill').addEventListener('click', fill);
$('copyTitle').addEventListener('click', e => copy(current.title, e.target));
$('copyDesc').addEventListener('click', e => copy(current.description, e.target));
$('stop').addEventListener('click', async () => {
  const { ebayFillJob: job } = await chrome.storage.local.get('ebayFillJob');
  if (job) { job.active = false; await chrome.storage.local.set({ ebayFillJob: job }); }
  const { ebayFillLog: lines = [] } = await chrome.storage.local.get('ebayFillLog');
  lines.push(`${new Date().toLocaleTimeString()}  Stopped.`);
  chrome.runtime.sendMessage({ type: 'real-done' }).catch(() => {});   // hand the mouse back
  await chrome.storage.local.set({ ebayFillLog: lines });
});

$('capture').addEventListener('click', async e => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] });
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => self.ebayPageLayout() });
  const { ebayFillLog: lines = [] } = await chrome.storage.local.get('ebayFillLog');
  const text = res.result + '\n\n=== Progress log ===\n' + lines.join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = `ebay-page-layout-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.txt`;
  a.click();
  e.target.textContent = 'Saved to Downloads';
  setTimeout(() => { e.target.textContent = 'Save page layout (for fixing)'; }, 2000);
});

// every saved run, newest first, with detail lines and page snapshots
$('logs').addEventListener('click', async e => {
  const { ebayFillRuns: runs = [] } = await chrome.storage.local.get('ebayFillRuns');
  const out = [`eBay Listing Fill logs · saved ${new Date().toString()} · extension v${chrome.runtime.getManifest().version}`, `${runs.length} run(s), newest first`, ''];
  for (const r of runs.slice().reverse()) {
    out.push('='.repeat(78), `RUN started ${r.started} · v${r.version} · ${r.options}`, '='.repeat(78));
    out.push(...r.lines, '');
    for (const s of r.snaps) out.push(`----- page snapshot at ${s.at}: ${s.label} -----`, s.text, '');
  }
  if (!runs.length) out.push('No runs saved yet: they are recorded from version 1.2.0 on.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/plain' }));
  const d = new Date();
  a.download = `ebay-fill-logs-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.txt`;
  a.click();
  e.target.textContent = 'Saved to Downloads';
  setTimeout(() => { e.target.textContent = 'Download logs'; }, 2000);
});

// the two options are remembered between runs
for (const id of ['showSteps', 'realInput']) {
  $(id).addEventListener('change', () => chrome.storage.local.set({ ['ebayOpt_' + id]: $(id).checked }));
}
chrome.storage.local.get(['ebayOpt_showSteps', 'ebayOpt_realInput']).then(o => {
  if (o.ebayOpt_showSteps === false) $('showSteps').checked = false;
  if (o.ebayOpt_realInput === false) $('realInput').checked = false;
});
$('ver').textContent = 'v' + chrome.runtime.getManifest().version;

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.ebayFillLog) showLog(changes.ebayFillLog.newValue);
});

chrome.storage.local.get(['ebayFillDraft', 'ebayFillLog']).then(({ ebayFillDraft: d, ebayFillLog: lines }) => {
  if (d) { $('line').value = d.line || ''; $('brand').value = d.brand || ''; $('category').value = d.category || ''; }
  showLog(lines);
  render();
});
