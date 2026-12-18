// Small inline icon set (no external files, no network). Usage: <i data-icon="play"></i> or Icons.svg('play')
(() => {
  const P = {
    play: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z" fill="currentColor" stroke="none"/>',
    record: '<circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none"/>',
    log: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    tasks: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    up: '<path d="M6.5 14.5L12 9l5.5 5.5"/>',
    down: '<path d="M6.5 9.5L12 15l5.5-5.5"/>',
    trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l.8 12.2a1 1 0 0 0 1 .8h7.4a1 1 0 0 0 1-.8L17.5 7M9.5 7V4.5h5V7"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    alert: '<path d="M12 4L3 19.5h18z"/><path d="M12 10v4.5M12 17h.01"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H15"/>',
    camera: '<path d="M4 8.5h3.2L9 6h6l1.8 2.5H20V19H4z"/><circle cx="12" cy="13.5" r="3.2"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 16v4M16.5 18h4"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/>',
    external: '<path d="M14 4.5h5.5V10M19.5 4.5L11 13M17.5 14v5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/>',
    zap: '<path d="M13.5 3L5 13.5h6.5L10.5 21 19 10.5h-6.5z"/>',
    save: '<path d="M5 4h11.5L20 7.5V20H4V4z"/><path d="M8 4v4.5h7V4M7.5 20v-6h9v6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    shield: '<path d="M12 3.5l7 2.8v5.4c0 4.3-3 7.6-7 8.8-4-1.2-7-4.5-7-8.8V6.3z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    chevron: '<path d="M9.5 6.5L15 12l-5.5 5.5"/>',
    inbox: '<path d="M4 13.5l2.5-8h11l2.5 8V19H4z"/><path d="M4 13.5h5l1 2h4l1-2h5"/>',
    keyboard: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
    pointer: '<path d="M6 4l5.5 15 2.3-6.2L20 10.5z"/>',
  };
  const svg = (name, size) => `<svg class="ic" viewBox="0 0 24 24" width="${size || 16}" height="${size || 16}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
  // the app mark: a pointer with a motion trail on a plum tile
  const logo = (size) => `<svg class="logo" viewBox="0 0 32 32" width="${size || 28}" height="${size || 28}" aria-hidden="true">
    <rect width="32" height="32" rx="8.5" fill="#5B3EA6"/><rect width="32" height="16" rx="8.5" fill="#fff" opacity=".07"/>
    <path d="M12.5 8.5l8.2 19 2.3-7.1 7-2.5z" transform="translate(-3 -1)" fill="#fff"/>
    <circle cx="7.5" cy="22.5" r="1.6" fill="#fff" opacity=".45"/><circle cx="11.5" cy="25.5" r="1.6" fill="#fff" opacity=".7"/></svg>`;
  const hydrate = (root) => (root || document).querySelectorAll('i[data-icon]').forEach((i) => { i.outerHTML = svg(i.dataset.icon, i.dataset.size); });
  self.Icons = { svg, logo, hydrate };
  if (typeof document !== 'undefined') {
    const go = () => { hydrate(); document.querySelectorAll('[data-logo]').forEach((e) => { e.innerHTML = logo(e.dataset.logo); }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})();
