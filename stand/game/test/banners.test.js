// Два баннера версов (09.11.2026): каждый 14 дней, второй сдвинут на неделю — раз в неделю в 00:00 МСК один
// меняется; гарант и билеты общие, крутка — на выбранном; награда «из баннера» — из любого идущего. Mythic дня в лавке —
// из обоих баннеров по очереди, новая каждый день, купить — раз в неделю.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL, VERSE_IDS, BANNER_CIRCLES, bannerVerse, activeBanners, currentBanner, dailyMythic, nextShopDay } from '../server/cards.js';
import { GACHA } from '../server/config.js';
import { addClaim } from '../server/game/user.js';
import { bumpPity } from '../server/game/gacha.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}

const MSK = 3 * 3600e3, DAY = 86400e3, WEEK = 7 * DAY;
const fridayMsk = Date.UTC(2026, 10, 6) - MSK; // пятница 06.11.2026, 00:00 МСК — отсчёт недель баннеров с 12.11.2026
const mondayMsk = Date.UTC(2026, 10, 2) - MSK; // понедельник 02.11.2026, 00:00 МСК — от него считаются дни лавки в проверке ниже

test('баннеры: два сразу, каждый 14 дней, раз в неделю в 00:00 МСК (в ночь на пятницу) один меняется', () => {
  assert.equal(GACHA.bannerSlots, 2);
  const at = (t) => activeBanners(t).map((b) => b.verse);
  // 12.11.2026 расписание сдвинули: Ван-Пис идёт до конца 19.11, Наруто — до конца 26.11
  const [n1, o1] = activeBanners(Date.UTC(2026, 10, 12, 15, 30)); // 12.11, 18:30 МСК
  assert.equal(n1.verse, 'naruto');
  assert.equal(o1.verse, 'onepiece');
  assert.ok(n1.isNew && !o1.isNew);
  assert.equal(o1.endsAt, fridayMsk + 2 * WEEK, 'Ван-Пис — до 20.11, 00:00 МСК');
  assert.equal(n1.endsAt, fridayMsk + 3 * WEEK, 'Наруто — до 27.11, 00:00 МСК');
  assert.deepEqual(at(fridayMsk + WEEK - 1), at(fridayMsk + WEEK), 'в ночь на 13.11 баннеры не меняются: неделя 1 идёт с 12.11');
  // каждую неделю: новый — следующий верс по кругу (bannerVerse), уходящий — прошлонедельный новый
  for (let k = 1; k < 26; k++) {
    const t = fridayMsk + k * WEEK + 5 * 3600e3;
    const [fresh, old] = activeBanners(t);
    assert.equal(fresh.verse, bannerVerse(k));
    assert.equal(old.verse, bannerVerse(k - 1));
    assert.ok(fresh.isNew && !old.isNew);
    assert.notEqual(fresh.verse, old.verse);
    assert.equal(fresh.endsAt - fresh.startsAt, GACHA.bannerDays * DAY);
    assert.equal(old.endsAt, fresh.startsAt + WEEK, 'уходящий кончается через неделю после старта нового');
    assert.deepEqual(at(t - 4 * 3600e3), at(t + 18 * 3600e3), 'всю пятницу по Москве баннеры те же');
    if (k > 1) assert.notDeepEqual(at(fridayMsk + k * WEEK - 1), at(fridayMsk + k * WEEK), 'смена — ровно в полночь по Москве');
    assert.equal(currentBanner(t).verse, old.verse, 'по умолчанию (старый клиент) — тот, что уйдёт раньше');
  }
});

// 30.11.2026: стенд показывает новый верс («Геншин Импакт») до его очереди — BANNER_PREVIEW=<верс> при DEV=1 (tools/dev.js)
test('стенд: BANNER_PREVIEW ставит верс новым баннером со сроком нового; без DEV переменная ничего не меняет', () => {
  const t = fridayMsk + 3 * WEEK + 5 * 3600e3;
  const keep = { DEV: process.env.DEV, BANNER_PREVIEW: process.env.BANNER_PREVIEW };
  const put = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  try {
    put('DEV', undefined); put('BANNER_PREVIEW', undefined);
    const base = activeBanners(t);
    const other = VERSE_IDS.find((v) => !base.some((b) => b.verse === v));
    put('BANNER_PREVIEW', other);
    assert.deepEqual(activeBanners(t), base, 'у игроков (без DEV) расписание как было');
    put('DEV', '1');
    const [fresh, old] = activeBanners(t);
    assert.equal(fresh.verse, other);
    assert.deepEqual({ ...fresh, verse: base[0].verse }, base[0], 'срок и метка «новый» — от баннера по расписанию');
    assert.deepEqual(old, base[1], 'уходящий не тронут');
    assert.equal(currentBanner(t).verse, base[1].verse);
    put('BANNER_PREVIEW', base[1].verse);
    assert.deepEqual(activeBanners(t), base, 'верс уже идёт — ничего не меняется');
    put('BANNER_PREVIEW', 'нет-такого');
    assert.deepEqual(activeBanners(t), base, 'незнакомый верс — ничего не меняется');
  } finally { put('DEV', keep.DEV); put('BANNER_PREVIEW', keep.BANNER_PREVIEW); }
});

test('круг баннеров: что уже шло у игроков, не сдвинулось; «Геншин Импакт» — с пятницы 04.12.2026', () => {
  // Баннеры 0–3 (Ван-Пис, Наруто, Блич, «Магическая битва») шли у игроков ещё при девяти версах — они те же.
  // 30.11.2026 хозяин игры: «давай поставим новый банер геншина на эту пятницу» — Геншин встал в круг четвёртым
  // (вторая строка BANNER_CIRCLES в cards.js), остальные — на неделю позже; дальше круг из десяти повторяется.
  // Строка, начавшаяся раньше пятницы, которой она касается, сдвинула бы идущие баннеры — тест упадёт
  const plan = ['onepiece', 'naruto', 'bleach', 'jjk', 'genshin', 'kny', 'aot', 'csm', 'opm', 'ft', 'onepiece', 'naruto', 'bleach', 'jjk', 'genshin', 'kny'];
  for (let k = 1; k < plan.length; k++) {
    const [fresh, old] = activeBanners(fridayMsk + k * WEEK + 5 * 3600e3);
    assert.deepEqual([fresh.verse, old.verse], [plan[k], plan[k - 1]], `неделя ${k}`);
  }
  // смена — в ночь на пятницу 04.12.2026 по Москве: до полуночи «Магическая битва» новая, Блич уходит
  const fri = Date.UTC(2026, 11, 4) - MSK;
  assert.deepEqual(activeBanners(fri - 1).map((b) => b.verse), ['jjk', 'bleach'], '03.12, 23:59 МСК — как было');
  const [g, j] = activeBanners(fri);
  assert.deepEqual([g.verse, g.isNew, j.verse, j.isNew], ['genshin', true, 'jjk', false], '04.12, 00:00 МСК — Геншин новым');
  assert.equal(g.startsAt, fri);
  assert.equal(g.endsAt, fri + 2 * WEEK, 'Геншин идёт 14 дней — до 18.12, 00:00 МСК');
  assert.equal(j.endsAt, fri + WEEK, '«Магическая битва» уходит 11.12');
  assert.deepEqual(activeBanners(fri + WEEK).map((b) => b.verse), ['kny', 'genshin'], '11.12 — «Клинок» новым, Геншин уходит');
});

// Круг баннеров (BANNER_CIRCLES в cards.js) — строки «с этой пятницы — такой порядок». Новый верс без своей строки в круг
// не попадёт: тест подскажет строку с ближайшей пятницы, где он идёт последним в круге (поставить можно и раньше)
test('круг баннеров: строки — с пятниц и по порядку, в последнем круге — все версы по разу, подряд верс не повторяется', () => {
  let prev = -Infinity;
  for (const c of BANNER_CIRCLES) {
    const [y, m, d] = c.from.split('-').map(Number);
    assert.equal(fridayMsk + c.k * WEEK, Date.UTC(y, m - 1, d) - MSK, `${c.from}: строка — с пятницы, со смены баннеров в 00:00 МСК`);
    assert.ok(c.k > prev, `${c.from}: строки — по порядку дат`);
    prev = c.k;
    assert.equal(new Set(c.order).size, c.order.length, `${c.from}: верс в круге — один раз`);
    assert.ok(c.order.length >= 2, `${c.from}: в круге хотя бы два верса — иначе второго баннера нет`);
  }
  const now = Math.max(1, Math.floor((Date.now() - fridayMsk) / WEEK)); // нынешний новый баннер
  const last = BANNER_CIRCLES.at(-1), next = now + 1;
  const missing = VERSE_IDS.filter((v) => !last.order.includes(v));
  const date = new Date(fridayMsk + next * WEEK + MSK).toISOString().slice(0, 10);
  const circle = [...Array(last.order.length)].map((_, i) => bannerVerse(next + i)).filter((v) => VERSE_IDS.includes(v));
  const line = JSON.stringify([date, [...circle, ...missing]]).replaceAll('"', "'");
  const fix = last.k >= next ? `поправь последнюю строку BANNER_CIRCLES_SRC (server/cards.js) — она ещё не началась: впиши ${missing.join(', ')} в её круг`
    : `допиши в конец BANNER_CIRCLES_SRC (server/cards.js) строку ${line}`;
  assert.deepEqual(missing, [], `нового верса нет в круге баннеров — ${fix}`);
  assert.deepEqual(last.order.filter((v) => !VERSE_IDS.includes(v)), [], 'в последнем круге — только версы из VERSES');
  // два года вперёд от нынешней недели: каждую неделю — два разных верса, которые есть в игре
  for (let k = now - 1; k < now + 104; k++) {
    assert.ok(VERSE_IDS.includes(bannerVerse(k)), `баннер ${k}: верса ${bannerVerse(k)} нет в игре`);
    assert.notEqual(bannerVerse(k + 1), bannerVerse(k), `баннеры ${k} и ${k + 1} — один и тот же верс`);
  }
});

// До 30.11.2026 верс баннера k был VERSE_IDS[k % число версов]: после первого круга (с 15.01.2027) новый верс в конце
// VERSES поменял бы остаток у всех баннеров — и у тех, что уже идут. Теперь новый верс — новой строкой с будущей пятницы
test('круг баннеров: новая строка после первого круга не трогает баннеры до своей пятницы', () => {
  const at = 20; // 26.03.2027 — второй круг из десяти уже идёт
  const n = BANNER_CIRCLES.at(-1).order.length;
  const more = [...BANNER_CIRCLES, { from: 'проверка', k: at, order: [...Array(n)].map((_, i) => bannerVerse(at + i)).concat('new') }];
  for (let k = 0; k < at; k++) assert.equal(bannerVerse(k, more), bannerVerse(k), `баннер ${k} не сдвинулся`);
  for (let k = at; k < at + n; k++) assert.equal(bannerVerse(k, more), bannerVerse(k), `баннер ${k}: круг идёт дальше тем же порядком`);
  assert.equal(bannerVerse(at + n, more), 'new', 'новый верс — в конце круга');
  assert.equal(bannerVerse(at + n + 1, more), bannerVerse(at), 'потом круг заново — уже с ним');
});

test('крутка на выбранном баннере; гарант и билеты общие; закончившийся баннер не крутится', async () => {
  const { call, edit } = setup();
  await call(301, 'me');
  edit(301, (u) => { u.iskry = 1e6; u.tickets.verse = 30; });
  const [fresh, old] = activeBanners();
  const r1 = await call(301, 'pull', { kind: 'verse', count: 10, banner: fresh.verse });
  assert.ok(r1.ok, r1.error);
  assert.equal(r1.data.verse, fresh.verse);
  assert.ok(r1.data.results.every((x) => CARD[x.id].verse === fresh.verse), 'все карты — из выбранного баннера');
  const r2 = await call(301, 'pull', { kind: 'verse', count: 10, banner: old.verse });
  assert.ok(r2.ok, r2.error);
  assert.ok(r2.data.results.every((x) => CARD[x.id].verse === old.verse));
  // без выбора (старый клиент) — тот, что уйдёт раньше
  const r3 = await call(301, 'pull', { kind: 'verse', count: 1 });
  assert.equal(CARD[r3.data.results[0].id].verse, currentBanner().verse);
  const me = (await call(301, 'me')).me;
  assert.equal(me.tickets.verse, 30 - 21, 'билеты баннера общие');
  // Гарант общий — один счётчик на оба баннера: он такой, как если бы все 21 крутка шли подряд. Прежняя проверка
  // «сумма счётчиков больше нуля» падала, когда последней выпадала Mythic: она обнуляет счётчик целиком (раз на
  // несколько десятков прогонов — 16.11.2026 дважды за день).
  const pity = { e: 0, l: 0, m: 0 };
  for (const x of [...r1.data.results, ...r2.data.results, ...r3.data.results]) bumpPity(pity, CARD[x.id].rarity);
  assert.deepEqual([me.pity.verse.e, me.pity.verse.l, me.pity.verse.m], [pity.e, pity.l, pity.m], 'гарант общий — один счётчик');
  assert.deepEqual(me.banners.map((b) => b.verse), [fresh.verse, old.verse]);
  assert.equal(me.banner.verse, old.verse, 'старое поле — для старого клиента');
  // верс, у которого сейчас нет баннера, — отказ, и ничего не списано
  const other = VERSE_IDS.find((v) => v !== fresh.verse && v !== old.verse);
  const before = (await call(301, 'me')).me;
  const bad = await call(301, 'pull', { kind: 'verse', count: 10, banner: other });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /баннер уже закончился/);
  const after = (await call(301, 'me')).me;
  assert.equal(after.tickets.verse, before.tickets.verse);
  assert.equal(after.iskry, before.iskry);
});

test('награда «из баннера» — тянки любого из двух идущих баннеров', async () => {
  const { db, call, edit } = setup();
  await call(302, 'me');
  edit(302, (u) => { addClaim(u, { rarity: 'legendary', count: 1, banner: true }, 'login-7'); });
  const [fresh, old] = activeBanners();
  const me = (await call(302, 'me')).me;
  const c = me.claims.at(-1);
  assert.deepEqual(c.verses, [fresh.verse, old.verse]);
  const verses = new Set(c.options.map((id) => CARD[id].verse));
  assert.deepEqual([...verses].sort(), [fresh.verse, old.verse].sort(), 'на выбор — тянки обоих баннеров');
  const other = POOL_ALL.find((x) => x.rarity === 'legendary' && x.verse !== fresh.verse && x.verse !== old.verse);
  const no = await call(302, 'claim/resolve', { claimId: c.id, cardId: other.id });
  assert.equal(no.ok, false);
  const pick = POOL_ALL.find((x) => x.rarity === 'legendary' && x.verse === old.verse);
  const yes = await call(302, 'claim/resolve', { claimId: c.id, cardId: pick.id });
  assert.ok(yes.ok, yes.error);
  assert.ok((loadUser(db, 302).cards[pick.id]?.s || 0) >= 1);
});

test('Mythic дня в лавке: из всех Mythic по очереди, новая в полночь по Москве; купить — одну в день', async () => {
  const t = mondayMsk + 3 * WEEK + 10 * 3600e3; // понедельник, 10:00 МСК
  const mythics = POOL_ALL.filter((c) => c.rarity === 'mythic');
  const seen = new Set();
  for (let d = 0; d < mythics.length; d++) {
    const m = dailyMythic(t + d * DAY);
    assert.equal(m.rarity, 'mythic');
    assert.equal(dailyMythic(t + d * DAY + 13 * 3600e3).id, m.id, 'весь день по Москве — та же');
    if (d) assert.notEqual(m.id, dailyMythic(t + (d - 1) * DAY).id, 'на следующий день — другая');
    seen.add(m.id);
  }
  assert.equal(seen.size, mythics.length, 'за круг — все Mythic игры, каждая по разу');
  assert.equal(dailyMythic(t + mythics.length * DAY).id, dailyMythic(t).id, 'потом круг заново');
  assert.equal(nextShopDay(t), mondayMsk + 3 * WEEK + DAY, 'следующая — в полночь по Москве');
  // покупка: id той, что видел игрок; после полуночи — другая, отказ; одна в день
  const { call, edit } = setup();
  await call(303, 'me');
  edit(303, (u) => { u.iskry = 1e5; });
  const sh = (await call(303, 'shop')).data;
  assert.equal(sh.weekly.daily, true);
  assert.ok(sh.weekly.nextAt > Date.now());
  const wrong = POOL_ALL.find((c) => c.rarity === 'mythic' && c.id !== sh.weekly.id);
  const no = await call(303, 'shop/weekly', { id: wrong.id });
  assert.equal(no.ok, false);
  assert.match(no.error, /уже другая Mythic/);
  const ok = await call(303, 'shop/weekly', { id: sh.weekly.id });
  assert.ok(ok.ok, ok.error);
  assert.equal(ok.data.id, sh.weekly.id);
  assert.equal(sh.weekly.per, 'day');
  const again = await call(303, 'shop/weekly', { id: sh.weekly.id });
  assert.equal(again.ok, false, 'вторая за день — нет');
  assert.match(again.error, /Сегодня уже куплено/);
  assert.equal((await call(303, 'shop')).data.weekly.bought, true);
  // на следующий день (лавка сменила день) — снова можно
  edit(303, (u) => { u.shop.day = '2000-01-01'; });
  const next = await call(303, 'shop');
  assert.equal(next.data.weekly.bought, false, 'новый день — не куплено');
  assert.ok((await call(303, 'shop/weekly', { id: next.data.weekly.id })).ok, 'на следующий день — можно');
});
