// Сезон — месяц по Москве (29.11.2026). Хозяин игры: «сделай в основном боте сброс сезона и сброс арены 1 числа а не через
// полтора часа». До этого сезон длился 28 дней со 2 ноября, и 1-й кончался 30.11 в 00:00 МСК. Теперь 1-й сезон — до конца
// ноября, каждый следующий — с 1-го числа, 00:00 МСК; кубки и пропуск сбрасываются тогда же.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { seasonId, seasonStartsAt, seasonEndsAt } from '../server/game/season.js';

const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;
after(() => { Date.now = realNow; });
const msk = (s) => Date.parse(`${s}+03:00`);

test('границы сезонов: 1-е число месяца, 00:00 по Москве', () => {
  const cases = [
    ['2026-11-02T00:00:00.000', 1, '2026-12-01T00:00:00.000'],
    ['2026-11-29T22:30:00.000', 1, '2026-12-01T00:00:00.000'],
    ['2026-11-30T00:00:00.000', 1, '2026-12-01T00:00:00.000'], // здесь сезон кончался, пока длился 28 дней
    ['2026-11-30T23:59:59.999', 1, '2026-12-01T00:00:00.000'],
    ['2026-12-01T00:00:00.000', 2, '2027-01-01T00:00:00.000'],
    ['2026-12-28T00:00:00.000', 2, '2027-01-01T00:00:00.000'],
    ['2026-12-31T23:59:59.999', 2, '2027-01-01T00:00:00.000'],
    ['2027-01-01T00:00:00.000', 3, '2027-02-01T00:00:00.000'],
    ['2027-02-28T23:59:59.999', 4, '2027-03-01T00:00:00.000'],
    ['2027-11-30T12:00:00.000', 13, '2027-12-01T00:00:00.000'],
    ['2028-02-29T12:00:00.000', 16, '2028-03-01T00:00:00.000'],
  ];
  for (const [at, id, end] of cases) {
    assert.equal(seasonId(msk(at)), id, `${at}: номер сезона`);
    assert.equal(seasonEndsAt(msk(at)), msk(end), `${at}: конец сезона`);
  }
  for (let id = 1; id <= 40; id++) {
    assert.equal(seasonId(seasonStartsAt(id)), id, `сезон ${id}: первый миг`);
    assert.equal(seasonId(seasonStartsAt(id + 1) - 1), id, `сезон ${id}: последний миг`);
    assert.equal(seasonEndsAt(seasonStartsAt(id)), seasonStartsAt(id + 1), `сезон ${id}: конец — начало следующего`);
  }
});

test('30 ноября кубки и пропуск на месте, сброс — 1 декабря в 00:00 МСК; следующий — 1 января', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const me = async (uid) => (await api.handle('me', { headers: { 'x-dev-user': String(uid) } }, {})).me;
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  clock = msk('2026-11-29T22:30:00.000');
  await me(71);
  edit(71, (u) => { u.trophies = 3000; u.stats.best = 3000; u.season.points = 640; u.season.premium = true; });
  for (const at of ['2026-11-29T23:59:59.000', '2026-11-30T00:00:01.000', '2026-11-30T12:00:00.000', '2026-11-30T23:59:59.000']) {
    clock = msk(at);
    const m = await me(71);
    assert.equal(m.trophies, 3000, `${at}: кубки те же`);
    assert.equal(m.season.id, 1);
    assert.equal(m.season.points, 640, `${at}: очки пропуска те же`);
    assert.equal(m.season.premium, true);
    assert.equal(m.season.endsAt, msk('2026-12-01T00:00:00.000'));
    assert.equal(m.seasonReport, null, `${at}: итогов ещё нет`);
  }
  clock = msk('2026-12-01T00:00:01.000');
  const m = await me(71);
  assert.equal(m.seasonReport.season, 1);
  assert.equal(m.seasonReport.trophiesBefore, 3000);
  assert.ok(m.trophies < 3000, 'кубки сброшены по правилу сезона');
  assert.equal(m.season.id, 2);
  assert.equal(m.season.points, 0);
  assert.equal(m.season.premium, false);
  assert.equal(m.season.endsAt, msk('2027-01-01T00:00:00.000'));
  const left = m.trophies;
  clock = msk('2026-12-31T23:59:59.000');
  assert.equal((await me(71)).trophies, left, 'до конца декабря сброса нет');
  clock = msk('2027-01-01T00:00:01.000');
  assert.equal((await me(71)).season.id, 3);
});
