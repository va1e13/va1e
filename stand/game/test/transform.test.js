// Преображение (фаза 3): первая красно-чёрная звезда на 50-м уровне, звёзды 6–10, потолок до 100,
// второй арт, распыление лишних осколков в эссенцию, эссенция в пропуске и магазине.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL, beauty, levelCap } from '../server/cards.js';
import { TRANSFORM, DISTILL, RARITY, TITLE_REWARDS, levelCost, transformEssence, redStarEssence, passReward } from '../server/config.js';
import { botTeam } from '../server/game/arena.js';
import { teamPower, matchRating } from '../server/game/user.js';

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

const first = (r) => POOL_ALL.find((c) => c.rarity === r).id;

test('Преображение: только 5 звёзд и 50-й уровень, цена — эссенция и искры, первая красно-чёрная звезда', async () => {
  const { call, edit, db } = setup();
  await call(1, 'me');
  const id = first('mythic');
  const ess = transformEssence('mythic'), cost = TRANSFORM.iskry.mythic;
  assert.equal(ess, 500);
  edit(1, (u) => { u.cards[id] = { s: 0, u: 1, st: 4, lv: 40 }; u.iskry = cost; u.essence = ess; });
  let r = await call(1, 'card/transform', { id });
  assert.equal(r.ok, false);
  assert.match(r.error, /5 звёзд/);
  edit(1, (u) => { u.cards[id].st = 5; u.cards[id].lv = 49; });
  r = await call(1, 'card/transform', { id });
  assert.equal(r.ok, false);
  assert.match(r.error, /50-го уровня/);
  edit(1, (u) => { u.cards[id].lv = 50; u.essence = ess - 1; });
  r = await call(1, 'card/transform', { id });
  assert.equal(r.ok, false);
  assert.match(r.error, /эссенции/);
  edit(1, (u) => { u.essence = ess; });
  const before = (await call(1, 'me')).me.cards[id];
  assert.deepEqual(before.transform, { level: 50, essence: 500, iskry: 40000 });
  assert.equal(before.starNeed, null, 'на 5 звёздах следующая — Преображение');
  r = await call(1, 'card/transform', { id });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.first, true);
  assert.equal(r.data.title, 'Сияющая');
  const u = loadUser(db, 1);
  assert.equal(u.cards[id].st, 6);
  assert.equal(u.essence, 0);
  assert.equal(u.iskry, 0);
  assert.ok(u.profile.titles.includes('shining'));
  const v = r.me.cards[id];
  assert.equal(v.red, 1);
  assert.equal(v.cap, 60);
  assert.equal(v.art, 2, 'сразу второй арт');
  assert.equal(v.transform, null);
  // +5% Красоты, как от золотой звезды
  assert.equal(v.stats.beauty, Math.round(beauty(CARD[id], 50, 6)));
  assert.ok(v.stats.beauty > before.stats.beauty);
  assert.equal((await call(1, 'card/transform', { id })).ok, false, 'второй раз нельзя');
});

test('красно-чёрные звёзды 2–5: осколки как у золотых 2–5 плюс эссенция, потолок до 100', async () => {
  const { call, edit, db } = setup();
  await call(2, 'me');
  const id = first('common');
  edit(2, (u) => { u.cards[id] = { s: 0, u: 1, st: 6, lv: 60, art: 2 }; u.essence = 0; });
  let me = (await call(2, 'me')).me;
  assert.equal(me.cards[id].starNeed, RARITY.common.stars[0]);
  assert.equal(me.cards[id].essNeed, redStarEssence('common', 2));
  assert.equal(me.cards[id].essNeed, 10);
  let r = await call(2, 'card/star', { id });
  assert.equal(r.ok, false);
  assert.match(r.error, /осколк/);
  edit(2, (u) => { u.cards[id].s = 100; });
  r = await call(2, 'card/star', { id });
  assert.equal(r.ok, false);
  assert.match(r.error, /эссенции/);
  edit(2, (u) => { u.essence = 1000; });
  const stars = RARITY.common.stars;
  let shards = 100, essence = 1000;
  for (let k = 2; k <= 5; k++) {
    r = await call(2, 'card/star', { id });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.red, k);
    shards -= stars[k - 2];
    essence -= (k - 1) * TRANSFORM.unit.common;
    if (k === 5) essence += TITLE_REWARDS.absolute.essence; // 10 звёзд — титул «Абсолют» и его награда (18.11.2026)
    const u = loadUser(db, 2);
    assert.equal(u.cards[id].st, 5 + k);
    assert.equal(u.cards[id].s, shards);
    assert.equal(u.essence, essence);
    assert.equal(r.me.cards[id].cap, 50 + 10 * k);
  }
  assert.equal(levelCap(10), 100);
  assert.equal(r.me.cards[id].starNeed, null);
  assert.equal((await call(2, 'card/star', { id })).ok, false, 'больше 10 звёзд нет');
  // на 5 золотых без Преображения звезда не берётся
  const id2 = POOL_ALL.filter((c) => c.rarity === 'common')[1].id;
  edit(2, (u) => { u.cards[id2] = { s: 50, u: 1, st: 5, lv: 50 }; });
  r = await call(2, 'card/star', { id: id2 });
  assert.equal(r.ok, false);
  assert.match(r.error, /Преображение/);
});

test('уровни 51–100: вдвое дешевле формулы, качаются до потолка красно-чёрных звёзд', async () => {
  const { call, edit } = setup();
  await call(3, 'me');
  const id = first('mythic');
  assert.equal(levelCost(50, 'mythic'), 1620);
  assert.equal(levelCost(99, 'mythic'), 3930);
  assert.equal(levelCost(49, 'mythic'), 3150, 'до 50-го — прежняя цена');
  let sum = 0;
  for (let L = 50; L < 100; L++) sum += levelCost(L, 'mythic');
  assert.equal(sum, 136845);
  edit(3, (u) => { u.cards[id] = { s: 0, u: 1, st: 6, lv: 50, art: 2 }; u.iskry = 10_000_000; });
  const r = await call(3, 'card/level', { id, n: 100 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.level, 60, 'с одной красно-чёрной — до 60');
  const r2 = await call(3, 'card/level', { id, n: 1 });
  assert.equal(r2.ok, false);
  assert.match(r2.error, /нужна следующая звезда/);
  const roster = (await call(3, 'roster')).data;
  assert.equal(roster.levelCosts.mythic.length, 100);
  assert.equal(roster.levelCosts.mythic[49], 1620);
});

test('арт преображённой карты: прежний или новый, у непреображённой выбора нет; в бою видно второй арт', async () => {
  const { call, edit } = setup();
  await call(4, 'me');
  const [a, b] = POOL_ALL.filter((c) => c.rarity === 'epic').slice(0, 2).map((c) => c.id);
  edit(4, (u) => { u.cards[a] = { s: 0, u: 1, st: 6, lv: 55, art: 2 }; u.cards[b] = { s: 0, u: 1, st: 5, lv: 50 }; });
  assert.equal((await call(4, 'card/art', { id: b, art: 2 })).ok, false);
  let r = await call(4, 'card/art', { id: a, art: 1 });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.cards[a].art, 1);
  r = await call(4, 'card/art', { id: a, art: 2 });
  assert.equal(r.me.cards[a].art, 2);
  // команда с преображённой картой: в бою у неё alt и звёзды 6
  const me = r.me;
  const ids = [a, ...me.team.ids.filter((x) => x !== a).slice(0, 4)];
  assert.ok((await call(4, 'team', { ids, captain: a })).ok);
  edit(4, (u) => { u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; u.stats.battles = 5; });
  const bt = await call(4, 'battle/start');
  assert.ok(bt.ok, bt.error);
  const unit = bt.data.state.sides.A.units.find((x) => x.id === a);
  assert.equal(unit.stars, 6);
  assert.equal(unit.alt, 1);
});

test('распыление: только лишние осколки сверх нужного на красно-чёрные звёзды, лимит 20 в неделю', async () => {
  const { call, edit, db } = setup();
  await call(5, 'me');
  const [c1, c2] = POOL_ALL.filter((c) => c.rarity === 'common').slice(0, 2).map((c) => c.id);
  const reserve = RARITY.common.stars.reduce((a, b) => a + b, 0); // 22: на красно-чёрные 2–5
  edit(5, (u) => { u.cards[c1] = { s: reserve + 30, u: 1, st: 5, lv: 50 }; u.cards[c2] = { s: 40, u: 1, st: 3, lv: 30 }; u.essence = 0; });
  let me = (await call(5, 'me')).me;
  assert.equal(me.cards[c1].spare, 30);
  assert.equal(me.cards[c2].spare, 0, 'у тянки не на 5 звёздах лишних нет');
  assert.deepEqual(me.distill, { left: DISTILL.perWeek, perWeek: DISTILL.perWeek });
  // посчитать без списания
  let r = await call(5, 'essence/distill', { all: true, dry: true });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.essence, 10);
  assert.equal(loadUser(db, 5).cards[c1].s, reserve + 30, 'dry ничего не списывает');
  r = await call(5, 'essence/distill', { all: true });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.essence, 10, '30 Common → 10 эссенции');
  assert.equal(loadUser(db, 5).cards[c1].s, reserve, 'запас на красно-чёрные звёзды остался');
  assert.equal(r.me.essence, 10);
  assert.equal(r.me.distill.left, 10);
  assert.equal((await call(5, 'essence/distill', { all: true })).ok, false, 'больше лишних нет');
  // недельный лимит: Epic 1 → 3, с 10 оставшимися — 4 порции (последняя переливает до 12)
  const ep = first('epic');
  edit(5, (u) => { u.cards[ep] = { s: RARITY.epic.stars.reduce((a, b) => a + b, 0) + 10, u: 1, st: 5, lv: 50 }; });
  r = await call(5, 'essence/distill', { id: ep, n: 10 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.essence, 12);
  assert.equal(r.data.left, 0);
  r = await call(5, 'essence/distill', { id: ep, n: 1 });
  assert.equal(r.ok, false);
  assert.match(r.error, /в неделю/);
  // через неделю лимит снова полный
  edit(5, (u) => { u.distill.week = 'w0'; });
  me = (await call(5, 'me')).me;
  assert.equal(me.distill.left, DISTILL.perWeek);
});

test('эссенция в пропуске (премиум 100 за сезон, бесплатно 80 — с 09.11.2026) и недельный слот магазина', async () => {
  let prem = 0, free = 0;
  for (let t = 1; t <= 20; t++) { prem += passReward(t, true).essence || 0; free += passReward(t, false).essence || 0; }
  assert.equal(prem, 100);
  assert.equal(free, 80);
  const { call, edit, db } = setup();
  await call(6, 'me');
  edit(6, (u) => { u.iskry = 3000; u.essence = 0; });
  const view = (await call(6, 'shop')).data;
  assert.deepEqual(view.essence, { n: 10, price: 1500, bought: false });
  const r = await call(6, 'shop/essence');
  assert.ok(r.ok, r.error);
  assert.equal(loadUser(db, 6).essence, 10);
  assert.equal(loadUser(db, 6).iskry, 1500);
  assert.equal((await call(6, 'shop/essence')).ok, false, 'раз в неделю');
});

test('боты арены растут до 100-го уровня и берут красно-чёрные звёзды', () => {
  const team = POOL_ALL.filter((c) => c.rarity === 'mythic').slice(0, 5).map((c) => ({ id: c.id, level: 100, stars: 10 }));
  // цель чуть ниже силы игрока: у бота случайные Mythic из разных версов, без бонуса союза
  const target = Math.round(teamPower(team) * 0.9);
  const bt = botTeam(team, target);
  const lv = bt.team[0].level;
  assert.ok(lv > 80, `бот под сильнейшую команду — уровень ${lv}`);
  assert.equal(bt.team[0].stars, Math.ceil(lv / 10));
  assert.equal(bt.team[0].alt, 1);
  // бот подгоняется под рейтинг подбора (с аурой своего капитана), а не под силу
  const r = matchRating(bt.team, bt.captain);
  assert.ok(Math.abs(r - target) / target < 0.05, `рейтинг бота ${r} при цели ${target}`);
});
