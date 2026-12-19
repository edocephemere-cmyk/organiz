// Fragments HTML réutilisables
import { esc, icon } from './ui.js';
import { fmtRelative, fmtTime, fmtDuration, today } from './dates.js';
import { isDone, isOverdue, projectById, categoryById, taskProgress, isFocus, PRIORITIES, conflictsOn } from './model.js';
import { describeRule } from './recur.js';

export function taskRow(t, opts = {}) {
  const done = isDone(t);
  const p = projectById(t.projectId), c = categoryById(t.categoryId);
  const prog = taskProgress(t);
  const meta = [];
  if (opts.showDate !== false && t.due) meta.push(`<span class="chip ${isOverdue(t) ? 'danger' : ''}">${icon('calendar')}${esc(fmtRelative(t.due))}${t.time ? ' ' + esc(fmtTime(t.time)) : ''}</span>`);
  else if (t.time) meta.push(`<span class="chip">${icon('clock')}${esc(fmtTime(t.time))}</span>`);
  if (t.scheduledTime && t.scheduledDate) meta.push(`<span class="chip accent">${icon('clock')}Créneau ${esc(fmtTime(t.scheduledTime))}</span>`);
  if (t.duration) meta.push(`<span class="chip">${esc(fmtDuration(t.duration))}</span>`);
  if (t.status === 'doing') meta.push('<span class="chip accent">En cours</span>');
  if (t.status === 'waiting') meta.push('<span class="chip warn">En attente</span>');
  if (prog) meta.push(`<span class="chip">${icon('checklist')}${prog.done}/${prog.total}</span>`);
  if (t.recurrence) meta.push(`<span class="chip" title="${esc(describeRule(t.recurrence))}">${icon('repeat')}</span>`);
  if ((t.reminders || []).length) meta.push(`<span class="chip">${icon('bell')}</span>`);
  if ((t.attachments || []).length) meta.push(`<span class="chip">${icon('paperclip')}${t.attachments.length}</span>`);
  if (p && opts.showProject !== false) meta.push(`<span class="chip"><i class="dot" style="background:${esc(p.color)}"></i>${esc(p.name)}</span>`);
  if (c) meta.push(`<span class="chip"><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</span>`);
  for (const g of (t.tags || []).slice(0, 3)) meta.push(`<span class="chip tag">#${esc(g)}</span>`);
  const focus = isFocus(t);
  return `<div class="swipe-row" data-id="${esc(t.id)}" data-kind="task" ${opts.draggable ? 'draggable="true"' : ''}>
    <div class="swipe-bg bg-left">${icon('check')}<span>${done ? 'Rouvrir' : 'Terminer'}</span></div>
    <div class="swipe-bg bg-right"><span>Reporter</span>${icon('arrowR')}</div>
    <div class="swipe-content task-row ${done ? 'done' : ''} ${focus ? 'is-focus' : ''}">
      ${opts.handle ? `<span class="drag-handle">${icon('drag')}</span>` : ''}
      <button class="check prio-${t.priority || 0}" data-act="toggle-task" data-id="${esc(t.id)}" aria-label="${done ? 'Marquer non terminée' : 'Terminer'}">${icon('check')}</button>
      <div class="tr-main" data-act="open-task" data-id="${esc(t.id)}">
        <div class="tr-title">${focus ? `<span class="focus-star">${icon('star')}</span>` : ''}${t.important ? '<span class="imp">!</span>' : ''}${esc(t.title || 'Sans titre')}</div>
        ${meta.length ? `<div class="tr-meta">${meta.join('')}</div>` : ''}
      </div>
      <button class="tr-more" data-act="task-menu" data-id="${esc(t.id)}" aria-label="Actions">${icon('more')}</button>
    </div>
  </div>`;
}

export function eventRow(e, opts = {}) {
  const conflict = opts.conflicts && opts.conflicts.has(e.id);
  const p = projectById(e.projectId);
  const color = e.color || (p && p.color) || 'var(--accent)';
  return `<div class="event-row ${conflict ? 'conflict' : ''}" data-act="open-event" data-id="${esc(e.id)}" data-date="${esc(e.occDate || e.date)}">
    <div class="ev-time">${e.allDay ? '<b>Journée</b>' : `<b>${esc(fmtTime(e.start))}</b><span>${esc(fmtTime(e.end))}</span>`}</div>
    <div class="ev-bar" style="background:${esc(color)}"></div>
    <div class="ev-main">
      <div class="ev-title">${esc(e.title || 'Sans titre')}${e.recurrence ? ` ${icon('repeat', 'sm')}` : ''}</div>
      <div class="ev-meta">${e.location ? `${icon('location', 'sm')}${esc(e.location)} ` : ''}${e.link ? `${icon('video', 'sm')}Visio ` : ''}${e.participants ? `${icon('people', 'sm')}${esc(e.participants.split(',').length)} ` : ''}${conflict ? `<span class="conflict-tag">${icon('warn', 'sm')}Conflit</span>` : ''}${opts.showDate ? esc(fmtRelative(e.occDate || e.date)) : ''}</div>
    </div>
  </div>`;
}

export function ring(ratio, size = 56, label = '') {
  const r = (size - 8) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, ratio)));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle">${esc(label)}</text></svg>`;
}
export function bar(ratio, color) {
  return `<div class="bar"><div style="width:${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%;${color ? `background:${esc(color)}` : ''}"></div></div>`;
}
export function section(title, inner, opts = {}) {
  if (!inner && !opts.empty) return '';
  return `<section class="card ${opts.cls || ''}">
    <div class="card-head"><h3>${opts.icon ? icon(opts.icon) : ''}${esc(title)}${opts.count != null ? `<span class="count">${opts.count}</span>` : ''}</h3>${opts.action || ''}</div>
    ${inner || `<div class="empty">${esc(opts.empty)}</div>`}</section>`;
}
export function emptyState(ic, title, text, btn) {
  return `<div class="empty-state">${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${btn || ''}</div>`;
}
export function segmented(name, options, value) {
  return `<div class="segmented" role="tablist">${options.map((o) => `<button role="tab" class="${o.v === value ? 'on' : ''}" data-seg="${esc(name)}" data-v="${esc(o.v)}">${o.icon ? icon(o.icon) : ''}${esc(o.label)}</button>`).join('')}</div>`;
}
export function prioLabel(v) { return PRIORITIES[v || 0].label; }
