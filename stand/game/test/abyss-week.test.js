// Неделя Бездны — неделя баннеров (05.12.2026, хозяин игры на «перенести смену недели Бездны на пятницу 00:00 МСК, вместе со
// сменой баннера. Тогда Луна — всегда новый баннер, и оба баннера идут всю неделю Бездны…»: «давай так еще»): неделя
// начинается в миг, когда приходит новый баннер, оба баннера идут её всю, Луна недели — новый баннер (server/cards.js
// abyssWeekKey, game/abyss.js makeWeek). Напоминания бота по дням этой недели — test/abyss-notify.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { activeBanners, abyssWeekKey, abyssWeekStart, ABYSS_WEEK } from '../server/cards.js';
import { weekKey } from '../server/config.js';
import { makeWeek, abyssBrief } from '../server/game/abyss.js';
import { leaderboards } from '../server/game/social.js';

const H = 3600e3;
const msk = (t) => new Date(t + 3 * H);
const at = (day, hMsk, min = 0) => Date.UTC(2026, 11, day, hMsk - 3, min); // декабрь 2026, часы по Москве

test('неделя Бездны начинается вместе с новым баннером — в пятницу в 00:00 по Москве, и оба баннера идут её всю', () => {
  for (let k = 0; k < 60; k++) {
    const t = at(4, 0) + k * ABYSS_WEEK + 37 * H; // посреди недели
    const start = abyssWeekStart(t);
    assert.ok(start <= t && t < start + ABYSS_WEEK, 'неделя, в которой t');
    assert.equal(msk(start).getUTCDay(), 5, 'пятница');
    assert.equal(msk(start).getUTCHours() * 60 + msk(start).getUTCMinutes(), 0, '00:00 по Москве');
    const first = activeBanners(start), last = activeBanners(start + ABYSS_WEEK - 1);
    assert.equal(first[0].startsAt, start, 'новый баннер приходит в миг смены недели');
    assert.ok(first.every((b) => b.endsAt >= start + ABYSS_WEEK), 'ни один баннер не уходит посреди недели');
    assert.deepEqual(last.map((b) => b.verse), first.map((b) => b.verse), 'до конца недели — те же баннеры');
    assert.equal(abyssWeekKey(start + ABYSS_WEEK - 1), abyssWeekKey(start), 'одна неделя');
    assert.notEqual(abyssWeekKey(start - 1), abyssWeekKey(start), 'смена — ровно в начале');
  }
});

test('Луна недели — верс нового баннера, второй баннер — other', () => {
  for (let k = 0; k < 20; k++) {
    const t = at(4, 12) + k * ABYSS_WEEK, start = abyssWeekStart(t), ban = activeBanners(start);
    const W = makeWeek(abyssWeekKey(t), start);
    assert.equal(W.moon, ban[0].verse, 'Луна — новый баннер');
    assert.equal(W.other, ban[1]?.verse ?? null, 'other — второй баннер');
  }
  // неделя 04.12–11.12.2026: новый баннер — «Геншин Импакт» (с 04.12), второй — «Магическая битва» (27.11–11.12)
  const W = makeWeek(abyssWeekKey(at(5, 12)), abyssWeekStart(at(5, 12)));
  assert.deepEqual([W.moon, W.other], ['genshin', 'jjk']);
});

test('ключ недели Бездны не совпадает с прежним (с понедельника): неделя, начатая по-старому, кончилась; смена — в пятницу', () => {
  const now = at(5, 12);
  assert.match(abyssWeekKey(now), /^a\d+$/);
  assert.notEqual(abyssWeekKey(now), weekKey(now));
  const u = { id: 7, trophies: 1500, stats: { best: 1500 }, tutorial: { done: true }, abyss: { wk: weekKey(now), stars: { 1: 7, 2: 7 } } };
  const b = abyssBrief(u, now);
  assert.equal(b.stars, 0, 'звёзды прежней недели в новой не считаются');
  assert.equal(b.endsAt, at(11, 0), 'смена — в пятницу 11.12 в 00:00 по Москве');
});

test('«Лидеры» → «Бездна»: неделя Бездны и её конец', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  await api.handle('me', { headers: { 'x-dev-user': '61' } }, {});
  const now = at(5, 12), r = leaderboards(db, loadUser(db, 61), 'abyss', now);
  assert.equal(r.endsAt, at(11, 0));
});
