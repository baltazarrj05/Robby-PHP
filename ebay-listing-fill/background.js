// Real mouse & keyboard: Chrome's debugger sends clicks and key presses the page
// treats as coming from a person (like the F&O extension does). Only ever on
// www.ebay.co.uk, and released as soon as a job is over or you click Stop.
'use strict';

const allowed = url => { try { return new URL(url).hostname === 'www.ebay.co.uk'; } catch (e) { return false; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

let dbgTab = null;
chrome.debugger.onDetach.addListener(src => { if (src.tabId === dbgTab) dbgTab = null; });

async function attach(tabId) {
  if (dbgTab === tabId) return true;
  const tab = await chrome.tabs.get(tabId);
  if (!allowed(tab.url)) return false;          // never take control of a non-eBay tab
  if (dbgTab != null) await detach();
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
    dbgTab = tabId;
    return true;
  } catch (e) {
    if (/already attached/i.test(e.message)) { dbgTab = tabId; return true; }
    return false;
  }
}

async function detach() {
  if (dbgTab == null) return;
  const t = dbgTab;
  dbgTab = null;
  try { await chrome.debugger.detach({ tabId: t }); } catch (e) { /* already gone */ }
}

const cdp = (method, params) => chrome.debugger.sendCommand({ tabId: dbgTab }, method, params);

async function realClick(x, y) {
  // move onto the element and rest briefly first, like a person does
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - 6, y: y - 4 });
  await sleep(60);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(150);
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(70);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}

async function realKey(k, commands) {
  const mods = (k.alt ? 1 : 0) | (k.ctrl ? 2 : 0) | (k.meta ? 4 : 0) | (k.shift ? 8 : 0);
  const plain = !k.ctrl && !k.alt && !k.meta;
  const text = k.key === 'Enter' ? '\r' : k.key.length === 1 && plain ? k.key : undefined;
  const code = k.code || (k.key.length === 1 ? 'Key' + k.key.toUpperCase() : k.key);
  const vk = k.keyCode || ({ Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, ArrowDown: 40, ArrowUp: 38 }[k.key])
    || (k.key.length === 1 ? k.key.toUpperCase().charCodeAt(0) : 0);
  const base = { key: k.key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods };
  await cdp('Input.dispatchKeyEvent', { ...base, type: text ? 'keyDown' : 'rawKeyDown', text, unmodifiedText: text, commands });
  await cdp('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('real-')) return;
  if (sender.id !== chrome.runtime.id) return;
  (async () => {
    if (msg.type === 'real-done') { await detach(); return { ok: true }; }
    const tab = sender.tab;
    if (!tab || !allowed(tab.url) || !(await attach(tab.id))) return { ok: false, error: 'real mouse not available here' };
    if (msg.type === 'real-click') await realClick(msg.x, msg.y);
    else if (msg.type === 'real-type') {
      await realKey({ key: 'a', code: 'KeyA', keyCode: 65, ctrl: true }, ['selectAll']);
      if (msg.text) await cdp('Input.insertText', { text: msg.text });
      else await realKey({ key: 'Delete' });
    } else if (msg.type === 'real-key') await realKey({ key: msg.key });
    else return { ok: false, error: 'unknown' };
    return { ok: true };
  })().then(reply, e => reply({ ok: false, error: e.message }));
  return true;
});
