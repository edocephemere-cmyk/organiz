// Logique métier : tâches, rendez-vous, projets, créneaux, conflits.
import { data, put, putMany, remove, uid, get } from './db.js';
import { today, addDays, timeToMin, minToTime, diffDays, weekday, nowMin } from './dates.js';
import { occursOn, nextOccurrence, occurrencesInRange } from './recur.js';
import { settings } from './settings.js';

export const PRIORITIES = [
  { v: 0, label: 'Aucune', short: '', color: 'var(--muted)' },
  { v: 1, label: 'Basse', short: 'Basse', color: 'var(--p1)' },
  { v: 2, label: 'Moyenne', short: 'Moy.', color: 'var(--p2)' },
  { v: 3, label: 'Haute', short: 'Haute', color: 'var(--p3)' },
];
export const STATUSES = [
  { v: 'todo', label: 'À faire' },
  { v: 'doing', label: 'En cours' },
  { v: 'waiting', label: 'En attente' },
  { v: 'done', label: 'Terminée' },
];
export const PROJECT_STATUSES = [
  { v: 'active', label: 'Actif' }, { v: 'paused', label: 'En pause' }, { v: 'done', label: 'Terminé' }, { v: 'archived', label: 'Archivé' },
];
export const COLORS = ['#3B5BDB', '#1098AD', '#0CA678', '#74B816', '#F59F00', '#F76707', '#E03131', '#D6336C', '#AE3EC9', '#7048E8', '#495057', '#868E96'];

// ---------- Tâches
export function newTask(fields = {}) {
  return {
    id: uid(), title: '', notes: '', start: null, due: null, time: null, duration: 0,
    priority: 0, status: 'todo', important: false, categoryId: null, projectId: null, milestoneId: null,
    parentId: null, checklist: [], attachments: [], reminders: [], recurrence: null, tags: [],
    completedAt: null, order: Date.now(), focusDate: null, scheduledDate: null, scheduledTime: null, ...fields,
  };
}
export const isDone = (t) => t.status === 'done';
export const topTasks = () => data.tasks.filter((t) => !t.parentId);
export const subtasksOf = (id) => data.tasks.filter((t) => t.parentId === id).sort((a, b) => a.order - b.order);
export function isOverdue(t, ref = today()) {
  if (isDone(t) || !t.due) return false;
  if (t.due < ref) return true;
  if (t.due === ref && t.time && ref === today() && timeToMin(t.time) < nowMin()) return true;
  return false;
}
export function isUrgent(t) { // pour la matrice d'Eisenhower
  if (t.priority >= 3) return true;
  if (!t.due) return false;
  return diffDays(today(), t.due) <= 2;
}
export function isImportant(t) { return !!t.important || t.priority >= 3 && !!t.projectId; }
export function eisenhowerQuadrant(t) {
  const u = isUrgent(t), i = t.important;
  return i && u ? 'do' : i ? 'plan' : u ? 'delegate' : 'drop';
}
export function plannedOn(t, iso) { // la tâche doit-elle être faite ce jour ?
  if (isDone(t)) return false;
  if (t.scheduledDate === iso) return true;
  if (t.due === iso) return true;
  if (t.start && t.start <= iso && t.due && t.due > iso && t.status === 'doing') return true;
  return false;
}
export function tasksForDay(iso) { return topTasks().filter((t) => plannedOn(t, iso)); }
export function overdueTasks() { const d = today(); return topTasks().filter((t) => !isDone(t) && t.due && t.due < d); }
export function inboxTasks() { return topTasks().filter((t) => !isDone(t) && !t.due && !t.scheduledDate && !t.projectId); }
export function taskProgress(t) {
  const subs = subtasksOf(t.id); const items = [...subs.map((s) => isDone(s)), ...(t.checklist || []).map((c) => c.done)];
  if (!items.length) return null; return { done: items.filter(Boolean).length, total: items.length };
}

export async function saveTask(t) { return put('tasks', t); }
export async function toggleDone(t) {
  if (isDone(t)) { t.status = 'todo'; t.completedAt = null; await saveTask(t); return null; }
  t.status = 'done'; t.completedAt = new Date().toISOString();
  let next = null;
  if (t.recurrence && (t.due || t.scheduledDate)) {
    const ref = t.due || t.scheduledDate;
    const anchor = t.recurrenceStart || ref;
    const n = nextOccurrence(t.recurrence, anchor, ref < today() ? addDays(today(), -1) : ref);
    if (n) {
      next = { ...duplicateData(t), due: n, scheduledDate: t.scheduledDate ? n : null, recurrenceStart: anchor, status: 'todo', completedAt: null };
      next.checklist = (t.checklist || []).map((c) => ({ ...c, id: uid(), done: false }));
    }
  }
  await saveTask(t);
  if (next) await saveTask(next);
  return next;
}
function duplicateData(t) { return { ...JSON.parse(JSON.stringify(t)), id: uid(), createdAt: null, order: Date.now() }; }
export async function duplicateTask(t) {
  const c = duplicateData(t); c.title = t.title + ' (copie)'; c.status = 'todo'; c.completedAt = null; c.focusDate = null;
  c.checklist = (c.checklist || []).map((x) => ({ ...x, id: uid(), done: false }));
  await saveTask(c);
  const subs = subtasksOf(t.id).map((s) => ({ ...duplicateData(s), parentId: c.id, status: 'todo', completedAt: null }));
  if (subs.length) await putMany('tasks', subs);
  return c;
}
export async function deleteTask(t) {
  for (const s of subtasksOf(t.id)) await remove('tasks', s.id);
  await remove('tasks', t.id);
}
export async function postpone(t, target) {
  // target : 'tomorrow' | 'nextweek' | 'weekend' | date ISO | {hours:n}
  const base = t.due && t.due > today() ? t.due : today();
  let d;
  if (target === 'today') d = today();
  else if (target === 'tomorrow') d = addDays(today(), 1);
  else if (target === 'plus1') d = addDays(base, 1);
  else if (target === 'nextweek') { const wd = weekday(today()); d = addDays(today(), ((8 - wd) % 7) || 7); }
  else if (target === 'weekend') { const wd = weekday(today()); d = addDays(today(), ((6 - wd + 7) % 7) || 7); }
  else if (target && target.hours) {
    const m = nowMin() + target.hours * 60; d = addDays(today(), Math.floor(m / 1440)); t.time = minToTime(Math.round((m % 1440) / 5) * 5);
  } else d = target;
  if (t.scheduledDate) t.scheduledDate = d;
  t.due = d;
  t.postponedCount = (t.postponedCount || 0) + 1;
  await saveTask(t);
}
export function isFocus(t, iso = today()) { return t.focusDate === iso && !isDone(t); }
export function focusTasks(iso = today()) { return topTasks().filter((t) => t.focusDate === iso).sort((a, b) => (a.focusOrder || 0) - (b.focusOrder || 0)); }
export async function toggleFocus(t, iso = today()) {
  if (t.focusDate === iso) { t.focusDate = null; await saveTask(t); return true; }
  const cur = focusTasks(iso).filter((x) => !isDone(x));
  if (cur.length >= 3) return false;
  t.focusDate = iso; t.focusOrder = Date.now(); await saveTask(t); return true;
}

// Tri automatique : en retard, priorité, échéance, heure
export function autoSort(a, b) {
  const da = isDone(a), dbb = isDone(b);
  if (da !== dbb) return da ? 1 : -1;
  const oa = isOverdue(a), ob = isOverdue(b);
  if (oa !== ob) return oa ? -1 : 1;
  if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
  const ka = (a.due || '9999') + (a.time || '99'), kb = (b.due || '9999') + (b.time || '99');
  if (ka !== kb) return ka < kb ? -1 : 1;
  return (a.order || 0) - (b.order || 0);
}
export const manualSort = (a, b) => (a.order || 0) - (b.order || 0);

// ---------- Rendez-vous (avec récurrences)
export function newEvent(fields = {}) {
  const s = settings();
  return {
    id: uid(), title: '', date: today(), start: '09:00', end: minToTime(9 * 60 + s.defaultEventMinutes), allDay: false,
    location: '', participants: '', notes: '', link: '', reminders: [s.defaultReminder], recurrence: null,
    exceptions: [], projectId: null, color: null, ...fields,
  };
}
export function eventsOn(iso) {
  return data.events.filter((e) => !(e.exceptions || []).includes(iso) && (e.recurrence ? occursOn(e.recurrence, e.date, iso) : e.date === iso))
    .map((e) => ({ ...e, occDate: iso }))
    .sort((a, b) => (a.allDay === b.allDay ? (a.start || '').localeCompare(b.start || '') : a.allDay ? -1 : 1));
}
export function eventsInRange(from, to) {
  const out = [];
  for (const e of data.events) {
    for (const d of occurrencesInRange(e.recurrence, e.date, from, to)) if (!(e.exceptions || []).includes(d)) out.push({ ...e, occDate: d });
  }
  return out.sort((a, b) => (a.occDate + (a.allDay ? '00' : a.start)).localeCompare(b.occDate + (b.allDay ? '00' : b.start)));
}
// Créneaux de travail planifiés (time blocking) pour une journée
export function blocksOn(iso) {
  return topTasks().filter((t) => !isDone(t) && t.scheduledDate === iso && t.scheduledTime)
    .map((t) => ({ task: t, start: t.scheduledTime, end: minToTime(timeToMin(t.scheduledTime) + (t.duration || settings().defaultDuration)) }));
}
// Tâches à heure fixe (sans créneau) — affichées comme repères
export function timedTasksOn(iso) {
  return topTasks().filter((t) => !isDone(t) && t.due === iso && t.time && !(t.scheduledDate === iso && t.scheduledTime));
}
// Conflits : chevauchements entre rendez-vous et créneaux
export function busyIntervals(iso) {
  const ev = eventsOn(iso).filter((e) => !e.allDay).map((e) => ({ s: timeToMin(e.start), e: timeToMin(e.end), kind: 'event', ref: e }));
  const bl = blocksOn(iso).map((b) => ({ s: timeToMin(b.start), e: timeToMin(b.end), kind: 'block', ref: b.task }));
  return [...ev, ...bl].sort((a, b) => a.s - b.s);
}
export function conflictsOn(iso) {
  const items = busyIntervals(iso); const ids = new Set(); const pairs = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (items[j].s < items[i].e && items[i].s < items[j].e) { ids.add(items[i].ref.id); ids.add(items[j].ref.id); pairs.push([items[i], items[j]]); }
  }
  return { ids, pairs };
}
export function eventConflicts(ev, iso, ignoreId) {
  const s = timeToMin(ev.start), e = timeToMin(ev.end);
  return busyIntervals(iso).filter((x) => x.ref.id !== ignoreId && x.s < e && s < x.e);
}
// Créneaux libres dans la journée de travail
export function freeSlots(iso, minLen = 15) {
  const st = settings();
  let from = timeToMin(st.workStart), to = timeToMin(st.workEnd);
  if (iso === today()) from = Math.max(from, Math.ceil(nowMin() / 5) * 5);
  const busy = busyIntervals(iso).map((b) => [b.s, b.e]);
  for (const t of timedTasksOn(iso)) { const s = timeToMin(t.time); busy.push([s, s + (t.duration || 0)]); }
  if (st.protectLunch) busy.push([timeToMin(st.lunchStart), timeToMin(st.lunchEnd)]);
  busy.sort((a, b) => a[0] - b[0]);
  const out = []; let cur = from;
  for (const [s, e] of busy) {
    if (e <= cur) continue;
    if (s > cur && Math.min(s, to) - cur >= minLen) out.push({ start: minToTime(cur), end: minToTime(Math.min(s, to)), minutes: Math.min(s, to) - cur });
    cur = Math.max(cur, e); if (cur >= to) break;
  }
  if (to - cur >= minLen) out.push({ start: minToTime(cur), end: minToTime(to), minutes: to - cur });
  return out;
}
export function dayLoad(iso) {
  const st = settings();
  const capacity = timeToMin(st.workEnd) - timeToMin(st.workStart) - (st.protectLunch ? timeToMin(st.lunchEnd) - timeToMin(st.lunchStart) : 0);
  const ev = eventsOn(iso).filter((e) => !e.allDay).reduce((s, e) => s + Math.max(0, timeToMin(e.end) - timeToMin(e.start)), 0);
  const tasks = tasksForDay(iso).reduce((s, t) => s + (t.duration || st.defaultDuration), 0);
  return { capacity, events: ev, tasks, total: ev + tasks, ratio: capacity ? (ev + tasks) / capacity : 0 };
}

// ---------- Projets
export function newProject(fields = {}) {
  return { id: uid(), name: '', description: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], start: today(), due: null, status: 'active', kind: 'pro', milestones: [], notes: '', attachments: [], order: Date.now(), ...fields };
}
export function projectTasks(pid) { return data.tasks.filter((t) => t.projectId === pid && !t.parentId); }
export function projectProgress(p) {
  const ts = projectTasks(p.id); const ms = p.milestones || [];
  const total = ts.length + ms.length; if (!total) return 0;
  return (ts.filter(isDone).length + ms.filter((m) => m.done).length) / total;
}
export function projectById(id) { return id ? get('projects', id) : null; }
export function categoryById(id) { return id ? get('categories', id) : null; }
export function allTags() {
  const m = new Map(); for (const t of data.tasks) for (const g of t.tags || []) m.set(g.toLowerCase(), g);
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'fr'));
}
export function upcomingDeadlines(days = 30) {
  const d0 = today(), d1 = addDays(d0, days); const out = [];
  for (const t of topTasks()) if (!isDone(t) && t.due && t.due >= d0 && t.due <= d1) out.push({ kind: 'task', date: t.due, title: t.title, ref: t });
  for (const p of data.projects) {
    if (p.status === 'archived' || p.status === 'done') continue;
    if (p.due && p.due >= d0 && p.due <= d1) out.push({ kind: 'project', date: p.due, title: p.name, ref: p });
    for (const m of p.milestones || []) if (!m.done && m.date && m.date >= d0 && m.date <= d1) out.push({ kind: 'milestone', date: m.date, title: m.title, ref: p, milestone: m });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Filtres
export function applyFilter(list, f = {}) {
  return list.filter((t) => {
    if (f.status && f.status.length && !f.status.includes(t.status)) return false;
    if (!f.status?.includes('done') && !f.includeDone && isDone(t)) return false;
    if (f.priority && f.priority.length && !f.priority.includes(t.priority || 0)) return false;
    if (f.projectId && t.projectId !== f.projectId) return false;
    if (f.categoryId && t.categoryId !== f.categoryId) return false;
    if (f.tag && !(t.tags || []).some((g) => g.toLowerCase() === f.tag.toLowerCase())) return false;
    if (f.date === 'today' && !(t.due && t.due <= today())) return false;
    if (f.date === 'week' && !(t.due && t.due <= addDays(today(), 7))) return false;
    if (f.date === 'overdue' && !isOverdue(t)) return false;
    if (f.date === 'nodate' && t.due) return false;
    if (f.date === 'range' && !(t.due && (!f.from || t.due >= f.from) && (!f.to || t.due <= f.to))) return false;
    if (f.important && !t.important) return false;
    if (f.maxDuration && !(t.duration && t.duration <= f.maxDuration)) return false;
    return true;
  });
}
export function filterIsEmpty(f) { return !f || !Object.keys(f).some((k) => { const v = f[k]; return Array.isArray(v) ? v.length : !!v; }); }
