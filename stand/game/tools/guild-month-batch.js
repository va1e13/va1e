// Серия прогонов tools/guild-month.js: основной вариант и «что если» на нескольких зёрнах, по нескольку процессов сразу.
//   node tools/guild-month-batch.js <папка для отчётов> [процессов=6] [--only=base,part50:2,…] [--seeds=1,2,3]
// Готовый отчёт (<вариант>-<зерно>.json) заново не считается — серию можно продолжить после остановки.
// Таблицы потом собирает tools/guild-month-report.js. Отчёты в git не коммитить.
// Один прогон полного мира на месяц — около 6 минут; вся серия при шести процессах — около часа.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--') && a.includes('=')).map((a) => { const i = a.indexOf('='); return [a.slice(2, i), a.slice(i + 1)]; }));
const DIR = path.resolve(args[0] || 'tools/guild-month-out');
const PAR = Number(args[1] || 6);
const SEEDS = (opt.seeds || '1,2,3').split(',').map(Number);
const tiers = (k) => [100, 250, 500, 800, 1200].map((t, i) => `GUILD.chest.tiers.${i}=${Math.round(t * k)}`).join(',');
const BOTS = 'GUILD.war.maxGap=1.0001'; // пар не выходит — каждая гильдия получает гильдию ботов

// вариант: [ключи guild-month.js], сколько зёрен из SEEDS брать, дней
const VARIANTS = {
  base: [[]],
  // 1. участие в битвах
  part50: [['--part=0.5']], part70: [['--part=0.7']], part90: [['--part=0.9']],
  // выбор цели
  weak: [['--target=weak']], equal: [['--target=equal']], random: [['--target=random']],
  // цена слабой атаки и слабого участника
  weakskip: [['--weakskip']], trim: [['--trim=top,crowd,carry']],
  // три правки 16.11.2026 по одной «как было»: возврат в гильдию без запрета (с «каруселью»), состав битвы из всех
  // участников, подбор без штрафа недавней сопернице
  trimOld: [['--trim=top,crowd,carry', '--set=GUILD.rejoinSameDays=0'], 2],
  allRoster: [['--set=GUILD.war.activeDays=0'], 2],
  noRepeat: [['--set=GUILD.war.repeat.0=0,GUILD.war.repeat.1=0']],
  // штраф недавней сопернице без порога близости (freshGap = maxGap): замена берётся и на самом краю допуска —
  // повторов меньше всего, но каждая шестая битва идёт с разницей рейтинга 11–15%
  farRepeat: [['--set=GUILD.war.freshGap=1.15']],
  // 12 недель: что с парами и темпом на длинной дистанции
  long: [[], 1, 84],
  // 7. все гильдии по 12 человек
  all12: [['--world=all12']],
  // 4. разница силы в паре
  gap130: [['--set=GUILD.war.maxGap=1.3']],
  // предел атак по одному сопернику
  pt2: [['--set=GUILD.war.perTarget=2']], pt6: [['--set=GUILD.war.perTarget=6']],
  // 6. цены лавки и награда за поражение
  shop05: [['--set=GUILD.shop.price.0=100,GUILD.shop.price.1=250'], 2], shop2: [['--set=GUILD.shop.price.0=400,GUILD.shop.price.1=1000'], 2],
  loss05: [['--set=GUILD.war.loss.tokens=30,GUILD.war.loss.iskry=50,GUILD.war.loss.item=0.175'], 2], loss2: [['--set=GUILD.war.loss.tokens=120,GUILD.war.loss.iskry=200,GUILD.war.loss.item=0.7'], 2],
  // 5. ступени сундука (пересчёт есть в отчёте; эти прогоны — сверка «вживую»)
  chest07: [[`--set=${tiers(0.7)}`], 1], chest13: [[`--set=${tiers(1.3)}`], 1],
  // 3. гильдии ботов: две недели, все гильдии против ботов
  bots60: [[`--set=${BOTS},GUILD.war.botRate=0.6`], 2, 14], bots80: [[`--set=${BOTS}`], 2, 14], bots100: [[`--set=${BOTS},GUILD.war.botRate=1`], 2, 14],
  botsP50: [[`--set=${BOTS}`, '--part=0.5'], 2, 14], botsP70: [[`--set=${BOTS}`, '--part=0.7'], 2, 14], botsP90: [[`--set=${BOTS}`, '--part=0.9'], 2, 14],
};

// --only=base,part50:2 — «:2» после имени: сколько зёрен взять у этого варианта (вместо числа из таблицы)
const only = (opt.only ? opt.only.split(',') : Object.keys(VARIANTS)).map((x) => { const [name, n] = x.split(':'); return { name, n: n ? Number(n) : null }; });
const jobs = [];
for (const { name, n: want } of only) {
  const v = VARIANTS[name];
  if (!v) { console.error(`нет варианта ${name}; есть: ${Object.keys(VARIANTS).join(', ')}`); process.exit(1); }
  const [extra, n = SEEDS.length, days = 28] = v;
  for (const seed of SEEDS.slice(0, want ?? n)) jobs.push({ name, seed, days, extra, out: path.join(DIR, `${name}-${seed}.json`), log: path.join(DIR, `${name}-${seed}.log`) });
}
fs.mkdirSync(DIR, { recursive: true });
const todo = jobs.filter((j) => !fs.existsSync(j.out));
console.log(`Прогонов: ${jobs.length}, готово ${jobs.length - todo.length}, считать ${todo.length}; процессов сразу — ${PAR}; отчёты — ${DIR}`);

const t0 = Date.now(), failed = [], total = todo.length;
let done = 0;
const tool = path.join(import.meta.dirname, 'guild-month.js');
function next() {
  const j = todo.shift();
  if (!j) return Promise.resolve();
  return new Promise((resolve) => {
    const log = fs.openSync(j.log, 'w');
    const started = Date.now();
    const p = spawn(process.execPath, [tool, String(j.days), String(j.seed), `--out=${j.out}`, ...j.extra], { stdio: ['ignore', log, log] });
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* не вышло понизить приоритет — считаем как есть */ }
    p.on('exit', (code) => {
      fs.closeSync(log);
      done++;
      if (code !== 0) { failed.push(j); try { fs.rmSync(j.out, { force: true }); } catch { /* файла и не было */ } }
      console.log(`${code === 0 ? 'готов' : 'УПАЛ '} ${j.name}-${j.seed} за ${Math.round((Date.now() - started) / 1000)} с (${done} из ${total}; прошло ${Math.round((Date.now() - t0) / 60000)} мин)`);
      resolve(next());
    });
  });
}
await Promise.all(Array.from({ length: Math.min(PAR, total) }, () => next()));
console.log(`\nСерия закончена за ${Math.round((Date.now() - t0) / 60000)} мин. ${failed.length ? `Упали: ${failed.map((j) => `${j.name}-${j.seed} (см. ${j.log})`).join(', ')}` : 'Все прогоны прошли проверки.'}`);
process.exit(failed.length ? 1 : 0);
