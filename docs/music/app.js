// Encore: a personal music player that keeps your music on your device at full quality.
// - Import your own files (FLAC, WAV, ALAC, AIFF, MP3, …). They are stored bit-for-bit, never re-encoded.
// - Find and download free, legally shared music from the Internet Archive, picking the best format it has.
// Everything is kept in this browser's on-device database, so it plays offline.

const VERSION = 7; // shown in Settings; bump with CACHE in sw.js

// ---------- Small helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const first = (v) => (Array.isArray(v) ? v[0] : v) ?? '';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmtTime = (s) => {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const fmtSize = (b) => {
  if (!b) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(b < 10 && i > 1 ? 1 : 0)} ${u[i]}`;
};
const fmtTotal = (tracks) => {
  const s = tracks.reduce((a, t) => a + (t.duration || 0), 0);
  if (s < 60) return `${Math.round(s)} sec`;
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min`;
};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

let toastTimer;
function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

const ICONS = {
  home: 'M12 3 2 12h3v8h6v-6h2v6h6v-8h3z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  library: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 5h-3v5.5a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1 2.5-2.5c.57 0 1.08.19 1.5.51V5h4v2z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  prev: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
  shuffle: 'M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  repeatOne: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  heartOutline: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
  more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  done: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
  chevronDown: 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z',
  back: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  playlistAdd: 'M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z',
  playNext: 'M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  share: 'M16 5l-1.42 1.42-1.59-1.59V16h-1.98V4.83L9.42 6.42 8 5l4-4 4 4zm4 5v11c0 1.1-.9 2-2 2H6c-1.11 0-2-.9-2-2V10c0-1.11.89-2 2-2h3v2H6v11h12V10h-3V8h3c1.1 0 2 .89 2 2z',
  note: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  album: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 14.5c-2.49 0-4.5-2.01-4.5-4.5S9.51 7.5 12 7.5s4.5 2.01 4.5 4.5-2.01 4.5-4.5 4.5zm0-5.5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  timer: 'M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61 1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42A8.962 8.962 0 0 0 12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  open: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  remove: 'M19 13H5v-2h14v2z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.48.48 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

// ---------- On-device database ----------
const DB = (() => {
  let dbp;
  const open = () => (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('encore', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('tracks', { keyPath: 'id' }); // track details
      d.createObjectStore('audio'); // the original audio file for each track, keyed by track id
      d.createObjectStore('playlists', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (store, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      let out;
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => res(out);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  return {
    all: (s) => run(s, 'readonly', (x) => x.getAll()),
    get: (s, k) => run(s, 'readonly', (x) => x.get(k)),
    put: (s, v, k) => run(s, 'readwrite', (x) => (k === undefined ? x.put(v) : x.put(v, k))),
    del: (s, k) => run(s, 'readwrite', (x) => x.delete(k)),
  };
})();

// In-memory copy of the library, loaded at start.
const lib = {
  tracks: [],
  playlists: [],
  map: new Map(),
  byId(id) { return this.map.get(id); },
  add(t) { this.tracks.push(t); this.map.set(t.id, t); },
  remove(id) { this.tracks = this.tracks.filter((t) => t.id !== id); this.map.delete(id); },
};

const artCache = new Map();
function artUrl(t) {
  if (!t) return '';
  if (t.art instanceof Blob) {
    if (!artCache.has(t.id)) artCache.set(t.id, URL.createObjectURL(t.art));
    return artCache.get(t.id);
  }
  return t.artUrl || '';
}
function artBox(t, cls = '', fallback = 'note') {
  const u = artUrl(t);
  return u
    ? `<span class="art ${cls}" style="background-image:url('${esc(u)}')"></span>`
    : `<span class="art ph ${cls}">${icon(fallback)}</span>`;
}

// ---------- Reading tags and quality from audio files ----------
const latin1 = (b) => String.fromCharCode(...b);
const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);

function decodeText(d, enc) {
  let s;
  if (enc === 0) s = latin1(d);
  else if (enc === 3) s = new TextDecoder('utf-8').decode(d);
  else if (enc === 2) s = new TextDecoder('utf-16be').decode(d);
  else {
    const be = d[0] === 0xfe && d[1] === 0xff;
    s = new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(d.subarray(d[0] === 0xff || be ? 2 : 0));
  }
  return s.replace(/\0+$/, '').replace(/\0/g, ' / ').replace(/^\ufeff/, '').trim();
}
function skipString(d, i, enc) {
  if (enc === 0 || enc === 3) { while (i < d.length && d[i]) i++; return i + 1; }
  while (i + 1 < d.length && (d[i] || d[i + 1])) i += 2;
  return i + 2;
}

function parseID3(b, dv) {
  const out = {};
  const ver = b[3], flags = b[5], end = Math.min(10 + syncsafe(b, 6), b.length);
  if (ver < 3) return out;
  let p = 10;
  if (flags & 0x40) p += ver === 4 ? syncsafe(b, p) : dv.getUint32(p) + 4;
  while (p + 10 <= end) {
    const id = latin1(b.subarray(p, p + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const n = ver === 4 ? syncsafe(b, p + 4) : dv.getUint32(p + 4);
    const d = b.subarray(p + 10, p + 10 + n);
    p += 10 + n;
    if (!d.length) continue;
    const text = () => decodeText(d.subarray(1), d[0]);
    if (id === 'TIT2') out.title = text();
    else if (id === 'TPE1') out.artist = text();
    else if (id === 'TPE2') out.albumArtist = text();
    else if (id === 'TALB') out.album = text();
    else if (id === 'TRCK') out.trackNo = parseInt(text(), 10) || undefined;
    else if (id === 'TPOS') out.disc = parseInt(text(), 10) || undefined;
    else if ((id === 'TYER' || id === 'TDRC') && !out.year) out.year = text().slice(0, 4);
    else if (id === 'APIC' && !out.art) {
      const enc = d[0];
      let i = 1; while (i < d.length && d[i]) i++;
      let mime = latin1(d.subarray(1, i)) || 'image/jpeg';
      if (!mime.includes('/')) mime = `image/${mime.toLowerCase().replace('jpg', 'jpeg')}`;
      i = skipString(d, i + 2, enc); // skip the picture type byte, then the description
      out.art = new Blob([d.slice(i)], { type: mime });
    }
  }
  return out;
}

function parseFLAC(b, dv, p) {
  const out = {};
  const td = new TextDecoder();
  for (;;) {
    if (p + 4 > b.length) break;
    const h = b[p], type = h & 0x7f, len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3], s = p + 4;
    if (s + len > b.length) break;
    if (type === 0) {
      out.sampleRate = (b[s + 10] << 12) | (b[s + 11] << 4) | (b[s + 12] >> 4);
      out.channels = ((b[s + 12] >> 1) & 7) + 1;
      out.bits = (((b[s + 12] & 1) << 4) | (b[s + 13] >> 4)) + 1;
      const total = (b[s + 13] & 0xf) * 2 ** 32 + dv.getUint32(s + 14);
      if (out.sampleRate && total) out.duration = total / out.sampleRate;
    } else if (type === 4) {
      let q = s;
      q += 4 + dv.getUint32(q, true);
      const count = dv.getUint32(q, true); q += 4;
      const vals = {};
      for (let i = 0; i < count && q < s + len; i++) {
        const l = dv.getUint32(q, true); q += 4;
        const kv = td.decode(b.subarray(q, q + l)); q += l;
        const eq = kv.indexOf('=');
        if (eq > 0) (vals[kv.slice(0, eq).toUpperCase()] ||= []).push(kv.slice(eq + 1));
      }
      const v = (k) => vals[k]?.join(', ');
      Object.assign(out, {
        title: v('TITLE'), artist: v('ARTIST'), album: vals.ALBUM?.[0], albumArtist: v('ALBUMARTIST'),
        trackNo: parseInt(vals.TRACKNUMBER?.[0], 10) || undefined, disc: parseInt(vals.DISCNUMBER?.[0], 10) || undefined,
        year: vals.DATE?.[0]?.slice(0, 4),
      });
    } else if (type === 6 && !out.art) {
      let q = s + 4;
      const ml = dv.getUint32(q); q += 4;
      const mime = latin1(b.subarray(q, q + ml)); q += ml;
      q += 4 + dv.getUint32(q) + 16;
      const n = dv.getUint32(q); q += 4;
      out.art = new Blob([b.slice(q, q + n)], { type: mime || 'image/jpeg' });
    }
    p = s + len;
    if (h & 0x80) break;
  }
  return out;
}

function parseWAV(b, dv) {
  let p = 12;
  while (p + 8 <= b.length) {
    const id = latin1(b.subarray(p, p + 4)), n = dv.getUint32(p + 4, true);
    if (id === 'fmt ') return { channels: dv.getUint16(p + 10, true), sampleRate: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) };
    p += 8 + n + (n & 1);
  }
  return {};
}

function parseAIFF(b, dv) {
  let p = 12;
  while (p + 8 <= b.length) {
    const id = latin1(b.subarray(p, p + 4)), n = dv.getUint32(p + 4);
    if (id === 'COMM') {
      const exp = (dv.getUint16(p + 16) & 0x7fff) - 16383, mant = dv.getUint32(p + 18);
      return { channels: dv.getUint16(p + 8), bits: dv.getUint16(p + 14), sampleRate: Math.round(mant * 2 ** (exp - 31)) };
    }
    p += 8 + n + (n & 1);
  }
  return {};
}

async function readTags(file) {
  const out = {};
  try {
    const head = new Uint8Array(await file.slice(0, Math.min(file.size, 16 * 2 ** 20)).arrayBuffer());
    const dv = new DataView(head.buffer);
    const str = (o, n) => latin1(head.subarray(o, o + n));
    let off = 0;
    if (str(0, 3) === 'ID3') { Object.assign(out, parseID3(head, dv)); off = 10 + syncsafe(head, 6); }
    if (str(off, 4) === 'fLaC') { out.format = 'FLAC'; Object.assign(out, parseFLAC(head, dv, off + 4)); }
    else if (str(0, 4) === 'RIFF' && str(8, 4) === 'WAVE') { out.format = 'WAV'; Object.assign(out, parseWAV(head, dv)); }
    else if (str(0, 4) === 'FORM' && /AIF[FC]/.test(str(8, 4))) { out.format = 'AIFF'; Object.assign(out, parseAIFF(head, dv)); }
    else if (str(4, 4) === 'ftyp') out.format = latin1(head.subarray(0, Math.min(head.length, 65536))).includes('alac') ? 'ALAC' : 'AAC';
    else if (str(0, 4) === 'OggS') out.format = str(28, 8) === 'OpusHead' ? 'OPUS' : 'OGG';
    else if (off || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) out.format = 'MP3';
  } catch { /* unreadable tags: fall back to the file name */ }
  if (!out.format) {
    const ext = ((file.name || '').match(/\.(\w+)$/) || [])[1]?.toUpperCase();
    out.format = { M4A: 'AAC', AIF: 'AIFF', OGA: 'OGG' }[ext] || ext || 'AUDIO';
  }
  return out;
}

function probeDuration(blob) {
  return new Promise((res) => {
    const a = new Audio(), u = URL.createObjectURL(blob);
    let settled = false;
    const done = (d) => { if (settled) return; settled = true; URL.revokeObjectURL(u); a.removeAttribute('src'); res(d); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    a.src = u;
  });
}

const LOSSLESS = new Set(['FLAC', 'WAV', 'ALAC', 'AIFF']);
function quality(t) {
  const lossless = LOSSLESS.has(t.format);
  const hiRes = lossless && (t.bits > 16 || t.sampleRate > 48000);
  let detail = '';
  if (t.bits && t.sampleRate) detail = `${t.bits}-bit / ${+(t.sampleRate / 1000).toFixed(1)} kHz`;
  else if (t.kbps) detail = `${t.kbps} kbps`;
  return { lossless, hiRes, detail };
}
function badges(t, full = false) {
  if (isLinked(t)) {
    const extra = ['album', 'playlist', 'show', 'artist'].includes(t.kind) ? `<span class="badge">${esc(t.kind)}</span>` : '';
    return `<span class="badge ${t.origin}">${LINKED[t.origin]}</span>${extra}${full ? '<span class="badge">Streaming</span>' : ''}`;
  }
  if (!t.format) return '';
  const q = quality(t);
  let h = `<span class="badge${q.lossless ? ' hq' : ''}">${esc(t.format)}</span>`;
  if (q.hiRes) h += '<span class="badge hq">Hi-Res</span>';
  if (full) {
    if (q.detail) h += `<span class="badge">${esc(q.detail)}</span>`;
    h += `<span class="badge${q.lossless ? ' hq' : ''}">${q.lossless ? 'Lossless' : 'Lossy'}</span>`;
  }
  return h;
}

// "01 - Artist - Title.flac" → { trackNo, artist, title }
function guessFromName(name) {
  let base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const out = {};
  const m = base.match(/^(\d{1,3})[\s.\-)]+(.+)$/);
  if (m) { out.trackNo = +m[1]; base = m[2]; }
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) { out.artist = parts[0]; out.title = parts.slice(1).join(' - '); } else out.title = base;
  return out;
}

// ---------- Importing your own files ----------
const AUDIO_EXT = /\.(flac|wav|aiff?|m4a|alac|mp3|ogg|oga|opus|aac)$/i;
async function importFiles(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith('audio/') || AUDIO_EXT.test(f.name));
  if (!files.length) { toast('No audio files found in what you picked'); return; }
  navigator.storage?.persist?.().catch(() => {});
  let added = 0, skipped = 0;
  for (const [n, f] of files.entries()) {
    toast(`Adding ${n + 1} of ${files.length}: ${f.name}`, 60000);
    try {
      const tags = await readTags(f);
      const guess = guessFromName(f.name);
      const t = {
        id: `loc:${uid()}`, origin: 'local', fileName: f.name,
        title: tags.title || guess.title, artist: tags.artist || tags.albumArtist || guess.artist || 'Unknown artist',
        albumArtist: tags.albumArtist || '', album: tags.album || 'Unknown album',
        trackNo: tags.trackNo || guess.trackNo, disc: tags.disc, year: tags.year,
        format: tags.format, bits: tags.bits, sampleRate: tags.sampleRate, channels: tags.channels,
        size: f.size, mime: f.type, art: tags.art || null, liked: false, addedAt: Date.now(),
      };
      if (lib.tracks.some((x) => x.size === t.size && x.title === t.title && x.album === t.album)) { skipped++; continue; }
      t.duration = tags.duration || await probeDuration(f);
      if (!LOSSLESS.has(t.format) && t.duration) t.kbps = Math.round((f.size * 8) / t.duration / 1000);
      // Store the original bytes exactly as they are.
      await DB.put('audio', new Blob([f], { type: f.type || '' }), t.id);
      await DB.put('tracks', t);
      lib.add(t);
      added++;
    } catch (e) {
      console.error(e);
      toast(`Couldn't add ${f.name}: ${e.message || e}`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  shareArtWithinAlbums();
  toast(`Added ${plural(added, 'song')}${skipped ? ` (${skipped} already in your library)` : ''}`);
  render();
}

// Songs without their own cover use the cover of another song from the same album.
function shareArtWithinAlbums() {
  for (const a of albums()) {
    const withArt = a.tracks.find((t) => t.art || t.artUrl);
    if (!withArt) continue;
    for (const t of a.tracks) if (!t.art && !t.artUrl) { t.art = withArt.art || null; t.artUrl = withArt.artUrl; DB.put('tracks', t); }
  }
}

// ---------- Internet Archive (free, legally shared music) ----------
// Formats the Archive offers, best first. We always pick the best one this browser can play.
const IA_FORMATS = {
  '24bit Flac': { rank: 100, mime: 'audio/flac', format: 'FLAC', bits: 24 },
  Flac: { rank: 90, mime: 'audio/flac', format: 'FLAC' },
  WAVE: { rank: 85, mime: 'audio/wav', format: 'WAV' },
  'Apple Lossless Audio': { rank: 80, mime: 'audio/mp4; codecs="alac"', format: 'ALAC' },
  AIFF: { rank: 78, mime: 'audio/aiff', format: 'AIFF' },
  '320Kbps MP3': { rank: 60, mime: 'audio/mpeg', format: 'MP3', kbps: 320 },
  '256Kbps MP3': { rank: 58, mime: 'audio/mpeg', format: 'MP3', kbps: 256 },
  'VBR MP3': { rank: 55, mime: 'audio/mpeg', format: 'MP3' },
  '224Kbps MP3': { rank: 54, mime: 'audio/mpeg', format: 'MP3', kbps: 224 },
  '192Kbps MP3': { rank: 52, mime: 'audio/mpeg', format: 'MP3', kbps: 192 },
  'Ogg Vorbis': { rank: 45, mime: 'audio/ogg', format: 'OGG' },
  '160Kbps MP3': { rank: 42, mime: 'audio/mpeg', format: 'MP3', kbps: 160 },
  MP3: { rank: 40, mime: 'audio/mpeg', format: 'MP3' },
  '128Kbps MP3': { rank: 30, mime: 'audio/mpeg', format: 'MP3', kbps: 128 },
  '96Kbps MP3': { rank: 20, mime: 'audio/mpeg', format: 'MP3', kbps: 96 },
  '64Kbps MP3': { rank: 10, mime: 'audio/mpeg', format: 'MP3', kbps: 64 },
};
const probe = document.createElement('audio');
const canPlay = (mime) => probe.canPlayType(mime) !== '';
const parseLen = (v) => {
  if (v == null || v === '') return 0;
  const s = String(v);
  if (s.includes(':')) return s.split(':').reduce((a, x) => a * 60 + parseFloat(x || 0), 0);
  return parseFloat(s) || 0;
};

const IA = {
  base: 'https://archive.org',
  async search(q, { lossless = true, page = 1 } = {}) {
    let query = `(${q}) AND mediatype:(audio OR etree)`;
    if (lossless) query += ' AND format:(Flac OR "24bit Flac" OR WAVE OR "Apple Lossless Audio")';
    const p = new URLSearchParams({ q: query, rows: '30', page: String(page), output: 'json' });
    for (const f of ['identifier', 'title', 'creator', 'year', 'downloads']) p.append('fl[]', f);
    p.append('sort[]', 'downloads desc');
    const r = await fetch(`${this.base}/advancedsearch.php?${p}`);
    if (!r.ok) throw new Error(`Search failed (${r.status})`);
    const j = await r.json();
    return {
      total: j.response?.numFound || 0,
      items: (j.response?.docs || []).map((d) => ({
        id: d.identifier, title: first(d.title) || d.identifier, creator: first(d.creator), year: first(d.year),
        art: `${this.base}/services/img/${encodeURIComponent(d.identifier)}`,
      })),
    };
  },
  cache: new Map(),
  async item(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const r = await fetch(`${this.base}/metadata/${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error(`Couldn't load this album (${r.status})`);
    const j = await r.json();
    if (!j.files) throw new Error('This item has no files');
    const m = j.metadata || {};
    const album = {
      id, title: first(m.title) || id, creator: first(m.creator) || '', year: String(first(m.year) || first(m.date) || '').slice(0, 4),
      art: `${this.base}/services/img/${encodeURIComponent(id)}`, page: `${this.base}/details/${encodeURIComponent(id)}`,
      license: first(m.licenseurl) || '', tracks: [],
    };
    const groups = new Map();
    for (const f of j.files) {
      const info = IA_FORMATS[f.format];
      if (!info) continue;
      const key = f.source === 'derivative' && f.original ? f.original : f.name;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...f, ...info, iaFormat: f.format });
    }
    for (const [key, files] of groups) {
      files.sort((a, b) => b.rank - a.rank);
      const best = files.find((f) => canPlay(f.mime)) || files[0];
      const withMeta = files.find((f) => f.title) || files[0];
      const length = parseLen(files.find((f) => f.length)?.length);
      if (length && length < 5) continue; // skip tiny clips
      album.tracks.push({
        id: `ia:${id}/${key}`, origin: 'archive', iaItem: id, iaPage: album.page,
        title: withMeta.title || key.replace(/^.*\//, '').replace(/\.[^.]+$/, ''),
        artist: withMeta.creator || withMeta.artist || album.creator || 'Unknown artist',
        album: withMeta.album || album.title, year: album.year,
        trackNo: parseInt(withMeta.track, 10) || undefined, duration: length,
        format: best.format, bits: best.bits, kbps: best.kbps, size: +best.size || 0, mime: best.mime,
        url: `${this.base}/download/${encodeURIComponent(id)}/${best.name.split('/').map(encodeURIComponent).join('/')}`,
        fileName: best.name.replace(/^.*\//, ''), artUrl: album.art,
        options: files.map((f) => f.iaFormat),
      });
    }
    album.tracks.sort((a, b) => (a.trackNo ?? 1e9) - (b.trackNo ?? 1e9) || a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));
    this.cache.set(id, album);
    return album;
  },
};

// ---------- Downloads ----------
const downloads = new Map(); // id -> { track, got, total, state }
let dlRunning = false;
const iaArt = new Map();

function downloadTracks(tracks) {
  let n = 0;
  for (const t of tracks) {
    if (lib.byId(t.id) || downloads.has(t.id)) continue;
    downloads.set(t.id, { track: t, got: 0, total: t.size, state: 'waiting' });
    updateDl(t.id); n++;
  }
  if (n) { navigator.storage?.persist?.().catch(() => {}); toast(n === 1 ? 'Downloading…' : `Downloading ${n} songs…`); }
  runDownloads();
}

async function runDownloads() {
  if (dlRunning) return;
  dlRunning = true;
  try {
    for (;;) {
      const job = [...downloads.values()].find((d) => d.state === 'waiting');
      if (!job) break;
      job.state = 'active';
      const t = job.track;
      try {
        const res = await fetch(t.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        job.total = +res.headers.get('content-length') || t.size || 0;
        const reader = res.body.getReader();
        const chunks = [];
        let last = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); job.got += value.length;
          if (Date.now() - last > 250) { last = Date.now(); updateDl(t.id); }
        }
        const blob = new Blob(chunks, { type: t.mime.split(';')[0] });
        let art = null;
        if (!iaArt.has(t.iaItem)) {
          iaArt.set(t.iaItem, fetch(t.artUrl).then((r) => (r.ok ? r.blob() : null)).catch(() => null));
        }
        art = await iaArt.get(t.iaItem);
        const rec = {
          id: t.id, origin: 'archive', iaItem: t.iaItem, iaPage: t.iaPage, url: t.url, fileName: t.fileName,
          title: t.title, artist: t.artist, albumArtist: '', album: t.album, year: t.year, trackNo: t.trackNo,
          duration: t.duration, format: t.format, bits: t.bits, kbps: t.kbps, size: blob.size, mime: blob.type,
          art: art && art.type.startsWith('image/') ? art : null, artUrl: art ? '' : t.artUrl, liked: false, addedAt: Date.now(),
        };
        if (LOSSLESS.has(rec.format)) Object.assign(rec, await readTags(blob).then((x) => ({ bits: x.bits || rec.bits, sampleRate: x.sampleRate, channels: x.channels })));
        await DB.put('audio', blob, rec.id);
        await DB.put('tracks', rec);
        lib.add(rec);
        downloads.delete(t.id);
      } catch (e) {
        console.error(e);
        job.state = 'failed';
        toast(`Couldn't download “${t.title}”. Check your connection, or use ⋯ → Open file to save it from the browser.`, 5000);
      }
      updateDl(t.id);
    }
  } finally {
    dlRunning = false;
    if (!downloads.size && currentRoute().name === 'home') render();
  }
}

function dlButton(t) {
  if (lib.byId(t.id)) return `<span class="icon-btn dl" data-dl="${esc(t.id)}" title="Downloaded">${icon('done')}</span>`;
  const d = downloads.get(t.id);
  if (d?.state === 'active' || d?.state === 'waiting') {
    const pct = d.total ? Math.floor((d.got / d.total) * 100) : 0;
    return `<span class="progress-ring" data-dl="${esc(t.id)}">${d.state === 'waiting' ? '…' : `${pct}%`}</span>`;
  }
  return `<button class="icon-btn" data-dl="${esc(t.id)}" data-act="dl" title="${d?.state === 'failed' ? 'Retry download' : 'Download'}">${icon('download')}</button>`;
}
function updateDl(id) {
  for (const el of $$(`[data-dl="${CSS.escape(id)}"]`)) {
    const t = trackById(id);
    if (t) el.outerHTML = dlButton(t);
  }
  const s = $('#dl-summary');
  if (s) s.innerHTML = dlSummary();
}
function dlSummary() {
  const active = [...downloads.values()].filter((d) => d.state !== 'failed');
  if (!active.length) return '';
  const got = active.reduce((a, d) => a + d.got, 0), total = active.reduce((a, d) => a + (d.total || 0), 0);
  return `<div class="panel"><div class="row-flex"><b>Downloading ${plural(active.length, 'song')}</b><span class="spacer"></span><span class="muted small">${fmtSize(got)} / ${fmtSize(total)}</span></div>
    <div class="meter"><div style="width:${total ? (got / total) * 100 : 0}%"></div></div>
    <div class="muted small">${esc(active[0].track.title)}</div></div>`;
}

// ---------- Player ----------
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const P = {
  audio: new Audio(),
  eng: null, loaded: false,
  queue: [], orig: null, i: -1, shuffle: false, repeat: 'off', ctx: '', url: null, token: 0, sleepAt: 0, sleepEnd: false,
  get cur() { return this.queue[this.i]; },

  async playList(list, start = 0, ctx = '') {
    if (!list.length) return;
    this.queue = [...list]; this.orig = null; this.i = start; this.ctx = ctx;
    if (this.shuffle) this.shuffleRest(true);
    await this.load(true);
  },
  shuffleRest(fromStart) {
    this.orig = [...this.queue];
    const cur = this.queue[this.i];
    const rest = this.queue.filter((_, k) => k !== this.i);
    for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
    if (fromStart) { this.queue = [cur, ...rest]; this.i = 0; }
    else { this.queue = [...this.queue.slice(0, this.i + 1), ...rest.filter((t) => !this.queue.slice(0, this.i).includes(t))]; }
  },
  async load(autoplay, startAt = 0) {
    const t = this.cur;
    if (!t) return;
    const token = ++this.token;
    this.loaded = true;
    // Spotify and YouTube play in their own official players; everything else in our audio player.
    const eng = t.origin === 'youtube' ? YTE : t.origin === 'spotify' ? (SA.canPlay ? SPW : SPE) : AUD;
    for (const e of [AUD, YTE, SPE, SPW]) if (e !== eng) e.pause();
    this.eng = eng;
    if (eng !== AUD) {
      if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
      onTrackChange();
      try { await eng.open(t, autoplay); } catch (e) {
        console.error(e);
        if (token === this.token) toast(`Couldn't reach ${t.format}. Check your internet connection.`, 4000);
      }
      return;
    }
    Embed.hide();
    let src = '';
    const local = lib.byId(t.id);
    if (local) {
      const blob = await DB.get('audio', local.id);
      if (token !== this.token) return;
      if (blob) src = URL.createObjectURL(blob);
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = src || null;
    if (!src) src = t.url;
    if (!src) { toast('This song is missing its audio file'); return; }
    this.audio.src = src;
    if (startAt) this.audio.addEventListener('loadedmetadata', () => { this.audio.currentTime = startAt; }, { once: true });
    onTrackChange();
    if (autoplay) {
      try { await this.audio.play(); } catch (e) { if (e.name === 'NotAllowedError') toast('Tap play to start'); }
    }
  },
  toggle() {
    if (!this.cur) return;
    if (!this.loaded) { this.load(true); return; }
    if (this.eng.paused()) this.eng.play(); else this.eng.pause();
  },
  next(auto = false) {
    if (!this.queue.length) return;
    if (auto && this.sleepEnd) { this.sleepEnd = false; this.eng.pause(); updateSleep(); return; }
    if (auto && this.repeat === 'one') { this.eng.setTime(0); this.eng.play(); return; }
    if (!auto && this.loaded && this.eng.next()) return; // next video inside a YouTube playlist
    if (this.i < this.queue.length - 1) this.i++;
    else if (this.repeat === 'all') this.i = 0;
    else { if (auto) { this.eng.pause(); this.eng.setTime(0); } return; }
    this.load(true);
  },
  prev() {
    if (this.loaded && this.eng.prev()) return;
    if (!this.loaded || this.eng.time() > 3 || this.i === 0) { if (this.loaded) this.eng.setTime(0); else this.load(true); return; }
    this.i--; this.load(true);
  },
  jump(k) { this.i = k; this.load(true); },
  setShuffle(on) {
    this.shuffle = on;
    if (on && this.queue.length) this.shuffleRest(false);
    else if (!on && this.orig) { const cur = this.cur; this.queue = this.orig; this.orig = null; this.i = Math.max(0, this.queue.indexOf(cur)); }
    saveState();
  },
  cycleRepeat() { this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat]; saveState(); },
  playNext(t) { if (!this.cur) return this.playList([t]); this.queue.splice(this.i + 1, 0, t); this.orig?.push(t); toast('Plays next'); saveState(); },
  addToQueue(t) { if (!this.cur) return this.playList([t]); this.queue.push(t); this.orig?.push(t); toast('Added to queue'); saveState(); },
  removeAt(k) { if (k === this.i) return; const [t] = this.queue.splice(k, 1); if (k < this.i) this.i--; if (this.orig) this.orig = this.orig.filter((x) => x !== t); saveState(); },
};

// Our own audio player (your files and Internet Archive downloads).
const AUD = {
  play: () => P.audio.play().catch(() => {}),
  pause: () => P.audio.pause(),
  paused: () => P.audio.paused,
  time: () => P.audio.currentTime || 0,
  setTime: (s) => { P.audio.currentTime = s; },
  dur: () => (isFinite(P.audio.duration) ? P.audio.duration : 0),
  next: () => false,
  prev: () => false,
};
P.eng = AUD;

// ---------- Spotify and YouTube (played through their official embedded players) ----------
// These services don't allow their music to be downloaded, so these tracks stream from them and
// need an internet connection. Their players must stay visible: in the Now Playing screen, or docked.
const LINKED = { youtube: 'YouTube', spotify: 'Spotify' };
const isLinked = (t) => !!LINKED[t?.origin];

function parseLink(raw) {
  raw = String(raw || '').trim();
  const uri = raw.match(/^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]+)$/);
  if (uri) return { origin: 'spotify', kind: uri[1], spId: uri[2], uri: raw };
  let u;
  try { u = new URL(/^\w+:\/\//.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  const h = u.hostname.replace(/^(www|m)\./, '');
  if (h === 'youtu.be') {
    const v = u.pathname.slice(1).split('/')[0];
    if (v) return { origin: 'youtube', kind: 'song', ytVideo: v };
  }
  if (h === 'youtube.com' || h === 'music.youtube.com' || h === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v') || (u.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]+)/) || [])[2];
    if (v) return { origin: 'youtube', kind: 'song', ytVideo: v };
    const l = u.searchParams.get('list');
    if (l) return { origin: 'youtube', kind: 'playlist', ytList: l };
    if (u.pathname.startsWith('/browse/') || u.pathname.startsWith('/channel/')) {
      return { error: 'That’s an album or artist page. On the album, tap ⋯ → Share → Copy link, and paste that link instead.' };
    }
  }
  if (h === 'open.spotify.com' || h === 'play.spotify.com') {
    const m = u.pathname.match(/\/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/);
    if (m) return { origin: 'spotify', kind: m[1], spId: m[2], uri: `spotify:${m[1]}:${m[2]}` };
  }
  if (/(^|\.)spotify\.link$|spotify\.app\.link$/.test(h)) {
    return { error: 'Short Spotify links can’t be read. Open the link in your browser first, then copy the open.spotify.com address from there.' };
  }
  return null;
}
const linkId = (p) => (p.origin === 'youtube' ? (p.ytVideo ? `yt:v:${p.ytVideo}` : `yt:l:${p.ytList}`) : `sp:${p.kind}:${p.spId}`);

async function getJSON(url, ms = 6000) {
  const c = new AbortController();
  const tm = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(tm); }
}
function cleanYT(title = '', author = '') {
  const t = title.replace(/\s*[([]\s*(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|visuali[sz]er|hd|hq|4k)\s*[)\]]/gi, '').trim();
  const a = author.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/, '').trim();
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1], title: m[2] } : { artist: a, title: t };
}
// Looks up the title and picture through the services' public oEmbed pages. If that fails you type them in.
async function lookupLink(p) {
  const out = { title: '', artist: '', artUrl: p.ytVideo ? `https://i.ytimg.com/vi/${p.ytVideo}/hqdefault.jpg` : '' };
  try {
    if (p.origin === 'youtube') {
      const page = p.ytVideo ? `https://www.youtube.com/watch?v=${p.ytVideo}` : `https://www.youtube.com/playlist?list=${p.ytList}`;
      const j = await getJSON(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(page)}`);
      Object.assign(out, cleanYT(j.title, j.author_name));
      out.artUrl ||= j.thumbnail_url || '';
    } else {
      const j = await getJSON(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${p.kind}/${p.spId}`)}`);
      out.title = j.title || '';
      out.artUrl = j.thumbnail_url || '';
    }
  } catch { /* no details: the person fills them in */ }
  return out;
}
async function addLink(p, meta, raw) {
  const id = linkId(p);
  if (lib.byId(id)) return lib.byId(id);
  const name = LINKED[p.origin];
  const t = {
    id, origin: p.origin, kind: p.kind, ytVideo: p.ytVideo, ytList: p.ytList, uri: p.uri, link: raw,
    title: meta.title || `${name} ${p.kind}`, artist: meta.artist || name, albumArtist: '',
    album: meta.album || `From ${name}`, format: name, artUrl: meta.artUrl || '', art: null,
    size: 0, duration: 0, liked: false, addedAt: Date.now(),
  };
  await DB.put('tracks', t);
  lib.add(t);
  return t;
}

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = res;
    s.onerror = () => { s.remove(); rej(new Error(`Couldn't load ${src}`)); };
    document.head.append(s);
  });
}

// The box that holds the YouTube or Spotify player. It is never moved in the page (that would restart
// the player): it is placed over the artwork spot in Now Playing, or docked above the mini player.
const Embed = {
  host: null, mode: null,
  show(mode) {
    this.mode = mode;
    this.host.dataset.mode = mode;
    this.host.hidden = false;
    document.body.classList.add(`has-embed-${mode}`);
    document.body.classList.remove(`has-embed-${mode === 'yt' ? 'sp' : 'yt'}`);
    this.place();
  },
  hide() {
    if (!this.mode) return;
    this.mode = null;
    this.host.hidden = true;
    document.body.classList.remove('has-embed-yt', 'has-embed-sp');
  },
  place() {
    if (!this.mode) return;
    const slot = !$('#np').hidden && $('.np-embed-slot');
    this.host.classList.toggle('docked', !slot);
    if (slot) {
      const r = slot.getBoundingClientRect();
      Object.assign(this.host.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` });
    } else this.host.removeAttribute('style');
  },
};

const YTE = {
  player: null, api: null, state: -1, cur: null,
  load() {
    return (this.api ||= new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
      loadScript('https://www.youtube.com/iframe_api').catch((e) => { this.api = null; rej(e); });
    }));
  },
  async open(t, autoplay) {
    const YT = await this.load();
    if (P.cur !== t) return;
    this.cur = t;
    Embed.show('yt');
    if (!this.player) {
      await new Promise((res) => {
        this.player = new YT.Player('yt-frame', {
          width: '100%', height: '100%',
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
          events: {
            onReady: res,
            onStateChange: (e) => this.onState(e),
            onError: (e) => {
              const blocked = e.data === 101 || e.data === 150;
              toast(blocked ? 'The owner of this video doesn’t let it play outside YouTube. Use ⋯ → Open in YouTube.' : 'YouTube couldn’t play this video.', 5000);
            },
          },
        });
      });
    }
    const p = this.player;
    if (t.ytList) p[autoplay ? 'loadPlaylist' : 'cuePlaylist']({ listType: 'playlist', list: t.ytList });
    else p[autoplay ? 'loadVideoById' : 'cueVideoById'](t.ytVideo);
  },
  onState(e) {
    this.state = e.data;
    updatePlayState();
    if (e.data === 1 && this.cur?.ytList) {
      const d = this.player.getVideoData?.();
      if (d?.title) { $('#mini-sub').textContent = d.title; const a = $('.np-meta .artist'); if (a) a.textContent = d.title; }
    }
    if (e.data === 0 && P.eng === this) {
      if (this.cur?.ytList && this.inList(1)) return; // the playlist moves on by itself
      P.next(true);
    }
  },
  inList(step) {
    const n = this.player?.getPlaylist?.()?.length || 0, k = this.player?.getPlaylistIndex?.() ?? -1;
    return step > 0 ? k >= 0 && k < n - 1 : k > 0;
  },
  play() { this.player?.playVideo?.(); },
  pause() { this.player?.pauseVideo?.(); },
  paused() { return !(this.state === 1 || this.state === 3); },
  time() { return this.player?.getCurrentTime?.() || 0; },
  setTime(s) { this.player?.seekTo?.(s, true); },
  dur() { return this.player?.getDuration?.() || 0; },
  next() { if (this.cur?.ytList && this.inList(1)) { this.player.nextVideo(); return true; } return false; },
  prev() { if (this.cur?.ytList && this.inList(-1) && this.time() < 3) { this.player.previousVideo(); return true; } return false; },
};

const SPE = {
  ctrl: null, api: null, st: { paused: true, pos: 0, dur: 0 }, cur: null, endedFor: null, onReady: null,
  load() {
    return (this.api ||= new Promise((res, rej) => {
      window.onSpotifyIframeApiReady = (api) => res(api);
      loadScript('https://open.spotify.com/embed/iframe-api/v1').catch((e) => { this.api = null; rej(e); });
    }));
  },
  ready() { return new Promise((r) => { this.onReady = r; setTimeout(r, 5000); }); },
  async open(t, autoplay) {
    const api = await this.load();
    if (P.cur !== t) return;
    this.cur = t; this.endedFor = null;
    this.st = { paused: true, pos: 0, dur: 0 };
    Embed.show('sp');
    const ready = this.ready();
    if (!this.ctrl) {
      this.ctrl = await new Promise((res) => api.createController($('#sp-frame'), { uri: t.uri, width: '100%', height: '100%' }, res));
      this.ctrl.addListener('ready', () => this.onReady?.());
      this.ctrl.addListener('playback_update', (e) => this.onUpdate(e.data || {}));
    } else this.ctrl.loadUri(t.uri);
    await ready;
    if (autoplay && P.cur === t) this.ctrl.play();
  },
  onUpdate(d) {
    const last = this.st;
    this.st = { paused: !!d.isPaused, pos: (d.position || 0) / 1000, dur: (d.duration || 0) / 1000 };
    if (P.eng !== this) return;
    updatePlayState(); updateProgress();
    const { dur, pos, paused } = this.st;
    // A single song has finished: move on. Albums and playlists are played through by Spotify's player.
    const ended = dur > 0 && paused && (pos >= dur - 1 || (last.pos >= dur - 2.5 && pos === 0));
    if (ended && ['track', 'episode'].includes(this.cur?.kind) && this.endedFor !== this.cur.id) { this.endedFor = this.cur.id; P.next(true); }
  },
  play() { if (!this.ctrl) return; if (this.st.pos > 0) this.ctrl.resume(); else this.ctrl.play(); },
  pause() { this.ctrl?.pause(); },
  paused() { return this.st.paused; },
  time() { return this.st.pos; },
  setTime(s) { this.ctrl?.seek(s); },
  dur() { return this.st.dur; },
  next: () => false,
  prev: () => false,
};
setInterval(() => { if ((P.eng === YTE || P.eng === SPW) && !P.eng.paused()) updateProgress(); }, 500);

// ---------- Spotify account (log in, your playlists, full-song playback with Premium) ----------
// Uses Spotify's official sign-in (OAuth with PKCE, so no server or password handling here), the Web API,
// and the Web Playback SDK. Full songs with no ads need Spotify Premium: that is Spotify's rule for apps.
// To skip pasting the Client ID on every device, put yours between the quotes (it isn't a secret).
const SPOTIFY_CLIENT_ID = 'c54dea5faba849c89a9d70e9999a6efe';
const SP_SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read';
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomStr = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

const SA = {
  tok: lsGet('encore:sp:tok'), // { access, refresh, exp }
  me: lsGet('encore:sp:me'), // { name, product }
  libCache: null,
  get cid() { return lsGet('encore:sp:cid') || SPOTIFY_CLIENT_ID; },
  get connected() { return !!this.tok?.refresh; },
  get premium() { return this.me?.product === 'premium'; },
  get canPlay() { return this.connected && this.premium; },
  get redirect() { return location.origin + location.pathname.replace(/index\.html$/, ''); },
  async login() {
    if (!this.cid) { toast('Paste your Spotify Client ID first'); return; }
    const verifier = randomStr(48);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const state = randomStr(12);
    sessionStorage.setItem('encore:sp:pkce', JSON.stringify({ verifier, state, hash: location.hash }));
    location.href = `https://accounts.spotify.com/authorize?${new URLSearchParams({
      client_id: this.cid, response_type: 'code', redirect_uri: this.redirect, scope: SP_SCOPES,
      code_challenge_method: 'S256', code_challenge: challenge, state,
    })}`;
  },
  // Spotify sends you back here with ?code=… after you log in.
  async handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return;
    const saved = JSON.parse(sessionStorage.getItem('encore:sp:pkce') || 'null');
    sessionStorage.removeItem('encore:sp:pkce');
    history.replaceState(null, '', location.pathname + (saved?.hash || '#/home'));
    if (q.has('error')) { toast(q.get('error') === 'access_denied' ? 'Spotify login cancelled' : `Spotify login failed: ${q.get('error')}`, 5000); return; }
    if (!saved || saved.state !== q.get('state')) { toast('Spotify login expired. Please try again.'); return; }
    try {
      await this.tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: this.redirect, code_verifier: saved.verifier });
      await this.loadMe();
      state.libTab = 'spotify';
      if (!saved.hash || saved.hash === '#/home') history.replaceState(null, '', `${location.pathname}#/library`);
      toast(`Connected to Spotify as ${this.me.name}${this.premium ? '' : ' (Free account: full songs need Premium)'}`, 5000);
    } catch (e) { toast(`Spotify login failed: ${e.message}`, 6000); }
  },
  async tokenRequest(params) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.cid, ...params }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(j.error_description || j.error || `HTTP ${r.status}`);
      err.fatal = r.status === 400;
      throw err;
    }
    this.tok = { access: j.access_token, refresh: j.refresh_token || this.tok?.refresh, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    lsSet('encore:sp:tok', this.tok);
  },
  token() {
    if (!this.connected) return Promise.reject(new Error('Not logged in to Spotify'));
    if (this.tok.access && Date.now() < this.tok.exp - 60000) return Promise.resolve(this.tok.access);
    return (this.refreshing ||= this.tokenRequest({ grant_type: 'refresh_token', refresh_token: this.tok.refresh })
      .then(() => this.tok.access)
      .catch((e) => { if (e.fatal) { this.logout(); toast('Spotify logged you out. Log in again in Settings.', 5000); } throw e; })
      .finally(() => { this.refreshing = null; }));
  },
  async api(path, { method = 'GET', body } = {}, retry = 0) {
    const t = await this.token();
    const r = await fetch(path.startsWith('https:') ? path : `https://api.spotify.com/v1${path}`, {
      method, headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401 && retry < 1) { this.tok.exp = 0; return this.api(path, { method, body }, retry + 1); }
    if (r.status === 429 && retry < 3) {
      await new Promise((res) => setTimeout(res, (+r.headers.get('retry-after') || 1) * 1000));
      return this.api(path, { method, body }, retry + 1);
    }
    if (r.status === 204 || r.status === 202) return null;
    const text = await r.text().catch(() => '');
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch { /* Spotify sometimes answers in plain text */ }
    if (!r.ok) {
      const raw = j?.error?.message || text.trim().slice(0, 200);
      const e = new Error(spErrorText(r.status, raw));
      e.status = r.status; e.reason = j?.error?.reason; e.raw = raw;
      throw e;
    }
    return j;
  },
  async loadMe() {
    const j = await this.api('/me');
    this.me = { name: j.display_name || j.id, product: j.product || '' };
    lsSet('encore:sp:me', this.me);
  },
  logout() {
    this.tok = null; this.me = null; this.libCache = null;
    lsSet('encore:sp:tok', null); lsSet('encore:sp:me', null);
    SPW.player?.disconnect?.();
    Object.assign(SPW, { player: null, deviceId: null, sdkFailed: false, started: false });
    if (P.eng === SPW) P.eng = SPE;
  },
};

// Spotify's errors explained. Since February 2026 Spotify only lets a personal ("development mode")
// app work when the account that created it has Premium, and only for accounts listed in its User Management.
function spErrorText(status, raw) {
  if (status === 403) {
    if (/not be registered|not registered|user management|allowlist/i.test(raw)) {
      return 'Spotify hasn’t allowed this Spotify account to use your Encore app yet. On developer.spotify.com/dashboard, open your app → Settings → User Management, and add the name and email of the Spotify account you log in with.';
    }
    if (/premium/i.test(raw)) return 'Spotify only lets apps like Encore use a Spotify account that has Premium, so your playlists and Spotify search can’t load with a Free account. You can still paste Spotify song, album or playlist links: they play in Spotify’s own player.';
    return `Spotify refused the request${raw ? ` (“${raw}”)` : ''}. Spotify only lets personal apps work if the account that created the app on developer.spotify.com has Premium, and only for accounts added under the app’s User Management.`;
  }
  if (status === 429) return 'Spotify is getting too many requests. Wait a minute and try again.';
  return raw || `Spotify error ${status}`;
}
const spImg = (images) => (images && images.length ? images[0].url : '');
function spTrack(x, album) {
  if (!x || x.type !== 'track' || !x.uri || x.is_local) return null;
  const al = x.album || album || {};
  return {
    id: `sp:track:${x.id}`, origin: 'spotify', kind: 'track', uri: x.uri, link: x.external_urls?.spotify || `https://open.spotify.com/track/${x.id}`,
    title: x.name, artist: (x.artists || []).map((a) => a.name).join(', ') || 'Spotify', albumArtist: '', album: al.name || 'Spotify',
    artUrl: spImg(al.images), duration: (x.duration_ms || 0) / 1000, format: 'Spotify', size: 0, art: null, liked: false, addedAt: Date.now(),
  };
}
async function spAllPages(path, pick, max) {
  const out = [];
  let url = path;
  while (url && out.length < max) {
    const j = await SA.api(url);
    const page = pick(j);
    out.push(...(page.items || []));
    url = page.next;
  }
  return out;
}
// Playlist songs: Spotify has renamed this list ("tracks" → "items") in the past, so try both.
async function spPlaylistTracks(id) {
  const pick = (j) => j;
  let items;
  try { items = await spAllPages(`/playlists/${id}/items?limit=100`, pick, 500); } catch (e) {
    if (e.status !== 404 && e.status !== 403 && e.status !== 400) throw e;
    items = await spAllPages(`/playlists/${id}/tracks?limit=100`, pick, 500);
  }
  return items.map((x) => spTrack(x.track || x.item)).filter(Boolean);
}

// Plays Spotify songs through your account: in this browser (Web Playback SDK, computers) or by
// remote-controlling a Spotify app (Spotify Connect: your phone, speaker, etc.).
const SPW = {
  player: null, deviceId: null, sdk: null, sdkFailed: false, connecting: null,
  cur: null, target: null, started: false, seenOurs: false, endedFor: null, poll: null,
  st: { paused: true, pos: 0, dur: 0, at: 0 },
  loadSDK() {
    return (this.sdk ||= new Promise((res, rej) => {
      window.onSpotifyWebPlaybackSDKReady = res;
      loadScript('https://sdk.scdn.co/spotify-player.js').catch((e) => { this.sdk = null; rej(e); });
    }));
  },
  connect() {
    if (this.deviceId) return Promise.resolve(this.deviceId);
    if (this.sdkFailed || matchMedia('(pointer: coarse)').matches) return Promise.resolve(null); // the SDK doesn't run on phones
    return (this.connecting ||= (async () => {
      try {
        await this.loadSDK();
        const p = new window.Spotify.Player({ name: 'Encore', getOAuthToken: (cb) => SA.token().then(cb).catch(() => {}), volume: 0.9 });
        const ready = new Promise((res) => { p.addListener('ready', ({ device_id: id }) => res(id)); setTimeout(() => res(null), 10000); });
        p.addListener('not_ready', () => { this.deviceId = null; });
        for (const ev of ['initialization_error', 'authentication_error', 'account_error']) {
          p.addListener(ev, ({ message }) => { console.warn('Spotify', ev, message); this.sdkFailed = true; });
        }
        p.addListener('playback_error', ({ message }) => console.warn('Spotify playback_error', message));
        p.addListener('player_state_changed', (s) => this.onSdkState(s));
        if (!(await p.connect())) { this.sdkFailed = true; return null; }
        this.player = p;
        this.deviceId = await ready;
        if (!this.deviceId) this.sdkFailed = true;
        return this.deviceId;
      } catch (e) { console.warn(e); this.sdkFailed = true; return null; } finally { this.connecting = null; }
    })());
  },
  async devices() { return (await SA.api('/me/player/devices'))?.devices || []; },
  async pickDevice() {
    const pref = localStorage.getItem('encore:sp:device') || 'auto';
    if (pref === 'auto' || pref === 'browser') {
      const id = await this.connect();
      if (id) return { id, local: true, name: 'this browser' };
      if (pref === 'browser') return null;
    }
    const list = (await this.devices()).filter((d) => !d.is_restricted);
    const d = list.find((x) => x.id === pref) || list.find((x) => x.is_active) || list.find((x) => x.type === 'Smartphone') || list[0];
    return d ? { id: d.id, local: false, name: d.name } : null;
  },
  async open(t, autoplay) {
    this.player?.activateElement?.(); // lets this browser start sound from your tap
    this.cur = t; this.started = false; this.seenOurs = false; this.endedFor = null;
    this.st = { paused: true, pos: 0, dur: t.duration || 0, at: Date.now() };
    Embed.hide();
    this.stopPoll();
    if (!autoplay) return;
    const dev = await this.pickDevice();
    if (P.cur !== t) return;
    if (!dev) {
      toast('To play full songs here, open the Spotify app on this device (or another one), then press play again. Using Spotify’s preview player for now.', 7000);
      P.eng = SPE;
      return SPE.open(t, autoplay);
    }
    this.target = dev;
    const body = ['track', 'episode'].includes(t.kind) ? { uris: [t.uri] } : { context_uri: t.uri };
    try {
      await SA.api(`/me/player/play?device_id=${encodeURIComponent(dev.id)}`, { method: 'PUT', body });
    } catch (e) {
      if (e.reason === 'PREMIUM_REQUIRED' || e.status === 403) {
        toast('Spotify only lets Premium accounts play full songs in other apps. Using Spotify’s preview player.', 6000);
        P.eng = SPE; return SPE.open(t, autoplay);
      }
      throw e;
    }
    if (P.cur !== t) return;
    this.started = true;
    this.st = { ...this.st, paused: false, at: Date.now() };
    updatePlayState();
    if (!$('#np').hidden) renderNP();
    if (!dev.local) this.startPoll();
  },
  onSdkState(s) {
    if (!s || !this.target?.local || P.eng !== this) return;
    const ct = s.track_window?.current_track;
    this.apply({ paused: s.paused, pos: s.position / 1000, dur: s.duration / 1000, uri: ct?.uri, linked: ct?.linked_from?.uri, nextCount: s.track_window?.next_tracks?.length ?? 1, name: ct?.name });
  },
  startPoll() {
    this.stopPoll();
    this.poll = setInterval(async () => {
      if (P.eng !== this || !this.started) return this.stopPoll();
      try {
        const j = await SA.api('/me/player');
        if (!j) { this.apply({ ...this.st, paused: true }); return; }
        this.apply({ paused: !j.is_playing, pos: (j.progress_ms || 0) / 1000, dur: (j.item?.duration_ms || 0) / 1000, uri: j.item?.uri, linked: j.item?.linked_from?.uri, nextCount: 1, name: j.item?.name });
      } catch { /* try again next tick */ }
    }, 2000);
  },
  stopPoll() { clearInterval(this.poll); this.poll = null; },
  apply(n) {
    const last = this.st;
    this.st = { ...n, at: Date.now() };
    updatePlayState(); updateProgress();
    const t = this.cur;
    if (!this.started || !t || this.endedFor === t.id) return;
    const single = ['track', 'episode'].includes(t.kind);
    const ours = !single || n.uri === t.uri || n.linked === t.uri;
    if (ours && !this.seenOurs) { this.seenOurs = true; if (!$('#np').hidden) renderNP(); }
    if (!single && n.name) { $('#mini-sub').textContent = n.name; const a = $('.np-meta .artist'); if (a) a.textContent = n.name; }
    if (!this.seenOurs) return;
    const finished = n.dur > 0 && n.paused && (n.pos >= n.dur - 1 || (last.pos >= last.dur - 2.5 && n.pos === 0));
    // Song over (or Spotify moved on to something else by itself): continue with Encore's queue.
    if ((single && n.uri && !ours) || (finished && (single || n.nextCount === 0))) { this.endedFor = t.id; P.next(true); }
  },
  cmd(path, method = 'PUT') {
    return SA.api(`/me/player/${path}${path.includes('?') ? '&' : '?'}device_id=${encodeURIComponent(this.target.id)}`, { method }).catch((e) => toast(e.message));
  },
  play() {
    if (!this.started) { this.open(this.cur, true).catch((e) => toast(e.message)); return; }
    this.st = { ...this.st, paused: false, at: Date.now() };
    if (this.target.local) this.player.resume(); else this.cmd('play');
    updatePlayState();
  },
  pause() {
    if (!this.started || this.st.paused) return;
    this.st = { ...this.st, pos: this.time(), paused: true, at: Date.now() };
    if (this.target.local) this.player?.pause(); else this.cmd('pause');
    updatePlayState();
  },
  paused() { return this.st.paused; },
  time() { return this.st.pos + (this.st.paused ? 0 : (Date.now() - this.st.at) / 1000); },
  setTime(s) {
    if (!this.started) return;
    this.st = { ...this.st, pos: s, at: Date.now() };
    if (this.target.local) this.player.seek(Math.round(s * 1000)); else this.cmd(`seek?position_ms=${Math.round(s * 1000)}`);
  },
  dur() { return this.st.dur || this.cur?.duration || 0; },
  next() {
    if (!this.started || ['track', 'episode'].includes(this.cur?.kind)) return false;
    if (this.target.local) this.player.nextTrack(); else this.cmd('next', 'POST');
    return true;
  },
  prev() {
    if (!this.started || ['track', 'episode'].includes(this.cur?.kind) || this.time() > 3) return false;
    if (this.target.local) this.player.previousTrack(); else this.cmd('previous', 'POST');
    return true;
  },
};

function spConnectHtml() {
  return `<div class="panel"><b>Connect your Spotify account</b>
    <p class="muted small">See your playlists, Liked Songs and saved albums here and play them in Encore. With Spotify Premium you get full songs with no ads.</p>
    <button class="btn primary" data-act="settings">${SPOTIFY_CLIENT_ID ? 'Log in with Spotify' : 'Set up Spotify'}</button></div>`;
}

function openSettings() {
  const dev = localStorage.getItem('encore:sp:device') || 'auto';
  const s = openSheet(`<h3>Spotify account</h3>
    ${SA.connected ? `
      <p>Connected as <b>${esc(SA.me?.name || '…')}</b> · ${SA.premium ? '<span class="badge spotify">Premium</span>' : '<span class="badge">Free</span>'}</p>
      ${SA.premium ? '<p class="muted small">Full songs, no ads. On a computer they play right here in Encore. On a phone Encore plays them through your Spotify app, so keep it installed and logged in.</p>'
        : '<p class="muted small">Spotify only lets Premium accounts play full songs in other apps, and Premium is what removes ads. With Free you can still browse your playlists here; songs play in Spotify’s own player, usually as previews.</p>'}
      <label class="small muted" for="sp-dev">Play Spotify songs on</label>
      <div class="row-flex" style="flex-wrap:nowrap;margin:6px 0 12px">
        <select id="sp-dev" class="plain-field"><option value="auto">Automatic: this browser if it can, otherwise your Spotify app</option><option value="browser">This browser only</option></select>
        <button class="btn" id="sp-dev-refresh" type="button">Refresh</button>
      </div>
      <div class="sheet-actions"><button class="btn danger" id="sp-logout">Log out of Spotify</button><button class="btn" id="sp-close">Done</button></div>
      <p class="note">Encore version ${VERSION}</p>`
    : `
      ${SPOTIFY_CLIENT_ID ? '<p class="muted small" style="margin-top:-6px">Log in to see your Spotify playlists and Liked Songs here. With Spotify Premium, songs play in full with no ads.</p><details><summary class="small muted">Setup details (Client ID and redirect address)</summary>' : '<p class="muted small" style="margin-top:-6px">One-time setup, about 2 minutes. Spotify needs every app to have its own free “Client ID”.</p>'}
      <ol class="small steps">
        <li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> and log in with your Spotify account.</li>
        <li>Tap <b>Create app</b>. Any name and description (e.g. “Encore”).</li>
        <li>Under <b>Redirect URIs</b> paste this exactly, then tap <b>Add</b>:<br><code id="sp-redirect">${esc(SA.redirect)}</code> <button class="btn" id="sp-copy" type="button" style="padding:4px 10px;font-size:12px">Copy</button></li>
        <li>Tick <b>Web API</b> and <b>Web Playback SDK</b>, accept the terms and <b>Save</b>.</li>
        <li>Open the app’s <b>Settings</b>, copy the <b>Client ID</b> and paste it here:</li>
      </ol>
      <input class="plain-field" id="sp-cid" placeholder="Client ID" autocomplete="off" value="${esc(SA.cid)}">
      ${SPOTIFY_CLIENT_ID ? '</details>' : ''}
      <p class="note">Full songs with no ads need Spotify Premium. If someone else will use Encore with their own Spotify, add their email under <b>User Management</b> in your Spotify app’s settings.</p>
      <div class="sheet-actions"><button class="btn" id="sp-close">Cancel</button><button class="btn primary" id="sp-login">Log in with Spotify</button></div>
      <p class="note">Encore version ${VERSION}</p>`}`);
  $('#sp-close', s).onclick = closeSheet;
  $('#sp-copy', s)?.addEventListener('click', () => navigator.clipboard?.writeText(SA.redirect).then(() => toast('Copied'), () => toast('Press and hold to copy')));
  $('#sp-login', s)?.addEventListener('click', () => {
    const cid = $('#sp-cid', s).value.trim();
    if (!/^[0-9a-f]{32}$/i.test(cid)) { toast('That doesn’t look like a Client ID (32 letters and numbers)'); return; }
    lsSet('encore:sp:cid', cid);
    SA.login();
  });
  $('#sp-logout', s)?.addEventListener('click', () => { SA.logout(); closeSheet(); toast('Logged out of Spotify'); render(); });
  const sel = $('#sp-dev', s);
  if (sel) {
    const fill = async () => {
      let list = [];
      try { list = (await SPW.devices()).filter((d) => d.name !== 'Encore'); } catch { /* offline */ }
      sel.innerHTML = `<option value="auto">Automatic: this browser if it can, otherwise your Spotify app</option><option value="browser">This browser only</option>
        ${list.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} (${esc(d.type)})</option>`).join('')}
        ${!['auto', 'browser'].includes(dev) && !list.some((d) => d.id === dev) ? `<option value="${esc(dev)}">Last chosen device (not open right now)</option>` : ''}`;
      sel.value = localStorage.getItem('encore:sp:device') || 'auto';
    };
    sel.value = dev;
    sel.onchange = () => { localStorage.setItem('encore:sp:device', sel.value); SPW.started = false; };
    $('#sp-dev-refresh', s).onclick = fill;
    fill();
    SA.loadMe().then(() => { const b = $('#sheet p b'); if (b) b.textContent = SA.me.name; }).catch((e) => {
      const p = $('#sheet p');
      if (p) p.insertAdjacentHTML('afterend', `<div class="panel small" style="border-color:var(--danger)"><b>Spotify isn’t working for this account</b><br>${esc(e.message)}</div>`);
    });
  }
}

async function loadSpLibrary(force) {
  if (SA.libCache && !force && Date.now() - SA.libCache.at < 5 * 60e3) return SA.libCache;
  const [pl, al] = await Promise.all([
    spAllPages('/me/playlists?limit=50', (j) => j, 200),
    spAllPages('/me/albums?limit=50', (j) => j, 200).catch(() => []),
  ]);
  SA.libCache = { at: Date.now(), playlists: pl.filter(Boolean), albums: al.map((x) => x.album).filter(Boolean) };
  return SA.libCache;
}
const spCard = (href, img, t1, t2) => `<a class="card" href="${href}">${img ? `<span class="art" style="background-image:url('${esc(img)}')"></span>` : `<span class="art ph">${icon('queue')}</span>`}<span class="t1">${esc(t1)}</span><span class="t2">${esc(t2)}</span></a>`;
async function fillSpLibrary() {
  const box = $('#sp-lib');
  if (!box) return;
  if (!SA.connected) { box.innerHTML = spConnectHtml(); return; }
  box.innerHTML = '<div class="spinner"></div>';
  try {
    const c = await loadSpLibrary();
    if (!$('#sp-lib')) return;
    box.innerHTML = `<div class="row-flex" style="margin-bottom:10px"><span class="muted small">Your Spotify · ${esc(SA.me?.name || '')}${SA.premium ? '' : ' · Free account'}</span><span class="spacer"></span><button class="link-btn" data-act="settings">Settings</button></div>
      <div class="grid">
        <a class="card" href="#/sp/liked"><span class="art" style="background:linear-gradient(135deg,#4f3fd8,#9fd4e8);color:#fff">${icon('heart')}</span><span class="t1">Liked Songs</span><span class="t2">Spotify</span></a>
        ${c.playlists.map((p) => spCard(`#/sp/playlist/${encodeURIComponent(p.id)}`, spImg(p.images), p.name, `Playlist · ${p.owner?.display_name || ''}`)).join('')}
        ${c.albums.map((a) => spCard(`#/sp/album/${encodeURIComponent(a.id)}`, spImg(a.images), a.name, (a.artists || []).map((x) => x.name).join(', '))).join('')}
      </div>`;
  } catch (e) { box.innerHTML = `<div class="panel"><b>Couldn’t load your Spotify library</b><p class="small">${esc(e.message)}</p><div class="row-flex"><button class="btn primary" data-act="add-link">${icon('add')}Add a Spotify link</button><button class="btn" data-act="sp-retry">Try again</button><button class="btn" data-act="settings">Spotify settings</button></div></div>`; }
}

async function viewSpotify(arg) {
  const [kind, id] = arg.split('/');
  if (!SA.connected) { view.innerHTML = `${backLink()}${spConnectHtml()}`; return; }
  view.innerHTML = `${backLink()}<div class="spinner"></div>`;
  let data;
  try {
    if (kind === 'liked') {
      const items = await spAllPages('/me/tracks?limit=50', (j) => j, 500);
      data = { kind: 'Spotify playlist', title: 'Liked Songs', img: '', tracks: items.map((x) => spTrack(x.track)).filter(Boolean), link: 'https://open.spotify.com/collection/tracks' };
    } else if (kind === 'playlist') {
      const [p, tracks] = await Promise.all([SA.api(`/playlists/${encodeURIComponent(id)}?fields=name,images,owner(display_name),external_urls`), spPlaylistTracks(encodeURIComponent(id))]);
      data = { kind: 'Spotify playlist', title: p.name, by: p.owner?.display_name, img: spImg(p.images), tracks, link: p.external_urls?.spotify };
    } else if (kind === 'album') {
      const a = await SA.api(`/albums/${encodeURIComponent(id)}`);
      data = { kind: 'Spotify album', title: a.name, by: (a.artists || []).map((x) => x.name).join(', '), year: (a.release_date || '').slice(0, 4), img: spImg(a.images), tracks: (a.tracks?.items || []).map((x) => spTrack(x, a)).filter(Boolean), link: a.external_urls?.spotify, numbers: true };
      data.tracks.forEach((t, k) => { t.trackNo = a.tracks.items[k]?.track_number; });
    } else { go('library'); return; }
  } catch (e) {
    view.innerHTML = `${backLink()}${emptyBox('queue', 'Couldn’t load this from Spotify', esc(e.status === 404 ? 'Spotify doesn’t let apps open some playlists (for example its own mixes). Your own playlists work.' : e.message))}`;
    return;
  }
  if (currentRoute().arg !== arg) return;
  collectionView({
    kind: data.kind, title: data.title, listKey: 'sp', tracks: data.tracks, numbers: data.numbers,
    art: data.img ? `<span class="art" style="background-image:url('${esc(data.img)}')"></span>` : `<span class="art" style="background:linear-gradient(135deg,#4f3fd8,#9fd4e8);color:#fff">${icon('heart')}</span>`,
    sub: esc([data.by, data.year, plural(data.tracks.length, 'song'), data.tracks.length ? fmtTotal(data.tracks) : ''].filter(Boolean).join(' · ')),
    extra: `<button class="btn" data-act="sp-addall">${icon('add')}Add to Encore library</button>${data.link ? `<a class="icon-btn" href="${esc(data.link)}" target="_blank" rel="noopener" aria-label="Open in Spotify">${icon('open')}</a>` : ''}
      <span class="spacer"></span>${SA.premium ? '<span class="badge spotify">Premium · no ads</span>' : '<span class="badge">Previews (Free account)</span>'}`,
  });
}
async function saveLinked(tracks) {
  let n = 0;
  for (const t of tracks) {
    if (lib.byId(t.id)) continue;
    const rec = { ...t, addedAt: Date.now() + n };
    await DB.put('tracks', rec); lib.add(rec); n++;
  }
  return n;
}

async function spSearch(q) {
  const s = state.search;
  if (!SA.connected) { s.sp = null; return; }
  s.sp = { loading: true };
  paintSp();
  try {
    let j;
    try { j = await SA.api(`/search?${new URLSearchParams({ q, type: 'track,album,playlist', limit: '10' })}`); } catch (e) {
      if (e.status !== 403 && e.status !== 400) throw e;
      j = await SA.api(`/search?${new URLSearchParams({ q, type: 'track', limit: '10' })}`);
    }
    if (s.q !== q) return;
    s.sp = {
      tracks: (j.tracks?.items || []).map((x) => spTrack(x)).filter(Boolean),
      albums: (j.albums?.items || []).filter(Boolean),
      playlists: (j.playlists?.items || []).filter(Boolean),
    };
  } catch (e) { s.sp = { error: e.message }; }
  paintSp();
}
function paintSp() {
  const box = $('#sp-results'), r = state.search.sp;
  if (!box) return;
  if (!r) { box.innerHTML = ''; return; }
  if (r.loading) { box.innerHTML = '<h2>Spotify</h2><div class="spinner"></div>'; return; }
  if (r.error) { box.innerHTML = `<h2>Spotify</h2><div class="panel"><p class="small" style="margin-top:0">${esc(r.error)}</p><div class="row-flex"><button class="btn" data-act="add-link">${icon('add')}Add a Spotify link</button><button class="btn" data-act="settings">Spotify settings</button></div></div>`; return; }
  box.innerHTML = `<h2>Spotify ${SA.premium ? '<span class="badge spotify">Premium · no ads</span>' : ''}</h2>
    ${trackList('sp-search', r.tracks.slice(0, 6)) || '<p class="muted small">No songs found</p>'}
    ${r.albums.length + r.playlists.length ? `<div class="scroller" style="margin-top:12px">
      ${r.albums.map((a) => spCard(`#/sp/album/${encodeURIComponent(a.id)}`, spImg(a.images), a.name, (a.artists || []).map((x) => x.name).join(', '))).join('')}
      ${r.playlists.map((p) => spCard(`#/sp/playlist/${encodeURIComponent(p.id)}`, spImg(p.images), p.name, 'Playlist')).join('')}</div>` : ''}`;
}

function openAddMenu() {
  const s = openSheet(`<h3>Add music</h3>
    ${menuItem('add-files', 'upload', 'Music files from this device <span class="muted small">· FLAC, WAV, ALAC, MP3</span>')}
    ${menuItem('add-link', 'add', 'Spotify or YouTube Music link')}
    <button class="menu-item" data-act="add-ia">${icon('search')}<span>Find free lossless music</span></button>`);
  s.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a) return;
    if (a === 'add-files') { closeSheet(); $('#file-input').click(); }
    if (a === 'add-link') openAddLink();
    if (a === 'add-ia') { closeSheet(); go('search'); }
  };
}

function openAddLink(prefill = '') {
  const s = openSheet(`<h3>Add from Spotify or YouTube Music</h3>
    <p class="muted small" style="margin-top:-6px">Paste a link to a song, album, playlist or video. In the Spotify or YouTube Music app, tap ⋯ → Share → Copy link.</p>
    <div class="row-flex" style="flex-wrap:nowrap">
      <input class="plain-field" id="link-url" inputmode="url" autocomplete="off" placeholder="open.spotify.com/… or music.youtube.com/…" value="${esc(prefill)}">
      ${navigator.clipboard?.readText ? '<button class="btn" id="link-paste" type="button">Paste</button>' : ''}
    </div>
    <div id="link-preview"></div>
    <p class="note">These play through Spotify’s and YouTube’s own players, streamed from them. They can’t be downloaded or played offline, and the player stays on screen while it plays.</p>`);
  const input = $('#link-url', s);
  let seq = 0, timer;
  const check = async () => {
    const raw = input.value.trim(), box = $('#link-preview', s), my = ++seq;
    if (!raw) { box.innerHTML = ''; return; }
    const p = parseLink(raw);
    if (!p) { box.innerHTML = '<p class="muted small">That isn’t a Spotify or YouTube link.</p>'; return; }
    if (p.error) { box.innerHTML = `<p class="muted small">${esc(p.error)}</p>`; return; }
    const existing = lib.byId(linkId(p));
    box.innerHTML = '<div class="spinner"></div>';
    const meta = existing ? { title: existing.title, artist: existing.artist, artUrl: existing.artUrl } : await lookupLink(p);
    if (my !== seq) return;
    const name = LINKED[p.origin];
    box.innerHTML = `<form id="link-form" class="list" style="gap:10px;margin-top:12px">
      <div class="row-flex">${meta.artUrl ? `<span class="art sm" style="background-image:url('${esc(meta.artUrl)}')"></span>` : `<span class="art sm ph">${icon('note')}</span>`}
        <span class="badge">${name}</span><span class="badge">${esc(p.kind)}</span>${existing ? '<span class="badge hq">In your library</span>' : ''}</div>
      <input class="plain-field" name="title" placeholder="Title" value="${esc(meta.title)}" required>
      <input class="plain-field" name="artist" placeholder="Artist (optional)" value="${esc(meta.artist)}">
      <div class="sheet-actions">${existing ? '' : '<button type="button" class="btn" data-x="add">Add to library</button>'}<button class="btn primary">${icon('play')}${existing ? 'Play' : 'Add and play'}</button></div>
    </form>`;
    const f = $('#link-form', s);
    const save = async (play) => {
      const fd = new FormData(f);
      const t = existing || await addLink(p, { ...meta, title: fd.get('title').trim(), artist: fd.get('artist').trim() }, raw);
      closeSheet(); render();
      if (play) P.playList([t], 0, t.album); else toast('Added to your library');
    };
    f.onsubmit = (e) => { e.preventDefault(); save(true); };
    $('[data-x=add]', f)?.addEventListener('click', () => save(false));
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 300); });
  $('#link-paste', s)?.addEventListener('click', async () => {
    try { input.value = await navigator.clipboard.readText(); check(); } catch { toast('Press and hold in the box, then tap Paste'); }
  });
  if (prefill) check(); else setTimeout(() => input.focus(), 50);
}

// iPhones only let a page start sound from a tap. Playing silence on the first tap unlocks the player for good.
let unlocked = false;
document.addEventListener('pointerdown', () => {
  if (unlocked) return;
  unlocked = true;
  if (!P.audio.src) { P.audio.src = SILENCE; P.audio.play().then(() => P.audio.pause()).catch(() => {}); }
}, { capture: true });

const ifAud = (f) => () => { if (P.eng === AUD) f(); };
P.audio.addEventListener('ended', ifAud(() => P.next(true)));
P.audio.addEventListener('play', ifAud(updatePlayState));
P.audio.addEventListener('pause', ifAud(updatePlayState));
P.audio.addEventListener('timeupdate', ifAud(updateProgress));
P.audio.addEventListener('durationchange', ifAud(updateProgress));
P.audio.addEventListener('error', () => {
  const t = P.cur;
  if (!t || P.eng !== AUD || P.audio.src === SILENCE) return;
  const fmt = t.format || 'this';
  toast(fmt === 'ALAC' ? 'This browser can’t play ALAC files. Safari on iPhone, iPad and Mac can.' : `Couldn't play this ${fmt} file`, 5000);
});

let lastSave = 0;
function saveState() {
  try {
    const q = P.queue.map((t) => (lib.byId(t.id) ? { id: t.id } : { ...t, art: undefined }));
    localStorage.setItem('encore:state', JSON.stringify({ q, i: P.i, time: P.loaded ? P.eng.time() : 0, shuffle: P.shuffle, repeat: P.repeat, ctx: P.ctx }));
  } catch { /* storage full or unavailable */ }
}
function restoreState() {
  try {
    const s = JSON.parse(localStorage.getItem('encore:state') || 'null');
    if (!s) return;
    P.shuffle = !!s.shuffle; P.repeat = s.repeat || 'off'; P.ctx = s.ctx || '';
    P.queue = (s.q || []).map((t) => lib.byId(t.id) || (t.url ? t : null)).filter(Boolean);
    P.i = Math.min(s.i ?? 0, P.queue.length - 1);
    if (P.cur && !isLinked(P.cur)) P.load(false, s.time || 0);
    else if (P.cur) onTrackChange(); // Spotify / YouTube players load when you press play
  } catch { /* ignore */ }
}

// ---------- Player UI ----------
function onTrackChange() {
  const t = P.cur;
  $('#mini').hidden = !t;
  if (!t) return;
  $('#mini-art').outerHTML = artBox(t, 'sm').replace('<span class="art', '<span id="mini-art" class="art');
  $('#mini-title').textContent = t.title;
  $('#mini-sub').textContent = t.artist;
  $('#mini-next').innerHTML = icon('next');
  if (!$('#np').hidden) renderNP();
  for (const el of $$('.track[data-id]')) el.classList.toggle('playing', el.dataset.id === t.id);
  updatePlayState();
  setMediaSession(t);
  saveState();
  document.title = `${t.title} · ${t.artist}`;
}
function updatePlayState() {
  const playing = P.loaded && !P.eng.paused();
  $('#mini-play').innerHTML = icon(playing ? 'pause' : 'play');
  const b = $('#np-play');
  if (b) b.innerHTML = icon(playing ? 'pause' : 'play');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}
let seeking = false;
function updateProgress() {
  const e = P.eng, d = (P.loaded && e.dur()) || P.cur?.duration || 0, c = P.loaded ? e.time() : 0;
  $('#mini-bar').style.width = d ? `${(c / d) * 100}%` : '0';
  const r = $('#np-seek');
  if (r && !seeking) { r.max = d || 1; r.value = c; r.style.setProperty('--p', d ? `${(c / d) * 100}%` : '0%'); }
  const tc = $('#np-cur'), td = $('#np-dur');
  if (tc && !seeking) tc.textContent = fmtTime(c);
  if (td) td.textContent = `-${fmtTime(Math.max(0, d - c))}`;
  if (Date.now() - lastSave > 5000) { lastSave = Date.now(); saveState(); }
  if (e === AUD && 'mediaSession' in navigator && d && navigator.mediaSession.setPositionState) {
    try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(c, d), playbackRate: P.audio.playbackRate }); } catch { /* ignore */ }
  }
  if (P.sleepAt && Date.now() >= P.sleepAt) { P.sleepAt = 0; e.pause(); updateSleep(); toast('Sleep timer: paused'); }
}

function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  const u = artUrl(t);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title, artist: t.artist, album: t.album || '',
    artwork: u ? [{ src: u, sizes: '512x512' }] : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
  });
  const ms = navigator.mediaSession;
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch { /* unsupported */ } };
  set('play', () => P.eng.play());
  set('pause', () => P.eng.pause());
  set('previoustrack', () => P.prev());
  set('nexttrack', () => P.next());
  set('seekto', (e) => P.eng.setTime(e.seekTime));
  set('seekbackward', (e) => P.eng.setTime(Math.max(0, P.eng.time() - (e.seekOffset || 10))));
  set('seekforward', (e) => P.eng.setTime(P.eng.time() + (e.seekOffset || 10)));
}

function openNP() { $('#np').hidden = false; renderNP(); history.pushState({ np: true }, ''); }
function closeNP() { if (!$('#np').hidden) { $('#np').hidden = true; Embed.place(); if (history.state?.np) history.back(); } }
function renderNP() {
  const t = P.cur;
  if (!t) return closeNP();
  const liked = lib.byId(t.id)?.liked;
  const h = hue(t.album || t.title);
  $('#np').style.setProperty('--np-bg', `linear-gradient(180deg, hsl(${h} 45% 28%) 0%, var(--bg) 75%)`);
  const sizeInfo = t.size ? `<span class="badge">${fmtSize(t.size)}</span>` : '';
  const linked = isLinked(t) && P.eng !== SPW; // Spotify Premium plays without an on-screen player
  const src = P.eng === SPW ? `<span class="badge spotify">Premium · no ads</span>${SPW.target ? `<span class="badge">On ${esc(SPW.target.name)}</span>` : ''}` : linked ? '' : lib.byId(t.id) ? '<span class="badge">On this device</span>' : '<span class="badge">Streaming</span>';
  $('#np').innerHTML = `<div class="np-inner">
    <div class="np-top">
      <button class="icon-btn" data-act="close-np" aria-label="Close">${icon('chevronDown')}</button>
      <span class="ctx">${esc(P.ctx || 'Now playing')}</span>
      <button class="icon-btn" data-act="menu-cur" aria-label="More">${icon('more')}</button>
    </div>
    ${linked ? `<div class="np-embed-slot ${t.origin === 'youtube' ? 'yt' : 'sp'}"></div>` : artBox(t, 'np-art', 'note')}
    <div class="np-meta">
      <div class="txt"><h2>${esc(t.title)}</h2><span class="artist">${esc(t.artist)}</span></div>
      ${lib.byId(t.id) ? `<button class="icon-btn ${liked ? 'on' : ''}" data-act="like-cur" aria-label="Like">${icon(liked ? 'heart' : 'heartOutline')}</button>` : isLinked(t) ? `<button class="icon-btn" data-act="np-addlib" aria-label="Add to library">${icon('add')}</button>` : dlButton(t)}
    </div>
    <div class="np-quality">${badges(t, true)}${sizeInfo}${src}</div>
    <div class="seek">
      <input type="range" id="np-seek" min="0" step="0.1" value="0" aria-label="Seek">
      <div class="times"><span id="np-cur">0:00</span><span id="np-dur">0:00</span></div>
    </div>
    <div class="controls">
      <button class="icon-btn sm ${P.shuffle ? 'on' : ''}" data-act="shuffle" aria-label="Shuffle">${icon('shuffle')}</button>
      <button class="icon-btn" data-act="prev" aria-label="Previous">${icon('prev')}</button>
      <button class="play-big" id="np-play" data-act="toggle" aria-label="Play or pause"></button>
      <button class="icon-btn" data-act="next" aria-label="Next">${icon('next')}</button>
      <button class="icon-btn sm ${P.repeat !== 'off' ? 'on' : ''}" data-act="repeat" aria-label="Repeat">${icon(P.repeat === 'one' ? 'repeatOne' : 'repeat')}</button>
    </div>
    <div class="np-bottom">
      <button class="icon-btn ${P.sleepAt || P.sleepEnd ? 'on' : ''}" id="np-sleep" data-act="sleep" aria-label="Sleep timer">${icon('timer')}</button>
      <label class="vol"${linked ? ' style="visibility:hidden"' : ''}>${icon('volume')}<input type="range" id="np-vol" min="0" max="1" step="0.01" value="${P.audio.volume}" aria-label="Volume"></label>
      <button class="icon-btn" data-act="queue" aria-label="Queue">${icon('queue')}</button>
    </div>
  </div>`;
  const seek = $('#np-seek');
  seek.addEventListener('input', () => {
    seeking = true;
    $('#np-cur').textContent = fmtTime(+seek.value);
    seek.style.setProperty('--p', `${(seek.value / seek.max) * 100}%`);
  });
  seek.addEventListener('change', () => { P.eng.setTime(+seek.value); seeking = false; });
  const vol = $('#np-vol');
  vol.style.setProperty('--p', `${P.audio.volume * 100}%`);
  vol.addEventListener('input', () => { P.audio.volume = +vol.value; vol.style.setProperty('--p', `${vol.value * 100}%`); });
  updatePlayState();
  updateProgress();
  Embed.place();
}
function updateSleep() { const b = $('#np-sleep'); if (b) b.classList.toggle('on', !!(P.sleepAt || P.sleepEnd)); }

// ---------- Sheets (menus and dialogs) ----------
function openSheet(html) {
  const w = $('#sheet');
  w.innerHTML = `<div class="sheet" role="dialog"><div class="grab"></div>${html}</div>`;
  w.hidden = false;
  w.onclick = (e) => { if (e.target === w) closeSheet(); };
  return $('.sheet', w);
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; }
const menuItem = (act, ic, label, extra = '') => `<button class="menu-item ${extra}" data-act="${act}">${icon(ic)}<span>${label}</span></button>`;

function trackById(id) {
  if (lib.byId(id)) return lib.byId(id);
  if (downloads.has(id)) return downloads.get(id).track;
  for (const l of Object.values(lists)) { const t = l.find((x) => x.id === id); if (t) return t; }
  return P.queue.find((x) => x.id === id);
}

function openTrackMenu(t, opts = {}) {
  const local = lib.byId(t.id);
  const s = openSheet(`
    <div class="sheet-head">${artBox(t, 'sm')}<div><span class="t1">${esc(t.title)}</span><span class="t2">${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ''}</span></div></div>
    ${menuItem('m-next', 'playNext', 'Play next')}
    ${menuItem('m-queue', 'queue', 'Add to queue')}
    ${local ? `
      ${menuItem('m-like', local.liked ? 'heart' : 'heartOutline', local.liked ? 'Remove from Liked Songs' : 'Add to Liked Songs')}
      ${menuItem('m-pl', 'playlistAdd', 'Add to playlist')}
      ${opts.playlist ? menuItem('m-plrm', 'remove', 'Remove from this playlist') : ''}
      ${menuItem('m-album', 'album', 'Go to album')}
      ${menuItem('m-artist', 'person', 'Go to artist')}
      ${isLinked(local) ? menuItem('m-ext', 'open', `Open in ${LINKED[local.origin]}`) : menuItem('m-save', 'share', `Save file to device (${esc(local.format)}${local.size ? `, ${fmtSize(local.size)}` : ''})`)}
      ${menuItem('m-edit', 'edit', 'Edit details')}
      ${local.iaPage ? menuItem('m-ia', 'open', 'View on Internet Archive') : ''}
      ${menuItem('m-del', 'trash', 'Delete from library', 'danger')}
    ` : `
      ${isLinked(t) ? `${menuItem('m-addlib', 'add', 'Add to Encore library')}${menuItem('m-ext', 'open', `Open in ${LINKED[t.origin]}`)}` : downloads.has(t.id) && downloads.get(t.id).state !== 'failed' ? '' : menuItem('m-dl', 'download', `Download (${esc(t.format)}${t.size ? `, ${fmtSize(t.size)}` : ''})`)}
      ${t.iaItem ? menuItem('m-iaalbum', 'album', 'Go to album') : ''}
      ${t.url ? menuItem('m-open', 'open', 'Open file in browser') : ''}
    `}`);
  s.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    closeSheet();
    if (act === 'm-next') P.playNext(local || t);
    else if (act === 'm-queue') P.addToQueue(local || t);
    else if (act === 'm-like') toggleLike(local);
    else if (act === 'm-pl') openAddToPlaylist([local]);
    else if (act === 'm-plrm') { const pl = lib.playlists.find((p) => p.id === opts.playlist); pl.ids.splice(opts.index, 1); await DB.put('playlists', pl); render(); }
    else if (act === 'm-album') go(`album/${albumKey(local)}`);
    else if (act === 'm-artist') go(`artist/${encodeURIComponent(local.albumArtist || local.artist)}`);
    else if (act === 'm-save') saveToDevice(local);
    else if (act === 'm-edit') openEdit(local);
    else if (act === 'm-addlib') { await saveLinked([t]); toast('Added to your library'); }
    else if (act === 'm-ext') { const x = local || t; window.open(x.link || (x.ytVideo ? `https://music.youtube.com/watch?v=${x.ytVideo}` : x.ytList ? `https://music.youtube.com/playlist?list=${x.ytList}` : `https://open.spotify.com/${x.kind}/${x.uri.split(':')[2]}`), '_blank', 'noopener'); }
    else if (act === 'm-ia' || act === 'm-open') window.open(act === 'm-ia' ? local.iaPage : t.url, '_blank', 'noopener');
    else if (act === 'm-del') deleteTracks([local]);
    else if (act === 'm-dl') downloadTracks([t]);
    else if (act === 'm-iaalbum') go(`ia/${encodeURIComponent(t.iaItem)}`);
  };
}

async function toggleLike(t) {
  t.liked = !t.liked;
  await DB.put('tracks', t);
  toast(t.liked ? 'Added to Liked Songs' : 'Removed from Liked Songs');
  if (!$('#np').hidden) renderNP();
  if (['liked', 'home'].includes(currentRoute().name)) render();
}

async function saveToDevice(t) {
  const blob = await DB.get('audio', t.id);
  if (!blob) return toast('Audio file not found');
  const ext = (t.fileName?.match(/\.\w+$/) || [`.${t.format.toLowerCase()}`])[0];
  const name = `${t.artist} - ${t.title}${ext}`.replace(/[\\/:*?"<>|]/g, '_');
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  // On phones, the share sheet is the way to put a file in Files / Downloads.
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function deleteTracks(tracks) {
  const what = tracks.length === 1 ? `“${tracks[0].title}”` : plural(tracks.length, 'song');
  if (!confirm(`Delete ${what} from this device?`)) return;
  for (const t of tracks) {
    if (P.cur?.id === t.id && isLinked(t)) { P.eng.pause(); }
    await DB.del('audio', t.id); await DB.del('tracks', t.id);
    lib.remove(t.id);
    if (artCache.has(t.id)) { URL.revokeObjectURL(artCache.get(t.id)); artCache.delete(t.id); }
  }
  for (const pl of lib.playlists) {
    const before = pl.ids.length;
    pl.ids = pl.ids.filter((id) => lib.byId(id));
    if (pl.ids.length !== before) await DB.put('playlists', pl);
  }
  toast(`Deleted ${what}`);
  render();
}

function openEdit(t) {
  const s = openSheet(`<h3>Edit details</h3>
    <form id="edit-form" class="list" style="gap:10px">
      <input class="plain-field" name="title" placeholder="Title" value="${esc(t.title)}">
      <input class="plain-field" name="artist" placeholder="Artist" value="${esc(t.artist)}">
      <input class="plain-field" name="album" placeholder="Album" value="${esc(t.album)}">
      <input class="plain-field" name="trackNo" placeholder="Track number" inputmode="numeric" value="${esc(t.trackNo ?? '')}">
      <div class="sheet-actions"><button type="button" class="btn" data-act="cancel">Cancel</button><button class="btn primary">Save</button></div>
    </form>`);
  $('[data-act=cancel]', s).onclick = closeSheet;
  $('#edit-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    t.title = f.get('title').trim() || t.title;
    t.artist = f.get('artist').trim() || 'Unknown artist';
    t.album = f.get('album').trim() || 'Unknown album';
    t.trackNo = parseInt(f.get('trackNo'), 10) || undefined;
    await DB.put('tracks', t);
    closeSheet(); toast('Saved'); render();
    if (P.cur?.id === t.id) onTrackChange();
  };
}

function openAddToPlaylist(tracks) {
  const s = openSheet(`<h3>Add to playlist</h3>
    ${menuItem('pl-new', 'add', 'New playlist')}
    ${lib.playlists.map((p) => `<button class="menu-item" data-pl="${esc(p.id)}">${icon('queue')}<span>${esc(p.name)} <span class="muted small">· ${plural(p.ids.length, 'song')}</span></span></button>`).join('')}`);
  s.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    let pl;
    if (b.dataset.act === 'pl-new') { pl = await createPlaylist(); if (!pl) return; }
    else pl = lib.playlists.find((p) => p.id === b.dataset.pl);
    closeSheet();
    pl.ids.push(...tracks.map((t) => t.id).filter((id) => !pl.ids.includes(id)));
    await DB.put('playlists', pl);
    toast(`Added to ${pl.name}`);
  };
}
async function createPlaylist() {
  const name = prompt('Playlist name', `My playlist ${lib.playlists.length + 1}`)?.trim();
  if (!name) return null;
  const pl = { id: uid(), name, ids: [], createdAt: Date.now() };
  await DB.put('playlists', pl);
  lib.playlists.push(pl);
  return pl;
}

function openQueue() {
  const upcoming = P.queue.map((t, k) => ({ t, k })).filter(({ k }) => k > P.i);
  const s = openSheet(`<h3>Queue</h3>
    <div class="muted small" style="margin-bottom:6px">Now playing</div>
    <div class="list">${P.cur ? queueRow(P.cur, P.i, true) : ''}</div>
    <div class="muted small" style="margin:14px 0 6px">Next up${P.shuffle ? ' (shuffled)' : ''}</div>
    <div class="list">${upcoming.length ? upcoming.map(({ t, k }) => queueRow(t, k)).join('') : '<div class="muted small">Nothing else queued</div>'}</div>`);
  s.onclick = (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { P.removeAt(+rm.dataset.rm); openQueue(); return; }
    const row = e.target.closest('[data-q]');
    if (row) { P.jump(+row.dataset.q); closeSheet(); }
  };
}
const queueRow = (t, k, now) => `<div class="track${now ? ' playing' : ''}">
  <button class="main" data-q="${k}">${artBox(t, 'sm')}<span class="txt"><span class="t1">${esc(t.title)}</span><span class="t2"><span class="ell">${esc(t.artist)}</span></span></span></button>
  ${now ? '' : `<button class="icon-btn" data-rm="${k}" aria-label="Remove">${icon('close')}</button>`}</div>`;

function openSleep() {
  const left = P.sleepAt ? Math.ceil((P.sleepAt - Date.now()) / 60000) : 0;
  const s = openSheet(`<h3>Sleep timer</h3>
    ${left ? `<p class="muted">Pausing in ${plural(left, 'minute')}</p>` : P.sleepEnd ? '<p class="muted">Pausing at the end of this song</p>' : ''}
    ${[15, 30, 45, 60, 90].map((m) => `<button class="menu-item" data-min="${m}">${icon('timer')}<span>${m} minutes</span></button>`).join('')}
    <button class="menu-item" data-min="end">${icon('note')}<span>End of this song</span></button>
    ${left || P.sleepEnd ? `<button class="menu-item danger" data-min="off">${icon('close')}<span>Turn off timer</span></button>` : ''}`);
  s.onclick = (e) => {
    const b = e.target.closest('[data-min]');
    if (!b) return;
    const v = b.dataset.min;
    P.sleepAt = 0; P.sleepEnd = false;
    if (v === 'end') P.sleepEnd = true;
    else if (v !== 'off') P.sleepAt = Date.now() + v * 60000;
    closeSheet(); updateSleep();
    toast(v === 'off' ? 'Sleep timer off' : v === 'end' ? 'Pausing after this song' : `Pausing in ${v} minutes`);
  };
}

// ---------- Library helpers ----------
const albumKey = (t) => encodeURIComponent(`${t.album}\u241f${t.albumArtist || t.artist}`);
const sortAlbumTracks = (a, b) => (a.disc || 1) - (b.disc || 1) || (a.trackNo ?? 1e9) - (b.trackNo ?? 1e9) || a.title.localeCompare(b.title);
function albums(tracks = lib.tracks) {
  const m = new Map();
  for (const t of tracks) {
    const k = albumKey(t);
    if (!m.has(k)) m.set(k, { key: k, title: t.album, artist: t.albumArtist || t.artist, tracks: [], addedAt: 0 });
    const a = m.get(k);
    a.tracks.push(t);
    a.addedAt = Math.max(a.addedAt, t.addedAt);
  }
  for (const a of m.values()) a.tracks.sort(sortAlbumTracks);
  return [...m.values()];
}
const albumCard = (a) => `<a class="card" href="#/album/${a.key}">${artBox(a.tracks.find((t) => t.art || t.artUrl) || a.tracks[0], '', 'album')}<span class="t1">${esc(a.title)}</span><span class="t2">${esc(a.artist)}</span></a>`;

// Track lists: each rendered list is kept so a tap can play it from that song.
let lists = {};
function trackList(key, tracks, opts = {}) {
  lists[key] = tracks;
  if (!tracks.length) return '';
  return `<div class="list" data-list="${key}">${tracks.map((t, k) => trackRow(t, k, opts)).join('')}</div>`;
}
function trackRow(t, k, opts) {
  const lead = opts.numbers ? `<span class="num">${t.trackNo ?? k + 1}</span>` : artBox(t, 'sm');
  const right = t.origin === 'archive' && !opts.noDl ? dlButton(t) : (t.liked ? `<span class="icon-btn on" style="width:24px">${icon('heart').replace('<svg', '<svg style="width:16px"')}</span>` : '');
  return `<div class="track${P.cur?.id === t.id ? ' playing' : ''}" data-id="${esc(t.id)}">
    <button class="main" data-idx="${k}">${lead}<span class="txt"><span class="t1">${esc(t.title)}</span>
      <span class="t2">${badges(t)}<span class="ell">${esc(opts.numbers ? fmtTime(t.duration) : t.artist)}</span></span></span></button>
    ${right}
    <button class="icon-btn" data-act="menu" data-idx="${k}" aria-label="More">${icon('more')}</button></div>`;
}

// ---------- Views ----------
const view = $('#view');
function currentRoute() {
  const [name = 'home', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: name || 'home', arg: decodeURIComponent(rest.join('/')) };
}
function go(path) { location.hash = `#/${path}`; }

const state = { libTab: 'songs', libSort: 'recent', libFilter: '', search: { q: '', lossless: true, results: null, page: 1, total: 0, loading: false } };

function render() {
  lists = {};
  const { name, arg } = currentRoute();
  for (const a of $$('#tabs a')) a.classList.toggle('on', a.dataset.tab === ({ album: 'library', artist: 'library', playlist: 'library', liked: 'library', sp: 'library', ia: 'search' }[name] || name));
  const fn = { home: viewHome, search: viewSearch, library: viewLibrary, album: viewAlbum, artist: viewArtist, playlist: viewPlaylist, liked: viewLiked, ia: viewIA, sp: viewSpotify }[name] || viewHome;
  fn(arg);
}

const backLink = (label = 'Back') => `<button class="back" data-act="back">${icon('back')}${label}</button>`;
const emptyBox = (ic, title, text, btn = '') => `<div class="empty">${icon(ic)}<h3>${title}</h3><div>${text}</div>${btn}</div>`;

async function viewHome() {
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const recent = albums().sort((a, b) => b.addedAt - a.addedAt).slice(0, 12);
  const liked = lib.tracks.filter((t) => t.liked);
  const hq = lib.tracks.filter((t) => LOSSLESS.has(t.format)).length;
  view.innerHTML = `<div class="topbar"><h1>${greet}</h1><button class="icon-btn" data-act="settings" aria-label="Settings">${icon('settings')}</button></div>
    ${!lib.tracks.length ? `<div class="welcome"><h3>Your music, at full quality</h3>
      <p>Add your own FLAC, WAV, ALAC or MP3 files, or find free lossless music to download. They stay on this device and play offline. You can also add Spotify and YouTube Music links to play them here.</p>
      <div class="row-flex"><button class="btn" data-act="import">${icon('upload')}Add your music</button><a class="btn" href="#/search">${icon('search')}Find free music</a><button class="btn" data-act="add-link">${icon('add')}Spotify / YouTube link</button></div></div>` : `
    <div class="shortcuts">
      <a class="shortcut" href="#/liked"><span class="art" style="background:var(--grad);color:var(--on-accent)">${icon('heart')}</span><span>Liked Songs</span></a>
      ${recent.slice(0, 5).map((a) => `<a class="shortcut" href="#/album/${a.key}">${artBox(a.tracks.find((t) => t.art || t.artUrl) || a.tracks[0], '', 'album')}<span>${esc(a.title)}</span></a>`).join('')}
    </div>`}
    <div id="dl-summary" style="margin-top:16px">${dlSummary()}</div>
    ${recent.length ? `<h2>Recently added <a href="#/library">See all</a></h2><div class="scroller">${recent.map(albumCard).join('')}</div>` : ''}
    ${lib.playlists.length ? `<h2>Your playlists</h2><div class="scroller">${lib.playlists.map(playlistCard).join('')}</div>` : ''}
    ${liked.length ? `<h2>Liked songs <a href="#/liked">See all</a></h2>${trackList('liked', liked.slice(0, 5))}` : ''}
    <h2>Discover free lossless music <button class="link-btn" data-act="add-link">+ Spotify / YouTube link</button></h2>
    <div class="chips">${[['Live concerts', 'collection:etree'], ['Jazz', 'jazz'], ['Classical', 'classical'], ['Blues', 'blues'], ['Electronic', 'electronic'], ['Folk', 'folk'], ['Ambient', 'ambient'], ['Piano', 'piano']]
      .map(([l, q]) => `<button class="chip" data-act="discover" data-q="${esc(q)}">${l}</button>`).join('')}</div>
    ${lib.tracks.length ? `<h2>Storage</h2><div class="panel" id="storage"><div class="muted small">${plural(lib.tracks.length, 'song')} · ${hq} lossless · ${fmtSize(lib.tracks.reduce((a, t) => a + (t.size || 0), 0))}</div></div>` : ''}`;
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const box = $('#storage');
  if (est && box && est.quota) {
    box.innerHTML += `<div class="meter"><div style="width:${Math.min(100, (est.usage / est.quota) * 100)}%"></div></div>
      <div class="muted small">${fmtSize(est.usage)} used of about ${fmtSize(est.quota)} this app may use</div>`;
  }
}

const playlistCard = (p) => {
  const t = p.ids.map((id) => lib.byId(id)).find((x) => x && (x.art || x.artUrl));
  return `<a class="card" href="#/playlist/${esc(p.id)}">${t ? artBox(t) : `<span class="art ph">${icon('queue')}</span>`}<span class="t1">${esc(p.name)}</span><span class="t2">${plural(p.ids.length, 'song')}</span></a>`;
};

function viewSearch() {
  const s = state.search;
  const q = s.q.trim().toLowerCase();
  const localHits = q ? lib.tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q)).slice(0, 8) : [];
  view.innerHTML = `<h1>Search</h1>
    <form id="search-form" class="search-wrap">${icon('search')}<input class="field" id="search-q" type="search" enterkeyhint="search" placeholder="Artists, albums, genres…" value="${esc(s.q)}" autocomplete="off"></form>
    <div class="row-flex"><label class="toggle"><input type="checkbox" id="lossless" ${s.lossless ? 'checked' : ''}> Lossless only (FLAC / WAV)</label></div>
    ${localHits.length ? `<h2>In your library</h2>${trackList('local-hits', localHits)}` : ''}
    <div id="sp-results"></div>
    <div id="ia-results">${iaResultsHtml()}</div>`;
  paintSp();
  const input = $('#search-q');
  if (!s.q) input.focus();
  $('#search-form').onsubmit = (e) => { e.preventDefault(); input.blur(); runSearch(input.value); };
  $('#lossless').onchange = (e) => { s.lossless = e.target.checked; if (s.q) runSearch(s.q); };
}
function iaResultsHtml() {
  const s = state.search;
  if (s.link) {
    const p = parseLink(s.link);
    return `<div class="panel" style="margin-top:14px"><b>${p.error ? 'Link not recognised' : `That’s a ${LINKED[p.origin]} link`}</b>
      <p class="muted small">${p.error ? esc(p.error) : 'Add it to your library to play it here through the official player.'}</p>
      ${p.error ? '' : `<button class="btn primary" data-act="add-link" data-q="${esc(s.link)}">${icon('add')}Add this link</button>`}</div>`;
  }
  if (s.loading && !s.results) return '<div class="spinner"></div>';
  if (s.error) return `<div class="empty"><h3>Couldn't search</h3><div>${esc(s.error)}</div></div>`;
  if (!s.results) return `<p class="note">Search the Internet Archive's free music: live concerts shared with the bands' permission, public-domain recordings and Creative Commons albums. Encore downloads the best quality available (FLAC 24-bit when there is one). </p>
    <div class="panel"><b>Spotify or YouTube Music</b><p class="muted small">Paste a song, album or playlist link in the box above (or tap below) to play it here through their official player. Their music is copy-protected, so it streams and can’t be downloaded.</p>
    <button class="btn" data-act="add-link">${icon('add')}Add a Spotify or YouTube link</button></div>`;
  if (!s.results.length) return emptyBox('search', 'No results', s.lossless ? 'Try turning off “Lossless only”, or another search.' : 'Try another search.');
  return `<h2>Free music from the Internet Archive <span class="muted small">${s.total.toLocaleString()} results</span></h2>
    <div class="grid">${s.results.map((r) => `<a class="card" href="#/ia/${encodeURIComponent(r.id)}"><span class="art" style="background-image:url('${esc(r.art)}')"></span><span class="t1">${esc(r.title)}</span><span class="t2">${esc([r.creator, r.year].filter(Boolean).join(' · '))}</span></a>`).join('')}</div>
    ${s.results.length < s.total ? `<div style="text-align:center;margin-top:18px"><button class="btn" data-act="more-results" ${s.loading ? 'disabled' : ''}>${s.loading ? 'Loading…' : 'Load more'}</button></div>` : ''}`;
}
async function runSearch(q, more = false) {
  const s = state.search;
  s.q = q; s.error = '';
  if (!q.trim()) { s.results = null; render(); return; }
  if (parseLink(q)) { s.results = null; s.link = q.trim(); render(); return; }
  s.link = '';
  if (!more) { s.results = null; s.page = 1; spSearch(q); } else s.page++;
  s.loading = true;
  if (currentRoute().name === 'search') more ? ($('#ia-results').innerHTML = iaResultsHtml()) : render();
  try {
    const r = await IA.search(q, { lossless: s.lossless, page: s.page });
    s.results = more ? [...(s.results || []), ...r.items] : r.items;
    s.total = r.total;
  } catch (e) {
    s.error = navigator.onLine ? (e.message || 'Something went wrong') : 'You’re offline. Your own library still works.';
  }
  s.loading = false;
  if (currentRoute().name === 'search') $('#ia-results').innerHTML = iaResultsHtml();
}

async function viewIA(id) {
  view.innerHTML = `${backLink()}<div class="spinner"></div>`;
  let a;
  try { a = await IA.item(id); } catch (e) {
    view.innerHTML = `${backLink()}${emptyBox('album', 'Couldn’t load this album', esc(navigator.onLine ? e.message : 'You’re offline.'))}`;
    return;
  }
  if (currentRoute().arg !== id) return;
  const best = a.tracks[0];
  const notDownloaded = a.tracks.filter((t) => !lib.byId(t.id));
  const totalSize = notDownloaded.reduce((s, t) => s + (t.size || 0), 0);
  view.innerHTML = `${backLink()}
    <div class="hero"><span class="art" style="background-image:url('${esc(a.art)}')"></span>
      <div><div class="kind">Album · Internet Archive</div><h1>${esc(a.title)}</h1>
      <div class="muted">${esc([a.creator, a.year, plural(a.tracks.length, 'song'), a.tracks.length ? fmtTotal(a.tracks) : ''].filter(Boolean).join(' · '))}</div></div></div>
    ${a.tracks.length ? `<div class="hero-actions">
      <button class="play-big" data-act="play-list" data-list="ia" aria-label="Play">${icon('play')}</button>
      <button class="icon-btn" data-act="shuffle-list" data-list="ia" aria-label="Shuffle">${icon('shuffle')}</button>
      ${notDownloaded.length ? `<button class="btn primary" data-act="dl-all">${icon('download')}Download ${notDownloaded.length === a.tracks.length ? 'album' : `${notDownloaded.length} more`}${totalSize ? ` · ${fmtSize(totalSize)}` : ''}</button>` : `<span class="badge hq">${icon('done').replace('<svg', '<svg style="width:14px;height:14px"')} Downloaded</span>`}
      <span class="spacer"></span>${best ? badges(best, true) : ''}
    </div>
    ${trackList('ia', a.tracks, { numbers: true })}` : emptyBox('note', 'No playable audio', 'This item has no audio files Encore can use.')}
    <p class="note">Best available format chosen automatically${best ? ` (${esc(best.options.join(', '))} offered)` : ''}. <a href="${esc(a.page)}" target="_blank" rel="noopener">View on archive.org</a>${a.license ? ` · <a href="${esc(a.license)}" target="_blank" rel="noopener">License</a>` : ''}</p>`;
  view.dataset.ia = id;
}

function viewLibrary() {
  const tab = state.libTab;
  const f = state.libFilter.toLowerCase();
  const match = (s) => !f || s.toLowerCase().includes(f);
  let body = '';
  if (tab === 'spotify') {
    body = '<div id="sp-lib"></div>';
  } else if (!lib.tracks.length && tab !== 'playlists') {
    body = emptyBox('library', 'Your library is empty', 'Add music files from this device. FLAC, WAV, AIFF, ALAC and MP3 are kept exactly as they are, so nothing is lost.',
      `<button class="btn primary" data-act="import">${icon('upload')}Add music files</button>`);
  } else if (tab === 'songs') {
    let t = lib.tracks.filter((x) => match(`${x.title} ${x.artist} ${x.album}`));
    const sorts = { recent: (a, b) => b.addedAt - a.addedAt, title: (a, b) => a.title.localeCompare(b.title), artist: (a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || sortAlbumTracks(a, b) };
    t = t.sort(sorts[state.libSort]);
    body = `<div class="row-flex" style="margin-bottom:8px"><span class="muted small">${plural(t.length, 'song')} · ${fmtTotal(t)}</span><span class="spacer"></span>
      <select id="lib-sort" class="chip" aria-label="Sort">${[['recent', 'Recently added'], ['title', 'Title'], ['artist', 'Artist']].map(([v, l]) => `<option value="${v}" ${state.libSort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="icon-btn" data-act="shuffle-list" data-list="songs" aria-label="Shuffle all">${icon('shuffle')}</button></div>
      ${trackList('songs', t)}`;
  } else if (tab === 'albums') {
    const al = albums().filter((a) => match(`${a.title} ${a.artist}`)).sort((a, b) => a.title.localeCompare(b.title));
    body = `<div class="grid">${al.map(albumCard).join('')}</div>`;
  } else if (tab === 'artists') {
    const m = new Map();
    for (const t of lib.tracks) { const n = t.albumArtist || t.artist; if (!m.has(n)) m.set(n, []); m.get(n).push(t); }
    const ar = [...m.entries()].filter(([n]) => match(n)).sort((a, b) => a[0].localeCompare(b[0]));
    body = `<div class="list">${ar.map(([n, ts]) => `<a class="track" href="#/artist/${encodeURIComponent(n)}"><span class="main">${artBox(ts.find((t) => t.art || t.artUrl) || ts[0], 'sm', 'person').replace('class="art', 'style="border-radius:50%" class="art')}
      <span class="txt"><span class="t1">${esc(n)}</span><span class="t2">${plural(ts.length, 'song')}</span></span></span></a>`).join('')}</div>`;
  } else {
    body = `<div class="grid"><button class="card" data-act="new-playlist" style="text-align:left"><span class="art ph">${icon('add')}</span><span class="t1">New playlist</span></button>
      ${lib.tracks.some((t) => t.liked) ? `<a class="card" href="#/liked"><span class="art" style="background:var(--grad);color:var(--on-accent)">${icon('heart')}</span><span class="t1">Liked Songs</span><span class="t2">${plural(lib.tracks.filter((t) => t.liked).length, 'song')}</span></a>` : ''}
      ${lib.playlists.filter((p) => match(p.name)).map(playlistCard).join('')}</div>`;
  }
  view.innerHTML = `<div class="topbar"><h1>Library</h1><button class="btn primary" data-act="import">${icon('upload')}Add music</button></div>
    <div class="seg">${[['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists'], ['spotify', 'Spotify']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="lib-tab" data-tab="${k}">${l}</button>`).join('')}</div>
    ${lib.tracks.length ? `<div class="search-wrap">${icon('search')}<input class="field" id="lib-filter" placeholder="Filter" value="${esc(state.libFilter)}"></div>` : ''}
    ${body}
    <p class="note">Tip: on a computer you can also drag music files onto this window.</p>`;
  const lf = $('#lib-filter');
  if (lf) lf.oninput = () => { state.libFilter = lf.value; const pos = lf.selectionStart; viewLibrary(); const n = $('#lib-filter'); n.focus(); n.setSelectionRange(pos, pos); };
  if (tab === 'spotify') fillSpLibrary();
  const ls = $('#lib-sort');
  if (ls) ls.onchange = () => { state.libSort = ls.value; render(); };
}

function collectionView({ kind, title, sub, art, tracks, listKey, numbers, extra = '', playlist }) {
  view.innerHTML = `${backLink()}
    <div class="hero">${art}<div><div class="kind">${kind}</div><h1>${esc(title)}</h1><div class="muted">${sub}</div></div></div>
    <div class="hero-actions">
      ${tracks.length ? `<button class="play-big" data-act="play-list" data-list="${listKey}" aria-label="Play">${icon('play')}</button>
      <button class="icon-btn" data-act="shuffle-list" data-list="${listKey}" aria-label="Shuffle">${icon('shuffle')}</button>` : ''}
      ${extra}
    </div>
    ${tracks.length ? trackList(listKey, tracks, { numbers, playlist }) : emptyBox('queue', 'No songs yet', playlist ? 'Use ⋯ → “Add to playlist” on any song in your library.' : '')}`;
}

function viewAlbum(key) {
  const a = albums().find((x) => decodeURIComponent(x.key) === key);
  if (!a) { view.innerHTML = `${backLink()}${emptyBox('album', 'Album not found', '')}`; return; }
  const lossless = a.tracks.every((t) => LOSSLESS.has(t.format));
  collectionView({
    kind: 'Album', title: a.title, listKey: 'album', numbers: true, tracks: a.tracks,
    art: artBox(a.tracks.find((t) => t.art || t.artUrl) || a.tracks[0], '', 'album'),
    sub: `<a href="#/artist/${encodeURIComponent(a.artist)}">${esc(a.artist)}</a> · ${esc([a.tracks[0].year, plural(a.tracks.length, 'song'), fmtTotal(a.tracks)].filter(Boolean).join(' · '))}`,
    extra: `<button class="icon-btn" data-act="album-menu" aria-label="More">${icon('more')}</button><span class="spacer"></span>${lossless ? '<span class="badge hq">Lossless</span>' : ''}`,
  });
}

function viewArtist(name) {
  const tracks = lib.tracks.filter((t) => (t.albumArtist || t.artist) === name || t.artist === name);
  const al = albums(tracks);
  collectionView({
    kind: 'Artist', title: name, listKey: 'artist', tracks: [...tracks].sort((a, b) => a.album.localeCompare(b.album) || sortAlbumTracks(a, b)),
    art: artBox(tracks.find((t) => t.art || t.artUrl) || tracks[0], '', 'person').replace('class="art', 'style="border-radius:50%" class="art'),
    sub: `${plural(al.length, 'album')} · ${plural(tracks.length, 'song')}`,
  });
  if (al.length > 1) view.insertAdjacentHTML('beforeend', `<h2>Albums</h2><div class="grid">${al.map(albumCard).join('')}</div>`);
}

function viewLiked() {
  const t = lib.tracks.filter((x) => x.liked).sort((a, b) => b.addedAt - a.addedAt);
  collectionView({
    kind: 'Playlist', title: 'Liked Songs', listKey: 'liked', tracks: t, sub: plural(t.length, 'song'),
    art: `<span class="art" style="background:var(--grad);color:var(--on-accent)">${icon('heart')}</span>`,
  });
  if (!t.length) $('.empty div', view).textContent = 'Tap the heart in the player, or ⋯ → “Add to Liked Songs”.';
}

function viewPlaylist(id) {
  const pl = lib.playlists.find((p) => p.id === id);
  if (!pl) { view.innerHTML = `${backLink()}${emptyBox('queue', 'Playlist not found', '')}`; return; }
  const tracks = pl.ids.map((x) => lib.byId(x)).filter(Boolean);
  const first4 = tracks.find((t) => t.art || t.artUrl);
  collectionView({
    kind: 'Playlist', title: pl.name, listKey: 'playlist', tracks, playlist: pl.id,
    sub: `${plural(tracks.length, 'song')}${tracks.length ? ` · ${fmtTotal(tracks)}` : ''}`,
    art: first4 ? artBox(first4) : `<span class="art ph">${icon('queue')}</span>`,
    extra: `<button class="icon-btn" data-act="pl-menu" aria-label="More">${icon('more')}</button>`,
  });
}

// ---------- Event handling ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act], .track .main[data-idx]');
  if (!el || el.closest('#sheet')) return;
  const act = el.dataset.act;
  const listEl = el.closest('[data-list]');
  const listKey = el.dataset.list || listEl?.dataset.list;
  const list = lists[listKey] || [];
  const ctxName = () => ($('.hero h1', view)?.textContent) || ({ songs: 'Your library', 'local-hits': 'Search' }[listKey]) || '';

  if (!act && el.matches('.track .main')) { P.playList(list, +el.dataset.idx, ctxName()); return; }
  switch (act) {
    case 'toggle': P.toggle(); break;
    case 'next': P.next(); break;
    case 'prev': P.prev(); break;
    case 'open-np': openNP(); break;
    case 'close-np': closeNP(); break;
    case 'shuffle': P.setShuffle(!P.shuffle); el.classList.toggle('on', P.shuffle); toast(P.shuffle ? 'Shuffle on' : 'Shuffle off', 1200); break;
    case 'repeat': P.cycleRepeat(); renderNP(); toast({ off: 'Repeat off', all: 'Repeat all', one: 'Repeat this song' }[P.repeat], 1200); break;
    case 'like-cur': toggleLike(lib.byId(P.cur.id)); break;
    case 'menu-cur': openTrackMenu(P.cur); break;
    case 'queue': openQueue(); break;
    case 'sleep': openSleep(); break;
    case 'menu': {
      const k = +el.dataset.idx;
      openTrackMenu(list[k], { playlist: listKey === 'playlist' ? currentRoute().arg : null, index: k });
      break;
    }
    case 'play-list': P.shuffle && P.setShuffle(false); P.playList(list, 0, ctxName()); break;
    case 'shuffle-list': P.shuffle = true; P.playList(list, Math.floor(Math.random() * list.length), ctxName()); break;
    case 'dl': {
      const t = trackById(el.dataset.dl);
      if (t) { downloads.delete(t.id); downloadTracks([t]); }
      break;
    }
    case 'dl-all': downloadTracks(lists.ia || []); el.disabled = true; break;
    case 'import': openAddMenu(); break;
    case 'settings': openSettings(); break;
    case 'sp-retry': SA.libCache = null; fillSpLibrary(); break;
    case 'np-addlib': await saveLinked([P.cur]); toast('Added to your library'); renderNP(); break;
    case 'sp-addall': { const n = await saveLinked(lists.sp || []); toast(n ? `Added ${plural(n, 'song')} to your library` : 'Already in your library'); break; }
    case 'add-link': openAddLink(el.dataset.q || ''); break;
    case 'discover': state.search.q = el.dataset.q; go('search'); runSearch(el.dataset.q); break;
    case 'more-results': runSearch(state.search.q, true); break;
    case 'lib-tab': state.libTab = el.dataset.tab; render(); break;
    case 'new-playlist': { const pl = await createPlaylist(); if (pl) go(`playlist/${pl.id}`); break; }
    case 'back': history.length > 1 ? history.back() : go('home'); break;
    case 'album-menu': {
      const tracks = lists.album;
      const s = openSheet(`${menuItem('a-queue', 'queue', 'Add album to queue')}${menuItem('a-pl', 'playlistAdd', 'Add album to playlist')}${menuItem('a-del', 'trash', 'Delete album from library', 'danger')}`);
      s.onclick = (ev) => {
        const a = ev.target.closest('[data-act]')?.dataset.act;
        if (!a) return;
        closeSheet();
        if (a === 'a-queue') { tracks.forEach((t) => P.queue.push(t)); if (!P.cur) P.playList(tracks); else toast('Added to queue'); }
        if (a === 'a-pl') openAddToPlaylist(tracks);
        if (a === 'a-del') deleteTracks(tracks).then(() => { if (!lib.tracks.some((t) => tracks.includes(t))) go('library'); });
      };
      break;
    }
    case 'pl-menu': {
      const pl = lib.playlists.find((p) => p.id === currentRoute().arg);
      const s = openSheet(`${menuItem('p-ren', 'edit', 'Rename')}${menuItem('p-del', 'trash', 'Delete playlist', 'danger')}`);
      s.onclick = async (ev) => {
        const a = ev.target.closest('[data-act]')?.dataset.act;
        if (!a) return;
        closeSheet();
        if (a === 'p-ren') { const n = prompt('Playlist name', pl.name)?.trim(); if (n) { pl.name = n; await DB.put('playlists', pl); render(); } }
        if (a === 'p-del' && confirm(`Delete the playlist “${pl.name}”? The songs stay in your library.`)) {
          await DB.del('playlists', pl.id); lib.playlists = lib.playlists.filter((p) => p !== pl); go('library');
        }
      };
      break;
    }
    default: break;
  }
});

$('#file-input').addEventListener('change', (e) => { importFiles(e.target.files); e.target.value = ''; });

// Drag and drop files onto the window (computers).
let dragDepth = 0, hint;
addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  if (dragDepth++ === 0) { hint = document.createElement('div'); hint.className = 'dropzone-hint'; hint.textContent = 'Drop music files to add them'; document.body.append(hint); }
});
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; hint?.remove(); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; hint?.remove(); if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files); });

// Keyboard shortcuts (computers): space play/pause, arrows to seek / change track.
addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select') || !P.cur) return;
  if (e.code === 'Space') { e.preventDefault(); P.toggle(); }
  else if (e.code === 'ArrowRight' && e.shiftKey) P.next();
  else if (e.code === 'ArrowLeft' && e.shiftKey) P.prev();
  else if (e.code === 'ArrowRight') P.eng.setTime(P.eng.time() + 10);
  else if (e.code === 'ArrowLeft') P.eng.setTime(Math.max(0, P.eng.time() - 10));
  else if (e.key === 'Escape') { if (!$('#sheet').hidden) closeSheet(); else closeNP(); }
});

addEventListener('popstate', () => { if (!$('#np').hidden && !history.state?.np) { $('#np').hidden = true; Embed.place(); } });
addEventListener('hashchange', () => { closeSheet(); $('#np').hidden = true; Embed.place(); render(); scrollTo(0, 0); });
addEventListener('resize', () => Embed.place());
$('#np').addEventListener('scroll', () => Embed.place(), { passive: true });
$('#np').addEventListener('animationend', () => Embed.place());
Embed.host = $('#embed');

// ---------- Start ----------
$('#tabs').innerHTML = `<a href="#/home" data-tab="home">${icon('home')}Home</a><a href="#/search" data-tab="search">${icon('search')}Search</a><a href="#/library" data-tab="library">${icon('library')}Library</a>`;
$('#mini-play').innerHTML = icon('play');
$('#mini-next').innerHTML = icon('next');

(async () => {
  await SA.handleRedirect();
  if (SA.connected) SA.loadMe().catch(() => {});
  try {
    const [tracks, playlists] = await Promise.all([DB.all('tracks'), DB.all('playlists')]);
    tracks.forEach((t) => lib.add(t));
    lib.playlists = playlists.sort((a, b) => a.createdAt - b.createdAt);
  } catch (e) {
    console.error(e);
    toast('This browser is blocking on-device storage, so music can’t be saved. Try leaving private browsing.', 8000);
  }
  render();
  restoreState();
})();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}

// Handle for debugging in the browser console.
window.encore = { P, AUD, YTE, SPE, SPW, SA, Embed, parseLink, lib };
