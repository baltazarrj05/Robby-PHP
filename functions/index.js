// Sends push notifications to your phones, even when the app is closed:
//  - when your partner adds a task, reminder, event, list or note
//  - when your partner adds things to a list
//  - when a reminder is due (checked every minute)
const { onDocumentCreated, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldPath, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

// Must match your Firestore location (Firebase console → Firestore Database, shown at the top).
// nam5 → us-central1, eur3 → europe-west1; a single region such as europe-west2 stays the same.
const REGION = 'europe-west1'; // your Firestore is in eur3

setGlobalOptions({ region: REGION, maxInstances: 3 });
initializeApp();
const db = getFirestore();

const KIND = (i) => (i.type === 'task' ? (typeof i.remind === 'number' ? 'a reminder' : 'a task')
  : i.type === 'event' ? 'an event' : i.type === 'list' ? 'a list' : 'a note');
const itemText = (i) => i.title || String(i.body || '').split('\n')[0].slice(0, 80) || 'Untitled';
const when = (i) => (i.date ? `${i.date}${i.time ? ` ${i.time}` : ''}` : '');

async function household(hid) {
  const s = await db.doc(`households/${hid}`).get();
  return s.exists ? s.data() : null;
}

/** Sends one message to every device of the given people, and forgets devices that are gone. */
async function send(uids, data) {
  const targets = [];
  for (const uid of new Set(uids)) {
    const u = await db.doc(`users/${uid}`).get();
    for (const token of Object.keys(u.get('pushTokens') || {})) targets.push({ uid, token });
  }
  if (!targets.length) return;
  const strData = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v ?? '')]));
  const res = await getMessaging().sendEachForMulticast({
    tokens: targets.map((t) => t.token),
    data: strData,
    webpush: { headers: { Urgency: 'high', TTL: '86400' } },
  });
  await Promise.all(res.responses.map((r, n) => {
    const code = r.error?.code;
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
      const { uid, token } = targets[n];
      return db.doc(`users/${uid}`).update(new FieldPath('pushTokens', token), FieldValue.delete()).catch(() => {});
    }
    if (r.error) logger.warn('Push failed', code);
    return null;
  }));
}

// Your partner added something.
exports.onItemAdded = onDocumentCreated('households/{hid}/items/{id}', async (event) => {
  const i = event.data?.data();
  if (!i || !i.createdBy) return;
  const hh = await household(event.params.hid);
  if (!hh) return;
  const who = hh.memberNames?.[i.createdBy] || 'Someone';
  const others = (hh.members || []).filter((u) => u !== i.createdBy);
  const w = when(i);
  const body = `${itemText(i)}${w ? ` · ${w}` : ''}`;
  const forThem = i.assignee && i.assignee !== i.createdBy ? [i.assignee] : [];
  const rest = others.filter((u) => !forThem.includes(u));
  const tag = `new-${event.params.id}`;
  if (forThem.length) await send(forThem, { kind: 'added', tag, title: `${who} added a task for you`, body });
  if (rest.length) await send(rest, { kind: 'added', tag, title: `${who} added ${KIND(i)}`, body });
});

// Your partner added things to a list.
exports.onListChanged = onDocumentUpdated('households/{hid}/items/{id}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!after || after.type !== 'list' || !after.updatedBy) return;
  const had = before?.items || {};
  const added = Object.entries(after.items || {}).filter(([k]) => !had[k]).map(([, v]) => v.text).filter(Boolean);
  if (!added.length) return;
  const hh = await household(event.params.hid);
  if (!hh) return;
  const who = hh.memberNames?.[after.updatedBy] || 'Someone';
  const list = after.title || 'a list';
  await send((hh.members || []).filter((u) => u !== after.updatedBy), {
    kind: 'entries', tag: `list-${event.params.id}`, title: `${who} added to ${list}`,
    body: `${added.join(', ')} → ${list}`, entries: added.join('\n'), list,
  });
});

// Reminders that are due. The app stores remindAt (when to ring, in ms) on each item.
exports.sendReminders = onSchedule({ schedule: 'every 1 minutes', retryCount: 0 }, async () => {
  const now = Date.now();
  const due = await db.collectionGroup('items')
    .where('remindAt', '<=', now).where('remindAt', '>', now - 12 * 3600e3).get();
  for (const d of due.docs) {
    const i = d.data();
    if (i.remindedFor === i.remindAt || (i.type === 'task' && i.done)) continue;
    // Mark it first, so a slow run never sends the same reminder twice.
    await d.ref.update({ remindedFor: i.remindAt });
    const hh = await household(d.ref.parent.parent.id);
    if (!hh) continue;
    const day = i.remind >= 1440 ? 'Tomorrow' : 'Today';
    const body = i.time ? `${day} at ${i.time}` : (i.remind >= 1440 ? 'Tomorrow' : 'Today');
    await send(i.assignee ? [i.assignee] : hh.members || [], {
      kind: 'reminder', tag: `${d.id}@${i.remindAt}`, title: `⏰ ${i.title || 'Reminder'}`, body,
    });
  }
});
