// Доска обмена гильдии, жалоба 25.11.2026 (хозяин игры: «когда висит обмен на доске в гильдии, его принять не могут, когда
// есть лишние осколки», «на мифик конкретно было»). На живой доске висело одно Mythic-объявление; осколки нужной тянки (3 и 2,
// свои, не из наград) были у двоих участников, но им мешали правила: в гильдии они были 2,9 и 2,8 суток (доска — с 3 суток,
// а писало «через 1 дн.»), потом — комиссия Mythic 1500 искр при 18 и 60 у них, и эта причина лежала в свёрнутом «Сейчас
// нельзя». Хозяин игры выбрал «Показать причину»: правила те же, срок меньше суток — часами, в отказе по комиссии — сколько
// искр у игрока, у чужого объявления — have (сколько у меня свободных осколков нужной тянки: есть — клиент не прячет его в
// «Сейчас нельзя»), у своего — stuck (не возьмут из-за меня самого: лимиты, искры).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS } from '../server/config.js';
GUILD.chat.events = false;
import { POOL_ALL } from '../server/cards.js';
import { addShards } from '../server/game/user.js';
import { logTrade } from '../server/game/trade.js';
import { trText } from '../server/i18n.js';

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
  // искры ставим после первого запроса игрока в этот день: смена дня и сезона начисляет своё (см. guild-b.test.js)
  const iskry = async (id, n) => { await call(id, 'me'); edit(id, (u) => { u.iskry = n; }); };
  return { db, call, edit, mk, iskry };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const MYTH = POOL_ALL.filter((c) => c.rarity === 'mythic').map((c) => c.id);
const fee = TRADE.fee.mythic;

test('жалоба на Mythic 25.11.2026: осколок есть, а мешают стаж и комиссия — срок часами, в отказе видно свои искры, объявление не прячется', async () => {
  const { db, call, edit, mk, iskry } = setup();
  for (const id of [1, 2, 3, 4]) await mk(id);
  const g = await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink' });
  assert.ok(g.ok, g.error);
  later(24); // автор в гильдии на сутки дольше остальных
  for (const id of [2, 3, 4]) assert.ok((await call(id, 'guild/join', { id: g.data.created })).ok);
  later(70); // остальным в гильдии 70 ч из 72
  const [G, W] = MYTH;
  edit(1, (u) => { addShards(u, G, 1); });
  edit(2, (u) => { addShards(u, W, 3); }); // как на живой доске: 3 и 2 своих осколка нужной тянки, она ещё не открыта
  edit(3, (u) => { addShards(u, W, 2); });
  assert.ok((await call(1, 'guild/ad/post', { give: G, want: W })).ok);

  // до 3 суток в гильдии — срок часами, а не «через 1 дн.»
  let v = (await call(2, 'guild/ads')).data;
  assert.equal(v.self, 'Доска обмена откроется через 2 ч. в гильдии');
  assert.match((await call(2, 'guild/ad/take', { id: v.ads[0].id })).error, /^Обмен в гильдии откроется через 2 ч\.: оба должны пробыть в ней 3 дн\.$/);

  later(3);
  await iskry(2, 18); await iskry(3, 60);
  v = (await call(2, 'guild/ads')).data;
  assert.equal(v.self, null);
  const ad = v.ads[0];
  assert.equal(ad.have, 3, 'сколько у откликающегося свободных осколков нужной тянки');
  assert.equal(ad.block, `Комиссия за обмен — ${fee} искр, у тебя 18`);
  assert.equal((await call(3, 'guild/ads')).data.ads[0].block, `Комиссия за обмен — ${fee} искр, у тебя 60`);
  assert.equal((await call(2, 'guild/ad/take', { id: ad.id })).error, `Комиссия за обмен — ${fee} искр, у тебя 18`);
  // у кого осколка нет — have 0: такое объявление клиент по-прежнему сворачивает в «Сейчас нельзя»
  const v4 = (await call(4, 'guild/ads')).data.ads[0];
  assert.equal(v4.have, 0);
  assert.match(v4.block, /У тебя нет свободного осколка/);
  // английскому игроку — тоже со сроком в часах и с его искрами
  assert.equal(trText('Доска обмена откроется через 2 ч. в гильдии'), 'The trade board unlocks after 2 more h in the guild');
  assert.equal(trText(`Комиссия за обмен — ${fee} искр, у тебя 18`), `The trade fee is ${fee} sparks, you have 18`);

  // искр хватает — обмен проходит как раньше
  await iskry(2, fee);
  const r = await call(2, 'guild/ad/take', { id: ad.id });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got, G);
  const u2 = loadUser(db, 2);
  assert.deepEqual([u2.iskry, u2.cards[W].s, u2.cards[G].s], [0, 2, 1]);
});

test('своё объявление: автор видит, если его сейчас не возьмут из-за него самого (лимит Mythic, искры); откликнуться — «осколок есть, пока нельзя»', async () => {
  const { call, edit, mk, iskry } = setup();
  for (const id of [1, 2]) await mk(id);
  const g = await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink' });
  assert.ok((await call(2, 'guild/join', { id: g.data.created })).ok);
  later(73);
  const [G, W] = MYTH;
  edit(1, (u) => { addShards(u, G, 2); });
  edit(2, (u) => { addShards(u, W, 2); });
  assert.ok((await call(1, 'guild/ad/post', { give: G, want: W })).ok);
  const mine = async () => (await call(1, 'guild/ads')).data.ads.find((a) => a.mine);
  const theirs = async () => (await call(2, 'guild/ads')).data.ads[0];
  let a = await mine();
  assert.equal(a.stuck, null);
  assert.equal(a.have, undefined, 'у своего объявления have нет');
  assert.equal((await theirs()).block, null);
  // у автора не хватает искр на комиссию — видит он сам, а откликающийся — «Участнику не хватает искр»
  await iskry(1, 900);
  assert.equal((await mine()).stuck, `Комиссия за обмен — ${fee} искр, у тебя 900`);
  let t = await theirs();
  assert.deepEqual([t.block, t.have], ['Участнику не хватает искр на комиссию', 2]);
  // у автора на этой неделе уже был обмен Mythic (объявление повесить можно, взять — нет)
  await iskry(1, 20000);
  edit(1, (u) => { logTrade(u, 'mythic', Date.now()); });
  assert.match((await mine()).stuck, /^У тебя уже был обмен Mythic на этой неделе$/);
  t = await theirs();
  assert.deepEqual([t.block, t.have], ['У участника уже был обмен Mythic на этой неделе', 2]);
  assert.match((await call(2, 'guild/ad/take', { id: t.id })).error, /У участника уже был обмен Mythic/);
});
