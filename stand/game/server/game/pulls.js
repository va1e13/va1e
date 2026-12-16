// История круток (16.11.2026, хозяин игры: «добавь историю круток в этот раздел» — окно «Шансы за крутку» в разделе круток).
// Таблица pulls (db.js): строка на крутку, десятка — десять строк с одним at и seq 0…9. Храним последние KEEP круток игрока:
// старше — удаляются тут же, по первичному ключу (user_id, at, seq) это дёшево. Пишет api.js после pull и free-pull — в той же
// транзакции, что и сама крутка.

export const KEEP = 100;

export function logPulls(db, userId, kind, verse, results, now = Date.now()) {
  if (!db || !results?.length) return;
  const ins = db.prepare('INSERT OR REPLACE INTO pulls (user_id, at, seq, kind, verse, card, rarity, shards, unlocked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  results.forEach((r, k) => ins.run(userId, now, k, kind, verse || null, r.id, r.rarity, r.shards || 0, r.unlocked ? 1 : 0));
  const cut = db.prepare('SELECT at, seq FROM pulls WHERE user_id = ? ORDER BY at DESC, seq DESC LIMIT 1 OFFSET ?').get(userId, KEEP - 1);
  if (cut) db.prepare('DELETE FROM pulls WHERE user_id = ? AND (at < ? OR (at = ? AND seq < ?))').run(userId, cut.at, cut.at, cut.seq);
}

// Новые сверху; внутри десятки — в том порядке, в каком выпали
export function pullHistory(db, userId, limit = KEEP) {
  return db.prepare('SELECT at, seq, kind, verse, card, rarity, shards, unlocked FROM pulls WHERE user_id = ? ORDER BY at DESC, seq ASC LIMIT ?')
    .all(userId, Math.min(KEEP, Math.max(1, Number(limit) || KEEP)))
    .map((r) => ({ at: r.at, kind: r.kind, verse: r.verse, id: r.card, rarity: r.rarity, shards: r.shards, unlocked: !!r.unlocked }));
}
