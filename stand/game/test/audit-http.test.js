// Раздача файлов, разбор запроса и вебхук (server/index.js), проверка 11.11.2026. index.js нельзя подключить в тест —
// он сразу открывает базу и порт, — поэтому сервер поднимается отдельным процессом: свободный порт, база во временной
// папке, без бота (BOT_TOKEN пуст — в Telegram ничего не уходит; ключи из .env процессу не достаются).
// Падали на прежнем коде: Range у роликов (ответ повисал навсегда), битый %-адрес и слишком большое тело (ошибка 500
// и оповещение владельцу), тело «null», папка-соседка public. Остальное — что уже было верно.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';

const ROOT = path.join(import.meta.dirname, '..');
const NEXT = path.join(ROOT, `public-audit-${process.pid}`); // папка рядом с public: имя начинается так же
const SECRET = 'audit-secret';
let srv, port, dir, log = '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
// запрос как есть: путь не нормализуется, ответ ждём не дольше 3 с (повисший ответ — провал проверки)
function req(pathname, { method = 'GET', headers = {}, body = null, timeout = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    r.setTimeout(timeout, () => r.destroy(new Error(`нет ответа за ${timeout} мс: ${method} ${pathname.slice(0, 60)}`)));
    r.on('error', reject);
    if (body !== null) r.write(body);
    r.end();
  });
}
const api = (name, body, headers = {}) => req(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-dev-user': '5', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) }).then((r) => ({ ...r, json: (() => { try { return JSON.parse(r.body.toString('utf8')); } catch { return null; } })() }));

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-http-'));
  fs.mkdirSync(NEXT, { recursive: true });
  fs.writeFileSync(path.join(NEXT, 'x.txt'), 'не для игроков');
  do { port = await freePort(); } while (port === 8787 || port === 8790);
  srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, 'game.db'), SHARE_DIR: path.join(dir, 'share'), AVATAR_DIR: path.join(dir, 'avatars'),
      BOT_TOKEN: '', WEBHOOK_SECRET: SECRET, DEV: '1', GUEST: '', OWNER_ID: '', ALERT_TO: '', APP_URL: '', TUNNEL_HOST: '', TUNNEL_TOKEN: '', TEST_PURCHASES: '' },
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
  for (const d of [NEXT, dir]) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
  }
});

test('файлы: ролик по кускам — кривой Range не подвешивает ответ и не роняет обработчик', async () => {
  const file = '/visuals/result-victory.mp4';
  const size = fs.statSync(path.join(ROOT, 'public', file)).size;
  const get = (range) => req(file, { headers: { range } });
  const part = await get('bytes=0-99');
  assert.equal(part.status, 206);
  assert.equal(part.body.length, 100);
  assert.equal(part.headers['content-range'], `bytes 0-99/${size}`);
  for (const range of ['bytes=10-5', `bytes=${size + 5}-`, `bytes=${'9'.repeat(400)}-`]) {
    const r = await get(range);
    assert.equal(r.status, 416, range.slice(0, 30));
    assert.equal(r.headers['content-range'], `bytes */${size}`);
  }
  const over = await get('bytes=0-999999999'); // конец за краем файла — до конца файла
  assert.equal(over.status, 206);
  assert.equal(over.body.length, size);
  assert.equal(over.headers['content-range'], `bytes 0-${size - 1}/${size}`);
  const tail = await get('bytes=-500'); // последние 500 байт
  assert.equal(tail.status, 206);
  assert.equal(tail.body.length, 500);
  assert.equal(tail.headers['content-range'], `bytes ${size - 500}-${size - 1}/${size}`);
  const junk = await get('bytes=abc'); // непонятный Range — как без него
  assert.equal(junk.status, 200);
  assert.equal(junk.body.length, size);
  const from = await get('bytes=5-');
  assert.equal(from.status, 206);
  assert.equal(from.body.length, size - 5);
  // метка на кусках: по ней браузер кэширует ролик, а не качает его заново при каждом входе (20.11.2026)
  assert.match(part.headers.etag, /^"[0-9a-f]+-[0-9a-f]+"$/, 'у куска ролика сильная метка');
  assert.ok(Date.parse(part.headers['last-modified']) > 0, 'и время файла');
  const kept = await req(file, { headers: { range: 'bytes=0-', 'if-none-match': part.headers.etag } });
  assert.equal(kept.status, 304, 'файл тот же — тела нет');
  assert.equal(kept.body.length, 0);
  const more = await req(file, { headers: { range: 'bytes=100-199', 'if-range': part.headers.etag } });
  assert.equal(more.status, 206, 'файл тот же — продолжение куском');
  assert.equal(more.body.length, 100);
  const other = await req(file, { headers: { range: 'bytes=100-199', 'if-range': '"0-0"' } });
  assert.equal(other.status, 200, 'файл сменился — отдаётся целиком');
  assert.equal(other.body.length, size);
});

test('файлы: из public наружу не выйти — ни «..», ни закодированными, ни в папку-соседку', async () => {
  for (const p of ['/..%2f.env', '/..%2f..%2f.env', '/..%5c.env', '/cards/..%2f..%2f.env', '/..%2fserver%2fapi.js', '/..%2fdata%2fgame.db',
    '/..%2fpackage.json', '/%2e%2e%2f%2e%2e%2fpackage.json', '/..%2f.git%2fconfig', `/..%2f${path.basename(NEXT)}%2fx.txt`]) {
    const r = await req(p);
    assert.equal(r.status, 403, p);
    assert.ok(r.body.length < 40, `${p}: в ответе нет содержимого файла`);
  }
  // «..» в самом адресе убирает разбор адреса: остаётся путь внутри public — страница игры или 404
  for (const p of ['/%2e%2e/.env', '/../../package.json', '/.%2e/.%2e/package.json', '//package.json']) {
    const r = await req(p);
    assert.ok(r.status === 404 || /^text\/html/.test(r.headers['content-type'] || ''), `${p}: ${r.status} ${r.headers['content-type']}`);
  }
  assert.equal((await req('/share/1.jpg')).status, 404);
  assert.equal((await req('/avatar/1.jpg')).status, 404);
  assert.equal((await req('/app.js')).status, 200);
});

test('запрос: битый %-адрес — 400, слишком большое тело — 413, тело не объектом — как пустое; сервер жив', async () => {
  assert.equal((await req('/%E0%A4%A')).status, 400);
  assert.equal((await req('/%')).status, 400);
  const big = await api('me', 'a'.repeat(1_200_000));
  assert.equal(big.status, 413);
  for (const body of ['null', '[1,2]', '"строка"', '5', 'true', '{не json']) {
    const r = await api('card/sell', body);
    assert.equal(r.status, 200, body);
    assert.equal(r.json?.ok, false, `${body}: отказ игроку, а не ошибка сервера`);
  }
  assert.equal((await api('me', {})).json?.ok, true);
});

test('вход по HTTP: тестовый игрок и dev-запросы — только с этого компьютера; гостя без GUEST=1 нет', async () => {
  const tunnel = { 'cf-connecting-ip': '1.2.3.4' };
  assert.equal((await api('me', {}, tunnel)).json.status, 401);
  assert.equal((await api('me', {}, { 'x-forwarded-for': '1.2.3.4' })).json.status, 401);
  assert.equal((await api('dev/grant', { iskry: 5 }, tunnel)).json.status, 403);
  assert.equal((await api('stars/dev-buy', { pack: 'p50' }, tunnel)).json.status, 401);
  const guest = await req('/api/me', { method: 'POST', headers: { 'content-type': 'application/json', 'x-guest': 'b'.repeat(32) }, body: '{}' });
  assert.equal(JSON.parse(guest.body).status, 401);
  assert.equal((await req('/api/me', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401, 'без входа');
  assert.equal((await req('/api/roster')).status, 200, 'состав карт открыт всем');
});

test('вебхук бота: только POST и только по адресу с секретом — подложная «оплата» мимо него ничего не даёт', async () => {
  const was = (await api('me', {})).json.me;
  const pay = JSON.stringify({ message: { chat: { id: 5 }, from: { id: 5 }, successful_payment: { invoice_payload: JSON.stringify({ u: 5, p: 'p2500' }),
    telegram_payment_charge_id: 'forged-1', total_amount: 1 } } });
  for (const p of ['/tg/', '/tg/wrong', `/tg/${SECRET}x`, `/tg/${SECRET}/`, `/TG/${SECRET}`]) {
    const r = await req(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: pay });
    assert.notEqual(r.headers['content-type'], 'application/json; charset=utf-8', `${p}: это не вебхук`);
  }
  const g = await req(`/tg/${SECRET}`);
  assert.match(g.headers['content-type'], /^text\/html/, 'GET по адресу вебхука — просто страница');
  const now = (await api('me', {})).json.me;
  assert.equal(now.iskry, was.iskry);
  assert.equal(now.paid, 0);
  // настоящий адрес отвечает ok (сообщение без оплаты и команд — бот ничего не шлёт)
  const ok = await req(`/tg/${SECRET}`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: { from: { id: 5 }, chat: { id: 5, type: 'private' }, text: 'привет' } }) });
  assert.deepEqual(JSON.parse(ok.body), { ok: true });
});

test('после всех проверок: сервер отвечает, в его журнале нет необработанных отказов', async () => {
  assert.equal((await req('/api/roster')).status, 200);
  await sleep(200);
  assert.ok(!/необработанный отказ|ERR_HTTP_HEADERS_SENT|необработанная ошибка/.test(log), log.split('\n').filter((l) => /отказ|ERR_|ошибка/.test(l)).slice(0, 5).join('\n'));
});
