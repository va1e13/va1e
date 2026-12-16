// Админка в боте (личка с ботом, команда /admin).
// Владелец — OWNER_ID из .env: он всегда админ и выдаёт/снимает админку другим (список — meta 'admins').
// Админы:
//   • «Новая карта» — верс, имя, редкость, стиль, роль. Хранится в meta 'card_extra', id — <верс>-101, -102…
//     (номера до 100 оставлены за data/roster.js, чтобы новые карты в коде и в админке не совпали).
//   • «Открыть карту» — по id или имени: редкость (meta 'card_overrides' поверх roster.js), арт 1 и арт 2 отдельно.
//     Арт 1 — public/cards/<id>.jpg|png|webp|mp4, арт 2 — public/cards/alt/<id>.* (его видно у преображённых карт —
//     всем игрокам, кроме отключивших в настройках 18+ арты). Каждая загрузка заменяет весь арт своего номера: картинка убирает
//     прежнюю анимацию, а у гифки первый кадр становится картинкой (арена, коллекция и аватары показывают картинку).
//     Кадр берёт ffmpeg в png без потерь (FFMPEG_PATH в .env или ffmpeg в PATH), без ffmpeg — превью от Telegram.
//     Арт хранится как прислан, без пережатия. Фото и видео Telegram сжимает при отправке — их не берём, просим файлом.
//     Старые файлы не удаляются — уезжают в data/art-backup.
//   • «Профиль бота» (09.11.2026) — имя, короткое описание, описание и аватар бота через Bot API (setMyName,
//     setMyShortDescription, setMyDescription, setMyProfilePhoto). Картинку над описанием меняет только @BotFather.
//     Каждое изменение — в журнал админки (meta 'admin_grants', его видно в игре).
// После любой правки растёт meta 'roster_ver': открытая игра заметит это в ответе сервера и перечитает ростер.
// Шаги диалога держатся в памяти: после перезапуска сервера начать заново с /admin.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { RARITY, RARITIES, ROLES, STYLES, BOSSES, TRIALS, ABYSS } from './config.js';
import { CARD, POOL_ALL, VERSE, VERSE_IDS, addCard } from './cards.js';
import { getMeta, setMeta } from './db.js';
import { trialStats } from './game/trials.js';
import { abyssStats } from './game/abyss.js';
import { isAdminId, logGrant } from './game/admin-panel.js';

const R_LABEL = Object.fromEntries(RARITIES.map((r) => [r, RARITY[r].label]));
const IMG_EXT = ['webp', 'png', 'jpg'];
const MAX_FILE = 20 * 1024 * 1024; // больше Bot API не отдаёт
const FIRST_EXTRA = 101;

function readJson(s, fallback) {
  try { return s ? JSON.parse(s) : fallback; } catch { return fallback; }
}

export function bumpRosterVer(db, now = Date.now()) {
  setMeta(db, 'roster_ver', String(now));
}

// Карты из админки — при старте, до правок редкости и переносов.
export function applyCardExtras(db) {
  const list = readJson(getMeta(db, 'card_extra'), []);
  for (const c of list) if (!CARD[c.id] && VERSE[c.verse]) addCard({ id: c.id, name: c.name, verse: c.verse, rarity: c.rarity, style: c.style, role: c.role });
  return list;
}

// Редкость поверх roster.js: вызывается при старте и после правки в админке.
export function applyCardOverrides(db) {
  const o = readJson(getMeta(db, 'card_overrides'), {});
  for (const [id, x] of Object.entries(o)) if (CARD[id] && RARITY[x.rarity]) CARD[id].rarity = x.rarity;
  return o;
}

// В каждом версе должны остаться все пять редкостей — иначе крутка баннера упадёт на пустом списке.
export function rarityProblem(id, rarity) {
  const c = CARD[id];
  if (!c || c.special) return 'Эту карту нельзя менять';
  const list = POOL_ALL.filter((x) => x.verse === c.verse).map((x) => (x.id === id ? rarity : x.rarity));
  const lost = RARITIES.filter((r) => !list.includes(r));
  return lost.length ? `В версе не останется ${lost.map((r) => R_LABEL[r]).join(', ')} — так нельзя` : null;
}

// первый кадр mp4 → Buffer с png (без потерь) или null, если ffmpeg нет или он не справился
export function ffmpegFrame(bin) {
  return (mp4) => new Promise((resolve) => {
    const out = path.join(os.tmpdir(), `uwu-frame-${process.pid}-${Date.now()}.png`);
    execFile(bin || 'ffmpeg', ['-y', '-loglevel', 'error', '-i', mp4, '-frames:v', '1', out], { timeout: 30000, windowsHide: true }, (err) => {
      let buf = null;
      if (!err) try { buf = fs.readFileSync(out); } catch {}
      try { fs.unlinkSync(out); } catch {}
      resolve(buf && buf.length ? buf : null);
    });
  });
}

// Лёгкие копии арта для игроков (их отдаёт artInfo в cards.js), как tools/art-copies.py: web/<id>.webp — WebP q95 в размер
// оригинала, web/sm/<id>.webp — 400 px по ширине, q90 (мелкие карты). Делает ffmpeg — тот же, что берёт кадр гифки
// (FFMPEG_PATH или ffmpeg в PATH; libwebp в сборках Ubuntu и Windows есть). Не вышло — копии нет, игроки получают оригинал.
// Возвращает true, если получились обе.
export function ffmpegCopies(bin) {
  const run = (args, out) => new Promise((resolve) => {
    execFile(bin || 'ffmpeg', ['-y', '-loglevel', 'error', ...args, out], { timeout: 60000, windowsHide: true }, (err) => {
      if (err) { try { fs.unlinkSync(out); } catch {} } // недописанный файл не оставляем: artInfo взял бы его
      resolve(!err);
    });
  });
  return async (src, dir, id) => {
    const web = path.join(dir, 'web'), sm = path.join(web, 'sm');
    fs.mkdirSync(sm, { recursive: true });
    const webp = (q) => ['-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6'];
    const full = await run(['-i', src, ...webp(95)], path.join(web, `${id}.webp`));
    const small = await run(['-i', src, '-vf', 'scale=400:-1:flags=lanczos', ...webp(90)], path.join(sm, `${id}.webp`));
    return full && small;
  };
}

export function makeAdmin({ db, env, bot, upload = null, download, artDir, backupDir, grabFrame = ffmpegFrame(env.FFMPEG_PATH), makeCopies = ffmpegCopies(env.FFMPEG_PATH), onRosterChange = () => {}, now = () => Date.now() }) {
  const owner = Number(env.OWNER_ID) || null;
  const flows = new Map(); // id пользователя → { step, cardId, slot, draft }

  const admins = () => readJson(getMeta(db, 'admins'), []);
  const saveAdmins = (list) => setMeta(db, 'admins', JSON.stringify(list));
  const isOwner = (id) => owner !== null && id === owner;
  const isAdmin = (id) => isAdminId(db, env, id); // тот же список у админки в игре (game/admin-panel.js)
  const changed = () => bumpRosterVer(db, now());

  const send = (chat, text, keyboard) => bot('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
  const edit = (chat, msgId, text, keyboard) => (msgId
    ? bot('editMessageText', { chat_id: chat, message_id: msgId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard || [] } }).catch(() => send(chat, text, keyboard))
    : send(chat, text, keyboard));
  const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  const nickOf = (id) => db.prepare('SELECT nick FROM users WHERE id = ?').get(id)?.nick || null;
  const who = (id) => (nickOf(id) ? `${esc(nickOf(id))} (${id})` : String(id));
  const btn = (text, data) => ({ text, callback_data: data });
  const cancelRow = [btn('Отмена', 'adm:cancel')];

  const menu = (uid) => [
    [btn('➕ Новая карта', 'adm:new')],
    [btn('🖼 Открыть карту', 'adm:open')],
    [ABYSS.on ? btn('📊 Бездна', 'adm:as:7') : btn('📊 Испытания', 'adm:ts:7')],
    [btn('🤖 Профиль бота', 'adm:bot')],
    ...(isOwner(uid) ? [[btn('👑 Админы', 'adm:list')]] : []),
  ];

  // ---------- профиль бота: имя, описания, аватар ----------
  const BOT_FIELDS = {
    bn: { step: 'bot-name', label: 'Имя', max: 64, get: 'getMyName', key: 'name', set: 'setMyName', hint: 'в списке чатов и в поиске' },
    bs: { step: 'bot-short', label: 'Коротко', max: 120, get: 'getMyShortDescription', key: 'short_description', set: 'setMyShortDescription', hint: 'в профиле бота и в превью ссылки на него' },
    bd: { step: 'bot-desc', label: 'Описание', max: 512, get: 'getMyDescription', key: 'description', set: 'setMyDescription', hint: 'в пустом чате с ботом, «Что умеет этот бот?»' },
  };
  const tgError = (e) => esc(String(e?.message || e).replace(/^Bot API \w+: /, ''));
  const logBot = (uid, text) => logGrant(db, { at: now(), by: uid, byNick: nickOf(uid), to: null, toNick: 'бот', text });
  async function botPanel(chat, msgId, note = '') {
    const vals = await Promise.all(Object.values(BOT_FIELDS).map((f) => bot(f.get, {}).then((r) => r?.[f.key] ?? '').catch(() => null)));
    const text = [
      ...(note ? [note, ''] : []),
      '<b>Профиль бота</b>',
      ...Object.values(BOT_FIELDS).map((f, i) => `\n<b>${f.label}</b> — ${f.hint}:\n${vals[i] === null ? '<i>не прочиталось</i>' : vals[i] ? esc(vals[i]) : '<i>пусто</i>'}`),
      '',
      'Аватар — кнопкой ниже, потом пришли фото. Картинку над описанием меняет только @BotFather.',
    ].join('\n');
    return edit(chat, msgId, text, [
      [btn('✏️ Имя', 'adm:bn'), btn('✏️ Коротко', 'adm:bs'), btn('✏️ Описание', 'adm:bd')],
      [btn('🖼 Аватар', 'adm:bp')],
      [btn('← Назад', 'adm:menu')],
    ]);
  }
  async function onBotPhoto(msg) {
    const uid = msg.from.id, chat = msg.chat.id;
    // обычное фото (Telegram уже сделал jpg — для аватара хватает) или jpg файлом
    const ph = msg.photo?.length ? msg.photo.at(-1) : msg.document?.mime_type === 'image/jpeg' ? msg.document : null;
    if (!ph) { await send(chat, 'Нужна картинка обычным фото (или jpg файлом).', [cancelRow]); return true; }
    try {
      const buf = await fetchFile(ph.file_id, ph.file_size);
      await upload('setMyProfilePhoto', { photo: { type: 'static', photo: 'attach://avatar' } }, { avatar: { data: buf, filename: 'avatar.jpg', type: 'image/jpeg' } });
    } catch (e) {
      await send(chat, `Не получилось: ${tgError(e)}`, [cancelRow]);
      return true;
    }
    flows.delete(uid);
    logBot(uid, 'Аватар бота обновлён');
    await botPanel(chat, null, 'Готово: аватар обновлён. У других он сменится не сразу — Telegram держит старый в кэше.');
    return true;
  }

  // ---------- статистика Испытаний (game/trials.js trialStats) ----------
  // Процент побед по королевам (на силе 0,8–1,2 от ориентира — для сравнения королев), ступеням и силе команды.
  function trialsText(days) {
    const s = trialStats(db, now() - days * 86400e3);
    const pct = (c) => (c?.n ? `${Math.round((c.win / c.n) * 100)}%` : '—');
    const row = (label, c, fair) => `${label} — ${pct(c)} · ${c?.n || 0}${fair ? ` · на равных ${pct(fair)} (${fair.n})` : ''}`;
    const R = ['I', 'II', 'III', 'IV', 'V'];
    if (!s.n) return `<b>Испытания за ${days} дн.</b>\nБоёв пока нет.`;
    return [
      `<b>Испытания за ${days} дн.</b>: боёв ${s.n}, побед ${pct(s)}, игроков ${s.players}`,
      '',
      '<b>Боссы</b> — победы · бои · на силе 0,8–1,2 от ориентира:',
      ...BOSSES.map((q) => row(esc(q.name), s.queens[q.id], s.queenFair[q.id] || { n: 0 })),
      '',
      '<b>Ступени</b> — победы · бои:',
      ...TRIALS.steps.map((st, i) => row(`${R[i]} (${st.power})`, s.steps[i + 1])),
      '',
      '<b>Сила команды к ориентиру</b> — победы · бои:',
      ...s.buckets.map((b) => row(esc(b), s.ratio[b])), // «<0,8» — без экранирования Telegram не принимал сообщение
      '',
      'Цель баланса: на силе 1–1,2 — около половины побед. Бои хранятся 14 дней.',
    ].join('\n');
  }
  const trialsKeys = (days) => [[1, 7, 14].map((d) => btn((d === days ? '✓ ' : '') + (d === 1 ? 'Сутки' : `${d} дней`), `adm:ts:${d}`)), [btn('← Назад', 'adm:menu')]];

  // ---------- статистика Бездны (game/abyss.js abyssStats, 03.12.2026) ----------
  // Победы и «три звезды» по залам, по виду соперницы, по силе команды к ориентиру и по кокблокам — подкручивать залы по живым боям
  function abyssText(days) {
    const s = abyssStats(db, now() - days * 86400e3);
    const pct = (c, k = 'win') => (c?.n ? `${Math.round((c[k] / c.n) * 100)}%` : '—');
    const row = (label, c) => `${label} — ${pct(c)} · ★★★ ${pct(c, 'three')} · ${c?.n || 0}`;
    const R = ['I', 'II', 'III', 'IV'];
    if (!s.n) return `<b>Бездна за ${days} дн.</b>\nБоёв пока нет.`;
    const rooms = Object.keys(s.rooms).map(Number).sort((a, b) => a - b);
    return [
      `<b>Бездна за ${days} дн.</b>: боёв ${s.n}, побед ${pct(s)}, игроков ${s.players}`,
      '',
      '<b>Залы</b> — победы · три звезды · бои:',
      ...rooms.map((n) => row(`${R[Math.floor((n - 1) / 3)] || '?'}-${((n - 1) % 3) + 1}`, s.rooms[n])),
      '',
      '<b>Соперница</b>:',
      ...Object.keys(s.kinds).map((k) => row(k === 'boss' ? 'злодей' : 'отряд', s.kinds[k])),
      '',
      '<b>Кокблоки</b> (залы, где он есть):',
      ...Object.keys(s.cb).map((k) => row(esc(ABYSS.cb[k]?.name || k), s.cb[k])),
      '',
      '<b>Сила команды к ориентиру</b>:',
      ...s.buckets.map((b) => row(esc(b), s.ratio[b])), // «<0,8» — без экранирования Telegram не принял бы сообщение
      '',
      'Цель баланса: на силе 1–1,2 — около половины побед, три звезды — редко. Бои хранятся 14 дней.',
    ].join('\n');
  }
  const abyssKeys = (days) => [[1, 7, 14].map((d) => btn((d === days ? '✓ ' : '') + (d === 1 ? 'Сутки' : `${d} дней`), `adm:as:${d}`)), [btn('← Назад', 'adm:menu')]];

  // ---------- арт ----------
  const slotDir = (slot) => (slot === 2 ? path.join(artDir, 'alt') : artDir);
  function artOf(id, slot) {
    let files = [];
    try { files = fs.readdirSync(slotDir(slot)); } catch {}
    return { img: IMG_EXT.find((e) => files.includes(`${id}.${e}`)) || null, anim: files.includes(`${id}.mp4`) };
  }
  const artText = (a) => (a.img || a.anim ? [a.img && 'картинка', a.anim && 'анимация'].filter(Boolean).join(' + ') : 'нет');
  const hasArt = (id, slot) => { const a = artOf(id, slot); return !!(a.img || a.anim); };

  async function fetchFile(fileId, size) {
    if (size && size > MAX_FILE) throw new Error('Файл больше 20 МБ — Telegram его не отдаст');
    const file = await bot('getFile', { file_id: fileId });
    return download(file.file_path);
  }

  // убрать текущие файлы арта в резервную папку; лёгкую копию (web/<id>.webp, см. artInfo) — просто удалить,
  // иначе после замены картинки игроки видели бы старую
  function stash(id, slot, kinds) {
    if (kinds.some((e) => IMG_EXT.includes(e))) for (const sub of ['web', path.join('web', 'sm')]) { try { fs.unlinkSync(path.join(slotDir(slot), sub, `${id}.webp`)); } catch {} }
    for (const e of kinds) {
      const p = path.join(slotDir(slot), `${id}.${e}`);
      if (!fs.existsSync(p)) continue;
      fs.mkdirSync(backupDir, { recursive: true });
      fs.renameSync(p, path.join(backupDir, `${id}${slot === 2 ? '-art2' : ''}-${now()}.${e}`));
    }
  }

  // новый арт номера slot целиком: картинка — без анимации; гифка — mp4 + её первый кадр картинкой. Сразу за картинкой —
  // лёгкие копии (makeCopies); возвращает, получились ли они (null — картинки нет: у гифки без ffmpeg и без превью)
  const copiesOf = (dir, id, ext) => makeCopies(path.join(dir, `${id}.${ext}`), dir, id).catch(() => false);
  async function saveArt(id, slot, m) {
    const [fileId, ext, size] = m.main;
    const buf = await fetchFile(fileId, size);
    const dir = slotDir(slot);
    fs.mkdirSync(dir, { recursive: true });
    if (ext !== 'mp4') {
      stash(id, slot, [...IMG_EXT, 'mp4']);
      fs.writeFileSync(path.join(dir, `${id}.${ext}`), buf);
      return copiesOf(dir, id, ext);
    }
    stash(id, slot, ['mp4']);
    const mp4 = path.join(dir, `${id}.mp4`);
    fs.writeFileSync(mp4, buf);
    let frame = await grabFrame(mp4).catch(() => null), frameExt = 'png';
    if (!frame && m.thumb) { frame = await fetchFile(m.thumb).catch(() => null); frameExt = 'jpg'; } // превью Telegram — маленький jpg
    if (frame) {
      stash(id, slot, IMG_EXT);
      fs.writeFileSync(path.join(dir, `${id}.${frameExt}`), frame);
      return copiesOf(dir, id, frameExt);
    }
    return null;
  }

  // что пришло в сообщении: { main: [file_id, расширение, размер], thumb }, { compressed: true } или null
  function mediaOf(msg) {
    if (msg.animation) return { main: [msg.animation.file_id, 'mp4', msg.animation.file_size], thumb: msg.animation.thumbnail?.file_id || msg.animation.thumb?.file_id };
    if (msg.photo?.length || msg.video) return { compressed: true }; // Telegram уже пережал — нужен файл
    const d = msg.document;
    if (d) {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4' }[d.mime_type];
      if (ext) return { main: [d.file_id, ext, d.file_size], thumb: ext === 'mp4' ? d.thumbnail?.file_id || d.thumb?.file_id : null };
    }
    return null;
  }

  // ---------- карта ----------
  function findCards(q) {
    const s = q.trim().toLowerCase();
    if (CARD[s]) return [CARD[s]];
    const all = Object.values(CARD);
    const exact = all.filter((c) => c.name.toLowerCase() === s);
    return exact.length ? exact : all.filter((c) => c.name.toLowerCase().includes(s)).slice(0, 8);
  }

  function panel(chat, uid, id, msgId, note = '') {
    flows.delete(uid);
    const c = CARD[id];
    const a1 = artOf(id, 1), a2 = artOf(id, 2);
    const text = `${note ? note + '\n\n' : ''}<b>${esc(c.name)}</b> · ${esc(VERSE[c.verse]?.name || c.verse)} · <code>${c.id}</code>\n`
      + `Редкость: ${R_LABEL[c.rarity]}\nАрт 1: ${artText(a1)}\nАрт 2: ${artText(a2)}`;
    const has2 = a2.img || a2.anim;
    const kb = [
      ...(c.special ? [] : [[btn('⭐ Редкость', `adm:rar:${id}`)]]),
      [btn(a1.img || a1.anim ? '🖼 Арт 1: заменить' : '🖼 Арт 1: добавить', `adm:art:${id}:1`)],
      [btn(has2 ? '🖼 Арт 2: заменить' : '➕ Арт 2: добавить', `adm:art:${id}:2`)],
      ...(has2 ? [[btn('✖ Убрать арт 2', `adm:rm2:${id}`)]] : []),
      [btn('← В меню', 'adm:menu')],
    ];
    return edit(chat, msgId, text, kb);
  }

  function setRarity(id, rarity) {
    const o = readJson(getMeta(db, 'card_overrides'), {});
    o[id] = { rarity, at: now() };
    setMeta(db, 'card_overrides', JSON.stringify(o));
    CARD[id].rarity = rarity;
    changed();
    onRosterChange();
  }

  function createCard(draft, by) {
    const list = readJson(getMeta(db, 'card_extra'), []);
    const used = Object.keys(CARD).filter((id) => id.startsWith(`${draft.verse}-`)).map((id) => Number(id.slice(draft.verse.length + 1)) || 0);
    const n = Math.max(FIRST_EXTRA - 1, ...used) + 1;
    const c = { id: `${draft.verse}-${n}`, name: draft.name, verse: draft.verse, rarity: draft.rarity, style: draft.style, role: draft.role };
    list.push({ ...c, by, at: now() });
    setMeta(db, 'card_extra', JSON.stringify(list));
    addCard({ ...c });
    changed();
    onRosterChange();
    return c;
  }

  const choose = (items, prefix, perRow = 3) => {
    const rows = [];
    items.forEach(([key, text], i) => { if (i % perRow === 0) rows.push([]); rows.at(-1).push(btn(text, `${prefix}:${key}`)); });
    return [...rows, cancelRow];
  };

  // ---------- сообщения ----------
  async function onText(msg) {
    const uid = msg.from.id, chat = msg.chat.id, text = msg.text.trim();
    if (text === '/admin') { flows.delete(uid); await send(chat, 'Админка', menu(uid)); return true; }
    if (text === '/cancel') { flows.delete(uid); await send(chat, 'Отменено.', menu(uid)); return true; }
    const f = flows.get(uid);
    if (!f || text.startsWith('/')) return false;

    if (f.step === 'find') {
      const found = findCards(text);
      if (!found.length) { await send(chat, 'Не нашёл такую карту. Пришли id (например <code>csm-5</code>) или имя.', [cancelRow]); return true; }
      if (found.length > 1) {
        await send(chat, 'Нашлось несколько — выбери:', [...found.map((c) => [btn(`${c.name} · ${VERSE[c.verse]?.name || c.verse}`, `adm:p:${c.id}`)]), cancelRow]);
        return true;
      }
      await panel(chat, uid, found[0].id);
      return true;
    }
    if (f.step === 'new-name') {
      const name = text.replace(/\s+/g, ' ');
      if (name.length < 1 || name.length > 40) { await send(chat, 'Имя — от 1 до 40 символов.', [cancelRow]); return true; }
      if (POOL_ALL.some((c) => c.verse === f.draft.verse && c.name.toLowerCase() === name.toLowerCase())) {
        await send(chat, 'В этом версе уже есть карта с таким именем.', [cancelRow]); return true;
      }
      f.draft.name = name;
      f.step = 'new-rarity';
      await send(chat, `<b>${esc(name)}</b>\nКакая редкость?`, choose(RARITIES.map((r) => [r, R_LABEL[r]]), 'adm:nr'));
      return true;
    }
    if (f.step === 'grant' && isOwner(uid)) {
      const q = text.replace(/^@/, '');
      const row = /^\d+$/.test(q) ? { id: Number(q) } : db.prepare('SELECT id FROM users WHERE lower(nick) = lower(?)').get(q);
      if (!row) { await send(chat, 'Не нашёл игрока с таким ником. Пришли его Telegram id или ник в игре.', [cancelRow]); return true; }
      flows.delete(uid);
      if (isAdmin(row.id)) { await send(chat, `${who(row.id)} уже админ.`, menu(uid)); return true; }
      saveAdmins([...admins(), { id: row.id, by: uid, at: now() }]);
      await send(chat, `Админка выдана: ${who(row.id)}.`, menu(uid));
      await send(row.id, 'Тебе выдали админку UWU. Открыть: /admin').catch(() => {});
      return true;
    }
    const bf = Object.values(BOT_FIELDS).find((x) => x.step === f.step);
    if (bf) {
      const value = text === '-' && bf.key !== 'name' ? '' : text; // «-» — очистить описание
      if (value.length > bf.max) { await send(chat, `Длинновато: ${value.length} из ${bf.max} символов. Пришли короче.`, [cancelRow]); return true; }
      try {
        await bot(bf.set, { [bf.key]: value });
      } catch (e) {
        await send(chat, `Telegram не принял: ${tgError(e)}`, [cancelRow]);
        return true;
      }
      flows.delete(uid);
      logBot(uid, `${bf.label} бота: ${value ? `«${value.length > 80 ? `${value.slice(0, 80)}…` : value}»` : 'очищено'}`);
      await botPanel(chat, null, `Готово: «${bf.label}» обновлено.`);
      return true;
    }
    if (f.step === 'bot-photo') { await send(chat, 'Жду фото. Или нажми «Отмена».', [cancelRow]); return true; }
    if (f.step === 'art') { await send(chat, 'Жду картинку файлом или гифку. Или нажми «← Назад».'); return true; }
    await send(chat, 'Выбери вариант кнопкой.');
    return true;
  }

  async function onMedia(msg) {
    const uid = msg.from.id, chat = msg.chat.id;
    const f = flows.get(uid);
    if (f?.step === 'bot-photo') return onBotPhoto(msg);
    if (!f || f.step !== 'art') return false;
    const m = mediaOf(msg);
    if (m?.compressed) { await send(chat, 'Telegram сжал это при отправке. Пришли тот же арт файлом: 📎 → Файл (на ПК — «Отправить как файл» / без сжатия), тогда он будет в полном качестве.'); return true; }
    if (!m) { await send(chat, 'Нужна картинка файлом (jpg, png, webp) или гифка / mp4.'); return true; }
    let copies;
    try {
      copies = await saveArt(f.cardId, f.slot, m);
    } catch (e) {
      await send(chat, `Не получилось сохранить: ${esc(e.message)}`);
      return true;
    }
    changed();
    const note = copies === false ? ' Лёгкие копии не сделались (нет ffmpeg?) — игрокам уйдёт оригинал, тяжелее.' : '';
    await panel(chat, uid, f.cardId, null, `Арт ${f.slot} сохранён.${note} Игроки увидят после перезахода в игру.`);
    return true;
  }

  // ---------- кнопки ----------
  async function onCallback(q) {
    const uid = q.from.id, chat = q.message?.chat.id, msgId = q.message?.message_id;
    const [, act, a1, a2] = q.data.split(':');
    await bot('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
    if (!chat) return;
    const f = flows.get(uid);

    if (act === 'cancel') { flows.delete(uid); return edit(chat, msgId, 'Отменено.', menu(uid)); }
    if (act === 'menu') { flows.delete(uid); return edit(chat, msgId, 'Админка', menu(uid)); }
    if (act === 'ts') { const days = [1, 7, 14].includes(Number(a1)) ? Number(a1) : 7; return edit(chat, msgId, trialsText(days), trialsKeys(days)); }
    if (act === 'as') { const days = [1, 7, 14].includes(Number(a1)) ? Number(a1) : 7; return edit(chat, msgId, abyssText(days), abyssKeys(days)); }

    // профиль бота
    if (act === 'bot') { flows.delete(uid); return botPanel(chat, msgId); }
    if (BOT_FIELDS[act]) {
      const bf = BOT_FIELDS[act];
      flows.set(uid, { step: bf.step });
      return edit(chat, msgId, `<b>${bf.label}</b> — ${bf.hint}. Пришли новый текст, до ${bf.max} символов.${bf.key !== 'name' ? ' «-» — очистить.' : ''}`, [cancelRow]);
    }
    if (act === 'bp') {
      if (!upload) return edit(chat, msgId, 'Аватар отсюда не поменять: сервер не умеет отправлять файлы в Telegram.', [[btn('← Назад', 'adm:bot')]]);
      flows.set(uid, { step: 'bot-photo' });
      return edit(chat, msgId, '<b>Аватар бота</b> — пришли картинку обычным фото, лучше квадратную: круг Telegram вырежет сам.', [cancelRow]);
    }

    // открыть карту
    if (act === 'open') { flows.set(uid, { step: 'find' }); return edit(chat, msgId, 'Пришли id карты (например <code>csm-5</code>) или имя тянки.', [cancelRow]); }
    if (act === 'p' && CARD[a1]) return panel(chat, uid, a1, msgId);
    if (act === 'rar' && CARD[a1] && !CARD[a1].special) {
      const c = CARD[a1];
      const rows = [RARITIES.slice(0, 3), RARITIES.slice(3)].map((row) => row.map((r) => btn((r === c.rarity ? '✓ ' : '') + R_LABEL[r], `adm:r:${c.id}:${r}`)));
      return edit(chat, msgId, `<b>${esc(c.name)}</b> · <code>${c.id}</code>\nКакую редкость поставить?`, [...rows, [btn('← Назад', `adm:p:${c.id}`)]]);
    }
    if (act === 'r' && CARD[a1] && RARITY[a2]) {
      if (a2 === CARD[a1].rarity) return panel(chat, uid, a1, msgId);
      const problem = rarityProblem(a1, a2);
      if (problem) return send(chat, problem);
      setRarity(a1, a2);
      return panel(chat, uid, a1, msgId, `Редкость теперь ${R_LABEL[a2]}.`);
    }
    if (act === 'art' && CARD[a1] && (a2 === '1' || a2 === '2')) {
      const slot = Number(a2);
      flows.set(uid, { step: 'art', cardId: a1, slot });
      const what = slot === 2 ? 'Арт 2 видят игроки с альтернативным режимом отображения.' : 'Арт 1 — основной.';
      return edit(chat, msgId, `<b>${esc(CARD[a1].name)}</b> · арт ${slot}\n${what}\nПришли картинку <b>файлом</b> (📎 → Файл) — так Telegram её не сжимает, в игре будет полное качество. Гифку — как есть или mp4-файлом.`,
        [[btn('← Назад', `adm:p:${a1}`)]]);
    }
    if (act === 'rm2' && CARD[a1]) {
      if (!hasArt(a1, 2)) return panel(chat, uid, a1, msgId);
      stash(a1, 2, [...IMG_EXT, 'mp4']);
      changed();
      return panel(chat, uid, a1, msgId, 'Арт 2 убран (файлы — в data/art-backup).');
    }

    // новая карта
    if (act === 'new') {
      flows.set(uid, { step: 'new-verse', draft: {} });
      return edit(chat, msgId, 'Новая карта. В какой верс?', choose(VERSE_IDS.map((v) => [v, VERSE[v].name]), 'adm:nv', 2));
    }
    if (act === 'nv' && f?.step === 'new-verse' && VERSE_IDS.includes(a1)) {
      f.draft.verse = a1;
      f.step = 'new-name';
      return edit(chat, msgId, `Верс: ${esc(VERSE[a1].name)}\nПришли имя тянки (только совершеннолетние персонажи).`, [cancelRow]);
    }
    if (act === 'nr' && f?.step === 'new-rarity' && RARITY[a1]) {
      f.draft.rarity = a1;
      f.step = 'new-style';
      return edit(chat, msgId, `<b>${esc(f.draft.name)}</b> · ${R_LABEL[a1]}\nКакой стиль?`, choose(Object.entries(STYLES).map(([k, s]) => [k, s.label]), 'adm:ns'));
    }
    if (act === 'ns' && f?.step === 'new-style' && STYLES[a1]) {
      f.draft.style = a1;
      f.step = 'new-role';
      return edit(chat, msgId, `<b>${esc(f.draft.name)}</b> · ${R_LABEL[f.draft.rarity]} · ${STYLES[a1].label}\nКакая роль?`, choose(Object.entries(ROLES).map(([k, r]) => [k, r.label]), 'adm:nrole', 2));
    }
    if (act === 'nrole' && f?.step === 'new-role' && ROLES[a1]) {
      f.draft.role = a1;
      const c = createCard(f.draft, uid);
      return panel(chat, uid, c.id, msgId, 'Карта создана и уже выпадает в крутках. Теперь добавь ей арт.');
    }

    // админы (только владелец)
    if (!isOwner(uid)) return;
    if (act === 'list') {
      const list = admins();
      const text = `Владелец: ${who(owner)}\n${list.length ? 'Админы:\n' + list.map((a) => `• ${who(a.id)}`).join('\n') : 'Других админов нет.'}`;
      return edit(chat, msgId, text, [
        ...list.map((a) => [btn(`✖ Снять: ${nickOf(a.id) || a.id}`, `adm:del:${a.id}`)]),
        [btn('➕ Выдать админку', 'adm:grant')],
        [btn('← Назад', 'adm:menu')],
      ]);
    }
    if (act === 'grant') { flows.set(uid, { step: 'grant' }); return edit(chat, msgId, 'Пришли Telegram id или ник игрока в UWU.', [cancelRow]); }
    if (act === 'del') {
      saveAdmins(admins().filter((a) => a.id !== Number(a1)));
      return edit(chat, msgId, `Админка снята: ${who(Number(a1))}.`, menu(uid));
    }
  }

  // true — апдейт обработан админкой; false — пусть обрабатывает остальной бот
  async function handle(update) {
    const q = update.callback_query;
    if (q?.data?.startsWith('adm:')) {
      if (q.message?.chat.type !== 'private' || !isAdmin(q.from.id)) {
        await bot('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
        return true;
      }
      await onCallback(q);
      return true;
    }
    const msg = update.message;
    if (!msg?.from || msg.chat.type !== 'private' || !isAdmin(msg.from.id)) return false;
    // служебные сообщения об оплате — не для диалога админки: пока бот ждал от админа картинку (арт карты, аватар бота),
    // сообщение о его же оплате уходило сюда («нужна картинка…») и до зачисления не доходило — звёзды списаны,
    // покупки нет, оповещения нет (11.11.2026)
    if (msg.successful_payment || msg.refunded_payment) return false;
    if (typeof msg.text === 'string') return onText(msg);
    return onMedia(msg);
  }

  return { handle, isAdmin, isOwner, admins };
}
