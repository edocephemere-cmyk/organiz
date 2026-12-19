// Onglet « Plus » : notes, statistiques, archives, assistant, catégories, vues, données, réglages.
import { esc, icon, $, $$, toast, confirmBox, promptBox, openSheet, actionMenu } from '../ui.js';
import { data, put, remove, uid, replaceAll } from '../db.js';
import { today, addDays, fmtDateLong, fmtRelative, fmtDuration, cap, DAYS_SHORT, weekday, fromISO } from '../dates.js';
import { topTasks, isDone, overdueTasks, COLORS, allTags, projectProgress, PRIORITIES } from '../model.js';
import { settings, setSetting, setSettings, DEFAULTS } from '../settings.js';
import { emptyState, bar, section, segmented } from '../components.js';
import { notificationsSupported, isStandalone, askPermission } from '../notify.js';
import { hashPin, biometricAvailable, registerBiometric } from '../lock.js';
import { reminderLabel } from '../forms.js';

const PAGES = [
  { v: 'notes', label: 'Notes', icon: 'note', color: '#F59F00' },
  { v: 'assistant', label: 'Assistant', icon: 'sparkle', color: '#7048E8' },
  { v: 'stats', label: 'Statistiques', icon: 'chart', color: '#0CA678' },
  { v: 'archive', label: 'Archives', icon: 'archive', color: '#868E96' },
  { v: 'categories', label: 'Catégories et tags', icon: 'tag', color: '#1098AD' },
  { v: 'views', label: 'Vues enregistrées', icon: 'filter', color: '#3B5BDB' },
  { v: 'data', label: 'Sauvegarde et export', icon: 'download', color: '#E03131' },
  { v: 'settings', label: 'Réglages', icon: 'gear', color: '#495057' },
  { v: 'help', label: 'Installer et aide', icon: 'more', color: '#D6336C' },
];

export function renderMore(ui) {
  const page = ui.morePage;
  if (!page) {
    const st = settings();
    const backupOld = !st.lastBackup || (Date.now() - new Date(st.lastBackup)) > 14 * 86400000;
    return `<header class="page-head"><div><div class="eyebrow">Organiz</div><h1>Plus</h1></div>
        <div class="head-actions"><button class="icon-btn round" data-act="search" aria-label="Rechercher">${icon('search')}</button></div></header>
      ${backupOld && (data.tasks.length || data.events.length) ? `<div class="alert warn clickable" data-act="more-page" data-v="data">${icon('warn')}<span>${st.lastBackup ? 'Dernière sauvegarde il y a plus de 14 jours.' : 'Aucune sauvegarde pour l\'instant.'} Touchez pour sauvegarder vos données.</span></div>` : ''}
      ${!isStandalone() ? `<div class="alert info clickable" data-act="more-page" data-v="help">${icon('download')}<span>Installez Organiz sur l'écran d'accueil pour l'utiliser comme une app.</span></div>` : ''}
      <div class="menu-list card flat">${PAGES.map((p) => `<button class="menu-item" data-act="more-page" data-v="${p.v}"><span class="mi-icon" style="background:${p.color}">${icon(p.icon)}</span><span>${p.label}</span>${p.v === 'notes' ? `<small>${data.notes.length}</small>` : ''}${icon('chevronR', 'chev')}</button>`).join('')}</div>
      <p class="hint center">Vos données restent sur cet appareil. Aucun compte requis.</p>`;
  }
  const back = `<header class="page-head detail"><button class="back" data-act="more-back">${icon('chevronL')}Plus</button></header>`;
  const title = PAGES.find((p) => p.v === page)?.label || '';
  const fn = { notes: pNotes, stats: pStats, archive: pArchive, assistant: pAssistant, categories: pCategories, views: pViews, data: pData, settings: pSettings, help: pHelp }[page];
  return back + `<h1 class="page-title">${esc(title)}</h1>` + (fn ? fn(ui) : '');
}

function pNotes() {
  const notes = [...data.notes].sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  return `<button class="btn full" data-act="new-note">${icon('plus')}Nouvelle note</button>
    ${notes.length ? `<div class="notes-grid">${notes.map((n) => { const p = data.projects.find((x) => x.id === n.projectId); return `<button class="note-card" data-act="open-note" data-id="${esc(n.id)}">${n.pinned ? `<span class="pin">${icon('star', 'sm')}</span>` : ''}<b>${esc(n.title || 'Sans titre')}</b><p>${esc((n.body || '').slice(0, 140))}</p><small>${p ? `<i class="dot" style="background:${esc(p.color)}"></i>${esc(p.name)} · ` : ''}${esc(fmtRelative((n.updatedAt || n.createdAt || today()).slice(0, 10)))}</small></button>`; }).join('')}</div>` : emptyState('note', 'Aucune note', 'Idées, comptes rendus, informations à garder : tout au même endroit.')}`;
}

function pStats() {
  const d = today();
  const days = Array.from({ length: 14 }, (_, i) => addDays(d, i - 13));
  const doneBy = days.map((x) => data.tasks.filter((t) => isDone(t) && (t.completedAt || '').slice(0, 10) === x).length);
  const max = Math.max(1, ...doneBy);
  const week = data.tasks.filter((t) => isDone(t) && (t.completedAt || '').slice(0, 10) >= addDays(d, -6));
  const prevWeek = data.tasks.filter((t) => isDone(t) && (t.completedAt || '').slice(0, 10) >= addDays(d, -13) && (t.completedAt || '').slice(0, 10) < addDays(d, -6));
  const withDue = week.filter((t) => t.due);
  const onTime = withDue.filter((t) => (t.completedAt || '').slice(0, 10) <= t.due).length;
  const open = topTasks().filter((t) => !isDone(t));
  const est = open.reduce((s, t) => s + (t.duration || 0), 0);
  const byProject = data.projects.filter((p) => p.status === 'active').map((p) => ({ p, prog: projectProgress(p), open: open.filter((t) => t.projectId === p.id).length }));
  const byPrio = [3, 2, 1, 0].map((v) => ({ v, n: open.filter((t) => (t.priority || 0) === v).length }));
  const postponed = open.filter((t) => (t.postponedCount || 0) > 0).sort((a, b) => b.postponedCount - a.postponedCount).slice(0, 5);
  const chart = `<svg class="chart" viewBox="0 0 280 120" role="img" aria-label="Tâches terminées par jour sur 14 jours">
    ${doneBy.map((n, i) => { const h = (n / max) * 86; return `<rect x="${i * 20 + 3}" y="${96 - h}" width="14" height="${Math.max(h, 1)}" rx="3" class="${days[i] === d ? 'bar-today' : 'bar'}"><title>${esc(fmtDateLong(days[i]))} : ${n}</title></rect>${n ? `<text x="${i * 20 + 10}" y="${92 - h}" text-anchor="middle" class="bar-val">${n}</text>` : ''}<text x="${i * 20 + 10}" y="112" text-anchor="middle" class="bar-lab">${DAYS_SHORT[weekday(days[i])][0].toUpperCase()}</text>`; }).join('')}</svg>`;
  return `<div class="stat-row big">
      <div><b>${week.length}</b><small>terminées sur 7 jours${prevWeek.length ? ` (${week.length >= prevWeek.length ? '+' : ''}${week.length - prevWeek.length})` : ''}</small></div>
      <div><b>${withDue.length ? Math.round((onTime / withDue.length) * 100) + ' %' : '—'}</b><small>dans les délais</small></div>
      <div><b class="${overdueTasks().length ? 'danger-text' : ''}">${overdueTasks().length}</b><small>en retard</small></div>
      <div><b>${open.length}</b><small>ouvertes${est ? ' · ' + fmtDuration(est) : ''}</small></div></div>
    ${section('Tâches terminées (14 jours)', chart)}
    ${section('Tâches ouvertes par priorité', `<div class="hbars">${byPrio.map((x) => `<div class="hbar"><span>${PRIORITIES[x.v].label}</span>${bar(open.length ? x.n / open.length : 0, PRIORITIES[x.v].color)}<b>${x.n}</b></div>`).join('')}</div>`)}
    ${byProject.length ? section('Avancement des projets actifs', `<div class="hbars">${byProject.map((x) => `<div class="hbar" data-act="open-project" data-id="${esc(x.p.id)}"><span>${esc(x.p.name)}</span>${bar(x.prog, x.p.color)}<b>${Math.round(x.prog * 100)} %</b></div>`).join('')}</div>`) : ''}
    ${postponed.length ? section('Les plus reportées', `<div class="list compact">${postponed.map((t) => `<div class="mini-row" data-act="open-task" data-id="${esc(t.id)}">${icon('repeat', 'sm')}${esc(t.title)}<small>${t.postponedCount} fois</small></div>`).join('')}</div>`) : ''}`;
}

function pArchive() {
  const done = data.tasks.filter((t) => isDone(t) && !t.parentId).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const projs = data.projects.filter((p) => p.status === 'archived' || p.status === 'done');
  const pastEvents = data.events.filter((e) => !e.recurrence && e.date < today()).sort((a, b) => b.date.localeCompare(a.date));
  return `${section(`Tâches terminées`, done.length ? `<div class="list compact">${done.slice(0, 15).map((t) => `<div class="mini-row done" data-act="open-task" data-id="${esc(t.id)}">${icon('check', 'sm')}<span>${esc(t.title)}</span><small>${esc(fmtRelative((t.completedAt || '').slice(0, 10)))}</small></div>`).join('')}</div><button class="add-row" data-nav="tasks" data-list="done">Tout l'historique (${done.length})</button>` : '', { count: done.length, empty: 'Aucune tâche terminée' })}
    ${section('Projets terminés et archivés', projs.length ? `<div class="list compact">${projs.map((p) => `<div class="mini-row" data-act="open-project" data-id="${esc(p.id)}"><i class="dot" style="background:${esc(p.color)}"></i><span>${esc(p.name)}</span><small>${p.status === 'done' ? 'Terminé' : 'Archivé'}</small></div>`).join('')}</div>` : '', { empty: 'Aucun projet archivé' })}
    ${section('Rendez-vous passés', pastEvents.length ? `<div class="list compact">${pastEvents.slice(0, 15).map((e) => `<div class="mini-row" data-act="open-event" data-id="${esc(e.id)}" data-date="${e.date}">${icon('calendar', 'sm')}<span>${esc(e.title)}</span><small>${esc(e.date.split('-').reverse().join('/'))}</small></div>`).join('')}</div>` : '', { empty: 'Aucun rendez-vous passé' })}
    <button class="btn ghost full danger" data-act="clear-history">${icon('trash')}Supprimer les tâches terminées depuis plus de 90 jours</button>`;
}

function pAssistant() {
  return `<p class="hint">${icon('sparkle', 'sm')}L'assistant analyse vos rendez-vous, priorités et durées estimées pour vous faire des propositions. Il ne modifie jamais votre planning sans votre validation. Tout est calculé sur votre appareil.</p>
    <div class="assist-grid">
      <button class="assist-card" data-act="assistant-plan">${icon('clock')}<b>Planning du jour</b><small>Placer mes tâches dans mes créneaux libres</small></button>
      <button class="assist-card" data-act="assistant-plan-tomorrow">${icon('sun')}<b>Planning de demain</b><small>Préparer la journée de demain</small></button>
      <button class="assist-card" data-act="replan-overdue">${icon('repeat')}<b>Replanifier</b><small>Répartir les tâches en retard selon ma charge</small></button>
      <button class="assist-card" data-act="assist-overload">${icon('warn')}<b>Jours surchargés</b><small>Repérer les 14 prochains jours trop pleins</small></button>
      <button class="assist-card" data-act="assist-recap" data-p="day">${icon('today')}<b>Récap du jour</b><small>Ce qui a été fait, ce qui reste</small></button>
      <button class="assist-card" data-act="assist-recap" data-p="week">${icon('chart')}<b>Récap de la semaine</b><small>Bilan et échéances importantes</small></button>
    </div>
    <p class="hint">Pour découper une tâche complexe, ouvrez-la et touchez « Proposer un découpage ».</p>`;
}

function pCategories() {
  const tags = allTags();
  return `${section('Catégories', data.categories.length ? `<div class="list compact">${data.categories.map((c) => `<div class="mini-row"><i class="dot" style="background:${esc(c.color)}"></i><span>${esc(c.name)}</span><small>${data.tasks.filter((t) => t.categoryId === c.id).length}</small><button class="icon-btn" data-act="edit-cat" data-id="${esc(c.id)}" aria-label="Modifier">${icon('edit')}</button></div>`).join('')}</div>` : '', { empty: 'Aucune catégorie', action: `<button class="icon-btn" data-act="new-cat" aria-label="Nouvelle catégorie">${icon('plus')}</button>` })}
    ${section('Tags', tags.length ? `<div class="list compact">${tags.map((g) => `<div class="mini-row"><span class="chip tag">#${esc(g)}</span><small>${data.tasks.filter((t) => (t.tags || []).includes(g)).length} tâches</small><button class="icon-btn" data-act="tag-menu" data-tag="${esc(g)}" aria-label="Actions">${icon('more')}</button></div>`).join('')}</div>` : '', { empty: 'Ajoutez des tags dans une tâche ou avec # dans l\'ajout rapide' })}`;
}
function pViews() {
  return `<p class="hint">Une vue enregistre une combinaison de filtres. Créez-la depuis l'onglet Tâches → Filtres → « Enregistrer comme vue ».</p>
    ${data.views.length ? `<div class="list card flat">${data.views.map((v) => `<div class="mini-row" data-nav="tasks" data-list="view:${esc(v.id)}">${icon('filter', 'sm')}<span>${esc(v.name)}</span>${icon('chevronR', 'chev')}</div>`).join('')}</div>` : emptyState('filter', 'Aucune vue', 'Par exemple « Appels rapides » : tag appel, durée ≤ 15 min.')}`;
}
function pData() {
  const st = settings();
  return `${section('Sauvegarde complète', `<p class="hint">Fichier JSON avec toutes vos données et pièces jointes. Enregistrez-le dans Fichiers ou iCloud Drive. ${st.lastBackup ? `Dernière sauvegarde : ${esc(fmtDateLong(st.lastBackup.slice(0, 10)))}.` : 'Aucune sauvegarde pour l\'instant.'}</p>
      <div class="btn-col"><button class="btn" data-act="backup">${icon('download')}Sauvegarder (JSON)</button>
      <label class="btn ghost file-btn">${icon('upload')}Restaurer une sauvegarde<input type="file" accept=".json,application/json" data-restore hidden></label></div>`)}
    ${section('Exporter', `<div class="btn-col">
      <button class="btn ghost" data-act="export" data-v="csv-tasks">${icon('download')}Tâches (CSV, Excel / Numbers)</button>
      <button class="btn ghost" data-act="export" data-v="csv-projects">${icon('download')}Projets (CSV)</button>
      <button class="btn ghost" data-act="export" data-v="ics">${icon('calendar')}Agenda et tâches datées (ICS)</button></div>
      <p class="hint">Le fichier ICS s'ouvre dans le Calendrier de l'iPhone, Google Agenda ou Outlook, avec les alarmes.</p>`)}
    ${section('Importer un calendrier', `<p class="hint">Importez un fichier .ics exporté de Google Agenda, Outlook ou iCloud. Les événements déjà importés sont mis à jour, sans doublon.</p>
      <label class="btn ghost file-btn">${icon('upload')}Importer un fichier ICS<input type="file" accept=".ics,text/calendar" data-import-ics hidden></label>`)}
    ${section('Zone sensible', `<button class="btn ghost danger full" data-act="reset-all">${icon('trash')}Effacer toutes les données</button>`)}`;
}

function pSettings() {
  const st = settings();
  const opt = (list, v) => list.map(([a, b]) => `<option value="${a}" ${String(a) === String(v) ? 'selected' : ''}>${b}</option>`).join('');
  return `<form class="form settings" onsubmit="return false">
    <div class="group"><div class="group-label">Apparence</div>
      ${segmented('set-theme', [{ v: 'auto', label: 'Auto' }, { v: 'light', label: 'Clair', icon: 'sun' }, { v: 'dark', label: 'Sombre', icon: 'moon' }], st.theme)}
      <div class="group-label">Couleur d'accent</div>
      <div class="color-pick" data-set-accent>${['#3B5BDB', '#1098AD', '#0CA678', '#F76707', '#D6336C', '#7048E8', '#495057'].map((c) => `<button type="button" class="${st.accent === c ? 'on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}</div>
      <label class="row-field"><span>Taille du texte</span><select class="select" data-set="textSize">${opt([['compact', 'Compacte'], ['normal', 'Normale'], ['large', 'Grande']], st.textSize)}</select></label>
      <button type="button" class="btn ghost small" data-act="customize-today">${icon('today')}Personnaliser l'écran Aujourd'hui</button>
    </div>
    <div class="group"><div class="group-label">Journée de travail</div>
      <label class="row-field"><span>Début</span><input class="input" type="time" data-set="workStart" value="${st.workStart}"></label>
      <label class="row-field"><span>Fin</span><input class="input" type="time" data-set="workEnd" value="${st.workEnd}"></label>
      <label class="row-field toggle"><span>Protéger la pause déjeuner</span><input type="checkbox" data-set="protectLunch" ${st.protectLunch ? 'checked' : ''}><i></i></label>
      <label class="row-field"><span>Pause</span><input class="input narrow" type="time" data-set="lunchStart" value="${st.lunchStart}"><input class="input narrow" type="time" data-set="lunchEnd" value="${st.lunchEnd}"></label>
      <label class="row-field"><span>Durée par défaut d'une tâche</span><select class="select" data-set="defaultDuration">${opt([[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 h']], st.defaultDuration)}</select></label>
      <label class="row-field"><span>Durée par défaut d'un rendez-vous</span><select class="select" data-set="defaultEventMinutes">${opt([[30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h']], st.defaultEventMinutes)}</select></label>
    </div>
    <div class="group"><div class="group-label">Méthodes d'organisation (facultatives)</div>
      <label class="row-field toggle"><span>Matrice d'Eisenhower</span><input type="checkbox" data-set="eisenhower" ${st.eisenhower ? 'checked' : ''}><i></i></label>
      <label class="row-field toggle"><span>Assistant d'organisation</span><input type="checkbox" data-set="assistant" ${st.assistant ? 'checked' : ''}><i></i></label>
      <label class="row-field toggle"><span>Afficher les tâches terminées dans « Toutes »</span><input type="checkbox" data-set="showCompleted" ${st.showCompleted ? 'checked' : ''}><i></i></label>
    </div>
    <div class="group"><div class="group-label">Rappels et notifications</div>
      <label class="row-field"><span>Rappel par défaut</span><select class="select" data-set="defaultReminder">${opt([0, 5, 10, 15, 30, 60, 1440].map((v) => [v, reminderLabel(v)]), st.defaultReminder)}</select></label>
      <button type="button" class="btn ghost small" data-act="ask-notif">${icon('bell')}${typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'Notifications autorisées' : 'Autoriser les notifications'}</button>
      <p class="hint">Sur iPhone, les notifications de l'app s'affichent quand elle est ouverte ou récemment utilisée. Pour un rappel garanti même app fermée, utilisez « Ajouter au Calendrier iPhone » dans une tâche ou un rendez-vous.</p>
      <label class="row-field toggle"><span>Ne pas déranger</span><input type="checkbox" data-set="quietEnabled" ${st.quietEnabled ? 'checked' : ''}><i></i></label>
      <label class="row-field"><span>De</span><input class="input narrow" type="time" data-set="quietStart" value="${st.quietStart}"><span>à</span><input class="input narrow" type="time" data-set="quietEnd" value="${st.quietEnd}"></label>
      <label class="row-field toggle"><span>Résumé du matin</span><input type="checkbox" data-set="morningBrief" ${st.morningBrief ? 'checked' : ''}><i></i></label>
      <label class="row-field"><span>Heure du résumé</span><input class="input narrow" type="time" data-set="morningTime" value="${st.morningTime}"></label>
      <label class="row-field toggle"><span>Bilan du soir</span><input type="checkbox" data-set="eveningReview" ${st.eveningReview ? 'checked' : ''}><i></i></label>
      <label class="row-field"><span>Heure du bilan</span><input class="input narrow" type="time" data-set="eveningTime" value="${st.eveningTime}"></label>
    </div>
    <div class="group"><div class="group-label">Confidentialité</div>
      <label class="row-field toggle"><span>${icon('lock')}Verrouiller l'app</span><input type="checkbox" data-act-change="toggle-lock" ${st.lockEnabled ? 'checked' : ''}><i></i></label>
      ${st.lockEnabled ? `<button type="button" class="btn ghost small" data-act="change-pin">Changer le code</button><button type="button" class="btn ghost small" data-act="setup-bio">${st.lockCredId ? 'Face ID / Touch ID activé · réactiver' : 'Activer Face ID / Touch ID'}</button>` : ''}
      <p class="hint">Le verrou masque l'app après 1 minute en arrière-plan. Il ne chiffre pas les données : le code de votre iPhone reste la vraie protection.</p>
    </div>
  </form>`;
}
function pHelp() {
  return `${section('Installer sur iPhone', `<ol class="steps"><li>Ouvrez cette page dans <b>Safari</b>.</li><li>Touchez le bouton <b>Partager</b> (carré avec une flèche).</li><li>Choisissez <b>« Sur l'écran d'accueil »</b>, puis <b>Ajouter</b>.</li><li>Lancez Organiz depuis son icône : plein écran, hors connexion.</li></ol>${isStandalone() ? '<div class="alert ok">' + icon('check') + 'Organiz est installée sur cet appareil.</div>' : ''}`)}
    ${section('Ce que fait Organiz', `<ul class="steps"><li>Fonctionne sans connexion et sans compte : tout est stocké sur l'iPhone.</li><li>Saisie naturelle : « Réunion client tous les mardis à 14 h pendant une heure ».</li><li>Dictée : micro du clavier iPhone dans n'importe quel champ.</li><li>Rappels garantis : bouton « Ajouter au Calendrier iPhone » (alarme native, synchronisée avec iCloud, Google ou Outlook selon votre calendrier par défaut).</li><li>Raccourci Siri : créez dans l'app Raccourcis une action « Ouvrir l'URL » vers cette page avec <code>?add=</code> suivi du texte.</li></ul>`)}
    ${section('Limites connues', `<ul class="steps"><li>Pas de widgets d'écran d'accueil ni de rappels géolocalisés (réservés aux apps natives).</li><li>Les notifications de l'app ne partent pas quand elle est fermée : utilisez l'export vers le Calendrier pour les rappels importants.</li><li>Pas de lecture directe de vos calendriers iCloud, Google ou Outlook : importez un fichier .ics pour les afficher.</li><li>Pensez à sauvegarder régulièrement (Plus → Sauvegarde et export).</li></ul>`)}
    <p class="hint center">Organiz · version 1.0</p>`;
}

// ---------- Interactions propres aux pages
export function mountMore(root, ui, actions) {
  const form = $('.settings', root);
  if (form) {
    form.addEventListener('change', async (e) => {
      const k = e.target.dataset.set;
      if (k) {
        const v = e.target.type === 'checkbox' ? e.target.checked : (['defaultDuration', 'defaultEventMinutes', 'defaultReminder'].includes(k) ? Number(e.target.value) : e.target.value);
        setSetting(k, v); actions.applyTheme(); window.dispatchEvent(new Event('settings'));
      }
      if (e.target.dataset.actChange === 'toggle-lock') {
        if (e.target.checked) { const ok = await setupPin(); if (!ok) e.target.checked = false; }
        else { setSettings({ lockEnabled: false, lockPinHash: '', lockCredId: '' }); toast('Verrouillage désactivé'); }
        window.dispatchEvent(new Event('settings'));
      }
    });
    form.addEventListener('click', (e) => {
      const c = e.target.closest('[data-set-accent] [data-color]');
      if (c) { setSetting('accent', c.dataset.color); actions.applyTheme(); window.dispatchEvent(new Event('settings')); }
    });
  }
  const restore = $('[data-restore]', root);
  if (restore) restore.onchange = async () => {
    const f = restore.files[0]; if (!f) return;
    if (!(await confirmBox('Restaurer cette sauvegarde ? Les données actuelles seront remplacées.', 'Restaurer'))) { restore.value = ''; return; }
    try { const { restoreJSON } = await import('../io.js'); const r = await restoreJSON(await f.text()); toast(`Restauré : ${r.tasks} tâches, ${r.events} rendez-vous, ${r.projects} projets`); }
    catch (err) { toast(err.message || 'Fichier illisible'); }
    restore.value = '';
  };
  const ics = $('[data-import-ics]', root);
  if (ics) ics.onchange = async () => {
    const f = ics.files[0]; if (!f) return;
    try { const { importICS } = await import('../io.js'); const r = await importICS(await f.text()); toast(`${r.added} ajouté${r.added > 1 ? 's' : ''}, ${r.updated} mis à jour`); }
    catch (err) { toast('Fichier ICS illisible'); }
    ics.value = '';
  };
  return () => {};
}
export async function setupPin() {
  const pin = await promptPin('Choisissez un code (4 à 8 chiffres)');
  if (!pin) return false;
  const again = await promptPin('Confirmez le code');
  if (again !== pin) { toast('Les codes ne correspondent pas'); return false; }
  setSettings({ lockEnabled: true, lockPinHash: await hashPin(pin), lockPinLength: pin.length });
  toast('Verrouillage activé');
  if (await biometricAvailable()) {
    const r = await actionMenu('Utiliser aussi Face ID / Touch ID ?', [{ label: 'Activer', v: true }]);
    if (r) { try { await registerBiometric(); toast('Face ID / Touch ID activé'); } catch (e) { toast('Activation impossible sur cet appareil'); } }
  }
  return true;
}
function promptPin(title) {
  return promptBox(title, '', '••••', 'password').then((v) => { if (v == null || v === '') return null; if (!/^\d{4,8}$/.test(v)) { toast('Le code doit contenir 4 à 8 chiffres'); return null; } return v; });
}
