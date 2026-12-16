// Лист Испытаний, третий разбор 16.11.2026: будущие боссы в ряду — с правилом, стилем, приёмом и советом (предпросмотр по
// нажатию); в me.trials — ближайшая цель для плитки на арене: ступень с первой победой и осколок Mythic недели.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { BOSSES, TRIALS, weekKey } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { call, edit };
}
const ready = (u) => { u.stats.island = 1; u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; };

test('ряд боссов: у каждого — правило, стиль, роль, приём и совет', async () => {
  const { call, edit } = setup();
  await call(1, 'me');
  edit(1, ready);
  const v = (await call(1, 'trials')).data;
  assert.equal(v.week.length, BOSSES.length);
  for (const x of v.week) {
    assert.ok(x.rule?.text && x.rule.kind, `правило у ${x.id}`);
    assert.ok(x.style && x.role && x.rarity && x.verseName, `стиль, роль, редкость, верс у ${x.id}`);
    assert.ok(x.move?.name && x.move.text && x.move.kind, `приём у ${x.id}`);
    assert.ok(x.tip, `совет у ${x.id}`);
  }
  assert.equal(v.week[0].id, v.queen.id, 'первый — босс дня');
});

test('ближайшая цель на плитке: первая победа на открытой ступени, осколок Mythic недели', async () => {
  const { call, edit } = setup();
  await call(2, 'me');
  edit(2, ready);
  let t = (await call(2, 'me')).me.trials;
  assert.deepEqual(t.firstWin, { n: 1, essence: TRIALS.steps[0].first }, 'новичку — I ступень');
  assert.equal(t.mythic, false, 'V ещё закрыта');
  edit(2, (u) => { u.trials = { day: '', wins: 0, losses: 0, open: 3, first: [1, 2], week: weekKey(), queens: [], slotFor: {} }; });
  t = (await call(2, 'me')).me.trials;
  assert.equal(t.firstWin.n, 3, 'I и II пройдены — III');
  edit(2, (u) => { u.trials.open = 5; u.trials.first = [1, 2, 3, 4, 5]; });
  t = (await call(2, 'me')).me.trials;
  assert.equal(t.firstWin, null, 'все первые победы взяты');
  assert.equal(t.mythic, true, 'V открыта, осколок недели не взят');
  edit(2, (u) => { u.trials.queens = ['x']; });
  assert.equal((await call(2, 'me')).me.trials.mythic, false, 'осколок этой недели взят');
  edit(2, (u) => { u.trials.week = 'w0'; });
  assert.equal((await call(2, 'me')).me.trials.mythic, true, 'прошлая неделя не считается');
});
