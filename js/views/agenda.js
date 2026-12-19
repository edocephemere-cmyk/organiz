// Onglet « Agenda » : jour, semaine, mois, liste. Glisser-déposer, conflits, créneaux de travail.
import { esc, icon, $, $$, toast, actionMenu } from '../ui.js';
import {
  today, addDays, addMonths, fmtDateLong, fmtTime, fmtRelative, cap, timeToMin, minToTime, nowMin, startOfWeek, startOfMonth, daysInMonth, weekday, DAYS_SHORT, MONTHS, fromISO, fmtDuration,
} from '../dates.js';
import { data, put, get, uid } from '../db.js';
import { eventsOn, blocksOn, timedTasksOn, conflictsOn, tasksForDay, isDone, eventsInRange, topTasks, autoSort, saveTask, projectById } from '../model.js';
import { eventRow, taskRow, segmented } from '../components.js';
import { settings, setSetting } from '../settings.js';
import { makeDraggable } from '../drag.js';

const HOUR = 56; // px par heure (vue jour)
const WHOUR = 40; // px par heure (vue semaine)

function layoutColumns(items) { // items: {s,e}
  items.sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [], clusterEnd = -1;
  const flush = () => { const cols = []; for (const it of cluster) { let c = cols.findIndex((end) => end <= it.s); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = it.e; it.col = c; } cluster.forEach((it) => { it.cols = cols.length; }); cluster = []; };
  for (const it of items) { if (it.s >= clusterEnd && cluster.length) flush(); cluster.push(it); clusterEnd = Math.max(clusterEnd, it.e); }
  if (cluster.length) flush();
  return items;
}
function dayItems(iso) {
  const st = settings();
  const { ids } = conflictsOn(iso);
  const items = [];
  for (const e of eventsOn(iso).filter((x) => !x.allDay)) {
    const p = projectById(e.projectId);
    items.push({ kind: 'event', id: e.id, date: iso, title: e.title, sub: e.location, s: timeToMin(e.start), e: Math.max(timeToMin(e.end), timeToMin(e.start) + 15), color: e.color || (p && p.color) || 'var(--accent)', conflict: ids.has(e.id), recurring: !!e.recurrence });
  }
  if (st.agendaShowTasks) {
    for (const b of blocksOn(iso)) items.push({ kind: 'block', id: b.task.id, date: iso, title: b.task.title, sub: 'Créneau de travail', s: timeToMin(b.start), e: timeToMin(b.end), color: 'var(--accent)', conflict: ids.has(b.task.id) });
    for (const t of timedTasksOn(iso)) { const s = timeToMin(t.time); items.push({ kind: 'task', id: t.id, date: iso, title: t.title, sub: 'Échéance', s, e: s + Math.max(20, t.duration || 0), color: 'var(--p3)' }); }
  }
  return layoutColumns(items);
}

function dateNav(ui, label) {
  return `<div class="date-nav"><button class="icon-btn" data-act="ag-prev" aria-label="Précédent">${icon('chevronL')}</button>
    <button class="date-label" data-act="ag-pick">${esc(label)}</button>
    <button class="icon-btn" data-act="ag-next" aria-label="Suivant">${icon('chevronR')}</button>
    ${ui.date !== today() ? '<button class="btn-text small" data-act="ag-today">Aujourd\'hui</button>' : ''}</div>`;
}

export function renderAgenda(ui) {
  const st = settings();
  const mode = st.agendaMode;
  let inner = '';
  if (mode === 'day') inner = renderDay(ui);
  else if (mode === 'week') inner = renderWeek(ui);
  else if (mode === 'month') inner = renderMonth(ui);
  else inner = renderList(ui);
  return `<header class="page-head">
      <div><div class="eyebrow">${esc(MONTHS[fromISO(ui.date).getMonth()])} ${fromISO(ui.date).getFullYear()}</div><h1>Agenda</h1></div>
      <div class="head-actions"><button class="icon-btn round ${st.agendaShowTasks ? 'on' : ''}" data-act="ag-toggle-tasks" aria-label="Afficher les tâches">${icon('checklist')}</button><button class="icon-btn round" data-act="search" aria-label="Rechercher">${icon('search')}</button></div>
    </header>
    ${segmented('agmode', [{ v: 'day', label: 'Jour' }, { v: 'week', label: 'Semaine' }, { v: 'month', label: 'Mois' }, { v: 'list', label: 'Liste' }], mode)}
    ${inner}`;
}

function renderDay(ui) {
  const d = ui.date;
  const allDay = eventsOn(d).filter((e) => e.allDay);
  const items = dayItems(d);
  const unplanned = settings().agendaShowTasks ? tasksForDay(d).filter((t) => !(t.scheduledDate === d && t.scheduledTime) && !(t.due === d && t.time)).sort(autoSort) : [];
  const strip = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(d), i));
  const nowY = d === today() ? (nowMin() / 60) * HOUR : null;
  return `${dateNav(ui, cap(fmtDateLong(d)))}
    <div class="week-strip">${strip.map((x) => { const n = eventsOn(x).length + tasksForDay(x).length; return `<button class="ws-day ${x === d ? 'on' : ''} ${x === today() ? 'is-today' : ''}" data-act="ag-goto" data-date="${x}"><small>${DAYS_SHORT[weekday(x)]}</small><b>${fromISO(x).getDate()}</b><i class="${n ? 'has' : ''}"></i></button>`; }).join('')}</div>
    ${allDay.length ? `<div class="allday">${allDay.map((e) => `<button class="allday-item" data-act="open-event" data-id="${esc(e.id)}" data-date="${d}" style="--c:${esc(e.color || 'var(--accent)')}">${esc(e.title)}</button>`).join('')}</div>` : ''}
    ${unplanned.length ? `<div class="unplanned"><div class="group-title">À planifier aujourd'hui<span>appui long puis glisser sur l'heure</span></div><div class="unplanned-list">${unplanned.map((t) => `<div class="unp-item" data-id="${esc(t.id)}" data-act="open-task">${esc(t.title)}${t.duration ? `<small>${esc(fmtDuration(t.duration))}</small>` : ''}</div>`).join('')}</div></div>` : ''}
    <div class="timeline-wrap" id="tl-scroll"><div class="timeline" data-date="${d}" style="height:${24 * HOUR}px">
      ${Array.from({ length: 24 }, (_, h) => `<div class="hour" style="top:${h * HOUR}px"><span>${h ? h + ' h' : ''}</span></div>`).join('')}
      ${workBand(HOUR)}
      ${items.map((it) => tlItem(it, HOUR)).join('')}
      ${nowY != null ? `<div class="now-line" style="top:${nowY}px"></div>` : ''}
    </div></div>`;
}
function workBand(hh) {
  const st = settings();
  return `<div class="work-band" style="top:${(timeToMin(st.workStart) / 60) * hh}px;height:${((timeToMin(st.workEnd) - timeToMin(st.workStart)) / 60) * hh}px"></div>`;
}
function tlItem(it, hh, compact = false) {
  const top = (it.s / 60) * hh, h = Math.max(((it.e - it.s) / 60) * hh, compact ? 14 : 20);
  const w = 100 / it.cols;
  return `<div class="tl-item k-${it.kind} ${it.conflict ? 'conflict' : ''} ${h < 34 ? 'short' : ''}" data-kind="${it.kind}" data-id="${esc(it.id)}" data-date="${it.date}" data-s="${it.s}" data-e="${it.e}"
    style="top:${top}px;height:${h - 2}px;left:calc(${it.col * w}% + 2px);width:calc(${w}% - 4px);--c:${esc(it.color)}">
    <b>${esc(it.title)}</b>${!compact && h >= 34 ? `<small>${esc(fmtTime(minToTime(it.s)))}–${esc(fmtTime(minToTime(it.e)))}${it.sub ? ' · ' + esc(it.sub) : ''}</small>` : ''}${it.conflict ? `<i class="conf">${icon('warn')}</i>` : ''}</div>`;
}

function renderWeek(ui) {
  const ws = startOfWeek(ui.date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const from = 6, to = 23;
  const label = `${fromISO(days[0]).getDate()} – ${fromISO(days[6]).getDate()} ${MONTHS[fromISO(days[6]).getMonth()]}`;
  return `${dateNav(ui, cap(label))}
    <div class="week-grid">
      <div class="wg-head"><div></div>${days.map((x) => `<button class="${x === today() ? 'is-today' : ''}" data-act="ag-day" data-date="${x}"><small>${DAYS_SHORT[weekday(x)]}</small><b>${fromISO(x).getDate()}</b></button>`).join('')}</div>
      <div class="wg-allday"><div></div>${days.map((x) => `<div>${eventsOn(x).filter((e) => e.allDay).map((e) => `<span data-act="open-event" data-id="${esc(e.id)}" data-date="${x}">${esc(e.title)}</span>`).join('')}</div>`).join('')}</div>
      <div class="wg-body" id="tl-scroll"><div class="wg-inner" style="height:${(to - from) * WHOUR}px">
        <div class="wg-hours">${Array.from({ length: to - from }, (_, i) => `<span style="top:${i * WHOUR}px">${i ? from + i : ''}</span>`).join('')}</div>
        ${days.map((x) => `<div class="wg-col timeline ${x === today() ? 'is-today' : ''}" data-date="${x}" data-from="${from}">
          ${Array.from({ length: to - from }, (_, i) => `<div class="hour" style="top:${i * WHOUR}px"></div>`).join('')}
          ${dayItems(x).map((it) => tlItem({ ...it, s: Math.max(it.s - from * 60, 0), e: Math.max(it.e - from * 60, 15) }, WHOUR, true)).join('')}
          ${x === today() && nowMin() > from * 60 ? `<div class="now-line" style="top:${((nowMin() - from * 60) / 60) * WHOUR}px"></div>` : ''}
        </div>`).join('')}
      </div></div>
    </div>`;
}

function renderMonth(ui) {
  const m0 = startOfMonth(ui.date);
  const gridStart = startOfWeek(m0);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const monthNum = fromISO(m0).getMonth();
  const sel = ui.date;
  const evs = eventsOn(sel), ts = settings().agendaShowTasks ? tasksForDay(sel) : [];
  const { ids } = conflictsOn(sel);
  return `${dateNav(ui, cap(MONTHS[monthNum]) + ' ' + fromISO(m0).getFullYear())}
    <div class="month">
      <div class="m-head">${[1, 2, 3, 4, 5, 6, 0].map((w) => `<span>${DAYS_SHORT[w].slice(0, 3)}</span>`).join('')}</div>
      <div class="m-grid">${cells.map((x) => {
        const e = eventsOn(x), t = settings().agendaShowTasks ? tasksForDay(x) : [];
        const dots = [...e.slice(0, 3).map((ev) => `<i style="background:${esc(ev.color || 'var(--accent)')}"></i>`), ...(t.length ? ['<i class="t"></i>'] : [])].join('');
        return `<button class="m-cell ${fromISO(x).getMonth() !== monthNum ? 'out' : ''} ${x === today() ? 'is-today' : ''} ${x === sel ? 'on' : ''}" data-act="ag-goto" data-date="${x}"><b>${fromISO(x).getDate()}</b><span class="dots">${dots}</span></button>`;
      }).join('')}</div>
    </div>
    <div class="card"><div class="card-head"><h3>${esc(cap(fmtDateLong(sel)))}</h3><button class="icon-btn" data-act="new-event-on" data-date="${sel}" aria-label="Nouveau rendez-vous">${icon('plus')}</button></div>
      ${evs.length || ts.length ? `<div class="list">${evs.map((e) => eventRow(e, { conflicts: ids })).join('')}${ts.map((t) => taskRow(t, { showDate: false })).join('')}</div>` : '<div class="empty">Rien de prévu ce jour</div>'}
    </div>`;
}

function renderList(ui) {
  const from = ui.date < today() ? ui.date : today();
  const to = addDays(from, ui.listDays || 60);
  const evs = eventsInRange(from, to);
  const showT = settings().agendaShowTasks;
  const tasks = showT ? topTasks().filter((t) => !isDone(t) && (t.due || t.scheduledDate) && (t.scheduledDate || t.due) >= from && (t.scheduledDate || t.due) <= to) : [];
  const by = new Map();
  const push = (d, html, key) => { if (!by.has(d)) by.set(d, []); by.get(d).push({ key, html }); };
  for (const e of evs) push(e.occDate, eventRow(e), (e.allDay ? '00:00' : e.start));
  for (const t of tasks) push(t.scheduledDate || t.due, taskRow(t, { showDate: false }), t.scheduledTime || t.time || '99');
  const days = [...by.keys()].sort();
  return `<div class="agenda-list">${days.length ? days.map((d) => `<div class="group-title ${d === today() ? 'today-title' : ''}">${esc(cap(fmtRelative(d) === fmtDateLong(d) ? fmtDateLong(d) : fmtRelative(d) + ' · ' + fmtDateLong(d)))}</div><div class="list card flat">${by.get(d).sort((a, b) => a.key.localeCompare(b.key)).map((x) => x.html).join('')}</div>`).join('')
    : '<div class="empty-state">' + icon('calendar') + '<h3>Rien de prévu</h3><p>Aucun rendez-vous sur les 60 prochains jours.</p></div>'}
    <button class="add-row" data-act="ag-more">Afficher plus loin</button></div>`;
}

// ---------- Interactions (glisser-déposer, appui sur un créneau vide)
export function mountAgenda(root, ui, actions) {
  const disposers = [];
  const scroller = $('#tl-scroll', root);
  const mode = settings().agendaMode;
  if (scroller && (mode === 'day' || mode === 'week')) {
    const hh = mode === 'day' ? HOUR : WHOUR;
    const from = mode === 'day' ? 0 : 6;
    if (ui._scrolledFor !== mode + ui.date) {
      const target = ui.date === today() ? Math.max(0, nowMin() - 90) : timeToMin(settings().workStart) - 30;
      const y = scroller.getBoundingClientRect().top + window.scrollY + ((target - from * 60) / 60) * hh - 120;
      requestAnimationFrame(() => window.scrollTo(0, Math.max(0, y)));
      ui._scrolledFor = mode + ui.date;
    }
    const minutesAt = (col, y) => {
      const r = col.getBoundingClientRect();
      return Math.max(0, Math.min(1439, Math.round(((y - r.top) / hh * 60 + from * 60) / 15) * 15));
    };
    // appui sur zone vide → créer
    root.addEventListener('click', (e) => {
      const col = e.target.closest('.timeline');
      if (!col || e.target.closest('.tl-item')) return;
      const m = minutesAt(col, e.clientY);
      actions.createAt(col.dataset.date, minToTime(m));
    });
    root.addEventListener('click', (e) => {
      const it = e.target.closest('.tl-item'); if (!it) return;
      e.stopPropagation();
      if (it.dataset.kind === 'event') actions.openEvent(it.dataset.id, it.dataset.date); else actions.openTask(it.dataset.id);
    });
    // déplacer un élément
    disposers.push(makeDraggable(root, {
      item: '.tl-item, .unp-item', drop: '.timeline', longPress: 300,
      onDrop: async (src, col, pt) => {
        if (!col) return;
        const date = col.dataset.date;
        let start;
        if (src.classList.contains('tl-item')) {
          const s = Number(src.dataset.s) + (mode === 'week' ? from * 60 : 0);
          const delta = Math.round((pt.dy / hh) * 60 / 15) * 15;
          start = Math.max(0, Math.min(1425, s + delta));
          if (date !== src.dataset.date && mode === 'week') { /* changement de jour : on garde l'heure décalée */ }
        } else start = minutesAt(col, pt.y);
        await actions.moveItem(src.dataset.kind || 'unplanned', src.dataset.id, src.dataset.date, date, minToTime(start));
      },
    }));
  }
  return () => disposers.forEach((d) => d());
}
