// Onglet « Tâches » : listes intelligentes, regroupements, matrice d'Eisenhower, filtres, vues enregistrées.
import { esc, icon, $, $$ } from '../ui.js';
import { today, addDays, fmtRelative, fmtDateLong, cap, fmtDuration } from '../dates.js';
import { data, put } from '../db.js';
import {
  topTasks, isDone, isOverdue, inboxTasks, autoSort, manualSort, applyFilter, filterIsEmpty, eisenhowerQuadrant, projectById, categoryById, PRIORITIES, STATUSES, saveTask, plannedOn,
} from '../model.js';
import { taskRow, emptyState, segmented } from '../components.js';
import { settings, setSetting } from '../settings.js';
import { makeDraggable } from '../drag.js';

export const LISTS = [
  { v: 'inbox', label: 'Boîte de réception', icon: 'inbox' },
  { v: 'today', label: "Aujourd'hui", icon: 'today' },
  { v: 'upcoming', label: 'À venir', icon: 'calendar' },
  { v: 'all', label: 'Toutes', icon: 'list' },
  { v: 'overdue', label: 'En retard', icon: 'warn' },
  { v: 'waiting', label: 'En attente', icon: 'pause' },
  { v: 'done', label: 'Historique', icon: 'archive' },
];
export const GROUPS = [
  { v: 'none', label: 'Aucun' }, { v: 'due', label: 'Échéance' }, { v: 'priority', label: 'Priorité' }, { v: 'project', label: 'Projet' },
  { v: 'duration', label: 'Durée estimée' }, { v: 'status', label: 'Statut' }, { v: 'category', label: 'Catégorie' },
];

export function baseList(ui) {
  const d = today();
  const all = topTasks();
  switch (ui.list) {
    case 'inbox': return inboxTasks();
    case 'today': return all.filter((t) => !isDone(t) && (plannedOn(t, d) || (t.due && t.due < d) || t.focusDate === d));
    case 'upcoming': return all.filter((t) => !isDone(t) && (t.due || t.scheduledDate) && (t.due || t.scheduledDate) > d);
    case 'overdue': return all.filter((t) => isOverdue(t));
    case 'waiting': return all.filter((t) => t.status === 'waiting');
    case 'done': return all.filter(isDone).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
    default: {
      if (ui.list && ui.list.startsWith('view:')) {
        const v = data.views.find((x) => 'view:' + x.id === ui.list);
        return v ? applyFilter(all, v.filter) : all.filter((t) => !isDone(t));
      }
      return all.filter((t) => settings().showCompleted || !isDone(t));
    }
  }
}
function listCount(v) { return baseList({ list: v }).length; }

function groupKey(t, g) {
  const d = today();
  switch (g) {
    case 'due': {
      if (isDone(t)) return ['9', 'Terminées'];
      const x = t.due || t.scheduledDate;
      if (!x) return ['8', 'Sans échéance'];
      if (x < d) return ['0', 'En retard'];
      if (x === d) return ['1', "Aujourd'hui"];
      if (x === addDays(d, 1)) return ['2', 'Demain'];
      if (x <= addDays(d, 7)) return ['3', 'Cette semaine'];
      if (x <= addDays(d, 31)) return ['4', 'Ce mois-ci'];
      return ['5', 'Plus tard'];
    }
    case 'priority': return [String(3 - (t.priority || 0)), `Priorité ${PRIORITIES[t.priority || 0].label.toLowerCase()}`];
    case 'project': { const p = projectById(t.projectId); return p ? ['0' + p.name, p.name] : ['z', 'Sans projet']; }
    case 'category': { const c = categoryById(t.categoryId); return c ? ['0' + c.name, c.name] : ['z', 'Sans catégorie']; }
    case 'status': { const i = STATUSES.findIndex((s) => s.v === t.status); return [String(i), STATUSES[i].label]; }
    case 'duration': {
      const m = t.duration || 0;
      if (!m) return ['9', 'Durée non estimée'];
      if (m <= 15) return ['0', 'Rapides (≤ 15 min)']; if (m <= 30) return ['1', '15 à 30 min']; if (m <= 60) return ['2', '30 min à 1 h']; if (m <= 120) return ['3', '1 à 2 h'];
      return ['4', 'Plus de 2 h'];
    }
    default: return ['0', ''];
  }
}

export function renderTasks(ui) {
  const st = settings();
  let list = baseList(ui);
  const activeFilter = ui.filter && !filterIsEmpty(ui.filter);
  if (activeFilter) list = applyFilter(list, { includeDone: ui.list === 'done', ...ui.filter });
  const manual = st.tasksSort === 'manual' && ui.list !== 'done';
  if (ui.list !== 'done') list.sort(manual ? manualSort : autoSort);
  const group = ui.list === 'done' ? 'completed' : st.tasksGroup;
  const mode = st.eisenhower && ui.mode === 'matrix' && ui.list !== 'done' ? 'matrix' : 'list';

  const lists = [...LISTS, ...data.views.map((v) => ({ v: 'view:' + v.id, label: v.name, icon: 'filter' }))];
  const chips = `<div class="chip-scroll">${lists.map((l) => {
    const n = ['inbox', 'today', 'overdue'].includes(l.v) ? listCount(l.v) : null;
    return `<button class="pill ${ui.list === l.v ? 'on' : ''} ${l.v === 'overdue' && n ? 'pill-danger' : ''}" data-act="set-list" data-v="${esc(l.v)}">${icon(l.icon)}${esc(l.label)}${n ? `<span class="pill-n">${n}</span>` : ''}</button>`;
  }).join('')}</div>`;

  const toolbar = `<div class="toolbar">
    ${ui.list !== 'done' ? `<button class="tb-btn" data-act="choose-group">${icon('list')}${esc(GROUPS.find((g) => g.v === st.tasksGroup)?.label || '')}</button>
    <button class="tb-btn" data-act="toggle-sort">${manual ? icon('drag') + 'Manuel' : icon('sparkle') + 'Auto'}</button>` : '<span></span>'}
    <button class="tb-btn ${activeFilter ? 'on' : ''}" data-act="open-filter">${icon('filter')}Filtres${activeFilter ? ' •' : ''}</button>
    ${st.eisenhower && ui.list !== 'done' ? `<button class="tb-btn icon-only ${mode === 'matrix' ? 'on' : ''}" data-act="toggle-matrix" aria-label="Matrice d'Eisenhower">${icon('grid')}</button>` : ''}
  </div>`;

  let content;
  if (!list.length) {
    const msgs = {
      inbox: ['inbox', 'Boîte de réception vide', 'Les tâches sans date ni projet arrivent ici. Notez vite, planifiez plus tard.'],
      today: ['today', "Rien pour aujourd'hui", 'Profitez-en, ou piochez dans la boîte de réception.'],
      done: ['archive', 'Aucune tâche terminée', "L'historique des tâches terminées apparaîtra ici."],
    }[ui.list] || ['checklist', 'Aucune tâche', activeFilter ? 'Aucune tâche ne correspond aux filtres.' : 'Ajoutez une tâche avec le bouton +.'];
    content = emptyState(...msgs, activeFilter ? '<button class="btn small" data-act="clear-filter">Effacer les filtres</button>' : '');
  } else if (mode === 'matrix') {
    const Q = [
      { k: 'do', t: 'Faire maintenant', s: 'Urgent et important', c: 'q-do' },
      { k: 'plan', t: 'Planifier', s: 'Important, pas urgent', c: 'q-plan' },
      { k: 'delegate', t: 'Déléguer ou caser', s: 'Urgent, peu important', c: 'q-delegate' },
      { k: 'drop', t: 'Plus tard', s: 'Ni urgent ni important', c: 'q-drop' },
    ];
    const open = list.filter((t) => !isDone(t));
    content = `<p class="hint">Urgent = priorité haute ou échéance sous 48 h. Important = marqué « important ». Faites glisser une tâche (appui long) pour la changer de case.</p>
    <div class="matrix">${Q.map((q) => { const ts = open.filter((t) => eisenhowerQuadrant(t) === q.k); return `<div class="quad ${q.c}" data-quad="${q.k}"><div class="quad-head"><b>${q.t}</b><small>${q.s}</small><span class="count">${ts.length}</span></div><div class="quad-list">${ts.map((t) => `<div class="quad-item" data-id="${esc(t.id)}" data-act="open-task"><button class="check mini prio-${t.priority || 0}" data-act="toggle-task" data-id="${esc(t.id)}">${icon('check')}</button><span>${esc(t.title)}</span>${t.due ? `<small>${esc(fmtRelative(t.due))}</small>` : ''}</div>`).join('')}</div></div>`; }).join('')}</div>`;
  } else if (group === 'completed') {
    const by = new Map();
    for (const t of list) { const k = (t.completedAt || '').slice(0, 10) || 'inconnue'; if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    content = [...by.entries()].map(([k, ts]) => `<div class="group-title">${esc(k === 'inconnue' ? 'Date inconnue' : cap(fmtDateLong(k)))}<span>${ts.length}</span></div><div class="list card flat">${ts.map((t) => taskRow(t)).join('')}</div>`).join('');
  } else if (group === 'none' || manual) {
    content = `<div class="list card flat" data-sortable>${list.map((t) => taskRow(t, { handle: manual })).join('')}</div>`;
    if (manual && group !== 'none') content = `<p class="hint">Le classement manuel affiche une seule liste. Maintenez la poignée pour déplacer une tâche.</p>` + content;
  } else {
    const by = new Map();
    for (const t of list) { const [k, label] = groupKey(t, group); if (!by.has(k)) by.set(k, { label, items: [] }); by.get(k).items.push(t); }
    content = [...by.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr')).map(([, g]) => {
      const mins = g.items.reduce((s, t) => s + (t.duration || 0), 0);
      return `<div class="group-title">${esc(g.label)}<span>${g.items.length}${mins ? ' · ' + fmtDuration(mins) : ''}</span></div><div class="list card flat">${g.items.map((t) => taskRow(t, { showProject: group !== 'project' })).join('')}</div>`;
    }).join('');
  }

  const cur = lists.find((l) => l.v === ui.list);
  return `<header class="page-head">
      <div><div class="eyebrow">${list.length} tâche${list.length > 1 ? 's' : ''}</div><h1>${esc(cur ? cur.label : 'Tâches')}</h1></div>
      <div class="head-actions"><button class="icon-btn round" data-act="search" aria-label="Rechercher">${icon('search')}</button>
      ${ui.list.startsWith('view:') ? `<button class="icon-btn round" data-act="edit-view" aria-label="Modifier la vue">${icon('edit')}</button>` : ''}</div>
    </header>
    ${chips}${toolbar}
    ${ui.list === 'done' && list.length ? '<div class="toolbar end"><button class="tb-btn" data-act="clear-history">' + icon('trash') + 'Vider l\'historique ancien</button></div>' : ''}
    <div class="task-content">${content}</div>`;
}

export function mountTasks(root, ui) {
  const disposers = [];
  const sortable = $('[data-sortable]', root);
  if (sortable && settings().tasksSort === 'manual') {
    disposers.push(makeDraggable(sortable, {
      item: '.swipe-row', drop: '.swipe-row', axis: 'y', longPress: 250,
      onDrop: async (src, target) => {
        if (!target || target === src) return;
        const rows = $$('.swipe-row', sortable).map((r) => r.dataset.id);
        const from = rows.indexOf(src.dataset.id), to = rows.indexOf(target.dataset.id);
        rows.splice(from, 1); rows.splice(to, 0, src.dataset.id);
        const tasks = rows.map((id) => data.tasks.find((t) => t.id === id));
        tasks.forEach((t, i) => { t.order = i; });
        for (const t of tasks) await saveTask(t);
      },
    }));
  }
  const matrix = $('.matrix', root);
  if (matrix) {
    disposers.push(makeDraggable(matrix, {
      item: '.quad-item', drop: '.quad',
      onDrop: async (src, target) => {
        if (!target) return;
        const t = data.tasks.find((x) => x.id === src.dataset.id); const q = target.dataset.quad;
        t.important = q === 'do' || q === 'plan';
        const urgent = q === 'do' || q === 'delegate';
        if (urgent && t.priority < 3) t.priority = 3;
        if (!urgent && t.priority >= 3) t.priority = 2;
        await saveTask(t);
      },
    }));
  }
  return () => disposers.forEach((d) => d());
}
