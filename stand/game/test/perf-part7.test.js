// Седьмая часть оптимизации (20.11.2026, docs/perf-2026-11-20.md, «Седьмая часть»): перед боем страница арены заново не
// собирается (её всё равно прячет body.in-battle, а closeBattle собирает заново), из сборки остаются подсветка обучения и
// экран подписки; стили сцен грузятся с общей версией модуля — их адрес браузер держит в кэше насовсем.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const scenes = fs.readFileSync(new URL('../public/scenes.js', import.meta.url), 'utf8');

test('седьмая часть: «На сцену!» открывает бой без сборки арены, обучение и подписка — как при сборке', () => {
  const line = app.split('\n').find((l) => l.includes("await api('battle/start'); await go?.covered;"));
  assert.ok(line, 'обработчик battleStart на месте');
  assert.ok(!/render\(\);\s*openBattle\(/.test(line), 'перед openBattle нет render()');
  assert.ok(/tut\.refresh\(\);\s*chanGate\(\);\s*openBattle\(/.test(line), 'tut.refresh() и chanGate() — перед openBattle, как их звала сборка');
  // «Ещё бой» с итога и прежде открывал бой без сборки арены
  assert.ok(/battleAgain: async \(\) => \{ closeSheet\(\); tut\.emit\('resultClosed'\); const b = await api\('battle\/start'\); openBattle\(b, true\); \}/.test(app));
  // после боя арена собирается заново
  const close = app.slice(app.indexOf('function closeBattle() {'), app.indexOf('async function openBattle('));
  assert.ok(/\n  render\(\);\n\}/.test(close), 'closeBattle собирает арену');
  // арену в бою прячет body.in-battle
  const css = fs.readFileSync(new URL('../public/battle.css', import.meta.url), 'utf8');
  assert.ok(css.includes('body.in-battle #app, body.in-battle #bg { display: none !important; }'));
});

test('седьмая часть: стили сцен — с версией модуля, без версии — как было', () => {
  assert.ok(scenes.includes("new URL(import.meta.url).searchParams.get('v')"));
  assert.ok(scenes.includes("link.href = v && /^[0-9a-f]+$/.test(v) ? `/scenes.css?v=${v}` : '/scenes.css';"));
  // scenes.css входит в общую версию (assetFiles: все .js и .css в корне public), иначе вечный кэш держал бы старый файл
  const srv = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  assert.ok(srv.includes('const ASSET_RE = /\\.(?:js|css)$/;'));
  assert.ok(fs.existsSync(new URL('../public/scenes.css', import.meta.url)));
});
