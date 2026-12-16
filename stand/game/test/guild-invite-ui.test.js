// Приглашение в гильдию письмом — клиент (22.11.2026; сервер — test/guild-invite.test.js). Тест читает исходники клиента:
// - имя и описание гильдии в письме — только из invite.guild.raw, ник позвавшего — из raw.from письма: остальные строки
//   ответа английскому игроку переводит сервер (server/i18n.js, RAW_KEYS), и ник или имя, совпавшие со словом словаря,
//   пришли бы переведёнными;
// - клиент переживает старый сервер: окно «Пригласить» по-новому — только если сервер прислал roster.guild.invite, кнопка в
//   карточке — только если в ответе player есть invite, письмо по-новому — только если у письма есть invite;
// - кнопки письма зовут обработчики почты, которые есть в app.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
// код без комментариев (в них как раз и написано, почему by.nick не брать); строки с совпадением — для сообщения
const code = (src) => src.replace(/(^|\s)\/\/.*$/gm, '$1');
const hits = (src, re) => code(src).split('\n').filter((l) => re.test(l)).map((l) => l.trim().slice(0, 120));

test('приглашение письмом: имя гильдии и ник позвавшего — из raw (перевод ответа их не трогает)', () => {
  const app = read('app.js'), guild = read('guild.js'), p2 = read('phase2.js');
  for (const [f, src] of [['app.js', app], ['guild.js', guild], ['phase2.js', p2]]) {
    assert.deepEqual(hits(src, /\bby\??\.nick\b/), [], `${f}: ник позвавшего — из raw.from письма, не из invite.by.nick`);
    assert.deepEqual(hits(src, /invite\??\.guild\??\.(name|about)\b/), [], `${f}: имя и описание гильдии из приглашения — только из guild.raw`);
  }
  assert.match(guild, /g\.raw\?\.name/, 'карточка гильдии в письме берёт имя из raw');
  assert.match(app, /esc\(m\.raw\.from\)/, 'в письме ник позвавшего — raw.from');
});

test('приглашение письмом: клиент переживает старый сервер', () => {
  const app = read('app.js'), guild = read('guild.js'), p2 = read('phase2.js');
  assert.match(guild, /const INV = \(\) => G\(\)\?\.invite \|\| null/, 'окно «Пригласить» по-новому — только с roster.guild.invite');
  assert.match(guild, /const officerNow = \(\) => !!INV\(\)/, 'блок «Позвать по почте» — только когда сервер умеет приглашения');
  assert.match(p2, /const v = p\.invite, g = S\.me\?\.guild;\s*\n\s*if \(!v \|\| !g\) return '';/, 'кнопка в карточке — только с invite в ответе player');
  assert.match(app, /if \(m\.invite\) return mailInviteCard\(m\);/, 'письмо по-новому — только у письма с invite');
});

test('приглашение письмом: кнопки письма и карточки гильдии зовут существующие обработчики почты', () => {
  const app = read('app.js'), guild = read('guild.js');
  const used = new Set([...(app + guild).matchAll(/data-a="(mailInv\w+)"/g)].map((m) => m[1]));
  assert.ok(used.size >= 4, `кнопки письма найдены: ${[...used].join(', ')}`);
  for (const name of used) assert.match(app, new RegExp(`^  ${name}: `, 'm'), `обработчик ${name} есть в таблице H (app.js)`);
});
