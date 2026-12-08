const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
let macros = {};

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

async function loadMacros() {
  const st = await chrome.storage.local.get(['macros', 'lastMacro', 'lastValues']);
  macros = st.macros || {};
  const list = Object.values(macros).sort((a, b) => a.name.localeCompare(b.name));
  $('noMacros').classList.toggle('hidden', list.length > 0);
  $('runForm').classList.toggle('hidden', list.length === 0);
  $('macro').innerHTML = list.map((m) => `<option value="${m.id}">${m.name.replace(/</g, '&lt;')}</option>`).join('');
  if (st.lastMacro && macros[st.lastMacro]) $('macro').value = st.lastMacro;
  updateValuesLabel();
}

function updateValuesLabel() {
  const m = macros[$('macro').value];
  if (!m) return;
  const vars = m.variables || ['PPT'];
  if (vars.length === 1) {
    $('valuesLabel').textContent = `${vars[0]} number(s) – one per line`;
    $('values').placeholder = 'PPT123456\nPPT123457';
  } else {
    $('valuesLabel').textContent = `One line per run: ${vars.join(', ')} (comma or tab separated)`;
    $('values').placeholder = vars.map((v) => v + '-value').join(', ');
  }
}
$('macro').onchange = () => { chrome.storage.local.set({ lastMacro: $('macro').value }); updateValuesLabel(); };

function renderRun(run) {
  if (!run || (!run.running && !run.message)) return;
  $('runBtn').classList.toggle('hidden', !!run.running);
  $('stopBtn').classList.toggle('hidden', !run.running);
  let txt = run.running
    ? `Running "${run.macroName}" – ${run.row}/${run.totalRows}, step ${run.step}/${run.totalSteps}\n${run.message}`
    : run.message;
  $('status').className = run.running ? '' : run.error ? 'bad' : 'ok';
  const res = (run.results || []).map((r) => `${r.ok ? '✔' : '✖'} ${r.value}${r.ok ? '' : ' – ' + r.error}`).join('\n');
  $('status').textContent = txt + (res ? '\n\n' + res : '');
}

$('runBtn').onclick = async () => {
  const m = macros[$('macro').value];
  if (!m) return;
  const lines = $('values').value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) { $('values').focus(); $('status').className = 'bad'; $('status').textContent = 'Enter at least one PPT number.'; return; }
  const rows = lines.map((l) => (m.variables.length > 1 ? l.split(/\t|,/).map((s) => s.trim()) : [l]));
  const tab = await activeTab();
  chrome.storage.local.set({ lastMacro: m.id });
  const res = await send({ type: 'run:start', tabId: tab.id, macroId: m.id, rows });
  if (res && res.error) { $('status').className = 'bad'; $('status').textContent = res.error; }
};
$('values').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('runBtn').click(); });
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
  if (!tab || !/^https?:|^file:/.test(tab.url || '')) { alert('Open the website you want to automate first, then start recording.'); return; }
  const sample = $('recSample').value.trim();
  await send({ type: 'rec:start', tabId: tab.id, name: $('recName').value.trim() || 'New task', samples: sample ? { PPT: sample } : {} });
  window.close();
};
$('recStop').onclick = async () => {
  const id = await send({ type: 'rec:stop', save: true });
  await refreshRec();
  await loadMacros();
  if (id) { $('macro').value = id; showTab('run'); $('status').className = 'ok'; $('status').textContent = 'Saved! Enter PPT numbers and press Run. Use "Edit tasks" to fine-tune steps.'; }
};
$('recCancel').onclick = async () => { if (confirm('Discard this recording?')) { await send({ type: 'rec:stop', save: false }); refreshRec(); } };

(async () => {
  await loadMacros();
  await refreshRec();
  renderRun(await send({ type: 'run:status' }));
})();
