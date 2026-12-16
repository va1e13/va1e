import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';

test('картинка «Поделиться картой»: принимает только JPEG и кладёт один файл на игрока', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-share-'));
  const api = makeApi({ db: openDb(':memory:'), env: { DEV: '1', SHARE_DIR: dir } });
  const call = async (body) => {
    try { return await api.handle('share/card', { headers: { 'x-dev-user': '9' } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  await api.handle('me', { headers: { 'x-dev-user': '9' } }, {});
  assert.equal((await call({ jpg: 'data:image/png;base64,AAAA' })).ok, false);
  assert.equal((await call({ jpg: `data:image/jpeg;base64,${Buffer.alloc(200, 1).toString('base64')}` })).ok, false, 'без сигнатуры JPEG не принимаем');
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
  const r = await call({ jpg: `data:image/jpeg;base64,${jpeg.toString('base64')}` });
  assert.ok(r.ok, r.error);
  assert.match(r.data.url, /^\/share\/9\.jpg\?v=\d+$/);
  assert.deepEqual(fs.readFileSync(path.join(dir, '9.jpg')), jpeg);
  fs.rmSync(dir, { recursive: true, force: true });
});
