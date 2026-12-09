const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
let history = [];
const details = (h) => Object.entries(h.captured || {}).map(([k, v]) => `${k}: ${v}`).join(', ') + (h.ok ? '' : (h.captured && Object.keys(h.captured).length ? ' · ' : '') + h.error);

async function load() {
  history = (await chrome.storage.local.get('history')).history || [];
  let lastDay = '';
  document.getElementById('rows').innerHTML = history.map((h) => {
    const d = new Date(h.time);
    const day = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const head = day !== lastDay ? `<tr class="day"><td colspan="5">${day}</td></tr>` : '';
    lastDay = day;
    return `${head}<tr><td>${d.toLocaleTimeString()}</td><td><b>${esc(h.value)}</b></td><td>${esc(h.task)}</td>
      <td class="${h.ok ? 'ok' : 'bad'}">${h.ok ? '✔ Done' : '✖ Failed'}</td><td>${esc(details(h))}
      ${h.ok ? '' : `<div class="muted">Page: ${esc(h.title || '')}</div>
        ${h.shotId ? `<button data-shot="${h.shotId}">📷 What the screen looked like</button>` : ''}
        ${h.seen && h.seen.length ? `<details><summary class="muted">Buttons/tabs that were visible (${h.seen.length})</summary><div class="muted">${h.seen.map(esc).join(' · ')}</div></details>` : ''}
        <button data-copy="${esc(h.time)}">📋 Copy report</button>
        <div class="shot"></div>`}
      ${h.trace && h.trace.length ? `<details><summary class="muted">What each step did (${h.trace.length})</summary><div class="muted" style="white-space:pre-wrap">${esc(h.trace.join('\n'))}</div></details>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="muted">Nothing run yet.</td></tr>';
}
document.getElementById('rows').addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copy]');
  if (c) {
    const h = history.find((x) => x.time === c.dataset.copy);
    const v = chrome.runtime.getManifest().version;
    const txt = [`F&O Procurement Automation v${v} – failed run`, `Input: ${h.value}`, `Task: ${h.task}`, `Error: ${h.error}`,
      `Page: ${h.title || ''} (${h.url || ''})`, '', 'What each step did:', ...(h.trace || []), '',
      'Buttons/tabs visible when it stopped:', (h.seen || []).join(' · '), '', 'F&O messages on screen:', ...(h.messages && h.messages.length ? h.messages : ['(none found)'])].join('\n');
    await navigator.clipboard.writeText(txt);
    c.textContent = '✔ Copied – paste it to Claude';
    return;
  }
  const b = e.target.closest('[data-shot]');
  if (!b) return;
  const box = b.parentElement.querySelector('.shot');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  const { shots = {} } = await chrome.storage.local.get('shots');
  box.innerHTML = shots[b.dataset.shot] ? `<img src="${shots[b.dataset.shot]}" style="max-width:100%;border:1px solid #ddd;border-radius:8px;margin-top:6px">` : '<span class="muted">Screenshot no longer kept (only the last 30 are).</span>';
});
document.getElementById('csv').onclick = () => {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [['Time', 'Input', 'Task', 'Result', 'Details'].join(',')]
    .concat(history.map((h) => [new Date(h.time).toLocaleString(), h.value, h.task, h.ok ? 'Done' : 'Failed', details(h)].map(q).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' }));
  a.download = `robby-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
};
document.getElementById('clear').onclick = async () => { if (confirm('Clear the whole log, including the saved screenshots?')) { await chrome.storage.local.set({ history: [], shots: {} }); load(); } };
chrome.storage.onChanged.addListener((c) => { if (c.history) load(); });
load();
