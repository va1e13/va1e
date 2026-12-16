// Перевод (09.11.2026, английская версия): какие тексты ещё без перевода.
//   node tools/i18n-check.mjs                  — сводка по клиенту и серверу; что не сходится с русским
//   node tools/i18n-check.mjs --missing        — тексты клиента без перевода: «N<таб>файл:строка<таб>ключ»
//   node tools/i18n-check.mjs --unused         — переводы клиента, которых в коде больше нет
//   node tools/i18n-check.mjs --server         — русские строки сервера без перевода (кроме tools/i18n-server-skip.txt)
// Клиент: ключи — первые аргументы $t('…') в public/*.js (их проставляет tools/i18n-wrap.mjs), формы слова —
// pl(n, 'одна', 'две', 'пять') / plural(…): английские формы — PLURALS в public/i18n-en.js по первой форме;
// названия рамок — из public/cosmetics.js (файл общий с сервером, переводит app.js при показе).
// Сервер: строки и шаблоны (`${…}` → {0}) с кириллицей вне комментариев; словарь — server/i18n-en.js. Что игрокам
// не показывается (журнал, оповещения владельцу, фильтр ника) — в tools/i18n-server-skip.txt, по строке на ключ.
// Проверяется и сам перевод: те же вставки {0}, {1} и те же теги, что в русском.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const PUB = path.join(ROOT, 'public');
const SKIP = new Set(['i18n.js', 'i18n-en.js']);
const CYR = /[А-Яа-яЁё]/;
// серверные файлы, которые игроки не видят: админка, аналитика, оповещения владельцу, служебное
const SERVER_SKIP_FILES = new Set(['admin.js', 'admin-panel.js', 'analytics.js', 'alerts.js', 'errors.js', 'strip.js', 'db.js', 'migrate.js', 'i18n.js', 'i18n-en.js']);
const SKIP_FILE = path.join(ROOT, 'tools', 'i18n-server-skip.txt');

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t');
const unesc = (s) => s.replace(/\\(.)/g, (m, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));

// строковый литерал с позиции i (кавычка) → [текст, позиция после]
function readStr(src, i) {
  const q = src[i];
  let j = i + 1, s = '';
  while (j < src.length && src[j] !== q) {
    if (src[j] === '\\') {
      const c = src[j + 1];
      s += c === 'n' ? '\n' : c === 't' ? '\t' : c;
      j += 2; continue;
    }
    s += src[j++];
  }
  return [s, j + 1];
}
// аргументы вызова с позиции «(»: строки — текстом, остальное — null
function readArgs(src, i) {
  const args = [];
  let depth = 0, j = i + 1, cur = '', lit = null, onlyLit = true;
  const push = () => { args.push(onlyLit && lit !== null && !cur.trim() ? lit : null); cur = ''; lit = null; onlyLit = true; };
  while (j < src.length) {
    const c = src[j];
    if (c === "'" || c === '"') {
      const [s, k] = readStr(src, j);
      if (depth === 0 && lit === null && !cur.trim()) lit = s; else onlyLit = false;
      j = k; continue;
    }
    if (c === '`') { // шаблон — не литерал; пропустить с ${…}
      onlyLit = false; j++;
      let d = 0;
      while (j < src.length) {
        if (src[j] === '\\') { j += 2; continue; }
        if (d === 0 && src[j] === '`') { j++; break; }
        if (src[j] === '$' && src[j + 1] === '{') { d++; j += 2; continue; }
        if (d > 0 && src[j] === '}') d--;
        j++;
      }
      continue;
    }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) { if (depth === 0) { push(); return args; } depth--; }
    if (c === ',' && depth === 0) { push(); j++; continue; }
    if (!/\s/.test(c)) { if (lit !== null) onlyLit = false; else cur += c; }
    j++;
  }
  return args;
}

export function collect(files = fs.readdirSync(PUB).filter((f) => f.endsWith('.js') && !SKIP.has(f)).map((f) => path.join(PUB, f))) {
  const keys = new Map(); // ключ → «файл:строка» первого места
  const plurals = new Map(); // первая форма → [одна, две, пять, место]
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const name = path.basename(file);
    const lineAt = (i) => src.slice(0, i).split('\n').length;
    const re = /(?<![\w$.])(\$t|pl|plural)\(/g;
    let m;
    while ((m = re.exec(src))) {
      const at = m.index + m[0].length - 1;
      const args = readArgs(src, at);
      const where = `${name}:${lineAt(m.index)}`;
      if (m[1] === '$t') { if (typeof args[0] === 'string' && !keys.has(args[0])) keys.set(args[0], where); }
      else if (typeof args[1] === 'string' && !plurals.has(args[1])) plurals.set(args[1], [args[1], args[2], args[3], where]);
    }
  }
  return { keys, plurals };
}

// Русские строки сервера: литералы и шаблоны (${…} → {0}, {1}) вне комментариев и регулярных выражений
export function serverStrings(files) {
  const out = new Map(); // ключ → «файл:строка»
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const name = path.relative(ROOT, file).replace(/\\/g, '/');
    const lineAt = (i) => src.slice(0, i).split('\n').length;
    const n = src.length;
    let i = 0, prev = '';
    const report = (key, at) => { if (CYR.test(key) && !out.has(key)) out.set(key, `${name}:${lineAt(at)}`); };
    const template = () => {
      i++;
      let key = '', k = 0;
      while (i < n) {
        const c = src[i];
        if (c === '\\') { const d = src[i + 1]; key += d === 'n' ? '\n' : d; i += 2; continue; }
        if (c === '`') { i++; break; }
        if (c === '$' && src[i + 1] === '{') {
          i += 2;
          let depth = 0;
          while (i < n) {
            const d = src[i];
            if (d === "'" || d === '"') { const [s, j] = readStr(src, i); report(s, i); i = j; continue; }
            if (d === '`') { const at = i; report(template(), at); continue; }
            if (d === '{') depth++;
            if (d === '}') { if (depth === 0) { i++; break; } depth--; }
            i++;
          }
          key += `{${k++}}`;
          continue;
        }
        key += c; i++;
      }
      return key;
    };
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e < 0 ? n : e; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (c === "'" || c === '"') { const [s, j] = readStr(src, i); report(s, i); i = j; prev = 'x'; continue; }
      if (c === '`') { const at = i; report(template(), at); prev = 'x'; continue; }
      if (c === '/' && (!prev || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) { // регулярное выражение
        i++;
        let cls = false;
        while (i < n) { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if ((d === '/' && !cls) || d === '\n') break; i++; }
        i++; prev = 'x'; continue;
      }
      if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? 'x' : c;
      i++;
    }
  }
  return out;
}

export function serverFiles() {
  const list = [path.join(ROOT, 'data', 'roster.js')];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.js') && !SERVER_SKIP_FILES.has(f)) list.push(p);
    }
  };
  walk(path.join(ROOT, 'server'));
  return list;
}

const tags = (s) => (String(s).match(/<\/?[a-z][a-z0-9-]*/gi) || []).map((t) => t.toLowerCase()).sort().join(' ');
const holes = (s) => (String(s).match(/\{\d+\}/g) || []).sort().join(' ');

export async function check() {
  const { keys, plurals } = collect();
  const { LOOKS, SEASON_LOOKS = [] } = await import(pathToFileURL(path.join(PUB, 'cosmetics.js')).href);
  for (const look of LOOKS) {
    if (!keys.has(look.name)) keys.set(look.name, 'cosmetics.js');
  }
  // рамки сезонов (SEASON_LOOKS, 26.11.2026): название переводит app.js — $t(s.frameName)
  for (const s of SEASON_LOOKS) if (!keys.has(s.frameName)) keys.set(s.frameName, 'cosmetics.js');
  let dict = {}, PL = {};
  const dictFile = path.join(PUB, 'i18n-en.js');
  if (fs.existsSync(dictFile)) {
    const m = await import(pathToFileURL(dictFile).href + '?t=' + Date.now());
    dict = m.default || {}; PL = m.PLURALS || {};
  }
  const missing = [...keys].filter(([k]) => dict[k] === undefined && dict[k.trim()] === undefined);
  const plMissing = [...plurals].filter(([k]) => !PL[k]);
  const bad = [];
  const cmp = (k, v) => { if (holes(k) !== holes(v)) bad.push(`вставки: ${k} → ${v}`); else if (tags(k) !== tags(v)) bad.push(`теги: ${k} → ${v}`); };
  for (const [k] of keys) {
    const v = dict[k] ?? dict[k.trim()];
    if (v !== undefined) cmp(k, v);
  }
  const unused = Object.keys(dict).filter((k) => !keys.has(k) && ![...keys.keys()].some((x) => x.trim() === k));
  // сервер
  const srv = serverStrings(serverFiles());
  const SD = (await import(pathToFileURL(path.join(ROOT, 'server', 'i18n-en.js')).href + '?t=' + Date.now())).default;
  for (const [k, v] of Object.entries(SD)) cmp(k, v);
  const skip = new Set(fs.existsSync(SKIP_FILE) ? fs.readFileSync(SKIP_FILE, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map(unesc) : []);
  const srvMissing = [...srv].filter(([k]) => SD[k] === undefined && SD[k.trim()] === undefined && !skip.has(k));
  return { keys, plurals, dict, PL, missing, plMissing, bad, unused, srv, srvMissing };
}

if (process.argv[1] && process.argv[1].endsWith('i18n-check.mjs')) {
  const r = await check();
  const arg = (a) => process.argv.includes(a);
  if (arg('--missing')) {
    let n = 0;
    for (const [k, where] of r.missing) console.log(`${++n}\t${where}\t${esc(k)}`);
    for (const [k, [a, b, c, where]] of r.plMissing) console.log(`pl\t${where}\t${esc(a)}|${esc(b)}|${esc(c)}`);
  } else if (arg('--unused')) {
    for (const k of r.unused) console.log(esc(k));
  } else if (arg('--server')) {
    if (arg('--write-skip')) { // всё, что сейчас без перевода, — в список «не для игроков» (проверь его глазами)
      fs.writeFileSync(SKIP_FILE, '# Русские строки сервера, которые игрокам не показываются (журнал, оповещения владельцу, фильтр ника):\n# tools/i18n-check.mjs --server их не считает. По строке на ключ, \\n — перенос.\n' + r.srvMissing.map(([k]) => esc(k)).join('\n') + '\n');
      console.log(`в ${path.relative(ROOT, SKIP_FILE)}: ${r.srvMissing.length}`);
    } else {
      let n = 0;
      for (const [k, where] of r.srvMissing) console.log(`${++n}\t${where}\t${esc(k)}`);
    }
  } else {
    console.log(`клиент: ключей ${r.keys.size}, переведено ${r.keys.size - r.missing.length}, нет перевода ${r.missing.length}`);
    console.log(`клиент: форм слова ${r.plurals.size}, без английских ${r.plMissing.length}`);
    console.log(`сервер: строк ${r.srv.size}, без перевода ${r.srvMissing.length} (--server)`);
    if (r.bad.length) console.log(`не сходятся с русским (${r.bad.length}):\n  ` + r.bad.slice(0, 40).join('\n  '));
    if (r.unused.length) console.log(`переводов клиента без ключа в коде: ${r.unused.length} (--unused)`);
    if (r.missing.length || r.plMissing.length || r.bad.length || r.srvMissing.length) process.exitCode = 1;
  }
}
