// Glisser-déposer tactile et souris (appui long sur iPhone), sans dépendance.
let dragging = null;
document.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });

export function makeDraggable(container, opts) {
  const { item, drop, onDrop, onMove, longPress = 280, axis = null, ghost = true } = opts;
  let timer = null, start = null, el = null, g = null, offX = 0, offY = 0, lastTarget = null, moved = false;

  const cleanup = () => {
    clearTimeout(timer); timer = null;
    if (g) g.remove(); g = null;
    if (el) el.classList.remove('dragging-src');
    if (lastTarget) lastTarget.classList.remove('drop-over');
    document.body.classList.remove('is-dragging');
    dragging = null; el = null; lastTarget = null; start = null;
  };
  const activate = (x, y) => {
    dragging = el; moved = true;
    try { navigator.vibrate && navigator.vibrate(10); } catch (e) { /* */ }
    const r = el.getBoundingClientRect(); offX = x - r.left; offY = y - r.top;
    el.classList.add('dragging-src'); document.body.classList.add('is-dragging');
    if (ghost) {
      g = el.cloneNode(true); g.classList.add('drag-ghost');
      g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
      g.style.left = r.left + 'px'; g.style.top = r.top + 'px';
      document.body.appendChild(g);
    }
    if (onMove) onMove(el, { x, y, start, activated: true });
  };
  const move = (x, y) => {
    if (g) g.style.transform = `translate(${axis === 'y' ? 0 : x - start.x}px, ${axis === 'x' ? 0 : y - start.y}px)`;
    if (onMove) onMove(el, { x, y, start, dy: y - start.y, dx: x - start.x });
    if (drop) {
      if (g) g.style.pointerEvents = 'none';
      const t = document.elementFromPoint(x, y)?.closest(drop);
      if (t !== lastTarget) { if (lastTarget) lastTarget.classList.remove('drop-over'); if (t) t.classList.add('drop-over'); lastTarget = t; }
    }
  };
  const down = (e) => {
    const it = e.target.closest(item);
    if (!it || !container.contains(it) || e.button > 0) return;
    if (e.target.closest('button, input, select, textarea, a') && !e.target.closest('[data-drag-handle]')) return;
    el = it; start = { x: e.clientX, y: e.clientY }; moved = false;
    const isTouch = e.pointerType !== 'mouse';
    if (isTouch) timer = setTimeout(() => activate(start.x, start.y), longPress);
  };
  const pmove = (e) => {
    if (!el || !start) return;
    if (dragging) { move(e.clientX, e.clientY); return; }
    const d = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (e.pointerType === 'mouse') { if (d > 6) { activate(start.x, start.y); move(e.clientX, e.clientY); } }
    else if (d > 10) { clearTimeout(timer); el = null; start = null; } // c'est un défilement
  };
  const up = (e) => {
    if (dragging) {
      const target = lastTarget; const src = el; const pt = { x: e.clientX, y: e.clientY, dy: e.clientY - start.y, dx: e.clientX - start.x };
      cleanup();
      // empêche le « clic » qui suit le dépôt
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
      onDrop(src, target, pt);
    } else cleanup();
  };
  container.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', pmove);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', () => { if (!dragging) cleanup(); });
  container.addEventListener('contextmenu', (e) => { if (e.target.closest(item)) e.preventDefault(); });
  return () => { container.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', pmove); window.removeEventListener('pointerup', up); };
}
