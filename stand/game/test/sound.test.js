// Звук без браузера (13.11.2026, жалоба игроков: «кнопка отключения музыки не всегда срабатывала»): public/sound.js
// грузится с поддельным Web Audio, который помнит граф узлов и куда в итоге едет громкость каждой шины. Проверка:
// выключил музыку — ни одна нота музыки и фона острова не доходит до динамика (ни сразу, ни заказанная наперёд),
// звуки при этом доходят; включил — снова доходят. До исправления эхо нот шло мимо шины музыки, и тест падал.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

Error.stackTraceLimit = 60;
// узлы одной ноты (её огибающая гаснет сама) — по месту создания; остальные GainNode — шины
// (в стеке вызов через модуль — «Module.sfx», метод — «Object.reward»)
const NOTE = /\bat (?:[\w$]+\.)?(?:pad|pluck|bell|hiss|thump|blip|calmBar|battleBar|scheduleBar|ambNoise|ambHum|ambTick|sfx|emote|play|chime)\b/;
const kindOf = (st) => (/\bat (?:[\w$]+\.)?(?:calmBar|battleBar)\b/.test(st) ? 'music'
  : /\bat (?:[\w$]+\.)?(?:ambNoise|ambHum|ambTick|ambStart|chime)\b/.test(st) ? 'amb' : /\bat (?:[\w$]+\.)?sfx\b/.test(st) ? 'sfx' : 'other');

class Param {
  constructor(v) { this.value = v; this.target = v; } // target — чем кончится заказанное
  setValueAtTime(v) { this.value = v; this.target = v; return this; }
  linearRampToValueAtTime(v) { this.target = v; return this; }
  exponentialRampToValueAtTime(v) { this.target = v; return this; }
  cancelScheduledValues() { this.target = this.value; return this; }
}
class Node {
  constructor(c) { this.context = c; this.outs = new Set(); }
  connect(d) { if (d instanceof Node) this.outs.add(d); return d; }
  disconnect(d) { if (d) this.outs.delete(d); else this.outs.clear(); }
}
class Gain extends Node { constructor(c) { super(c); this.gain = new Param(1); this.bus = !NOTE.test(new Error().stack); } }
class Src extends Node {
  constructor(c) { super(c); this.kind = kindOf(new Error().stack); this.playbackRate = new Param(1); c.sources.push(this); }
  start() {} stop() {} addEventListener() {}
}
class Osc extends Src { constructor(c) { super(c); this.frequency = new Param(440); this.detune = new Param(0); } }
class Filter extends Node { constructor(c) { super(c); this.frequency = new Param(350); this.Q = new Param(1); } }
class Delay extends Node { constructor(c) { super(c); this.delayTime = new Param(0); } }
class Panner extends Node { constructor(c) { super(c); this.pan = new Param(0); } }
class Comp extends Node { constructor(c) { super(c); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) this[k] = new Param(0); } }
class Ctx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.destination = new Node(this); this.sources = []; Ctx.last = this; }
  createGain() { return new Gain(this); }
  createOscillator() { return new Osc(this); }
  createBufferSource() { return new Src(this); }
  createBiquadFilter() { return new Filter(this); }
  createDelay() { return new Delay(this); }
  createStereoPanner() { return new Panner(this); }
  createDynamicsCompressor() { return new Comp(this); }
  createBuffer(ch, len) { const d = new Float32Array(len); return { getChannelData: () => d }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
// путь к динамику: есть ли вообще (open = false) и есть ли сейчас — через шины, которые не гаснут в ноль
function reaches(c, n, open, seen = new Set()) {
  if (n === c.destination) return true;
  if (seen.has(n)) return false;
  seen.add(n);
  if (!open && n instanceof Gain && n.bus && n.gain.target < 1e-3) return false;
  for (const m of n.outs) if (reaches(c, m, open, seen)) return true;
  return false;
}
// источники вида kind со звуковым путём (без генераторов, что качают параметры): [сколько всего, сколько слышно сейчас]
function count(kind, only) {
  const c = Ctx.last;
  const list = c.sources.filter((s) => s.kind === kind && (!only || only.has(s)) && reaches(c, s, true));
  return [list.length, list.filter((s) => reaches(c, s, false)).length];
}

// окружение страницы: события, видимость, localStorage
const on = {}, doc = {}, store = {};
globalThis.window = globalThis;
globalThis.AudioContext = Ctx;
globalThis.addEventListener = (ev, fn) => { (on[ev] ||= []).push(fn); };
globalThis.document = { hidden: false, addEventListener: (ev, fn) => { (doc[ev] ||= []).push(fn); } };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } } });
const fire = (ev) => { for (const fn of on[ev] || []) fn({}); };
const setHidden = (h) => { document.hidden = h; for (const fn of doc.visibilitychange || []) fn(); };
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
const pass = (sec) => { for (let t = 0; t < sec; t += 0.25) { Ctx.last.currentTime += 0.25; mock.timers.tick(250); } };

test('выключатель «Музыка»: ноты музыки и фона острова не доходят до динамика, звуки доходят', async () => {
  const snd = await import('../public/sound.js?toggle');
  fire('pointerdown'); fire('touchend'); // первое касание: музыка заводится
  pass(3);
  let [all, now] = count('music');
  assert.ok(all > 5, `музыка заказала ноты: ${all}`);
  assert.equal(now, all, 'музыка играет: все её ноты доходят до динамика');

  snd.setMusic(false);
  [all, now] = count('music');
  assert.equal(now, 0, `выключил музыку — из ${all} заказанных нот до динамика доходят ${now} (эхо мимо шины музыки)`);
  pass(6); // аудио засыпает через 4 с — заказанное наперёд и после сна не играет
  assert.equal(Ctx.last.state, 'suspended');
  snd.sfx('reward');
  assert.equal(Ctx.last.state, 'running', 'звук будит аудио');
  assert.equal(count('music')[1], 0, 'проснулись от звука — музыка молчит');
  const [sAll, sNow] = count('sfx');
  assert.ok(sAll > 0 && sNow === sAll, 'звуки при выключенной музыке доходят до динамика');
  setHidden(true); setHidden(false);
  assert.equal(count('music')[1], 0, 'свернул и вернулся — музыка молчит');

  const before = new Set(Ctx.last.sources);
  snd.setMusic(true);
  pass(1);
  const fresh = new Set(Ctx.last.sources.filter((s) => !before.has(s)));
  [all, now] = count('music', fresh);
  assert.ok(all > 0 && now === all, `включил — новая петля слышна сразу: ${now} из ${all}`);
  assert.equal(count('music', before)[1], 0, 'ноты до выключения так и не доигрывают');

  // бой: петля боя и фон острова; смена петли гасит старую вместе с её эхом
  const calm = new Set(Ctx.last.sources);
  snd.mood('battle'); snd.ambience('beach');
  pass(2);
  assert.equal(count('music', calm)[1], 0, 'спокойная петля после смены не слышна (ни нотами, ни эхом)');
  [all, now] = count('music', new Set(Ctx.last.sources.filter((s) => !calm.has(s))));
  assert.ok(all > 0 && now === all, 'петля боя слышна');
  [all, now] = count('amb');
  assert.ok(all > 0 && now === all, 'фон острова слышен');

  snd.setMusic(false);
  assert.equal(count('music')[1], 0, 'выключил в бою — музыка боя молчит');
  assert.equal(count('amb')[1], 0, 'выключил в бою — фон острова молчит');
  pass(2);
  snd.mood('calm'); snd.ambience(null); snd.mood('battle'); snd.ambience('ice'); // выход из боя и новый бой при выключенной
  pass(2);
  assert.equal(count('music')[1], 0, 'новый бой при выключенной — музыки нет');
  assert.equal(count('amb')[1], 0, 'новый бой при выключенной — фона нет');

  snd.setMusic(true);
  pass(3);
  assert.ok(count('music')[1] > 0, 'включил в бою — музыка боя играет');
  assert.ok(count('amb')[1] > 0, 'включил в бою — фон острова играет');
  snd.mood('calm'); snd.ambience(null);
  pass(2);
  assert.equal(count('amb')[1], 0, 'вышел из боя — фон острова стих');
  assert.equal(store.uwuMusic, 'on');
  snd.setMusic(false);
  assert.equal(store.uwuMusic, 'off', 'выбор записан в телефон');
  pass(5);
});

// новый экземпляр модуля (адрес с ?…) — со своими обработчиками событий и своим аудио
const fresh = () => { for (const o of [on, doc]) for (const k of Object.keys(o)) delete o[k]; document.hidden = false; };

test('бой начался или кончился, пока приложение свёрнуто: после возврата играет новая петля, старая не доигрывает', async () => {
  fresh();
  store.uwuMusic = 'on'; store.uwuSound = 'on';
  const snd = await import('../public/sound.js?hidden');
  fire('pointerdown');
  pass(2);
  const calm = new Set(Ctx.last.sources);
  setHidden(true);
  snd.mood('battle'); snd.ambience('sky');
  pass(2);
  setHidden(false);
  pass(2);
  assert.equal(count('music', calm)[1], 0, 'спокойная петля после возврата не доигрывает');
  const [all, now] = count('music', new Set(Ctx.last.sources.filter((s) => !calm.has(s))));
  assert.ok(all > 0 && now === all, 'после возврата играет петля боя');
  assert.ok(count('amb')[1] > 0, 'и фон острова');
  snd.setMusic(false);
  pass(5);
});

test('музыку выключили в прошлый заход: первое касание её не включает', async () => {
  fresh();
  store.uwuMusic = 'off'; store.uwuSound = 'on';
  const snd = await import('../public/sound.js?first');
  assert.equal(snd.musicOn, false);
  fire('pointerdown'); fire('touchend');
  pass(3);
  assert.equal(count('music')[0], 0, 'ни одной ноты музыки');
  snd.sfx('tap');
  assert.ok(count('sfx')[1] > 0, 'звуки работают');
  snd.setMusic(true);
  pass(1);
  assert.ok(count('music')[1] > 0, 'включил — играет');
  snd.setMusic(false);
  pass(5);
});
