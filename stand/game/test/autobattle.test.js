// Автоход и автобой: без стартового набора ИИ ходит за игрока только один ход и без навыков (plain), автобой
// (ИИ с навыками) — у купивших стартовый набор, навсегда. Стартовый набор продаётся один раз в любое время.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { aiTurn } from '../server/game/ai.js';
import { createBattle } from '../server/game/battle.js';
import { teamUnits } from '../server/game/user.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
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

// доиграть бой ходами act; вернуть все события и итог
async function playOut(call, uid, b, action) {
  const events = [];
  for (let k = 0; k < 40 && !b.result; k++) {
    const r = await call(uid, 'battle/act', { battleId: b.id, action });
    assert.ok(r.ok, r.error);
    events.push(...r.data.events);
    b = r.data;
  }
  return { b, events };
}

test('без стартового набора: автобой закрыт, автоход ходит без навыков', async () => {
  const { call } = setup();
  const me = (await call(101, 'me')).me;
  assert.equal(me.autoBattle, false);
  const b = (await call(101, 'battle/start')).data;
  const { b: end, events } = await playOut(call, 101, b, { type: 'auto', plain: true });
  assert.ok(end.result, 'бой доигрывается автоходом');
  assert.ok(events.some((e) => e.t === 'attack' && e.s === 'A'), 'за игрока позировали');
  assert.ok(!events.some((e) => e.t === 'skill' && e.s === 'A'), 'автоход не применяет навыки');
});

test('без стартового набора auto (старый клиент, таймер) не отказ, а ход без навыков', async () => {
  const { call } = setup();
  await call(107, 'me');
  const b = (await call(107, 'battle/start')).data;
  const { b: end, events } = await playOut(call, 107, b, { type: 'auto' });
  assert.ok(end.result, 'бой доигрывается');
  assert.ok(!events.some((e) => e.t === 'skill' && e.s === 'A'), 'навыки за игрока — только с автобоем');
});

test('стартовый набор открывает автобой навсегда; ИИ с навыками', async () => {
  const { call } = setup();
  await call(102, 'me');
  const bought = await call(102, 'stars/dev-buy', { pack: 'starter' });
  assert.ok(bought.ok, bought.error);
  assert.equal(bought.me.autoBattle, true);
  assert.ok(bought.me.claims.some((c) => c.rarity === 'legendary' && c.full), 'Legendary на выбор целиком (09.11.2026; было Epic)');
  assert.equal((await call(102, 'me')).me.autoBattle, true);
  const shop = (await call(102, 'shop')).data;
  assert.ok(!shop.packs.some((p) => p.starter), 'стартовый набор — один раз');
  const b = (await call(102, 'battle/start')).data;
  const { b: end } = await playOut(call, 102, b, { type: 'auto' });
  assert.ok(end.result, 'автобой доигрывает бой');
});

test('стартовый набор продаётся и после первой недели', async () => {
  const { db, call } = setup();
  await call(103, 'me');
  const u = loadUser(db, 103);
  u.createdAt = Date.now() - 30 * 86400e3;
  saveUser(db, u);
  const packs = (await call(103, 'shop')).data.packs;
  const starter = packs.find((p) => p.starter);
  assert.ok(starter, 'набор виден через 30 дней');
  assert.equal(starter.autoBattle, true);
});

test('купившие стартовый набор раньше получают автобой сами', async () => {
  const { db, call } = setup();
  await call(104, 'me');
  const u = loadUser(db, 104);
  u.purchases.starter = true; // покупка до появления автобоя
  saveUser(db, u);
  assert.equal((await call(104, 'me')).me.autoBattle, true);
});

test('dev/grant выдаёт автобой без набора (для симуляций)', async () => {
  const { call } = setup();
  await call(105, 'me');
  await call(105, 'dev/grant', { autoBattle: true });
  const me = (await call(105, 'me')).me;
  assert.equal(me.autoBattle, true);
  assert.ok((await call(105, 'shop')).data.packs.some((p) => p.starter), 'набор всё ещё можно купить');
});

test('ИИ без навыков: ни одного навыка за весь бой', async () => {
  const { db, call } = setup();
  await call(106, 'me');
  const u = loadUser(db, 106);
  const side = (name) => ({ name, team: teamUnits(u), captain: u.team.captain });
  // несколько боёв: стартовая команда у игрока случайная, и в одном коротком бою ИИ может обойтись одними ударами
  // (с 11.11.2026 у второй команды в первый ход 3 Вдохновения, а не 4 — навык в первом ходу стал реже)
  const skillsBy = { A: 0, B: 0 };
  for (let seed = 7; seed < 15; seed++) {
    const st = createBattle({ a: side('A'), b: side('B'), seed });
    for (let k = 0; k < 60 && st.status === 'active'; k++) {
      aiTurn(st, st.active, { skills: st.active === 'B' });
      for (const e of st.events.splice(0)) if (e.t === 'skill') skillsBy[e.s] += 1;
    }
  }
  assert.equal(skillsBy.A, 0, 'сторона без навыков');
  assert.ok(skillsBy.B > 0, 'обычный ИИ навыки применяет');
});
