// Испытания (фаза 3): босс дня (с 09.11.2026 — злодеи, до этого королевы), ступени, энергия (только за победы), награды,
// правила, бонус тянкам его верса и приёмы в бою.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { BOSS, CARD, POOL_ALL } from '../server/cards.js';
import { TRIALS, BOSSES, TITLES, SKILLS, BATTLE, NEWYEAR, bossIndex } from '../server/config.js';
import { createBattle, applyAction, endTurn, skillCost, bossMult } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { queenTeam, trialSetup, trialParams } from '../server/game/trials.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}

const today = bossIndex(Date.now());
const Q = BOSSES[today];
const restricted = Q.rule.kind === 'only' || Q.rule.kind === 'noMythic';
// пять открытых карт, подходящих под правило дня, на высоком уровне
function strongTeam(u) {
  const ok = (c) => (Q.rule.kind === 'only' ? c.style === Q.rule.style : Q.rule.kind === 'noMythic' ? c.rarity !== 'mythic' : true);
  const ids = POOL_ALL.filter((c) => ok(c)).slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  // тянки на 10 звёздах дают титул «Абсолют» с наградой 300 эссенции (18.11.2026) — он уже есть, чтобы не смешивать её с эссенцией Испытаний
  if (!u.profile.titles.includes('absolute')) u.profile.titles.push('absolute');
  u.team = { ids, captain: ids[0] };
  return ids;
}
const ready = (u) => { u.stats.island = 1; u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; };

// Довести бой Испытания до конца: боссу (или своим) оставить 1 Харизмы, дальше ходит ИИ за обе стороны.
async function finishWith(db, call, uid, battleId, win) {
  const b = loadBattle(db, uid);
  for (const u of b.state.sides[win ? 'B' : 'A'].units) u.hp = 1;
  if (!win) { const q = b.state.sides.B.units[0]; q.maxHp = q.hp = 1e9; } // босс не падает — бой проигран
  b.state.sides.B.units[0].mirage = false; // морок Айзена съел бы последний удар
  storeBattle(db, b, Date.now());
  let r = null;
  for (let k = 0; k < 40; k++) {
    r = await call(uid, 'battle/act', { battleId, action: { type: 'auto', plain: true } });
    if (!r.ok || r.data.result) break;
    const b2 = loadBattle(db, uid);
    if (b2 && win && b2.state.sides.B.units[0].mirage) { b2.state.sides.B.units[0].mirage = false; storeBattle(db, b2, Date.now()); }
  }
  return r;
}

test('Испытания: открываются с острова «Пляжный», в me — энергия и босс дня; боссы идут по кругу', async () => {
  const { call, edit } = setup();
  const me0 = (await call(1, 'me')).me;
  assert.equal(me0.trials.open, false);
  assert.equal(me0.trials.queen, Q.id);
  assert.equal(me0.trials.left, TRIALS.energy);
  assert.equal((await call(1, 'trials/start', { step: 1 })).ok, false);
  edit(1, ready);
  const v = (await call(1, 'trials')).data;
  assert.equal(v.open, true);
  assert.equal(v.queen.id, Q.id);
  assert.equal(v.queen.boss, true);
  assert.equal(v.queen.name, Q.name);
  assert.equal(v.queen.verseBonus, TRIALS.verseBonus);
  assert.equal(v.week.length, BOSSES.length, 'все боссы по кругу');
  assert.deepEqual(v.week.map((x) => x.in), BOSSES.map((_, d) => d));
  assert.equal(v.week[0].id, Q.id, 'первым — сегодняшний');
  assert.equal(v.week[1].id, BOSSES[bossIndex(Date.now() + 86400e3)].id, 'вторым — завтрашний');
  assert.equal(v.steps.length, 5);
  assert.equal(v.steps[0].open, true);
  assert.equal(v.steps[1].open, false, 'II закрыта до первой победы на I');
  assert.ok(v.steps[4].power > v.steps[0].power * 4);
});

test('боссы: по одному на верс, взрослые злодеи вне коллекции; смена в 00:00 МСК по кругу', () => {
  assert.equal(new Set(BOSSES.map((b) => b.verse)).size, BOSSES.length, 'по одному на верс');
  // у каждого верса в игре — свой злодей: без него зал злодея этого верса в Бездне остаётся без «Уз» (README «Бездна»;
  // «Геншин» — Тарталья с 04.12.2026)
  for (const v of new Set(POOL_ALL.map((c) => c.verse))) assert.ok(BOSSES.some((b) => b.verse === v), `у верса ${v} нет злодея (BOSSES в config.js)`);
  for (const b of BOSSES) {
    assert.ok(BOSS[b.id], b.id);
    assert.equal(CARD[b.id], undefined, `${b.id} — не карта коллекции`);
    assert.ok(!POOL_ALL.some((c) => c.id === b.id));
  }
  // 09.11.2026 — Дофламинго, дальше по порядку; в 23:59 МСК ещё вчерашний
  const day = Date.UTC(2026, 10, 8, 21, 0); // 09.11 00:00 МСК
  assert.equal(BOSSES[bossIndex(day)].id, 'doflamingo');
  assert.equal(BOSSES[bossIndex(day - 60e3)].id, BOSSES[BOSSES.length - 1].id);
  assert.equal(BOSSES[bossIndex(day + 86400e3)].id, BOSSES[1].id);
  assert.equal(bossIndex(day + BOSSES.length * 86400e3), 0);
});

test('поправка Харизмы босса по ступеням: steps — пять чисел, без неё — множитель ступени и его свой', () => {
  for (const q of BOSSES) {
    if (q.steps) {
      assert.equal(q.steps.length, TRIALS.steps.length, `${q.id}: поправка на каждую ступень`);
      for (const m of q.steps) assert.ok(m >= 0.5 && m <= 1.5, `${q.id}: поправка ${m} — опечатка?`);
    }
    for (let n = 1; n <= TRIALS.steps.length; n++) {
      assert.equal(trialParams(q, n).hp, TRIALS.steps[n - 1].hp * (q.hp ?? 1) * (q.steps?.[n - 1] ?? 1));
    }
  }
  const bare = { ...BOSSES[0], hp: 2, steps: undefined };
  assert.equal(trialParams(bare, 3).hp, TRIALS.steps[2].hp * 2);
  assert.equal(trialParams({ ...bare, steps: [1, 1, 0.5, 1, 1] }, 3).hp, TRIALS.steps[2].hp);
});

test('бой с боссом: он один, в центре подиума, со своими Харизмой и Шармом; бонус тянкам его верса', async () => {
  const { call, edit, db } = setup();
  await call(2, 'me');
  edit(2, (u) => { ready(u); strongTeam(u); });
  const r = await call(2, 'trials/start', { step: 1 });
  assert.ok(r.ok, r.error);
  const st = r.data.state;
  assert.equal(r.data.trial.queen, Q.id);
  assert.equal(r.data.opp.kind, 'queen');
  assert.equal(r.data.opp.name, Q.name);
  assert.equal(st.sides.B.units.length, 1, 'без свиты');
  const q = st.sides.B.units[0];
  assert.equal(q.id, Q.id);
  assert.equal(q.name, Q.name);
  assert.equal(q.verse, Q.verse);
  assert.equal(q.queen, true);
  assert.equal(q.alt, 0, 'второго арта у боссов нет');
  assert.deepEqual(st.sides.B.field, [null, 0, null]);
  assert.deepEqual(st.sides.B.reserve, []);
  assert.equal(r.data.opp.power, TRIALS.steps[0].power);
  assert.equal(st.trial.hpMult, TRIALS.steps[0].hp * (Q.hp ?? 1) * (Q.steps?.[0] ?? 1), 'Харизма босса — множитель ступени, его свой и его поправка на этой ступени');
  assert.equal(st.trial.move.kind, Q.move.kind);
  assert.equal(st.trial.verse, Q.verse);
  assert.equal(st.trial.verseBonus, TRIALS.verseBonus);
  const b = loadBattle(db, 2);
  assert.ok(b.meta.trial);
  assert.equal((await call(2, 'trials/start', { step: 1 })).ok, false, 'второй бой, пока идёт первый, нельзя');
  // ростер: боссы отдельно от карт — с артом, без второго
  const roster = (await call(2, 'roster')).data;
  // и боссы рейда новогоднего ивента (14.12.2026, NEWYEAR.raid.bosses): тоже карты только для боя
  assert.equal(roster.bosses.length, BOSSES.length + NEWYEAR.raid.bosses.length);
  assert.ok(!roster.cards.some((c) => BOSS[c.id]));
  const rb = roster.bosses.find((x) => x.id === Q.id);
  assert.match(rb.art.img, new RegExp(`^/visuals/bosses/${Q.id}\\.webp\\?v=\\d+$`));
  assert.match(rb.art.sm, new RegExp(`^/visuals/bosses/sm/${Q.id}\\.webp\\?v=\\d+$`));
  assert.equal(rb.art2, null);
});

test('победа: эссенция, искры, осколок его верса, первая победа открывает ступень; энергия — только за победы', async () => {
  const { call, edit, db } = setup();
  await call(3, 'me');
  edit(3, (u) => { ready(u); strongTeam(u); u.essence = 0; });
  const before = loadUser(db, 3);
  const trophies = before.trophies, iskry = before.iskry;
  // поражение — энергия цела
  let st = await call(3, 'trials/start', { step: 1 });
  let r = await finishWith(db, call, 3, st.data.id, false);
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result.win, false);
  assert.equal(r.data.result.energy, TRIALS.energy);
  assert.equal(r.me.trials.left, TRIALS.energy);
  // победа
  st = await call(3, 'trials/start', { step: 1 });
  r = await finishWith(db, call, 3, st.data.id, true);
  const res = r.data.result;
  assert.equal(res.win, true);
  assert.equal(res.reason, 'queen');
  assert.equal(res.essence, TRIALS.steps[0].essence + TRIALS.steps[0].first, 'первая победа: бонус сверху');
  assert.equal(res.first, TRIALS.steps[0].first);
  assert.equal(res.opened, 2);
  assert.equal(res.energy, TRIALS.energy - 1);
  assert.ok(res.shard && CARD[res.shard.id].verse === Q.verse && CARD[res.shard.id].rarity === TRIALS.steps[0].shard);
  const u = loadUser(db, 3);
  assert.equal(u.essence, TRIALS.steps[0].essence + TRIALS.steps[0].first);
  assert.equal(u.iskry, iskry + TRIALS.steps[0].iskry + 0, 'искры за победу');
  assert.equal(u.trophies, trophies, 'трофеи не меняются');
  assert.equal(u.daily.winsRewarded, 0, 'наградные победы арены не тратятся');
  assert.equal((await call(3, 'trials')).data.steps[1].open, true);
  // вторая победа на I — без бонуса первой
  st = await call(3, 'trials/start', { step: 1 });
  r = await finishWith(db, call, 3, st.data.id, true);
  assert.equal(r.data.result.essence, TRIALS.steps[0].essence);
  assert.equal(r.data.result.first, undefined);
  assert.equal(loadUser(db, 3).trials.bestWins, 2);
  // третья — и энергия кончилась
  st = await call(3, 'trials/start', { step: 2 });
  r = await finishWith(db, call, 3, st.data.id, true);
  assert.equal(r.data.result.energy, 0);
  assert.equal(loadUser(db, 3).trials.bestWins, 1, 'первая победа на новой ступени начинает её счётчик');
  const no = await call(3, 'trials/start', { step: 1 });
  assert.equal(no.ok, false);
  assert.match(no.error, /Энергия/);
  // новый день — энергия снова полная
  edit(3, (x) => { x.trials.day = '2000-01-01'; });
  assert.equal((await call(3, 'me')).me.trials.left, TRIALS.energy);
});

test('V ступень: титул за первую победу и осколок Mythic его верса раз в неделю', async () => {
  const { call, edit, db } = setup();
  await call(4, 'me');
  edit(4, (u) => { ready(u); strongTeam(u); u.trials = { day: '2000-01-01', wins: 0, open: 5, first: [1, 2, 3, 4], week: 'w0', queens: [], teams: {} }; });
  let st = await call(4, 'trials/start', { step: 5 });
  assert.ok(st.ok, st.error);
  let r = await finishWith(db, call, 4, st.data.id, true);
  const res = r.data.result;
  assert.equal(res.title, TITLES.queen);
  const c = CARD[res.queenShard.id];
  assert.equal(c.rarity, 'mythic');
  assert.equal(c.verse, Q.verse, 'Mythic его верса');
  const u = loadUser(db, 4);
  assert.ok(u.profile.titles.includes('queen'));
  assert.ok(u.cards[c.id].s >= 1 || u.cards[c.id].u);
  assert.deepEqual(u.trials.queens, [Q.id]);
  st = await call(4, 'trials/start', { step: 5 });
  r = await finishWith(db, call, 4, st.data.id, true);
  assert.equal(r.data.result.queenShard, undefined, 'второй раз за неделю — нет');
  assert.equal(r.data.result.title, undefined);
  // с 11.11.2026 — один на неделю за все боссы: осколок, взятый у другого босса, тоже считается
  const other = BOSSES[(today + 1) % BOSSES.length].id;
  edit(4, (x) => { x.trials.day = '2000-01-01'; x.trials.queens = [other]; });
  assert.equal((await call(4, 'trials')).data.queen.shardDone, true, 'экран: осколок этой недели уже взят');
  st = await call(4, 'trials/start', { step: 5 });
  r = await finishWith(db, call, 4, st.data.id, true);
  assert.equal(r.data.result.queenShard, undefined, 'у другого босса на этой неделе уже взят');
  // новая неделя — снова
  edit(4, (x) => { x.trials.day = '2000-01-01'; x.trials.week = 'w0'; });
  assert.equal((await call(4, 'trials')).data.queen.shardDone, false);
  st = await call(4, 'trials/start', { step: 5 });
  r = await finishWith(db, call, 4, st.data.id, true);
  assert.equal(CARD[r.data.result.queenShard.id].rarity, 'mythic', 'новая неделя — осколок снова');
});

test('поражений в день — не больше TRIALS.losses; энергия при этом цела, на следующий день всё снова', async () => {
  const { call, edit, db } = setup();
  await call(14, 'me');
  edit(14, (u) => { ready(u); strongTeam(u); });
  assert.equal((await call(14, 'me')).me.trials.lossesLeft, TRIALS.losses);
  let r;
  for (let k = 0; k < TRIALS.losses; k++) {
    const st = await call(14, 'trials/start', { step: 1 });
    assert.ok(st.ok, st.error);
    r = await finishWith(db, call, 14, st.data.id, false);
    assert.equal(r.data.result.win, false);
    assert.equal(r.data.result.lossesLeft, TRIALS.losses - k - 1);
  }
  assert.equal(r.data.result.energy, TRIALS.energy, 'поражения энергию не тратят');
  const v = (await call(14, 'trials')).data;
  assert.deepEqual(v.losses, { left: 0, max: TRIALS.losses });
  const no = await call(14, 'trials/start', { step: 1 });
  assert.equal(no.ok, false);
  assert.match(no.error, /Попытки/);
  assert.equal((await call(14, 'me')).me.trials.lossesLeft, 0, 'плашка на арене знает, что на сегодня всё');
  edit(14, (x) => { x.trials.day = '2000-01-01'; });
  assert.equal((await call(14, 'me')).me.trials.lossesLeft, TRIALS.losses, 'новый день — попытки снова');
  assert.ok((await call(14, 'trials/start', { step: 1 })).ok);
});

test('правило дня ограничивает команду; команда из слота, слот запоминается под правило', async () => {
  const { call, edit } = setup();
  await call(5, 'me');
  edit(5, ready);
  // основная команда с неподходящей тянкой
  if (restricted) {
    const bad = POOL_ALL.find((c) => (Q.rule.kind === 'only' ? c.style !== Q.rule.style : c.rarity === 'mythic'));
    edit(5, (u) => { u.cards[bad.id] = { s: 0, u: 1, st: 1, lv: 1 }; u.team.ids[0] = bad.id; u.team.captain = bad.id; });
    const r = await call(5, 'trials/start', { step: 1 });
    assert.equal(r.ok, false);
    assert.match(r.error, /Правило/);
  }
  // команда под правило — в слот 3, основная не меняется
  let ids, main;
  edit(5, (u) => { main = [...u.team.ids]; ids = strongTeam(u); u.team.ids = [...main]; u.team.captain = main[0]; });
  assert.ok((await call(5, 'team/slot', { slot: 2, ids, captain: ids[1] })).ok);
  assert.equal((await call(5, 'trials/start', { step: 1, slot: 4 })).ok, false, 'пустой слот');
  const r2 = await call(5, 'trials/start', { step: 1, slot: 2 });
  assert.ok(r2.ok, r2.error);
  assert.deepEqual(r2.data.state.sides.A.units.map((x) => x.id), ids);
  assert.equal(r2.data.state.sides.A.units[1].captain, true);
  assert.deepEqual(r2.me.team.ids, main, 'основная команда не тронута');
  assert.equal((await call(5, 'trials')).data.slot, 2, 'слот запомнился под правило');
});

test('босс: приёмы по расписанию, Смущение срывает приём, жюри нет — не успела, проиграла', () => {
  const mine = POOL_ALL.filter((c) => c.rarity === 'epic').slice(0, 5).map((c) => ({ id: c.id, level: 35, stars: 4 }));
  for (const q of BOSSES) {
    const st = createBattle({ a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: 'Q', team: queenTeam(q.id, 3), captain: q.id },
      seed: 7, theme: null, first: 'A', trial: { ...trialSetup(q, 3), hp: 40 } });
    const moves = [];
    let qTurns = 0;
    // приём по расписанию — сам приём или «сорван» Смущением; Смущение в ход без приёма (минус действие) не в счёт
    const take = () => { for (const e of st.events.splice(0)) { if (e.t === 'queen' && (!e.skipped || e.due)) moves.push(e); if (e.t === 'turn' && e.s === 'B') qTurns += 1; } };
    take();
    for (let k = 0; k < 40 && st.status === 'active'; k++) { aiTurn(st, st.active); take(); }
    // босс с Харизмой ×40 не падает: бой кончается по времени или нокаутом игрока — и это поражение
    assert.equal(st.status, 'done', q.id);
    assert.equal(st.winner, 'B', `${q.id}: ${st.reason}`);
    assert.ok(['time', 'ko'].includes(st.reason));
    // приём (или пропуск со Смущением) — на каждом move.every-м ходу босса; регенерации у целого и «Цукуёми»,
    // когда все уже в Смущении, нечего делать — их приём может не случиться
    const due = Math.floor(qTurns / q.move.every), slack = ['regen', 'tsukuyomi', 'adapt'].includes(q.move.kind) ? 2 : 0;
    assert.ok(moves.length <= due && moves.length >= due - slack, `${q.id}: приёмов ${moves.length} за ${qTurns} ходов`);
    assert.ok(moves.every((e) => e.kind === q.move.kind));
  }
  // Смущённый босс пропускает приём
  const q = BOSSES.find((x) => x.move.kind === 'cage');
  const st = createBattle({ a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: 'Q', team: queenTeam(q.id, 1), captain: q.id },
    seed: 3, theme: null, first: 'A', trial: { ...trialSetup(q, 1), hp: 3, move: { ...q.move, every: 1 } } });
  st.sides.B.units[0].emb = true;
  st.events.length = 0;
  endTurn(st); // ход босса — приём, но он в Смущении
  const ev = st.events.find((e) => e.t === 'queen');
  assert.ok(ev && ev.skipped);
  // и с подиума его не заменить
  const r = applyAction(st, 'B', { type: 'swap', u: 0, reserve: 3 });
  assert.equal(r.ok, false);
});

// ---- приёмы боссов-злодеев по отдельности: бой, где приём — в первый же ход босса
const EPIC = POOL_ALL.filter((c) => c.rarity === 'epic' && c.verse !== 'onepiece').slice(0, 5).map((c) => ({ id: c.id, level: 35, stars: 4 }));
function bossFight(kind, { team = EPIC, hp = 20, move = {} } = {}) {
  const q = BOSSES.find((x) => x.move.kind === kind);
  const st = createBattle({ a: { name: 'A', team, captain: team[0].id }, b: { name: 'Q', team: queenTeam(q.id, 3), captain: q.id },
    seed: 11, theme: null, first: 'A', trial: { ...trialSetup(q, 3), hp, move: { ...q.move, every: 1, ...move } } });
  st.events.length = 0;
  return { st, q, boss: st.sides.B.units[0], A: st.sides.A };
}
const field = (A) => A.field.filter((i) => i !== null).map((i) => A.units[i]);
const bossTurn = (st) => { st.events.length = 0; endTurn(st); return st.events; }; // ход игрока закончен — начало хода босса

test('бонус верса: тянки его верса бьют на +25%, к стилю, к которому привык Гароу, — слабее', () => {
  const { st, boss, A } = bossFight('cage');
  const doffyVerse = { ...A.units[0], verse: 'onepiece' };
  assert.equal(bossMult(st, doffyVerse, boss), 1 + TRIALS.verseBonus);
  assert.equal(bossMult(st, A.units[0], boss), 1);
  assert.equal(bossMult(st, doffyVerse, A.units[1]), 1, 'бонус — только по боссу');
  const g = bossFight('adapt');
  g.boss.resist = g.A.units[0].style;
  const cut = BOSSES.find((x) => x.id === 'garou').move.cut;
  assert.equal(bossMult(g.st, g.A.units[0], g.boss), 1 - cut);
  // в настоящем ударе: тянка его верса снимает больше той же тянки из другого верса (одно зерно)
  const dmgOf = (verse) => {
    const f = bossFight('cage', { hp: 50 });
    f.A.units[0].verse = verse;
    f.st.energy.A = 3;
    applyAction(f.st, 'A', { type: 'attack', u: 0, target: 0 });
    return f.st.events.find((e) => e.t === 'attack').dmg;
  };
  const plain = dmgOf('naruto'), bonus = dmgOf('onepiece');
  assert.ok(Math.abs(bonus - plain * (1 + TRIALS.verseBonus)) <= 2, `${plain} → ${bonus}`);
});

test('Дофламинго, «Птичья клетка»: весь подиум, каждый следующий раз сильнее', () => {
  const { st } = bossFight('cage', { hp: 50 });
  const ev1 = bossTurn(st);
  const q1 = ev1.find((e) => e.t === 'queen');
  assert.equal(q1.lvl, 1);
  assert.equal(ev1.filter((e) => e.t === 'qhit').length, q1.targets.length);
  assert.equal(q1.targets.length, 3);
  st.active = 'A'; // ход босса пропускаем — сразу следующий
  const ev2 = bossTurn(st);
  assert.equal(ev2.find((e) => e.t === 'queen').lvl, 2);
  assert.equal(st.trial.uses, 2);
});

test('Итачи, «Цукуёми»: Смущение тянке с самым большим Шармом на подиуме', () => {
  const { st, A } = bossFight('tsukuyomi');
  const top = field(A).reduce((x, y) => (y.charm > x.charm ? y : x));
  const ev = bossTurn(st).find((e) => e.t === 'queen');
  assert.equal(ev.ti, top.i);
  assert.equal(top.emb, true);
});

test('Айзен, «Кёка Суйгецу»: следующий удар по нему — в морок, без урона; потом урон снова идёт', () => {
  const { st, boss } = bossFight('mirage', { hp: 50 });
  bossTurn(st);
  assert.equal(boss.mirage, true);
  st.active = 'A';
  for (const u of st.sides.A.units) u.acted = false;
  st.energy.A = 3;
  const hp0 = boss.hp;
  st.events.length = 0;
  assert.ok(applyAction(st, 'A', { type: 'attack', u: 0, target: 0 }).ok);
  const m = st.events.find((e) => e.t === 'mirage');
  assert.ok(m && m.via === 'attack' && m.ti === 0);
  assert.equal(st.events.some((e) => e.t === 'attack'), false);
  assert.equal(boss.hp, hp0, 'урона нет');
  assert.equal(boss.mirage, false);
  assert.ok(applyAction(st, 'A', { type: 'attack', u: 1, target: 0 }).ok);
  assert.ok(boss.hp < hp0, 'второй удар проходит');
});

test('Сукуна, «Гробница зла»: каждой на подиуме — доля её Харизмы, щит держит', () => {
  const { st, A, q } = bossFight('shrine');
  const [a, b, c] = field(A);
  b.shield = 10000;
  const before = [a.hp, b.hp, c.hp];
  bossTurn(st);
  assert.equal(before[0] - a.hp, Math.round(a.maxHp * q.move.pct));
  assert.equal(b.hp, before[1], 'щит принял всё');
  assert.equal(before[2] - c.hp, Math.round(c.maxHp * q.move.pct));
  assert.equal(A.units.filter((u) => A.reserve.includes(u.i)).every((u) => u.hp === u.maxHp), true, 'запас не трогает');
});

test('Музан, «Регенерация»: лечит себя, раненый сильнее половины — вдвое больше, целый — приёма нет', () => {
  const { st, boss, q } = bossFight('regen');
  assert.equal(bossTurn(st).some((e) => e.t === 'queen'), false, 'цел — нечего лечить');
  st.active = 'A';
  boss.hp = Math.round(boss.maxHp * 0.8);
  let ev = bossTurn(st).find((e) => e.t === 'queen');
  assert.equal(ev.amt, Math.round(boss.maxHp * q.move.pct));
  st.active = 'A';
  boss.hp = Math.round(boss.maxHp * 0.3);
  ev = bossTurn(st).find((e) => e.t === 'queen');
  assert.equal(ev.amt, Math.round(boss.maxHp * q.move.low));
  assert.equal(ev.low, true);
});

test('Эрен, «Гул земли»: бьёт и подиум, и запас; запас — не до конца', () => {
  const { st, A } = bossFight('rumbling', { move: { pct: 50, reserve: 1 } }); // очень сильно — чтобы проверить «не до конца»
  const bench = A.reserve.map((i) => A.units[i]);
  const ev = bossTurn(st);
  const q = ev.find((e) => e.t === 'queen');
  assert.deepEqual(q.bench, bench.map((u) => u.i));
  for (const u of bench) {
    assert.ok(ev.some((e) => e.t === 'qhit' && e.ti === u.i), 'удар по запасу');
    assert.equal(u.hp, 1, 'в запасе — не до конца');
    assert.equal(u.alive, true);
  }
});

test('Аки, «Пистолет»: пять выстрелов по подиуму, провокация собирает их на себя', () => {
  const { st, A, q } = bossFight('gun', { hp: 50 });
  let ev = bossTurn(st);
  assert.equal(ev.find((e) => e.t === 'queen').shots.length, q.move.shots);
  assert.equal(ev.filter((e) => e.t === 'qhit').length, q.move.shots);
  // провокация
  const g = bossFight('gun', { hp: 50 });
  const icon = field(g.A)[1];
  icon.taunt = true; icon.tauntKeep = true; icon.shield = 100000;
  ev = bossTurn(g.st);
  const shots = ev.find((e) => e.t === 'queen').shots;
  assert.ok(shots.every((i) => i === icon.i), 'все пули — в провокацию');
});

test('Гароу, «Адаптация»: привыкает к стилю, которым его били с прошлого раза', () => {
  const { st, A, boss } = bossFight('adapt', { hp: 50 });
  const styleOf = A.units[0].style;
  st.energy.A = 3;
  applyAction(st, 'A', { type: 'attack', u: 0, target: 0 });
  assert.ok(st.trial.byStyle[styleOf] > 0);
  const ev = bossTurn(st).find((e) => e.t === 'queen');
  assert.equal(ev.style, styleOf);
  assert.equal(boss.resist, styleOf);
  assert.deepEqual(st.trial.byStyle, {}, 'счёт — заново до следующего раза');
});

test('Зереф, «Чёрная магия»: добивает раненую меньше четверти Харизмы (щит не держит), иначе бьёт самую слабую', () => {
  const { st, A } = bossFight('death', { hp: 50 });
  const [a, b] = field(A);
  b.hp = Math.floor(b.maxHp * 0.2);
  b.shield = 100000;
  a.hp = Math.floor(a.maxHp * 0.5);
  const ev = bossTurn(st);
  const q = ev.find((e) => e.t === 'queen');
  assert.equal(q.ti, b.i);
  assert.equal(q.exec, true);
  assert.equal(b.alive, false, 'добита');
  assert.ok(ev.some((e) => e.t === 'qhit' && e.exec && e.ti === b.i));
  // никого ниже четверти — удар по самой слабой
  const f = bossFight('death', { hp: 50 });
  const [x] = field(f.A);
  x.hp = Math.floor(x.maxHp * 0.6);
  const ev2 = bossTurn(f.st);
  const q2 = ev2.find((e) => e.t === 'queen');
  assert.equal(q2.ti, x.i);
  assert.equal(q2.exec, false);
  assert.ok(ev2.some((e) => e.t === 'qhit' && !e.exec && e.ti === x.i));
});

test('Тарталья, «Отлив»: метит ту, что сильнее всех его била; его удары по ней задевают остальных на подиуме', () => {
  const { st, A, boss, q } = bossFight('riptide', { hp: 50 });
  const [a, b, c] = field(A);
  st.energy.A = 3;
  assert.equal(applyAction(st, 'A', { type: 'attack', u: b.i, target: 0 }).ok, true); // била только вторая
  assert.ok(st.trial.byUnit[b.i] > 0);
  const m = bossTurn(st).find((e) => e.t === 'queen');
  assert.equal(m.ti, b.i, 'метка — на той, что била');
  assert.equal(b.riptide, 1);
  assert.ok(!a.riptide && !c.riptide, 'метка одна');
  assert.deepEqual(st.trial.byUnit, {}, 'счёт — заново до следующей метки');
  // удар по помеченной — волна по остальным на подиуме, на splash силы удара
  st.events.length = 0;
  const hpA = a.hp, hpC = c.hp;
  assert.equal(applyAction(st, 'B', { type: 'attack', u: boss.i, target: b.i }).ok, true);
  const hit = st.events.find((e) => e.t === 'attack' && e.ti === b.i);
  const waves = st.events.filter((e) => e.t === 'qhit' && e.rip === b.i);
  assert.deepEqual(waves.map((e) => e.ti).sort(), [a.i, c.i].sort(), 'волна — по остальным на подиуме');
  for (const w of waves) assert.equal(w.dmg, Math.max(1, Math.round(hit.dmg * q.move.splash)));
  assert.ok(a.hp < hpA && c.hp < hpC);
  // удар по непомеченной — без волны
  st.events.length = 0;
  applyAction(st, 'B', { type: 'attack', u: boss.i, target: a.i });
  assert.ok(!st.events.some((e) => e.t === 'qhit'), 'волна — только от помеченной');
  // уход в запас снимает метку
  endTurn(st);
  st.energy.A = 3;
  assert.equal(applyAction(st, 'A', { type: 'swap', u: b.i, reserve: A.reserve[0] }).ok, true);
  assert.ok(!('riptide' in b), 'в запасе метки нет');
  // никто его не бил — метка на самой сильной (Шарм) на подиуме
  const f = bossFight('riptide', { hp: 50 });
  const top = field(f.A).reduce((x, y) => (y.charm > x.charm ? y : x));
  assert.equal(bossTurn(f.st).find((e) => e.t === 'queen').ti, top.i);
});

test('правила боя: навыки игрока дороже, +1 Вдохновение, лечение Муз ×2', () => {
  const mine = POOL_ALL.filter((c) => c.rarity === 'rare').slice(0, 5).map((c) => ({ id: c.id, level: 20, stars: 2 }));
  const mk = (rule) => createBattle({ a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: 'Q', team: queenTeam('aizen', 2), captain: 'aizen' },
    seed: 1, theme: null, first: 'A', trial: { queen: 0, hp: 3, move: { kind: 'heal', every: 9, pct: 0.1, name: 'x' }, rule } });
  const a = mk({ kind: 'skillCost' });
  assert.equal(skillCost(a, 'A', 'star'), SKILLS.star.cost + 1);
  assert.equal(skillCost(a, 'B', 'star'), SKILLS.star.cost);
  const plain = mk({ kind: 'crit', bonus: 0 });
  const plus = mk({ kind: 'energy' });
  assert.equal(plus.energy.A, plain.energy.A + 1, '+1 Вдохновение в первый ход');
  // лечение Муз ×2
  const muse = POOL_ALL.find((c) => c.role === 'muse' && c.rarity === 'rare');
  const team = [{ id: muse.id, level: 20, stars: 2 }, ...mine.filter((x) => x.id !== muse.id).slice(0, 4)];
  const heal = (rule) => {
    const st = createBattle({ a: { name: 'A', team, captain: team[0].id }, b: { name: 'Q', team: queenTeam('aizen', 2), captain: 'aizen' },
      seed: 1, theme: null, first: 'A', trial: { queen: 0, hp: 3, move: { kind: 'heal', every: 9, pct: 0.1, name: 'x' }, rule } });
    st.energy.A = 5;
    const t = st.sides.A.units[1];
    t.hp = 1;
    applyAction(st, 'A', { type: 'skill', u: 0, target: 1 });
    return { got: t.hp - 1, room: t.maxHp - 1 };
  };
  const h1 = heal({ kind: 'crit', bonus: 0 }), h2 = heal({ kind: 'heal2' });
  assert.ok(h1.got > 0);
  // вдвое больше, но не выше полной Харизмы (лечение ×2 упирается в потолок)
  assert.ok(Math.abs(h2.got - Math.min(2 * h1.got, h2.room)) <= 1, `лечение ${h1.got} → ${h2.got}`); // округление
});

test('босс действует, пока хватает его Вдохновения; щит его навыка — от обычной Харизмы', () => {
  const mine = POOL_ALL.filter((c) => c.rarity === 'epic').slice(0, 5).map((c) => ({ id: c.id, level: 35, stars: 4 }));
  const q = BOSSES.find((x) => x.role === 'star');
  const st = createBattle({ a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: 'Q', team: queenTeam(q.id, 3), captain: q.id },
    seed: 5, theme: null, first: 'B', trial: { queen: 0, hp: 50, move: { kind: 'heal', every: 9, pct: 0, name: 'x' }, rule: { kind: 'crit', bonus: 0 } } });
  // полный запас: с 30.11.2026 навык Звезды стоит 2, и на стартовые 2 Вдохновения босс тратил всё одним навыком
  st.energy.B = BATTLE.maxEnergy;
  const energy = st.energy.B;
  st.events.length = 0;
  aiTurn(st, 'B');
  const acts = st.events.filter((e) => e.s === 'B' && (e.t === 'attack' || e.t === 'skill')).length;
  assert.ok(energy >= 1 && acts >= 1, `Вдохновения ${energy}, действий ${acts}`);
  assert.ok(acts >= Math.min(energy, 2), 'одна карта, но действует не один раз');
  // Икона-босс: щит его навыка — от обычной Харизмы, а не умноженной
  const icon = BOSSES.find((x) => x.role === 'icon');
  const st2 = createBattle({ a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: 'Q', team: queenTeam(icon.id, 3), captain: icon.id },
    seed: 5, theme: null, first: 'B', trial: { queen: 0, hp: 10, move: { kind: 'heal', every: 9, pct: 0, name: 'x' }, rule: { kind: 'crit', bonus: 0 } } });
  const qu = st2.sides.B.units[0];
  st2.energy.B = 5;
  applyAction(st2, 'B', { type: 'skill', u: 0 });
  assert.equal(qu.shield, Math.round(qu.baseHp * SKILLS.icon.shield));
  assert.ok(qu.shield < qu.maxHp * 0.1);
});
