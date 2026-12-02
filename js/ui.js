// Small UI helpers: escaping, icons, avatars, sheets, full screens, toasts.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  send: '<path d="M10 14 21 3M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1L21 3"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  laptop: '<path d="M3 19h18M5 6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v10H5z"/>',
  book: '<path d="M3 19a9 9 0 0 1 9 0 9 9 0 0 1 9 0M3 6a9 9 0 0 1 9 0 9 9 0 0 1 9 0M3 6v13M12 6v13M21 6v13"/>',
  chat: '<path d="M8 9h8M8 13h6M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/>',
  cal: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 3v4M8 3v4M4 11h16"/>',
  gear: '<path d="M10.3 4.3c.4-1.8 3-1.8 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1 2.5c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.5-1c-1.6.9-3.3-.9-2.4-2.4a1.7 1.7 0 0 0-1.1-2.6c-1.8-.4-1.8-3 0-3.4a1.7 1.7 0 0 0 1.1-2.5c-.9-1.6.8-3.3 2.4-2.4 1 .6 2.3.1 2.5-1.1z"/><circle cx="12" cy="12" r="3"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>',
};
export const icon = (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

export const initials = (name) => (name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** ring = study | break | over | off | none | ended */
export function avatar(u, ring = 'none', { size = null, device = null, label = null } = {}) {
  const st = size ? `style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.3)}px"` : '';
  const dev = device === 'mac' && (ring === 'study' || ring === 'break' || ring === 'over') ? `<span class="dev" title="On a Mac">${icon('laptop')}</span>` : '';
  return `<div class="av h-${esc(u.hue || 'gray')} ring-${ring}" ${st}>${esc(label ?? initials(u.name))}${dev}</div>`;
}

export const ringFor = (day) => {
  if (day.state === 'break') {
    const over = day.segs.some((s) => s.kind === 'over' && s.ongoing);
    return over ? 'over' : 'break';
  }
  return day.state;
};

export const colorFor = (kind) => ({ study: 'var(--study)', break: 'var(--break)', over: 'var(--over)', off: 'var(--off)', leave: 'var(--over)' }[kind]);

// ---------- overlays ----------
export function sheet(html, { onMount, dismissable = true, onClose } = {}) {
  const veil = document.createElement('div');
  veil.className = 'veil';
  veil.innerHTML = `<div class="sheet" role="dialog"><div class="grab"></div>${html}</div>`;
  document.body.appendChild(veil);
  const close = () => { veil.remove(); onClose?.(); };
  if (dismissable) veil.addEventListener('click', (e) => { if (e.target === veil) close(); });
  onMount?.(veil.querySelector('.sheet'), close);
  return close;
}

export function full(html, { onMount, onClose } = {}) {
  const el = document.createElement('div');
  el.className = 'full';
  el.innerHTML = html;
  document.body.appendChild(el);
  const close = () => { el.remove(); onClose?.(); };
  el.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  onMount?.(el, close);
  return close;
}

export function toast(text, ms = 3200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/** Keep a swipe pager on the same page when the screen size changes (e.g. rotating the phone). */
export function keepPage(pager, onChange) {
  let index = 0;
  pager.addEventListener('scroll', () => {
    const i = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth));
    if (i !== index) { index = i; onChange?.(i); }
  }, { passive: true });
  const realign = () => {
    if (!pager.isConnected) { window.removeEventListener('resize', realign); return; }
    pager.style.scrollSnapType = 'none';
    pager.scrollLeft = index * pager.clientWidth;
    requestAnimationFrame(() => { pager.style.scrollSnapType = ''; });
  };
  window.addEventListener('resize', realign);
  return { go: (i) => pager.scrollTo({ left: i * pager.clientWidth, behavior: 'smooth' }), index: () => index };
}

export const $ = (root, sel) => root.querySelector(sel);
export const $$ = (root, sel) => [...root.querySelectorAll(sel)];
