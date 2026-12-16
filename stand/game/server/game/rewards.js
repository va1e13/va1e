// Ежедневные награды: календарь входа, задания, Путь новичка.

import { REWARDS, SEASON, dayKey } from '../config.js';
import { fail, grant } from './user.js';
import { addPassPoints } from './season.js';

export function loginView(u, now = Date.now()) {
  const today = dayKey(now);
  return {
    idx: u.login.idx % REWARDS.login.length,
    canClaim: u.login.lastDay !== today,
    calendar: REWARDS.login,
  };
}

// Пропуск дня не сбрасывает календарь: просто берём следующий день по порядку.
export function claimLogin(u, now = Date.now()) {
  const today = dayKey(now);
  if (u.login.lastDay === today) fail('Сегодня награда уже получена');
  const idx = u.login.idx % REWARDS.login.length;
  const got = grant(u, REWARDS.login[idx], `login-${idx + 1}`);
  u.login.idx += 1;
  u.login.lastDay = today;
  addPassPoints(u, SEASON.pass.points.login);
  return { day: idx + 1, ...got };
}

export function tasksView(u) {
  const d = u.daily;
  const list = REWARDS.tasks.map((t) => ({
    id: t.id, text: t.text, goal: t.goal, reward: t.reward,
    progress: Math.min(d.tasks[t.id] || 0, t.goal),
    claimed: d.tasksClaimed.includes(t.id),
  }));
  return { list, allBonus: REWARDS.tasksAllBonus, allClaimed: d.allClaimed,
    allReady: list.every((t) => t.claimed) && !d.allClaimed };
}

export function claimTask(u, id) {
  const t = REWARDS.tasks.find((x) => x.id === id);
  const d = u.daily;
  // «Забрать всё» (16.11.2026, разбор вкладок наград, п. 7): все выполненные задания разом и бонус за все, если после этого
  // забраны все четыре (бонус открывается забранными, а не выполненными заданиями — раньше это путало)
  if (id === 'ready') {
    let iskry = 0, tasks = 0;
    for (const x of REWARDS.tasks) {
      if (d.tasksClaimed.includes(x.id) || (d.tasks[x.id] || 0) < x.goal) continue;
      d.tasksClaimed.push(x.id);
      u.iskry += x.reward; iskry += x.reward; tasks += 1;
      addPassPoints(u, SEASON.pass.points.task);
    }
    const bonus = !d.allClaimed && REWARDS.tasks.every((x) => d.tasksClaimed.includes(x.id));
    if (bonus) { d.allClaimed = true; u.iskry += REWARDS.tasksAllBonus; iskry += REWARDS.tasksAllBonus; }
    if (!tasks && !bonus) fail('Забирать пока нечего');
    return { iskry, tasks, bonus };
  }
  if (id === 'all') {
    if (d.allClaimed) fail('Уже получено');
    if (!REWARDS.tasks.every((x) => d.tasksClaimed.includes(x.id))) fail('Сначала выполни все задания');
    d.allClaimed = true;
    u.iskry += REWARDS.tasksAllBonus;
    return { iskry: REWARDS.tasksAllBonus };
  }
  if (!t) fail('Нет такого задания');
  if (d.tasksClaimed.includes(id)) fail('Уже получено');
  if ((d.tasks[id] || 0) < t.goal) fail('Задание ещё не выполнено');
  d.tasksClaimed.push(id);
  u.iskry += t.reward;
  addPassPoints(u, SEASON.pass.points.task);
  return { iskry: t.reward };
}

export function newbieView(u) {
  return REWARDS.newbie.map((s) => ({ day: s.day, text: s.text, ready: u.newbie.days >= s.day, claimed: u.newbie.claimed.includes(s.day) }));
}

export function claimNewbie(u, day) {
  const s = REWARDS.newbie.find((x) => x.day === day);
  if (!s) fail('Нет такой награды');
  if (u.newbie.claimed.includes(day)) fail('Уже получено');
  if (u.newbie.days < day) fail(`Откроется на ${day}-й день игры`);
  u.newbie.claimed.push(day);
  const { day: _day, text: _text, ...reward } = s; // карта на выбор и, с 10.11.2026, искры или крутки к ней
  return grant(u, reward, `newbie-${day}`);
}
