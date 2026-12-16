// Ава игрока из Telegram. Бот берёт фото профиля (getUserProfilePhotos) — то, что видно в Telegram, если игрок
// не скрыл фото настройками приватности, — и кладёт в data/avatars/<id>.jpg. В игроке хранится u.tgPhoto = { v, at }:
// v — file_unique_id фото (версия для ?v=; '' — фото нет или скрыто), at — когда проверяли. Проверка — не чаще раза
// в сутки, сама по себе после запроса игрока, ответ не ждёт. Показывать ли фото — u.profile.avaTg (по умолчанию да).
import fs from 'node:fs';
import path from 'node:path';
import { loadUser, saveUser, tx } from './db.js';

const DAY = 24 * 3600 * 1000;
const RETRY = 10 * 60 * 1000; // после сбоя связи с Telegram — не раньше чем через 10 минут

// какую версию фото показывать другим (null — показываем карту-аватар)
export const shownPhoto = (u) => (u.profile?.avaTg === false ? null : u.tgPhoto?.v || null);

export function makeAvatars({ db, dir, bot, download, now = () => Date.now() }) {
  const busy = new Set();
  const tried = new Map(); // id → когда последний раз смотрели (чтобы не читать базу на каждый запрос)
  const file = (id) => path.join(dir, `${id}.jpg`);

  async function fetchPhoto(id, known) {
    const r = await bot('getUserProfilePhotos', { user_id: id, limit: 1 });
    const sizes = r?.photos?.[0];
    if (!sizes?.length) return '';
    const best = sizes.filter((s) => s.width <= 640).at(-1) || sizes[0]; // 640 px — чётко и в профиле на телефоне
    if (best.file_unique_id === known && fs.existsSync(file(id))) return known;
    const f = await bot('getFile', { file_id: best.file_id });
    const buf = await download(f.file_path);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file(id)}.tmp`, buf);
    fs.renameSync(`${file(id)}.tmp`, file(id));
    return best.file_unique_id;
  }

  // после запроса игрока: пора проверить фото — проверяем в фоне
  function refresh(id) {
    const t = now();
    if (!id || busy.has(id) || t - (tried.get(id) || 0) < RETRY) return null;
    tried.set(id, t);
    const u = loadUser(db, id);
    if (!u || t - (u.tgPhoto?.at || 0) < DAY) return null;
    busy.add(id);
    return fetchPhoto(id, u.tgPhoto?.v)
      .then((v) => {
        tx(db, () => { const x = loadUser(db, id); if (x) { x.tgPhoto = { v, at: now() }; saveUser(db, x); } });
        if (!v) { try { fs.unlinkSync(file(id)); } catch {} }
        return v;
      })
      .catch((e) => { console.error(`ава из Telegram (${id}):`, e.message); return null; })
      .finally(() => busy.delete(id));
  }

  return { refresh, file };
}
