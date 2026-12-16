// Оформление сезонов (26.11.2026, хозяин игры: «давай для 2 сезона сделаем новый фон и рамку» → рамка профиля, щит в шапке
// пропуска, эмблема, фон шапки): у каждого сезона свои фон шапки окна пропуска, щит и рамка профиля за 20-й уровень премиума
// (SEASON_LOOKS в public/cosmetics.js). Сезон без своей строки — как последний до него; картинки на месте; во 2-м сезоне за
// 20-й уровень премиума дают «Первый снег», и её можно надеть.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { passReward, passPerTier } from '../server/config.js';
import { seasonId } from '../server/game/season.js';
import { SEASON_LOOKS, seasonLook } from '../public/cosmetics.js';

test('оформление сезона: своя строка у 1-го и 2-го, дальше — последняя до него; картинки на месте', () => {
  assert.equal(seasonLook(1).frame, 'season');
  assert.equal(seasonLook(2).frame, 'look-season-2');
  const last = SEASON_LOOKS[SEASON_LOOKS.length - 1];
  assert.equal(seasonLook(last.id + 5), last, 'сезон без своей строки — как последний');
  assert.equal(seasonLook(0), SEASON_LOOKS[0]);
  const ids = SEASON_LOOKS.map((s) => s.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b), 'строки — по возрастанию id');
  assert.equal(new Set(SEASON_LOOKS.map((s) => s.frame)).size, SEASON_LOOKS.length, 'рамка у каждого сезона своя');
  for (const s of SEASON_LOOKS) {
    assert.ok(s.frameName, `сезон ${s.id}: нет названия рамки`);
    for (const k of ['hero', 'shield', 'emblem']) {
      assert.ok(fs.existsSync(new URL(`../public${s[k].replace(/\?.*$/, '')}`, import.meta.url)), `сезон ${s.id}: нет картинки ${s[k]}`);
    }
  }
});

test('пропуск: рамка 20-го уровня премиума — своя у каждого сезона, остальное в награде прежнее', () => {
  assert.equal(passReward(20, true).frame, 'season', 'без id — 1-й сезон');
  assert.equal(passReward(20, true, 1).frame, 'season');
  assert.equal(passReward(20, true, 2).frame, 'look-season-2');
  assert.equal(passReward(20, false, 2).frame, undefined, 'в бесплатной линии рамки нет');
  for (let t = 1; t < 20; t++) assert.equal(passReward(t, true, 2).frame, undefined, `уровень ${t}`);
  assert.deepEqual({ ...passReward(20, true, 2), frame: 0 }, { ...passReward(20, true, 1), frame: 0 });
});

test('2-й сезон: за 20-й уровень премиума — своя рамка, её можно надеть', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  await call(77, 'me');
  // сезон — не раньше 2-го: с 30.11.2026 он и так 2-й, а сезон «впереди» сервер не сбрасывает (ensureSeason)
  const sid = Math.max(2, seasonId());
  edit(77, (u) => { u.season = { ...u.season, id: sid, points: 20 * passPerTier(sid), premium: true, free: [], prem: [] }; });
  const want = seasonLook(sid).frame;
  assert.notEqual(want, 'season', 'со 2-го сезона рамка не «Сезонная»');
  const s = (await call(77, 'season')).data;
  assert.equal(s.id, sid);
  assert.equal(s.track[19].prem.frame, want, 'дорожка показывает рамку своего сезона');
  const r = await call(77, 'season/claim', { tier: 20, premium: true });
  assert.ok(r.ok, r.error);
  let me = (await call(77, 'me')).me;
  assert.ok(me.profile.frames.includes(want), 'рамка выдана');
  assert.ok(!me.profile.frames.includes('season'), 'рамки 1-го сезона нет');
  const put = await call(77, 'profile', { frame: want });
  assert.ok(put.ok, put.error);
  me = (await call(77, 'me')).me;
  assert.equal(me.profile.frame, want, 'рамка надета');
});
