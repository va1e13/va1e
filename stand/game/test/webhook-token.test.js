// Второй замок вебхука бота (02.12.2026, хозяин игры: «Да, в тестовый»). До этого адрес /tg/<WEBHOOK_SECRET> был
// единственной защитой: кто узнал адрес, мог прислать подложную «оплату» и команды от имени админа. Теперь, если в .env
// задан WEBHOOK_TOKEN, Telegram шлёт его заголовком X-Telegram-Bot-Api-Secret-Token (secret_token в setWebhook), а сервер
// без него сообщение не принимает. Без WEBHOOK_TOKEN всё как раньше — это проверяет test/audit-http.test.js.
// index.js нельзя подключить в тест (он сразу открывает базу и порт) — сервер поднимается отдельным процессом: свободный
// порт, база во временной папке, без бота (в Telegram ничего не уходит).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { sameSecret, hookTokenOf } from '../server/telegram.js';

const ROOT = path.join(import.meta.dirname, '..');
const SECRET = 'lock-secret', TOKEN = 'Second_Lock-2026';
const HEADER = 'x-telegram-bot-api-secret-token';
let srv, port, dir, log = '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
function req(pathname, { method = 'GET', headers = {}, body = null, timeout = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    r.setTimeout(timeout, () => r.destroy(new Error(`нет ответа за ${timeout} мс: ${method} ${pathname}`)));
    r.on('error', reject);
    if (body !== null) r.write(body);
    r.end();
  });
}
const me = async () => JSON.parse((await req('/api/me', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dev-user': '5' }, body: '{}' })).body).me;
const hook = (headers, update, pathname = `/tg/${SECRET}`) => req(pathname, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(update) });
// подложная «оплата»: самый дорогой набор искр игроку 5
const FORGED = { message: { chat: { id: 5, type: 'private' }, from: { id: 5 }, successful_payment: { invoice_payload: JSON.stringify({ u: 5, p: 'p2500' }), telegram_payment_charge_id: 'forged-lock-1', total_amount: 1 } } };
const HELLO = { message: { from: { id: 5 }, chat: { id: 5, type: 'private' }, text: 'привет' } };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-hook-'));
  do { port = await freePort(); } while (port === 8787 || port === 8790);
  srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, 'game.db'), SHARE_DIR: path.join(dir, 'share'), AVATAR_DIR: path.join(dir, 'avatars'),
      BOT_TOKEN: '', WEBHOOK_SECRET: SECRET, WEBHOOK_TOKEN: TOKEN, DEV: '1', GUEST: '', OWNER_ID: '', ALERT_TO: '', APP_URL: '', TUNNEL_HOST: '', TUNNEL_TOKEN: '', TEST_PURCHASES: '' },
  });
  srv.stdout.on('data', (d) => { log += d; });
  srv.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 150; i++) {
    try { if ((await req('/api/roster', { timeout: 1000 })).status === 200) return; } catch {}
    await sleep(100);
  }
  throw new Error(`сервер не поднялся: ${log.slice(-600)}`);
});
after(async () => {
  // сначала дождаться выхода сервера: на Windows его база занята, пока процесс жив
  if (srv && srv.exitCode === null) await new Promise((r) => { srv.once('exit', r); srv.kill(); });
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
});

test('вебхук бота: второй секрет — подложная «оплата» по верному адресу, но без заголовка Telegram, не принимается', async () => {
  const was = await me();
  const cases = [
    ['без заголовка', {}],
    ['пустой заголовок', { [HEADER]: '' }],
    ['чужое значение', { [HEADER]: 'guess' }],
    ['значение длиннее на знак', { [HEADER]: `${TOKEN}x` }],
    ['значение короче на знак', { [HEADER]: TOKEN.slice(0, -1) }],
    ['другой регистр', { [HEADER]: TOKEN.toLowerCase() }],
    ['секрет адреса вместо секрета заголовка', { [HEADER]: SECRET }],
  ];
  for (const [what, headers] of cases) {
    const r = await hook(headers, FORGED);
    assert.equal(r.status, 403, `${what}: отказ`);
    assert.doesNotMatch(r.body, /"ok"/, `${what}: это не ответ вебхука`);
  }
  await sleep(150); // зачисление шло бы уже после ответа — даём ему время не случиться
  const now = await me();
  assert.equal(now.iskry, was.iskry, 'искры не прибавились');
  assert.equal(now.paid, was.paid, 'покупок не прибавилось');
});

test('вебхук бота: с верным секретом в заголовке сообщение принимается, как раньше', async () => {
  const ok = await hook({ [HEADER]: TOKEN }, HELLO);
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(ok.body), { ok: true });
  // верный заголовок не делает вебхуком другой адрес; GET по адресу вебхука — по-прежнему просто страница
  for (const p of ['/tg/', '/tg/wrong', `/tg/${SECRET}x`, `/tg/${TOKEN}`]) {
    const r = await hook({ [HEADER]: TOKEN }, FORGED, p);
    assert.notEqual(r.headers['content-type'], 'application/json; charset=utf-8', `${p}: это не вебхук`);
  }
  const g = await req(`/tg/${SECRET}`, { headers: { [HEADER]: TOKEN } });
  assert.match(g.headers['content-type'], /^text\/html/);
  await sleep(150);
  assert.equal((await me()).paid, 0);
});

test('вебхук бота: после отказов сервер отвечает, в журнале нет необработанных ошибок', async () => {
  assert.equal((await req('/api/roster')).status, 200);
  await sleep(200);
  assert.ok(!/необработанный отказ|ERR_HTTP_HEADERS_SENT|необработанная ошибка/.test(log), log.split('\n').filter((l) => /отказ|ERR_|ошибка/.test(l)).slice(0, 5).join('\n'));
});

// Для сравнения: то же самое сообщение с верным секретом зачисляется — значит, выше покупку остановил именно замок,
// а не кривое сообщение проверки
test('вебхук бота: та же «оплата» с верным секретом зачисляется (сверка самой проверки)', async () => {
  const was = await me();
  const r = await hook({ [HEADER]: TOKEN }, FORGED);
  assert.deepEqual(JSON.parse(r.body), { ok: true });
  let now = was;
  for (let k = 0; k < 30 && now.paid === was.paid; k++) { await sleep(50); now = await me(); }
  assert.equal(now.paid, was.paid + 2500, 'покупка зачислена: paid — сколько звёзд оплачено');
  assert.ok(now.iskry > was.iskry, 'искры пришли');
});

test('сверка секретов: разная длина и не-латиница — «не равны», без исключений', () => {
  assert.equal(sameSecret(TOKEN, TOKEN), true);
  for (const [a, b] of [[TOKEN, `${TOKEN}x`], [TOKEN, ''], [TOKEN, undefined], [undefined, TOKEN], [TOKEN, null], [TOKEN, 'я'.repeat(TOKEN.length)], ['я'.repeat(8), 'я'.repeat(8) + 'a'],
    [TOKEN, TOKEN.toUpperCase()], [TOKEN, [TOKEN, TOKEN]], [TOKEN, {}]]) {
    assert.equal(sameSecret(a, b), false, `${JSON.stringify(a)} и ${JSON.stringify(b)}`);
  }
  assert.equal(sameSecret('', ''), true, 'пустые равны — поэтому сервер сверяет, только когда секрет задан');
});

test('WEBHOOK_TOKEN: годится только то, что принимает Telegram, — иначе второй замок не включается', () => {
  for (const good of ['a', 'Second_Lock-2026', 'f'.repeat(48), 'A'.repeat(256)]) assert.equal(hookTokenOf({ WEBHOOK_TOKEN: good }), good);
  for (const bad of [undefined, '', ' ', 'с русскими', 'with space', 'semi;colon', 'a/b', 'A'.repeat(257), 'ключ']) assert.equal(hookTokenOf({ WEBHOOK_TOKEN: bad }), '', JSON.stringify(bad));
});
