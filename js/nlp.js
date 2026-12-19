// Analyse de saisie naturelle en français.
// Exemples : « Appeler le comptable lundi à 10 h », « Envoyer le devis à Paul vendredi avant 17 h, priorité haute »,
// « Réunion client tous les mardis à 14 h pendant une heure », « Relancer Sophie dans trois jours ».
import { today as todayISO, addDays, addMonths, weekday, toISO, minToTime, nowMin, daysInMonth } from './dates.js';

const NUM = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30,
  quarante: 40, cinquante: 50, soixante: 60, quelques: 3,
};
const NUMW = '(\\d+|' + Object.keys(NUM).join('|') + ')';
const toNum = (s) => (/^\d+$/.test(s) ? Number(s) : NUM[s]);
const DAYN = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DAYW = '(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)';
const MON = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const MONW = '(janv(?:ier)?|fevr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)\\.?';
const monthIndex = (s) => MON.findIndex((m) => m.startsWith(s.replace('.', '').slice(0, 3)));
const B = '(?<![\\p{L}\\d-])'; // début de mot (compatible accents, ignore l'intérieur des mots composés)
const E = '(?![\\p{L}\\d-])';  // fin de mot

const EVENT_WORDS = ['reunion', 'rendez-vous', 'rendez vous', 'rdv', 'rencontre', 'dejeuner', 'diner', 'petit-dejeuner', 'visio', 'visioconference', 'entretien', 'consultation', 'seminaire', 'conference', 'meeting', 'atelier', 'formation', 'cours', 'webinaire', 'soiree', 'anniversaire', 'mariage', 'match', 'concert', 'medecin', 'dentiste', 'kine', 'audience', 'comite', 'conseil', 'appel visio', 'call', 'brunch', 'apero', 'aperitif', 'vernissage', 'salon', 'congres', 'colloque', 'permanence'];

function normalize(s) {
  let out = '';
  for (const ch of s.split('')) {
    const code = ch.charCodeAt(0);
    if (code >= 0xd800 && code <= 0xdfff) { out += ch; continue; }
    const n = ch.toLowerCase().normalize('NFD')[0];
    out += n === '\u2019' ? "'" : n;
  }
  return out;
}

export function parseQuick(input, opts = {}) {
  const base = opts.today || todayISO();
  const now = opts.nowMin != null ? opts.nowMin : nowMin();
  let orig = input;
  let norm = normalize(input);
  const r = { type: 'task', title: '', date: null, time: null, endTime: null, duration: null, priority: 0, important: false, recurrence: null, tags: [], project: null, deadline: false, recognized: [] };

  // Remplace la zone reconnue par des espaces (dans les deux chaînes, mêmes longueurs).
  function consume(re, fn) {
    const rx = new RegExp(re, 'iu');
    const m = rx.exec(norm);
    if (!m) return false;
    const ok = fn(m);
    if (ok === false) return false;
    const blank = ' '.repeat(m[0].length);
    norm = norm.slice(0, m.index) + blank + norm.slice(m.index + m[0].length);
    orig = orig.slice(0, m.index) + blank + orig.slice(m.index + m[0].length);
    r.recognized.push(input.substr(m.index, m[0].length).trim());
    return true;
  }
  const nextWeekday = (wd, allowToday = false) => {
    const cur = weekday(base);
    let delta = (wd - cur + 7) % 7;
    if (delta === 0 && !allowToday) delta = 7;
    return addDays(base, delta);
  };

  // --- Tags et projet
  for (let i = 0; i < 10; i++) if (!consume(`(?:^|\\s)#([\\p{L}\\d_-]+)`, (m) => { r.tags.push(orig.substr(m.index, m[0].length).trim().slice(1)); })) break;
  consume(`(?:^|\\s)@([\\p{L}\\d_-]+)`, (m) => { r.project = orig.substr(m.index, m[0].length).trim().slice(1); });

  // --- Priorité
  consume(`${B}(?:priorite|prio)\\s*:?\\s*(urgente?|tres haute|haute|elevee|importante|moyenne|normale|basse|faible)${E}`, (m) => {
    const v = m[1];
    r.priority = /urgent|tres haute/.test(v) ? 3 : /haute|elevee|importante/.test(v) ? 3 : /moyenne|normale/.test(v) ? 2 : 1;
    if (/urgent/.test(v)) r.important = true;
  });
  consume(`${B}(?:en )?priorite (haute|basse|moyenne)${E}`, (m) => { r.priority = { haute: 3, moyenne: 2, basse: 1 }[m[1]]; });
  consume(`${B}(urgent|urgente|tres urgent)${E}`, () => { r.priority = 3; r.important = true; });
  consume(`(?:^|\\s)(!{1,3})(?=\\s|$)`, (m) => { r.priority = Math.min(3, m[1].length); });
  consume(`${B}(important|importante)${E}`, () => { r.important = true; if (!r.priority) r.priority = 2; });

  // --- Récurrence
  const setDaysRule = (days) => { r.recurrence = { freq: 'weekly', interval: 1, weekdays: days }; };
  consume(`${B}(?:tous les|chaque) jours? (?:ouvres?|ouvrables?|de semaine)${E}|${B}en semaine${E}`, () => { r.recurrence = { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] }; })
  || consume(`${B}(?:tous les|toutes les|chaque) ${NUMW} (jours|semaines|mois|ans|annees)${E}`, (m) => {
    const n = toNum(m[1]); if (!n) return false;
    const f = m[2].startsWith('jour') ? 'daily' : m[2].startsWith('sem') ? 'weekly' : m[2] === 'mois' ? 'monthly' : 'yearly';
    r.recurrence = { freq: f, interval: n, weekdays: [] };
  })
  || consume(`${B}(?:tous les|chaque|le)\\s+${DAYW}s?((?:\\s*(?:,|et)\\s*${DAYW}s?)*)${E}(?=.*)`, (m) => {
    if (/^le/.test(m[0]) && !/chaque|tous/.test(m[0])) return false;
    const names = m[0].match(new RegExp(DAYW, 'g'));
    setDaysRule([...new Set(names.map((n) => DAYN.indexOf(n)))]);
  })
  || consume(`${B}le\\s+${DAYW}s?\\s+de chaque semaine${E}`, (m) => setDaysRule([DAYN.indexOf(m[1])]))
  || consume(`${B}(?:tous les jours|chaque jour|quotidiennement|quotidien(?:ne)?)${E}`, () => { r.recurrence = { freq: 'daily', interval: 1, weekdays: [] }; })
  || consume(`${B}(?:toutes les semaines|chaque semaine|hebdomadaire(?:ment)?)${E}`, () => { r.recurrence = { freq: 'weekly', interval: 1, weekdays: [] }; })
  || consume(`${B}le (\\d{1,2}|1er) (?:de )?chaque mois${E}|${B}tous les (\\d{1,2}|1er) du mois${E}`, (m) => {
    const d = parseInt(m[1] || m[2], 10) || 1;
    r.recurrence = { freq: 'monthly', interval: 1, weekdays: [] };
    let cand = base.slice(0, 8) + String(Math.min(d, daysInMonth(base))).padStart(2, '0');
    if (cand < base) { const nm = addMonths(base.slice(0, 8) + '01', 1); cand = nm.slice(0, 8) + String(Math.min(d, daysInMonth(nm))).padStart(2, '0'); }
    r.date = cand;
  })
  || consume(`${B}(?:tous les mois|chaque mois|mensuel(?:le)?(?:ment)?)${E}`, () => { r.recurrence = { freq: 'monthly', interval: 1, weekdays: [] }; })
  || consume(`${B}(?:tous les ans|chaque annee|annuel(?:le)?(?:ment)?)${E}`, () => { r.recurrence = { freq: 'yearly', interval: 1, weekdays: [] }; });

  // --- Durée
  consume(`${B}(?:pendant|durant|duree(?: de)?|pour|sur)\\s+(une heure et demie|une demi-heure|une demi heure|${NUMW}\\s*(?:h|heures?)\\s*(?:et\\s*demie?|(\\d{1,2})(?:\\s*min(?:utes?)?)?)?|${NUMW}\\s*(?:min|minutes?|mn))${E}`, (m) => {
    r.duration = parseDur(m[1]);
    if (!r.duration) return false;
  }) || consume(`${B}(\\d{1,2})\\s*h\\s*(\\d{2})?\\s+(?:de\\s+)?(?:travail|boulot)${E}`, (m) => { r.duration = Number(m[1]) * 60 + Number(m[2] || 0); });

  // --- Plage horaire « de 14 h à 16 h »
  consume(`${B}(?:de|entre)\\s+(\\d{1,2})\\s*(?:h|:)\\s*(\\d{2})?\\s*(?:a|et|-)\\s*(\\d{1,2})\\s*(?:h|:)\\s*(\\d{2})?${E}`, (m) => {
    const s = Number(m[1]) * 60 + Number(m[2] || 0), e = Number(m[3]) * 60 + Number(m[4] || 0);
    if (m[1] > 23 || m[3] > 23 || e <= s) return false;
    r.time = minToTime(s); r.endTime = minToTime(e); r.duration = e - s;
  });

  // --- Relatif « dans 3 jours / dans deux heures »
  consume(`${B}dans\\s+(une demi-heure|un quart d'heure|${NUMW}\\s*(minutes?|min|heures?|h|jours?|semaines?|mois|ans?))${E}`, (m) => {
    if (/demi/.test(m[1])) { setDateTimeFromMin(30); return; }
    if (/quart/.test(m[1])) { setDateTimeFromMin(15); return; }
    const n = toNum(m[2]); if (!n) return false;
    const u = m[3];
    if (/^min/.test(u)) setDateTimeFromMin(n);
    else if (/^h/.test(u)) setDateTimeFromMin(n * 60);
    else if (/^jour/.test(u)) r.date = addDays(base, n);
    else if (/^sem/.test(u)) r.date = addDays(base, 7 * n);
    else if (u === 'mois') r.date = addMonths(base, n);
    else r.date = addMonths(base, 12 * n);
  });
  function setDateTimeFromMin(n) {
    const t = now + n; const dayOff = Math.floor(t / 1440);
    r.date = addDays(base, dayOff); r.time = minToTime(Math.round((t % 1440) / 5) * 5);
  }

  // --- Heure
  if (!r.time) {
    consume(`${B}(a|vers|avant|des|pour|jusqu'a|d'ici)?\\s*(\\d{1,2})\\s*(?:h|heures?|:)\\s*(\\d{2})?${E}`, (m) => {
      const h = Number(m[2]), mi = Number(m[3] || 0);
      if (h > 23 || mi > 59) return false;
      r.time = minToTime(h * 60 + mi);
      if (/avant|jusqu|d'ici/.test(m[1] || '')) r.deadline = true;
    }) || consume(`${B}(a|vers|avant)?\\s*(midi|minuit)${E}`, (m) => { r.time = m[2] === 'midi' ? '12:00' : '00:00'; if (m[1] === 'avant') r.deadline = true; });
  }

  // --- Date
  const setPeriodTime = (t) => { if (!r.time) r.time = t; };
  consume(`${B}aujourd'hui${E}|${B}aujourd hui${E}|${B}ce jour${E}`, () => { r.date = base; })
  || consume(`${B}ce soir${E}`, () => { r.date = base; setPeriodTime('19:00'); })
  || consume(`${B}ce matin${E}`, () => { r.date = base; setPeriodTime('09:00'); })
  || consume(`${B}cet apres-midi${E}|${B}cet apres midi${E}`, () => { r.date = base; setPeriodTime('14:00'); })
  || consume(`${B}apres-demain${E}|${B}apres demain${E}`, () => { r.date = addDays(base, 2); })
  || consume(`${B}demain(?:\\s+(matin|midi|apres-midi|apres midi|soir))?${E}`, (m) => {
    r.date = addDays(base, 1);
    if (m[1]) setPeriodTime({ matin: '09:00', midi: '12:00', soir: '19:00' }[m[1]] || '14:00');
  })
  || consume(`${B}(?:la )?semaine prochaine${E}`, () => { r.date = nextWeekday(1); })
  || consume(`${B}(?:le |la )?mois prochain${E}`, () => { r.date = addMonths(base.slice(0, 8) + '01', 1); })
  || consume(`${B}(?:ce |le )?(?:week-end|weekend|week end)(?: prochain)?${E}`, () => { r.date = nextWeekday(6, true); })
  || consume(`${B}(?:en |a la )?fin (?:de la |de |du )?semaine${E}`, () => { r.date = nextWeekday(5, true); })
  || consume(`${B}(?:en |a la )?fin (?:du |de )?mois${E}`, () => { r.date = base.slice(0, 8) + String(daysInMonth(base)).padStart(2, '0'); })
  || consume(`${B}(?:le |ce |ce\\s+)?${DAYW}(\\s+prochain|\\s+en huit|\\s+matin|\\s+midi|\\s+soir|\\s+apres-midi)?${E}`, (m) => {
    const wd = DAYN.indexOf(m[1]);
    const suffix = (m[2] || '').trim();
    let d = nextWeekday(wd, false);
    if (suffix === 'en huit') d = addDays(d, 7);
    r.date = d;
    if (/matin/.test(suffix)) setPeriodTime('09:00'); else if (suffix === 'midi') setPeriodTime('12:00'); else if (suffix === 'soir') setPeriodTime('19:00'); else if (/apres/.test(suffix)) setPeriodTime('14:00');
  })
  || consume(`${B}(?:le\\s+)?(\\d{1,2}|1er|premier)\\s+${MONW}(?:\\s+(\\d{4}))?${E}`, (m) => {
    const d = /^\d+$/.test(m[1]) ? Number(m[1]) : 1; const mo = monthIndex(m[2]);
    if (mo < 0 || d < 1 || d > 31) return false;
    r.date = resolveDayMonth(d, mo, m[3] ? Number(m[3]) : null);
  })
  || consume(`${B}(?:le\\s+)?(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{2,4}))?${E}`, (m) => {
    const d = Number(m[1]), mo = Number(m[2]) - 1; if (mo < 0 || mo > 11 || d < 1 || d > 31) return false;
    let y = m[3] ? Number(m[3]) : null; if (y && y < 100) y += 2000;
    r.date = resolveDayMonth(d, mo, y);
  })
  || consume(`${B}le\\s+(\\d{1,2}|1er)${E}`, (m) => {
    const d = parseInt(m[1], 10) || 1; if (d > 31) return false;
    let cand = base.slice(0, 8) + String(Math.min(d, daysInMonth(base))).padStart(2, '0');
    if (cand < base) { const nm = addMonths(base.slice(0, 8) + '01', 1); cand = nm.slice(0, 8) + String(Math.min(d, daysInMonth(nm))).padStart(2, '0'); }
    r.date = cand;
  });
  function resolveDayMonth(d, mo, y) {
    const by = Number(base.slice(0, 4));
    const mk = (yy) => toISO(new Date(yy, mo, Math.min(d, new Date(yy, mo + 1, 0).getDate())));
    if (y) return mk(y);
    const c = mk(by); return c < base ? mk(by + 1) : c;
  }
  // Moments de la journée isolés
  if (!r.time) {
    consume(`${B}(?:le |dans la |en )?(matin(?:ee)?)${E}`, () => { r.time = '09:00'; })
    || consume(`${B}(?:l'|en |dans l')?(apres-midi|apres midi)${E}`, () => { r.time = '14:00'; })
    || consume(`${B}(?:le |en )?(soir(?:ee)?)${E}`, (m) => { if (EVENT_WORDS.includes(m[1])) return false; r.time = '19:00'; });
  }

  // Récurrence sans date : première occurrence à partir d'aujourd'hui
  if (r.recurrence && !r.date) {
    if (r.recurrence.weekdays && r.recurrence.weekdays.length) {
      const cands = r.recurrence.weekdays.map((wd) => {
        let d = nextWeekday(wd, true);
        if (d === base && r.time && toMin(r.time) <= now) d = addDays(d, 7);
        return d;
      }).sort();
      r.date = cands[0];
    } else r.date = base;
  }
  // Heure seule : aujourd'hui si pas encore passée, sinon demain
  if (r.time && !r.date) r.date = toMin(r.time) > now ? base : addDays(base, 1);

  // --- Type : rendez-vous ou tâche
  const words = norm.replace(/[^\p{L}\s'-]/gu, ' ');
  const isEventWord = EVENT_WORDS.some((w) => new RegExp(`${B}${w}s?${E}`, 'u').test(words));
  if (isEventWord && r.time) r.type = 'event';
  else if (r.endTime && !r.deadline) r.type = 'event';
  if (r.type === 'event') {
    if (!r.duration) r.duration = 60;
    if (!r.endTime) r.endTime = minToTime(Math.min(toMin(r.time) + r.duration, 1439));
  }

  // --- Titre nettoyé
  let t = orig.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) {
    t = t.replace(/[\s,;:.!-]+$/u, '').replace(/^[\s,;:.-]+/u, '')
      .replace(/\s+(à|a|le|la|les|pour|avant|vers|de|du|des|et|en|dès|d'ici|jusqu'à|ce|cet|cette|chaque|tous|toutes)$/iu, '')
      .replace(/\s+,/g, ',').replace(/,\s*,/g, ',');
  }
  r.title = t ? t[0].toUpperCase() + t.slice(1) : '';
  return r;
}

function toMin(t) { const [h, m] = t.split(':').map(Number); return h * 60 + m; }
function parseDur(s) {
  if (/heure et demie/.test(s)) return 90;
  if (/demi[- ]heure/.test(s)) return 30;
  let m = new RegExp(`^${NUMW}\\s*(?:h|heures?)\\s*(et\\s*demie?|(\\d{1,2}))?`, 'u').exec(s);
  if (m) { const h = toNum(m[1]); if (h == null) return null; return h * 60 + (m[2] ? (/demi/.test(m[2]) ? 30 : Number(m[3])) : 0); }
  m = new RegExp(`^${NUMW}\\s*(?:min|minutes?|mn)`, 'u').exec(s);
  if (m) return toNum(m[1]);
  return null;
}
