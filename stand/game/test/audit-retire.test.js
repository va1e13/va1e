// Переезд карт убранного верса (server/migrate.js), проверка 11.11.2026 на синтетической базе: повторный запуск ничего
// не меняет; осколки, звёзды, уровни, команды, слоты, витрина лавки и награды «на выбор» не теряются.
// Первые три проверки падали на прежнем коде (карта «сливалась» в чужую и теряла звёзды и уровень, награда «на выбор
// из убранного верса» переставала открываться), остальные — что уже было верно.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL, VERSE_IDS } from '../server/cards.js';
import { RARITY, TRANSFORM, levelCost, transformEssence, redStarEssence } from '../server/config.js';
import { retireVerses } from '../server/migrate.js';

const P = 42;
async function player() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(P) } }, body);
  await call('me');
  return { db, api, call };
}
const ofRarity = (r) => POOL_ALL.filter((c) => c.rarity === r).map((c) => c.id);
const levelsCost = (lv, rarity) => { let n = 0; for (let l = 1; l < lv; l++) n += levelCost(l, rarity); return n; };

test('убранный верс: все карты этой редкости уже открыты — звёзды и уровень возвращаются осколками и искрами', async () => {
  const { db } = await player();
  const u = loadUser(db, P);
  const rare = ofRarity('rare'); // sxf-5 была Rare
  for (const id of rare) u.cards[id] = { u: 1, st: 1, lv: 1, s: 0 };
  u.cards['sxf-5'] = { u: 1, st: 3, lv: 25, s: 4, b: 2 };
  u.iskry = 100;
  saveUser(db, u);
  retireVerses(db);
  const v = loadUser(db, P);
  const R = RARITY.rare;
  assert.equal(v.cards[rare[0]].s, 4 + R.unlock + R.stars[0] + R.stars[1], 'осколки, цена открытия и осколки, ушедшие на две звезды');
  assert.equal(v.cards[rare[0]].b, 2, 'привязанные осколки остались привязанными');
  assert.equal(v.iskry, 100 + levelsCost(25, 'rare'), 'искры, потраченные на 24 уровня');
  assert.equal(v.cards[rare[0]].st, 1, 'сама карта, куда слили, не тронута');

  // преображённая: ещё эссенция, искры Преображения и осколки красно-чёрной звезды
  const { db: db2 } = await player();
  const w = loadUser(db2, P);
  const epic = ofRarity('epic'); // sxf-3 была Epic
  for (const id of epic) w.cards[id] = { u: 1, st: 1, lv: 1, s: 0 };
  w.cards['sxf-3'] = { u: 1, st: 7, lv: 62, s: 1, art: 2 };
  w.iskry = 0; w.essence = 5;
  saveUser(db2, w);
  retireVerses(db2);
  const x = loadUser(db2, P);
  const E = RARITY.epic;
  assert.equal(x.cards[epic[0]].s, 1 + E.unlock + E.stars.reduce((a, n) => a + n, 0) + E.stars[0]);
  assert.equal(x.essence, 5 + transformEssence('epic') + redStarEssence('epic', 2));
  assert.equal(x.iskry, levelsCost(62, 'epic') + TRANSFORM.iskry.epic);
});

test('убранный верс: есть ещё не открытая карта этой редкости — тянка переезжает в неё со звёздами и уровнем', async () => {
  const { db, call } = await player();
  const u = loadUser(db, P);
  const rare = ofRarity('rare');
  for (const id of rare) u.cards[id] = { u: 1, st: 1, lv: 1, s: 0 };
  // не из команды: стартовые карты у новичка случайные, и «закрытая» карта, уже стоящая в команде, после переезда
  // оказалась бы в ней дважды — переезд убрал бы повтор, и проверка места падала примерно в каждом четвёртом прогоне
  const locked = rare.find((id) => !u.team.ids.includes(id));
  u.cards[locked] = { u: 0, st: 0, lv: 0, s: 1, b: 1 }; // осколок есть, карта не открыта
  u.cards['sxf-5'] = { u: 1, st: 3, lv: 25, s: 4, b: 2 };
  u.team.ids[4] = 'sxf-5';
  u.iskry = 100;
  saveUser(db, u);
  retireVerses(db);
  const v = loadUser(db, P);
  assert.deepEqual(v.cards[locked], { u: 1, st: 3, lv: 25, s: 5, b: 3 }, 'звёзды и уровень целы, осколки сложились');
  assert.equal(v.iskry, 100, 'возвращать нечего');
  assert.equal(v.team.ids[4], locked, 'в команде — на том же месте');
  assert.ok((await call('me')).me.cards[locked].unlocked);
});

test('убранный верс: награда «на выбор» из него снова открывается', async () => {
  const { db, call } = await player();
  const u = loadUser(db, P);
  const other = VERSE_IDS[0];
  u.claims = [
    { id: 1, rarity: 'mythic', count: 1, full: false, verse: 'sxf', source: 'old-banner' },
    { id: 2, rarity: 'legendary', count: 2, full: false, verse: null, verses: ['sxf', other], source: 'pass-1-p5' },
    { id: 3, rarity: 'epic', count: 1, full: false, verse: null, verses: ['sxf'], source: 'pass-1-p7' },
  ];
  u.nextClaimId = 4;
  saveUser(db, u);
  retireVerses(db);
  const me = (await call('me')).me;
  assert.equal(me.claims.length, 3, 'награды на месте');
  for (const c of me.claims) assert.ok(c.options.length > 0, `награда ${c.id}: есть из кого выбрать`);
  assert.ok(me.claims[1].options.every((id) => CARD[id].verse === other), 'у награды двух баннеров остался второй верс');
  const pick = me.claims[0].options[0];
  const r = await call('claim/resolve', { claimId: 1, cardId: pick });
  assert.ok(r.ok && r.data.cardId === pick);
});

// ---------- уже было верно: остаётся под проверкой ----------

test('убранный верс: повторный запуск ничего не меняет; команда, слоты, витрина, лавка, обмен и бой — целы', async () => {
  const { db, call } = await player();
  await call('shop'); // витрина лавки
  await call('dev/grant', { iskry: 5000 });
  const u = loadUser(db, P);
  const start = (await call('battle/start')).data;
  u.lastOpp = loadUser(db, P).lastOpp;
  u.cards['sxf-1'] = { u: 1, st: 2, lv: 12, s: 1 }; // Mythic
  u.cards['sxf-8'] = { u: 1, st: 5, lv: 50, s: 9, b: 3 }; // Common
  u.cards['sxf-9'] = { u: 0, st: 0, lv: 0, s: 0 }; // пустая запись
  const keep = u.team.ids.slice(0, 3);
  u.team = { ids: [...keep, 'sxf-1', 'sxf-8'], captain: 'sxf-1' };
  u.slots = [{ ids: [...u.team.ids], captain: 'sxf-1' }, { ids: ['sxf-8', ...keep, 'sxf-1'], captain: 'sxf-8' }, null, null, null];
  u.mainSlot = 0;
  u.profile.avatar = 'sxf-1';
  u.profile.showcase = ['sxf-1', keep[0], 'sxf-8'];
  u.profile.titles.push('verse_sxf'); u.profile.title = 'verse_sxf';
  u.shop.slots[1] = { ...u.shop.slots[1], id: 'sxf-2', rarity: 'legendary', count: 1, price: RARITY.legendary.buy, bought: false };
  const power = (await call('me')).me.power;
  saveUser(db, u);
  db.prepare("INSERT INTO trades (from_id, to_id, give, want, rarity, status, created_at, updated_at) VALUES (?, ?, 'sxf-8', ?, 'common', 'pending', 1, 1)").run(P, 43, ofRarity('common')[0]);
  db.prepare('UPDATE battles SET state = replace(state, ?, ?) WHERE id = ?').run(`"id":"${start.state.sides.A.units[0].id}"`, '"id":"sxf-8"', start.id);

  const r = retireVerses(db);
  assert.deepEqual({ users: r.users, cards: r.cards }, { users: 1, cards: 3 });
  const v = loadUser(db, P);
  const text = JSON.stringify(v);
  assert.ok(!/"sxf-\d+"/.test(text), 'ссылок на убранные карты у игрока не осталось');
  const mythic = v.team.ids[3], common = v.team.ids[4];
  assert.equal(CARD[mythic].rarity, 'mythic');
  assert.equal(CARD[common].rarity, 'common');
  assert.deepEqual(v.cards[mythic], { u: 1, st: 2, lv: 12, s: 1 }, 'Mythic: звёзды, уровень, осколки');
  assert.deepEqual(v.cards[common], { u: 1, st: 5, lv: 50, s: 9, b: 3 }, 'Common: звёзды, уровень, осколки, привязка');
  assert.deepEqual(v.team, { ids: [...keep, mythic, common], captain: mythic });
  assert.deepEqual(v.slots[0], v.team);
  assert.deepEqual(v.slots[1], { ids: [common, ...keep, mythic], captain: common });
  assert.equal(v.profile.avatar, mythic);
  assert.deepEqual(v.profile.showcase, [mythic, keep[0], common]);
  assert.ok(!v.profile.titles.includes('verse_sxf') && v.profile.titles.includes(v.profile.title));
  assert.equal(CARD[v.shop.slots[1].id].rarity, 'legendary', 'в лавке — карта той же редкости');
  assert.equal(v.shop.slots[1].price, RARITY.legendary.buy, 'за ту же цену');
  assert.equal(db.prepare('SELECT status FROM trades').get().status, 'declined', 'обмен убранной картой отменён');
  assert.ok(!db.prepare('SELECT state FROM battles WHERE id = ?').get(start.id).state.includes('sxf-'), 'в идущем бою — тоже');
  const me = (await call('me')).me;
  assert.equal(me.power, v.power);
  assert.ok(me.power > 0 && power > 0);
  assert.ok((await call('battle/current')).data, 'бой открывается');

  // второй, третий запуск — ничего
  const again = retireVerses(db);
  assert.deepEqual({ users: again.users, cards: again.cards }, { users: 0, cards: 0 });
  assert.deepEqual(loadUser(db, P), loadUser(db, P));
  const snap = JSON.stringify(db.prepare('SELECT data, power, mpow, trophies FROM users ORDER BY id').all());
  retireVerses(db);
  assert.equal(JSON.stringify(db.prepare('SELECT data, power, mpow, trophies FROM users ORDER BY id').all()), snap);
});

test('убранный верс: покупки за звёзды, журнал и искры переезд не трогает', async () => {
  const { db, call } = await player();
  await call('stars/dev-buy', { pack: 'p50' });
  const u = loadUser(db, P);
  u.cards['sxf-8'] = { u: 1, st: 1, lv: 3, s: 2 };
  saveUser(db, u);
  const money = () => JSON.stringify([db.prepare('SELECT * FROM purchases').all(), db.prepare('SELECT * FROM transactions').all()]);
  const before = money();
  retireVerses(db);
  const v = loadUser(db, P);
  assert.equal(money(), before);
  assert.equal(v.iskry, u.iskry);
  assert.deepEqual(v.purchases, u.purchases);
  assert.deepEqual(v.tickets, u.tickets);
});
