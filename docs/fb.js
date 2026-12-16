// All Firebase access lives here, so the rest of the app works with plain objects.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut as fbSignOut, sendPasswordResetEmail, updateProfile,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, onSnapshot,
  serverTimestamp, arrayUnion, deleteField, FieldPath,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig, vapidKey } from './firebase-config.js';

export const configured = !String(firebaseConfig.apiKey).startsWith('PASTE');
/** True once a Web Push key is in firebase-config.js (alerts while the app is closed). */
export const pushConfigured = typeof vapidKey === 'string' && vapidKey.length > 20;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Offline cache: the app keeps working without signal and syncs when back online.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v ?? null);
const plain = (snap) => {
  const d = snap.data({ serverTimestamps: 'estimate' });
  return { ...d, id: snap.id, createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt) };
};

/** Sentinel that removes a field (used to delete a list entry). */
export const remove = () => deleteField();

// ---- Auth ----
export function onAuth(cb) {
  return onAuthStateChanged(auth, (u) =>
    cb(u ? { uid: u.uid, email: u.email, name: u.displayName || '' } : null));
}

export async function signUp(name, email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: name });
  await setDoc(doc(db, 'users', cred.user.uid), { name, email, householdId: null }, { merge: true });
}

export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signOut = () => fbSignOut(auth);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);

// ---- Profile & shared space ----
export function watchProfile(uid, cb) {
  return onSnapshot(doc(db, 'users', uid), (s) => cb(s.exists() ? s.data() : {}));
}

export const updateProfileDoc = (uid, data) => setDoc(doc(db, 'users', uid), data, { merge: true });

export async function createHousehold(user, name) {
  const ref = doc(collection(db, 'households'));
  await setDoc(ref, {
    name, members: [user.uid], memberNames: { [user.uid]: user.name }, createdAt: serverTimestamp(),
  });
  await setDoc(doc(db, 'users', user.uid), { householdId: ref.id, name: user.name }, { merge: true });
  return ref.id;
}

export async function joinHousehold(user, code) {
  const ref = doc(db, 'households', code);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('No shared space found with that code. Check it and try again.');
  await updateDoc(ref, { members: arrayUnion(user.uid), [`memberNames.${user.uid}`]: user.name });
  await setDoc(doc(db, 'users', user.uid), { householdId: code, name: user.name }, { merge: true });
}

export const renameMember = (hid, uid, name) =>
  updateDoc(doc(db, 'households', hid), { [`memberNames.${uid}`]: name });

export function watchHousehold(hid, cb, onError) {
  return onSnapshot(doc(db, 'households', hid),
    (s) => cb(s.exists() ? { ...s.data(), id: s.id } : null), onError);
}

// ---- Items (tasks, lists, notes, events) ----
export function watchItems(hid, cb, onError) {
  return onSnapshot(collection(db, 'households', hid, 'items'), { includeMetadataChanges: true },
    (qs) => cb(qs.docs.map(plain), {
      pending: qs.metadata.hasPendingWrites, fromCache: qs.metadata.fromCache,
    }), onError);
}

/** Returns the new id at once; `saved` resolves when the server has it. */
export function addItem(hid, data, user) {
  const ref = doc(collection(db, 'households', hid, 'items'));
  const saved = setDoc(ref, {
    ...data, createdBy: user.uid, createdAt: serverTimestamp(),
    updatedBy: user.uid, updatedAt: serverTimestamp(),
  });
  return { id: ref.id, saved };
}

export const updateItem = (hid, id, patch, user) =>
  updateDoc(doc(db, 'households', hid, 'items', id),
    { ...patch, updatedBy: user.uid, updatedAt: serverTimestamp() });

export const deleteItem = (hid, id) => deleteDoc(doc(db, 'households', hid, 'items', id));

/** Sets when a reminder is due, without marking the item as edited. */
export const setRemindAt = (hid, id, remindAt) =>
  updateDoc(doc(db, 'households', hid, 'items', id), { remindAt });

// ---- Push notifications (alerts that arrive while the app is closed) ----
/** Registers this device for push and saves its address on your profile. Returns the token or null. */
export async function enablePush(uid, registration) {
  if (!pushConfigured) return null;
  const m = await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js');
  if (!(await m.isSupported())) return null;
  const token = await m.getToken(m.getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
  if (token) await setDoc(doc(db, 'users', uid), { pushTokens: { [token]: Date.now() } }, { merge: true });
  return token || null;
}

/** Stops push alerts to this device (used when signing out). */
export const removePushToken = (uid, token) =>
  updateDoc(doc(db, 'users', uid), new FieldPath('pushTokens', token), deleteField());
