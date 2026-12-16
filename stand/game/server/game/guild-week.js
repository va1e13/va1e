// Итоги недели и летопись гильдии (19.11.2026, разбор вкладки «Состав», вторая пачка — хозяин игры: «2 4 10 12 13»).
// Итоги прошлой недели (weekSummary): очки гильдии и ступень сундука, трое лучших по вкладу, битвы недели (победы,
// поражения, ничьи) и кто больше всех принёс в них (по «звёздам битвы» из счёта битв guild-war.js). Считаются на лету из
// того, что уже хранится: очки прошлой недели (weekLast), вклады участников (pwxp), счёт битв (guilds.data.wr). В ленту
// чата — одна строка «Итоги недели» на неделю (noteWeek, при первом открытии страницы гильдии в новой неделе).
// Летопись (chronicle): когда основана, счёт всех битв и серия, лучшая неделя (guilds.data.best — пишут guild.js при смене
// недели и guild-loot.js closeWeek), больше всего участников (guilds.data.maxN — пишет addMember), опыт всего.
import { GUILD, weekKey, prevWeekKey } from '../config.js';
import { loadUser } from '../db.js';
import { guildData, setData, weekNow, weekLast, chatEvent, whoOf } from './guild.js';
import { warRecord } from './guild-war.js';

export function weekSummary(db, g, now = Date.now()) {
  const wk = weekKey(now), pk = prevWeekKey(now);
  const pts = weekLast(g, wk, pk, 'wpts', 'pwpts');
  const tiers = GUILD.chest.tiers, tier = tiers.filter((t) => pts >= t).length;
  const top = db.prepare('SELECT user_id, week, wxp, pweek, pwxp FROM guild_members WHERE guild_id = ?').all(g.id)
    .map((m) => ({ id: m.user_id, pts: weekLast(m, wk, pk, 'wxp', 'pwxp') })).filter((x) => x.pts > 0)
    .sort((a, b) => b.pts - a.pts).slice(0, 3)
    .map((x) => { const p = loadUser(db, x.id); return p ? { ...whoOf(p), pts: x.pts } : null; }).filter(Boolean);
  const wars = (warRecord(g).last || []).filter((e) => e.at && weekKey(e.at) === pk);
  const res = { w: 0, l: 0, d: 0 }, sum = {};
  for (const e of wars) {
    res[e.r === 'win' ? 'w' : e.r === 'loss' ? 'l' : 'd'] += 1;
    if (e.mvp?.nick) sum[e.mvp.nick] = (sum[e.mvp.nick] || 0) + (e.mvp.pts || 0);
  }
  if (!pts && !wars.length) return null;
  const wb = Object.entries(sum).sort((a, b) => b[1] - a[1])[0];
  return { week: pk, pts, tier, tiers: tiers.length, top, wars: res, ...(wb ? { warBest: { nick: wb[0], pts: wb[1] } } : {}) };
}

// строка «Итоги недели» в ленте чата — одна на неделю (от имени главы: у строки ленты должен быть автор)
export function noteWeek(db, g, sum, now = Date.now()) {
  if (!sum) return;
  let fresh = false;
  setData(db, g.id, (d) => { if (d.sumNote !== sum.week) { d.sumNote = sum.week; fresh = true; } });
  if (fresh) chatEvent(db, g.id, g.leader_id, { t: 'week', at: now, pts: sum.pts, tier: sum.tier, mvp: sum.top[0]?.nick || '', mvpPts: sum.top[0]?.pts || 0, ...sum.wars }, now);
}

export function chronicle(db, g, now = Date.now()) {
  const d = guildData(g), r = warRecord(g), wk = weekKey(now), pk = prevWeekKey(now);
  const n = db.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?').get(g.id).n;
  const best = Math.max(d.best?.pts || 0, weekNow(g, wk, 'wpts'), weekLast(g, wk, pk, 'wpts', 'pwpts'));
  return { createdAt: g.created_at, wars: { w: r.w || 0, l: r.l || 0, d: r.d || 0 }, streak: r.s || null, best, maxN: Math.max(d.maxN || 0, n), xp: g.xp };
}
