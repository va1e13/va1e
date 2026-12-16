// Запись о клавиатуре с телефона (client/kbtrace; клиент — kbTrace в app.js, 15.11.2026): что телефон сообщает игре,
// когда открывается экранная клавиатура, видно только на настоящем телефоне — тестовый бот печатает это в свой журнал.
// Запрос есть только в режиме разработки; ответ лёгкий (без профиля); тело запроса — чужое.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';

const TOKEN = '123456:TEST-token';
function signed(id) { // вход как из Telegram: подпись initData токеном бота
  const user = JSON.stringify({ id, first_name: 'Тест', username: 'tester' });
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'AAA', user });
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return { headers: { 'x-init-data': params.toString() } };
}
async function captured(fn) { // что сервер напечатал за время вызова
  const lines = [], was = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try { return { r: await fn(), lines }; } finally { console.log = was; }
}
const quiet = async (api, req, body) => {
  try { return await api.handle('client/kbtrace', req, body); } catch (e) {
    if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
    throw e;
  }
};

test('запись о клавиатуре: в режиме разработки — строка в журнале сервера, ответ без профиля', async () => {
  const api = makeApi({ db: openDb(':memory:'), env: { DEV: '1', BOT_TOKEN: TOKEN } });
  const log = [[1200, 'in', 700, 700, 700, 0, 700, 0, 34], [1560, 'vvr', 364, 700, 364, 0, 700, 336, 0]];
  const { r, lines } = await captured(() => quiet(api, signed(4242), { log, ua: 'iPhone', k: 336, screen: [390, 844] }));
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'профиль в ответе не нужен');
  const line = lines.find((l) => l.startsWith('[kb] 4242 '));
  assert.ok(line, 'строка с записью напечатана');
  const data = JSON.parse(line.slice('[kb] 4242 '.length));
  assert.deepEqual(data.log, log);
  assert.equal(data.k, 336);
  assert.deepEqual(data.screen, [390, 844]);
});

test('запись о клавиатуре: чужое тело не роняет сервер и не раздувает журнал', async () => {
  const api = makeApi({ db: openDb(':memory:'), env: { DEV: '1', BOT_TOKEN: TOKEN } });
  const bodies = [{}, { log: 'строка' }, { log: [1, null, 'x', { a: 1 }] }, { log: [[{ deep: [1, 2] }, 'x'.repeat(500), NaN, Infinity]] },
    { log: Array.from({ length: 5000 }, (_, i) => [i, 'y'.repeat(100)]), ua: 'u'.repeat(5000), k: {}, screen: 'нет' }];
  for (const body of bodies) {
    const { r, lines } = await captured(() => quiet(api, signed(4242), body));
    assert.ok(r.ok, r.error);
    const line = lines.find((l) => l.startsWith('[kb] '));
    assert.ok(line && line.length < 12100, `длина строки ${line?.length}`);
  }
});

test('запись о клавиатуре: без режима разработки такого запроса нет', async () => {
  const api = makeApi({ db: openDb(':memory:'), env: { BOT_TOKEN: TOKEN } });
  const { r, lines } = await captured(() => quiet(api, signed(4242), { log: [[1, 'in']] }));
  assert.equal(r.ok, false);
  assert.equal(lines.filter((l) => l.startsWith('[kb] ')).length, 0, 'боевой сервер ничего не печатает');
});
