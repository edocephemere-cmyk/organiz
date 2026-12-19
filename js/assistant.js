// Assistant d'organisation (facultatif). Il PROPOSE ; rien n'est appliqué sans validation.
import { data, put } from './db.js';
import { esc, icon, $, $$, openSheet, toast } from './ui.js';
import { today, addDays, fmtTime, fmtDuration, fmtDateLong, fmtRelative, cap, timeToMin, minToTime, weekday } from './dates.js';
import {
  freeSlots, tasksForDay, overdueTasks, topTasks, isDone, autoSort, dayLoad, focusTasks, saveTask, upcomingDeadlines, eventsOn, eventsInRange, isFocus,
} from './model.js';
import { settings } from './settings.js';

const dur = (t) => t.duration || settings().defaultDuration;

// ---------- Planning du jour : place les tâches dans les créneaux libres
export function proposeDayPlan(iso = today()) {
  const slots = freeSlots(iso).map((s) => ({ s: timeToMin(s.start), e: timeToMin(s.end) }));
  const cands = topTasks().filter((t) => !isDone(t) && !(t.scheduledDate === iso && t.scheduledTime) && !(t.due === iso && t.time)
    && ((t.due && t.due <= iso) || t.scheduledDate === iso || isFocus(t, iso)));
  cands.sort((a, b) => (isFocus(b, iso) - isFocus(a, iso)) || autoSort(a, b));
  const plan = [], left = [];
  for (const t of cands) {
    const d = dur(t);
    const slot = slots.find((s) => s.e - s.s >= d);
    if (!slot) { left.push(t); continue; }
    plan.push({ task: t, date: iso, time: minToTime(slot.s), end: minToTime(slot.s + d) });
    slot.s += d + 5; // 5 min de battement
  }
  return { plan, left };
}
export async function openDayPlanner(iso = today()) {
  const { plan, left } = proposeDayPlan(iso);
  const load = dayLoad(iso);
  openSheet({
    title: 'Planning proposé', full: true,
    right: plan.length ? '<button class="btn-text strong" data-ok>Appliquer</button>' : '',
    body: `<div class="form">
      <p class="hint">${icon('sparkle', 'sm')}Proposition basée sur vos rendez-vous, vos priorités et les durées estimées (${fmtDuration(settings().defaultDuration)} par défaut). Rien ne change tant que vous n'appliquez pas.</p>
      ${load.ratio > 1 ? `<div class="alert warn">${icon('warn')}Journée surchargée : ${fmtDuration(load.total)} pour ${fmtDuration(load.capacity)} disponibles.</div>` : ''}
      ${plan.length ? plan.map((p, i) => `<label class="pick-row"><input type="checkbox" checked data-i="${i}"><span><b>${esc(fmtTime(p.time))} – ${esc(fmtTime(p.end))}</b> ${esc(p.task.title)}</span></label>`).join('') : '<div class="empty">Aucune tâche à placer, ou aucun créneau libre.</div>'}
      ${left.length ? `<div class="group-label">Ne rentrent pas aujourd'hui (${left.length})</div>${left.map((t) => `<div class="mini-row">${esc(t.title)} <small>${fmtDuration(dur(t))}</small></div>`).join('')}<button type="button" class="btn ghost small" data-replan-left>${icon('arrowR')}Proposer de les replanifier</button>` : ''}
    </div>`,
    onMount(api) {
      const ok = $('[data-ok]', api.el);
      if (ok) ok.onclick = async () => {
        const chosen = $$('[data-i]', api.el).filter((c) => c.checked).map((c) => plan[Number(c.dataset.i)]);
        for (const p of chosen) { p.task.scheduledDate = p.date; p.task.scheduledTime = p.time; await saveTask(p.task); }
        api.close(); toast(`${chosen.length} créneau${chosen.length > 1 ? 'x' : ''} planifié${chosen.length > 1 ? 's' : ''}`);
      };
      const rl = $('[data-replan-left]', api.el);
      if (rl) rl.onclick = () => { api.close(); openReplan(left, 'Replanifier ce qui ne rentre pas'); };
    },
  });
}

// ---------- Replanification : répartit les tâches sur les prochains jours selon la capacité
export function proposeReplan(tasks, startDay = addDays(today(), 1)) {
  const used = {};
  const out = [];
  for (const t of [...tasks].sort(autoSort)) {
    let d = startDay;
    for (let i = 0; i < 21; i++) {
      const wd = weekday(d);
      const load = dayLoad(d);
      const extra = used[d] || 0;
      if (wd !== 0 && wd !== 6 && load.total + extra + dur(t) <= load.capacity * 0.85) break;
      d = addDays(d, 1);
    }
    used[d] = (used[d] || 0) + dur(t);
    out.push({ task: t, date: d });
  }
  return out;
}
export function openReplan(tasks, title = 'Replanifier') {
  if (!tasks.length) { toast('Rien à replanifier'); return; }
  const props = proposeReplan(tasks, tasks.some((t) => t.due && t.due < today()) ? today() : addDays(today(), 1));
  openSheet({
    title, full: true, right: '<button class="btn-text strong" data-ok>Appliquer</button>',
    body: `<div class="form"><p class="hint">${icon('sparkle', 'sm')}Répartition proposée selon la charge de chaque jour (week-ends évités). Modifiez une date si besoin.</p>
      ${props.map((p, i) => `<div class="pick-row"><input type="checkbox" checked data-i="${i}"><span class="grow">${esc(p.task.title)}${p.task.due ? `<small class="muted"> · prévue ${esc(fmtRelative(p.task.due).toLowerCase())}</small>` : ''}</span><input class="input narrow-date" type="date" data-d="${i}" value="${p.date}"></div>`).join('')}</div>`,
    onMount(api) {
      $('[data-ok]', api.el).onclick = async () => {
        let n = 0;
        for (const c of $$('[data-i]', api.el)) {
          if (!c.checked) continue; const i = Number(c.dataset.i); const t = props[i].task;
          const d = $(`[data-d="${i}"]`, api.el).value; if (!d) continue;
          t.due = d; if (t.scheduledDate) { t.scheduledDate = d; } t.postponedCount = (t.postponedCount || 0) + 1; await saveTask(t); n++;
        }
        api.close(); toast(`${n} tâche${n > 1 ? 's' : ''} replanifiée${n > 1 ? 's' : ''}`);
      };
    },
  });
}

// ---------- Jours surchargés
export function overloadedDays(n = 14) {
  const out = [];
  for (let i = 0; i < n; i++) { const d = addDays(today(), i); const l = dayLoad(d); if (l.ratio > 1) out.push({ date: d, ...l }); }
  return out;
}

// ---------- Créneau pour une tâche
export function slotsForTask(t, days = 7) {
  const need = dur(t); const out = [];
  for (let i = 0; i < days && out.length < 12; i++) {
    const d = addDays(today(), i);
    for (const s of freeSlots(d)) if (s.minutes >= need) out.push({ date: d, start: s.start, end: minToTime(timeToMin(s.start) + need) });
  }
  return out.slice(0, 12);
}
export function planTaskSlot(t) {
  const slots = slotsForTask(t);
  openSheet({
    title: 'Choisir un créneau',
    body: `<div class="form"><p class="hint">Créneaux libres de ${fmtDuration(dur(t))} sur les 7 prochains jours pour « ${esc(t.title)} ».</p>
      ${slots.length ? slots.map((s, i) => `<button class="slot wide" data-i="${i}"><b>${esc(cap(fmtRelative(s.date)))}</b><span>${esc(fmtTime(s.start))} – ${esc(fmtTime(s.end))}</span></button>`).join('') : '<div class="empty">Aucun créneau libre assez long. Réduisez la durée estimée ou élargissez vos heures de travail dans les réglages.</div>'}
      ${t.scheduledTime ? '<button class="btn ghost small" data-unplan>Retirer le créneau actuel</button>' : ''}</div>`,
    onMount(api) {
      api.el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-i]');
        if (b) { const s = slots[Number(b.dataset.i)]; t.scheduledDate = s.date; t.scheduledTime = s.start; if (!t.duration) t.duration = dur(t); await saveTask(t); api.close(); toast(`Planifiée ${fmtRelative(s.date).toLowerCase()} à ${fmtTime(s.start)}`); }
        if (e.target.closest('[data-unplan]')) { t.scheduledTime = null; t.scheduledDate = null; await saveTask(t); api.close(); toast('Créneau retiré'); }
      });
    },
  });
}
export function fillSlot(iso, start, end) {
  const len = timeToMin(end) - timeToMin(start);
  const cands = topTasks().filter((t) => !isDone(t) && !t.scheduledTime).sort((a, b) => {
    const fa = dur(a) <= len ? 0 : 1, fb = dur(b) <= len ? 0 : 1; return fa - fb || autoSort(a, b);
  }).slice(0, 15);
  openSheet({
    title: `Créneau ${fmtTime(start)} – ${fmtTime(end)}`,
    body: `<div class="form"><p class="hint">Choisissez une tâche à réaliser dans ce créneau (${fmtDuration(len)}).</p>
      ${cands.map((t, i) => `<button class="pick-btn" data-i="${i}"><span>${esc(t.title)}</span><small>${fmtDuration(dur(t))}${dur(t) > len ? ' · trop longue' : ''}</small></button>`).join('') || '<div class="empty">Aucune tâche disponible</div>'}
      <button class="btn ghost small" data-newev>${icon('calendar')}Créer un rendez-vous à la place</button></div>`,
    onMount(api) {
      api.el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-i]');
        if (b) { const t = cands[Number(b.dataset.i)]; t.scheduledDate = iso; t.scheduledTime = start; if (!t.duration) t.duration = Math.min(len, settings().defaultDuration); await saveTask(t); api.close(); toast('Tâche planifiée'); }
        if (e.target.closest('[data-newev]')) { api.close(); const { openEventEditor } = await import('./forms.js'); openEventEditor(null, { defaults: { date: iso, start, end: minToTime(Math.min(timeToMin(start) + 60, timeToMin(end))) } }); }
      });
    },
  });
}

// ---------- Décomposition d'une tâche (suggestions par règles, en français)
export function suggestSubtasks(title, notes = '') {
  const t = title.toLowerCase();
  // 1) étapes déjà listées dans la description
  const lines = notes.split(/\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l.length > 2);
  if (lines.length >= 2) return lines.slice(0, 10);
  // 2) énumération dans le titre
  const parts = title.split(/\s*(?:,|;| puis | et ensuite | et )\s*/i).filter((p) => p.length > 2);
  if (parts.length >= 2) return parts.map((p) => p[0].toUpperCase() + p.slice(1));
  const R = [
    [/rapport|r[ée]dig|[ée]crire|article|m[ée]moire|dossier|document|compte.rendu|pr[ée]sentation|support/, ['Rassembler les informations et sources', 'Faire le plan', 'Rédiger un premier jet', 'Relire et corriger', 'Mettre en forme', 'Envoyer ou faire valider']],
    [/devis|facture|offre|proposition commerciale/, ['Vérifier le besoin et les quantités', 'Calculer les prix et délais', 'Rédiger le document', 'Faire relire', 'Envoyer', 'Planifier une relance']],
    [/r[ée]union|s[ée]minaire|atelier|comit[ée]|conf[ée]rence/, ["Définir l'objectif et l'ordre du jour", 'Choisir la date et inviter les participants', 'Réserver la salle ou le lien visio', 'Préparer les documents', 'Animer la réunion', 'Envoyer le compte rendu']],
    [/appel|appeler|relanc|t[ée]l[ée]phon|contacter/, ['Retrouver les coordonnées et l\'historique', 'Préparer les points à aborder', 'Passer l\'appel', 'Noter le compte rendu', 'Planifier la suite']],
    [/d[ée]m[ée]nag/, ['Établir le budget et la date', 'Réserver déménageurs ou camion', 'Trier et faire les cartons', 'Changer les adresses (banque, impôts, assurances)', 'Résilier ou transférer les contrats', 'État des lieux']],
    [/recrut|embauch|entretien/, ['Définir la fiche de poste', 'Publier l\'annonce', 'Trier les candidatures', 'Mener les entretiens', 'Décider et faire la proposition']],
    [/voyage|vacances|s[ée]jour|d[ée]placement/, ['Fixer les dates et le budget', 'Réserver le transport', 'Réserver l\'hébergement', 'Vérifier les documents (identité, assurance)', 'Préparer les bagages']],
    [/site|application|appli|logiciel|d[ée]velopp/, ['Lister les besoins', 'Faire une maquette', 'Développer', 'Tester', 'Mettre en ligne', 'Recueillir les retours']],
    [/achat|acheter|commander|commande/, ['Définir le besoin et le budget', 'Comparer les offres', 'Commander', 'Suivre la livraison', 'Vérifier à réception']],
    [/impôt|imp[ôo]ts|d[ée]claration|comptab|bilan|budget/, ['Rassembler les justificatifs', 'Vérifier les montants', 'Remplir la déclaration ou le tableau', 'Faire valider si besoin', 'Envoyer et archiver']],
    [/[ée]v[ée]nement|f[êe]te|anniversaire|soir[ée]e|mariage/, ['Fixer la date, le lieu et le budget', 'Établir la liste des invités', 'Envoyer les invitations', 'Organiser repas et logistique', 'Confirmer les détails la veille']],
    [/ranger|nettoy|tri(er)?|organiser/, ['Délimiter la zone ou le périmètre', 'Trier : garder, donner, jeter', 'Ranger', 'Nettoyer', 'Évacuer ce qui part']],
  ];
  for (const [re, steps] of R) if (re.test(t)) return steps;
  return ["Clarifier l'objectif et le résultat attendu", 'Lister les étapes et ressources nécessaires', 'Réaliser la première étape', 'Avancer sur le reste', 'Vérifier le résultat et clôturer'];
}

// ---------- Récapitulatifs
export function recap(period = 'day') {
  const d0 = period === 'week' ? addDays(today(), -6) : today();
  const done = data.tasks.filter((t) => isDone(t) && t.completedAt && t.completedAt.slice(0, 10) >= d0);
  const created = data.tasks.filter((t) => (t.createdAt || '').slice(0, 10) >= d0);
  const evs = eventsInRange(d0, today());
  const overdue = overdueTasks();
  const nextDays = period === 'week' ? 7 : 1;
  const upcoming = upcomingDeadlines(nextDays === 1 ? 2 : 7).filter((x) => x.date > today());
  const postponed = topTasks().filter((t) => !isDone(t) && (t.postponedCount || 0) >= 3);
  return { period, done, created, evs, overdue, upcoming, postponed, overloaded: overloadedDays(nextDays === 1 ? 3 : 7) };
}
export function recapHTML(r) {
  const lab = r.period === 'week' ? 'ces 7 derniers jours' : "aujourd'hui";
  return `<div class="recap">
    <div class="stat-row"><div><b>${r.done.length}</b><small>terminées ${lab}</small></div><div><b>${r.created.length}</b><small>créées</small></div><div><b>${r.evs.length}</b><small>rendez-vous</small></div><div><b class="${r.overdue.length ? 'danger-text' : ''}">${r.overdue.length}</b><small>en retard</small></div></div>
    ${r.upcoming.length ? `<div class="group-label">Échéances importantes à venir</div>${r.upcoming.slice(0, 8).map((u) => `<div class="mini-row">${icon(u.kind === 'task' ? 'checklist' : 'flag', 'sm')}<b>${esc(fmtRelative(u.date))}</b> ${esc(u.title)}</div>`).join('')}` : ''}
    ${r.overloaded.length ? `<div class="group-label">Jours surchargés</div>${r.overloaded.map((o) => `<div class="mini-row">${icon('warn', 'sm')}<b>${esc(cap(fmtRelative(o.date)))}</b> ${fmtDuration(o.total)} prévues / ${fmtDuration(o.capacity)}</div>`).join('')}` : ''}
    ${r.postponed.length ? `<div class="group-label">Souvent reportées (à découper ou abandonner ?)</div>${r.postponed.slice(0, 5).map((t) => `<div class="mini-row" data-act="open-task" data-id="${esc(t.id)}">${icon('repeat', 'sm')}${esc(t.title)} <small>· ${t.postponedCount} reports</small></div>`).join('')}` : ''}
    ${r.done.length ? `<div class="group-label">Terminées</div>${r.done.slice(0, 12).map((t) => `<div class="mini-row">${icon('check', 'sm')}${esc(t.title)}</div>`).join('')}` : ''}
  </div>`;
}
