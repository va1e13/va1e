// Бездна (03.12.2026, game/abyss.js, config ABYSS): неделя одна на всех, залы по порядку, звёзды — задания недели, награда за
// новые звёзды, сундук этажа, половины IV этажа, печати, титулы, «Лидеры». Кокблоки — только на III и IV этажах (хозяин игры:
// «давай сделаем ток на 3 и 4»); как каждый из них работает в бою — test/abyss-cb.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL, abyssWeekKey as weekKey, abyssWeekStart as weekStart } from '../server/cards.js'; // неделя Бездны — с пятницы
import { ABYSS, BOSSES, TITLES } from '../server/config.js';
import { createBattle } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { makeWeek, abyssWeek, forgetWeeks, finishAbyss, bits, ROOMS, MAX_STARS, cbInfo, bondCut, sealFits, fitTeam, cbPower, oppK, runK, safeOf, WEEK_V,
  floorOf as halfNums } from '../server/game/abyss.js'; // halfNums(этаж, половина) — числа половины (у второй половины IV — свои)
import { teamPower, titleGoals, clearsOf } from '../server/game/user.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const ready = (u) => { u.stats.island = ABYSS.island; u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; };
// пять карт (по умолчанию — первые пять игры) на высоком уровне
function strongTeam(u, pick = () => true, skip = []) {
  const ids = POOL_ALL.filter((c) => pick(c) && !skip.includes(c.id)).slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  if (!u.profile.titles.includes('absolute')) u.profile.titles.push('absolute'); // титул за 10 звёзд со своей эссенцией — не смешивать
  u.team = { ids, captain: ids[0] };
  return ids;
}
// довести бой до конца: соперницам — по 1 Харизмы, дальше «Автоход»
async function finishWin(db, call, uid, battleId) {
  const b = loadBattle(db, uid);
  for (const x of b.state.sides.B.units) { x.hp = 1; x.mirage = false; delete x.barrier; }
  storeBattle(db, b, Date.now());
  let r = null;
  for (let k = 0; k < 40; k++) {
    r = await call(uid, 'battle/act', { battleId, action: { type: 'auto', plain: true } });
    if (!r.ok || r.data.result) break;
  }
  return r;
}
// победа в бою, собранном вручную (итог считает finishAbyss): ходов игрока turns, упало fallen
function fakeWin(meta, { turns = 3, fallen = 0 } = {}) {
  const units = Array.from({ length: 5 }, (_, i) => ({ alive: i >= fallen }));
  return { state: { winner: 'A', reason: 'ko', active: 'A', abyss: { a: turns - 1 }, sides: { A: { units }, B: { units: [] } } },
    meta: { skills: 0, abyss: { parts: 1, kind: 'squad', h: 0, ...meta } } };
}
const floorOf = (n) => Math.floor((n - 1) / 3);

test('неделя одна на всех: 12 залов, на IV этаже две половины, злодей — в каждом третьем (на IV — в обеих половинах); кокблоки — на III–IV, на II — только «Узы» своего верса', () => {
  const now = Date.now();
  for (let k = 0; k < 30; k++) {
    const t = now + k * 7 * 86400e3, wk = weekKey(t);
    const W = makeWeek(wk, weekStart(t));
    assert.deepEqual(makeWeek(wk, weekStart(t)), W, 'та же неделя — те же залы');
    assert.equal(W.rooms.length, ROOMS);
    assert.equal(ROOMS * 3, MAX_STARS);
    const bosses = [];
    for (const R of W.rooms) {
      const fl = ABYSS.floors[R.f];
      assert.equal(R.parts.length, fl.halves || 1, `зал ${R.n}: половины`);
      R.parts.forEach((p, h) => {
        // злодей — в 3-м зале этажа; у этажа одного верса (floorVerse, 06.12.2026) — в 3-м зале каждой половины, иначе — последней
        const villain = R.r === 2 && (h === R.parts.length - 1 || !!ABYSS.floorVerse?.[R.f]?.length);
        assert.equal(p.kind, villain ? 'boss' : 'squad', `зал ${R.n}.${h}`);
        // II этаж (05.12.2026, bondSelf): у каждой соперницы «Узы» её собственного верса, других приёмов нет
        if (fl.bondSelf) {
          assert.deepEqual(p.cb, ['bond'], `зал ${R.n}.${h}: на II этаже — только «Узы»`);
          assert.equal(p.bond, p.verse, `зал ${R.n}.${h}: «Узы» её верса`);
        } else assert.equal(p.cb.length, fl.cb, `зал ${R.n}.${h}: столько кокблоков, сколько у этажа`);
        assert.equal(new Set(p.cb).size, p.cb.length, 'кокблоки зала разные');
        if (R.f === 0) assert.equal(p.cb.length, 0, 'на I этаже кокблоков нет');
        assert.ok(!p.cb.includes('shift'), 'Хамелеона больше нет');
        for (const c of p.cb) {
          assert.ok(ABYSS.cb[c], c);
          assert.ok(villain ? ABYSS.cb[c].boss : ABYSS.cb[c].squad, `${c} не бывает у ${p.kind}`);
        }
        if (p.cb.includes('brand')) assert.ok(p.cb.length >= 2, 'Клеймо — только в паре');
        for (const pair of ABYSS.apart) assert.ok(!pair.every((x) => p.cb.includes(x)), `${pair} — не вместе`);
        if (villain) {
          const q = BOSSES.find((x) => x.id === p.boss);
          for (const c of ABYSS.bossNo[q.move.kind] || []) assert.ok(!p.cb.includes(c), `${c} спорит с приёмом ${q.name}`);
          bosses.push(q.id);
          assert.equal(p.team.length, p.cb.includes('guards') ? 1 + ABYSS.floors[R.f].guards.rar.length : 1);
          assert.equal(p.team[p.trial.queen].id, q.id);
          assert.equal(p.trial.rule, null, 'правило боя — печать этажа, не правило Испытаний');
        } else {
          assert.equal(p.team.length, 5);
          assert.ok(p.team.every((x) => CARD[x.id]?.verse === p.verse), 'отряд — из одного верса');
          assert.equal(p.captain, p.team[0].id);
        }
        const bond = (ABYSS.bondRooms || []).find(([bn, bh]) => bn === R.n && bh === h);
        if (fl.bondSelf) { /* выше */ } else if (!bond || !fl.cb) assert.ok(!p.cb.includes('bond'), `«Узы» в зале ${R.n}.${h} не ставятся`);
        else {
          // у злодея «Узы» — только его верса: у верса без злодея зал злодея без «Уз» (так было у «Геншина» до Тартальи, 04.12.2026)
          const v = bond[2] === 'moon' ? W.moon : W.other;
          if (v && (!villain || BOSSES.some((q) => q.verse === v))) {
            assert.ok(p.cb.includes('bond'), `«Узы» в зале ${R.n}.${h}`);
            assert.equal(p.bond, v);
            assert.equal(p.verse, v);
          } else assert.ok(!p.cb.includes('bond'), `зал ${R.n}.${h}: «Узы» без своего верса не ставятся`);
        }
      });
    }
    assert.equal(new Set(bosses).size, bosses.length, 'злодеи по этажам разные');
    if (W.moon && BOSSES.some((q) => q.verse === W.moon)) assert.equal(BOSSES.find((q) => q.id === bosses.at(-1)).verse, W.moon, 'на IV — злодей Луны');
    // печати этажей — разные, где можно: у IV их три, и они же есть у I (06.12.2026 с IV убрана «Твои навыки дороже на 1»), —
    // бывает, что I–III уже взяли все три, тогда IV повторяет одну из них
    W.seals.forEach((s, f) => {
      const before = W.seals.slice(0, f).map((x) => x.key);
      if (ABYSS.floors[f].seals.some((k) => !before.includes(k))) assert.ok(!before.includes(s.key), `печать ${f + 1}-го этажа ${s.key} уже стоит выше`);
    });
    W.seals.forEach((s, f) => assert.ok(ABYSS.floors[f].seals.includes(s.key)));
    // «Не меньше N …» на этаже с «Узами» — стиль, в котором у верса «Уз» есть столько тянок: команда целиком из верса «Уз» под
    // печать собирается
    for (const R of W.rooms) for (const p of R.parts) {
      const s = W.seals[R.f];
      if (p.bond && s.kind === 'only') assert.ok(POOL_ALL.filter((c) => c.verse === p.bond && c.style === s.style).length >= (s.min ?? 5), `зал ${R.n}: ${s.text} и «Узы» ${p.bond}`);
    }
  }
});
test('печать «only» не ставится против «Уз» верса, у которого в этом стиле меньше тянок, чем она просит', () => {
  // нынешние печати — «Не меньше 2 …» (05.12.2026): у каждого верса в каждом стиле не меньше двух тянок — годятся всегда
  for (const s of ABYSS.seals.only) {
    assert.equal(s.min, 2, s.text);
    for (const v of new Set(POOL_ALL.map((c) => c.verse))) assert.ok(sealFits(s, [v]), `${v}: ${s.text}`);
  }
  // печать без min — все пять (как «Только …» до 05.12.2026)
  const only = (style) => ({ kind: 'only', style });
  const n = (v, st) => POOL_ALL.filter((c) => c.verse === v && c.style === st).length;
  let no = 0;
  for (const v of new Set(POOL_ALL.map((c) => c.verse))) {
    for (const st of ['cute', 'bold', 'elegant']) {
      assert.equal(sealFits(only(st), [v]), n(v, st) >= 5, `${v}: «Только» ${st}`);
      if (n(v, st) < 5) no++;
    }
  }
  assert.ok(no > 0, 'такие версы есть — проверка не пустая');
  assert.ok(sealFits(only('cute'), []), 'этаж без «Уз» — любая');
  assert.ok(sealFits({ kind: 'crit' }, ['opm']), 'остальные печати «Узам» не мешают');
});

test('«Узы верса»: сила этажа — в тексте, в метке и в бою; у злодея — свой текст', async () => {
  for (const f of [2, 3]) {
    const fl = ABYSS.floors[f], pct = Math.round(bondCut(fl) * 100);
    assert.ok(fl.bond > 0 && fl.bond < 1, `у ${f + 1}-го этажа своя сила «Уз»`);
    const squad = cbInfo('bond', { kind: 'squad', verse: 'naruto', bond: 'naruto', cb: ['bond', 'brand'] }, fl);
    assert.equal(squad.cut, fl.bond);
    assert.equal(squad.short, `чужие версы −${pct}%`);
    assert.match(squad.text, new RegExp(`бьют соперниц на ${pct}% слабее`));
    assert.doesNotMatch(squad.text, /\{\d\}/);
    const boss = cbInfo('bond', { kind: 'boss', verse: 'naruto', bond: 'naruto', cb: ['bond', 'pest'] }, fl);
    assert.match(boss.text, new RegExp(`бьют злодея на ${pct}% слабее`));
    const guards = cbInfo('bond', { kind: 'boss', verse: 'naruto', bond: 'naruto', cb: ['bond', 'guards'] }, fl);
    assert.match(guards.text, new RegExp(`бьют злодея и его стражей на ${pct}% слабее`));
  }
  // бой зала IV этажа с «Узами» (с 06.12.2026 они только на IV — пункт 4б): у соперниц — сила IV этажа, в листе — то же число
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  const W = abyssWeek(db);
  W.seals[3] = { key: 'crit', ...ABYSS.seals.crit }; // печать без ограничения команды
  const R = W.rooms.find((x) => x.f === 3 && x.parts[0].cb.includes('bond'));
  assert.ok(R, 'на IV этаже есть зал с «Узами»');
  edit(1, (u) => {
    ready(u);
    strongTeam(u);
    u.abyss = { wk: W.wk, stars: { [R.n - 1]: 1 }, halves: {}, chests: [], slotFor: {} };
  });
  const v = (await call(1, 'abyss')).data;
  const info = v.floors[3].rooms.find((x) => x.n === R.n).parts[0].cb.find((c) => c.k === 'bond');
  assert.equal(info.cut, ABYSS.floors[3].bond);
  const r = await call(1, 'abyss/start', { room: R.n, half: 0 });
  assert.ok(r.ok, r.error);
  const st = loadBattle(db, 1).state;
  assert.ok(st.sides.B.units.every((x) => x.bond === R.parts[0].bond && x.bondCut === ABYSS.floors[3].bond));
  forgetWeeks();
});

test('неделя запоминается в базе: выкладка посреди недели залы не меняет', () => {
  const db = openDb(':memory:');
  forgetWeeks();
  const W = abyssWeek(db);
  assert.ok(getMeta(db, `abyss_week:${W.wk}`));
  forgetWeeks();
  const saved = JSON.parse(getMeta(db, `abyss_week:${W.wk}`));
  saved.rooms[0].parts[0].name = 'Отряд из базы';
  db.prepare('UPDATE meta SET v = ? WHERE k = ?').run(JSON.stringify(saved), `abyss_week:${W.wk}`);
  assert.equal(abyssWeek(db).rooms[0].parts[0].name, 'Отряд из базы');
  forgetWeeks();
});

test('сила соперниц сохранённой недели — по нынешним числам: состав прежний, ориентир, уровни и злодей — заново', () => {
  const db = openDb(':memory:');
  forgetWeeks();
  const W = abyssWeek(db), key = `abyss_week:${W.wk}`;
  const fresh = JSON.parse(getMeta(db, key));
  // неделя, сохранённая при других числах (05.12.2026 ориентиры III и IV этажей снижены посреди недели)
  const old = structuredClone(fresh);
  for (const R of old.rooms) for (const p of R.parts) {
    p.power = Math.round(p.power * 1.5);
    p.team = p.team.map((t) => ({ ...t, level: Math.min(100, t.level + 20) }));
    if (p.trial) Object.assign(p.trial, { hp: p.trial.hp * 1.5, dmg: p.trial.dmg * 1.5 });
  }
  // и состав, которого makeWeek сейчас не соберёт: другая тянка того же верса в отряде зала 1 и своё имя
  const p0 = old.rooms[0].parts[0];
  const other = POOL_ALL.find((c) => c.verse === p0.verse && !p0.team.some((t) => t.id === c.id));
  p0.team[4] = { ...p0.team[4], id: other.id };
  p0.name = 'Отряд из базы';
  db.prepare('UPDATE meta SET v = ? WHERE k = ?').run(JSON.stringify(old), key);
  forgetWeeks();
  const L = abyssWeek(db);
  assert.deepEqual(L.rooms.slice(1), fresh.rooms.slice(1), 'остальные залы — как неделя, собранная по нынешним числам');
  assert.deepEqual(L.seals, fresh.seals);
  const p = L.rooms[0].parts[0];
  assert.equal(p.name, 'Отряд из базы');
  assert.deepEqual(p.team.map((t) => t.id), p0.team.map((t) => t.id), 'тянки отряда — из базы');
  assert.equal(p.power, fresh.rooms[0].parts[0].power);
  assert.deepEqual(p.team, fitTeam(p0.team, p.power * cbPower(p.cb, 0) * oppK(0, p.verse) * runK(0, L.rooms[0].r)), 'уровень — под нынешний ориентир');
  forgetWeeks();
});

test('печати сохранённой недели — по нынешним правилам: «Только Милые» становится «Не меньше 2 Милых»', () => {
  const db = openDb(':memory:');
  forgetWeeks();
  const W = abyssWeek(db), key = `abyss_week:${W.wk}`;
  // неделя, сохранённая до 05.12.2026: на III этаже — «Только Милые», текст «+1 Вдохновение» другой
  const old = JSON.parse(getMeta(db, key));
  old.seals[2] = { key: 'only', kind: 'only', style: 'cute', text: 'Только Милые' };
  old.seals[0] = { key: 'energy', kind: 'energy', text: 'прежний текст' };
  db.prepare('UPDATE meta SET v = ? WHERE k = ?').run(JSON.stringify(old), key);
  forgetWeeks();
  const L = abyssWeek(db);
  assert.deepEqual(L.seals[2], { key: 'only', ...ABYSS.seals.only.find((s) => s.style === 'cute') });
  assert.equal(L.seals[2].min, 2);
  assert.deepEqual(L.seals[0], { key: 'energy', ...ABYSS.seals.energy });
  forgetWeeks();
});

test('ориентир зала — число этажа, сила отряда и стражей на деле — под него с поправками', () => {
  for (let w = 0; w < 8; w++) {
    const t = Date.UTC(2026, 11, 7) + w * 7 * 86400e3;
    for (const R of makeWeek(weekKey(t), weekStart(t)).rooms) {
      for (const [h, p] of R.parts.entries()) {
        const fl = halfNums(R.f, h); // у второй половины IV этажа — свои ориентир и поправка на соперницу (10.12.2026)
        // поправки: приёмы зала, сама соперница, место зала в забеге (во второй и третий команда приходит с потерями)
        const K = cbPower(p.cb, R.f) * oppK(R.f, p.boss || p.verse, h) * runK(R.f, R.r);
        const units = p.team.filter((x) => x.id !== p.boss);
        assert.equal(p.power, p.kind === 'boss' ? fl.power[R.r] : Math.round(fl.power[R.r] * ABYSS.squadK));
        if (!units.length) continue;
        const want = (p.kind === 'boss' ? fl.guards.power : 1) * p.power * K, x = teamPower(units) / want;
        assert.ok(Math.abs(x - 1) < 0.05, `неделя ${w}, зал ${R.n}, ${p.boss || p.verse}: сила ${Math.round(teamPower(units))} при цели ${Math.round(want)}`);
      }
    }
  }
});

// команда закреплена на весь этаж (забег, 05.12.2026): «Узы» другого верса в соседнем зале она не ответила бы
// 10.12.2026, хозяин игры: «посмотри по базе как бездну проходят люди и давай полегче ее сделаем» — ориентиры под силу живых команд (README «Живые числа
// 10.12.2026»): этаж проходят, когда сила команды не ниже ориентира его последнего зала
test('ориентиры этажей с 10.12.2026: I 1 100–1 400, II 1 500–1 800, III 2 000–2 400, IV 2 800–3 200; «Узы» II этажа — в поправке силы', () => {
  assert.deepEqual(ABYSS.floors.map((fl) => fl.power), [[1100, 1250, 1400], [1500, 1650, 1800], [2000, 2200, 2400], [2800, 3000, 3200]]);
  const all = ABYSS.floors.flatMap((fl) => fl.power);
  for (let i = 1; i < all.length; i++) assert.ok(all[i] > all[i - 1], `зал ${i + 1} сильнее зала ${i}`);
  // злодеи — вслед за ориентиром своего зала: множители ниже прежних (I 2,6 / 0,99, II 2,93 / 0,74, III 3,46 / 0,65, IV 2,74 / 0,7)
  assert.deepEqual(ABYSS.floors.map((fl) => [fl.boss.hp, fl.boss.dmg]), [[1.97, 0.75], [1.97, 0.5], [2.54, 0.48], [2.2, 0.56]]);
  // «Узы» на II — у каждой соперницы свои, ответа составом в забеге нет: соперницы II слабее на 7%; на IV ответ есть — там 1
  assert.deepEqual(ABYSS.cb.bond.pw, [1, 0.93, 1, 1]);
  assert.equal(cbPower(['bond'], 1), 0.93);
  assert.equal(cbPower(['bond'], 3), 1);
  const t = Date.UTC(2026, 11, 11, 12), W = makeWeek(weekKey(t), weekStart(t));
  for (const R of W.rooms.filter((x) => x.f === 1)) for (const p of R.parts) assert.ok(p.cb.includes('bond'), `зал ${R.n}: «Узы» у каждой соперницы II этажа`);
});

// 10.12.2026, хозяин игры выбрал «4а» («Вторая половина слабее: 1 800 / 1 900 / 2 000. Две команды остаются»): по живой базе
// звёзд на IV не было ни у кого — второй команды под ориентир первой нет и у сильнейших. Числа второй половины — floors[3].half2
test('вторая половина IV этажа слабее первой: ориентиры 1 800 / 1 900 / 2 000, отряд и злодей — по её числам', () => {
  const fl = ABYSS.floors[3], h2 = halfNums(3, 1);
  assert.deepEqual(fl.power, [2800, 3000, 3200], 'первая половина — прежняя');
  assert.deepEqual(h2.power, [1800, 1900, 2000]);
  assert.equal(halfNums(3, 0), fl, 'у первой половины — числа этажа');
  assert.equal(halfNums(2, 1), ABYSS.floors[2], 'у этажа без half2 — числа этажа');
  // правила этажа у второй половины — общие: приёмы и их числа, печати, звёзды, стражи, скидка забега, награды
  for (const k of ['cb', 'cells', 'fast', 'safe', 'theft', 'thrall', 'bond', 'runK', 'seals', 'guards', 'perStar', 'chest', 'halves']) assert.deepEqual(h2[k], fl[k], k);
  // отряд и злодей — как у III этажа: редкости без Mythic, злодей 50-го уровня с 5 звёздами
  assert.ok(!h2.rar.flat().includes('mythic'));
  assert.deepEqual([h2.boss.level, h2.boss.stars], [ABYSS.floors[2].boss.level, ABYSS.floors[2].boss.stars]);
  // поправка на соперницу — у второй половины своя; кого в её строке нет — как у этажа
  assert.equal(oppK(3, 'muzan'), ABYSS.oppK[3].muzan);
  assert.equal(oppK(3, 'muzan', 1), fl.half2.oppK.muzan);
  assert.notEqual(oppK(3, 'muzan', 1), oppK(3, 'muzan'));
  for (const who of [...new Set(POOL_ALL.map((c) => c.verse)), ...BOSSES.map((q) => q.id)]) assert.ok(fl.half2.oppK[who] > 0, `поправка второй половины: ${who}`);
  const keep = fl.half2;
  try {
    fl.half2 = { ...keep, oppK: { ...keep.oppK, muzan: undefined } };
    assert.equal(oppK(3, 'muzan', 1), ABYSS.oppK[3].muzan, 'нет в строке половины — поправка этажа');
  } finally { fl.half2 = keep; }
  for (let w = 0; w < 8; w++) {
    const t = Date.UTC(2026, 11, 11, 12) + w * 7 * 86400e3;
    for (const R of makeWeek(weekKey(t), weekStart(t)).rooms.filter((x) => x.f === 3)) {
      const [a, b] = R.parts;
      assert.equal(a.power, fl.power[R.r], `неделя ${w}, зал ${R.n}: ориентир первой половины`);
      assert.equal(b.power, h2.power[R.r], `неделя ${w}, зал ${R.n}: ориентир второй половины`);
      assert.equal(a.kind, b.kind);
      if (b.kind === 'squad') {
        assert.ok(teamPower(b.team) < teamPower(a.team), `неделя ${w}, зал ${R.n}: отряд второй половины слабее`);
        assert.ok(!b.team.some((x) => CARD[x.id].rarity === 'mythic'), `неделя ${w}, зал ${R.n}: во второй половине отряд без Mythic`);
        assert.ok(a.team.some((x) => CARD[x.id].rarity === 'mythic'), `неделя ${w}, зал ${R.n}: в первой — с Mythic`);
      } else {
        assert.equal(a.team.find((x) => x.id === a.boss).level, fl.boss.level);
        assert.equal(b.team.find((x) => x.id === b.boss).level, h2.boss.level);
        assert.equal(b.team.find((x) => x.id === b.boss).stars, h2.boss.stars);
      }
    }
  }
});

test('лист Бездны: у половин IV этажа свои ориентир и уровень злодея; бой второй половины — с её ориентиром', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { ready(u); strongTeam(u); });
  const v = (await call(1, 'abyss')).data, F = v.floors[3], fl = ABYSS.floors[3];
  F.rooms.forEach((R, r) => {
    assert.deepEqual(R.parts.map((x) => x.power), [fl.power[r], fl.half2.power[r]], `зал ${R.n}`);
  });
  assert.deepEqual(F.rooms[2].parts.map((x) => [x.boss.level, x.boss.stars]), [[fl.boss.level, fl.boss.stars], [fl.half2.boss.level, fl.half2.boss.stars]]);
  for (const f of [0, 1, 2]) v.floors[f].rooms.forEach((R, r) => assert.deepEqual(R.parts.map((x) => x.power), [ABYSS.floors[f].power[r]]));
  // бой: во второй половине соперница — по числам половины (meta.opp.power — ориентир на экране боя и в статистике)
  edit(1, (u) => { u.abyss.stars = { 1: 7, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 7, 8: 7, 9: 7 }; });
  const r = await call(1, 'abyss/start', { room: 10, half: 1 });
  assert.ok(r.ok, r.error);
  assert.equal(loadBattle(db, 1).meta.opp.power, fl.half2.power[0]);
  forgetWeeks();
});

// неделя, сохранённая до правки (v 2: во второй половине отряды редкостей этажа), при загрузке пересобирает отряды второй
// половины под её редкости — как неделя, собранная сейчас; первая половина, злодеи, версы, приёмы и «Узы» — прежние
test('неделя, сохранённая до «вторая половина слабее»: отряды второй половины — под её редкости, остальное прежнее', () => {
  const db = openDb(':memory:');
  forgetWeeks();
  const now = Date.now(), wk = weekKey(now), key = `abyss_week:${wk}`;
  const fl = ABYSS.floors[3], keep = fl.half2;
  let old;
  try {
    fl.half2 = { ...keep, rar: fl.rar }; // так отряды второй половины собирались до 10.12.2026
    old = makeWeek(wk, weekStart(now));
  } finally { fl.half2 = keep; }
  old.v = 2;
  const rarOf = (p) => p.team.map((x) => CARD[x.id].rarity).sort().join(',');
  assert.ok(old.rooms[9].parts[1].team.some((x) => CARD[x.id].rarity === 'mythic'), 'в старой неделе во второй половине отряд с Mythic');
  setMeta(db, key, JSON.stringify(old));
  const L = abyssWeek(db, now), fresh = makeWeek(wk, weekStart(now));
  assert.equal(L.v, WEEK_V);
  assert.equal(JSON.parse(getMeta(db, key)).v, WEEK_V, 'пересобранная неделя — в базе');
  assert.deepEqual(L.seals, old.seals);
  for (const R of L.rooms) {
    const O = old.rooms[R.n - 1], N = fresh.rooms[R.n - 1];
    R.parts.forEach((p, h) => {
      const o = O.parts[h];
      assert.deepEqual([p.kind, p.verse, p.cb, p.bond || null, p.boss || null], [o.kind, o.verse, o.cb, o.bond || null, o.boss || null], `зал ${R.n}.${h + 1}: соперница, приёмы и «Узы» — прежние`);
      if (R.f === 3 && h === 1 && p.kind === 'squad') {
        assert.equal(rarOf(p), rarOf(N.parts[h]), `зал ${R.n}.2: редкости — как у недели, собранной сейчас`);
        assert.ok(!p.team.some((x) => CARD[x.id].rarity === 'mythic'), `зал ${R.n}.2: без Mythic`);
        assert.ok(p.team.every((x) => CARD[x.id].verse === p.verse), `зал ${R.n}.2: тянки своего верса`);
        assert.equal(p.captain, p.team[0].id);
        assert.equal(p.power, fl.half2.power[R.r]);
      } else {
        assert.deepEqual(p.team.map((x) => x.id), o.team.map((x) => x.id), `зал ${R.n}.${h + 1}: состав прежний`);
      }
    });
  }
  // второй раз неделя не пересобирается
  forgetWeeks();
  assert.deepEqual(abyssWeek(db, now), L);
  forgetWeeks();
});

test('«Узы» одного забега — одного верса: весь III этаж, каждая половина IV', () => {
  assert.ok(ABYSS.floors.every((fl) => fl.runK?.[0] === 1 && fl.runK.every((k) => k > 0 && k <= 1)), 'первый зал — без поправки, дальше — не сильнее');
  for (let w = 0; w < 8; w++) {
    const t = Date.UTC(2026, 11, 7) + w * 7 * 86400e3;
    const W = makeWeek(weekKey(t), weekStart(t));
    ABYSS.floors.forEach((fl, f) => {
      if (!fl.cb) return;
      for (let h = 0; h < (fl.halves || 1); h++) {
        const vs = new Set(W.rooms.filter((R) => R.f === f).map((R) => R.parts[h]).filter((p) => p.cb.includes('bond')).map((p) => p.bond));
        assert.ok(vs.size <= 1, `неделя ${w}, этаж ${f + 1}, половина ${h + 1}: «Узы» версов ${[...vs].join(', ')}`);
      }
    });
  }
});

// второй разбор тестера (06.12.2026), пункт 4б — хозяин игры выбрал «4б»: «на 4 этаже — только версы двух баннеров… на 3 этаже —
// один другой верс»; «Узы» — на всех залах IV, на III их нет
test('этажи одного верса: III — третий верс недели и его злодей, без «Уз»; IV — половина 1 второй баннер, половина 2 Луна, «Узы» во всех залах', () => {
  const villainOf = (v) => BOSSES.find((q) => q.verse === v);
  const thirds = new Set();
  for (let w = 0; w < 30; w++) {
    const t = Date.UTC(2026, 11, 4) + w * 7 * 86400e3;
    const W = makeWeek(weekKey(t), weekStart(t));
    assert.equal(W.v, WEEK_V);
    assert.ok(W.moon && W.other && W.moon !== W.other, `неделя ${w}: два баннера`);
    assert.ok(W.third && ![W.moon, W.other].includes(W.third) && villainOf(W.third), `неделя ${w}: третий верс ${W.third} — не из баннеров, со злодеем`);
    thirds.add(W.third);
    const room = (n) => W.rooms.find((R) => R.n === n);
    for (const n of [7, 8, 9]) {
      assert.equal(room(n).parts.length, 1);
      const [p] = room(n).parts;
      assert.equal(p.verse, W.third, `неделя ${w}, зал ${n}: верс`);
      assert.equal(p.kind, n === 9 ? 'boss' : 'squad', `неделя ${w}, зал ${n}`);
      if (n === 9) assert.equal(p.boss, villainOf(W.third).id, `неделя ${w}: злодей III — третьего верса`);
      assert.ok(!p.cb.includes('bond'), `неделя ${w}, зал ${n}: на III «Уз» нет`);
      assert.equal(p.cb.length, ABYSS.floors[2].cb, `неделя ${w}, зал ${n}: приёмов — как у этажа`);
    }
    [W.other, W.moon].forEach((v, h) => {
      for (const n of [10, 11, 12]) {
        const p = room(n).parts[h];
        assert.equal(p.verse, v, `неделя ${w}, зал ${n}, половина ${h + 1}: верс`);
        assert.equal(p.kind, n === 12 ? 'boss' : 'squad', `неделя ${w}, зал ${n}, половина ${h + 1}`);
        if (n === 12) assert.equal(p.boss, villainOf(v).id, `неделя ${w}: злодей половины ${h + 1} — её верса`);
        assert.ok(p.cb.includes('bond'), `неделя ${w}, зал ${n}, половина ${h + 1}: «Узы»`);
        assert.equal(p.bond, v);
      }
    });
    // злодеи I–II — других версов (злодеи этажей одного верса отложены под свои залы)
    const low = W.rooms.filter((R) => R.f < 2).flatMap((R) => R.parts).filter((p) => p.kind === 'boss').map((p) => BOSSES.find((q) => q.id === p.boss).verse);
    assert.equal(low.length, 2);
    for (const v of low) assert.ok(![W.third, W.other, W.moon].includes(v), `неделя ${w}: злодей верса ${v} на I–II`);
  }
  assert.ok(thirds.size >= 4, `третий верс меняется от недели к неделе: ${[...thirds].join(', ')}`);
});

// пункт 4б «применить сразу»: неделя, сохранённая раньше (без v), при загрузке пересобирает III–IV по нынешним правилам; I–II,
// печати I–III и всё прочее — прежние; пересобранная записывается в базу (дальше — как обычная сохранённая)
test('неделя, сохранённая до этажей одного верса: III–IV — заново, I–II — прежние, злодеи не повторяются', () => {
  const db = openDb(':memory:');
  forgetWeeks();
  const now = Date.now(), wk = weekKey(now), key = `abyss_week:${wk}`;
  const keepFV = ABYSS.floorVerse, keepBR = ABYSS.bondRooms;
  let old;
  try {
    // так неделю собирал сервер 05.12.2026: версы залов разные, «Узы» III — второго баннера, IV — по залу на половину
    ABYSS.floorVerse = null;
    ABYSS.bondRooms = [[7, 0, 'other'], [8, 0, 'other'], [9, 0, 'other'], [10, 0, 'other'], [11, 1, 'moon'], [12, 1, 'moon']];
    old = makeWeek(wk, weekStart(now));
  } finally { ABYSS.floorVerse = keepFV; ABYSS.bondRooms = keepBR; }
  delete old.v; delete old.third;
  setMeta(db, key, JSON.stringify(old));
  const L = abyssWeek(db, now);
  assert.equal(L.v, WEEK_V);
  assert.equal(JSON.parse(getMeta(db, key)).v, WEEK_V, 'пересобранная неделя — в базе');
  assert.deepEqual(L.rooms.filter((R) => R.f < 2), old.rooms.filter((R) => R.f < 2), 'I–II — как были');
  assert.deepEqual(L.seals.slice(0, 3).map((s) => s.key), old.seals.slice(0, 3).map((s) => s.key), 'печати I–III — прежние');
  assert.equal(L.rooms.length, ROOMS);
  assert.deepEqual(L.rooms.map((R) => R.n), Array.from({ length: ROOMS }, (_, i) => i + 1));
  const villainOf = (v) => BOSSES.find((q) => q.verse === v);
  assert.ok(L.third && ![L.moon, L.other].includes(L.third));
  for (const R of L.rooms.filter((x) => x.f === 2)) {
    assert.equal(R.parts[0].verse, L.third);
    assert.ok(!R.parts[0].cb.includes('bond'));
  }
  assert.equal(L.rooms[8].parts[0].boss, villainOf(L.third).id);
  for (const R of L.rooms.filter((x) => x.f === 3)) {
    assert.deepEqual(R.parts.map((p) => p.verse), [L.other, L.moon]);
    assert.deepEqual(R.parts.map((p) => p.bond), [L.other, L.moon]);
  }
  assert.deepEqual(L.rooms[11].parts.map((p) => p.boss), [villainOf(L.other).id, villainOf(L.moon).id]);
  const all = L.rooms.flatMap((R) => R.parts).filter((p) => p.kind === 'boss').map((p) => p.boss);
  assert.equal(new Set(all).size, all.length, `злодеи недели разные: ${all.join(', ')}`);
  // второй раз — уже без пересборки: та же неделя
  forgetWeeks();
  assert.deepEqual(abyssWeek(db, now), L);
  forgetWeeks();
});

// второй разбор тестера (06.12.2026), пункт 3: «Твои навыки дороже на 1» с IV убрана; сохранённая неделя меняет её сразу
test('печать, которой на этаже больше нет, — другая из нынешних печатей этажа, одна и та же у всех', () => {
  assert.ok(!ABYSS.floors[3].seals.includes('skillCost'), 'на IV этаже «Твои навыки дороже на 1» нет');
  const db = openDb(':memory:');
  forgetWeeks();
  const W = abyssWeek(db), key = `abyss_week:${W.wk}`;
  const old = JSON.parse(getMeta(db, key));
  old.seals[3] = { key: 'skillCost', ...ABYSS.seals.skillCost };
  setMeta(db, key, JSON.stringify(old));
  forgetWeeks();
  const L = abyssWeek(db);
  assert.notEqual(L.seals[3].key, 'skillCost');
  assert.ok(ABYSS.floors[3].seals.includes(L.seals[3].key), L.seals[3].key);
  assert.deepEqual(L.seals[3], { key: L.seals[3].key, ...[ABYSS.seals[L.seals[3].key]].flat()[0] });
  assert.deepEqual(L.seals.slice(0, 3), W.seals.slice(0, 3), 'печати I–III не трогаются');
  const taken = L.seals.slice(0, 3).map((s) => s.key);
  if (ABYSS.floors[3].seals.some((k) => !taken.includes(k))) assert.ok(!taken.includes(L.seals[3].key), 'где можно — не та, что на другом этаже');
  forgetWeeks();
  assert.deepEqual(abyssWeek(db).seals[3], L.seals[3], 'при каждой загрузке — та же');
  forgetWeeks();
});

// 06.12.2026, второй разбор тестера, пункт 8б: с «Сакуры» (было с «Пляжного», как Испытания)
test('открывается с «Сакуры»; залы — по порядку; бой с отрядом I этажа', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  const me0 = (await call(1, 'me')).me;
  assert.equal(me0.abyss.open, false);
  assert.equal(me0.abyss.island, 3, 'остров открытия — «Сакура»');
  assert.equal(me0.abyss.stars, 0);
  assert.equal(me0.abyss.max, MAX_STARS);
  assert.equal((await call(1, 'abyss/start', { room: 1 })).ok, false);
  edit(1, (u) => { ready(u); u.stats.island = 2; strongTeam(u); });
  assert.equal((await call(1, 'me')).me.abyss.open, false, 'на «Неоновом городе» ещё закрыта');
  assert.equal((await call(1, 'abyss/start', { room: 1 })).error, 'Бездна откроется на острове «Сакура»');
  edit(1, (u) => { ready(u); strongTeam(u); });
  const v = (await call(1, 'abyss')).data;
  assert.equal(v.open, true);
  assert.equal(v.floors.length, ABYSS.floors.length);
  assert.equal(v.floors[0].rooms[0].open, true);
  assert.equal(v.floors[0].rooms[1].open, false, 'зал 2 закрыт, пока в зале 1 нет звезды');
  assert.ok(v.floors[0].rooms[0].parts[0].cards.length === 5);
  assert.equal(v.floors[0].rooms[0].parts[0].cb.length, 0);
  assert.ok(v.floors[2].rooms[0].parts[0].cb.every((c) => c.name && c.text && !c.text.includes('{0}')), 'кокблок — с именем и текстом');
  assert.equal(v.floors[3].rooms[2].parts[1].kind, 'boss');
  assert.match((await call(1, 'abyss/start', { room: 2 })).error, /закрыт/);
  assert.match((await call(1, 'abyss/start', { room: 13 })).error, /Нет такого зала/);
  const r = await call(1, 'abyss/start', { room: 1 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.abyss.n, 1);
  assert.equal(r.data.opp.kind, 'abyss');
  assert.equal(r.data.state.sides.B.units.length, 5);
  assert.ok(r.data.state.sides.B.units.every((x) => !(x.ab > 0)), 'на I этаже у отряда способностей нет');
  assert.match((await call(1, 'abyss/start', { room: 1 })).error, /закончи текущий бой/);
  const b = loadBattle(db, 1);
  assert.deepEqual(b.state.abyss.cb, []);
  assert.equal(b.state.abyss.seal.key, abyssWeek(db).seals[0].key);
});

test('победа: звёзды и награда только за новые; следующий зал открывается; «Лидеры» → «Бездна»', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  await call(2, 'me');
  edit(1, (u) => { ready(u); strongTeam(u); });
  const before = loadUser(db, 1);
  const start = await call(1, 'abyss/start', { room: 1 });
  const r = await finishWin(db, call, 1, start.data.id);
  assert.ok(r.ok, r.error);
  const res = r.data.result;
  assert.equal(res.win, true);
  assert.equal(res.abyss.mask, 7, 'быстро и без потерь — три звезды');
  const fl = ABYSS.floors[0];
  assert.equal(res.essence, fl.perStar.essence * 3);
  assert.equal(res.iskry, fl.perStar.iskry * 3);
  assert.equal(res.trophiesDelta, 0);
  const u = loadUser(db, 1);
  assert.equal(u.essence - (before.essence || 0), fl.perStar.essence * 3);
  assert.equal(u.trophies, before.trophies, 'трофеи не трогаются');
  assert.equal(u.stats.abyssWins, 1);
  assert.equal(u.stats.abyssBest, 3);
  const me = (await call(1, 'me')).me;
  assert.equal(me.abyss.stars, 3);
  assert.deepEqual(me.abyss.next, { n: 2, f: 0, stars: 0 });
  const v = (await call(1, 'abyss')).data;
  assert.equal(v.floors[0].rooms[1].open, true);
  assert.equal(v.floors[0].stars, 3);
  // забег этажа: дальше — зал 2, зал 1 снова — только после «Начать этаж заново»
  assert.equal(res.abyss.run.next, true);
  assert.equal(v.floors[0].runs[0].room, 2);
  assert.equal((await call(1, 'abyss/start', { room: 1 })).ok, false);
  assert.ok((await call(1, 'abyss/reset', { f: 0 })).ok);
  // ещё раз — звёзд не прибавилось, награды нет
  const again = await finishWin(db, call, 1, (await call(1, 'abyss/start', { room: 1 })).data.id);
  assert.equal(again.data.result.win, true);
  assert.equal(again.data.result.essence, 0);
  assert.equal(again.data.result.iskry, 0);
  // история боёв и топ недели
  const hist = (await call(1, 'battles/history')).data.items;
  assert.equal(hist[0].kind, 'abyss');
  assert.equal(hist[0].room, 1);
  assert.equal(hist[0].stars, 7);
  edit(2, (x) => { ready(x); strongTeam(x); });
  const lb = (await call(2, 'leaderboard', { kind: 'abyss' })).data;
  assert.equal(lb.kind, 'abyss');
  assert.equal(lb.top[0].id, 1);
  assert.equal(lb.top[0].value, 3);
  assert.equal(lb.me.place, 0);
  assert.equal((await call(1, 'leaderboard', { kind: 'abyss' })).data.me.place, 1);
});

test('звёзды: «быстро» — не дольше хода этажа, «без потерь» — упало не больше safe этажа; звезда — твоя до конца недели', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const now = Date.now(), wk = weekKey(now);
  const u = loadUser(db, 1);
  ready(u);
  const fl = ABYSS.floors[0], safe = safeOf(fl);
  let res = finishAbyss(u, fakeWin({ wk, n: 1, f: 0 }, { turns: fl.fast + 1, fallen: safe + 1 }), now);
  assert.equal(res.abyss.mask, 1);
  assert.equal(bits(u.abyss.stars[1]), 1);
  res = finishAbyss(u, fakeWin({ wk, n: 1, f: 0 }, { turns: fl.fast, fallen: safe + 1 }), now);
  assert.equal(res.abyss.mask, 3);
  assert.equal(res.abyss.fresh, 2, 'новая — только «быстро»');
  assert.equal(res.essence, fl.perStar.essence);
  res = finishAbyss(u, fakeWin({ wk, n: 1, f: 0 }, { turns: fl.fast + 3, fallen: safe }), now);
  assert.equal(res.abyss.room, 7, 'три звезды из разных боёв');
  res = finishAbyss(u, fakeWin({ wk, n: 1, f: 0 }, { turns: fl.fast + 3, fallen: 5 }), now);
  assert.equal(res.abyss.room, 7, 'худший бой звёзды не отнимает');
  assert.equal(res.essence, 0);
});

test('половины IV этажа: звезда — когда она есть в обеих; тянка второй половины в первой сбрасывает вторую', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const now = Date.now(), wk = weekKey(now);
  const u = loadUser(db, 1);
  ready(u);
  const X = ['a1', 'a2', 'a3', 'a4', 'a5'], Y = ['b1', 'b2', 'b3', 'b4', 'b5'], Z = ['b1', 'c2', 'c3', 'c4', 'c5'];
  const half = (h, ids, o) => fakeWin({ wk, n: 10, f: 3, parts: 2, h, ids }, o);
  let res = finishAbyss(u, half(0, X), now);
  assert.equal(res.abyss.room, 0, 'одна половина — звезды нет');
  assert.equal(res.essence, 0);
  res = finishAbyss(u, half(1, Y, { turns: 20 }), now);
  assert.equal(res.abyss.room, 5, 'победа и «без потерь» в обеих, «быстро» — только в первой');
  assert.equal(res.essence, ABYSS.floors[3].perStar.essence * 2);
  res = finishAbyss(u, half(0, Z), now);
  assert.equal(res.abyss.reset, 1, 'тянка b1 из второй половины пошла в первую — вторая сброшена');
  assert.deepEqual(u.abyss.halves[10][1], null);
  assert.equal(u.abyss.stars[10], 5, 'звёзды зала остаются');
  res = finishAbyss(u, half(1, ['d1', 'd2', 'd3', 'd4', 'd5']), now);
  assert.equal(res.abyss.room, 7, 'вторая — заново, без общих тянок: все три');
  // другая команда с худшим итогом прежний не заменяет
  finishAbyss(u, half(0, ['e1', 'e2', 'e3', 'e4', 'e5'], { turns: 20, fallen: 5 }), now);
  assert.equal(u.abyss.halves[10][0].m, 7);
  assert.deepEqual(u.abyss.halves[10][0].ids, Z);
});

test('сундук этажа — за 9 звёзд, раз в неделю; «Покорившая Бездну» — за все 36; «Гроза злодеев» — за злодея IV этажа', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const now = Date.now(), wk = weekKey(now);
  const u = loadUser(db, 1);
  ready(u);
  const tickets = u.tickets.verse;
  finishAbyss(u, fakeWin({ wk, n: 1, f: 0 }), now);
  finishAbyss(u, fakeWin({ wk, n: 2, f: 0 }), now);
  const res = finishAbyss(u, fakeWin({ wk, n: 3, f: 0, kind: 'boss' }), now);
  assert.equal(res.abyss.chest.f, 0);
  assert.equal(u.tickets.verse - tickets, ABYSS.floors[0].chest.ticketsVerse);
  assert.equal(finishAbyss(u, fakeWin({ wk, n: 3, f: 0, kind: 'boss' }), now).abyss.chest, undefined, 'второй раз сундука нет');
  // все этажи, кроме последнего зала
  for (let n = 4; n <= ROOMS; n++) {
    if (n === ROOMS) break;
    if (ABYSS.floors[floorOf(n)].halves) { u.abyss.stars[n] = 7; continue; }
    finishAbyss(u, fakeWin({ wk, n, f: floorOf(n) }), now);
  }
  assert.ok(!u.profile.titles.includes(ABYSS.title));
  u.abyss.halves[ROOMS] = [{ m: 7, ids: ['x1', 'x2', 'x3', 'x4', 'x5'] }, null];
  const last = finishAbyss(u, fakeWin({ wk, n: ROOMS, f: 3, parts: 2, h: 1, kind: 'boss', ids: ['y1', 'y2', 'y3', 'y4', 'y5'] }), now);
  assert.equal(last.abyss.total, MAX_STARS);
  assert.ok(u.profile.titles.includes(ABYSS.title));
  assert.ok(u.profile.titles.includes(ABYSS.bossTitle));
  assert.deepEqual(last.titles.sort(), [TITLES[ABYSS.title], TITLES[ABYSS.bossTitle]].sort());
  assert.equal(u.stats.abyssBest, MAX_STARS);
});

// все 36 звёзд недели t: первый зал — боем (неделя заводится), залы 2…11 — звёздами, последний — боем второй половины IV этажа
function fullWeek(u, t) {
  const wk = weekKey(t);
  finishAbyss(u, fakeWin({ wk, n: 1, f: 0 }), t);
  for (let n = 2; n < ROOMS; n++) u.abyss.stars[n] = 7;
  u.abyss.halves[ROOMS] = [{ m: 7, ids: ['x1', 'x2', 'x3', 'x4', 'x5'] }, null];
  return finishAbyss(u, fakeWin({ wk, n: ROOMS, f: floorOf(ROOMS), parts: 2, h: 1, kind: 'boss', ids: ['y1', 'y2', 'y3', 'y4', 'y5'] }), t);
}

// 06.12.2026, хозяин игры: «и давай сделаем чтоб опять же как в геншине, Покорившая бездну II and III за условно 4 прохождения
// бездны и так далее титулы»
test('ступени «Покорившей Бездну»: II–V — за 4, 8, 12 и 16 недель со всеми звёздами; неделя в счёте один раз; в окне титулов — только ближайшая', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const u = loadUser(db, 1);
  ready(u);
  assert.deepEqual(ABYSS.tiers.map(([k, n]) => [TITLES[k], n]),
    [['Покорившая Бездну II', 4], ['Покорившая Бездну III', 8], ['Покорившая Бездну IV', 12], ['Покорившая Бездну V', 16]]);
  const goal = () => titleGoals(u).filter((g) => /^abyss\d*$/.test(g.k)).map((g) => [g.k, g.have, g.need]);
  assert.deepEqual(goal(), [['abyss', 0, MAX_STARS]], 'до «Покорившей Бездну» ступеней в окне нет');
  const t0 = Date.now(), week = (k) => t0 + k * 7 * 86400e3;
  let r = fullWeek(u, week(0));
  assert.ok(r.titles.includes(TITLES[ABYSS.title]) && !r.titles.includes(TITLES.abyss2));
  assert.equal(u.stats.abyssClears, 1);
  assert.deepEqual(goal(), [['abyss2', 1, 4]]);
  finishAbyss(u, fakeWin({ wk: weekKey(week(0)), n: 1, f: 0 }), week(0));
  assert.equal(u.stats.abyssClears, 1, 'та же неделя ещё раз — в счёте одна');
  finishAbyss(u, fakeWin({ wk: weekKey(week(1)), n: 1, f: 0 }), week(1));
  assert.equal(u.stats.abyssClears, 1, 'неделя не со всеми звёздами — не в счёт');
  for (const k of [2, 3]) assert.equal(fullWeek(u, week(k)).titles, undefined);
  r = fullWeek(u, week(4));
  assert.equal(u.stats.abyssClears, 4);
  assert.deepEqual(r.titles, [TITLES.abyss2]);
  assert.equal(r.title, TITLES.abyss2, 'сцена «Новый титул» — по res.title');
  assert.deepEqual(goal(), [['abyss3', 4, 8]]);
  const got = [];
  for (let k = 5; k <= 16; k++) got.push(...(fullWeek(u, week(k)).titles || []));
  assert.equal(u.stats.abyssClears, 16);
  assert.deepEqual(got, [TITLES.abyss3, TITLES.abyss4, TITLES.abyss5], 'каждая ступень — один раз, по порядку');
  assert.deepEqual(goal(), [], 'все ступени взяты — в окне Бездны больше нет');
  // через игру: цель в окне титулов — с названием и без награды
  const v = loadUser(db, 1);
  v.profile.titles.push(ABYSS.title);
  v.stats.abyssClears = 5;
  saveUser(db, v);
  const me = (await call(1, 'me')).me;
  assert.deepEqual(me.titleGoals.filter((g) => /^abyss\d+$/.test(g.k)).map((g) => [g.k, g.name, g.have, g.need, g.reward]),
    [['abyss2', 'Покорившая Бездну II', 4, 4, null]], 'ступень без награды Бездна выдаёт сама — в итоге боя');
});

test('ступени «Покорившей Бездну»: у кого титул был до счётчика, одна неделя уже в счёте', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const u = loadUser(db, 1);
  ready(u);
  u.profile.titles.push(ABYSS.title);
  assert.equal(u.stats.abyssClears, undefined);
  assert.equal(clearsOf(u), 1);
  assert.deepEqual(titleGoals(u).filter((g) => g.k === 'abyss2').map((g) => [g.have, g.need]), [[1, 4]]);
  const r = fullWeek(u, Date.now());
  assert.equal(u.stats.abyssClears, 2);
  assert.ok(!(r.titles || []).some((t) => t.startsWith(TITLES[ABYSS.title])), 'титул был, до ступени II недель ещё мало');
});

test('бой, начатый на прошлой неделе: звёзд нет; опыт — если зал той недели его ещё не давал', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const now = Date.now(), wk0 = weekKey(now - 7 * 86400e3);
  const u = loadUser(db, 1);
  ready(u);
  // запись прошлой недели ещё не сменилась, зал 1 в ней не выигран — первая победа в нём (13.12.2026: опыт и очки пропуска —
  // только за первую победу в зале за неделю)
  u.abyss = { wk: wk0, stars: {}, halves: {}, chests: [], slotFor: {}, runs: {}, paid: [] };
  let res = finishAbyss(u, fakeWin({ wk: wk0, n: 1, f: 0 }), now);
  assert.equal(res.win, true);
  assert.equal(res.abyss.stale, true);
  assert.ok(res.xp > 0, 'первая победа в зале той недели — с опытом');
  assert.equal(res.essence, 0);
  res = finishAbyss(u, fakeWin({ wk: wk0, n: 1, f: 0 }), now);
  assert.equal(res.xp, 0, 'зал той недели уже давал опыт');
  // запись уже новой недели — что было на прошлой, не проверить: без опыта
  u.abyss = null;
  res = finishAbyss(u, fakeWin({ wk: wk0, n: 2, f: 0 }), now);
  assert.equal(res.abyss.stale, true);
  assert.equal(res.xp, 0);
});

test('печать «Не меньше 2 …»: тянок её стиля в команде — не меньше двух, остальные любые; слот запоминается под зал', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  const W = abyssWeek(db);
  // печать I этажа на эту неделю — «Не меньше 2 Милых» (05.12.2026, хозяин игры: «давай 2 из 5»; было «Только Милые»)
  const seal = ABYSS.seals.only.find((s) => s.style === 'cute');
  W.seals[0] = { key: 'only', ...seal };
  edit(1, (u) => {
    ready(u);
    const rest = strongTeam(u, (c) => c.style !== 'cute');
    const cute = POOL_ALL.filter((c) => c.style === 'cute').slice(0, 2).map((c) => c.id);
    for (const id of cute) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
    const one = [cute[0], ...rest.slice(0, 4)], two = [...cute, ...rest.slice(0, 3)];
    u.slots = [u.team, { ids: one, captain: one[1] }, { ids: two, captain: two[2] }, null, null];
  });
  assert.match((await call(1, 'abyss/start', { room: 1 })).error, /Не меньше 2 Милых/, 'без Милых — нельзя');
  assert.match((await call(1, 'abyss/start', { room: 1, slot: 1 })).error, /Не меньше 2 Милых/, 'одна Милая — нельзя');
  const r = await call(1, 'abyss/start', { room: 1, slot: 2 });
  assert.ok(r.ok, r.error);
  assert.equal(loadUser(db, 1).abyss.slotFor['1.0'], 2);
  forgetWeeks();
});

test('Испытания закрыты: бой Испытания не начинается', async () => {
  const { call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { ready(u); strongTeam(u); });
  assert.match((await call(1, 'trials/start', { step: 1 })).error, /Бездна/);
});

test('кокблоки в бою: все залы недели доигрываются ИИ за обе стороны без ошибок', () => {
  const now = Date.now();
  const seen = {};
  // приёмы, которые должны сработать хоть раз; недель — не меньше шести и, пока какой-то из них ни разу не попался, дальше (до 16):
  // за шесть недель приём может просто не выпасть
  const want = ['barrier', 'thrall', 'theft', 'brand', 'pest', 'charge', 'doom'];
  for (let k = 0; k < 16 && (k < 6 || !want.every((x) => seen[x] > 0)); k++) {
    const t = now + k * 7 * 86400e3;
    const W = makeWeek(weekKey(t), weekStart(t));
    for (const R of W.rooms) for (const p of R.parts) {
      const fl = ABYSS.floors[R.f];
      const mine = POOL_ALL.filter((c) => c.verse !== p.verse).slice(k * 5, k * 5 + 5).map((c) => ({ id: c.id, level: 60, stars: 6, alt: 0 }));
      const st = createBattle({ a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: p.name, team: p.team, captain: p.captain },
        seed: R.n * 101 + k, ...(p.trial ? { trial: p.trial } : {}), cells: 2, cellsB: fl.cells,
        abyss: { cb: p.cb, seal: W.seals[R.f], bond: p.bond || null, cut: bondCut(fl), moon: W.moon, theft: fl.theft, thrall: fl.thrall } });
      for (let i = 0; i < 400 && st.status === 'active'; i++) aiTurn(st, st.active);
      assert.equal(st.status, 'done', `зал ${R.n}: бой закончился`);
      for (const e of st.events) if (e.t === 'cb') seen[e.k] = (seen[e.k] || 0) + 1;
      st.events.length = 0;
    }
  }
  for (const k of want) assert.ok(seen[k] > 0, `приём «${ABYSS.cb[k].name}» срабатывал`);
  assert.ok(!seen.shift, 'Хамелеона больше нет');
});
