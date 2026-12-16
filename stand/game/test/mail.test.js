// Почта (17.11.2026, game/mail.js): админ пишет письмо всем или игроку, с наградой или без; игрок видит его в почте, счётчик —
// в me.mail, награду забирает один раз; «всем» — только тем, кто был в игре при отправке (с галочкой «и новым» — и пришедшим
// позже); отозванное и истёкшее пропадает; писать могут только админы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';

// часы сервера — Date.now: tick сдвигает их вперёд (после теста — обратно)
const realNow = Date.now;
let shift = 0;
Date.now = () => realNow() + shift;
process.on('exit', () => { Date.now = realNow; });
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  return { db, call, tick: (ms) => { shift += ms; } };
}

test('письмо всем с наградой: видят игроки, счётчик, забрать один раз', async () => {
  const { call } = setup();
  await call(1, 'me'); await call(2, 'me'); await call(3, 'me');
  const sent = await call(1, 'admin/mail/send', { to: 'all', title: 'Спасибо, что играете', body: 'Держите подарок\nот команды', reward: { iskry: 500, ticketsVerse: 2 } });
  assert.ok(sent.ok, sent.error);
  assert.equal(sent.data.mail.sent[0].reach, 3);
  const me = await call(2, 'me');
  assert.deepEqual([me.me.mail.n, me.me.mail.unread, me.me.mail.rewards], [1, 1, 1]);
  assert.equal(me.me.mail.top.raw, 'Спасибо, что играете');
  const list = await call(2, 'mail');
  assert.ok(list.ok, list.error);
  assert.equal(list.me, undefined, 'список — лёгкий ответ');
  const L = list.data.list[0];
  assert.equal(L.raw.title, 'Спасибо, что играете');
  assert.equal(L.raw.body, 'Держите подарок\nот команды');
  assert.deepEqual(L.reward, { iskry: 500, ticketsVerse: 2 });
  assert.equal(L.read, false);
  assert.ok((await call(2, 'mail/read', { id: L.id })).ok);
  const before = (await call(2, 'me')).me;
  assert.equal(before.mail.unread, 0);
  assert.equal(before.mail.n, 1, 'прочитано, но награда не забрана — письмо всё ещё ждёт');
  const c = await call(2, 'mail/claim', { id: L.id });
  assert.ok(c.ok, c.error);
  assert.equal(c.me.iskry, before.iskry + 500);
  assert.equal(c.me.tickets.verse, before.tickets.verse + 2);
  assert.equal(c.me.mail.n, 0);
  const again = await call(2, 'mail/claim', { id: L.id });
  assert.equal(again.ok, false);
  assert.match(again.error, /уже получена/);
  const other = (await call(3, 'me')).me.mail;
  assert.equal(other.rewards, 1, 'у другого игрока награда своя');
});

test('личное письмо видит только адресат; без награды — нечего забирать', async () => {
  const { call } = setup();
  await call(1, 'me'); await call(2, 'me'); await call(3, 'me');
  const s = await call(1, 'admin/mail/send', { to: 2, title: 'Про твою покупку', body: 'Мы всё проверили' });
  assert.ok(s.ok, s.error);
  assert.equal((await call(2, 'mail')).data.list.length, 1);
  assert.equal((await call(3, 'mail')).data.list.length, 0);
  const id = (await call(2, 'mail')).data.list[0].id;
  assert.equal((await call(3, 'mail/read', { id })).ok, false, 'чужое письмо не открыть');
  const c = await call(2, 'mail/claim', { id });
  assert.equal(c.ok, false);
  assert.match(c.error, /нет награды/);
});

test('«всем» — без пришедших позже; с «и новым» — им тоже; «Забрать всё», тянка на выбор', async () => {
  const { call, tick } = setup();
  await call(1, 'me'); await call(2, 'me');
  tick(1000);
  assert.ok((await call(1, 'admin/mail/send', { to: 'all', title: 'Старым', body: 'Только тем, кто уже играет', reward: { iskry: 100 } })).ok);
  assert.ok((await call(1, 'admin/mail/send', { to: 'all', title: 'Всем и новым', body: 'И тем, кто придёт', reward: { iskry: 50, pick: { rarity: 'epic', n: 2 } }, newToo: true })).ok);
  tick(1000);
  await call(9, 'me');
  const newbie = (await call(9, 'mail')).data.list.map((m) => m.raw.title);
  assert.deepEqual(newbie, ['Всем и новым']);
  const before = (await call(2, 'me')).me;
  const all = await call(2, 'mail/claim-all');
  assert.ok(all.ok, all.error);
  assert.equal(all.data.n, 2);
  assert.equal(all.data.got.iskry, 150);
  assert.equal(all.me.iskry, before.iskry + 150);
  assert.equal(all.me.claims.length, before.claims.length + 2, 'две Epic на выбор');
  assert.equal((await call(2, 'mail/claim-all')).ok, false, 'второй раз — нечего забирать');
});

test('отозванное и истёкшее пропадают; писать — только админам; пределы награды', async () => {
  const { call, tick } = setup();
  await call(1, 'me'); await call(2, 'me');
  assert.equal((await call(2, 'admin/mail/send', { to: 'all', title: 'x', body: 'y' })).ok, false, 'не админ');
  assert.equal((await call(1, 'admin/mail/send', { to: 'all', title: 'x', body: 'y', reward: { iskry: 10_000_000 } })).ok, false, 'предел');
  assert.equal((await call(1, 'admin/mail/send', { to: 'all', title: '', body: 'y' })).ok, false, 'без заголовка');
  const a = await call(1, 'admin/mail/send', { to: 'all', title: 'Отзовём', body: 'тест', reward: { iskry: 10 } });
  const b = await call(1, 'admin/mail/send', { to: 'all', title: 'На день', body: 'тест', days: 1 });
  assert.ok(a.ok && b.ok);
  assert.equal((await call(2, 'mail')).data.list.length, 2);
  const id = a.data.mail.sent.find((m) => m.title === 'Отзовём').id;
  assert.ok((await call(1, 'admin/mail/revoke', { id })).ok);
  assert.deepEqual((await call(2, 'mail')).data.list.map((m) => m.raw.title), ['На день']);
  tick(86400e3 + 1000);
  assert.equal((await call(2, 'mail')).data.list.length, 0, 'срок вышел');
  assert.equal((await call(2, 'me')).me.mail.n, 0);
});
