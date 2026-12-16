// Уровень своей тянки у админов (06.12.2026, хозяин игры: «9б — только админам»; game/admin-panel.js adminSetLevel,
// запрос admin/level): только админам, звёзды — по уровню, Преображение с 51-го и обратно, ничего не тратится, журнал админки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { STAR_LEVEL_CAP, TRANSFORM, TITLE_REWARDS } from '../server/config.js';

const OWNER = 7101, ADMIN = 7102, P1 = 7103;

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { db, call };
}
const opened = (u) => Object.keys(u.cards).filter((id) => u.cards[id].u);

test('уровень тянки: не админу — отказ, карта не меняется', async () => {
  const { db, call } = setup();
  await call(P1, 'me');
  const id = opened(loadUser(db, P1))[0];
  const before = { ...loadUser(db, P1).cards[id] };
  const r = await call(P1, 'admin/level', { card: id, level: 40 });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'Только для админов');
  assert.deepEqual(loadUser(db, P1).cards[id], before);
});

test('уровень тянки: звёзды по уровню, Преображение с 51-го и обратно, ресурсы не тратятся, журнал', async () => {
  const { db, call } = setup();
  await call(OWNER, 'me');
  const u0 = loadUser(db, OWNER);
  const id = u0.team?.ids?.[0] || opened(u0)[0];
  const iskry = u0.iskry, essence = u0.essence || 0, shards = u0.cards[id].s;
  const set = async (level) => {
    const r = await call(OWNER, 'admin/level', { card: id, level });
    assert.ok(r.ok, `${level}: ${r.error}`);
    return r;
  };
  const step = async (lv, st) => {
    const r = await set(lv);
    const e = loadUser(db, OWNER).cards[id];
    assert.equal(e.lv, lv, `уровень ${lv}`);
    assert.equal(e.st, st, `звёзды на ${lv}-м`);
    assert.equal(r.me.cards[id].level, lv, 'карточка в ответе — с новым уровнем');
    assert.equal(r.me.cards[id].cap, STAR_LEVEL_CAP[st - 1], 'потолок уровня — по звёздам');
    assert.match(r.data.text, /уровень \d+ → \d+/);
  };
  // новая тянка — 1-й уровень и одна звезда: с него и начинать нельзя («Она уже такая»)
  for (const [lv, st] of [[10, 1], [11, 2], [25, 3], [50, 5], [51, 6], [60, 6], [61, 7]]) await step(lv, st);
  let u = loadUser(db, OWNER);
  assert.ok(u.profile.titles.includes(TRANSFORM.title), 'переход через 50-й — как Преображение: титул');
  assert.equal(u.iskry, iskry, 'искры не тратятся');
  assert.equal(u.essence || 0, essence, 'эссенция не тратится');
  assert.equal(u.cards[id].s, shards, 'осколки не тратятся');
  // 10 звёзд — титул «Абсолют» и его награда, как у всех (checkTitles после запроса), один раз
  await step(100, 10);
  u = loadUser(db, OWNER);
  assert.ok(u.profile.titles.includes('absolute'));
  assert.equal(u.essence || 0, essence + TITLE_REWARDS.absolute.essence);
  for (const [lv, st] of [[1, 1], [30, 3]]) await step(lv, st);
  assert.equal(loadUser(db, OWNER).essence || 0, essence + TITLE_REWARDS.absolute.essence, 'второй раз «Абсолют» не награждает');

  // с 51-го — второй арт, как после Преображения; ниже 51-го — снова прежний
  await set(55);
  assert.equal(loadUser(db, OWNER).cards[id].art, 2);
  assert.equal((await call(OWNER, 'me')).me.cards[id].red, 1, 'одна красно-чёрная звезда');

  // в журнале админки — каждая правка, с тем, кто её сделал
  const log = (await call(OWNER, 'admin/kinds')).data.log;
  assert.equal(log.length, 11);
  assert.equal(log[0].to, OWNER);
  assert.equal(log[0].by, OWNER);
  assert.match(log[0].text, /уровень 30 → 55, 3★ → Преображение 1★/);
});

test('уровень тянки: сила команды пересчитывается', async () => {
  const { db, call } = setup();
  await call(OWNER, 'me');
  const u0 = loadUser(db, OWNER);
  if (!u0.team?.ids?.length) return; // у нового игрока команды может не быть — тогда силу нечем проверить
  const id = u0.team.ids[0];
  await call(OWNER, 'admin/level', { card: id, level: 50 });
  assert.ok(loadUser(db, OWNER).power > u0.power, 'тянка команды на 50-м — сила выросла');
});

test('уровень тянки: админ из списка бота; негодный ввод и чужие карты — отказ', async () => {
  const { db, call } = setup();
  setMeta(db, 'admins', JSON.stringify([{ id: ADMIN }]));
  await call(ADMIN, 'me');
  const u = loadUser(db, ADMIN);
  const id = opened(u)[0];
  assert.ok((await call(ADMIN, 'admin/level', { card: id, level: 20 })).ok, 'админ из «👑 Админы»');
  const fails = [
    [{ card: id, level: 0 }, 'Уровень — целое число от 1 до 100'],
    [{ card: id, level: 101 }, 'Уровень — целое число от 1 до 100'],
    [{ card: id, level: 2.5 }, 'Уровень — целое число от 1 до 100'],
    [{ card: id, level: 'abc' }, 'Уровень — целое число от 1 до 100'],
    [{ card: id }, 'Уровень — целое число от 1 до 100'],
    [{ card: id, level: 20 }, 'Она уже такая'],
    [{ card: 'nope-999', level: 20 }, 'Нет такой карты'],
    [{ card: [id], level: 20 }, 'Нет такой карты'],
    [{ card: POOL_ALL.find((c) => !u.cards[c.id]?.u).id, level: 20 }, 'Эта карта ещё не открыта'],
  ];
  for (const [body, error] of fails) {
    const r = await call(ADMIN, 'admin/level', body);
    assert.equal(r.ok, false, JSON.stringify(body));
    assert.equal(r.error, error, JSON.stringify(body));
  }
  assert.equal(loadUser(db, ADMIN).cards[id].lv, 20, 'отказы карту не трогали');
});
