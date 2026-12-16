// Прогон Испытаний на 100 игроков: отдельный сервер с отдельной базой, неделя боссов за несколько минут.
// node tools/trials-100.js [игроков=100] [дней=7] [зерно=1]          (npm run trials:100)
//
// Среда. База — во временной папке (живая data/game.db не трогается). Сервер server/index.js — отдельным процессом
// на порту 8790 и без бота: все ключи из .env ему передаются пустыми (токен, туннель, владелец). Часы сервера
// сдвигаются по дням (tools/load-clock.js: Date.now() = настоящее время + сдвиг), так за прогон проходит неделя:
// понедельник 09.11.2026 — Дофламинго, дальше боссы по кругу (config BOSSES: день d — BOSSES[d % 9]).
// Игроки — четыре типа: новички, середнячки, активные, киты (свои карты, уровни, звёзды; у сильных — Преображение).
// Каждый день все заходят одновременно и играют, как клиент, по HTTP: me → trials → команда из слота под правило
// (нет подходящей — собирают в свободный слот, как кнопка «Собрать … в слот N») → trials/start → ходы по одному
// battle/act (ход выбирает тот же ИИ, что у сервера; слабые иногда заканчивают ход раньше, часть жмёт «авто»).
// Ступень — самая высокая открытая, на которую игроку хватает смелости по силе; два поражения подряд — ступенью ниже.
// Отчёт: победы по ступеням, боссам, типам и силе, награды, энергия, ошибки, время ответа, память, размер базы.
// Проверки: трофеи и основная команда не меняются, награды сходятся с итогами боёв, побед в день не больше 3,
// после TRIALS.losses поражений за день бой не начинается, осколок Mythic с V ступени — не больше одного в неделю,
// двойной старт, чужая команда под правило, закрытая ступень, старт без энергии, чужой бой, двойной ход.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

// Испытания с 03.12.2026 закрыты Бездной (server/api.js: trials/start при ABYSS.on — отказ): прогонять нечего. Вернуть Испытания —
// ABYSS.on = false в server/config.js; Бездну проверяют npm test (test/abyss.test.js) и npm run sim:abyss.
const { ABYSS: ABYSS_CFG } = await import('../server/config.js');
if (ABYSS_CFG.on) {
  console.log('Испытания закрыты Бездной (ABYSS.on в server/config.js): прогонять нечего. Бездна — npm test и npm run sim:abyss.');
  process.exit(0);
}

const N = Number(process.argv[2] || 100);
const DAYS = Number(process.argv[3] || 7);
let seed = Number(process.argv[4] || 1);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const between = (a, b) => a + (b - a) * rnd();
const PORT = Number(process.env.TRIALS_PORT || 8790);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.join(import.meta.dirname, '..');
const HOUR = 3600e3, DAY = 86400e3;
const DAY0 = Date.UTC(2026, 10, 9, -3); // 00:00 МСК, понедельник 09.11.2026 — день Дофламинго (первый в BOSSES)

// Часы этого процесса идут так же, как у сервера: сдвиг ставится перед каждым днём (10:00 МСК этого дня).
const realNow = Date.now.bind(Date);
let shift = DAY0 + 10 * HOUR - realNow();
Date.now = () => realNow() + shift;

const { openDb, loadUser, saveUser } = await import('../server/db.js');
const { makeApi } = await import('../server/api.js');
const { CARD, POOL_ALL, beauty } = await import('../server/cards.js');
const { BOSSES, TRIALS, TITLES, TITLE_REWARDS, levelReward } = await import('../server/config.js');
const bossOfDay = (d) => BOSSES[d % BOSSES.length];
const { bestPlan } = await import('../server/game/ai.js');
const { ensureSlots } = await import('../server/game/progress.js');
const { recalcPower } = await import('../server/game/user.js');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-trials-'));
const DB_FILE = path.join(DIR, 'game.db');
const RAR = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const STEP_R = ['I', 'II', 'III', 'IV', 'V'];
const DAY_NAME = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

// ---------- игроки ----------
// cards — сколько карт каждой редкости (дробь — шанс на ещё одну), lv — уровни лучших карт, err — шанс закончить
// ход раньше времени (ошибка), auto — доля тех, кто жмёт «авто», budget — боёв в день, bold — с какой долей силы
// от ориентира игрок идёт на ступень (меньше 1 — рискует).
const TIERS = {
  novice: { label: 'новички', share: 0.30, cards: [9, 4, 1.3, 0, 0], lv: [4, 14], island: 1, err: 0.12, auto: 0.3, budget: 5, bold: [0.8, 1.1] },
  mid: { label: 'середнячки', share: 0.35, cards: [12, 8, 5, 1.5, 0.3], lv: [15, 35], island: 2, err: 0.08, auto: 0.25, budget: 7, bold: [0.8, 1.1] },
  active: { label: 'активные', share: 0.25, cards: [15, 12, 10, 4, 2], lv: [35, 62], island: 4, err: 0.04, auto: 0.15, budget: 8, bold: [0.85, 1.15] },
  whale: { label: 'киты', share: 0.10, cards: [18, 15, 14, 8, 5], lv: [55, 90], island: 6, err: 0.03, auto: 0.1, budget: 8, bold: [0.9, 1.2] },
};
const LV_K = { common: 0.5, rare: 0.7, epic: 0.9, legendary: 1, mythic: 1 };

function makeCards(t) {
  const cards = {};
  RAR.forEach((r, ri) => {
    let n = Math.floor(t.cards[ri]);
    if (rnd() < t.cards[ri] - n) n++;
    const pool = POOL_ALL.filter((c) => c.rarity === r && !c.special);
    for (let k = 0; k < n && pool.length; k++) {
      const c = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      const lv = Math.max(1, Math.min(100, Math.round(between(t.lv[0], t.lv[1]) * LV_K[r] * between(0.85, 1.05))));
      cards[c.id] = { s: 0, u: 1, st: Math.max(1, Math.min(10, Math.ceil(lv / 10))), lv };
    }
  });
  return cards;
}
const cardBeauty = (cards, id) => beauty(CARD[id], cards[id].lv, cards[id].st);
const capOf = (ids) => [...ids].sort((a, b) => RAR.indexOf(CARD[b].rarity) - RAR.indexOf(CARD[a].rarity))[0];

const players = [];
{
  let id = 7001;
  for (const [tier, t] of Object.entries(TIERS)) {
    const n = Math.round(N * t.share);
    for (let k = 0; k < n && players.length < N; k++) {
      players.push({ id: id++, tier, t, auto: rnd() < t.auto, bold: between(...t.bold), me: null,
        got: { essence: 0, iskry: 0, shards: 0, queenShards: [], titles: 0 }, winsByDay: {}, open: 1, log: [] });
    }
  }
  while (players.length < N) players.push({ ...players[players.length - 1], id: id++, me: null, got: { essence: 0, iskry: 0, shards: 0, queenShards: [], titles: 0 }, winsByDay: {}, open: 1, log: [] });
}

// ---------- среда: база и сервер ----------
const ISKRY0 = 500;
{
  const db = openDb(DB_FILE);
  const api = makeApi({ db, env: { DEV: '1' } });
  for (const p of players) {
    await api.handle('me', { headers: { 'x-dev-user': String(p.id) } }, {});
    const u = loadUser(db, p.id);
    u.cards = makeCards(p.t);
    const ids = Object.keys(u.cards).sort((a, b) => cardBeauty(u.cards, b) - cardBeauty(u.cards, a)).slice(0, 5);
    u.team = { ids, captain: capOf(ids) };
    delete u.slots; u.mainSlot = 0;
    ensureSlots(u);
    u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
    u.stats.island = p.t.island;
    u.iskry = ISKRY0; u.essence = 0;
    u.purchases.autoBattle = true; // ходят автобоем (ИИ с навыками): без стартового набора есть только автоход
    delete u.trials;
    recalcPower(u);
    saveUser(db, u);
    Object.assign(p, { power0: u.power, trophies0: u.trophies, team0: ids.join(), cards0: Object.keys(u.cards).length, level0: u.level, titles0: [...u.profile.titles] });
  }
  db.close();
}

const fetchJson = async (name, headers, body) => {
  const res = await fetch(`${BASE}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, bytes: text.length, r: JSON.parse(text) };
};
try { await fetchJson('roster', {}, {}); console.error(`Порт ${PORT} уже занят другим сервером — останови его или задай TRIALS_PORT.`); process.exit(1); } catch {}

const envKeys = (() => {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => /^\s*([A-Z0-9_]+)\s*=/.exec(l)?.[1]).filter(Boolean);
})();
const childEnv = { ...process.env, ...Object.fromEntries(envKeys.map((k) => [k, ''])), // ничего из .env: ни токена, ни туннеля
  BOT_TOKEN: '', PORT: String(PORT), DB_PATH: DB_FILE, DEV: '1', GUEST: '0', CLOCK_SHIFT: String(shift) };
const child = fork(path.join(ROOT, 'server', 'index.js'), [], {
  cwd: ROOT, env: childEnv, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  execArgv: ['--disable-warning=ExperimentalWarning', '--expose-gc', '--import', pathToFileURL(path.join(ROOT, 'tools', 'load-clock.js')).href],
});
let serverLog = '';
child.stdout.on('data', (d) => { serverLog += d; });
child.stderr.on('data', (d) => { serverLog += d; });
let childDead = false;
child.on('exit', (code) => { childDead = true; if (code) console.error(`Сервер прогона упал (код ${code}):\n${serverLog.slice(-2000)}`); });
const stop = () => { if (!childDead) child.kill(); };
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });

const ipcMsg = (msg, key) => new Promise((resolve) => {
  const on = (m) => { if (m && key in m) { child.off('message', on); resolve(m); } };
  child.on('message', on);
  child.send(msg);
});
const ipc = async (msg, key) => (await ipcMsg(msg, key))[key];
for (let k = 0; ; k++) {
  if (childDead) process.exit(1);
  try { await fetchJson('roster', {}, {}); break; } catch {}
  if (k > 100) { console.error('Сервер прогона не запустился за 20 с'); stop(); process.exit(1); }
  await new Promise((r) => setTimeout(r, 200));
}

// ---------- запросы и учёт ----------
const LAT = {}, BYTES = {}, ERR5 = [], UNEXPECTED = [], CHECKS = [];
let requests = 0;
async function call(p, name, body = {}) {
  const t0 = performance.now();
  let out;
  try {
    const { status, bytes, r } = await fetchJson(name, { 'x-dev-user': String(p.id) }, body);
    out = r;
    (BYTES[name] ||= []).push(bytes);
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
const unexpected = (p, name, error) => { UNEXPECTED.push({ player: p.id, tier: p.tier, name, error }); };

const fits = (rule, id) => (rule.kind === 'only' ? CARD[id]?.style === rule.style : rule.kind === 'noMythic' ? CARD[id]?.rarity !== 'mythic' : true);
const restricted = (rule) => rule.kind === 'only' || rule.kind === 'noMythic';

// ---------- статистика ----------
const S = {
  fights: [], // { d, tier, step, ratio, win, reason, turns, queenLeft }
  days: Array.from({ length: DAYS }, () => ({ played: 0, noTeam: { novice: 0, mid: 0, active: 0, whale: 0 }, built: 0, wall: 0, requests: 0, memStart: 0, memEnd: 0 })),
};

// Команда на сегодня — как на экране Испытаний: запомненный под правило слот, основная, первый подходящий,
// иначе сильнейшие из подходящих — в свободный слот (основная команда не меняется).
async function chooseSlot(p, v, d) {
  const rule = v.queen.rule, me = p.me;
  const slots = me.slots, main = me.mainSlot ?? 0;
  const ok = slots.map((t) => !!t && t.ok !== false && t.ids.every((id) => fits(rule, id)));
  const sel = v.slot !== null && v.slot !== undefined && ok[v.slot] ? v.slot : ok[main] ? main : ok.findIndex(Boolean);
  if (sel >= 0) return { slot: sel, power: slots[sel].power, remembered: sel === v.slot };
  const own = Object.entries(me.cards).filter(([id, e]) => e.unlocked && CARD[id] && fits(rule, id))
    .sort((a, b) => b[1].stats.beauty - a[1].stats.beauty).slice(0, 5).map(([id]) => id);
  if (own.length < 5) return null;
  let free = slots.findIndex((t, i) => !t && i !== main);
  if (free < 0) free = slots.length - 1 === main ? slots.length - 2 : slots.length - 1;
  const r = await call(p, 'team/slot', { slot: free, ids: own, captain: capOf(own) });
  if (!r.ok) { unexpected(p, 'team/slot', r.error); return null; }
  S.days[d].built++;
  return { slot: free, power: r.me.slots[free].power, built: true };
}

// Один бой: ходы по одному, как клиент; выбор — ИИ сервера (bestPlan), с ошибками по типу игрока.
async function fight(p, d, step, slot, power, opts = {}) {
  const r = opts.started || await call(p, 'trials/start', { step, slot });
  if (!r.ok) { unexpected(p, 'trials/start', r.error); return null; }
  let b = r.data;
  let doubled = false;
  for (let guard = 0; !b.result && guard < 400; guard++) {
    let action;
    if (p.auto) action = { type: 'auto' };
    else if (rnd() < p.t.err) action = { type: 'end' };
    else {
      const a = bestPlan(b.state, 'A')[0];
      action = a ? { type: a.type, u: a.u, target: a.target, reserve: a.reserve } : { type: 'end' };
    }
    let rr;
    if (opts.doubleAct && !doubled && action.type === 'attack') { // двойное нажатие: тот же ход двумя запросами сразу
      doubled = true;
      const [x, y] = await Promise.all([call(p, 'battle/act', { battleId: b.id, action }), call(p, 'battle/act', { battleId: b.id, action })]);
      check(x.ok && (y.ok || /уже|Вдохновени|не может|нельзя|ход|не найден/i.test(y.error || '')), 'двойной ход: второй запрос не ломает бой', y.error || 'оба прошли');
      rr = y.ok ? y : x;
    } else rr = await call(p, 'battle/act', { battleId: b.id, action });
    if (!rr.ok) {
      unexpected(p, `battle/act ${action.type}`, rr.error);
      rr = await call(p, 'battle/act', { battleId: b.id, action: { type: 'auto' } });
      if (!rr.ok) { unexpected(p, 'battle/act auto', rr.error); return null; }
    }
    b = rr.data;
  }
  const res = b.result;
  if (!res) { unexpected(p, 'бой', 'не закончился за 400 действий'); return null; }
  const q = b.state.sides.B.units[0];
  S.fights.push({ d, tier: p.tier, step, ratio: power / TRIALS.steps[step - 1].power, win: res.win, reason: res.reason,
    turns: b.state.turn, queenLeft: q.hp / q.maxHp });
  if (res.win) {
    p.winsByDay[d] = (p.winsByDay[d] || 0) + 1;
    p.got.essence += res.essence || 0;
    p.got.iskry += res.iskry || 0;
    if (res.shard) p.got.shards++;
    if (res.queenShard) p.got.queenShards.push({ d, id: res.queenShard.id, step });
    if (res.title) p.got.titles++;
    if (res.opened) p.open = res.opened;
  }
  return res;
}

async function playDay(p, d) {
  await call(p, 'me');
  const tv = await call(p, 'trials');
  const v = tv.data;
  if (!v?.open) { unexpected(p, 'trials', 'Испытания закрыты'); return; }
  const probe = PROBES.get(p.id);
  // проба: основная команда под чужое правило (чт — «Только Милые»)
  if (probe === 'rule' && restricted(v.queen.rule) && !p.me.team.ids.every((id) => fits(v.queen.rule, id))) {
    const r = await call(p, 'trials/start', { step: 1, slot: p.me.mainSlot ?? 0 });
    check(!r.ok && /Правило/.test(r.error || ''), `${DAY_NAME[d]}: команда не под правило не пускается`, r.error || 'пустило');
    PROBES.delete(p.id);
  }
  p.open = v.steps.filter((s) => s.open).length;
  const pick = await chooseSlot(p, v, d);
  if (!pick) { S.days[d].noTeam[p.tier]++; return; }
  const rk = v.queen.rule.kind === 'only' ? `only-${v.queen.rule.style}` : v.queen.rule.kind;
  if (restricted(v.queen.rule)) {
    // через неделю то же правило: собранный тогда слот предлагается сам
    if (p.builtFor?.[rk] !== undefined) check(!pick.built && pick.slot === p.builtFor[rk], 'слот под правило запомнился через неделю', `игрок ${p.id}: слот ${pick.slot}, собирал ${p.builtFor[rk]}`);
    if (pick.built) (p.builtFor ||= {})[rk] = pick.slot;
  }
  S.days[d].played++;
  if (probe === 'closed' && d === 0) {
    const r = await call(p, 'trials/start', { step: 5, slot: pick.slot });
    check(!r.ok && /закрыта/.test(r.error || ''), 'закрытая ступень не пускается', r.error || 'пустило');
    const w = await call(p, 'battle/act', { battleId: 'нет-такого', action: { type: 'end' } });
    check(!w.ok && /не найден/.test(w.error || ''), 'чужой или выдуманный бой не принимается', w.error || 'принял');
  }
  let energy = v.energy.left;
  let losses = v.losses ? v.losses.left : Infinity; // поражений в день — не больше TRIALS.losses (с 11.11.2026)
  const stepOk = (n) => n <= p.open && pick.power >= TRIALS.steps[n - 1].power * p.bold;
  let step = 1;
  for (let n = 1; n <= TRIALS.steps.length; n++) if (stepOk(n)) step = n;
  let lossRow = 0, tries = 0;
  while (energy > 0 && losses > 0 && tries < p.t.budget) {
    tries++;
    let started = null;
    if (probe === 'double' && d === 0 && tries === 1) { // два «В бой» сразу: бой должен начаться один
      const [x, y] = await Promise.all([call(p, 'trials/start', { step, slot: pick.slot }), call(p, 'trials/start', { step, slot: pick.slot })]);
      check([x, y].filter((z) => z.ok).length === 1, 'двойной старт: начинается один бой', [x.error, y.error].filter(Boolean).join(' / ') || 'оба начались');
      started = x.ok ? x : y.ok ? y : null;
      if (!started) break;
    }
    const res = await fight(p, d, step, pick.slot, pick.power, { started, doubleAct: probe === 'double' && d === 0 && tries === 2 });
    if (!res) break;
    if (res.win) {
      energy = res.energy;
      lossRow = 0;
      if (step < TRIALS.steps.length && stepOk(step + 1)) step++;
    } else {
      losses = res.lossesLeft ?? losses - 1;
      if (++lossRow >= 2 && step > 1) { step--; lossRow = 0; }
    }
  }
  if (losses === 0 && energy > 0 && !S.lossChecked) {
    S.lossChecked = true;
    const r = await call(p, 'trials/start', { step: 1, slot: pick.slot });
    check(!r.ok && /Попытки/.test(r.error || ''), `после ${TRIALS.losses} поражений за день бой не начинается`, r.error || 'пустило');
  }
  if (energy === 0 && (probe === 'energy' || PROBES.get(p.id) === 'energy') && !p.energyChecked) {
    p.energyChecked = true;
    const r = await call(p, 'trials/start', { step: 1, slot: pick.slot });
    check(!r.ok && /Энергия/.test(r.error || ''), 'без энергии бой не начинается', r.error || 'пустило');
  }
}

// пробы — по одному игроку на каждую
const PROBES = new Map();
{
  const byTier = (t) => players.filter((p) => p.tier === t);
  PROBES.set(byTier('mid')[0]?.id, 'double');
  PROBES.set(byTier('novice')[0]?.id, 'closed');
  PROBES.set(byTier('whale')[0]?.id, 'energy');
  for (const p of byTier('active').slice(0, 3)) PROBES.set(p.id, 'rule');
}

// ---------- прогон ----------
const tStart = performance.now();
console.log(`Среда: сервер ${BASE}, база ${DB_FILE}`);
console.log(`Игроков ${players.length}: ${Object.entries(TIERS).map(([k, t]) => `${t.label} ${players.filter((p) => p.tier === k).length}`).join(', ')}; дней ${DAYS}`);
for (let d = 0; d < DAYS; d++) {
  shift = DAY0 + d * DAY + 10 * HOUR - realNow();
  await ipc({ shift }, 'shift');
  S.days[d].memStart = await ipc({ mem: true }, 'mem');
  const t0 = performance.now(), r0 = requests;
  await Promise.all(players.map((p) => playDay(p, d)));
  S.days[d].wall = performance.now() - t0;
  S.days[d].requests = requests - r0;
  S.days[d].memEnd = await ipc({ mem: true }, 'mem');
  const m = await ipcMsg({ mem: true, gc: true }, 'mem'); // после сборки мусора: что держится на самом деле
  S.days[d].rssGc = m.mem; S.days[d].heapGc = m.heap; S.days[d].extGc = m.ext;
  const f = S.fights.filter((x) => x.d === d);
  const q = bossOfDay(d);
  console.log(`  ${DAY_NAME[d % 7]} ${q.name.padEnd(10)} боёв ${String(f.length).padStart(4)}, побед ${String(f.filter((x) => x.win).length).padStart(4)}, ${(S.days[d].wall / 1000).toFixed(1)} с`);
}

// ---------- итоговые проверки по ответу me ----------
for (const p of players) {
  const r = await call(p, 'me');
  const me = r.me;
  check(me.trophies === p.trophies0, 'трофеи от Испытаний не меняются', `игрок ${p.id}: ${p.trophies0} → ${me.trophies}`);
  check(me.team.ids.join() === p.team0, 'основная команда не меняется', `игрок ${p.id}`);
  // Искры и эссенцию за эти дни дают не только победы (20.11.2026: сверка падала у всех 100 игроков): с 17.11.2026 — каждый
  // новый уровень аккаунта (levelReward: опыт идёт и за бои Испытаний), с 18.11.2026 — титулы за игру (TITLE_REWARDS,
  // checkTitles после каждого запроса; собранная здесь коллекция сразу даёт часть из них). Их награды входят в сверку.
  let lvIskry = 0;
  for (let L = p.level0 + 1; L <= me.level; L++) lvIskry += levelReward(L)?.iskry || 0;
  const tRw = me.profile.titles.filter((k) => !p.titles0.includes(k) && TITLE_REWARDS[k]).map((k) => TITLE_REWARDS[k]);
  const tIskry = tRw.reduce((n, r) => n + (r.iskry || 0), 0), tEss = tRw.reduce((n, r) => n + (r.essence || 0), 0);
  check(me.essence === p.got.essence + tEss, 'эссенция = награды за победы + титулы', `игрок ${p.id}: ${me.essence} против ${p.got.essence + tEss}`);
  check(me.iskry === ISKRY0 + p.got.iskry + lvIskry + tIskry, 'искры = стартовые + награды за победы, уровни и титулы',
    `игрок ${p.id}: ${me.iskry} против ${ISKRY0 + p.got.iskry + lvIskry + tIskry} (победы ${p.got.iskry}, уровни ${lvIskry}, титулы ${tIskry})`);
  for (const [d, w] of Object.entries(p.winsByDay)) check(w <= TRIALS.energy, 'побед с наградой в день не больше 3', `игрок ${p.id}, день ${d}: ${w}`);
  const qs = p.got.queenShards;
  check(qs.every((x) => x.step === TRIALS.steps.length && CARD[x.id].rarity === 'mythic' && CARD[x.id].verse === bossOfDay(x.d).verse), 'осколок Mythic верса босса — только за V ступень в его день', `игрок ${p.id}`);
  check(new Set(qs.map((x) => Math.floor(x.d / 7))).size === qs.length && qs.length <= Math.ceil(DAYS / 7) * TRIALS.mythicPerWeek,
    'осколок Mythic с V ступени — не больше одного в неделю', `игрок ${p.id}: ${qs.length}`);
}
const memEnd = await ipc({ mem: true }, 'mem');
const memGc = await ipc({ mem: true, gc: true }, 'mem'); // после сборки мусора: растёт ли память на самом деле
stop();
await new Promise((r) => setTimeout(r, 400));

// база: размер и бои
const dbInfo = (() => {
  const files = [DB_FILE, `${DB_FILE}-wal`].filter((f) => fs.existsSync(f));
  const bytes = files.reduce((a, f) => a + fs.statSync(f).size, 0);
  const db = openDb(DB_FILE);
  const row = db.prepare("SELECT COUNT(*) n, AVG(LENGTH(state) + LENGTH(meta)) avg, SUM(status = 'active') active FROM battles").get();
  db.close();
  return { bytes, battles: row.n, avg: row.avg, active: row.active };
})();
check(dbInfo.active === 0, 'незаконченных боёв не осталось', `${dbInfo.active}`);
check(!/Error|ошибка/i.test(serverLog.replace(/Игра запущена.*\n?/g, '')), 'в журнале сервера нет ошибок', serverLog.slice(-300));

// ---------- отчёт ----------
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const q = (arr, k) => { if (!arr.length) return 0; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(k * s.length))]; };
const med = (arr) => q(arr, 0.5);
const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
const out = [];
const line = (s = '') => out.push(s);

line('');
line(`Прогон Испытаний: ${players.length} игроков, ${DAYS} дн., ${S.fights.length} боёв, ${fmt(requests)} запросов за ${((performance.now() - tStart) / 1000).toFixed(0)} с`);
line('');
line('Сила команд на старте (мин — медиана — макс):');
for (const [k, t] of Object.entries(TIERS)) {
  const ps = players.filter((p) => p.tier === k).map((p) => p.power0);
  if (ps.length) line(`  ${t.label.padEnd(11)} ${fmt(Math.min(...ps))} — ${fmt(med(ps))} — ${fmt(Math.max(...ps))}`);
}
line(`  ориентиры ступеней: ${TRIALS.steps.map((s, i) => `${STEP_R[i]} ${fmt(s.power)}`).join(', ')}`);
line('');
line('По дням: играли / без команды под правило (новички, середнячки, активные, киты) / собрали слот / бои / победы');
for (let d = 0; d < DAYS; d++) {
  const qq = bossOfDay(d), x = S.days[d], f = S.fights.filter((y) => y.d === d);
  line(`  ${DAY_NAME[d % 7]} ${qq.name.padEnd(10)} ${qq.rule.text.padEnd(38).slice(0, 38)} ${String(x.played).padStart(3)} / ${Object.values(x.noTeam).join(',').padEnd(8)} / ${String(x.built).padStart(2)} / ${String(f.length).padStart(4)} / ${pct(f.filter((y) => y.win).length, f.length)}`);
}
line('');
line('По ступеням: бои, победы, ходов в среднем, Харизмы у босса при поражении (медиана)');
for (let n = 1; n <= TRIALS.steps.length; n++) {
  const f = S.fights.filter((x) => x.step === n);
  const lost = f.filter((x) => !x.win);
  line(`  ${STEP_R[n - 1].padEnd(3)} ${String(f.length).padStart(5)}  ${pct(f.filter((x) => x.win).length, f.length).padStart(4)}  ${(f.reduce((a, x) => a + x.turns, 0) / Math.max(1, f.length)).toFixed(1).padStart(5)}  ${lost.length ? `${Math.round(med(lost.map((x) => x.queenLeft)) * 100)}%` : '—'}`);
}
line('');
line('Победы по силе команды к ориентиру ступени:');
for (const [lo, hi, label] of [[0, 0.8, 'меньше 0,8'], [0.8, 1, '0,8–1'], [1, 1.2, '1–1,2'], [1.2, 1.5, '1,2–1,5'], [1.5, 99, '1,5 и больше']]) {
  const f = S.fights.filter((x) => x.ratio >= lo && x.ratio < hi);
  line(`  ${label.padEnd(13)} боёв ${String(f.length).padStart(5)}, побед ${pct(f.filter((x) => x.win).length, f.length)}`);
}
line('');
line('По боссам (победы на силе 0,8–1,2 от ориентира — сравнение сложности):');
for (let k = 0; k < Math.min(BOSSES.length, DAYS); k++) {
  const f = S.fights.filter((x) => x.d % BOSSES.length === k && x.ratio >= 0.8 && x.ratio < 1.2);
  line(`  ${BOSSES[k].name.padEnd(11)} ${BOSSES[k].move.name.padEnd(16)} боёв ${String(f.length).padStart(4)}, побед ${pct(f.filter((x) => x.win).length, f.length)}`);
}
line('');
line('Итог недели по типам (медиана): побед в день, дней с 3 победами, открыто ступеней, эссенция, искры');
for (const [k, t] of Object.entries(TIERS)) {
  const ps = players.filter((p) => p.tier === k);
  if (!ps.length) continue;
  const winsDay = ps.map((p) => Object.values(p.winsByDay).reduce((a, b) => a + b, 0) / DAYS);
  const full = ps.map((p) => Object.values(p.winsByDay).filter((w) => w >= TRIALS.energy).length);
  line(`  ${t.label.padEnd(11)} ${med(winsDay).toFixed(1).padStart(4)}  ${String(med(full)).padStart(2)} из ${DAYS}  ${STEP_R[med(ps.map((p) => p.open)) - 1]}  ${String(med(ps.map((p) => p.got.essence))).padStart(4)}  ${String(med(ps.map((p) => p.got.iskry))).padStart(4)}`);
}
const titles = players.filter((p) => p.got.titles).length;
line(`  титул «${TITLES.queen}» — у ${titles} из ${players.length}; осколков Mythic за V ступень — ${players.reduce((a, p) => a + p.got.queenShards.length, 0)}`);
line('');
line('Сервер:');
line(`  ошибок сервера (5xx и обрывы): ${ERR5.length}; неожиданных отказов игре: ${UNEXPECTED.length}`);
for (const name of ['me', 'trials', 'team/slot', 'trials/start', 'battle/act']) {
  const l = LAT[name] || [];
  if (l.length) line(`  ${name.padEnd(13)} ${String(l.length).padStart(6)} запр.  ответ: медиана ${med(l).toFixed(0)} мс, 95% ${q(l, 0.95).toFixed(0)} мс, макс ${Math.max(...l).toFixed(0)} мс, ${(med(BYTES[name] || [0]) / 1024).toFixed(1)} КБ`);
}
const busiest = S.days.map((x) => x.requests / (x.wall / 1000));
line(`  запросов в секунду (${players.length} игроков одновременно): ${fmt(Math.max(...busiest))}`);
line(`  память сервера: ${fmt(S.days[0].memStart / 1048576)} → ${fmt(memEnd / 1048576)} МБ, после сборки мусора ${fmt(memGc / 1048576)} МБ`);
line(`  после сборки мусора по дням (всего / объекты JS / буферы), МБ: ${S.days.map((x) => `${fmt(x.rssGc / 1048576)}/${fmt(x.heapGc / 1048576)}/${fmt(x.extGc / 1048576)}`).join('  ')}`);
line(`  база: ${fmt(dbInfo.bytes / 1048576)} МБ, боёв ${fmt(dbInfo.battles)}, ${fmt(dbInfo.avg / 1024)} КБ на бой (бои не удаляются)`);
line('');
const fails = CHECKS.filter((c) => !c.ok);
const kinds = [...new Set(CHECKS.map((c) => c.what))];
line(`Проверки: ${kinds.length - new Set(fails.map((c) => c.what)).size} из ${kinds.length} прошли`);
for (const k of kinds) {
  const bad = fails.filter((c) => c.what === k);
  line(`  ${bad.length ? 'сбой' : 'ок  '}  ${k}${bad.length ? ` — ${bad.length} раз, например: ${bad[0].detail}` : ''}`);
}
if (UNEXPECTED.length) {
  line('');
  line('Неожиданные отказы (первые 10):');
  const byErr = {};
  for (const x of UNEXPECTED) byErr[`${x.name}: ${x.error}`] = (byErr[`${x.name}: ${x.error}`] || 0) + 1;
  for (const [k, v] of Object.entries(byErr).slice(0, 10)) line(`  ${v} × ${k}`);
}
if (ERR5.length) {
  line('');
  line('Ошибки сервера (первые 5):');
  for (const x of ERR5.slice(0, 5)) line(`  ${x.name} ${x.status}: ${x.error}`);
}
console.log(out.join('\n'));
fs.writeFileSync(path.join(DIR, 'report.txt'), out.join('\n'));
fs.writeFileSync(path.join(DIR, 'report.json'), JSON.stringify({ players: players.map((p) => ({ id: p.id, tier: p.tier, auto: p.auto, bold: p.bold, power0: p.power0, cards0: p.cards0, open: p.open, got: p.got, winsByDay: p.winsByDay })),
  fights: S.fights, days: S.days, checks: CHECKS, unexpected: UNEXPECTED, err5: ERR5, db: dbInfo }, null, 1));
fs.writeFileSync(path.join(DIR, 'server.log'), serverLog);
console.log(`\nОтчёт и подробности: ${DIR}`);
process.exit(fails.length || ERR5.length ? 1 : 0);
