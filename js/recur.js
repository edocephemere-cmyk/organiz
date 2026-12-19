// Moteur de récurrence : quotidienne, hebdomadaire (jours choisis), mensuelle, annuelle, avec intervalle et fin.
import { addDays, addMonths, diffDays, weekday, fromISO, DAYS } from './dates.js';

export const FREQ_LABELS = { daily: 'jour', weekly: 'semaine', monthly: 'mois', yearly: 'an' };

// La date `iso` fait-elle partie de la série commençant à `start` ?
export function occursOn(rule, start, iso) {
  if (!rule || !start) return iso === start;
  if (iso < start) return false;
  if (rule.until && iso > rule.until) return false;
  const interval = Math.max(1, rule.interval || 1);
  const d = diffDays(start, iso);
  switch (rule.freq) {
    case 'daily':
      if (rule.weekdays && rule.weekdays.length) { if (!rule.weekdays.includes(weekday(iso))) return false; }
      return d % interval === 0;
    case 'weekly': {
      const days = rule.weekdays && rule.weekdays.length ? rule.weekdays : [weekday(start)];
      if (!days.includes(weekday(iso))) return false;
      // semaines comptées depuis le lundi de la semaine de départ
      const ws = (x) => addDays(x, -((weekday(x) + 6) % 7));
      const weeks = Math.round(diffDays(ws(start), ws(iso)) / 7);
      return weeks % interval === 0;
    }
    case 'monthly': {
      const a = fromISO(start), b = fromISO(iso);
      const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
      if (months % interval !== 0) return false;
      const last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
      return b.getDate() === Math.min(a.getDate(), last);
    }
    case 'yearly': {
      const a = fromISO(start), b = fromISO(iso);
      if ((b.getFullYear() - a.getFullYear()) % interval !== 0) return false;
      return a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    }
    default: return iso === start;
  }
}

// Prochaine occurrence strictement après `after` (série commençant à `start`).
export function nextOccurrence(rule, start, after) {
  if (!rule) return null;
  let cur = after < start ? addDays(start, -1) : after;
  const interval = Math.max(1, rule.interval || 1);
  const limit = rule.freq === 'yearly' ? 366 * 5 * interval : 400 * interval;
  for (let i = 0; i < limit; i++) {
    cur = addDays(cur, 1);
    if (rule.until && cur > rule.until) return null;
    if (occursOn(rule, start, cur)) return cur;
  }
  return null;
}
export function occurrencesInRange(rule, start, from, to) {
  const out = [];
  if (!rule) { if (start >= from && start <= to) out.push(start); return out; }
  let cur = from < start ? start : from;
  if (occursOn(rule, start, cur)) out.push(cur);
  let guard = 0;
  while (guard++ < 1000) {
    cur = nextOccurrence(rule, start, cur);
    if (!cur || cur > to) break;
    out.push(cur);
  }
  return out;
}

export function describeRule(rule) {
  if (!rule) return '';
  const n = Math.max(1, rule.interval || 1);
  let s;
  if (rule.freq === 'weekly' && rule.weekdays && rule.weekdays.length) {
    const names = [...rule.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAYS[d]);
    if (names.length === 5 && !rule.weekdays.includes(0) && !rule.weekdays.includes(6)) s = 'Tous les jours ouvrés';
    else s = (n === 1 ? 'Tous les ' : `Toutes les ${n} semaines, le `) + names.map((x) => (n === 1 ? x + 's' : x)).join(', ');
  } else if (rule.freq === 'daily' && rule.weekdays && rule.weekdays.length === 5) {
    s = 'Tous les jours ouvrés';
  } else {
    const unit = FREQ_LABELS[rule.freq] || '';
    if (n === 1) s = { daily: 'Tous les jours', weekly: 'Toutes les semaines', monthly: 'Tous les mois', yearly: 'Tous les ans' }[rule.freq];
    else s = `Tous les ${n} ${rule.freq === 'monthly' ? 'mois' : unit + 's'}`;
  }
  if (rule.until) s += ` jusqu'au ${rule.until.split('-').reverse().join('/')}`;
  return s;
}
