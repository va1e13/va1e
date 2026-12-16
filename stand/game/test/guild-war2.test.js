// Битва гильдий, вторая пачка разбора вкладки «Битва» (19.11.2026, хозяин игры: «1 2 3 5 6 7 8 9 11 12 13 14»): разведка
// перед атакой (guild/war/scout), атака слотом команды, кто сейчас бьёт кого, защита, весь ход битвы, смотреть атаку
// своего (guild/war/watch), бот сам зовёт в битву (начало и finalHours до конца), счёт битв гильдии и состав следующей.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, BATTLE, weekStart } from '../server/config.js';
import { CARD, POOL_ALL, beauty } from '../server/cards.js';
import { setData } from '../server/game/guild.js';
import { unlockCard, recalcPower } from '../server/game/user.js';
import { forceWar } from '../server/game/guild-war.js';

const OWNER = 9001, W = GUILD.war, HOUR = 3600e3, DAY = 86400e3;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const setNow = (t) => { shift = t - real(); };
const MON = weekStart(real()) + 14 * DAY;
const TUE = MON + DAY + 12 * HOUR;
const byId = (a, b) => a - b;

function setup(opts = {}) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, ...opts });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => tx(db, () => { const u = loadUser(db, id); fn(u); saveUser(db, u); });
  const level = (id, lv) => edit(id, (u) => { for (const c of u.team.ids) Object.assign(u.cards[c], { lv, st: Math.max(1, Math.ceil(lv / 10)) }); recalcPower(u); });
  const mk = async (id, lv = 10) => {
    await call(id, 'me');
    edit(id, (u) => {
      u.level = 10; u.iskry = 50000; u.tutorial.done = true; u.stats.battles = 10;
      for (const c of u.team.ids) Object.assign(u.cards[c], { lv, st: Math.max(1, Math.ceil(lv / 10)) });
      recalcPower(u);
    });
  };
  const guild = async (ids, name, lv = 10) => {
    for (const id of ids) await mk(id, lv);
    const r = await call(ids[0], 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
    return r.data.created;
  };
  const act = async (uid, battleId) => {
    const r = await call(uid, 'battle/act', { battleId, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
    return r.data;
  };
  const play = async (uid) => {
    for (let k = 0; k < 80; k++) {
      const b = (await call(uid, 'battle/current')).data;
      if (!b) return null;
      if (b.result) return b.result;
      const r = await act(uid, b.id);
      if (r.result) return r.result;
    }
    assert.fail('бой не закончился');
  };
  const attack = async (uid, to, slot) => { const r = await call(uid, 'guild/war/attack', { to, ...(slot === undefined ? {} : { slot }) }); assert.ok(r.ok, r.error); return play(uid); };
  const war = async (uid) => (await call(uid, 'guild/war')).data.war;
  const nick = (id) => loadUser(db, id).nick;
  return { db, call, edit, level, guild, act, play, attack, war, nick };
}

// две гильдии по трое в битве друг с другом (началась во вторник 12:01): у игрока 1 сильная команда, у 11 и 12 — слабые
async function twoGuilds(t) {
  setNow(MON + HOUR);
  const g1 = await t.guild([1, 2, 3], 'Первые', 30);
  const g2 = await t.guild([11, 12, 13], 'Вторые', 30);
  setNow(TUE + 60e3);
  await t.call(1, 'me');
  t.level(1, 50);
  t.level(11, 1);
  t.level(12, 1);
  return { g1, g2 };
}

test('разведка: команда соперника перед атакой — у игрока основная сейчас, у бота своя; кто из наших уже бил и чем', async () => {
  const t = setup();
  const { db, call, attack, war, nick } = t;
  setNow(MON + HOUR);
  await t.guild([1, 2, 3], 'Первые', 30);
  await t.guild([11, 12, 13], 'Вторые', 30);
  assert.match((await call(1, 'guild/war/scout', { to: 11 })).error, /Битва сейчас не идёт/);
  setNow(TUE + 60e3);
  await call(1, 'me');
  t.level(1, 50);
  t.level(11, 1);
  for (const to of [undefined, null, '11', [11], 11.5, 999, 1, 2]) assert.equal((await call(1, 'guild/war/scout', { to })).ok, false, `to = ${JSON.stringify(to)}`);
  const s = (await call(1, 'guild/war/scout', { to: 11 })).data;
  const p = loadUser(db, 11);
  assert.deepEqual(s.team.map((x) => x.id), p.team.ids, 'основная команда соперника');
  assert.equal(s.captain, p.team.captain);
  assert.ok(s.team.every((x) => x.level === 1 && x.stars === 1 && x.beauty === Math.round(beauty(CARD[x.id], 1, 1))), 'Красота — по уровню и звёздам');
  assert.ok(s.power > 0);
  // кто уже бил: после атаки игрока 1 — видят все в гильдии
  await attack(1, 11);
  const t11 = (await war(2)).them.members.find((x) => x.id === 11);
  assert.deepEqual(t11.by, [{ nick: nick(1), pts: 8, win: true }]);
  assert.equal(t11.live, null);
  // соперник-бот: его собственная команда из данных битвы
  const g3 = await t.guild([21, 22, 23], 'Одни', 10);
  tx(db, () => { forceWar(db, g3, Date.now()); });
  const bots = JSON.parse(db.prepare('SELECT data FROM guild_wars WHERE a_id = ?').get(g3).data).B.members;
  const sb = (await call(21, 'guild/war/scout', { to: bots[0].id })).data;
  assert.deepEqual(sb.team.map((x) => x.id), bots[0].team.map((x) => x.id));
  assert.equal(sb.captain, bots[0].captain);
  assert.equal(sb.power, bots[0].power);
  shift = 0;
});

test('атака слотом команды: бой идёт этим составом, слот запоминается, защищает основная; пустой, чужой или неполный слот — отказ', async () => {
  const t = setup();
  const { db, call, edit, play } = t;
  await twoGuilds(t);
  const main = loadUser(db, 1).team.ids;
  const extra = POOL_ALL.filter((c) => !main.includes(c.id)).slice(0, 5).map((c) => c.id);
  edit(1, (u) => { for (const id of extra) unlockCard(u, id); });
  assert.ok((await call(1, 'team/slot', { slot: 2, ids: extra, captain: extra[1] })).ok);
  assert.equal((await call(1, 'guild/war')).data.slot, null, 'слотом ещё не бил');
  for (const slot of [7, -1, '2', 1.5, 4]) assert.equal((await call(1, 'guild/war/attack', { to: 11, slot })).ok, false, `slot = ${JSON.stringify(slot)}`);
  assert.match((await call(1, 'guild/war/attack', { to: 11, slot: 4 })).error, /слот команды пуст/);
  const r = await call(1, 'guild/war/attack', { to: 11, slot: 2 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.state.sides.A.units.map((x) => x.id), extra, 'в бою — состав слота');
  assert.equal(r.data.state.sides.A.units.find((x) => x.captain)?.id, extra[1], 'капитан — слота');
  assert.equal(r.data.opp.myPower, (await call(1, 'me')).me.slots[2].power, 'своя сила — слота');
  assert.equal((await call(1, 'guild/war')).data.slot, 2, 'слот запомнен');
  await play(1);
  // защищает основная команда
  const d = await call(11, 'guild/war/attack', { to: 1 });
  assert.deepEqual(d.data.state.sides.B.units.map((x) => x.id), main);
  await play(11);
  // в слоте тянки больше нет — атака им не начинается
  edit(1, (u) => { delete u.cards[extra[0]]; });
  assert.match((await call(1, 'guild/war/attack', { to: 12, slot: 2 })).error, /не хватает тянок/);
  // без слота — основная, как раньше
  const m = await call(1, 'guild/war/attack', { to: 12 });
  assert.ok(m.ok, m.error);
  assert.deepEqual(m.data.state.sides.A.units.map((x) => x.id), main);
  shift = 0;
});

test('вид битвы: кто сейчас бьёт кого (live), защита участников (def), весь ход битвы (log)', async () => {
  const t = setup();
  const { call, play, attack, war, nick } = t;
  await twoGuilds(t);
  const live = await call(1, 'guild/war/attack', { to: 11 });
  assert.ok(live.ok, live.error);
  const w2 = await war(2);
  assert.deepEqual(w2.them.members.find((x) => x.id === 11).live, { nick: nick(1), me: false, bid: live.data.id }, 'бой видят все — с номером, чтобы смотреть');
  assert.deepEqual(w2.us.members.find((x) => x.id === 1).live, { nick: nick(1), me: false, bid: live.data.id });
  assert.equal(w2.them.members.find((x) => x.id === 12).live, null);
  let w1 = await war(1);
  assert.deepEqual(w1.them.members.find((x) => x.id === 11).live, { nick: nick(1), me: true }, 'своему — без номера: «Вернуться в бой»');
  assert.equal(w1.us.members.find((x) => x.id === 1).live, null);
  assert.equal(w1.log.length, 0, 'идущая атака в ходе битвы не считается');
  await play(1);
  // защита: слабый 11 атакует сильного 1 и проигрывает — у игрока 1 отбито 1 из 1, у 11 (его бил игрок 1) — 0 из 1
  const lost = await attack(11, 1);
  assert.equal(lost.win, false);
  w1 = await war(1);
  assert.deepEqual(w1.me.def, { n: 1, held: 1 });
  assert.deepEqual(w1.us.members.find((x) => x.id === 1).def, { n: 1, held: 1 });
  assert.deepEqual(w1.us.members.find((x) => x.id === 2).def, { n: 0, held: 0 });
  assert.deepEqual((await war(11)).me.def, { n: 1, held: 0 });
  // весь ход битвы — обе атаки по времени, со своей стороны и чужой, выбитые и победа
  assert.deepEqual(w1.log.map((a) => [a.us, a.by, a.to, a.pts, a.kos, a.win]),
    [[true, nick(1), nick(11), 8, 5, true], [false, nick(11), nick(1), lost.gwar.pts, lost.gwar.kos, false]]);
  assert.deepEqual((await war(11)).log.map((a) => a.us), [false, true], 'у соперника — наоборот');
  assert.deepEqual(w1.log.map((a) => [a.byId, a.toId]), [[1, 11], [11, 1]], 'номера участников — для ав в ленте');
  shift = 0;
});

test('смотреть атаку своего: ход боя опросом с номера, только своя гильдия и не сам атакующий; бой кончился — итог', async () => {
  const t = setup();
  const { db, call, act, nick } = t;
  await twoGuilds(t);
  const b = (await call(1, 'guild/war/attack', { to: 11 })).data;
  assert.match((await call(1, 'guild/war/watch', { bid: b.id })).error, /Это твой бой/);
  assert.match((await call(11, 'guild/war/watch', { bid: b.id })).error, /Боя уже нет/, 'соперники атаку не смотрят');
  for (const bid of ['nope', undefined, null, 5]) assert.match((await call(2, 'guild/war/watch', { bid })).error, /Боя уже нет/);
  let v = (await call(2, 'guild/war/watch', { bid: b.id })).data;
  assert.deepEqual([v.events.length, v.result, v.host.id, v.watch.a, v.watch.b], [0, null, 1, [nick(1)], [nick(11)]]);
  assert.equal(v.opp.kind, 'gwar');
  // атакующий ходит — зритель получает те же события с того номера, что видел
  let seq = v.seq;
  const r = await act(1, b.id);
  v = (await call(2, 'guild/war/watch', { bid: b.id, since: seq })).data;
  assert.deepEqual(v.events, r.events);
  assert.equal(v.seq, seq + r.events.length);
  seq = v.seq;
  // до конца боя: каждый ход зритель видит целиком, последний — и после конца боя
  let res = null;
  for (let k = 0; k < 80 && !res; k++) {
    const x = await act(1, b.id);
    res = x.result;
    v = (await call(2, 'guild/war/watch', { bid: b.id, since: seq })).data;
    assert.deepEqual(v.events, x.events);
    seq = v.seq;
  }
  assert.ok(res, 'бой закончился');
  assert.equal(v.result.win, true);
  assert.equal(v.result.gwar.pts, 8);
  // законченный бой хранит только последние события; опрос со старого номера — с первого оставшегося
  const meta = JSON.parse(db.prepare('SELECT meta FROM battles WHERE id = ?').get(b.id).meta);
  assert.equal(meta.logBase + meta.log.length, seq);
  assert.ok(meta.log.length < seq);
  const old = (await call(2, 'guild/war/watch', { bid: b.id, since: 0 })).data;
  assert.deepEqual([old.events.length, old.seq], [meta.log.length, seq]);
  shift = 0;
});

test('смотреть брошенную атаку: время хода вышло — за атакующего ходит ИИ, его запись сохраняется', async () => {
  const t = setup();
  const { db, call } = t;
  await twoGuilds(t);
  const b = (await call(1, 'guild/war/attack', { to: 11 })).data;
  const seq = (await call(2, 'guild/war/watch', { bid: b.id })).data.seq;
  const xp = loadUser(db, 1).xp;
  setNow(TUE + 60e3 + 30 * (BATTLE.turnSeconds + BATTLE.serverGraceSeconds) * 1000);
  const v = (await call(2, 'guild/war/watch', { bid: b.id, since: seq })).data;
  assert.ok(v.events.length > 0, 'ИИ сходил за атакующего');
  assert.ok(v.result, 'и довёл бой до конца');
  assert.ok(loadUser(db, 1).xp > xp, 'итог боя записан атакующему');
  assert.equal(JSON.parse(db.prepare('SELECT data FROM guild_wars LIMIT 1').get().data).attacks[0].pts, v.result.gwar.pts, 'очки — в битву');
  shift = 0;
});

test('бот зовёт в битву: в начале — всем из состава, за finalHours до конца — у кого остались атаки, раз за битву', async () => {
  const notes = [];
  const t = setup({ notify: { event: (id, kind, text, now, opts) => notes.push({ id, kind, text, opts }) } });
  const { db, call, attack } = t;
  setNow(MON + HOUR);
  await t.guild([1, 2, 3], 'Первые', 30);
  await t.guild([11, 12, 13], 'Вторые', 30);
  notes.length = 0;
  setNow(TUE + 60e3);
  await call(1, 'me');
  const start = notes.filter((n) => n.kind === 'gwstart');
  assert.deepEqual(start.map((n) => n.id).sort(byId), [1, 2, 3, 11, 12, 13]);
  assert.equal(start.find((n) => n.id === 1).text, `Битва гильдий началась — против «Вторые». Атак у тебя: ${W.attacks}, до конца ${W.hours} ч`);
  assert.equal(start.find((n) => n.id === 11).text, `Битва гильдий началась — против «Первые». Атак у тебя: ${W.attacks}, до конца ${W.hours} ч`);
  assert.ok(start.every((n) => n.opts.offline === GUILD.chat.onlineMs && n.opts.guild), 'тем, кого нет в игре, с выключателем гильдии');
  t.level(1, 50);
  t.level(11, 1);
  t.level(12, 1);
  await attack(1, 11);
  await attack(1, 12);
  notes.length = 0;
  setNow(TUE + (W.hours - W.finalHours - 1) * HOUR);
  await call(2, 'me');
  assert.equal(notes.length, 0, 'раньше finalHours — молчит');
  setNow(TUE + (W.hours - W.finalHours) * HOUR + 60e3);
  await call(2, 'me');
  const fin = notes.filter((n) => n.kind === 'gwend');
  assert.deepEqual(fin.map((n) => n.id).sort(byId), [2, 3, 11, 12, 13], 'у игрока 1 атак не осталось — ему нет');
  assert.equal(fin.find((n) => n.id === 2).text, `До конца битвы гильдий ${W.finalHours} ч — у тебя осталось атак: ${W.attacks}`);
  notes.length = 0;
  setNow(TUE + (W.hours - 2) * HOUR);
  await call(3, 'me');
  await call(12, 'guild/war');
  assert.equal(notes.length, 0, 'раз за битву');
  // короткая битва из админки (на 6 ч) — без напоминания перед концом
  const g3 = await t.guild([21, 22, 23], 'Одни', 10);
  tx(db, () => { forceWar(db, g3, Date.now(), W.finalHours); });
  notes.length = 0;
  setNow(Date.now() + HOUR);
  await call(21, 'me');
  assert.equal(notes.filter((n) => n.kind === 'gwend').length, 0);
  shift = 0;
});

test('между битвами: счёт битв гильдии (победы, поражения, серия, последние с лучшим) и кто попадёт в состав следующей', async () => {
  const t = setup();
  const { db, call, attack, nick } = t;
  setNow(MON + HOUR);
  const g1 = await t.guild([1, 2, 3, 4], 'Первые', 30);
  await t.guild([11, 12, 13], 'Вторые', 30);
  // прежняя битва — только в журнале гильдии (до 19.11.2026 счёта битв не было)
  tx(db, () => { setData(db, g1, (d) => { d.log = [...(d.log || []), { t: 'war', at: MON - DAY, r: 'loss', vs: 'Старые', a: 3, b: 9 }]; }); });
  let v = (await call(1, 'guild/war')).data;
  assert.deepEqual([v.hist.w, v.hist.l, v.hist.d, v.hist.s], [0, 1, 0, { r: 'loss', n: 1 }]);
  assert.deepEqual(v.hist.last.map((x) => [x.r, x.vs, x.a, x.b]), [['loss', 'Старые', 3, 9]]);
  assert.deepEqual(v.roster.map((x) => [x.id, x.on]), [[1, true], [2, true], [3, true], [4, true]]);
  assert.equal(v.roster[0].nick, nick(1));
  // игрок 4 давно не заходил — в состав следующей битвы не попадёт
  db.prepare('UPDATE users SET last_seen = ? WHERE id = 4').run(MON - 10 * DAY);
  setNow(TUE - HOUR);
  v = (await call(1, 'guild/war')).data;
  assert.equal(v.roster.find((x) => x.id === 4).on, false);
  setNow(TUE + 60e3);
  await call(1, 'me');
  v = (await call(1, 'guild/war')).data;
  assert.equal(v.roster, undefined, 'пока идёт битва — состава следующей нет');
  assert.equal(v.war.us.members.length, 3, 'игрок 4 не в составе');
  t.level(1, 50);
  t.level(11, 1);
  await attack(1, 11);
  setNow(TUE + W.hours * HOUR + 60e3);
  await call(1, 'me');
  v = (await call(1, 'guild/war')).data;
  assert.equal(v.war.result, 'win');
  assert.deepEqual([v.hist.w, v.hist.l, v.hist.d, v.hist.s], [1, 1, 0, { r: 'win', n: 1 }]);
  assert.deepEqual(v.hist.last.map((x) => [x.r, x.vs]), [['win', 'Вторые'], ['loss', 'Старые']]);
  assert.deepEqual(v.hist.last[0].mvp, { nick: nick(1), pts: 8 });
  assert.deepEqual([v.hist.last[0].a, v.hist.last[0].b], [v.war.us.score, v.war.them.score]);
  assert.ok(Array.isArray(v.roster), 'битва кончилась — снова виден состав следующей');
  const v2 = (await call(11, 'guild/war')).data;
  assert.deepEqual([v2.hist.w, v2.hist.l, v2.hist.s], [0, 1, { r: 'loss', n: 1 }]);
  assert.equal(v2.hist.last[0].mvp, null, 'у них никто не атаковал');
  shift = 0;
});
