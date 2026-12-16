// «Играть в Telegram.bat»: поднимает https-туннель cloudflared, запускает сервер с этим адресом
// и подключает к нему бота (вебхук + кнопка «Играть»).
// Постоянный адрес: если «Подключить домен.bat» уже записал в .env TUNNEL_ID и TUNNEL_HOST (или в .env есть
// TUNNEL_TOKEN из панели Cloudflare + TUNNEL_HOST), поднимается свой туннель на этот адрес — он не меняется,
// у игроков работает кэш. Иначе — временный trycloudflare: адрес новый при каждом запуске, бот перенастраивается
// каждый раз, ссылка t.me/<бот> для друзей та же. Пока окно открыто, ноутбук не уснёт.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import dns from 'node:dns';
import https from 'node:https';
import { ROOT, readEnv, setEnv, findCloudflared } from './common.js';
import { hookTokenOf } from '../server/telegram.js';

async function tg(token, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  }).then((x) => x.json());
  if (!r.ok) throw new Error(`${method}: ${r.description}`);
  return r.result;
}

// Проверка адреса туннеля в обход DNS-кэша Windows: свежий адрес первые секунды «не существует»,
// и Windows запоминает это на минуты — обычный fetch с этого компьютера врёт, что туннель мёртв.
const resolver = new dns.promises.Resolver();
resolver.setServers(['1.1.1.1', '8.8.8.8']);
async function probe(url) {
  const host = new URL(url).hostname;
  let ips;
  try { ips = await resolver.resolve4(host); } catch { return { error: 'dns' }; }
  return new Promise((resolve) => {
    const req = https.get({ host: ips[0], servername: host, headers: { host }, path: '/api/roster', timeout: 10000 }, (r) => {
      r.resume();
      resolve({ status: r.statusCode });
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout' }); });
    req.on('error', (e) => resolve({ error: e.code || e.message }));
  });
}

const children = [];
function cleanup() { for (const c of children) { try { c.kill(); } catch {} } }
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('exit', cleanup);

async function main() {
  const env = readEnv();
  if (!env.BOT_TOKEN) {
    console.log('Нет токена бота. Открой .env и впиши строку BOT_TOKEN=<токен от @BotFather>.');
    process.exit(1);
  }
  if (!env.WEBHOOK_SECRET) { env.WEBHOOK_SECRET = crypto.randomBytes(18).toString('hex'); setEnv('WEBHOOK_SECRET', env.WEBHOOK_SECRET); }
  // Второй замок вебхука (02.12.2026): секрет, который Telegram шлёт заголовком с каждым сообщением боту, — сервер без
  // него сообщение не принимает (server/index.js). Нет в .env или не годится Telegram — заводим сами, как и секрет адреса
  if (!hookTokenOf(env)) { env.WEBHOOK_TOKEN = crypto.randomBytes(24).toString('hex'); setEnv('WEBHOOK_TOKEN', env.WEBHOOK_TOKEN); }
  const port = Number(env.PORT || 8787);

  const me = await tg(env.BOT_TOKEN, 'getMe').catch((e) => { console.log('Токен не подходит: ' + e.message); process.exit(1); });
  if (env.BOT_USERNAME !== me.username) setEnv('BOT_USERNAME', me.username);

  // Туннель: cloudflared, если установлен, иначе встроенный в Windows ssh + localhost.run (без установки).
  const cfPath = findCloudflared();
  const sshPath = [path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'OpenSSH', 'ssh.exe')].find((p) => fs.existsSync(p)) || 'ssh';

  // Свой туннель на постоянный адрес (см. «Подключить домен.bat»). Ключ туннеля — в %USERPROFILE%\.cloudflared.
  const host = (env.TUNNEL_HOST || '').replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '');
  const credFile = env.TUNNEL_ID ? path.join(os.homedir(), '.cloudflared', `${env.TUNNEL_ID}.json`) : null;
  let fixedUrl = null;
  if (host && !cfPath) console.log('Для постоянного адреса нужен cloudflared (winget install --id Cloudflare.cloudflared) — пока беру временный адрес.');
  else if (host && !env.TUNNEL_TOKEN && !(credFile && fs.existsSync(credFile))) console.log('Нет ключа постоянного туннеля — запусти «Подключить домен.bat». Пока беру временный адрес.');
  else if (host) fixedUrl = `https://${host}`;

  // Не даём ноутбуку уснуть, пока окно открыто.
  if (process.platform === 'win32') {
    const ps = "$t=Add-Type -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);' -Name W -Namespace K -PassThru; while($true){ [void]$t::SetThreadExecutionState([uint32]2147483649); Start-Sleep 60 }";
    children.push(spawn('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore', windowsHide: true }));
  }

  // Прошлый запуск этого же ярлыка ещё работает — закрываем его сами, чтобы поднялась свежая версия.
  const PID_FILE = path.join(ROOT, 'data', 'launcher.pid');
  const oldPid = Number(fs.existsSync(PID_FILE) ? fs.readFileSync(PID_FILE, 'utf8') : 0);
  if (oldPid && oldPid !== process.pid) {
    const alive = spawnSync('tasklist', ['/FI', `PID eq ${oldPid}`, '/NH'], { encoding: 'utf8' }).stdout.includes('node.exe');
    if (alive) {
      console.log('Закрываю прошлый запуск игры…');
      spawnSync('taskkill', ['/PID', String(oldPid), '/T', '/F'], { stdio: 'ignore' });
      for (let k = 0; k < 20 && await fetch(`http://localhost:${port}/api/roster`).then((r) => r.ok).catch(() => false); k++) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }
  if (await fetch(`http://localhost:${port}/api/roster`).then((r) => r.ok).catch(() => false)) {
    console.log(`Порт ${port} уже занят — игра запущена в другом окне. Закрой все чёрные окна игры и запусти снова.`);
    process.exit(1);
  }
  fs.writeFileSync(PID_FILE, String(process.pid));
  process.on('exit', () => { try { if (Number(fs.readFileSync(PID_FILE, 'utf8')) === process.pid) fs.unlinkSync(PID_FILE); } catch {} });

  const URL_FILE = path.join(ROOT, 'data', 'app-url.txt');
  const URL_RE = /https:\/\/[a-z0-9-]+\.(trycloudflare\.com|lhr\.life)\b/; // localhost.run печатает ещё ссылки на админку — их не берём
  let currentUrl = null;
  let stopping = false;
  let tunnel = null;
  let firstResolve;
  const firstUrl = new Promise((r) => { firstResolve = r; });

  // Бот всегда должен смотреть на живой адрес: вебхук, кнопка меню и адрес для ответа на /start.
  async function pointBot(url) {
    fs.writeFileSync(URL_FILE, url);
    await tg(env.BOT_TOKEN, 'setWebhook', { url: `${url}/tg/${env.WEBHOOK_SECRET}`, secret_token: env.WEBHOOK_TOKEN, allowed_updates: ['message', 'callback_query', 'pre_checkout_query'] });
    await tg(env.BOT_TOKEN, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Играть', web_app: { url } } });
    await waitMenu(url);
  }

  // Telegram применяет новую кнопку «Играть» не сразу (бывает 1–3 минуты). Пока она ведёт на старый
  // адрес, игра у игроков не откроется — поэтому ждём и только потом говорим «Готово».
  async function waitMenu(url) {
    const host = new URL(url).host;
    for (let k = 0; k < 40; k++) {
      const mb = await tg(env.BOT_TOKEN, 'getChatMenuButton').catch(() => null);
      if (mb?.web_app && new URL(mb.web_app.url).host === host) return true;
      if (k === 0) console.log('Жду, пока Telegram обновит кнопку «Играть» (обычно 1–2 минуты)…');
      if (k % 6 === 5) await tg(env.BOT_TOKEN, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Играть', web_app: { url } } }).catch(() => {});
      await new Promise((r) => setTimeout(r, 5000));
    }
    console.log('Telegram так и не обновил кнопку «Играть». Если игра не откроется — напиши боту /start и жми «Играть» в его ответе.');
    return false;
  }

  let fixedUp = false; // постоянный туннель хоть раз подключился
  function startTunnel() {
    if (stopping) return;
    const fixed = fixedUrl;
    let lastLine = '';
    tunnel = fixed
      // по токену из панели адрес сервиса (http://localhost:8787) задан в самой панели, токен — через окружение, не в командной строке
      ? spawn(cfPath, ['tunnel', '--no-autoupdate', 'run',
          ...(env.TUNNEL_TOKEN ? [] : ['--url', `http://localhost:${port}`, '--credentials-file', credFile, env.TUNNEL_ID])],
        { windowsHide: true, env: env.TUNNEL_TOKEN ? { ...process.env, TUNNEL_TOKEN: env.TUNNEL_TOKEN } : process.env })
      : cfPath
        ? spawn(cfPath, ['tunnel', '--url', `http://localhost:${port}`, '--no-autoupdate'], { windowsHide: true })
        : spawn(sshPath, ['-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=30', '-o', 'ExitOnForwardFailure=yes',
            '-R', `80:localhost:${port}`, 'nokey@localhost.run'], { windowsHide: true });
    children.push(tunnel);
    const proc = tunnel;
    if (fixed && !fixedUp) {
      // не подключился за 40 секунд — не держим игру закрытой, переходим на временный адрес
      setTimeout(() => {
        if (fixedUp || stopping || fixedUrl !== fixed) return;
        console.log('Постоянный туннель не подключился за 40 секунд.');
        try { proc.kill(); } catch {}
      }, 40000);
    }
    const onData = (d) => {
      if (fixed) { // адрес известен заранее — ждём только подключения к Cloudflare
        const text = String(d);
        lastLine = text.trim().split(/\r?\n/).pop() || lastLine;
        if (/Registered tunnel connection/.test(text) && !fixedUp) {
          fixedUp = true;
          if (!currentUrl) { currentUrl = fixed; firstResolve(fixed); }
        }
        return;
      }
      const m = URL_RE.exec(String(d));
      if (!m || m[0] === currentUrl) return;
      const first = !currentUrl;
      currentUrl = m[0];
      if (first) return firstResolve(currentUrl);
      console.log(`[${new Date().toLocaleTimeString('ru-RU')}] Адрес туннеля сменился — переключаю бота. Тем, у кого игра открыта, нужно закрыть её и открыть снова.`);
      waitUp(currentUrl).then(() => pointBot(currentUrl)).catch((e) => console.log('Не удалось переключить бота: ' + e.message));
    };
    tunnel.stdout.on('data', onData);
    tunnel.stderr.on('data', onData);
    tunnel.on('exit', () => {
      if (stopping) return;
      if (fixed && !fixedUp && !currentUrl) { // ключ не подошёл, туннель удалён, нет сети до Cloudflare…
        console.log('Постоянный туннель не поднялся' + (lastLine ? `: ${lastLine.replace(/^\S+\s+/, '')}` : '.'));
        console.log('Беру временный адрес. Чтобы вернуть постоянный — запусти «Подключить домен.bat», потом этот файл снова.');
        fixedUrl = null;
        return setTimeout(startTunnel, 500);
      }
      console.log(`[${new Date().toLocaleTimeString('ru-RU')}] Туннель оборвался — поднимаю заново…`);
      setTimeout(startTunnel, 3000);
    });
  }

  async function waitUp(url, tries = 45) {
    for (let k = 0; k < tries; k++) {
      if ((await probe(url)).status === 200) return true;
      await new Promise((r) => setTimeout(r, 2000));
    }
    return false;
  }

  console.log(fixedUrl ? `Поднимаю постоянный туннель на ${fixedUrl}…`
    : cfPath ? 'Поднимаю туннель (cloudflared)…' : 'Поднимаю туннель (localhost.run через ssh — адрес иногда меняется; стабильнее с cloudflared)…');
  startTunnel();
  const timer = setTimeout(() => { console.log('Туннель не выдал адрес вовремя. Можно поставить cloudflared: winget install --id Cloudflare.cloudflared'); process.exit(1); }, fixedUrl ? 110000 : 60000);
  const url = await firstUrl;
  clearTimeout(timer);
  fs.writeFileSync(URL_FILE, url);

  console.log('Запускаю сервер…');
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'server', 'index.js')],
    { env: { ...process.env, APP_URL: url }, stdio: 'inherit', cwd: ROOT });
  children.push(server);
  server.on('exit', (code) => { if (stopping) return; console.log('Сервер остановился, код ' + code); stopping = true; cleanup(); process.exit(1); });
  process.on('exit', () => { stopping = true; });

  if (!(await waitUp(url))) console.log('Внимание: адрес туннеля пока не открывается — Telegram может показать ошибку первые минуты.');
  await pointBot(url);

  // Сторож: если адрес умер, а туннель молчит (у localhost.run так бывает) — перезапускаем туннель.
  // Перезапуск — только когда туннель сам ответил «мёртв» (502 / 530 / 404), а не при сетевых сбоях.
  let fails = 0;
  setInterval(async () => {
    if (!currentUrl || stopping) return;
    const r = await probe(currentUrl);
    const dead = [404, 502, 530].includes(r.status);
    fails = dead ? fails + 1 : 0;
    if (fails >= 2 && tunnel) {
      fails = 0;
      console.log(`[${new Date().toLocaleTimeString('ru-RU')}] Адрес ${currentUrl} не отвечает — перезапускаю туннель…`);
      try { tunnel.kill(); } catch {}
    }
  }, 30000);

  console.log('\n========================================');
  console.log(` Готово! Бот: https://t.me/${me.username}`);
  console.log(` Адрес игры: ${url}${url === fixedUrl ? ' (постоянный — кэш у игроков сохраняется между запусками)' : ''}`);
  console.log(' Друг открывает ссылку и жмёт «Играть».');
  console.log(' Если у кого-то игра была открыта — закрыть её и открыть снова (а лучше выйти из чата с ботом и зайти).');
  console.log(' Твоя реферальная ссылка — в игре, вкладка «Профиль».');
  console.log(' Игра работает, пока открыто это окно и есть интернет.');
  console.log('========================================\n');
}

main().catch((e) => { console.log('Ошибка: ' + e.message); cleanup(); process.exit(1); });
