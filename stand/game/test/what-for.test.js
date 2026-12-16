// «За что» у титулов и рамок (public/what-for.js, 01.12.2026): у каждого титула и каждой рамки есть «?» и строка, числа — те же, по
// которым их выдаёт сервер. Добавил титул или рамку — тест скажет, чего не хватает.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { titleNeeds } from '../server/game/user.js';
import { POOL_ALL } from '../server/cards.js';
import { TITLES, TITLE_GOALS, REFERRAL, GUILD, ABYSS, SEASON, ISLANDS } from '../server/config.js';
import { LOOKS, LOOK_SETS, SEASON_LOOKS } from '../public/cosmetics.js';

const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const src = read('what-for.js');
const lines = src.slice(src.indexOf('const TITLE_LINE = {'), src.indexOf('\n  };', src.indexOf('const TITLE_LINE = {')));

test('«за что»: у каждого титула игры есть строка', () => {
  const missing = Object.keys(TITLES).filter((k) => !new RegExp(`(^|[\\s{,])${k}:`, 'm').test(lines));
  assert.deepEqual(missing, [], 'титул без строки в TITLE_LINE (public/what-for.js)');
});

test('«за что»: сколько нужно — у каждого титула, где есть число, и те же числа, что у выдачи', () => {
  const n = titleNeeds();
  // без числа: стартовый, «Сияющая» и титулы наборов акций (LOOK_SETS — «Милая тьма», «Путешественница»)
  const noNumber = new Set(['snack', 'shining', ...Object.values(LOOK_SETS).map((s) => s.title)]);
  assert.deepEqual(Object.keys(TITLES).filter((k) => !noNumber.has(k) && !(n[k] > 0)), [], 'нет числа в titleNeeds (server/game/user.js)');
  for (const [k, v] of Object.entries(TITLE_GOALS)) assert.equal(n[k], v, k);
  assert.equal(n.queen, 1); // «Гроза злодеев» — первая победа над злодеем последнего этажа Бездны (до 03.12.2026 — V ступень Испытаний)
  assert.equal(n.abyss, ABYSS.floors.length * 9);
  assert.equal(n.fullset, POOL_ALL.length);
  assert.equal(n.tireless, SEASON.pass.tiers);
  assert.equal(n.guildLegend, GUILD.title.level);
  assert.equal(n[`frame:${GUILD.frame.id}`], GUILD.frame.level);
  for (const t of REFERRAL.tiers) {
    if (t.reward.title) assert.equal(n[Object.keys(TITLES).find((k) => TITLES[k] === t.reward.title)], t.n, t.reward.title);
    if (t.reward.frame) assert.equal(n[`frame:${t.reward.frame}`], t.n, t.reward.frame);
  }
  assert.ok(n.olympus <= ISLANDS.length && n.throne <= ISLANDS.length, 'острова титулов есть в игре');
});

test('«за что»: каждая рамка названа — группы LOOKS, наборы акций, сезоны и особые', () => {
  const body = src.slice(src.indexOf('function frameLine('), src.indexOf('const seasonOver'));
  for (const g of new Set(LOOKS.map((l) => l.group))) assert.ok(body.includes(`group === '${g}'`), `группа рамок «${g}» без строки в frameLine`);
  assert.ok(body.includes('LOOK_SETS') && Object.keys(LOOK_SETS).length > 0);
  assert.ok(body.includes('SEASON_LOOKS') && SEASON_LOOKS.length > 0);
  // рамки, которых в этих списках нет, — по одной
  const app = read('app.js');
  const from = app.indexOf('const FRAMES = {');
  const single = [...app.slice(from, app.indexOf('\n};', from)).matchAll(/^ {2}([a-z]\w*): \{ name:/gm)].map((m) => m[1]);
  assert.deepEqual(single.sort(), ['anim', 'friend', 'guild']);
  for (const k of single) assert.ok(body.includes(`k === '${k}'`), `рамка ${k} без строки в frameLine`);
});

test('«?» — у каждого титула и рамки в окнах и в карточке игрока', () => {
  const app = read('app.js');
  const part = (a, b) => app.slice(app.indexOf(a), app.indexOf(b, app.indexOf(a)));
  const titles = part('pickTitleSheet: () => {', 'pickFrame: () => {'), frames = part('pickFrameSheet: () => {', '// вкладка «Эмодзи»');
  assert.equal((titles.match(/wf\.mark\('title'/g) || []).length, 3, 'окно титулов: свои, за достижения, версы');
  assert.equal((frames.match(/wf\.mark\('frame'/g) || []).length, 2, 'окно рамок: свои и закрытые');
  assert.equal((titles.match(/wf-box/g) || []).length, 3);
  assert.equal((frames.match(/wf-box/g) || []).length, 2);
  assert.ok(read('phase2.js').includes('${wfCard(p)}'), 'карточка игрока');
  assert.ok(app.includes('if (wf.close()) return;'), '«назад» в Telegram сначала закрывает подсказку');
});

test('«за что»: числа уходят клиенту вместе с ростером', async () => {
  const db = openDb(':memory:');
  const r = await makeApi({ db, env: { DEV: '1' } }).handle('roster', { headers: { 'x-dev-user': '1' } }, {});
  assert.deepEqual(r.data.titleNeeds, titleNeeds());
  assert.deepEqual(r.data.refActivation, REFERRAL.activation);
});
