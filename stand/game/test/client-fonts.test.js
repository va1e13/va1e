// Загрузка шрифта из кода клиента не оставляет отказ промиса без обработчика (21.11.2026, оповещение с основного
// бота: «Новый сбой у игрока: ошибка в промисе — A network error occurred.», где: Арена, Tecno KL7, Android 14).
// Не скачался файл шрифта (плохая связь) — document.fonts.load отказывает с NetworkError «A network error occurred.»,
// и отказ без обработчика уходит в «Ошибки у игроков». Так было со шрифтом имён заставки «vs»: scenes.js грузил Cinzel
// заранее, через 2,5 с после запуска игры, без .catch. Игре это не мешало — только запись о сбое.
// Тест читает исходники клиента: каждый вызов document.fonts.load — либо под await (внутри try), либо с .catch в той же строке.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? files(p) : e.name.endsWith('.js') ? [p] : [];
});

test('загрузка шрифта: отказ промиса всегда обработан', () => {
  const bad = [];
  for (const f of files(PUB)) {
    for (const [i, line] of fs.readFileSync(f, 'utf8').split('\n').entries()) {
      for (const m of line.matchAll(/document\.fonts\??\.load\(/g)) {
        const before = line.slice(0, m.index), after = line.slice(m.index);
        if (!/\bawait\b/.test(before) && !/\.catch\(/.test(after)) bad.push(`${path.relative(PUB, f)}:${i + 1}: ${line.trim().slice(0, 100)}`);
      }
    }
  }
  assert.deepEqual(bad, [], 'document.fonts.load без await и без .catch: при плохой связи отказ уйдёт в «Ошибки у игроков»');
});
