// Доска обмена гильдии, разбор 19.11.2026 (хозяин игры: «1 2 3 4 6 7 8 9 10 11 12 13 сцену 14 15»): причина «сам пока не
// можешь» — одна на доску и не даёт повесить объявление (п. 2, 3), лимиты обменов в ответе доски (п. 9), одно и то же
// предложение второй раз не отправить (п. 15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS } from '../server/config.js';
GUILD.chat.events = false;
import { POOL_ALL } from '../server/cards.js';
import { addShards } from '../server/game/user.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id, level = TRADE.minLevel) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = level; u.iskry = 20000; u.trophies = ISLANDS[1].from; u.stats.island = 1; });
  };
  const guild = async (ids) => {
    const r = await call(ids[0], 'guild/create', { name: 'Луна', emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
  };
  return { db, call, edit, mk, guild };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const EPIC = POOL_ALL.filter((c) => c.rarity === 'epic').map((c) => c.id);

test('доска обмена: «сам пока не можешь» — одна причина на доску, и объявление с ней не повесить', async () => {
  const { call, edit, mk, guild } = setup();
  await mk(1); await mk(2, TRADE.minLevel - 1);
  await guild([1, 2]);
  edit(1, (u) => { addShards(u, EPIC[0], 1); });
  edit(2, (u) => { addShards(u, EPIC[1], 1); });
  let v = (await call(2, 'guild/ads')).data;
  assert.match(v.self, /Доска обмена откроется через 3 дн/);
  later(73);
  v = (await call(2, 'guild/ads')).data;
  assert.match(v.self, /Тебе нужен 10-й уровень/);
  assert.match((await call(2, 'guild/ad/post', { give: EPIC[1], want: EPIC[0] })).error, /Тебе нужен 10-й уровень/);
  assert.equal((await call(1, 'guild/ads')).data.self, null);
  // игрок дошёл до 10-го уровня — объявление вешается
  edit(2, (u) => { u.level = TRADE.minLevel; });
  assert.ok((await call(2, 'guild/ad/post', { give: EPIC[1], want: EPIC[0] })).ok);
  // остров тоже: без 2-го острова — причина про остров. Игрок, который до него не доходил вовсе: открытое островом с
  // 26.11.2026 остаётся насовсем (user.js islandEver), а сдвиг на 73 часа выше с 27 по 29.11.2026 пересекал конец сезона —
  // сброс запоминал stats.islandGot = 1, и причина пропадала (тест падал только в эти дни)
  edit(1, (u) => { u.trophies = 0; u.stats.island = 0; u.stats.best = 0; delete u.stats.islandGot; });
  assert.match((await call(1, 'guild/ads')).data.self, /Тебе нужно дойти до 2-го острова/);
});

test('доска обмена: лимиты обменов — в ответе доски; одно и то же предложение второй раз не отправить', async () => {
  const { call, edit, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  later(73);
  for (let k = 0; k < 4; k++) { edit(1, (u) => { addShards(u, EPIC[2 * k], 2); }); edit(2, (u) => { addShards(u, EPIC[2 * k + 1], 2); }); }
  let v = (await call(1, 'guild/ads')).data;
  assert.deepEqual(v.limits, { day: [0, TRADE.perDay], legendary: [0, TRADE.legendaryPerDay], mythic: [0, TRADE.mythicPerWeek] });
  assert.equal(v.adDays, GUILD.trade.adDays);
  const ad = await call(2, 'guild/ad/post', { give: EPIC[1], want: EPIC[0] });
  assert.ok(ad.ok, ad.error);
  const id = ad.data.ads.find((a) => a.mine).id;
  assert.ok((await call(1, 'guild/ad/take', { id })).ok);
  v = (await call(1, 'guild/ads')).data;
  assert.deepEqual(v.limits.day, [1, TRADE.perDay]);
  // предложение напрямую: второе такое же — отказ, другое — можно
  const o = await call(1, 'trade/offer', { to: 2, give: EPIC[2], want: EPIC[3] });
  assert.ok(o.ok, o.error);
  assert.match((await call(1, 'trade/offer', { to: 2, give: EPIC[2], want: EPIC[3] })).error, /Такое предложение уже отправлено/);
  assert.ok((await call(1, 'trade/offer', { to: 2, give: EPIC[4], want: EPIC[5] })).ok);
  // первое отклонили — то же самое снова можно
  assert.ok((await call(2, 'trade/decline', { id: o.data.id })).ok);
  assert.ok((await call(1, 'trade/offer', { to: 2, give: EPIC[2], want: EPIC[3] })).ok);
});
