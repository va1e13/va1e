// Снятие комментариев при отдаче кода и стилей (server/strip.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { stripCss, stripJs, commentLines } from '../server/strip.js';

const PUB = path.join(import.meta.dirname, '..', 'public');

test('JS: строки целиком из комментария снимаются, остальное как есть', () => {
  const src = 'const a = 1; // хвост остаётся\n  // целая строка\nconst b = 2;\n';
  assert.equal(stripJs(src), 'const a = 1; // хвост остаётся\nconst b = 2;\n');
});

test('JS: «//» внутри шаблона, строки, регулярного выражения и блочного комментария не трогается', () => {
  const cases = [
    'const s = `a\n// это текст шаблона\nb`;\n',
    'const s = `x${y}\n  // тоже текст\n${z}`;\n',
    'const u = "https://example.com"; const t = \'//\';\n',
    'const r = /[\'"`]\\/\\//g;\nconst q = 1;\n',
    '/*\n// внутри блочного\n*/\nx();\n',
    'const f = `${a ? b\n  // в выражении шаблона — не трогаем\n  : c}`;\n',
  ];
  for (const src of cases) assert.equal(stripJs(src), src, src);
});

test('JS: деление и регулярное выражение различаются, комментарий после них снимается', () => {
  const src = 'const a = b / c / d;\n// снять\nconst e = (f) / 2;\nconst g = x => /re/.test(x);\n// и это\nreturn /a/;\n';
  assert.equal(stripJs(src), 'const a = b / c / d;\nconst e = (f) / 2;\nconst g = x => /re/.test(x);\nreturn /a/;\n');
});

test('JS: разбор не сошёлся — файл отдаётся без изменений', () => {
  assert.equal(commentLines('const s = `не закрыт\n// x\n'), null);
  assert.equal(stripJs('function f() {\n// x\n'), 'function f() {\n// x\n');
});

test('JS: весь код игры после снятия комментариев разбирается как модуль', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-strip-'));
  try {
    for (const f of fs.readdirSync(PUB).filter((x) => x.endsWith('.js'))) {
      const src = fs.readFileSync(path.join(PUB, f), 'utf8');
      assert.ok(commentLines(src), `${f}: разбор не сошёлся — комментарии не снимутся (проверь лексер в strip.js)`);
      const file = path.join(dir, f.replace(/\.js$/, '.mjs'));
      fs.writeFileSync(file, stripJs(src));
      const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      assert.equal(r.status, 0, `${f}: ${r.stderr}`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CSS: комментарии и отступы снимаются, строки и url() без кавычек не трогаются', () => {
  assert.equal(stripCss('/* шапка */\n.a {\n  color: red; /* хвост */\n\n  margin: 0;\n}\n'), '.a {\ncolor: red;\nmargin: 0;\n}\n');
  assert.equal(stripCss('.b::before { content: "/* не комментарий */"; }'), '.b::before { content: "/* не комментарий */"; }\n');
  assert.equal(stripCss(".c { background: url(data:image/svg+xml;utf8,<svg/*x*/>); }"), ".c { background: url(data:image/svg+xml;utf8,<svg/*x*/>); }\n");
  assert.equal(stripCss('.d { width: calc(1px + 2px); }'), '.d { width: calc(1px + 2px); }\n');
});
