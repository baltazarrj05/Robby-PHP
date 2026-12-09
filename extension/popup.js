const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const AUTO = '__auto__';
let macros = {};
let armed = false; // second click needed when a line doesn't fit the chosen task

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function showTab(which) {
  $('tabRun').classList.toggle('on', which === 'run');
  $('tabRec').classList.toggle('on', which === 'rec');
  $('paneRun').classList.toggle('hidden', which !== 'run');
  $('paneRec').classList.toggle('hidden', which !== 'rec');
}
$('tabRun').onclick = () => showTab('run');
$('tabRec').onclick = () => showTab('rec');
$('openEditor').onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
$('openHistory').onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: 'history.html' }); };
$('installStarters').onclick = async (e) => { e.preventDefault(); await send({ type: 'templates:install' }); loadMacros(); };

async function loadMacros() {
  const st = await chrome.storage.local.get(['macros', 'lastMacro', 'draft']);
  macros = st.macros || {};
  const list = Object.values(macros).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  $('noMacros').classList.toggle('hidden', list.length > 0);
  $('runForm').classList.toggle('hidden', list.length === 0);
  const hasAuto = list.some((m) => m.pattern);
  $('macro').innerHTML =
    (hasAuto ? `<option value="${AUTO}">⚡ Auto – pick the task from what I type</option>` : '') +
    list.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  if (st.lastMacro && (macros[st.lastMacro] || (st.lastMacro === AUTO && hasAuto))) $('macro').value = st.lastMacro;
  if (st.draft) $('values').value = st.draft;
  updateHelp();
}

function jobsFromInput() {
  const lines = $('values').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const sel = $('macro').value;
  return lines.map((line) => {
    const m = sel === AUTO ? Robby.autoPick(line, macros) : macros[sel];
    return { line, macro: m, vars: m ? Robby.parseLine(line, m) : null, warn: m && sel !== AUTO ? Robby.warnFor(line, m, macros) : null };
  });
}

function updateHelp() {
  const sel = $('macro').value;
  if (sel === AUTO) {
    const ex = Object.values(macros).filter((m) => m.pattern && m.example).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    $('valuesLabel').textContent = 'Type it like you would tell Claude – one per line';
    $('values').placeholder = ex.map((m) => m.example).join('\n') || 'PPT123456';
  } else if (macros[sel]) {
    const m = macros[sel];
    $('valuesLabel').textContent = `${m.variables.join(' + ')} – one per line`;
    $('values').placeholder = m.example || m.variables.map((v) => v + '-value').join(' ');
  }
  renderPreview();
}

function renderPreview() {
  const jobs = jobsFromInput();
  armed = false;
  $('runBtn').textContent = '▶ Run';
  $('preview').innerHTML = jobs.map((j) => j.warn
    ? `<div class="warn">⚠ "${esc(j.line)}" – ${esc(j.warn)}</div>`
    : j.macro
    ? `<div>✔ <b>${esc(j.macro.name)}</b> · ${Object.entries(j.vars).filter(([, v]) => v).map(([k, v]) => `${k}=${esc(v)}`).join(', ')}</div>`
    : `<div class="bad">✖ "${esc(j.line)}" – no task matches this</div>`).join('');
}

$('macro').onchange = () => { chrome.storage.local.set({ lastMacro: $('macro').value }); updateHelp(); };
$('values').addEventListener('input', () => { chrome.storage.local.set({ draft: $('values').value }); renderPreview(); });

function renderRun(run) {
  if (!run || (!run.running && !run.message)) return;
  $('runBtn').classList.toggle('hidden', !!run.running);
  $('stopBtn').classList.toggle('hidden', !run.running);
  const txt = run.running
    ? `Running ${run.row}/${run.totalRows}: "${run.macroName}" – step ${run.step}/${run.totalSteps}\n${run.message}`
    : run.message + (run.error && run.error !== 'Stopped' ? '\n→ Open Log ↗ to see a screenshot of the moment it stopped, then Edit tasks ↗ → 🎯 on that step to re-teach it.' : '');
  $('status').className = run.running ? '' : run.error ? 'bad' : 'ok';
  const res = (run.results || []).map((r) => {
    const cap = Object.entries(r.captured || {}).map(([k, v]) => `${k} ${v}`).join(', ');
    return `${r.ok ? '✔' : '✖'} ${r.value}${cap ? ' → ' + cap : ''}${r.ok ? '' : ' – ' + r.error}`;
  }).join('\n');
  $('status').textContent = txt + (res ? '\n\n' + res : '');
}

// Prefer the current tab; if it isn't on the task's site, reuse an open tab that is.
async function pickTab(jobs) {
  const tab = await activeTab();
  const host = Robby.host(jobs[0].macro);
  if (!host || (tab.url && tab.url.includes(host))) return tab;
  const other = await Robby.findTab(host);
  return other || tab;
}

$('runBtn').onclick = async () => {
  const jobs = jobsFromInput();
  if (!jobs.length) { $('values').focus(); $('status').className = 'bad'; $('status').textContent = 'Type at least one line, e.g. PPT1091351'; return; }
  const bad = jobs.find((j) => !j.macro);
  if (bad) { $('status').className = 'bad'; $('status').textContent = `No task matches "${bad.line}". Pick a task from the list, or set an input pattern in Edit tasks.`; return; }
  const warned = jobs.filter((j) => j.warn);
  if (warned.length && !armed) {
    armed = true;
    $('status').className = 'bad';
    $('status').textContent = `⚠ Check the task: ${warned[0].warn}\nTip: choose ⚡ Auto to pick the right task automatically.\nClick "Run anyway" only if you are sure.`;
    $('runBtn').textContent = '⚠ Run anyway';
    return;
  }
  armed = false;
  $('runBtn').textContent = '▶ Run';
  const tab = await pickTab(jobs);
  const res = await send({ type: 'run:start', tabId: tab.id, jobs: jobs.map((j) => ({ macroId: j.macro.id, line: j.line })) });
  if (res && res.error) { $('status').className = 'bad'; $('status').textContent = res.error; return; }
  chrome.storage.local.set({ draft: '' });
};
$('values').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('runBtn').click(); }
});
$('stopBtn').onclick = () => send({ type: 'run:stop' });

chrome.runtime.onMessage.addListener((msg) => { if (msg.type === 'run:update') renderRun(msg.run); });

// ---- recording ----
async function refreshRec() {
  const st = await send({ type: 'rec:status' });
  const on = st && st.recording;
  $('recIdle').classList.toggle('hidden', on);
  $('recActive').classList.toggle('hidden', !on);
  if (on) { $('recCount').textContent = `(${st.count} steps)`; showTab('rec'); }
}
$('recStart').onclick = async () => {
  const tab = await activeTab();
  if (!tab || !Robby.allowed(tab.url)) { alert('For safety, recording only works on Dynamics 365 pages (https://….dynamics.com). Open F&O in this tab first.'); return; }
  const samples = {};
  if ($('recSample').value.trim()) samples.PPT = $('recSample').value.trim();
  if ($('recSample2').value.trim()) samples.TRACKING = $('recSample2').value.trim();
  await send({ type: 'rec:start', tabId: tab.id, name: $('recName').value.trim() || 'New task', samples });
  window.close();
};
$('recStop').onclick = async () => {
  const id = await send({ type: 'rec:stop', save: true });
  await refreshRec();
  await loadMacros();
  if (id) { $('macro').value = id; updateHelp(); showTab('run'); $('status').className = 'ok'; $('status').textContent = 'Saved! Type a PPT number and press Enter. Use "Edit tasks" to fine-tune steps or set an auto-pick pattern.'; }
};
$('recCancel').onclick = async () => { if (confirm('Discard this recording?')) { await send({ type: 'rec:stop', save: false }); refreshRec(); } };

chrome.storage.local.get('showSteps').then(({ showSteps }) => ($('showSteps').checked = showSteps !== false));
$('showSteps').onchange = () => chrome.storage.local.set({ showSteps: $('showSteps').checked });
chrome.storage.local.get('realInput').then(({ realInput }) => ($('realInput').checked = realInput !== false));
$('realInput').onchange = () => chrome.storage.local.set({ realInput: $('realInput').checked });

$('ver').textContent = 'v' + chrome.runtime.getManifest().version;

(async () => {
  await loadMacros();
  await refreshRec();
  renderRun(await send({ type: 'run:status' }));
  $('values').focus();
})();
