// Used by the popup's "Save page layout" button and by the run log. Describes
// the eBay page's fields (labels, types, names, roles, button and option text) so the
// filling code can be matched to the real page. It does not record what is typed in
// text fields, and skips eBay's header (which shows your account).
self.ebayPageLayout = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return (r.width > 0 || r.height > 0) && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const t = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const out = [`URL path: ${location.pathname}`, `Title: ${document.title}`, ''];
  const skip = el => el.closest('#gh, header, [role=banner], footer, #glbfooter');
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,[role=heading],legend')].filter(h => vis(h) && !skip(h));
  out.push('HEADINGS: ' + headings.map(h => `${h.tagName}:${t(h.innerText)}`).join(' | '), '');
  const heading = el => { let h = null; for (const x of headings) if (x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) h = x; return h ? t(h.innerText) : ''; };
  const labelFor = el => {
    const bits = [];
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) bits.push('label=' + t(l.innerText)); }
    const lb = el.getAttribute('aria-labelledby');
    if (lb) bits.push('labelledby=' + t(lb.split(/\s+/).map(id => (document.getElementById(id) || {}).innerText || '').join(' ')));
    const wrap = el.closest('label'); if (wrap) bits.push('wraplabel=' + t(wrap.innerText));
    // nearest text before it in its parent blocks
    let p = el.parentElement; for (let i = 0; i < 3 && p; i++, p = p.parentElement) { const s = t(p.innerText); if (s && s.length < 90) { bits.push('near=' + s); break; } }
    return bits.join(' ; ');
  };
  const attrs = el => ['type', 'name', 'id', 'role', 'aria-label', 'placeholder', 'aria-haspopup', 'aria-expanded', 'class', 'data-testid']
    .map(a => el.getAttribute(a) ? `${a}="${t(el.getAttribute(a)).slice(0, 60)}"` : '').filter(Boolean).join(' ');
  const sel = 'input:not([type=hidden]), textarea, select, button, [role=button], [role=combobox], [role=option], [role=menuitem], [role=menuitemradio], [role=radio], [role=checkbox], [contenteditable=true], iframe';
  let last = null;
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el) || skip(el)) continue;
    const h = heading(el);
    if (h !== last) { out.push(`--- ${h} ---`); last = h; }
    const isText = el.matches('input[type=text], input:not([type]), input[type=search], input[type=number], textarea, [contenteditable=true]');
    const text = isText ? (el.value || el.innerText ? '[has text]' : '[empty]') : t(el.innerText || el.value);
    const extra = el.tagName === 'SELECT' ? ' options=' + [...el.options].map(o => t(o.textContent)).join('/') : '';
    out.push(`<${el.tagName.toLowerCase()} ${attrs(el)}> text=${text}${extra}  {${labelFor(el)}}`);
  }
  return out.join('\n');
};
