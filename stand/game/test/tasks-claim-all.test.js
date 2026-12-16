// Вкладка «Задания» (разбор вкладок наград 16.11.2026, п. 7): «Забрать всё» — task/claim { id: 'ready' } забирает все выполненные
// задания разом и бонус за все, если после этого забраны все четыре; нечего забирать — отказ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { REWARDS } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const done = (u, ids) => { for (const id of ids) u.daily.tasks[id] = REWARDS.tasks.find((t) => t.id === id).goal; };

test('«Забрать всё»: выполненные задания разом, бонус — когда забраны все четыре', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  assert.equal((await call(1, 'task/claim', { id: 'ready' })).ok, false, 'ничего не выполнено — отказ');
  const [a, b, c, e] = REWARDS.tasks.map((t) => t.id);
  edit(1, (u) => done(u, [a, b]));
  const i0 = loadUser(db, 1).iskry;
  let r = await call(1, 'task/claim', { id: 'ready' });
  assert.ok(r.ok, r.error);
  const two = REWARDS.tasks.filter((t) => [a, b].includes(t.id)).reduce((s, t) => s + t.reward, 0);
  assert.deepEqual([r.data.iskry, r.data.tasks, r.data.bonus], [two, 2, false]);
  assert.equal(loadUser(db, 1).iskry, i0 + two);
  assert.equal((await call(1, 'task/claim', { id: 'ready' })).ok, false, 'всё выполненное уже забрано');
  edit(1, (u) => done(u, [c, e]));
  r = await call(1, 'task/claim', { id: 'ready' });
  const rest = REWARDS.tasks.filter((t) => [c, e].includes(t.id)).reduce((s, t) => s + t.reward, 0);
  assert.deepEqual([r.data.iskry, r.data.tasks, r.data.bonus], [rest + REWARDS.tasksAllBonus, 2, true]);
  const u = loadUser(db, 1);
  assert.equal(u.daily.allClaimed, true);
  assert.equal(u.daily.tasksClaimed.length, REWARDS.tasks.length);
  assert.equal((await call(1, 'task/claim', { id: 'all' })).ok, false, 'бонус второй раз не дают');
});

test('«Забрать всё» забирает и бонус, если задания уже забраны по одному', async () => {
  const { call, edit } = setup();
  await call(2, 'me');
  edit(2, (u) => done(u, REWARDS.tasks.map((t) => t.id)));
  for (const t of REWARDS.tasks) assert.ok((await call(2, 'task/claim', { id: t.id })).ok);
  const r = await call(2, 'task/claim', { id: 'ready' });
  assert.ok(r.ok, r.error);
  assert.deepEqual([r.data.iskry, r.data.tasks, r.data.bonus], [REWARDS.tasksAllBonus, 0, true]);
});
