// Обучение: подарок на прокачку и награда за прохождение — один раз, сколько бы раз его ни проходили заново
// (настройки → повтор, tutorial/restart); пропуск — без награды, но после пропуска её ещё можно получить, пройдя
// обучение. Повтор не закрывает Испытания. Клиент на повторе ничего не обещает и не заставляет тратить (tutorial.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { TUTORIAL } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  const res = (uid) => { const u = loadUser(db, uid); return { iskry: u.iskry, verse: u.tickets.verse, std: u.tickets.std }; };
  return { db, call, res };
}

test('обучение: подарок и награда — один раз, повторы ничего не дают', async () => {
  const { call, res } = setup();
  await call(1, 'me');
  const start = res(1);
  assert.deepEqual((await call(1, 'tutorial/gift')).data, TUTORIAL.gift);
  assert.deepEqual((await call(1, 'tutorial/done')).data, TUTORIAL.reward);
  const after = res(1);
  assert.equal(after.iskry, start.iskry + TUTORIAL.gift.iskry + TUTORIAL.reward.iskry);
  assert.equal(after.verse, start.verse + TUTORIAL.reward.ticketsVerse);
  for (let k = 0; k < 5; k++) {
    const r = await call(1, 'tutorial/restart');
    assert.equal(r.me.tutorial.done, false);
    assert.equal(r.me.tutorial.rewarded, true, 'повтор: награда уже получена — клиент это видит');
    assert.deepEqual((await call(1, 'tutorial/gift')).data, {});
    assert.deepEqual((await call(1, 'tutorial/done')).data, {});
  }
  assert.deepEqual(res(1), after, 'пять повторов — ни искры, ни билета');
});

test('обучение: пропуск — без награды; пройти потом — награда один раз', async () => {
  const { call, res } = setup();
  await call(2, 'me');
  const start = res(2);
  await call(2, 'tutorial/skip');
  assert.deepEqual(res(2), start, 'пропуск ничего не даёт');
  await call(2, 'tutorial/restart');
  assert.equal((await call(2, 'me')).me.tutorial.rewarded, false, 'награды ещё не было — это не повтор');
  assert.deepEqual((await call(2, 'tutorial/done')).data, TUTORIAL.reward);
  await call(2, 'tutorial/restart');
  assert.deepEqual((await call(2, 'tutorial/done')).data, {});
  assert.equal(res(2).iskry, start.iskry + TUTORIAL.reward.iskry);
});

test('повтор обучения не закрывает Испытания', async () => {
  const { db, call } = setup();
  await call(3, 'me');
  const u = loadUser(db, 3);
  u.stats.island = 1;
  saveUser(db, u);
  await call(3, 'tutorial/done');
  assert.equal((await call(3, 'me')).me.trials.open, true);
  await call(3, 'tutorial/restart');
  assert.equal((await call(3, 'me')).me.trials.open, true, 'идёт повтор — Испытания открыты');
});

// Обучение гильдий (16.11.2026): два обхода — «гильдии открылись» и разделы своей гильдии. Пройденный или пропущенный
// обход сам больше не начинается: клиент шлёт tutorial/tour, сервер хранит список отдельно от подсказок.
test('обходы новых разделов: запоминаются, не сбрасываются подсказками и повтором обучения', async () => {
  const { call } = setup();
  assert.deepEqual((await call(4, 'me')).me.tutorial.tours, [], 'у нового игрока пройденных обходов нет');
  await call(4, 'tutorial/tour', { id: 'guildIntro' });
  await call(4, 'tutorial/tour', { id: 'guildTour' });
  await call(4, 'tutorial/tour', { id: 'guildIntro' }); // второй раз — не дубль
  assert.deepEqual((await call(4, 'me')).me.tutorial.tours, ['guildTour', 'guildIntro']);
  await call(4, 'tutorial/hint', { id: 'shop' });
  await call(4, 'tutorial/hints', { on: false });
  const on = await call(4, 'tutorial/hints', { on: true });
  assert.deepEqual(on.me.tutorial.seen, [], 'подсказки включили снова — они покажутся заново');
  assert.deepEqual(on.me.tutorial.tours, ['guildTour', 'guildIntro'], 'а обходы — нет');
  assert.deepEqual((await call(4, 'tutorial/restart')).me.tutorial.tours, ['guildTour', 'guildIntro'], 'повтор обучения обходы не возвращает');
});

test('обходы: имя — только короткая строка из букв и цифр, список не растёт без конца', async () => {
  const { call } = setup();
  await call(5, 'me');
  for (const id of [['guildIntro'], { a: 1 }, 7, null, '', 'A', 'x', '../x', 'guild intro', '__proto__', 'a'.repeat(30)]) await call(5, 'tutorial/tour', { id });
  assert.deepEqual((await call(5, 'me')).me.tutorial.tours, [], 'чужое в теле запроса в список не попадает');
  for (let k = 0; k < 40; k++) await call(5, 'tutorial/tour', { id: 'tour' + k });
  const tours = (await call(5, 'me')).me.tutorial.tours;
  assert.equal(tours.length, 20);
  assert.equal(tours.at(-1), 'tour39');
});
