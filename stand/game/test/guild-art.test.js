// Своя шапка гильдии (19.11.2026, разбор вкладки «Состав», п. 1): картинка или гифка — ставят и убирают глава и заместители;
// тип — по первым байтам, размер — по заголовку; файл рядом с базой; в странице своей гильдии — адрес с версией, в карточке
// для чужих — нет; админка убирает.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD } from '../server/config.js';
GUILD.chat.events = false;
import { sniff, dims, servedArt, ART } from '../server/game/guild-art.js';

// заголовки картинок нужного размера (тело дальше не читается — проверяется только заголовок)
function png(w, h) { const b = Buffer.alloc(64); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }
function gif(w, h) { const b = Buffer.alloc(64); b.write('GIF89a', 0, 'latin1'); b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8); return b; }
function jpg(w, h) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(14), Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03]), Buffer.alloc(16)]);
}
function webpX(w, h) { const b = Buffer.alloc(64); b.write('RIFF', 0, 'latin1'); b.write('WEBP', 8, 'latin1'); b.write('VP8X', 12, 'latin1'); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; }
const b64 = (b) => b.toString('base64');

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-gart-'));
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' }, artDir: dir });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, dir, call, edit };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;

test('шапка гильдии: тип по байтам, размер по заголовку', () => {
  assert.equal(sniff(png(400, 200)), 'png');
  assert.equal(sniff(gif(400, 200)), 'gif');
  assert.equal(sniff(jpg(400, 200)), 'jpg');
  assert.equal(sniff(webpX(400, 200)), 'webp');
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.deepEqual(dims(png(640, 260), 'png'), { w: 640, h: 260 });
  assert.deepEqual(dims(gif(500, 200), 'gif'), { w: 500, h: 200 });
  assert.deepEqual(dims(jpg(1280, 720), 'jpg'), { w: 1280, h: 720 });
  assert.deepEqual(dims(webpX(800, 300), 'webp'), { w: 800, h: 300 });
});

test('шапка гильдии: ставят глава и заместитель, участник — нет; видна и в карточке гильдии чужому; админка убирает', async () => {
  const { db, dir, call, edit } = setup();
  for (const id of [1, 2, 3, 4]) { await call(id, 'me'); edit(id, (u) => { u.level = GUILD.createLevel; u.iskry = 50000; }); }
  await call(9001, 'me'); // владелец (OWNER_ID) — админ
  const r = await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink' });
  assert.ok(r.ok, r.error);
  const gid = r.data.created;
  assert.ok((await call(2, 'guild/join', { id: gid })).ok);
  assert.ok((await call(3, 'guild/join', { id: gid })).ok);
  assert.ok((await call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  // участник — нельзя; не картинка — нельзя; мелкая — нельзя; больше предела — нельзя
  assert.match((await call(3, 'guild/art', { data: b64(png(400, 200)) })).error, /глава и заместители/);
  assert.match((await call(1, 'guild/art', { data: b64(Buffer.from('<svg/>')) })).error, /JPG, PNG, WebP или гифка/);
  assert.match((await call(1, 'guild/art', { data: b64(png(120, 60)) })).error, /от 200×80/);
  assert.match((await call(1, 'guild/art', { data: b64(Buffer.concat([png(400, 200), Buffer.alloc(ART.maxBytes)])) })).error, /больше 4 МБ/);
  // глава ставит картинку (data:URL тоже принимается)
  let v = await call(1, 'guild/art', { data: `data:image/png;base64,${b64(png(800, 320))}` });
  assert.ok(v.ok, v.error);
  assert.equal(v.data.art.url, `/guild-art/${gid}.png?v=1`);
  assert.equal(v.data.view.guild.art.url, `/guild-art/${gid}.png?v=1`);
  assert.ok(fs.existsSync(path.join(dir, `${gid}.png`)));
  assert.equal(servedArt(db, gid, 'png').type, 'image/png');
  assert.equal(servedArt(db, gid, 'gif'), null); // чужой тип — не отдаётся
  // только что меняли — пауза; заместитель через минуту ставит гифку: прежний файл удалён
  assert.match((await call(2, 'guild/art', { data: b64(gif(480, 200)) })).error, /только что меняли/);
  shift += 60e3;
  v = await call(2, 'guild/art', { data: b64(gif(480, 200)) });
  assert.ok(v.ok, v.error);
  assert.deepEqual([v.data.art.gif, v.data.art.url], [true, `/guild-art/${gid}.gif?v=2`]);
  assert.ok(!fs.existsSync(path.join(dir, `${gid}.png`)) && fs.existsSync(path.join(dir, `${gid}.gif`)));
  // в журнале — кто поставил; с 19.11.2026 шапку видно и в карточке гильдии чужому игроку (хозяин игры про карточку: «оставим
  // шапку… которая загружается и стоит как гиф»; до этого — только своим)
  assert.equal((await call(3, 'guild')).data.view.guild.log[0].t, 'art');
  await call(4, 'me');
  assert.equal((await call(4, 'guild/view', { id: gid })).data.card.art.url, `/guild-art/${gid}.gif?v=2`);
  // админка: «Шапка гильдии игрока: убрать» — файл удалён, у гильдии снова нарисованная
  const a = await call(9001, 'admin/grant', { to: 3, kind: 'guildart' });
  assert.ok(a.ok, a.error);
  assert.equal((await call(1, 'guild')).data.view.guild.art, null);
  assert.equal((await call(4, 'guild/view', { id: gid })).data.card.art, null, 'убранной шапки нет и в карточке');
  assert.ok(!fs.existsSync(path.join(dir, `${gid}.gif`)));
  assert.match((await call(9001, 'admin/grant', { to: 3, kind: 'guildart' })).error, /нет своей шапки/);
  // глава ставит и сам убирает
  shift += 60e3;
  const again = await call(1, 'guild/art', { data: b64(jpg(1280, 720)) });
  assert.ok(again.ok, again.error);
  assert.equal(again.data.art.url, `/guild-art/${gid}.jpg?v=3`); // номер сквозной: после «Убрать» не повторяется (кэш браузера)
  assert.ok((await call(1, 'guild/art', { remove: true })).ok);
  assert.equal((await call(1, 'guild')).data.view.guild.art, null);
  fs.rmSync(dir, { recursive: true, force: true });
});
