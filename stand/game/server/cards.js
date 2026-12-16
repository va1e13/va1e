import fs from 'node:fs';
import path from 'node:path';
import { VERSES, SPECIAL, SPECIAL_VERSE } from '../data/roster.js';
import { RARITY, ROLES, STAR_BONUS, STAR_LEVEL_CAP, GACHA, BATTLE, BOSSES, ITEMS, NEWYEAR } from './config.js';

const ART_DIR = path.join(import.meta.dirname, '..', 'public', 'cards');
const BOSS_DIR = path.join(import.meta.dirname, '..', 'public', 'visuals', 'bosses');

export const CARDS = [];
export const CARD = Object.create(null); // без прототипа: CARD['__proto__'] и CARD['constructor'] — не карты (11.11.2026)
export const VERSE = {};

for (const v of VERSES) {
  VERSE[v.id] = { id: v.id, name: v.name, ...(v.short ? { short: v.short } : {}), color: v.color }; // short — имя для тесных мест
  v.cards.forEach(([name, rarity, style, role], i) => {
    add({ id: `${v.id}-${i + 1}`, name, verse: v.id, rarity, style, role });
  });
}
VERSE[SPECIAL_VERSE.id] = SPECIAL_VERSE;
for (const s of SPECIAL) add({ ...s, special: true });

function add(c) {
  if (!RARITY[c.rarity] || !ROLES[c.role]) throw new Error('Плохая карта в roster.js: ' + JSON.stringify(c));
  CARDS.push(c);
  CARD[c.id] = c;
}

export const POOL_ALL = CARDS.filter((c) => !c.special);

// Карта, созданная в админке бота (data/roster.js не меняется): добавляется при старте и сразу после создания.
export function addCard(c) {
  add(c);
  if (!c.special) POOL_ALL.push(c);
  return c;
}
export const VERSE_IDS = VERSES.map((v) => v.id);

// Боссы Испытаний (config BOSSES): карта только для боя — их нет ни в CARDS / CARD, ни в пулах круток, лавки и
// перековки, поэтому ни выпасть, ни попасть в коллекцию, обмен или админку карт они не могут.
export const BOSS = {};
// боссы рейда новогоднего ивента (14.12.2026, config.js NEWYEAR.raid.bosses, game/newyear.js) — такие же карты только для боя
export const RAID_BOSSES = NEWYEAR.raid.bosses;
for (const b of [...BOSSES, ...RAID_BOSSES]) {
  if (!RARITY[b.rarity] || !ROLES[b.role]) throw new Error('Плохой босс в config.js: ' + b.id);
  BOSS[b.id] = { id: b.id, name: b.name, verse: b.verse, rarity: b.rarity, style: b.style, role: b.role, boss: true };
}
// Карта бойца: тянка или босс (battle.js buildUnits)
export const unitCard = (id) => CARD[id] || BOSS[id];
// Арт боссов для ростера: public/visuals/bosses/<id>.webp, уменьшенные sm/<id>.webp (400 px — карта в бою) и xs/<id>.webp
// (168 px — кружки 48 px: плашка на арене, ряд дней; tools/thumbs.py); ?v= — время файла, как у карт
export function bossArt() {
  const url = (f) => { let v = 0; try { v = Math.floor(fs.statSync(path.join(BOSS_DIR, f)).mtimeMs); } catch { return null; } return `/visuals/bosses/${f}?v=${v}`; };
  return Object.fromEntries([...BOSSES, ...RAID_BOSSES].map((b) => [b.id, { img: url(`${b.id}.webp`), sm: url(`sm/${b.id}.webp`), xs: url(`xs/${b.id}.webp`), anim: null }]));
}

// Есть ли у карты арт — смотрим папку при каждом запросе ростера (дёшево).
// slot 1 — основной арт (public/cards/<id>.*), slot 2 — второй (public/cards/alt/<id>.*), его видят игроки
// с альтернативным режимом отображения.
// Лёгкая копия: web/<id>.webp рядом (webp q95, в ~5 раз легче PNG, на глаз не отличить) — игрокам отдаём её,
// оригинал остаётся как есть. Админка бота убирает копию, когда арт заменяют или удаляют (admin.js, stash).
export function artInfo(slot = 1, base = ART_DIR) {
  const dir = slot === 2 ? path.join(base, 'alt') : base;
  const web = slot === 2 ? '/cards/alt' : '/cards';
  let files = [], light = [], small = [];
  try { files = fs.readdirSync(dir); } catch {}
  try { light = fs.readdirSync(path.join(dir, 'web')); } catch {}
  try { small = fs.readdirSync(path.join(dir, 'web', 'sm')); } catch {}
  const set = new Set(files), lightSet = new Set(light), smallSet = new Set(small);
  const out = {};
  for (const c of CARDS) {
    let img = ['webp', 'png', 'jpg'].find((e) => set.has(`${c.id}.${e}`));
    if (img && lightSet.has(`${c.id}.webp`)) img = 'light';
    const anim = set.has(`${c.id}.mp4`);
    // ?v= — время файла: арт, заменённый через админку бота, не застрянет в кэше телефона
    const url = (f) => { let v = 0; try { v = Math.floor(fs.statSync(path.join(dir, f)).mtimeMs); } catch {} return `${web}/${f}?v=${v}`; };
    // sm — уменьшенная копия (400 px) для мелких карт: коллекция, десятка, команда, бой; крупно показываем img
    const sm = img && smallSet.has(`${c.id}.webp`) ? url(`web/sm/${c.id}.webp`) : null;
    if (img || anim) out[c.id] = { img: img === 'light' ? url(`web/${c.id}.webp`) : img ? url(`${c.id}.${img}`) : null, sm, anim: anim ? url(`${c.id}.mp4`) : null };
  }
  return out;
}

// Баннеры версов (09.11.2026): идут сразу два (GACHA.bannerSlots), каждый — GACHA.bannerDays (14) дней, второй
// начинается на неделю позже первого. Раз в неделю один уходит и приходит следующий верс по кругу. Баннер номер k
// начинается в BANNER_EPOCH + k недель. Смена — в полночь по Москве, как дни и недели лавки и наград.
// 12.11.2026 расписание сдвинуто на четыре дня (реклама игры в KameCard, «таймер Ван-Писа на 7 дней, Наруто на 14»):
// баннеры того дня продлены — Ван-Пис идёт до конца 19.11, Наруто до конца 26.11; смена теперь в ночь на пятницу
// (до этого — в ночь на понедельник, отсчёт от 02.11). До 13.11 идущими считаются уже баннеры недели 1
// (BANNER_FIRST): иначе на эти сутки вместо Наруто вернулся бы прошлый верс.
const BANNER_EPOCH = Date.UTC(2026, 10, 5, 21); // пятница 06.11.2026, 00:00 МСК
const BANNER_FIRST = 1;
// Круг баннеров (30.11.2026, хозяин игры: «Да, почини»). Строка BANNER_CIRCLES — с какой пятницы (00:00 МСК) и в каком
// порядке баннеры идут дальше: первый верс списка — баннер этой пятницы, следующие — по неделе, после последнего — снова
// первый. Баннер считается по последней строке, начавшейся не позже его, поэтому новая строка не трогает баннеры, которые
// уже шли и идут. Новый верс в VERSES или другой порядок — новая строка в конец: с пятницы, которая ещё не наступила,
// и весь круг с неё (test/banners.test.js сверит даты и что в последнем круге все версы по разу, а без строки для нового
// верса подскажет её). Прежние строки не менять: по ним считаются баннеры, которые уже были у игроков.
// До 30.11.2026 верс баннера k был VERSE_IDS[k % число версов]: верс, добавленный в VERSES после первого круга
// (с 15.01.2027), поменял бы остаток у всех баннеров — и у идущих.
const BANNER_CIRCLES_SRC = [
  ['2026-11-06', ['onepiece', 'naruto', 'bleach', 'jjk', 'kny', 'aot', 'csm', 'opm', 'ft']],
  // 30.11.2026, хозяин игры: «давай поставим новый банер геншина на эту пятницу» — «Геншин Импакт» сразу за «Магической
  // битвой», «Клинок» и следующие — на неделю позже (по прежнему правилу Геншин пришёл бы 08.01.2027, после «Хвоста Феи»)
  ['2026-12-04', ['genshin', 'kny', 'aot', 'csm', 'opm', 'ft', 'onepiece', 'naruto', 'bleach', 'jjk']],
];
const BANNER_WEEK = (GACHA.bannerDays / Math.max(1, GACHA.bannerSlots || 1)) * 86400e3;
// k — номер баннера, который открывает строку (BANNER_EPOCH + k недель)
export const BANNER_CIRCLES = BANNER_CIRCLES_SRC.map(([from, order]) => {
  const [y, m, d] = from.split('-').map(Number);
  return { from, k: Math.round((Date.UTC(y, m - 1, d) - 3 * 3600e3 - BANNER_EPOCH) / BANNER_WEEK), order };
});
// Верс баннера номер k; circles — для проверки (тест подставляет свой круг)
export function bannerVerse(k, circles = BANNER_CIRCLES) {
  let c = circles[0];
  for (const x of circles) if (x.k <= k) c = x;
  const n = c.order.length;
  return c.order[(((k - c.k) % n) + n) % n];
}
// Стенд (tools/dev.js, DEV=1, 30.11.2026): BANNER_PREVIEW=<верс> в окружении — этот верс идёт новым баннером уже сейчас,
// на месте нового по расписанию и с его сроком (посмотреть верс до его очереди); у игроков DEV нет — переменная ничего не меняет
const bannerPreview = () => (process.env.DEV === '1' && VERSE_IDS.includes(process.env.BANNER_PREVIEW) ? process.env.BANNER_PREVIEW : null);
export function activeBanners(now = Date.now()) {
  const slots = Math.max(1, GACHA.bannerSlots || 1);
  const step = (GACHA.bannerDays / slots) * 86400e3;
  const w = Math.max(BANNER_FIRST, Math.floor((now - BANNER_EPOCH) / step));
  const out = [];
  for (let k = w; k > w - slots; k--) {
    const verse = bannerVerse(k);
    // версов меньше, чем баннеров; верс убран из игры, а круг без него не начали — баннера нет (тест это ловит раньше)
    if (!VERSE[verse] || out.some((b) => b.verse === verse)) continue;
    const startsAt = BANNER_EPOCH + k * step;
    out.push({ verse, startsAt, endsAt: startsAt + GACHA.bannerDays * 86400e3, isNew: k === w });
  }
  const pv = bannerPreview();
  if (pv && !out.some((b) => b.verse === pv)) out[0] = { ...out[0], verse: pv };
  return out; // сначала новый, последним — тот, что уйдёт раньше
}
// Баннер по умолчанию — тот, что уйдёт раньше: на него крутит старый клиент (без выбора баннера).
export function currentBanner(now = Date.now()) {
  const list = activeBanners(now);
  return list[list.length - 1];
}

// Неделя Бездны (game/abyss.js) — неделя баннеров: с пятницы 00:00 МСК, в миг смены одного из двух баннеров (BANNER_EPOCH +
// k недель). 05.12.2026 хозяин игры на «перенести смену недели Бездны на пятницу 00:00 МСК, вместе со сменой баннера…»:
// «давай так еще» — оба баннера идут всю неделю Бездны, Луна — тот, что начался в её начале, и тянок против «Уз» можно
// крутить с первого дня (до этого неделя Бездны шла с понедельника — weekKey из config.js — и «Геншин» начался посреди
// неё). Ключ — «a» и номер недели от BANNER_EPOCH: с прежними («w…») он не совпадает, поэтому неделя, начатая по-старому,
// кончается в миг выкладки (в тестовом боте одна неделя так выходит короче обычной). Сверяет test/abyss-week.test.js
export const ABYSS_WEEK = 7 * 86400e3;
const abyssWeekN = (now) => Math.floor((now - BANNER_EPOCH) / ABYSS_WEEK);
export const abyssWeekKey = (now = Date.now()) => `a${abyssWeekN(now)}`;
export const abyssWeekStart = (now = Date.now()) => BANNER_EPOCH + abyssWeekN(now) * ABYSS_WEEK;

// Mythic дня в лавке (09.11.2026; была Mythic недели из баннера): каждый день в полночь по Москве — следующая из всех
// Mythic игры, версы по очереди. Купить — одну в день (shop.js; до вечера 09.11.2026 — одну в неделю): нужная Mythic
// приходит в лавку раз в ~19 дней, раньше — на неделю примерно раз в 18 недель.
export function dailyMythic(now = Date.now()) {
  const lists = VERSE_IDS.map((v) => POOL_ALL.filter((c) => c.verse === v && c.rarity === 'mythic'));
  const list = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) list.push(l[i]);
  const day = Math.floor((now + 3 * 3600e3) / 86400e3);
  return list[((day % list.length) + list.length) % list.length];
}
// когда в лавке следующая Mythic — ближайшая полночь по Москве
export const nextShopDay = (now = Date.now()) => (Math.floor((now + 3 * 3600e3) / 86400e3) + 1) * 86400e3 - 3 * 3600e3;

// Красота (общий рейтинг) карты на уровне и звёздах. Звёзды 6–10 — красно-чёрные (Преображение):
// +5% за каждую, как у золотых. Прежнего множителя ×1,15 за Преображение нет — его заменили звёзды.
// boost — множитель особой карты (SPECIAL в data/roster.js; Основательница ×1,1): от Красоты считаются все статы.
export function beauty(card, level = 1, stars = 1) {
  const r = RARITY[card.rarity];
  const raw = r.base + r.growth * (level - 1);
  return raw * (1 + STAR_BONUS * (stars - 1)) * (card.boost || 1);
}

export function stats(card, level = 1, stars = 1) {
  const b = beauty(card, level, stars);
  const k = ROLES[card.role];
  return {
    beauty: Math.round(b),
    charm: Math.round(b * k.charm),
    style: Math.round(b * 0.5 * k.style),
    charisma: Math.round(b * BATTLE.hpPerBeauty * k.charisma),
    grace: Math.round(40 + b * 0.1 * k.grace),
  };
}

export function levelCap(stars) {
  return STAR_LEVEL_CAP[Math.max(0, Math.min(stars, STAR_LEVEL_CAP.length) - 1)];
}

// ---- Вещи карты (config ITEMS, docs/gildii.md §7; надеть, снять и сшить — game/items.js)
export const ITEM_KINDS = Object.keys(ITEMS.kinds);
export const isItemKind = (k) => typeof k === 'string' && Object.hasOwn(ITEMS.kinds, k);
// качество вещи — целое от 1 до числа качеств
export const isItemQ = (q) => Number.isInteger(q) && q >= 1 && q <= ITEMS.pct.length;
// Сколько вещей можно надеть на карту: по редкости, у Common и Rare — ни одной
export const itemSlots = (card) => (card && Object.hasOwn(ITEMS.slots, card.rarity) ? ITEMS.slots[card.rarity] : 0);
// Что надето на карту на самом деле. e — запись карты у игрока, вещи в ней — it: { вид: качество }. Берутся только
// известные виды и качества, по порядку видов и не больше слотов: запись могла устареть (в админке бота у карты
// сменили редкость — слотов стало меньше). Вещи сверх слотов не работают и считаются свободными. Нет вещей — null.
export function wornItems(card, e) {
  const n = itemSlots(card), it = e?.it;
  if (!n || !e?.u || !it || typeof it !== 'object') return null;
  let out = null, k = 0;
  for (const kind of ITEM_KINDS) {
    if (!Object.hasOwn(it, kind) || !isItemQ(it[kind])) continue;
    if (k++ >= n) break;
    (out ||= {})[kind] = it[kind];
  }
  return out;
}
// Прибавки надетых вещей: { charm: 0.1, charisma: 0.07, crit: 0.04 } — доля к характеристике, у crit — прибавка к шансу
// «Ослепительно» (it — то, что вернул wornItems)
export function itemBonus(it) {
  const out = {};
  if (it) for (const kind of ITEM_KINDS) if (it[kind]) out[ITEMS.kinds[kind].stat] = ITEMS.pct[it[kind] - 1];
  return out;
}
// Вес вещей карты в рейтинге подбора и в показанной силе: на сколько умножается её Красота (ITEMS.rating)
export function itemWeight(it) {
  if (!it) return 1;
  let s = 0;
  for (const kind of ITEM_KINDS) if (it[kind]) s += ITEMS.pct[it[kind] - 1] * (ITEMS.rating[ITEMS.kinds[kind].stat] || 0);
  return 1 + s;
}
// Характеристики карты с надетыми вещами (карточка тянки; в бою прибавки вещей складываются с союзом верса и аурой —
// battle.js buildUnits). plus — сколько вещи прибавили к каждой
export function statsWith(card, level, stars, it) {
  const s = stats(card, level, stars), b = itemBonus(it), plus = {};
  for (const k of Object.keys(b)) {
    if (!Object.hasOwn(s, k)) continue; // шанс «Ослепительно» (crit) — не число на карте: его видно по самой вещи
    const v = Math.round(s[k] * (1 + b[k]));
    plus[k] = v - s[k];
    s[k] = v;
  }
  return { stats: s, plus };
}
