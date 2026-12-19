// Formulaires : tâche, rendez-vous, projet, note ; menus d'actions sur les tâches.
import { data, put, remove, uid, putFile, getFile, deleteFile, get } from './db.js';
import { esc, icon, $, $$, openSheet, actionMenu, confirmBox, toast, promptBox } from './ui.js';
import { today, addDays, fmtDateLong, fmtRelative, timeToMin, minToTime, weekday, DAYS, fmtDuration, fmtTime } from './dates.js';
import {
  newTask, saveTask, toggleDone, duplicateTask, deleteTask, postpone, toggleFocus, subtasksOf, isDone,
  newEvent, eventConflicts, newProject, PRIORITIES, STATUSES, PROJECT_STATUSES, COLORS, allTags, projectById,
} from './model.js';
import { describeRule } from './recur.js';
import { settings } from './settings.js';
import { icsForEvent, icsForTask, shareOrDownload } from './io.js';

const REMINDER_OPTS = [
  { v: 0, label: "À l'heure prévue" }, { v: 5, label: '5 min avant' }, { v: 10, label: '10 min avant' }, { v: 15, label: '15 min avant' },
  { v: 30, label: '30 min avant' }, { v: 60, label: '1 h avant' }, { v: 120, label: '2 h avant' }, { v: 1440, label: '1 jour avant' }, { v: 2880, label: '2 jours avant' }, { v: 10080, label: '1 semaine avant' },
];
export const reminderLabel = (v) => (REMINDER_OPTS.find((o) => o.v === v) || { label: `${fmtDuration(v)} avant` }).label;
const DUR_OPTS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 480];

function options(list, value) { return list.map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(value ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join(''); }
function projectOptions(value) { return options([{ v: '', label: 'Aucun' }, ...data.projects.filter((p) => p.status !== 'archived' || p.id === value).map((p) => ({ v: p.id, label: p.name }))], value); }
function categoryOptions(value) { return options([{ v: '', label: 'Aucune' }, ...data.categories.map((c) => ({ v: c.id, label: c.name }))], value); }
function seg(name, list, value) { return `<div class="segmented small" data-field="${name}">${list.map((o) => `<button type="button" class="${String(o.v) === String(value) ? 'on' : ''}" data-v="${esc(o.v)}">${esc(o.label)}</button>`).join('')}</div>`; }
function bindSeg(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.segmented[data-field] button'); if (!b) return;
    $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b));
    b.parentElement.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const segVal = (root, name) => { const b = $(`.segmented[data-field="${name}"] button.on`, root); return b ? b.dataset.v : null; };

// ---------- Bloc récurrence
function recurrenceBlock(rule, refDate) {
  const r = rule || { freq: '', interval: 1, weekdays: [], until: null };
  const wds = r.weekdays && r.weekdays.length ? r.weekdays : (refDate ? [weekday(refDate)] : []);
  return `<div class="rec-block">
    <label class="row-field">${icon('repeat')}<span>Répéter</span>
      <select class="select" name="rec-freq">${options([{ v: '', label: 'Jamais' }, { v: 'daily', label: 'Chaque jour' }, { v: 'weekly', label: 'Chaque semaine' }, { v: 'monthly', label: 'Chaque mois' }, { v: 'yearly', label: 'Chaque année' }], r.freq || '')}</select></label>
    <div class="rec-more" ${r.freq ? '' : 'hidden'}>
      <label class="row-field"><span>Tous les</span><input class="input narrow" type="number" min="1" max="99" name="rec-int" value="${esc(r.interval || 1)}"><span class="unit" data-unit></span></label>
      <div class="weekday-pick" ${r.freq === 'weekly' ? '' : 'hidden'}>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="${wds.includes(d) ? 'on' : ''}" data-wd="${d}">${DAYS[d].slice(0, 2).toUpperCase()}</button>`).join('')}</div>
      <label class="row-field"><span>Fin</span><input class="input" type="date" name="rec-until" value="${esc(r.until || '')}"></label>
      <div class="hint" data-rec-desc></div>
    </div></div>`;
}
function bindRecurrence(root) {
  const freq = $('[name="rec-freq"]', root); if (!freq) return;
  const upd = () => {
    const f = freq.value;
    $('.rec-more', root).hidden = !f;
    $('.weekday-pick', root).hidden = f !== 'weekly';
    $('[data-unit]', root).textContent = { daily: 'jour(s)', weekly: 'semaine(s)', monthly: 'mois', yearly: 'an(s)' }[f] || '';
    const rr = readRecurrence(root); $('[data-rec-desc]', root).textContent = rr ? describeRule(rr) : '';
  };
  freq.onchange = upd;
  root.addEventListener('input', (e) => { if (e.target.name && e.target.name.startsWith('rec-')) upd(); });
  $('.weekday-pick', root).onclick = (e) => { const b = e.target.closest('[data-wd]'); if (b) { b.classList.toggle('on'); upd(); } };
  upd();
}
function readRecurrence(root) {
  const f = $('[name="rec-freq"]', root)?.value; if (!f) return null;
  const weekdays = f === 'weekly' ? $$('.weekday-pick .on', root).map((b) => Number(b.dataset.wd)) : [];
  return { freq: f, interval: Math.max(1, Number($('[name="rec-int"]', root).value) || 1), weekdays, until: $('[name="rec-until"]', root).value || null };
}

// ---------- Bloc rappels
function remindersBlock(list) {
  return `<div class="rem-block"><div class="rem-list">${(list || []).map((v) => remChip(v)).join('')}</div>
    <select class="select" name="rem-add"><option value="">+ Ajouter un rappel</option>${options(REMINDER_OPTS, '')}</select></div>`;
}
const remChip = (v) => `<span class="chip removable" data-rem="${v}">${icon('bell')}${esc(reminderLabel(v))}<button type="button" aria-label="Retirer">${icon('close')}</button></span>`;
function bindReminders(root) {
  const sel = $('[name="rem-add"]', root); if (!sel) return;
  sel.onchange = () => {
    if (sel.value === '') return;
    const v = Number(sel.value);
    if (!readReminders(root).includes(v)) $('.rem-list', root).insertAdjacentHTML('beforeend', remChip(v));
    sel.value = '';
  };
  $('.rem-list', root).onclick = (e) => { const b = e.target.closest('.removable button'); if (b) b.parentElement.remove(); };
}
const readReminders = (root) => $$('.rem-list [data-rem]', root).map((x) => Number(x.dataset.rem)).sort((a, b) => a - b);

// ---------- Pièces jointes
function attachList(atts) {
  return (atts || []).map((a) => `<div class="att" data-att="${esc(a.id)}">${icon('paperclip')}<span class="att-name" data-open-att="${esc(a.id)}">${esc(a.name)}</span><small>${Math.max(1, Math.round(a.size / 1024))} Ko</small><button type="button" class="icon-btn" data-del-att="${esc(a.id)}" aria-label="Supprimer">${icon('trash')}</button></div>`).join('');
}
export async function openAttachment(id) {
  const f = await getFile(id); if (!f) { toast('Fichier introuvable'); return; }
  const url = URL.createObjectURL(f.blob);
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
  if (!/^(image|application\/pdf|text)/.test(f.type || '')) a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function bindAttachments(root, draft, ownerId) {
  const input = $('[name="att-file"]', root); if (!input) return;
  input.onchange = async () => {
    for (const file of input.files) {
      if (file.size > 25 * 1024 * 1024) { toast(`${file.name} : fichier trop volumineux (25 Mo max)`); continue; }
      const meta = await putFile(file, ownerId);
      draft.attachments = [...(draft.attachments || []), meta];
      draft._newFiles = [...(draft._newFiles || []), meta.id];
    }
    input.value = '';
    $('.att-list', root).innerHTML = attachList(draft.attachments);
  };
  $('.att-list', root).onclick = async (e) => {
    const o = e.target.closest('[data-open-att]'); if (o) return openAttachment(o.dataset.openAtt);
    const d = e.target.closest('[data-del-att]'); if (!d) return;
    draft.attachments = draft.attachments.filter((a) => a.id !== d.dataset.delAtt);
    draft._delFiles = [...(draft._delFiles || []), d.dataset.delAtt];
    $('.att-list', root).innerHTML = attachList(draft.attachments);
  };
}

// =====================================================================
// Éditeur de tâche
// =====================================================================
export function openTaskEditor(task, defaults = {}) {
  const isNew = !task;
  const draft = JSON.parse(JSON.stringify(task || newTask(defaults)));
  draft._subs = isNew ? (defaults._subs || []).map((t) => ({ id: uid(), title: t, done: false, isNew: true })) : subtasksOf(draft.id).map((s) => ({ id: s.id, title: s.title, done: isDone(s) }));
  const st = settings();
  const tagList = allTags();
  const prj = projectById(draft.projectId);
  const body = `<form class="form" autocomplete="off" onsubmit="return false">
    <input class="input title-input" name="title" placeholder="Que faut-il faire ?" value="${esc(draft.title)}" enterkeyhint="done">
    <textarea class="input" name="notes" rows="2" placeholder="Description">${esc(draft.notes)}</textarea>

    <div class="group">
      <div class="group-label">Statut</div>
      ${seg('status', STATUSES, draft.status)}
      <div class="group-label">Priorité</div>
      ${seg('priority', PRIORITIES.map((p) => ({ v: p.v, label: p.label })), draft.priority || 0)}
      <label class="row-field toggle"><span>${icon('flag')}Important</span><input type="checkbox" name="important" ${draft.important ? 'checked' : ''}><i></i></label>
      <label class="row-field toggle"><span>${icon('star')}Parmi mes 3 priorités du jour</span><input type="checkbox" name="focus" ${draft.focusDate === today() ? 'checked' : ''}><i></i></label>
    </div>

    <div class="group">
      <label class="row-field">${icon('calendar')}<span>Échéance</span><input class="input" type="date" name="due" value="${esc(draft.due || '')}"></label>
      <div class="quick-dates">
        <button type="button" data-qd="0">Aujourd'hui</button><button type="button" data-qd="1">Demain</button><button type="button" data-qd="wk">Lundi</button><button type="button" data-qd="">Sans date</button>
      </div>
      <label class="row-field">${icon('clock')}<span>Heure</span><input class="input" type="time" name="time" value="${esc(draft.time || '')}"></label>
      <label class="row-field"><span>Début</span><input class="input" type="date" name="start" value="${esc(draft.start || '')}"></label>
      <label class="row-field"><span>Durée estimée</span><select class="select" name="duration">${options(DUR_OPTS.map((d) => ({ v: d, label: d ? fmtDuration(d) : 'Non définie' })), draft.duration || 0)}</select></label>
      <label class="row-field"><span>Créneau de travail</span><input class="input" type="date" name="schedDate" value="${esc(draft.scheduledDate || '')}"><input class="input narrow" type="time" name="schedTime" value="${esc(draft.scheduledTime || '')}"></label>
      ${recurrenceBlock(draft.recurrence, draft.due)}
    </div>

    <div class="group">
      <div class="group-label">${icon('bell')}Rappels</div>
      ${remindersBlock(draft.reminders)}
      <button type="button" class="btn ghost small" data-ics>${icon('calplus')}Ajouter au Calendrier iPhone (rappel natif)</button>
    </div>

    <div class="group">
      <label class="row-field">${icon('folder')}<span>Projet</span><select class="select" name="projectId">${projectOptions(draft.projectId)}</select></label>
      <label class="row-field" data-ms-row ${prj && (prj.milestones || []).length ? '' : 'hidden'}>${icon('milestone')}<span>Étape clé</span><select class="select" name="milestoneId"></select></label>
      <label class="row-field">${icon('grid')}<span>Catégorie</span><select class="select" name="categoryId">${categoryOptions(draft.categoryId)}</select></label>
      <label class="row-field">${icon('tag')}<span>Tags</span><input class="input" name="tags" list="tag-list" placeholder="séparés par des virgules" value="${esc((draft.tags || []).join(', '))}"></label>
      <datalist id="tag-list">${tagList.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
    </div>

    <div class="group">
      <div class="group-label">${icon('checklist')}Sous-tâches</div>
      <div class="sub-list" data-subs></div>
      <div class="add-line"><input class="input" name="new-sub" placeholder="Ajouter une sous-tâche" enterkeyhint="done"><button type="button" class="icon-btn" data-add-sub>${icon('plus')}</button></div>
      <div class="group-label">Checklist</div>
      <div class="sub-list" data-checks></div>
      <div class="add-line"><input class="input" name="new-check" placeholder="Ajouter un élément" enterkeyhint="done"><button type="button" class="icon-btn" data-add-check>${icon('plus')}</button></div>
      ${st.assistant ? `<button type="button" class="btn ghost small" data-split>${icon('sparkle')}Proposer un découpage</button>` : ''}
    </div>

    <div class="group">
      <div class="group-label">${icon('note')}Notes</div>
      <textarea class="input" name="memo" rows="3" placeholder="Notes libres">${esc(draft.memo || '')}</textarea>
      <div class="group-label">${icon('paperclip')}Pièces jointes</div>
      <div class="att-list">${attachList(draft.attachments)}</div>
      <label class="btn ghost small file-btn">${icon('plus')}Joindre un fichier<input type="file" name="att-file" multiple hidden></label>
    </div>

    ${isNew ? '' : `<div class="group actions-row">
      <button type="button" class="btn ghost" data-dup>${icon('copy')}Dupliquer</button>
      <button type="button" class="btn ghost danger" data-del>${icon('trash')}Supprimer</button></div>
      <p class="hint center">Créée le ${esc(fmtDateLong(draft.createdAt.slice(0, 10)))}${draft.completedAt ? ` · terminée le ${esc(fmtDateLong(draft.completedAt.slice(0, 10)))}` : ''}${draft.postponedCount ? ` · reportée ${draft.postponedCount} fois` : ''}</p>`}
  </form>`;

  openSheet({
    title: isNew ? 'Nouvelle tâche' : 'Tâche', full: true, body,
    right: `<button class="btn-text strong" data-save>${isNew ? 'Ajouter' : 'OK'}</button>`,
    onMount(api) {
      const f = $('form', api.el);
      bindSeg(f); bindRecurrence(f); bindReminders(f); bindAttachments(f, draft, draft.id);
      if (isNew) setTimeout(() => $('[name="title"]', f).focus(), 300);
      const msSel = $('[name="milestoneId"]', f);
      const fillMs = () => {
        const p = projectById($('[name="projectId"]', f).value);
        const ms = p ? p.milestones || [] : [];
        $('[data-ms-row]', f).hidden = !ms.length;
        msSel.innerHTML = options([{ v: '', label: 'Aucune' }, ...ms.map((m) => ({ v: m.id, label: m.title }))], draft.milestoneId);
      };
      fillMs(); $('[name="projectId"]', f).onchange = fillMs;
      $('.quick-dates', f).onclick = (e) => {
        const b = e.target.closest('[data-qd]'); if (!b) return;
        const v = b.dataset.qd;
        $('[name="due"]', f).value = v === '' ? '' : v === 'wk' ? addDays(today(), ((8 - weekday(today())) % 7) || 7) : addDays(today(), Number(v));
      };
      // sous-tâches & checklist
      draft.checklist = draft.checklist || [];
      const renderSubs = () => {
        $('[data-subs]', f).innerHTML = draft._subs.map((s, i) => `<div class="sub ${s.done ? 'done' : ''}"><button type="button" class="check mini" data-sub-t="${i}">${icon('check')}</button><input class="input bare" data-sub-e="${i}" value="${esc(s.title)}"><button type="button" class="icon-btn" data-sub-d="${i}">${icon('close')}</button></div>`).join('');
        $('[data-checks]', f).innerHTML = draft.checklist.map((s, i) => `<div class="sub ${s.done ? 'done' : ''}"><button type="button" class="check mini square" data-chk-t="${i}">${icon('check')}</button><input class="input bare" data-chk-e="${i}" value="${esc(s.text)}"><button type="button" class="icon-btn" data-chk-d="${i}">${icon('close')}</button></div>`).join('');
      };
      renderSubs();
      const addSub = (title) => { if (!title) return; draft._subs.push({ id: uid(), title, done: false, isNew: true }); renderSubs(); };
      const addCheck = (text) => { if (!text) return; draft.checklist.push({ id: uid(), text, done: false }); renderSubs(); };
      $('[data-add-sub]', f).onclick = () => { const i = $('[name="new-sub"]', f); addSub(i.value.trim()); i.value = ''; i.focus(); };
      $('[data-add-check]', f).onclick = () => { const i = $('[name="new-check"]', f); addCheck(i.value.trim()); i.value = ''; i.focus(); };
      $('[name="new-sub"]', f).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-add-sub]', f).click(); } };
      $('[name="new-check"]', f).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-add-check]', f).click(); } };
      f.addEventListener('click', (e) => {
        const t = e.target.closest('[data-sub-t],[data-sub-d],[data-chk-t],[data-chk-d]'); if (!t) return;
        if (t.dataset.subT) draft._subs[t.dataset.subT].done = !draft._subs[t.dataset.subT].done;
        if (t.dataset.subD) draft._subs.splice(Number(t.dataset.subD), 1);
        if (t.dataset.chkT) draft.checklist[t.dataset.chkT].done = !draft.checklist[t.dataset.chkT].done;
        if (t.dataset.chkD) draft.checklist.splice(Number(t.dataset.chkD), 1);
        renderSubs();
      });
      f.addEventListener('input', (e) => {
        if (e.target.dataset.subE) draft._subs[e.target.dataset.subE].title = e.target.value;
        if (e.target.dataset.chkE) draft.checklist[e.target.dataset.chkE].text = e.target.value;
      });
      const splitBtn = $('[data-split]', f);
      if (splitBtn) splitBtn.onclick = async () => {
        const { suggestSubtasks } = await import('./assistant.js');
        const title = $('[name="title"]', f).value.trim();
        if (!title) { toast("Saisissez d'abord un titre"); return; }
        const ideas = suggestSubtasks(title, $('[name="notes"]', f).value);
        const chosen = await pickList('Découpage proposé', ideas, 'Ajouter');
        chosen.forEach(addSub);
      };
      const collect = () => {
        draft.title = $('[name="title"]', f).value.trim();
        draft.notes = $('[name="notes"]', f).value.trim();
        draft.memo = $('[name="memo"]', f).value.trim();
        const newStatus = segVal(f, 'status');
        draft.priority = Number(segVal(f, 'priority'));
        draft.important = $('[name="important"]', f).checked;
        draft.due = $('[name="due"]', f).value || null;
        draft.time = $('[name="time"]', f).value || null;
        draft.start = $('[name="start"]', f).value || null;
        draft.duration = Number($('[name="duration"]', f).value) || 0;
        draft.scheduledDate = $('[name="schedDate"]', f).value || null;
        draft.scheduledTime = draft.scheduledDate ? ($('[name="schedTime"]', f).value || null) : null;
        draft.recurrence = readRecurrence(f);
        if (draft.recurrence && !draft.due && !draft.scheduledDate) draft.due = today();
        draft.reminders = readReminders(f);
        draft.projectId = $('[name="projectId"]', f).value || null;
        draft.milestoneId = draft.projectId ? ($('[name="milestoneId"]', f).value || null) : null;
        draft.categoryId = $('[name="categoryId"]', f).value || null;
        draft.tags = $('[name="tags"]', f).value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean);
        const wantFocus = $('[name="focus"]', f).checked;
        if (wantFocus && draft.focusDate !== today()) { draft.focusDate = today(); draft.focusOrder = Date.now(); }
        if (!wantFocus && draft.focusDate === today()) draft.focusDate = null;
        return newStatus;
      };
      $('[data-ics]', f).onclick = () => {
        collect();
        if (!draft.due) { toast("Choisissez d'abord une échéance"); return; }
        shareOrDownload(icsForTask(draft), `${(draft.title || 'tache').slice(0, 40)}.ics`, 'text/calendar');
      };
      $('[data-save]', api.el).onclick = async () => {
        const newStatus = collect();
        if (!draft.title) { toast('Le titre est obligatoire'); $('[name="title"]', f).focus(); return; }
        if (wantFocusOverflow(draft)) { toast('Vous avez déjà 3 priorités aujourd\'hui'); draft.focusDate = null; }
        const subs = draft._subs; const delFiles = draft._delFiles || [];
        delete draft._subs; delete draft._newFiles; delete draft._delFiles;
        const wasDone = task ? isDone(task) : false; const willDone = newStatus === 'done';
        if (willDone && !wasDone) { draft.status = 'todo'; await saveTask(draft); await toggleDone(get('tasks', draft.id)); }
        else { draft.status = newStatus; if (!willDone) draft.completedAt = null; await saveTask(draft); }
        // synchronise les sous-tâches
        const existing = subtasksOf(draft.id);
        for (const s of existing) if (!subs.find((x) => x.id === s.id)) await remove('tasks', s.id);
        let order = 0;
        for (const s of subs) {
          if (!s.title.trim()) continue;
          const cur = get('tasks', s.id) || newTask({ id: s.id, parentId: draft.id, projectId: draft.projectId });
          cur.title = s.title.trim(); cur.order = order++; cur.projectId = draft.projectId;
          cur.status = s.done ? 'done' : (cur.status === 'done' ? 'todo' : cur.status); cur.completedAt = s.done ? (cur.completedAt || new Date().toISOString()) : null;
          await saveTask(cur);
        }
        for (const id of delFiles) await deleteFile(id);
        api.close();
        toast(isNew ? 'Tâche ajoutée' : 'Tâche enregistrée');
      };
      api.onClose = () => { if (draft._newFiles && !get('tasks', draft.id)) draft._newFiles.forEach((id) => deleteFile(id)); };
      if (!isNew) {
        $('[data-dup]', f).onclick = async () => { const c = await duplicateTask(task); api.close(); toast('Tâche dupliquée'); openTaskEditor(c); };
        $('[data-del]', f).onclick = async () => {
          if (!(await confirmBox('Supprimer cette tâche et ses sous-tâches ?'))) return;
          (task.attachments || []).forEach((a) => deleteFile(a.id));
          await deleteTask(task); api.close(); toast('Tâche supprimée');
        };
      }
    },
  });
}
function wantFocusOverflow(t) {
  if (t.focusDate !== today()) return false;
  return data.tasks.filter((x) => x.id !== t.id && x.focusDate === today() && !isDone(x)).length >= 3;
}

// Liste de propositions à cocher (assistant) — renvoie les éléments retenus
export function pickList(title, items, okLabel = 'Valider') {
  return new Promise((resolve) => {
    let res = [];
    openSheet({
      title, right: `<button class="btn-text strong" data-ok>${esc(okLabel)}</button>`,
      body: `<div class="form"><p class="hint">Décochez ce que vous ne voulez pas garder. Rien n'est appliqué sans votre validation.</p>${items.map((it, i) => `<label class="pick-row"><input type="checkbox" checked data-i="${i}"><span>${esc(typeof it === 'string' ? it : it.label)}</span></label>`).join('')}</div>`,
      onMount(api) {
        $('[data-ok]', api.el).onclick = () => { res = $$('[data-i]', api.el).filter((c) => c.checked).map((c) => items[Number(c.dataset.i)]); api.close(); };
        api.onClose = () => resolve(res);
      },
    });
  });
}

// =====================================================================
// Menu d'actions rapide sur une tâche (depuis n'importe quelle liste)
// =====================================================================
export async function taskMenu(t) {
  const items = [
    { label: isDone(t) ? 'Marquer non terminée' : 'Terminer', icon: 'check', run: () => completeWithUndo(t) },
    { label: 'Reporter…', icon: 'arrowR', run: () => postponeMenu(t) },
    { label: t.focusDate === today() ? 'Retirer des 3 priorités' : 'Ajouter aux 3 priorités du jour', icon: 'star', run: async () => { if (!(await toggleFocus(t))) toast('Déjà 3 priorités aujourd\'hui'); } },
    { label: 'Planifier un créneau…', icon: 'clock', run: async () => { const { planTaskSlot } = await import('./assistant.js'); planTaskSlot(t); } },
    { label: t.status === 'doing' ? 'Remettre à faire' : 'Marquer en cours', icon: 'play', run: () => { t.status = t.status === 'doing' ? 'todo' : 'doing'; saveTask(t); } },
    { label: t.status === 'waiting' ? 'Remettre à faire' : 'Mettre en attente', icon: 'pause', run: () => { t.status = t.status === 'waiting' ? 'todo' : 'waiting'; saveTask(t); } },
    { label: 'Modifier', icon: 'edit', run: () => openTaskEditor(t) },
    { label: 'Dupliquer', icon: 'copy', run: async () => { await duplicateTask(t); toast('Tâche dupliquée'); } },
    { label: 'Supprimer', icon: 'trash', danger: true, run: async () => { if (await confirmBox('Supprimer cette tâche ?')) { await deleteTask(t); toast('Tâche supprimée'); } } },
  ];
  await actionMenu(t.title, items);
}
export async function completeWithUndo(t) {
  const before = JSON.parse(JSON.stringify(t));
  const next = await toggleDone(t);
  if (isDone(t)) {
    toast(next ? `Terminée · prochaine le ${fmtRelative(next.due).toLowerCase()}` : 'Tâche terminée', {
      label: 'Annuler', run: async () => { if (next) await remove('tasks', next.id); await put('tasks', before); },
    });
  }
}
export async function postponeMenu(t) {
  const wd = weekday(today());
  await actionMenu('Reporter', [
    { label: 'Dans 1 heure', icon: 'clock', run: () => doPostpone(t, { hours: 1 }) },
    { label: 'Demain', icon: 'sun', run: () => doPostpone(t, 'tomorrow') },
    { label: wd === 6 || wd === 0 ? 'Lundi' : 'Ce week-end', icon: 'calendar', run: () => doPostpone(t, wd === 6 || wd === 0 ? 'nextweek' : 'weekend') },
    { label: 'Semaine prochaine (lundi)', icon: 'calendar', run: () => doPostpone(t, 'nextweek') },
    { label: 'Choisir une date…', icon: 'edit', run: () => pickDate('Reporter au', t.due || today()).then((d) => d && doPostpone(t, d)) },
  ]);
}
async function doPostpone(t, target) {
  const before = JSON.parse(JSON.stringify(t));
  await postpone(t, target);
  toast(`Reportée à ${fmtRelative(t.due).toLowerCase()}${target && target.hours ? ' ' + fmtTime(t.time) : ''}`, { label: 'Annuler', run: () => put('tasks', before) });
}
export function pickDate(title, value) {
  return new Promise((resolve) => {
    let res = null;
    openSheet({
      title, right: '<button class="btn-text strong" data-ok>OK</button>',
      body: `<div class="form"><input class="input" type="date" id="pd" value="${esc(value)}"></div>`,
      onMount(api) { $('[data-ok]', api.el).onclick = () => { res = $('#pd', api.el).value || null; api.close(); }; api.onClose = () => resolve(res); },
    });
  });
}

// =====================================================================
// Éditeur de rendez-vous
// =====================================================================
export function openEventEditor(ev, opts = {}) {
  const isNew = !ev;
  const draft = JSON.parse(JSON.stringify(ev || newEvent(opts.defaults || {})));
  const occDate = opts.occDate || draft.date;
  const isOccurrence = !isNew && draft.recurrence && occDate !== draft.date;
  const body = `<form class="form" autocomplete="off" onsubmit="return false">
    <input class="input title-input" name="title" placeholder="Intitulé du rendez-vous" value="${esc(draft.title)}">
    <div class="group">
      <label class="row-field toggle"><span>Journée entière</span><input type="checkbox" name="allDay" ${draft.allDay ? 'checked' : ''}><i></i></label>
      <label class="row-field">${icon('calendar')}<span>Date</span><input class="input" type="date" name="date" value="${esc(isOccurrence ? occDate : draft.date)}"></label>
      <div class="time-row" ${draft.allDay ? 'hidden' : ''}>
        <label class="row-field">${icon('clock')}<span>Début</span><input class="input" type="time" name="start" value="${esc(draft.start)}"></label>
        <label class="row-field"><span>Fin</span><input class="input" type="time" name="end" value="${esc(draft.end)}"></label>
      </div>
      <div class="conflict-box" hidden></div>
      ${recurrenceBlock(draft.recurrence, draft.date)}
    </div>
    <div class="group">
      <label class="row-field">${icon('location')}<span>Lieu</span><input class="input" name="location" value="${esc(draft.location)}" placeholder="Adresse ou salle"></label>
      <label class="row-field">${icon('people')}<span>Participants</span><input class="input" name="participants" value="${esc(draft.participants)}" placeholder="Noms ou e-mails, séparés par des virgules"></label>
      <label class="row-field">${icon('video')}<span>Visio</span><input class="input" type="url" name="link" value="${esc(draft.link)}" placeholder="https://…"></label>
      <div class="link-actions">${draft.location ? `<a class="btn ghost small" target="_blank" rel="noopener" href="https://maps.apple.com/?q=${encodeURIComponent(draft.location)}">${icon('location')}Itinéraire</a>` : ''}${/^https?:\/\//.test(draft.link) ? `<a class="btn ghost small" target="_blank" rel="noopener" href="${esc(draft.link)}">${icon('video')}Rejoindre</a>` : ''}</div>
    </div>
    <div class="group">
      <div class="group-label">${icon('bell')}Rappels</div>
      ${remindersBlock(draft.reminders)}
      <button type="button" class="btn ghost small" data-ics>${icon('calplus')}Ajouter au Calendrier iPhone (rappel natif)</button>
    </div>
    <div class="group">
      <label class="row-field">${icon('folder')}<span>Projet</span><select class="select" name="projectId">${projectOptions(draft.projectId)}</select></label>
      <div class="group-label">Couleur</div>
      <div class="color-pick">${['', ...COLORS].map((c) => `<button type="button" class="${(draft.color || '') === c ? 'on' : ''}" data-color="${c}" style="background:${c || 'var(--accent)'}">${c ? '' : 'A'}</button>`).join('')}</div>
      <textarea class="input" name="notes" rows="3" placeholder="Notes">${esc(draft.notes)}</textarea>
    </div>
    ${isNew ? '' : `<div class="group actions-row"><button type="button" class="btn ghost" data-dup>${icon('copy')}Dupliquer</button><button type="button" class="btn ghost danger" data-del>${icon('trash')}Supprimer</button></div>`}
  </form>`;
  openSheet({
    title: isNew ? 'Nouveau rendez-vous' : 'Rendez-vous', full: true, body,
    right: `<button class="btn-text strong" data-save>${isNew ? 'Ajouter' : 'OK'}</button>`,
    onMount(api) {
      const f = $('form', api.el);
      bindRecurrence(f); bindReminders(f);
      if (isNew && !draft.title) setTimeout(() => $('[name="title"]', f).focus(), 300);
      $('.color-pick', f).onclick = (e) => { const b = e.target.closest('[data-color]'); if (!b) return; $$('.color-pick button', f).forEach((x) => x.classList.toggle('on', x === b)); };
      const allDay = $('[name="allDay"]', f);
      const checkConflicts = () => {
        const box = $('.conflict-box', f);
        if (allDay.checked) { box.hidden = true; return; }
        const s = $('[name="start"]', f).value, e = $('[name="end"]', f).value, d = $('[name="date"]', f).value;
        if (!s || !e || !d) { box.hidden = true; return; }
        if (e <= s) { box.hidden = false; box.innerHTML = `${icon('warn')}L'heure de fin doit être après le début.`; return; }
        const c = eventConflicts({ start: s, end: e }, d, draft.id);
        box.hidden = !c.length;
        box.innerHTML = c.length ? `${icon('warn')}Conflit avec : ${c.map((x) => esc(x.kind === 'event' ? x.ref.title : 'créneau « ' + x.ref.title + ' »')).join(', ')}` : '';
      };
      allDay.onchange = () => { $('.time-row', f).hidden = allDay.checked; checkConflicts(); };
      let lastStart = draft.start;
      $('[name="start"]', f).onchange = () => { // décale la fin en conservant la durée
        const s = $('[name="start"]', f).value; const e = $('[name="end"]', f);
        if (s && lastStart && e.value) e.value = minToTime(timeToMin(s) + (timeToMin(e.value) - timeToMin(lastStart)));
        lastStart = s; checkConflicts();
      };
      $('[name="end"]', f).onchange = checkConflicts; $('[name="date"]', f).onchange = checkConflicts;
      checkConflicts();
      const collect = () => {
        const o = { ...draft };
        o.title = $('[name="title"]', f).value.trim();
        o.allDay = allDay.checked; o.date = $('[name="date"]', f).value || today();
        o.start = $('[name="start"]', f).value || '09:00'; o.end = $('[name="end"]', f).value || minToTime(timeToMin(o.start) + 60);
        if (o.end <= o.start) o.end = minToTime(Math.min(1439, timeToMin(o.start) + 60));
        o.location = $('[name="location"]', f).value.trim(); o.participants = $('[name="participants"]', f).value.trim();
        o.link = $('[name="link"]', f).value.trim(); o.notes = $('[name="notes"]', f).value.trim();
        o.reminders = readReminders(f); o.recurrence = readRecurrence(f);
        o.projectId = $('[name="projectId"]', f).value || null;
        o.color = $('.color-pick .on', f)?.dataset.color || null;
        return o;
      };
      $('[data-ics]', f).onclick = () => { const o = collect(); shareOrDownload(icsForEvent(o), `${(o.title || 'rdv').slice(0, 40)}.ics`, 'text/calendar'); };
      $('[data-save]', api.el).onclick = async () => {
        const o = collect();
        if (!o.title) { toast("L'intitulé est obligatoire"); return; }
        if (isOccurrence || (!isNew && draft.recurrence && o.date !== draft.date && occDate !== draft.date)) {
          const choice = await actionMenu('Modifier un rendez-vous récurrent', [{ label: 'Cette occurrence seulement', v: 'one' }, { label: 'Toute la série', v: 'all' }]);
          if (!choice) return;
          if (choice.v === 'one') {
            const series = get('events', draft.id);
            series.exceptions = [...(series.exceptions || []), occDate]; await put('events', series);
            await put('events', { ...o, id: uid(), recurrence: null, exceptions: [], createdAt: null });
            api.close(); toast('Occurrence modifiée'); return;
          }
          o.date = draft.date; // la série garde sa date de départ
        }
        await put('events', o); api.close(); toast(isNew ? 'Rendez-vous ajouté' : 'Rendez-vous enregistré');
      };
      if (!isNew) {
        $('[data-dup]', f).onclick = async () => { const c = { ...collect(), id: uid(), createdAt: null, title: draft.title + ' (copie)' }; await put('events', c); api.close(); toast('Rendez-vous dupliqué'); };
        $('[data-del]', f).onclick = async () => {
          if (draft.recurrence) {
            const c = await actionMenu('Supprimer un rendez-vous récurrent', [{ label: 'Cette occurrence seulement', v: 'one', danger: true }, { label: 'Toute la série', v: 'all', danger: true }]);
            if (!c) return;
            if (c.v === 'one') { const s = get('events', draft.id); s.exceptions = [...(s.exceptions || []), occDate]; await put('events', s); api.close(); toast('Occurrence supprimée'); return; }
          } else if (!(await confirmBox('Supprimer ce rendez-vous ?'))) return;
          const before = get('events', draft.id);
          await remove('events', draft.id); api.close(); toast('Rendez-vous supprimé', { label: 'Annuler', run: () => put('events', before) });
        };
      }
    },
  });
}

// =====================================================================
// Éditeur de projet
// =====================================================================
export function openProjectEditor(p, onSaved) {
  const isNew = !p;
  const d = JSON.parse(JSON.stringify(p || newProject()));
  openSheet({
    title: isNew ? 'Nouveau projet' : 'Modifier le projet',
    right: `<button class="btn-text strong" data-save>${isNew ? 'Créer' : 'OK'}</button>`,
    body: `<form class="form" onsubmit="return false">
      <input class="input title-input" name="name" placeholder="Nom du projet" value="${esc(d.name)}">
      <textarea class="input" name="description" rows="3" placeholder="Description">${esc(d.description)}</textarea>
      <div class="group">
        ${seg('kind', [{ v: 'pro', label: 'Professionnel' }, { v: 'perso', label: 'Personnel' }], d.kind)}
        <div class="group-label">Statut</div>
        ${seg('status', PROJECT_STATUSES, d.status)}
        <label class="row-field">${icon('calendar')}<span>Début</span><input class="input" type="date" name="start" value="${esc(d.start || '')}"></label>
        <label class="row-field">${icon('flag')}<span>Échéance</span><input class="input" type="date" name="due" value="${esc(d.due || '')}"></label>
      </div>
      <div class="group"><div class="group-label">Couleur</div>
        <div class="color-pick">${COLORS.map((c) => `<button type="button" class="${d.color === c ? 'on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}</div></div>
      ${isNew ? '' : `<div class="group actions-row"><button type="button" class="btn ghost danger" data-del>${icon('trash')}Supprimer le projet</button></div>`}
    </form>`,
    onMount(api) {
      const f = $('form', api.el); bindSeg(f);
      if (isNew) setTimeout(() => $('[name="name"]', f).focus(), 300);
      $('.color-pick', f).onclick = (e) => { const b = e.target.closest('[data-color]'); if (!b) return; $$('.color-pick button', f).forEach((x) => x.classList.toggle('on', x === b)); };
      $('[data-save]', api.el).onclick = async () => {
        d.name = $('[name="name"]', f).value.trim(); if (!d.name) { toast('Le nom est obligatoire'); return; }
        d.description = $('[name="description"]', f).value.trim();
        d.kind = segVal(f, 'kind'); d.status = segVal(f, 'status');
        d.start = $('[name="start"]', f).value || null; d.due = $('[name="due"]', f).value || null;
        d.color = $('.color-pick .on', f)?.dataset.color || d.color;
        await put('projects', d); api.close(); toast(isNew ? 'Projet créé' : 'Projet enregistré'); if (onSaved) onSaved(d);
      };
      if (!isNew) $('[data-del]', f).onclick = async () => {
        const n = data.tasks.filter((t) => t.projectId === d.id).length;
        const c = await actionMenu(`Supprimer « ${d.name} » ?`, [
          { label: n ? `Supprimer et garder les ${n} tâches` : 'Supprimer le projet', v: 'keep', danger: true },
          ...(n ? [{ label: `Supprimer avec les ${n} tâches`, v: 'all', danger: true }] : []),
        ]);
        if (!c) return;
        for (const t of data.tasks.filter((t) => t.projectId === d.id)) { if (c.v === 'all') await remove('tasks', t.id); else { t.projectId = null; t.milestoneId = null; await put('tasks', t); } }
        for (const nt of data.notes.filter((x) => x.projectId === d.id)) { nt.projectId = null; await put('notes', nt); }
        await remove('projects', d.id); api.close(); toast('Projet supprimé');
        window.dispatchEvent(new CustomEvent('nav', { detail: { tab: 'projects', project: null } }));
      };
    },
  });
}

// =====================================================================
// Éditeur de note
// =====================================================================
export function openNoteEditor(n, defaults = {}) {
  const isNew = !n;
  const d = JSON.parse(JSON.stringify(n || { id: uid(), title: '', body: '', projectId: null, pinned: false, ...defaults }));
  openSheet({
    title: isNew ? 'Nouvelle note' : 'Note', full: true,
    right: '<button class="btn-text strong" data-save>OK</button>',
    body: `<form class="form" onsubmit="return false">
      <input class="input title-input" name="title" placeholder="Titre" value="${esc(d.title)}">
      <textarea class="input note-body" name="body" rows="12" placeholder="Écrivez…">${esc(d.body)}</textarea>
      <div class="group">
        <label class="row-field">${icon('folder')}<span>Projet</span><select class="select" name="projectId">${projectOptions(d.projectId)}</select></label>
        <label class="row-field toggle"><span>${icon('star')}Épinglée</span><input type="checkbox" name="pinned" ${d.pinned ? 'checked' : ''}><i></i></label>
      </div>
      <div class="group actions-row">
        <button type="button" class="btn ghost" data-totask>${icon('checklist')}Créer une tâche</button>
        ${isNew ? '' : `<button type="button" class="btn ghost danger" data-del>${icon('trash')}Supprimer</button>`}
      </div>
    </form>`,
    onMount(api) {
      const f = $('form', api.el);
      if (isNew) setTimeout(() => $('[name="title"]', f).focus(), 300);
      const collect = () => { d.title = $('[name="title"]', f).value.trim(); d.body = $('[name="body"]', f).value; d.projectId = $('[name="projectId"]', f).value || null; d.pinned = $('[name="pinned"]', f).checked; };
      $('[data-save]', api.el).onclick = async () => {
        collect(); if (!d.title && !d.body.trim()) { api.close(); return; }
        if (!d.title) d.title = d.body.trim().split('\n')[0].slice(0, 60);
        await put('notes', d); api.close(); toast('Note enregistrée');
      };
      $('[data-totask]', f).onclick = () => { collect(); openTaskEditor(null, { title: d.title || d.body.split('\n')[0], notes: d.body, projectId: d.projectId }); };
      if (!isNew) $('[data-del]', f).onclick = async () => { if (await confirmBox('Supprimer cette note ?')) { await remove('notes', d.id); api.close(); toast('Note supprimée'); } };
    },
  });
}
export { promptBox };
