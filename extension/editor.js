const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
let macros = {};
let cur = null; // working copy
const icon = (n, z) => Icons.svg(n, z);
const kindTag = (m) => { const k = Robby.kind(m); return `<span class="kind ${k}">${k === 'X' ? '•' : k}</span>`; };
const TYPE_LABEL = { click: 'Click', type: 'Type', key: 'Key', navigate: 'Open page', wait: 'Wait', waitFor: 'Wait for', waitTitle: 'Wait for page', select: 'Select', toggle: 'Switch', capture: 'Read', check: 'If…' };

async function load() {
  macros = (await chrome.storage.local.get('macros')).macros || {};
  renderList();
}
const persist = () => chrome.storage.local.set({ macros });

function renderList() {
  const list = Object.values(macros).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  $('taskCount').textContent = list.length;
  $('mlist').innerHTML = list.length
    ? list.map((m) => `<button data-id="${m.id}" class="${cur && cur.id === m.id ? 'on' : ''}">${kindTag(m)}<span><span class="nm">${esc(Robby.kind(m) === 'X' ? m.name : Robby.shortName(m))}</span>
        <span class="meta">${m.steps.length} steps${m.example ? ` · <span style="font-family:var(--mono)">${esc(m.example)}</span>` : ''}</span></span></button>`).join('')
    : '<div class="muted" style="padding:6px 8px">No tasks yet.</div>';
  $('mlist').querySelectorAll('button').forEach((b) => (b.onclick = () => open(b.dataset.id)));
}

function open(id) {
  cur = JSON.parse(JSON.stringify(macros[id]));
  $('empty').classList.add('hidden');
  $('editor').classList.remove('hidden');
  $('name').value = cur.name;
  $('kindTag').innerHTML = kindTag(cur);
  $('vars').value = (cur.variables || ['PPT']).join(', ');
  $('timeout').value = Math.round((cur.timeout || 15000) / 1000);
  $('delay').value = cur.stepDelay ?? 500;
  $('continueOnError').checked = cur.stopOnError === false;
  $('pattern').value = cur.pattern || '';
  $('example').value = cur.example || '';
  $('order').value = cur.order ?? '';
  testPattern();
  renderSteps();
  renderList();
}

function targetText(s) {
  if (s.type === 'navigate') return '';
  if (s.type === 'wait') return '';
  if (s.type === 'waitTitle') return '<span class="muted">tab title</span>';
  if (s.type === 'check' && !s.locator) return '';
  if ((s.type === 'capture' || s.type === 'waitFor') && s.pattern != null && !s.locator) return '<span class="muted">page text</span>';
  if (!s.locator) return '<span class="muted">focused field</span>';
  return esc(s.desc || s.locator.label || s.locator.text || s.locator.dyn || s.locator.css);
}

function checkText(s, i) {
  const what = { valueIn: `field value is one of <input data-f="values" data-i="${i}" value="${esc((s.values || []).join(', '))}">`,
    exists: 'element is on screen', missing: 'element is NOT on screen',
    textVisible: `page shows <input data-f="pattern" data-i="${i}" value="${esc(s.pattern)}">`,
    textMissing: `page does NOT show <input data-f="pattern" data-i="${i}" value="${esc(s.pattern)}">`,
    varEmpty: `${esc(s.var)} is empty`, varFilled: `${esc(s.var)} is filled in` }[s.test] || s.test;
  const then = s.then === 'stop' ? 'finish this one (success)' : s.then === 'fail' ? `stop with error "${esc(s.message || '')}"` : `skip next <input data-f="count" data-i="${i}" type="number" value="${esc(s.count || 1)}" style="width:55px"> step(s)`;
  return `If ${what} → ${then}`;
}

function renderSteps() {
  const tb = $('steps');
  $('stepCount').textContent = `${cur.steps.length} steps`;
  tb.innerHTML = cur.steps.map((s, i) => {
    let value = '';
    if (s.type === 'type' || s.type === 'select') value = `<input data-f="value" data-i="${i}" value="${esc(s.value)}">`;
    else if (s.type === 'navigate') value = `<input data-f="url" data-i="${i}" value="${esc(s.url)}">`;
    else if (s.type === 'wait') value = `<input data-f="ms" data-i="${i}" type="number" value="${esc(s.ms)}"> ms`;
    else if (s.type === 'toggle') value = `<select data-f="value" data-i="${i}"><option value="true" ${s.value !== false && s.value !== 'false' ? 'selected' : ''}>Yes</option><option value="false" ${s.value === false || s.value === 'false' ? 'selected' : ''}>No</option></select>`;
    else if (s.type === 'capture') value = `save as <input data-f="saveAs" data-i="${i}" value="${esc(s.saveAs)}" style="width:90px">${s.pattern != null ? ` text <input data-f="pattern" data-i="${i}" value="${esc(s.pattern)}">` : ''}`;
    else if (s.type === 'waitTitle') value = `page title <input data-f="pattern" data-i="${i}" value="${esc(s.pattern)}">`;
    else if (s.type === 'waitFor' && s.pattern != null) value = `text <input data-f="pattern" data-i="${i}" value="${esc(s.pattern)}">`;
    else if (s.type === 'check') value = checkText(s, i);
    else if (s.type === 'key') value = `<input data-f="key" data-i="${i}" value="${esc(s.key)}" style="width:110px"> ${s.ctrl ? '+Ctrl ' : ''}${s.alt ? '+Alt ' : ''}${s.shift ? '+Shift' : ''}`;
    const loc = s.locator
      ? `<details class="tgt"><summary>${icon('chevron', 13)}${targetText(s)}</summary><div class="more">
           <label>Match text<input data-f="loc.text" data-i="${i}" value="${esc(s.locator.text)}"></label>
           <label>Match label<input data-f="loc.label" data-i="${i}" value="${esc(s.locator.label)}"></label>
           <label>In row containing<input data-f="loc.row" data-i="${i}" value="${esc(s.locator.row)}" placeholder="e.g. {{PPT}}"></label>
           <pre>${esc(JSON.stringify(s.locator))}</pre></div></details>`
      : `<span class="tgt">${targetText(s)}</span>`;
    const canPick = s.locator !== undefined || ['click', 'type', 'select', 'toggle'].includes(s.type);
    return `<tr class="${s.disabled ? 'off' : ''}">
      <td class="n">${String(i + 1).padStart(2, '0')}</td>
      <td class="ty"><span class="type t-${s.type}" title="${esc(s.type)}">${TYPE_LABEL[s.type] || esc(s.type)}</span></td>
      <td class="tg">${loc}</td>
      <td><div class="val">${value}</div></td>
      <td class="opt"><input type="checkbox" data-f="optional" data-i="${i}" ${s.optional ? 'checked' : ''}></td>
      <td class="dl"><input type="number" data-f="delayAfter" data-i="${i}" value="${esc(s.delayAfter ?? '')}" placeholder="– ms"></td>
      <td class="acts">
        <button class="icon-btn" data-a="pick" data-i="${i}" title="Re-teach: click the right element in F&O" ${canPick ? '' : 'style="visibility:hidden"'}>${icon('target')}</button>
        <button class="icon-btn" data-a="runfrom" data-i="${i}" title="Run from this step (on the page as it is now)">${icon('play', 14)}</button>
        <button class="icon-btn" data-a="up" data-i="${i}" title="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
        <button class="icon-btn" data-a="down" data-i="${i}" title="Move down" ${i === cur.steps.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
        <button class="icon-btn" data-a="toggle" data-i="${i}" title="${s.disabled ? 'Turn this step on' : 'Turn this step off'}">${icon(s.disabled ? 'eyeOff' : 'eye')}</button>
        <button class="icon-btn del" data-a="del" data-i="${i}" title="Delete step">${icon('trash')}</button>
      </td></tr>`;
  }).join('');

  tb.querySelectorAll('[data-f]').forEach((inp) => {
    inp.oninput = inp.onchange = () => {
      const s = cur.steps[+inp.dataset.i];
      const f = inp.dataset.f;
      const v = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (f.startsWith('loc.')) {
        const k = f.slice(4);
        s.locator[k] = v;
        s.locator.textHasVar = /\{\{\w+\}\}/.test(s.locator.text || '');
        if (k === 'text' || k === 'label') s.desc = v || s.desc;
      } else if (f === 'delayAfter') s.delayAfter = v === '' ? undefined : Number(v);
      else if (f === 'ms') s.ms = Number(v);
      else if (f === 'count') s.count = Number(v);
      else if (f === 'values') s.values = v.split(',').map((x) => x.trim()).filter(Boolean);
      else if (f === 'value' && s.type === 'toggle') s.value = v === 'true';
      else s[f] = v;
      if (f === 'key') s.keyCode = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, Delete: 46, F2: 113, F5: 116 }[v] || (v.length === 1 ? v.toUpperCase().charCodeAt(0) : 0);
    };
  });
  tb.querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = async () => {
      const i = +b.dataset.i;
      const st = cur.steps;
      if (b.dataset.a === 'pick') return reteach(i);
      if (b.dataset.a === 'runfrom') return runFrom(i);
      if (b.dataset.a === 'up' && i > 0) [st[i - 1], st[i]] = [st[i], st[i - 1]];
      if (b.dataset.a === 'down' && i < st.length - 1) [st[i + 1], st[i]] = [st[i], st[i + 1]];
      if (b.dataset.a === 'del') st.splice(i, 1);
      if (b.dataset.a === 'toggle') st[i].disabled = !st[i].disabled;
      renderSteps();
    };
  });
}

document.querySelectorAll('[data-add]').forEach((b) => {
  b.onclick = () => {
    const kind = b.dataset.add;
    let step;
    if (kind === 'click') {
      const t = prompt('Click the element showing this exact text (you can use {{PPT}}):');
      if (!t) return;
      step = { type: 'click', locator: { tag: '*', text: t, textHasVar: /\{\{/.test(t) }, desc: t };
    } else if (kind === 'type') {
      const l = prompt('Field label / placeholder (as shown on screen):');
      if (!l) return;
      const v = prompt('Text to type (use {{PPT}} for the PPT number):', '{{PPT}}');
      if (v == null) return;
      step = { type: 'type', locator: { label: l }, value: v, desc: l };
    } else if (kind === 'key') {
      const k = prompt('Key to press (Enter, Tab, Escape, ArrowDown…):', 'Enter');
      if (!k) return;
      step = { type: 'key', key: k, keyCode: { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38 }[k] || 0, locator: null, desc: 'focused element' };
    } else if (kind === 'wait') {
      const ms = prompt('Wait how many milliseconds?', '2000');
      if (!ms) return;
      step = { type: 'wait', ms: Number(ms) };
    } else if (kind === 'waitFor') {
      const t = prompt('Wait until this text is visible on the page:');
      if (!t) return;
      step = { type: 'waitFor', locator: { tag: '*', text: t, textHasVar: /\{\{/.test(t) }, desc: t };
    } else if (kind === 'row') {
      const v = prompt('Click the link in the grid row that contains:', '{{PPT}}');
      if (!v) return;
      const t = prompt('Text of the thing to click in that row (leave empty = first link in the row):', '');
      step = { type: 'click', locator: { row: v, text: t || undefined }, desc: t || 'link' };
    } else if (kind === 'toggle') {
      const l = prompt('Label of the Yes/No switch or checkbox:');
      if (!l) return;
      step = { type: 'toggle', locator: { label: l }, value: confirm('Set it to YES? (Cancel = No)'), desc: l };
    } else if (kind === 'capture') {
      const p = prompt('Text to look for. Put ( ) around the part to keep, e.g.  Wave (\\S+) has been submitted', 'Wave\\s+(\\S+)\\s+has been submitted');
      if (!p) return;
      const n = prompt('Save it as (shown in results and the log, and usable as {{NAME}} in later steps):', 'WAVE');
      step = { type: 'capture', pattern: p, saveAs: (n || 'RESULT').toUpperCase(), timeout: 30000 };
    } else if (kind === 'check') {
      const l = prompt('Field label to check:', 'Mode of delivery');
      if (!l) return;
      const v = prompt('If its value is one of (comma separated):', 'DHL-DHLN');
      if (!v) return;
      const c = prompt('…then skip how many of the following steps?', '3');
      step = { type: 'check', test: 'valueIn', locator: { label: l }, values: v.split(',').map((x) => x.trim()), count: Number(c) || 1, then: 'skip', desc: l };
    } else if (kind === 'navigate') {
      const u = prompt('URL to open (Dynamics 365 only, https://….dynamics.com):', 'https://');
      if (!u) return;
      if (!Robby.allowed(u)) { alert('For safety this extension only opens Dynamics 365 pages (https://….dynamics.com).'); return; }
      step = { type: 'navigate', url: u };
    }
    cur.steps.push(step);
    renderSteps();
  };
});

let toastTimer = null;
function flash(msg, bad) {
  $('saved').className = 'toast show ' + (bad ? 'bad' : 'ok');
  $('saved').innerHTML = `${icon(bad ? 'alert' : 'check', 16)}<span>${esc(msg)}</span>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('saved').className = 'toast'), bad ? 8000 : 3500);
}

async function reteach(i) {
  await saveCurrent();
  const needsVar = (cur.variables || ['PPT']).filter((v) => JSON.stringify(cur.steps[i]).includes(`{{${v}}}`));
  const samples = {};
  for (const v of needsVar) {
    const val = prompt(`This step depends on ${v}. Type the ${v} that is on the F&O screen right now (so it becomes {{${v}}}):`, '');
    if (val) samples[v] = val.trim();
  }
  const res = await chrome.runtime.sendMessage({ type: 'pick:start', macroId: cur.id, stepIndex: i, samples });
  if (res && res.error) flash(res.error, true);
}

async function runFrom(i) {
  await saveCurrent();
  const line = prompt(`Run "${cur.name}" from step ${i + 1} on the F&O page as it is now.\nWhat input? (same as you'd type in the popup)`, cur.example || '');
  if (line == null) return;
  const host = Robby.host(cur);
  const tab = await Robby.findTab(host);
  if (!tab) { flash('Open the F&O page in a tab first.', true); return; }
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  const res = await chrome.runtime.sendMessage({ type: 'run:start', tabId: tab.id, jobs: [{ macroId: cur.id, line: line.trim() }], startAt: i });
  if (res && res.error) flash(res.error, true);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'pick:result' && cur && msg.macroId === cur.id) {
    chrome.storage.local.get('macros').then(({ macros: m }) => {
      macros = m || {};
      open(cur.id);
      flash(`Step ${msg.stepIndex + 1} updated – try it with the run-from-here button`);
    });
  }
  if (msg.type === 'run:update' && cur && !msg.run.running && msg.run.message) flash(msg.run.message, !!msg.run.error);
});

async function saveCurrent() {
  cur.name = $('name').value.trim() || 'Untitled';
  cur.variables = $('vars').value.split(',').map((s) => s.trim()).filter(Boolean);
  if (!cur.variables.length) cur.variables = ['PPT'];
  cur.timeout = Math.max(1, Number($('timeout').value) || 15) * 1000;
  cur.stepDelay = Math.max(0, Number($('delay').value) || 0);
  cur.stopOnError = !$('continueOnError').checked;
  cur.pattern = $('pattern').value.trim();
  cur.example = $('example').value.trim();
  cur.order = $('order').value === '' ? undefined : Number($('order').value);
  macros[cur.id] = JSON.parse(JSON.stringify(cur));
  await persist();
  renderList();
}
$('saveBtn').onclick = async () => { await saveCurrent(); $('kindTag').innerHTML = kindTag(cur); flash('Saved'); };
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && cur) { e.preventDefault(); $('saveBtn').click(); } });

$('delBtn').onclick = async () => {
  if (!confirm(`Delete "${cur.name}"?`)) return;
  delete macros[cur.id];
  await persist();
  cur = null;
  $('editor').classList.add('hidden');
  $('empty').classList.remove('hidden');
  renderList();
};

$('dupBtn').onclick = async () => {
  const id = 'm' + Date.now();
  macros[id] = { ...JSON.parse(JSON.stringify(cur)), id, name: cur.name + ' (copy)' };
  await persist();
  open(id);
};

$('newBtn').onclick = async () => {
  const name = prompt('Task name:');
  if (!name) return;
  const id = 'm' + Date.now();
  macros[id] = { id, name, variables: ['PPT'], steps: [], timeout: 15000, stepDelay: 500, created: new Date().toISOString() };
  await persist();
  open(id);
};

function download(obj, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.download = filename;
  a.click();
}
$('exportBtn').onclick = () => download([cur], `robby-${cur.name.replace(/\W+/g, '-')}.json`);
$('exportAllBtn').onclick = () => download(Object.values(macros), 'robby-tasks.json');
$('importBtn').onclick = () => $('importFile').click();
$('importFile').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    let data = JSON.parse(await file.text());
    if (!Array.isArray(data)) data = [data];
    let n = 0;
    for (const m of data) {
      if (!m || !Array.isArray(m.steps)) continue;
      const id = 'm' + Date.now() + '_' + n++;
      macros[id] = { ...m, id };
    }
    await persist();
    renderList();
    alert(`Imported ${n} task(s).`);
  } catch (err) {
    alert('Could not import: ' + err.message);
  }
  e.target.value = '';
};

function testPattern() {
  const m = { pattern: $('pattern').value.trim(), variables: $('vars').value.split(',').map((x) => x.trim()).filter(Boolean) };
  const ex = $('example').value.trim();
  if (!m.pattern) { $('patternTest').innerHTML = '<span class="pill">No pattern – this task only runs when picked from the list</span>'; return; }
  if (!Robby.regex(m)) { $('patternTest').innerHTML = `<span class="pill bad">${icon('alert', 13)}Pattern is not valid</span>`; return; }
  if (!ex) { $('patternTest').textContent = ''; return; }
  $('patternTest').innerHTML = Robby.matches(ex, m)
    ? `<span class="pill ok">${icon('check', 13)}<span>“${esc(ex)}” matches → ${esc(Object.entries(Robby.parseLine(ex, m)).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · '))}</span></span>`
    : `<span class="pill bad">${icon('x', 13)}“${esc(ex)}” does not match the pattern</span>`;
}
['pattern', 'example', 'vars'].forEach((id) => $(id).addEventListener('input', testPattern));
$('startersBtn').onclick = async () => {
  const n = await chrome.runtime.sendMessage({ type: 'templates:install' });
  alert(n ? `Added ${n} starter task(s).` : 'The starter tasks are already in your list.');
  load();
};

chrome.storage.onChanged.addListener((ch) => { if (ch.macros) { macros = ch.macros.newValue || {}; renderList(); } });
load();
