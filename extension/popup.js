const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const AUTO = '__auto__';
const icon = (n, z) => Icons.svg(n, z);
const kindTag = (m) => { const k = Robby.kind(m); return k === 'X' ? '' : `<span class="kind ${k}">${k}</span>`; };
// a short message in the status card (errors, warnings, "saved")
function say(kind, title, body) {
  $('status').className = kind;
  $('status').innerHTML = `<div class="hd">${icon(kind === 'ok' ? 'check' : 'alert', 17)}<span>${esc(title)}</span></div>${body ? `<div class="bd">${esc(body)}</div>` : ''}`;
}
function setRunLabel(armedNow) {
  $('runBtn').classList.toggle('armed', armedNow);
  $('runBtn').querySelector('.lb').textContent = armedNow ? 'Run anyway' : 'Run';
}
let macros = {};
let history = [];
// the last run of this line stopped after a step that can't be repeated (picking list / Confirm)?
function unfinished(line, m) {
  const h = history.find((x) => x.value === line && x.task === m.name);
  return h && !h.ok && h.resumeAt != null ? h : null;
}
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
  const st = await chrome.storage.local.get(['macros', 'lastMacro', 'draft', 'history']);
  history = st.history || [];
  macros = st.macros || {};
  const list = Object.values(macros).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  $('noMacros').classList.toggle('hidden', list.length > 0);
  $('runForm').classList.toggle('hidden', list.length === 0);
  const hasAuto = list.some((m) => m.pattern);
  $('macro').innerHTML =
    (hasAuto ? `<option value="${AUTO}">Auto – pick the task from what I type</option>` : '') +
    list.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  if (st.lastMacro && (macros[st.lastMacro] || (st.lastMacro === AUTO && hasAuto))) $('macro').value = st.lastMacro;
  if (st.draft) $('values').value = st.draft;
  grow();
  updateHelp();
}

function jobsFromInput() {
  const lines = $('values').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const sel = $('macro').value;
  return lines.map((line) => {
    const m = sel === AUTO ? Robby.autoPick(line, macros) : macros[sel];
    const u = m && unfinished(line, m);
    const warn = u ? `The last run already got past “${u.passed}” – starting again would repeat it. Use Resume instead, or finish it by hand.`
      : m && sel !== AUTO ? Robby.warnFor(line, m, macros) : null;
    return { line, macro: m, vars: m ? Robby.parseLine(line, m) : null, warn, resumeId: u ? u.id : null };
  });
}

function updateHelp() {
  const sel = $('macro').value;
  if (sel === AUTO) {
    const ex = Object.values(macros).filter((m) => m.pattern && m.example).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    $('valuesLabel').textContent = 'What to run – type it like you’d tell Claude';
    $('values').placeholder = ex.map((m) => m.example).join('\n') || 'PPT123456';
  } else if (macros[sel]) {
    const m = macros[sel];
    $('valuesLabel').textContent = m.variables.join(' + ');
    $('values').placeholder = m.example || m.variables.map((v) => v + '-value').join(' ');
  }
  renderPreview();
}

function renderPreview() {
  const jobs = jobsFromInput();
  armed = false;
  setRunLabel(false);
  $('preview').innerHTML = jobs.map((j) => {
    if (!j.macro) return `<div class="job bad"><span class="st">${icon('x', 12)}</span><div class="b"><div class="n"><span>${esc(j.line)}</span></div><div class="msg">No task matches this line</div></div></div>`;
    const vars = Object.entries(j.vars).filter(([, v]) => v).map(([k, v]) => `<span><b>${esc(k)}</b> ${esc(v)}</span>`).join('');
    const head = `<div class="n">${kindTag(j.macro)}<span>${esc(Robby.shortName(j.macro))}</span></div>`;
    return j.warn
      ? `<div class="job warn"><span class="st">${icon('alert', 12)}</span><div class="b">${head}<div class="msg">“${esc(j.line)}” – ${esc(j.warn)}</div></div></div>`
      : `<div class="job"><span class="st">${icon('check', 12)}</span><div class="b">${head}<div class="v">${vars}</div></div></div>`;
  }).join('');
}

$('macro').onchange = () => { chrome.storage.local.set({ lastMacro: $('macro').value }); updateHelp(); };
const grow = () => { const t = $('values'); t.style.height = 'auto'; t.style.height = Math.min(Math.max(t.scrollHeight + 2, 54), 150) + 'px'; };
$('values').addEventListener('input', () => { document.body.classList.remove('finished'); chrome.storage.local.set({ draft: $('values').value }); renderPreview(); grow(); });

function renderRun(run) {
  if (!run || (!run.running && !run.message)) return;
  document.body.classList.toggle('running', !!run.running);
  document.body.classList.toggle('finished', !run.running);
  $('runBtn').classList.toggle('hidden', !!run.running);
  $('stopBtn').classList.toggle('hidden', !run.running);
  const results = run.results || [];
  const res = results.map((r) => {
    const cap = Object.entries(r.captured || {}).map(([k, v]) => `${esc(k)} <code>${esc(v)}</code>`).join(' · ');
    const resume = !run.running && !r.ok && r.resumeAt != null && r.id
      ? `<div class="resume"><span>Already past <b>${esc(r.passed)}</b> – don't restart.</span><button data-resume="${esc(r.id)}">${icon('play', 12)}Resume from step ${r.resumeAt + 1}</button></div>` : '';
    return `<div class="${r.ok ? 'y' : 'n'}">${icon(r.ok ? 'check' : 'x', 14)}<span><b>${esc(r.value)}</b>${cap ? ' → ' + cap : ''}${r.ok ? '' : ` – ${esc(r.error)}`}${resume}</span></div>`;
  }).join('');
  if (run.running) {
    const pct = run.totalSteps ? Math.round((100 * Math.max(0, run.step - 1)) / run.totalSteps) : 0;
    $('status').className = 'run';
    $('status').innerHTML = `<div class="hd"><span class="spin"></span><span>${run.totalRows > 1 ? `${run.row} of ${run.totalRows} · ` : ''}${esc(run.macroName || 'Starting…')}</span><span class="muted" style="margin-left:auto;font-weight:500;white-space:nowrap;padding-left:8px">${run.totalSteps ? `Step ${run.step}/${run.totalSteps}` : ''}</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div><div class="bd">${esc(run.message || '')}</div>${res ? `<div class="res">${res}</div>` : ''}`;
    return;
  }
  const okN = results.filter((r) => r.ok).length;
  const badN = results.length - okN;
  const stopped = run.error === 'Stopped';
  const title = !results.length ? run.message
    : stopped ? `Stopped · ${okN} of ${results.length} done`
    : badN ? (okN ? `${okN} of ${results.length} done · ${badN} failed` : (results.length > 1 ? `All ${results.length} failed` : 'Failed'))
    : (results.length > 1 ? `All ${results.length} done` : 'Done');
  $('status').className = run.error ? 'bad' : 'ok';
  $('status').innerHTML = `<div class="hd">${icon(run.error ? 'alert' : 'check', 17)}<span>${esc(title)}</span>
      ${run.error && !stopped ? `<button class="logbtn" id="seeLog">${icon('log', 13)}Run log</button>` : ''}</div>
    ${res ? `<div class="res" style="padding-top:10px">${res}</div>` : `<div class="bd">${esc(run.message)}</div>`}`;
  const sl = $('seeLog');
  if (sl) sl.onclick = () => chrome.tabs.create({ url: 'history.html' });
  $('status').querySelectorAll('[data-resume]').forEach((b) => (b.onclick = () => resume(b.dataset.resume)));
}

async function resume(id) {
  const res = await send({ type: 'run:resume', id });
  if (res && res.error) say('bad', res.error);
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
  if (!jobs.length) { $('values').focus(); say('bad', 'Type at least one line', 'e.g. PPT1091351 SO'); return; }
  const bad = jobs.find((j) => !j.macro);
  if (bad) { say('bad', `No task matches “${bad.line}”`, 'Pick a task from the list, or set an input pattern in Edit tasks.'); return; }
  const warned = jobs.filter((j) => j.warn);
  if (warned.length && !armed) {
    armed = true;
    say('bad', 'Check the task', `${warned[0].warn}\nTip: choose “Auto” to pick the right task automatically. Click “Run anyway” only if you are sure.`);
    setRunLabel(true);
    return;
  }
  armed = false;
  setRunLabel(false);
  const tab = await pickTab(jobs);
  const res = await send({ type: 'run:start', tabId: tab.id, jobs: jobs.map((j) => ({ macroId: j.macro.id, line: j.line })) });
  if (res && res.error) { say('bad', res.error); return; }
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
  if (on) { $('recCount').textContent = `· ${st.count} step${st.count === 1 ? '' : 's'}`; showTab('rec'); }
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
  if (id) { $('macro').value = id; updateHelp(); showTab('run'); say('ok', 'Recording saved', 'Type a PPT number and press Enter. Use Edit tasks to fine-tune steps or set an auto-pick pattern.'); }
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
chrome.storage.onChanged.addListener((c) => { if (c.history) { history = c.history.newValue || []; renderPreview(); } });
