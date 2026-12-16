// «Запустить.bat»: игра у себя на компьютере для правок — http://localhost:8787, вход тестовым игроком ?u=1001.
// Живой сервер с 09.11.2026 работает отдельно (tools/deploy), поэтому здесь всё без бота, даже если в .env остался
// настоящий токен: не уходят напоминания игрокам, не тянутся авы, бот и туннель не переключаются сюда.
// База — своя data/dev.db: при первом запуске — копия data/game.db, если она лежит рядом, иначе пустая.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.join(import.meta.dirname, '..');
Object.assign(process.env, { BOT_TOKEN: '', WEBHOOK_SECRET: '', TUNNEL_TOKEN: '', DEV: '1' });
const db = (process.env.DB_PATH ||= path.join(ROOT, 'data', 'dev.db'));
const live = path.join(ROOT, 'data', 'game.db');
if (!fs.existsSync(db) && fs.existsSync(live)) {
  fs.mkdirSync(path.dirname(db), { recursive: true });
  new DatabaseSync(live, { readOnly: true }).exec(`VACUUM INTO '${db.replace(/'/g, "''")}'`); // целая копия, оригинал не трогаем
  console.log('База для разработки: копия data/game.db → data/dev.db');
}
// PAY_EMU=1 (в окружении или строкой в .env) — оплата деньгами на подставных ЮKassa и lava.top (tools/pay-emu.mjs,
// 20.11.2026): сервер подставки поднимается тут же (порт PAY_EMU_PORT, по умолчанию 8828) и шлёт уведомления этому
// стенду; ключи провайдеров из .env на стенде тогда не используются — денег не списывается.
// ЮKassa на подставке (23.11.2026) — как у игроков: есть её ключи в .env — есть и она, нет — нет (тогда рубли идут через
// lava.top: СБП и карта РФ); PAY_EMU_YK=1 — ЮKassa на подставке всегда, PAY_EMU_YK=0 — никогда.
const fromEnvFile = (k) => {
  try { return /^\s*([^=\s]*)/.exec(fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/).find((l) => l.trim().startsWith(`${k}=`))?.split('=')[1] || '')[1]; } catch { return ''; }
};
const envFlag = (k) => process.env[k] || fromEnvFile(k);
if (envFlag('PAY_EMU') === '1') {
  const port = Number(envFlag('PAY_EMU_PORT') || 8828);
  const self = `http://127.0.0.1:${port}`;
  const yk = envFlag('PAY_EMU_YK') ? envFlag('PAY_EMU_YK') === '1' : !!envFlag('YOOKASSA_SHOP_ID');
  Object.assign(process.env, yk ? { YOOKASSA_SHOP_ID: 'emu', YOOKASSA_SECRET_KEY: 'emu', YOOKASSA_API: `${self}/yk/v3`, YOOKASSA_CHECK_IP: '0' }
    : { YOOKASSA_SHOP_ID: '', YOOKASSA_SECRET_KEY: '' }, // пустые — server/index.js не возьмёт их из .env
  { LAVA_API_KEY: 'emu', LAVA_OFFER_ID: '00000000-0000-4000-8000-000000000000', LAVA_API: `${self}/lava`, LAVA_WEBHOOK_KEY: 'emu-hook' });
  const { startPayEmu } = await import('./pay-emu.mjs');
  startPayEmu({ port, hook: `http://127.0.0.1:${process.env.PORT || 8787}` });
}
await import('../server/index.js');
