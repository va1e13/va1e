// Всё, что связано с Telegram: проверка подписи initData, вызовы Bot API, счета в Stars.

import crypto from 'node:crypto';

// Сверка секретов без утечки по времени и без исключений. Длину сверяем в байтах: у строки не из латиницы знаков
// может быть столько же, а байтов больше — timingSafeEqual на разной длине бросает ошибку. До 02.12.2026 подпись входа
// из 64 русских букв давала так ошибку 500 и «Ошибка сервера» владельцу вместо отказа во входе.
export function sameSecret(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Второй секрет вебхука (WEBHOOK_TOKEN в .env, 02.12.2026). Назван при подключении бота (secret_token в setWebhook) —
// Telegram шлёт его заголовком X-Telegram-Bot-Api-Secret-Token с каждым сообщением боту, и сервер без него сообщение не
// принимает (index.js). Telegram берёт только латиницу, цифры, «_» и «-», от 1 до 256 знаков: с другим значением бота
// не подключить, поэтому оно считается незаданным — замок не включается, а не глушит бота.
export const hookTokenOf = (env) => (/^[A-Za-z0-9_-]{1,256}$/.test(env?.WEBHOOK_TOKEN || '') ? env.WEBHOOK_TOKEN : '');

// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
export function verifyInitData(initData, botToken, maxAgeSec = 7 * 86400) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(check).digest('hex');
  if (!sameSecret(calc, hash)) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  let user = null;
  try { user = JSON.parse(params.get('user') || 'null'); } catch {}
  if (!user || !user.id) return null;
  return { user, startParam: params.get('start_param') || null };
}

// Запрос с файлами (multipart): files — { имя: { data: Buffer, filename, type } }, в fields на них ссылаются «attach://имя».
// Нужен там, где Bot API берёт только новый файл: аватар бота (setMyProfilePhoto).
export async function botUpload(token, method, fields, files) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  for (const [name, f] of Object.entries(files)) form.append(name, new Blob([f.data], { type: f.type }), f.filename);
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: form });
  const json = await res.json();
  if (!json.ok) throw new Error(`Bot API ${method}: ${json.description}`);
  return json.result;
}

// «Слишком часто» (429, retry_after) — подождать и повторить, до двух раз и не дольше 10 с за раз (24.11.2026,
// нагрузочная проверка: при наплыве после рекламы приветствия на /start и проверки подписки могут упереться в лимиты Telegram;
// раньше такой запрос просто пропадал).
export async function botApi(token, method, body) {
  for (let k = 0; ; k++) {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const json = await res.json();
    if (json.ok) return json.result;
    const wait = json.error_code === 429 ? Number(json.parameters?.retry_after) || 1 : 0;
    if (wait && wait <= 10 && k < 2) { await new Promise((r) => setTimeout(r, wait * 1000 + 250)); continue; }
    throw new Error(`Bot API ${method}: ${json.description}`);
  }
}

// subscription — подписка Telegram Stars: списывается сама раз в 30 дней (subscription_period в секундах).
export function createInvoiceLink(token, { title, description, payload, stars, subscription = false }) {
  return botApi(token, 'createInvoiceLink', {
    title, description, payload, currency: 'XTR', prices: [{ label: title, amount: stars }],
    ...(subscription ? { subscription_period: 30 * 86400 } : {}),
  });
}
