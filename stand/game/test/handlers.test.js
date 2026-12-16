// Обработчики нажатий — одна таблица на всю игру (H в app.js): модули добавляют свои через Object.assign(H, …), и
// одинаковое имя молча перекрывает прежний обработчик. 14.11.2026 так перестала открываться вкладка «Стандартный» на
// странице круток: вкладки страницы гильдии назвали свой обработчик gTab — как у вкладок круток, и поле общего
// состояния взяли то же — S.gTab (игрок @nos0k4: «не работают стандарт крутки, их просто не открывает»).
// Тест читает исходники клиента: имена обработчиков трёх таблиц не пересекаются и не повторяются, а поля состояния S
// у модуля гильдий — свои, кроме перечисленных общих.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');

// Ключи объекта: от строки, которая кончается на start, до первой строки «};» с тем же отступом. Ключ — имя на
// следующем уровне отступа (вложенное глубже — не в счёт).
function keysOf(file, start) {
  const lines = read(file).split('\n').map((l) => l.replace(/\r$/, ''));
  const from = lines.findIndex((l) => l.trimEnd().endsWith(start));
  assert.ok(from >= 0, `${file}: не найдено начало таблицы «${start}»`);
  const pad = lines[from].match(/^ */)[0];
  const key = new RegExp(`^${pad}  (?:async )?([A-Za-z_$][\\w$]*)\\s*(?::|\\()`);
  const keys = [];
  for (let i = from + 1; i < lines.length; i++) {
    if (lines[i] === `${pad}};`) return keys;
    const m = lines[i].match(key);
    if (m) keys.push(m[1]);
  }
  assert.fail(`${file}: не найден конец таблицы «${start}»`);
}

// обработчики, которые модуль дописывает в свою таблицу после неё: handlers.имя = …
const added = (file) => [...read(file).matchAll(/^\s*handlers\.([A-Za-z_$][\w$]*)\s*=/gm)].map((m) => m[1]);
const TABLES = [
  ['app.js', keysOf('app.js', 'const H = {'), 120],
  ['phase2.js', keysOf('phase2.js', 'const handlers = {'), 30],
  ['guild.js', [...keysOf('guild.js', 'const handlers = {'), ...added('guild.js')], 25],
  ['guild-board.js', keysOf('guild-board.js', 'const handlers = {'), 15], // доска гильдии: guild.js добавляет её обработчики к своим
  ['items.js', keysOf('items.js', 'const handlers = {'), 6], // вещи для карт (гильдии, часть «в»)
  ['guild-war.js', keysOf('guild-war.js', 'const handlers = {'), 8], // битва гильдий, сундук и лавка (часть «г»)
  ['star-gift.js', keysOf('star-gift.js', 'const handlers = {'), 5], // подарки за звёзды (20.11.2026)
  ['pay.js', keysOf('pay.js', 'const handlers = {'), 8], // оплата деньгами: ЮKassa и lava.top (20.11.2026)
  ['road.js', keysOf('road.js', 'const handlers = {'), 6], // путь наград (26.11.2026)
  ['what-for.js', keysOf('what-for.js', 'const handlers = {'), 1], // «за что» у титулов и рамок (01.12.2026)
  ['deal-build.js', keysOf('deal-build.js', 'const handlers = {'), 1], // акция-конструктор «Собери свою акцию» (10.12.2026)
  ['abyss.js', keysOf('abyss.js', 'const handlers = {'), 9], // Бездна (03.12.2026)
];

test('обработчики нажатий: таблицы разобраны (в каждой — не меньше ожидаемого)', () => {
  for (const [file, keys, min] of TABLES) assert.ok(keys.length >= min, `${file}: найдено ${keys.length} обработчиков, ждали не меньше ${min} — разбор таблицы сломался`);
});

test('обработчики нажатий: имя не повторяется внутри таблицы', () => {
  for (const [file, keys] of TABLES) {
    const twice = keys.filter((k, i) => keys.indexOf(k) !== i);
    assert.deepEqual(twice, [], `${file}: обработчик объявлен дважды — работает только последний`);
  }
});

test('обработчики нажатий: модули не перекрывают обработчики друг друга', () => {
  for (let a = 0; a < TABLES.length; a++) for (let b = a + 1; b < TABLES.length; b++) {
    const [fa, ka] = TABLES[a], [fb, kb] = TABLES[b];
    const both = ka.filter((k) => kb.includes(k));
    assert.deepEqual(both, [], `одно имя обработчика в ${fa} и ${fb}: второй перекрывает первый для всей игры — дай своё имя`);
  }
});

// Фоновые таймеры модулей гильдии стартуют вместе со страницей — раньше, чем приходят настройки игры (S.roster). Короткий
// доступ вида `() => S.roster.guild` в таком таймере падает, пока ростера нет (19.11.2026, тестовый бот: «Cannot read
// properties of null (reading 'guild')» у игрока на медленной сети — таймер битв гильдий сработал на 5-й секунде).
test('гильдии: короткий доступ к настройкам игры не падает до их загрузки (S.roster?.…)', () => {
  const files = fs.readdirSync(PUB).filter((n) => /^guild.*\.js$/.test(n));
  assert.ok(files.includes('guild.js') && files.includes('guild-war.js'), 'модули гильдии на месте');
  for (const f of files) {
    const bad = fs.readFileSync(path.join(PUB, f), 'utf8').match(/=\s*\(\)\s*=>\s*S\.roster\.[A-Za-z]+/g) || [];
    assert.deepEqual(bad, [], `${f}: доступ к S.roster без «?.»`);
  }
});

test('гильдии и вещи: поля общего состояния S — свои, кроме общих для всей игры', () => {
  const fields = (src) => new Set([...src.matchAll(/\bS\.([A-Za-z_]\w*)/g)].map((m) => m[1]));
  // то, чем гильдии пользуются вместе со всей игрой: профиль, справочник, вкладка меню, разница часов, идёт ли бой
  // (доска гильдии ещё читает справочник карт CARDS и сама переключает вкладку страницы гильдии gdTab; app.js с 20.11.2026
  // только читает gdTab — какая страница на экране, pageKey: повторная отрисовка той же страницы продолжает её появление)
  // pv (08.12.2026) — страница собирается заранее для листания вкладок (app.js pvHtml): загрузки ждут, пока её откроют
  const SHARED = new Set(['me', 'roster', 'tab', 'offset', 'battle', 'guild', 'CARDS', 'gdTab', 'pv']);
  // вещи для карт (items.js) — тоже свои поля: itSlot, itFresh, itKeep
  const mine = new Set([...fields(read('guild.js')), ...fields(read('guild-board.js')), ...fields(read('items.js')), ...fields(read('guild-war.js'))]);
  const clash = [];
  for (const file of ['app.js', 'phase2.js', 'tutorial.js']) {
    const theirs = fields(read(file));
    for (const f of mine) if (!SHARED.has(f) && theirs.has(f)) clash.push(`S.${f} (${file})`);
  }
  assert.deepEqual(clash, [], 'поле состояния с таким именем уже занято другой страницей — модули будут портить его друг другу');
});

// Подарки за звёзды (public/star-gift.js, 20.11.2026): свои поля состояния — с приставкой sg; кроме них — только общие
// профиль, справочник и магазин (S.shop — данные магазина, их грузит app.js)
test('подарки за звёзды: поля состояния S — свои (sg…), кроме общих', () => {
  const fields = [...new Set([...read('star-gift.js').matchAll(/\bS\.([A-Za-z_]\w*)/g)].map((m) => m[1]))];
  const odd = fields.filter((f) => !/^sg[A-Z]/.test(f) && !['me', 'roster', 'shop'].includes(f));
  assert.deepEqual(odd, [], 'star-gift.js: поле состояния без приставки sg');
  const app = new Set([...read('app.js').matchAll(/\bS\.(sg[A-Z]\w*)/g)].map((m) => m[1]));
  assert.deepEqual([...app], [], 'app.js не трогает поля подарков напрямую — только через sg.* (star-gift.js)');
});

// Оплата деньгами (public/pay.js, 20.11.2026): свои поля состояния — с приставкой pay; кроме них — профиль, справочник и
// магазин; ни app.js, ни star-gift.js их не трогают (только через pay.*)
test('оплата деньгами: поля состояния S — свои (pay…), кроме общих', () => {
  const fields = [...new Set([...read('pay.js').matchAll(/\bS\.([A-Za-z_]\w*)/g)].map((m) => m[1]))];
  const odd = fields.filter((f) => !/^pay[A-Z]/.test(f) && !['me', 'roster', 'shop'].includes(f));
  assert.deepEqual(odd, [], 'pay.js: поле состояния без приставки pay');
  for (const f of ['app.js', 'star-gift.js']) {
    const used = new Set([...read(f).matchAll(/\bS\.(pay[A-Z]\w*)/g)].map((m) => m[1]));
    assert.deepEqual([...used], [], `${f} не трогает поля оплаты напрямую — только через pay.* (pay.js)`);
  }
});

// Акция-конструктор (public/deal-build.js, 10.12.2026): своё поле состояния — S.bdOff (убранные части по набору); кроме него —
// только справочник. Ни app.js, ни подарки, ни оплата его не трогают: набор из оставленных частей берут через bd.eff / ctx.packFor
test('акция-конструктор: поля состояния S — свои (bd…), кроме общих', () => {
  const fields = [...new Set([...read('deal-build.js').matchAll(/\bS\.([A-Za-z_]\w*)/g)].map((m) => m[1]))];
  const odd = fields.filter((f) => !/^bd[A-Z]/.test(f) && !['me', 'roster', 'shop'].includes(f));
  assert.deepEqual(odd, [], 'deal-build.js: поле состояния без приставки bd');
  for (const f of ['app.js', 'star-gift.js', 'pay.js']) {
    const used = new Set([...read(f).matchAll(/\bS\.(bd[A-Z]\w*)/g)].map((m) => m[1]));
    assert.deepEqual([...used], [], `${f} не трогает выбор частей напрямую — только через bd.* (deal-build.js)`);
  }
});

// Путь наград (public/road.js, 26.11.2026): своих полей в общем состоянии у модуля нет — только профиль и справочник;
// приставка обработчиков — road, и app.js зовёт модуль только через road.*
test('путь наград: модуль не заводит полей в общем состоянии S', () => {
  const fields = [...new Set([...read('road.js').matchAll(/\bS\.([A-Za-z_]\w*)/g)].map((m) => m[1]))];
  assert.deepEqual(fields.filter((f) => !['me', 'roster'].includes(f)), [], 'road.js: поле состояния S, кроме me и roster');
  const names = keysOf('road.js', 'const handlers = {');
  assert.deepEqual(names.filter((k) => !/^road[A-Z]/.test(k)), [], 'road.js: обработчик без приставки road');
});

// Бездна (public/abyss.js, 03.12.2026): свои поля состояния — с приставкой ab; кроме них — общие для всей игры (профиль,
// справочник, карты, верс, бой, вкладки и слот команд, к которому ведёт «Команды»); обработчики — с приставкой abyss;
// app.js поля Бездны не трогает — только через abyss.*
test('Бездна: поля состояния S — свои (ab…), обработчики — abyss…', () => {
  const fields = [...new Set([...read('abyss.js').matchAll(/\bS\.([A-Za-z_]\w*)/g)].map((m) => m[1]))];
  const SHARED = ['me', 'roster', 'CARDS', 'VERSES', 'battle', 'tab', 'colTab', 'teamSlot'];
  assert.deepEqual(fields.filter((f) => !/^ab[A-Z]/.test(f) && !SHARED.includes(f)), [], 'abyss.js: поле состояния без приставки ab');
  assert.deepEqual(keysOf('abyss.js', 'const handlers = {').filter((k) => !/^abyss[A-Z]/.test(k)), [], 'abyss.js: обработчик без приставки abyss');
  const app = new Set([...read('app.js').matchAll(/\bS\.(ab[A-Z]\w*)/g)].map((m) => m[1]));
  assert.deepEqual([...app], [], 'app.js не трогает поля Бездны напрямую — только через abyss.*');
});
