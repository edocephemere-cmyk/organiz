// Feuilles transverses : ajout rapide, recherche globale, filtres, personnalisation, priorités du jour.
import { data, put, uid, remove } from './db.js';
import { esc, icon, $, $$, openSheet, toast, actionMenu, closeAllSheets } from './ui.js';
import { parseQuick } from './nlp.js';
import { today, fmtRelative, fmtTime, fmtDuration, fmtDateLong, cap, minToTime, timeToMin } from './dates.js';
import { describeRule } from './recur.js';
import { newTask, newEvent, saveTask, topTasks, isDone, autoSort, toggleFocus, focusTasks, PRIORITIES, STATUSES, allTags, eventsInRange, isFocus } from './model.js';
import { openTaskEditor, openEventEditor, openNoteEditor } from './forms.js';
import { settings, setSetting } from './settings.js';
import { addDays } from './dates.js';

const qaDate = (d) => { const r = fmtRelative(d); return ['Aujourd\'hui', 'Demain', 'Après-demain'].includes(r) ? `${r} · ${fmtDateLong(d)}` : cap(fmtDateLong(d)); };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// =====================================================================
// Ajout rapide (saisie naturelle + dictée)
// =====================================================================
export function openQuickAdd(defaults = {}) {
  let parsed = null; let forceType = null;
  const st = settings();
  openSheet({
    title: 'Ajout rapide', cls: 'quick',
    right: '<button class="btn-text strong" data-add>Ajouter</button>',
    body: `<div class="form">
      <div class="qa-input-wrap">
        <textarea class="input qa-input" rows="2" placeholder="Ex. : Appeler le comptable lundi à 10 h" enterkeyhint="done" autocapitalize="sentences"></textarea>
        <button type="button" class="icon-btn mic" data-mic aria-label="Dicter">${icon('mic')}</button>
      </div>
      <div class="qa-preview"></div>
      <div class="qa-actions">
        <button type="button" class="btn ghost small" data-inbox>${icon('inbox')}Boîte de réception</button>
        <button type="button" class="btn ghost small" data-details>${icon('edit')}Détails…</button>
      </div>
      <details class="qa-help"><summary>Exemples de saisie</summary>
        <ul><li>Envoyer le devis à Paul vendredi avant 17 h, priorité haute</li><li>Réunion client tous les mardis à 14 h pendant une heure</li><li>Relancer Sophie dans trois jours</li><li>Dentiste le 12 mars de 9h à 10h #santé</li><li>Préparer le bilan @ProjetAlpha urgent</li></ul>
        <p class="hint"># ajoute un tag, @ rattache à un projet existant, ! à !!! règle la priorité. Pour dicter, vous pouvez aussi utiliser le micro du clavier de l'iPhone.</p>
      </details>
    </div>`,
    onMount(api) {
      const inp = $('.qa-input', api.el); const prev = $('.qa-preview', api.el);
      if (defaults.text) inp.value = defaults.text;
      setTimeout(() => inp.focus(), 250);
      const findProject = (name) => name ? data.projects.find((p) => norm(p.name).replace(/\s+/g, '') === norm(name) || norm(p.name).startsWith(norm(name))) : null;
      const render = () => {
        const txt = inp.value.trim();
        if (!txt) { prev.innerHTML = ''; parsed = null; return; }
        parsed = parseQuick(txt);
        if (defaults.date && !parsed.date) parsed.date = defaults.date;
        if (forceType) parsed.type = forceType;
        if (parsed.type === 'event' && !parsed.time) { parsed.time = defaults.time || '09:00'; parsed.endTime = minToTime(timeToMin(parsed.time) + (parsed.duration || st.defaultEventMinutes)); }
        if (parsed.type === 'event' && !parsed.endTime) parsed.endTime = minToTime(Math.min(1439, timeToMin(parsed.time) + (parsed.duration || 60)));
        if (parsed.type === 'event' && !parsed.date) parsed.date = today();
        const proj = findProject(parsed.project);
        const chips = [];
        chips.push(`<button type="button" class="chip big ${parsed.type === 'task' ? 'accent' : ''}" data-type="task">${icon('checklist')}Tâche</button><button type="button" class="chip big ${parsed.type === 'event' ? 'accent' : ''}" data-type="event">${icon('calendar')}Rendez-vous</button>`);
        prev.innerHTML = `<div class="qa-types">${chips.join('')}</div>
          <div class="qa-title">${esc(parsed.title || '…')}</div>
          <div class="qa-chips">
            ${parsed.date ? `<span class="chip">${icon('calendar')}${esc(qaDate(parsed.date))}</span>` : '<span class="chip muted">Sans date → boîte de réception</span>'}
            ${parsed.time ? `<span class="chip">${icon('clock')}${parsed.deadline ? 'avant ' : ''}${esc(fmtTime(parsed.time))}${parsed.type === 'event' && parsed.endTime ? ' – ' + esc(fmtTime(parsed.endTime)) : ''}</span>` : ''}
            ${parsed.duration && parsed.type === 'task' ? `<span class="chip">${esc(fmtDuration(parsed.duration))}</span>` : ''}
            ${parsed.priority ? `<span class="chip prio-c-${parsed.priority}">${icon('flag')}Priorité ${esc(PRIORITIES[parsed.priority].label.toLowerCase())}</span>` : ''}
            ${parsed.important ? `<span class="chip">${icon('flag')}Important</span>` : ''}
            ${parsed.recurrence ? `<span class="chip">${icon('repeat')}${esc(describeRule(parsed.recurrence))}</span>` : ''}
            ${parsed.project ? `<span class="chip ${proj ? '' : 'warn'}">${icon('folder')}${esc(proj ? proj.name : parsed.project + ' (projet inconnu)')}</span>` : ''}
            ${parsed.tags.map((g) => `<span class="chip tag">#${esc(g)}</span>`).join('')}
          </div>`;
      };
      inp.addEventListener('input', render); render();
      prev.addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { forceType = b.dataset.type; render(); } });
      const build = () => {
        if (!parsed || !parsed.title) return null;
        const proj = findProject(parsed.project);
        if (parsed.type === 'event') {
          return { kind: 'event', obj: newEvent({ title: parsed.title, date: parsed.date || today(), start: parsed.time, end: parsed.endTime, recurrence: parsed.recurrence, projectId: proj ? proj.id : (defaults.projectId || null) }) };
        }
        return { kind: 'task', obj: newTask({ title: parsed.title, due: parsed.date, time: parsed.time, duration: parsed.duration || 0, priority: parsed.priority, important: parsed.important, recurrence: parsed.recurrence, tags: parsed.tags, projectId: proj ? proj.id : (defaults.projectId || null), status: defaults.status || 'todo', reminders: parsed.time ? [st.defaultReminder] : [] }) };
      };
      const add = async () => {
        const b = build(); if (!b) { toast('Saisissez un titre'); return; }
        if (b.kind === 'event') await put('events', b.obj); else await saveTask(b.obj);
        api.close();
        toast(b.kind === 'event' ? `Rendez-vous ajouté · ${fmtRelative(b.obj.date).toLowerCase()} ${fmtTime(b.obj.start)}` : b.obj.due ? `Tâche ajoutée · ${fmtRelative(b.obj.due).toLowerCase()}` : 'Ajoutée à la boîte de réception', {
          label: 'Modifier', run: () => (b.kind === 'event' ? openEventEditor(data.events.find((x) => x.id === b.obj.id)) : openTaskEditor(data.tasks.find((x) => x.id === b.obj.id))),
        });
      };
      $('[data-add]', api.el).onclick = add;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } });
      $('[data-inbox]', api.el).onclick = async () => {
        const txt = inp.value.trim(); if (!txt) { toast('Saisissez un titre'); return; }
        await saveTask(newTask({ title: txt[0].toUpperCase() + txt.slice(1) })); api.close(); toast('Ajoutée à la boîte de réception');
      };
      $('[data-details]', api.el).onclick = () => {
        const b = build(); api.close();
        if (!b) { openTaskEditor(null, { ...defaults, title: inp.value.trim() }); return; }
        if (b.kind === 'event') openEventEditor(null, { defaults: b.obj }); else openTaskEditor(null, b.obj);
      };
      // Dictée (API Web Speech si disponible)
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const mic = $('[data-mic]', api.el);
      if (!SR) mic.onclick = () => { inp.focus(); toast('Touchez le micro du clavier pour dicter'); };
      else {
        let rec = null;
        mic.onclick = () => {
          if (rec) { rec.stop(); return; }
          rec = new SR(); rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = false;
          const base = inp.value ? inp.value.trim() + ' ' : '';
          rec.onresult = (e) => { inp.value = base + [...e.results].map((r) => r[0].transcript).join(''); render(); };
          rec.onerror = (e) => { toast(e.error === 'not-allowed' ? 'Micro refusé. Utilisez le micro du clavier.' : 'Dictée indisponible, utilisez le micro du clavier'); };
          rec.onend = () => { mic.classList.remove('rec'); rec = null; };
          mic.classList.add('rec');
          try { rec.start(); } catch (err) { mic.classList.remove('rec'); rec = null; toast('Dictée indisponible, utilisez le micro du clavier'); }
        };
      }
    },
  });
}

// =====================================================================
// Recherche globale
// =====================================================================
export function openSearch() {
  openSheet({
    title: 'Rechercher', full: true, left: '<button class="btn-text" data-sheet-close>Fermer</button>',
    body: `<div class="form"><div class="search-box">${icon('search')}<input class="input" type="search" placeholder="Tâches, rendez-vous, projets, notes…" autocomplete="off"></div><div class="search-results"></div></div>`,
    onMount(api) {
      const inp = $('input', api.el), out = $('.search-results', api.el);
      setTimeout(() => inp.focus(), 250);
      const run = () => {
        const q = norm(inp.value.trim());
        if (q.length < 2) { out.innerHTML = '<p class="hint center">Tapez au moins 2 caractères. Recherche dans les titres, descriptions, notes, tags, lieux et participants.</p>'; return; }
        const terms = q.split(/\s+/);
        const hit = (...fields) => { const h = norm(fields.flat().join(' ')); return terms.every((t) => h.includes(t)); };
        const tasks = data.tasks.filter((t) => hit(t.title, t.notes, t.memo || '', t.tags || [], (t.checklist || []).map((c) => c.text))).sort(autoSort).slice(0, 30);
        const events = data.events.filter((e) => hit(e.title, e.location, e.participants, e.notes)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
        const projects = data.projects.filter((p) => hit(p.name, p.description, p.notes || '', (p.milestones || []).map((m) => m.title)));
        const notes = data.notes.filter((n) => hit(n.title, n.body));
        const sec = (title, arr, fn) => arr.length ? `<div class="group-title">${title}<span>${arr.length}</span></div><div class="list card flat">${arr.map(fn).join('')}</div>` : '';
        const html = sec('Tâches', tasks, (t) => `<div class="mini-row ${isDone(t) ? 'done' : ''}" data-act="open-task" data-id="${esc(t.id)}">${icon(isDone(t) ? 'check' : 'checklist', 'sm')}<span>${esc(t.title)}</span>${t.due ? `<small>${esc(fmtRelative(t.due))}</small>` : ''}</div>`)
          + sec('Rendez-vous', events, (e) => `<div class="mini-row" data-act="open-event" data-id="${esc(e.id)}" data-date="${esc(e.date)}">${icon('calendar', 'sm')}<span>${esc(e.title)}</span><small>${esc(fmtRelative(e.date))}${e.recurrence ? ' · récurrent' : ''}</small></div>`)
          + sec('Projets', projects, (p) => `<div class="mini-row" data-act="open-project" data-id="${esc(p.id)}"><i class="dot" style="background:${esc(p.color)}"></i><span>${esc(p.name)}</span></div>`)
          + sec('Notes', notes, (n) => `<div class="mini-row" data-act="open-note" data-id="${esc(n.id)}">${icon('note', 'sm')}<span>${esc(n.title || 'Sans titre')}</span></div>`);
        out.innerHTML = html || '<p class="hint center">Aucun résultat</p>';
      };
      inp.addEventListener('input', run); run();
      out.addEventListener('click', (e) => { if (e.target.closest('[data-act="open-project"]')) api.close(); });
    },
  });
}

// =====================================================================
// Filtres (et vues enregistrables)
// =====================================================================
export function openFilter(current, onApply, viewToEdit) {
  const f = JSON.parse(JSON.stringify(current || {}));
  const multi = (name, list, sel) => `<div class="chips-pick" data-multi="${name}">${list.map((o) => `<button type="button" class="chip big ${(sel || []).map(String).includes(String(o.v)) ? 'accent' : ''}" data-v="${esc(o.v)}">${esc(o.label)}</button>`).join('')}</div>`;
  openSheet({
    title: viewToEdit ? 'Modifier la vue' : 'Filtres', full: true,
    right: '<button class="btn-text strong" data-apply>Appliquer</button>',
    body: `<form class="form" onsubmit="return false">
      ${viewToEdit ? `<input class="input" name="vname" value="${esc(viewToEdit.name)}" placeholder="Nom de la vue">` : ''}
      <div class="group-label">Statut</div>${multi('status', STATUSES, f.status)}
      <div class="group-label">Priorité</div>${multi('priority', PRIORITIES.map((p) => ({ v: p.v, label: p.label })), f.priority)}
      <div class="group">
        <label class="row-field"><span>Date</span><select class="select" name="date">${[['', 'Toutes'], ['today', "Jusqu'à aujourd'hui"], ['week', 'Sous 7 jours'], ['overdue', 'En retard'], ['nodate', 'Sans échéance'], ['range', 'Période…']].map(([v, l]) => `<option value="${v}" ${f.date === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="range-row" ${f.date === 'range' ? '' : 'hidden'}><label class="row-field"><span>Du</span><input class="input" type="date" name="from" value="${esc(f.from || '')}"></label><label class="row-field"><span>Au</span><input class="input" type="date" name="to" value="${esc(f.to || '')}"></label></div>
        <label class="row-field"><span>Projet</span><select class="select" name="projectId"><option value="">Tous</option>${data.projects.map((p) => `<option value="${esc(p.id)}" ${f.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="row-field"><span>Catégorie</span><select class="select" name="categoryId"><option value="">Toutes</option>${data.categories.map((c) => `<option value="${esc(c.id)}" ${f.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="row-field"><span>Tag</span><select class="select" name="tag"><option value="">Tous</option>${allTags().map((t) => `<option ${f.tag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="row-field"><span>Durée maximale</span><select class="select" name="maxDuration">${[['', 'Toutes'], [15, '15 min'], [30, '30 min'], [60, '1 h'], [120, '2 h']].map(([v, l]) => `<option value="${v}" ${String(f.maxDuration || '') === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="row-field toggle"><span>Importantes uniquement</span><input type="checkbox" name="important" ${f.important ? 'checked' : ''}><i></i></label>
      </div>
      <div class="group actions-row">
        <button type="button" class="btn ghost" data-clear>Effacer</button>
        ${viewToEdit ? `<button type="button" class="btn ghost danger" data-delview>${icon('trash')}Supprimer la vue</button>` : `<button type="button" class="btn ghost" data-save-view>${icon('filter')}Enregistrer comme vue</button>`}
      </div>
    </form>`,
    onMount(api) {
      const form = $('form', api.el);
      form.addEventListener('click', (e) => { const b = e.target.closest('[data-multi] [data-v]'); if (b) b.classList.toggle('accent'); });
      $('[name="date"]', form).onchange = (e) => { $('.range-row', form).hidden = e.target.value !== 'range'; };
      const collect = () => {
        const g = (n) => $(`[name="${n}"]`, form).value;
        const r = {
          status: $$('[data-multi="status"] .accent', form).map((b) => b.dataset.v),
          priority: $$('[data-multi="priority"] .accent', form).map((b) => Number(b.dataset.v)),
          date: g('date'), from: g('from'), to: g('to'), projectId: g('projectId'), categoryId: g('categoryId'), tag: g('tag'),
          maxDuration: Number(g('maxDuration')) || null, important: $('[name="important"]', form).checked,
        };
        if (r.date !== 'range') { delete r.from; delete r.to; }
        return r;
      };
      $('[data-apply]', api.el).onclick = async () => {
        const r = collect();
        if (viewToEdit) { viewToEdit.filter = r; viewToEdit.name = $('[name="vname"]', form).value.trim() || viewToEdit.name; await put('views', viewToEdit); api.close(); toast('Vue enregistrée'); return; }
        onApply(r); api.close();
      };
      $('[data-clear]', api.el).onclick = () => { if (viewToEdit) { $$('.accent', form).forEach((b) => b.classList.remove('accent')); form.reset(); return; } onApply({}); api.close(); };
      const sv = $('[data-save-view]', api.el);
      if (sv) sv.onclick = async () => {
        const { promptBox } = await import('./ui.js');
        const name = await promptBox('Nom de la vue', '', 'Ex. : Appels rapides, Pro urgent…');
        if (!name) return;
        const v = { id: uid(), name, filter: collect() }; await put('views', v); onApply({}, 'view:' + v.id); api.close(); toast('Vue enregistrée');
      };
      const dv = $('[data-delview]', api.el);
      if (dv) dv.onclick = async () => { await remove('views', viewToEdit.id); api.close(); onApply({}, 'all'); toast('Vue supprimée'); };
    },
  });
}

// =====================================================================
// Choisir les 3 priorités du jour
// =====================================================================
export function openFocusPicker() {
  const d = today();
  const cands = topTasks().filter((t) => !isDone(t) && ((t.due && t.due <= addDays(d, 7)) || t.priority >= 2 || t.important || t.scheduledDate === d || isFocus(t))).sort((a, b) => (isFocus(b) - isFocus(a)) || autoSort(a, b)).slice(0, 25);
  const others = topTasks().filter((t) => !isDone(t) && !cands.includes(t)).sort(autoSort).slice(0, 20);
  openSheet({
    title: 'Mes 3 priorités du jour', full: true, right: '<button class="btn-text strong" data-sheet-close>OK</button>',
    body: `<div class="form"><p class="hint">Choisissez jusqu'à 3 tâches essentielles. Elles restent en tête de votre écran Aujourd'hui.</p><div class="focus-list"></div></div>`,
    onMount(api) {
      const box = $('.focus-list', api.el);
      const render = () => {
        const n = focusTasks(d).filter((t) => !isDone(t)).length;
        const row = (t) => `<button class="pick-btn ${isFocus(t) ? 'on' : ''}" data-id="${esc(t.id)}">${icon('star')}<span>${esc(t.title)}</span><small>${t.due ? esc(fmtRelative(t.due)) : ''}${t.priority >= 3 ? ' · haute' : ''}</small></button>`;
        box.innerHTML = `<div class="group-label">Sélection ${n}/3</div>${cands.map(row).join('')}${others.length ? `<div class="group-label">Autres tâches</div>${others.map(row).join('')}` : ''}${!cands.length && !others.length ? '<div class="empty">Aucune tâche ouverte</div>' : ''}`;
      };
      render();
      box.onclick = async (e) => { const b = e.target.closest('[data-id]'); if (!b) return; const t = data.tasks.find((x) => x.id === b.dataset.id); if (!(await toggleFocus(t))) toast('Maximum 3 priorités. Retirez-en une d\'abord.'); render(); };
    },
  });
}

// =====================================================================
// Personnaliser l'écran Aujourd'hui
// =====================================================================
const SECTION_LABELS = { progress: 'Avancement de la journée', top3: 'Mes 3 priorités', agenda: 'Agenda du jour', overdue: 'Tâches en retard', today: "À faire aujourd'hui", priority: 'Prioritaires à venir', upcoming: 'Prochaines échéances', slots: 'Créneaux disponibles', tomorrow: 'Aperçu de demain' };
export function openCustomizeToday() {
  openSheet({
    title: "Écran Aujourd'hui", right: '<button class="btn-text strong" data-sheet-close>OK</button>',
    body: '<div class="form"><p class="hint">Affichez, masquez et réordonnez les blocs.</p><div class="cust-list"></div></div>',
    onMount(api) {
      const box = $('.cust-list', api.el);
      const render = () => {
        const st = settings();
        box.innerHTML = st.todaySections.map((k, i) => `<div class="cust-row"><label class="row-field toggle grow"><span>${esc(SECTION_LABELS[k] || k)}</span><input type="checkbox" data-k="${k}" ${st.hiddenSections.includes(k) ? '' : 'checked'}><i></i></label>
          <button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Monter">${icon('chevronL', 'rot90')}</button><button class="icon-btn" data-down="${i}" ${i === st.todaySections.length - 1 ? 'disabled' : ''} aria-label="Descendre">${icon('chevronR', 'rot90')}</button></div>`).join('');
      };
      render();
      box.addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; const h = new Set(settings().hiddenSections); e.target.checked ? h.delete(k) : h.add(k); setSetting('hiddenSections', [...h]); window.dispatchEvent(new Event('settings')); });
      box.addEventListener('click', (e) => {
        const u = e.target.closest('[data-up]'), dn = e.target.closest('[data-down]'); if (!u && !dn) return;
        const arr = [...settings().todaySections]; const i = Number((u || dn).dataset.up ?? (u || dn).dataset.down); const j = u ? i - 1 : i + 1;
        [arr[i], arr[j]] = [arr[j], arr[i]]; setSetting('todaySections', arr); render(); window.dispatchEvent(new Event('settings'));
      });
    },
  });
}

// =====================================================================
// Menu du bouton + (appui long)
// =====================================================================
export function addMenu(ctx = {}) {
  actionMenu('Ajouter', [
    { label: 'Tâche détaillée', icon: 'checklist', run: () => openTaskEditor(null, ctx.task || {}) },
    { label: 'Rendez-vous', icon: 'calendar', run: () => openEventEditor(null, { defaults: ctx.event || {} }) },
    { label: 'Note', icon: 'note', run: () => openNoteEditor(null) },
    { label: 'Projet', icon: 'folder', run: async () => { const { openProjectEditor } = await import('./forms.js'); openProjectEditor(null); } },
  ]);
}
