// «Выбор карт» в дружеских боях гильдии: честен ли режим (16.11.2026, server/game/guild-duel.js).
//   npm run sim:draft               — 300 боёв на строку
//   npm run sim:draft -- --n=1000   — точнее (разброс доли побед при 300 боях — около ±3 п. п.)
// Двое в одной гильдии через настоящий API в памяти: вызов → общее поле → выбор по очереди → живой бой; за обоих
// ходит ИИ с навыками (как автобой), время подменено. Как берут тянки:
//   rnd   — наугад из того, что можно взять;
//   union — собирает союз верса: берёт тянку того верса, которого у него больше (три одного верса — прибавка в бою);
//   deny  — то же, но сначала забирает тянку, которой сопернику не хватает до союза;
//   think — взвешивает: союз верса (и можно ли его ещё добрать) и стиль против уже взятых соперником тянок, не
//           собирая всю команду одного стиля (16.11.2026: с одной Mythic у каждого такой игрок, выбирая вторым,
//           побеждал в 59% — последний выбор у второго, и стиль он подбирал против единственной Mythic соперника;
//           с двумя Mythic перевеса нет).
// Что смотреть: «первый выбор побеждает» при одинаковой игре — около 50%: очередь 1-2-2-2-2-1 не даёт перевеса ни
// первому, ни второму; тот, кто собирает союз, побеждает того, кто берёт наугад, — выбор значит.
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS, BATTLE, STYLES } from '../server/config.js';
import { CARD } from '../server/cards.js';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const N = Math.max(10, Number(arg('n', 300)) || 300);
const DR = GUILD.duel.draft;

const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;

const db = openDb(':memory:');
const api = makeApi({ db, env: { DEV: '1' } });
async function call(uid, name, body = {}) {
  try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
    if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
    throw e;
  }
}
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: ${r.error}`); return r.data; };

for (const id of [1, 2]) {
  must(await call(id, 'me'), 'me');
  const u = loadUser(db, id);
  u.level = TRADE.minLevel; u.iskry = 20000; u.trophies = ISLANDS[1].from; u.stats.island = 1;
  saveUser(db, u);
  must(await call(id, 'dev/grant', { autoBattle: true }), 'автобой');
}
const gid = must(await call(1, 'guild/create', { name: 'Проба', emblem: 'star:pink' }), 'гильдия').created;
must(await call(2, 'guild/join', { id: gid }), 'вступление');

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const verse = (id) => CARD[id].verse, rarity = (id) => CARD[id].rarity, style = (id) => CARD[id].style;
// что стороне можно взять: тянка на поле и редкость ещё не набрана
const free = (v, by) => {
  const have = (r) => v.picks.filter((x) => x.by === by && rarity(x.id) === r).length;
  return v.pool.filter((id) => !v.picks.some((x) => x.id === id) && have(rarity(id)) < v.take[rarity(id)]);
};
const countBy = (v, by) => { const n = {}; for (const p of v.picks) if (p.by === by) n[verse(p.id)] = (n[verse(p.id)] || 0) + 1; return n; };
// тянка того верса, которого у стороны больше всего (из тех, что ещё можно взять)
function unionPick(v, opts) {
  const n = countBy(v, 'me'), best = Math.max(0, ...opts.map((id) => n[verse(id)] || 0));
  return pick(opts.filter((id) => (n[verse(id)] || 0) === best));
}
const choose = {
  rnd: (v) => pick(free(v, 'me')),
  union: (v) => unionPick(v, free(v, 'me')),
  deny: (v) => {
    const mine = free(v, 'me'), theirs = new Set(free(v, 'opp')), n = countBy(v, 'opp');
    // сопернику до союза не хватает одной тянки — забрать её, если она нужна и мне по редкости
    const block = mine.filter((id) => theirs.has(id) && (n[verse(id)] || 0) === 2);
    return block.length ? pick(block) : unionPick(v, mine);
  },
  think: (v) => {
    const opts = free(v, 'me'), mine = v.picks.filter((p) => p.by === 'me').map((p) => p.id), opp = v.picks.filter((p) => p.by === 'opp').map((p) => p.id);
    const nV = countBy(v, 'me'), avail = {}, nS = {};
    for (const id of opts) avail[verse(id)] = (avail[verse(id)] || 0) + 1;
    for (const id of mine) nS[style(id)] = (nS[style(id)] || 0) + 1;
    const left = Object.values(v.take).reduce((n, x) => n + x, 0) - mine.length;
    const score = (id) => {
      const have = nV[verse(id)] || 0, need = Math.max(0, 3 - have);
      // союз: чем ближе к трём, тем ценнее — если до трёх ещё можно добрать из того, что мне доступно
      const u = have < 3 && need <= Math.min(left, avail[verse(id)] || 0) ? [20, 50, 110][have] : 0;
      // стиль: +1 за каждую тянку соперника, которую бьёт, −1 за каждую, которая бьёт её
      const t = opp.reduce((n, o) => n + (STYLES[style(id)].beats === style(o) ? 1 : STYLES[style(o)].beats === style(id) ? -1 : 0), 0);
      return u + t * 40 - (nS[style(id)] || 0) * 15;
    };
    let top = -Infinity, out = [];
    for (const id of opts) { const s = score(id); if (s > top) { top = s; out = [id]; } else if (s === top) out.push(id); }
    return pick(out);
  },
};
const union3 = (ids) => { const n = {}; for (const id of ids) n[verse(id)] = (n[verse(id)] || 0) + 1; return Math.max(...Object.values(n)) >= 3 ? 1 : 0; };

// один бой: игрок 1 зовёт, игрок 2 принимает; how — как берёт каждый. Возвращает, кто победил, кто выбирал первым,
// у кого был первый ход в бою и собрал ли каждый союз
async function game(how) {
  shift += 10e3; // вызов — сообщение в чате: не чаще 20 в минуту
  const id = must(await call(1, 'guild/duel/post', { mode: 'draft' }), 'вызов').duels[0].id;
  let v = must(await call(2, 'guild/duel/join', { id }), 'принять').draft;
  const firstPick = v.first === 'me' ? 2 : 1;
  let b = null;
  for (let k = 0; k < 40 && !b; k++) for (const p of [1, 2]) {
    const w = must(await call(p, 'guild/duel/wait'), 'поле');
    if (w.state === 'battle') { b = w; break; }
    v = w.draft;
    if (v.turn !== 'me') continue;
    const r = must(await call(p, 'guild/duel/pick', { id: choose[how[p]](v), n: v.picks.length }), 'взять');
    if (r.battle) { b = must(await call(1, 'guild/duel/wait'), 'бой'); break; }
  }
  if (!b?.battle) throw new Error('бой не начался');
  if (b.battle.pvp !== true) throw new Error('не тот бой');
  const bt = (await call(1, 'guild/duel/wait')).data.battle; // глазами игрока 1: он — сторона A
  const firstMove = bt.state.active === 'A' ? 1 : 2;
  const un = { 1: union3(bt.state.sides.A.units.map((u) => u.id)), 2: union3(bt.state.sides.B.units.map((u) => u.id)) };
  for (let k = 0; k < 400; k++) {
    const p = 1 + (k % 2);
    const r = await call(p, 'battle/act', { battleId: bt.id, action: { type: 'auto' } });
    if (r.ok && r.data.result) return { win: r.data.result.win ? p : 3 - p, firstPick, firstMove, un, turns: r.data.state.turn };
  }
  throw new Error('бой не доигран');
}

const pct = (a, b) => (b ? `${(a / b * 100).toFixed(1)}%` : '—');
console.log(`«Выбор карт»: ${N} боёв на строку; поле ${Object.values(DR.pool).reduce((a, n) => a + n, 0)} тянок, каждый берёт ${Object.entries(DR.take).map(([r, n]) => `${n} ${r}`).join(', ')}; очередь ${DR.order.join('-')}, первым выбирает: ${DR.first}; союз трёх одного верса +${Math.round(BATTLE.union3 * 100)}%\n`);
console.log('позвал  принял   позвавший побеждает   первый выбор побеждает   первый ход в бою побеждает   союз у позвавшего / принявшего   ходов');
const t0 = real();
const only = arg('only', '');
const ROWS = [['rnd', 'rnd'], ['union', 'union'], ['deny', 'deny'], ['think', 'think'], ['union', 'rnd'], ['rnd', 'union'], ['deny', 'union'], ['union', 'deny'], ['think', 'union'], ['union', 'think']];
for (const [a, b] of ROWS.filter(([x, y]) => !only || only.split(',').includes(`${x}-${y}`))) {
  let won = 0, pickWon = 0, moveWon = 0, turns = 0, u1 = 0, u2 = 0;
  for (let k = 0; k < N; k++) {
    const g = await game({ 1: a, 2: b });
    if (g.win === 1) won++;
    if (g.win === g.firstPick) pickWon++;
    if (g.win === g.firstMove) moveWon++;
    u1 += g.un[1]; u2 += g.un[2];
    turns += g.turns;
  }
  console.log(`${a.padEnd(7)} ${b.padEnd(8)} ${pct(won, N).padStart(11)} ${pct(pickWon, N).padStart(24)} ${pct(moveWon, N).padStart(26)} ${(pct(u1, N) + ' / ' + pct(u2, N)).padStart(31)} ${(turns / N).toFixed(1).padStart(8)}`);
}
console.log(`\nготово за ${((real() - t0) / 1000).toFixed(0)} с`);
