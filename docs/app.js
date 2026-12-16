import * as fb from './fb.js';

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const svg = (p, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = {
  home: svg('<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  tasks: svg('<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'),
  lists: svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  notes: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>'),
  calendar: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  users: svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 26),
  check: svg('<polyline points="20 6 9 17 4 12"/>', 16),
  back: svg('<polyline points="15 18 9 12 15 6"/>'),
  next: svg('<polyline points="9 18 15 12 9 6"/>'),
  x: svg('<path d="M18 6 6 18M6 6l12 12"/>', 18),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', 20),
  bell: svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>', 13),
  pin: svg('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>', 14),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 20),
  event: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', 18),
};

// ---------- dates ----------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
function fmtDay(s) {
  const t = today();
  if (s === t) return 'Today';
  if (s === addDays(t, 1)) return 'Tomorrow';
  if (s === addDays(t, -1)) return 'Yesterday';
  const d = parseYmd(s);
  const o = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString(undefined, o);
}
function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
function ago(ms) {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
/** When a dated item happens (untimed items count as 9:00). */
function startMs(it) {
  const d = parseYmd(it.date);
  const [h, m] = (it.time || '09:00').split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}
const sortKey = (i) => `${i.date || '9999-99-99'} ${i.time || '00:00'}`;
const bySchedule = (a, b) => sortKey(a).localeCompare(sortKey(b)) || (a.createdAt || 0) - (b.createdAt || 0);

// ---------- state ----------
const now0 = new Date();
const S = {
  authReady: false, user: null, profile: undefined, household: null, items: [],
  sync: { pending: false, fromCache: false }, error: null,
  view: localStorage.getItem('view') || 'home', listOpen: null, taskTab: 'todo', authMode: 'signin',
  cal: { y: now0.getFullYear(), m: now0.getMonth(), sel: ymd(now0) },
};
const joinParam = new URLSearchParams(location.search).get('join');
if (joinParam) sessionStorage.setItem('join', joinParam);

const me = () => ({ uid: S.user.uid, name: S.profile?.name || S.user.name || S.user.email.split('@')[0] });
const hid = () => S.profile.householdId;
const nameOf = (uid) => (uid === S.user?.uid ? 'You' : S.household?.memberNames?.[uid] || 'Someone');
const byType = (t) => S.items.filter((i) => i.type === t);
const listEntries = (l) => Object.entries(l.items || {}).map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => (a.order || 0) - (b.order || 0));

function fail(e) {
  console.error(e);
  toast(e?.code === 'permission-denied' ? 'You don’t have access to that.' : (e?.message || 'Something went wrong'));
}

// ---------- data subscriptions ----------
let subs = [];
let hhSubs = [];
const stop = (arr) => { arr.forEach((f) => f()); arr.length = 0; };

function watchHousehold() {
  stop(hhSubs);
  S.household = null; S.items = []; S.error = null;
  const id = S.profile?.householdId;
  if (!id) return;
  const onErr = (e) => { S.error = e; render(); };
  const feed = { first: true, summarized: false };
  hhSubs.push(
    fb.watchHousehold(id, (h) => { S.household = h; render(); }, onErr),
    fb.watchItems(id, (items, meta) => {
      const prev = S.items;
      S.items = items; S.sync = meta;
      render();
      announceChanges(prev, items, feed, meta.fromCache);
      feed.first = false;
      backfillRemindAt(items);
      updateBadge();
      checkReminders();
    }, onErr),
  );
  setupPush();
}

if (!fb.configured) {
  $('#app').innerHTML = `<div class="center-screen"><div class="card narrow"><h2>Almost there</h2>
    <p>Add your Firebase settings to <code>firebase-config.js</code>, then reload. The README has step-by-step instructions.</p></div></div>`;
} else {
  fb.onAuth((user) => {
    stop(subs); stop(hhSubs);
    Object.assign(S, { user, authReady: true, profile: undefined, household: null, items: [], listOpen: null });
    if (!user) S.authMode = 'signin';
    if (user) {
      subs.push(fb.watchProfile(user.uid, (p) => {
        const prev = S.profile?.householdId;
        S.profile = p;
        if (p.householdId !== prev) watchHousehold();
        render();
      }));
    }
    render();
  });
}

// ---------- rendering ----------
function render() {
  const root = $('#app');
  const f = document.activeElement;
  const keep = f && f.id && root.contains(f)
    ? { id: f.id, value: f.value, a: f.selectionStart, b: f.selectionEnd } : null;

  if (!S.authReady || (S.user && S.profile === undefined)) root.innerHTML = loadingHTML();
  else if (!S.user) root.innerHTML = authHTML();
  else if (!S.profile.householdId) root.innerHTML = setupHTML();
  else if (S.error) root.innerHTML = errorHTML();
  else if (!S.household) root.innerHTML = loadingHTML();
  else root.innerHTML = mainHTML();

  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) {
      if (keep.value !== undefined) el.value = keep.value;
      el.focus();
      try { el.setSelectionRange(keep.a, keep.b); } catch { /* not a text input */ }
    }
  }
}

const loadingHTML = () => '<div class="center-screen"><div class="spinner"></div></div>';

function errorHTML() {
  return `<div class="center-screen"><div class="card narrow"><h2>Can’t open your shared space</h2>
    <p>${esc(S.error?.message || 'Unknown error')}</p>
    <button class="btn" data-action="leave">Choose a different space</button>
    <button class="btn ghost" data-action="signout">Sign out</button></div></div>`;
}

function authHTML() {
  const up = S.authMode === 'signup';
  return `<div class="center-screen"><div class="card narrow">
    <div class="brand"><img src="icons/icon-192.png" alt="" width="64" height="64"><h1>Together</h1>
    <p class="muted">Shared tasks, lists, notes and plans</p></div>
    <form data-form="auth" class="stack">
      ${up ? '<label>Your name<input id="authName" name="name" autocomplete="given-name" required></label>' : ''}
      <label>Email<input id="authEmail" name="email" type="email" autocomplete="email" required></label>
      <label>Password<input id="authPw" name="password" type="password" ${up ? 'minlength="6"' : ''} autocomplete="${up ? 'new-password' : 'current-password'}" required></label>
      <p id="authErr" class="err" hidden></p>
      <button class="btn" type="submit">${up ? 'Create account' : 'Sign in'}</button>
    </form>
    <button class="link" data-action="authMode">${up ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>
    ${up ? '' : '<button class="link small" data-action="forgot">Forgot password?</button>'}
  </div></div>`;
}

function setupHTML() {
  const code = sessionStorage.getItem('join') || '';
  return `<div class="center-screen"><div class="card narrow stack">
    <h2>Hi ${esc(me().name)} 👋</h2>
    <p class="muted">Create a shared space and invite your partner, or join the one they made.</p>
    <form data-form="join" class="stack box">
      <h3>Join your partner</h3>
      <label>Invite code<input id="joinCode" name="code" value="${esc(code)}" placeholder="Paste the code or open their invite link" required autocapitalize="off" autocomplete="off"></label>
      <button class="btn" type="submit">Join</button>
    </form>
    <form data-form="create" class="stack box">
      <h3>Start a new shared space</h3>
      <label>Name<input id="hhName" name="name" placeholder="e.g. Our Home" required></label>
      <button class="btn ${code ? 'ghost' : ''}" type="submit">Create</button>
    </form>
    <button class="link small" data-action="signout">Sign out</button>
  </div></div>`;
}

const TITLES = { home: 'Today', tasks: 'Tasks', lists: 'Lists', notes: 'Notes', calendar: 'Calendar' };

function mainHTML() {
  const views = { home: homeHTML, tasks: tasksHTML, lists: S.listOpen ? listDetailHTML : listsHTML, notes: notesHTML, calendar: calendarHTML };
  const body = (views[S.view] || homeHTML)();
  const offline = !navigator.onLine;
  const syncLabel = offline ? 'Offline: changes will sync when you reconnect' : S.sync.pending ? 'Syncing…' : 'All changes synced';
  const showFab = !(S.view === 'lists' && S.listOpen);
  return `
  <header class="top">
    <div><div class="eyebrow">${esc(S.household.name)}</div><h1>${TITLES[S.view]}</h1></div>
    <div class="top-right">
      <span class="sync ${offline ? 'off' : S.sync.pending ? 'pending' : ''}" title="${syncLabel}" aria-label="${syncLabel}"></span>
      <button class="settings-btn" data-action="settings">${ICON.gear}<span>Settings</span></button>
    </div>
  </header>
  <main class="content">${body}</main>
  ${showFab ? `<button class="fab" data-action="add" aria-label="Add">${ICON.plus}</button>` : ''}
  <nav class="tabs">${Object.keys(TITLES).map((v) => `
    <button class="tab ${S.view === v ? 'on' : ''}" data-action="nav" data-view="${v}">${ICON[v]}<span>${TITLES[v]}</span></button>`).join('')}
  </nav>`;
}

function rowHTML(i, { showDate = true } = {}) {
  const meta = [];
  if (i.date && showDate) meta.push(esc(fmtDay(i.date)) + (i.time ? ` · ${esc(fmtTime(i.time))}` : ''));
  else if (i.time) meta.push(esc(fmtTime(i.time)) + (i.endTime ? `–${esc(fmtTime(i.endTime))}` : ''));
  else if (i.type === 'event' && !showDate) meta.push('All day');
  if (i.type === 'event' && i.location) meta.push(esc(i.location));
  if (typeof i.remind === 'number') meta.push(ICON.bell);
  if (i.assignee) meta.push(`→ ${esc(nameOf(i.assignee))}`);
  if (i.type === 'task' && i.notes) meta.push(esc(i.notes.split('\n')[0]).slice(0, 60));
  const late = i.type === 'task' && !i.done && i.date && i.date < today();
  const lead = i.type === 'task'
    ? `<button class="check ${i.done ? 'on' : ''}" data-action="toggle" data-id="${i.id}" aria-label="${i.done ? 'Mark not done' : 'Mark done'}">${i.done ? ICON.check : ''}</button>`
    : `<span class="lead-ev">${ICON.event}</span>`;
  return `<div class="row ${i.done ? 'done' : ''}" data-action="edit" data-id="${i.id}">
    ${lead}<div class="row-main"><div class="row-title">${esc(i.title || 'Untitled')}</div>
    ${meta.length ? `<div class="row-meta ${late ? 'late' : ''}">${meta.join(' · ')}</div>` : ''}</div></div>`;
}

const section = (title, rows, extra = '') => (rows.length
  ? `<section><div class="sec-head"><h2>${title}</h2>${extra}</div><div class="rows">${rows.join('')}</div></section>` : '');

const empty = (msg) => `<div class="empty"><p>${msg}</p></div>`;

function homeHTML() {
  const t = today();
  const week = addDays(t, 7);
  const active = S.items.filter((i) => (i.type === 'task' && !i.done) || i.type === 'event');
  const overdue = active.filter((i) => i.type === 'task' && i.date && i.date < t).sort(bySchedule);
  const todays = active.filter((i) => i.date === t).sort(bySchedule);
  const soon = active.filter((i) => i.date && i.date > t && i.date <= week).sort(bySchedule);
  const mine = active.filter((i) => i.type === 'task' && !i.date && i.assignee === S.user.uid);
  const pinned = byType('note').filter((n) => n.pinned).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const dateLine = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const html = section('Overdue', overdue.map((i) => rowHTML(i)))
    + section('Today', todays.map((i) => rowHTML(i, { showDate: false })))
    + section('Next 7 days', soon.map((i) => rowHTML(i)))
    + section('Assigned to you', mine.map((i) => rowHTML(i)))
    + (pinned.length ? `<section><div class="sec-head"><h2>Pinned notes</h2></div><div class="notes-grid">${pinned.map(noteCard).join('')}</div></section>` : '');
  return `<p class="dateline">${esc(dateLine)}</p>${notifyBanner()}${html || empty('Nothing planned. Tap + to add a task, reminder, list, note or event.')}`;
}

/** Until notifications are on, a banner on the Today screen shows how to turn them on. */
function notifyBanner() {
  if (localStorage.getItem('hideNotifyBanner') === '1') return '';
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  if (perm === 'granted') return '';
  const close = '<button class="icon-btn small" data-action="hideNotifyBanner" aria-label="Hide">' + ICON.x + '</button>';
  if (isIOS && !isStandalone) {
    return `<div class="banner"><div><strong>Get notifications</strong>
      <p>Add Together to your Home Screen (Share → Add to Home Screen), then open it from the icon. You can turn on notifications there.</p></div>${close}</div>`;
  }
  if (perm === 'unsupported') return '';
  if (perm === 'denied') {
    return `<div class="banner"><div><strong>Notifications are off</strong>
      <p>${isIOS ? 'Turn them on in your iPhone’s Settings → Notifications → Together.' : 'Turn them on in your phone’s settings for this app.'}</p></div>${close}</div>`;
  }
  return `<div class="banner"><div><strong>🔔 Turn on notifications</strong>
    <p>Hear a chime when a reminder is due or ${esc(partnerName())} adds something.</p>
    <button class="btn" data-action="notify">Turn on</button></div>${close}</div>`;
}
const partnerName = () => Object.entries(S.household?.memberNames || {}).find(([u]) => u !== S.user?.uid)?.[1] || 'your partner';

/** The red number on the app icon: tasks due today or overdue, for you or for either of you. */
function updateBadge() {
  if (!('setAppBadge' in navigator) || !S.user) return;
  const t = today();
  const n = S.items.filter((i) => i.type === 'task' && !i.done && i.date && i.date <= t
    && (!i.assignee || i.assignee === S.user.uid)).length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

function tasksHTML() {
  const tasks = byType('task');
  const t = today();
  const seg = `<div class="seg">
    <button class="${S.taskTab === 'todo' ? 'on' : ''}" data-action="taskTab" data-tab="todo">To do (${tasks.filter((i) => !i.done).length})</button>
    <button class="${S.taskTab === 'done' ? 'on' : ''}" data-action="taskTab" data-tab="done">Done</button></div>`;
  if (S.taskTab === 'done') {
    const done = tasks.filter((i) => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    return seg + (done.length
      ? section('Completed', done.map((i) => rowHTML(i)), '<button class="link small" data-action="clearDone">Clear all</button>')
      : empty('No completed tasks yet.'));
  }
  const todo = tasks.filter((i) => !i.done).sort(bySchedule);
  if (!todo.length) return seg + empty('All done! Tap + to add a task or reminder.');
  return seg
    + section('Overdue', todo.filter((i) => i.date && i.date < t).map((i) => rowHTML(i)))
    + section('Today', todo.filter((i) => i.date === t).map((i) => rowHTML(i, { showDate: false })))
    + section('Upcoming', todo.filter((i) => i.date && i.date > t).map((i) => rowHTML(i)))
    + section('Anytime', todo.filter((i) => !i.date).map((i) => rowHTML(i)));
}

function listsHTML() {
  const lists = byType('list').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!lists.length) return empty('No lists yet. Tap + for a grocery list, packing list, ideas…');
  return `<div class="cards">${lists.map((l) => {
    const e = listEntries(l);
    const done = e.filter((x) => x.done).length;
    const preview = e.filter((x) => !x.done).slice(0, 3).map((x) => esc(x.text)).join(', ');
    return `<div class="card-item" data-action="openList" data-id="${l.id}">
      <div class="ci-title">${esc(l.title || 'Untitled list')}</div>
      <div class="ci-sub">${e.length ? `${done}/${e.length} done` : 'Empty'}${preview ? ` · ${preview}` : ''}</div>
      <div class="ci-foot">${esc(nameOf(l.updatedBy))} · ${ago(l.updatedAt)}</div></div>`;
  }).join('')}</div>`;
}

function listDetailHTML() {
  const l = S.items.find((i) => i.id === S.listOpen);
  if (!l) { S.listOpen = null; return listsHTML(); }
  const e = listEntries(l);
  const open = e.filter((x) => !x.done);
  const done = e.filter((x) => x.done);
  const li = (x) => `<div class="row li ${x.done ? 'done' : ''}">
    <button class="check ${x.done ? 'on' : ''}" data-action="toggleEntry" data-eid="${x.id}" aria-label="${x.done ? 'Uncheck' : 'Check'}">${x.done ? ICON.check : ''}</button>
    <div class="row-main" data-action="toggleEntry" data-eid="${x.id}"><div class="row-title">${esc(x.text)}</div></div>
    <button class="icon-btn small" data-action="delEntry" data-eid="${x.id}" aria-label="Remove">${ICON.x}</button></div>`;
  return `<div class="detail-head">
      <button class="icon-btn" data-action="closeList" aria-label="Back">${ICON.back}</button>
      <h2>${esc(l.title || 'Untitled list')}</h2>
      <button class="icon-btn" data-action="edit" data-id="${l.id}" aria-label="Rename or delete list">${ICON.edit}</button></div>
    <form data-form="addEntry" class="add-entry">
      <input id="newEntry" name="text" placeholder="Add an item…" autocomplete="off" enterkeyhint="done">
      <button class="btn" type="submit">Add</button></form>
    <div class="rows">${open.map(li).join('') || '<p class="muted pad">Nothing left on this list.</p>'}</div>
    ${done.length ? `<section><div class="sec-head"><h2>Checked (${done.length})</h2>
      <button class="link small" data-action="clearChecked">Clear checked</button></div>
      <div class="rows">${done.map(li).join('')}</div></section>` : ''}`;
}

function noteCard(n) {
  return `<div class="card-item note" data-action="edit" data-id="${n.id}">
    ${n.pinned ? `<span class="pin">${ICON.pin}</span>` : ''}
    ${n.title ? `<div class="ci-title">${esc(n.title)}</div>` : ''}
    <div class="ci-body">${esc((n.body || '').slice(0, 220))}</div>
    <div class="ci-foot">${esc(nameOf(n.updatedBy))} · ${ago(n.updatedAt)}</div></div>`;
}

function notesHTML() {
  const notes = byType('note').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!notes.length) return empty('No notes yet. Tap + to write one.');
  return `<div class="notes-grid">${notes.map(noteCard).join('')}</div>`;
}

function calendarHTML() {
  const { y, m, sel } = S.cal;
  const first = new Date(y, m, 1);
  const days = new Date(y, m + 1, 0).getDate();
  const t = today();
  const byDay = {};
  S.items.filter((i) => (i.type === 'event' || i.type === 'task') && i.date)
    .forEach((i) => { (byDay[i.date] ||= []).push(i); });
  const weekdays = [...Array(7)].map((_, d) => new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: 'narrow' }));
  let cells = '<div class="cal-blank"></div>'.repeat(first.getDay());
  for (let d = 1; d <= days; d++) {
    const s = ymd(new Date(y, m, d));
    const its = byDay[s] || [];
    const dots = its.slice(0, 3).map((i) => `<i class="${i.type === 'event' ? 'ev' : i.done ? 'dn' : 'tk'}"></i>`).join('');
    cells += `<button class="cal-day ${s === t ? 'today' : ''} ${s === sel ? 'sel' : ''}" data-action="pickDay" data-day="${s}">
      <span>${d}</span><div class="dots">${dots}</div></button>`;
  }
  const agenda = (byDay[sel] || []).sort(bySchedule);
  return `<div class="cal">
    <div class="cal-head">
      <button class="icon-btn" data-action="calMove" data-dir="-1" aria-label="Previous month">${ICON.back}</button>
      <button class="link" data-action="calToday">${esc(first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</button>
      <button class="icon-btn" data-action="calMove" data-dir="1" aria-label="Next month">${ICON.next}</button></div>
    <div class="cal-grid">${weekdays.map((w) => `<div class="cal-wd">${esc(w)}</div>`).join('')}${cells}</div></div>
    ${section(esc(fmtDay(sel)), agenda.map((i) => rowHTML(i, { showDate: false })))
      || `<div class="sec-head"><h2>${esc(fmtDay(sel))}</h2></div><p class="muted pad">Nothing on this day.</p>`}`;
}

// ---------- modal (editors, menus, settings) ----------
function openModal(html) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  m.hidden = false;
  requestAnimationFrame(() => m.classList.add('open'));
}
function closeModal() {
  const m = $('#modal');
  m.classList.remove('open');
  m.hidden = true;
  m.innerHTML = '';
}

const REMIND = [['', 'No reminder'], ['0', 'At the time'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']];
const remindSelect = (v) => `<label>Reminder<select name="remind">${REMIND.map(([val, lab]) =>
  `<option value="${val}" ${String(v ?? '') === val ? 'selected' : ''}>${lab}</option>`).join('')}</select></label>`;

function openAddMenu() {
  const opts = [['task', 'Task'], ['reminder', 'Reminder'], ['event', 'Event'], ['list', 'List'], ['note', 'Note']];
  openModal(`<div class="sheet-head"><h2>Add</h2><button class="icon-btn" data-action="close" aria-label="Close">${ICON.x}</button></div>
    <div class="menu">${opts.map(([k, lab]) => `<button class="menu-item" data-action="new" data-type="${k}">${lab}</button>`).join('')}</div>`);
}

function nextHour() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return { date: ymd(d), time: `${String(d.getHours()).padStart(2, '0')}:00` };
}

function newItem(kind) {
  const day = S.view === 'calendar' ? S.cal.sel : '';
  if (kind === 'reminder') {
    const n = nextHour();
    return openEditor({ type: 'task', remind: 0, date: day || n.date, time: n.time });
  }
  if (kind === 'event') return openEditor({ type: 'event', date: day || today() });
  if (kind === 'task') return openEditor({ type: 'task', date: day });
  return openEditor({ type: kind });
}

function openEditor(it) {
  const isNew = !it.id;
  const label = { task: typeof it.remind === 'number' && isNew ? 'Reminder' : 'Task', event: 'Event', list: 'List', note: 'Note' }[it.type];
  const members = Object.entries(S.household.memberNames || {});
  let fields = '';
  if (it.type === 'task') {
    fields = `
      <input class="title-input" name="title" value="${esc(it.title)}" placeholder="What needs doing?" required>
      <textarea name="notes" rows="2" placeholder="Notes">${esc(it.notes)}</textarea>
      <div class="two"><label>Date<input type="date" name="date" value="${esc(it.date)}"></label>
      <label>Time<input type="time" name="time" value="${esc(it.time)}"></label></div>
      ${remindSelect(it.remind)}
      <label>Assigned to<select name="assignee"><option value="">Either of us</option>
        ${members.map(([u, n]) => `<option value="${esc(u)}" ${it.assignee === u ? 'selected' : ''}>${esc(u === S.user.uid ? `${n} (you)` : n)}</option>`).join('')}</select></label>`;
  } else if (it.type === 'event') {
    fields = `
      <input class="title-input" name="title" value="${esc(it.title)}" placeholder="Event name" required>
      <label>Date<input type="date" name="date" value="${esc(it.date)}" required></label>
      <div class="two"><label>Starts<input type="time" name="time" value="${esc(it.time)}"></label>
      <label>Ends<input type="time" name="endTime" value="${esc(it.endTime)}"></label></div>
      <label>Location<input name="location" value="${esc(it.location)}" placeholder="Optional"></label>
      ${remindSelect(it.remind)}
      <textarea name="notes" rows="2" placeholder="Notes">${esc(it.notes)}</textarea>`;
  } else if (it.type === 'note') {
    fields = `
      <input class="title-input" name="title" value="${esc(it.title)}" placeholder="Title">
      <textarea name="body" rows="10" placeholder="Write something…">${esc(it.body)}</textarea>
      <label class="inline"><input type="checkbox" name="pinned" ${it.pinned ? 'checked' : ''}> Pin to Today screen</label>`;
  } else if (it.type === 'list') {
    fields = `<input class="title-input" name="title" value="${esc(it.title)}" placeholder="List name, e.g. Groceries" required>`;
  }
  const foot = isNew ? '' : `<p class="muted small">Added by ${esc(nameOf(it.createdBy))} · ${ago(it.createdAt)}${
    it.updatedAt && it.updatedAt - (it.createdAt || 0) > 5000 ? ` — edited by ${esc(nameOf(it.updatedBy))} ${ago(it.updatedAt)}` : ''}</p>`;
  openModal(`<form data-form="save" data-id="${esc(it.id || '')}" data-type="${it.type}" class="stack">
    <div class="sheet-head"><h2>${isNew ? 'New' : 'Edit'} ${label.toLowerCase()}</h2>
      <button type="button" class="icon-btn" data-action="close" aria-label="Close">${ICON.x}</button></div>
    ${fields}${foot}
    <div class="actions">
      ${isNew ? '' : `<button type="button" class="btn danger ghost" data-action="delete" data-id="${it.id}">Delete</button>`}
      <button type="submit" class="btn">${isNew ? 'Add' : 'Save'}</button></div></form>`);
  if (isNew) setTimeout(() => $('#modal [name=title]')?.focus(), 60);
}

function openSettings() {
  const h = S.household;
  const link = `${location.origin}${location.pathname}?join=${h.id}`;
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const members = Object.entries(h.memberNames || {});
  openModal(`<div class="sheet-head"><h2>Settings</h2><button class="icon-btn" data-action="close" aria-label="Close">${ICON.x}</button></div>
    <div class="stack">
      <div class="box stack"><h3>Notifications</h3>
        ${notif === 'granted' ? `<p class="muted small">Notifications are on for this device. ${pushToken()
            ? 'They arrive even when the app is closed.'
            : 'They arrive while the app is open or in the background.'}</p>`
          : notif === 'denied' ? '<p class="muted small">Notifications are blocked. Turn them on for this app in your phone’s Settings.</p>'
          : `<p class="muted small">${isIOS && !isStandalone ? 'On iPhone, add this app to your Home Screen first (Share → Add to Home Screen), then open it from there to turn on notifications.' : 'Get a notification when a reminder is due or your partner adds something.'}</p>
             <button class="btn" data-action="notify">Turn on notifications</button>`}
        <label class="inline"><input type="checkbox" data-action="soundToggle" ${soundOn() ? 'checked' : ''}> Play a sound</label>
        <button class="btn ghost" data-action="testAlert">Test notification and sound</button>
      </div>
      <div class="box"><h3>People in ${esc(h.name)}</h3>${members.map(([u, n]) => `<p>${esc(n)}${u === S.user.uid ? ' <span class="muted">(you)</span>' : ''}</p>`).join('')}</div>
      <div class="box stack"><h3>Invite your partner</h3>
        <p class="muted small">Send them this link. They create an account and tap Join. Or they can type the code.</p>
        <code class="code">${esc(h.id)}</code>
        <button class="btn" data-action="share" data-link="${esc(link)}">Share invite link</button></div>
      <form class="box stack" data-form="rename"><h3>Your name</h3>
        <input id="myName" name="name" value="${esc(me().name)}" required>
        <button class="btn ghost" type="submit">Save name</button></form>
      <p class="muted small">Signed in as ${esc(S.user.email)}</p>
      <button class="btn ghost" data-action="signout">Sign out</button>
    </div>`);
}

// ---------- reminders ----------
function checkReminders() {
  if (!S.user || !S.items.length) return;
  const fired = JSON.parse(localStorage.getItem('fired') || '{}');
  const now = Date.now();
  let changed = false;
  for (const i of S.items) {
    if (typeof i.remind !== 'number' || !i.date || (i.type === 'task' && i.done)) continue;
    if (i.assignee && i.assignee !== S.user.uid) continue;
    const at = startMs(i) - i.remind * 60000;
    const key = `${i.id}@${at}`;
    if (at <= now && now - at < 12 * 3600e3 && !fired[key]) {
      fired[key] = now;
      changed = true;
      notify(i, key);
    }
  }
  for (const k of Object.keys(fired)) if (now - fired[k] > 3 * 86400e3) { delete fired[k]; changed = true; }
  if (changed) localStorage.setItem('fired', JSON.stringify(fired));
}

function notify(i, tag) {
  const when = i.date ? `${fmtDay(i.date)}${i.time ? ` at ${fmtTime(i.time)}` : ''}` : '';
  alertUser({
    kind: 'reminder', tag, title: `⏰ ${i.title}`, body: when || 'Reminder',
    toastMsg: `⏰ ${i.title}${when ? ` (${when})` : ''}`, toastMs: 10000,
  });
}

/** When a reminder goes off (ms), or null. Stored so the server can send it while the app is closed. */
const remindAtOf = (i) => (typeof i.remind === 'number' && i.date ? startMs(i) - i.remind * 60000 : null);

function backfillRemindAt(items) {
  for (const i of items) {
    if (i.remindAt === undefined && remindAtOf(i) !== null) fb.setRemindAt(hid(), i.id, remindAtOf(i)).catch(() => {});
  }
}

// ---------- sound ----------
let actx;
function audio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { actx ||= new AC(); } catch { return null; }
  if (actx.state !== 'running') actx.resume().catch(() => {});
  return actx;
}
// Phones only allow sound after a tap, so get the speaker ready on the first one
// (and again after the app comes back from the background).
['pointerdown', 'keydown', 'touchend'].forEach((ev) => addEventListener(ev, () => {
  if (actx?.state === 'running') return;
  const c = audio();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = c.createBuffer(1, 1, 22050);
  src.connect(c.destination);
  src.start(0);
}, { capture: true, passive: true }));

const soundOn = () => localStorage.getItem('sound') !== 'off';
// Notes (Hz) and when they start (s): a rising three-note bell for reminders, two notes for news.
const TUNES = {
  // A rising three-note bell, rung twice (about 3 seconds).
  reminder: [[659.25, 0], [880, 0.2], [1318.5, 0.4], [659.25, 1.25], [880, 1.45], [1318.5, 1.65]],
  // A brighter three-note chime (about 2 seconds).
  added: [[1046.5, 0], [1318.5, 0.16], [1568, 0.32]],
};
const BUZZ = {
  reminder: [400, 150, 400, 150, 400, 150, 700],
  added: [300, 120, 300],
};
let sessionTimer;
function chime(kind = 'added') {
  // Vibration works on Android. iPhones don't let web apps vibrate (see README).
  if (navigator.vibrate) navigator.vibrate(BUZZ[kind] || BUZZ.added);
  if (!soundOn()) return;
  // On iPhone (iOS 17+), "playback" lets the chime sound even with the silent switch on.
  // Switch back afterwards so the app doesn't keep holding the speaker.
  const session = navigator.audioSession;
  if (session) {
    try { session.type = 'playback'; } catch { /* older iOS */ }
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(() => { try { session.type = 'auto'; } catch { /* ignore */ } }, 4500);
  }
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + 0.05;
  const out = c.createGain();
  out.gain.value = 0.42;
  out.connect(c.destination);
  for (const [f, at] of TUNES[kind] || TUNES.added) {
    // A bell: the note plus two quieter overtones, each fading out slowly.
    for (const [mult, amp, len] of [[1, 1, 1.7], [2, 0.3, 1], [3, 0.08, 0.5]]) {
      const o = c.createOscillator();
      const g = c.createGain();
      const t = t0 + at;
      o.type = 'sine';
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  }
}

// ---------- alerts ----------
const pushToken = () => localStorage.getItem('pushToken');

/** Toast + sound while the app is on screen; a phone notification when it isn't. */
async function alertUser({ kind, title, body, tag, toastMsg, toastMs = 6000, entries, list, quiet }) {
  const visible = !document.hidden;
  if (visible) toast(toastMsg || title, toastMs);
  // On iPhone a push notification (with its own sound) always appears, so don't ring twice.
  if (visible && !quiet && !(pushToken() && isIOS)) chime(kind);
  if (visible && kind !== 'reminder') return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const payload = { kind, title, body, tag, entries, list };
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sw = reg?.active;
    if (sw) sw.postMessage({ type: 'notify', payload });
    else new Notification(title, { body, tag, icon: 'icons/icon-192.png' });
  } catch { /* the toast was shown */ }
}

// ---------- partner activity ----------
const appStart = Date.now();
const lastRing = {};
const KIND = (i) => (i.type === 'task' ? (typeof i.remind === 'number' ? 'a reminder' : 'a task')
  : i.type === 'event' ? 'an event' : i.type === 'list' ? 'a list' : 'a note');
const itemText = (i) => i.title || (i.body || '').split('\n')[0].slice(0, 80) || 'Untitled';
function whenText(i) {
  if (!i.date) return '';
  return `${fmtDay(i.date)}${i.time ? ` at ${fmtTime(i.time)}` : ''}`;
}

/** Tells you when your partner adds something (compares the new data with what was there before). */
function announceChanges(prev, items, feed, fromCache) {
  if (!S.user) return;
  const mine = S.user.uid;
  const seenKey = `seen:${hid()}`;
  if (!fromCache) {
    if (!feed.summarized) {
      // Things your partner added while the app was closed: one quiet summary,
      // once the latest data has arrived from the server.
      feed.summarized = true;
      const since = Number(localStorage.getItem(seenKey) || appStart);
      const missed = items.filter((i) => i.createdBy && i.createdBy !== mine
        && (i.createdAt || 0) > since && (i.createdAt || 0) < appStart - 60e3);
      if (missed.length) {
        const who = [...new Set(missed.map((i) => nameOf(i.createdBy)))].join(' and ');
        toast(`While you were away, ${who} added ${missed.length === 1 ? `${KIND(missed[0])}: ${itemText(missed[0])}` : `${missed.length} things`}`, 6000);
      }
    }
    localStorage.setItem(seenKey, String(Date.now()));
  }
  if (feed.first) return; // the first load is the starting point, not news
  const before = new Map(prev.map((i) => [i.id, i]));
  for (const i of items) {
    const old = before.get(i.id);
    if (!old) {
      // A new item. Older ones are just arriving from the server after a cache load: skip those.
      if (!i.createdBy || i.createdBy === mine || (i.createdAt || 0) < appStart - 60e3) continue;
      const who = nameOf(i.createdBy);
      const when = whenText(i);
      const forYou = i.assignee === mine;
      alertUser({
        kind: 'added', tag: `new-${i.id}`,
        title: forYou ? `${who} added a task for you` : `${who} added ${KIND(i)}`,
        body: `${itemText(i)}${when ? ` · ${when}` : ''}`,
        toastMsg: `${who} added ${KIND(i)}: ${itemText(i)}`,
      });
    } else if (i.type === 'list' && i.updatedBy && i.updatedBy !== mine) {
      const had = old.items || {};
      const added = Object.entries(i.items || {}).filter(([k]) => !had[k]).map(([, v]) => v.text).filter(Boolean);
      if (!added.length) continue;
      const who = nameOf(i.updatedBy);
      const list = i.title || 'a list';
      // Many items in a row: ring once, then update quietly for 20 seconds.
      const quiet = Date.now() - (lastRing[i.id] || 0) < 20e3;
      if (!quiet) lastRing[i.id] = Date.now();
      alertUser({
        kind: 'entries', tag: `list-${i.id}`, title: `${who} added to ${list}`,
        body: `${added.join(', ')} → ${list}`, entries: added.join('\n'), list,
        toastMsg: `${who} added ${added.join(', ')} to ${list}`, quiet,
      });
    }
  }
}

// ---------- push (alerts while the app is closed) ----------
async function setupPush() {
  if (!fb.pushConfigured || !S.user || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg) return;
    const token = await fb.enablePush(S.user.uid, reg);
    if (token) localStorage.setItem('pushToken', token);
  } catch (e) { console.warn('Push setup failed', e); }
}

setInterval(checkReminders, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkReminders(); updateBadge(); render(); } });
addEventListener('online', render);
addEventListener('offline', render);

// ---------- toast ----------
let toastTimer;
function toast(msg, ms = 3000) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------- actions ----------
const write = (p) => Promise.resolve(p).catch(fail);
const item = (id) => S.items.find((i) => i.id === id);

const actions = {
  nav: (el) => { S.view = el.dataset.view; S.listOpen = null; localStorage.setItem('view', S.view); render(); scrollTo(0, 0); },
  add: () => {
    if (S.view === 'lists') return newItem('list');
    if (S.view === 'notes') return newItem('note');
    if (S.view === 'tasks') return newItem('task');
    return openAddMenu();
  },
  new: (el) => { closeModal(); newItem(el.dataset.type); },
  close: closeModal,
  edit: (el) => { const it = item(el.dataset.id); if (it) openEditor(it); },
  toggle: (el) => {
    const it = item(el.dataset.id);
    if (it) write(fb.updateItem(hid(), it.id, { done: !it.done, doneAt: it.done ? null : Date.now() }, me()));
  },
  delete: (el) => {
    const it = item(el.dataset.id);
    if (!it || !confirm(`Delete “${it.title || 'this'}”?`)) return;
    closeModal();
    if (S.listOpen === it.id) S.listOpen = null;
    write(fb.deleteItem(hid(), it.id));
  },
  taskTab: (el) => { S.taskTab = el.dataset.tab; render(); },
  clearDone: () => {
    const done = byType('task').filter((i) => i.done);
    if (done.length && confirm(`Delete ${done.length} completed task${done.length > 1 ? 's' : ''}?`)) {
      done.forEach((i) => write(fb.deleteItem(hid(), i.id)));
    }
  },
  openList: (el) => { S.listOpen = el.dataset.id; render(); scrollTo(0, 0); },
  closeList: () => { S.listOpen = null; render(); },
  toggleEntry: (el) => {
    const l = item(S.listOpen);
    const e = l?.items?.[el.dataset.eid];
    if (e) write(fb.updateItem(hid(), l.id, { [`items.${el.dataset.eid}.done`]: !e.done }, me()));
  },
  delEntry: (el) => write(fb.updateItem(hid(), S.listOpen, { [`items.${el.dataset.eid}`]: fb.remove() }, me())),
  clearChecked: () => {
    const l = item(S.listOpen);
    const patch = {};
    listEntries(l).filter((x) => x.done).forEach((x) => { patch[`items.${x.id}`] = fb.remove(); });
    if (Object.keys(patch).length) write(fb.updateItem(hid(), l.id, patch, me()));
  },
  pickDay: (el) => { S.cal.sel = el.dataset.day; render(); },
  calMove: (el) => {
    const d = new Date(S.cal.y, S.cal.m + Number(el.dataset.dir), 1);
    S.cal.y = d.getFullYear(); S.cal.m = d.getMonth();
    render();
  },
  calToday: () => { const d = new Date(); Object.assign(S.cal, { y: d.getFullYear(), m: d.getMonth(), sel: ymd(d) }); render(); },
  settings: openSettings,
  share: async (el) => {
    const url = el.dataset.link;
    const text = `Join me on Together so we can share lists and plans: ${url}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Join me on Together', text, url });
      else { await navigator.clipboard.writeText(url); toast('Invite link copied'); }
    } catch { /* share sheet dismissed */ }
  },
  notify: async () => {
    if (!('Notification' in window)) {
      toast(isIOS ? 'Add the app to your Home Screen first, then open it from there.' : 'This browser doesn’t support notifications.', 5000);
      return;
    }
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? 'Notifications on 🎉' : 'Notifications not allowed');
    if (p === 'granted') { chime('added'); updateBadge(); await setupPush(); }
    if (!$('#modal').hidden) openSettings(); else render();
  },
  hideNotifyBanner: () => { localStorage.setItem('hideNotifyBanner', '1'); render(); },
  soundToggle: (el) => {
    // The click handler stops the default, so set the box ourselves.
    const on = !soundOn();
    localStorage.setItem('sound', on ? 'on' : 'off');
    setTimeout(() => { el.checked = on; });
    if (on) chime('added');
  },
  testAlert: async () => {
    chime('reminder');
    toast('🔔 This is how a reminder sounds', 4000);
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      toast('Sound works. Tap “Turn on notifications” to get alerts on your phone too.', 5000);
      return;
    }
    const reg = await navigator.serviceWorker?.ready;
    reg?.active?.postMessage({ type: 'notify', payload: {
      kind: 'test', tag: `test-${Date.now()}`, title: 'Together', body: 'Notifications are working 🎉',
    } });
  },
  authMode: () => { S.authMode = S.authMode === 'signin' ? 'signup' : 'signin'; render(); },
  forgot: async () => {
    const email = $('#authEmail')?.value.trim() || prompt('Your email address:');
    if (!email) return;
    try { await fb.resetPassword(email); toast('Password reset email sent', 4000); } catch (e) { authError(e); }
  },
  signout: async () => {
    closeModal();
    localStorage.removeItem('fired');
    const t = pushToken();
    if (t && S.user) await fb.removePushToken(S.user.uid, t).catch(() => {});
    localStorage.removeItem('pushToken');
    navigator.clearAppBadge?.().catch(() => {});
    fb.signOut();
  },
  leave: () => write(fb.updateProfileDoc(S.user.uid, { householdId: null })),
};

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'No account with that email.',
  'auth/email-already-in-use': 'There’s already an account with that email. Sign in instead.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/invalid-email': 'That email address doesn’t look right.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/operation-not-allowed': 'Email sign-in isn’t turned on in Firebase yet (see README).',
};
function authError(e) {
  const el = $('#authErr');
  const msg = AUTH_ERRORS[e?.code] || e?.message || 'Something went wrong';
  if (el) { el.textContent = msg; el.hidden = false; } else toast(msg);
}

const forms = {
  auth: async (f) => {
    const d = Object.fromEntries(new FormData(f));
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      if (S.authMode === 'signup') await fb.signUp(d.name.trim(), d.email.trim(), d.password);
      else await fb.signIn(d.email.trim(), d.password);
    } catch (e) { authError(e); btn.disabled = false; }
  },
  create: async (f) => {
    const name = new FormData(f).get('name').trim();
    if (!name) return;
    f.querySelector('[type=submit]').disabled = true;
    try { await fb.createHousehold(me(), name); sessionStorage.removeItem('join'); } catch (e) { fail(e); f.querySelector('[type=submit]').disabled = false; }
  },
  join: async (f) => {
    let code = new FormData(f).get('code').trim();
    const m = code.match(/[?&]join=([^&\s]+)/);
    if (m) code = decodeURIComponent(m[1]);
    if (!/^[A-Za-z0-9]{10,40}$/.test(code)) { toast('That code doesn’t look right.'); return; }
    f.querySelector('[type=submit]').disabled = true;
    try {
      await fb.joinHousehold(me(), code);
      sessionStorage.removeItem('join');
      history.replaceState(null, '', location.pathname);
    } catch (e) { fail(e); f.querySelector('[type=submit]').disabled = false; }
  },
  rename: (f) => {
    const name = new FormData(f).get('name').trim();
    if (!name) return;
    write(fb.updateProfileDoc(S.user.uid, { name }));
    write(fb.renameMember(hid(), S.user.uid, name));
    toast('Name saved');
    closeModal();
  },
  addEntry: (f) => {
    const input = f.elements.text;
    const text = input.value.trim();
    if (!text || !S.listOpen) return;
    write(fb.updateItem(hid(), S.listOpen, { [`items.${newId()}`]: { text, done: false, order: Date.now() } }, me()));
    input.value = '';
    input.focus();
  },
  save: (f) => {
    const fd = new FormData(f);
    const { id, type } = f.dataset;
    const g = (k) => String(fd.get(k) ?? '').trim();
    const data = { title: g('title') };
    if (type === 'task' || type === 'event') {
      Object.assign(data, { notes: g('notes'), date: g('date'), time: g('time'), remind: g('remind') === '' ? null : Number(g('remind')) });
      if (data.remind !== null && !data.date) { toast('Pick a date so the reminder knows when to go off.'); return; }
      data.remindAt = remindAtOf(data);
    }
    if (type === 'task') data.assignee = g('assignee');
    if (type === 'event') Object.assign(data, { endTime: g('endTime'), location: g('location') });
    if (type === 'note') {
      Object.assign(data, { body: String(fd.get('body') ?? ''), pinned: fd.get('pinned') === 'on' });
      if (!data.title && !data.body.trim()) { closeModal(); return; }
    }
    if (!data.title && type !== 'note') { toast('Give it a name first.'); return; }
    closeModal();
    if (id) {
      write(fb.updateItem(hid(), id, data, me()));
    } else {
      const extra = type === 'task' ? { done: false } : type === 'list' ? { items: {} } : {};
      const res = fb.addItem(hid(), { type, ...data, ...extra }, me());
      write(res.saved);
      if (type === 'list') { S.view = 'lists'; S.listOpen = res.id; localStorage.setItem('view', 'lists'); render(); }
    }
  },
};

document.addEventListener('click', (e) => {
  const m = $('#modal');
  if (e.target === m) { closeModal(); return; }
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) { e.preventDefault(); actions[el.dataset.action](el, e); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (f && forms[f.dataset.form]) { e.preventDefault(); forms[f.dataset.form](f); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
