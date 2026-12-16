// Новогодний ивент «12 огней» (14.12.2026, server/game/newyear.js; числа — NEWYEAR в config.js). Хозяин игры утвердил план и
// сказал: «все 18 сделаем, начинай строить все». Здесь: огонь гирлянды загорается от сундука дня и одного из условий, один в
// день и не дальше открытых главой; снежинки за арену, задания и звёзды Бездны идут в Путь, купленные — нет; рулетка: шансы в
// сумме 100, гарант Основательницы на сотом вращении, повтор — в её звёзды, отказ без снежинок; вращения за звёзды копятся,
// возврат их снимает; рейд: бой с боссом недели, очки в общую шкалу, атаки в день, сундуки шкалы; подарки в гильдии — игрушки
// на ёлку, пределы дня; способность капитана — сила в бою и рейтинг подбора только во время ивента; наряды — купить, надеть,
// возврат снимает. Часы — подменные (Date.now): тест не зависит от того, когда его запускают.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue } from '../server/game/payments.js';
import { NEWYEAR, NY_FROM, NY_TO, NY_WEEKS, STARS_PACKS, BATTLE } from '../server/config.js';
import { POOL_ALL, CARD } from '../server/cards.js';
import { nyArena, nyAbyss, raidAtk } from '../server/game/newyear.js';
import { matchRating, unitOf } from '../server/game/user.js';
import { buildUnits, foeMult } from '../server/game/battle.js';
import { loadBattle } from '../server/game/arena.js';
import { SKINS } from '../public/cosmetics.js';

const NY = NEWYEAR, DAY = 86400e3, HOUR = 3600e3;
const realNow = Date.now;
const clock = (t) => { Date.now = () => t; };
test.after(() => { Date.now = realNow; });

function setup() {
  const db = openDb(':memory:');
  const calls = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const api = makeApi({ db, env: { DEV: '1', BOT_USERNAME: 'uwu_test_bot' }, bot });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const payload = (uid, pack) => JSON.stringify({ u: uid, p: pack });
  const pay = (uid, pack, charge) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: payload(uid, pack), telegram_payment_charge_id: charge, total_amount: STARS_PACKS.find((p) => p.id === pack).stars } } }, bot, Date.now());
  return { db, call, edit, pay, calls };
}
const ready = (u) => { u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; };
function cardsFor(u, n = 10, lv = 60, st = 5) {
  const ids = POOL_ALL.slice(0, n).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st, lv };
  u.team = { ids: ids.slice(0, 5), captain: ids[0] };
  return ids;
}
const at = (k, h = 10) => NY_WEEKS[k] + h * HOUR; // глава k (с нуля), h часов от её начала

test('числа ивента: даты, шансы рулетки, акции и их выгода', () => {
  assert.equal(new Date(NY_FROM).toISOString(), '2026-12-17T21:00:00.000Z', 'с 18.12.2026 00:00 МСК');
  assert.equal(new Date(NY_TO).toISOString(), '2027-01-14T21:00:00.000Z', 'до 15.01.2027 00:00 МСК');
  assert.equal(NY_WEEKS.length, 4);
  assert.equal(NY.garland.rewards.length, 12);
  assert.equal(NY.garland.snow.length, 12);
  // 15.12.2026, хозяин игры: «давай подымим награды кроме снежинок х5 кроме последней там сделай х4» — огни 1–11 ×5, 12-й ×4
  assert.equal(NY.garland.rewards[11].ticketsVerse, 100, '12-й огонь — 100 круток баннера (было 25, ×4)');
  assert.equal(NY.garland.rewards[6].ticketsVerse, 50, '7-й огонь — 50 круток баннера (было 10, ×5)');
  assert.deepEqual(NY.garland.snow, [60, 60, 60, 60, 60, 60, 150, 60, 60, 60, 60, 150], 'снежинки за огни — прежние');
  assert.equal(NY.garland.rewards[11].title, 'nyDawn');
  assert.equal(NY.garland.rewards[6].frame, 'look-ny', '7-й — рамка «Полночь»');
  // 15.12.2026, хозяин игры: «и давай в гирлянду добавим вместо повтор призов крутки рулетки», «вариант 1 ток на 1 число можно побольше вращений сделать» — огни 3, 5, 6, 8, 9 — по 3 вращения, открытки на 3-м, 6-м, 9-м — на месте
  for (const i of [2, 4, 5, 7, 8]) assert.equal(NY.garland.rewards[i].nyTickets, 3, `огонь ${i + 1} — 3 вращения`);
  assert.deepEqual([2, 5, 8, 11].map((i) => NY.garland.rewards[i].post), [0, 1, 2, 3], 'открытки — за 3-й, 6-й, 9-й и 12-й');
  assert.equal(NY.garland.rewards.reduce((s, r) => s + (r.iskry || 0), 0), 4000, 'искр за гирлянду — 4 000');
  // Путь Основательницы, 15.12.2026, хозяин игры: «давай сделаем в пути 1000 - 20 круток баннера 3000 - 5 вращений 5000 - оставим 6500 - 40 круток баннера 8000 оставим также»
  assert.deepEqual(NY.path.map((s) => [s.at, s.reward]), [[1000, { ticketsVerse: 20 }], [3000, { nyTickets: 5 }], [5000, { bg: 'ny' }],
    [6500, { ticketsVerse: 40 }], [8000, { card: 'founder-ny' }]]);
  const w = NY.roulette.prizes.reduce((s, p) => s + p.w, 0);
  assert.ok(Math.abs(w - 100) < 1e-9, `шансы рулетки в сумме 100 (${w})`);
  assert.equal(NY.roulette.prizes.find((p) => p.top).reward.card, 'founder-ny');
  // 15.12.2026, хозяин игры: «почему шанс на мифик 0.5 а на основательницу 1 надо поменять местами»
  assert.equal(NY.roulette.prizes.find((p) => p.id === 'founder').w, 0.5, 'Основательница — 0,5%');
  assert.equal(NY.roulette.prizes.find((p) => p.id === 'mythic').w, 1, 'Mythic целиком — 1%');
  assert.equal(STARS_PACKS.find((p) => p.id === 'ny-spin10').stars, 400, '10 вращений — 400 ⭐ (хозяин игры)');
  assert.equal(CARD['founder-ny'].boost, 1.15, '+15% силы (хозяин игры)');
  assert.equal(CARD['founder-ny'].verse, 'special');
  // каждая новогодняя акция выгоднее лучшего набора искр
  const best = Math.max(...STARS_PACKS.filter((p) => p.iskry && !p.once && !p.sub && !p.pass && !p.deal).map((p) => p.iskry / p.stars));
  for (const p of STARS_PACKS.filter((x) => x.id.startsWith('ny-') && x.deal)) {
    const x = packValue(p) / p.stars / best;
    assert.ok(x >= 2.5, `${p.id}: выгода ×${x.toFixed(2)}`);
    assert.ok(p.deal.from >= NY_FROM && p.deal.to <= NY_TO, `${p.id} — в дни ивента`);
  }
  // в каждую неделю — мешочек и ёлочный набор
  for (let k = 0; k < 4; k++) {
    assert.ok(STARS_PACKS.some((p) => p.id === `ny-bag-${k + 1}` && p.deal.from === NY_WEEKS[k]));
    assert.ok(STARS_PACKS.some((p) => p.id === `ny-set-${k + 1}` && p.deal.from === NY_WEEKS[k]));
  }
  for (const id of Object.keys(SKINS)) assert.ok(CARD[SKINS[id].card], `наряд ${id} — у тянки из состава`);
});

test('гирлянда: огонь — сундук дня и условие; один в день; не дальше открытых главой', async () => {
  const { call, edit } = setup();
  clock(NY_FROM - HOUR);
  await call(1, 'me');
  edit(1, (u) => { ready(u); cardsFor(u); });
  let me = (await call(1, 'me')).me;
  assert.equal(me.ny.on, false, 'до начала — анонс без ивента');
  clock(at(0));
  // сундук дня без условия — огня нет
  let r = await call(1, 'daily/box');
  assert.ok(r.ok, r.error);
  me = (await call(1, 'me')).me;
  assert.equal(me.ny.lit, 0);
  assert.equal(me.ny.cond.box, true);
  // победа на арене — огонь (бой на арене проверяем хуком: сам бой — в других тестах)
  edit(1, (x) => { const res = nyArena(x, { win: true, rewarded: true, gaveUp: false }, Date.now()); assert.equal(res.light.n, 1, 'первый огонь'); assert.equal(res.snow, NY.snow.arenaWin); });
  me = (await call(1, 'me')).me;
  assert.equal(me.ny.lit, 1);
  assert.equal(me.ny.today, true);
  assert.equal(me.ny.snow, NY.snow.arenaWin + NY.garland.snow[0]);
  assert.equal(me.ny.earned, me.ny.snow, 'заработанное — в Путь');
  // второй за тот же день — нет
  edit(1, (x) => { const res = nyArena(x, { win: true, rewarded: true, gaveUp: false }, Date.now()); assert.equal(res.light, undefined); });
  // новый день: сундук + три боя без сдачи (поражения) — огонь; сдача не в счёт
  clock(at(0, 34));
  await call(1, 'daily/box');
  edit(1, (x) => {
    nyArena(x, { win: false, rewarded: false, gaveUp: true }, Date.now());
    nyArena(x, { win: false, rewarded: false, gaveUp: false }, Date.now());
    assert.equal(nyArena(x, { win: false, rewarded: false, gaveUp: false }, Date.now()), null, 'два боя — ещё рано');
    assert.equal(nyArena(x, { win: false, rewarded: false, gaveUp: false }, Date.now()).light.n, 2, 'третий бой без сдачи — огонь');
  });
  // третий день — звезда Бездны
  clock(at(0, 58));
  await call(1, 'daily/box');
  edit(1, (x) => { const res = nyAbyss(x, 0b101, Date.now()); assert.equal(res.snow, NY.snow.abyssStar * 2, 'снежинки — за каждую новую звезду'); assert.equal(res.light.n, 3); });
  // четвёртый день той же главы — огни главы кончились (perWeek = 3)
  clock(at(0, 82));
  await call(1, 'daily/box');
  edit(1, (x) => { const res = nyArena(x, { win: true, rewarded: true, gaveUp: false }, Date.now()); assert.equal(res.light, undefined, 'дальше открытых не горит'); });
  me = (await call(1, 'me')).me;
  assert.equal(me.ny.lit, 3);
  assert.equal(me.ny.open, 3);
  // новая глава — огни открылись, пропущенные ждут
  clock(at(1));
  await call(1, 'daily/box');
  edit(1, (x) => { const res = nyArena(x, { win: true, rewarded: true, gaveUp: false }, Date.now()); assert.equal(res.light.n, 4); });
});

test('снежинки за арену — не больше предела в день; за задания; купленные не двигают Путь', async () => {
  const { call, edit, pay } = setup();
  clock(at(0));
  await call(1, 'me');
  edit(1, (u) => { ready(u); cardsFor(u); });
  edit(1, (x) => { for (let i = 0; i < NY.snow.arenaWins + 5; i++) nyArena(x, { win: true, rewarded: true, gaveUp: false }, Date.now()); });
  let me = (await call(1, 'me')).me;
  assert.equal(me.ny.snow, NY.snow.arenaWin * NY.snow.arenaWins, 'за 20 побед — как за предел');
  // задание: выполним «Сыграй 5 боёв»
  edit(1, (u) => { u.daily.tasks.battles = 5; });
  const r = await call(1, 'task/claim', { id: 'battles' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.ny.snow, NY.snow.task);
  me = (await call(1, 'me')).me;
  const earned = me.ny.earned;
  // покупка «Снежного мешочка»: вращение сверху, Путь не двигается
  await pay(1, 'ny-bag-1', 'c-bag');
  me = (await call(1, 'me')).me;
  assert.equal(me.ny.tickets, 1);
  assert.equal(me.ny.earned, earned);
});

test('рулетка: снежинки или вращения, гарант Основательницы, повтор — в её звёзды', async () => {
  const { call, edit } = setup();
  clock(at(1));
  await call(1, 'me');
  edit(1, (u) => { ready(u); cardsFor(u); });
  let r = await call(1, 'ny/spin', { n: 1 });
  assert.equal(r.ok, false, 'без снежинок — отказ');
  assert.match(r.error, /снежин/);
  edit(1, (u) => { u.ny = { ...u.ny, snow: NY.roulette.snow * 10 }; });
  r = await call(1, 'ny/spin', { n: 10, pay: 'snow' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.results.length, 10);
  for (const x of r.data.results) assert.ok(NY.roulette.prizes.some((p) => p.id === x.id), x.id);
  let me = (await call(1, 'me')).me;
  assert.equal(me.ny.snow, 0);
  // вращения за звёзды: нет — отказ
  r = await call(1, 'ny/spin', { n: 1, pay: 'tickets' });
  assert.equal(r.ok, false);
  // гарант: 99 вращений без главного приза — сотое даёт Основательницу
  edit(1, (u) => { u.ny.pity = NY.roulette.pity - 1; u.ny.tickets = 2; });
  r = await call(1, 'ny/spin', { n: 1, pay: 'tickets' });
  assert.equal(r.data.results[0].id, 'founder', 'сотое — Основательница');
  me = (await call(1, 'me')).me;
  assert.ok(me.cards['founder-ny']?.unlocked, 'Основательница открыта');
  assert.equal(me.ny.pity, 0, 'счётчик гаранта — сначала');
  const st = me.cards['founder-ny'].stars;
  edit(1, (u) => { u.ny.pity = NY.roulette.pity - 1; });
  r = await call(1, 'ny/spin', { n: 1, pay: 'tickets' });
  assert.equal(r.data.results[0].id, 'founder');
  me = (await call(1, 'me')).me;
  assert.ok(me.cards['founder-ny'].stars > st || me.cards['founder-ny'].shards > 0, 'повтор — в её звёзды');
  // чужие данные: n не 1 и не 10 — одно вращение; pay — что угодно, кроме tickets — снежинки
  edit(1, (u) => { u.ny.snow = NY.roulette.snow; });
  r = await call(1, 'ny/spin', { n: [10], pay: { x: 1 } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.results.length, 1);
  // после конца — отказ
  clock(NY_TO + HOUR);
  edit(1, (u) => { u.ny.snow = NY.roulette.snow; });
  r = await call(1, 'ny/spin', { n: 1 });
  assert.equal(r.ok, false);
});

test('вращения за звёзды копятся; возврат снимает; не дарятся', async () => {
  const { db, call, pay } = setup();
  clock(at(0));
  await call(1, 'me');
  await call(2, 'me');
  await pay(1, 'ny-spin10', 'c-s10');
  let me = (await call(1, 'me')).me;
  assert.equal(me.ny.tickets, 10);
  await pay(1, 'ny-spin10', 'c-s10b');
  me = (await call(1, 'me')).me;
  assert.equal(me.ny.tickets, 20, 'покупается сколько угодно раз');
  const { revokePurchase } = await import('../server/game/payments.js');
  const row = db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get('c-s10');
  revokePurchase(db, row, Date.now(), 'test');
  me = (await call(1, 'me')).me;
  assert.equal(me.ny.tickets, 10, 'возврат снял 10');
  const g = await call(1, 'gift/who', { pack: 'ny-spin10' });
  assert.ok(g.ok);
  assert.ok([...g.data.friends, ...g.data.guild].every((x) => x.why));
});

test('рейд: общая Харизма босса на всех, три атаки в день, сундуки по долям Харизмы, поправка следующей недели', async () => {
  const { db, call, edit } = setup();
  clock(at(0));
  await call(1, 'me');
  await call(2, 'me');
  edit(1, (u) => { ready(u); cardsFor(u, 10, 70, 7); });
  edit(2, (u) => { ready(u); cardsFor(u, 10, 30, 3); });
  const q0 = NY.raid.bosses[0];
  let v = (await call(1, 'ny/raid')).data;
  assert.equal(v.boss.id, q0.id, 'первая неделя — первый босс');
  assert.equal(v.goal, q0.pool, 'Харизма недели — pool первого босса');
  assert.equal(v.pts, 0);
  assert.equal(v.left, NY.raid.attacks);
  let r = await call(1, 'ny/raid/start', {});
  assert.ok(r.ok, r.error);
  const b = loadBattle(db, 1);
  assert.ok(b.meta.raid);
  const bu = b.state.sides.B.units[0];
  assert.equal(bu.id, q0.id);
  assert.equal(bu.maxHp, q0.pool, 'в бою — общая Харизма');
  assert.equal(b.meta.raid.hp0, bu.hp);
  // бой — автоходом до конца
  const fight = async (uid, id) => {
    for (let guard = 0; guard < 200; guard++) {
      const a = await call(uid, 'battle/act', { battleId: id, action: { type: 'auto', plain: true } });
      assert.ok(a.ok, a.error);
      if (a.data.result) return a.data.result;
    }
    return null;
  };
  const res = await fight(1, b.id);
  assert.ok(res, 'бой закончился');
  assert.ok(res.raid.pts > 0, `урон: ${res.raid.pts}`);
  assert.equal(res.raid.left, NY.raid.attacks - 1);
  assert.equal(res.ny.snow, NY.snow.raid);
  assert.equal(res.raid.goal, q0.pool);
  assert.equal(res.raid.all, res.raid.pts);
  v = (await call(1, 'ny/raid')).data;
  assert.equal(v.pts, res.raid.pts, 'снято всеми');
  assert.equal(v.mine, res.raid.pts);
  assert.equal(v.top[0].id, 1);
  // вторая игрок бьёт того же босса: её бой начинается с того, что осталось от общей Харизмы
  r = await call(2, 'ny/raid/start', {});
  assert.ok(r.ok, r.error);
  const b2 = loadBattle(db, 2);
  assert.equal(b2.state.sides.B.units[0].hp, q0.pool - res.raid.pts, 'общая Харизма');
  const res2 = await fight(2, b2.id);
  assert.ok(res2, 'второй бой закончился');
  v = (await call(1, 'ny/raid')).data;
  assert.equal(v.pts, res.raid.pts + res2.raid.pts, 'урон обеих — в одну Харизму');
  // атаки кончились
  edit(1, (u) => { u.ny.d.raid = NY.raid.attacks; });
  r = await call(1, 'ny/raid/start', {});
  assert.equal(r.ok, false);
  // сняли половину Харизмы — два сундука каждому, кто бил
  const key = 'ny_raid:0';
  const s = JSON.parse(db.prepare('SELECT v FROM meta WHERE k = ?').get(key)?.v || 'null') || null;
  assert.ok(s, 'Харизма недели в базе');
  db.prepare('UPDATE meta SET v = ? WHERE k = ?').run(JSON.stringify({ ...s, dmg: Math.ceil(s.hp * 0.5) }), key);
  const before = loadUser(db, 1).ny;
  const me = (await call(1, 'me')).me;
  const c = NY.raid.chests;
  assert.equal(me.ny.snow - before.snow, c[0].reward.nySnow + c[1].reward.nySnow, 'два сундука');
  assert.equal(me.ny.earned, before.earned, 'снежинки сундуков — не в Путь');
  assert.equal(me.ny.news.filter((x) => x.k === 'chest').length, 2);
  const again = (await call(1, 'me')).me;
  assert.equal(again.ny.snow, me.ny.snow, 'сундук — один раз');
  // босс повержен за 3 дня — атака не начинается, в окне — кто добил
  db.prepare('UPDATE meta SET v = ? WHERE k = ?').run(JSON.stringify({ ...s, dmg: s.hp, doneAt: NY_WEEKS[0] + 3 * DAY, killer: { id: 2, nick: 'Добившая' } }), key);
  edit(1, (u) => { u.ny.d.raid = 0; });
  r = await call(1, 'ny/raid/start', {});
  assert.equal(r.ok, false);
  assert.match(r.error, /повержен/);
  v = (await call(1, 'ny/raid')).data;
  assert.equal(v.done, true);
  assert.equal(v.killer, 'Добившая');
  // с сундуком за всю Харизму — данные экрана «Босс повержен всеми вместе!»
  const fellNews = loadUser(db, 1).ny.news.find((x) => x.k === 'chest' && x.at === 1);
  assert.ok(fellNews?.fell, 'новость о сундуке 100% несёт итог недели');
  assert.equal(fellNews.fell.boss, q0.id);
  assert.equal(fellNews.fell.hp, s.hp);
  assert.equal(fellNews.fell.killer, 'Добившая');
  assert.equal(fellNews.fell.mine, res.raid.pts);
  // следующая неделя: прошлого добили за 3 дня при расчёте days — Харизма нового босса с поправкой (в пределах adapt)
  clock(at(1));
  v = (await call(1, 'ny/raid')).data;
  const q1 = NY.raid.bosses[1];
  assert.equal(v.boss.id, q1.id);
  const k1 = Math.min(NY.raid.adapt[1], Math.max(NY.raid.adapt[0], (s.hp / 3) / (q0.pool / NY.raid.days)));
  assert.equal(v.goal, Math.round((q1.pool * k1) / 10000) * 10000);
  assert.equal(v.pts, 0);
  // сила ударов босса — под силу команды, в пределах atkMin…atkMax
  assert.ok(raidAtk(q0, 3000) > raidAtk(q0, 1500));
  assert.equal(raidAtk(q0, 1e9), q0.atk * NY.raid.atkMax);
  assert.equal(raidAtk(q0, 0), q0.atk * NY.raid.atkMin);
});

test('ёлка гильдии: подарок согильдийке, пределы дня, ступени', async () => {
  const { db, call, edit } = setup();
  clock(at(0));
  for (const id of [1, 2, 3, 4, 5]) { await call(id, 'me'); edit(id, ready); }
  db.prepare(`INSERT INTO guilds (id, name, name_key, emblem, leader_id, created_at) VALUES (1, 'Ёлка', 'ёлка', 'e1', 1, ?)`).run(Date.now() - 5 * DAY);
  for (const id of [1, 2, 3, 4]) db.prepare('INSERT INTO guild_members (user_id, guild_id, role, joined_at) VALUES (?, 1, ?, ?)').run(id, id === 1 ? 'leader' : 'member', Date.now() - 3 * DAY);
  let r = await call(1, 'ny/gift', { to: 5 });
  assert.equal(r.ok, false, 'не в гильдии — нельзя');
  r = await call(1, 'ny/gift', { to: 1 });
  assert.equal(r.ok, false, 'себе — нельзя');
  r = await call(1, 'ny/gift', { to: [2] });
  assert.equal(r.ok, false, 'id — только число');
  r = await call(1, 'ny/gift', { to: 2 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.snow, NY.snow.giftSent);
  assert.equal((await call(1, 'ny/gift', { to: 2 })).ok, false, 'той же — раз в день');
  assert.ok((await call(1, 'ny/gift', { to: 3 })).ok);
  assert.ok((await call(1, 'ny/gift', { to: 4 })).ok);
  assert.equal((await call(1, 'ny/gift', { to: 2 })).ok, false, 'больше трёх в день — нельзя');
  const me2 = (await call(2, 'me')).me;
  assert.equal(me2.ny.snow, NY.snow.giftGot, 'получатель — снежинки');
  assert.equal(me2.ny.news[0].k, 'gift');
  const t = (await call(1, 'ny/tree')).data;
  assert.equal(t.n, 3);
  assert.equal(t.mine, 3);
  // новичок гильдии дарить не может
  db.prepare('UPDATE guild_members SET joined_at = ? WHERE user_id = 4').run(Date.now() - HOUR);
  r = await call(4, 'ny/gift', { to: 1 });
  assert.equal(r.ok, false);
  assert.match(r.error, /вторых суток/);
  // ступени ёлки: 60 игрушек — сундук тем, кто подарил не меньше пяти
  db.prepare('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)').run('ny_tree:1', JSON.stringify({ n: 61, by: { 1: 5, 2: 1 } }));
  r = await call(2, 'ny/tree/claim');
  assert.equal(r.ok, false, 'подарила меньше пяти — нельзя');
  r = await call(1, 'ny/tree/claim');
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got.length, 1);
  assert.equal((await call(1, 'ny/tree/claim')).ok, false, 'второй раз — нечего');
});

test('способность капитана: только во время ивента, вся команда сильнее, входящий урон меньше, подбор учитывает', async () => {
  const { call, edit } = setup();
  clock(at(0));
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u, 4); u.cards['founder-ny'] = { s: 0, u: 1, st: 5, lv: 60, b: 1e9 }; u.team = { ids: ['founder-ny', ...ids], captain: 'founder-ny' }; });
  const team = (x) => x.team.ids.map((id) => unitOf(x, id));
  let x;
  edit(1, (y) => { x = y; });
  const on = team(x);
  assert.equal(on[0].ny, 1, 'флаг у капитана');
  const unitsOn = buildUnits(on, 'founder-ny', null);
  clock(NY_TO + HOUR);
  const off = team(x);
  assert.equal(off[0].ny, undefined, 'после ивента — нет');
  const unitsOff = buildUnits(off, 'founder-ny', null);
  for (let i = 0; i < 5; i++) {
    assert.ok(unitsOn[i].charm > unitsOff[i].charm, 'Шарм выше у всей команды');
    assert.equal(unitsOn[i].frost, NY.captain.cut);
  }
  assert.ok(Math.abs(foeMult({}, unitsOn[1]) - (1 - NY.captain.cut)) < 1e-9, 'входящий урон меньше');
  assert.equal(foeMult({}, unitsOff[1]), 1);
  assert.ok(matchRating(on, 'founder-ny') > matchRating(off, 'founder-ny'), 'подбор учитывает способность');
  // не капитан — способности нет
  const notCap = buildUnits(on, ids[0], null);
  assert.equal(notCap[1].frost, undefined);
  void BATTLE;
});

test('наряды: купить, надеть только своей открытой тянке, возврат снимает', async () => {
  const { db, call, edit, pay } = setup();
  clock(at(0));
  await call(1, 'me');
  const id = Object.keys(SKINS)[0], card = SKINS[id].card;
  let r = await call(1, 'skin/wear', { card, skin: id });
  assert.equal(r.ok, false, 'тянка не открыта');
  edit(1, (u) => { ready(u); u.cards[card] = { s: 0, u: 1, st: 1, lv: 1 }; });
  r = await call(1, 'skin/wear', { card, skin: id });
  assert.equal(r.ok, false);
  assert.match(r.error, /не куплен/);
  await pay(1, `skin-${id}`, 'c-skin');
  r = await call(1, 'skin/wear', { card, skin: id });
  assert.ok(r.ok, r.error);
  let me = (await call(1, 'me')).me;
  assert.equal(me.cards[card].skin, id);
  // чужой тянке — нельзя; чужие данные
  assert.equal((await call(1, 'skin/wear', { card: POOL_ALL[0].id, skin: id })).ok, false);
  assert.equal((await call(1, 'skin/wear', { card, skin: '__proto__' })).ok, false);
  assert.equal((await call(1, 'skin/wear', { card: ['x'], skin: id })).ok, false);
  const { revokePurchase } = await import('../server/game/payments.js');
  revokePurchase(db, db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get('c-skin'), Date.now(), 'test');
  me = (await call(1, 'me')).me;
  assert.equal(me.cards[card].skin, undefined, 'возврат — наряд снят');
  assert.ok(!(me.profile.skins || []).includes(id));
});

test('после ивента: остаток снежинок — в искры, титул лучшим рейда', async () => {
  const { db, call, edit } = setup();
  clock(at(3));
  await call(1, 'me');
  edit(1, (u) => { ready(u); u.ny = { ...u.ny, snow: 1001, raid: { total: 500, wk: { 3: 500 }, chests: {} } }; });
  db.prepare('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)').run('ny_raid_top', JSON.stringify([{ id: 1, nick: 'x', pts: 500 }]));
  const before = (await call(1, 'me')).me.iskry;
  clock(NY_TO + HOUR);
  const me = (await call(1, 'me')).me;
  assert.equal(me.iskry - before, Math.floor(1001 * NY.leftover));
  assert.ok(me.profile.titles.includes('nyIce'));
  assert.equal(me.ny.closed.iskry, Math.floor(1001 * NY.leftover));
  const again = (await call(1, 'me')).me;
  assert.equal(again.iskry, me.iskry, 'обмен — один раз');
});

test('открытка главы: подарок — 10 круток баннера при первом открытии, один раз, только пришедшая', async () => {
  // 15.12.2026, хозяин игры: «2 давай 10 круток баннера»
  assert.deepEqual(NY.postGift, { ticketsVerse: 10 });
  const { call, edit } = setup();
  clock(at(0));
  await call(7, 'me');
  edit(7, (u) => { ready(u); cardsFor(u); });
  let r = await call(7, 'ny/post', { k: 0 });
  assert.equal(r.ok, false, 'до 3-го огня открытки нет');
  edit(7, (u) => { u.ny ||= {}; u.ny.lit = 3; }); // состояние ивента у игрока заводится при первом действии ивента
  let me = (await call(7, 'me')).me;
  const verse = me.tickets.verse;
  assert.equal(me.ny.posts, 0, 'пришла, но не открыта');
  r = await call(7, 'ny/post', { k: 0 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got.ticketsVerse, 10);
  assert.equal(r.me.tickets.verse, verse + 10, '+10 круток баннера');
  assert.equal(r.me.ny.posts, 1, 'открыта — бит 0');
  r = await call(7, 'ny/post', { k: 0 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got, null, 'второй раз — без подарка');
  assert.equal(r.me.tickets.verse, verse + 10);
  r = await call(7, 'ny/post', { k: 1 });
  assert.equal(r.ok, false, '2-я открытка — за 6-й огонь');
  assert.equal((await call(7, 'ny/post', { k: 9 })).ok, false, 'нет такой');
  edit(7, (u) => { u.ny.lit = 12; });
  for (const k of [3, 1, 2]) assert.equal((await call(7, 'ny/post', { k })).data.got.ticketsVerse, 10, `открытка ${k + 1} — в любом порядке`);
  me = (await call(7, 'me')).me;
  assert.equal(me.ny.posts, 0b1111);
  assert.equal(me.tickets.verse, verse + 40);
});
