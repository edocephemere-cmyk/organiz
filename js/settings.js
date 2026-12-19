// Réglages (localStorage)
const KEY = 'organiz.settings';
export const DEFAULTS = {
  theme: 'auto', // auto | light | dark
  accent: '#3B5BDB',
  textSize: 'normal', // compact | normal | large
  workStart: '09:00', workEnd: '18:00', lunchStart: '12:30', lunchEnd: '13:30', protectLunch: true,
  todaySections: ['progress', 'top3', 'agenda', 'overdue', 'today', 'priority', 'upcoming', 'slots', 'tomorrow'],
  hiddenSections: [],
  eisenhower: true, assistant: true,
  notifications: false, quietStart: '21:00', quietEnd: '07:30', quietEnabled: true,
  morningTime: '07:30', eveningTime: '19:00', morningBrief: true, eveningReview: true,
  defaultReminder: 15, // minutes avant
  defaultDuration: 30,
  showCompleted: false,
  agendaShowTasks: true,
  lockEnabled: false, lockPinHash: '', lockCredId: '',
  lastBackup: null, lastMorning: null, lastEvening: null,
  defaultEventMinutes: 60,
  agendaMode: 'day', tasksGroup: 'due', tasksSort: 'auto',
  onboarded: false,
};
let cache;
export function settings() {
  if (!cache) {
    try { cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { cache = { ...DEFAULTS }; }
    // ajoute les sections nouvelles
    for (const s of DEFAULTS.todaySections) if (!cache.todaySections.includes(s)) cache.todaySections.push(s);
  }
  return cache;
}
export function setSetting(k, v) { settings()[k] = v; localStorage.setItem(KEY, JSON.stringify(cache)); }
export function setSettings(obj) { Object.assign(settings(), obj); localStorage.setItem(KEY, JSON.stringify(cache)); }
