/* ================= core: constants, data, helpers ================= */
const W = 96, H = 64, TILE = 20;
const P = 5, BAND = 6, REB = 7; // factions: 0-4 kingdoms, 5 player, 6 bandits, 7 rebels
const SAVE_KEY = 'throne-road-save-v1';

let RNG = Math.random;
const rr = (a, b) => a + RNG() * (b - a);
const ri = (a, b) => Math.floor(rr(a, b + 1));
const pick = a => a[Math.floor(RNG() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = n => Math.round(n).toLocaleString('en-US');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dist = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const eucl = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(RNG() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const T = { WATER: 0, SAND: 1, PLAIN: 2, FOREST: 3, HILL: 4, MOUNT: 5 };
const TERR = [
  { name: 'ماء', cost: 99, def: 0 },
  { name: 'صحراء', cost: 1.4, def: 0 },
  { name: 'سهل', cost: 1, def: 0 },
  { name: 'غابة', cost: 1.8, def: 0.12 },
  { name: 'تلال', cost: 2.3, def: 0.22 },
  { name: 'جبال', cost: 3.5, def: 0.35 },
];

const UT = ['inf', 'arc', 'cav'];
const UNITS = {
  inf: { name: 'مشاة', ic: '🛡️', atk: 6, hp: 10, cost: 60, up: 0.35, spd: 1 },
  arc: { name: 'رماة', ic: '🏹', atk: 9, hp: 7, cost: 80, up: 0.5, spd: 1 },
  cav: { name: 'فرسان', ic: '🐎', atk: 13, hp: 12, cost: 150, up: 0.9, spd: 1.5 },
};
const COUNTER = { inf: { inf: 1, arc: 0.9, cav: 1.4 }, arc: { inf: 1.3, arc: 1, cav: 0.85 }, cav: { inf: 0.8, arc: 1.4, cav: 1 } };
const uTot = u => u.inf + u.arc + u.cav;
const strength = u => u.inf * 14 + u.arc * 15 + u.cav * 24;
const uCopy = u => ({ inf: u.inf, arc: u.arc, cav: u.cav });
const uCost = u => u.inf * UNITS.inf.cost + u.arc * UNITS.arc.cost + u.cav * UNITS.cav.cost;
const uUpkeep = u => u.inf * UNITS.inf.up + u.arc * UNITS.arc.up + u.cav * UNITS.cav.up;

const BUILD = {
  farm: { ic: '🌾', name: 'مزرعة', gold: 400, mat: 30, d: '+9 طعام يوميًا' },
  house: { ic: '🏠', name: 'بيوت', gold: 500, mat: 60, d: '+25 سعة سكان' },
  barracks: { ic: '⚔️', name: 'ثكنة', gold: 900, mat: 80, d: 'تجنيد الجنود' },
  clinic: { ic: '🩺', name: 'عيادة', gold: 700, mat: 50, d: 'صحة أفضل وأقل وباء' },
  wall: { ic: '🧱', name: 'سور', gold: 1200, mat: 150, d: '+20% دفاع (حتى 3)' },
  market: { ic: '🏪', name: 'سوق', gold: 800, mat: 40, d: '+14 ذهب يوميًا' },
  mine: { ic: '⛏️', name: 'ورشة ومنجم', gold: 600, mat: 20, d: '+6 مواد يوميًا' },
};
const SLOTS = { village: 5, town: 8, city: 12, camp: 0 };
const POPCAP = { village: 70, town: 160, city: 320, camp: 30 };
const TYPE_AR = { village: 'قرية', town: 'مدينة', city: 'عاصمة', camp: 'معسكر قطاع طرق' };
const TYPE_IC = { village: '🏘️', town: '🏰', city: '🕌', camp: '⛺' };

const KCOL = ['#d1495b', '#3a7bd5', '#e07a1f', '#8e5bd1', '#4f9d4f'];
const PCOL = '#ffd166', BCOL = '#5b5b5b', RCOL = '#9a9a9a';
const facColor = f => f < 5 ? KCOL[f] : f === P ? PCOL : f === BAND ? BCOL : RCOL;

const KNAMES = ['سلطنة النخيل', 'مملكة الصقر', 'إمارة الحصن', 'سلطنة الواحة', 'مملكة الجبل'];
const RULERS = ['السلطان هارون', 'الملك ماجد', 'الأمير رشيد', 'السلطان طارق', 'الملك جعفر', 'الأمير فهد', 'الملك زياد', 'السلطان مالك'];
const PLACES = ['الحمراء', 'وادي الشمس', 'عين النخيل', 'قلعة الريح', 'رأس الجبل', 'مرج الزهور', 'بئر الذهب', 'حصن الصقر', 'تل الغروب', 'روضة الوادي', 'ثنية الجبل', 'مرسى الدرّة', 'سهل القمح', 'حدائق النور', 'قمة الشرف', 'وادي السلام', 'جرف الملح', 'نبع الأمل', 'حجر الزاوية', 'ربوة الخيل', 'شاطئ الأصداف', 'ممر الريح', 'عقبة الذئب', 'درب القوافل', 'واحة الظل', 'قصر الرمال', 'عين الصقور', 'مجمع الأنهار', 'حصن الأسد', 'تلعة البرق', 'سفح الغيم', 'مضارب الندى', 'ديار الكرم', 'ظهر الجمل', 'خليج اللؤلؤ', 'قرن الغزال', 'أرض الفرسان', 'نجد الأصيل', 'دار السعد', 'بوابة الشمال', 'مفرق الطرق', 'مدينة النور', 'ضفاف الوادي', 'ساحل الأمان'];
const LEADERS = ['خالد', 'سعد', 'نايف', 'بدر', 'عادل', 'ماهر', 'يزن', 'صالح', 'جابر', 'نبيل', 'رائد', 'هيثم', 'مازن', 'عمر', 'فراس', 'غسان'];
const BANDIT_NAMES = ['عصابة الذئب', 'لصوص الصحراء', 'قطاع الجبل', 'فرسان الظلام', 'عصابة الأفعى', 'رجال الليل'];
