// Прогноз удара в бою (public/hit-preview.js) против настоящего удара сервера (server/game/battle.js).
// 05.12.2026, хозяин игры: «надо сделать чтобы эта хрень которая показывает скок ты нанесешь урона учитывала твои
// дебаффы» — на III этаже Бездны «Узы верса» резали удар вдвое, а подсказка обещала «добьёт». Случайность удара здесь
// выключена (разброс BATTLE.spread = [1, 1], «Ослепительно» — никогда), поэтому удар сервера должен совпасть с прогнозом
// до единицы: урон по цели, её Харизма после и «добьёт». Новое правило урона на сервере, которое прогноз не знает, —
// тест упадёт на своём случае; новое состояние, меняющее удар, — добавь сюда случай.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { POOL_ALL } from '../server/cards.js';
import { ABILITIES, ABYSS, BATTLE, BOSSES, SKILLS, STYLES } from '../server/config.js';
import { createBattle, applyAction } from '../server/game/battle.js';
import { hitPreview, hitOptions } from '../public/hit-preview.js';

const R = { styles: STYLES, battle: BATTLE, mark: ABILITIES.mark.mult };
const RO = { battle: BATTLE, skills: SKILLS, abilities: ABILITIES };
const keep = { spread: BATTLE.spread, critMax: BATTLE.critMax };
BATTLE.spread = [1, 1];
BATTLE.critMax = 0; // шанс «Ослепительно» — min(critMax, …): ноль
after(() => Object.assign(BATTLE, keep));

const card = (id) => ({ id, level: 60, stars: 6, alt: 0 });
// карта роли: verse — из этого верса, not — не из него; used — уже взятые
function pick(role, used, { verse, not } = {}) {
  const c = POOL_ALL.find((x) => x.role === role && (!verse || x.verse === verse) && (!not || x.verse !== not) && !used.includes(x.id));
  assert.ok(c, `нет карты: ${role} ${verse || ''}`);
  used.push(c.id);
  return c.id;
}
const FOE_VERSE = 'naruto';
// бой: у игрока первой стоит Звезда (meVerse — её верс или «не из» notVerse), у соперниц — отряд «Наруто»; ходит игрок,
// Вдохновения с запасом. abyss / trial — как в createBattle
function fight(o = {}) {
  const used = [];
  const mine = [pick('star', used, { verse: o.meVerse, not: o.notVerse ?? FOE_VERSE }), pick('icon', used), pick('muse', used), pick('rebel', used), pick('star', used)];
  const foe = o.foe || [pick('star', used, { verse: FOE_VERSE }), pick('icon', used, { verse: FOE_VERSE }), pick('muse', used, { verse: FOE_VERSE }), pick('rebel', used, { verse: FOE_VERSE }), pick('star', used, { verse: FOE_VERSE })];
  const st = createBattle({
    a: { name: 'Игрок', team: mine.map(card), captain: null },
    b: { name: 'Соперницы', team: foe.map(card), captain: null },
    seed: 5, first: 'A', cells: 2, cellsB: 2, ...(o.trial ? { trial: o.trial } : {}), ...(o.abyss ? { abyss: o.abyss } : {}),
  });
  st.energy.A = 9;
  st.events.length = 0;
  return st;
}
const meOf = (st) => st.sides.A.units[st.sides.A.field[0]];
const foeOf = (st, k = 0) => st.sides.B.units[st.sides.B.field[k]];
// действие игрока его первой тянкой по цели t: mode — как S.mode в клиенте; прогноз до, удар сервера, сверка
function strike(st, mode, t, where) {
  const me = meOf(st);
  const o = hitOptions(mode, me, RO);
  assert.ok(o, `${where}: у действия есть прогноз`);
  const snap = JSON.stringify(st);
  const pv = hitPreview(st, me, t, o, R);
  assert.equal(JSON.stringify(st), snap, `${where}: прогноз не меняет бой`);
  const action = mode === 'attack' ? { type: 'attack', u: me.i, target: t.i }
    : mode === 'skill' ? { type: 'skill', u: me.i, target: t.i }
      : { type: 'ability', u: me.i, k: mode === 'ab0' ? 0 : 1, target: t.i };
  const r = applyAction(st, 'A', action);
  assert.ok(r.ok, `${where}: ${r.error}`);
  const evs = st.events.splice(0);
  const dmg = evs.filter((e) => ['attack', 'hit', 'abhit'].includes(e.t) && e.s === 'A' && e.d === 'B' && e.ti === t.i).reduce((a, e) => a + e.dmg, 0);
  assert.equal(dmg, pv.dmg, `${where}: урон по цели`);
  assert.equal(Math.max(0, t.hp), pv.hp, `${where}: Харизма цели после удара`);
  assert.equal(!t.alive, pv.ko, `${where}: «добьёт»`);
  return { pv, evs };
}
// способность на первую ячейку выбранной тянки (уровень карты тут ни при чём)
const giveAb = (st, id) => { const me = meOf(st); me.ab = [id, ...(me.ab || []).slice(1)]; me.acd = [0, 0]; return me; };

test('обычный удар, стиль и навык Звезды — как у сервера', () => {
  let st = fight();
  strike(st, 'attack', foeOf(st), 'обычный удар');
  for (const [k, beats] of [['сильнее', true], ['слабее', false]]) {
    st = fight();
    const me = meOf(st), t = foeOf(st);
    me.style = beats ? Object.keys(STYLES).find((s) => STYLES[s].beats === t.style) : STYLES[t.style].beats;
    strike(st, 'attack', t, `стиль ${k}`);
  }
  st = fight();
  strike(st, 'skill', foeOf(st), 'навык Звезды');
});

test('«Узы верса» Бездны: тянка не из верса бьёт на срез слабее, тянка верса — как обычно', () => {
  const plain = hitPreview(fight(), meOf(fight()), foeOf(fight()), hitOptions('attack', meOf(fight()), RO), R);
  // сила «Уз» этажей II–IV — из config (floors[].bond) и прежние 50% и 42% III–IV (до 05.12.2026)
  for (const cut of [...ABYSS.floors.map((f) => f.bond).filter(Boolean), 0.5, 0.42]) {
    const st = fight({ abyss: { cb: ['bond'], bond: FOE_VERSE, cut } });
    const t = foeOf(st);
    assert.equal(t.bond, FOE_VERSE);
    assert.equal(t.bondCut, cut);
    const { pv } = strike(st, 'attack', t, `«Узы» −${cut * 100}%`);
    assert.deepEqual(pv.mods, [{ k: 'bond', pct: -Math.round(cut * 100) }]);
    assert.ok(Math.abs(pv.dmg - plain.dmg * (1 - cut)) <= 1, `«Узы» −${cut * 100}%: ${pv.dmg} против ${plain.dmg} без «Уз»`);
  }
  const st = fight({ meVerse: FOE_VERSE, notVerse: '', abyss: { cb: ['bond'], bond: FOE_VERSE, cut: 0.5 } });
  assert.equal(meOf(st).verse, FOE_VERSE);
  const { pv } = strike(st, 'attack', foeOf(st), '«Узы»: тянка верса');
  assert.deepEqual(pv.mods, []);
});

test('«Узы» не дают «добьёт», если срезанный удар её не снимет', () => {
  // без «Уз» удар снял бы ровно её Харизму — с ними она остаётся на подиуме
  const base = fight();
  const full = hitPreview(base, meOf(base), foeOf(base), hitOptions('attack', meOf(base), RO), R).dmg;
  const st = fight({ abyss: { cb: ['bond'], bond: FOE_VERSE, cut: 0.5 } });
  const t = foeOf(st);
  t.hp = full;
  const { pv } = strike(st, 'attack', t, '«Узы»: не добьёт');
  assert.equal(pv.ko, false);
  assert.ok(t.alive);
  const st2 = fight({ abyss: { cb: ['bond'], bond: FOE_VERSE, cut: 0.5 } });
  const t2 = foeOf(st2);
  t2.hp = Math.round(full * 0.5) - 1;
  assert.equal(strike(st2, 'attack', t2, '«Узы»: добьёт').pv.ko, true);
});

test('Луна недели, накал, «Мишень» — в прогнозе', () => {
  const me0 = meOf(fight());
  let st = fight({ abyss: { cb: [], moon: me0.verse } });
  assert.equal(meOf(st).moon, 0.2);
  assert.deepEqual(strike(st, 'attack', foeOf(st), 'Луна').pv.mods, [{ k: 'moon', pct: 20 }]);
  st = fight();
  st.turn = BATTLE.heat.from + 3;
  const heat = Math.round(BATTLE.heat.step * 4 * 100);
  assert.deepEqual(strike(st, 'attack', foeOf(st), 'накал').pv.mods, [{ k: 'heat', pct: heat }]);
  st = fight();
  foeOf(st).mark = 2;
  assert.deepEqual(strike(st, 'attack', foeOf(st), '«Мишень»').pv.mods, [{ k: 'mark', pct: Math.round((ABILITIES.mark.mult - 1) * 100) }]);
});

test('злодей: накала нет, тянкам его верса — бонус, привычный ему стиль — слабее', () => {
  const q = BOSSES[0];
  const trial = { queen: 0, hp: 3, dmg: 1, move: { kind: 'adapt', cut: 0.3, every: 99, name: 'тест' }, rule: null, verse: q.verse, verseBonus: 0.25 };
  let st = fight({ trial, foe: [q.id], meVerse: q.verse, notVerse: '' });
  st.turn = BATTLE.heat.from + 5;
  let t = st.sides.B.units[0];
  assert.ok(t.queen && st.trial);
  assert.deepEqual(strike(st, 'attack', t, 'злодей: тянка его верса').pv.mods, [{ k: 'boss', pct: 25 }]);
  st = fight({ trial, foe: [q.id], notVerse: q.verse });
  st.turn = BATTLE.heat.from + 5;
  t = st.sides.B.units[0];
  t.resist = meOf(st).style;
  assert.deepEqual(strike(st, 'attack', t, 'злодей с «Адаптацией»').pv.mods, [{ k: 'resist', pct: -30 }]);
});

test('барьер главаря и щит: барьер первым, щит — кроме пробивного удара', () => {
  let st = fight();
  let t = foeOf(st);
  t.barrier = 40;
  t.shield = 30;
  let { pv } = strike(st, 'attack', t, 'барьер и щит');
  assert.ok(pv.dmg > 0);
  st = fight();
  giveAb(st, 'pierce');
  t = foeOf(st);
  t.barrier = 25;
  t.shield = 500;
  ({ pv } = strike(st, 'ab0', t, 'пробивной удар: барьер держит, щит нет'));
  assert.ok(pv.hp < t.maxHp);
  // барьер и щит принимают всё — Харизма цела, «добьёт» нет
  st = fight();
  t = foeOf(st);
  t.barrier = 5000;
  t.hp = 1;
  assert.equal(strike(st, 'attack', t, 'барьер принял всё').pv.ko, false);
});

test('удар не дойдёт: «Ослепление» бьющей, отражение, морок — и «−N» за дошедшие удары способности', () => {
  let st = fight();
  meOf(st).blind = true;
  let { pv } = strike(st, 'attack', foeOf(st), '«Ослепление»');
  assert.deepEqual([pv.dmg, pv.why], [0, 'miss']);
  st = fight();
  foeOf(st).reflect = 1;
  ({ pv } = strike(st, 'attack', foeOf(st), 'отражение'));
  assert.deepEqual([pv.dmg, pv.why], [0, 'mirror']);
  st = fight();
  foeOf(st).mirage = true;
  ({ pv } = strike(st, 'attack', foeOf(st), 'морок'));
  assert.deepEqual([pv.dmg, pv.why], [0, 'mirage']);
  // «Двойной удар»: первый отражён, второй дошёл; «Зеркальный доспех» злодея (2) — оба отражены; ослеплена — второй дошёл
  for (const [k, set, landed] of [['отражение 1', (me, t) => { t.reflect = 1; }, 1], ['доспех 2', (me, t) => { t.reflect = 2; }, 0], ['ослеплена', (me) => { me.blind = true; }, 1]]) {
    st = fight();
    const me = giveAb(st, 'double'), t = foeOf(st);
    set(me, t);
    ({ pv } = strike(st, 'ab0', t, `«Двойной удар», ${k}`));
    const one = hitPreview(fight(), meOf(fight()), foeOf(fight()), { power: ABILITIES.double.power }, R).dmg;
    assert.equal(pv.dmg, one * landed, `«Двойной удар», ${k}: дошло ударов`);
    assert.ok(pv.why);
  }
});

test('«добьёт» — ровно когда сервер её снимает; «Добивание» ниже доли Харизмы', () => {
  const probe = fight();
  const full = hitPreview(probe, meOf(probe), foeOf(probe), hitOptions('attack', meOf(probe), RO), R).dmg;
  for (const [hp, ko] of [[full, true], [full + 1, false]]) {
    const st = fight();
    const t = foeOf(st);
    t.hp = hp;
    assert.equal(strike(st, 'attack', t, `Харизма ${hp}`).pv.ko, ko);
  }
  let st = fight();
  giveAb(st, 'execute');
  let t = foeOf(st);
  t.hp = Math.floor(t.maxHp * ABILITIES.execute.below);
  assert.equal(strike(st, 'ab0', t, '«Добивание»').pv.ko, true);
  // барьер «Добивание» не пропускает — обычный удар способности
  st = fight();
  giveAb(st, 'execute');
  t = foeOf(st);
  t.hp = Math.floor(t.maxHp * ABILITIES.execute.below);
  t.barrier = 10;
  strike(st, 'ab0', t, '«Добивание» сквозь барьер');
});

test('способности с ударом — прогноз как у сервера; без удара — прогноза нет', () => {
  for (const id of ['vampire', 'double', 'allin', 'pierce', 'blind', 'fan', 'sniper', 'bash', 'cover', 'disarm']) {
    const st = fight();
    giveAb(st, id);
    strike(st, 'ab0', foeOf(st), id);
  }
  const st = fight();
  for (const id of ['frame', 'discord', 'plague', 'starfall', 'wall', 'regen']) {
    if (!ABILITIES[id]) continue;
    giveAb(st, id);
    assert.equal(hitOptions('ab0', meOf(st), RO), null, id);
  }
  assert.equal(hitOptions('skill', { role: 'muse' }, RO), null, 'навык Музы');
  assert.equal(hitOptions('skill', { role: 'icon' }, RO), null, 'навык Иконы');
});
