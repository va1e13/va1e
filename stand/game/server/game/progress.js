// Прокачка карт, продажа осколков, команда, выборы наград, профиль.

import { RARITY, levelCost, PROFILE, TITLES, TRANSFORM, DISTILL, TEAM_SLOTS, transformEssence, redStarEssence, redShardsLeft, weekKey, plural } from '../config.js';
import { CARD, POOL_ALL, VERSE, levelCap, statsWith, wornItems } from '../cards.js';
import { seasonTitleName } from './season.js';
import { addShards, addTitle, bumpTask, checkTitles, fail, grantFullCard, islandGot, islandIndex, recalcPower, takeShards, teamPower, unitOf } from './user.js';
import { LOOKS, PROFILE_BGS, SHOWCASES } from '../../public/cosmetics.js';
import { setEmoDeck } from './looks.js';

// id карты из запроса — только строка: массив [id] как ключ объекта читается так же, как id (см. teamReady в user.js)
function owned(u, id) {
  if (typeof id !== 'string' || !CARD[id]) fail('Нет такой карты');
  const e = u.cards[id];
  if (!e || !e.u) fail('Эта карта ещё не открыта');
  return e;
}

export function levelUp(u, id, n = 1) {
  const e = owned(u, id);
  const rarity = CARD[id].rarity;
  let done = 0, spent = 0;
  for (let k = 0; k < n; k++) {
    if (e.lv >= levelCap(e.st)) break;
    const cost = levelCost(e.lv, rarity);
    if (u.iskry < cost) break;
    u.iskry -= cost;
    spent += cost;
    e.lv += 1;
    done += 1;
  }
  if (!done) fail(e.lv >= levelCap(e.st) ? 'Потолок уровня: нужна следующая звезда' : 'Не хватает искр');
  bumpTask(u, 'upgrade', done);
  recalcPower(u);
  return { levels: done, spent, level: e.lv };
}

// Звезда: золотые 2–5 — за осколки этой тянки; после Преображения красно-чёрные 2–5 (звёзды 7–10) —
// за столько же осколков, сколько золотые 2–5, плюс эссенция (config.js, TRANSFORM).
export function starUp(u, id) {
  const e = owned(u, id);
  const rarity = CARD[id].rarity;
  if (e.st === 5) fail(`Следующая звезда — Преображение, с ${TRANSFORM.level}-го уровня`);
  if (e.st >= 10) fail('Все звёзды собраны');
  const red = e.st > 5;
  const k = red ? e.st - 4 : e.st + 1; // номер новой звезды: золотой 2–5 или красно-чёрной 2–5
  const need = RARITY[rarity].stars[k - 2];
  const ess = red ? redStarEssence(rarity, k) : 0;
  if (e.s < need) fail(`Нужно ${need} ${plural(need, 'осколок', 'осколка', 'осколков')} этой тянки`);
  if ((u.essence || 0) < ess) fail(`Нужно ${ess} эссенции`);
  takeShards(e, need);
  if (ess) u.essence -= ess;
  e.st += 1;
  bumpTask(u, 'upgrade', 1);
  recalcPower(u);
  return { stars: e.st, red: red ? k : 0 };
}

// Преображение: 5 звёзд и 50-й уровень → первая красно-чёрная звезда (звёзды 6), потолок 60, второй арт.
export function transform(u, id) {
  const e = owned(u, id);
  const rarity = CARD[id].rarity;
  if (e.st > 5) fail('Она уже преображена');
  if (e.st < 5) fail('Сначала нужны все 5 звёзд');
  if (e.lv < TRANSFORM.level) fail(`Преображение — с ${TRANSFORM.level}-го уровня`);
  const ess = transformEssence(rarity), cost = TRANSFORM.iskry[rarity];
  if ((u.essence || 0) < ess) fail(`Нужно ${ess} эссенции`);
  if (u.iskry < cost) fail('Не хватает искр');
  u.essence -= ess;
  u.iskry -= cost;
  e.st = 6;
  e.art = 2;
  const first = !u.profile.titles.includes(TRANSFORM.title);
  addTitle(u, TRANSFORM.title);
  bumpTask(u, 'upgrade', 1);
  recalcPower(u);
  return { stars: e.st, first, title: first ? TITLES[TRANSFORM.title] : null };
}

// Какой арт на преображённой карте: 1 — прежний, 2 — новый. Видно всем: коллекция, бой, профиль.
export function setArt(u, id, art) {
  const e = owned(u, id);
  if (e.st <= 5) fail('Второй арт открывается Преображением');
  e.art = Number(art) === 1 ? 1 : 2;
  return { art: e.art };
}

// Лишние осколки — у тянок на 5 звёздах и выше, сверх нужного на их оставшиеся красно-чёрные звёзды.
export function spareShards(e, rarity) {
  if (!e?.u || e.st < 5) return 0;
  return Math.max(0, e.s - redShardsLeft(rarity, e.st));
}

const distillLeft = (u, now) => (u.distill?.week === weekKey(now) ? DISTILL.perWeek - u.distill.got : DISTILL.perWeek);

// Распыление лишних осколков в эссенцию. body: { id, n } — осколки одной тянки; { all: true } — все лишние
// Common, Rare и Epic (Legendary и Mythic — только по одной тянке, осознанно), пока хватает недельного лимита.
// Лимит проверяется до каждой порции: последняя может немного перелить (Mythic даёт 30 за осколок).
// dry — только посчитать, ничего не списывая.
export function distill(u, body, now = Date.now()) {
  const left = distillLeft(u, now);
  if (left <= 0) fail(`Распылять можно до ${DISTILL.perWeek} эссенции в неделю`);
  const order = ['common', 'rare', 'epic'];
  const ids = body.all
    ? POOL_ALL.filter((c) => order.includes(c.rarity) && spareShards(u.cards[c.id], c.rarity) > 0)
      .sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity) || spareShards(u.cards[b.id], b.rarity) - spareShards(u.cards[a.id], a.rarity))
      .map((c) => c.id)
    : [body.id];
  const plan = [];
  let got = 0;
  for (const id of ids) {
    const c = typeof id === 'string' ? CARD[id] : null;
    if (!c || c.special) fail('Нет такой карты');
    const spare = spareShards(u.cards[id], c.rarity);
    const [inN, outN] = DISTILL.rate[c.rarity];
    let want = body.all ? spare : Math.min(spare, Math.floor(Number(body.n) || 0));
    let portions = 0;
    while (want >= inN && got < left) { portions += 1; want -= inN; got += outN; }
    if (portions) plan.push({ id, n: portions * inN, essence: portions * outN });
    if (got >= left) break;
  }
  if (!plan.length) fail(body.all ? 'Лишних осколков нет' : 'Столько лишних осколков у неё нет');
  if (body.dry) return { plan, essence: got, left };
  for (const x of plan) takeShards(u.cards[x.id], x.n);
  u.essence = (u.essence || 0) + got;
  if (u.distill?.week !== weekKey(now)) u.distill = { week: weekKey(now), got: 0 };
  u.distill.got += got;
  return { plan, essence: got, left: Math.max(0, distillLeft(u, now)) };
}
export const distillView = (u, now) => ({ left: Math.max(0, distillLeft(u, now)), perWeek: DISTILL.perWeek });

export function sellShards(u, id, n) {
  const e = typeof id === 'string' && CARD[id] ? u.cards[id] : null;
  if (!e) fail('Нет такой карты');
  n = Math.floor(Number(n));
  // «не число» проходило обе проверки (сравнения с NaN ложны) и обнуляло игроку и искры, и осколки карты
  if (!(n >= 1) || !(e.s >= n)) fail('Столько осколков нет');
  takeShards(e, n);
  const got = RARITY[CARD[id].rarity].sell * n;
  u.iskry += got;
  return { sold: n, iskry: got };
}

// Продать лишние осколки разом (19.11.2026, разбор панели «Лишние осколки», хозяин игры: «Все пункты»): одним запросом —
// всё или ничего (раньше клиент слал card/sell по каждой тянке, и при сбое связи продавалась только часть). ids — тянки,
// у каждой уходят все её лишние (spareShards: сверх нужного на звёзды). Тянку с отметкой «Не трогать» (forge.js, u.forgeKeep)
// не продаём — её осколки игрок бережёт.
export function sellSpare(u, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 400 || ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) fail('Выбери тянок для продажи');
  const keep = new Set(Array.isArray(u.forgeKeep) ? u.forgeKeep : []);
  const sold = [];
  let total = 0;
  for (const id of ids) {
    const c = CARD[id];
    if (!c) fail('Нет такой карты');
    if (keep.has(id)) fail('Тянка помечена «Не трогать» — сначала сними отметку в Перековке');
    const e = u.cards[id];
    const n = spareShards(e, c.rarity);
    if (!(n >= 1)) fail('Лишних осколков у неё нет');
    takeShards(e, n);
    const got = RARITY[c.rarity].sell * n;
    u.iskry += got;
    total += got;
    sold.push({ id, n, iskry: got });
  }
  return { sold, iskry: total };
}

function checkTeam(u, ids, captain) {
  if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 || ids.some((id) => typeof id !== 'string')) fail('В команде должно быть 5 разных тянок');
  for (const id of ids) owned(u, id);
  return ids.includes(captain) ? captain : ids[0];
}

// Основная команда (для арены) — она же слот mainSlot.
export function setTeam(u, ids, captain) {
  captain = checkTeam(u, ids, captain);
  u.team = { ids: [...ids], captain };
  ensureSlots(u);
  recalcPower(u);
  return { power: u.power };
}

// Слоты команд (config.js TEAM_SLOTS): слот или полный — 5 разных открытых тянок, — или пустой (null).
// Основной слот (mainSlot) всегда равен u.team: всё старое (арена, сила, профиль) по-прежнему смотрит на u.team.
export function ensureSlots(u) {
  if (!Array.isArray(u.slots)) { u.slots = []; u.mainSlot = 0; }
  while (u.slots.length < TEAM_SLOTS) u.slots.push(null);
  u.mainSlot = Math.min(TEAM_SLOTS - 1, Math.max(0, u.mainSlot || 0));
  if (u.team?.ids?.length === 5) u.slots[u.mainSlot] = { ids: [...u.team.ids], captain: u.team.captain };
  return u.slots;
}

export function setSlot(u, slot, ids, captain) {
  slot = Math.floor(Number(slot));
  if (!(slot >= 0 && slot < TEAM_SLOTS)) fail('Нет такого слота');
  ensureSlots(u);
  if (ids === null || (Array.isArray(ids) && !ids.length)) {
    if (slot === u.mainSlot) fail('Основную команду не очистить: сначала сделай основной другую');
    u.slots[slot] = null;
    return { slot, cleared: true };
  }
  captain = checkTeam(u, ids, captain);
  u.slots[slot] = { ids: [...ids], captain };
  if (slot === u.mainSlot) { u.team = { ids: [...ids], captain }; recalcPower(u); }
  return { slot };
}

// Сделать слот основным: с ним идёшь на арену
export function setMainSlot(u, slot) {
  slot = Math.floor(Number(slot));
  if (!(slot >= 0 && slot < TEAM_SLOTS)) fail('Нет такого слота');
  ensureSlots(u);
  const t = u.slots[slot];
  if (!t) fail('Этот слот пуст');
  for (const id of t.ids) owned(u, id);
  u.mainSlot = slot;
  u.team = { ids: [...t.ids], captain: t.captain };
  recalcPower(u);
  return { mainSlot: slot, power: u.power };
}

// Для ответа me: слоты с силой; ничего не меняет у игрока. ok: false — в слоте карта, которой больше нет.
export function slotsView(u) {
  const main = Math.max(0, u.mainSlot || 0);
  const raw = Array.isArray(u.slots) ? u.slots : [];
  return Array.from({ length: TEAM_SLOTS }, (_, i) => {
    const t = i === main && u.team?.ids?.length === 5 ? u.team : raw[i];
    if (!t) return null;
    const ok = t.ids.length === 5 && new Set(t.ids).size === 5 && t.ids.every((id) => typeof id === 'string' && CARD[id] && u.cards[id]?.u);
    const power = ok ? teamPower(t.ids.map((id) => unitOf(u, id))) : 0;
    return { ids: [...t.ids], captain: t.captain, power, ok };
  });
}

// Выбор тянки по награде «на выбор».
export function resolveClaim(u, claimId, cardId) {
  const i = u.claims.findIndex((c) => c.id === claimId);
  if (i < 0) fail('Такой награды нет');
  const c = u.claims[i];
  const card = typeof cardId === 'string' ? CARD[cardId] : null;
  if (!card || card.special) fail('Нет такой карты');
  if (card.rarity !== c.rarity) fail('Нужна карта другой редкости');
  if (c.verse && card.verse !== c.verse) fail('Эта награда — только для тянок текущего баннера');
  if (c.verses && !c.verses.includes(card.verse)) fail('Эта награда — только для тянок баннеров, что шли при её получении');
  u.claims.splice(i, 1);
  const bound = /^(newbie|ref-|tier-|invitee|tutorial)/.test(c.source || '');
  let unlocked = false;
  if (c.full) {
    unlocked = !u.cards[cardId]?.u;
    grantFullCard(u, cardId, bound);
  } else {
    unlocked = addShards(u, cardId, c.count, bound);
  }
  checkTitles(u);
  recalcPower(u);
  return { cardId, unlocked, full: c.full, count: c.count };
}

export function claimOptions(c) {
  return POOL_ALL.filter((x) => x.rarity === c.rarity && (!c.verse || x.verse === c.verse) && (!c.verses || c.verses.includes(x.verse))).map((x) => x.id);
}

// те же проверки — у имени гильдии (game/guild.js)
export const NICK_RE = /^[\p{L}\p{N}_ .-]{3,16}$/u;
export const BAD = ['хуй', 'пизд', 'ебан', 'ебат', 'сука', 'бляд', 'нигг', 'fuck', 'nigg'];

export function setNick(db, u, nick, now = Date.now()) {
  nick = String(nick || '').trim().replace(/\s+/g, ' ');
  if (!NICK_RE.test(nick)) fail('Ник: 3–16 символов, буквы, цифры, пробел, _ . -');
  const low = nick.toLowerCase();
  if (BAD.some((b) => low.includes(b))) fail('Такой ник нельзя');
  if (nick === u.nick) return { nick };
  const taken = db.prepare('SELECT id FROM users WHERE nick = ? AND id != ?').get(nick, u.id);
  if (taken) fail('Ник занят');
  if (u.profile.nickChanges > 0) {
    const wait = u.profile.nickChangedAt + PROFILE.nickChangeDays * 86400e3 - now;
    if (wait > 0) fail(`Сменить ник снова можно через ${Math.ceil(wait / 86400e3)} дн.`);
    if (u.iskry < PROFILE.nickChangeCost) fail(`Смена ника стоит ${PROFILE.nickChangeCost} ${plural(PROFILE.nickChangeCost, 'искру', 'искры', 'искр')}`);
    u.iskry -= PROFILE.nickChangeCost;
  }
  u.profile.nickChanges += 1;
  u.profile.nickChangedAt = now;
  u.nick = nick;
  return { nick };
}

// Рамка острова открыта? Первые восемь островов — по лучшим кубкам за всё время, как было всегда. С девятого — только у того,
// кто на остров пришёл (islandGot): до открытия островов 9–13 (01.12.2026) кубки выше 5 200 никуда не вели, и у набравшего 8 000
// в миг открытия рамки Инферно, Атлантиды и Драконьего пика открылись сами (игрок: «мне выдались 2 новые рамки сами по себе»,
// хозяин игры: «разберись баг ли и исправь если да»). Так же и у островов, которые появятся потом.
const LOOKS_BY_CUPS = 8;
const islandLook = (u, k) => (k < LOOKS_BY_CUPS ? islandIndex(Math.max(u.trophies, u.stats.best || 0)) : islandGot(u)) >= k;
// Надета рамка острова, который не открыт, — снять (выданная админом или акцией — не в счёт). Зовёт api.js в каждом запросе игрока.
export function checkLook(u) {
  const f = u.profile.frame;
  if (typeof f !== 'string' || !f.startsWith('look-island-') || (u.profile.frames || []).includes(f)) return;
  const look = LOOKS.find((l) => l.id === f);
  if (look && !islandLook(u, look.island)) u.profile.frame = null;
}
export function unlockedLooks(u) {
  const titles = u.profile.titles || [];
  return LOOKS.filter((look) => {
    if (look.island !== undefined) return islandLook(u, look.island);
    if (look.verse) return titles.includes(`verse_${look.verse}`);
    return titles.some((title) => {
      const match = /^season-\d+-top(10|100)$/.exec(title);
      return match && Number(match[1]) <= look.top;
    });
  }).map((look) => look.id);
}

export function setProfile(u, { avatar, showcase, title, frame, avaTg, bg, stage, emoDeck }) {
  const looks = unlockedLooks(u);
  if (avatar !== undefined) {
    owned(u, avatar);
    u.profile.avatar = avatar;
  }
  if (showcase !== undefined) {
    if (!Array.isArray(showcase) || showcase.length > PROFILE.showcase || new Set(showcase).size !== showcase.length) fail('Витрина — до 3 разных карт');
    for (const id of showcase) owned(u, id);
    u.profile.showcase = showcase;
  }
  if (title !== undefined) {
    if (!u.profile.titles.includes(title)) fail('Этот титул ещё не открыт');
    u.profile.title = title;
  }
  if (avaTg !== undefined) u.profile.avaTg = !!avaTg; // false — вместо фото из Telegram карта-аватар
  if (frame !== undefined) {
    if (frame !== null && !(u.profile.frames || []).includes(frame) && !looks.includes(frame)) fail('Эта рамка ещё не открыта');
    u.profile.frame = frame;
  }
  // фон профиля и витрина из акций (26.11.2026, public/cosmetics.js PROFILE_BGS / SHOWCASES; выдаёт game/looks.js): null — обычные
  if (bg !== undefined) {
    if (bg !== null && !(typeof bg === 'string' && Object.hasOwn(PROFILE_BGS, bg) && (u.profile.bgs || []).includes(bg))) fail('Этого фона у тебя нет');
    u.profile.bg = bg;
  }
  if (stage !== undefined) {
    if (stage !== null && !(typeof stage === 'string' && Object.hasOwn(SHOWCASES, stage) && (u.profile.stages || []).includes(stage))) fail('Этой витрины у тебя нет');
    u.profile.stage = stage;
  }
  // колода эмодзи (вкладка «Эмодзи», 26.11.2026; game/looks.js): до EMOTES.deck своих без повторов
  if (emoDeck !== undefined && !setEmoDeck(u, emoDeck)) fail('Колода — от 1 до 8 разных своих эмодзи');
  return { ok: true };
}

export function cardView(u, id) {
  const e = u.cards[id];
  const card = CARD[id];
  const r = RARITY[card.rarity];
  const tradable = e ? e.s - Math.min(e.s, e.b || 0) : 0;
  if (!e || !e.u) return { shards: e?.s || 0, tradable, need: r.unlock };
  const cap = levelCap(e.st);
  const red = Math.max(0, e.st - 5); // красно-чёрных звёзд
  // вещи (game/items.js): it — что надето { вид: качество }, plus — сколько они прибавили; stats — уже с ними
  const it = wornItems(card, e);
  const sw = statsWith(card, e.lv, e.st, it);
  return {
    unlocked: true, shards: e.s, tradable, level: e.lv, stars: e.st, red, cap,
    stats: sw.stats, ...(it ? { it, plus: sw.plus } : {}),
    nextCost: e.lv < cap ? levelCost(e.lv, card.rarity) : null,
    // следующая звезда: золотая (до 5) или красно-чёрная (после Преображения, до 10)
    starNeed: e.st < 5 ? r.stars[e.st - 1] : e.st > 5 && e.st < 10 ? r.stars[e.st - 6] : null,
    essNeed: e.st > 5 && e.st < 10 ? redStarEssence(card.rarity, e.st - 4) : null,
    transform: e.st === 5 ? { level: TRANSFORM.level, essence: transformEssence(card.rarity), iskry: TRANSFORM.iskry[card.rarity] } : null,
    art: red ? (e.art === 1 ? 1 : 2) : 1,
    spare: spareShards(e, card.rarity),
    ...(e.skin ? { skin: e.skin } : {}), // надетый наряд (game/skins.js, 14.12.2026)
  };
}

const verseTitleName = (k) => (k.startsWith('verse_') && VERSE[k.slice(6)] ? `Знаток «${VERSE[k.slice(6)].name}»` : '');
export const titleName = (k) => TITLES[k] || verseTitleName(k) || seasonTitleName(k) || (k === 'season' ? 'Сезонная рамка' : k);
