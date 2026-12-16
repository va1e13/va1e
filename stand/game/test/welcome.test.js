// Приветствие бота (server/welcome.js): HTML, который примет Telegram, и длина подписи к фото.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WELCOME_HTML, WELCOME_IMAGE, WELCOME_VIDEO, WELCOME_VIDEO_EN, gameUrl, welcomeButton } from '../server/welcome.js';
import { existsSync } from 'node:fs';

test('приветствие: теги закрыты, лишних «<» и «&» нет, подпись до 1024, у картинки есть ?v=', () => {
  for (const t of ['b', 'i', 'blockquote']) {
    assert.equal((WELCOME_HTML.match(new RegExp(`<${t}>`, 'g')) || []).length, (WELCOME_HTML.match(new RegExp(`</${t}>`, 'g')) || []).length, t);
  }
  const bare = WELCOME_HTML.replace(/<\/?(b|i|blockquote)>/g, '');
  assert.ok(!/[<>&]/.test(bare), 'в тексте нет неэкранированных < > &');
  assert.ok(WELCOME_HTML.length <= 1024, `длина ${WELCOME_HTML.length}`);
  assert.ok(!/\d{2,} (тян|аниме)/.test(WELCOME_HTML), 'без чисел, которые устареют с новыми версами');
  assert.match(WELCOME_IMAGE, /\?v=\d+$/);
  // ролик приветствия: адрес с версией, файлы на месте (русский и английский)
  for (const v of [WELCOME_VIDEO, WELCOME_VIDEO_EN]) {
    assert.match(v, /\.mp4\?v=\d+$/);
    assert.ok(existsSync(new URL('../public' + v.split('?')[0], import.meta.url)), v);
  }
});

test('адрес игры для кнопки «Играть»: файл → APP_URL → TUNNEL_HOST', () => {
  assert.equal(gameUrl({ APP_URL: 'https://a.example', TUNNEL_HOST: 'b.example' }, ' https://saved.example \n'), 'https://saved.example');
  assert.equal(gameUrl({ APP_URL: 'https://a.example', TUNNEL_HOST: 'b.example' }, ''), 'https://a.example');
  assert.equal(gameUrl({ TUNNEL_HOST: 'uwu.vaflemail.com' }), 'https://uwu.vaflemail.com', 'свой сервер: только TUNNEL_HOST');
  assert.equal(gameUrl({}), null);
});

// 28.11.2026: /start в группе с ботом — все три приветствия получили BUTTON_TYPE_INVALID (кнопку мини-приложения Telegram
// принимает только в личке), владельцу ушло «Ошибка сервера · вебхук бота».
test('кнопка «Играть» под приветствием: в личке — мини-приложение, в группе — ссылка', () => {
  const url = 'https://uwu.example', env = { BOT_USERNAME: 'uwu_cards_bot' };
  assert.deepEqual(welcomeButton('private', url, env), { text: 'Играть', web_app: { url } });
  assert.deepEqual(welcomeButton(undefined, url, env), { text: 'Играть', web_app: { url } }, 'тип чата не пришёл — как в личке');
  for (const type of ['group', 'supergroup']) {
    const b = welcomeButton(type, url, env);
    assert.equal(b.web_app, undefined, `${type}: без web_app`);
    assert.deepEqual(b, { text: 'Играть', url: 'https://t.me/uwu_cards_bot' }, `${type}: в личку с ботом`);
  }
  assert.equal(welcomeButton('group', url, { ...env, APP_SHORT_NAME: 'play' }).url, 'https://t.me/uwu_cards_bot/play', 'есть мини-приложение — сразу в игру');
  assert.equal(welcomeButton('group', url, {}), null, 'без имени бота ссылку не собрать');
  assert.equal(welcomeButton('private', null, env), null, 'без адреса игры кнопки нет');
  assert.equal(welcomeButton('supergroup', url, env, 'en').text, 'Play');
});
