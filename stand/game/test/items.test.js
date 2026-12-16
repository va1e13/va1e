// Вещи для карт (гильдии, часть «в», 15.11.2026, docs/gildii.md §7; game/items.js): слоты по редкости, надеть / снять /
// сшить, прибавки в бою и в рейтинге подбора, сброс игрока и перенос карт убранного верса вместе с вещами.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { ITEMS, GUILD, BATTLE, BOSSES, TRADE, ISLANDS, TRIALS, bossIndex } from '../server/config.js';
import { CARD, POOL_ALL, ITEM_KINDS, stats, itemSlots, wornItems, itemWeight } from '../server/cards.js';
import { unlockCard, teamUnits, matchRating, teamPower, recalcPower } from '../server/game/user.js';
import { addItem, itemsView } from '../server/game/items.js';
import { createBattle, critChance } from '../server/game/battle.js';
import { resetPlayer } from '../server/game/reset.js';
import { retireVerses } from '../server/migrate.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

const OWNER = 9001;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;

function setup(env = {}, opts = {}) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER), ...env }, ...opts });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => tx(db, () => { const u = loadUser(db, id); fn(u); saveUser(db, u); });
  return { db, api, call, edit };
}
// Команда нужных редкостей из разных версов (союза верса нет); капитан — последняя: Common, без ауры
function squad(u, rar = ['mythic', 'legendary', 'epic', 'rare', 'common'], lv = 1, st = 1) {
  const verses = new Set(), ids = [];
  for (const r of rar) {
    const c = POOL_ALL.find((x) => x.rarity === r && !verses.has(x.verse));
    verses.add(c.verse);
    ids.push(c.id);
    Object.assign(unlockCard(u, c.id), { lv, st });
  }
  u.team = { ids, captain: ids[ids.length - 1] };
  recalcPower(u);
  return ids;
}
const PCT = ITEMS.pct, TOP = PCT.length; // лучшее качество
const pctOf = (it) => Object.fromEntries(Object.entries(it || {}).map(([k, q]) => [ITEMS.kinds[k].stat, PCT[q - 1]]));

test('слоты: Epic — 1, Legendary — 2, Mythic — 4, у Common и Rare слотов нет; виды на карте не повторяются', async () => {
  const { call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ids = squad(u); for (const k of ITEM_KINDS) addItem(u, k, TOP, 5); addItem(u, 'ear', 1, 2); });
  const [M, L, E, R, C] = ids;
  assert.deepEqual(ids.map((id) => itemSlots(CARD[id])), [4, 2, 1, 0, 0]);
  const wear = (card, kind, q = TOP, off) => call(1, 'item/wear', { card, kind, q, ...(off ? { off } : {}) });

  for (const id of [R, C]) assert.match((await wear(id, 'ear')).error, /только Epic, Legendary и Mythic/, CARD[id].rarity);
  // Epic — одна вещь; вторая — только заменой
  let r = await wear(E, 'ear');
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.me.cards[E].it, { ear: TOP });
  assert.match((await wear(E, 'neck')).error, /Свободных слотов нет/);
  assert.match((await wear(E, 'neck', TOP, 'cape')).error, /на карте нет/, 'заменить можно только то, что надето');
  r = await wear(E, 'neck', TOP, 'ear');
  assert.deepEqual(r.me.cards[E].it, { neck: TOP }, 'серьги сняты, ожерелье надето — одним запросом');
  // Legendary — две
  await wear(L, 'ear');
  r = await wear(L, 'cape');
  assert.deepEqual(r.me.cards[L].it, { ear: TOP, cape: TOP });
  assert.match((await wear(L, 'shoes')).error, /Свободных слотов нет/);
  // вещь того же вида другого качества встаёт на место прежней: слот не нужен, второй такой же на карте не будет
  r = await wear(L, 'ear', 1);
  assert.deepEqual(r.me.cards[L].it, { ear: 1, cape: TOP });
  assert.match((await wear(L, 'ear', 1)).error, /уже надета/);
  // Mythic — четыре, по одной каждого вида
  for (const k of ITEM_KINDS) { r = await wear(M, k); assert.ok(r.ok, `${k}: ${r.error}`); }
  assert.deepEqual(r.me.cards[M].it, Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP])));
  // счётчики: всего и свободных (серьги: +4% на Legendary, +10% на Mythic)
  assert.deepEqual(r.me.items.have.ear, [2, 0, 5]);
  assert.deepEqual(r.me.items.free.ear, [1, 0, 4]);
  assert.deepEqual(r.me.items.free.neck, [0, 0, 3], 'ожерелья: на Epic и на Mythic');
  assert.equal(r.me.items.n, 22);
  // вещи кончились — не надеть; закрытая карта — тоже
  edit(1, (u) => { addItem(u, 'shoes', TOP, -4); });
  assert.match((await wear(L, 'shoes', TOP, 'cape')).error, /Свободной такой вещи нет/);
  const closed = POOL_ALL.find((c) => c.rarity === 'mythic' && c.id !== M).id;
  assert.match((await wear(closed, 'ear')).error, /ещё не открыта/);
  // снять
  r = await call(1, 'item/off', { card: M, kind: 'shoes' });
  assert.deepEqual(Object.keys(r.me.cards[M].it), ['ear', 'cape', 'neck']);
  assert.deepEqual(r.me.items.free.shoes, [0, 0, 1]);
  assert.match((await call(1, 'item/off', { card: M, kind: 'shoes' })).error, /на карте нет/);
  r = await call(1, 'item/off', { card: E, kind: 'neck' });
  assert.equal(r.me.cards[E].it, undefined, 'без вещей поля нет');
  assert.equal(r.me.cards[E].plus, undefined);
});

test('вещи: чужое в запросе — отказ, а не поломка (id — только строки, качество — только целое из списка)', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ids = squad(u); for (const k of ITEM_KINDS) addItem(u, k, 2, 3); });
  const M = ids[0];
  await call(1, 'item/wear', { card: M, kind: 'cape', q: 2 });
  const before = JSON.stringify([loadUser(db, 1).cards, loadUser(db, 1).items]);
  const bad = [
    {}, { card: M }, { card: M, kind: 'ear' }, { card: [M], kind: 'ear', q: 2 }, { card: { id: M }, kind: 'ear', q: 2 }, { card: '__proto__', kind: 'ear', q: 2 },
    { card: M, kind: ['ear'], q: 2 }, { card: M, kind: '__proto__', q: 2 }, { card: M, kind: 'constructor', q: 2 }, { card: M, kind: 'toString', q: 2 }, { card: M, kind: 'hat', q: 2 },
    { card: M, kind: 'ear', q: '2' }, { card: M, kind: 'ear', q: 2.5 }, { card: M, kind: 'ear', q: 0 }, { card: M, kind: 'ear', q: -1 }, { card: M, kind: 'ear', q: 4 },
    { card: M, kind: 'ear', q: null }, { card: M, kind: 'ear', q: [2] }, { card: M, kind: 'ear', q: 'NaN' },
    { card: M, kind: 'ear', q: 2, off: '__proto__' }, { card: M, kind: 'ear', q: 2, off: ['cape'] }, { card: M, kind: 'ear', q: 2, off: 'neck' },
  ];
  for (const body of bad) assert.equal((await call(1, 'item/wear', body)).ok, false, `wear ${JSON.stringify(body)}`);
  for (const body of [{}, { card: M }, { card: [M], kind: 'cape' }, { card: M, kind: ['cape'] }, { card: M, kind: '__proto__' }, { card: M, kind: 'ear' }]) {
    assert.equal((await call(1, 'item/off', body)).ok, false, `off ${JSON.stringify(body)}`);
  }
  for (const body of [{}, { kind: 'ear' }, { kind: '__proto__', q: 2 }, { kind: ['ear'], q: 2 }, { kind: 'ear', q: '2' }, { kind: 'ear', q: 1.5 }, { kind: 'ear', q: 9 }, { kind: 'ear', q: 1 }]) {
    assert.equal((await call(1, 'item/sew', body)).ok, false, `sew ${JSON.stringify(body)}`);
  }
  assert.equal(JSON.stringify([loadUser(db, 1).cards, loadUser(db, 1).items]), before, 'ничего не поменялось');
  assert.equal({}.ear, undefined, 'в Object.prototype ничего не записано');
  assert.equal({}.it, undefined);
  // мусор в записи игрока — как пустое: ни ошибки, ни вещей из воздуха
  edit(1, (u) => { u.items = { ear: 'много', cape: [NaN, -5, 1.5], neck: null, hat: [9, 9, 9] }; u.cards[M].it = { ear: 2, cape: 7, hat: 1, neck: '2' }; });
  const me = (await call(1, 'me')).me;
  assert.deepEqual(me.items.have, { ear: [0, 0, 0], cape: [0, 0, 0], neck: [0, 0, 0], shoes: [0, 0, 0] });
  assert.deepEqual(me.cards[M].it, { ear: 2 }, 'в записи карты читается только известный вид с целым качеством');
  assert.equal(me.items.free.ear[1], 0, 'свободных не бывает меньше нуля');
});

test('вещи в бою: арена и Испытания считают прибавки вещей — вместе с остальными множителями', async () => {
  const { call, edit } = setup();
  // день, когда правило босса не ограничивает состав (в команде есть Mythic и разные стили)
  for (shift = 0; ['only', 'noMythic'].includes(BOSSES[bossIndex(Date.now())].rule.kind); shift += 86400e3);
  await call(1, 'me');
  await call(1, 'tutorial/skip');
  let ids;
  const WEAR = [{ ear: 3, cape: 2, neck: 3, shoes: 1 }, { ear: 2, neck: 1 }, { cape: 3 }];
  edit(1, (u) => {
    ids = squad(u, undefined, 30, 3);
    u.stats.island = TRIALS.island;
    for (const k of ITEM_KINDS) for (let q = 1; q <= TOP; q++) addItem(u, k, q, 2);
    WEAR.forEach((it, i) => { u.cards[ids[i]].it = it; });
    recalcPower(u);
  });
  // прибавка вещи складывается с остальными множителями характеристики (здесь — только тема дня у Шарма)
  const check = (units, theme, what) => units.slice(0, 5).forEach((x, i) => {
    const c = CARD[ids[i]], s = stats(c, 30, 3), it = WEAR[i] || null, p = pctOf(it);
    assert.deepEqual(x.it || null, it, `${what}: вещи карты ${i}`);
    assert.equal(x.maxHp, Math.round(s.charisma * (1 + (p.charisma || 0))), `${what}: Харизма карты ${i}`);
    assert.equal(x.sty, Math.round(s.style * (1 + (p.style || 0))), `${what}: Стиль карты ${i}`);
    assert.equal(x.grace, s.grace, `${what}: Грацию вещи не меняют (карта ${i})`);
    assert.equal(x.crit || 0, p.crit || 0, `${what}: прибавка туфель к шансу «Ослепительно» (карта ${i})`);
    assert.equal(x.charm, Math.round(s.charm * (1 + (p.charm || 0) + (theme && c.style === theme.style ? BATTLE.themeBonus : 0))), `${what}: Шарм карты ${i}`);
    assert.equal(x.beauty, s.beauty, 'Красоту вещи не меняют');
  });
  let r = await call(1, 'battle/start');
  assert.ok(r.ok, r.error);
  check(r.data.state.sides.A.units, r.data.state.theme, 'арена');
  assert.ok(r.data.state.sides.B.units.every((x) => !x.it), 'у бота вещей нет');
  await call(1, 'battle/act', { battleId: r.data.id, action: { type: 'surrender' } });
  for (let k = 0; k < 6 && (await call(1, 'battle/current')).data; k++) { // сдаться можно не с первого хода — доиграть автоходом
    const b = (await call(1, 'battle/current')).data;
    await call(1, 'battle/act', { battleId: b.id, action: b.state.turn >= BATTLE.surrenderFromTurn ? { type: 'surrender' } : { type: 'auto', plain: true } });
  }
  assert.equal((await call(1, 'battle/current')).data, null, 'бой на арене закончен');
  r = await call(1, 'trials/start', { step: 1 });
  assert.ok(r.ok, r.error);
  check(r.data.state.sides.A.units, null, 'Испытание');
  shift = 0;
});

// «1 на 1» (17.11.2026): каждый — своей командой, но все карты на максимальном уровне дружеского боя и без вещей —
// как в «Выборе карт» и 2 на 2
test('дружеский бой гильдии «1 на 1»: своя команда — на максимальном уровне, без вещей', async () => {
  const { db, call, edit } = setup();
  for (const id of [1, 2]) {
    await call(id, 'me');
    edit(id, (u) => {
      u.level = TRADE.minLevel; u.iskry = 20000; u.trophies = ISLANDS[1].from; u.stats.island = 1;
      const ids = squad(u);
      for (const k of ITEM_KINDS) addItem(u, k, TOP, 2);
      u.cards[ids[0]].it = Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP]));
      u.cards[ids[1]].it = { ear: TOP, neck: TOP };
      recalcPower(u);
    });
  }
  let r = await call(1, 'guild/create', { name: 'Сакура', emblem: 'star:pink' });
  assert.ok(r.ok, r.error);
  assert.ok((await call(2, 'guild/join', { id: r.data.created })).ok);
  shift += 2000;
  r = await call(1, 'guild/duel/post', { mode: 'own' });
  assert.ok(r.ok, r.error);
  r = await call(2, 'guild/duel/join', { id: r.data.duels[0].id });
  assert.ok(r.ok, r.error);
  // второй видит себя стороной A, первого — B: тянки — его, вещей нет, уровень — максимальный
  for (const [side, uid] of [['A', 2], ['B', 1]]) {
    const u = loadUser(db, uid);
    assert.deepEqual(r.data.battle.state.sides[side].units.map((x) => x.id), u.team.ids);
    for (const x of r.data.battle.state.sides[side].units) {
      assert.equal(x.it, undefined, 'вещей в дружеском бою гильдии нет');
      assert.deepEqual([x.level, x.stars], [GUILD.duel.level, GUILD.duel.stars]);
    }
  }
  shift = 0;
});

test('вещи в рейтинге подбора и в силе: вес по видам, столбец mpow, карточка тянки', async () => {
  // у ровной команды рейтинг и сила растут ровно на вес вещи
  const u0 = { cards: {}, team: null };
  const ids = squad(u0, ['legendary', 'legendary', 'legendary', 'legendary', 'legendary'], 40, 4);
  const plain = teamUnits(u0);
  for (const kind of ITEM_KINDS) {
    const worn = plain.map((t) => ({ ...t, it: { [kind]: TOP } }));
    const w = 1 + PCT[TOP - 1] * ITEMS.rating[ITEMS.kinds[kind].stat];
    assert.ok(Math.abs(matchRating(worn, ids[0]) / matchRating(plain, ids[0]) - w) < 0.001, `рейтинг: ${kind}`);
    assert.ok(Math.abs(teamPower(worn) / teamPower(plain) - w) < 0.001, `сила: ${kind}`);
  }
  const full = Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP]));
  const sumW = Object.values(ITEMS.rating).reduce((a, x) => a + x, 0);
  assert.ok(Math.abs(itemWeight(full) - (1 + PCT[TOP - 1] * sumW)) < 1e-9);
  assert.equal(itemWeight(null), 1);
  assert.ok(sumW < 1.05, 'полный набор весит не больше прибавки «ко всему» (аура Mythic +10% — ×1,10)');
  // вещи Шарма и Харизмы весят больше остальных: так вышло в симуляции (npm run sim:items)
  assert.ok(ITEMS.rating.charm > ITEMS.rating.charisma && ITEMS.rating.charisma > Math.max(ITEMS.rating.style, ITEMS.rating.crit));
  assert.deepEqual(Object.keys(ITEMS.rating).sort(), Object.values(ITEMS.kinds).map((k) => k.stat).sort(), 'у каждой характеристики вещей есть вес');

  const { db, call, edit } = setup();
  await call(1, 'me');
  await call(1, 'tutorial/skip');
  let my;
  edit(1, (u) => { my = squad(u, undefined, 30, 3); for (const k of ITEM_KINDS) addItem(u, k, TOP, 2); });
  const row = () => db.prepare('SELECT power, mpow FROM users WHERE id = 1').get();
  const was = row();
  const M = my[0];
  const base = stats(CARD[M], 30, 3);
  let r = await call(1, 'item/wear', { card: M, kind: 'ear', q: TOP });
  r = await call(1, 'item/wear', { card: M, kind: 'neck', q: TOP });
  const now = row();
  assert.ok(now.mpow > was.mpow && now.power > was.power, 'рейтинг подбора и сила выросли');
  assert.equal(r.me.power, now.power);
  assert.equal(now.mpow, matchRating(teamUnits(loadUser(db, 1)), loadUser(db, 1).team.captain));
  // карточка тянки: характеристики уже с вещами, plus — сколько они прибавили
  const cv = r.me.cards[M];
  assert.equal(cv.stats.charm, Math.round(base.charm * (1 + PCT[TOP - 1])));
  assert.equal(cv.stats.charisma, Math.round(base.charisma * (1 + PCT[TOP - 1])));
  assert.equal(cv.stats.style, base.style);
  assert.equal(cv.stats.beauty, base.beauty);
  assert.deepEqual(cv.plus, { charm: cv.stats.charm - base.charm, charisma: cv.stats.charisma - base.charisma });
  // чужой профиль показывает те же вещи
  await call(2, 'me');
  const seen = (await call(2, 'player', { id: 1 })).data.team.find((x) => x.id === M);
  assert.deepEqual(seen.it, { ear: TOP, neck: TOP });
  // бой помнит рейтинг с вещами: по нему подобран соперник и считаются кубки
  const b = await call(1, 'battle/start');
  assert.equal(b.data.opp.myRating, now.mpow);
  // сняла — рейтинг и сила прежние
  await call(1, 'item/off', { card: M, kind: 'ear' });
  await call(1, 'item/off', { card: M, kind: 'neck' });
  assert.deepEqual(row(), was);
});

test('сшить: три одинаковые свободные вещи — одна качеством выше; надетые не в счёт', async () => {
  const { call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ids = squad(u); addItem(u, 'ear', 1, 3); addItem(u, 'ear', 2, 2); addItem(u, 'cape', TOP, 3); });
  const M = ids[0];
  await call(1, 'item/wear', { card: M, kind: 'ear', q: 1 });
  let r = await call(1, 'item/sew', { kind: 'ear', q: 1 });
  assert.match(r.error, /Сшить можно 3 одинаковые свободные вещи/, 'две свободные и одна надетая — мало');
  await call(1, 'item/off', { card: M, kind: 'ear' });
  r = await call(1, 'item/sew', { kind: 'ear', q: 1 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data, { kind: 'ear', q: 2 });
  assert.deepEqual(r.me.items.have.ear, [0, 3, 0]);
  r = await call(1, 'item/sew', { kind: 'ear', q: 2 });
  assert.deepEqual(r.me.items.have.ear, [0, 0, 1]);
  assert.match((await call(1, 'item/sew', { kind: 'cape', q: TOP })).error, /лучшее качество/);
  assert.match((await call(1, 'item/sew', { kind: 'neck', q: 1 })).error, /Сшить можно/);
});

test('админка: выдать вещь, снять можно только свободные; закрытый тест — свой ключ', async () => {
  const { db, call, edit } = setup({}, { betaGate: true });
  await call(OWNER, 'me');
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ids = squad(u); });
  assert.equal((await call(1, 'admin/grant', { to: 1, kind: 'item', item: 'ear', q: 2, n: 1 })).error, 'Только для админов');
  for (const body of [{ item: 'hat', q: 2 }, { item: 'ear', q: 5 }, { item: '__proto__', q: 1 }, { item: 'ear', q: '2' }, {}]) {
    assert.match((await call(OWNER, 'admin/grant', { to: 1, kind: 'item', n: 1, ...body })).error, /Выбери вещь/, JSON.stringify(body));
  }
  let r = await call(OWNER, 'admin/grant', { to: 1, kind: 'item', item: 'ear', q: 2, n: 3 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.text, 'Вещь: Серьги +7% ×3');
  assert.equal(r.data.log[0].text, 'Вещь: Серьги +7% ×3');
  assert.deepEqual(itemsView(loadUser(db, 1)).have.ear, [0, 3, 0]);
  // игроку раздел закрыт: вещи у него лежат, но надеть нельзя, пока он не тестер
  let me = (await call(1, 'me')).me;
  assert.equal(me.features.items, false);
  assert.match((await call(1, 'item/wear', { card: ids[0], kind: 'ear', q: 2 })).error, /Вещи пока открыты не всем/);
  assert.match((await call(1, 'item/sew', { kind: 'ear', q: 2 })).error, /Вещи пока открыты не всем/);
  assert.ok((await call(OWNER, 'admin/beta/add', { id: 1 })).data.text, 'игрок добавлен в тестеры');
  assert.equal((await call(1, 'me')).me.features.items, true);
  r = await call(1, 'item/wear', { card: ids[0], kind: 'ear', q: 2 });
  assert.ok(r.ok, r.error);
  // снять у игрока: надетая не снимается — только две свободные
  r = await call(OWNER, 'admin/grant', { to: 1, kind: 'item', item: 'ear', q: 2, n: -5 });
  assert.equal(r.data.text, 'Снята вещь: Серьги +7% ×2');
  me = (await call(1, 'me')).me;
  assert.deepEqual(me.items.have.ear, [0, 1, 0]);
  assert.deepEqual(me.cards[ids[0]].it, { ear: 2 }, 'надетая осталась на карте');
  assert.match((await call(OWNER, 'admin/grant', { to: 1, kind: 'item', item: 'ear', q: 2, n: -1 })).error, /Свободных таких вещей у игрока нет/);
  // себе — тоже работает (выдача идёт прямо в игрока запроса)
  r = await call(OWNER, 'admin/grant', { to: OWNER, kind: 'item', item: 'shoes', q: 1, n: 1 });
  assert.equal(r.me.items.have.shoes[0], 1);
});

test('запись карты устарела (слотов стало меньше): лишние вещи не работают и снова свободны', async () => {
  const { call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => {
    ids = squad(u);
    for (const k of ITEM_KINDS) addItem(u, k, TOP, 1);
    // как если бы Epic раньше была Mythic: в записи четыре вещи, слот теперь один
    u.cards[ids[2]].it = Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP]));
    u.cards[ids[3]].it = { ear: TOP }; // Rare: слотов нет совсем
    recalcPower(u);
  });
  const [, , E, R] = ids;
  assert.deepEqual(wornItems(CARD[E], { u: 1, it: { ear: 3, cape: 3, neck: 3, shoes: 3 } }), { ear: 3 }, 'остаётся первая по порядку видов');
  let me = (await call(1, 'me')).me;
  assert.deepEqual(me.cards[E].it, { ear: TOP });
  assert.equal(me.cards[R].it, undefined);
  assert.deepEqual(me.items.free, { ear: [0, 0, 0], cape: [0, 0, 1], neck: [0, 0, 1], shoes: [0, 0, 1] });
  // свободные можно надеть на другую карту; любая правка карты чистит её запись
  let r = await call(1, 'item/wear', { card: ids[0], kind: 'cape', q: TOP });
  assert.ok(r.ok, r.error);
  r = await call(1, 'item/off', { card: E, kind: 'ear' });
  assert.equal(r.me.cards[E].it, undefined);
  assert.deepEqual(r.me.items.free, { ear: [0, 0, 1], cape: [0, 0, 0], neck: [0, 0, 1], shoes: [0, 0, 1] });
});

test('полный сброс игрока: вещей нет — ни в запасе, ни на картах', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => {
    const ids = squad(u);
    for (const k of ITEM_KINDS) addItem(u, k, TOP, 3);
    u.cards[ids[0]].it = Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP]));
    recalcPower(u);
  });
  assert.equal((await call(1, 'me')).me.items.n, 12);
  tx(db, () => resetPlayer(db, 1, 'bk', Date.now()));
  const u = loadUser(db, 1);
  assert.equal(u.items, undefined);
  assert.ok(Object.values(u.cards).every((e) => !e.it), 'на стартовых картах вещей нет');
  const me = (await call(1, 'me')).me;
  assert.equal(me.items.n, 0);
  assert.ok(Object.values(me.cards).every((c) => !c.it));
  const fresh = (await call(2, 'me')).me;
  assert.deepEqual(me.items, fresh.items, 'как у только что пришедшего');
  // прежнее состояние с вещами — в сохранённой копии: сброс можно отменить
  const bk = JSON.parse(JSON.parse(getMeta(db, 'bk')).row.data);
  assert.deepEqual(bk.items.ear, [0, 0, 3]);
});

test('перенос карт убранного верса: вещи едут вместе с картой, а если карта слилась с другой — снова свободны', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  assert.ok(!CARD['sxf-1'], 'Семьи шпиона в составе нет');
  let home;
  edit(1, (u) => {
    for (const k of ITEM_KINDS) addItem(u, k, TOP, 2);
    // sxf-1 была Mythic: переедет в Mythic, которой у игрока нет, — со всеми четырьмя вещами
    home = POOL_ALL.find((c) => c.rarity === 'mythic' && !u.cards[c.id]).id;
    u.cards['sxf-1'] = { u: 1, st: 3, lv: 25, s: 1, it: Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP])) };
    // sxf-3 была Epic, а все Epic у игрока уже открыты: карта сливается с первой из них — её вещь возвращается в запас
    for (const c of POOL_ALL.filter((x) => x.rarity === 'epic')) unlockCard(u, c.id);
    u.cards['sxf-3'] = { u: 1, st: 2, lv: 12, s: 0, it: { ear: TOP } };
    u.team.ids[0] = 'sxf-1';
    u.team.ids[1] = 'sxf-3';
    u.team.captain = 'sxf-1';
  });
  const r = retireVerses(db);
  assert.equal(r.users, 1);
  const u = loadUser(db, 1);
  assert.ok(!Object.keys(u.cards).some((id) => id.startsWith('sxf-')));
  assert.deepEqual(u.cards[home].it, Object.fromEntries(ITEM_KINDS.map((k) => [k, TOP])), 'вещи на новой карте');
  assert.deepEqual([u.cards[home].lv, u.cards[home].st], [25, 3]);
  assert.equal(u.team.ids[0], home);
  const v = itemsView(u);
  assert.deepEqual(v.have, { ear: [0, 0, 2], cape: [0, 0, 2], neck: [0, 0, 2], shoes: [0, 0, 2] }, 'ни одна вещь не пропала');
  assert.deepEqual(v.free, { ear: [0, 0, 1], cape: [0, 0, 1], neck: [0, 0, 1], shoes: [0, 0, 1] }, 'серьги с Epic снова свободны');
  assert.ok(Object.entries(u.cards).every(([id, e]) => !e.it || id === home), 'вещи надеты только на переехавшую Mythic');
  // сила и рейтинг пересчитаны уже с вещами на новой карте
  assert.equal(u.mpow, matchRating(teamUnits(u), u.team.captain));
  assert.ok(teamUnits(u)[0].it, 'в бой карта идёт с вещами');
  const me = (await call(1, 'me')).me;
  assert.deepEqual(me.cards[home].it, u.cards[home].it);
  assert.equal(retireVerses(db).users, 0, 'повторный запуск ничего не делает');
});

test('туфли: шанс «Ослепительно» — прибавка сверх обычного потолка; Грация и карточка тянки не меняются', async () => {
  assert.equal(ITEMS.kinds.shoes.stat, 'crit');
  const u = { cards: {}, team: null };
  const ids = squad(u, undefined, 40, 4);
  u.cards[ids[0]].it = { shoes: TOP };
  u.cards[ids[1]].it = { shoes: 1, ear: 2 };
  const st = createBattle({ a: { name: 'a', team: teamUnits(u), captain: u.team.captain }, b: { name: 'b', team: ids.map((id) => ({ id, level: 40, stars: 4 })), captain: u.team.captain }, seed: 3 });
  const [a0, a1] = st.sides.A.units, [b0, b1] = st.sides.B.units;
  assert.equal(a0.crit, PCT[TOP - 1]);
  assert.equal(a1.crit, PCT[0]);
  assert.equal(b0.crit, undefined, 'без туфель поля нет');
  assert.deepEqual([a0.grace, a0.charm, a0.sty, a0.maxHp], [b0.grace, b0.charm, b0.sty, b0.maxHp], 'туфли не трогают остальное');
  const near = (x, y) => Math.abs(x - y) < 1e-9;
  assert.ok(near(critChance(a0), critChance(b0) + PCT[TOP - 1]), 'обычный удар: шанс выше ровно на прибавку туфель');
  assert.ok(near(critChance(a1), critChance(b1) + PCT[0]));
  assert.ok(critChance(b0) < BATTLE.critMax);
  // навык Звезды даёт +20% и упирается в потолок 30% — туфли прибавляют сверх него
  assert.ok(near(critChance(b0, 0.5), BATTLE.critMax));
  assert.ok(near(critChance(a0, 0.5), BATTLE.critMax + PCT[TOP - 1]));
  // карточка тянки: чисел туфли не меняют, вещь видна в it
  const { call, edit } = setup();
  await call(1, 'me');
  let my;
  edit(1, (x) => { my = squad(x, undefined, 40, 4); addItem(x, 'shoes', TOP, 1); });
  const base = stats(CARD[my[0]], 40, 4);
  const r = await call(1, 'item/wear', { card: my[0], kind: 'shoes', q: TOP });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.me.cards[my[0]].stats, base);
  assert.deepEqual(r.me.cards[my[0]].it, { shoes: TOP });
  assert.deepEqual(r.me.cards[my[0]].plus, {});
  assert.ok(r.me.power > teamPower(my.map((id) => ({ id, level: 40, stars: 4 }))), 'в силе команды туфли считаются');
});

test('бой считает вещи один раз, при создании: снятая посреди боя вещь в этом бою остаётся', async () => {
  const u = { cards: {}, team: null };
  const ids = squad(u, undefined, 20, 2);
  u.cards[ids[0]].it = { neck: TOP };
  const st = createBattle({ a: { name: 'a', team: teamUnits(u), captain: u.team.captain }, b: { name: 'b', team: teamUnits({ ...u, cards: Object.fromEntries(ids.map((id) => [id, { u: 1, lv: 20, st: 2 }])) }), captain: u.team.captain }, seed: 7 });
  const a = st.sides.A.units[0], b = st.sides.B.units[0];
  assert.equal(a.maxHp, Math.round(b.maxHp * (1 + PCT[TOP - 1])));
  delete u.cards[ids[0]].it;
  assert.equal(st.sides.A.units[0].maxHp, a.maxHp);
});
