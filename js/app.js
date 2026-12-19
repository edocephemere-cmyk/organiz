// Point d'entrée : navigation, rendu, actions.
import * as db from './db.js';
import { data, put, remove, uid, get, putFile, deleteFile } from './db.js';
import { esc, icon, $, $$, toast, actionMenu, confirmBox, promptBox, openSheet, enableSwipe, closeAllSheets, topSheet } from './ui.js';
import { today, addDays, addMonths, fmtDateLong, minToTime, timeToMin, fmtDuration, fmtRelative, cap } from './dates.js';
import { settings, setSetting } from './settings.js';
import { renderToday } from './views/today.js';
import { renderTasks, mountTasks, GROUPS } from './views/tasks.js';
import { renderAgenda, mountAgenda } from './views/agenda.js';
import { renderProjects, mountProjects } from './views/projects.js';
import { renderMore, mountMore } from './views/more.js';
import { openTaskEditor, openEventEditor, openProjectEditor, openNoteEditor, taskMenu, completeWithUndo, postponeMenu, pickDate, openAttachment } from './forms.js';
import { openQuickAdd, openSearch, openFilter, openFocusPicker, openCustomizeToday, addMenu } from './sheets.js';
import { saveTask, isDone, overdueTasks, tasksForDay, COLORS, PROJECT_STATUSES, newTask } from './model.js';
import { startReminderLoop, askPermission, isStandalone } from './notify.js';
import { initLock } from './lock.js';

const ui = {
  tab: 'today',
  tasks: { list: 'today', mode: 'list', filter: {} },
  agenda: { date: today() },
  projects: { project: null, projView: 'list', projTab: 'tasks', projFilter: 'active' },
  more: { morePage: null },
};
const TABS = [
  { v: 'today', label: "Aujourd'hui", icon: 'today' },
  { v: 'agenda', label: 'Agenda', icon: 'calendar' },
  { v: 'tasks', label: 'Tâches', icon: 'checklist' },
  { v: 'projects', label: 'Projets', icon: 'folder' },
  { v: 'more', label: 'Plus', icon: 'more' },
];

// ---------- Thème
export function applyTheme() {
  const st = settings();
  const dark = st.theme === 'dark' || (st.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.text = st.textSize;
  document.documentElement.style.setProperty('--accent', st.accent);
  $('meta[name="theme-color"]').setAttribute('content', dark ? '#0f1115' : '#f5f6f8');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------- Rendu
let disposeView = null;
let pending = false;
function render() {
  const view = $('#view');
  const ae = document.activeElement;
  if (ae && view.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && ae.type !== 'checkbox') { pending = true; return; }
  pending = false;
  if (disposeView) { disposeView(); disposeView = null; }
  const y = window.scrollY;
  const html = ui.tab === 'today' ? renderToday() : ui.tab === 'tasks' ? renderTasks(ui.tasks) : ui.tab === 'agenda' ? renderAgenda(ui.agenda) : ui.tab === 'projects' ? renderProjects(ui.projects) : renderMore(ui.more);
  const fresh = document.createElement('div');
  fresh.className = 'view-inner'; fresh.innerHTML = html;
  view.replaceChildren(fresh);
  if (ui.tab === 'tasks') disposeView = mountTasks(fresh, ui.tasks);
  if (ui.tab === 'agenda') disposeView = mountAgenda(fresh, ui.agenda, agendaActions);
  if (ui.tab === 'projects') disposeView = mountProjects(fresh, ui.projects);
  if (ui.tab === 'more') disposeView = mountMore(fresh, ui.more, { applyTheme });
  window.scrollTo(0, y);
  $$('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  const inbox = data.tasks.filter((t) => !t.parentId && !isDone(t) && !t.due && !t.scheduledDate && !t.projectId).length;
  const badge = $('#tabbar [data-tab="tasks"] .badge'); badge.textContent = inbox || ''; badge.hidden = !inbox;
  const od = overdueTasks().length; const b2 = $('#tabbar [data-tab="today"] .badge'); b2.textContent = od || ''; b2.hidden = !od;
}
document.addEventListener('focusout', () => setTimeout(() => { if (pending) render(); }, 50));

function go(tab, opts = {}) {
  const same = ui.tab === tab;
  ui.tab = tab;
  if (tab === 'projects' && 'project' in opts) ui.projects.project = opts.project;
  if (tab === 'tasks' && opts.list) { ui.tasks.list = opts.list; ui.tasks.filter = {}; }
  if (tab === 'more' && 'page' in opts) ui.more.morePage = opts.page;
  if (same && !Object.keys(opts).length) { // second appui : retour à la racine
    if (tab === 'projects') ui.projects.project = null;
    if (tab === 'more') ui.more.morePage = null;
    if (tab === 'agenda') ui.agenda.date = today();
  }
  render(); window.scrollTo(0, 0);
}
window.addEventListener('nav', (e) => go(e.detail.tab, e.detail));
window.addEventListener('settings', () => { applyTheme(); render(); });
window.addEventListener('open-event', (e) => { const ev = get('events', e.detail.id); if (ev) openEventEditor(ev, { occDate: e.detail.date }); });

// ---------- Agenda : création et déplacement
const agendaActions = {
  createAt(date, time) {
    actionMenu(`${cap(fmtDateLong(date))} · ${time.replace(':', ' h ')}`, [
      { label: 'Nouveau rendez-vous', icon: 'calendar', run: () => openEventEditor(null, { defaults: { date, start: time, end: minToTime(Math.min(1439, timeToMin(time) + settings().defaultEventMinutes)) } }) },
      { label: 'Bloquer un créneau de travail', icon: 'clock', run: async () => { const { fillSlot } = await import('./assistant.js'); fillSlot(date, time, minToTime(Math.min(1439, timeToMin(time) + 60))); } },
      { label: 'Nouvelle tâche à cette heure', icon: 'checklist', run: () => openTaskEditor(null, { due: date, time }) },
    ]);
  },
  openEvent(id, date) { const e = get('events', id); if (e) openEventEditor(e, { occDate: date }); },
  openTask(id) { const t = get('tasks', id); if (t) openTaskEditor(t); },
  async moveItem(kind, id, fromDate, toDate, start) {
    if (kind === 'event') {
      const e = get('events', id); if (!e) return;
      const len = timeToMin(e.end) - timeToMin(e.start);
      const end = minToTime(Math.min(1439, timeToMin(start) + len));
      if (e.recurrence) {
        const c = await actionMenu('Déplacer un rendez-vous récurrent', [{ label: 'Cette occurrence seulement', v: 'one' }, { label: 'Toute la série', v: 'all' }]);
        if (!c) { render(); return; }
        if (c.v === 'one') {
          e.exceptions = [...(e.exceptions || []), fromDate]; await put('events', e);
          await put('events', { ...e, id: uid(), date: toDate, start, end, recurrence: null, exceptions: [], createdAt: null });
          toast(`Déplacé à ${start.replace(':', ' h ')}`); return;
        }
        const before = { ...e }; e.start = start; e.end = end; await put('events', e);
        toast('Série déplacée', { label: 'Annuler', run: () => put('events', before) }); return;
      }
      const before = { ...e }; e.date = toDate; e.start = start; e.end = end; await put('events', e);
      toast(`Déplacé ${toDate !== fromDate ? fmtRelative(toDate).toLowerCase() + ' ' : ''}à ${start.replace(':', ' h ')}`, { label: 'Annuler', run: () => put('events', before) });
    } else {
      const t = get('tasks', id); if (!t) return;
      const before = JSON.parse(JSON.stringify(t));
      if (kind === 'task') { t.due = toDate; t.time = start; }
      else { t.scheduledDate = toDate; t.scheduledTime = start; if (!t.duration) t.duration = settings().defaultDuration; }
      await saveTask(t);
      toast(kind === 'task' ? `Échéance à ${start.replace(':', ' h ')}` : `Créneau planifié à ${start.replace(':', ' h ')}`, { label: 'Annuler', run: () => put('tasks', before) });
    }
  },
};

// ---------- Actions délégées
async function handleAction(el, e) {
  const a = el.dataset.act, id = el.dataset.id;
  const task = id ? get('tasks', id) : null;
  switch (a) {
    case 'toggle-task': if (task) { el.classList.add('pop'); await completeWithUndo(task); } break;
    case 'open-task': if (task) openTaskEditor(task); break;
    case 'task-menu': if (task) taskMenu(task); break;
    case 'open-event': { const ev = get('events', id); if (ev) openEventEditor(ev, { occDate: el.dataset.date }); break; }
    case 'open-project': closeAllSheets(); go('projects', { project: id }); break;
    case 'close-project': ui.projects.project = null; render(); break;
    case 'edit-project': openProjectEditor(get('projects', id)); break;
    case 'new-project': openProjectEditor(null, (p) => go('projects', { project: p.id })); break;
    case 'proj-filter': ui.projects.projFilter = el.dataset.v; render(); break;
    case 'proj-status': {
      const p = get('projects', ui.projects.project);
      const r = await actionMenu('Statut du projet', PROJECT_STATUSES.map((s) => ({ label: s.label, v: s.v })));
      if (r) { p.status = r.v; await put('projects', p); }
      break;
    }
    case 'add-ms': case 'edit-ms': {
      const p = get('projects', ui.projects.project);
      const ms = a === 'edit-ms' ? p.milestones.find((m) => m.id === id) : { id: uid(), title: '', date: null, done: false };
      openSheet({
        title: a === 'add-ms' ? 'Nouvelle étape clé' : 'Étape clé', right: '<button class="btn-text strong" data-ok>OK</button>',
        body: `<div class="form"><input class="input title-input" id="ms-t" value="${esc(ms.title)}" placeholder="Ex. : Livraison de la maquette"><label class="row-field">${icon('calendar')}<span>Date</span><input class="input" type="date" id="ms-d" value="${esc(ms.date || '')}"></label>${a === 'edit-ms' ? `<button class="btn ghost danger" data-delms>${icon('trash')}Supprimer l'étape</button>` : ''}</div>`,
        onMount(api) {
          setTimeout(() => $('#ms-t', api.el).focus(), 250);
          $('[data-ok]', api.el).onclick = async () => {
            ms.title = $('#ms-t', api.el).value.trim(); ms.date = $('#ms-d', api.el).value || null;
            if (!ms.title) { toast('Le titre est obligatoire'); return; }
            if (a === 'add-ms') p.milestones = [...(p.milestones || []), ms];
            await put('projects', p); api.close();
          };
          const d = $('[data-delms]', api.el);
          if (d) d.onclick = async () => { p.milestones = p.milestones.filter((m) => m.id !== id); data.tasks.filter((t) => t.milestoneId === id).forEach((t) => { t.milestoneId = null; saveTask(t); }); await put('projects', p); api.close(); };
        },
      });
      break;
    }
    case 'toggle-ms': { const p = get('projects', ui.projects.project); const m = p.milestones.find((x) => x.id === id); m.done = !m.done; await put('projects', p); break; }
    case 'new-task-project': openQuickAdd({ projectId: ui.projects.project, status: el.dataset.status }); break;
    case 'new-note-project': openNoteEditor(null, { projectId: ui.projects.project }); break;
    case 'open-note': { const n = get('notes', id); if (n) openNoteEditor(n); break; }
    case 'new-note': openNoteEditor(null); break;
    case 'open-att': openAttachment(id); break;
    case 'del-proj-att': {
      const p = get('projects', ui.projects.project);
      if (await confirmBox('Supprimer ce document ?')) { p.attachments = p.attachments.filter((x) => x.id !== id); await deleteFile(id); await put('projects', p); }
      break;
    }
    case 'search': openSearch(); break;
    case 'assistant': go('more', { page: 'assistant' }); break;
    case 'assistant-plan': { const { openDayPlanner } = await import('./assistant.js'); openDayPlanner(today()); break; }
    case 'assistant-plan-tomorrow': { const { openDayPlanner } = await import('./assistant.js'); openDayPlanner(addDays(today(), 1)); break; }
    case 'replan-overdue': { const { openReplan } = await import('./assistant.js'); openReplan(overdueTasks(), 'Replanifier les tâches en retard'); break; }
    case 'replan-left': { const { openReplan } = await import('./assistant.js'); openReplan(tasksForDay(today()).filter((t) => !isDone(t)), 'Reporter le reste'); setSetting('lastEvening', today()); break; }
    case 'assist-overload': {
      const { overloadedDays } = await import('./assistant.js'); const o = overloadedDays(14);
      openSheet({ title: 'Jours surchargés', body: `<div class="form">${o.length ? o.map((x) => `<button class="slot wide" data-d="${x.date}"><b>${esc(cap(fmtDateLong(x.date)))}</b><span>${fmtDuration(x.total)} prévues / ${fmtDuration(x.capacity)} · ${Math.round(x.ratio * 100)} %</span></button>`).join('') + '<p class="hint">Touchez un jour pour l\'ouvrir dans l\'agenda.</p>' : '<div class="empty">Aucun jour surchargé sur les 14 prochains jours 👍</div>'}</div>`, onMount(api) { api.el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-d]'); if (b) { api.close(); ui.agenda.date = b.dataset.d; setSetting('agendaMode', 'day'); go('agenda'); } }); } });
      break;
    }
    case 'assist-recap': {
      const { recap, recapHTML } = await import('./assistant.js');
      const p = el.dataset.p; openSheet({ title: p === 'week' ? 'Récapitulatif de la semaine' : 'Récapitulatif du jour', full: true, body: `<div class="form">${recapHTML(recap(p))}</div>` });
      break;
    }
    case 'pick-focus': openFocusPicker(); break;
    case 'customize-today': openCustomizeToday(); break;
    case 'dismiss-brief': setSetting(el.dataset.k, today()); render(); break;
    case 'new-event': openEventEditor(null, { defaults: { date: today(), start: nextQuarter(), end: minToTime(Math.min(1439, timeToMin(nextQuarter()) + 60)) } }); break;
    case 'new-event-on': openEventEditor(null, { defaults: { date: el.dataset.date } }); break;
    case 'new-task-today': openQuickAdd({ date: today() }); break;
    case 'fill-slot': { const { fillSlot } = await import('./assistant.js'); fillSlot(today(), el.dataset.start, el.dataset.end); break; }
    // Tâches
    case 'set-list': ui.tasks.list = el.dataset.v; ui.tasks.filter = {}; render(); break;
    case 'choose-group': { const r = await actionMenu('Grouper par', GROUPS.map((g) => ({ label: g.label, v: g.v }))); if (r) { setSetting('tasksGroup', r.v); render(); } break; }
    case 'toggle-sort': setSetting('tasksSort', settings().tasksSort === 'manual' ? 'auto' : 'manual'); toast(settings().tasksSort === 'manual' ? 'Classement manuel : maintenez la poignée pour déplacer' : 'Classement automatique (retard, priorité, échéance)'); render(); break;
    case 'open-filter': openFilter(ui.tasks.filter, (f, list) => { ui.tasks.filter = f; if (list) ui.tasks.list = list; render(); }); break;
    case 'clear-filter': ui.tasks.filter = {}; render(); break;
    case 'toggle-matrix': ui.tasks.mode = ui.tasks.mode === 'matrix' ? 'list' : 'matrix'; render(); break;
    case 'edit-view': { const v = data.views.find((x) => 'view:' + x.id === ui.tasks.list); if (v) openFilter(v.filter, (f, list) => { if (list) ui.tasks.list = list; render(); }, v); break; }
    case 'clear-history': {
      const old = data.tasks.filter((t) => isDone(t) && t.completedAt && t.completedAt.slice(0, 10) < addDays(today(), -90));
      if (!old.length) { toast('Aucune tâche terminée depuis plus de 90 jours'); break; }
      if (await confirmBox(`Supprimer ${old.length} tâche${old.length > 1 ? 's' : ''} terminée${old.length > 1 ? 's' : ''} depuis plus de 90 jours ?`)) { for (const t of old) await remove('tasks', t.id); toast('Historique nettoyé'); }
      break;
    }
    // Agenda
    case 'ag-prev': case 'ag-next': {
      const dir = a === 'ag-next' ? 1 : -1; const m = settings().agendaMode;
      ui.agenda.date = m === 'month' ? addMonths(ui.agenda.date, dir) : addDays(ui.agenda.date, m === 'week' ? 7 * dir : m === 'list' ? 30 * dir : dir);
      render(); break;
    }
    case 'ag-today': ui.agenda.date = today(); render(); break;
    case 'ag-goto': ui.agenda.date = el.dataset.date; render(); break;
    case 'ag-day': ui.agenda.date = el.dataset.date; setSetting('agendaMode', 'day'); render(); break;
    case 'ag-pick': { const d = await pickDate('Aller au', ui.agenda.date); if (d) { ui.agenda.date = d; render(); } break; }
    case 'ag-more': ui.agenda.listDays = (ui.agenda.listDays || 60) + 60; render(); break;
    case 'ag-toggle-tasks': setSetting('agendaShowTasks', !settings().agendaShowTasks); toast(settings().agendaShowTasks ? 'Tâches affichées dans l\'agenda' : 'Tâches masquées dans l\'agenda'); render(); break;
    // Plus
    case 'more-page': ui.more.morePage = el.dataset.v; render(); window.scrollTo(0, 0); break;
    case 'more-back': ui.more.morePage = null; render(); break;
    case 'new-cat': case 'edit-cat': {
      const c = a === 'edit-cat' ? get('categories', id) : { id: uid(), name: '', color: COLORS[data.categories.length % COLORS.length] };
      openSheet({
        title: a === 'new-cat' ? 'Nouvelle catégorie' : 'Catégorie', right: '<button class="btn-text strong" data-ok>OK</button>',
        body: `<div class="form"><input class="input title-input" id="cat-n" value="${esc(c.name)}" placeholder="Ex. : Administratif, Clients, Maison"><div class="color-pick">${COLORS.map((x) => `<button type="button" class="${c.color === x ? 'on' : ''}" data-color="${x}" style="background:${x}"></button>`).join('')}</div>${a === 'edit-cat' ? `<button class="btn ghost danger" data-delc>${icon('trash')}Supprimer</button>` : ''}</div>`,
        onMount(api) {
          $('.color-pick', api.el).onclick = (ev) => { const b = ev.target.closest('[data-color]'); if (!b) return; $$('.color-pick button', api.el).forEach((x) => x.classList.toggle('on', x === b)); };
          $('[data-ok]', api.el).onclick = async () => { c.name = $('#cat-n', api.el).value.trim(); if (!c.name) return; c.color = $('.color-pick .on', api.el)?.dataset.color || c.color; await put('categories', c); api.close(); };
          const dc = $('[data-delc]', api.el); if (dc) dc.onclick = async () => { for (const t of data.tasks.filter((x) => x.categoryId === c.id)) { t.categoryId = null; await saveTask(t); } await remove('categories', c.id); api.close(); };
        },
      });
      break;
    }
    case 'tag-menu': {
      const g = el.dataset.tag;
      const r = await actionMenu(`#${g}`, [{ label: 'Voir les tâches', v: 'see', icon: 'list' }, { label: 'Renommer', v: 'ren', icon: 'edit' }, { label: 'Supprimer de toutes les tâches', v: 'del', icon: 'trash', danger: true }]);
      if (!r) break;
      if (r.v === 'see') { ui.tasks.list = 'all'; ui.tasks.filter = { tag: g }; go('tasks'); }
      if (r.v === 'ren') { const n = await promptBox('Nouveau nom', g); if (n) for (const t of data.tasks.filter((x) => (x.tags || []).includes(g))) { t.tags = [...new Set(t.tags.map((x) => (x === g ? n.replace(/^#/, '') : x)))]; await saveTask(t); } }
      if (r.v === 'del') for (const t of data.tasks.filter((x) => (x.tags || []).includes(g))) { t.tags = t.tags.filter((x) => x !== g); await saveTask(t); }
      break;
    }
    case 'backup': { const io = await import('./io.js'); const json = await io.backupJSON(true); await io.shareOrDownload(json, io.backupFilename(), 'application/json'); render(); break; }
    case 'export': {
      const io = await import('./io.js'); const v = el.dataset.v;
      if (v === 'csv-tasks') io.shareOrDownload(io.csvTasks(), `organiz-taches-${today()}.csv`, 'text/csv');
      if (v === 'csv-projects') io.shareOrDownload(io.csvProjects(), `organiz-projets-${today()}.csv`, 'text/csv');
      if (v === 'ics') io.shareOrDownload(io.icsAll(), `organiz-agenda-${today()}.ics`, 'text/calendar');
      break;
    }
    case 'reset-all': {
      if (!(await confirmBox('Effacer définitivement toutes les données de cet appareil ?', 'Tout effacer'))) break;
      const txt = await promptBox('Tapez EFFACER pour confirmer'); if (txt !== 'EFFACER') { toast('Annulé'); break; }
      await db.replaceAll({}); const files = await db.allFiles(); for (const f of files) await deleteFile(f.id); toast('Toutes les données ont été effacées'); break;
    }
    case 'ask-notif': {
      if (!isStandalone() && /iPhone|iPad/.test(navigator.userAgent)) { toast("Installez d'abord l'app sur l'écran d'accueil (Plus → Installer)"); break; }
      const r = await askPermission(); toast(r === 'granted' ? 'Notifications autorisées' : r === 'unsupported' ? 'Notifications non disponibles sur ce navigateur' : 'Notifications refusées (modifiable dans Réglages iPhone)'); render(); break;
    }
    case 'change-pin': { const { setupPin } = await import('./views/more.js'); await setupPin(); break; }
    case 'setup-bio': { const { registerBiometric, biometricAvailable } = await import('./lock.js'); if (!(await biometricAvailable())) { toast('Face ID / Touch ID indisponible ici'); break; } try { await registerBiometric(); toast('Face ID / Touch ID activé'); render(); } catch (err) { toast('Activation annulée'); } break; }
    default: break;
  }
}
const nextQuarter = () => minToTime(Math.min(23 * 60, Math.ceil((new Date().getHours() * 60 + new Date().getMinutes() + 1) / 15) * 15));

document.addEventListener('click', (e) => {
  const seg = e.target.closest('[data-seg]');
  if (seg) {
    const v = seg.dataset.v, n = seg.dataset.seg;
    if (n === 'agmode') { setSetting('agendaMode', v); render(); }
    if (n === 'projtab') { ui.projects.projTab = v; render(); }
    if (n === 'projview') { ui.projects.projView = v; render(); }
    if (n === 'set-theme') { setSetting('theme', v); applyTheme(); render(); }
    return;
  }
  const nav = e.target.closest('[data-nav]');
  if (nav) { closeAllSheets(); go(nav.dataset.nav, nav.dataset.list ? { list: nav.dataset.list } : {}); return; }
  const el = e.target.closest('[data-act]');
  if (el) { e.preventDefault(); handleAction(el, e); }
});
document.addEventListener('change', async (e) => {
  if (e.target.matches('[data-proj-file]')) {
    const p = get('projects', ui.projects.project);
    for (const f of e.target.files) { if (f.size > 25 * 1024 * 1024) { toast(`${f.name} : trop volumineux (25 Mo max)`); continue; } const meta = await putFile(f, p.id); p.attachments = [...(p.attachments || []), meta]; }
    await put('projects', p); toast('Document ajouté');
  }
});

// ---------- Squelette
function shell() {
  document.body.innerHTML = `
    <main id="view" class="view"></main>
    <button id="fab" aria-label="Ajouter">${icon('plus')}</button>
    <nav id="tabbar">${TABS.map((t) => `<button data-tab="${t.v}" aria-label="${t.label}">${icon(t.icon)}<span>${t.label}</span><i class="badge" hidden></i></button>`).join('')}</nav>
    <div id="sheets"></div><div id="toast" role="status" aria-live="polite"></div><div id="banner" role="alert"></div><div id="lock" hidden></div>`;
  $('#tabbar').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
  const fab = $('#fab'); let lp = null, long = false;
  const ctx = () => (ui.tab === 'projects' && ui.projects.project ? { projectId: ui.projects.project } : ui.tab === 'agenda' ? { date: ui.agenda.date } : {});
  fab.addEventListener('pointerdown', () => { long = false; lp = setTimeout(() => { long = true; addMenu({ task: ctx().projectId ? { projectId: ctx().projectId } : {}, event: ui.tab === 'agenda' ? { date: ui.agenda.date } : {} }); }, 450); });
  fab.addEventListener('pointerup', () => clearTimeout(lp)); fab.addEventListener('pointerleave', () => clearTimeout(lp));
  fab.addEventListener('click', () => { if (long) return; openQuickAdd(ctx()); });
  fab.addEventListener('contextmenu', (e) => e.preventDefault());
  enableSwipe($('#view'), async (row, dir) => {
    const t = get('tasks', row.dataset.id); if (!t) return;
    if (dir === 'right') completeWithUndo(t); else postponeMenu(t);
  });
}

async function boot() {
  applyTheme();
  shell();
  try { await db.init(); } catch (e) {
    $('#view').innerHTML = `<div class="empty-state">${icon('warn')}<h3>Stockage indisponible</h3><p>Le navigateur bloque le stockage local (navigation privée ?). Ouvrez Organiz dans Safari en mode normal.</p></div>`; return;
  }
  db.onChange(render);
  render();
  initLock();
  startReminderLoop();
  if (!settings().onboarded) welcome();
  // Raccourcis Siri / liens : ?add=texte ou ?tab=agenda
  const q = new URLSearchParams(location.search);
  if (q.get('add')) openQuickAdd({ text: q.get('add') });
  if (q.get('tab') && TABS.some((t) => t.v === q.get('tab'))) go(q.get('tab'));
  if (q.get('add') || q.get('tab')) history.replaceState(null, '', location.pathname);
  setInterval(() => { if (!topSheet()) render(); }, 60000); // rafraîchit l'heure, les retards…
  let lastDay = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && lastDay !== today()) { lastDay = today(); ui.agenda.date = today(); render(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

function welcome() {
  openSheet({
    title: 'Bienvenue', left: '<span></span>', right: '<button class="btn-text strong" data-go>Commencer</button>',
    body: `<div class="form welcome">
      <div class="wl-logo">${icon('check')}</div>
      <h2>Organiz</h2><p class="muted">Vos tâches, rendez-vous et projets au même endroit. Vos données restent sur votre iPhone, sans compte.</p>
      <div class="wl-item">${icon('plus')}<div><b>Le bouton +</b><small>Tapez ou dictez « Appeler le comptable lundi à 10 h ». Appui long pour plus d'options.</small></div></div>
      <div class="wl-item">${icon('arrowR')}<div><b>Balayez une tâche</b><small>Vers la droite pour la terminer, vers la gauche pour la reporter.</small></div></div>
      <div class="wl-item">${icon('star')}<div><b>3 priorités par jour</b><small>Choisissez l'essentiel, chaque matin.</small></div></div>
      <div class="wl-item">${icon('calplus')}<div><b>Rappels garantis</b><small>« Ajouter au Calendrier iPhone » dans une tâche ou un rendez-vous.</small></div></div>
      <label class="row-field toggle"><span>Ajouter quelques exemples pour découvrir</span><input type="checkbox" id="wl-demo" checked><i></i></label>
    </div>`,
    onMount(api) {
      $('[data-go]', api.el).onclick = async () => {
        setSetting('onboarded', true);
        if ($('#wl-demo', api.el).checked) await seedDemo();
        api.close();
      };
    },
  });
}
async function seedDemo() {
  const d = today();
  const p = { id: uid(), name: 'Lancement site web', description: 'Refonte du site vitrine', color: '#3B5BDB', start: d, due: addDays(d, 30), status: 'active', kind: 'pro', milestones: [{ id: uid(), title: 'Maquettes validées', date: addDays(d, 7), done: false }, { id: uid(), title: 'Mise en ligne', date: addDays(d, 30), done: false }], notes: '', attachments: [], order: 1 };
  await put('projects', p);
  const T = (o) => newTask(o);
  const tasks = [
    T({ title: 'Envoyer le devis à Paul', due: d, time: '17:00', priority: 3, important: true, duration: 30, reminders: [30], focusDate: d, focusOrder: 1 }),
    T({ title: 'Relire le contrat fournisseur', due: d, duration: 45, priority: 2, tags: ['admin'] }),
    T({ title: 'Rédiger le cahier des charges', due: addDays(d, 2), duration: 120, projectId: p.id, important: true, priority: 2 }),
    T({ title: 'Choisir la palette de couleurs', due: addDays(d, 5), duration: 30, projectId: p.id, status: 'doing' }),
    T({ title: 'Relancer Sophie', due: addDays(d, 3), duration: 10, tags: ['appel'] }),
    T({ title: 'Acheter des cartouches d\'encre' }),
    T({ title: 'Faire du sport', due: [1, 3, 5].includes(new Date().getDay()) ? d : addDays(d, [1, 3, 5].map((w) => (w - new Date().getDay() + 7) % 7).filter((x) => x > 0).sort((a, b) => a - b)[0]), time: '07:30', recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 3, 5] }, duration: 45 }),
    T({ title: 'Payer la facture d\'électricité', due: addDays(d, -1), priority: 2 }),
  ];
  for (const t of tasks) await saveTask(t);
  await saveTask(newTask({ title: 'Lister les pages', parentId: tasks[2].id, projectId: p.id }));
  await saveTask(newTask({ title: 'Valider avec le client', parentId: tasks[2].id, projectId: p.id }));
  const E = (o) => ({ id: uid(), title: '', date: d, start: '10:00', end: '11:00', allDay: false, location: '', participants: '', notes: '', link: '', reminders: [15], recurrence: null, exceptions: [], projectId: null, color: null, ...o });
  await put('events', E({ title: 'Réunion client', start: '14:00', end: '15:00', recurrence: { freq: 'weekly', interval: 1, weekdays: [new Date().getDay()] }, location: 'Bureau', participants: 'Marc, Julie' }));
  await put('events', E({ title: 'Point équipe (visio)', start: '09:30', end: '10:00', link: 'https://meet.example.com/equipe', date: addDays(d, 1) }));
  await put('events', E({ title: 'Déjeuner avec Marc', start: '12:30', end: '13:30', date: addDays(d, 2), location: 'Le Bistrot' }));
  await put('notes', { id: uid(), title: 'Idées pour le site', body: '- Page témoignages\n- Formulaire de contact simplifié\n- Blog', projectId: p.id, pinned: true });
  await put('categories', { id: uid(), name: 'Administratif', color: '#868E96' });
  await put('categories', { id: uid(), name: 'Clients', color: '#0CA678' });
}

boot();
