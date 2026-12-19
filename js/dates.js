// Utilitaires de dates — on manipule des dates locales "AAAA-MM-JJ" et des heures "HH:MM".
export const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const DAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const pad = (n) => String(n).padStart(2, '0');

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function fromISO(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function today() { return toISO(new Date()); }
export function addDays(iso, n) {
  const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d);
}
export function addMonths(iso, n) {
  const d = fromISO(iso); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last)); return toISO(d);
}
export function diffDays(a, b) { // b - a en jours
  return Math.round((fromISO(b) - fromISO(a)) / 86400000);
}
export function weekday(iso) { return fromISO(iso).getDay(); }
export function startOfWeek(iso) { // semaine commençant le lundi
  const wd = weekday(iso); return addDays(iso, wd === 0 ? -6 : 1 - wd);
}
export function startOfMonth(iso) { return iso.slice(0, 8) + '01'; }
export function daysInMonth(iso) { const d = fromISO(iso); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }

export function timeToMin(t) { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; }
export function minToTime(m) { m = Math.max(0, Math.min(24 * 60 - 1, Math.round(m))); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; }
export function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
export function nowTime() { return minToTime(nowMin()); }

export function fmtTime(t) { if (!t) return ''; const [h, m] = t.split(':'); return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`; }
export function fmtDuration(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${pad(m)}` : `${h} h`;
}
export function fmtDateLong(iso) {
  const d = fromISO(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
export const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export function fmtDateShort(iso) {
  const d = fromISO(iso);
  return `${DAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
export function fmtRelative(iso) {
  if (!iso) return '';
  const n = diffDays(today(), iso);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Demain';
  if (n === -1) return 'Hier';
  if (n === 2) return 'Après-demain';
  if (n > 2 && n < 7) return DAYS[weekday(iso)].replace(/^./, (c) => c.toUpperCase());
  if (n < -1 && n > -7) return `Il y a ${-n} jours`;
  return fmtDateShort(iso);
}
export function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
