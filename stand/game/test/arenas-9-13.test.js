// Арены боя: адрес картинки арены и подиума, который возьмёт браузер по стилям, и адрес, который заранее грузит stageLoad
// (app.js), — один и тот же. Картинка с ?v= кэшируется у игроков навсегда: при разных адресах она качается дважды, и бой
// сначала стоит без неё. 26.11.2026 арены и подиумы островов 9–13 нарисованы заново (хозяин игры: «Арены 9–13 тоже»;
// tools/prompts/islands-2026-11-26.md): их версии — блок ARENA27 в конце battle.css поверх прежних строк (прежние остаются
// ради islands-all.test.js, строки Кента не трогаем) и STAGE_V в app.js. Поэтому адрес здесь выбирается так же, как в
// браузере: из всех стилей в порядке index.html побеждает правило с большей специфичностью, при равной — последнее.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const bytes = (f) => fs.readFileSync(path.join(ROOT, f));
const IDS = ['inferno', 'atlantis', 'dragon', 'mirror', 'throne'];

// список селекторов через запятую — без запятых внутри :not(…)
function splitSel(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) { out.push(cur); cur = ''; } else cur += ch;
  }
  return [...out, cur].map((x) => x.replace(/\s+/g, ' ').trim());
}
// стили игры в порядке index.html — правила «селекторы { объявления }» (правила внутри @media — тоже, условия не важны)
function cssBlocks() {
  const files = [...read('public/index.html').matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)">/g)].map((m) => `public/${m[1]}`);
  assert.ok(files.includes('public/battle.css') && files.includes('public/skin.css'), 'стили боя подключены в index.html');
  const blocks = [];
  for (const f of files) {
    for (const m of read(f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const decl = {};
      for (const d of m[2].split(';')) { const k = d.indexOf(':'); if (k > 0) decl[d.slice(0, k).trim()] = d.slice(k + 1).trim(); }
      blocks.push({ sel: splitSel(m[1]), decl, file: f });
    }
  }
  return blocks;
}
// какой адрес возьмёт #battle[data-stage="<id>"] для --stage-art (арена) или --stage-base (подиум): из правил вида
// #battle[…][data-stage="<id>"] побеждает то, где больше условий […], при равенстве — последнее; plus — все найденные номера
function stageUrl(blocks, id, prop) {
  const mine = new RegExp(`\\[data-stage=(["']?)${id}\\1\\]`);
  let win = null; const all = [];
  blocks.forEach((b, i) => {
    const v = b.decl[prop]?.match(/^url\(\s*(["']?)([^"')\s]+)\1\s*\)/);
    if (!v) return;
    const spec = Math.max(-1, ...b.sel.filter((s) => /^#battle(\[[^\]]+\])+$/.test(s) && mine.test(s)).map((s) => s.match(/\[/g).length));
    if (spec < 0) return;
    all.push(v[2]);
    if (!win || spec >= win.spec) win = { url: v[2], spec, i, file: b.file };
  });
  return { win, all };
}
const verOf = (url) => +(url.match(/\?v=(\d+)$/)?.[1] ?? NaN);
function stageVersions() {
  const app = read('public/app.js');
  const sv = app.match(/const STAGE_V = \{([^}]*)\};/);
  assert.ok(sv, 'STAGE_V в app.js');
  const V = Object.fromEntries([...sv[1].matchAll(/'?([\w-]+)'?\s*:\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]/g)].map((m) => [m[1], [+m[2], +m[3]]]));
  const sl = app.match(/const v = id\.startsWith\('boss-'\) \? \[(\d+), (\d+)\] : STAGE_V\[id\] \|\| \[(\d+), (\d+)\];/);
  assert.ok(sl, 'stageLoad берёт версии: у арен боссов свои, иначе STAGE_V, иначе общие');
  return { V, preload: (id) => (id.startsWith('boss-') ? [+sl[1], +sl[2]] : V[id] || [+sl[3], +sl[4]]) };
}

test('арены: адрес арены и подиума по стилям — тот же, что заранее грузит stageLoad (все арены, и боссов)', () => {
  const blocks = cssBlocks(), { preload } = stageVersions();
  const ids = new Set();
  for (const b of blocks) for (const s of b.sel) { const m = s.match(/^#battle\[data-stage="([\w-]+)"\]$/); if (m && b.decl['--stage-art']) ids.add(m[1]); }
  assert.ok(['rookie', ...IDS].every((id) => ids.has(id)), 'арены островов в стилях');
  for (const id of ids) {
    const [a, p] = preload(id);
    assert.equal(stageUrl(blocks, id, '--stage-art').win?.url, `/battle/${id}.webp?v=${a}`, `${id}: арена — не тот адрес, что грузит stageLoad`);
    assert.equal(stageUrl(blocks, id, '--stage-base').win?.url, `/battle/${id}-base.webp?v=${p}`, `${id}: подиум — не тот адрес, что грузит stageLoad`);
  }
});

// [арена, подиум]: ниже — номера, под которыми 26.11.2026 уже отдавались другие картинки (прежние временные, первый заход
// арен с полом слишком низко, бледные подиумы Атлантиды и трона): у игрока картинка с ?v= кэшируется навсегда
const FREE_FROM = { inferno: [5, 3], atlantis: [4, 4], dragon: [5, 3], mirror: [5, 3], throne: [6, 4] };

test('арены 9–13: свои версии в STAGE_V, не ниже занятых 26.11.2026 номеров и не ниже прежних правил', () => {
  const blocks = cssBlocks(), { V } = stageVersions();
  for (const id of IDS) {
    assert.ok(Array.isArray(V[id]), `${id}: в STAGE_V`);
    for (const [prop, k] of [['--stage-art', 0], ['--stage-base', 1]]) {
      const floor = FREE_FROM[id][k];
      assert.ok(V[id][k] >= floor, `${id}: ${prop} ?v=${V[id][k]} — номер не ниже ${floor}`);
      assert.ok(stageUrl(blocks, id, prop).all.every((u) => verOf(u) <= V[id][k]), `${id}: ${prop} — номера только растут`);
    }
  }
});

test('арены 9–13 — во весь кадр: без правила «шире сцены на 21%» у картинки и у ролика', () => {
  const blocks = cssBlocks();
  for (const [part, want] of [['::before', { left: '0', right: '0' }], [' > .stage-video', { left: '0', right: '0', width: '100%' }]]) {
    const ruleRe = new RegExp(`^#battle\\[data-stage\\]:not\\((.+)\\)${part.replace(/[.>]/g, '\\$&')}$`);
    const k = blocks.findIndex((b) => b.sel.some((s) => ruleRe.test(s)) && b.decl.left === '-10.5%');
    assert.ok(k >= 0, `правило «шире сцены на 21%» (${part.trim()})`);
    const except = blocks[k].sel.find((s) => ruleRe.test(s)).match(ruleRe)[1];
    for (const id of IDS) {
      if (except.includes(`[data-stage="${id}"]`)) continue; // в исключениях правила (Инферно)
      const sel = `#battle[data-stage][data-stage="${id}"]${part}`;
      const j = blocks.findLastIndex((b) => b.sel.includes(sel));
      assert.ok(j > k, `${id}: ${sel} — после правила «шире сцены»`);
      for (const [p, v] of Object.entries(want)) assert.equal(blocks[j].decl[p], v, `${id}: ${sel} { ${p}: ${v} }`);
    }
  }
});

// размер и прозрачность WebP по заголовку: VP8 (без прозрачности), VP8L, VP8X
function webpInfo(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: buf.readUIntLE(24, 3) + 1, h: buf.readUIntLE(27, 3) + 1, alpha: (buf[20] & 0x10) !== 0 };
  if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >>> 14) & 0x3fff) + 1, alpha: ((b >>> 28) & 1) === 1 }; }
  if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, alpha: false };
  throw new Error(`не WebP: ${kind}`);
}

test('картинки арен 9–13: арена 1024×1536, подиум 480 в ширину, не выше 120 и с прозрачностью; Инферно — не арена Сукуны', () => {
  for (const id of IDS) {
    const a = webpInfo(bytes(`public/battle/${id}.webp`));
    assert.deepEqual([a.w, a.h], [1024, 1536], `${id}: арена`);
    const p = webpInfo(bytes(`public/battle/${id}-base.webp`));
    assert.equal(p.w, 480, `${id}: подиум 480 в ширину`);
    assert.ok(p.h <= 120, `${id}: подиум ${p.h} в высоту — .pod 4:1 срезал бы его верх`);
    assert.ok(p.alpha, `${id}: подиум с прозрачностью`);
  }
  assert.ok(!bytes('public/battle/inferno.webp').equals(bytes('public/battle/boss-sukuna.webp')), 'арена Инферно — своя');
  assert.ok(!bytes('public/battle/inferno-base.webp').equals(bytes('public/battle/boss-sukuna-base.webp')), 'подиум Инферно — свой');
});
