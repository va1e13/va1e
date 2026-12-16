// Эмоции в бою (server/game/duel.js: emote): в живом бою эмоцию видит соперник — и в чужой ход, и в свой;
// чаще, чем раз в cooldownMs, не принимается; в бою с ИИ — только ответ бота; чужой бой и выдуманная эмоция — отказ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { EMOTES } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  return { db, call };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (ms) => { shift += ms; };

async function duel(call, a, b) {
  await call(a, 'me');
  const nb = (await call(b, 'me')).me.nick;
  await call(a, 'friends/add', { query: nb });
  assert.ok((await call(b, 'friends/accept', { id: a })).ok);
  assert.ok((await call(a, 'duel/invite', { id: b })).ok);
  const acc = await call(b, 'duel/accept', { from: a });
  assert.ok(acc.ok, acc.error);
  return acc.data.id;
}

test('живой бой: эмоцию видит соперник, свою — нет; номера растут; частые — не принимаются', async () => {
  const { call } = setup();
  const id = await duel(call, 21, 22);
  const s1 = await call(21, 'battle/emote', { battleId: id, e: 'hi' });
  assert.ok(s1.ok && s1.data.ok, s1.error);
  // соперник: и обычным опросом, и запросом «только эмоции» (так клиент спрашивает в свой ход)
  const p = (await call(22, 'pvp/poll', { battleId: id, since: 0 })).data;
  assert.deepEqual(p.emo, [{ n: 1, e: 'hi' }]);
  const only = (await call(22, 'pvp/poll', { battleId: id, emoOnly: true })).data;
  assert.deepEqual(only, { emo: [{ n: 1, e: 'hi' }], over: false }); // over — бой ещё идёт (20.11.2026, duel.js poll)
  // сам отправивший свою эмоцию в списке соперника не видит
  assert.deepEqual((await call(21, 'pvp/poll', { battleId: id, emoOnly: true })).data.emo, []);
  // сразу вторая — отказ без ошибки, после паузы — принята, номер следующий
  assert.equal((await call(21, 'battle/emote', { battleId: id, e: 'laugh' })).data.ok, false);
  later(EMOTES.cooldownMs + 10);
  assert.equal((await call(21, 'battle/emote', { battleId: id, e: 'laugh' })).data.ok, true);
  assert.equal((await call(22, 'battle/emote', { battleId: id, e: 'cry' })).data.ok, true);
  assert.deepEqual((await call(22, 'pvp/poll', { battleId: id, emoOnly: true })).data.emo, [{ n: 1, e: 'hi' }, { n: 2, e: 'laugh' }]);
  assert.deepEqual((await call(21, 'pvp/poll', { battleId: id, emoOnly: true })).data.emo, [{ n: 3, e: 'cry' }]);
});

test('эмоции: выдуманная и в чужом бою — отказ; сопернику отдаются только последние пять', async () => {
  const { call } = setup();
  const id = await duel(call, 31, 32);
  assert.equal((await call(31, 'battle/emote', { battleId: id, e: 'nope' })).ok, false);
  await call(33, 'me');
  assert.equal((await call(33, 'battle/emote', { battleId: id, e: 'hi' })).ok, false);
  for (let k = 0; k < 7; k++) { later(EMOTES.cooldownMs + 10); assert.equal((await call(31, 'battle/emote', { battleId: id, e: EMOTES.ids[k] })).data.ok, true); }
  const emo = (await call(32, 'pvp/poll', { battleId: id, emoOnly: true })).data.emo;
  assert.deepEqual(emo.map((x) => x.n), [3, 4, 5, 6, 7]);
});

test('бой с ИИ: эмоция принимается, отвечает только бот и только эмоцией из списка', async () => {
  const { call } = setup();
  await call(41, 'me');
  const b = await call(41, 'battle/start');
  assert.ok(b.ok, b.error);
  const rnd = Math.random;
  try {
    Math.random = () => 0; // бот отвечает всегда
    const r = await call(41, 'battle/emote', { battleId: b.data.id, e: 'hi' });
    assert.ok(r.ok && r.data.ok, r.error);
    if (b.data.opp.kind === 'bot' && !b.data.opp.tutorial) assert.ok(EMOTES.replies.hi.includes(r.data.reply));
    else assert.equal(r.data.reply, null);
    Math.random = () => 0.999; // бот молчит
    assert.equal((await call(41, 'battle/emote', { battleId: b.data.id, e: 'hi' })).data.reply, null);
  } finally { Math.random = rnd; }
});
