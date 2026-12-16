// Перенос игроков, когда верс убран из игры (data/roster.js → RETIRED). Запускается при старте сервера;
// если переносить нечего — ничего не делает.
//
// Каждая карта убранного верса переезжает в карту той же редкости из другого верса, которой у игрока ещё нет
// (редкость старой карты — по её номеру: в убранных версах было 1 Mythic, 1 Legendary, 2 Epic, 3 Rare, 5 Common),
// а если запись есть у всех — в ещё не открытую (её осколки складываются с переехавшими).
// Уровень, звёзды и осколки сохраняются, сила команды не меняется. Если все карты этой редкости уже открыты —
// к первой из них добавляются осколки, цена открытия и осколки, потраченные на звёзды, а искры за уровни, искры
// и эссенция Преображения возвращаются игроку (invested; до 11.11.2026 звёзды и уровень в этом случае пропадали).
// Ссылки на старые id (команда, капитан, аватар, витрина, лавка, выборы наград) меняются на новые, награда «на выбор»
// из убранного верса становится наградой на выбор из любого, титул «Знаток» убранного верса и его рамка снимаются.

import { RETIRED } from '../data/roster.js';
import { RARITY, TRANSFORM, levelCost, transformEssence, redStarEssence } from './config.js';
import { CARD, POOL_ALL, VERSE } from './cards.js';
import { getMeta, loadUser, saveUser, setMeta, tx } from './db.js';
import { addShards, checkTitles, recalcPower } from './game/user.js';

const num = (id) => id.slice(id.lastIndexOf('-') + 1);
// раскладка редкостей по номерам у версов до 05.11.2026 (так были устроены и убранные)
const OLD_RARITY = ['mythic', 'legendary', 'epic', 'epic', 'rare', 'rare', 'rare', 'common', 'common', 'common', 'common', 'common'];
const oldRarity = (id) => OLD_RARITY[num(id) - 1] || 'common';
const sameRarity = (id) => POOL_ALL.filter((c) => c.rarity === oldRarity(id)).map((c) => c.id);

// Что игрок вложил в открытую карту сверх цены открытия: осколки на звёзды (золотые 2–5 и красно-чёрные 2–5),
// искры на уровни и на Преображение, эссенция Преображения и красно-чёрных звёзд — по тем же ценам, что в progress.js
export function invested(e, rarity) {
  const R = RARITY[rarity], st = e.st || 1;
  let shards = 0, iskry = 0, essence = 0;
  for (let k = 2; k <= Math.min(st, 5); k++) shards += R.stars[k - 2];
  if (st > 5) {
    iskry += TRANSFORM.iskry[rarity];
    essence += transformEssence(rarity);
    for (let k = 2; k <= st - 5; k++) { shards += R.stars[k - 2]; essence += redStarEssence(rarity, k); }
  }
  for (let l = 1; l < (e.lv || 1); l++) iskry += levelCost(l, rarity);
  return { shards, iskry, essence };
}

export function retireVerses(db) {
  const gone = RETIRED.map((r) => r.id);
  if (!gone.length) return { users: 0, cards: 0 };
  const isOld = (s) => typeof s === 'string' && /^[a-z]+-\d+$/.test(s) && gone.includes(s.slice(0, s.lastIndexOf('-')));
  // у кого есть карта убранного верса ("sxf-…") или сам верс в награде «на выбор» ("sxf")
  const like = gone.map(() => 'data LIKE ? OR data LIKE ?').join(' OR ');
  const ids = db.prepare(`SELECT id FROM users WHERE ${like}`).all(...gone.flatMap((g) => [`%"${g}-%`, `%"${g}"%`])).map((r) => r.id);
  let users = 0, cards = 0;
  tx(db, () => {
    for (const uid of ids) {
      const u = loadUser(db, uid);
      if (!u) continue;
      const before = JSON.stringify(u);
      const map = {};
      for (const id of Object.keys(u.cards || {})) {
        if (!isOld(id)) continue;
        const e = u.cards[id];
        delete u.cards[id];
        const same = sameRarity(id);
        // новый дом: карта, которой у игрока нет вовсе; иначе — ещё не открытая (осколки складываются)
        const free = same.find((nid) => !u.cards[nid]) || same.find((nid) => !u.cards[nid].u);
        if (free) {
          const old = u.cards[free];
          u.cards[free] = old ? { ...e, s: (e.s || 0) + (old.s || 0), ...(e.b || old.b ? { b: (e.b || 0) + (old.b || 0) } : {}) } : e;
          addShards(u, free, 0); // обе были не открыты, а вместе осколков хватает — карта открывается
          map[id] = free;
        } else if (same.length) {
          // все карты этой редкости уже открыты: осколки — в первую из них, вложенное в звёзды и уровни — назад игроку
          const t = u.cards[same[0]];
          const inv = e.u ? invested(e, oldRarity(id)) : { shards: 0, iskry: 0, essence: 0 };
          t.s = (t.s || 0) + (e.s || 0) + (e.u ? RARITY[CARD[same[0]].rarity].unlock + inv.shards : 0);
          if (e.b) t.b = (t.b || 0) + e.b; // привязанные осколки остаются привязанными
          if (inv.iskry) u.iskry = (u.iskry || 0) + inv.iskry;
          if (inv.essence) u.essence = (u.essence || 0) + inv.essence;
          map[id] = same[0];
        }
        cards++;
      }
      // награда «на выбор» из убранного верса: выбирать стало не из кого — теперь из любого верса (у награды двух
      // баннеров остаётся второй)
      for (const c of u.claims || []) {
        if (gone.includes(c.verse)) c.verse = null;
        if (Array.isArray(c.verses)) {
          c.verses = c.verses.filter((v) => !gone.includes(v));
          if (!c.verses.length) delete c.verses;
        }
      }
      // ссылка на старую карту → на новую; если старой у игрока не было (витрина лавки и т.п.) — первая той же редкости
      const swap = (s) => map[s] || sameRarity(s)[0] || null;
      const walk = (o) => {
        if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { if (isOld(o[i])) o[i] = swap(o[i]); else if (o[i] && typeof o[i] === 'object') walk(o[i]); } return; }
        for (const k of Object.keys(o)) {
          if (k === 'cards') continue;
          if (isOld(o[k])) o[k] = swap(o[k]);
          else if (o[k] && typeof o[k] === 'object') walk(o[k]);
        }
      };
      walk(u);
      // команда — 5 разных открытых карт; при слиянии могли появиться повторы
      const have = (id) => id && CARD[id] && u.cards[id]?.u;
      const team = [...new Set((u.team?.ids || []).filter(have))];
      const spare = POOL_ALL.filter((c) => have(c.id) && !team.includes(c.id))
        .sort((a, b) => (u.cards[b.id].lv || 1) - (u.cards[a.id].lv || 1));
      while (team.length < 5 && spare.length) team.push(spare.shift().id);
      if (u.team) { u.team.ids = team; if (!team.includes(u.team.captain)) u.team.captain = team[0]; }
      // слоты команд: id уже заменены выше (walk); где не набралось 5 разных открытых — слот освобождается,
      // основной — копия команды
      if (Array.isArray(u.slots)) {
        u.slots = u.slots.map((t, i) => {
          if (i === (u.mainSlot || 0)) return u.team ? { ids: [...u.team.ids], captain: u.team.captain } : null;
          const ids = [...new Set((t?.ids || []).filter(have))];
          return ids.length === 5 ? { ids, captain: ids.includes(t.captain) ? t.captain : ids[0] } : null;
        });
      }
      if (u.profile) {
        if (u.profile.avatar && !have(u.profile.avatar)) u.profile.avatar = team[0] || null;
        if (Array.isArray(u.profile.showcase)) u.profile.showcase = [...new Set(u.profile.showcase.filter(have))];
        u.profile.titles = (u.profile.titles || []).filter((t) => !gone.some((g) => t === `verse_${g}`));
        if (!u.profile.titles.includes(u.profile.title)) u.profile.title = u.profile.titles[0] || null;
        if (gone.some((g) => u.profile.frame === `look-verse-${g}`)) u.profile.frame = null;
        if (Array.isArray(u.profile.frames)) u.profile.frames = u.profile.frames.filter((f) => !gone.some((g) => f === `look-verse-${g}`));
      }
      recalcPower(u);
      checkTitles(u);
      if (JSON.stringify(u) === before) continue; // у игрока ничего не поменялось — не трогаем и не считаем
      saveUser(db, u);
      // бои в процессе: в сохранённом состоянии тоже есть id карт (только для картинок — статы там свои)
      for (const b of db.prepare("SELECT id, state, meta FROM battles WHERE user_id = ? AND status = 'active'").all(uid)) {
        const fix = (str) => str.replace(/"([a-z]+-\d+)"/g, (m, id) => (isOld(id) ? `"${swap(id)}"` : m));
        db.prepare('UPDATE battles SET state = ?, meta = ? WHERE id = ?').run(fix(b.state), fix(b.meta), b.id);
      }
      users++;
    }
    // обмены, где участвует убранная карта, — отменить
    for (const g of gone) db.prepare("UPDATE trades SET status = 'declined' WHERE status = 'pending' AND (give LIKE ? OR want LIKE ?)").run(`${g}-%`, `${g}-%`);
  });
  return { users, cards, verses: gone.filter((g) => !VERSE[g]) };
}

// Поменялся состав (data/roster.js): у карт игроков могла смениться редкость. Карты, уровни и осколки
// остаются как есть (id те же), но пересчитываем силу команды, цены в витрине лавки и отменяем обмены,
// где у двух карт теперь разная редкость. Срабатывает один раз на каждый новый состав (подпись в meta).
export function applyRosterChanges(db) {
  const sig = POOL_ALL.map((c) => `${c.id}:${c.rarity}`).join(',');
  if (getMeta(db, 'roster_sig') === sig) return null;
  let users = 0, trades = 0;
  tx(db, () => {
    for (const { id } of db.prepare('SELECT id FROM users').all()) {
      const u = loadUser(db, id);
      if (!u) continue;
      for (const sl of u.shop?.slots || []) {
        const c = CARD[sl.id];
        if (!c || c.rarity === sl.rarity) continue;
        sl.rarity = c.rarity;
        sl.count = c.rarity === 'common' ? 3 : 1;
        if (sl.i !== 0) sl.price = RARITY[c.rarity].buy * sl.count;
      }
      recalcPower(u);
      checkTitles(u);
      saveUser(db, u);
      users++;
    }
    for (const t of db.prepare("SELECT id, give, want, rarity FROM trades WHERE status = 'pending'").all()) {
      const g = CARD[t.give], w = CARD[t.want];
      if (g && w && g.rarity === t.rarity && w.rarity === t.rarity) continue;
      db.prepare("UPDATE trades SET status = 'declined' WHERE id = ?").run(t.id);
      trades++;
    }
    setMeta(db, 'roster_sig', sig);
  });
  return { users, trades };
}
