# Organiz — tâches, rendez-vous et projets

Web app installable (PWA) pour iPhone, en français, qui fonctionne hors connexion et sans compte.
Aucune dépendance, aucun outil de compilation : ce sont des fichiers HTML, CSS et JavaScript.

## Installer sur l'iPhone
1. Ouvrir l'adresse publiée dans **Safari**.
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.

## Essayer sur le Mac
Dans le Terminal, depuis ce dossier : `python3 -m http.server 8000`, puis ouvrir http://localhost:8000.

## Structure
- `index.html`, `manifest.webmanifest`, `sw.js` (hors connexion), `icons/`
- `css/app.css` — design clair/sombre
- `js/app.js` — navigation et actions · `js/db.js` — stockage IndexedDB
- `js/model.js` — logique (tâches, récurrences, créneaux, conflits) · `js/recur.js` · `js/dates.js`
- `js/nlp.js` — saisie naturelle en français · `js/assistant.js` — propositions de planning
- `js/forms.js`, `js/sheets.js` — formulaires · `js/notify.js` — rappels · `js/lock.js` — verrouillage
- `js/io.js` — export CSV / JSON / ICS, import ICS, sauvegarde et restauration
- `js/views/` — Aujourd'hui, Agenda, Tâches, Projets, Plus

## Tests
`node tests/nlp.test.mjs` affiche l'analyse de 15 phrases d'exemple.

## Limites (web sur iPhone)
Pas de widgets, Siri natif, rappels géolocalisés ni notifications app fermée.
Les rappels fiables passent par « Ajouter au Calendrier iPhone » (fichier .ics avec alarme).
