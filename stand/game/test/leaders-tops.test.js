// «Лидеры», разделы 18.11.2026 (хозяин игры: «1 2 3 4 топ гильдий по уровню»): «Неделя» — победы на арене с понедельника,
// «Босс дня» — лучший результат против сегодняшнего босса (выше ступень, при равной — меньше ходов), «Гильдии» — по уровню
// (закрыты тем, кому гильдии не открыты), разовый перенос сегодняшних результатов из боёв (lbBackfill).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { BOSSES, GUILD, bossIndex } from '../server/config.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { lbBackfill } from '../server/game/social.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

function setup(betaGate = false) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' }, betaGate });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const veteran = async (uid) => { await call(uid, 'me'); edit(uid, (u) => { u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; u.stats.battles = 5; u.stats.island = 1; }); };
  return { db, call, edit, veteran };
}

// Довести бой до конца: проигравшей стороне — 1 Харизмы, дальше ходит ИИ (автоход без навыков) за обе стороны
async function finish(db, call, uid, battleId, win) {
  const b = loadBattle(db, uid);
  for (const x of b.state.sides[win ? 'B' : 'A'].units) x.hp = 1;
  if (b.meta.trial) {
    const q = b.state.sides.B.units[0];
    if (!win) q.maxHp = q.hp = 1e9; // босс не падает — бой проигран
    q.mirage = false; // морок съел бы последний удар
  }
  storeBattle(db, b, Date.now());
  let r = null;
  for (let k = 0; k < 40; k++) {
    r = await call(uid, 'battle/act', { battleId, action: { type: 'auto', plain: true } });
    if (!r.ok || r.data.result) break;
    const b2 = loadBattle(db, uid);
    if (b2?.meta.trial && win && b2.state.sides.B.units[0].mirage) { b2.state.sides.B.units[0].mirage = false; storeBattle(db, b2, Date.now()); }
  }
  return r;
}
const arenaWin = async (t, uid, win = true) => {
  const st = await t.call(uid, 'battle/start');
  assert.ok(st.ok, st.error);
  const r = await finish(t.db, t.call, uid, st.data.id, win);
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result.win, win);
};

// пять сильных открытых карт под правило дня
const Q = BOSSES[bossIndex(Date.now())];
function strongTeam(u) {
  const ok = (c) => (Q.rule.kind === 'only' ? c.style === Q.rule.style : Q.rule.kind === 'noMythic' ? c.rarity !== 'mythic' : true);
  const ids = POOL_ALL.filter(ok).slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
}
const bossWin = async (t, uid, step) => {
  const st = await t.call(uid, 'trials/start', { step });
  assert.ok(st.ok, st.error);
  const r = await finish(t.db, t.call, uid, st.data.id, true);
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result.win, true);
  return loadBattle(t.db, uid) || null;
};

test('«Неделя»: победы на арене с понедельника; поражения и дружеские бои не в счёт, место и сколько до места выше', async () => {
  const t = setup();
  for (const id of [1, 2, 3]) await t.veteran(id);
  await arenaWin(t, 1); await arenaWin(t, 1); await arenaWin(t, 1);
  await arenaWin(t, 2); await arenaWin(t, 2, false);
  await arenaWin(t, 3);
  const r = (await t.call(2, 'leaderboard', { kind: 'week' })).data;
  assert.equal(r.kind, 'week');
  assert.deepEqual(r.top.map((p) => [p.id, p.value]), [[1, 3], [2, 1], [3, 1]], 'при равных победах выше тот, кто набрал раньше');
  assert.equal(r.me.place, 2);
  assert.equal(r.me.value, 1);
  assert.equal(r.me.gap, 3, 'обойти 3 победы — нужно ещё 3');
  assert.equal(r.me.total, 3);
  assert.ok(r.endsAt > Date.now() && r.endsAt - Date.now() <= 7 * 864e5, 'обнулится в понедельник');
  assert.equal(new Date(r.endsAt + 3 * 3600e3).getUTCDay(), 1, 'понедельник по Москве');
  // дружеский бой (против команды друга) — не арена: в счёт недели не идёт
  await t.veteran(4);
  const now = Date.now();
  t.db.prepare('INSERT INTO friends (a, b, since) VALUES (?, ?, ?), (?, ?, ?)').run(4, 1, now, 1, 4, now);
  const fr = await t.call(4, 'friends/duel', { id: 1 });
  assert.ok(fr.ok, fr.error);
  const fin = await finish(t.db, t.call, 4, fr.data.id, true);
  assert.equal(fin.data.result.win, true);
  assert.equal(fin.data.result.friendly, true);
  const none = (await t.call(4, 'leaderboard', { kind: 'week' })).data.me;
  assert.equal(none.place, 0);
  assert.equal(none.value, 0);
});

test('«Босс дня»: лучший результат дня — выше ступень, при равной меньше ходов; худший не затирает лучший', async () => {
  const t = setup();
  for (const id of [1, 2]) { await t.veteran(id); t.edit(id, (u) => strongTeam(u)); }
  await bossWin(t, 1, 1);
  let r = (await t.call(1, 'leaderboard', { kind: 'boss' })).data;
  assert.equal(r.kind, 'boss');
  assert.deepEqual(r.boss, { id: Q.id, name: Q.name });
  assert.equal(r.top.length, 1);
  assert.equal(r.top[0].value, 1);
  assert.ok(r.top[0].turns >= 1, 'ходы записаны');
  assert.ok(r.endsAt > Date.now() && r.endsAt - Date.now() <= 864e5, 'смена в полночь');
  await bossWin(t, 1, 2); // вторая ступень открылась первой победой
  await bossWin(t, 2, 1);
  r = (await t.call(2, 'leaderboard', { kind: 'boss' })).data;
  assert.deepEqual(r.top.map((p) => [p.id, p.value]), [[1, 2], [2, 1]]);
  assert.equal(r.me.place, 2);
  assert.equal(r.me.total, 2);
  // ступень ниже не затирает лучшую; на равной — меньше ходов лучше (результат дня пишется прямо в таблицу)
  const row = t.db.prepare('SELECT step, turns FROM lb_boss WHERE user_id = 1').get();
  assert.equal(row.step, 2);
  t.db.prepare('UPDATE lb_boss SET turns = 99 WHERE user_id = 2').run();
  t.db.prepare('UPDATE lb_boss SET step = 1, turns = 3 WHERE user_id = 1').run();
  r = (await t.call(1, 'leaderboard', { kind: 'boss' })).data;
  assert.deepEqual(r.top.map((p) => p.id), [1, 2], 'на равной ступени — меньше ходов');
  assert.equal(r.top[0].turns, 3);
  // поражение в рейтинг не идёт
  await t.veteran(3);
  t.edit(3, (u) => strongTeam(u));
  const st = await t.call(3, 'trials/start', { step: 1 });
  assert.ok(st.ok, st.error);
  const lost = await finish(t.db, t.call, 3, st.data.id, false);
  assert.equal(lost.data.result.win, false);
  assert.equal((await t.call(3, 'leaderboard', { kind: 'boss' })).data.me.place, 0);
});

test('«Гильдии»: по уровню, при равном — по опыту; место своей гильдии; закрыто, кому гильдии не открыты', async () => {
  const t = setup();
  const mk = async (id) => { await t.call(id, 'me'); t.edit(id, (u) => { u.level = GUILD.createLevel; u.iskry = 10000; }); };
  const ids = {};
  for (const [uid, name] of [[1, 'Сакура'], [2, 'Луна'], [3, 'Звёзды']]) {
    await mk(uid);
    const r = await t.call(uid, 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    ids[name] = t.db.prepare('SELECT id FROM guilds WHERE name = ?').get(name).id;
  }
  t.db.prepare('UPDATE guilds SET level = ?, xp = ? WHERE id = ?').run(3, 500, ids['Луна']);
  t.db.prepare('UPDATE guilds SET level = ?, xp = ? WHERE id = ?').run(3, 900, ids['Звёзды']);
  t.db.prepare('UPDATE guilds SET level = ?, xp = ? WHERE id = ?').run(1, 40, ids['Сакура']);
  const r = (await t.call(2, 'leaderboard', { kind: 'guilds' })).data;
  assert.equal(r.kind, 'guilds');
  assert.deepEqual(r.top.map((g) => g.name), ['Звёзды', 'Луна', 'Сакура']);
  assert.equal(r.top[0].level, 3);
  assert.equal(r.top[0].count, 1);
  assert.equal(r.top[0].max, GUILD.max);
  assert.equal(typeof r.top[0].emblem, 'string');
  assert.equal(r.me.place, 2);
  assert.equal(r.me.id, ids['Луна']);
  assert.equal(r.me.total, 3);
  await t.call(9, 'me');
  assert.deepEqual((await t.call(9, 'leaderboard', { kind: 'guilds' })).data.me, { place: 0, total: 3 }, 'не в гильдии — своего места нет');
  // закрытый тест: тому, кому гильдии не открыты, топ гильдий не отдаётся
  const closed = setup(true);
  await closed.call(5, 'me');
  const no = await closed.call(5, 'leaderboard', { kind: 'guilds' });
  assert.equal(no.ok, false);
  assert.match(no.error, /Гильдии/);
});

test('перенос из боёв (первый запуск после выкладки): сегодняшние победы над боссом и победы недели', async () => {
  const t = setup();
  for (const id of [1, 2]) { await t.veteran(id); t.edit(id, (u) => strongTeam(u)); }
  await arenaWin(t, 1); await arenaWin(t, 1);
  await bossWin(t, 2, 1);
  const week = t.db.prepare('SELECT user_id, wins FROM lb_week ORDER BY user_id').all().map((x) => ({ ...x }));
  const boss = t.db.prepare('SELECT user_id, step, turns FROM lb_boss').all().map((x) => ({ ...x }));
  t.db.prepare('DELETE FROM lb_week').run();
  t.db.prepare('DELETE FROM lb_boss').run();
  assert.equal(lbBackfill(t.db), 3);
  assert.deepEqual(t.db.prepare('SELECT user_id, wins FROM lb_week ORDER BY user_id').all().map((x) => ({ ...x })), week);
  assert.deepEqual(t.db.prepare('SELECT user_id, step, turns FROM lb_boss').all().map((x) => ({ ...x })), boss);
  assert.equal(lbBackfill(t.db), 0, 'второй раз — ничего');
  setMeta(t.db, 'lb_backfill_v1', '');
});
