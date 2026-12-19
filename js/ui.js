// Composants d'interface : icônes, feuilles modales, menus, toasts, confirmations.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const P = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  checklist: '<path d="M4 6.5l1.5 1.5L8.5 5M4 12.5l1.5 1.5 3-3M4 18.5l1.5 1.5 3-3M12 7h8M12 13h8M12 19h8"/>',
  folder: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevronR: '<path d="M9 5l7 7-7 7"/>', chevronL: '<path d="M15 5l-7 7 7 7"/>', chevronD: '<path d="M5 9l7 7 7-7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
  repeat: '<path d="M17 2.5l3 3-3 3M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3M20 13v1.5a4 4 0 0 1-4 4H4"/>',
  tag: '<path d="M3 12V4.5A1.5 1.5 0 0 1 4.5 3H12l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  location: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10l5-3v10l-5-3"/>',
  note: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 20h16"/>',
  filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  paperclip: '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7"/>',
  milestone: '<path d="M12 3l3 3-3 3-3-3zM12 9v12M8 21h8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  drag: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  warn: '<path d="M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.5h.01"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  calplus: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M12 12.5v5M9.5 15h5"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
}

// ---------- Toast (avec action « Annuler » facultative)
let toastTimer;
export function toast(msg, action) {
  let el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="toast-btn">${esc(action.label)}</button>` : ''}`;
  el.classList.add('show');
  if (action) $('.toast-btn', el).onclick = () => { el.classList.remove('show'); action.run(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), action ? 4500 : 2500);
}

// ---------- Feuilles modales (bottom sheets), empilables
const stack = [];
export function openSheet({ title = '', body = '', onMount, left, right, full = false, cls = '' }) {
  const root = $('#sheets');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop"></div>
    <div class="sheet ${full ? 'full' : ''} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grab"></div>
      <header class="sheet-head">
        <div class="sh-left">${left || '<button class="btn-text" data-sheet-close>Annuler</button>'}</div>
        <h2>${esc(title)}</h2>
        <div class="sh-right">${right || ''}</div>
      </header>
      <div class="sheet-body">${body}</div>
    </div>`;
  root.appendChild(wrap);
  document.body.classList.add('sheet-open');
  requestAnimationFrame(() => wrap.classList.add('open'));
  const api = {
    el: $('.sheet', wrap), body: $('.sheet-body', wrap),
    close() {
      wrap.classList.remove('open');
      const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
      setTimeout(() => { wrap.remove(); if (!stack.length) document.body.classList.remove('sheet-open'); }, 260);
      if (api.onClose) api.onClose();
    },
    setBody(html) { api.body.innerHTML = html; },
  };
  stack.push(api);
  $('.sheet-backdrop', wrap).onclick = () => api.close();
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-sheet-close]')) api.close(); });
  // glisser vers le bas pour fermer
  const grab = $('.sheet-grab', wrap), head = $('.sheet-head', wrap), sheet = api.el;
  let y0 = null, dy = 0;
  const start = (e) => { y0 = e.touches ? e.touches[0].clientY : null; dy = 0; sheet.style.transition = 'none'; };
  const move = (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; };
  const end = () => { if (y0 == null) return; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 110) api.close(); y0 = null; };
  [grab, head].forEach((h) => { h.addEventListener('touchstart', start, { passive: true }); h.addEventListener('touchmove', move, { passive: true }); h.addEventListener('touchend', end); });
  if (onMount) onMount(api);
  return api;
}
export function closeAllSheets() { [...stack].forEach((s) => s.close()); }
export function topSheet() { return stack[stack.length - 1]; }

// ---------- Menu d'actions (style iOS)
export function actionMenu(title, items) {
  return new Promise((resolve) => {
    const root = $('#sheets');
    const wrap = document.createElement('div');
    wrap.className = 'menu-wrap';
    wrap.innerHTML = `<div class="sheet-backdrop"></div><div class="action-menu">
      <div class="am-group">${title ? `<div class="am-title">${esc(title)}</div>` : ''}
      ${items.map((it, i) => it ? `<button class="am-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span></button>` : '').join('')}</div>
      <div class="am-group"><button class="am-item am-cancel" data-i="-1">Annuler</button></div></div>`;
    root.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('open'));
    const done = (v) => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 220); resolve(v); };
    $('.sheet-backdrop', wrap).onclick = () => done(null);
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const i = Number(b.dataset.i); done(i < 0 ? null : items[i]);
      if (i >= 0 && items[i].run) items[i].run();
    });
  });
}
export function confirmBox(message, okLabel = 'Supprimer', danger = true) {
  return actionMenu(message, [{ label: okLabel, danger, value: true }]).then((r) => !!r);
}
export function promptBox(title, value = '', placeholder = '', type = 'text') {
  return new Promise((resolve) => {
    let result = null;
    const s = openSheet({
      title, right: '<button class="btn-text strong" data-ok>OK</button>',
      body: `<div class="form"><input class="input" id="pb-in" type="${type}" ${type === 'password' ? 'inputmode="numeric"' : ''} value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"></div>`,
      onMount(api) {
        const inp = $('#pb-in', api.el); setTimeout(() => inp.focus(), 280);
        const ok = () => { result = inp.value.trim(); api.close(); };
        $('[data-ok]', api.el).onclick = ok; inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
        api.onClose = () => resolve(result);
      },
    });
  });
}
export function haptic() { try { navigator.vibrate && navigator.vibrate(8); } catch (e) { /* iOS ignore */ } }

// Balayage horizontal sur une ligne (actions rapides)
export function enableSwipe(container, onAction) {
  let startX = 0, startY = 0, row = null, dx = 0, locked = null;
  container.addEventListener('touchstart', (e) => {
    const r = e.target.closest('.swipe-row'); if (!r) return;
    row = r; startX = e.touches[0].clientX; startY = e.touches[0].clientY; dx = 0; locked = null;
    $('.swipe-content', row).style.transition = 'none';
  }, { passive: true });
  container.addEventListener('touchmove', (e) => {
    if (!row) return;
    const x = e.touches[0].clientX - startX, y = e.touches[0].clientY - startY;
    if (locked === null && (Math.abs(x) > 8 || Math.abs(y) > 8)) locked = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    if (locked !== 'x') return;
    dx = Math.max(-140, Math.min(140, x));
    $('.swipe-content', row).style.transform = `translateX(${dx}px)`;
    row.classList.toggle('sw-left', dx > 0); row.classList.toggle('sw-right', dx < 0);
    row.classList.toggle('sw-armed', Math.abs(dx) > 80);
  }, { passive: true });
  container.addEventListener('touchend', () => {
    if (!row) return;
    const c = $('.swipe-content', row); c.style.transition = ''; c.style.transform = '';
    const r = row; row.classList.remove('sw-armed');
    if (locked === 'x' && Math.abs(dx) > 80) { haptic(); onAction(r, dx > 0 ? 'right' : 'left'); }
    setTimeout(() => r.classList.remove('sw-left', 'sw-right'), 250);
    row = null;
  });
}
