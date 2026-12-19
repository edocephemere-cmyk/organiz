// Onglet « Aujourd'hui » : tableau de bord intelligent
import { esc, icon } from '../ui.js';
import { today, addDays, fmtDateLong, fmtTime, fmtDuration, nowTime, cap, timeToMin } from '../dates.js';
import {
  tasksForDay, overdueTasks, focusTasks, isDone, eventsOn, blocksOn, conflictsOn, freeSlots, dayLoad, upcomingDeadlines, topTasks, autoSort, isFocus,
} from '../model.js';
import { taskRow, eventRow, ring, section } from '../components.js';
import { settings, setSetting } from '../settings.js';
import { data } from '../db.js';

export function renderToday() {
  const d = today(), st = settings();
  const events = eventsOn(d);
  const blocks = blocksOn(d);
  const { ids: conflictIds } = conflictsOn(d);
  const dayTasks = tasksForDay(d);
  const doneToday = topTasks().filter((t) => isDone(t) && t.completedAt && t.completedAt.slice(0, 10) === d && (t.due === d || t.scheduledDate === d || t.focusDate === d || !t.due || t.due <= d));
  const overdue = overdueTasks().sort(autoSort);
  const focus = focusTasks(d);
  const open = dayTasks.filter((t) => !isFocus(t)).sort(autoSort);
  const totalToday = new Set([...dayTasks, ...doneToday, ...focus].map((t) => t.id)).size;
  const doneCount = new Set([...doneToday, ...focus.filter(isDone)].map((t) => t.id)).size;
  const ratio = totalToday ? doneCount / totalToday : 0;
  const slots = freeSlots(d);
  const freeMin = slots.reduce((s, x) => s + x.minutes, 0);
  const load = dayLoad(d);
  const nextEvent = events.find((e) => !e.allDay && e.end > nowTime());
  const prioritaires = topTasks().filter((t) => !isDone(t) && (t.priority >= 3 || t.important) && !dayTasks.includes(t) && !overdue.includes(t) && !isFocus(t)).sort(autoSort).slice(0, 5);
  const upcoming = upcomingDeadlines(14).filter((x) => x.date > d).slice(0, 6);
  const tmr = addDays(d, 1);
  const tmrEvents = eventsOn(tmr), tmrTasks = tasksForDay(tmr);
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Bonne nuit' : hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  const hidden = new Set(st.hiddenSections);

  const S = {};
  S.progress = `<section class="card hero">
    <div class="hero-row">
      ${ring(ratio, 64, totalToday ? `${Math.round(ratio * 100)}%` : '—')}
      <div class="hero-text">
        <div class="hero-big">${totalToday ? `${doneCount} sur ${totalToday} tâche${totalToday > 1 ? 's' : ''}` : 'Journée libre de tâches'}</div>
        <div class="hero-sub">${events.length} rendez-vous · ${fmtDuration(freeMin) || '0 min'} disponibles${overdue.length ? ` · <span class="danger-text">${overdue.length} en retard</span>` : ''}</div>
        ${nextEvent ? `<div class="hero-next">${icon('clock', 'sm')}Prochain : <b>${esc(nextEvent.title)}</b> à ${esc(fmtTime(nextEvent.start))}</div>` : ''}
      </div>
    </div>
    ${load.ratio > 1 ? `<div class="alert warn">${icon('warn')}Journée surchargée : ${fmtDuration(load.total)} prévues pour ${fmtDuration(load.capacity)} disponibles. <button class="link" data-act="assistant-plan">Rééquilibrer</button></div>` : ''}
  </section>`;

  S.top3 = section('Mes 3 priorités', focus.length ? `<div class="list">${focus.map((t) => taskRow(t, { showDate: false })).join('')}</div>${focus.length < 3 ? `<button class="add-row" data-act="pick-focus">${icon('plus')}Choisir une priorité (${focus.length}/3)</button>` : ''}`
    : `<button class="add-row big" data-act="pick-focus">${icon('star')}Choisir mes 3 tâches essentielles</button>`, { icon: 'star', cls: 'focus-card' });

  const agendaItems = [
    ...events.map((e) => ({ t: e.allDay ? '00:00' : e.start, html: eventRow(e, { conflicts: conflictIds }) })),
    ...blocks.map((b) => ({ t: b.start, html: `<div class="event-row block ${conflictIds.has(b.task.id) ? 'conflict' : ''}" data-act="open-task" data-id="${esc(b.task.id)}"><div class="ev-time"><b>${esc(fmtTime(b.start))}</b><span>${esc(fmtTime(b.end))}</span></div><div class="ev-bar striped"></div><div class="ev-main"><div class="ev-title">${esc(b.task.title)}</div><div class="ev-meta">Créneau de travail${conflictIds.has(b.task.id) ? ` <span class="conflict-tag">${icon('warn', 'sm')}Conflit</span>` : ''}</div></div></div>` })),
  ].sort((a, b) => a.t.localeCompare(b.t));
  S.agenda = section('Agenda du jour', agendaItems.length ? `<div class="list">${agendaItems.map((x) => x.html).join('')}</div>` : '', { icon: 'calendar', count: events.length || null, empty: 'Aucun rendez-vous aujourd\'hui', action: `<button class="icon-btn" data-act="new-event" aria-label="Nouveau rendez-vous">${icon('plus')}</button>` });

  S.overdue = overdue.length ? section('En retard', `<div class="list">${overdue.slice(0, 8).map((t) => taskRow(t)).join('')}</div>${overdue.length > 8 ? `<button class="add-row" data-nav="tasks" data-list="overdue">Voir les ${overdue.length}</button>` : ''}`,
    { icon: 'warn', cls: 'danger-card', count: overdue.length, action: `<button class="btn-text small" data-act="replan-overdue">Replanifier</button>` }) : '';

  S.today = section('À faire aujourd\'hui', open.length ? `<div class="list">${open.map((t) => taskRow(t, { showDate: false })).join('')}</div>` : '', {
    icon: 'checklist', count: open.length || null,
    empty: dayTasks.length || doneToday.length ? 'Tout est fait pour aujourd\'hui 🎉' : 'Rien de prévu. Ajoutez une tâche avec le bouton +',
    action: `<button class="icon-btn" data-act="new-task-today" aria-label="Nouvelle tâche aujourd'hui">${icon('plus')}</button>`,
  }) + (doneToday.length ? `<details class="done-fold"><summary>${doneToday.length} terminée${doneToday.length > 1 ? 's' : ''} aujourd'hui</summary><div class="list">${doneToday.map((t) => taskRow(t, { showDate: false })).join('')}</div></details>` : '');

  S.priority = prioritaires.length ? section('Prioritaires à venir', `<div class="list">${prioritaires.map((t) => taskRow(t)).join('')}</div>`, { icon: 'flag' }) : '';

  S.upcoming = upcoming.length ? section('Prochaines échéances', `<div class="list compact">${upcoming.map((u) => `<div class="deadline" data-act="${u.kind === 'task' ? 'open-task' : 'open-project'}" data-id="${esc(u.ref.id)}">
      <span class="dl-date">${esc(cap(relShort(u.date)))}</span>
      <span class="dl-icon">${icon(u.kind === 'task' ? 'checklist' : u.kind === 'milestone' ? 'milestone' : 'folder')}</span>
      <span class="dl-title">${esc(u.title)}${u.kind === 'milestone' ? `<small> · ${esc(u.ref.name)}</small>` : ''}</span></div>`).join('')}</div>`, { icon: 'flag' }) : '';

  S.slots = section('Créneaux disponibles', slots.length ? `<div class="slots">${slots.map((s) => `<button class="slot" data-act="fill-slot" data-start="${s.start}" data-end="${s.end}"><b>${esc(fmtTime(s.start))} – ${esc(fmtTime(s.end))}</b><span>${esc(fmtDuration(s.minutes))}</span></button>`).join('')}</div>` : '', { icon: 'clock', empty: 'Plus de créneau libre sur vos heures de travail' });

  S.tomorrow = section(`Demain · ${fmtDateLong(tmr)}`, (tmrEvents.length || tmrTasks.length) ? `<div class="list compact">${tmrEvents.slice(0, 4).map((e) => `<div class="mini-row" data-act="open-event" data-id="${esc(e.id)}" data-date="${tmr}">${icon('calendar', 'sm')}<b>${e.allDay ? 'Journée' : esc(fmtTime(e.start))}</b> ${esc(e.title)}</div>`).join('')}${tmrTasks.slice(0, 4).map((t) => `<div class="mini-row" data-act="open-task" data-id="${esc(t.id)}">${icon('checklist', 'sm')}${esc(t.title)}</div>`).join('')}${tmrEvents.length + tmrTasks.length > 8 ? `<div class="hint">et ${tmrEvents.length + tmrTasks.length - 8} autres…</div>` : ''}</div>` : '', { icon: 'sun', empty: 'Rien de prévu demain pour l\'instant' });

  // Résumé du matin / bilan du soir
  const now = nowTime();
  let brief = '';
  if (st.morningBrief && now >= st.morningTime && now < '12:00' && st.lastMorning !== d) {
    brief = `<section class="card brief"><div class="card-head"><h3>${icon('sun')}Résumé du matin</h3><button class="icon-btn" data-act="dismiss-brief" data-k="lastMorning" aria-label="Fermer">${icon('close')}</button></div>
      <p>${esc(greet)} ! Aujourd'hui : <b>${events.length}</b> rendez-vous, <b>${dayTasks.length}</b> tâche${dayTasks.length > 1 ? 's' : ''}${overdue.length ? `, <b class="danger-text">${overdue.length}</b> en retard` : ''}, ${esc(fmtDuration(freeMin) || '0 min')} de temps libre.</p>
      ${!focus.length ? `<button class="btn small" data-act="pick-focus">${icon('star')}Choisir mes 3 priorités</button>` : ''}
      ${st.assistant ? `<button class="btn ghost small" data-act="assistant-plan">${icon('sparkle')}Proposer un planning</button>` : ''}</section>`;
  } else if (st.eveningReview && now >= st.eveningTime && st.lastEvening !== d) {
    const left = dayTasks.filter((t) => !isDone(t));
    brief = `<section class="card brief"><div class="card-head"><h3>${icon('moon')}Bilan de la journée</h3><button class="icon-btn" data-act="dismiss-brief" data-k="lastEvening" aria-label="Fermer">${icon('close')}</button></div>
      <p><b>${doneCount}</b> tâche${doneCount > 1 ? 's' : ''} terminée${doneCount > 1 ? 's' : ''}${left.length ? `, <b>${left.length}</b> restante${left.length > 1 ? 's' : ''}` : ' — tout est fait, bravo !'}. Demain : ${tmrEvents.length} rendez-vous, ${tmrTasks.length} tâche${tmrTasks.length > 1 ? 's' : ''}.</p>
      ${left.length ? `<button class="btn small" data-act="replan-left">${icon('arrowR')}Reporter le reste…</button>` : ''}</section>`;
  }

  const order = st.todaySections.filter((k) => !hidden.has(k) && S[k] !== undefined);
  return `<header class="page-head">
      <div><div class="eyebrow">${esc(cap(fmtDateLong(d)))}</div><h1>${esc(greet)}</h1></div>
      <div class="head-actions"><button class="icon-btn round" data-act="search" aria-label="Rechercher">${icon('search')}</button>${st.assistant ? `<button class="icon-btn round" data-act="assistant" aria-label="Assistant">${icon('sparkle')}</button>` : ''}</div>
    </header>
    ${brief}
    ${order.map((k) => S[k]).join('')}
    <button class="add-row subtle" data-act="customize-today">${icon('gear')}Personnaliser cet écran</button>`;
}
function relShort(iso) {
  const n = Math.round((new Date(iso) - new Date(today())) / 86400000);
  if (n === 1) return 'demain'; if (n < 7) return `dans ${n} j`;
  return iso.slice(8, 10) + '/' + iso.slice(5, 7);
}
