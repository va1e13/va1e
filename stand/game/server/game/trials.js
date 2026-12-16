// Испытания (фаза 3, docs/ispytaniya.html): босс дня, ступени I–V, энергия и награды. С 09.11.2026 боссы — злодеи
// из каждого верса (config BOSSES, по кругу каждый день — bossIndex); до этого были королевы-тянки по дням недели.
// В коде и в ответах сервера босс по-прежнему «queen» (trials.queen, meta.trial.queen, u.queen в бою).
// Бой — тот же движок (battle.js с trial: босс в центре подиума, его приём по расписанию, правило боя, бонус верса),
// хранится в той же таблице battles с meta.trial; ходы — прежними запросами battle/act, итог считает finishTrial.
// Трофеи, наградные победы арены и сундуки за бои не трогаются.

import crypto from 'node:crypto';
import { TRIALS, BOSSES, bossIndex, XP, SEASON, TITLES, ROLES, dayKey, weekKey } from '../config.js';
import { BOSS, CARD, POOL_ALL, VERSE } from '../cards.js';
import { createBattle, publicState } from './battle.js';
import { aiTurn } from './ai.js';
import { addShards, addTitle, addXp, altArt, bumpTask, cellsOf, fail, grant, islandEver, pickRandom, teamPower, trialBest, trialBestWins, unitOf } from './user.js';
import { ensureSlots } from './progress.js';
import { addPassPoints } from './season.js';
import { loadBattle, storeBattle, view } from './arena.js';

export const queenOf = (now = Date.now()) => BOSSES[bossIndex(now)];

// Множители босса на ступени n: Харизма — ступени, его личный (q.hp) и его поправка на этой ступени (q.steps, если есть:
// правило и приём у одних боссов тяжелеют с ростом ступени, у других слабеют — docs/balans-2026-11-11.md); Шарм — ступени,
// приведённый к роли Звезды (у Иконы Шарм по роли ниже, чем у Звезды: без поправки Иконы почти не били).
// Их берут и бой, и симуляция.
export function trialParams(q, n) {
  const s = TRIALS.steps[n - 1];
  return { hp: s.hp * (q.hp ?? 1) * (q.steps?.[n - 1] ?? 1), dmg: s.dmg * (q.dmg ?? 1) * (ROLES.star.charm / ROLES[q.role].charm) };
}
// Что ещё уходит в бой (createBattle trial): приём, правило и бонус тянкам его верса
export const trialSetup = (q, n) => ({ queen: 0, ...trialParams(q, n), move: q.move, rule: q.rule, verse: q.verse, verseBonus: TRIALS.verseBonus });

// Босс на ступени n (1–5) — одна карта, без свиты: его уровень и звёзды — от ступени. Второго арта у боссов нет.
export function queenTeam(queenId, n) {
  const s = TRIALS.steps[n - 1];
  return [{ id: queenId, level: s.level, stars: s.stars, alt: 0 }];
}
// Сила-ориентир ступени — сила команды игрока, с которой побед ~70% (подобрано симуляцией)
export const stepPower = (queenId, n) => TRIALS.steps[n - 1].power;

// Правила, которые ограничивают команду игрока
const restricted = (rule) => rule.kind === 'only' || rule.kind === 'noMythic';
// ключ правила — какой слот игрок брал под него в прошлый раз (у разных королев правила повторяются)
export const ruleKey = (rule) => (rule.kind === 'only' ? `only-${rule.style}` : rule.kind);
export function fitsRule(rule, id) {
  const c = CARD[id];
  if (!c) return false;
  if (rule.kind === 'only') return c.style === rule.style;
  if (rule.kind === 'noMythic') return c.rarity !== 'mythic';
  return true;
}

// после обучения; повтор обучения (tutorial/restart снимает done) уже открытое не закрывает — rewarded остаётся.
// Остров — лучший за всё время (user.js islandEver): сброс сезона на остров по силе колоды Испытания не закрывает
const unlocked = (u) => islandEver(u) >= TRIALS.island && (!u.tutorial || u.tutorial.done || u.tutorial.rewarded);

function ensure(u, now) {
  const day = dayKey(now), week = weekKey(now);
  const t = (u.trials ||= { day, wins: 0, losses: 0, open: 1, first: [], week, queens: [], slotFor: {} });
  delete t.teams; // команды под королеву до слотов команд
  if (t.day !== day) { t.day = day; t.wins = 0; t.losses = 0; }
  if (t.week !== week) { t.week = week; t.queens = []; }
  return t;
}

// Коротко для ответа me (плашка на арене): ничего не меняет у игрока.
export function trialsBrief(u, now = Date.now()) {
  const t = u.trials, q = queenOf(now);
  const today = t && t.day === dayKey(now);
  const wins = today ? t.wins : 0, losses = today ? t.losses || 0 : 0;
  // ближайшая цель для плитки на арене (16.11.2026, разбор листа Испытаний, п. 10): открытая ступень без первой победы — её
  // бонус эссенции; осколок Mythic недели — пока не взят и открыта V ступень (неделя с понедельника — weekKey)
  const open = t?.open || 1, first = t?.first || [];
  const nf = TRIALS.steps.findIndex((s, i) => i + 1 <= open && !first.includes(i + 1));
  const taken = t && t.week === weekKey(now) ? (t.queens || []).length : 0;
  return { open: unlocked(u), left: Math.max(0, TRIALS.energy - wins), max: TRIALS.energy,
    lossesLeft: Math.max(0, TRIALS.losses - losses), queen: q.id, rule: q.rule.text, move: q.move.name,
    firstWin: nf >= 0 ? { n: nf + 1, essence: TRIALS.steps[nf].first } : null,
    mythic: open >= TRIALS.steps.length && taken < TRIALS.mythicPerWeek, best: trialBest(u) };
}

export function trialsView(u, now = Date.now()) {
  const t = ensure(u, now);
  const k = bossIndex(now), q = BOSSES[k];
  return {
    open: unlocked(u), island: TRIALS.island,
    energy: { left: Math.max(0, TRIALS.energy - t.wins), max: TRIALS.energy },
    losses: { left: Math.max(0, TRIALS.losses - (t.losses || 0)), max: TRIALS.losses },
    day: k,
    // все боссы по кругу, начиная с сегодняшнего: in — через сколько дней он придёт (0 — сегодня). С 16.11.2026 у каждого —
    // и правило, стиль, роль, приём и совет: по нажатию на босса в ряду лист показывает, каким он будет (команду собрать заранее)
    week: BOSSES.map((_, d) => BOSSES[(k + d) % BOSSES.length]).map((x, d) => ({ id: x.id, name: x.name, verse: x.verse, in: d,
      verseName: VERSE[x.verse]?.name || x.verse, rarity: x.rarity, role: x.role, style: x.style, rule: x.rule, tip: x.tip,
      move: x.move })),
    queen: { id: q.id, name: q.name, verse: q.verse, verseName: VERSE[q.verse].name, rarity: q.rarity, role: q.role, style: q.style,
      move: q.move, rule: q.rule, tip: q.tip, shardDone: t.queens.length >= TRIALS.mythicPerWeek, boss: true, verseBonus: TRIALS.verseBonus },
    steps: TRIALS.steps.map((s, i) => ({
      n: i + 1, open: i + 1 <= t.open, firstDone: t.first.includes(i + 1), power: s.power,
      level: s.level, stars: s.stars, reward: { essence: s.essence, iskry: s.iskry, shard: s.shard }, first: s.first,
      queenShard: i + 1 === TRIALS.steps.length,
    })),
    slot: t.slotFor?.[ruleKey(q.rule)] ?? null, // слот, который брал под это правило в прошлый раз
  };
}

// Команда игрока на Испытание: из слота команд (body.slot), из запроса (body.ids — старый клиент) или основная.
// Слот запоминается под правило дня: в следующий раз экран Испытаний предложит его сам.
function trialTeam(u, q, body) {
  const t = u.trials;
  let ids, captain;
  const slot = body.slot === undefined || body.slot === null ? null : Math.floor(Number(body.slot));
  if (slot !== null) {
    const s = ensureSlots(u)[slot];
    if (!s) fail('Этот слот команды пуст');
    ({ ids, captain } = s);
  } else if (Array.isArray(body.ids)) ({ ids, captain } = body);
  else ({ ids, captain } = u.team);
  if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 || ids.some((id) => typeof id !== 'string')) fail('В команде должно быть 5 разных тянок');
  for (const id of ids) if (!CARD[id] || !u.cards[id]?.u) fail('Эта тянка ещё не открыта');
  if (restricted(q.rule) && !ids.every((id) => fitsRule(q.rule, id))) fail(`Правило «${q.rule.text}»: возьми команду под него`);
  if (!ids.includes(captain)) captain = ids[0];
  if (slot !== null) t.slotFor = { ...(t.slotFor || {}), [ruleKey(q.rule)]: slot };
  const units = ids.map((id) => unitOf(u, id)); // с надетыми вещами (user.js unitOf)
  return { units, captain };
}

export function startTrial(db, u, body = {}, now = Date.now()) {
  if (loadBattle(db, u.id)) fail('Сначала закончи текущий бой');
  if (!unlocked(u)) fail('Испытания откроются на острове «Пляжный»');
  const t = ensure(u, now);
  if (t.wins >= TRIALS.energy) fail('Энергия на сегодня кончилась — новая в 00:00 по Москве');
  if ((t.losses || 0) >= TRIALS.losses) fail('Попытки на сегодня кончились — новые в 00:00 по Москве');
  const n = Math.floor(Number(body.step));
  if (!(n >= 1 && n <= TRIALS.steps.length)) fail('Нет такой ступени');
  if (n > t.open) fail('Эта ступень ещё закрыта: сначала победи на предыдущей');
  const k = bossIndex(now), q = BOSSES[k], s = TRIALS.steps[n - 1];
  const mine = trialTeam(u, q, body);
  const team = queenTeam(q.id, n);
  const state = createBattle({
    a: { name: u.nick, team: mine.units, captain: mine.captain },
    b: { name: q.name, team, captain: q.id },
    seed: crypto.randomInt(2 ** 31),
    theme: null,
    trial: trialSetup(q, n),
    cells: cellsOf(u), // ячейки способностей — по острову игрока; у босса способностей нет
  });
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: u.id, createdAt: now, turnStartedAt: now, skills: 0,
      trial: { day: k, step: n, queen: q.id, move: q.move, rule: q.rule, tip: q.tip },
      opp: { kind: 'queen', id: null, name: q.name, trophies: 0, title: null, power: s.power, myPower: teamPower(mine.units) } } };
  const before = publicState(structuredClone(state));
  if (state.active === 'B') aiTurn(state, 'B');
  const events = state.events.splice(0);
  storeBattle(db, b, now);
  return view(b, events, null, before);
}

// Статистика Испытаний по живым боям (админка бота, кнопка «Испытания»): процент побед по королевам, ступеням
// и силе команды к ориентиру — чтобы подкручивать королев по настоящим боям, а не только по симуляции
// (npm run sim:trials). Берёт законченные бои с since; бои хранятся две недели (arena.js pruneBattles).
export function trialStats(db, since) {
  const rows = db.prepare(`SELECT json_extract(state, '$.winner') AS winner, json_extract(meta, '$.trial.queen') AS queen,
      json_extract(meta, '$.trial.step') AS step, json_extract(meta, '$.opp.myPower') AS my, json_extract(meta, '$.opp.power') AS need,
      json_extract(meta, '$.userId') AS uid
    FROM battles WHERE status = 'done' AND created_at >= ? AND json_extract(meta, '$.trial') IS NOT NULL`).all(since);
  const cell = () => ({ n: 0, win: 0 });
  const add = (c, w) => { c.n += 1; if (w) c.win += 1; };
  const out = { n: 0, win: 0, players: new Set(), queens: {}, steps: {}, ratio: {}, queenFair: {} };
  const BUCKETS = [[0, 0.8, '<0,8'], [0.8, 1, '0,8–1'], [1, 1.2, '1–1,2'], [1.2, 1.5, '1,2–1,5'], [1.5, Infinity, '1,5+']];
  for (const r of rows) {
    const w = r.winner === 'A';
    out.n += 1; if (w) out.win += 1;
    out.players.add(r.uid);
    add((out.queens[r.queen] ||= cell()), w);
    add((out.steps[r.step] ||= cell()), w);
    const k = r.need ? r.my / r.need : 0;
    const b = BUCKETS.find(([lo, hi]) => k >= lo && k < hi);
    if (b) add((out.ratio[b[2]] ||= cell()), w);
    if (k >= 0.8 && k < 1.2) add((out.queenFair[r.queen] ||= cell()), w); // сравнение королев на равных
  }
  return { ...out, players: out.players.size, buckets: BUCKETS.map((b) => b[2]) };
}

// Итог Испытания (зовёт finishBattle в arena.js). Энергия тратится только на победу.
export function finishTrial(u, b, now = Date.now()) {
  const st = b.state, T = b.meta.trial;
  const win = st.winner === 'A';
  const t = ensure(u, now);
  const n = T.step, s = TRIALS.steps[n - 1];
  const res = { win, reason: st.reason, trial: { step: n, queen: T.queen }, trophies: u.trophies, trophiesDelta: 0,
    iskry: 0, essence: 0, xp: 0, chest: null, newIsland: null };
  u.stats.trials = (u.stats.trials || 0) + 1;
  u.stats.skills += b.meta.skills;
  // сдался — без опыта, очков пропуска и заданий, но попытка потрачена (как на арене — arena.js finishBattle)
  if (st.reason === 'surrender' && !win) {
    res.pass = 0;
    res.noReward = true;
  } else {
    bumpTask(u, 'battles', 1);
    bumpTask(u, 'skills', b.meta.skills);
    const xp = XP.battle + (win ? XP.win : 0);
    addXp(u, xp);
    res.xp = xp;
    res.pass = SEASON.pass.points.battle + (win ? SEASON.pass.points.win : 0);
    addPassPoints(u, res.pass);
  }
  if (!win) t.losses = (t.losses || 0) + 1;
  if (win && t.wins < TRIALS.energy) {
    const previousBest = trialBest(u);
    if (n >= previousBest) t.bestWins = n > previousBest ? 1 : trialBestWins(u, previousBest) + 1;
    u.stats.trialWins = (u.stats.trialWins || 0) + 1;
    t.wins += 1;
    const got = { essence: s.essence, iskry: s.iskry };
    const first = !t.first.includes(n);
    if (first) {
      t.first.push(n);
      got.essence += s.first;
      res.first = s.first;
      if (n === t.open && n < TRIALS.steps.length) { t.open = n + 1; res.opened = n + 1; }
    }
    grant(u, got, `trial-${n}`);
    res.essence = got.essence;
    res.iskry = got.iskry;
    // осколок тянки его верса нужной редкости (бой, начатый ещё с королевой, — её верса)
    const verse = (BOSS[T.queen] || CARD[T.queen])?.verse;
    const pool = POOL_ALL.filter((c) => c.verse === verse && c.rarity === s.shard && c.id !== T.queen);
    if (pool.length) { const c = pickRandom(pool); res.shard = { id: c.id, n: 1, unlocked: addShards(u, c.id, 1) }; }
    // V ступень: первая победа недели на ней (бой начат и закончен в день этого босса) — осколок Mythic его верса;
    // t.queens — над кем взят на этой неделе (до 11.11.2026 — по осколку с каждого босса в его день)
    if (n === TRIALS.steps.length && bossIndex(now) === T.day && t.queens.length < TRIALS.mythicPerWeek) {
      const mythics = POOL_ALL.filter((c) => c.verse === verse && c.rarity === 'mythic');
      if (mythics.length) {
        t.queens.push(T.queen);
        const c = pickRandom(mythics);
        res.queenShard = { id: c.id, n: 1, unlocked: addShards(u, c.id, 1) };
      }
    }
    if (n === TRIALS.steps.length && first) { addTitle(u, TRIALS.title); res.title = TITLES[TRIALS.title]; }
  }
  res.energy = Math.max(0, TRIALS.energy - t.wins);
  res.lossesLeft = Math.max(0, TRIALS.losses - (t.losses || 0));
  return res;
}
