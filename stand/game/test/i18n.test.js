// Английская версия (09.11.2026): словари полные и сходятся с русским (вставки, теги), в коде интерфейса нет русского
// текста мимо $t, сервер переводит ответы английским игрокам (x-lang: en), не трогая исходные объекты и админку,
// запоминает язык игрока для бота, а бот пишет ему по-английски.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { trText, trResponse, botLang } from '../server/i18n.js';
import { welcomeHtml, WELCOME_HTML, welcomeImage, BOT_PROFILE_EN } from '../server/welcome.js';
import { commandText, CMD_IMAGES_EN } from '../server/game/payments.js';
import { TEXTS } from '../server/notify.js';
import { INVITE_IMAGE_EN } from '../server/game/referral.js';
import { check } from '../tools/i18n-check.mjs';
import { wrapSource } from '../tools/i18n-wrap.mjs';

const CYR = /[А-Яа-яЁё]/;
const P = 9211;

function setup(env = {}) {
  const db = openDb(':memory:');
  const calls = [];
  const bot = async (method, body) => { calls.push([method, body]); return { id: 'prep-1' }; };
  const api = makeApi({ db, env: { DEV: '1', ...env }, bot });
  const call = async (uid, name, body = {}, lang) => {
    const headers = { 'x-dev-user': String(uid), ...(lang ? { 'x-lang': lang } : {}) };
    try {
      return await api.handle(name, { headers }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { db, api, call, calls };
}

test('словари: у каждого текста клиента и сервера есть перевод, вставки и теги — как в русском', async () => {
  const r = await check();
  assert.deepEqual(r.missing.map(([k, w]) => `${w}: ${k}`), [], 'тексты клиента без перевода — добавь в public/i18n-en.js (node tools/i18n-check.mjs --missing)');
  assert.deepEqual(r.plMissing.map(([k]) => k), [], 'формы слова без английских — PLURALS в public/i18n-en.js');
  assert.deepEqual(r.bad, [], 'перевод не сходится с русским: вставки {0} или теги');
  assert.deepEqual(r.srvMissing.map(([k, w]) => `${w}: ${k}`), [], 'строки сервера без перевода — server/i18n-en.js или, если игрок их не видит, tools/i18n-server-skip.txt');
});

test('в коде интерфейса нет русского текста мимо $t (иначе: node tools/i18n-wrap.mjs <файл>)', () => {
  for (const f of ['app', 'phase2', 'tutorial', 'fx', 'scenes', 'scenes-genshin', 'battle-fx', 'battle-abilities', 'battle-own', 'battle-bosses', 'star-gift', 'pay', 'deal-build']) {
    const keys = new Set();
    wrapSource(fs.readFileSync(new URL(`../public/${f}.js`, import.meta.url), 'utf8'), keys);
    assert.deepEqual([...keys], [], `public/${f}.js`);
  }
});

test('перевод строки: как есть, по шаблону с переводом частей, частный шаблон раньше общего, чужое — без изменений', () => {
  assert.equal(trText('Не хватает искр'), 'Not enough sparks');
  assert.equal(trText('Знаток «Ван-Пис»'), '“One Piece” Expert');
  assert.equal(trText('Нужно 5 осколков этой тянки'), 'You need 5 shards of this waifu');
  assert.equal(trText('Другу нужен 10-й уровень аккаунта'), 'Your friend needs account level 10');
  assert.equal(trText('Тебе нужен 10-й уровень аккаунта'), 'You need account level 10');
  assert.equal(trText('Вася_2000'), 'Вася_2000');
  assert.equal(trText('Скуф_Вселенной'), 'Universe_Boomer');
  assert.equal(trText(42), 42);
});

test('ответ английскому игроку: ростер и профиль переведены, исходные объекты и админка — по-русски', async () => {
  const { api, call } = setup();
  const roster = { ok: true, data: api.roster() };
  const en = trResponse('roster', roster, 'en');
  const nami = (x) => x.data.cards.find((c) => c.id === 'onepiece-3');
  assert.equal(nami(en).name, 'Nami');
  assert.equal(en.data.verses.find((v) => v.id === 'onepiece').name, 'One Piece');
  // весь ростер — карты, версы, стили, роли, навыки, острова, титулы, магазин, боссы — без русского
  const left = [...new Set(JSON.stringify(en.data).match(/"[^"]*[А-Яа-яЁё][^"]*"/g) || [])];
  assert.deepEqual(left, [], 'в английском ростере остался русский текст');
  assert.equal(nami(roster).name, 'Нами', 'исходный ростер не тронут');
  assert.equal(trResponse('roster', roster, 'ru'), roster, 'русским — тот же объект');
  const me = await call(P, 'me', {}, 'en');
  const meEn = trResponse('me', me, 'en');
  assert.ok(!CYR.test(meEn.me.title || ''), `титул: ${meEn.me.title}`);
  const adm = { ok: true, data: { text: 'Выдано: 100 искр' } };
  assert.equal(trResponse('admin/grant', adm, 'en'), adm, 'админка — по-русски');
});

test('язык игрока запоминается из x-lang; запросы без него (фоновые) его не сбрасывают', async () => {
  const { db, call } = setup();
  await call(P, 'me', {}, 'en');
  assert.equal(loadUser(db, P).lang, 'en');
  await call(P, 'me');
  assert.equal(loadUser(db, P).lang, 'en');
  await call(P, 'me', {}, 'ru');
  assert.equal(loadUser(db, P).lang, 'ru');
  assert.equal(botLang({ lang: 'en' }, 'ru'), 'en');
  assert.equal(botLang({}, 'de'), 'ru', 'пока AUTO_EN выключен — по-русски всем, кто не выбрал английский');
});

test('бот английскому игроку: приглашение, приветствие, напоминания и команды — без русского', async () => {
  const { call, calls } = setup({ BOT_USERNAME: 'uwu_cards_bot', APP_SHORT_NAME: 'play', TUNNEL_HOST: 'uwu.example' });
  await call(P, 'me', {}, 'en');
  const r = await call(P, 'share/prepare', { kind: 'invite' }, 'en');
  assert.equal(r.ok, true);
  const res = calls.at(-1)[1].result;
  assert.ok(!CYR.test(res.caption), res.caption);
  assert.ok(!CYR.test(res.reply_markup.inline_keyboard[0][0].text));
  assert.match(res.photo_url, /\/visuals\/bot\/ref-invite-en\.jpg\?v=\d+$/, 'картинка приглашения — английская');
  const w = welcomeHtml('en');
  assert.ok(!CYR.test(w), w);
  for (const t of ['b', 'i', 'blockquote']) assert.equal((w.match(new RegExp(`<${t}>`, 'g')) || []).length, (w.match(new RegExp(`</${t}>`, 'g')) || []).length, t);
  assert.ok(w.length <= 1024);
  assert.equal(welcomeHtml('ru'), WELCOME_HTML);
  for (const k of ['friend', 'trade', 'duel']) assert.ok(!CYR.test(trText(TEXTS[k]('Nick'))), k);
  for (const k of ['box', 'idle']) assert.ok(!CYR.test(trText(TEXTS[k])), k);
  const db = openDb(':memory:');
  for (const cmd of ['terms', 'support', 'paysupport']) {
    const t = commandText(db, {}, cmd, 123, 'en');
    assert.ok(!CYR.test(t), `${cmd}: ${t}`);
  }
});

test('картинки и профиль бота по-английски: файлы есть, у адресов ?v=, тексты — в пределах Telegram', () => {
  const file = (u) => new URL(`../public${u.split('?')[0]}`, import.meta.url);
  for (const u of [welcomeImage('en'), ...Object.values(CMD_IMAGES_EN), INVITE_IMAGE_EN]) {
    assert.match(u, /-en\.jpg\?v=\d+$/, u);
    assert.ok(fs.existsSync(file(u)), `нет файла ${u} — собери: python promo/telegram/make.py en`);
  }
  assert.ok(BOT_PROFILE_EN.name.length <= 64);
  assert.ok(BOT_PROFILE_EN.short_description.length <= 120);
  assert.ok(BOT_PROFILE_EN.description.length <= 512);
  assert.ok(!CYR.test(JSON.stringify(BOT_PROFILE_EN)));
});
