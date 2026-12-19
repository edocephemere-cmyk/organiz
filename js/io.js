// Import / export : ICS (calendrier), CSV, JSON (sauvegarde complète).
import { data, replaceAll, allFiles, put, uid } from './db.js';
import { toISO, minToTime, timeToMin, addDays, today } from './dates.js';
import { settings, setSetting } from './settings.js';

// ---------- Partage / téléchargement
export async function shareOrDownload(content, filename, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const file = new File([blob], filename, { type });
  // Sur iPhone, le menu de partage permet « Ouvrir dans Calendrier », « Enregistrer dans Fichiers », etc.
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// ---------- ICS
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const out = []; let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 74) { out.push(cur); cur = ' ' + ch; } else cur += ch;
  }
  out.push(cur); return out.join('\r\n');
}
const dt = (iso, time) => iso.replace(/-/g, '') + (time ? 'T' + time.replace(':', '') + '00' : '');
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function rrule(r) {
  if (!r) return null;
  let s = `RRULE:FREQ=${{ daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }[r.freq]}`;
  if (r.interval > 1) s += `;INTERVAL=${r.interval}`;
  if (r.weekdays && r.weekdays.length) s += `;BYDAY=${r.weekdays.map((d) => BYDAY[d]).join(',')}`;
  if (r.until) s += `;UNTIL=${r.until.replace(/-/g, '')}T235959`;
  return s;
}
function alarms(list, title) {
  return (list || []).map((m) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(title)}`, `TRIGGER:${m === 0 ? 'PT0M' : '-PT' + m + 'M'}`, 'END:VALARM']).flat();
}
function vevent(e) {
  const L = ['BEGIN:VEVENT', `UID:${e.id}@organiz`, `DTSTAMP:${stamp()}`, `SUMMARY:${icsEsc(e.title)}`];
  if (e.allDay) { L.push(`DTSTART;VALUE=DATE:${dt(e.date)}`, `DTEND;VALUE=DATE:${dt(addDays(e.date, 1))}`); }
  else { L.push(`DTSTART:${dt(e.date, e.start)}`, `DTEND:${dt(e.date, e.end)}`); }
  if (e.location) L.push(`LOCATION:${icsEsc(e.location)}`);
  const desc = [e.notes, e.participants ? 'Participants : ' + e.participants : '', e.link ? 'Visio : ' + e.link : ''].filter(Boolean).join('\n');
  if (desc) L.push(`DESCRIPTION:${icsEsc(desc)}`);
  if (e.link) L.push(`URL:${icsEsc(e.link)}`);
  const rr = rrule(e.recurrence); if (rr) L.push(rr);
  for (const x of e.exceptions || []) L.push(e.allDay ? `EXDATE;VALUE=DATE:${dt(x)}` : `EXDATE:${dt(x, e.start)}`);
  L.push(...alarms(e.reminders, e.title), 'END:VEVENT');
  return L;
}
const wrap = (lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Organiz//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
export function icsForEvent(e) { return wrap(vevent(e)); }
export function taskAsEvent(t) {
  const date = t.scheduledDate && t.scheduledTime ? t.scheduledDate : t.due;
  const time = t.scheduledDate && t.scheduledTime ? t.scheduledTime : t.time;
  const dur = t.duration || 30;
  return {
    id: 'task-' + t.id, title: '✓ ' + t.title, date, allDay: !time, start: time || '09:00', end: time ? minToTime(Math.min(1439, timeToMin(time) + dur)) : '10:00',
    notes: t.notes, location: '', participants: '', link: '', recurrence: t.recurrence,
    reminders: (t.reminders && t.reminders.length) ? t.reminders : [time ? 0 : -540], // sans heure : rappel à 9 h le jour même
  };
}
export function icsForTask(t) {
  const e = taskAsEvent(t);
  const lines = vevent(e).map((l) => (l === 'TRIGGER:-PT-540M' ? 'TRIGGER:PT9H' : l));
  return wrap(lines);
}
export function icsAll() {
  const lines = [];
  for (const e of data.events) lines.push(...vevent(e));
  for (const t of data.tasks) if (t.status !== 'done' && (t.due || t.scheduledDate) && !t.parentId) lines.push(...vevent(taskAsEvent(t)).map((l) => (l === 'TRIGGER:-PT-540M' ? 'TRIGGER:PT9H' : l)));
  return wrap(lines);
}

// Import ICS (export Google Agenda, Outlook, iCloud…) — sans doublons grâce à l'UID
export async function importICS(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VEVENT/).slice(1).map((b) => b.split(/END:VEVENT/)[0]);
  let added = 0, updated = 0;
  for (const b of blocks) {
    const get = (k) => { const m = new RegExp(`^${k}(;[^:\\r\\n]*)?:(.*)$`, 'm').exec(b); return m ? { params: m[1] || '', value: m[2].trim() } : null; };
    const un = (s) => (s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
    const ds = get('DTSTART'); if (!ds) continue;
    const de = get('DTEND');
    const parse = (p) => {
      const v = p.value; const allDay = /VALUE=DATE/.test(p.params) || /^\d{8}$/.test(v);
      const y = v.slice(0, 4), mo = v.slice(4, 6), d = v.slice(6, 8);
      if (allDay) return { date: `${y}-${mo}-${d}`, allDay: true };
      let date = new Date(Number(y), Number(mo) - 1, Number(d), Number(v.slice(9, 11)), Number(v.slice(11, 13)));
      if (v.endsWith('Z')) date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(v.slice(9, 11)), Number(v.slice(11, 13))));
      return { date: toISO(date), time: minToTime(date.getHours() * 60 + date.getMinutes()), allDay: false };
    };
    const s = parse(ds), e = de ? parse(de) : null;
    const uidv = get('UID')?.value || uid();
    const ev = {
      id: uid(), icsUid: uidv, title: un(get('SUMMARY')?.value) || 'Sans titre', date: s.date, allDay: s.allDay,
      start: s.time || '09:00', end: e && !e.allDay ? e.time : (s.time ? minToTime(timeToMin(s.time) + 60) : '10:00'),
      location: un(get('LOCATION')?.value), notes: un(get('DESCRIPTION')?.value), participants: '', link: get('URL')?.value || '',
      reminders: [], recurrence: null, exceptions: [], projectId: null, color: null,
    };
    if (!ev.allDay && ev.end <= ev.start) ev.end = minToTime(Math.min(1439, timeToMin(ev.start) + 60));
    const rr = get('RRULE');
    if (rr) {
      const p = Object.fromEntries(rr.value.split(';').map((x) => x.split('=')));
      const freq = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' }[p.FREQ];
      if (freq) ev.recurrence = { freq, interval: Number(p.INTERVAL || 1), weekdays: p.BYDAY ? p.BYDAY.split(',').map((d) => BYDAY.indexOf(d.replace(/^[-+\d]+/, ''))).filter((x) => x >= 0) : [], until: p.UNTIL ? `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}` : null };
    }
    const existing = data.events.find((x) => x.icsUid === uidv || `${x.id}@organiz` === uidv);
    if (existing) { await put('events', { ...existing, ...ev, id: existing.id }); updated++; } else { await put('events', ev); added++; }
  }
  return { added, updated };
}

// ---------- CSV
function csvCell(v) { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
export function csvTasks() {
  const P = ['Aucune', 'Basse', 'Moyenne', 'Haute'], S = { todo: 'À faire', doing: 'En cours', waiting: 'En attente', done: 'Terminée' };
  const head = ['Titre', 'Description', 'Statut', 'Priorité', 'Important', 'Début', 'Échéance', 'Heure', 'Durée (min)', 'Projet', 'Catégorie', 'Tags', 'Tâche parente', 'Créée le', 'Terminée le'];
  const rows = data.tasks.map((t) => [t.title, t.notes, S[t.status], P[t.priority || 0], t.important ? 'Oui' : 'Non', t.start, t.due, t.time, t.duration || '',
    data.projects.find((p) => p.id === t.projectId)?.name, data.categories.find((c) => c.id === t.categoryId)?.name, (t.tags || []).join(' '),
    t.parentId ? data.tasks.find((x) => x.id === t.parentId)?.title : '', (t.createdAt || '').slice(0, 10), (t.completedAt || '').slice(0, 10)]);
  return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
}
export function csvProjects() {
  const head = ['Nom', 'Description', 'Type', 'Statut', 'Début', 'Échéance', 'Tâches', 'Terminées'];
  const rows = data.projects.map((p) => { const ts = data.tasks.filter((t) => t.projectId === p.id); return [p.name, p.description, p.kind, p.status, p.start, p.due, ts.length, ts.filter((t) => t.status === 'done').length]; });
  return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
}

// ---------- JSON (sauvegarde / restauration)
const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
export async function backupJSON(withFiles = true) {
  const dump = { app: 'Organiz', version: 1, exportedAt: new Date().toISOString(), settings: { ...settings(), lockPinHash: '', lockCredId: '' } };
  for (const k of Object.keys(data)) dump[k] = data[k];
  if (withFiles) {
    const files = await allFiles();
    dump.files = await Promise.all(files.map(async (f) => ({ id: f.id, ownerId: f.ownerId, name: f.name, type: f.type, size: f.size, createdAt: f.createdAt, dataURL: await blobToDataURL(f.blob) })));
  }
  setSetting('lastBackup', new Date().toISOString());
  return JSON.stringify(dump);
}
export async function restoreJSON(text) {
  const dump = JSON.parse(text);
  if (dump.app !== 'Organiz' || !Array.isArray(dump.tasks)) throw new Error('Ce fichier n\'est pas une sauvegarde Organiz.');
  const files = await Promise.all((dump.files || []).map(async (f) => ({ ...f, blob: await (await fetch(f.dataURL)).blob(), dataURL: undefined })));
  await replaceAll(dump, files);
  return { tasks: dump.tasks.length, events: (dump.events || []).length, projects: (dump.projects || []).length };
}
export function backupFilename() { return `organiz-sauvegarde-${today()}.json`; }
