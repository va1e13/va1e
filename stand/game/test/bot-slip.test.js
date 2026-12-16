// Ошибки соперника на арене (01.12.2026, хозяин игры: «сделать так чтобы бот мог ошибаться а не играл без ошибочно и с каждой ареной
// просто делал меньше ошибок» → «делай»): доля действий, в которых соперник делает не лучшее, — BOT_SLIP по островам (config.js),
// сама ошибка — mistake в ai.js, в бой её пишет startBattle (arena.js, meta.slip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL, CARD } from '../server/cards.js';
import { BOT_SLIP, ISLANDS, THEMES, ABILITIES, botSlip } from '../server/config.js';
import { createBattle } from '../server/game/battle.js';
import { aiTurn, bestPlan } from '../server/game/ai.js';
import { loadBattle, storeBattle, ladderBot } from '../server/game/arena.js';
import { islandIndex } from '../server/game/user.js';

const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const battle = (k, P = 3000, cells = 2) => {
  const a = ladderBot(7, P, cells, [P * 0.97, P * 1.03]), b = ladderBot(7, P, cells, [P * 0.97, P * 1.03]);
  return createBattle({ a: { name: 'a', team: a.team, captain: a.captain }, b: { name: 'b', team: b.team, captain: b.captain }, seed: 1000 + k, theme: THEMES[k % THEMES.length], first: k % 2 ? 'A' : 'B', cells });
};

test('шкала: островов хватает, с каждым островом ошибок меньше, выше шкалы — последнее', () => {
  assert.ok(BOT_SLIP.length >= ISLANDS.length);
  BOT_SLIP.forEach((x, i) => { assert.ok(x > 0 && x <= 0.5, `остров ${i}: ${x}`); if (i) assert.ok(x < BOT_SLIP[i - 1], `остров ${i} — реже, чем ${i - 1}`); });
  assert.equal(botSlip(0), BOT_SLIP[0]);
  assert.equal(botSlip(6), 0.2, 'Небесный — как средний человек');
  assert.equal(botSlip(99), BOT_SLIP.at(-1));
  for (const bad of [-3, NaN, undefined, null]) assert.equal(botSlip(bad), BOT_SLIP[0]);
});

test('без ошибок — ровно прежний ИИ, случайность не тронута', () => {
  for (let k = 0; k < 12; k++) {
    const s1 = battle(k), s2 = structuredClone(s1);
    for (let g = 0; g < 30 && s1.status === 'active'; g++) {
      aiTurn(s1, s1.active);
      aiTurn(s2, s2.active, { slip: 0, rnd: () => { throw new Error('без ошибок случайность не нужна'); } });
      assert.deepEqual(s2, s1, `бой ${k}, ход ${g}`);
    }
  }
});

test('ошибки: бой всегда доходит до конца, чужих и лишних действий нет, Вдохновение не уходит в минус, «своё» всегда первое решение', () => {
  for (const slip of [0.2, 0.5, 1]) {
    let moves = 0, differ = 0;
    for (let k = 0; k < 20; k++) {
      const st = battle(k), rnd = seeded(77 + k);
      for (let g = 0; g < 120 && st.status === 'active'; g++) {
        const side = st.active, turn = st.turn;
        const best = bestPlan(st, side)[0];
        const before = st.events.length;
        aiTurn(st, side, { slip, rnd });
        assert.ok(st.status !== 'active' || st.turn > turn, 'ход закончен');
        for (const s of ['A', 'B']) assert.ok(st.energy[s] >= 0, 'Вдохновение не минус');
        for (const e of st.events.slice(before)) {
          if ((e.t === 'attack' || e.t === 'skill' || e.t === 'ability') && e.s !== side && !e.free) assert.ok(e.ff || e.t === 'abhit', `чужая сторона ходит: ${e.t}`);
        }
        const own = st.events.slice(before).find((e) => e.s === side && ['attack', 'skill', 'ability', 'swap'].includes(e.t));
        if (best && own) { moves++; if (!(own.t === best.type && own.a === best.u && (own.ti ?? null) === (best.target ?? null))) differ++; }
        st.events.length = 0;
      }
      assert.equal(st.status, 'done', `бой ${k} при ошибках ${slip} не кончился`);
    }
    assert.ok(moves > 50);
    if (slip === 1) assert.ok(differ > moves * 0.3, `при 100% ошибок первое действие часто не лучшее (${differ} из ${moves})`);
  }
});

test('ошибающийся соперник слабее безошибочного, чем больше ошибок — тем слабее', () => {
  const rate = (slip) => {
    let w = 0;
    for (let k = 0; k < 110; k++) {
      const st = battle(k, 2300, 1), rnd = seeded(500 + k);
      for (let g = 0; g < 150 && st.status === 'active'; g++) { aiTurn(st, st.active, st.active === 'B' ? { slip, rnd } : {}); st.events.length = 0; }
      if (st.winner === 'A') w++;
    }
    return w / 110;
  };
  const r0 = rate(0), r5 = rate(0.5);
  assert.ok(r0 > 0.3 && r0 < 0.7, `равные силы без ошибок: ${r0.toFixed(2)}`);
  assert.ok(r5 > r0 + 0.1, `с половиной ошибок побед заметно больше: ${r0.toFixed(2)} → ${r5.toFixed(2)}`);
});

// ---- где ошибается, а где нет
function game() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => { try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; } };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const ready = async (id, trophies) => {
    await call(id, 'me');
    edit(id, (u) => { const ids = POOL_ALL.filter((c) => c.rarity === 'legendary').slice(0, 5).map((c) => c.id); for (const c of ids) u.cards[c] = { s: 0, u: 1, st: 4, lv: 35 }; u.team = { ids, captain: ids[0] }; u.slots = null;
      u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; u.stats.battles = 40; u.trophies = trophies; u.stats.island = islandIndex(trophies); u.stats.best = trophies; });
  };
  return { db, call, edit, ready };
}

test('арена: доля ошибок — по острову игрока, записана в бой; у каждого острова своя', async () => {
  const { db, call, ready } = game();
  for (const [k, isl] of ISLANDS.entries()) {
    const id = 10 + k;
    await ready(id, isl.from + 5);
    const s = await call(id, 'battle/start');
    assert.ok(s.ok, s.error);
    assert.equal(loadBattle(db, id).meta.slip, BOT_SLIP[k], isl.name);
    assert.ok(!JSON.stringify(s.data).includes('"slip"'), 'игроку доля не уходит');
  }
});

test('без ошибок остаются: обучение, Испытания, дружеский бой — и бой, начатый до выкладки', async () => {
  const { db, call, ready } = game();
  await call(1, 'me');
  await ready(3, 1300);
  assert.ok((await call(1, 'battle/start')).ok);
  const b1 = loadBattle(db, 1);
  assert.equal(b1.meta.opp.tutorial, true, 'первый бой — обучение');
  assert.equal(b1.meta.slip, undefined);
  // Испытания, битвы гильдий, живые и дружеские бои (правило дня Испытаний зависит от даты — поэтому по коду)
  const fs = await import('node:fs');
  const code = (f) => fs.readFileSync(new URL(`../server/game/${f}`, import.meta.url), 'utf8');
  for (const f of ['trials.js', 'guild-war.js', 'duel.js', 'guild-duel.js']) assert.ok(!/slip/i.test(code(f)), `${f}: ИИ без ошибок`);
  const arena = code('arena.js');
  const friendly = arena.slice(arena.indexOf('export function startFriendly('), arena.indexOf('export function battleAction('));
  assert.ok(friendly.length > 500 && !/slip/i.test(friendly), 'дружеский бой — без ошибок');
  // бой, начатый до выкладки: доли в нём нет — ходит прежний ИИ
  const s = await call(3, 'battle/start');
  const b = loadBattle(db, 3);
  delete b.meta.slip;
  storeBattle(db, b, Date.now());
  const r = await call(3, 'battle/act', { battleId: s.data.id, action: { type: 'end' } });
  assert.ok(r.ok, r.error);
  assert.equal(loadBattle(db, 3)?.meta.slip, undefined);
});

test('арена целиком: с ошибками соперника бой доигрывается, автобой игрока не ошибается', async () => {
  const { db, call, ready } = game();
  await ready(5, 5300);
  const s = await call(5, 'battle/start');
  let res = null;
  for (let k = 0; k < 80 && !res; k++) { const r = await call(5, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } }); assert.ok(r.ok, r.error); res = r.data.result; }
  assert.ok(res, 'бой кончился');
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../server/game/arena.js', import.meta.url), 'utf8');
  assert.equal((src.match(/aiTurn\((?:st|state), 'B', slipOf\(b\)\)/g) || []).length, 3, 'ошибается только соперник — в трёх местах');
  assert.ok(!/aiTurn\(st, 'A'[^)]*slipOf/.test(src));
  assert.ok(Object.keys(ABILITIES).length && CARD);
});
