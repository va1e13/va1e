// Повтор запроса после обрыва связи (03.12.2026, server/api.js handle, клиент — public/net.js). 02.12.2026 туннель до
// боевого сервера рвался по 10–30 с; клиент теперь повторяет неудачный запрос с той же меткой x-req. Если первая
// попытка дошла и выполнилась, а ответ пропал, повтор не должен выполнить действие второй раз: крутка — одна, ответ —
// тот же, профиль — свежий. Без метки (опросы, старый клиент) — всё как раньше.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi, REPLAY } from '../server/api.js';

function setup(bot = null) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', BOT_USERNAME: 'uwu_test_bot', TUNNEL_HOST: 'uwu.example' }, bot });
  const call = async (uid, name, body = {}, xr) => {
    const req = { headers: { 'x-dev-user': String(uid), ...(xr ? { 'x-req': xr } : {}) } };
    try {
      return await api.handle(name, req, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const iskry = (uid, n) => { const u = loadUser(db, uid); u.iskry = n; saveUser(db, u); };
  return { db, api, call, iskry };
}
const ids = (r) => r.data.results.map((x) => x.id).join(',');
const std = async (call, uid) => (await call(uid, 'me')).me.tickets.std;

test('повтор с той же меткой: крутка не выполняется второй раз, ответ тот же, профиль свежий', async () => {
  const { call } = setup();
  const before = await std(call, 1);
  const a = await call(1, 'pull', { kind: 'std', count: 1 }, 'req-aaaaaaaa');
  assert.ok(a.ok, a.error);
  assert.equal(a.me.tickets.std, before - 1);
  const again = await call(1, 'pull', { kind: 'std', count: 1 }, 'req-aaaaaaaa');
  assert.ok(again.ok);
  assert.equal(ids(again), ids(a), 'повтор отдаёт те же карты');
  assert.equal(again.me.tickets.std, before - 1, 'билет списан один раз');
  // между первой попыткой и повтором прошла другая крутка — профиль в повторе уже с ней
  const b = await call(1, 'pull', { kind: 'std', count: 1 }, 'req-bbbbbbbb');
  assert.ok(b.ok, b.error);
  const late = await call(1, 'pull', { kind: 'std', count: 1 }, 'req-aaaaaaaa');
  assert.equal(ids(late), ids(a));
  assert.equal(late.me.tickets.std, before - 2, 'профиль в повторе — нынешний');
});

test('новая метка, другой игрок, другой запрос и запрос без метки — выполняются как обычно', async () => {
  const { call } = setup();
  const t0 = await std(call, 2);
  await call(2, 'pull', { kind: 'std', count: 1 }, 'same-0000001');
  await call(2, 'pull', { kind: 'std', count: 1 }, 'same-0000002');
  await call(2, 'pull', { kind: 'std', count: 1 });
  await call(2, 'pull', { kind: 'std', count: 1 });
  assert.equal(await std(call, 2), t0 - 4, 'две разные метки и два запроса без метки — четыре крутки');
  // та же метка у другого игрока — его собственный запрос
  const o0 = await std(call, 3);
  const o = await call(3, 'pull', { kind: 'std', count: 1 }, 'same-0000001');
  assert.ok(o.ok, o.error);
  assert.equal(o.me.tickets.std, o0 - 1);
  // та же метка у другого запроса — ответ крутки не подставляется
  const shop = await call(2, 'shop', {}, 'same-0000001');
  assert.ok(shop.ok, shop.error);
  assert.equal(shop.data.results, undefined, 'ответ лавки, а не крутки');
});

test('метка не по форме — повтора нет, запрос выполняется', async () => {
  const { call } = setup();
  const t0 = await std(call, 4);
  for (const xr of ['short', 'bad label with spaces', 'x'.repeat(65), 'кириллица-метка']) {
    await call(4, 'pull', { kind: 'std', count: 1 }, xr);
    await call(4, 'pull', { kind: 'std', count: 1 }, xr);
  }
  assert.equal(await std(call, 4), t0 - 8);
});

test('отказ игры повторяется тем же отказом, а не выполняет запрос', async () => {
  const { call, iskry } = setup();
  await call(5, 'me');
  iskry(5, 0);
  const no = await call(5, 'pull', { kind: 'verse', count: 10 }, 'deny-1234567');
  assert.equal(no.ok, false);
  iskry(5, 1e6); // искры появились, но это повтор той же попытки
  const again = await call(5, 'pull', { kind: 'verse', count: 10 }, 'deny-1234567');
  assert.deepEqual(again, no);
  const fresh = await call(5, 'pull', { kind: 'verse', count: 10 }, 'deny-7654321');
  assert.ok(fresh.ok, fresh.error);
});

test('повтор, пока первая попытка ещё идёт, ждёт её ответ: Telegram спрошен один раз', async () => {
  let calls = 0;
  const bot = async () => { calls++; await new Promise((r) => setTimeout(r, 60)); return { id: `prep-${calls}` }; };
  const { call } = setup(bot);
  await call(6, 'me');
  const body = { url: 'https://uwu.example/share/6.jpg?v=1', caption: 'карта' };
  const [a, b] = await Promise.all([call(6, 'share/prepare', body, 'flight-12345'), call(6, 'share/prepare', body, 'flight-12345')]);
  assert.ok(a.ok, a.error);
  assert.equal(calls, 1);
  assert.equal(a.data.id, 'prep-1');
  assert.equal(b.data.id, 'prep-1');
  const c = await call(6, 'share/prepare', body, 'flight-67890');
  assert.equal(c.data.id, 'prep-2');
});

test('ответ помнится REPLAY.ms, меток не больше REPLAY.max', async () => {
  const keep = { ...REPLAY };
  try {
    const { call } = setup();
    const t0 = await std(call, 7);
    REPLAY.ms = 0; // срок вышел — запрос выполняется заново
    await call(7, 'pull', { kind: 'std', count: 1 }, 'ttl-00000001');
    await call(7, 'pull', { kind: 'std', count: 1 }, 'ttl-00000001');
    assert.equal(await std(call, 7), t0 - 2);
    REPLAY.ms = keep.ms;
    REPLAY.max = 2; // третья метка вытесняет первую
    await call(7, 'pull', { kind: 'std', count: 1 }, 'cap-00000001');
    await call(7, 'pull', { kind: 'std', count: 1 }, 'cap-00000002');
    await call(7, 'pull', { kind: 'std', count: 1 }, 'cap-00000003');
    const t1 = await std(call, 7);
    const kept = await call(7, 'pull', { kind: 'std', count: 1 }, 'cap-00000003');
    assert.equal(kept.me.tickets.std, t1, 'свежая метка ещё помнится — крутки нет');
    const gone = await call(7, 'pull', { kind: 'std', count: 1 }, 'cap-00000001');
    assert.ok(gone.ok, gone.error);
    assert.equal(gone.me.tickets.std, t1 - 1, 'вытесненная метка — запрос выполнен заново');
  } finally {
    Object.assign(REPLAY, keep);
  }
});

test('лёгкий ответ (ход в бою) повторяется таким же, без профиля', async () => {
  const { call } = setup();
  await call(8, 'me');
  const st = await call(8, 'battle/start');
  assert.ok(st.ok, st.error);
  const act = { battleId: st.data.id, action: { type: 'auto', plain: true } };
  const a = await call(8, 'battle/act', act, 'act-11111111');
  assert.ok(a.ok, a.error);
  const again = await call(8, 'battle/act', act, 'act-11111111');
  assert.deepEqual(again.data, a.data, 'тот же ход, второй раз не сыгран');
  assert.equal(!!again.me, !!a.me);
  if (!a.data.result) { // бой идёт — следующий ход с новой меткой играется как обычно
    const next = await call(8, 'battle/act', act, 'act-22222222');
    assert.ok(next.ok, next.error);
    assert.notDeepEqual(next.data, a.data);
  }
});
