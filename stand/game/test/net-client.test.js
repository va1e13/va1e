// Повтор запроса в игре после обрыва связи (03.12.2026, public/net.js; сервер — test/net-replay.test.js). 02.12.2026
// туннель до боевого сервера рвался по 10–30 с: запрос висел или кончался страницей Cloudflare 502/530, и игра с первой
// неудачи показывала «Нет связи с игрой». Теперь: неудача — повтор с той же меткой x-req, пока не пройдёт NET.window;
// ответ игры (и с отказом, и 500 «Ошибка сервера») — сразу, без повтора; опросы — одна попытка без метки.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NET, NET_POLL, apiCall, attempt, reqId } from '../public/net.js';

const KEEP = { ...NET, gaps: [...NET.gaps] };
const realFetch = globalThis.fetch;
let sent;
// ответы по очереди: функция (init) → Response | Promise; последний повторяется
function script(...steps) {
  sent = [];
  globalThis.fetch = (url, init = {}) => {
    sent.push({ url, init, at: Date.now() });
    const step = steps[Math.min(sent.length - 1, steps.length - 1)];
    return Promise.resolve().then(() => step(init));
  };
}
const json = (obj, status = 200) => () => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const html = (status) => () => new Response(`<html><body>Error ${status}</body></html>`, { status, headers: { 'content-type': 'text/html' } });
const drop = () => () => Promise.reject(new TypeError('Failed to fetch'));
// висит, пока попытку не оборвут по времени
const hang = () => (init) => new Promise((_, no) => init.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))));

beforeEach(() => { Object.assign(NET, { window: 400, gaps: [10, 20, 30], timeout: 60, slow: 60, upload: 60 }); });
afterEach(() => { Object.assign(NET, KEEP); globalThis.fetch = realFetch; });

test('обрыв, страница Cloudflare 502, ответ — третья попытка проходит, метка у всех одна', async () => {
  script(drop(), html(502), json({ ok: true, data: { n: 1 } }));
  const j = await apiCall('pull', { 'x-dev-user': '1' }, { kind: 'std', count: 1 });
  assert.deepEqual(j, { ok: true, data: { n: 1 } });
  assert.equal(sent.length, 3);
  const marks = sent.map((s) => s.init.headers['x-req']);
  assert.match(marks[0], /^[0-9a-f]{24}$/);
  assert.ok(marks.every((m) => m === marks[0]), 'одна метка на все попытки');
  assert.equal(sent[0].url, '/api/pull');
  assert.equal(sent[0].init.method, 'POST');
  assert.equal(sent[0].init.body, JSON.stringify({ kind: 'std', count: 1 }));
  assert.equal(sent[0].init.headers['x-dev-user'], '1');
});

test('у разных запросов — разные метки', async () => {
  script(json({ ok: true }));
  await apiCall('pull', {}, {});
  await apiCall('pull', {}, {});
  assert.notEqual(sent[0].init.headers['x-req'], sent[1].init.headers['x-req']);
});

test('ошибки туннеля 503, 504, 520–530 — повтор; страница с кодом 200 вместо JSON — повтор', async () => {
  for (const s of [503, 504, 520, 524, 530]) {
    script(html(s), json({ ok: true }));
    assert.deepEqual(await apiCall('me', {}, {}), { ok: true }, String(s));
    assert.equal(sent.length, 2, String(s));
  }
  script(html(200), json({ ok: true }));
  assert.deepEqual(await apiCall('me', {}, {}), { ok: true });
  assert.equal(sent.length, 2);
  script(json({ success: false, errors: [] }), json({ ok: true })); // JSON, но не ответ игры
  assert.deepEqual(await apiCall('me', {}, {}), { ok: true });
  assert.equal(sent.length, 2);
});

test('ответ игры с отказом и «Ошибка сервера» (500, JSON) не повторяются', async () => {
  script(json({ ok: false, error: 'Не хватает искр' }));
  assert.deepEqual(await apiCall('pull', {}, {}), { ok: false, error: 'Не хватает искр' });
  assert.equal(sent.length, 1);
  script(json({ ok: false, error: 'Ошибка сервера' }, 500));
  assert.deepEqual(await apiCall('pull', {}, {}), { ok: false, error: 'Ошибка сервера' });
  assert.equal(sent.length, 1);
  script(json({ ok: false, error: 'Нужно открыть игру через Telegram' }, 401));
  assert.equal((await apiCall('me', {}, {})).ok, false);
  assert.equal(sent.length, 1);
});

test('попытка без ответа обрывается по NET.timeout, следующая проходит', async () => {
  script(hang(), json({ ok: true, data: 2 }));
  const t0 = Date.now();
  const j = await apiCall('pull', {}, {});
  assert.deepEqual(j, { ok: true, data: 2 });
  assert.equal(sent.length, 2);
  assert.ok(sent[0].init.signal.aborted, 'первая попытка оборвана');
  assert.ok(Date.now() - t0 >= NET.timeout - 5);
});

test('связь не вернулась за NET.window — null (игра покажет «Нет связи»), попыток — по паузам', async () => {
  script(drop());
  const t0 = Date.now();
  assert.equal(await apiCall('pull', {}, {}), null);
  const took = Date.now() - t0;
  assert.ok(took < NET.window + 100, `заняло ${took} мс`);
  assert.ok(sent.length >= 5, `попыток ${sent.length}`); // паузы 10, 20, 30, 30… за 400 мс
  for (let i = 1; i < sent.length; i++) assert.ok(sent[i].at - sent[i - 1].at >= 8, 'между попытками — пауза');
});

test('опрос — одна попытка и без метки', async () => {
  assert.ok(NET_POLL.has('duel/inbox') && NET_POLL.has('pvp/poll') && NET_POLL.has('guild/chat') && NET_POLL.has('world/chat'));
  script(drop(), json({ ok: true }));
  assert.equal(await apiCall('duel/inbox', {}, {}), null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].init.headers['x-req'], undefined);
});

test('медленные запросы и загрузка шапки ждут дольше обычного', async () => {
  Object.assign(NET, { timeout: 30, slow: 150, upload: 150 });
  // ответ через 80 мс; оборвали раньше — отказ, как у настоящего fetch
  const late = (init) => new Promise((ok, no) => {
    const t = setTimeout(() => ok(json({ ok: true })()), 80);
    init.signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('aborted', 'AbortError')); });
  });
  for (const name of ['pay/create', 'stars/invoice', 'guild/art']) {
    script(late);
    assert.deepEqual(await apiCall(name, {}, {}), { ok: true }, name);
    assert.equal(sent.length, 1, name);
  }
  script(late, json({ ok: true, again: 1 })); // обычный запрос за 30 мс не уложился — повтор
  assert.deepEqual(await apiCall('pull', {}, {}), { ok: true, again: 1 });
  assert.equal(sent.length, 2);
});

test('attempt: GET без тела и метки (запуск игры — состав карт)', async () => {
  script(json({ ok: true, data: { cards: [] } }));
  assert.deepEqual(await attempt('/api/roster', {}), { ok: true, data: { cards: [] } });
  assert.equal(sent[0].init.method, undefined);
  script(html(502));
  assert.equal(await attempt('/api/roster', {}), null);
});

test('reqId — 24 hex-знака, каждый раз новый', () => {
  const a = reqId(), b = reqId();
  assert.match(a, /^[0-9a-f]{24}$/);
  assert.notEqual(a, b);
});
