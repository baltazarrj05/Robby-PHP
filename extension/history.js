const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const icon = (n, z) => Icons.svg(n, z);
let history = [];
let filter = 'all';
const details = (h) => Object.entries(h.captured || {}).map(([k, v]) => `${k}: ${v}`).join(', ') + (h.ok ? '' : (h.captured && Object.keys(h.captured).length ? ' · ' : '') + h.error);
const sameDay = (a, b) => a.toDateString() === b.toDateString();

function stats() {
  const today = new Date();
  const ok = history.filter((h) => h.ok).length;
  $('sToday').textContent = history.filter((h) => sameDay(new Date(h.time), today)).length;
  $('sOk').textContent = ok;
  $('sBad').textContent = history.length - ok;
  const rate = history.length ? Math.round((100 * ok) / history.length) : null;
  $('sRate').textContent = rate == null ? '–' : rate + '%';
  $('sMeter').style.width = (rate || 0) + '%';
}

// only the latest run of a line can be resumed (a later run means it was already dealt with)
const canResume = (h) => !h.ok && h.resumeAt != null && h.id && history.find((x) => x.value === h.value && x.task === h.task) === h;

function row(h) {
  const d = new Date(h.time);
  const k = Robby.kind({ name: h.task });
  const cap = Object.entries(h.captured || {}).map(([n, v]) => `<span>${esc(n)} <code>${esc(v)}</code></span>`).join('');
  const failBits = h.ok ? '' : `
      <div class="err">${esc(h.error)}</div>
      ${h.title ? `<div class="pg">On page: ${esc(h.title)}</div>` : ''}
      ${canResume(h) ? `<div class="resume"><i data-icon="alert"></i><span>Already past <b>${esc(h.passed)}</b> – don't restart this one. Resume it, or finish it by hand.</span></div>` : ''}
      <div class="btns">
        ${canResume(h) ? `<button class="primary" data-resume="${esc(h.id)}"><i data-icon="play" data-size="12"></i>Resume from step ${h.resumeAt + 1}</button>` : ''}
        <button data-copy="${esc(h.time)}"><i data-icon="copy"></i>Copy report</button>
        ${h.shotId ? `<button data-shot="${esc(h.shotId)}"><i data-icon="camera"></i>Screenshot</button>` : ''}
      </div>
      <div class="shot"></div>
      ${h.seen && h.seen.length ? `<details><summary>${icon('chevron', 13)}Buttons and tabs on screen (${h.seen.length})</summary><div class="box">${h.seen.map(esc).join(' · ')}</div></details>` : ''}`;
  return `<tr>
    <td class="tm">${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
    <td class="in">${esc(h.value)}</td>
    <td class="tk"><div class="t">${k === 'X' ? '' : `<span class="kind ${k}">${k}</span>`}<span>${esc(k === 'X' ? h.task : Robby.shortName({ name: h.task }))}</span></div></td>
    <td class="rs">${h.ok ? `<span class="pill ok">${icon('check', 13)}Done</span>` : `<span class="pill bad">${icon('x', 13)}Failed</span>`}</td>
    <td>${cap ? `<div class="cap">${cap}</div>` : ''}${failBits}
      ${h.trace && h.trace.length ? `<details><summary>${icon('chevron', 13)}What each step did (${h.trace.length})</summary><div class="box">${esc(h.trace.join('\n'))}</div></details>` : ''}</td></tr>`;
}

function render() {
  const q = $('q').value.trim().toLowerCase();
  const list = history.filter((h) => (filter === 'all' || (filter === 'ok') === !!h.ok)
    && (!q || [h.value, h.task, details(h)].join(' ').toLowerCase().includes(q)));
  let lastDay = '';
  const today = new Date();
  const yest = new Date(Date.now() - 864e5);
  const rows = list.map((h) => {
    const d = new Date(h.time);
    const day = sameDay(d, today) ? 'Today' : sameDay(d, yest) ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const head = day !== lastDay ? `<tr class="day"><td colspan="5">${day}</td></tr>` : '';
    lastDay = day;
    return head + row(h);
  }).join('');
  $('rows').innerHTML = rows || `<tr><td colspan="5"><div class="empty">${icon(history.length ? 'search' : 'inbox', 30)}<b>${history.length ? 'Nothing matches' : 'Nothing run yet'}</b>${history.length ? 'Try a different search or filter.' : 'Runs show up here with the result read off the screen (wave, receipt number…).'}</div></td></tr>`;
  $('shown').textContent = history.length ? `${list.length} of ${history.length}` : '';
  Icons.hydrate($('rows'));
}

async function load() {
  history = (await chrome.storage.local.get('history')).history || [];
  stats();
  render();
}

$('q').addEventListener('input', render);
$('filter').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  filter = b.dataset.f;
  $('filter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  render();
});

$('rows').addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copy]');
  if (c) {
    const h = history.find((x) => x.time === c.dataset.copy);
    const v = chrome.runtime.getManifest().version;
    const txt = [`F&O Procurement Automation v${v} – failed run`, `Input: ${h.value}`, `Task: ${h.task}`, `Error: ${h.error}`,
      `Page: ${h.title || ''} (${h.url || ''})`, '', 'What each step did:', ...(h.trace || []), '',
      'Buttons/tabs visible when it stopped:', (h.seen || []).join(' · '), '', 'F&O messages on screen:', ...(h.messages && h.messages.length ? h.messages : ['(none found)'])].join('\n');
    await navigator.clipboard.writeText(txt);
    c.classList.add('done');
    c.innerHTML = `${icon('check', 14)}Copied – paste it to Claude`;
    return;
  }
  const rb = e.target.closest('[data-resume]');
  if (rb) {
    rb.disabled = true;
    const res = await chrome.runtime.sendMessage({ type: 'run:resume', id: rb.dataset.resume });
    rb.innerHTML = res && res.error ? `${icon('alert', 13)}${esc(res.error)}` : `${icon('check', 13)}Resumed – watch the F&O tab`;
    if (res && res.error) rb.disabled = false;
    return;
  }
  const b = e.target.closest('[data-shot]');
  if (!b) return;
  const box = b.closest('td').querySelector('.shot');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  const { shots = {} } = await chrome.storage.local.get('shots');
  box.innerHTML = shots[b.dataset.shot] ? `<img src="${shots[b.dataset.shot]}" alt="The F&O screen when the run stopped">` : '<div class="muted" style="margin-top:8px">Screenshot no longer kept (only the last 30 are).</div>';
});
$('csv').onclick = () => {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [['Time', 'Input', 'Task', 'Result', 'Details'].join(',')]
    .concat(history.map((h) => [new Date(h.time).toLocaleString(), h.value, h.task, h.ok ? 'Done' : 'Failed', details(h)].map(q).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' }));
  a.download = `fo-automation-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
};
$('clear').onclick = async () => { if (confirm('Clear the whole log, including the saved screenshots?')) { await chrome.storage.local.set({ history: [], shots: {} }); load(); } };
chrome.storage.onChanged.addListener((c) => { if (c.history) load(); });
load();
