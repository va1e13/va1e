// Путь наград (26.11.2026, хозяин игры: «сделай нам такой же путь с наградами чтоб челы могли поднимать кубки и забирать» —
// по записи «Пути трофеев» из Clash Royale; числа — ROAD в config.js): плитки с наградами между островами. Плитка открыта,
// когда лучшие кубки игрока за всё время дошли до неё; забирают нажатием, один раз на аккаунт (u.road.got — кубки забранных
// плиток). Сезон сюда не входит: его сброс ничего не возвращает и не отнимает. Награда за первое прибытие на остров —
// отдельно, как раньше (arena.js finishBattle, islandGot в user.js).
import { ISLANDS, ROAD } from '../config.js';
import { loadUser } from '../db.js';
import { shownPhoto } from '../avatars.js';
import { fail, grant, altArt } from './user.js';

// Плитки по порядку снизу вверх: at — кубки, isl — остров, на котором плитка стоит (номер с нуля), reward — награда.
// На пороге острова плитки нет; строка без следующего острова (вершина) плиток не даёт.
export function roadTiles(islands = ISLANDS, road = ROAD) {
  const out = [];
  islands.forEach((isl, i) => {
    const r = road[i], next = islands[i + 1];
    if (!r || !next) return;
    r.tiles.forEach((reward, k) => { const at = isl.from + r.step * (k + 1); if (at < next.from) out.push({ at, isl: i, reward }); });
  });
  return out;
}
export const ROAD_TILES = roadTiles();
const BY_AT = new Map(ROAD_TILES.map((t) => [t.at, t]));

// Докуда игрок дошёл — лучшие кубки за всё время. stats.best ведёт конец боя; нынешние кубки — рядом: они растут и без
// своего боя (за отбитую атаку), а у старых записей лучшего могло не быть.
export const roadBest = (u) => Math.max(0, Math.floor(Number(u?.trophies) || 0), Math.floor(Number(u?.stats?.best) || 0));
// забранные плитки по порядку — только те, что есть на пути сейчас (плитку могли убрать из настроек), без повторов
const gotList = (u) => (Array.isArray(u?.road?.got) ? [...new Set(u.road.got.filter((x) => BY_AT.has(x)))].sort((x, y) => x - y) : []);

// Для профиля (me.road): best — докуда дошёл, got — кубки забранных плиток, ready — сколько наград ждут.
export function roadView(u) {
  const best = roadBest(u), got = gotList(u), has = new Set(got);
  return { best, got, ready: ROAD_TILES.reduce((n, t) => n + (t.at <= best && !has.has(t.at) ? 1 : 0), 0) };
}

function take(u, t) {
  u.road = { got: [...gotList(u), t.at].sort((a, b) => a - b) };
  return grant(u, t.reward, `road-${t.at}`);
}

// Забрать одну плитку. at — из запроса: только целое число (массив [50] ключом читался бы так же, как 50).
export function claimRoad(u, at) {
  const t = typeof at === 'number' && Number.isInteger(at) ? BY_AT.get(at) : null;
  if (!t) fail('Такой награды на пути нет');
  if (t.at > roadBest(u)) fail('Эта награда пути ещё не открыта');
  if (gotList(u).includes(t.at)) fail('Эта награда пути уже получена');
  return { at: t.at, ...take(u, t) };
}

// Забрать всё открытое разом: сумма полученного (как у пропуска сезона) и ats — какие плитки забраны.
export function claimRoadAll(u) {
  const best = roadBest(u), has = new Set(gotList(u));
  const list = ROAD_TILES.filter((t) => t.at <= best && !has.has(t.at));
  if (!list.length) fail('На пути пока нечего забрать');
  const sum = { count: list.length, ats: list.map((t) => t.at) };
  for (const t of list) for (const [k, v] of Object.entries(take(u, t))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v;
    else if (Array.isArray(v)) sum[k] = [...(sum[k] || []), ...v];
  }
  return sum;
}

// Плитки, которые открылись, когда лучшие кубки выросли с was до now (итог боя: «на пути новая награда»).
export const roadNewly = (was, now) => ROAD_TILES.filter((t) => t.at > was && t.at <= now);

// Друзья на шкале пути (27.11.2026, хозяин игры: «и давай на шкале отметки друзей добавим с автарками»): у каждого друга —
// нынешние трофеи (там его отметка, как метка самого игрока) и ава: фото из Telegram, если он его не скрыл, или карта-аватар
// (второй арт — если карта преображена и он выбран). Лёгкий запрос road/friends: без профиля, подарков и обменов (их несёт
// запрос friends); путь спрашивает его при открытии и помнит минуту.
export function roadFriends(db, u) {
  const friends = [];
  for (const { b } of db.prepare('SELECT b FROM friends WHERE a = ?').all(u.id)) {
    const p = loadUser(db, b);
    if (!p) continue;
    const ava = p.profile?.avatar || null;
    friends.push({ id: p.id, nick: p.nick, trophies: Math.max(0, Math.floor(Number(p.trophies) || 0)), avatar: ava,
      avatarAlt: ava && altArt(p.cards?.[ava]) ? 1 : 0, photo: shownPhoto(p), nickColor: !!p.profile?.nickColor });
  }
  return { friends };
}
