// Запросы к серверу игры сквозь короткие обрывы связи (03.12.2026).
// Боевой сервер стоит за туннелем Cloudflare. 02.12.2026 маршрут от сервера до Cloudflare скакал, и туннель
// переподключался по 10–30 с: запрос в эти секунды висел до 10 с и дольше и кончался страницей Cloudflare (502, 530 —
// не JSON) или ничем, а игра с первой же неудачи показывала «Нет связи с игрой — закрой игру и открой снова».
// Теперь неудачная попытка повторяется сама, пока с первой не пройдёт NET.window. У всех попыток одного запроса одна
// метка x-req: сервер узнаёт повтор и действие (крутку, покупку, ход) второй раз не выполняет, а отдаёт его ответ
// (server/api.js, replay). Ответ игры с отказом (ok: false) — не обрыв, он не повторяется.

export const NET = {
  window: 25e3, // сколько пробовать с первой попытки: туннель переподключается 10–30 с
  gaps: [500, 1000, 2000, 3000, 4000, 5000], // паузы между попытками, дальше — последняя
  // попытка без ответа дольше — обрываем и пробуем снова: запрос в оборванное соединение висел 7–10 с и дольше,
  // обычный ответ приходит меньше чем за секунду
  timeout: 8e3,
  slow: 45e3, // запросы, которые сами ждут Telegram или провайдера оплаты
  upload: 120e3, // своя шапка гильдии — тело до 6 МБ
};
// опросы: повторять незачем — следующий опрос придёт сам
export const NET_POLL = new Set(['duel/inbox', 'duel/status', 'pvp/poll', 'guild/chat', 'world/chat', 'guild/duel/wait',
  'guild/war/watch', 'guild/duel/watch', 'pay/status']);
const NET_SLOW = new Set(['stars/invoice', 'pay/create', 'share/prepare', 'channel/check', 'admin/refund', 'admin/adpost']);
const NET_UPLOAD = new Set(['guild/art']);

// Метка запроса — 24 случайных hex-знака (crypto.randomUUID есть только с Chrome 92, а игра обещает Chrome 90)
export function reqId() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// ответил Cloudflare, а не игра: 502–504 — нет связи с сервером, 520–530 — ошибки туннеля (530 — ни одного соединения)
const gateway = (s) => s === 502 || s === 503 || s === 504 || (s >= 520 && s <= 530);

// Одна попытка: JSON-ответ игры или null — запрос не дошёл, оборвался, не уложился в ms или вместо игры ответил
// Cloudflare. Свои ответы сервер отдаёт JSON-ом всегда, и с ошибкой тоже (500 — «Ошибка сервера»): это не обрыв.
export async function attempt(url, init, ms = NET.timeout) {
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ac && ms ? setTimeout(() => ac.abort(), ms) : 0;
  try {
    const res = await fetch(url, ac ? { ...init, signal: ac.signal } : init);
    if (gateway(res.status)) return null;
    const j = await res.json(); // тело тоже под отсчётом: обрыв посреди ответа — та же неудача
    return j && typeof j === 'object' && typeof j.ok === 'boolean' ? j : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// Запрос к API игры (POST /api/<name>) с повторами: JSON-ответ или null — связь так и не вернулась за NET.window
export async function apiCall(name, headers, body) {
  const t0 = Date.now();
  const poll = NET_POLL.has(name);
  const ms = NET_UPLOAD.has(name) ? NET.upload : NET_SLOW.has(name) ? NET.slow : NET.timeout;
  // опросу метка не нужна: он не повторяется, а сервер не держит его ответ
  const init = { method: 'POST', headers: poll ? headers : { ...headers, 'x-req': reqId() }, body: JSON.stringify(body) };
  for (let i = 0; ; i++) {
    const j = await attempt('/api/' + name, init, ms);
    if (j || poll) return j;
    const gap = NET.gaps[Math.min(i, NET.gaps.length - 1)];
    if (Date.now() - t0 + gap >= NET.window) return null;
    await wait(gap);
  }
}
