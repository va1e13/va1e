// Подбор по лесенке островов (25.11.2026) и баланс наград (09.11.2026). Соперник — по кубкам игрока: сила на экране
// от порога острова до порога следующего, ±3% в вилке острова, от силы самого игрока не зависит; новичку первые три
// боя — 80–88% его силы; живой соперник — только похожий на бота линии. Пропуск (Legendary целиком на 20-м бесплатном,
// сундук сезона после 20-го), рефералка (эссенция, ступени 15 и 20), перековка с Mythic — 3 раза в неделю.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { LADDER, ISLANDS, REFERRAL, SEASON, FORGE, GACHA, RARITY, passPerTier, passReward, weekKey } from '../server/config.js';
import { islandIndex, matchRating, teamPower, recalcPower } from '../server/game/user.js';
import { ladderAt, ladderBot, findOpponent, botTeamFor } from '../server/game/arena.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}

// игрок после обучения и трёх боёв, с заданными кубками и рейтингом (по u.mpow подбор меряет только первые три боя)
async function veteran(call, db, uid, trophies, mpow) {
  await call(uid, 'me');
  const u = loadUser(db, uid);
  u.tutorial.done = true;
  u.stats.battles = 5;
  u.trophies = trophies;
  saveUser(db, u);
  return { ...u, mpow };
}
// живой игрок с настоящей командой нужной силы на экране: редкости ступени лесенки, уровень — под силу
async function rival(call, db, uid, trophies, power, team = null) {
  await call(uid, 'me');
  const bt = team || ladderBot(ladderAt(trophies).seg, power, 1);
  const u = loadUser(db, uid);
  for (const t of bt.team) u.cards[t.id] = { s: 0, u: 1, st: t.stars, lv: t.level };
  u.team = { ids: bt.team.map((t) => t.id), captain: bt.captain };
  u.tutorial.done = true;
  u.stats.battles = 5;
  u.trophies = trophies;
  recalcPower(u);
  saveUser(db, u);
  return loadUser(db, uid);
}

const near = (x, y, tol) => Math.abs(x / y - 1) <= tol;
// полшага уровня бота: насколько меняется его сила на экране, если одной карте уровень на 1 выше или ниже
function powerSlack(o) {
  const at = (d) => teamPower(o.team.map((t, j) => {
    const level = Math.max(1, Math.min(100, t.level + (j === 0 ? d : 0)));
    return { ...t, level, stars: Math.max(1, Math.ceil(level / 10)) };
  }));
  return Math.max(at(1) / o.power - 1, 1 - at(-1) / o.power);
}

test('лесенка островов: на пороге острова — его число, к порогу следующего растёт ровно по кубкам, выше потолка не растёт', () => {
  const S = LADDER.steps;
  assert.ok(S.length >= ISLANDS.length, 'лесенка расписана не короче островов');
  assert.equal(S.length, 13, 'план — тринадцать островов');
  assert.equal(LADDER.botRarity.length, S.length, 'редкости бота — на каждую ступень');
  // остров k начинается на кубках ступени k
  ISLANDS.forEach((isl, k) => assert.equal(S[k][0], isl.from, isl.name));
  S.forEach(([t, p], k) => assert.deepEqual(ladderAt(t), { seg: k, power: p, lo: p, hi: S[k + 1] ? S[k + 1][1] : p, pos: 0 }));
  assert.equal(ladderAt(2150).pos, 0.5, 'середина Ледяного');
  // пример хозяина игры: Ледяной дворец — от 1 650 до 2 000 к порогу Оазиса
  assert.deepEqual([1800, 2150, 2500].map((t) => ladderAt(t).power), [1650, 1825, 2000]);
  assert.ok(near(ladderAt(2470).power, 1985, 0.001), 'последний бой перед Оазисом — около 1 985');
  assert.deepEqual([ladderAt(2499).lo, ladderAt(2499).hi], [1650, 2000]);
  for (let t = 0; t < 12000; t += 25) assert.ok(ladderAt(t + 25).power >= ladderAt(t).power, `растёт с кубками (${t})`);
  const top = S[S.length - 1];
  assert.equal(ladderAt(top[0] + 5000).power, top[1], 'выше последней ступени — потолок');
  // шаг от Пляжного — ровный: каждый остров на 20–26% сильнее предыдущего
  for (let k = 2; k < S.length; k++) assert.ok(S[k][1] / S[k - 1][1] > 1.2 && S[k][1] / S[k - 1][1] < 1.26, `ступень ${k}`);
});

test('бот после трёх боёв: сила по лесенке ±3% в вилке острова, обычная для ступени команда, от силы игрока не зависит', async () => {
  const { db, call } = setup();
  for (const tr of [100, 300, 1500, 1800, 2470, 2499, 4500, 5200, 5800, 7000, 8100, 9400]) {
    const L = ladderAt(tr), isl = islandIndex(tr), soft = isl === 0 ? LADDER.newbie : 1;
    const lo = Math.max(L.lo, L.power * (1 - LADDER.spread)) * soft, hi = Math.min(L.hi, L.power * (1 + LADDER.spread)) * soft;
    // слабый игрок, игрок по силе острова и сильный — соперник у всех один и тот же
    for (const [uid, mpow] of [[601, 400], [602, Math.round(L.power)], [603, 9000]]) {
      const u = await veteran(call, db, uid, tr, mpow);
      for (let k = 0; k < 8; k++) {
        const o = findOpponent(db, u);
        assert.equal(o.kind, 'bot', 'живых соперников нет');
        // уровень у бота целый — мимо цели он промахивается не больше чем на шаг уровня одной карты
        const tol = powerSlack(o);
        assert.ok(o.power >= lo * (1 - tol) && o.power <= hi * (1 + tol), `${tr} кубков, игрок ${mpow}: бот ${o.power}, вилка ${Math.round(lo)}–${Math.round(hi)}`);
        // порог острова — самый слабый соперник на нём, порог следующего — самый сильный
        assert.ok(o.power >= Math.floor(L.lo * soft), `${tr} кубков: бот ${o.power} слабее порога острова ${L.lo * soft}`);
        assert.ok(o.power <= Math.ceil(L.hi * soft), `${tr} кубков: бот ${o.power} сильнее порога следующего острова ${L.hi * soft}`);
        assert.equal(o.power, teamPower(o.team));
        assert.equal(o.rating, matchRating(o.team, o.captain));
      }
    }
    // команда — редкости своей ступени, а чем ближе к порогу следующего острова, тем чаще — уже его (на самом пороге
    // настоящая сила соперника тогда не прыгает); у порога острова — только свои
    const row = (k) => [...LADDER.botRarity[Math.min(k, LADDER.botRarity.length - 1)]].sort().join();
    const vet = await veteran(call, db, 602, tr, 1000);
    const got = new Set(Array.from({ length: 30 }, () => findOpponent(db, vet).team.map((t) => CARD[t.id].rarity).sort().join()));
    // (на острове новичков редкость бывает и ниже: если команда ступени уже на 1-м уровне сильнее цели — союз верса
    // у случайных тянок, — бот понижает редкость самой сильной карты)
    if (isl > 0) for (const g of got) assert.ok(g === row(L.seg) || g === row(L.seg + 1), `${tr} кубков: редкости бота ${g}`);
    if (L.pos === 0 && isl > 0) assert.deepEqual([...got], [row(L.seg)], `${tr} кубков — порог острова: редкости только его`);
    if (L.pos > 0.95 && row(L.seg) !== row(L.seg + 1)) assert.ok(got.has(row(L.seg + 1)), `${tr} кубков — у порога следующего: его редкости уже встречаются`);
  }
});

test('верх лесенки: на последней ступени бот — пять Mythic 100-го уровня со всеми вещами, полная прокачка', () => {
  const S = LADDER.steps, top = S[S.length - 1][1];
  for (let k = 0; k < 5; k++) {
    const bt = ladderBot(S.length - 1, top, 2);
    assert.ok(bt.team.every((t) => CARD[t.id].rarity === 'mythic' && t.level === 100 && t.stars === 10), 'пять Mythic, 100-й уровень, пять красных звёзд');
    assert.ok(near(teamPower(bt.team), top, 0.09), `сила ${teamPower(bt.team)} при потолке ${top}`); // союз верса у случайных тянок — до +8%
    assert.ok(bt.team.some((t) => t.it), 'без вещей до потолка не дойти');
    for (const t of bt.team) if (t.it) for (const q of Object.values(t.it)) assert.equal(q, 3, 'вещи +10%');
  }
  // девятый остров, Инферно: две Mythic и три Legendary около 50-го уровня — без вещей
  const inf = ladderBot(8, S[8][1], 2);
  assert.equal(inf.team.filter((t) => CARD[t.id].rarity === 'mythic').length, 2);
  // (три тянки одного верса у случайной команды — союз +8% к силе: тогда уровень ниже)
  assert.ok(inf.team.every((t) => !t.it && t.level >= 42 && t.level <= 56), inf.team.map((t) => t.level).join());
});

test('бот по таблице острова: на Олимпе — Mythic и три Legendary, на первом острове — без Legendary', () => {
  const top = botTeamFor(7, 2500);
  const r = top.team.map((t) => CARD[t.id].rarity);
  assert.equal(r.filter((x) => x === 'mythic').length, 1);
  assert.equal(r.filter((x) => x === 'legendary').length, 3);
  assert.equal(CARD[top.captain].rarity, 'mythic', 'капитан — самая редкая');
  assert.ok(near(matchRating(top.team, top.captain), 2500, 0.03));
  const low = botTeamFor(0, 900).team.map((t) => CARD[t.id].rarity);
  assert.ok(!low.includes('legendary') && !low.includes('mythic'));
  // за краями таблицы — крайние строки
  assert.equal(botTeamFor(99, 3000).team.length, 5);
  assert.equal(botTeamFor(-1, 800).team.length, 5);
  // разные тянки
  assert.equal(new Set(top.team.map((t) => t.id)).size, 5);
});

test('новичку первые три боя — бот 80–88% его силы, дальше — по кубкам', async () => {
  const { db, call } = setup();
  await call(611, 'me');
  const u = loadUser(db, 611);
  u.tutorial.done = true;
  u.stats.battles = 1;
  saveUser(db, u);
  for (let k = 0; k < 10; k++) {
    const o = findOpponent(db, u);
    assert.equal(o.kind, 'bot');
    assert.ok(o.rating <= u.mpow * 0.88 * 1.03 || o.team.every((t) => t.level === 1 && CARD[t.id].rarity === 'common'),
      `новичок: бот ${o.rating} при рейтинге ${u.mpow}`);
  }
});

test('живой соперник: кубки ±100, сила на экране в пределах ±5% линии и в вилке острова, счёт — как у бота линии', async () => {
  const { db, call } = setup();
  const tr = 2150, line = ladderAt(tr).power; // Ледяной дворец: линия 1 825, вилка 1 650–2 000
  const me = await veteran(call, db, 620, tr, 1000);
  await rival(call, db, 621, tr + 10, line);          // ровно линия — берётся
  await rival(call, db, 622, tr - 30, line * 1.04);   // +4% — берётся
  await rival(call, db, 623, tr + 20, line * 0.93);   // −7% — слабее вилки соперника: нет
  await rival(call, db, 624, tr - 20, line * 1.09);   // +9% — сильнее: нет
  // «одна сильная»: на экране та же сила, что у линии, а в бою команда намного сильнее — не берётся
  const myth = POOL_ALL.find((c) => c.rarity === 'mythic'), weak = POOL_ALL.filter((c) => c.rarity === 'common').slice(0, 4);
  const lop = { captain: myth.id, team: [{ id: myth.id, level: 80, stars: 8 }, ...weak.map((c) => ({ id: c.id, level: 1, stars: 1 }))] };
  for (let lv = 1; lv <= 40 && teamPower(lop.team) < line; lv++) for (const t of lop.team.slice(1)) t.level = lv;
  const r5 = await rival(call, db, 625, tr, 0, lop);
  assert.ok(near(r5.power, line, 0.05), `сила «одной сильной» на экране ${r5.power} — как у линии ${line}`);
  assert.ok(r5.mpow > line * 1.3, `а счёт подбора ${r5.mpow} — намного выше`);
  const seen = new Set();
  for (let k = 0; k < 60; k++) {
    const o = findOpponent(db, me);
    if (o.kind !== 'player') continue; // бот этого боя вышел у края вилки — счёт живого дальше ±10% от него
    seen.add(o.id);
    assert.ok(o.power >= line * (1 - LADDER.live) && o.power <= line * (1 + LADDER.live), `живой ${o.id}: сила ${o.power} при линии ${line}`);
  }
  assert.deepEqual([...seen].sort(), [621, 622], 'берутся только похожие на бота линии');
  // в прошлый раз был 621 — второй раз подряд его не дают
  for (let k = 0; k < 20; k++) assert.notEqual(findOpponent(db, { ...me, lastOpp: 621 }).id, 621);
  // никого в ±100 кубков — ищем в ±250: с 2 365 кубков линия уже 1 932 — подходят 622 (1 898) и 624 (1 989), а 621
  // (1 825) слабее линии на 5,6% и 623 — тем более
  const far = await veteran(call, db, 630, tr + 215, 1000);
  const got = new Set(Array.from({ length: 60 }, () => findOpponent(db, far)).filter((o) => o.kind === 'player').map((o) => o.id));
  assert.deepEqual([...got].sort(), [622, 624], 'в ±250 кубков — те, чья сила у линии');
  // похожих нет — бот
  const alone = await veteran(call, db, 631, 3600, 1000);
  for (let k = 0; k < 10; k++) assert.equal(findOpponent(db, alone).kind, 'bot');
});

test('пропуск: на 20-м бесплатном — Legendary целиком на выбор, после 20-го — сундук сезона за каждый уровень очков', async () => {
  const { db, call, edit } = setup();
  await call(80, 'me');
  const sid = loadUser(db, 80).season.id;
  const per = passPerTier(sid);
  const free20 = passReward(20, false);
  assert.deepEqual(free20.pick, { rarity: 'legendary', full: true }, 'не осколок, а карта целиком');
  assert.equal(free20.essence, 20);
  // эссенции на пропуске: бесплатно 80, премиум 100 за сезон
  const ess = (prem) => Array.from({ length: SEASON.pass.tiers }, (_, i) => passReward(i + 1, prem).essence || 0).reduce((a, b) => a + b, 0);
  assert.equal(ess(false), 80);
  assert.equal(ess(true), 100);

  edit(80, (u) => { u.season.points = SEASON.pass.tiers * per + 2 * per + 50; });
  const s = (await call(80, 'season')).data;
  assert.equal(s.tier, SEASON.pass.tiers);
  assert.deepEqual({ earned: s.over.earned, ready: s.over.ready, inBox: s.over.inBox }, { earned: 2, ready: 2, inBox: 50 });
  const c20 = await call(80, 'season/claim', { tier: 20 });
  assert.ok(c20.ok, c20.error);
  const claim = loadUser(db, 80).claims.find((c) => c.source === `pass-${sid}-f20`);
  assert.ok(claim && claim.full && claim.rarity === 'legendary', 'карта на выбор, целиком');
  const leg = POOL_ALL.find((c) => c.rarity === 'legendary' && !loadUser(db, 80).cards[c.id]?.u);
  const res = await call(80, 'claim/resolve', { claimId: claim.id, cardId: leg.id });
  assert.ok(res.ok, res.error);
  assert.ok(loadUser(db, 80).cards[leg.id].u, 'карта открыта');
  // сундуки сезона: оба разом, потом — пока не наберёшь очков
  const u0 = loadUser(db, 80);
  const over = await call(80, 'season/claim', { over: true });
  assert.ok(over.ok, over.error);
  assert.equal(over.data.chests, 2);
  const after = loadUser(db, 80);
  assert.equal(after.iskry - u0.iskry, SEASON.pass.over.iskry * 2);
  assert.equal((after.essence || 0) - (u0.essence || 0), SEASON.pass.over.essence * 2);
  assert.equal((await call(80, 'season/claim', { over: true })).ok, false, 'сундук ещё не готов');
  edit(80, (u) => { u.season.points += per; });
  const all = await call(80, 'season/claim', { all: true });
  assert.ok(all.ok, all.error);
  assert.equal(all.data.chests, 1, '«Забрать всё» открывает и сундук');
});

test('рефералка: эссенция за друга, ступени 15 и 20 закрывают провал между 10 и 25', async () => {
  assert.equal(REFERRAL.perActive.essence, 20);
  const n = REFERRAL.tiers.map((t) => t.n);
  assert.deepEqual(n, [...n].sort((a, b) => a - b), 'ступени по порядку');
  const t15 = REFERRAL.tiers.find((t) => t.n === 15), t20 = REFERRAL.tiers.find((t) => t.n === 20);
  assert.deepEqual(t15.reward.pick, { rarity: 'legendary', full: true });
  assert.equal(t20.reward.essence, 300);
  // 20-й друг: ступени 15 и 20 выдаются по одному разу
  const { db, call, edit } = setup();
  await call(90, 'me');
  const ids = [];
  for (let i = 0; i < 20; i++) {
    const id = 9100 + i;
    await call(id, 'me');
    ids.push(id);
  }
  for (const id of ids) {
    db.prepare('UPDATE users SET referrer_id = 90 WHERE id = ?').run(id);
    edit(id, (f) => { f.ref.activatedAt = 1; f.ref.rewardAt = 1; });
  }
  edit(90, (u) => { u.ref.actives = 0; u.ref.tiers = []; u.ref.dayN = { day: '', n: 0 }; });
  // не больше 10 друзей в день — два захода в разные дни
  const before = loadUser(db, 90);
  await call(90, 'me');
  edit(90, (u) => { u.ref.dayN = { day: '', n: 0 }; });
  await call(90, 'me');
  const u = loadUser(db, 90);
  assert.equal(u.ref.actives, 20);
  assert.ok(u.ref.tiers.includes(15) && u.ref.tiers.includes(20));
  const mult = ((u.essence || 0) - (before.essence || 0) - t20.reward.essence) / 20;
  assert.ok(mult === REFERRAL.perActive.essence || mult === REFERRAL.perActive.essence * REFERRAL.foundersMult, `эссенция за друга: ${mult}`);
  assert.ok(u.claims.some((c) => c.source === 'tier-15' && c.full && c.rarity === 'legendary'));
});

test('перековка: Legendary — 2 раза в день, всё с Mythic — 3 раза в неделю, журнал помнит неделю', async () => {
  const { db, call, edit } = setup();
  await call(95, 'me');
  const leg = POOL_ALL.filter((c) => c.rarity === 'legendary');
  const myth = POOL_ALL.filter((c) => c.rarity === 'mythic');
  edit(95, (u) => {
    u.stats.island = 3; u.iskry = 1e6;
    for (const c of [...leg, ...myth]) u.cards[c.id] = { ...(u.cards[c.id] || { u: false, level: 1, stars: 0 }), s: 40 };
  });
  assert.equal(FORGE.perDay.legendary, 2);
  assert.equal(FORGE.mythicPerWeek, 3);
  const conv = (id) => call(95, 'forge/convert', { id });
  assert.ok((await conv(leg[0].id)).ok);
  assert.ok((await conv(leg[1].id)).ok, 'вторая Legendary за день');
  assert.equal((await conv(leg[2].id)).ok, false, 'третья — нет');
  // Mythic: 2 → 1 Mythic раз в день, плюс 5 Legendary → 1 Mythic
  const f0 = (await call(95, 'forge')).data;
  assert.equal(f0.mythicLeft, 3);
  assert.ok((await conv(myth[0].id)).ok);
  assert.equal((await conv(myth[1].id)).ok, false, '2 → 1 Mythic — раз в день');
  // журнал: перековки с Mythic за неделю не выпадают, сколько бы ни было других
  const u = loadUser(db, 95);
  const week = weekKey(Date.now());
  assert.equal(u.forgeLog.filter((x) => x.week === week && (x.r === 'mythic' || x.into === 'mythic')).length, 1);
  // ещё две с Mythic «на этой неделе» в прошлые дни — лимит исчерпан (сегодняшние Legendary убираем, чтобы упереться
  // именно в неделю, а не в день)
  edit(95, (x) => {
    x.forgeLog = x.forgeLog.filter((e) => e.r !== 'legendary');
    x.forgeLog.push({ day: 'old1', week, r: 'mythic', into: 'mythic' }, { day: 'old2', week, r: 'legendary', into: 'mythic' });
  });
  const f1 = (await call(95, 'forge')).data;
  assert.equal(f1.mythicLeft, 0);
  assert.equal(f1.rarities.find((r) => r.rarity === 'legendary').upLeft, 0, 'ковка в Mythic упирается в неделю');
  assert.equal(f1.rarities.find((r) => r.rarity === 'mythic').left, 0);
  const up = await call(95, 'forge/upgrade', { rarity: 'legendary', verse: CARD[myth[0].id].verse });
  assert.equal(up.ok, false);
  assert.equal(up.error, 'С Mythic перековка — не больше 3 раз в неделю');
  assert.equal((await conv(leg[2].id)).ok, true, 'Legendary 2 → 1 недельный лимит Mythic не трогает');
  // записи прошлых недель журнал не держит
  edit(95, (x) => { x.forgeLog.push({ day: 'old', week: 'w0', r: 'common', into: 'common' }); });
  const com = POOL_ALL.filter((c) => c.rarity === 'common');
  edit(95, (x) => { for (const c of com) x.cards[c.id] = { ...(x.cards[c.id] || { u: false, level: 1, stars: 0 }), s: 10 }; });
  assert.ok((await conv(com[0].id)).ok);
  const log = loadUser(db, 95).forgeLog;
  assert.ok(!log.some((x) => x.week === 'w0'), 'старая запись ушла');
  assert.equal(log.filter((x) => x.into === 'mythic' || x.r === 'mythic').length, 3, 'недельные записи о Mythic остались');
});

test('остров новичков — соперник к 90% линии; на острове соперник не подгоняется под игрока — ни под сильного, ни под слабого', async () => {
  const { db, call } = setup();
  assert.equal(LADDER.newbie, 0.9);
  // новичок: бот слабее линии кубков (150 кубков — линия 800, бот — около 720)
  const line0 = ladderAt(150).power;
  const n = await veteran(call, db, 640, 150, line0);
  const p0 = Array.from({ length: 12 }, () => findOpponent(db, n).power);
  assert.ok(p0.every((p) => p <= line0 * LADDER.newbie * (1 + LADDER.spread) * 1.02 && p >= LADDER.steps[0][1] * LADDER.newbie * 0.98), `остров новичков: ${p0.join(', ')} при линии ${line0}`);
  // сильный на Небесном (счёт в полтора раза выше линии) и слабый там же — бот один и тот же, по линии: до 25.11.2026
  // сильному бот доставался не слабее 95% его самого, слабому — не сильнее 135%
  const tr = ISLANDS[6].from + 200, line = ladderAt(tr).power;
  for (const [uid, mpow] of [[641, Math.round(line * 1.6)], [642, Math.round(line * 0.5)]]) {
    const u = await veteran(call, db, uid, tr, mpow);
    for (let i = 0; i < 10; i++) {
      const o = findOpponent(db, u);
      assert.ok(near(o.power, line, LADDER.spread + 0.01), `Небесный, игрок ${mpow}: бот ${o.power} при линии ${line}`);
    }
  }
});

test('награды за острова (09.11.2026): наборы, карты целиком на Сакуре, Оазисе и Олимпе, путь первых восьми ≈ 55 000 искр; Инферно — эссенция', () => {
  const all = ISLANDS.map((x) => x.firstReward || null);
  // девятый остров (25.11.2026): на нём начинается Преображение — 200 эссенции и 10 000 искр
  // острова 10–13 (26.11.2026, хозяин игры: «добавь тгд в тестовый остальные острова»): пороги — из плана лесенки, бонус искр и
  // награды — те, что были показаны ему 25.11.2026 вместе с Инферно
  assert.equal(ISLANDS.length, 13);
  assert.deepEqual(ISLANDS.slice(9).map((x) => [x.name, x.from, x.bonus]), [['Атлантида', 6300, 0.7], ['Драконий пик', 7500, 0.8], ['Зазеркалье', 8800, 0.9], ['Звёздный трон', 10000, 1]]);
  assert.deepEqual(all.slice(9), [{ pick: { rarity: 'mythic', full: true }, iskry: 15000 }, { essence: 300, iskry: 20000 },
    { pick: { rarity: 'mythic', full: true, n: 2 }, iskry: 30000 }, { pick: { rarity: 'mythic', full: true, n: 2 }, essence: 500, iskry: 50000 }]);
  assert.deepEqual(SEASON.rewards.slice(9), [{ iskry: 8000, pick: { rarity: 'mythic', count: 3 } }, { iskry: 10000, pick: { rarity: 'mythic', count: 4 } },
    { iskry: 12000, pick: { rarity: 'mythic', count: 5 } }, { iskry: 15000, pick: { rarity: 'mythic', count: 6 } }]);
  assert.deepEqual(ISLANDS.map((x) => x.from), LADDER.steps.map((s) => s[0]), 'пороги островов — те же кубки, что у ступеней лесенки');
  assert.deepEqual([ISLANDS[8].name, ISLANDS[8].from, ISLANDS[8].bonus], ['Инферно', 5200, 0.6]);
  assert.deepEqual(all[8], { essence: 200, iskry: 10000 });
  assert.equal(SEASON.rewards.length, ISLANDS.length, 'награда сезона — на каждый остров');
  assert.deepEqual(SEASON.rewards[8], { iskry: 6000, pick: { rarity: 'mythic', count: 2 } });
  for (let k = 1; k < ISLANDS.length; k++) assert.ok(ISLANDS[k].bonus >= ISLANDS[k - 1].bonus && ISLANDS[k].from > ISLANDS[k - 1].from, ISLANDS[k].name);
  const r = all.slice(0, 8);
  assert.equal(r[0], null, 'остров новичков — старт');
  assert.deepEqual(r[3].pick, { rarity: 'epic', full: true });
  assert.deepEqual(r[5].pick, { rarity: 'legendary', full: true });
  assert.deepEqual(r[7].pick, { rarity: 'mythic', full: true });
  const known = new Set(['iskry', 'essence', 'ticketsStd', 'ticketsVerse', 'pick']);
  for (const x of all.filter(Boolean)) for (const k of Object.keys(x)) assert.ok(known.has(k), `неизвестная награда ${k}`);
  const shards = (p) => (p.full ? RARITY[p.rarity].unlock : p.count || 1);
  const value = r.filter(Boolean).reduce((a, x) => a + (x.iskry || 0) + ((x.ticketsStd || 0) + (x.ticketsVerse || 0)) * GACHA.cost1
    + (x.pick ? shards(x.pick) * RARITY[x.pick.rarity].buy : 0), 0);
  // с 04.12.2026 осколок Mythic в Лавке — 8 000 (было 5 000): Mythic на выбор за Олимп — 48 000, весь путь ≈ 73 000 (было ≈ 55 000)
  assert.ok(value > 70000 && value < 76000, `путь по островам ≈ ${value} искр`);
});
