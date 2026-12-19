// Rappels : notifications pendant l'utilisation de l'app + bandeau interactif (Terminer / Reporter).
// Hors de l'app, les rappels fiables passent par le Calendrier iPhone (fichiers .ics avec alarme).
import { data, get } from './db.js';
import { esc, icon, $, toast } from './ui.js';
import { today, addDays, timeToMin, minToTime, nowMin, fmtTime, fmtRelative } from './dates.js';
import { isDone, eventsInRange, toggleDone, postpone, saveTask } from './model.js';
import { settings, setSetting } from './settings.js';

const KEY = 'organiz.lastReminderCheck';
const FIRED = 'organiz.firedReminders';

export function notificationsSupported() { return 'Notification' in window && 'serviceWorker' in navigator; }
export function isStandalone() { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; }
export async function askPermission() {
  if (!('Notification' in window)) return 'unsupported';
  const r = await Notification.requestPermission();
  setSetting('notifications', r === 'granted');
  return r;
}
function inQuiet(min) {
  const st = settings(); if (!st.quietEnabled) return false;
  const a = timeToMin(st.quietStart), b = timeToMin(st.quietEnd);
  return a <= b ? min >= a && min < b : min >= a || min < b;
}
// Toutes les échéances de rappel entre deux instants (ms)
function dueReminders(fromMs, toMs) {
  const out = [];
  const d0 = new Date(fromMs), d1 = new Date(toMs);
  const iso0 = addDays(today(), -1), iso1 = addDays(today(), 8);
  const at = (iso, time) => { const [y, m, d] = iso.split('-').map(Number); const [h, mi] = (time || '09:00').split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
  for (const t of data.tasks) {
    if (isDone(t) || !t.due) continue;
    const base = at(t.scheduledDate && t.scheduledTime ? t.scheduledDate : t.due, t.scheduledDate && t.scheduledTime ? t.scheduledTime : (t.time || '09:00'));
    for (const r of t.reminders || []) { const ms = base - r * 60000; if (ms > fromMs && ms <= toMs) out.push({ key: `t:${t.id}:${r}:${t.due}`, kind: 'task', ref: t, ms, offset: r }); }
    // échéance dépassée (tâches avec heure)
    if (t.time) { const ms = at(t.due, t.time); if (ms > fromMs && ms <= toMs) out.push({ key: `o:${t.id}:${t.due}`, kind: 'overdue', ref: t, ms }); }
  }
  for (const e of eventsInRange(iso0, iso1)) {
    if (e.allDay) continue;
    const base = at(e.occDate, e.start);
    for (const r of e.reminders || []) { const ms = base - r * 60000; if (ms > fromMs && ms <= toMs) out.push({ key: `e:${e.id}:${e.occDate}:${r}`, kind: 'event', ref: e, ms, offset: r }); }
  }
  return out.sort((a, b) => a.ms - b.ms);
}
function fired() { try { return new Set(JSON.parse(localStorage.getItem(FIRED) || '[]')); } catch (e) { return new Set(); } }
function markFired(set) { localStorage.setItem(FIRED, JSON.stringify([...set].slice(-400))); }

async function systemNotify(title, body, tag) {
  if (!settings().notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (inQuiet(nowMin())) return;
  try { const reg = await navigator.serviceWorker.ready; await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }); }
  catch (e) { try { new Notification(title, { body, tag }); } catch (err) { /* indisponible */ } }
}

function banner(item) {
  const el = $('#banner');
  const t = item.ref;
  const title = item.kind === 'event' ? t.title : t.title;
  const sub = item.kind === 'event' ? `Rendez-vous à ${fmtTime(t.start)}${t.location ? ' · ' + t.location : ''}` : item.kind === 'overdue' ? 'Échéance dépassée' : `Rappel${t.time ? ' · ' + fmtTime(t.time) : ''}`;
  el.innerHTML = `<div class="bn-icon">${icon(item.kind === 'event' ? 'calendar' : item.kind === 'overdue' ? 'warn' : 'bell')}</div>
    <div class="bn-main"><b>${esc(title)}</b><small>${esc(sub)}</small></div>
    <div class="bn-actions">${item.kind !== 'event' ? '<button data-bn="done">Terminer</button><button data-bn="snooze">+1 h</button><button data-bn="tomorrow">Demain</button>' : '<button data-bn="open">Voir</button>'}<button data-bn="close" aria-label="Fermer">${icon('close')}</button></div>`;
  el.classList.add('show');
  el.onclick = async (e) => {
    const b = e.target.closest('[data-bn]'); if (!b) return;
    const a = b.dataset.bn; const task = item.kind !== 'event' ? get('tasks', t.id) : null;
    if (a === 'done' && task) { await toggleDone(task); toast('Tâche terminée'); }
    if (a === 'snooze' && task) { await postpone(task, { hours: 1 }); toast(`Reportée à ${fmtTime(task.time)}`); }
    if (a === 'tomorrow' && task) { await postpone(task, 'tomorrow'); toast('Reportée à demain'); }
    if (a === 'open') window.dispatchEvent(new CustomEvent('open-event', { detail: { id: t.id, date: t.occDate } }));
    el.classList.remove('show');
  };
  clearTimeout(banner.t); banner.t = setTimeout(() => el.classList.remove('show'), 30000);
}

export function checkReminders() {
  const now = Date.now();
  let last = Number(localStorage.getItem(KEY)) || now - 60000;
  if (now - last > 12 * 3600 * 1000) last = now - 12 * 3600 * 1000; // rattrape au plus 12 h
  const items = dueReminders(last, now);
  localStorage.setItem(KEY, String(now));
  const done = fired();
  const fresh = items.filter((i) => !done.has(i.key));
  fresh.forEach((i) => done.add(i.key)); markFired(done);
  if (!fresh.length) return;
  const missed = fresh.filter((i) => now - i.ms > 5 * 60000);
  const live = fresh.filter((i) => now - i.ms <= 5 * 60000);
  for (const i of live) {
    const t = i.ref;
    const body = i.kind === 'event' ? `${fmtTime(t.start)}${t.location ? ' · ' + t.location : ''}` : i.kind === 'overdue' ? 'Échéance dépassée' : (t.time ? `Prévue à ${fmtTime(t.time)}` : 'Rappel');
    systemNotify(t.title, body, i.key);
  }
  const show = live[live.length - 1] || null;
  if (show) banner(show);
  if (missed.length && !show) toast(`${missed.length} rappel${missed.length > 1 ? 's' : ''} pendant votre absence`, { label: 'Voir', run: () => window.dispatchEvent(new CustomEvent('nav', { detail: { tab: 'today' } })) });
}
export function startReminderLoop() {
  checkReminders();
  setInterval(checkReminders, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
}
