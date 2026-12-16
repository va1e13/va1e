// Своя шапка гильдии (19.11.2026, разбор вкладки «Состав», п. 1 — хозяин игры: «шапку сделай в нано банане но добавь чтоб
// можно было загрузить свою картинку или гиф»). Без своей шапки у всех нарисованная (public/visuals/guild-hall.webp).
// Своя — картинка JPG / PNG / WebP или GIF до ART.maxBytes, от ART.min до ART.max точек по сторонам; ставят и убирают глава и
// заместители. Файл лежит рядом с базой (data/guild-art/<id гильдии>.<тип>, в git не попадает), отдаёт его index.js по
// /guild-art/<id>.<тип>?v=<номер>, и только пока у гильдии в данных записана эта шапка (art: { v, ext, by, at, w, h }).
// Видна только участникам: в карточке гильдии для чужих и в списке гильдий её нет — меньше простора для неприличного.
// Администратор убирает чужую шапку из админки в игре («Шапка гильдии игрока: убрать»).
// Тип файла определяется по первым байтам, размер — по заголовку (PNG IHDR, GIF, WebP VP8/VP8L/VP8X, JPEG SOFn), не по имени.
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './user.js';
import { myGuild, guildRow, guildData, setData, logGuild } from './guild.js';

export const ART = { maxBytes: 4 * 1024 * 1024, min: [200, 80], max: 4096, gapMs: 20e3 };
export const ART_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
let DIR = null; // папка файлов; задаёт makeApi (configureArt) — без неё загрузка отказывает
export const configureArt = (dir) => { DIR = dir || null; };
export const artDir = () => DIR;
export const artFile = (gid, ext) => (DIR ? path.join(DIR, `${gid}.${ext}`) : null);

// тип по первым байтам
export function sniff(b) {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 6 && b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
// ширина и высота из заголовка; не разобрался — null
export function dims(b, kind) {
  try {
    if (kind === 'png') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (kind === 'gif') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
    if (kind === 'webp') {
      const f = b.toString('latin1', 12, 16);
      if (f === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (f === 'VP8L') { const v = b.readUInt32LE(21); return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) }; }
      if (f === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      return null;
    }
    if (kind === 'jpg') {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const mk = b[i + 1];
        if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue; }
        const len = b.readUInt16BE(i + 2);
        // SOF0…SOF15, кроме DHT (C4), JPG (C8), DAC (CC)
        if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
        i += 2 + len;
      }
    }
  } catch {}
  return null;
}

// для ответа гильдии (только её участникам): адрес с номером версии и GIF ли это
export function artView(g) {
  const a = guildData(g).art;
  return a ? { url: `/guild-art/${g.id}.${a.ext}?v=${a.v}`, gif: a.ext === 'gif', w: a.w, h: a.h } : null;
}
// что отдавать по /guild-art/<id>.<тип>: файл, только если у гильдии сейчас именно эта шапка
export function servedArt(db, gid, ext) {
  const g = guildRow(db, gid);
  const a = g ? guildData(g).art : null;
  return a && a.ext === ext && Object.hasOwn(ART_TYPES, ext) ? { file: artFile(gid, ext), type: ART_TYPES[ext] } : null;
}
function dropFiles(gid, keep = null) {
  if (!DIR) return;
  for (const ext of Object.keys(ART_TYPES)) if (ext !== keep) { try { fs.unlinkSync(path.join(DIR, `${gid}.${ext}`)); } catch {} }
}

// guild/art { data: base64 или data:URL } — поставить; { remove: true } — убрать (снова нарисованная)
export function setGuildArt(db, u, body, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  if (m.role === 'member') fail('Это могут только глава и заместители');
  const was = guildData(g).art;
  if (body?.remove) {
    if (!was) return { art: null };
    dropFiles(g.id);
    setData(db, g.id, (d) => { delete d.art; });
    logGuild(db, g.id, { t: 'art', at: now, who: u.nick, off: 1 });
    return { art: null };
  }
  if (!DIR) fail('Загрузка картинок сейчас недоступна');
  if (was?.at && now - was.at < ART.gapMs) fail('Шапку только что меняли — попробуй через минуту');
  const raw = typeof body?.data === 'string' ? body.data.replace(/^data:[\w/+.-]*;base64,/, '') : '';
  if (!raw || !/^[A-Za-z0-9+/=\s]+$/.test(raw)) fail('Выбери картинку или гифку');
  const buf = Buffer.from(raw, 'base64');
  if (buf.length > ART.maxBytes) fail(`Файл больше ${Math.round(ART.maxBytes / 1048576)} МБ`);
  const ext = sniff(buf) || fail('Подойдёт картинка JPG, PNG, WebP или гифка');
  const d = dims(buf, ext);
  if (!d || d.w < ART.min[0] || d.h < ART.min[1] || d.w > ART.max || d.h > ART.max) fail(`Картинка — от ${ART.min[0]}×${ART.min[1]} до ${ART.max}×${ART.max} точек`);
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, `${g.id}.${ext}`), tmp = `${file}.${now}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
  dropFiles(g.id, ext);
  // номер версии — сквозной (artV не сбрасывается при «Убрать»): адрес с ?v= браузер кэширует навсегда, повтор номера
  // после «Убрать» и новой загрузки показал бы прежнюю картинку
  const v = (guildData(g).artV || was?.v || 0) + 1;
  setData(db, g.id, (x) => { x.art = { v, ext, by: u.id, at: now, w: d.w, h: d.h }; x.artV = v; });
  logGuild(db, g.id, { t: 'art', at: now, who: u.nick });
  return { art: artView(guildRow(db, g.id)) };
}

// админка: убрать шапку гильдии игрока (неприличная картинка) — файл удаляется, гильдия снова с нарисованной
export function removeGuildArt(db, gid) {
  const g = guildRow(db, gid);
  if (!g || !guildData(g).art) return false;
  dropFiles(gid);
  setData(db, gid, (d) => { delete d.art; });
  return true;
}
