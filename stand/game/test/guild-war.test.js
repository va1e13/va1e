// Гильдии, часть «г» (15.11.2026, docs/gildii.md §4 и §9): битва гильдий от начала до наград (game/guild-war.js),
// недельный сундук и лавка (game/guild-loot.js), украшения за уровень гильдии.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, ITEMS, TITLES, weekStart, weekKey } from '../server/config.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { addGuildXp, memberOf, guildRow } from '../server/game/guild.js';
import { unlockCard, recalcPower, matchRating, teamUnits } from '../server/game/user.js';
import { addItem, itemsView } from '../server/game/items.js';
import { warSlot, nextWarStart, warTick, forceWar } from '../server/game/guild-war.js';
import { tokensOf } from '../server/game/guild-loot.js';
import { resetPlayer } from '../server/game/reset.js';

const OWNER = 9001, W = GUILD.war, HOUR = 3600e3, DAY = 86400e3;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const setNow = (t) => { shift = t - real(); };
// понедельник 00:00 МСК через две недели от настоящего времени — от него считаются все времена тестов
const MON = weekStart(real()) + 14 * DAY;
const TUE = MON + DAY + 12 * HOUR, FRI = MON + 4 * DAY + 12 * HOUR;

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
  // игрок с командой нужного уровня (lv) — от него зависит рейтинг подбора
  const mk = async (id, lv = 10) => {
    await call(id, 'me');
    edit(id, (u) => {
      u.level = 10; u.iskry = 50000; u.tutorial.done = true; u.stats.battles = 10;
      for (const c of u.team.ids) Object.assign(u.cards[c], { lv, st: Math.max(1, Math.ceil(lv / 10)) });
      recalcPower(u);
    });
  };
  // гильдия из этих игроков: первый — глава
  const guild = async (ids, name, lv = 10) => {
    for (const id of ids) await mk(id, lv);
    const r = await call(ids[0], 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
    return r.data.created;
  };
  // довести идущий бой игрока до конца автоходом; итог боя
  const play = async (uid) => {
    for (let k = 0; k < 80; k++) {
      const b = (await call(uid, 'battle/current')).data;
      if (!b) return null;
      if (b.result) return b.result;
      const r = await call(uid, 'battle/act', { battleId: b.id, action: { type: 'auto', plain: true } });
      assert.ok(r.ok, r.error);
      if (r.data.result) return r.data.result;
    }
    assert.fail('бой не закончился');
  };
  const attack = async (uid, to) => { const r = await call(uid, 'guild/war/attack', { to }); assert.ok(r.ok, r.error); return play(uid); };
  const war = async (uid) => (await call(uid, 'guild/war')).data.war;
  return { db, api, call, edit, mk, guild, play, attack, war };
}

test('расписание: вторник 12:00 и пятница 12:00 по Москве, окно — 48 часов', () => {
  assert.equal(warSlot(MON + 5 * HOUR), null);
  assert.equal(warSlot(TUE - 1), null);
  const a = warSlot(TUE);
  assert.deepEqual([a.startsAt, a.endsAt], [TUE, TUE + W.hours * HOUR]);
  assert.equal(warSlot(TUE + 48 * HOUR - 1).slot, a.slot);
  assert.equal(warSlot(TUE + 48 * HOUR), null, 'четверг 12:00 — уже перерыв');
  const b = warSlot(FRI + HOUR);
  assert.ok(b.slot > a.slot);
  assert.equal(nextWarStart(MON), TUE);
  assert.equal(nextWarStart(TUE), FRI);
  assert.equal(nextWarStart(FRI), TUE + 7 * DAY, 'после пятницы — вторник следующей недели');
  assert.ok(warSlot(TUE + 7 * DAY).slot > b.slot);
  assert.equal(new Date(TUE + 3 * HOUR).getUTCDay(), 2, 'это вторник по Москве');
  assert.equal(new Date(TUE + 3 * HOUR).getUTCHours(), 12);
});

test('начало битвы: гильдии от трёх человек, пары — по среднему рейтингу, без пары — боты той же силы', async () => {
  const { db, call, guild, war } = setup();
  setNow(MON + HOUR);
  const strong = await guild([1, 2, 3], 'Сильные', 40);
  await guild([11, 12, 13, 14], 'Ровня', 38);
  await guild([21, 22, 23], 'Слабые', 5);
  await guild([31, 32], 'Двое', 20);
  assert.equal((await war(1)), null, 'до вторника битвы нет');
  let v = (await call(1, 'guild/war')).data;
  assert.equal(v.next, TUE);
  assert.equal(v.need, W.minMembers);
  assert.equal((await call(31, 'guild/war')).data.count, 2);
  setNow(TUE + 60e3);
  await call(1, 'me'); // первый запрос после начала окна собирает пары
  const a = await war(1), b = await war(11), c = await war(21);
  assert.equal(a.them.name, 'Ровня');
  assert.equal(b.them.name, 'Сильные');
  assert.equal(a.active, true);
  assert.deepEqual([a.startsAt, a.endsAt], [TUE, TUE + W.hours * HOUR]);
  assert.equal(a.k, W.attacks * 3, 'в зачёт — по две атаки на участника меньшей гильдии');
  assert.equal(a.us.members.length, 3);
  assert.equal(a.them.members.length, 4);
  // слабая гильдия слишком далеко по рейтингу — ей боты
  assert.equal(c.them.bot, true);
  assert.equal(c.them.members.length, 3);
  assert.ok(c.them.members.every((x) => x.id < 0 && x.bot && x.nick), 'у ботов отрицательные номера');
  const mine = c.us.members.map((x) => loadUser(db, x.id).mpow);
  const row = db.prepare('SELECT data FROM guild_wars WHERE a_id = ?').get((await call(21, 'guild')).data.view.guild.id);
  const bots = JSON.parse(row.data).B.members;
  bots.forEach((x, i) => assert.ok(x.rating >= mine[i] * 0.9 && x.rating <= mine[i] * 1.1, `бот ${i}: рейтинг ${x.rating} при ${mine[i]}`));
  assert.equal((await war(31)), null, 'гильдии из двух человек в битве нет');
  // второй раз окно не собирается
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_wars').get().n, 2);
  await call(2, 'me'); await call(31, 'guild');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_wars').get().n, 2);
  // метка в профиле: битва идёт, атак две
  const me = (await call(1, 'me')).me;
  assert.deepEqual(me.guild.war, { on: true, left: W.attacks, until: TUE + W.hours * HOUR });
  // журнал гильдии
  assert.equal((await call(1, 'guild')).data.view.guild.log[0].t, 'warStart');
  assert.equal(guildRow(db, strong).name, 'Сильные');
  shift = 0;
});

test('атака: своя команда против основной команды соперника, очки — выбитые и победа, две атаки, три на соперника', async () => {
  const { db, call, edit, guild, play, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3], 'Первые', 30);
  await guild([11, 12, 13], 'Вторые', 30);
  assert.match((await call(1, 'guild/war/attack', { to: 11 })).error, /Битва сейчас не идёт/);
  setNow(TUE + 60e3);
  await call(1, 'me');
  // после начала (пары уже собраны по среднему рейтингу): игрок 1 заметно сильнее соперника 11 — победа гарантирована;
  // на его Epic — вещь (в бой идёт настоящая команда)
  edit(1, (u) => { for (const c of u.team.ids) Object.assign(u.cards[c], { lv: 50, st: 5 }); addItem(u, 'neck', 3, 1); u.cards[u.team.ids[0]].it = { neck: 3 }; recalcPower(u); });
  edit(11, (u) => { for (const c of u.team.ids) Object.assign(u.cards[c], { lv: 1, st: 1 }); recalcPower(u); });
  const trophies = loadUser(db, 1).trophies, xp0 = guildRow(db, g1).xp;
  // чужое в запросе
  for (const to of [undefined, null, '11', [11], { id: 11 }, 11.5, NaN, 0, 999, -1, 1, 2]) {
    assert.equal((await call(1, 'guild/war/attack', { to })).ok, false, `to = ${JSON.stringify(to)}`);
  }
  await call(77, 'me');
  assert.match((await call(77, 'guild/war/attack', { to: 11 })).error, /Ты не в гильдии/);
  let r = await call(1, 'guild/war/attack', { to: 11 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.opp.kind, 'gwar');
  assert.equal(r.data.opp.name, loadUser(db, 11).nick);
  assert.equal(r.data.opp.guild, 'Вторые');
  assert.deepEqual(r.data.state.sides.A.units[0].it, { neck: 3 }, 'вещи в атаке работают');
  assert.deepEqual(r.data.state.sides.B.units.map((x) => x.id), loadUser(db, 11).team.ids, 'основная команда соперника');
  assert.equal(guildRow(db, g1).xp, xp0 + GUILD.points.warAttack, 'очки активности — за саму атаку');
  // пока бой идёт: вторая атака не начинается, атака считается потраченной
  assert.match((await call(1, 'guild/war/attack', { to: 12 })).error, /Сначала закончи текущий бой/);
  let w = await war(1);
  assert.deepEqual([w.me.left, w.me.live], [W.attacks - 1, true]);
  assert.equal(w.them.members.find((x) => x.id === 11).can, false, 'пока идёт свой бой, атаковать нельзя');
  const res = await play(1);
  assert.equal(res.win, true);
  assert.deepEqual(res.gwar, { war: w.id, pts: 5 * W.koPoint + W.winPoints, kos: 5, max: 8, to: loadUser(db, 11).nick, left: W.attacks - 1 });
  assert.equal(res.trophiesDelta, 0);
  assert.equal(loadUser(db, 1).trophies, trophies, 'трофеи не меняются');
  assert.ok(res.xp > 0, 'опыт аккаунта — как за обычный бой');
  w = await war(1);
  assert.equal(w.us.score, 8);
  assert.equal(w.them.score, 0);
  assert.deepEqual(w.me.attacks, [{ to: loadUser(db, 11).nick, pts: 8, win: true, kos: 5 }]);
  assert.deepEqual(w.them.members.find((x) => x.id === 11).hits, 1);
  assert.equal(w.them.members.find((x) => x.id === 11).best, 8);
  assert.deepEqual(w.them.members.find((x) => x.id === 11).top, { pts: 8, kos: 5, win: true }, 'лучшая атака по сопернику');
  assert.equal(w.them.members.find((x) => x.id === 12).top, null, 'по нему не били');
  assert.deepEqual(w.us.members.find((x) => x.id === 1).res, [{ pts: 8, win: true, kos: 5 }], 'атаки своего с победой и выбитыми');
  assert.equal(w.feed[0].us, true);
  // вторая атака — последняя
  r = await call(1, 'guild/war/attack', { to: 11 });
  assert.ok(r.ok, r.error);
  await play(1);
  assert.match((await call(1, 'guild/war/attack', { to: 12 })).error, /Атаки в этой битве кончились/);
  assert.equal((await call(1, 'me')).me.guild.war.left, 0);
  // по одному сопернику вся гильдия бьёт не больше трёх раз
  r = await call(2, 'guild/war/attack', { to: 11 });
  assert.ok(r.ok, r.error);
  await play(2);
  assert.match((await call(2, 'guild/war/attack', { to: 11 })).error, /атак больше нет/);
  assert.match((await call(3, 'guild/war/attack', { to: 11 })).error, /атак больше нет/);
  w = await war(3);
  assert.equal(w.them.members.find((x) => x.id === 11).can, false);
  assert.equal(w.them.members.find((x) => x.id === 12).can, true);
  // у соперников — своя сторона: они видят, что их атаковали, и сами могут бить
  const w2 = await war(11);
  assert.equal(w2.them.name, 'Первые');
  assert.equal(w2.them.score, w.us.score);
  assert.equal(w2.me.left, W.attacks);
  shift = 0;
});

test('состав на момент начала: вступивший после начала не атакует и не цель; вышедший остаётся целью', async () => {
  const { call, mk, guild, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3], 'Первые', 20);
  await guild([11, 12, 13], 'Вторые', 20);
  await mk(4, 20);
  setNow(TUE + 60e3);
  await call(1, 'me');
  assert.ok((await call(4, 'guild/join', { id: g1 })).ok);
  let w = await war(4);
  assert.deepEqual([w.me.in, w.me.left, w.me.why], [false, 0, 'late']);
  assert.ok(w.them.members.every((x) => !x.can));
  assert.match((await call(4, 'guild/war/attack', { to: 11 })).error, /вступил после начала/);
  assert.equal((await war(11)).them.members.some((x) => x.id === 4), false, 'новичка нет в составе');
  // игрок 13 вышел из гильдии — по нему всё равно можно бить
  assert.ok((await call(13, 'guild/leave')).ok);
  w = await war(1);
  assert.equal(w.them.members.find((x) => x.id === 13).can, true);
  assert.ok((await call(1, 'guild/war/attack', { to: 13 })).ok);
  shift = 0;
});

test('итог: брошенный бой доигрывает ИИ, счёт равных гильдий — сумма очков, победителю опыт гильдии, награды — один раз', async () => {
  const { db, call, edit, guild, play, attack, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3], 'Первые', 30);
  const g2 = await guild([11, 12, 13], 'Вторые', 30);
  setNow(TUE + 60e3);
  await call(1, 'me');
  edit(1, (u) => { for (const c of u.team.ids) Object.assign(u.cards[c], { lv: 55, st: 6 }); recalcPower(u); });
  for (const id of [11, 12]) edit(id, (u) => { for (const c of u.team.ids) Object.assign(u.cards[c], { lv: 1, st: 1 }); recalcPower(u); });
  const xp1 = guildRow(db, g1).xp, xp2 = guildRow(db, g2).xp;
  assert.equal((await attack(1, 11)).gwar.pts, 8);
  // вторую атаку игрок бросает посреди боя
  const live = await call(1, 'guild/war/attack', { to: 12 });
  assert.ok(live.ok, live.error);
  // соперник 11 атакует и проигрывает сильному
  const lost = await attack(11, 1);
  assert.equal(lost.win, false);
  assert.ok(lost.gwar.pts <= 5 && lost.gwar.pts === lost.gwar.kos, 'поражение — только за выбитых');
  // награду до конца не забрать
  assert.match((await call(1, 'guild/war/claim')).error, /Награды за битву нет/);
  setNow(TUE + W.hours * HOUR + 60e3);
  await call(2, 'me'); // итог подводит запрос любого игрока
  const w = await war(1);
  assert.equal(w.active, false);
  assert.equal(w.result, 'win');
  assert.equal(w.me.attacks.length, 2);
  assert.equal(w.me.attacks[1].pts, 8, 'брошенный бой доигран: слабый соперник повержен');
  assert.equal(w.us.score, 16);
  assert.equal(w.them.score, lost.gwar.pts);
  // бой игрока закрыт, итог лежит в нём
  const b = db.prepare('SELECT status, meta FROM battles WHERE id = ?').get(live.data.id);
  assert.equal(b.status, 'done');
  assert.equal(JSON.parse(b.meta).result.gwar.forced, true);
  assert.equal((await call(1, 'battle/current')).data, null, 'игрок не «в бою»');
  // опыт гильдии: атаки и победа
  assert.equal(guildRow(db, g1).xp, xp1 + 2 * GUILD.points.warAttack + GUILD.points.warWin);
  assert.equal(guildRow(db, g2).xp, xp2 + GUILD.points.warAttack, 'проигравшей — только за атаки');
  assert.equal((await call(1, 'guild')).data.view.guild.log[0].t, 'war');
  assert.deepEqual((await call(11, 'guild')).data.view.guild.log[0].r, 'loss');
  // награды: победителю — вещь, 150 жетонов и 300 искр
  assert.deepEqual((await call(1, 'me')).me.guild.war, { on: false, claim: true });
  const before = loadUser(db, 1);
  let r = await call(1, 'guild/war/claim');
  assert.ok(r.ok, r.error);
  assert.equal(r.data.rewards.length, 1);
  const rw = r.data.rewards[0];
  assert.deepEqual([rw.result, rw.vs, rw.tokens, rw.iskry], ['win', 'Вторые', W.win.tokens, W.win.iskry]);
  assert.ok(rw.item && ITEMS.kinds[rw.item.kind] && rw.item.q >= 1 && rw.item.q <= 2, 'за победу вещь — всегда');
  assert.equal(r.me.gtok, tokensOf(before) + W.win.tokens);
  assert.equal(r.me.iskry, before.iskry + W.win.iskry);
  assert.equal(r.me.items.n, itemsView(before).n + 1);
  assert.equal(r.me.guild.war.claim, false);
  assert.match((await call(1, 'guild/war/claim')).error, /Награды за битву нет/, 'второй раз не выдаётся');
  // проигравшему, который атаковал: 60 жетонов, 100 искр, вещь — как повезёт
  r = await call(11, 'guild/war/claim');
  assert.deepEqual([r.data.rewards[0].result, r.data.rewards[0].tokens, r.data.rewards[0].iskry], ['loss', W.loss.tokens, W.loss.iskry]);
  assert.ok(r.data.rewards[0].item === null || r.data.rewards[0].item.q === 1);
  // тем, кто не атаковал, награды нет — ни у победителей, ни у проигравших
  assert.match((await call(2, 'guild/war/claim')).error, /Награды за битву нет/);
  assert.match((await call(12, 'guild/war/claim')).error, /Награды за битву нет/);
  assert.equal((await war(2)).reward, null);
  shift = 0;
});

test('ничья: обеим гильдиям — награда и опыт победителя; следующее окно — новая битва', async () => {
  const { db, call, guild, attack, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3], 'Первые', 20);
  const g2 = await guild([11, 12, 13], 'Вторые', 20);
  setNow(TUE + 60e3);
  await call(1, 'me');
  const xp1 = guildRow(db, g1).xp, xp2 = guildRow(db, g2).xp;
  setNow(TUE + W.hours * HOUR + 1);
  await call(1, 'guild');
  const w = await war(1);
  assert.equal(w.result, 'draw');
  assert.deepEqual([w.us.score, w.them.score], [0, 0]);
  assert.equal(guildRow(db, g1).xp, xp1 + GUILD.points.warWin);
  assert.equal(guildRow(db, g2).xp, xp2 + GUILD.points.warWin);
  assert.equal(w.reward, null, 'не атаковал — награды нет и при ничьей');
  // пятница — следующая битва тех же гильдий
  setNow(FRI + 60e3);
  await call(11, 'me');
  const n = await war(1);
  assert.ok(n.id > w.id);
  assert.equal(n.active, true);
  assert.equal(n.result, null);
  await attack(1, 11);
  setNow(FRI + W.hours * HOUR + 1);
  await call(1, 'me');
  const r = await call(1, 'guild/war/claim');
  assert.equal(r.data.rewards.length, 1, 'награда — за ту битву, где атаковал');
  shift = 0;
});

test('счёт стороны: очки на участника состава — у равных гильдий сумма, у большей сумма × k / все её атаки; несделанная атака — ноль', async () => {
  const { db, guild, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3], 'Счётные', 25);
  setNow(TUE + 60e3);
  tx(db, () => { forceWar(db, g1, Date.now()); });
  const row = db.prepare('SELECT id, data FROM guild_wars WHERE a_id = ?').get(g1);
  const base = JSON.parse(row.data);
  // extra — сколько участников дописать нашей стороне (гильдия больше соперника); result — итог законченной битвы
  const put = (a, b, extra = 0, result = null) => {
    const d = structuredClone(base);
    d.plan = [];
    for (let i = 0; i < extra; i++) d.A.members.push({ id: 900 + i, nick: `Лишний ${i + 1}`, rating: 1000, trophies: 0 });
    d.attacks = [...a.map((pts) => ({ s: 'A', by: 1, to: -1, at: Date.now(), pts })), ...b.map((pts) => ({ s: 'B', by: -1, to: 1, at: Date.now(), pts }))];
    if (result) d.result = result;
    db.prepare('UPDATE guild_wars SET data = ?, status = ? WHERE id = ?').run(JSON.stringify(d), result ? 'done' : 'active', row.id);
  };
  // гильдии одного размера (трое против трёх ботов, k = 6): счёт — просто сумма
  put([8], [3, 3]);
  let w = await war(1);
  assert.deepEqual([w.us.score, w.them.score, w.k, w.limit], [8, 6, 6, W.perTarget]);
  put([8, 8, 8, 5, 5, 3], [5, 5, 5, 5, 5, 5]);
  w = await war(1);
  assert.deepEqual([w.us.score, w.them.score], [37, 30]);
  // нас шестеро против трёх: наши очки × 6 / 12 — на участника; у меньшей стороны — по-прежнему сумма
  put([8, 8, 8, 5, 5, 3, 2, 1], [5, 5, 5, 5, 5, 5], 3);
  w = await war(1);
  assert.deepEqual([w.us.score, w.them.score, w.k], [20, 30, 6]);
  // несделанная атака — ноль и у большей гильдии: одна атака на 8 очков — это 4, а не «среднее 8 × 6»
  put([8], [], 3);
  w = await war(1);
  assert.equal(w.us.score, 4);
  // слабая атака счёт не опускает: с ней 21, без неё 20 (при счёте «среднее за атаку × k» было 28 против 30)
  put([8, 8, 8, 5, 5, 3, 2, 1, 1], [], 3);
  w = await war(1);
  assert.equal(w.us.score, 21);
  // округление: 33 очка × 6 / 12 = 16,5 → 17
  put([8, 8, 5, 5, 3, 2, 2], [4], 3);
  w = await war(1);
  assert.equal(w.us.score, 17);
  // бой в пути (очков ещё нет) в счёт не идёт
  put([8, null], []);
  w = await war(1);
  assert.equal(w.us.score, 8);
  // предел атак по одному сопернику — по размерам: шестеро против трёх — по шесть раз
  put([], [], 3);
  w = await war(1);
  assert.equal(w.limit, 6);
  // у законченной битвы на экране — счёт, с которым подведён итог, а не пересчитанный
  put([8, 8], [3], 0, { a: 11, b: 7, winner: 'A' });
  w = await war(1);
  assert.deepEqual([w.active, w.result, w.us.score, w.them.score], [false, 'win', 11, 7]);
  shift = 0;
});

test('гильдии разного размера: большая бьёт одного соперника чаще, меньшая — реже; целей хватает всем, счёт — на участника', async () => {
  const { call, guild, attack, war } = setup();
  setNow(MON + HOUR);
  await guild([1, 2, 3, 4, 5, 6], 'Шестеро', 30);
  await guild([11, 12, 13], 'Трое', 30);
  setNow(TUE + 60e3);
  await call(1, 'me');
  let w = await war(1);
  assert.equal(w.them.name, 'Трое');
  assert.equal(w.k, W.attacks * 3);
  assert.equal(w.limit, 6, 'шестеро против трёх: по каждому из трёх — шесть атак');
  assert.equal((await war(11)).limit, 2, 'трое против шести: по каждому из шести — две атаки');
  // у большой гильдии целей хватает всем: двенадцать атак на трёх соперников (с общим пределом «три» мест было девять)
  for (const id of [1, 2, 3]) { await attack(id, 11); await attack(id, 11); }
  w = await war(4);
  assert.equal(w.them.members.find((x) => x.id === 11).hits, 6);
  assert.equal(w.them.members.find((x) => x.id === 11).can, false);
  assert.match((await call(4, 'guild/war/attack', { to: 11 })).error, /атак больше нет/);
  for (const id of [4, 5, 6]) { await attack(id, 12); await attack(id, 13); }
  w = await war(1);
  assert.ok(w.us.members.every((m) => m.pts.length === W.attacks), 'атаковали все шестеро');
  // меньшая гильдия: по одному сопернику — не больше двух атак
  await attack(11, 1);
  await attack(12, 1);
  assert.match((await call(13, 'guild/war/attack', { to: 1 })).error, /атак больше нет/);
  assert.equal((await war(13)).them.members.find((x) => x.id === 1).can, false);
  assert.equal((await war(13)).them.members.find((x) => x.id === 2).can, true);
  // счёт: у меньшей — сумма её очков, у большей — сумма × 6 / 12; обе гильдии видят один и тот же счёт
  w = await war(1);
  const sum = (v) => v.us.members.flatMap((m) => m.pts).reduce((a, x) => a + x, 0);
  assert.equal(w.us.score, Math.round((sum(w) * 6) / 12));
  const w2 = await war(11);
  assert.equal(w2.us.score, sum(w2));
  assert.deepEqual([w2.us.score, w2.them.score], [w.them.score, w.us.score]);
  shift = 0;
});

// ---------- 16.11.2026: три правки по месячной проверке (docs/gildii-mesyac.md §4.2–4.4) ----------
const ids = (list) => list.map((x) => x.id).sort((a, b) => a - b);

test('возврат в гильдию: она начала битву без игрока — закрыта для него на 7 дней от ухода; битвы не было — как обычно', async () => {
  const { call, mk, guild, war } = setup();
  const SAME = GUILD.rejoinSameDays * DAY, PAUSE = GUILD.rejoinHours * HOUR;
  const block = async (uid, gid) => (await call(uid, 'guild/view', { id: gid })).data.card.block;
  setNow(MON + HOUR);
  await mk(OWNER);
  const g1 = await guild([1, 2, 3, 4, 5, 6, 7], 'Первые', 20);
  const g2 = await guild([11, 12, 13], 'Вторые', 20);
  // понедельник, до битвы далеко: 6 исключён, 7 вышел сам
  setNow(MON + 2 * HOUR);
  assert.ok((await call(1, 'guild/kick', { user: 6 })).ok);
  assert.ok((await call(7, 'guild/leave')).ok);
  assert.match(await block(6, g1), /Вступить в гильдию можно через 24 ч/);
  // сутки прошли, битва не начиналась: 6 возвращается как обычно; 7 подаёт заявку (гильдия теперь по заявкам)
  // запас в минуту, а не в миллисекунду: настоящее время идёт и между setNow и самим исключением (под нагрузкой —
  // несколько миллисекунд), и пауза кончалась чуть позже, чем её проверяли, — тест изредка падал
  setNow(MON + 2 * HOUR + PAUSE + 60e3);
  assert.equal(await block(6, g1), null);
  assert.ok((await call(6, 'guild/join', { id: g1 })).ok);
  assert.ok((await call(1, 'guild/edit', { entry: 'request' })).ok);
  assert.equal((await call(7, 'guild/join', { id: g1 })).data.requested, g1);
  // вторник, за шесть часов до битвы: 4 исключён, 5 вышел сам
  const out = TUE - 6 * HOUR;
  setNow(out);
  assert.ok((await call(1, 'guild/kick', { user: 4 })).ok);
  assert.ok((await call(5, 'guild/leave')).ok);
  setNow(TUE + 60e3);
  await call(1, 'me');
  assert.deepEqual(ids((await war(1)).us.members), [1, 2, 3, 6], 'в составе битвы ушедших нет');
  // сутки прошли, но гильдия начала битву без них: и исключённому, и вышедшему она закрыта — на 7 дней от ухода
  setNow(out + PAUSE + HOUR);
  const days = Math.ceil((SAME - PAUSE - HOUR) / DAY);
  const shut = new RegExp(`^Гильдия начала битву без тебя — вернуться можно через ${days} дн\\.$`);
  assert.match(await block(4, g1), shut);
  assert.match((await call(4, 'guild/join', { id: g1 })).error, shut);
  assert.match((await call(5, 'guild/join', { id: g1 })).error, shut);
  // заявку, поданную до битвы, принять нельзя
  assert.match((await call(1, 'guild/accept', { user: 7 })).error, /Гильдия начала битву без этого игрока — принять его можно через \d дн\./);
  // в другую гильдию — можно. Прыжок через неё запрет не снимает; вторая гильдия начала битву ещё при нём — она открыта
  assert.ok((await call(4, 'guild/join', { id: g2 })).ok);
  assert.ok((await call(4, 'guild/leave')).ok);
  assert.match(await block(4, g1), shut, 'идут и пауза, и запрет — названо то, что кончится позже');
  assert.match(await block(4, g2), /Вступить в гильдию можно через 24 ч/);
  setNow(out + 2 * PAUSE + 2 * HOUR);
  assert.match(await block(4, g1), /Гильдия начала битву без тебя/);
  assert.equal(await block(4, g2), null);
  // админка «Снять паузу гильдии» снимает и этот запрет: заявку 7 теперь принимают, в идущей битве он не участвует
  assert.ok((await call(OWNER, 'admin/grant', { to: 7, kind: 'guildwait' })).ok);
  assert.equal((await call(1, 'guild/accept', { user: 7 })).data.accepted, 7);
  assert.deepEqual([(await war(7)).me.in, (await war(7)).me.why], [false, 'late']);
  assert.match((await call(OWNER, 'admin/grant', { to: 7, kind: 'guildwait' })).error, /Паузы нет/);
  // семь дней от ухода прошли — гильдия снова открыта
  setNow(out + SAME + 60e3);
  assert.equal(await block(5, g1), null);
  assert.equal((await call(5, 'guild/join', { id: g1 })).data.requested, g1);
  shift = 0;
});

test('возврат в гильдию: уход в первую минуту окна — уже после снимка состава: игрок в битве, запрета нет', async () => {
  const { call, guild, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3, 4], 'Первые', 20);
  await guild([11, 12, 13], 'Вторые', 20);
  // окно началось, запросов ещё не было: исключение сначала само собирает битву
  setNow(TUE + 30e3);
  assert.ok((await call(1, 'guild/kick', { user: 4 })).ok);
  assert.deepEqual(ids((await war(1)).us.members), [1, 2, 3, 4], 'исключённый после начала — в составе');
  setNow(TUE + 30e3 + GUILD.rejoinHours * HOUR + 60e3);
  assert.ok((await call(4, 'guild/join', { id: g1 })).ok, 'через сутки возвращается: битва началась при нём');
  assert.equal((await war(4)).me.in, true);
  shift = 0;
});

test('состав битвы — кто заходил за 7 дней: бросившие игру не цели, не в счёте и без своих ботов; живых меньше трёх — битвы нет', async () => {
  const { call, guild, attack, war } = setup();
  // девять дней назад — все в игре
  setNow(MON - 9 * DAY);
  await guild([1, 2, 3, 4, 5], 'Живые', 20);
  await guild([11, 12, 13, 14, 15, 16], 'Закат', 20);
  await guild([21, 22, 23, 24], 'Двое живых', 20);
  await guild([31, 32, 33, 34], 'Одни', 5);
  // в понедельник заходят не все
  setNow(MON + HOUR);
  for (const id of [1, 2, 3, 4, 11, 12, 13, 21, 22, 31, 32, 33]) await call(id, 'me');
  // окно начинает игрок 5, который не заходил девять дней: он в игре прямо сейчас — он в составе
  setNow(TUE + 60e3);
  await call(5, 'me');
  let w = await war(1);
  assert.equal(w.them.name, 'Закат');
  assert.deepEqual(ids(w.us.members), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids(w.them.members), [11, 12, 13], 'бросившие игру — не цели');
  assert.deepEqual([w.k, w.limit, (await war(11)).limit], [W.attacks * 3, 5, 2], 'размер стороны — по тем, кто в составе: пятеро против троих');
  // счёт на участника: у «Заката» в знаменателе трое, у «Живых» — пятеро
  const mine = (await attack(11, 1)).gwar.pts, theirs = (await attack(1, 11)).gwar.pts;
  w = await war(11);
  assert.deepEqual([w.us.score, w.them.score], [mine, Math.round((theirs * 6) / 10)]);
  // гильдия ботов — по боту на того, кто играет
  const c = await war(31);
  assert.deepEqual([c.them.bot, c.them.members.length, ids(c.us.members)], [true, 3, [31, 32, 33]]);
  // в гильдии четверо, а заходили двое — битвы нет; экран знает почему
  const v = (await call(21, 'guild/war')).data;
  assert.deepEqual([v.war, v.count, v.active, v.need, v.rules.activeDays], [null, 4, 2, W.minMembers, W.activeDays]);
  // вернулся посреди битвы — в этой не участвует…
  w = await war(14);
  assert.deepEqual([w.me.in, w.me.why, w.me.left], [false, 'idle', 0]);
  assert.match((await call(14, 'guild/war/attack', { to: 1 })).error, /^Ты не заходил 7 дн\. перед началом битвы — в этой не участвуешь$/);
  // …а в следующей он уже в составе
  setNow(FRI + 60e3);
  await call(1, 'me');
  w = await war(14);
  assert.deepEqual([w.me.in, ids(w.us.members)], [true, [11, 12, 13, 14]]);
  shift = 0;
});

test('подбор: вместо недавней соперницы — другая, если она близка по силе; иначе пара повторяется', async () => {
  // пары окна — настоящие гильдии, «номер-номер»
  const pairsOf = (db, t) => db.prepare('SELECT a_id, b_id FROM guild_wars WHERE starts_at = ? AND b_id IS NOT NULL').all(t).map((r) => [r.a_id, r.b_id].sort((x, y) => x - y).join('-'));
  // три окна подряд для таких гильдий: [список игроков, уровень карт]; в ответе — пары по окнам и средний рейтинг гильдий
  const run = async (lists) => {
    const { db, call, guild } = setup();
    setNow(MON + HOUR);
    for (const [i, [list, lv]] of lists.entries()) await guild(list, `Гильдия ${i + 1}`, lv);
    const all = lists.flatMap(([list]) => list);
    const avg = lists.map(([list]) => list.reduce((s, id) => s + loadUser(db, id).mpow, 0) / list.length);
    // каждое окно заходят все: все в составе, прошлые битвы закрыты, новые собраны
    const open = async (t) => { setNow(t + 60e3); for (const id of all) await call(id, 'me'); return pairsOf(db, t); };
    return { pairs: [await open(TUE), await open(FRI), await open(TUE + 7 * DAY)], avg };
  };
  // три гильдии одной силы и одна далеко по рейтингу: пара в окне одна, третьей и дальней — боты
  const { pairs: [p1, p2, p3] } = await run([[[1, 2, 3], 20], [[11, 12, 13], 20], [[21, 22, 23], 20], [[31, 32, 33], 5]]);
  assert.deepEqual([p1.length, p2.length, p3.length], [1, 1, 1]);
  assert.notEqual(p2[0], p1[0], 'в следующем окне — другая пара');
  assert.notEqual(p3[0], p2[0], 'и в третьем — не та, что в прошлом');
  // третья гильдия слабее, но в пределах порога замены (freshGap): пары тоже чередуются
  const near = await run([[[1, 2, 3], 30], [[11, 12, 13], 30], [[21, 22, 23], 28]]);
  assert.ok(near.avg[0] / near.avg[2] > 1.02 && near.avg[0] / near.avg[2] < W.freshGap, `третья слабее на ${Math.round((near.avg[0] / near.avg[2] - 1) * 100)}%`);
  assert.notEqual(near.pairs[1][0], near.pairs[0][0]);
  // третья гильдия подходит по общему допуску (maxGap), но дальше порога замены: битва с ней была бы неравной —
  // пара двух равных гильдий повторяется
  const far = await run([[[1, 2, 3], 30], [[11, 12, 13], 30], [[21, 22, 23], 26]]);
  assert.ok(far.avg[0] / far.avg[2] > W.freshGap && far.avg[0] / far.avg[2] < W.maxGap, `третья слабее на ${Math.round((far.avg[0] / far.avg[2] - 1) * 100)}%`);
  assert.deepEqual([far.pairs[0].length, far.pairs[1][0], far.pairs[2][0]], [1, far.pairs[0][0], far.pairs[0][0]]);
  // гильдий одной силы только две: больше не с кем — пара повторяется (это лучше, чем боты)
  const { pairs: [q1, q2, q3] } = await run([[[1, 2, 3], 20], [[11, 12, 13], 20], [[31, 32, 33], 5]]);
  assert.deepEqual([q1.length, q2[0], q3[0]], [1, q1[0], q1[0]]);
  shift = 0;
});

test('гильдия ботов: бьют по расписанию внутри окна, не больше трёх раз по одному, счёт растёт со временем', async () => {
  const { db, call, guild, attack, war } = setup();
  setNow(MON + HOUR);
  const g1 = await guild([1, 2, 3], 'Одни', 25);
  setNow(TUE + 60e3);
  await call(1, 'me');
  let w = await war(1);
  assert.equal(w.them.bot, true);
  // боты «приходят» не все (botRate) — в этой проверке пусть бьют все
  const saved = W.botRate;
  W.botRate = 1;
  tx(db, () => { db.prepare('DELETE FROM guild_wars').run(); forceWar(db, g1, Date.now(), 47); });
  W.botRate = saved;
  w = await war(1);
  const plan = JSON.parse(db.prepare('SELECT data FROM guild_wars WHERE a_id = ?').get(g1).data).plan;
  assert.equal(plan.length, 3 * W.attacks);
  assert.ok(plan.every((p) => p.at > TUE && p.at < TUE + 48 * HOUR && p.by < 0 && [1, 2, 3].includes(p.to)));
  for (const id of [1, 2, 3]) assert.ok(plan.filter((p) => p.to === id).length <= W.perTarget);
  assert.equal(w.feed.length, 0, 'в первую минуту боты ещё не били');
  // атака по боту: его команда собрана заранее
  const bot = w.them.members[0];
  const res = await attack(1, bot.id);
  assert.equal(res.gwar.to, bot.nick);
  // к концу окна боты отбили все атаки
  setNow(TUE + 47 * HOUR - 60e3);
  w = await war(1);
  assert.equal(w.feed.filter((x) => !x.us).length + w.feed.filter((x) => x.us).length, Math.min(8, 3 * W.attacks + 1));
  const d = JSON.parse(db.prepare('SELECT data FROM guild_wars WHERE a_id = ?').get(g1).data);
  assert.equal(d.plan.length, 0);
  assert.equal(d.attacks.filter((a) => a.s === 'B').length, 3 * W.attacks);
  assert.ok(d.attacks.filter((a) => a.s === 'B').every((a) => a.pts >= 0 && a.pts <= 8));
  // битву начали в TUE + 1 мин и ещё несколько миллисекунд — конец с запасом, а не впритык
  setNow(TUE + 47 * HOUR + 5 * 60e3);
  await call(1, 'me');
  w = await war(1);
  assert.ok(['win', 'loss', 'draw'].includes(w.result));
  assert.ok((await call(1, 'guild/war/claim')).ok);
  // а с обычным шансом часть атак боты пропускают: за много битв — около botRate
  let n = 0;
  for (let k = 0; k < 40; k++) {
    tx(db, () => { db.prepare('DELETE FROM guild_wars').run(); forceWar(db, g1, Date.now()); });
    n += JSON.parse(db.prepare('SELECT data FROM guild_wars WHERE a_id = ?').get(g1).data).plan.length;
  }
  assert.ok(n > 40 * 6 * (W.botRate - 0.15) && n < 40 * 6 * Math.min(1, W.botRate + 0.15), `боты сделали ${n} атак из ${40 * 6}`);
  shift = 0;
});

test('закрытый тест: без ключа «битвы, сундук и лавка» запросов нет, а по расписанию битвы не начинаются', async () => {
  const { db, call, guild } = setup({}, { betaGate: true });
  setNow(MON + HOUR);
  await call(OWNER, 'me');
  // гильдии открыты всем, часть «г» — только тестерам
  assert.ok((await call(OWNER, 'admin/beta/open', { key: 'guild', open: true })).ok);
  const g1 = await guild([1, 2, 3], 'Первые', 20);
  await guild([11, 12, 13], 'Вторые', 20);
  setNow(TUE + 60e3);
  let me = (await call(1, 'me')).me;
  assert.equal(me.features.gwar, false);
  assert.equal(me.guild.war, undefined);
  assert.equal(me.guild.chest, undefined);
  for (const name of ['guild/war', 'guild/loot', 'guild/war/claim', 'guild/chest/claim']) assert.match((await call(1, name)).error, /пока открыты не всем/, name);
  assert.match((await call(1, 'guild/war/attack', { to: 11 })).error, /пока открыты не всем/);
  assert.match((await call(1, 'guild/shop/buy', { i: 0 })).error, /пока открыты не всем/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_wars').get().n, 0, 'окно расписания не собрано');
  // тестеру раздел открыт; битву его гильдии начинает админ — против ботов, даже если в гильдии меньше трёх
  assert.ok((await call(OWNER, 'admin/beta/add', { id: 1 })).data.text);
  assert.equal((await call(1, 'guild/war')).data.war, null);
  let r = await call(OWNER, 'admin/grant', { to: 1, kind: 'gwar' });
  assert.ok(r.ok, r.error);
  assert.match((await call(OWNER, 'admin/grant', { to: 1, kind: 'gwar' })).error, /битва уже идёт/);
  const w = (await call(1, 'guild/war')).data.war;
  assert.deepEqual([w.active, w.them.bot, w.me.left], [true, true, W.attacks]);
  assert.equal(db.prepare('SELECT slot FROM guild_wars').get().slot, 0, 'вне расписания');
  // «закончить сейчас» — итог сразу
  r = await call(OWNER, 'admin/grant', { to: 1, kind: 'gwarend' });
  assert.ok(r.ok, r.error);
  assert.equal((await call(1, 'guild/war')).data.war.active, false);
  assert.match((await call(OWNER, 'admin/grant', { to: 1, kind: 'gwarend' })).error, /сейчас не идёт/);
  // открыли всем — следующее окно собирается само
  assert.ok((await call(OWNER, 'admin/beta/open', { key: 'gwar', open: true })).ok);
  setNow(FRI + 60e3);
  await call(11, 'me');
  assert.equal((await call(11, 'guild/war')).data.war.them.name, 'Первые');
  assert.equal(guildRow(db, g1).name, 'Первые');
  shift = 0;
});

test('сундук недели: копится очками гильдии, открывается в следующую неделю тем, кто принёс от 20 очков', async () => {
  const { db, call, guild } = setup();
  setNow(MON + HOUR);
  const g = await guild([1, 2, 3], 'Сундук', 20);
  const C = GUILD.chest;
  let v = (await call(1, 'guild/loot')).data;
  assert.deepEqual([v.chest.pts, v.chest.mine, v.chest.tier, v.chest.last], [0, 0, 0, null]);
  assert.deepEqual(v.chest.tiers, C.tiers);
  assert.equal(v.chest.endsAt, MON + 7 * DAY);
  // неделя: первый принёс 300, второй 19, третий 200 — гильдия на третьей ступени (500)
  tx(db, () => { addGuildXp(db, g, 1, 300); addGuildXp(db, g, 2, 19); addGuildXp(db, g, 3, 200); });
  v = (await call(2, 'guild/loot')).data;
  assert.deepEqual([v.chest.pts, v.chest.mine, v.chest.tier], [519, 19, 3]);
  assert.match((await call(1, 'guild/chest/claim')).error, /Сундука за прошлую неделю нет/, 'эта неделя ещё идёт');
  assert.equal((await call(1, 'me')).me.guild.chest, false);
  // понедельник: сундук прошлой недели
  setNow(MON + 7 * DAY + HOUR);
  v = (await call(1, 'guild/loot')).data;
  assert.deepEqual([v.chest.pts, v.chest.mine], [0, 0], 'новая неделя — с нуля');
  assert.deepEqual(v.chest.last, { tier: 3, pts: 519, mine: 300, tokens: C.tokens[2], item: true, claimed: false });
  assert.equal((await call(2, 'guild/loot')).data.chest.last, null, '19 очков — мало');
  assert.match((await call(2, 'guild/chest/claim')).error, /Сундука за прошлую неделю нет/);
  assert.equal((await call(1, 'me')).me.guild.chest, true);
  // очки новой недели прошлую не затирают
  tx(db, () => { addGuildXp(db, g, 1, 5); addGuildXp(db, g, 3, 7); });
  v = (await call(3, 'guild/loot')).data;
  assert.deepEqual([v.chest.pts, v.chest.mine, v.chest.last.mine, v.chest.last.pts], [12, 7, 200, 519]);
  const u0 = loadUser(db, 1);
  let r = await call(1, 'guild/chest/claim');
  assert.ok(r.ok, r.error);
  assert.deepEqual([r.data.chest.tier, r.data.chest.tokens], [3, C.tokens[2]]);
  assert.equal(r.data.chest.item.q, 1, 'на третьей ступени вещь +4%');
  assert.equal(r.me.gtok, tokensOf(u0) + C.tokens[2]);
  assert.equal(r.me.items.n, itemsView(u0).n + 1);
  assert.equal(r.me.guild.chest, false);
  assert.match((await call(1, 'guild/chest/claim')).error, /уже открыт/);
  assert.equal((await call(1, 'guild/loot')).data.chest.last.claimed, true);
  assert.ok((await call(3, 'guild/chest/claim')).ok, 'второй участник со своими 200 очками');
  // через неделю неоткрытый сундук сгорает, а «прошлой» становится новая неделя (12 очков — ступени нет)
  setNow(MON + 14 * DAY + HOUR);
  assert.equal((await call(1, 'guild/loot')).data.chest.last, null);
  shift = 0;
});

test('сундук богаче с 4-го и 7-го уровня гильдии; пятая ступень; «закрыть неделю» из админки', async () => {
  const { db, call, guild } = setup();
  setNow(MON + HOUR);
  const g = await guild([1, 2, 3], 'Богатые', 20);
  const C = GUILD.chest;
  await call(OWNER, 'me');
  tx(db, () => { addGuildXp(db, g, 1, 1300); });
  let v = (await call(1, 'guild/loot')).data;
  assert.equal(v.chest.tier, 5);
  assert.deepEqual(v.chest.tokens, C.tokens, 'до 4-го уровня — без надбавки');
  // админка: неделя закрывается сейчас
  let r = await call(OWNER, 'admin/grant', { to: 1, kind: 'gweek' });
  assert.ok(r.ok, r.error);
  assert.match(r.data.text, /1\s?300 очков/);
  v = (await call(1, 'guild/loot')).data;
  assert.deepEqual([v.chest.pts, v.chest.last.tier, v.chest.last.tokens, v.chest.last.claimed], [0, 5, C.tokens[4], false]);
  r = await call(1, 'guild/chest/claim');
  assert.deepEqual([r.data.chest.tier, r.data.chest.tokens], [5, C.tokens[4]]);
  assert.ok(r.data.chest.item.q >= 1 && r.data.chest.item.q <= 2);
  // 4-й уровень гильдии (5 000 опыта): жетонов на четверть больше; 7-й (12 000) — в полтора раза
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[3]); });
  assert.equal(guildRow(db, g).level >= 4, true);
  v = (await call(1, 'guild/loot')).data;
  assert.deepEqual(v.chest.tokens, C.tokens.map((n) => Math.round(n * 1.25)));
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[6]); });
  v = (await call(1, 'guild/loot')).data;
  assert.deepEqual(v.chest.tokens, C.tokens.map((n) => Math.round(n * 1.5)));
  // очки от имени игрока: опыт гильдии, вклад участника и очки недели — после «закрыть неделю» сундук его
  r = await call(OWNER, 'admin/grant', { to: 3, kind: 'gpts', n: 260 });
  assert.ok(r.ok, r.error);
  {
    const row = db.prepare('SELECT wxp, xp FROM guild_members WHERE user_id = 3').get();
    assert.ok(row.wxp >= 260 && row.xp >= 260, 'очки записаны участнику');
    assert.ok((await call(OWNER, 'admin/grant', { to: 3, kind: 'gweek' })).ok);
    const last = (await call(3, 'guild/loot')).data.chest.last;
    assert.ok(last && !last.claimed && last.tier >= 2 && last.mine >= 260, 'сундук прошлой недели ждёт игрока');
    assert.ok((await call(3, 'guild/chest/claim')).ok);
  }
  // жетоны из админки: выдать и снять не ниже нуля
  r = await call(OWNER, 'admin/grant', { to: 2, kind: 'gtok', n: 700 });
  assert.equal(r.data.text, '+700 жетонов гильдии');
  assert.equal(loadUser(db, 2).gtok, 700);
  r = await call(OWNER, 'admin/grant', { to: 2, kind: 'gtok', n: -5000 });
  assert.equal(loadUser(db, 2).gtok, 0);
  shift = 0;
});

test('лавка гильдии: со 2-го уровня, места по уровням, вещь за жетоны — раз в неделю с места', async () => {
  const { db, call, edit, guild } = setup();
  setNow(MON + HOUR);
  const g = await guild([1, 2, 3], 'Лавка', 20);
  const SH = GUILD.shop;
  let v = (await call(1, 'guild/loot')).data.shop;
  assert.equal(v.open, false);
  assert.deepEqual(v.places.map((p) => [p.level, p.q, p.price, p.open]), SH.places.map((lv, i) => [lv, SH.q[i], SH.price[SH.q[i] - 1], false]));
  assert.equal(new Set(v.places.map((p) => p.kind)).size, 4, 'на четырёх местах — четыре разных вида');
  assert.match((await call(1, 'guild/shop/buy', { i: 0 })).error, /откроется на 2-м уровне гильдии/);
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[2]); }); // 3-й уровень: открыты два места
  v = (await call(1, 'guild/loot')).data.shop;
  assert.deepEqual(v.places.map((p) => p.open), [true, true, false, false]);
  assert.match((await call(1, 'guild/shop/buy', { i: 0 })).error, /Не хватает жетонов/);
  edit(1, (u) => { u.gtok = 450; });
  for (const i of [undefined, null, '0', [0], 0.5, -1, 4, NaN, {}]) assert.match((await call(1, 'guild/shop/buy', { i })).error, /Нет такого места/, JSON.stringify(i));
  assert.match((await call(1, 'guild/shop/buy', { i: 2 })).error, /откроется на 5-м уровне/);
  const items0 = itemsView(loadUser(db, 1));
  let r = await call(1, 'guild/shop/buy', { i: 0 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.bought, { i: 0, kind: v.places[0].kind, q: 1, price: SH.price[0] });
  assert.equal(r.me.gtok, 450 - SH.price[0]);
  assert.equal(r.me.items.have[v.places[0].kind][0], items0.have[v.places[0].kind][0] + 1);
  assert.match((await call(1, 'guild/shop/buy', { i: 0 })).error, /уже куплена/);
  assert.equal((await call(1, 'guild/loot')).data.shop.places[0].bought, true);
  assert.ok((await call(1, 'guild/shop/buy', { i: 1 })).ok, 'второе место — отдельная покупка');
  assert.match((await call(1, 'guild/shop/buy', { i: 1 })).error, /уже куплена/);
  assert.equal(loadUser(db, 1).gtok, 50);
  // у другого игрока свои покупки
  assert.equal((await call(2, 'guild/loot')).data.shop.places[0].bought, false);
  // новая неделя: можно снова
  setNow(MON + 7 * DAY + HOUR);
  edit(1, (u) => { u.gtok = 200; });
  v = (await call(1, 'guild/loot')).data.shop;
  assert.equal(v.places[0].bought, false);
  assert.equal(v.endsAt, MON + 14 * DAY);
  assert.ok((await call(1, 'guild/shop/buy', { i: 0 })).ok);
  // 8-й уровень: четвёртое место — вещь +7%
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[7]); });
  edit(1, (u) => { u.gtok = 500; });
  r = await call(1, 'guild/shop/buy', { i: 3 });
  assert.deepEqual([r.data.bought.q, r.data.bought.price], [2, SH.price[1]]);
  // вышел из гильдии — жетоны остаются, лавки нет
  edit(2, (u) => { u.gtok = 300; });
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.equal((await call(2, 'me')).me.gtok, 300);
  assert.match((await call(2, 'guild/shop/buy', { i: 0 })).error, /Ты не в гильдии/);
  shift = 0;
});

test('украшения за уровень гильдии: рамка с 9-го, титул «Легенда гильдии» с 10-го — остаются у участника', async () => {
  const { db, call, guild } = setup();
  const g = await guild([1, 2], 'Легенды', 20);
  let me = (await call(1, 'me')).me;
  assert.equal(me.profile.frames.includes(GUILD.frame.id), false);
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[8]); });
  await call(1, 'guild');
  me = (await call(1, 'me')).me;
  assert.equal(me.profile.frames.includes('guild'), true);
  assert.equal(me.profile.titles.includes(GUILD.title.id), false);
  assert.ok((await call(1, 'profile', { frame: 'guild' })).ok, 'рамку можно надеть');
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[9]); });
  await call(2, 'guild');
  me = (await call(2, 'me')).me;
  assert.equal(me.profile.titles.includes('guildLegend'), true);
  assert.equal(me.profile.titleNames.guildLegend, TITLES.guildLegend);
  assert.equal(me.profile.frames.includes('guild'), true);
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.equal((await call(2, 'me')).me.profile.titles.includes('guildLegend'), true, 'вышел — титул остался');
  assert.equal(guildRow(db, g).level, 10);
});

test('полный сброс игрока: жетонов и покупок лавки нет; его атаки в битве остаются в счёте гильдии', async () => {
  const { db, call, edit, guild, attack, war } = setup();
  setNow(MON + HOUR);
  await guild([1, 2, 3], 'Первые', 30);
  await guild([11, 12, 13], 'Вторые', 30);
  setNow(TUE + 60e3);
  await call(1, 'me');
  edit(1, (u) => { u.gtok = 900; u.gshop = { week: weekKey(Date.now()), got: [0] }; for (const c of u.team.ids) Object.assign(u.cards[c], { lv: 50, st: 5 }); recalcPower(u); });
  edit(11, (u) => { for (const c of u.team.ids) Object.assign(u.cards[c], { lv: 1, st: 1 }); recalcPower(u); });
  assert.equal((await attack(1, 11)).gwar.pts, 8);
  tx(db, () => resetPlayer(db, 1, 'bk', Date.now()));
  const u = loadUser(db, 1);
  assert.equal(u.gtok, undefined);
  assert.equal(u.gshop, undefined);
  assert.equal(memberOf(db, 1), null);
  assert.equal((await call(1, 'me')).me.gtok, 0);
  assert.equal((await war(2)).us.score, 8, 'очки сброшенного остались гильдии');
  // сброшенного можно атаковать: у него снова стартовая команда
  assert.ok((await call(11, 'guild/war/attack', { to: 1 })).ok);
  assert.equal(getMeta(db, 'gwar_slot') > 0, true);
  // warTick без игрока запроса (как из админки) не падает
  tx(db, () => warTick(db, Date.now()));
  assert.equal(matchRating(teamUnits(loadUser(db, 1)), loadUser(db, 1).team.captain) > 0, true);
  assert.ok(POOL_ALL.length > 0 && CARD);
  shift = 0;
});
