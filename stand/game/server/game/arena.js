// Арена: подбор соперника (защита живого игрока или бот), бой, трофеи и награды.

import crypto from 'node:crypto';
import { TROPHIES, REWARDS, XP, ISLANDS, THEMES, BATTLE, RARITY, TUTORIAL, SEASON, LADDER, MATCH_RATING, ITEMS, ABILITY, abilityCells, botSlip } from '../config.js';
import { CARD, CARDS, POOL_ALL, ITEM_KINDS } from '../cards.js';
import { loadUser, saveUser, tx, getMeta, setMeta } from '../db.js';
import { createBattle, applyAction, publicState } from './battle.js';
import { aiTurn } from './ai.js';
import { addXp, altArt, bumpTask, cellsOf, checkTitles, fail, grant, hasAutoBattle, islandGot, islandIndex, matchRating, pickRandom, randInt, recalcPower, teamReady, teamUnits, teamPower, trophiesMoved, winsCap, chestsCap } from './user.js';
import { openCells } from './abilities.js';
import { shownPhoto } from '../avatars.js';
import { addPassPoints, trackIsland, isSeasonChamp } from './season.js';
import { roadBest, roadNewly } from './road.js';
import { isOpen } from './opening.js';
import { areFriends, lbAbyss, lbBossWin, lbWeekWin } from './social.js';
import { doPulls } from './gacha.js';
import { checkActivation } from './referral.js';
import { finishTrial } from './trials.js';
import { finishAbyss } from './abyss.js';
import { finishRaid, nyAbyss, nyArena } from './newyear.js';
import { duelAction, resumeView } from './duel.js';
import { milestone } from './analytics.js';
import { guildPoints } from './guild.js';
import { finishWarAttack, warLogPush } from './guild-war.js';

// Ники ботов (10.11.2026, «сделать смешные рофельные современные»): мемы 2024–2025 — скуф, альтушка, сигма, итальянский
// брейнрот, чилл гай, лабубу. Английские пары — в server/i18n-en.js (англоязычный мем того же смысла, где он есть).
export const BOT_NAMES = ['Скуф_Вселенной', 'Альтушка_2007', 'Сигма_с_Района', 'Кринжулька', 'Шлёпа_Бро', 'Чиназес', 'Абобус',
  'Вайб_Кодер', 'НПС_с_Вайбом', 'Пикми_Тян', 'Душнила_80_лвл', 'Мамкин_Тактик', 'Скибиди_Тянка',
  'Тралалеро_Тралала', 'Бомбардиро_Кроко', 'Тунг_Тунг_Сахур', 'Балерина_Капучина', 'Капибара_Чилл',
  'Просто_Чилл_Гай', 'Лабубушка', 'Дубайский_Шоколад', 'Фармлю_Ауру', 'Сикс_Севен', 'Мьюинг_Мастер', 'Гигачад',
  'Имба_до_Нерфа', 'Краш_Района', 'Котик_в_Худи', 'Бабл_Ти_Маньяк', 'Тильт_Королева', 'Мем_Лорд', 'Нуб_Сайбот',
  'Агент_Кринжа', 'Ждун_Хода', 'Шимпанзини', 'Брр_Патапим', 'Минус_Вайб', 'Пельмешка_Тян', 'Рандомный_Чел',
  'Сырник_Бро'];

export function themeOfDay(now = Date.now()) {
  const d = Math.floor((now + 3 * 3600e3) / 86400e3);
  return THEMES[d % THEMES.length];
}

// Команда бота под нужный рейтинг подбора (user.js, matchRating): те же редкости, что у игрока, случайные тянки,
// капитан — самая редкая, общий уровень подгоняется. cells — сколько ячеек способностей работает в бою, для
// которого собирается бот (остров нападающего): его карты нужного уровня выйдут со способностями, и рейтинг бота
// считается с их весом — иначе бот с 25-го уровня был бы сильнее, чем говорит его рейтинг.
const DOWN = { mythic: 'legendary', legendary: 'epic', epic: 'rare', rare: 'common', common: 'common' };

export function botTeam(playerTeam, target, cells = 0) {
  return botFromRarities(playerTeam.map((t) => CARD[t.id].rarity), target, cells);
}
const ladderRow = (k) => [...LADDER.botRarity[Math.max(0, Math.min(LADDER.botRarity.length - 1, k))]];
// Бот с обычной для острова командой (LADDER.botRarity) под нужный рейтинг подбора — битвы гильдий и расчёты.
export function botTeamFor(island, target, cells = abilityCells(island)) {
  return botFromRarities(ladderRow(island), target, cells);
}
// Бот лесенки островов: обычная команда ступени seg с нужной силой на экране (teamPower) — соперник на арене.
// win — вилка острова [порог, порог следующего]: бот из неё не выходит.
export function ladderBot(seg, power, cells = 0, win = null) {
  return botFromRarities(ladderRow(seg), power, cells, teamPower, win);
}
// size — чем мерить команду: по умолчанию рейтинг подбора, у лесенки островов — сила на экране (teamPower).
function botFromRarities(rar, target, cells, size = null, win = null) {
  let ids, captain;
  const pickIds = () => {
    const used = new Set();
    ids = rar.map((r) => {
      const c = pickRandom(POOL_ALL.filter((x) => x.rarity === r && !used.has(x.id)));
      used.add(c.id);
      return c.id;
    });
    captain = [...ids].sort((x, y) => RARITY[CARD[y].rarity].base - RARITY[CARD[x].rarity].base)[0];
  };
  // до 100-го уровня: у сильнейших игроков преображённые карты, бот берёт красно-чёрные звёзды так же (уровень / 10).
  // Уровень — с долей: часть карт на уровень выше (24,4 — две карты 25-го и три 24-го). Так рейтинг бота идёт мелкими
  // шагами и на пороге способностей: 25-й и 50-й уровень прибавляют команде разом до 6% рейтинга, и бот с одним
  // уровнем на всех в такую цель не попадал.
  const make = (L) => {
    const base = Math.floor(L), up = Math.round((L - base) * ids.length);
    return ids.map((id, j) => {
      const level = Math.max(1, Math.min(100, base + (j < up ? 1 : 0)));
      const ab = openCells(CARD[id], level, cells);
      return { id, level, stars: Math.max(1, Math.ceil(level / 10)), alt: level > 50 ? 1 : 0, ...(ab ? { ab } : {}) };
    });
  };
  const of = (t) => (size ? size(t) : matchRating(t, captain));
  pickIds();
  // Если даже на 1-м уровне эти редкости сильнее цели (новичок, слабая команда на высоких кубках) — понижаем редкость
  // самой сильной карты, пока не впишемся. Рейтинг подбора сравниваем сам, а не сумму базовой Красоты: с аурой капитана
  // и формулой рейтинга он выше суммы.
  for (let k = 0; k < 20 && of(make(1)) > target; k++) {
    const i = rar.reduce((best, r, j) => (RARITY[r].base > RARITY[rar[best]].base ? j : best), 0);
    if (rar[i] === 'common') break;
    rar[i] = DOWN[rar[i]];
    pickIds();
  }
  let lo = 1, hi = 100;
  for (let k = 0; k < 25; k++) {
    const mid = (lo + hi) / 2;
    if (of(make(mid)) < target) lo = mid; else hi = mid;
  }
  // берём ближайший к цели вариант из двух соседних шагов уровня
  const q = ids.length;
  const a = make(Math.floor(hi * q) / q), b = make(Math.ceil(hi * q) / q);
  let team = Math.abs(of(a) - target) <= Math.abs(of(b) - target) ? a : b;
  // вилка острова: уровень у бота целый, и ближайший к цели шаг мог выйти на волосок слабее порога острова или сильнее
  // порога следующего — тогда берём соседний шаг, который в вилке (оба мимо — тот, что не слабее порога)
  if (win && (of(team) < win[0] || of(team) > win[1])) {
    const other = team === a ? b : a;
    if ((of(other) >= win[0] && of(other) <= win[1]) || (of(team) < win[0] && of(other) > of(team))) team = other;
  }
  // Верх лесенки: 100-го уровня не хватает — у сильнейших игроков ещё и вещи; бот надевает их так же
  if (of(team) < target && team.every((t) => t.level >= 100)) team = dress(team, target, of);
  return { team, captain };
}
// Вещи +10% по гнёздам редкости (ITEMS.slots), по одной, пока команда не дорастёт до цели; из двух соседних шагов —
// ближайший к цели. Виды на карте не повторяются — как у игроков.
function dress(team, target, of) {
  let cur = team.map((t) => ({ ...t }));
  for (let i = 0; i < cur.length; i++) {
    const slots = ITEMS.slots[CARD[cur[i].id].rarity] || 0;
    for (const kind of ITEM_KINDS.slice(0, slots)) {
      const next = cur.map((t, j) => (j === i ? { ...t, it: { ...(t.it || {}), [kind]: ITEMS.pct.length } } : t));
      if (of(next) >= target) return Math.abs(of(next) - target) <= Math.abs(of(cur) - target) ? next : cur;
      cur = next;
    }
  }
  return cur;
}

export const inTutorialBattle = (u) => !!(u.tutorial && !u.tutorial.done && u.stats.battles === 0);

// Лесенка силы островов (config.js LADDER): какой силы соперник на этих кубках. power — линия: на пороге острова —
// его число, к порогу следующего растёт ровно по кубкам; lo и hi — вилка ступени (порог этого острова и следующего);
// выше последней ступени — потолок. seg — номер ступени: пока островов меньше, чем ступеней, выше последнего острова
// соперники идут по ступеням будущих островов. pos — где игрок на ступени: 0 — у её порога, почти 1 — у следующего.
export function ladderAt(trophies) {
  const S = LADDER.steps;
  let k = 0;
  while (k + 1 < S.length && trophies >= S[k + 1][0]) k++;
  const [t0, p0] = S[k], nx = S[k + 1];
  if (!nx) return { seg: k, power: p0, lo: p0, hi: p0, pos: 0 };
  const pos = Math.max(0, trophies - t0) / (nx[0] - t0);
  return { seg: k, power: p0 + (nx[1] - p0) * pos, lo: p0, hi: nx[1], pos };
}

// Ава живого соперника для заставки «vs»: фото из Telegram (если игрок его не скрыл) и карта-аватар на случай,
// если фото не загрузится. У ботов и боссов авы нет — клиент показывает их капитана.
export const avaOf = (p) => ({ photo: shownPhoto(p), avatar: p.profile?.avatar || null, avatarAlt: altArt(p.cards?.[p.profile?.avatar]) ? 1 : 0 });

// Соперник на арене — по лесенке островов (25.11.2026; до этого — по медиане живых игроков и с подгонкой под самого
// игрока, разбор — над LADDER в config.js). Сила соперника зависит только от кубков игрока: линия лесенки ±3%, в вилке
// острова (не слабее его порога, не сильнее порога следующего). У ворот острова настоящая сила соперника не
// «прыгает» — иначе игрок, едва перешедший порог, упирался бы в стену, а ниже порога своего острова кубки в сезоне не
// падают: редкости бота меняются не на пороге, а по ходу острова — чем ближе к следующему, тем чаще бот собран как
// на нём (у порога Небесного уже у всех Mythic-капитан: её аура — +8% настоящей силы при той же силе на экране; с
// редкостями «по порогу» расчёт месяца давал на входе Небесного 0–24% побед). Остров новичков мягче — соперник к 90%
// линии на всём острове (вровень с линией к порогу Пляжного пробовали: побед у новичков над ботом 53–57% вместо 76%).
// Сначала собирается бот этой силы; если рядом по кубкам (±100, потом ±250) есть живой игрок, похожий на него, — сила
// на экране в пределах ±5% линии и в вилке, счёт подбора в пределах ±10% счёта бота, — соперником идёт его команда
// (ею управляет ИИ): из 4 ближайших случайная, не та же, что в прошлый раз. Новичку первые три боя — бот 80–88% его
// силы, как раньше.
// Запросы подбора (nearestRows): выше ориентира по возрастанию рейтинга и ниже — по убыванию, по LIMIT 8 с каждой
// стороны — по индексу users_mpow, а не сортировкой всего окна кубков (24.11.2026, нагрузочная проверка: ORDER BY
// ABS(mpow - ?) при 10 тыс. новичков в окне — ~30 мс на начало боя, так — ~0,1 мс). «+trophies» — чтобы SQLite не
// выбрал индекс кубков: с ним снова перебиралось бы всё окно кубков. Подготовлены один раз на базу.
const NEAR = new WeakMap();
function nearStmts(db) {
  let s = NEAR.get(db);
  if (!s) {
    const q = (op, dir) => db.prepare(`SELECT id, mpow, power FROM users WHERE mpow ${op} ? AND mpow BETWEEN ? AND ? AND mpow > 0
      AND +trophies BETWEEN ? AND ? AND id != ? ORDER BY mpow ${dir} LIMIT 8`);
    s = [q('>=', 'ASC'), q('<', 'DESC')];
    NEAR.set(db, s);
  }
  return s;
}

// Восемь игроков с рейтингом подбора в [lo, hi] и кубками u.trophies ± dt, ближайших к ref, — как прежний
// ORDER BY ABS(mpow - ref) LIMIT 8 (при равном расстоянии порядок любой), без прошлого соперника.
export function nearestRows(db, u, ref, lo, hi, dt) {
  const [up, down] = nearStmts(db);
  const args = [ref, lo, hi, u.trophies - dt, u.trophies + dt, u.id];
  return [...up.all(...args), ...down.all(...args)]
    .sort((a, b) => Math.abs(a.mpow - ref) - Math.abs(b.mpow - ref))
    .slice(0, 8)
    .filter((r) => r.id !== u.lastOpp);
}

export function findOpponent(db, u, now = Date.now()) {
  const p = u.mpow || u.power;
  if (inTutorialBattle(u)) {
    const bt = botTeam(teamUnits(u), p * TUTORIAL.botPower);
    return { kind: 'bot', tutorial: true, id: null, name: 'Наставница', trophies: 0, title: null, team: bt.team, captain: bt.captain,
      power: teamPower(bt.team), rating: matchRating(bt.team, bt.captain), cells: 0 };
  }
  const isl = islandIndex(u.trophies);
  // ячейки способностей — по острову нападающего: в его бою они работают у обеих команд (у соперника с другого
  // острова — тоже столько, поэтому его рейтинг для этого боя считается заново, а не берётся из mpow)
  const cells = abilityCells(isl);
  const asBot = (bt) => ({ kind: 'bot', id: null, name: pickRandom(BOT_NAMES), trophies: Math.max(0, u.trophies + randInt(81) - 40),
    power: teamPower(bt.team), rating: matchRating(bt.team, bt.captain), title: null, team: bt.team, captain: bt.captain, cells });
  // Новичку первые три боя полегче (80–88% его силы, его же редкости) — живого соперника ему не ищем вовсе
  if (u.stats.battles < 3) return asBot(botTeam(teamUnits(u), p * (0.8 + Math.random() * 0.08), cells));
  const L = ladderAt(u.trophies), soft = isl === 0 ? LADDER.newbie : 1;
  const lo = L.lo * soft, hi = L.hi * soft, line = L.power * soft;
  // разброс — в пределах вилки: у порога острова соперники от порога и чуть выше (а не половина — ровно порог)
  const from = Math.max(lo, line * (1 - LADDER.spread)), to = Math.min(hi, line * (1 + LADDER.spread));
  const bt = ladderBot(L.seg + (Math.random() < L.pos ? 1 : 0), from + Math.random() * (to - from), cells, [lo, hi]);
  const bot = asBot(bt);
  const pLo = Math.max(lo, line * (1 - LADDER.live)), pHi = Math.min(hi, line * (1 + LADDER.live));
  const rLo = Math.floor(bot.rating * (1 - LADDER.liveRating)), rHi = Math.ceil(bot.rating * (1 + LADDER.liveRating));
  const search = (dt) => nearestRows(db, u, bot.rating, rLo, rHi, dt).filter((r) => r.power >= pLo && r.power <= pHi);
  let rows = search(TROPHIES.matchTrophies);
  if (!rows.length) rows = search(TROPHIES.matchTrophiesWide);
  if (rows.length) {
    const opp = loadUser(db, pickRandom(rows.slice(0, 4)).id);
    if (opp && teamReady(opp)) {
      const team = teamUnits(opp, cells);
      const rating = matchRating(team, opp.team.captain) || opp.power;
      if (rating >= rLo && rating <= rHi) {
        return { kind: 'player', id: opp.id, name: opp.nick, trophies: opp.trophies, title: opp.profile.title, power: opp.power,
          rating, team, captain: opp.team.captain, cells, champ: isSeasonChamp(opp.id), ...avaOf(opp) };
      }
    }
  }
  return bot;
}

// Рейтинг подбора при запуске сервера: у игроков из старой базы (столбец mpow появился 08.11.2026) — один раз, а когда
// Пересчёт рейтинга при смене числа (подпись в meta mpow_sig: версия формулы, MATCH_RATING, союз верса; 11.11.2026 —
// союз по картам; 15.11.2026 — вещи карт, их проценты и вес: config.js ITEMS; 16.11.2026 — boost карт (Основательница ×1,1);
// 17.11.2026 — ячейки способностей: уровни, острова и вес, config.js ABILITY) — у всех: иначе в подборе смешались бы рейтинги
// по старому и по новому счёту.
const MPOW_SIG = () => JSON.stringify({ f: 4, r: MATCH_RATING, u: [BATTLE.union3, BATTLE.union5], i: [ITEMS.pct, ITEMS.rating, ITEMS.slots],
  a: [ABILITY.levels, ABILITY.islands, ABILITY.rating], b: CARDS.filter((c) => c.boost).map((c) => [c.id, c.boost]) });
export function backfillMatchRating(db) {
  const all = getMeta(db, 'mpow_sig') !== MPOW_SIG();
  const ids = db.prepare(all ? 'SELECT id FROM users WHERE power > 0' : 'SELECT id FROM users WHERE mpow = 0 AND power > 0').all().map((r) => r.id);
  tx(db, () => {
    for (const id of ids) {
      const u = loadUser(db, id);
      if (!u || u.team?.ids?.length !== 5) continue;
      recalcPower(u);
      saveUser(db, u);
    }
    setMeta(db, 'mpow_sig', MPOW_SIG());
  });
  return ids.length;
}

export function loadBattle(db, userId) {
  // свой бой или живой бой, в который позвали (opp_id — сторона B живого боя, game/duel.js)
  // ally_id и opp2_id — вторые игроки сторон в бою 2 на 2 (game/guild-duel.js)
  const row = db.prepare("SELECT * FROM battles WHERE (user_id = ? OR opp_id = ? OR ally_id = ? OR opp2_id = ?) AND status = 'active' ORDER BY created_at DESC LIMIT 1")
    .get(userId, userId, userId, userId);
  if (!row) return null;
  return { id: row.id, state: JSON.parse(row.state), meta: JSON.parse(row.meta) };
}

export function storeBattle(db, b, now) {
  const seats = b.meta.pvp?.seats;
  db.prepare(`INSERT INTO battles (id, user_id, opp_id, ally_id, opp2_id, status, state, meta, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET status = excluded.status, state = excluded.state, meta = excluded.meta, updated_at = excluded.updated_at`)
    .run(b.id, b.meta.userId, b.meta.pvp?.b.id ?? null, seats?.A[1] ?? null, seats?.B[1] ?? null, b.state.status, JSON.stringify(b.state), JSON.stringify(b.meta), b.meta.createdAt, now);
}

// Законченные бои старше двух недель удаляются: история боёв нигде не показывается, а бой в базе — ~3 КБ
// (прогон на 100 игроков, README). Статистике Испытаний в админке хватает последних 14 дней.
export const KEEP_BATTLES_DAYS = 14;

// История боёв (17.11.2026, второй разбор профиля, п. 3): последние завершённые бои игрока — арена, дружеские, Испытания и
// живые бои с другом (там он может быть стороной B — opp_id, итог — по победителю в состоянии боя). Завершённые бои живут
// KEEP_BATTLES_DAYS дней. Бой без итога (старые записи) не показывается.
export function battleHistory(db, u, limit = 20) {
  const rows = db.prepare("SELECT meta, state, updated_at AS at FROM battles WHERE status = 'done' AND (user_id = ? OR opp_id = ?) ORDER BY updated_at DESC LIMIT ?")
    .all(u.id, u.id, limit);
  const out = [];
  for (const r of rows) {
    let m;
    try { m = JSON.parse(r.meta); } catch { continue; }
    if (m.pvp) {
      let st;
      try { st = JSON.parse(r.state); } catch { continue; }
      const side = m.pvp.b?.id === u.id ? 'B' : 'A', o = (side === 'A' ? m.pvp.b : m.pvp.a) || {};
      out.push({ at: r.at, kind: 'pvp', win: st.winner === side, reason: st.reason || null, delta: 0,
        opp: { id: o.id || null, name: o.nick || '', photo: o.photo, avatar: o.avatar, avatarAlt: o.avatarAlt } });
      continue;
    }
    const res = m.result;
    if (!res || res.win === undefined) continue;
    const o = m.opp || {};
    // рейд новогоднего ивента (14.12.2026) — свой вид: у боя есть и meta.trial (для полосы босса), и meta.raid; pts — очки урона
    out.push({ at: r.at, kind: m.raid ? 'raid' : m.abyss ? 'abyss' : m.trial ? 'trial' : m.friendly ? 'friend' : o.kind === 'bot' ? 'bot' : 'player', win: !!res.win, reason: res.reason || null,
      ...(m.raid ? { pts: res.raid?.pts || 0 } : {}),
      delta: res.trophiesDelta || 0, step: m.trial?.step || null, queen: m.trial?.queen || m.abyss?.boss || null,
      ...(m.abyss ? { room: m.abyss.n, half: m.abyss.parts > 1 ? m.abyss.h : null, stars: res.abyss?.mask || 0 } : {}),
      opp: { id: o.id || null, name: o.name || '', photo: o.photo, avatar: o.avatar, avatarAlt: o.avatarAlt, tutorial: !!o.tutorial } });
  }
  return out;
}
export function pruneBattles(db, now = Date.now()) {
  return Number(db.prepare("DELETE FROM battles WHERE status = 'done' AND updated_at < ?").run(now - KEEP_BATTLES_DAYS * 86400e3).changes);
}

// before — состояние до событий: клиент проигрывает события поверх него.
export function view(b, events, result, before) {
  return { id: b.id, state: publicState(b.state), opp: b.meta.opp, events, result: result || b.meta.result || null,
    turnStartedAt: b.meta.turnStartedAt, turnSeconds: BATTLE.turnSeconds, before: before || null, trial: b.meta.trial || null,
    abyss: b.meta.abyss || null };
}

export function currentBattle(db, u, now = Date.now()) {
  const b = loadBattle(db, u.id);
  if (b?.meta.pvp) return resumeView(db, u, b, now); // живой бой: свой вид у каждого из двоих (game/duel.js)
  if (!b) return null;
  const caught = catchUpSolo(db, u, b, now); // вернулся в брошенный бой — сначала догнать время (без анимаций)
  return caught ? { ...view(b, [], caught.result), timeout: caught.turns } : view(b, []);
}

// Таймер хода на сервере для арены и Испытаний (09.11.2026; раньше время считал только клиент). Клиент держит свои
// BATTLE.turnSeconds и останавливает их, пока игрок читает подсказку, открыл окно поверх боя или свернул игру, —
// сервер держит жёсткий предел: turnSeconds + serverGraceSeconds без действий. Вышло — при следующем запросе к бою
// сервер сам ходит за игрока автоходом (без навыков, как истёкший таймер клиента), ход за ходом, пока не догонит время;
// бой может так и закончиться. Тренировочный бой обучения и живые дуэли (у них свой таймер, game/duel.js) — без этого.
// доля ошибок соперника в этом бою (config.js BOT_SLIP): пишется в бой арены при начале; у остальных боёв её нет
const slipOf = (b) => (b.meta.slip > 0 ? { slip: b.meta.slip } : {});
// для расчётов (tools/sim-week.js): SIM_SLIP_ME=0.2 — автобой игрока сам ошибается в стольких действиях, как обычный человек
const SIM_ME = Number(process.env.SIM_SLIP_ME) > 0 ? { slip: Number(process.env.SIM_SLIP_ME) } : {};
export function catchUpSolo(db, u, b, now) {
  const st = b.state;
  if (b.meta.pvp || b.meta.opp?.tutorial || st.status !== 'active') return null;
  const events = [];
  let turns = 0;
  for (let guard = 0; guard < 40 && st.status === 'active' && st.active === 'A'; guard++) {
    const limit = (b.meta.turnStartedAt || b.meta.createdAt) + (BATTLE.turnSeconds + BATTLE.serverGraceSeconds) * 1000;
    if (now < limit) break;
    aiTurn(st, 'A', { skills: false });
    if (st.status === 'active' && st.active === 'B') aiTurn(st, 'B', slipOf(b));
    events.push(...st.events.splice(0));
    b.meta.turnStartedAt = limit; // следующий ход отсчитывается с того момента, когда этот должен был кончиться
    turns += 1;
  }
  if (!turns) return null;
  warLogPush(b, events); // атака в битве гильдий: ход боя — зрителям (guild-war.js)
  b.meta.timeouts = (b.meta.timeouts || 0) + turns;
  let result = null;
  if (st.status === 'done') {
    result = finishBattle(db, u, b, now);
    b.meta.result = result;
  }
  storeBattle(db, b, now);
  return { events, result, turns };
}

export function startBattle(db, u, now = Date.now()) {
  const existing = loadBattle(db, u.id);
  if (existing?.meta.pvp) return resumeView(db, u, existing, now);
  if (existing) return currentBattle(db, u, now);
  if (!teamReady(u)) fail('Собери команду из 5 тянок');
  const opp = findOpponent(db, u);
  const state = createBattle({
    a: { name: u.nick, team: teamUnits(u), captain: u.team.captain },
    b: { name: opp.name, team: opp.team, captain: opp.captain },
    seed: crypto.randomInt(2 ** 31),
    theme: themeOfDay(now),
    first: opp.tutorial ? 'A' : undefined, // в обучении первым ходит игрок
    cells: opp.cells || 0, // ячейки способностей — по острову игрока (findOpponent); в обучении их нет
  });
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: u.id, createdAt: now, turnStartedAt: now, skills: 0,
      ...(opp.tutorial ? {} : { slip: botSlip(islandIndex(u.trophies)) }), // соперник ошибается — чем выше остров, тем реже
      opp: { kind: opp.kind, id: opp.id, name: opp.name, trophies: opp.trophies, title: opp.title, tutorial: !!opp.tutorial,
        power: opp.power, myPower: u.power, rating: opp.rating, myRating: u.mpow || u.power,
        ...(opp.champ ? { champ: true } : {}), // «#1 сезона» у живого соперника — метка на заставке перед боем (season.js)
        ...(opp.kind === 'player' ? { photo: opp.photo, avatar: opp.avatar, avatarAlt: opp.avatarAlt } : {}) } } };
  const before = publicState(structuredClone(state));
  if (state.active === 'B') aiTurn(state, 'B', slipOf(b));
  const events = state.events.splice(0);
  storeBattle(db, b, now);
  u.lastOpp = opp.id;
  return view(b, events, null, before);
}

// Дружеский бой: против команды друга (ей управляет ИИ), без трофеев и наград.
export function startFriendly(db, u, friendId, now = Date.now()) {
  if (loadBattle(db, u.id)) fail('Сначала закончи текущий бой');
  if (!teamReady(u)) fail('Собери команду из 5 тянок');
  if (!areFriends(db, u.id, friendId)) fail('Дружеский бой — только с друзьями');
  const f = loadUser(db, friendId);
  if (!f || !teamReady(f)) fail('У друга ещё нет команды');
  const state = createBattle({
    a: { name: u.nick, team: teamUnits(u), captain: u.team.captain },
    b: { name: f.nick, team: teamUnits(f), captain: f.team.captain },
    seed: crypto.randomInt(2 ** 31),
    theme: themeOfDay(now),
    cells: cellsOf(u), // ячейки способностей — по острову того, кто начал бой
  });
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: u.id, createdAt: now, turnStartedAt: now, skills: 0, friendly: true,
      opp: { kind: 'friend', id: f.id, name: f.nick, trophies: f.trophies, title: f.profile.title, power: f.power, myPower: u.power,
        ...(isSeasonChamp(f.id) ? { champ: true } : {}), ...avaOf(f) } } };
  const before = publicState(structuredClone(state));
  if (state.active === 'B') aiTurn(state, 'B');
  const events = state.events.splice(0);
  storeBattle(db, b, now);
  return view(b, events, null, before);
}

export function battleAction(db, u, battleId, action, now = Date.now(), since = null) {
  const b = loadBattle(db, u.id);
  if (!b || b.id !== battleId) fail('Бой не найден');
  if (b.meta.pvp) return duelAction(db, u, b, action, now, since); // живой бой: ходит сам соперник (game/duel.js)
  // предел хода вышел — сервер уже сходил за игрока (catchUpSolo); его запрос не применяется: ход сделан
  const caught = catchUpSolo(db, u, b, now);
  if (caught) return { ...view(b, caught.events, caught.result), timeout: caught.turns };
  const st = b.state;
  let r;
  if (action.type === 'auto') {
    // ход за игрока делает тот же ИИ: с навыками — только при автобое (стартовый набор), автоход (plain) — у всех,
    // им же ходит истёкший таймер у тех, у кого автобоя нет. Без автобоя auto не отказ, а ход без навыков:
    // старый клиент (кнопка «Автобой», таймер) после обновления сервера не застрянет
    if (st.active !== 'A') fail('Сейчас ход соперника');
    aiTurn(st, 'A', { skills: !action.plain && hasAutoBattle(u), ...SIM_ME });
    r = { ok: true };
  } else {
    r = applyAction(st, 'A', action);
  }
  if (!r.ok) fail(r.error);
  if (action.type === 'skill' || action.type === 'ability') b.meta.skills += 1; // способность — тоже навык (задание дня)
  if (st.status === 'active' && st.active === 'B') {
    aiTurn(st, 'B', slipOf(b));
  }
  if (st.active === 'A') b.meta.turnStartedAt = now;
  for (const e of st.events) if ((e.t === 'skill' || e.t === 'ability') && e.s === 'A' && action.type === 'auto') b.meta.skills += 1;
  const events = st.events.splice(0);
  warLogPush(b, events); // атака в битве гильдий: ход боя — зрителям (guild-war.js)
  let result = null;
  if (st.status === 'done') {
    result = finishBattle(db, u, b, now);
    b.meta.result = result;
  }
  storeBattle(db, b, now);
  return view(b, events, result);
}

// итог боя по его виду; экспорт — для боя Бездны, который кончился ещё при начале (game/abyss.js startAbyss)
export function finishBattle(db, u, b, now) {
  const st = b.state;
  const win = st.winner === 'A';
  const opp = b.meta.opp;
  if (b.meta.gwar) return finishWarAttack(db, u, b, now); // атака в битве гильдий (game/guild-war.js): очки — гильдии, трофеи не меняются
  if (b.meta.abyss) { // Бездна (game/abyss.js): звёзды и их награды, трофеи не меняются; победа — очки гильдии, как в Испытаниях
    const r = finishAbyss(u, b, now);
    if (r.win) guildPoints(db, u, 'trialWin', now);
    if (r.abyss?.total > r.abyss?.was) lbAbyss(db, u.id, b.meta.abyss.wk, r.abyss.total, now); // «Лидеры» → «Бездна»
    const ny = nyAbyss(u, r.abyss?.fresh || 0, now); // новогодний ивент: новые звёзды (маска) — снежинки и условие огня гирлянды
    if (ny) r.ny = ny;
    return r;
  }
  // рейд новогоднего ивента (game/newyear.js): очки — в общую шкалу недели, трофеи не меняются. Раньше Испытания: у боя рейда
  // для клиента тоже есть meta.trial (полоса босса)
  if (b.meta.raid) return finishRaid(db, u, b, now);
  if (b.meta.trial) { // Испытание: свои награды, трофеи не меняются; победа — очки гильдии (game/guild.js)
    const r = finishTrial(u, b, now);
    if (r.win) { guildPoints(db, u, 'trialWin', now); lbBossWin(db, u.id, b, now); } // «Лидеры» → «Босс дня» (game/social.js)
    return r;
  }
  if (b.meta.friendly) {
    u.stats.duels = (u.stats.duels || 0) + 1;
    if (win) u.stats.duelWins = (u.stats.duelWins || 0) + 1;
    return { win, reason: st.reason, friendly: true, trophies: u.trophies, trophiesDelta: 0, iskry: 0, xp: 0, chest: null, newIsland: null };
  }
  // сдался — поражение без наград за бой: кубки снимаются как обычно, но ни искр, ни опыта, ни очков пропуска, ни заданий,
  // и защитнику без +5 (16.11.2026, хозяин игры: «если сдался без наград если проиграл с наградой»)
  const gaveUp = st.reason === 'surrender' && !win;
  const islandBefore = islandIndex(u.trophies);
  const isl = ISLANDS[islandBefore];
  // соперник сильнее — трофеев за победу больше, за поражение меньше; слабее — наоборот (по рейтингу подбора;
  // у боёв, начатых до 08.11.2026, его нет — по силе)
  const ratio = opp.rating && opp.myRating ? opp.rating / opp.myRating : opp.power && opp.myPower ? opp.power / opp.myPower : 1;
  const powerK = Math.max(TROPHIES.powerScaleMin, Math.min(TROPHIES.powerScaleMax, ratio));
  let delta;
  if (win) {
    delta = Math.round(TROPHIES.win + (opp.trophies - u.trophies) / 10);
    delta = Math.max(TROPHIES.winMin, Math.min(TROPHIES.winMax, delta));
    delta = Math.round(delta * powerK); // победа над слабым приносит меньше
    u.stats.streak += 1;
    if (u.stats.streak >= TROPHIES.streakFrom) delta += TROPHIES.streakBonus;
    u.stats.wins += 1;
  } else {
    delta = isl.noLoss ? 0 : -Math.round(TROPHIES.loss / powerK); // проиграл слабому — теряешь больше
    u.stats.streak = 0;
    u.stats.losses += 1;
  }
  u.stats.bestStreak = Math.max(u.stats.bestStreak, u.stats.streak);
  // последние 5 боёв для полоски на арене: 1 — победа, 0 — поражение
  u.stats.last = [...(u.stats.last || []), win ? 1 : 0].slice(-5);
  u.stats.battles += 1;
  if (u.stats.battles === 1) milestone(db, u.id, 'battle', now); // аналитика: воронка новичка
  if (u.stats.battles === 5) milestone(db, u.id, 'battle5', now);
  u.stats.skills += b.meta.skills;
  // В пределах сезона ниже начала открытого острова не падаем.
  const floor = ISLANDS[u.stats.island]?.from || 0;
  const before = u.trophies;
  const roadWas = roadBest(u); // путь наград: докуда игрок доходил до этого боя
  u.trophies = Math.max(floor, before + delta);
  u.stats.best = Math.max(u.stats.best, u.trophies);
  trophiesMoved(u, before); // перешёл на остров, где включаются ячейки способностей, — рейтинг подбора считается с ними

  const res = { win, reason: st.reason, trophies: u.trophies, trophiesDelta: u.trophies - before,
    iskry: 0, xp: 0, chest: null, newIsland: null };
  // путь наград (game/road.js): этим боем открылись плитки — итог боя зовёт их забрать (n — сколько, at и reward — верхняя)
  const opened = roadNewly(roadWas, roadBest(u));
  if (opened.length && isOpen()) res.road = { n: opened.length, at: opened[opened.length - 1].at, reward: opened[opened.length - 1].reward };

  // Новый остров: награда за первое прибытие — один раз на аккаунт (25.11.2026, хозяин игры: «чтоб награды не выдавались
  // по второму разу которые есть за острова»). До этого после сброса сезона (кубки выше 2 000 — наполовину) игрок,
  // поднимаясь обратно, получал награды Оазиса, Небесного и Олимпа заново — Legendary и Mythic целиком каждый сезон
  // (так было задумано 09.11.2026 как «награды каждого сезона для верха»). Что уже получено — islandGot (user.js).
  // Снова пришёл на остров, где награду уже брал, — newIsland с again и без reward: клиент пишет «Снова на острове».
  // stats.islandDue (season.js): сезон начался на острове, куда игрок ещё не приходил, — прибытие засчитывает первая победа.
  const islandNow = islandIndex(u.trophies);
  const due = win && u.stats.islandDue !== undefined && islandNow > u.stats.islandDue;
  if (islandNow > u.stats.island || due) {
    const got = islandGot(u);
    for (let k = got + 1; k <= islandNow; k++) {
      const reward = ISLANDS[k].firstReward;
      if (reward) grant(u, reward, `island-${k}`);
    }
    for (let k = Math.max(1, (due ? got : u.stats.island) + 1); k <= islandNow; k++) milestone(db, u.id, `island${k}`, now);
    u.stats.island = islandNow;
    u.stats.islandGot = Math.max(got, islandNow);
    delete u.stats.islandDue;
    res.newIsland = islandNow > got ? { index: islandNow, name: ISLANDS[islandNow].name, reward: ISLANDS[islandNow].firstReward || null }
      : { index: islandNow, name: ISLANDS[islandNow].name, reward: null, again: true };
  }

  trackIsland(u);
  const d = u.daily;
  const cap = winsCap(u, now);
  if (win && d.winsRewarded < cap) {
    d.winsRewarded += 1;
    const got = Math.round(REWARDS.win * (1 + ISLANDS[islandNow].bonus));
    u.iskry += got;
    res.iskry += got;
    d.chestProgress += 1;
    if (d.chestProgress >= REWARDS.chestEvery && d.chests < chestsCap(u, now)) { // с «Блеском» — 4 в день (user.js chestsCap)
      d.chestProgress = 0;
      d.chests += 1;
      u.iskry += REWARDS.chest.iskry;
      const shards = doPulls(u, 'std', REWARDS.chest.shards, { chest: true });
      res.chest = { iskry: REWARDS.chest.iskry, shards };
    } else if (d.chestProgress >= REWARDS.chestEvery) {
      d.chestProgress = REWARDS.chestEvery;
    }
  } else if (!win && !gaveUp && d.lossesRewarded < REWARDS.lossesPerDay) {
    d.lossesRewarded += 1;
    u.iskry += REWARDS.loss;
    res.iskry += REWARDS.loss;
  }
  if (gaveUp) {
    res.pass = 0;
    res.noReward = true; // клиент пишет «Сданный бой — без наград» вместо плиток
  } else {
    const xp = XP.battle + (win ? XP.win : 0);
    addXp(u, xp);
    res.xp = xp;
    bumpTask(u, 'battles', 1);
    bumpTask(u, 'skills', b.meta.skills);
    res.pass = SEASON.pass.points.battle + (win ? SEASON.pass.points.win : 0);
    addPassPoints(u, res.pass);
  }
  res.rewardedLeft = cap - d.winsRewarded;
  checkTitles(u);
  // новогодний ивент: бой на арене — условие огня гирлянды (победа или три боя без сдачи), победа с наградой — снежинки
  // (бой обучения не в счёт)
  if (!opp.tutorial) {
    const ny = nyArena(u, { win, rewarded: win && res.iskry > 0, gaveUp }, now);
    if (ny) res.ny = ny;
  }

  // Защитник-человек: за отбитую атаку +5 трофеев, за проигрыш ничего не теряет. Сдача — не отбитая атака: без +5
  // (накрутка вторым аккаунтом, docs/audit-2026-11-11.md, п. 3)
  if (opp.kind === 'player' && !win && !gaveUp) {
    const def = loadUser(db, opp.id);
    if (def) {
      const had = def.trophies;
      def.trophies += TROPHIES.defenseWin;
      trophiesMoved(def, had);
      def.stats.defWins = (def.stats.defWins || 0) + 1;
      saveUser(db, def);
    }
  }
  checkActivation(db, u, now);
  if (win && !opp.tutorial) {
    guildPoints(db, u, 'arenaWin', now); // опыт гильдии: победа на арене (game/guild.js)
    lbWeekWin(db, u.id, now); // «Лидеры» → «Неделя» (game/social.js)
  }
  return res;
}
