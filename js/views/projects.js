// Onglet « Projets » : liste, détail, Kanban, étapes clés, notes et documents.
import { esc, icon, $, $$ } from '../ui.js';
import { fmtDateLong, fmtRelative, today, cap, diffDays } from '../dates.js';
import { data, put } from '../db.js';
import { projectTasks, projectProgress, isDone, autoSort, PROJECT_STATUSES, STATUSES, upcomingDeadlines, saveTask, toggleDone, subtasksOf } from '../model.js';
import { taskRow, bar, emptyState, segmented, section } from '../components.js';
import { makeDraggable } from '../drag.js';

export function renderProjects(ui) {
  if (ui.project) { const p = data.projects.find((x) => x.id === ui.project); if (p) return renderDetail(p, ui); }
  const filter = ui.projFilter || 'active';
  let list = data.projects.filter((p) => (filter === 'all' ? p.status !== 'archived' : filter === 'active' ? p.status === 'active' || p.status === 'paused' : filter === 'pro' || filter === 'perso' ? p.kind === filter && p.status !== 'archived' : p.status === filter));
  list.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name, 'fr'));
  const deadlines = upcomingDeadlines(30).filter((x) => x.kind !== 'task' || x.ref.projectId).slice(0, 8);
  return `<header class="page-head"><div><div class="eyebrow">${data.projects.filter((p) => p.status === 'active').length} actifs</div><h1>Projets</h1></div>
      <div class="head-actions"><button class="icon-btn round" data-act="search" aria-label="Rechercher">${icon('search')}</button><button class="icon-btn round" data-act="new-project" aria-label="Nouveau projet">${icon('plus')}</button></div></header>
    <div class="chip-scroll">${[{ v: 'active', l: 'En cours' }, { v: 'pro', l: 'Pro' }, { v: 'perso', l: 'Perso' }, { v: 'done', l: 'Terminés' }, { v: 'archived', l: 'Archivés' }, { v: 'all', l: 'Tous' }].map((f) => `<button class="pill ${filter === f.v ? 'on' : ''}" data-act="proj-filter" data-v="${f.v}">${f.l}</button>`).join('')}</div>
    ${list.length ? `<div class="proj-grid">${list.map(projectCard).join('')}</div>` : emptyState('folder', 'Aucun projet', 'Créez un projet pour regrouper tâches, étapes clés, notes et documents.', '<button class="btn" data-act="new-project">Nouveau projet</button>')}
    ${deadlines.length ? section('Prochaines échéances des projets', `<div class="list compact">${deadlines.map((u) => {
      const p = u.kind === 'task' ? data.projects.find((x) => x.id === u.ref.projectId) : u.ref;
      return `<div class="deadline" data-act="${u.kind === 'task' ? 'open-task' : 'open-project'}" data-id="${esc(u.kind === 'task' ? u.ref.id : p.id)}"><span class="dl-date">${esc(fmtRelative(u.date))}</span><span class="dot" style="background:${esc(p?.color || 'var(--muted)')}"></span><span class="dl-title">${esc(u.title)}<small> · ${esc(u.kind === 'milestone' ? 'Étape · ' + p.name : u.kind === 'project' ? 'Fin du projet' : p?.name || '')}</small></span></div>`;
    }).join('')}</div>`, { icon: 'flag' }) : ''}`;
}
function projectCard(p) {
  const ts = projectTasks(p.id); const open = ts.filter((t) => !isDone(t));
  const prog = projectProgress(p);
  const late = p.due && p.due < today() && p.status === 'active';
  const nextMs = (p.milestones || []).filter((m) => !m.done && m.date).sort((a, b) => a.date.localeCompare(b.date))[0];
  return `<button class="proj-card" data-act="open-project" data-id="${esc(p.id)}" style="--c:${esc(p.color)}">
    <div class="pc-top"><span class="pc-dot"></span><span class="pc-kind">${p.kind === 'perso' ? 'Perso' : 'Pro'}</span>${p.status !== 'active' ? `<span class="chip">${esc(PROJECT_STATUSES.find((s) => s.v === p.status).label)}</span>` : ''}</div>
    <div class="pc-name">${esc(p.name)}</div>
    <div class="pc-meta">${open.length} tâche${open.length > 1 ? 's' : ''} ouverte${open.length > 1 ? 's' : ''}${p.due ? ` · <span class="${late ? 'danger-text' : ''}">échéance ${esc(fmtRelative(p.due).toLowerCase())}</span>` : ''}</div>
    ${nextMs ? `<div class="pc-ms">${icon('milestone', 'sm')}${esc(nextMs.title)} · ${esc(fmtRelative(nextMs.date).toLowerCase())}</div>` : ''}
    ${bar(prog, p.color)}<div class="pc-pct">${Math.round(prog * 100)} %</div></button>`;
}

function renderDetail(p, ui) {
  const view = ui.projView || 'list';
  const tab = ui.projTab || 'tasks';
  const ts = projectTasks(p.id).sort(autoSort);
  const prog = projectProgress(p);
  const ms = [...(p.milestones || [])].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const notes = data.notes.filter((n) => n.projectId === p.id);
  let body = '';
  if (tab === 'tasks') {
    if (view === 'kanban') {
      body = `<div class="kanban">${STATUSES.map((s) => { const col = ts.filter((t) => t.status === s.v); return `<div class="kb-col" data-status="${s.v}"><div class="kb-head"><b>${s.label}</b><span class="count">${col.length}</span></div><div class="kb-list">${col.map((t) => `<div class="kb-card" data-id="${esc(t.id)}" data-act="open-task"><div class="kb-title prio-b-${t.priority || 0}">${esc(t.title)}</div>${t.due ? `<small class="${t.due < today() && !isDone(t) ? 'danger-text' : ''}">${icon('calendar', 'sm')}${esc(fmtRelative(t.due))}</small>` : ''}${subtasksOf(t.id).length ? `<small>${icon('checklist', 'sm')}${subtasksOf(t.id).filter(isDone).length}/${subtasksOf(t.id).length}</small>` : ''}</div>`).join('')}<button class="kb-add" data-act="new-task-project" data-status="${s.v}">${icon('plus')}</button></div></div>`; }).join('')}</div>
      <p class="hint center">Appui long sur une carte pour la déplacer d'une colonne à l'autre.</p>`;
    } else {
      const open = ts.filter((t) => !isDone(t)), done = ts.filter(isDone);
      body = `<div class="list card flat">${open.map((t) => taskRow(t, { showProject: false })).join('') || '<div class="empty">Aucune tâche ouverte</div>'}</div>
        <button class="add-row" data-act="new-task-project">${icon('plus')}Ajouter une tâche</button>
        ${done.length ? `<details class="done-fold"><summary>${done.length} terminée${done.length > 1 ? 's' : ''}</summary><div class="list card flat">${done.map((t) => taskRow(t, { showProject: false })).join('')}</div></details>` : ''}`;
    }
  } else if (tab === 'milestones') {
    body = `<div class="timeline-ms">${ms.map((m) => { const linked = ts.filter((t) => t.milestoneId === m.id); return `<div class="ms ${m.done ? 'done' : ''} ${!m.done && m.date && m.date < today() ? 'late' : ''}">
        <button class="check" data-act="toggle-ms" data-id="${esc(m.id)}">${icon('check')}</button>
        <div class="ms-main" data-act="edit-ms" data-id="${esc(m.id)}"><b>${esc(m.title)}</b><small>${m.date ? esc(cap(fmtDateLong(m.date))) : 'Sans date'}${linked.length ? ` · ${linked.filter(isDone).length}/${linked.length} tâches` : ''}</small></div></div>`; }).join('') || '<div class="empty">Aucune étape clé. Ajoutez les grandes étapes du projet.</div>'}</div>
      <button class="add-row" data-act="add-ms">${icon('plus')}Ajouter une étape clé</button>`;
  } else {
    body = `<div class="card"><div class="card-head"><h3>${icon('note')}Notes du projet</h3><button class="icon-btn" data-act="new-note-project">${icon('plus')}</button></div>
        <textarea class="input proj-notes" data-proj-notes placeholder="Bloc-notes du projet (enregistré automatiquement)">${esc(p.notes || '')}</textarea>
        ${notes.length ? `<div class="list compact">${notes.map((n) => `<div class="mini-row" data-act="open-note" data-id="${esc(n.id)}">${icon('note', 'sm')}${esc(n.title || 'Sans titre')}</div>`).join('')}</div>` : ''}</div>
      <div class="card"><div class="card-head"><h3>${icon('paperclip')}Documents</h3></div>
        <div class="att-list">${(p.attachments || []).map((a) => `<div class="att">${icon('paperclip')}<span class="att-name" data-act="open-att" data-id="${esc(a.id)}">${esc(a.name)}</span><small>${Math.max(1, Math.round(a.size / 1024))} Ko</small><button class="icon-btn" data-act="del-proj-att" data-id="${esc(a.id)}" aria-label="Supprimer">${icon('trash')}</button></div>`).join('') || '<div class="empty">Aucun document</div>'}</div>
        <label class="btn ghost small file-btn">${icon('plus')}Ajouter un document<input type="file" data-proj-file multiple hidden></label></div>`;
  }
  const daysLeft = p.due ? diffDays(today(), p.due) : null;
  return `<header class="page-head detail">
      <button class="back" data-act="close-project">${icon('chevronL')}Projets</button>
      <div class="head-actions"><button class="icon-btn round" data-act="edit-project" data-id="${esc(p.id)}" aria-label="Modifier">${icon('edit')}</button></div></header>
    <section class="card proj-hero" style="--c:${esc(p.color)}">
      <div class="pc-top"><span class="pc-dot"></span><span class="pc-kind">${p.kind === 'perso' ? 'Personnel' : 'Professionnel'}</span><button class="chip status-chip" data-act="proj-status">${esc(PROJECT_STATUSES.find((s) => s.v === p.status).label)} ${icon('chevronD', 'sm')}</button></div>
      <h1>${esc(p.name)}</h1>
      ${p.description ? `<p class="muted">${esc(p.description)}</p>` : ''}
      <div class="ph-stats"><div><b>${Math.round(prog * 100)} %</b><small>avancement</small></div><div><b>${ts.filter((t) => !isDone(t)).length}</b><small>tâches ouvertes</small></div><div><b>${daysLeft == null ? '—' : daysLeft < 0 ? `<span class="danger-text">${-daysLeft} j</span>` : daysLeft + ' j'}</b><small>${daysLeft != null && daysLeft < 0 ? 'de retard' : 'restants'}</small></div></div>
      ${bar(prog, p.color)}
      <div class="ph-dates">${p.start ? `Début ${esc(fmtDateLong(p.start))}` : ''}${p.due ? ` · Échéance ${esc(fmtDateLong(p.due))}` : ''}</div>
    </section>
    ${segmented('projtab', [{ v: 'tasks', label: 'Tâches' }, { v: 'milestones', label: 'Étapes clés' }, { v: 'docs', label: 'Notes & docs' }], tab)}
    ${tab === 'tasks' ? `<div class="toolbar end">${segmented('projview', [{ v: 'list', label: 'Liste', icon: 'list' }, { v: 'kanban', label: 'Kanban', icon: 'kanban' }], view)}</div>` : ''}
    ${body}`;
}

export function mountProjects(root, ui) {
  const disposers = [];
  const kb = $('.kanban', root);
  if (kb) disposers.push(makeDraggable(kb, {
    item: '.kb-card', drop: '.kb-col',
    onDrop: async (src, col) => {
      if (!col) return;
      const t = data.tasks.find((x) => x.id === src.dataset.id); const s = col.dataset.status;
      if (t.status === s) return;
      if (s === 'done') { await toggleDone(t); } else { t.status = s; t.completedAt = null; await saveTask(t); }
    },
  }));
  const notes = $('[data-proj-notes]', root);
  if (notes) {
    let tmr; notes.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { const p = data.projects.find((x) => x.id === ui.project); p.notes = notes.value; put('projects', p); }, 600); });
  }
  return () => disposers.forEach((d) => d());
}
