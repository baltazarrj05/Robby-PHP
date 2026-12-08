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
      <td class="${h.ok ? 'ok' : 'bad'}">${h.ok ? '✔ Done' : '✖ Failed'}</td><td>${esc(details(h))}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="muted">Nothing run yet.</td></tr>';
}
document.getElementById('csv').onclick = () => {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [['Time', 'Input', 'Task', 'Result', 'Details'].join(',')]
    .concat(history.map((h) => [new Date(h.time).toLocaleString(), h.value, h.task, h.ok ? 'Done' : 'Failed', details(h)].map(q).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' }));
  a.download = `robby-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
};
document.getElementById('clear').onclick = async () => { if (confirm('Clear the whole log?')) { await chrome.storage.local.set({ history: [] }); load(); } };
chrome.storage.onChanged.addListener((c) => { if (c.history) load(); });
load();
