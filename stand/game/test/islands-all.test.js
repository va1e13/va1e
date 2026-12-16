// Острова на месте во всех списках (26.11.2026, острова 10–13: хозяин игры — «добавь тгд в тестовый остальные острова»).
// Остров — это строка в ISLANDS и по записи в десятке мест клиента (CLAUDE.md, «Новый остров»); забытое место видно только
// в игре: пустая арена, тишина, значок чужого острова на пути. Здесь сверяется, что у каждого острова есть всё.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ISLANDS, SEASON, LADDER } from '../server/config.js';
import { newUser, grant } from '../server/game/user.js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const has = (f) => fs.existsSync(path.join(ROOT, f));
const fxJs = read('public/fx.js');
const IDS = [...fxJs.slice(fxJs.indexOf('const ISLAND_SCENES = ['), fxJs.indexOf('export const islandScene')).matchAll(/\{ id: '([a-z]+)', light: '#[0-9a-f]{6}' \}/g)].map((m) => m[1]);

test('у каждого острова своя сцена: число и порядок как в ISLANDS', () => {
  assert.equal(IDS.length, ISLANDS.length, `сцен ${IDS.length}, островов ${ISLANDS.length}`);
  assert.equal(new Set(IDS).size, IDS.length, 'сцены не повторяются');
  assert.deepEqual(IDS.slice(0, 9), ['rookie', 'beach', 'neon', 'sakura', 'ice', 'oasis', 'sky', 'olympus', 'inferno']);
  assert.deepEqual(IDS.slice(9), ['atlantis', 'dragon', 'mirror', 'throne']);
  assert.equal(SEASON.rewards.length, ISLANDS.length, 'награда сезона — на каждый остров');
  assert.ok(LADDER.steps.length >= ISLANDS.length && LADDER.botRarity.length >= ISLANDS.length, 'лесенка расписана на все острова');
});

test('у каждого острова есть арена, подиум, картинки, звук, эффект хода и перевод названия', () => {
  const app = read('public/app.js'), battle = read('public/battle.css'), scene = read('public/fx.css'), bfx = read('public/battle-fx.js'), snd = read('public/sound.js');
  const en = read('server/i18n-en.js'), tool = read('tools/island-art.py');
  const stages = app.match(/const STAGES = new Set\(\[([^\]]+)\]\)/)[1];
  const amb = snd.slice(snd.indexOf('const AMB = {'), snd.indexOf('function ambStart()'));
  const turn = bfx.slice(bfx.indexOf('function stageTurn(mine) {'));
  IDS.forEach((id, k) => {
    assert.ok(stages.includes(`'${id}'`), `${id}: арена в STAGES (app.js)`);
    assert.ok(battle.includes(`#battle[data-stage="${id}"] { --stage-art: url("/battle/${id}.webp?v=2"); --stage-base: url("/battle/${id}-base.webp?v=`), `${id}: правило арены (battle.css)`);
    for (const f of [`public/islands/${id}.webp`, `public/islands/sm/${id}.webp`, `public/battle/${id}.webp`, `public/battle/${id}-base.webp`]) assert.ok(has(f), `нет картинки ${f}`);
    assert.ok(new RegExp(`\\n  ${id}: \\{ gain: `).test(amb), `${id}: звук места (sound.js, AMB)`);
    assert.ok(turn.includes(`id === '${id}'`), `${id}: эффект хода (battle-fx.js, stageTurn)`);
    if (id !== 'rookie') assert.ok(scene.includes(`[data-scene="${id}"] { --scene-speed:`), `${id}: переменные сцены (fx.css)`);
    assert.ok(tool.includes(`'${id}'`), `${id}: в tools/island-art.py`);
    assert.ok(en.includes(`"${ISLANDS[k].name}": "`), `${ISLANDS[k].name}: перевод названия (server/i18n-en.js)`);
  });
  // спрайты эффектов хода новых островов нарисованы
  for (const name of ['stage-bubble', 'stage-ember', 'stage-moondust', 'shard-mirage']) assert.ok(bfx.includes(`sp['${name}'] = `), `спрайт ${name}`);
});

test('путь по островам: значков в полосе столько же, сколько островов; больше девяти — на пути восемь вокруг текущего', () => {
  const skin = read('public/skin.css'), app = read('public/app.js');
  const n = ISLANDS.length;
  // полоса значков: n картинок 96x96 в ряд — ширина в заголовке WebP (VP8X: 24 бита «ширина минус один» с 24-го байта)
  const buf = fs.readFileSync(path.join(ROOT, 'public/visuals/islands/path-icons.webp'));
  assert.equal(buf.toString('ascii', 12, 16), 'VP8X', 'полоса значков — WebP с прозрачностью');
  assert.equal(buf.readUIntLE(24, 3) + 1, 96 * n, 'ширина полосы значков');
  assert.equal(buf.readUIntLE(27, 3) + 1, 96);
  assert.ok(skin.includes(`url('/visuals/islands/path-icons.webp?v=3') calc(var(--i, 0) * 100% / ${n - 1}) 0 / ${n}00% 100% no-repeat`), 'шаг и ширина полосы в skin.css');
  // окно пути: восемь значков, три пройденных перед текущим, у краёв — «путь идёт дальше»
  assert.match(app, /const pathN = islands\.length > 9 \? 8 : islands\.length, pathFrom = Math\.max\(0, Math\.min\(isl\.index - 3, islands\.length - pathN\)\), pathTo = pathFrom \+ pathN;/);
  const win = (cur, total) => { const N = total > 9 ? 8 : total, from = Math.max(0, Math.min(cur - 3, total - N)); return [from, from + N]; };
  assert.deepEqual(win(0, 13), [0, 8]);
  assert.deepEqual(win(5, 13), [2, 10]);
  assert.deepEqual(win(12, 13), [5, 13]);
  assert.deepEqual(win(8, 9), [0, 9], 'девять островов — все на пути, как раньше');
  for (let cur = 0; cur < 13; cur++) { const [a, b] = win(cur, 13); assert.ok(cur >= a && cur < b && (cur + 1 >= 13 || cur + 1 < b), `текущий и следующий видны (остров ${cur})`); }
  assert.match(app, /\(pathFrom > 0 \? '<i class="ip-more l"><\/i>' : ''\)/);
  assert.match(app, /\(pathTo < islands\.length \? '<i class="ip-more r"><\/i>' : ''\)/);
  assert.match(skin, /\.ip-more \{ flex: none; width: 9px; height: 7px;/);
});

test('награда острова с двумя Mythic на выбор (pick.n): две отдельные награды «на выбор», остальное — как обычно', () => {
  const u = newUser({ id: 990013, tg: {}, now: Date.now() });
  const was = { iskry: u.iskry, essence: u.essence || 0, claims: u.claims.length };
  const out = grant(u, ISLANDS[12].firstReward, 'island-12');
  assert.equal(u.claims.length - was.claims, 2, 'две тянки на выбор');
  assert.ok(u.claims.slice(-2).every((c) => c.rarity === 'mythic' && c.full && c.count === 1 && c.source === 'island-12'));
  assert.notEqual(u.claims.at(-1).id, u.claims.at(-2).id, 'у каждой свой номер — выбираются отдельно');
  assert.equal(u.iskry - was.iskry, 50000);
  assert.equal(u.essence - was.essence, 500);
  assert.equal(out.picks.length, 2);
  // без n — одна, как раньше; множитель по-прежнему умножает
  const v = newUser({ id: 990014, tg: {}, now: Date.now() });
  assert.equal(grant(v, { pick: { rarity: 'mythic', full: true } }, 't').picks.length, 1);
  assert.equal(grant(v, { pick: { rarity: 'mythic', full: true } }, 't', 3).picks.length, 3);
  assert.equal(grant(v, { pick: { rarity: 'mythic', full: true, n: 2 } }, 't', 2).picks.length, 4);
  // на экране — «Mythic ×2»
  const app = read('public/app.js');
  assert.ok(app.includes("n: r.pick.full ? (r.pick.n > 1 ? `${lbl} ×${r.pick.n}` : lbl) : `×${r.pick.count || 1}`"), 'rewardBadges показывает число тянок на выбор');
});
