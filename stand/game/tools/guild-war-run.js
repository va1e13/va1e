// Прогон битв гильдий: отдельный сервер с отдельной базой, несколько гильдий, недели — за пару минут.
// node tools/guild-war-run.js [гильдий=8] [недель=2] [зерно=1]          (npm run guildwar:run)
//
// Среда — как у tools/trials-100.js. База — во временной папке (живая data/game.db не трогается). Сервер
// server/index.js — отдельным процессом на порту 8791 и без бота: все ключи из .env ему передаются пустыми. Часы
// сервера сдвигаются (tools/load-clock.js): понедельник → вторник 12:00 (начало битвы) → среда → четверг 12:00
// (итог) → пятница 12:00 (вторая битва) → воскресенье → следующий понедельник (сундук недели, лавка).
// Гильдии — разного размера (в том числе из двух человек — в битву не идёт) и разной силы; игроки ходят, как клиент,
// по HTTP: me → бои на арене (очки недели) → guild/war → guild/war/attack → ходы battle/act («авто»: ИИ с навыками)
// → guild/war/claim → guild/loot → guild/chest/claim → guild/shop/buy. Часть игроков не атакует, часть бросает
// атаку посреди боя; посреди битвы в гильдию вступает новичок. С 16.11.2026 ещё три сценария: часть игроков после
// создания не заходит вовсе (gone) — в первую неделю они ещё в составе битвы, со второй — нет, а гильдия, где
// заходивших осталось двое, в битву не идёт; за два часа до пятничной битвы глава исключает участника — гильдия
// начинает битву без него, и вернуться он может только через GUILD.rejoinSameDays дней; в конце — сколько раз
// гильдии доставалась та же соперница два окна подряд.
// Проверки: атак у участника не больше двух, по одному сопернику — не больше предела этой битвы (три у равных гильдий,
// у разных — по размерам), счёт по правилу «очки на участника состава» (у равных — сумма) и
// одинаков у обеих гильдий пары, итог сходится со счётом, брошенный бой доигран, опыт гильдии за победу, награда
// выдаётся один раз и только атаковавшим, вступивший после начала не атакует, сундук — по ступени и только от 20
// очков, покупка в лавке — раз в неделю; состав битвы — только заходившие за GUILD.war.activeDays дней; исключённый
// перед битвой не возвращается раньше срока; ошибок сервера нет.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const NG = Number(process.argv[2] || 8);
const WEEKS = Number(process.argv[3] || 2);
let seed = Number(process.argv[4] || 1);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const between = (a, b) => a + (b - a) * rnd();
const pick = (a) => a[Math.floor(rnd() * a.length)];
const PORT = Number(process.env.GUILDWAR_PORT || 8791);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.join(import.meta.dirname, '..');
const HOUR = 3600e3, DAY = 86400e3;

const { openDb, loadUser, saveUser } = await import('../server/db.js');
const { makeApi } = await import('../server/api.js');
const { CARD, POOL_ALL, ITEM_KINDS } = await import('../server/cards.js');
const { GUILD, ITEMS, weekStart } = await import('../server/config.js');
const { unlockCard, recalcPower, islandIndex } = await import('../server/game/user.js');
const { addGuildXp } = await import('../server/game/guild.js');
const { ensureSlots } = await import('../server/game/progress.js');
const { addItem } = await import('../server/game/items.js');
const W = GUILD.war, C = GUILD.chest;

// Часы этого процесса идут так же, как у сервера. Начало — понедельник 10:00 МСК через неделю от настоящего времени.
const realNow = Date.now.bind(Date);
const MON0 = weekStart(realNow()) + 7 * DAY;
let shift = MON0 + 10 * HOUR - realNow();
Date.now = () => realNow() + shift;

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-gwar-'));
const DB_FILE = path.join(DIR, 'game.db');

// ---------- гильдии и игроки ----------
// Сила гильдии — состав редкостей и уровень карт; размер — из списка (двое — в битву не идут)
// trophies — кубки участников: по ним сервер выбирает редкости ботов (как на арене), остров — для Испытаний и обмена
const KINDS = [
  { label: 'новички', rar: ['epic', 'rare', 'common', 'common', 'common'], lv: [6, 14], trophies: 150 },
  { label: 'середняки', rar: ['epic', 'epic', 'rare', 'rare', 'common'], lv: [18, 30], trophies: 800 },
  { label: 'сильные', rar: ['legendary', 'epic', 'epic', 'rare', 'rare'], lv: [30, 45], trophies: 1500 },
  { label: 'топ', rar: ['mythic', 'legendary', 'legendary', 'epic', 'epic'], lv: [45, 70], trophies: 3400 },
];
const SIZES = [5, 3, 8, 12, 4, 7, 2, 6, 10, 3, 9, 5];
// gone — после создания не заходит вовсе (бросил игру): последний в гильдиях от семи человек и двое из четырёх в
// гильдии на четверых (в ней остаётся двое заходивших — со второй недели она в битву не идёт)
const isGone = (n, i) => (n >= 7 && i === n - 1) || (n === 4 && i >= 2);
const alive = (g) => g.players.filter((p) => !p.gone);
const guilds = [];
let nextId = 1001;
for (let g = 0; g < NG; g++) {
  const kind = KINDS[g % KINDS.length], n = SIZES[g % SIZES.length];
  guilds.push({ name: `Гильдия ${g + 1}`, kind, players: Array.from({ length: n }, (_, i) => ({ id: nextId++, skip: rnd() < 0.08, drop: rnd() < 0.06, style: rnd() < 0.6 ? 'near' : 'weak', gone: isGone(n, i) })) });
}
const late = { id: nextId++ }; // вступит в гильдию посреди битвы
{
  const db = openDb(DB_FILE);
  const api = makeApi({ db, env: { DEV: '1' } });
  const inproc = async (id, name, body = {}) => { const r = await api.handle(name, { headers: { 'x-dev-user': String(id) } }, body); if (!r.ok) throw new Error(`${name}: ${r.error}`); return r; };
  const dress = (id, kind) => {
    const u = loadUser(db, id);
    const used = new Set();
    const ids = kind.rar.map((r) => { const list = POOL_ALL.filter((c) => c.rarity === r && !used.has(c.id)); const c = pick(list); used.add(c.id); return c.id; });
    ids.forEach((cid) => { const lv = Math.round(between(kind.lv[0], kind.lv[1])); Object.assign(unlockCard(u, cid), { lv, st: Math.max(1, Math.ceil(lv / 10)) }); });
    u.team = { ids, captain: ids[0] };
    ensureSlots(u);
    u.level = 12; u.iskry = 30000; u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; u.stats.battles = 10;
    u.trophies = kind.trophies + Math.round(between(-60, 60)); u.stats.best = u.trophies; u.stats.island = islandIndex(u.trophies);
    u.purchases.autoBattle = true; // ходят автобоем (ИИ с навыками)
    // у половины сильных — вещи на картах: в атаке они работают
    if (kind.rar.includes('legendary') && rnd() < 0.5) {
      for (const cid of ids) { const slots = ITEMS.slots[CARD[cid].rarity] || 0; if (!slots) continue; const k = pick(ITEM_KINDS); addItem(u, k, 1, 1); u.cards[cid].it = { [k]: 1 }; }
    }
    recalcPower(u);
    saveUser(db, u);
    return u;
  };
  for (const g of guilds) {
    for (const p of g.players) { await inproc(p.id, 'me'); const u = dress(p.id, g.kind); p.nick = u.nick; }
    const r = await inproc(g.players[0].id, 'guild/create', { name: g.name, emblem: 'star:pink' });
    g.id = r.data.created;
    for (const p of g.players.slice(1)) await inproc(p.id, 'guild/join', { id: g.id });
  }
  // у двух гильдий уровень повыше: третья — 3-й (два места лавки), четвёртая — 8-й (вся лавка, сундук богаче)
  if (guilds[2]) addGuildXp(db, guilds[2].id, null, GUILD.levels[2], MON0 - 8 * DAY);
  if (guilds[3]) addGuildXp(db, guilds[3].id, null, GUILD.levels[7], MON0 - 8 * DAY);
  await inproc(late.id, 'me');
  dress(late.id, KINDS[1]);
  db.close();
}

// ---------- сервер ----------
const fetchJson = async (name, headers, body) => {
  const res = await fetch(`${BASE}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, r: JSON.parse(text) };
};
try { await fetchJson('roster', {}, {}); console.error(`Порт ${PORT} уже занят другим сервером — останови его или задай GUILDWAR_PORT.`); process.exit(1); } catch {}
const envKeys = (() => {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => /^\s*([A-Z0-9_]+)\s*=/.exec(l)?.[1]).filter(Boolean);
})();
const childEnv = { ...process.env, ...Object.fromEntries(envKeys.map((k) => [k, ''])), // ничего из .env: ни токена, ни туннеля
  BOT_TOKEN: '', PORT: String(PORT), DB_PATH: DB_FILE, DEV: '1', GUEST: '0', CLOCK_SHIFT: String(shift) };
const child = fork(path.join(ROOT, 'server', 'index.js'), [], {
  cwd: ROOT, env: childEnv, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  execArgv: ['--disable-warning=ExperimentalWarning', '--import', pathToFileURL(path.join(ROOT, 'tools', 'load-clock.js')).href],
});
let serverLog = '';
child.stdout.on('data', (d) => { serverLog += d; });
child.stderr.on('data', (d) => { serverLog += d; });
let childDead = false;
child.on('exit', (code) => { childDead = true; if (code) console.error(`Сервер прогона упал (код ${code}):\n${serverLog.slice(-2000)}`); });
const stop = () => { if (!childDead) child.kill(); };
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });
const setClock = (t) => new Promise((resolve) => {
  shift = t - realNow();
  const on = (m) => { if (m && 'shift' in m) { child.off('message', on); resolve(); } };
  child.on('message', on);
  child.send({ shift });
});
for (let k = 0; ; k++) {
  if (childDead) process.exit(1);
  try { await fetchJson('roster', {}, {}); break; } catch {}
  if (k > 100) { console.error('Сервер прогона не запустился за 20 с'); stop(); process.exit(1); }
  await new Promise((r) => setTimeout(r, 200));
}

// ---------- запросы и учёт ----------
const LAT = {}, ERR5 = [], UNEXPECTED = [], CHECKS = [];
let requests = 0;
async function call(p, name, body = {}) {
  const t0 = performance.now();
  let out;
  try {
    const { status, r } = await fetchJson(name, { 'x-dev-user': String(p.id) }, body);
    out = r;
    if (status >= 500) ERR5.push({ player: p.id, name, status, error: r?.error });
  } catch (e) {
    out = { ok: false, error: `сеть: ${e.message}` };
    ERR5.push({ player: p.id, name, status: 0, error: e.message });
  }
  (LAT[name] ||= []).push(performance.now() - t0);
  requests++;
  if (out?.me) p.me = out.me;
  return out;
}
const check = (ok, what, detail = '') => { CHECKS.push({ ok: !!ok, what, detail }); return ok; };
const must = async (p, name, body) => { const r = await call(p, name, body); if (!r.ok) UNEXPECTED.push({ player: p.id, name, error: r.error }); return r; };

// довести бой до конца «авто»-ходами (ИИ с навыками); итог боя
async function playOut(p, b) {
  for (let k = 0; k < 90 && b && !b.result; k++) {
    const r = await call(p, 'battle/act', { battleId: b.id, action: { type: 'auto' } });
    if (!r.ok) { UNEXPECTED.push({ player: p.id, name: 'battle/act', error: r.error }); return null; }
    b = r.data;
  }
  return b?.result || null;
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
// счёт стороны, как в игре: очки на участника состава — сумма × k / (все атаки состава); у равных гильдий и у
// меньшей из двух это просто сумма (guild-war.js, sideScore). n — людей в составе стороны
const scoreOf = (list, k, n) => { const s = sum(list.filter((x) => x !== null)), all = W.attacks * n; return all > k ? Math.round((s * k) / all) : s; };
const pctl = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };

const STAT = { wars: [], attacks: [], rewards: [], chests: [], shop: 0, arena: 0 };
// Когда игроки созданы (это их последний запрос, если они больше не заходят) и кто в составе битвы, начавшейся в
// start: участники гильдии, заходившие за W.activeDays дней до него
const CREATED = MON0 + 10 * HOUR;
const rosterAt = (g, start) => g.players.filter((p) => !p.gone || !(W.activeDays > 0) || start - CREATED < W.activeDays * DAY);
// соперницы гильдии по окнам (null — боты) и исключённый перед битвой
const FOES = {}, OUT = {};

// ---------- шаги недели ----------
async function arenaDay(n) {
  for (const g of guilds) for (const p of alive(g)) {
    await call(p, 'me');
    for (let k = 0; k < n; k++) {
      const s = await call(p, 'battle/start');
      if (!s.ok) { UNEXPECTED.push({ player: p.id, name: 'battle/start', error: s.error }); break; }
      await playOut(p, s.data);
      STAT.arena++;
    }
  }
}

// каждый участник делает одну атаку (если остались); skip — не атакует вовсе, drop — бросает первую атаку
async function attackRound(round) {
  for (const g of guilds) for (const p of alive(g)) {
    if (p.skip) continue;
    const v = (await must(p, 'guild/war')).data;
    const w = v?.war;
    if (!w || !w.active || !w.me.in || w.me.left <= 0 || w.me.live) continue;
    const open = w.them.members.filter((x) => x.can);
    if (!open.length) continue;
    const mine = p.me?.power || 0;
    const t = p.style === 'weak' ? open.reduce((a, x) => (x.power < a.power ? x : a)) : open.reduce((a, x) => (Math.abs(x.power - mine) < Math.abs(a.power - mine) ? x : a));
    const a = await call(p, 'guild/war/attack', { to: t.id });
    if (!a.ok) { UNEXPECTED.push({ player: p.id, name: 'guild/war/attack', error: a.error }); continue; }
    if (p.drop && round === 0) { p.dropped = a.data.id; continue; } // закрыл игру посреди атаки
    const res = await playOut(p, a.data);
    if (res?.gwar) STAT.attacks.push({ ratio: t.power ? mine / t.power : 1, win: res.win, pts: res.gwar.pts, bot: !!t.bot });
    check(!!res?.gwar && res.trophiesDelta === 0, 'итог атаки: очки битвы, трофеи не меняются', `${p.id}: ${JSON.stringify(res)}`);
  }
}

async function finishWar(label, start) {
  // запрос любого игрока подводит итог
  await call(guilds[0].players[0], 'me');
  const views = new Map();
  for (const g of guilds) {
    const v = (await must(g.players[0], 'guild/war')).data;
    if (!v?.war || v.war.startsAt !== start) { check(rosterAt(g, start).length < W.minMembers, `${label}: без битвы только гильдия, где заходивших меньше трёх`, `${g.name}: ${rosterAt(g, start).length}`); continue; }
    views.set(g.id, v.war);
  }
  for (const g of guilds) {
    const w = views.get(g.id);
    if (!w) continue;
    check(!w.active && ['win', 'loss', 'draw'].includes(w.result), `${label}: битва закончена, итог есть`, `${g.name}: ${w.result}`);
    // состав — кто был в гильдии в начале и заходил за W.activeDays дней до него (вступивший посреди битвы — нет)
    const roster = rosterAt(g, start).filter((p) => p !== late || late.added);
    check(w.us.members.length === roster.length && roster.every((p) => w.us.members.some((m) => m.id === p.id)), `${label}: состав — участники, заходившие за ${W.activeDays} дн. до начала`, `${g.name}: в составе ${w.us.members.length}, ждали ${roster.length}`);
    (FOES[g.name] ||= []).push(w.them.bot ? null : w.them.name);
    const pts = w.us.members.flatMap((m) => m.pts);
    check(w.us.members.every((m) => m.pts.length <= W.attacks), `${label}: атак у участника не больше ${W.attacks}`, g.name);
    check(pts.every((x) => x !== null && x >= 0 && x <= 8), `${label}: все атаки досчитаны, очки от 0 до 8`, `${g.name}: ${pts.join()}`);
    // предел атак по одному сопернику — свой у каждой битвы: perTarget × наших / соперников, вверх (guild-war.js, targetLimit)
    const lim = Math.max(1, Math.ceil((W.perTarget * w.us.members.length) / w.them.members.length));
    check(w.limit === lim, `${label}: предел атак по сопернику — по размерам гильдий`, `${g.name}: ${w.limit} против ${lim}`);
    check(w.them.members.every((m) => m.hits <= lim), `${label}: по одному сопернику атак не больше предела`, `${g.name}: предел ${lim}`);
    const mine = scoreOf(pts, w.k, w.us.members.length);
    check(w.us.score === mine, `${label}: счёт — очки на участника состава`, `${g.name}: ${w.us.score} против ${mine}`);
    const exp = w.us.score > w.them.score ? 'win' : w.us.score < w.them.score ? 'loss' : 'draw';
    check(w.result === exp, `${label}: итог сходится со счётом`, `${g.name}: ${w.result} при ${w.us.score}:${w.them.score}`);
    if (!w.them.bot) {
      const other = [...views.values()].find((x) => x.id === w.id && x !== w);
      check(!!other && other.us.score === w.them.score && other.them.score === w.us.score, `${label}: у обеих гильдий пары счёт один`, g.name);
    }
    const avg = (list) => sum(list.map((m) => m.power)) / Math.max(1, list.length);
    STAT.wars.push({ label, name: g.name, n: w.us.members.length, m: w.them.members.length, ratio: avg(w.us.members) / Math.max(1, avg(w.them.members)),
      vs: w.them.name, bot: w.them.bot, a: w.us.score, b: w.them.score, k: w.k, result: w.result });
    // награды: атаковавшим — один раз; остальным — отказ
    for (const p of alive(g)) {
      const my = w.us.members.find((m) => m.id === p.id);
      const before = p.me;
      const r = await call(p, 'guild/war/claim');
      if (my && my.pts.length) {
        const R = w.result === 'loss' ? W.loss : W.win;
        const rw = r.data?.rewards?.[0];
        check(r.ok && rw && rw.tokens === R.tokens && rw.iskry === R.iskry && r.me.gtok === before.gtok + R.tokens && r.me.iskry === before.iskry + R.iskry,
          `${label}: награда атаковавшему — жетоны и искры по итогу`, `${p.id}: ${r.error || JSON.stringify(rw)}`);
        check(R.item < 1 || !!rw?.item, `${label}: за победу вещь — всегда`, String(p.id));
        if (rw) STAT.rewards.push({ tokens: rw.tokens, item: rw.item ? rw.item.q : 0, result: w.result });
        const again = await call(p, 'guild/war/claim');
        check(!again.ok, `${label}: вторая выдача награды — отказ`, String(p.id));
      } else check(!r.ok, `${label}: не атаковал — награды нет`, `${p.id}: ${JSON.stringify(r.data || r.error)}`);
    }
  }
  // брошенные бои доиграны: игрок больше не «в бою»
  for (const g of guilds) for (const p of g.players) {
    if (!p.dropped) continue;
    const cur = await call(p, 'battle/current');
    check(cur.ok && (cur.data === null || !!cur.data.result), `${label}: брошенная атака доиграна ИИ`, String(p.id));
    p.dropped = null;
  }
}

// «Карусель»: за два часа до пятничной битвы первой недели глава исключает участника. Гильдия начинает битву без
// него — вернуться в неё он может только через GUILD.rejoinSameDays дней после ухода (проверяется в oneWar и здесь).
async function carousel(start, week) {
  if (!(GUILD.rejoinSameDays > 0)) return;
  if (week === 0) {
    await setClock(start - 2 * HOUR);
    const g = guilds.find((x) => x.players.length >= 5 && alive(x).length === x.players.length);
    const p = g?.players.at(-1);
    if (!p) return;
    const r = await call(g.players[0], 'guild/kick', { user: p.id });
    if (check(r.ok, 'глава исключил участника за два часа до битвы', r.error)) { Object.assign(OUT, { g, p, at: Date.now() }); g.players.splice(g.players.indexOf(p), 1); }
  } else if (OUT.p && !OUT.back) {
    await setClock(OUT.at + GUILD.rejoinSameDays * DAY + 60e3);
    const r = await call(OUT.p, 'guild/join', { id: OUT.g.id });
    if (check(r.ok, `через ${GUILD.rejoinSameDays} дней после ухода исключённый возвращается в гильдию`, r.error)) { OUT.back = true; OUT.g.players.push(OUT.p); }
  }
}

async function oneWar(label, start) {
  await setClock(start + 5 * 60e3);
  // опыт гильдий до начала — чтобы проверить прибавку за победу
  await call(guilds[0].players[0], 'me');
  await attackRound(0);
  await setClock(start + 24 * HOUR);
  // посреди битвы в гильдию вступает новичок: в этой битве он не участвует
  if (!late.joined) {
    const g = guilds.find((x) => x.players.length < GUILD.max && x.players.length >= W.minMembers);
    const j = await call(late, 'guild/join', { id: g.id });
    if (check(j.ok, 'новичок вступил в гильдию посреди битвы', j.error)) {
      late.joined = g;
      const v = (await must(late, 'guild/war')).data.war;
      check(v && !v.me.in && v.me.left === 0, 'вступивший после начала — не в составе битвы');
      const a = await call(late, 'guild/war/attack', { to: v?.them.members[0].id });
      check(!a.ok, 'вступивший после начала атаковать не может', a.error);
    }
  }
  // сутки после исключения прошли, но гильдия начала битву без игрока: вернуться нельзя, карточка гильдии говорит почему
  if (OUT.p && !OUT.back) {
    const j = await call(OUT.p, 'guild/join', { id: OUT.g.id });
    const card = (await call(OUT.p, 'guild/view', { id: OUT.g.id })).data?.card;
    check(!j.ok && /начала битву без тебя/.test(String(j.error)) && /начала битву без тебя/.test(String(card?.block)), 'гильдия начала битву без исключённого — вернуться в неё пока нельзя', `${j.error} / ${card?.block}`);
  }
  await attackRound(1);
  const xp0 = new Map();
  for (const g of guilds) xp0.set(g.id, (await must(g.players[0], 'guild')).data.view.guild.xp);
  await setClock(start + W.hours * HOUR + 10 * 60e3);
  await finishWar(label, start);
  for (const g of guilds) {
    const w = STAT.wars.find((x) => x.label === label && x.name === g.name);
    if (!w) continue;
    const xp = (await must(g.players[0], 'guild')).data.view.guild.xp;
    check(xp - xp0.get(g.id) === (w.result === 'loss' ? 0 : GUILD.points.warWin), `${label}: опыт гильдии за победу или ничью — ${GUILD.points.warWin}, за поражение — 0`, `${g.name}: +${xp - xp0.get(g.id)} при ${w.result}`);
  }
  if (late.joined && !late.added) { late.joined.players.push(late); late.added = true; late.skip = false; late.drop = false; late.style = 'near'; }
}

async function mondayLoot(mon) {
  await setClock(mon + 10 * 60e3);
  const rich = (lv) => C.rich.reduce((k, r) => (lv >= r.level ? r.k : k), 1);
  for (const g of guilds) for (const p of alive(g)) {
    const v = (await must(p, 'guild/loot')).data;
    if (!v) continue;
    const last = v.chest.last;
    const r = await call(p, 'guild/chest/claim');
    if (last && !last.claimed) {
      const exp = Math.round(C.tokens[last.tier - 1] * rich(v.level));
      check(r.ok && r.data.chest.tokens === exp && last.mine >= C.minPoints && (last.tier >= C.itemFrom) === !!r.data.chest.item,
        'сундук недели: жетоны по ступени и уровню гильдии, вещь — с третьей ступени, своих очков не меньше 20', `${p.id}: ${r.error || JSON.stringify(r.data.chest)} при ${JSON.stringify(last)}`);
      STAT.chests.push({ tier: last.tier, tokens: exp, item: r.data?.chest?.item ? 1 : 0 });
      check(!(await call(p, 'guild/chest/claim')).ok, 'сундук недели: второй раз не открывается', String(p.id));
    } else check(!r.ok, 'сундук недели: без права на сундук — отказ', `${p.id}: ${JSON.stringify(r.data || r.error)}`);
    // лавка: купить всё открытое, на что хватает жетонов; второй раз то же место не продаётся
    const s = (await must(p, 'guild/loot')).data.shop;
    for (const pl of s.places) {
      const b = await call(p, 'guild/shop/buy', { i: pl.i });
      const can = pl.open && !pl.bought && (p.me?.gtok ?? 0) >= 0;
      if (b.ok) { STAT.shop++; check(pl.open && !pl.bought, 'лавка: продано только открытое и не купленное место', `${p.id}: место ${pl.i}`); check(!(await call(p, 'guild/shop/buy', { i: pl.i })).ok, 'лавка: одно место — одна покупка в неделю', String(p.id)); }
      else check(!can || /Не хватает жетонов/.test(b.error), 'лавка: отказ — только когда место закрыто, куплено или не хватает жетонов', `${p.id}: ${b.error}`);
    }
  }
}

// ---------- прогон ----------
const t0 = performance.now();
for (let w = 0; w < WEEKS; w++) {
  const mon = MON0 + w * 7 * DAY;
  await setClock(mon + 10 * HOUR);
  await arenaDay(3); // понедельник: бои на арене — очки недели и опыт гильдии
  await oneWar(`неделя ${w + 1}, вторник`, mon + DAY + 12 * HOUR);
  await arenaDay(2);
  await carousel(mon + 4 * DAY + 12 * HOUR, w);
  await oneWar(`неделя ${w + 1}, пятница`, mon + 4 * DAY + 12 * HOUR);
  await mondayLoot(mon + 7 * DAY);
}
const wall = (performance.now() - t0) / 1000;
stop();

// ---------- отчёт ----------
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
console.log(`Битвы гильдий: гильдий ${NG} (игроков ${sum(guilds.map((g) => g.players.length))}), недель ${WEEKS}, зерно ${process.argv[4] || 1} · запросов ${requests}, ${wall.toFixed(0)} с`);
console.log('Гильдии: ' + guilds.map((g) => `${g.name} — ${g.kind.label}, ${g.players.length} чел.`).join('; '));
for (const label of [...new Set(STAT.wars.map((x) => x.label))]) {
  console.log(`\n${label}:`);
  const seen = new Set();
  for (const x of STAT.wars.filter((y) => y.label === label)) {
    if (seen.has(x.name)) continue;
    seen.add(x.name); seen.add(x.vs);
    console.log(`  ${x.name} (${x.n} чел.) — ${x.vs} (${x.m} чел.${x.bot ? ', боты' : ''}): ${x.a} : ${x.b} · сила ×${x.ratio.toFixed(2)} · в зачёт ${x.k} атак · ${x.result === 'win' ? 'победа' : x.result === 'loss' ? 'поражение' : 'ничья'}`);
  }
}
const A = STAT.attacks;
console.log(`\nАтаки: ${A.length}, побед ${pct(A.filter((x) => x.win).length, A.length)}, очков за атаку в среднем ${(sum(A.map((x) => x.pts)) / Math.max(1, A.length)).toFixed(1)}`);
for (const [lo, hi, name] of [[0, 0.8, 'слабее соперника (сила < 0,8)'], [0.8, 1.2, 'ровня (0,8–1,2)'], [1.2, 99, 'сильнее соперника (> 1,2)']]) {
  const part = A.filter((x) => x.ratio >= lo && x.ratio < hi);
  console.log(`  ${name}: ${part.length} атак, побед ${pct(part.filter((x) => x.win).length, part.length)}, очков ${(sum(part.map((x) => x.pts)) / Math.max(1, part.length)).toFixed(1)}`);
}
// гильдия против гильдии при разном числе участников: кто побеждает — та, где людей больше?
{
  const real = STAT.wars.filter((x) => !x.bot && x.n > x.m);
  if (real.length) console.log(`Гильдия против гильдии, где участников больше: ${real.length} битв, побед большей — ${pct(real.filter((x) => x.result === 'win').length, real.length)} (сила большей к меньшей в среднем ×${(sum(real.map((x) => x.ratio)) / real.length).toFixed(2)})`);
}
{
  // соперницы подряд: сколько раз гильдии досталась та же настоящая гильдия, что и в прошлом окне
  let pairs = 0, same = 0;
  const kinds = [];
  for (const list of Object.values(FOES)) {
    list.forEach((x, i) => { if (i && x && list[i - 1]) { pairs++; if (x === list[i - 1]) same++; } });
    const real = list.filter(Boolean);
    if (real.length) kinds.push(new Set(real).size);
  }
  console.log(`Соперницы: битв с настоящей гильдией два окна подряд — ${pairs}, из них с той же самой — ${same} (${pct(same, pairs)}); разных соперниц у гильдии — в среднем ${(sum(kinds) / Math.max(1, kinds.length)).toFixed(1)}`);
  if (OUT.p) console.log(`Исключён перед битвой: игрок ${OUT.p.id} из «${OUT.g.name}» — ${OUT.back ? 'вернулся через ' + GUILD.rejoinSameDays + ' дн.' : 'ещё не вернулся'}`);
}
const vsBots = STAT.wars.filter((x) => x.bot);
console.log(`Против ботов: ${vsBots.length} битв из ${STAT.wars.length}, побед гильдий ${pct(vsBots.filter((x) => x.result === 'win').length, vsBots.length)}`);
const R = STAT.rewards;
console.log(`Награды за битвы: выдач ${R.length}, жетонов в среднем ${(sum(R.map((x) => x.tokens)) / Math.max(1, R.length)).toFixed(0)}, с вещью ${pct(R.filter((x) => x.item).length, R.length)} (из них +7% — ${pct(R.filter((x) => x.item === 2).length, R.filter((x) => x.item).length)})`);
console.log(`Сундуки недели: открыто ${STAT.chests.length}, по ступеням ${[1, 2, 3, 4, 5].map((t) => `${t}: ${STAT.chests.filter((x) => x.tier === t).length}`).join(', ')}, с вещью ${STAT.chests.filter((x) => x.item).length}`);
console.log(`Лавка: покупок ${STAT.shop} · боёв на арене ${STAT.arena}`);
const lat = (n) => (LAT[n] ? `${n} — ${pctl(LAT[n], 0.5).toFixed(1)} / ${pctl(LAT[n], 0.95).toFixed(1)} мс` : '');
console.log('Время ответа (половина / 95%): ' + ['me', 'guild/war', 'guild/war/attack', 'battle/act', 'guild/war/claim', 'guild/loot'].map(lat).filter(Boolean).join(' · '));
const bad = CHECKS.filter((c) => !c.ok);
console.log(`\nПроверки: ${CHECKS.length - bad.length} из ${CHECKS.length}`);
const byWhat = {};
for (const c of bad) (byWhat[c.what] ||= []).push(c.detail);
for (const [what, list] of Object.entries(byWhat)) console.log(`  ✖ ${what} — ${list.length} раз, например: ${list[0]}`);
if (UNEXPECTED.length) console.log(`Неожиданные отказы: ${UNEXPECTED.length}, например: ${JSON.stringify(UNEXPECTED.slice(0, 3))}`);
if (ERR5.length) console.log(`Ошибки сервера: ${ERR5.length}, например: ${JSON.stringify(ERR5.slice(0, 3))}`);
const srvErr = serverLog.split('\n').filter((l) => /error|ошибк|unhandled|exception/i.test(l) && !/ExperimentalWarning/.test(l));
if (srvErr.length) console.log(`В журнале сервера: ${srvErr.slice(0, 3).join(' | ')}`);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch {}
process.exit(bad.length || UNEXPECTED.length || ERR5.length || srvErr.length ? 1 : 0);
