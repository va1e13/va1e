// Сезон — месяц по Москве. Сброс делается «лениво»: при первом заходе игрока в новом сезоне.
// Первый, кто зашёл в новом сезоне, фиксирует топ-100 прошлого — по нему раздаются сезонные титулы.

import { SEASON, ISLANDS, LADDER, STARS_PACKS, passReward, passPerTier } from '../config.js';
import { getMeta, setMeta, loadUser, saveUser, tx } from '../db.js';
import { fail, grant, islandGot, islandIndex, islandByPower, bestPower, addTitle, trophiesMoved } from './user.js';

// Границы сезонов (29.11.2026, хозяин игры: «сделай в основном боте сброс сезона и сброс арены 1 числа а не через полтора
// часа»): 1-й сезон — ноябрь 2026 (начался 02.11, SEASON.epoch), каждый следующий — с 1-го числа, 00:00 МСК
const MSK = 3 * 3600e3;
const monthNo = (ts) => { const d = new Date(ts + MSK); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const FIRST = monthNo(SEASON.epoch);
export const seasonId = (now = Date.now()) => monthNo(now) - FIRST + 1;
export function seasonStartsAt(id) {
  const n = FIRST + id - 1; // номер месяца от нулевого года
  return id <= 1 ? SEASON.epoch : Date.UTC(Math.floor(n / 12), n % 12, 1) - MSK;
}
export const seasonEndsAt = (now = Date.now()) => seasonStartsAt(seasonId(now) + 1);

function fresh(id, u) {
  return { id, bestIsland: islandIndex(u.trophies), points: 0, premium: false, free: [], prem: [] };
}

// С какого острова игрок начнёт следующий сезон (26.11.2026). Хозяин игры: «после сезона я хочу чтобы пользователей
// сбросило на начало того острова который соответствует макс силы колоды в целом этого игрока». Сила колоды — самая
// сильная команда из всех открытых карт (user.js bestPower: число, как на экране у команды; что стоит основной командой,
// не важно — снять сильных перед концом сезона ничего не даёт). Остров — последний, чей порог лесенки этой силе по плечу
// (islandByPower, config.js LADDER.steps): на нём самый слабый соперник не сильнее колоды, а к следующему острову
// соперники уже сильнее неё. До этого (с 02.11.2026) кубки выше 2 000 срезались наполовину.
export function seasonStart(u) {
  const power = bestPower(u), island = islandByPower(power);
  return { power, island, from: ISLANDS[island].from };
}
// Для окна сезона: куда приведёт сброс, если сезон кончится сейчас. keep — кубки не изменятся (игрок не выше своего
// острова по силе: вверх сброс не поднимает); base — порог силы этого острова, next — следующий остров и сила колоды,
// с которой сезон начнётся уже с него (клиент рисует шкалу от base до next.power).
export function seasonStartView(u) {
  const s = seasonStart(u), up = s.island + 1;
  return {
    island: s.island, name: ISLANDS[s.island].name, from: s.from, power: s.power, base: LADDER.steps[s.island][1], keep: u.trophies <= s.from,
    next: up < ISLANDS.length && LADDER.steps[up] ? { island: up, name: ISLANDS[up].name, power: LADDER.steps[up][1] } : null,
  };
}

// «#1 сезона» (27.11.2026). Хозяин игры: «придумай как можно красиво оформить топ 1 сезона по кубкам … чтоб было видно
// чтоб он #1 сезона … рядом с титулом или гдет еще чтоб когда катка начиналась видно было», и следом: «да не над прям
// огромную награду просто #1 сезона текст куда то и чтоб после каждого сеза передовалась эта тема». Метка — у того, кто
// закончил прошлый сезон первым по кубкам; держится весь следующий сезон и с его концом переходит к новому первому.
// Кто первый — фиксирует первый вошедший в новом сезоне (fixChamp, вместе с топом), до сброса кубков у кого-либо: запись
// season:<id>:champ. Берутся только те, кто заходил в игру в том сезоне (last_seen не раньше его начала): сброс «ленивый»,
// и у ушедшего игрока кубки в базе остаются прежними — без этого условия бывший первый держал бы метку, не играя.
// Записи нет, а топ зафиксирован (метку выложили после конца сезона) — первый из топа. Никто не подошёл — «0», метки нет.
const champ = { db: null, season: 0, id: null, at: 0 };
function fixChamp(db, cur) {
  const key = `season:${cur - 1}:champ`;
  if (getMeta(db, key) != null) return;
  // топ прошлого сезона уже зафиксирован, а записи о первом нет — метку выложили после конца сезона: у вошедших кубки в
  // базе уже сброшены, по ним первого не определить. Им остаётся первый из топа (seasonChamp)
  if (getMeta(db, `season:${cur - 1}:top`)) return;
  const from = seasonStartsAt(cur - 1);
  const r = db.prepare('SELECT id FROM users WHERE trophies > 0 AND last_seen >= ? ORDER BY trophies DESC, id LIMIT 1').get(from);
  setMeta(db, key, r ? r.id : 0);
  champ.db = null; // перечитать
}
// id игрока с меткой «#1 сезона» или null. Ответ помнится на сезон; пока метки ни у кого нет — перечитывается не чаще
// раза в полминуты (ensureSeason зовёт это в каждом запросе игры)
export function seasonChamp(db, now = Date.now()) {
  const cur = seasonId(now);
  if (champ.db !== db || champ.season !== cur || (champ.id == null && Math.abs(now - champ.at) > 30e3)) {
    const own = getMeta(db, `season:${cur - 1}:champ`);
    let id = null;
    if (own != null) id = Number(own) || null;
    else { const top = getMeta(db, `season:${cur - 1}:top`); id = top ? JSON.parse(top)[0] ?? null : null; }
    Object.assign(champ, { db, season: cur, id, at: now });
  }
  return champ.id;
}
// То же без базы — для мест, где её под рукой нет (карточка игрока в списках, соперник в бою): ответ из памяти, свежим
// его держит ensureSeason
export const isSeasonChamp = (id, now = Date.now()) => champ.id != null && id === champ.id && champ.season === seasonId(now);

export function ensureSeason(db, u, now = Date.now()) {
  const report = rollSeason(db, u, now);
  if (u.season?.auto) delete u.season.auto; // сезон начал за игрока сервер (rollAllSeasons), а теперь он зашёл сам
  seasonChamp(db, now);
  return report;
}
// Сброс сразу у всех (30.11.2026, хозяин игры: «сделай чтоб у всех был сброс даже псли не зашел в игру»). До этого сброс ждал
// первого захода: кто не заходил, стоял в «Лидерах» с кубками прошлого сезона. Теперь сервер сам проходит по всем игрокам —
// в 00:00 МСК 1-го числа и при запуске (index.js) — частями, между ними отвечает на запросы. Кто зашёл раньше, чем до него
// дошла очередь, сброшен своим запросом (ensureSeason) — второй раз не сбрасывается. Итоги сезона игрок увидит при входе
// (seasonReport). Пройдено — запись season:<id>:rolled. Игрок с испорченной записью остальным не мешает: его сбросит заход.
// season.auto — сезон за игрока начал сервер: не зайдёт до его конца — за этот сезон ни награды, ни места, ни отчёта
// (иначе ушедшему каждый месяц капала бы награда), а прежний непоказанный отчёт останется.
export async function rollAllSeasons(db, { now = () => Date.now(), chunk = 20, pause = 15 } = {}) {
  const cur = seasonId(now()), key = `season:${cur}:rolled`;
  if (getMeta(db, key) != null) return null;
  const ids = db.prepare('SELECT id FROM users ORDER BY trophies DESC, id').all().map((r) => r.id);
  const out = { season: cur, rolled: 0, failed: 0 };
  for (let i = 0; i < ids.length; i += chunk) {
    tx(db, () => {
      for (const id of ids.slice(i, i + chunk)) {
        try {
          const u = loadUser(db, id);
          if (!u?.season || u.season.id >= cur) continue;
          rollSeason(db, u, now());
          u.season.auto = 1;
          saveUser(db, u);
          out.rolled++;
        } catch (e) { out.failed++; out.error = e.message; }
      }
    });
    if (i + chunk < ids.length) await new Promise((r) => setTimeout(r, pause));
  }
  setMeta(db, key, String(out.rolled));
  return out;
}
function rollSeason(db, u, now) {
  const cur = seasonId(now);
  if (!u.season) { u.season = fresh(cur, u); return null; }
  if (u.season.id >= cur) return null;

  fixChamp(db, cur); // до сброса: кубки в базе у всех ещё прошлого сезона
  const prev = u.season;
  // топ прошлого сезона — фиксирует первый вошедший в новом
  const key = `season:${prev.id}:top`;
  let top = getMeta(db, key);
  if (!top && prev.id === cur - 1) {
    top = JSON.stringify(db.prepare('SELECT id FROM users ORDER BY trophies DESC, id LIMIT 100').all().map((r) => r.id));
    setMeta(db, key, top);
  }
  const place = top ? JSON.parse(top).indexOf(u.id) + 1 : 0;

  const report = { season: prev.id, bestIsland: prev.bestIsland, place: place || null, trophiesBefore: u.trophies };
  const idle = !!prev.auto; // в прошлом сезоне не был ни разу (rollAllSeasons): только сброс
  if (!idle) report.rewards = grant(u, SEASON.rewards[prev.bestIsland] || SEASON.rewards[0], `season-${prev.id}`);
  if (idle) report.place = null;
  else if (place && place <= 10) { addTitle(u, `season-${prev.id}-top10`); report.title = `season-${prev.id}-top10`; }
  else if (place && place <= 100) { addTitle(u, `season-${prev.id}-top100`); report.title = `season-${prev.id}-top100`; }

  // сброс трофеев: на начало острова по силе колоды (seasonStart). Только вниз: у кого кубков меньше, чем порог его
  // острова по силе, тот остаётся при своих — поднять значило бы раздать разом награды пути и островов, до которых он
  // не доходил. Пол острова — заново по новым трофеям. Награды «за первое прибытие» не возвращаются (25.11.2026): до
  // какого острова они получены, запоминаем до сброса (islandGot); открытое островами (Испытания, обмен, перековка) —
  // тоже остаётся (user.js islandEver)
  const got = islandGot(u);
  u.stats.islandGot = got;
  const start = seasonStart(u);
  if (u.trophies > start.from) u.trophies = start.from;
  u.stats.island = islandIndex(u.trophies);
  // Кубки стоят на острове, куда игрок своим боем не приходил: остров открылся под ним (30.11.2026, opening.js — у кого
  // было больше 5 200 до открытия Инферно) или порог перешла отбитая атака (+5). Пол сезона — этот остров, а награда за
  // прибытие ещё не выдана: её выдаст ближайшая победа (arena.js). Без этой отметки сброс записывал бы её полученной
  if (u.stats.island > got) u.stats.islandDue = got; else delete u.stats.islandDue;
  trophiesMoved(u, report.trophiesBefore); // сброс увёл ниже Сакуры или Небесного — ячейка способностей больше не в рейтинге
  report.trophiesAfter = u.trophies;
  report.start = { island: start.island, power: start.power }; // остров по силе колоды — клиент пишет, почему кубки такие
  u.season = fresh(cur, u);
  if (idle) return null;
  u.seasonReport = report; // покажем игроку один раз
  return report;
}

export function addPassPoints(u, n) {
  if (!u.season) return;
  u.season.points += n;
}

export function trackIsland(u) {
  if (u.season) u.season.bestIsland = Math.max(u.season.bestIsland, islandIndex(u.trophies));
}

export function seasonView(u, now = Date.now()) {
  const s = u.season;
  const { tiers } = SEASON.pass;
  const perTier = passPerTier(s.id);
  const premiumStars = STARS_PACKS.find((p) => p.pass)?.stars || null; // премиум-пропуск — только за Stars (08.11.2026)
  const premiumRub = STARS_PACKS.find((p) => p.pass)?.rub || null; // та же цена в рублях — для кнопки (20.11.2026)
  const tier = Math.min(tiers, Math.floor(s.points / perTier));
  return {
    id: s.id, endsAt: seasonEndsAt(now), points: s.points, tier, tiers, perTier, premium: s.premium, premiumStars, premiumRub,
    bestIsland: s.bestIsland, bestIslandName: ISLANDS[s.bestIsland].name,
    reward: SEASON.rewards[s.bestIsland],
    track: Array.from({ length: tiers }, (_, i) => ({
      tier: i + 1,
      free: passReward(i + 1, false, s.id), prem: passReward(i + 1, true, s.id),
      freeDone: s.free.includes(i + 1), premDone: s.prem.includes(i + 1),
    })),
    pointsFor: SEASON.pass.points,
    over: passOver(s),
  };
}

// После последнего уровня — сундук сезона (SEASON.pass.over) за каждые perTier очков, сколько угодно раз;
// s.over — сколько уже открыто. inBox — очков к следующему.
export function passOver(s) {
  const perTier = passPerTier(s.id);
  const extra = Math.max(0, s.points - SEASON.pass.tiers * perTier);
  const earned = Math.floor(extra / perTier);
  return { earned, ready: Math.max(0, earned - (s.over || 0)), inBox: extra - earned * perTier, perTier, reward: SEASON.pass.over };
}
export function claimPassOver(u) {
  const s = u.season;
  const o = passOver(s);
  if (!o.ready) fail('Сундук сезона ещё не готов');
  s.over = (s.over || 0) + o.ready;
  return { ...grant(u, SEASON.pass.over, `pass-${s.id}-over${s.over}`, o.ready), chests: o.ready };
}

export function claimPass(u, tier, premium) {
  const s = u.season;
  const { tiers } = SEASON.pass;
  const perTier = passPerTier(s.id);
  tier = Math.floor(tier);
  if (!(tier >= 1 && tier <= tiers)) fail('Нет такого уровня');
  if (s.points < tier * perTier) fail('Этот уровень пропуска ещё не открыт');
  if (premium && !s.premium) fail('Нужен премиум-пропуск');
  const list = premium ? s.prem : s.free;
  if (list.includes(tier)) fail('Уже получено');
  list.push(tier);
  return grant(u, passReward(tier, premium, s.id), `pass-${s.id}-${premium ? 'p' : 'f'}${tier}`);
}

// Забрать всё доступное разом.
export function claimPassAll(u) {
  const s = u.season;
  const out = [];
  const tier = Math.min(SEASON.pass.tiers, Math.floor(s.points / passPerTier(s.id)));
  for (let t = 1; t <= tier; t++) {
    if (!s.free.includes(t)) out.push(claimPass(u, t, false));
    if (s.premium && !s.prem.includes(t)) out.push(claimPass(u, t, true));
  }
  if (passOver(s).ready) out.push(claimPassOver(u));
  if (!out.length) fail('Пока нечего забрать');
  // сумма всего полученного — клиенту для анимации
  const sum = { count: out.length };
  for (const r of out) for (const [k, v] of Object.entries(r)) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v;
    else if (Array.isArray(v)) sum[k] = [...(sum[k] || []), ...v];
  }
  return sum;
}

export function seasonTitleName(key) {
  const m = /^season-(\d+)-(top10|top100)$/.exec(key);
  if (!m) return null;
  return m[2] === 'top10' ? `Мисс сезона ${m[1]}` : `Икона сезона ${m[1]}`;
}
