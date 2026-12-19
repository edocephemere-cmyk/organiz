import { parseQuick } from '../js/nlp.js';
const T = '2026-12-19'; // samedi
const cases = [
 'Appeler le comptable lundi à 10 h.',
 'Envoyer le devis à Paul vendredi avant 17 h, priorité haute.',
 'Réunion client tous les mardis à 14 h pendant une heure.',
 'Relancer Sophie dans trois jours.',
 'Acheter du pain',
 'Dentiste le 12 janvier à 9h30',
 'Point équipe demain de 14h à 15h30 #pro @Alpha',
 'Payer le loyer le 5 de chaque mois',
 'Faire du sport tous les lundis et jeudis à 7h',
 'Préparer présentation pour le 23/12 urgent',
 'Rappeler maman dans 2 heures',
 'Déjeuner avec Marc demain midi',
 'Rédiger rapport pendant 1h30 cet après-midi',
 'Envoyer facture fin du mois !!',
 'Appeler le notaire mardi prochain matin',
];
for (const c of cases) { const r = parseQuick(c, { today: T, nowMin: 18*60 }); console.log(c, '\n  =>', JSON.stringify({type:r.type,title:r.title,date:r.date,time:r.time,end:r.endTime,dur:r.duration,prio:r.priority,imp:r.important,rec:r.recurrence,tags:r.tags,proj:r.project,dl:r.deadline})); }
