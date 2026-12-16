import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, getMeta } from '../server/db.js';
import { CARD, CARDS, POOL_ALL, artInfo } from '../server/cards.js';
import { makeAdmin, applyCardOverrides, applyCardExtras, rarityProblem } from '../server/admin.js';
import { ABYSS } from '../server/config.js';

const OWNER = 100, OTHER = 555, CHAT = (id) => ({ id, type: 'private' });

function setup({ frame = null, copies = null, upload } = {}) {
  const db = openDb(':memory:');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-admin-'));
  const calls = [];
  let rosterChanged = 0;
  const bot = async (method, body) => {
    calls.push([method, body]);
    if (method === 'getFile') return { file_path: `files/${body.file_id}` };
    if (method === 'getMyName') return { name: 'UWU — карточная игра' };
    if (method === 'getMyDescription') return { description: 'Старое описание' };
    if (method === 'getMyShortDescription') return { short_description: '' };
    if (method === 'setMyName' && body.name === 'часто') throw new Error('Bot API setMyName: Too Many Requests: retry after 600');
    return { message_id: 1 };
  };
  const admin = makeAdmin({
    db, env: { OWNER_ID: String(OWNER) }, bot,
    upload: upload === undefined ? async (method, fields, files) => { calls.push([`upload:${method}`, fields, files]); return true; } : upload,
    download: async (p) => Buffer.from(`data:${p}`),
    artDir: path.join(dir, 'cards'), backupDir: path.join(dir, 'backup'),
    grabFrame: async () => frame,
    makeCopies: copies || (async () => false), // настоящий ffmpeg в тестах не зовём
    onRosterChange: () => rosterChanged++,
  });
  const text = (from, t) => admin.handle({ message: { from: { id: from }, chat: CHAT(from), text: t } });
  const click = (from, data) => admin.handle({ callback_query: { id: 'q', from: { id: from }, data, message: { chat: CHAT(from), message_id: 9 } } });
  const media = (from, m) => admin.handle({ message: { from: { id: from }, chat: CHAT(from), ...m } });
  const last = () => calls.filter(([m]) => m === 'sendMessage' || m === 'editMessageText').at(-1)?.[1];
  const buttons = () => (last().reply_markup?.inline_keyboard || []).flat().map((b) => b.callback_data);
  const file = (...p) => path.join(dir, 'cards', ...p);
  return { db, dir, calls, admin, text, click, media, last, buttons, file, changed: () => rosterChanged };
}

test('админка: чужим не отвечает, владелец видит меню и выдаёт/снимает админку', async () => {
  const s = setup();
  assert.equal(await s.text(OTHER, '/admin'), false, 'не админ — апдейт идёт дальше в бота');
  assert.equal(await s.text(OWNER, '/admin'), true);
  // статистика живых боёв: Бездны, пока она идёт (03.12.2026), иначе Испытаний
  assert.deepEqual(s.buttons(), ['adm:new', 'adm:open', ABYSS.on ? 'adm:as:7' : 'adm:ts:7', 'adm:bot', 'adm:list']);

  await s.click(OWNER, 'adm:list');
  await s.click(OWNER, 'adm:grant');
  await s.text(OWNER, String(OTHER));
  assert.ok(s.admin.isAdmin(OTHER));
  assert.ok(s.calls.some(([m, b]) => m === 'sendMessage' && b.chat_id === OTHER), 'новому админу пришло сообщение');

  await s.text(OTHER, '/admin');
  assert.deepEqual(s.buttons(), ['adm:new', 'adm:open', ABYSS.on ? 'adm:as:7' : 'adm:ts:7', 'adm:bot'], 'у админа нет управления админами');
  await s.click(OTHER, 'adm:grant');
  await s.text(OTHER, '777');
  assert.ok(!s.admin.isAdmin(777), 'админ не может выдавать админку');

  await s.click(OWNER, `adm:del:${OTHER}`);
  assert.ok(!s.admin.isAdmin(OTHER));
  assert.equal(await s.text(OTHER, '/admin'), false);
});

test('админка: открыть карту по имени, поменять редкость — переживает перезапуск', async () => {
  const s = setup();
  const id = 'csm-5', was = CARD[id].rarity;
  try {
    await s.text(OWNER, '/admin');
    await s.click(OWNER, 'adm:open');
    await s.text(OWNER, CARD[id].name);
    assert.match(s.last().text, /Арт 1: нет\nАрт 2: нет/);
    assert.ok(s.buttons().includes(`adm:art:${id}:1`) && s.buttons().includes(`adm:art:${id}:2`));
    await s.click(OWNER, `adm:rar:${id}`);
    await s.click(OWNER, `adm:r:${id}:legendary`);
    assert.equal(CARD[id].rarity, 'legendary');
    assert.equal(s.changed(), 1, 'пересчёт игроков запущен');
    assert.ok(getMeta(s.db, 'roster_ver'), 'открытая игра узнает, что ростер поменялся');
    assert.equal(JSON.parse(getMeta(s.db, 'card_overrides'))[id].rarity, 'legendary');
    CARD[id].rarity = was; // как после перезапуска: roster.js, потом правки из базы
    applyCardOverrides(s.db);
    assert.equal(CARD[id].rarity, 'legendary');
  } finally {
    CARD[id].rarity = was;
  }
});

test('админка: арт 1 и арт 2 отдельно, второй можно добавить и убрать', async () => {
  const s = setup();
  const id = 'naruto-14';
  await s.text(OWNER, '/admin');
  await s.click(OWNER, `adm:p:${id}`);

  await s.click(OWNER, `adm:art:${id}:1`);
  await s.media(OWNER, { photo: [{ file_id: 'small' }, { file_id: 'big', file_size: 10 }] });
  assert.ok(!fs.existsSync(s.file()), 'сжатое фото не сохраняем');
  assert.match(s.last().text, /файлом/, 'просим прислать файлом');
  await s.media(OWNER, { video: { file_id: 'v' } });
  assert.ok(!fs.existsSync(s.file()), 'сжатое видео тоже');
  await s.media(OWNER, { document: { file_id: 'big', mime_type: 'image/jpeg', file_size: 10 } });
  assert.equal(fs.readFileSync(s.file(`${id}.jpg`), 'utf8'), 'data:files/big', 'арт 1 — файл как есть');
  assert.ok(!fs.existsSync(s.file('alt')), 'арт 2 не тронут');
  assert.match(s.last().text, /Арт 1 сохранён/);
  assert.ok(s.buttons().includes(`adm:art:${id}:2`) && !s.buttons().includes(`adm:rm2:${id}`));

  await s.click(OWNER, `adm:art:${id}:2`);
  await s.media(OWNER, { document: { file_id: 'two', mime_type: 'image/png' } });
  assert.equal(fs.readFileSync(s.file('alt', `${id}.png`), 'utf8'), 'data:files/two');
  assert.equal(fs.readFileSync(s.file(`${id}.jpg`), 'utf8'), 'data:files/big', 'арт 1 остался');
  assert.match(s.last().text, /Арт 2: картинка/);

  await s.click(OWNER, `adm:art:${id}:2`); // заменить второй
  await s.media(OWNER, { document: { file_id: 'three', mime_type: 'image/webp' } });
  assert.ok(fs.existsSync(s.file('alt', `${id}.webp`)) && !fs.existsSync(s.file('alt', `${id}.png`)));

  await s.click(OWNER, `adm:rm2:${id}`);
  assert.deepEqual(fs.readdirSync(s.file('alt')), [], 'арт 2 убран');
  assert.equal(fs.readdirSync(path.join(s.dir, 'backup')).length, 2, 'прежние файлы — в резерве');
  assert.ok(fs.existsSync(s.file(`${id}.jpg`)), 'арт 1 на месте');
});

test('лёгкая копия арта: игрокам — web/<id>.webp, админка убирает её при замене и удалении арта', async () => {
  const s = setup();
  const id = 'naruto-14';
  const put = (...p) => { fs.mkdirSync(path.dirname(s.file(...p)), { recursive: true }); fs.writeFileSync(s.file(...p), 'x'); };
  put(`${id}.png`); put('web', `${id}.webp`); put('web', 'sm', `${id}.webp`);
  put('alt', `${id}.png`); put('alt', 'web', `${id}.webp`); put('alt', 'web', 'sm', `${id}.webp`);
  put('web', 'naruto-13.webp'); // копия без оригинала — не показываем
  const base = s.file();
  assert.ok(artInfo(1, base)[id].img.startsWith(`/cards/web/${id}.webp?v=`));
  assert.ok(artInfo(2, base)[id].img.startsWith(`/cards/alt/web/${id}.webp?v=`));
  assert.equal(artInfo(1, base)['naruto-13'], undefined, 'без оригинала копия не в счёт');
  assert.ok(artInfo(1, base)[id].sm.startsWith(`/cards/web/sm/${id}.webp?v=`), 'уменьшенная копия для мелких карт');
  assert.ok(artInfo(2, base)[id].sm.startsWith(`/cards/alt/web/sm/${id}.webp?v=`));

  await s.text(OWNER, '/admin');
  await s.click(OWNER, `adm:p:${id}`);
  await s.click(OWNER, `adm:art:${id}:1`);
  await s.media(OWNER, { document: { file_id: 'new', mime_type: 'image/png' } });
  assert.ok(!fs.existsSync(s.file('web', `${id}.webp`)), 'новый арт 1 — старая копия удалена');
  assert.ok(!fs.existsSync(s.file('web', 'sm', `${id}.webp`)), 'и уменьшенная тоже');
  assert.equal(artInfo(1, base)[id].sm, null, 'у нового арта копии пока нет — мелкие карты берут оригинал');
  assert.ok(artInfo(1, base)[id].img.startsWith(`/cards/${id}.png?v=`), 'показываем новый оригинал');
  assert.ok(fs.existsSync(s.file('alt', 'web', `${id}.webp`)), 'копия арта 2 не тронута');

  await s.click(OWNER, `adm:rm2:${id}`);
  assert.ok(!fs.existsSync(s.file('alt', 'web', `${id}.webp`)), 'арт 2 убран — и его копия');
  assert.ok(!fs.existsSync(s.file('alt', 'web', 'sm', `${id}.webp`)));
  assert.equal(artInfo(2, base)[id], undefined);
});

test('лёгкие копии: админка делает их сразу после загрузки арта (и из кадра гифки), игроки получают копию', async () => {
  const made = [];
  const copies = async (src, dir, id) => {
    made.push([path.basename(src), path.basename(dir), id]);
    fs.mkdirSync(path.join(dir, 'web', 'sm'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'web', `${id}.webp`), 'w');
    fs.writeFileSync(path.join(dir, 'web', 'sm', `${id}.webp`), 's');
    return true;
  };
  const s = setup({ frame: Buffer.from('frame'), copies });
  const base = s.file();
  await s.text(OWNER, '/admin');
  await s.click(OWNER, 'adm:art:jjk-14:1');
  await s.media(OWNER, { document: { file_id: 'pic', mime_type: 'image/png' } });
  assert.deepEqual(made.at(-1), ['jjk-14.png', 'cards', 'jjk-14']);
  assert.ok(artInfo(1, base)['jjk-14'].img.startsWith('/cards/web/jjk-14.webp?v='), 'игрокам — лёгкая копия');
  assert.ok(artInfo(1, base)['jjk-14'].sm.startsWith('/cards/web/sm/jjk-14.webp?v='));
  assert.match(s.last().text, /Арт 1 сохранён\./);
  assert.doesNotMatch(s.last().text, /не сделались/);
  // гифка во второй арт: копии — из её первого кадра
  await s.click(OWNER, 'adm:art:jjk-14:2');
  await s.media(OWNER, { animation: { file_id: 'gif', thumbnail: { file_id: 'th' } } });
  assert.deepEqual(made.at(-1), ['jjk-14.png', 'alt', 'jjk-14']);
  assert.ok(artInfo(2, base)['jjk-14'].sm.startsWith('/cards/alt/web/sm/jjk-14.webp?v='));
  // ffmpeg не справился — арт сохранён, админ видит, что копий нет
  const s2 = setup({ copies: async () => false });
  await s2.text(OWNER, '/admin');
  await s2.click(OWNER, 'adm:art:jjk-13:1');
  await s2.media(OWNER, { document: { file_id: 'pic', mime_type: 'image/png' } });
  assert.match(s2.last().text, /Лёгкие копии не сделались/);
  assert.ok(artInfo(1, s2.file())['jjk-13'].img.startsWith('/cards/jjk-13.png?v='), 'игрокам — оригинал');
});

test('админка: гифка заменяет и картинку своего арта (кадр ffmpeg), картинка убирает старую анимацию', async () => {
  const s = setup({ frame: Buffer.from('frame') });
  fs.mkdirSync(s.file(), { recursive: true });
  fs.writeFileSync(s.file('aot-14.webp'), 'old');
  await s.text(OWNER, '/admin');
  await s.click(OWNER, 'adm:art:aot-14:1');
  await s.media(OWNER, { animation: { file_id: 'gif', thumbnail: { file_id: 'th' } } });
  assert.ok(!fs.existsSync(s.file('aot-14.webp')), 'старая картинка убрана — на арене не останется');
  assert.equal(fs.readFileSync(s.file('aot-14.png'), 'utf8'), 'frame', 'картинка — первый кадр гифки, png без потерь');
  assert.ok(fs.existsSync(s.file('aot-14.mp4')));

  await s.click(OWNER, 'adm:art:aot-14:1');
  await s.media(OWNER, { document: { file_id: 'p', mime_type: 'image/png' } });
  assert.ok(!fs.existsSync(s.file('aot-14.mp4')), 'новая картинка — старая анимация больше не играет');
  assert.equal(fs.readFileSync(s.file('aot-14.png'), 'utf8'), 'data:files/p');
});

test('админка: без ffmpeg у гифки картинкой становится превью от Telegram', async () => {
  const s = setup({ frame: null });
  await s.text(OWNER, '/admin');
  await s.click(OWNER, 'adm:art:kny-14:2');
  await s.media(OWNER, { animation: { file_id: 'gif', file_size: 100, thumbnail: { file_id: 'th' } } });
  assert.ok(fs.existsSync(s.file('alt', 'kny-14.mp4')));
  assert.equal(fs.readFileSync(s.file('alt', 'kny-14.jpg'), 'utf8'), 'data:files/th');
});

test('админка: новая карта — верс, имя, редкость, стиль, роль; id с 101, после перезапуска на месте', async () => {
  const s = setup();
  const before = CARDS.length;
  let id;
  try {
    await s.text(OWNER, '/admin');
    await s.click(OWNER, 'adm:new');
    await s.click(OWNER, 'adm:nv:opm');
    await s.text(OWNER, 'Тацумаки'); // такая уже есть
    assert.match(s.last().text, /уже есть/);
    await s.text(OWNER, 'Новая героиня');
    await s.click(OWNER, 'adm:nr:common');
    await s.click(OWNER, 'adm:ns:cute');
    await s.click(OWNER, 'adm:nrole:muse');
    id = 'opm-101';
    assert.ok(CARD[id], 'карта создана');
    assert.deepEqual([CARD[id].name, CARD[id].rarity, CARD[id].style, CARD[id].role], ['Новая героиня', 'common', 'cute', 'muse']);
    assert.ok(POOL_ALL.includes(CARD[id]), 'выпадает в крутках');
    assert.match(s.last().text, /Карта создана/);
    assert.ok(s.buttons().includes(`adm:art:${id}:1`), 'сразу можно добавить арт');
    assert.equal(s.changed(), 1);

    applyCardExtras(s.db);
    assert.equal(CARDS.length, before + 1, 'повторная загрузка не дублирует');
    assert.equal(JSON.parse(getMeta(s.db, 'card_extra'))[0].id, id);
  } finally {
    if (id && CARD[id]) {
      CARDS.splice(CARDS.indexOf(CARD[id]), 1);
      POOL_ALL.splice(POOL_ALL.indexOf(CARD[id]), 1);
      delete CARD[id];
    }
  }
});

test('админка: нельзя оставить верс без какой-то редкости', () => {
  const [first, ...rest] = Object.values(CARD).filter((c) => c.verse === 'csm' && c.rarity === 'mythic');
  assert.ok(first && rest.length, 'в версе несколько Mythic');
  assert.equal(rarityProblem(first.id, 'legendary'), null, 'одна из нескольких Mythic — можно');
  const saved = rest.map((c) => c.rarity);
  try {
    rest.forEach((c) => { c.rarity = 'legendary'; });
    assert.match(rarityProblem(first.id, 'legendary'), /Mythic/, 'последнюю Mythic понизить нельзя');
  } finally {
    rest.forEach((c, i) => { c.rarity = saved[i]; });
  }
  assert.ok(rarityProblem('founder', 'common'), 'особую карту не трогаем');
});

test('админка: статистика Испытаний по живым боям — боссы, ступени, сила к ориентиру', async () => {
  const s = setup();
  const now = Date.now();
  const ins = s.db.prepare('INSERT INTO battles (id, user_id, status, state, meta, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const put = (id, uid, winner, meta, at = now) => ins.run(id, uid, 'done', JSON.stringify({ winner }), JSON.stringify({ userId: uid, ...meta }), at, at);
  put('t1', 1, 'A', { trial: { queen: 'itachi', step: 1 }, opp: { power: 900, myPower: 1000 } }); // 1,11 — победа
  put('t2', 2, 'B', { trial: { queen: 'itachi', step: 2 }, opp: { power: 1800, myPower: 1500 } }); // 0,83 — поражение
  put('t3', 2, 'B', { trial: { queen: 'zeref', step: 1 }, opp: { power: 900, myPower: 500 } }, now - 3 * 86400e3); // 0,56, три дня назад
  put('a1', 1, 'A', { opp: { power: 500, myPower: 600 } }); // арена — не считается
  await s.text(OWNER, '/admin');
  await s.click(OWNER, 'adm:ts:7');
  let t = s.last().text;
  assert.match(t, /боёв 3, побед 33%, игроков 2/);
  assert.match(t, /<b>Боссы<\/b>/);
  assert.match(t, /Итачи — 50% · 2 · на равных 50% \(2\)/);
  assert.match(t, /Зереф — 0% · 1 · на равных — \(0\)/);
  assert.match(t, /I \(900\) — 50% · 2/);
  assert.match(t, /&lt;0,8 — 0% · 1/);
  assert.ok(!/<(?!\/?b>)/.test(t), 'в HTML для Telegram нет неэкранированных «<», кроме <b>');
  assert.match(t, /1–1,2 — 100% · 1/);
  assert.ok(s.buttons().includes('adm:ts:1') && s.buttons().includes('adm:menu'));
  await s.click(OWNER, 'adm:ts:1');
  t = s.last().text;
  assert.match(t, /за 1 дн\.<\/b>: боёв 2/, 'за сутки — без боя трёхдневной давности');
});

test('статистика Бездны: залы, соперница, кокблоки и сила к ориентиру — по живым боям (game/abyss.js abyssStats)', async () => {
  const s = setup();
  const now = Date.now();
  const ins = s.db.prepare('INSERT INTO battles (id, user_id, status, state, meta, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const put = (id, uid, winner, meta, mask = 0, at = now) => ins.run(id, uid, 'done', JSON.stringify({ winner }),
    JSON.stringify({ userId: uid, ...meta, result: { abyss: { mask } } }), at, at);
  const cb = [{ k: 'brand' }, { k: 'barrier' }];
  put('b1', 1, 'A', { abyss: { n: 7, kind: 'squad', cb }, opp: { power: 1000, myPower: 1100 } }, 7); // III-1, 1,1 — победа, три звезды
  put('b2', 2, 'B', { abyss: { n: 7, kind: 'squad', cb }, opp: { power: 1000, myPower: 700 } }); // 0,7 — поражение
  put('b3', 2, 'A', { abyss: { n: 12, kind: 'boss', cb: [] }, opp: { power: 2000, myPower: 2600 } }, 1, now - 3 * 86400e3); // IV-3, три дня назад
  put('t1', 1, 'A', { trial: { queen: 'itachi', step: 1 }, opp: { power: 900, myPower: 1000 } }); // Испытание — не считается
  await s.text(OWNER, '/admin');
  await s.click(OWNER, 'adm:as:7');
  let t = s.last().text;
  assert.match(t, /Бездна за 7 дн\.<\/b>: боёв 3, побед 67%, игроков 2/);
  assert.match(t, /III-1 — 50% · ★★★ 50% · 2/);
  assert.match(t, /IV-3 — 100% · ★★★ 0% · 1/);
  assert.match(t, /злодей — 100%/);
  assert.match(t, new RegExp(`${ABYSS.cb.brand.name} — 50% · ★★★ 50% · 2`));
  assert.match(t, /&lt;0,8 — 0% · ★★★ 0% · 1/);
  assert.ok(!/<(?!\/?b>)/.test(t), 'в HTML для Telegram нет неэкранированных «<», кроме <b>');
  await s.click(OWNER, 'adm:as:1');
  t = s.last().text;
  assert.match(t, /за 1 дн\.<\/b>: боёв 2/, 'за сутки — без боя трёхдневной давности');
});

test('профиль бота: любой админ меняет имя, описания и аватар через Bot API; всё — в журнал админки', async () => {
  const s = setup();
  await s.text(OWNER, '/admin');
  await s.click(OWNER, 'adm:list');
  await s.click(OWNER, 'adm:grant');
  await s.text(OWNER, String(OTHER));

  await s.click(OTHER, 'adm:bot');
  assert.ok(['getMyName', 'getMyDescription', 'getMyShortDescription'].every((m) => s.calls.some(([x]) => x === m)));
  assert.match(s.last().text, /Профиль бота[\s\S]*UWU — карточная игра[\s\S]*Старое описание/);
  assert.deepEqual(s.buttons(), ['adm:bn', 'adm:bs', 'adm:bd', 'adm:bp', 'adm:menu']);

  await s.click(OTHER, 'adm:bd');
  await s.text(OTHER, 'Собирай тянок, качай Красоту и побеждай на подиуме!');
  assert.deepEqual(s.calls.filter(([m]) => m === 'setMyDescription').at(-1)[1], { description: 'Собирай тянок, качай Красоту и побеждай на подиуме!' });
  assert.match(s.last().text, /^Готово: «Описание» обновлено/);

  await s.click(OTHER, 'adm:bs');
  await s.text(OTHER, 'x'.repeat(121));
  assert.match(s.last().text, /^Длинновато: 121 из 120/);
  assert.ok(!s.calls.some(([m]) => m === 'setMyShortDescription'), 'длинное не отправляем');
  await s.text(OTHER, '-');
  assert.deepEqual(s.calls.filter(([m]) => m === 'setMyShortDescription').at(-1)[1], { short_description: '' }, '«-» — очистить');

  await s.click(OTHER, 'adm:bn');
  await s.text(OTHER, 'часто');
  assert.equal(s.last().text, 'Telegram не принял: Too Many Requests: retry after 600');

  await s.click(OWNER, 'adm:bp');
  await s.text(OWNER, 'вот');
  assert.equal(s.last().text, 'Жду фото. Или нажми «Отмена».');
  await s.media(OWNER, { document: { file_id: 'png1', mime_type: 'image/png' } });
  assert.match(s.last().text, /^Нужна картинка обычным фото/);
  await s.media(OWNER, { photo: [{ file_id: 'small' }, { file_id: 'big', file_size: 1000 }] });
  const up = s.calls.find(([m]) => m === 'upload:setMyProfilePhoto');
  assert.deepEqual(up[1], { photo: { type: 'static', photo: 'attach://avatar' } });
  assert.equal(up[2].avatar.data.toString(), 'data:files/big', 'берётся самое крупное фото');
  assert.equal(up[2].avatar.type, 'image/jpeg');
  assert.match(s.last().text, /^Готово: аватар обновлён/);

  const log = JSON.parse(getMeta(s.db, 'admin_grants'));
  assert.deepEqual(log.map((e) => [e.by, e.toNick, e.text]), [
    [OWNER, 'бот', 'Аватар бота обновлён'],
    [OTHER, 'бот', 'Коротко бота: очищено'],
    [OTHER, 'бот', 'Описание бота: «Собирай тянок, качай Красоту и побеждай на подиуме!»'],
  ]);

  await s.click(OWNER, `adm:del:${OTHER}`);
  await s.click(OTHER, 'adm:bd');
  await s.text(OTHER, 'не админ');
  assert.equal(s.calls.filter(([m]) => m === 'setMyDescription').length, 1, 'снятый админ ничего не меняет');
});

test('профиль бота: без отправки файлов (upload) аватар не предлагается менять', async () => {
  const s = setup({ upload: null });
  await s.click(OWNER, 'adm:bp');
  assert.match(s.last().text, /^Аватар отсюда не поменять/);
});
