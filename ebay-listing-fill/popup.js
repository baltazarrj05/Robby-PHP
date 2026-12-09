'use strict';

const $ = id => document.getElementById(id);
const PRELIST_URL = 'https://www.ebay.co.uk/sl/prelist/suggest';
let current = null;

function row(table, name, value) {
  const tr = table.insertRow();
  tr.insertCell().textContent = name;
  tr.insertCell().textContent = value;
}

function render() {
  const line = $('line').value;
  $('error').textContent = '';
  if (!line.trim()) { current = null; $('preview').hidden = true; setButtons(); return; }
  const r = EbayParse.build(line, { brand: $('brand').value });
  if (r.error) { current = null; $('error').textContent = r.error; $('preview').hidden = true; setButtons(); return; }
  if ($('category').value.trim()) {
    r.category = $('category').value.trim();
    r.categoryRe = r.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    r.categorySearch = r.category.replace(/\s*\(.*\)\s*/, ' ').trim();
  }
  if (!$('brand').value && r.brand) $('brand').placeholder = r.brand + ' (from part number)';
  if (!$('category').value) $('category').placeholder = r.category || "leave eBay's choice";
  current = r;

  $('title').textContent = r.title;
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
  r.flags.forEach(t => { const li = document.createElement('li'); li.textContent = t; f.appendChild(li); });
  $('preview').hidden = false;
  setButtons();
  chrome.storage.local.set({ ebayFillDraft: { line, brand: $('brand').value, category: $('category').value } });
}

function setButtons() {
  const ok = !!current && !!current.price && !!current.qty;
  $('fill').disabled = !ok;
  $('copyTitle').disabled = !current;
  $('copyDesc').disabled = !current;
}

async function fill() {
  if (!current) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const job = { active: true, startedAt: Date.now(), searched: false, data: current };
  await chrome.storage.local.set({ ebayFillJob: job, ebayFillLog: [`${new Date().toLocaleTimeString()}  Started: ${current.title}`] });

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
  await chrome.storage.local.set({ ebayFillLog: lines });
});

$('capture').addEventListener('click', async e => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] });
  const { ebayFillLog: lines = [] } = await chrome.storage.local.get('ebayFillLog');
  const text = res.result + '\n\n=== Progress log ===\n' + lines.join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = `ebay-page-layout-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.txt`;
  a.click();
  e.target.textContent = 'Saved to Downloads';
  setTimeout(() => { e.target.textContent = 'Save page layout (for fixing)'; }, 2000);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.ebayFillLog) showLog(changes.ebayFillLog.newValue);
});

chrome.storage.local.get(['ebayFillDraft', 'ebayFillLog']).then(({ ebayFillDraft: d, ebayFillLog: lines }) => {
  if (d) { $('line').value = d.line || ''; $('brand').value = d.brand || ''; $('category').value = d.category || ''; }
  showLog(lines);
  render();
});
