// Приглашение друга с картинкой (api.js share/prepare { kind: 'invite' }, referral.js inviteMessage): фото с адреса
// игры, подарок другу в подписи (из REFERRAL.invitee), кнопка с реферальной ссылкой; без адреса или без ссылки — отказ,
// и клиент шлёт ссылку текстом, как раньше. «Поделиться картой» — по-прежнему только своя картинка.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { REFERRAL } from '../server/config.js';
import { INVITE_IMAGE } from '../server/game/referral.js';

const P = 9201;

function setup(env, withBot = true) {
  const db = openDb(':memory:');
  const calls = [];
  const bot = withBot ? async (method, body) => { calls.push([method, body]); return { id: 'prep-1' }; } : null;
  const api = makeApi({ db, env: { DEV: '1', ...env }, bot });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { call, calls };
}

test('приглашение: фото с адреса игры, подарок другу в подписи, кнопка с реферальной ссылкой', async () => {
  const { call, calls } = setup({ BOT_USERNAME: 'uwu_cards_bot', APP_SHORT_NAME: 'play', TUNNEL_HOST: 'uwu.example' });
  const me = (await call(P, 'me')).me;
  assert.equal(me.refLink, `https://t.me/uwu_cards_bot/play?startapp=ref_${P}`);
  const r = await call(P, 'share/prepare', { kind: 'invite', origin: 'https://other.example' });
  assert.equal(r.ok, true);
  assert.equal(r.data.id, 'prep-1');
  const [method, body] = calls.at(-1);
  assert.equal(method, 'savePreparedInlineMessage');
  assert.equal(body.user_id, P);
  const res = body.result;
  assert.equal(res.type, 'photo');
  assert.equal(res.photo_url, `https://uwu.example${INVITE_IMAGE}`, 'адрес игры из .env важнее того, что прислал клиент');
  assert.match(INVITE_IMAGE, /\?v=\d+$/);
  assert.equal(res.parse_mode, 'HTML');
  assert.ok(res.caption.startsWith('<b>Залетай в UWU!</b>\n'), res.caption.slice(0, 40));
  assert.ok(res.caption.includes(`По моей ссылке — ${REFERRAL.invitee.ticketsVerse} круток баннера`), res.caption);
  assert.ok(res.caption.length <= 1024, 'подпись к фото — до 1024');
  assert.deepEqual(res.reply_markup.inline_keyboard, [[{ text: 'Забрать подарок', url: me.refLink }]]);
  assert.ok(body.allow_user_chats && body.allow_group_chats);
});

test('приглашение: без адреса игры в .env — адрес, откуда открыта игра (только https); без ссылки или бота — отказ', async () => {
  const { call, calls } = setup({ BOT_USERNAME: 'uwu_cards_bot' });
  await call(P, 'me');
  assert.equal((await call(P, 'share/prepare', { kind: 'invite', origin: 'https://game.example' })).ok, true);
  assert.equal(calls.at(-1)[1].result.photo_url, `https://game.example${INVITE_IMAGE}`);
  assert.equal(calls.at(-1)[1].result.reply_markup.inline_keyboard[0][0].url, `https://t.me/uwu_cards_bot?start=ref_${P}`);
  for (const origin of ['http://game.example', 'https://game.example/evil', '', 'javascript:alert(1)']) {
    assert.equal((await call(P, 'share/prepare', { kind: 'invite', origin })).ok, false, origin);
  }

  // нет BOT_USERNAME — ссылка не https: картинку не готовим, клиент отправит ссылку текстом
  const noUser = setup({ TUNNEL_HOST: 'uwu.example' });
  await noUser.call(P, 'me');
  assert.equal((await noUser.call(P, 'share/prepare', { kind: 'invite' })).error, 'Приглашение с картинкой работает только в Telegram');
  assert.equal(noUser.calls.length, 0);

  // нет ни токена, ни бота
  const noBot = setup({ BOT_USERNAME: 'uwu_cards_bot', TUNNEL_HOST: 'uwu.example' }, false);
  await noBot.call(P, 'me');
  assert.equal((await noBot.call(P, 'share/prepare', { kind: 'invite' })).error, 'Отправка в чат работает только в Telegram');
});

test('поделиться картой: по-прежнему только своя картинка /share/<id>.jpg?v= и подпись игрока', async () => {
  const { call, calls } = setup({ BOT_USERNAME: 'uwu_cards_bot' });
  await call(P, 'me');
  assert.equal((await call(P, 'share/prepare', { url: 'https://game.example/share/1.jpg?v=1' })).error, 'Не та картинка');
  assert.equal((await call(P, 'share/prepare', { url: `http://game.example/share/${P}.jpg?v=1` })).error, 'Не та картинка');
  assert.equal((await call(P, 'share/prepare', { url: `https://game.example/share/${P}.jpg?v=5`, caption: 'Мне выпала Нами' })).ok, true);
  const res = calls.at(-1)[1].result;
  assert.deepEqual({ type: res.type, photo_url: res.photo_url, caption: res.caption },
    { type: 'photo', photo_url: `https://game.example/share/${P}.jpg?v=5`, caption: 'Мне выпала Нами' });
  assert.equal(res.reply_markup, undefined);
});
