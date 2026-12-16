// Звук игры: тихая музыка на фоне и короткие звуки на события. Всё синтезируется кодом (Web Audio), без файлов.
// Телефоны дают звук только после касания — включаемся с первого нажатия. Когда игра свёрнута — тишина
// (контекст на паузе). Если музыка выключена, аудио засыпает через несколько секунд после последнего звука:
// поток звука на телефоне — это работа процессора и нагрев. Выключатели «Музыка» и «Звуки» — в настройках
// (localStorage uwuMusic / uwuSound). На iPhone звук «фоновый»: смешивается с музыкой самого игрока и молчит
// в беззвучном режиме.

const stored = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === 'on'; } catch { return d; } };
export let musicOn = stored('uwuMusic', true);
export let soundOn = stored('uwuSound', true);

let ctx = null, master, sfxBus, musicBus, echo, musicEcho, noiseBuf = null, sleepTimer = 0;
const MUSIC_VOL = 0.34, SFX_VOL = 0.55;
// В бою шина музыки (петля боя, её эхо и фон острова) — на 6 дБ тише, чем вне боя (19.11.2026, хозяин игры: «и музыку во
// время боя делай еще тише»); соотношение петли и фона острова прежнее. mood() переводит громкость за 1,2 с
const BATTLE_MUSIC = 0.5;
const musicLevel = () => MUSIC_VOL * (curMood === 'battle' ? BATTLE_MUSIC : 1);
let duckNode = null, duckN = 0;
const DUCK = 0.3; // во сколько раз тише музыка, пока идёт сцена (≈ −10 дБ)

// Музыка уступает сцене (16.11.2026, разбор круток: «музыка играет поверх сцен и спорит с их звуком»): пока открывается
// набор и идут сцены Legendary и Mythic, музыка и её эхо тише в DUCK раз, потом плавно возвращаются. Счётчик — сцены
// вложенные (Legendary внутри пакета): громкость возвращается, когда закрылась последняя. Зовут fx.openPack,
// fx.legendReveal и scenes.play — всегда парами duck(true) / duck(false).
export function duck(on) {
  duckN = Math.max(0, duckN + (on ? 1 : -1));
  if (!ctx || !duckNode) return; // заведётся при первом звуке уже с нужной громкостью
  const now = ctx.currentTime, g = duckNode.gain;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  g.linearRampToValueAtTime(duckN ? DUCK : 1, now + (duckN ? 0.6 : 1.4));
}

function build() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.25;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_VOL; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0;
  // шина музыки выходит через «уступку» (duck): её громкостью и автоматикой шины занимаются разные узлы и не спорят
  duckNode = ctx.createGain(); duckNode.gain.value = duckN ? DUCK : 1;
  musicBus.connect(duckNode).connect(master);
  echo = echoNet(master, 0.42);
  // эхо музыки возвращается в её шину — громкость 0,42, как у общего, поэтому делится на громкость шины
  musicEcho = echoNet(musicBus, 0.42 / MUSIC_VOL);
  musicBus.send = musicEcho;
  // белый шум — один раз, 2 с: из него шорохи, разрыв бумаги, стекло
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  return ctx;
}
// «Пространство»: две задержки с перекрёстной обратной связью через мягкий фильтр, слева и справа — дешевле свёртки.
// Их два: у звуков (echo → master) и у музыки (musicEcho → шина музыки). До 13.11.2026 эхо было одно, общее, и
// эхо нот музыки шло мимо её шины: после выключения музыки уже заказанные ноты такта (до ~10 с с хвостом аккорда) ещё
// звучали эхом, а после сна аудио или возврата в приложение — доигрывали («кнопка отключения музыки не всегда
// срабатывала»). Задержки и фильтр линейны: два одинаковых эха звучат как одно общее.
function echoNet(out, ret) {
  const inp = ctx.createGain(); inp.gain.value = 1;
  const d1 = ctx.createDelay(1.2), d2 = ctx.createDelay(1.2);
  d1.delayTime.value = 0.29; d2.delayTime.value = 0.43;
  const f1 = ctx.createGain(), f2 = ctx.createGain(); f1.gain.value = 0.36; f2.gain.value = 0.32;
  const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2200;
  const wet = ctx.createGain(); wet.gain.value = ret;
  const pl = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), pr = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  if (pl.pan) { pl.pan.value = -0.55; pr.pan.value = 0.55; }
  inp.connect(d1); inp.connect(d2);
  d1.connect(f1).connect(soft); d2.connect(f2).connect(soft);
  soft.connect(d1); soft.connect(d2);
  d1.connect(pl).connect(wet); d2.connect(pr).connect(wet);
  wet.connect(out);
  return inp;
}

// включиться с первого касания (iOS/Android требуют жест); дальше — просто будить контекст
function wake() {
  if (!soundOn && !musicOn) return;
  if (!build()) return;
  if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {});
  if (musicOn) startMusic(); else napLater(); // без музыки разбуженное касанием аудио снова засыпает, если звука так и не было
}
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, wake, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) {
    stopScheduler();
    // музыку выключили и сразу свернули: затухание не ждёт возврата — иначе его остаток доигрывал бы после
    if (!musicOn) { musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.setValueAtTime(0, ctx.currentTime); }
    ctx.suspend().catch(() => {});
  } else if (musicOn || soundOn) { ctx.resume().catch(() => {}); if (musicOn) startMusic(); else napLater(); } // вернулись без музыки — уснуть через 4 с
});
// мягкий щелчок на нажатие кнопок; у вкладок, открытия паков и сцен — свои звуки
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button, [role="button"], [data-a]');
  if (!b || b.disabled || b.closest('.nav, .op-wrap, .lg-wrap, .my-wrap, .ul-wrap, .hk, .sc, .sheet-wrap > .sheet .flip')) return;
  sfx('tap');
}, true);
// без музыки аудио засыпает через 4 с после последнего звука
function napLater() {
  clearTimeout(sleepTimer);
  if (musicOn) return;
  sleepTimer = setTimeout(() => { if (ctx && !musicOn && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 4000);
}

// ---------------------------------------------------------------- инструменты
// Эхо ноты (wet) идёт за ней: у шины музыки, каждой петли и фона острова своё (`out.send` → эхо музыки), у звуков — общее echo.
const sendOf = (out) => out.send || echo;
const env = (g, t, a, peak, d, sus = 0.0001) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(sus, t + a + d);
};
// колокольчик: частотная модуляция, яркость гаснет быстрее громкости; ratio 3.5 — тёплый, 5.1 — стеклянный
function bell(f, t, { dur = 1.2, vol = 0.12, ratio = 3.5, index = 2.2, out = sfxBus, wet = 0.5, pan = 0 } = {}) {
  const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
  car.frequency.value = f; mod.frequency.value = f * ratio;
  mg.gain.setValueAtTime(f * index, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + dur * 0.6);
  mod.connect(mg).connect(car.frequency);
  env(g, t, 0.004, vol, dur);
  let node = car.connect(g);
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
  node.connect(out);
  if (wet) { const s = ctx.createGain(); s.gain.value = wet; node.connect(s).connect(sendOf(out)); }
  car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
}
// щипок (как кото): треугольник через фильтр, который быстро закрывается
function pluck(f, t, { vol = 0.1, dur = 0.9, out = sfxBus, wet = 0.6, bright = 3200 } = {}) {
  const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = f;
  lp.type = 'lowpass'; lp.Q.value = 2;
  lp.frequency.setValueAtTime(bright, t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.2), t + dur * 0.5);
  env(g, t, 0.003, vol, dur);
  const n = o.connect(lp).connect(g);
  n.connect(out);
  if (wet) { const s = ctx.createGain(); s.gain.value = wet; n.connect(s).connect(sendOf(out)); }
  o.start(t); o.stop(t + dur + 0.05);
}
// мягкий удар: синус с падающей высотой
function thump(t, f0, f1, dur, vol, out = sfxBus) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.003, vol, dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.05);
}
// шум через фильтр с проездом частоты: шорох, разрыв бумаги, стекло
function hiss(t, dur, { type = 'bandpass', f0 = 1200, f1 = f0, q = 0.9, vol = 0.1, a = 0.005, out = sfxBus, wet = 0 } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loopStart = 0;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  env(g, t, a, vol, dur);
  const n = s.connect(f).connect(g);
  n.connect(out);
  if (wet) { const w = ctx.createGain(); w.gain.value = wet; n.connect(w).connect(sendOf(out)); }
  s.start(t, Math.random() * 1.5); s.stop(t + dur + a + 0.05);
}
// мягкий аккорд-подушка: пары чуть расстроенных треугольников через тёплый фильтр
function pad(freqs, t, dur, { vol = 0.05, att = 2.2, rel = 2.8, cutoff = 900, out = musicBus, wet = 0.35 } = {}) {
  const lp = ctx.createBiquadFilter(), g = ctx.createGain();
  lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 0.4;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + att);
  g.gain.setValueAtTime(vol, t + Math.max(att, dur - rel));
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  lp.connect(g); g.connect(out);
  if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(sendOf(out)); }
  for (const f of freqs) for (const det of [-6, 6]) {
    const o = ctx.createOscillator();
    o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + dur + 0.1);
  }
}

// ---------------------------------------------------------------- звуки событий
const N = (n) => 440 * 2 ** ((n - 69) / 12); // номер ноты MIDI → Гц
const R = (a, b) => a + Math.random() * (b - a);
// Лады: интерфейс — пентатоника ре мажор (D E F# A B), как спокойная петля; бой — ми минор (E G A B D), как петля боя.
// ui(i) / bt(i) — ступень лада в ноту MIDI (0 — D4 / E4, 5 — октавой выше…)
const UI = [62, 64, 66, 69, 71], BT = [64, 67, 69, 71, 74];
const degree = (set, i) => set[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
const ui = (i) => degree(UI, i), bt = (i) => degree(BT, i);
// случайная нота лада в пределах [lo, hi] (MIDI): звон осколков, льда, металла — не мимо тональности
function pick(set, lo, hi) {
  const all = [];
  for (let o = -3; o < 6; o++) for (const n of set) { const m = n + 12 * o; if (m >= lo && m <= hi) all.push(m); }
  return all.length ? all[(Math.random() * all.length) | 0] : lo;
}
// короткая нота со скольжением: пузырёк, «чпок», цифровой сбой
function blip(t, f0, f1, dur, vol, { type = 'sine', out = sfxBus, wet = 0 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.004, vol, dur);
  const n = o.connect(g);
  n.connect(out);
  if (wet) { const w = ctx.createGain(); w.gain.value = wet; n.connect(w).connect(sendOf(out)); }
  o.start(t); o.stop(t + dur + 0.05);
}
// затвор камеры: два сухих щелчка
const shutter = (t, vol = 0.04) => { hiss(t, 0.012, { type: 'highpass', f0: 4200, vol }); hiss(t + 0.03, 0.02, { f0: 1800, q: 2, vol: vol * 0.7 }); };
// деревянный стук: узкий шум и короткая треугольная нота
const wood = (t, f, vol) => { hiss(t, 0.05, { f0: f * 2.2, q: 5, vol: vol * 0.8 }); blip(t, f, f * 0.82, 0.09, vol, { type: 'triangle' }); };

// Сила героини в её сцене выпадения (scenes.js themed, поле accent): k = 0 — вступление (погода, круг чертится),
// 1…3 — три нарастающих удара. Металл — колокольчик с негармоничным отношением частот (1,41 — звенья, 2,76 — сталь),
// стекло и лёд — 5,1. Всё синтез, без записей.
const POWER = {
  bolt: (t, k) => { // молния: треск разряда с ветвлением, гром раскатом
    if (!k) { // гром вдали: раскат в середине (его слышно и в динамике телефона) и низ под ним
      hiss(t, 1.8, { f0: 420, f1: 180, q: 0.8, vol: 0.09, a: 0.5 });
      hiss(t, 1.8, { type: 'lowpass', f0: 150, f1: 70, q: 0.6, vol: 0.06, a: 0.6 });
      return;
    }
    hiss(t, 0.05 + k * 0.02, { type: 'highpass', f0: 3200, vol: 0.09 + k * 0.03 });
    for (let i = 0; i < 2 + k; i++) hiss(t + R(0.005, 0.08), 0.02, { type: 'highpass', f0: R(2500, 6000), vol: 0.05 });
    thump(t + 0.02, 90, 34, 0.3 + k * 0.12, 0.08 + k * 0.035);
    hiss(t + 0.05, 0.6 + k * 0.4, { f0: 900, f1: 220, q: 0.7, vol: 0.06 + k * 0.03, a: 0.04 });
    hiss(t + 0.05, 0.6 + k * 0.4, { type: 'lowpass', f0: 220, f1: 60, q: 0.6, vol: 0.05 + k * 0.025, a: 0.04 });
  },
  frost: (t, k) => { // лёд: стеклянный звон, хруст инея
    if (!k) {
      [95, 98, 102].forEach((n, i) => bell(N(n), t + i * 0.13, { dur: 1.5, vol: 0.024, ratio: 5.1, index: 1.6, wet: 0.8, pan: [-0.5, 0.5, 0][i] }));
      hiss(t, 1.3, { type: 'highpass', f0: 7000, vol: 0.022, a: 0.45 });
      return;
    }
    hiss(t, 0.12, { type: 'highpass', f0: 4000, f1: 2200, vol: 0.1 + k * 0.05 });
    thump(t, 300, 140, 0.08, 0.08 + k * 0.04);
    for (let i = 0; i < 2 + k * 2; i++) bell(N(pick(UI, 100, 112)), t + R(0, 0.12 * k), { dur: R(0.3, 0.7), vol: 0.04 + k * 0.012, ratio: 5.1, index: 2.6, pan: R(-0.7, 0.7), wet: 0.5 });
  },
  chains: (t, k) => { // цепи: звенья лязгают и натягиваются
    if (!k) { for (let i = 0; i < 4; i++) bell(N(pick(UI, 81, 90)), t + i * 0.1 + R(0, 0.03), { dur: 0.25, vol: 0.04, ratio: 1.41, index: 3, wet: 0.3, pan: R(-0.5, 0.5) }); return; }
    for (let i = 0; i < 3 + k * 2; i++) bell(N(pick(UI, 77, 91)), t + i * 0.035 + R(0, 0.015), { dur: R(0.18, 0.35), vol: 0.03 + k * 0.006, ratio: 1.41, index: 4, wet: 0.25, pan: R(-0.6, 0.6) });
    thump(t + 0.12, 180, 90, 0.14, 0.05 + k * 0.03);
    hiss(t, 0.18, { f0: 2400, f1: 1200, q: 2, vol: 0.04 });
  },
  sting: (t, k) => { // бабочки и яд: шелест крыльев, укол иглой
    if (!k) { for (let i = 0; i < 3; i++) hiss(t + i * 0.18, 0.3, { f0: R(2800, 4200), f1: R(1800, 2600), q: 3, vol: 0.09, a: 0.08 }); return; }
    hiss(t, 0.16, { f0: 5200, f1: 2600, q: 3, vol: 0.1 + k * 0.03, a: 0.02 });
    bell(N([0, 100, 102, 105][k]), t + 0.05, { dur: 0.35, vol: 0.05 + k * 0.012, ratio: 7.1, index: 1.2, wet: 0.4 });
    if (k > 1) thump(t + 0.06, 330, 160, 0.08, 0.05 * k);
  },
  slash: (t, k) => { // клинок: свист и звон стали
    if (!k) { hiss(t, 0.45, { f0: 2000, f1: 6000, q: 2.5, vol: 0.05, a: 0.3 }); bell(N(88), t + 0.42, { dur: 0.9, vol: 0.035, ratio: 2.76, index: 2.5, wet: 0.6 }); return; } // из ножен
    hiss(t, 0.14 + k * 0.04, { f0: 6200, f1: 900, q: 1.4, vol: 0.12 + k * 0.035, a: 0.01 });
    bell(N(pick(UI, 85, 90)), t + 0.06, { dur: 0.5 + k * 0.2, vol: 0.05 + k * 0.012, ratio: 2.76, index: 3.2, wet: 0.5 });
    if (k === 3) thump(t + 0.05, 160, 70, 0.2, 0.1);
  },
  swords: (t, k) => { // мечи кольцом: залп свистов, каждый вонзается со звоном
    if (!k) { for (let i = 0; i < 4; i++) bell(N([83, 86, 90, 95][i]), t + i * 0.08, { dur: 0.7, vol: 0.03, ratio: 2.76, index: 2, wet: 0.6, pan: (i - 1.5) * 0.4 }); return; }
    for (let i = 0; i < 1 + k * 2; i++) {
      const s = t + i * 0.04;
      hiss(s, 0.12, { f0: 5000, f1: 1200, q: 1.6, vol: 0.07, a: 0.01 });
      bell(N(pick(UI, 86, 95)), s + 0.09, { dur: 0.4, vol: 0.035, ratio: 2.76, index: 3, pan: R(-0.7, 0.7), wet: 0.4 });
    }
    thump(t + 0.1, 180, 90, 0.12, 0.05 + k * 0.02);
  },
  jabs: (t, k) => { // серия быстрых мягких ударов с выдохом воздуха
    if (!k) { hiss(t, 0.5, { f0: 500, f1: 1400, q: 0.8, vol: 0.08, a: 0.25 }); return; }
    const n = 2 + k * 2;
    for (let i = 0; i < n; i++) { const s = t + i * 0.055; thump(s, 360, 170, 0.07, 0.07 + k * 0.02); hiss(s, 0.05, { f0: 1100, f1: 600, q: 0.8, vol: 0.05 }); }
    if (k === 3) thump(t + n * 0.055, 260, 110, 0.25, 0.13);
  },
  blast: (t, k) => { // взрыв: удар, рёв огня, сыплются обломки
    if (!k) { hiss(t, 1.4, { f0: 260, f1: 420, q: 0.8, vol: 0.1, a: 0.7 }); hiss(t, 1.4, { type: 'lowpass', f0: 140, f1: 200, q: 0.7, vol: 0.05, a: 0.7 }); return; } // гул
    thump(t, 100, 30, 0.4 + k * 0.15, 0.12 + k * 0.04);
    hiss(t, 0.5 + k * 0.25, { type: 'lowpass', f0: 3200, f1: 180, q: 0.6, vol: 0.1 + k * 0.04, a: 0.008 });
    for (let i = 0; i < k * 3; i++) hiss(t + R(0.1, 0.5), 0.04, { f0: R(1200, 3000), q: 2, vol: 0.03 });
  },
  pulse: (t, k) => { // волна силы: тёплый толчок через «вау»-фильтр и колокольчик
    if (!k) { thump(t, 140, 90, 0.25, 0.07); thump(t + 0.4, 140, 90, 0.25, 0.055); return; } // сердце
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = N([0, 45, 47, 50][k]);
    lp.type = 'lowpass'; lp.Q.value = 6;
    lp.frequency.setValueAtTime(200, t); lp.frequency.exponentialRampToValueAtTime(1800 + k * 600, t + 0.12); lp.frequency.exponentialRampToValueAtTime(220, t + 0.6);
    env(g, t, 0.02, 0.06 + k * 0.016, 0.6);
    o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + 0.7);
    bell(N([0, 76, 78, 81][k]), t + 0.05, { dur: 1, vol: 0.04, wet: 0.7 });
  },
  crush: (t, k) => { // давление силой мысли: гул сжимается и схлопывается
    if (!k) {
      const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(98, t); o.frequency.linearRampToValueAtTime(110, t + 1.4);
      lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(700, t + 1.2);
      env(g, t, 0.6, 0.04, 1);
      o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + 1.7);
      return;
    }
    hiss(t, 0.3, { type: 'lowpass', f0: 300, f1: 2400, q: 1, vol: 0.04 + k * 0.015, a: 0.28 });
    thump(t + 0.3, 80, 28, 0.35 + k * 0.1, 0.05 + k * 0.02);
    thump(t + 0.3, 260, 120, 0.12, 0.04 + k * 0.02);
    if (k > 1) hiss(t + 0.31, 0.2, { type: 'highpass', f0: 1800, vol: 0.018 * k });
  },
  beam: (t, k) => { // столп света: сияние нарастает и звенит
    if (!k) { [76, 83, 88].forEach((n, i) => bell(N(n), t + i * 0.15, { dur: 1.6, vol: 0.024, wet: 0.9, index: 1.2 })); return; }
    hiss(t, 0.4 + k * 0.1, { type: 'highpass', f0: 2000, f1: 8000, vol: 0.03 + k * 0.014, a: 0.05 });
    [76, 81, 85, 88, 93].slice(0, 2 + k).forEach((n, i) => bell(N(n), t + i * 0.05, { dur: 1.2, vol: 0.025 + k * 0.004, wet: 0.7, index: 1.6 }));
    thump(t, 180, 90, 0.2, 0.05 + k * 0.03);
  },
};

// Способности карт (battle-abilities.js): у каждой свой звук, время — от начала её анимации (docs/sposobnosti-animacii.md).
// Тембр по роли: Муза — мягкий щипок и воздух, Звезда — звон и щелчок затвора, Икона — стекло и глухой удар, Бунтарка —
// треск помех и разряд. Ноты — ми минор боя (bt), ударные части без высоты.
const ABIL = {
  // флакон летит — стекло бьётся — шипение
  poison: (t) => {
    hiss(t + 0.14, 0.3, { f0: 1400, f1: 3200, q: 1.4, vol: 0.035, a: 0.2 });
    hiss(t + 0.44, 0.05, { type: 'highpass', f0: 3600, vol: 0.11 }); bell(N(bt(13)), t + 0.44, { dur: 0.3, vol: 0.05, ratio: 5.1, index: 3, wet: 0.3 });
    thump(t + 0.44, 300, 170, 0.09, 0.07);
    hiss(t + 0.52, 0.45, { f0: 3000, f1: 5200, q: 2.2, vol: 0.04, a: 0.04 });
  },
  'poison:tick': (t) => { hiss(t, 0.18, { f0: 3200, f1: 4800, q: 2.4, vol: 0.035, a: 0.02 }); pluck(N(bt(3)), t + 0.02, { vol: 0.04, dur: 0.3, wet: 0.3 }); },
  // щит встаёт, шипы выщёлкиваются по кругу
  thorns: (t) => {
    thump(t, 240, 150, 0.1, 0.07); hiss(t, 0.1, { f0: 1800, q: 2, vol: 0.04 });
    for (let k = 0; k < 3; k++) { bell(N(bt(9 + k)), t + 0.15 + k * 0.06, { dur: 0.22, vol: 0.035, ratio: 5.1, index: 2.6, wet: 0.25 }); hiss(t + 0.15 + k * 0.06, 0.02, { type: 'highpass', f0: 4200, vol: 0.05 }); }
  },
  'thorns:back': (t) => { hiss(t, 0.05, { type: 'highpass', f0: 3800, vol: 0.08 }); bell(N(bt(12)), t + 0.01, { dur: 0.25, vol: 0.04, ratio: 5.1, index: 3, wet: 0.3 }); thump(t + 0.2, 260, 160, 0.08, 0.06); },
  // россыпь звонов сверху вниз, свист
  starfall: (t) => {
    for (let k = 0; k < 7; k++) bell(N(bt(14 - k)), t + k * 0.04, { dur: 0.5, vol: 0.022, ratio: 5.1, index: 1.2, wet: 0.6, pan: k % 2 ? 0.4 : -0.4 });
    hiss(t, 0.45, { f0: 5200, f1: 1400, q: 1.2, vol: 0.05, a: 0.2 });
  },
  'starfall:hit': (t) => { thump(t, 190, 80, 0.2, 0.2); hiss(t, 0.08, { f0: 1500, vol: 0.08 }); bell(N(bt(8)), t, { dur: 0.5, vol: 0.05, wet: 0.4 }); },
  // ткань падает с весом, пауза, рывок в сторону
  kidnap: (t) => {
    hiss(t + 0.15, 0.2, { type: 'lowpass', f0: 1400, f1: 500, q: 0.7, vol: 0.12, a: 0.04 });
    thump(t + 0.31, 150, 80, 0.14, 0.14); hiss(t + 0.31, 0.06, { f0: 900, vol: 0.05 });
    hiss(t + 0.46, 0.28, { f0: 700, f1: 3400, q: 1, vol: 0.09, a: 0.12 });
  },
  'kidnap:back': (t) => { hiss(t, 0.26, { f0: 3200, f1: 700, q: 1, vol: 0.08, a: 0.05 }); thump(t + 0.22, 200, 110, 0.1, 0.08); },
  // треск линии-крюка, звон кристалла, второй звон — кристалл у вора
  steal: (t) => {
    hiss(t + 0.12, 0.2, { type: 'highpass', f0: 2600, vol: 0.05, a: 0.01 }); blip(t + 0.12, N(bt(6)), N(bt(11)), 0.2, 0.03, { type: 'square' });
    bell(N(bt(12)), t + 0.34, { dur: 0.35, vol: 0.05, ratio: 5.1, index: 1.3, wet: 0.35 });
    bell(N(bt(14)), t + 0.78, { dur: 0.4, vol: 0.045, ratio: 5.1, index: 1.3, wet: 0.35 });
  },

  // ---- Муза: мягкий щипок и воздух
  // два восходящих щипка; тик — один тихий
  regen: (t) => { pluck(N(bt(4)), t + 0.15, { vol: 0.07, dur: 0.5 }); pluck(N(bt(7)), t + 0.44, { vol: 0.07, dur: 0.7 }); },
  'regen:tick': (t) => { pluck(N(bt(7)), t, { vol: 0.045, dur: 0.5 }); hiss(t, 0.2, { f0: 2400, f1: 3600, q: 1.6, vol: 0.02, a: 0.06 }); },
  // всплеск и чистый высокий щипок
  cleanse: (t) => { hiss(t + 0.2, 0.42, { f0: 900, f1: 3200, q: 0.9, vol: 0.06, a: 0.12 }); pluck(N(bt(12)), t + 0.56, { vol: 0.06, dur: 0.8 }); },
  // три затухающих щипка вниз; проснулась — короткий звон
  lullaby: (t) => { [9, 7, 4].forEach((n, k) => pluck(N(bt(n)), t + 0.15 + k * 0.18, { vol: 0.07 - k * 0.018, dur: 0.9, bright: 2200 })); },
  'lullaby:wake': (t) => { bell(N(bt(11)), t, { dur: 0.3, vol: 0.04, wet: 0.3 }); hiss(t, 0.08, { f0: 2600, f1: 4200, q: 1.4, vol: 0.03 }); },
  // два щелчка и короткий аккорд
  encore: (t) => {
    for (const d of [0, 0.09]) hiss(t + d, 0.025, { type: 'highpass', f0: 3600, vol: 0.07 });
    [4, 6, 8].forEach((n) => pluck(N(bt(n)), t + 0.34, { vol: 0.045, dur: 0.6 }));
  },
  // долгое шипение с тремя тихими щелчками
  plague: (t) => {
    hiss(t + 0.18, 0.76, { f0: 2400, f1: 4400, q: 1.8, vol: 0.045, a: 0.2 });
    for (let k = 0; k < 3; k++) hiss(t + 0.34 + k * 0.2, 0.02, { type: 'highpass', f0: 4000, vol: 0.04 });
  },
  // два щипка в терцию, одновременно
  heal2: (t) => { for (const d of [0.15, 0.48]) { pluck(N(bt(5)), t + d, { vol: d > 0.2 ? 0.05 : 0.065, dur: 0.7 }); pluck(N(bt(7)), t + d, { vol: d > 0.2 ? 0.05 : 0.065, dur: 0.7 }); } },
  // резкий щипок, потом восходящий перелив — урон становится лечением
  vampire: (t) => {
    pluck(N(bt(2)), t + 0.14, { vol: 0.09, dur: 0.25, bright: 5200, wet: 0.2 });
    [4, 5, 7, 9].forEach((n, k) => pluck(N(bt(n)), t + 0.46 + k * 0.1, { vol: 0.045, dur: 0.6 }));
  },
  'vampire:hit': (t) => { thump(t, 230, 120, 0.1, 0.1); hiss(t, 0.05, { f0: 1800, vol: 0.06 }); },
  // низкий гул, на обмене — два встречных перелива
  lifeswap: (t) => {
    blip(t, 110, 86, 0.6, 0.05);
    [3, 4, 5, 6].forEach((n, k) => pluck(N(bt(n)), t + 0.6 + k * 0.06, { vol: 0.045, dur: 0.6 }));
    [10, 9, 8, 7].forEach((n, k) => pluck(N(bt(n)), t + 0.6 + k * 0.06, { vol: 0.04, dur: 0.6 }));
  },
  // хор-подложка из трёх нот и чистый щипок на проявлении
  revive: (t) => {
    [4, 6, 8].forEach((n, k) => bell(N(bt(n)), t + k * 0.15, { dur: 1.3, vol: 0.03, ratio: 2, index: 0.8, wet: 0.7 }));
    pluck(N(bt(11)), t + 0.82, { vol: 0.08, dur: 1 });
  },

  // ---- Звезда: звон и щелчок затвора
  // два щелчка затвора, второй громче
  'double:1': (t) => { hiss(t + 0.17, 0.03, { type: 'highpass', f0: 3800, vol: 0.07 }); bell(N(bt(9)), t + 0.19, { dur: 0.25, vol: 0.035, wet: 0.3 }); },
  'double:2': (t) => { hiss(t + 0.21, 0.035, { type: 'highpass', f0: 3600, vol: 0.11 }); thump(t + 0.23, 200, 100, 0.14, 0.14); bell(N(bt(11)), t + 0.23, { dur: 0.4, vol: 0.05, wet: 0.35 }); },
  // низкий удар и короткий треск: она платит собой
  allin: (t) => { thump(t, 150, 70, 0.2, 0.12); for (let k = 0; k < 3; k++) hiss(t + 0.05 + k * 0.05, 0.02, { type: 'highpass', f0: 3000 + k * 600, vol: 0.06 }); },
  'allin:hit': (t) => { hiss(t, 0.2, { f0: 2400, f1: 900, q: 1, vol: 0.05, a: 0.08 }); thump(t + 0.23, 170, 60, 0.3, 0.22); bell(N(bt(7)), t + 0.23, { dur: 0.6, vol: 0.06, wet: 0.4 }); },
  'allin:self': (t) => { blip(t, N(bt(5)), N(bt(1)), 0.22, 0.04); hiss(t, 0.1, { f0: 1400, vol: 0.04 }); },
  // свист и стеклянный щелчок
  pierce: (t) => { hiss(t, 0.18, { f0: 2200, f1: 5200, q: 2, vol: 0.04, a: 0.1 }); },
  'pierce:hit': (t) => { hiss(t, 0.14, { f0: 5200, f1: 2800, q: 2.4, vol: 0.06, a: 0.02 }); hiss(t + 0.14, 0.025, { type: 'highpass', f0: 4400, vol: 0.1 }); bell(N(bt(13)), t + 0.14, { dur: 0.3, vol: 0.05, ratio: 5.1, index: 3, wet: 0.3 }); },
  // щелчок затвора и высокий звон
  blind: (t) => { hiss(t + 0.15, 0.03, { type: 'highpass', f0: 3600, vol: 0.08 }); },
  'blind:hit': (t) => { hiss(t, 0.035, { type: 'highpass', f0: 4200, vol: 0.12 }); bell(N(bt(14)), t + 0.01, { dur: 0.9, vol: 0.05, ratio: 5.1, index: 1.4, wet: 0.6 }); },
  // шорох раскрытия, два свиста; веер щёлкает и складывается
  fan: (t) => {
    hiss(t, 0.14, { f0: 2000, f1: 3600, q: 1.2, vol: 0.05, a: 0.04 });
    hiss(t + 0.14, 0.34, { f0: 1200, f1: 3200, q: 1.4, vol: 0.05, a: 0.1 });
    hiss(t + 0.52, 0.03, { type: 'highpass', f0: 3400, vol: 0.08 });
  },
  'fan:hit': (t) => { hiss(t, 0.06, { f0: 3200, f1: 1800, q: 1.6, vol: 0.07 }); bell(N(bt(10)), t, { dur: 0.3, vol: 0.04, wet: 0.35 }); },
  // сухой щелчок затвора; на добивании — с низким ударом
  execute: (t) => { hiss(t + 0.16, 0.025, { type: 'highpass', f0: 3200, vol: 0.07 }); hiss(t + 0.26, 0.03, { type: 'highpass', f0: 2600, vol: 0.1 }); },
  'execute:hit': (t) => { thump(t, 210, 110, 0.14, 0.14); hiss(t, 0.05, { f0: 1600, vol: 0.06 }); },
  'execute:kill': (t) => { hiss(t, 0.04, { type: 'highpass', f0: 3000, vol: 0.14 }); thump(t, 120, 45, 0.4, 0.26); bell(N(bt(4)), t + 0.02, { dur: 0.9, vol: 0.05, wet: 0.5 }); bell(N(bt(12)), t + 0.62, { dur: 0.5, vol: 0.04, wet: 0.4 }); },
  // тихий набор высоты и сухой щелчок
  sniper: (t) => { blip(t + 0.1, N(bt(4)), N(bt(11)), 0.42, 0.025); },
  'sniper:hit': (t) => { hiss(t, 0.03, { type: 'highpass', f0: 2800, vol: 0.16 }); thump(t + 0.05, 220, 90, 0.16, 0.16); bell(N(bt(12)), t + 0.06, { dur: 0.35, vol: 0.04, ratio: 5.1, index: 2, wet: 0.3 }); },
  // искра уходит вверх; падение — свист с понижением и тяжёлый удар
  meteor: (t) => { bell(N(bt(12)), t + 0.06, { dur: 0.4, vol: 0.04, wet: 0.4 }); hiss(t + 0.06, 0.3, { f0: 1600, f1: 5200, q: 2, vol: 0.035, a: 0.1 }); },
  'meteor:fall': (t) => { hiss(t + 0.05, 0.34, { f0: 4200, f1: 600, q: 1.4, vol: 0.08, a: 0.2 }); },
  'meteor:hit': (t) => { thump(t, 120, 42, 0.42, 0.3); hiss(t, 0.22, { type: 'lowpass', f0: 1800, f1: 400, q: 0.7, vol: 0.14, a: 0.005 }); bell(N(bt(1)), t + 0.02, { dur: 0.8, vol: 0.05, wet: 0.5 }); },
  // три восходящих звона и ещё один — кайма встала
  starhour: (t) => { [8, 10, 12].forEach((n, k) => bell(N(bt(n)), t + 0.15 + k * 0.14, { dur: 0.5, vol: 0.04, wet: 0.5 })); bell(N(bt(14)), t + 0.6, { dur: 0.8, vol: 0.05, wet: 0.6 }); },

  // ---- Икона: стекло и глухой удар
  // щит выскакивает, разгон — глухой удар со стеклянным призвуком
  bash: (t) => { thump(t, 240, 150, 0.1, 0.07); hiss(t + 0.14, 0.22, { type: 'lowpass', f0: 500, f1: 1600, q: 0.7, vol: 0.08, a: 0.18 }); },
  'bash:hit': (t) => { thump(t, 180, 70, 0.26, 0.22); bell(N(bt(10)), t, { dur: 0.35, vol: 0.05, ratio: 5.1, index: 3, wet: 0.3 }); },
  // удар и мягкий стеклянный перезвон над подругой
  cover: (t) => { hiss(t + 0.14, 0.16, { f0: 1400, f1: 2600, q: 1.2, vol: 0.04, a: 0.08 }); [9, 11].forEach((n, k) => bell(N(bt(n)), t + 0.76 + k * 0.08, { dur: 0.5, vol: 0.035, ratio: 5.1, index: 1.6, wet: 0.5 })); },
  'cover:hit': (t) => { thump(t, 200, 110, 0.14, 0.14); bell(N(bt(8)), t, { dur: 0.25, vol: 0.035, ratio: 5.1, index: 2.6, wet: 0.3 }); },
  // аккорд и короткий «шорох зала»; удар по ней — звон кристалла
  ovation: (t) => { [4, 6, 9].forEach((n) => bell(N(bt(n)), t + 0.15, { dur: 0.7, vol: 0.03, wet: 0.5 })); hiss(t + 0.2, 0.36, { f0: 1800, q: 0.5, vol: 0.035, a: 0.12 }); },
  'ovation:gain': (t) => { bell(N(bt(12)), t, { dur: 0.3, vol: 0.045, ratio: 5.1, index: 1.3, wet: 0.35 }); bell(N(bt(14)), t + 0.36, { dur: 0.4, vol: 0.04, ratio: 5.1, index: 1.3, wet: 0.35 }); },
  // девять стеклянных щелчков по восходящей
  wall: (t) => { for (let k = 0; k < 9; k++) bell(N(bt(4 + k)), t + 0.14 + k * 0.04, { dur: 0.18, vol: 0.03, ratio: 5.1, index: 2.6, wet: 0.25 }); },
  // нарастающий гул и удар
  revenge: (t) => { blip(t, 80, 170, 0.28, 0.06); hiss(t + 0.26, 0.16, { f0: 1200, f1: 2800, q: 1.2, vol: 0.05, a: 0.04 }); },
  'revenge:hit': (t) => { thump(t, 150, 55, 0.34, 0.24); bell(N(bt(9)), t, { dur: 0.45, vol: 0.05, ratio: 5.1, index: 3, wet: 0.35 }); },
  // стеклянный звон; возврат — тот же удар, выше на тон
  reflect: (t) => { bell(N(bt(11)), t, { dur: 0.5, vol: 0.045, ratio: 5.1, index: 2, wet: 0.45 }); bell(N(bt(13)), t + 0.17, { dur: 0.6, vol: 0.035, ratio: 5.1, index: 2, wet: 0.5 }); },
  'reflect:back': (t) => { hiss(t, 0.03, { type: 'highpass', f0: 4200, vol: 0.09 }); bell(N(bt(12)), t, { dur: 0.45, vol: 0.05, ratio: 5.1, index: 2.4, wet: 0.4 }); },
  // низкий стеклянный удар; ответ — короткий свист
  guard: (t) => { thump(t + 0.16, 200, 120, 0.14, 0.1); bell(N(bt(2)), t + 0.16, { dur: 0.5, vol: 0.045, ratio: 5.1, index: 2, wet: 0.35 }); },
  'guard:hit': (t) => { hiss(t, 0.14, { f0: 1200, f1: 3600, q: 1.4, vol: 0.06, a: 0.04 }); thump(t + 0.16, 210, 110, 0.14, 0.12); },
  // три нарастающих удара-ожидания и один тяжёлый
  judgment: (t) => {
    for (let k = 0; k < 3; k++) thump(t + k * 0.15, 160, 110, 0.12, 0.06 + k * 0.03);
    hiss(t + 0.45, 0.25, { f0: 1400, f1: 3200, q: 1.4, vol: 0.05, a: 0.1 });
    thump(t + 0.7, 110, 45, 0.4, 0.28); bell(N(bt(1)), t + 0.7, { dur: 0.9, vol: 0.05, ratio: 5.1, index: 2, wet: 0.5 });
  },
  // восходящий стеклянный перебор и чистый аккорд; срок вышел — тихий перезвон вниз
  dome: (t) => {
    for (let k = 0; k < 7; k++) bell(N(bt(4 + k)), t + 0.3 + k * 0.07, { dur: 0.25, vol: 0.028, ratio: 5.1, index: 2.2, wet: 0.35 });
    [8, 10, 12].forEach((n) => bell(N(bt(n)), t + 0.82, { dur: 1.1, vol: 0.035, wet: 0.6 }));
  },
  'dome:end': (t) => { [12, 10, 8].forEach((n, k) => bell(N(bt(n)), t + k * 0.06, { dur: 0.25, vol: 0.025, ratio: 5.1, index: 2.4, wet: 0.4 })); },

  // ---- Бунтарка: треск помех и разряд
  // натяжение струны и щелчок
  frame: (t) => { blip(t + 0.2, N(bt(2)), N(bt(6)), 0.14, 0.035, { type: 'sawtooth' }); hiss(t + 0.33, 0.025, { type: 'highpass', f0: 3400, vol: 0.07 }); },
  'frame:hit': (t) => { thump(t + 0.23, 210, 100, 0.16, 0.16); hiss(t + 0.23, 0.05, { f0: 2000, vol: 0.06 }); blip(t + 0.6, N(bt(9)), N(bt(4)), 0.12, 0.02, { type: 'square' }); },
  // свист и влажный шлепок
  mark: (t) => { hiss(t + 0.12, 0.24, { f0: 1400, f1: 3400, q: 1.6, vol: 0.045, a: 0.08 }); thump(t + 0.36, 260, 140, 0.08, 0.1); hiss(t + 0.36, 0.06, { type: 'lowpass', f0: 1200, vol: 0.09 }); },
  // щелчок и звон; уголок защёлкивается
  stash: (t) => {
    hiss(t + 0.02, 0.025, { type: 'highpass', f0: 3200, vol: 0.07 });
    bell(N(bt(12)), t + 0.2, { dur: 0.3, vol: 0.045, ratio: 5.1, index: 1.3, wet: 0.35 });
    hiss(t + 0.4, 0.02, { type: 'highpass', f0: 2600, vol: 0.06 });
    bell(N(bt(14)), t + 0.56, { dur: 0.4, vol: 0.045, ratio: 5.1, index: 1.3, wet: 0.35 });
  },
  // скрип трости; рывок — короткий свист, запасная встала на подиум
  kick: (t) => { blip(t, 170, 250, 0.2, 0.025, { type: 'square' }); thump(t + 0.2, 220, 150, 0.06, 0.06); },
  'kick:out': (t) => { hiss(t, 0.26, { f0: 700, f1: 3200, q: 1, vol: 0.08, a: 0.1 }); thump(t + 0.56, 200, 110, 0.1, 0.09); },
  // щелчок хлыста, звон осколков, удар
  disarm: (t) => { hiss(t + 0.13, 0.12, { f0: 900, f1: 3000, q: 1.2, vol: 0.05, a: 0.1 }); hiss(t + 0.25, 0.03, { type: 'highpass', f0: 3600, vol: 0.14 }); },
  'disarm:strip': (t) => { [13, 11, 14].forEach((n, k) => bell(N(bt(n)), t + k * 0.04, { dur: 0.22, vol: 0.035, ratio: 5.1, index: 3, wet: 0.3 })); hiss(t, 0.1, { type: 'highpass', f0: 4200, vol: 0.06 }); },
  'disarm:hit': (t) => { blip(t, N(bt(11)), N(bt(4)), 0.14, 0.03, { type: 'square' }); thump(t + 0.15, 190, 80, 0.2, 0.18); },
  // два щелчка затвора и треск помехи
  scandal: (t) => {
    for (const d of [0.42, 0.48]) hiss(t + d, 0.025, { type: 'highpass', f0: 3600, vol: 0.08 });
    for (let k = 0; k < 4; k++) hiss(t + 0.53 + k * 0.035, 0.02, { type: 'highpass', f0: 2400 + (k % 2) * 1800, vol: 0.05 });
  },
  // щелчок пальцев, разряд и двойной удар
  discord: (t) => { hiss(t, 0.02, { type: 'highpass', f0: 3000, vol: 0.08 }); blip(t + 0.16, 900, 300, 0.14, 0.035, { type: 'square' }); hiss(t + 0.16, 0.16, { type: 'highpass', f0: 2600, vol: 0.05, a: 0.01 }); },
  'discord:hit': (t) => { thump(t + 0.22, 200, 90, 0.18, 0.18); thump(t + 0.3, 170, 80, 0.16, 0.12); hiss(t + 0.22, 0.06, { f0: 1800, vol: 0.07 }); },
  // обрыв гула, треск помех, щелчок включения
  riot: (t) => {
    blip(t, 140, 40, 0.14, 0.08);
    for (let k = 0; k < 7; k++) hiss(t + 0.1 + k * 0.07, 0.03, { type: 'highpass', f0: 1800 + ((k * 7) % 5) * 700, vol: 0.05 });
    thump(t + 0.56, 130, 60, 0.24, 0.16);
    hiss(t + 1.0, 0.025, { type: 'highpass', f0: 3200, vol: 0.07 }); bell(N(bt(8)), t + 1.02, { dur: 0.5, vol: 0.03, wet: 0.5 });
  },

  // ---- каноничные приёмы Mythic (battle-own.js): '<способность>@<карта>', у той же способности звук свой. Заявка играет в
  // начале сцены, остальное зовут её такты: ':hit' — удар по цели, ':end' / ':break' — финал, ':hold' — захват, ':up' —
  // карта встала, свои — ':ice', ':beat', ':clang', ':seal', ':tap'. Общий удар главного кадра — 'own:impact'.
  // Только синтез, как и всё в игре: озвучку и музыку из аниме брать нельзя
  'own:impact': (t) => { thump(t, 140, 46, 0.34, 0.22); hiss(t, 0.09, { type: 'highpass', f0: 2600, vol: 0.1 }); hiss(t + 0.02, 0.36, { type: 'lowpass', f0: 900, f1: 220, vol: 0.1, a: 0.01 }); },
  // Люси, «Урано Метрия»: ключ поворачивается в замке — два щелчка, восходящий перезвон, небо раскрывается
  'starfall@ft-4': (t) => {
    hiss(t + 0.15, 0.02, { type: 'highpass', f0: 3400, vol: 0.07 }); hiss(t + 0.25, 0.025, { type: 'highpass', f0: 2600, vol: 0.09 });
    [4, 6, 8, 10, 12, 14].forEach((n, k) => bell(N(bt(n)), t + 0.12 + k * 0.045, { dur: 0.6, vol: 0.024, ratio: 3.5, index: 1.4, wet: 0.6, pan: k % 2 ? 0.35 : -0.35 }));
    hiss(t + 0.12, 0.4, { f0: 900, f1: 4200, q: 1.1, vol: 0.035, a: 0.25 });
  },
  'starfall@ft-4:hit': (t) => { bell(N(bt(13)), t, { dur: 0.45, vol: 0.05, ratio: 5.1, index: 1.6, wet: 0.5 }); thump(t, 230, 110, 0.16, 0.16); hiss(t, 0.06, { f0: 2200, vol: 0.07 }); },
  'starfall@ft-4:end': (t) => { [8, 10, 12, 15].forEach((n) => bell(N(bt(n)), t, { dur: 1.1, vol: 0.03, wet: 0.7 })); },
  // Основательница, «Первая звезда» (19.11.2026): два удара сердца, восходящая музыкальная шкатулка, тёплый аккорд
  'starfall@founder': (t) => {
    thump(t + 0.05, 120, 60, 0.18, 0.18); thump(t + 0.32, 130, 64, 0.16, 0.16);
    [7, 9, 11, 12, 14, 16].forEach((n, k) => bell(N(bt(n)), t + 0.45 + k * 0.06, { dur: 0.7, vol: 0.026, ratio: 2, index: 1.1, wet: 0.65, pan: k % 2 ? 0.3 : -0.3 }));
    hiss(t + 0.4, 0.45, { f0: 1200, f1: 5200, q: 1, vol: 0.03, a: 0.3 });
  },
  'starfall@founder:hit': (t) => { bell(N(bt(14)), t, { dur: 0.5, vol: 0.05, ratio: 2, index: 1.2, wet: 0.5 }); thump(t, 200, 90, 0.16, 0.15); hiss(t, 0.06, { f0: 2600, vol: 0.06 }); },
  'starfall@founder:end': (t) => { [7, 11, 14, 19].forEach((n, k) => bell(N(bt(n)), t + k * 0.03, { dur: 1.3, vol: 0.03, ratio: 2, wet: 0.75 })); thump(t, 110, 50, 0.3, 0.2); },
  // Рукия, «Белая луна»: звон клинка, холодный ветер, лёд схватывается и трескается
  'riot@bleach-5': (t) => {
    bell(N(bt(13)), t, { dur: 0.9, vol: 0.04, ratio: 5.1, index: 1.1, wet: 0.6 });
    hiss(t + 0.08, 0.5, { f0: 700, f1: 3800, q: 1.4, vol: 0.05, a: 0.3 });
    thump(t + 0.3, 260, 120, 0.2, 0.1); hiss(t + 0.3, 0.3, { type: 'highpass', f0: 2400, vol: 0.05, a: 0.02 });
  },
  'riot@bleach-5:ice': (t) => {
    for (let k = 0; k < 3; k++) hiss(t + k * 0.03, 0.02, { type: 'highpass', f0: 3200 + k * 900, vol: 0.06 });
    bell(N(pick(BT, 84, 96)), t + 0.02, { dur: 0.3, vol: 0.035, ratio: 5.1, index: 2.6, wet: 0.35 });
  },
  'riot@bleach-5:break': (t) => {
    hiss(t, 0.14, { type: 'highpass', f0: 3600, vol: 0.09 }); thump(t, 240, 110, 0.14, 0.1);
    [14, 12, 10].forEach((n, k) => bell(N(bt(n)), t + k * 0.05, { dur: 0.3, vol: 0.03, ratio: 5.1, index: 2.4, wet: 0.4 }));
  },
  // Сёко, обратная техника: два удара сердца, тёплый перебор; карта встаёт — удары громче и чистый щипок
  'revive@jjk-4': (t) => {
    hiss(t + 0.05, 0.36, { f0: 500, f1: 1800, q: 1.2, vol: 0.04, a: 0.3 });
    [4, 6, 8].forEach((n, k) => bell(N(bt(n)), t + 0.42 + k * 0.13, { dur: 1.1, vol: 0.028, ratio: 2, index: 0.8, wet: 0.7 }));
  },
  'revive@jjk-4:beat': (t) => { thump(t, 150, 70, 0.12, 0.18); hiss(t, 0.05, { type: 'lowpass', f0: 600, vol: 0.07 }); },
  'revive@jjk-4:up': (t) => {
    for (const [d, v] of [[0, 0.2], [0.2, 0.15]]) { thump(t + d, 160, 70, 0.13, v); hiss(t + d, 0.05, { type: 'lowpass', f0: 700, vol: 0.07 }); }
    pluck(N(bt(11)), t + 0.22, { vol: 0.08, dur: 1 });
  },
  // Эрза, «Адамантовый доспех»: сталь съезжается, удар-звон стыка, гул кольца; срок вышел — накладки падают
  'dome@ft-1': (t) => { hiss(t + 0.05, 0.36, { f0: 500, f1: 2600, q: 1.2, vol: 0.06, a: 0.3 }); hiss(t + 0.54, 0.16, { f0: 900, f1: 3200, q: 1.4, vol: 0.05, a: 0.1 }); },
  'dome@ft-1:clang': (t) => {
    thump(t, 180, 70, 0.26, 0.24); hiss(t, 0.06, { type: 'highpass', f0: 3000, vol: 0.12 });
    bell(N(bt(5)), t, { dur: 0.9, vol: 0.05, ratio: 5.1, index: 4, wet: 0.45 }); bell(N(bt(5)) * 1.012, t, { dur: 0.7, vol: 0.03, ratio: 6.7, index: 3, wet: 0.3 });
    [8, 10].forEach((n) => bell(N(bt(n)), t + 0.14, { dur: 1, vol: 0.03, wet: 0.6 }));
  },
  'dome@ft-1:end': (t) => {
    [11, 9, 7].forEach((n, k) => { bell(N(bt(n)), t + k * 0.07, { dur: 0.22, vol: 0.03, ratio: 6.7, index: 3.4, wet: 0.3 }); hiss(t + k * 0.07, 0.02, { type: 'highpass', f0: 2800, vol: 0.05 }); });
  },
  // Хэнкок, «Мэро Мэро Меллоу»: два мягких щипка вверх и воздух луча; камень трескается; чистый аккорд
  'starfall@onepiece-1': (t) => {
    pluck(N(bt(8)), t, { vol: 0.06, dur: 0.5 }); pluck(N(bt(11)), t + 0.1, { vol: 0.07, dur: 0.6 });
    hiss(t + 0.13, 0.3, { f0: 1200, f1: 3600, q: 1.2, vol: 0.04, a: 0.2 });
  },
  'starfall@onepiece-1:hit': (t) => { thump(t, 200, 90, 0.16, 0.17); hiss(t, 0.05, { type: 'highpass', f0: 2600, vol: 0.1 }); hiss(t + 0.03, 0.12, { f0: 900, f1: 500, q: 1, vol: 0.06 }); },
  'starfall@onepiece-1:end': (t) => { [8, 11, 13].forEach((n) => bell(N(bt(n)), t, { dur: 0.9, vol: 0.03, wet: 0.6 })); },
  // Нами, гроза: ветер и глухой раскат; молния — сухой треск и удар; раскат уходит
  'starfall@onepiece-3': (t) => {
    hiss(t, 0.45, { f0: 500, f1: 2200, q: 0.9, vol: 0.06, a: 0.3 });
    hiss(t + 0.12, 0.4, { type: 'lowpass', f0: 500, f1: 260, vol: 0.09, a: 0.08 }); thump(t + 0.12, 150, 60, 0.35, 0.12);
  },
  'starfall@onepiece-3:hit': (t) => { hiss(t, 0.04, { type: 'highpass', f0: 3800, vol: 0.14 }); blip(t, 1400, 300, 0.1, 0.035, { type: 'sawtooth' }); thump(t + 0.02, 210, 80, 0.2, 0.18); },
  'starfall@onepiece-3:end': (t) => { hiss(t, 0.5, { type: 'lowpass', f0: 600, f1: 240, vol: 0.08, a: 0.05 }); thump(t, 140, 50, 0.4, 0.12); },
  // Йоруичи, «Шунко»: частый треск разряда и взлёт; мгновенный шаг — щелчок и короткий звон; разряд гаснет
  'starfall@bleach-1': (t) => {
    for (let k = 0; k < 6; k++) hiss(t + k * 0.03, 0.018, { type: 'highpass', f0: 2600 + ((k * 5) % 4) * 800, vol: 0.06 });
    blip(t + 0.18, N(bt(6)), N(bt(13)), 0.1, 0.03, { type: 'square' });
  },
  'starfall@bleach-1:hit': (t) => { hiss(t, 0.02, { type: 'highpass', f0: 4200, vol: 0.12 }); bell(N(bt(14)), t, { dur: 0.22, vol: 0.04, ratio: 5.1, index: 2.2, wet: 0.3 }); thump(t, 250, 120, 0.1, 0.14); },
  'starfall@bleach-1:end': (t) => { for (let k = 0; k < 3; k++) hiss(t + k * 0.04, 0.02, { type: 'highpass', f0: 3000, vol: 0.05 }); bell(N(bt(10)), t, { dur: 0.7, vol: 0.03, wet: 0.6 }); },
  // Мицури, Дыхание любви: взмах ленты и два щипка; хлёсткий щелчок; мягкий аккорд
  'starfall@kny-1': (t) => {
    hiss(t + 0.05, 0.26, { f0: 700, f1: 3200, q: 1.1, vol: 0.07, a: 0.16 });
    pluck(N(bt(8)), t + 0.08, { vol: 0.05, dur: 0.5 }); pluck(N(bt(10)), t + 0.18, { vol: 0.05, dur: 0.5 });
  },
  'starfall@kny-1:hit': (t) => { hiss(t, 0.03, { type: 'highpass', f0: 3400, vol: 0.13 }); thump(t, 230, 110, 0.14, 0.15); pluck(N(pick(BT, 76, 88)), t + 0.01, { vol: 0.04, dur: 0.3, wet: 0.3 }); },
  'starfall@kny-1:end': (t) => { [8, 10, 13].forEach((n, k) => pluck(N(bt(n)), t + k * 0.04, { vol: 0.05, dur: 0.8 })); },
  // Микаса, привод: шипение газа и взвизг троса; два клинка подряд; звон стали
  'starfall@aot-1': (t) => {
    hiss(t, 0.2, { f0: 2200, f1: 700, q: 1.2, vol: 0.07, a: 0.02 });
    blip(t + 0.04, 320, 1700, 0.13, 0.03, { type: 'sawtooth' }); blip(t + 0.1, 320, 1500, 0.13, 0.025, { type: 'sawtooth' });
  },
  'starfall@aot-1:hit': (t) => { hiss(t, 0.03, { type: 'highpass', f0: 3600, vol: 0.12 }); hiss(t + 0.035, 0.03, { type: 'highpass', f0: 4400, vol: 0.1 }); thump(t + 0.02, 220, 100, 0.13, 0.14); },
  'starfall@aot-1:end': (t) => { bell(N(bt(9)), t, { dur: 0.8, vol: 0.04, ratio: 5.1, index: 3, wet: 0.5 }); },
  // Резе, «Бомба»: щелчок и звон кольца, шипение фитиля; взрыв; раскат
  'starfall@csm-5': (t) => {
    hiss(t, 0.02, { type: 'highpass', f0: 3200, vol: 0.09 }); bell(N(bt(15)), t + 0.02, { dur: 0.3, vol: 0.035, ratio: 5.1, index: 2.6, wet: 0.3 });
    hiss(t + 0.06, 0.2, { type: 'highpass', f0: 4200, vol: 0.04, a: 0.02 });
  },
  'starfall@csm-5:hit': (t) => { thump(t, 170, 50, 0.3, 0.24); hiss(t, 0.3, { type: 'lowpass', f0: 1100, f1: 260, vol: 0.14, a: 0.005 }); hiss(t, 0.07, { f0: 1800, vol: 0.09 }); },
  'starfall@csm-5:end': (t) => { hiss(t, 0.5, { type: 'lowpass', f0: 500, f1: 200, vol: 0.09, a: 0.03 }); thump(t, 120, 45, 0.4, 0.14); },
  // Тацумаки, психокинез: нарастающий гул и воздух; камень рушится; низкий звон
  'starfall@opm-1': (t) => {
    blip(t, 210, 520, 0.4, 0.04, { type: 'triangle' }); blip(t, 316, 780, 0.4, 0.025);
    hiss(t + 0.05, 0.4, { f0: 900, f1: 3000, q: 1.6, vol: 0.035, a: 0.3 });
  },
  'starfall@opm-1:hit': (t) => { thump(t, 190, 70, 0.22, 0.22); hiss(t, 0.12, { type: 'lowpass', f0: 1400, f1: 400, vol: 0.11 }); hiss(t + 0.02, 0.05, { f0: 2200, vol: 0.06 }); },
  'starfall@opm-1:end': (t) => { bell(N(bt(3)), t, { dur: 1, vol: 0.04, ratio: 2, index: 1.2, wet: 0.6 }); thump(t, 130, 50, 0.3, 0.1); },
  // Робин, «Клатч»: шелест лепестков и три щипка; захват — мягкий хлопок; лепестки осыпаются
  'riot@onepiece-2': (t) => {
    hiss(t, 0.42, { f0: 1500, f1: 3600, q: 1.3, vol: 0.05, a: 0.2 });
    [9, 11, 13].forEach((n, k) => pluck(N(bt(n)), t + 0.06 + k * 0.07, { vol: 0.045, dur: 0.5 }));
  },
  'riot@onepiece-2:hold': (t) => { thump(t, 320, 190, 0.08, 0.13); hiss(t, 0.05, { type: 'lowpass', f0: 1300, vol: 0.09 }); },
  'riot@onepiece-2:break': (t) => { hiss(t, 0.3, { f0: 2400, f1: 4200, q: 1.5, vol: 0.05, a: 0.02 }); [13, 11].forEach((n, k) => pluck(N(bt(n)), t + k * 0.06, { vol: 0.04, dur: 0.5 })); },
  // Мэй Мэй, вороны: хлопанье крыльев и два хриплых крика; ворона садится; перья
  'riot@jjk-2': (t) => {
    for (let k = 0; k < 5; k++) hiss(t + k * 0.075, 0.05, { type: 'lowpass', f0: 1200, f1: 500, vol: 0.09, a: 0.01 });
    blip(t + 0.1, 760, 540, 0.12, 0.03, { type: 'sawtooth' }); blip(t + 0.3, 700, 500, 0.12, 0.025, { type: 'sawtooth' });
  },
  'riot@jjk-2:hold': (t) => { hiss(t, 0.06, { type: 'lowpass', f0: 1000, f1: 400, vol: 0.12 }); thump(t + 0.02, 260, 150, 0.09, 0.1); },
  'riot@jjk-2:break': (t) => { for (let k = 0; k < 3; k++) hiss(t + k * 0.06, 0.05, { type: 'lowpass', f0: 1400, f1: 600, vol: 0.07 }); blip(t + 0.05, 720, 480, 0.14, 0.025, { type: 'sawtooth' }); },
  // Шинобу, «Танец бабочки»: лёгкий перезвон и трепет крыльев; укол — тонкий щелчок и звон; бабочки разлетаются
  'riot@kny-2': (t) => {
    [12, 14, 16].forEach((n, k) => bell(N(bt(n)), t + k * 0.08, { dur: 0.5, vol: 0.025, ratio: 3.5, index: 1, wet: 0.6 }));
    for (let k = 0; k < 6; k++) hiss(t + 0.05 + k * 0.05, 0.02, { type: 'highpass', f0: 3600, vol: 0.03 });
  },
  'riot@kny-2:hold': (t) => { hiss(t, 0.02, { type: 'highpass', f0: 4600, vol: 0.1 }); bell(N(pick(BT, 86, 98)), t + 0.01, { dur: 0.3, vol: 0.035, ratio: 5.1, index: 1.8, wet: 0.4 }); },
  'riot@kny-2:break': (t) => { [16, 14, 12, 10].forEach((n, k) => bell(N(bt(n)), t + k * 0.05, { dur: 0.4, vol: 0.022, ratio: 3.5, index: 1, wet: 0.6 })); },
  // Макима, контроль: глухой тон и два колокола с биением; цепь — три звена и щелчок оков; удар и звон
  'riot@csm-1': (t) => {
    blip(t, 220, 196, 0.5, 0.035, { type: 'triangle' });
    bell(N(bt(5)), t + 0.06, { dur: 0.9, vol: 0.035, ratio: 3.5, index: 2, wet: 0.5 }); bell(N(bt(5)) * 1.03, t + 0.06, { dur: 0.9, vol: 0.025, ratio: 3.5, index: 2, wet: 0.5 });
  },
  'riot@csm-1:hold': (t) => {
    for (let k = 0; k < 3; k++) { hiss(t + k * 0.035, 0.02, { type: 'highpass', f0: 3000, vol: 0.06 }); bell(N(pick(BT, 80, 90)), t + k * 0.035, { dur: 0.12, vol: 0.02, ratio: 6.7, index: 3, wet: 0.2 }); }
    thump(t + 0.12, 280, 150, 0.08, 0.12);
  },
  'riot@csm-1:break': (t) => { thump(t, 170, 70, 0.24, 0.16); hiss(t, 0.06, { f0: 1600, vol: 0.06 }); bell(N(bt(3)), t, { dur: 0.9, vol: 0.035, ratio: 3.5, index: 2.4, wet: 0.5 }); },
  // Фубуки, «Адская буря»: порыв ветра и свист; смерч — короткий взмах; порыв уходит
  'riot@opm-2': (t) => {
    hiss(t, 0.3, { f0: 400, f1: 2600, q: 1, vol: 0.08, a: 0.2 }); hiss(t + 0.25, 0.4, { f0: 2600, f1: 800, q: 1, vol: 0.07, a: 0.05 });
    blip(t + 0.1, 900, 1500, 0.3, 0.02);
  },
  'riot@opm-2:hold': (t) => { hiss(t, 0.16, { f0: 900, f1: 2800, q: 1.4, vol: 0.07, a: 0.08 }); thump(t + 0.08, 240, 150, 0.08, 0.08); },
  'riot@opm-2:break': (t) => { hiss(t, 0.4, { f0: 2400, f1: 500, q: 1, vol: 0.07, a: 0.02 }); bell(N(bt(9)), t + 0.04, { dur: 0.6, vol: 0.025, ratio: 5.1, index: 1.6, wet: 0.5 }); },
  // Хината, Мягкий кулак: тихое трезвучие; касания — короткие щипки; карта встаёт — чистая нота
  'revive@naruto-2': (t) => { [7, 9, 11].forEach((n, k) => bell(N(bt(n)), t + k * 0.12, { dur: 1.2, vol: 0.028, ratio: 2, index: 0.8, wet: 0.7 })); },
  'revive@naruto-2:tap': (t) => { pluck(N(pick(BT, 79, 91)), t, { vol: 0.05, dur: 0.25, wet: 0.3 }); thump(t, 300, 200, 0.05, 0.07); },
  'revive@naruto-2:up': (t) => { pluck(N(bt(12)), t + 0.05, { vol: 0.08, dur: 1 }); bell(N(bt(9)), t + 0.05, { dur: 0.9, vol: 0.03, wet: 0.6 }); },
  // Хистория, королевская кровь: торжественный аккорд и восходящий перебор; карта встаёт — яркий аккорд
  'revive@aot-3': (t) => {
    [4, 8, 11].forEach((n) => bell(N(bt(n)), t, { dur: 1.4, vol: 0.03, ratio: 2, index: 1, wet: 0.7 }));
    [8, 10, 11, 13].forEach((n, k) => pluck(N(bt(n)), t + 0.3 + k * 0.1, { vol: 0.045, dur: 0.6 }));
  },
  'revive@aot-3:up': (t) => { [8, 11, 13].forEach((n) => bell(N(bt(n)), t + 0.04, { dur: 1, vol: 0.035, wet: 0.6 })); pluck(N(bt(15)), t + 0.2, { vol: 0.07, dur: 0.9 }); },
  // Сакура, печать Бьякуго: печать раскрывается — взлёт тона, узор расходится — перебор вверх, аккорд; срок вышел — тихий перебор вниз
  'dome@naruto-5': (t) => {
    blip(t + 0.1, 300, 900, 0.2, 0.04); hiss(t + 0.3, 0.3, { f0: 1400, f1: 3600, q: 1.4, vol: 0.04, a: 0.2 });
    [5, 7, 9, 11].forEach((n, k) => bell(N(bt(n)), t + 0.3 + k * 0.08, { dur: 0.4, vol: 0.028, ratio: 3.5, index: 1.4, wet: 0.5 }));
  },
  'dome@naruto-5:seal': (t) => { [8, 10, 13].forEach((n) => bell(N(bt(n)), t, { dur: 1.1, vol: 0.032, wet: 0.6 })); },
  'dome@naruto-5:end': (t) => { [11, 9, 8].forEach((n, k) => pluck(N(bt(n)), t + k * 0.07, { vol: 0.04, dur: 0.5 })); },  // Райдэн, «Мусо Синсэцу» (верс «Геншин Импакт»): далёкий гром, клинок выходит — звон стали и треск разряда; волна —
  // свист и щелчок; огромный росчерк — рассекающий свист, раскат и низкий звон
  'starfall@genshin-1': (t) => {
    hiss(t, 0.5, { type: 'lowpass', f0: 420, f1: 160, vol: 0.08, a: 0.12 }); thump(t + 0.05, 110, 50, 0.4, 0.1);
    bell(N(bt(12)), t + 0.28, { dur: 0.7, vol: 0.035, ratio: 5.1, index: 2.6, wet: 0.5 });
    for (let k = 0; k < 5; k++) hiss(t + 0.3 + k * 0.035, 0.018, { type: 'highpass', f0: 3000 + ((k * 3) % 4) * 700, vol: 0.05 });
  },
  'starfall@genshin-1:hit': (t) => { hiss(t, 0.05, { f0: 2600, f1: 5200, q: 1.2, vol: 0.09 }); hiss(t + 0.04, 0.02, { type: 'highpass', f0: 4200, vol: 0.1 }); thump(t + 0.03, 230, 100, 0.14, 0.15); },
  'starfall@genshin-1:end': (t) => {
    hiss(t, 0.18, { f0: 1200, f1: 5200, q: 1, vol: 0.09, a: 0.02 }); thump(t + 0.1, 120, 45, 0.45, 0.2);
    hiss(t + 0.1, 0.6, { type: 'lowpass', f0: 700, f1: 180, vol: 0.09, a: 0.02 }); bell(N(bt(5)), t + 0.1, { dur: 1, vol: 0.03, ratio: 5.1, index: 2, wet: 0.6 });
  },
  // Царица, «Объятия зимы»: метель и холодный перезвон; лёд — хрусткие щелчки и звон; карта встаёт — светлый аккорд
  'revive@genshin-2': (t) => {
    hiss(t, 0.9, { f0: 600, f1: 2400, q: 0.8, vol: 0.05, a: 0.4 });
    [9, 11, 13, 16].forEach((n, k) => bell(N(bt(n)), t + 0.15 + k * 0.12, { dur: 1, vol: 0.025, ratio: 3.5, index: 1.2, wet: 0.7, pan: k % 2 ? 0.3 : -0.3 }));
  },
  'revive@genshin-2:ice': (t) => { for (let k = 0; k < 4; k++) hiss(t + k * 0.03, 0.02, { type: 'highpass', f0: 3600 + k * 400, vol: 0.06 }); bell(N(pick(BT, 86, 98)), t + 0.02, { dur: 0.4, vol: 0.03, ratio: 6.7, index: 2, wet: 0.5 }); },
  'revive@genshin-2:up': (t) => { [8, 11, 15].forEach((n) => bell(N(bt(n)), t + 0.04, { dur: 1.1, vol: 0.032, wet: 0.65 })); pluck(N(bt(13)), t + 0.18, { vol: 0.06, dur: 0.9 }); },
  // Арлекино, «Кровавая луна»: низкий гул и вспыхнувшее пламя, свист косы; клеймо — шипение и удар; финал — взрыв пламени и колокол
  'riot@genshin-3': (t) => {
    blip(t, 110, 98, 0.6, 0.04, { type: 'triangle' });
    hiss(t + 0.05, 0.4, { type: 'lowpass', f0: 900, f1: 2200, vol: 0.07, a: 0.15 });
    hiss(t + 0.6, 0.14, { f0: 1500, f1: 4800, q: 1.2, vol: 0.08, a: 0.03 });
  },
  'riot@genshin-3:hold': (t) => { hiss(t, 0.12, { type: 'highpass', f0: 2400, vol: 0.06, a: 0.005 }); thump(t, 200, 90, 0.12, 0.13); },
  'riot@genshin-3:break': (t) => { thump(t, 140, 48, 0.36, 0.2); hiss(t, 0.5, { type: 'lowpass', f0: 1300, f1: 260, vol: 0.12, a: 0.005 }); bell(N(bt(2)), t + 0.02, { dur: 1.1, vol: 0.035, ratio: 3.5, index: 2.4, wet: 0.55 }); },
  // Тарталья, злодей «Геншина» (battle-own.js BOSS, 04.12.2026): лук из воды — плеск и натяжение тетивы, щелчок и свист
  // стрелы; попадание — всплеск и шлепок воды; клинки по помеченной — два свиста крест-накрест; навык — вода закручивается
  // гулом, удар — рассекающий свист, раскат и звон; «Отлив» — долгое натяжение, свист и звон печати; брызги — короткий плеск
  'boss@tartaglia:shot': (t) => {
    hiss(t, 0.16, { f0: 900, f1: 2200, q: 1.4, vol: 0.05, a: 0.03 }); blip(t + 0.06, 180, 260, 0.18, 0.03, { type: 'triangle' });
    hiss(t + 0.27, 0.03, { type: 'highpass', f0: 3200, vol: 0.09 }); thump(t + 0.27, 420, 220, 0.05, 0.08);
    hiss(t + 0.28, 0.14, { f0: 5200, f1: 2400, q: 2, vol: 0.06, a: 0.01 });
  },
  'boss@tartaglia:hit': (t) => { hiss(t, 0.22, { f0: 1600, f1: 600, q: 1.1, vol: 0.08, a: 0.005 }); thump(t, 240, 110, 0.12, 0.12); blip(t + 0.02, 760, 420, 0.07, 0.025, { type: 'triangle' }); },
  'boss@tartaglia:slash': (t) => {
    hiss(t + 0.14, 0.09, { f0: 6000, f1: 1600, q: 1.5, vol: 0.08, a: 0.005 }); hiss(t + 0.24, 0.09, { f0: 5200, f1: 1400, q: 1.5, vol: 0.08, a: 0.005 });
    bell(N(bt(10)), t + 0.32, { dur: 0.6, vol: 0.03, ratio: 2.76, index: 1.6, wet: 0.5 });
  },
  'boss@tartaglia:skill': (t) => {
    hiss(t, 0.7, { f0: 400, f1: 1500, q: 1.4, vol: 0.06, a: 0.35 }); thump(t + 0.05, 90, 45, 0.5, 0.1);
    [7, 9, 12].forEach((n, k) => bell(N(bt(n)), t + 0.2 + k * 0.1, { dur: 0.7, vol: 0.022, ratio: 2.76, index: 1.2, wet: 0.65, pan: k % 2 ? 0.3 : -0.3 }));
  },
  'boss@tartaglia:big': (t) => {
    hiss(t + 0.06, 0.12, { f0: 1200, f1: 5600, q: 1, vol: 0.09, a: 0.02 }); thump(t + 0.16, 120, 42, 0.45, 0.2);
    hiss(t + 0.16, 0.6, { type: 'lowpass', f0: 1500, f1: 300, vol: 0.1, a: 0.01 }); bell(N(bt(5)), t + 0.18, { dur: 1, vol: 0.03, ratio: 2.76, index: 2, wet: 0.6 });
  },
  'boss@tartaglia:riptide': (t) => {
    hiss(t, 0.55, { f0: 500, f1: 1800, q: 1.6, vol: 0.05, a: 0.4 }); blip(t + 0.12, 150, 240, 0.45, 0.03, { type: 'triangle' });
    hiss(t + 0.56, 0.03, { type: 'highpass', f0: 3000, vol: 0.09 }); hiss(t + 0.57, 0.14, { f0: 5400, f1: 2200, q: 2, vol: 0.07, a: 0.01 });
    thump(t + 0.7, 200, 90, 0.16, 0.12); hiss(t + 0.7, 0.35, { f0: 1600, f1: 600, q: 1.1, vol: 0.07, a: 0.01 });
    bell(N(bt(9)), t + 0.74, { dur: 1, vol: 0.034, ratio: 2.76, index: 1.4, wet: 0.6 }); bell(N(bt(12)), t + 0.8, { dur: 0.9, vol: 0.024, ratio: 2.76, index: 1.2, wet: 0.65 });
  },
  'boss@tartaglia:rip': (t) => { hiss(t, 0.16, { f0: 1500, f1: 700, q: 1.3, vol: 0.06, a: 0.01 }); blip(t, 820, 420, 0.07, 0.025, { type: 'triangle' }); },
  // Новогодний рейд «12 огней» (battle-bosses.js).
  // Доума — щелчки складок и звон хрустальных лепестков.
  'boss@douma:attack': (t) => {
    [0, 0.035, 0.07].forEach((d) => thump(t + d, 720, 300, 0.04, 0.055));
    hiss(t + 0.11, 0.21, { f0: 750, f1: 5400, q: 1.2, vol: 0.08, a: 0.11 });
  },
  'boss@douma:hit': (t) => {
    thump(t, 230, 65, 0.16, 0.13); hiss(t, 0.11, { f0: 6000, f1: 1200, vol: 0.075, a: 0.004 });
    bell(N(bt(16)), t, { dur: 0.35, vol: 0.025, ratio: 3.2, index: 1.4, wet: 0.35 });
  },
  'boss@douma:skill': (t) => {
    [4, 11, 12, 16].forEach((n, i) => pluck(N(bt(n)), t + i * 0.09, { dur: 0.5, vol: 0.045, bright: 4500, wet: 0.45 }));
    hiss(t, 0.55, { f0: 650, f1: 2900, a: 0.32, vol: 0.06 });
  },
  'boss@douma:big': (t) => {
    [0, 0.105].forEach((d) => hiss(t + d, 0.22, { f0: 980, f1: 5400, a: 0.14, vol: 0.1 }));
    thump(t + 0.295, 140, 39, 0.34, 0.16);
  },
  'boss@douma:shrine': (t) => {
    hiss(t, 1.23, { f0: 350, f1: 3400, q: 1, a: 0.65, vol: 0.09 });
    [4, 11, 16].forEach((n, i) => bell(N(bt(n)), t + 0.33 + i * 0.065, { dur: 0.86, vol: 0.034, ratio: 2.78, index: 1.8, wet: 0.62, pan: i * 0.4 - 0.4 }));
    hiss(t + 0.77, 0.19, { f0: 6400, f1: 850, vol: 0.1 }); thump(t + 0.8, 124, 38, 0.4, 0.16);
  },
  'boss@douma:qhit': (t) => { hiss(t, 0.16, { f0: 1550, f1: 5600, a: 0.07, vol: 0.072 }); },
  // Кудзан — гул прибоя, свист крыльев, треск промерзающего моря.
  'boss@kuzan:attack': (t) => {
    hiss(t, 0.36, { f0: 280, f1: 2500, a: 0.21, q: 0.8, vol: 0.115 });
    blip(t + 0.07, 1480, 670, 0.34, 0.028, { type: 'triangle' });
  },
  'boss@kuzan:hit': (t) => {
    thump(t, 155, 48, 0.25, 0.17);
    [0, 0.056, 0.09].forEach((d) => hiss(t + d, 0.075, { f0: 4300, f1: 840, vol: 0.083, a: 0.002 }));
  },
  'boss@kuzan:skill': (t) => {
    hiss(t, 0.8, { type: 'lowpass', f0: 190, f1: 2700, vol: 0.13, a: 0.46 });
    thump(t + 0.14, 60, 95, 0.5, 0.12);
  },
  'boss@kuzan:taunt': (t) => {
    [0, 0.09, 0.17, 0.25].forEach((d, i) => hiss(t + d, 0.095, { f0: 1400 + i * 780, f1: 640, vol: 0.084, a: 0.003 }));
    thump(t + 0.3, 180, 40, 0.39, 0.18);
    bell(N(bt(0)), t + 0.31, { ratio: 4.3, index: 2, dur: 0.72, vol: 0.042, wet: 0.5 });
  },
  'boss@kuzan:tsukuyomi': (t) => {
    hiss(t, 1.4, { type: 'lowpass', f0: 260, f1: 1100, vol: 0.105, a: 0.46 });
    blip(t + 0.2, 175, 44, 0.64, 0.067, { type: 'triangle' });
    [0.28, 0.44, 0.54, 0.61, 0.66, 0.7, 0.75].forEach((d, i) => {
      hiss(t + d, 0.086, { f0: 1050 + i * 660, f1: 820, q: 1.9, vol: 0.075, a: 0.002 });
    });
    thump(t + 0.81, 105, 31, 0.56, 0.2);
    bell(N(bt(7)), t + 0.81, { ratio: 3.8, index: 1.3, dur: 0.85, vol: 0.034, wet: 0.52 });
  },

  // Кэйа — звон шпаги и триоль, разрешающаяся в пять нот вальса.
  'boss@kaeya:attack': (t) => {
    blip(t + 0.06, 610, 1800, 0.23, 0.022, { type: 'triangle' });
    hiss(t + 0.12, 0.22, { f0: 940, f1: 6300, a: 0.12, vol: 0.08 });
  },
  'boss@kaeya:hit': (t) => {
    thump(t, 290, 90, 0.11, 0.1);
    hiss(t, 0.07, { type: 'highpass', f0: 4100, a: 0.003, vol: 0.083 });
    bell(N(bt(11)), t, { dur: 0.34, vol: 0.03, ratio: 5.1, index: 2.6, wet: 0.43 });
  },
  'boss@kaeya:skill': (t) => {
    [5, 9, 12].forEach((n, i) => bell(N(bt(n)), t + i * 0.148, { dur: 0.53, vol: 0.035, ratio: 2, index: 0.9, wet: 0.43 }));
    hiss(t, 0.55, { f0: 420, f1: 3400, a: 0.35, vol: 0.06 });
  },
  'boss@kaeya:big': (t) => {
    hiss(t, 0.24, { f0: 760, f1: 6800, a: 0.155, vol: 0.12 });
    thump(t + 0.22, 180, 48, 0.21, 0.16);
  },
  'boss@kaeya:stun': (t) => {
    blip(t, 1680, 420, 0.16, 0.034, { type: 'triangle' });
    pluck(N(bt(17)), t + 0.155, { vol: 0.035, dur: 0.46, wet: 0.5 });
  },
  'boss@kaeya:gun': (t) => {
    [0, 7, 12, 4, 11, 16].forEach((n, i) => pluck(N(bt(n)), t + i * 0.17, { dur: 0.51, vol: i % 3 ? 0.036 : 0.053, wet: 0.44, bright: 4200 }));
    hiss(t + 0.22, 0.94, { f0: 600, f1: 3200, q: 1.6, a: 0.57, vol: 0.056 });
    [7, 9, 12, 14, 16].forEach((n, i) => bell(N(bt(n)), t + 1.02 + i * 0.041, { dur: 0.39, vol: 0.022, ratio: 2.4, index: 0.65, wet: 0.45 }));
  },
  'boss@kaeya:qhit': (t) => {
    hiss(t, 0.13, { f0: 1100, f1: 5200, q: 2.1, vol: 0.06 });
    blip(t + 0.04, 1700, 980, 0.095, 0.018, { type: 'triangle' });
  },
  // Грей — тяжёлые акценты ковки и звон растущего кристалла.
  'boss@gray:attack': (t) => {
    [0, 0.16].forEach((d) => hiss(t + d, 0.19, { f0: 450, f1: 2100, vol: 0.085, a: 0.08 }));
    blip(t, 120, 520, 0.24, 0.035, { type: 'triangle' });
  },
  'boss@gray:hit': (t) => {
    thump(t, 155, 38, 0.27, 0.18); thump(t + 0.018, 580, 160, 0.07, 0.082);
    hiss(t, 0.2, { f0: 3400, f1: 360, a: 0.003, vol: 0.094 });
  },
  'boss@gray:skill': (t) => {
    [0, 0.22, 0.41].forEach((d, i) => {
      thump(t + d, 180, 66, 0.14, 0.1);
      bell(N(bt(i * 5)), t + d, { dur: 0.54, vol: 0.035, ratio: 4.85, index: 2.1, wet: 0.33 });
    });
  },
  'boss@gray:big': (t) => {
    hiss(t, 0.39, { f0: 2500, f1: 270, a: 0.24, vol: 0.115 });
    thump(t + 0.35, 86, 32, 0.49, 0.14);
    bell(N(bt(0)), t + 0.36, { dur: 0.56, vol: 0.036, ratio: 5.6, index: 2.7, wet: 0.3 });
  },
  'boss@gray:cage': (t) => {
    blip(t, 68, 235, 0.68, 0.052, { type: 'triangle' });
    [0, 5, 12].forEach((n, i) => bell(N(bt(n)), t + 0.17 + i * 0.143, { dur: 0.6, vol: 0.034, ratio: 4.85, index: 1.8, wet: 0.35 }));
    hiss(t + 0.56, 0.33, { f0: 3100, f1: 480, vol: 0.12, a: 0.21 });
    thump(t + 0.866, 145, 29, 0.51, 0.2);
    [0.87, 0.9, 0.96].forEach((d) => hiss(t + d, 0.18, { f0: 4800, f1: 860, vol: 0.067, a: 0.005 }));
  },
  'boss@gray:qhit': (t) => { blip(t, 900, 220, 0.16, 0.035, { type: 'triangle' }); hiss(t, 0.16, { f0: 4800, f1: 650, a: 0.09, vol: 0.06 }); },
  // Остальные девять злодеев (battle-bosses.js, 04.12.2026): у каждого удар (attack), попадание (hit), замах навыка
  // (skill), удар навыка Звезды и Бунтарки (big), Смущение (stun) или щит Иконы (taunt), приём и удары приёма (qhit).
  // Дофламинго, нити: щипки струн и хлёст; «Перегрев» — огненный канат; «Птичья клетка» — струны вниз и лязг прутьев
  'boss@doflamingo:attack': (t) => {
    [12, 14, 16].forEach((n, k) => pluck(N(bt(n)), t + 0.04 + k * 0.03, { vol: 0.04, dur: 0.35, wet: 0.3, bright: 4600 }));
    hiss(t + 0.17, 0.05, { type: 'highpass', f0: 4200, vol: 0.08 });
  },
  'boss@doflamingo:hit': (t) => { hiss(t, 0.06, { f0: 3800, f1: 2000, q: 1.6, vol: 0.08, a: 0.004 }); thump(t, 260, 120, 0.1, 0.12); pluck(N(bt(11)), t + 0.01, { vol: 0.035, dur: 0.25, wet: 0.2 }); },
  'boss@doflamingo:skill': (t) => {
    hiss(t, 0.6, { f0: 500, f1: 2000, q: 1.2, vol: 0.05, a: 0.35 }); thump(t + 0.05, 90, 45, 0.4, 0.09);
    [9, 11, 14].forEach((n, k) => pluck(N(bt(n)), t + 0.15 + k * 0.09, { vol: 0.035, dur: 0.5, bright: 4200 }));
  },
  'boss@doflamingo:big': (t) => {
    hiss(t + 0.06, 0.14, { f0: 900, f1: 4800, q: 0.9, vol: 0.09, a: 0.02 }); thump(t + 0.16, 120, 40, 0.45, 0.2);
    hiss(t + 0.16, 0.6, { type: 'lowpass', f0: 1800, f1: 300, vol: 0.1, a: 0.01 }); bell(N(bt(4)), t + 0.18, { dur: 0.9, vol: 0.03, ratio: 3.5, index: 2.2, wet: 0.55 });
  },
  'boss@doflamingo:cage': (t) => {
    for (let k = 0; k < 5; k++) pluck(N(bt(15 - k * 2)), t + 0.12 + k * 0.05, { vol: 0.03, dur: 0.4, bright: 4200 });
    hiss(t + 0.2, 0.35, { f0: 1200, f1: 400, q: 1, vol: 0.05, a: 0.2 });
    thump(t + 0.54, 160, 60, 0.3, 0.18); hiss(t + 0.54, 0.2, { type: 'highpass', f0: 3000, vol: 0.05 });
    bell(N(bt(3)), t + 0.55, { dur: 1, vol: 0.035, ratio: 5.1, index: 2, wet: 0.5 });
  },
  'boss@doflamingo:qhit': (t) => { hiss(t, 0.1, { f0: 5200, f1: 1800, q: 1.4, vol: 0.07, a: 0.005 }); pluck(N(pick(BT, 84, 96)), t + 0.02, { vol: 0.03, dur: 0.2, wet: 0.2 }); },
  // Итачи: вспышка шарингана и чёрное пламя; Сусаноо встаёт гулом; «Цукуёми» — тяжёлый тон, колокола с биением и вороны
  'boss@itachi:attack': (t) => {
    bell(N(bt(10)), t, { dur: 0.5, vol: 0.03, ratio: 5.1, index: 2.6, wet: 0.4 });
    hiss(t + 0.18, 0.4, { type: 'lowpass', f0: 600, f1: 2200, vol: 0.09, a: 0.08 }); thump(t + 0.2, 140, 60, 0.25, 0.12);
  },
  'boss@itachi:hit': (t) => { hiss(t, 0.25, { type: 'lowpass', f0: 2400, f1: 500, vol: 0.09, a: 0.005 }); thump(t, 220, 90, 0.14, 0.14); },
  'boss@itachi:skill': (t) => {
    thump(t + 0.05, 70, 40, 0.6, 0.12); hiss(t, 0.7, { type: 'lowpass', f0: 300, f1: 1400, vol: 0.07, a: 0.4 });
    bell(N(bt(2)), t + 0.3, { dur: 1.1, vol: 0.03, ratio: 2.76, index: 1.8, wet: 0.6 });
  },
  'boss@itachi:big': (t) => {
    hiss(t + 0.06, 0.12, { f0: 1000, f1: 5000, q: 1, vol: 0.09, a: 0.02 }); thump(t + 0.16, 110, 40, 0.45, 0.2);
    hiss(t + 0.16, 0.7, { type: 'lowpass', f0: 2000, f1: 260, vol: 0.11, a: 0.01 }); bell(N(bt(1)), t + 0.18, { dur: 1, vol: 0.03, ratio: 3.5, index: 2.4, wet: 0.55 });
  },
  'boss@itachi:stun': (t) => {
    for (let k = 0; k < 3; k++) blip(t + k * 0.07, 900 - k * 120, 500, 0.08, 0.02, { type: 'triangle' });
    for (let k = 0; k < 4; k++) hiss(t + 0.1 + k * 0.06, 0.05, { type: 'lowpass', f0: 1100, f1: 500, vol: 0.07, a: 0.01 });
  },
  'boss@itachi:tsukuyomi': (t) => {
    blip(t, 110, 98, 0.9, 0.04, { type: 'triangle' });
    bell(N(bt(5)), t + 0.24, { dur: 1.4, vol: 0.035, ratio: 5.1, index: 2.4, wet: 0.6 }); bell(N(bt(5)) * 1.03, t + 0.24, { dur: 1.4, vol: 0.025, ratio: 5.1, index: 2.4, wet: 0.6 });
    for (let k = 0; k < 6; k++) hiss(t + 0.55 + k * 0.08, 0.05, { type: 'lowpass', f0: 1200, f1: 500, vol: 0.08, a: 0.01 });
    blip(t + 0.6, 760, 540, 0.12, 0.03, { type: 'sawtooth' }); blip(t + 0.85, 700, 500, 0.12, 0.025, { type: 'sawtooth' });
  },
  // Айзен: шаг сквозь пространство и тонкий звон клинка; давление реацу; хрустальный щит; рябь воды «Кёка Суйгэцу»;
  // разбитый морок — стекло
  'boss@aizen:attack': (t) => {
    hiss(t, 0.05, { type: 'highpass', f0: 5000, vol: 0.06 }); hiss(t + 0.09, 0.08, { f0: 6000, f1: 2000, q: 1.5, vol: 0.08, a: 0.005 });
    bell(N(bt(13)), t + 0.1, { dur: 0.5, vol: 0.025, ratio: 5.1, index: 1.4, wet: 0.5 });
  },
  'boss@aizen:hit': (t) => { thump(t, 260, 120, 0.1, 0.12); hiss(t, 0.08, { f0: 3600, f1: 1800, q: 1.4, vol: 0.07, a: 0.004 }); bell(N(pick(BT, 86, 96)), t + 0.01, { dur: 0.4, vol: 0.02, ratio: 5.1, index: 2, wet: 0.4 }); },
  'boss@aizen:skill': (t) => {
    thump(t, 60, 35, 0.8, 0.12); hiss(t, 0.8, { type: 'lowpass', f0: 200, f1: 900, vol: 0.07, a: 0.5 });
    [5, 8, 12].forEach((n, k) => bell(N(bt(n)), t + 0.25 + k * 0.12, { dur: 1, vol: 0.022, ratio: 2, index: 1, wet: 0.7 }));
  },
  'boss@aizen:taunt': (t) => { [12, 14, 16, 19].forEach((n, k) => bell(N(bt(n)), t + k * 0.05, { dur: 0.6, vol: 0.025, ratio: 5.1, index: 1.6, wet: 0.5 })); thump(t + 0.33, 300, 180, 0.08, 0.1); },
  'boss@aizen:mirage': (t) => {
    [9, 11, 13].forEach((n, k) => bell(N(bt(n)), t + 0.1 + k * 0.14, { dur: 1.2, vol: 0.028, ratio: 2, index: 0.9, wet: 0.75, pan: k % 2 ? 0.3 : -0.3 }));
    hiss(t + 0.38, 0.5, { f0: 700, f1: 1500, q: 2, vol: 0.04, a: 0.2 });
  },
  'boss@aizen:shatter': (t) => {
    for (let k = 0; k < 6; k++) hiss(t + k * 0.025, 0.03, { type: 'highpass', f0: 3500 + k * 500, vol: 0.07 });
    bell(N(pick(BT, 88, 100)), t, { dur: 0.5, vol: 0.03, ratio: 6.7, index: 3, wet: 0.4 }); thump(t, 300, 150, 0.08, 0.1);
  },
  // Сукуна: три разреза; кольцо огня и шипов; «Печь» — стрела гудит и взрывается; «Гробница зла» — гонг и разрезы
  'boss@sukuna:attack': (t) => { [0.04, 0.1, 0.16].forEach((d, k) => hiss(t + d, 0.06, { f0: 6000 - k * 600, f1: 1800, q: 1.5, vol: 0.075, a: 0.004 })); },
  'boss@sukuna:hit': (t) => { thump(t, 230, 100, 0.12, 0.14); hiss(t, 0.1, { f0: 4200, f1: 1600, q: 1.3, vol: 0.08, a: 0.004 }); },
  'boss@sukuna:skill': (t) => {
    hiss(t, 0.7, { type: 'lowpass', f0: 400, f1: 2200, vol: 0.08, a: 0.3 }); thump(t + 0.05, 80, 40, 0.5, 0.11);
    blip(t + 0.2, 147, 110, 0.5, 0.03, { type: 'sawtooth' });
  },
  'boss@sukuna:big': (t) => {
    hiss(t, 0.3, { type: 'lowpass', f0: 600, f1: 3000, vol: 0.08, a: 0.2 }); hiss(t + 0.27, 0.12, { f0: 1500, f1: 5600, q: 1, vol: 0.09, a: 0.02 });
    thump(t + 0.39, 110, 38, 0.5, 0.22); hiss(t + 0.39, 0.7, { type: 'lowpass', f0: 2200, f1: 300, vol: 0.12, a: 0.01 });
  },
  'boss@sukuna:shrine': (t) => {
    thump(t + 0.05, 55, 30, 1, 0.14);
    bell(N(bt(-5)), t + 0.26, { dur: 1.6, vol: 0.04, ratio: 2.76, index: 2.4, wet: 0.6 }); bell(N(bt(-2)), t + 0.26, { dur: 1.4, vol: 0.025, ratio: 2.76, index: 2, wet: 0.6 });
    for (let k = 0; k < 4; k++) hiss(t + 0.42 + k * 0.06, 0.05, { f0: 6000, f1: 2000, q: 1.5, vol: 0.06, a: 0.004 });
  },
  'boss@sukuna:qhit': (t) => { hiss(t, 0.05, { f0: 6000, f1: 2000, q: 1.5, vol: 0.075, a: 0.004 }); hiss(t + 0.05, 0.05, { f0: 5400, f1: 1800, q: 1.5, vol: 0.07, a: 0.004 }); },
  // Музан: хлыст плоти щёлкает; бива — перебор струн; кокон — глухой шлепок; «Регенерация» — влажный гул и светлый звон
  'boss@muzan:attack': (t) => {
    hiss(t + 0.06, 0.16, { f0: 600, f1: 2800, q: 1, vol: 0.06, a: 0.1 }); hiss(t + 0.22, 0.03, { type: 'highpass', f0: 3600, vol: 0.1 });
    thump(t + 0.23, 180, 70, 0.16, 0.13);
  },
  'boss@muzan:hit': (t) => { thump(t, 200, 80, 0.14, 0.14); hiss(t, 0.12, { type: 'lowpass', f0: 1400, f1: 400, vol: 0.09, a: 0.004 }); },
  'boss@muzan:skill': (t) => {
    [4, 6, 8, 11].forEach((n, k) => pluck(N(bt(n)), t + 0.1 + k * 0.035, { vol: 0.05, dur: 0.7, bright: 2600 }));
    thump(t + 0.05, 70, 40, 0.5, 0.1); hiss(t, 0.6, { type: 'lowpass', f0: 300, f1: 900, vol: 0.05, a: 0.3 });
  },
  'boss@muzan:taunt': (t) => { thump(t, 140, 60, 0.3, 0.13); hiss(t + 0.05, 0.4, { type: 'lowpass', f0: 900, f1: 300, vol: 0.08, a: 0.1 }); bell(N(bt(3)), t + 0.33, { dur: 0.8, vol: 0.025, ratio: 3.5, index: 1.6, wet: 0.6 }); },
  'boss@muzan:regen': (t) => {
    hiss(t, 0.5, { type: 'lowpass', f0: 600, f1: 1400, vol: 0.07, a: 0.2 }); thump(t + 0.42, 160, 70, 0.2, 0.12);
    [8, 11, 13].forEach((n, k) => bell(N(bt(n)), t + 0.44 + k * 0.08, { dur: 0.9, vol: 0.028, ratio: 2, index: 0.9, wet: 0.65 }));
  },
  // Эрен: кулак в землю и хруст кристаллов; молния и пар; кристальное копьё; «Гул земли» — долгий рокот и шаги
  'boss@eren:attack': (t) => {
    thump(t + 0.12, 90, 40, 0.35, 0.16); hiss(t + 0.12, 0.3, { type: 'lowpass', f0: 900, f1: 250, vol: 0.09, a: 0.01 });
    for (let k = 0; k < 3; k++) hiss(t + 0.16 + k * 0.03, 0.03, { type: 'highpass', f0: 3200 + k * 600, vol: 0.05 });
  },
  'boss@eren:hit': (t) => { thump(t, 160, 60, 0.2, 0.16); hiss(t, 0.14, { type: 'lowpass', f0: 1600, f1: 400, vol: 0.09, a: 0.004 }); },
  'boss@eren:skill': (t) => {
    hiss(t + 0.06, 0.04, { type: 'highpass', f0: 2600, vol: 0.12 }); thump(t + 0.13, 70, 30, 0.8, 0.2);
    hiss(t + 0.13, 0.8, { type: 'lowpass', f0: 1800, f1: 200, vol: 0.12, a: 0.01 }); hiss(t + 0.2, 0.7, { f0: 2400, f1: 900, q: 0.7, vol: 0.05, a: 0.15 });
  },
  'boss@eren:big': (t) => {
    hiss(t + 0.06, 0.2, { f0: 1500, f1: 5000, q: 1.2, vol: 0.07, a: 0.1 }); thump(t + 0.26, 120, 40, 0.45, 0.2);
    for (let k = 0; k < 4; k++) hiss(t + 0.27 + k * 0.03, 0.03, { type: 'highpass', f0: 3600 + k * 400, vol: 0.06 });
    bell(N(bt(6)), t + 0.28, { dur: 0.8, vol: 0.03, ratio: 5.1, index: 2, wet: 0.5 });
  },
  'boss@eren:rumbling': (t) => {
    thump(t, 45, 28, 1.3, 0.16); hiss(t, 1.2, { type: 'lowpass', f0: 220, f1: 500, vol: 0.12, a: 0.4 });
    for (let k = 0; k < 6; k++) thump(t + 0.2 + k * 0.16, 70 + k * 4, 40, 0.2, 0.06);
    thump(t + 0.42, 100, 35, 0.5, 0.18);
  },
  'boss@eren:qhit': (t) => { thump(t, 120, 50, 0.22, 0.14); hiss(t, 0.2, { type: 'lowpass', f0: 1200, f1: 300, vol: 0.08, a: 0.004 }); },
  // Аки: рывок и звон катаны; Демон проклятия — тяжёлый тон и шёпот; гвоздь проклятия; кольцо дыма сжимается;
  // «Пистолет» — щелчки стволов, выстрел
  'boss@aki:attack': (t) => {
    hiss(t + 0.05, 0.12, { f0: 600, f1: 2000, q: 1, vol: 0.05, a: 0.08 }); hiss(t + 0.13, 0.08, { f0: 6400, f1: 2000, q: 1.6, vol: 0.085, a: 0.004 });
    bell(N(bt(11)), t + 0.15, { dur: 0.5, vol: 0.025, ratio: 5.1, index: 2, wet: 0.4 });
  },
  'boss@aki:hit': (t) => { thump(t, 250, 110, 0.1, 0.13); hiss(t, 0.07, { f0: 4400, f1: 2000, q: 1.4, vol: 0.08, a: 0.004 }); },
  'boss@aki:skill': (t) => {
    blip(t, 98, 92, 0.8, 0.04, { type: 'triangle' }); hiss(t + 0.1, 0.6, { f0: 300, f1: 800, q: 3, vol: 0.04, a: 0.3 });
    bell(N(bt(1)), t + 0.3, { dur: 1.2, vol: 0.03, ratio: 3.5, index: 2.4, wet: 0.6 }); bell(N(bt(1)) * 1.03, t + 0.3, { dur: 1.2, vol: 0.02, ratio: 3.5, index: 2.4, wet: 0.6 });
  },
  'boss@aki:big': (t) => {
    hiss(t + 0.06, 0.2, { f0: 900, f1: 4000, q: 1.1, vol: 0.07, a: 0.12 }); thump(t + 0.26, 140, 45, 0.4, 0.2);
    hiss(t + 0.26, 0.03, { type: 'highpass', f0: 3000, vol: 0.1 }); bell(N(bt(2)), t + 0.28, { dur: 1, vol: 0.032, ratio: 3.5, index: 2.4, wet: 0.55 });
  },
  'boss@aki:stun': (t) => { hiss(t, 0.45, { f0: 1800, f1: 500, q: 2, vol: 0.05, a: 0.25 }); blip(t + 0.2, 392, 196, 0.3, 0.03, { type: 'triangle' }); },
  'boss@aki:gun': (t) => {
    for (let k = 0; k < 5; k++) hiss(t + 0.1 + k * 0.04, 0.015, { type: 'highpass', f0: 3800, vol: 0.07 });
    thump(t + 0.12, 300, 200, 0.05, 0.07); bell(N(bt(5)), t + 0.2, { dur: 0.7, vol: 0.03, ratio: 6.7, index: 2, wet: 0.4 });
    thump(t + 0.32, 90, 40, 0.3, 0.14);
  },
  'boss@aki:qhit': (t) => { hiss(t, 0.03, { type: 'highpass', f0: 2000, vol: 0.14 }); thump(t, 160, 50, 0.18, 0.2); hiss(t + 0.01, 0.2, { type: 'lowpass', f0: 2600, f1: 600, vol: 0.08, a: 0.003 }); },
  // Гароу: поток воды и удар; аура монстра — низкий гул и космический звон; клинок; галактика вокруг цели;
  // «Адаптация» — атом раскручивается
  'boss@garou:attack': (t) => {
    hiss(t + 0.04, 0.3, { f0: 500, f1: 1800, q: 1.4, vol: 0.06, a: 0.2 }); thump(t + 0.26, 200, 80, 0.14, 0.14);
    hiss(t + 0.26, 0.15, { f0: 1600, f1: 600, q: 1.1, vol: 0.07, a: 0.004 });
  },
  'boss@garou:hit': (t) => { thump(t, 220, 90, 0.12, 0.14); hiss(t, 0.09, { f0: 3000, f1: 1200, q: 1.2, vol: 0.08, a: 0.004 }); },
  'boss@garou:skill': (t) => {
    thump(t, 60, 32, 0.9, 0.13); hiss(t, 0.8, { type: 'lowpass', f0: 250, f1: 1100, vol: 0.08, a: 0.45 });
    [6, 9, 13].forEach((n, k) => bell(N(bt(n)), t + 0.2 + k * 0.1, { dur: 1, vol: 0.022, ratio: 6.7, index: 1.4, wet: 0.7, pan: k % 2 ? 0.3 : -0.3 }));
  },
  'boss@garou:big': (t) => {
    hiss(t + 0.06, 0.12, { f0: 1400, f1: 6000, q: 1, vol: 0.09, a: 0.02 }); thump(t + 0.16, 100, 36, 0.5, 0.2);
    bell(N(bt(7)), t + 0.18, { dur: 1.1, vol: 0.032, ratio: 6.7, index: 2, wet: 0.6 }); hiss(t + 0.16, 0.5, { type: 'lowpass', f0: 1600, f1: 300, vol: 0.1, a: 0.01 });
  },
  'boss@garou:stun': (t) => { [16, 14, 12, 9].forEach((n, k) => bell(N(bt(n)), t + k * 0.06, { dur: 0.6, vol: 0.022, ratio: 6.7, index: 1.2, wet: 0.6 })); hiss(t, 0.5, { f0: 2400, f1: 800, q: 2, vol: 0.03, a: 0.2 }); },
  'boss@garou:adapt': (t) => {
    blip(t, 110, 165, 0.8, 0.03, { type: 'triangle' }); hiss(t + 0.2, 0.5, { f0: 800, f1: 3000, q: 2, vol: 0.04, a: 0.3 });
    thump(t + 0.52, 120, 50, 0.3, 0.14); bell(N(bt(9)), t + 0.52, { dur: 0.9, vol: 0.03, ratio: 6.7, index: 1.6, wet: 0.55 });
  },
  // Зереф: тёмный полумесяц; золотой круг и книга — светлый аккорд; вихрь тьмы; «Чёрная магия» — сфера растёт низким
  // тоном, удар — она летит и лопается
  'boss@zeref:attack': (t) => {
    hiss(t + 0.06, 0.14, { f0: 800, f1: 3400, q: 1, vol: 0.07, a: 0.05 }); blip(t + 0.06, 131, 98, 0.3, 0.03, { type: 'triangle' });
    bell(N(bt(1)), t + 0.17, { dur: 0.7, vol: 0.025, ratio: 3.5, index: 2, wet: 0.6 });
  },
  'boss@zeref:hit': (t) => { thump(t, 200, 80, 0.14, 0.13); hiss(t, 0.1, { type: 'lowpass', f0: 1800, f1: 500, vol: 0.08, a: 0.004 }); },
  'boss@zeref:skill': (t) => {
    [4, 8, 11].forEach((n) => bell(N(bt(n)), t + 0.1, { dur: 1.3, vol: 0.025, ratio: 2, index: 1, wet: 0.7 }));
    hiss(t + 0.05, 0.2, { f0: 3000, f1: 5000, q: 1, vol: 0.03, a: 0.05 }); thump(t + 0.05, 75, 40, 0.5, 0.09);
  },
  'boss@zeref:taunt': (t) => { hiss(t, 0.7, { f0: 300, f1: 1200, q: 1.4, vol: 0.06, a: 0.3 }); blip(t + 0.1, 98, 82, 0.6, 0.035, { type: 'triangle' }); thump(t + 0.33, 140, 60, 0.2, 0.11); },
  'boss@zeref:death': (t) => {
    blip(t, 82, 73, 1, 0.045, { type: 'triangle' }); hiss(t, 0.6, { type: 'lowpass', f0: 200, f1: 700, vol: 0.08, a: 0.5 });
    bell(N(bt(0)), t + 0.38, { dur: 1.4, vol: 0.035, ratio: 3.5, index: 2.6, wet: 0.6 }); thump(t + 0.56, 90, 35, 0.5, 0.16);
  },
  'boss@zeref:qhit': (t) => { hiss(t, 0.38, { f0: 400, f1: 1600, q: 1.6, vol: 0.05, a: 0.3 }); thump(t + 0.38, 130, 40, 0.4, 0.18); hiss(t + 0.38, 0.5, { type: 'lowpass', f0: 1400, f1: 250, vol: 0.1, a: 0.01 }); },
};

// Звуки событий. Тональность — как у музыки, чтобы ничего не фальшивило поверх неё:
// интерфейс (паки, сундуки, искры, награды) — пентатоника ре мажор, как спокойная петля; бой — ми минор, как петля боя.
// Ударные части (шумы, щелчки, «тело» удара) без высоты, звенящие — только ноты своей пентатоники.
const SFX = {
  ab: (t, a = '') => { const f = ABIL[a]; if (f) f(t); }, // способность карты: 'poison', 'poison:tick'…
  tap: (t) => { thump(t, 640, 360, 0.06, 0.13); hiss(t, 0.02, { type: 'highpass', f0: 5000, vol: 0.035 }); },
  tab: (t) => hiss(t, 0.2, { f0: 700, f1: 2600, q: 0.7, vol: 0.05, a: 0.03 }),
  beat: (t, k = 0) => { thump(t, 95, 52, 0.28, 0.3); bell(N([69, 73, 76, 81, 85][Math.min(4, k)]), t + 0.02, { dur: 0.6, vol: 0.06 + k * 0.012, wet: 0.4 }); },
  tear: (t, big = false) => {
    hiss(t, 0.34, { type: 'highpass', f0: 1100, f1: 5200, vol: 0.2, a: 0.04 });
    thump(t, 150, 60, 0.25, 0.22);
    const chord = big ? [ui(6), ui(8), ui(9), ui(11)] : [ui(6), ui(9)];
    chord.forEach((n, i) => bell(N(n), t + 0.05 + i * 0.05, { dur: big ? 1.6 : 0.9, vol: 0.07, wet: 0.6 }));
  },
  deal: (t) => hiss(t, 0.05, { f0: 3200, f1: 2200, q: 1.2, vol: 0.035 }),
  flip: (t) => { hiss(t, 0.08, { f0: 2400, f1: 1100, q: 1, vol: 0.07 }); thump(t + 0.01, 320, 210, 0.05, 0.04); },
  reveal: (t, tier = 'common') => {
    const k = ['common', 'rare', 'epic', 'legendary', 'mythic'].indexOf(tier);
    if (k <= 0) { pluck(N(ui(6)), t, { vol: 0.07 }); pluck(N(ui(9)), t + 0.07, { vol: 0.06 }); return; }
    if (k === 1) { [ui(5), ui(7), ui(8)].forEach((n, i) => bell(N(n), t + i * 0.07, { dur: 1, vol: 0.08 })); return; }
    if (k === 2) {
      [ui(5), ui(7), ui(8), ui(10)].forEach((n, i) => bell(N(n), t + i * 0.06, { dur: 1.2, vol: 0.085 }));
      [ui(13), ui(12), ui(15), ui(14)].forEach((n, i) => bell(N(n), t + 0.32 + i * 0.07, { dur: 0.6, vol: 0.03, pan: R(-0.6, 0.6) }));
      return;
    }
    thump(t, k === 4 ? 58 : 72, 30, k === 4 ? 0.9 : 0.6, k === 4 ? 0.42 : 0.34);
    // Mythic — ре мажор (D A D F# A), Legendary — ля мажор (A E A C# E): оба лада спокойной петли
    (k === 4 ? [50, 57, 62, 66, 69] : [57, 64, 69, 73, 76]).forEach((n) => bell(N(n + 12), t + 0.02, { dur: 2.2, vol: 0.055, wet: 0.7 }));
    const run = k === 4 ? [102, 98, 95, 93, 90, 88, 86, 83, 81, 78] : [98, 95, 93, 90, 88, 86, 83, 81];
    run.forEach((n, i) => bell(N(n), t + 0.18 + i * 0.075, { dur: 0.7, vol: 0.035, pan: i % 2 ? 0.4 : -0.4 }));
    if (k === 4) pad([N(50), N(57), N(62), N(66), N(69)], t, 3.2, { vol: 0.06, att: 0.5, rel: 2.2, cutoff: 1400, out: sfxBus, wet: 0.5 });
  },
  charge: (t, short = 0) => { // рубашка редкой разгорается; short — короткий заряд Epic перед переворотом (16.11.2026)
    const d = short ? 0.42 : 0.7;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(short ? 260 : 330, t + d);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(2400, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(short ? 0.04 : 0.05, t + d - 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.1);
    o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + d + 0.15);
    hiss(t, d + 0.05, { f0: 600, f1: 4000, q: 1.5, vol: short ? 0.04 : 0.05, a: d - 0.1 });
  },
  // волна десятки (16.11.2026): каждая перевёрнутая карта — нота выше по ладу интерфейса, набегает арпеджио; «i:новая:столбец»
  // — номер в волне, новая или собранная (ярче: октава сверху и искристый призвук), столбец сетки (панорама)
  wave: (t, a = 0) => {
    const [k = 0, fresh = 0, col = 2] = String(a).split(':').map(Number);
    const pan = (col - 2) * 0.2;
    hiss(t, 0.05, { f0: 2600, f1: 1500, q: 1.1, vol: 0.035 });
    bell(N(ui(3 + k)), t + 0.01, { dur: 0.55, vol: 0.05, wet: 0.35, pan });
    if (fresh) {
      bell(N(ui(8 + k)), t + 0.035, { dur: 0.8, vol: 0.034, ratio: 5.1, index: 1.3, wet: 0.5, pan: -pan });
      hiss(t + 0.02, 0.04, { type: 'highpass', f0: 7000, vol: 0.022 });
    }
  },
  // «повышение» рубашки в десятке (16.11.2026): треск — и рубашка становится редкостью выше: взлёт шума и звон вверх
  upgrade: (t, tier = 'epic') => {
    const k = ['common', 'rare', 'epic', 'legendary', 'mythic'].indexOf(tier);
    hiss(t, 0.32, { type: 'highpass', f0: 1300, f1: 6200, vol: 0.1, a: 0.02 });
    thump(t, 190, 80, 0.2, 0.15);
    [6, 8, 9, 11, 13].slice(0, Math.max(3, k + 1)).forEach((d, i) => bell(N(ui(d)), t + 0.04 + i * 0.055, { dur: 0.9, vol: 0.06, wet: 0.5, pan: i % 2 ? 0.3 : -0.3 }));
  },
  crack: (t) => { hiss(t, 0.05, { type: 'highpass', f0: 2600, vol: 0.12 }); bell(N(pick(UI, 97, 104)), t, { dur: 0.25, vol: 0.05, ratio: 5.1, index: 3, wet: 0.3 }); },
  shatter: (t) => {
    hiss(t, 0.5, { type: 'highpass', f0: 6000, f1: 1600, vol: 0.2 });
    thump(t, 120, 50, 0.25, 0.2);
    for (let i = 0; i < 7; i++) bell(N(pick(UI, 98, 112)), t + R(0.01, 0.32), { dur: R(0.2, 0.45), vol: 0.035, ratio: 5.1, index: 3, pan: R(-0.8, 0.8), wet: 0.3 });
  },
  reward: (t) => { bell(N(ui(10)), t, { dur: 0.7, vol: 0.08 }); bell(N(ui(13)), t + 0.08, { dur: 0.9, vol: 0.08 }); },
  hit: (t) => SFX.impact(t, 'elegant'),
  crit: (t) => SFX.impact(t, 'elegant:1'),
  // победа — соль мажор, поражение — падение си → ми: оба внутри ми минора петли боя
  win: (t) => { [bt(1), bt(3), bt(4), bt(6)].forEach((n, i) => bell(N(n), t + i * 0.11, { dur: 1.3, vol: 0.09 })); pad([N(55), N(59), N(62)], t + 0.3, 2.2, { vol: 0.05, att: 0.3, rel: 1.6, out: sfxBus }); },
  lose: (t) => { bell(N(bt(3)), t, { dur: 1, vol: 0.07 }); bell(N(bt(0)), t + 0.2, { dur: 1.4, vol: 0.07 }); },
  levelup: (t) => { [ui(5), ui(7), ui(8), ui(10), ui(12)].forEach((n, i) => bell(N(n), t + i * 0.08, { dur: 1.1, vol: 0.08 })); for (let i = 0; i < 5; i++) bell(N(ui(15 + i)), t + 0.45 + i * 0.05, { dur: 0.5, vol: 0.025 }); },
  slam: (t) => { thump(t, 110, 48, 0.22, 0.26); hiss(t, 0.06, { f0: 900, vol: 0.06 }); },
  // заставка «vs» (16.11.2026, разбор экрана: «удар — только вибрация, заставка без звука»): влёт карт — два встречных
  // свиста, удар на 0,4 с — лязг клинков (две негармонические ноты лада боя слева и справа) с толчком и щелчком середины
  // (динамик телефона не играет ниже ~300 Гц — толчок начинается с 220 Гц), уход в бой — нарастающий свист
  vsIn: (t) => { hiss(t, 0.34, { f0: 500, f1: 3400, q: 1.1, vol: 0.07, a: 0.12 }); hiss(t + 0.04, 0.3, { f0: 700, f1: 4200, q: 1.3, vol: 0.05, a: 0.1 }); },
  vsHit: (t) => {
    thump(t, 220, 70, 0.2, 0.22);
    hiss(t, 0.09, { type: 'highpass', f0: 2600, f1: 6000, vol: 0.09 });
    bell(N(bt(9)), t, { dur: 0.7, vol: 0.06, ratio: 2.76, index: 4, wet: 0.45, pan: -0.3 });
    bell(N(bt(11)), t + 0.012, { dur: 0.6, vol: 0.05, ratio: 3.17, index: 3.5, wet: 0.45, pan: 0.3 });
  },
  vsGo: (t) => { hiss(t, 0.36, { f0: 400, f1: 5200, q: 0.9, vol: 0.08, a: 0.25 }); bell(N(bt(12)), t + 0.3, { dur: 0.5, vol: 0.03, wet: 0.6 }); },
  power: (t, a = 'blast:1') => { const [kind, k] = String(a).split(':'); (POWER[kind] || POWER.blast)(t, +k || 0); },

  // ---------------- искры, крутки, сундуки (ре мажор)
  // Победа всего рейда — позывные гирлянды перед открытием сундука.
  nyFlChime: (t) => {
    [4, 8, 11, 13].forEach((d, i) => bell(N(ui(d)), t + i * .105,
      { dur: .84, vol: .034, ratio: 2.01, index: 1.15, wet: .38 }));
  },
  // Рейд — два сухих скола, выдох снега и рассыпающийся аккорд.
  nyChSnap: (t) => {
    [0, .065].forEach((d, i) => {
      hiss(t + d, .038, { f0: 4100 - i * 900, f1: 1400, q: 1.9, vol: .09 });
      thump(t + d, 620, 175, .052, .06);
    });
  },
  nyChOpen: (t, step = 0) => {
    thump(t, 177, 69, .19, .12);
    hiss(t, .28, { f0: 1200, f1: 6700, q: .8, vol: .055 });
    [0, 2, 4, 7].forEach((d, i) => bell(N(ui(7 + step % 3 + d)), t + i * .078,
      { dur: .55, vol: .035, ratio: 3.5, index: 1.4, wet: .33, pan: (i - 1.5) * .16 }));
  },
  // рулетка подарков ивента: указатель щёлкает о штырь обода; у остановки (slow) — выше и дольше
  nyRlTick: (t, slow) => {
    bell(slow ? 980 : 780, t, { dur: slow ? .082 : .047, vol: slow ? .034 : .022, ratio: 2.6, index: .8, wet: .06 });
    hiss(t, .012, { type: 'highpass', f0: 3100, vol: .012 });
  },
  // искра долетела до кошелька — стеклянная капля, каждая следующая выше: набегает гамма
  coin:(t, k = 0) => { bell(N(ui(10 + (k % 6))), t, { dur: 0.45, vol: 0.042, ratio: 5.1, index: 1.3, wet: 0.35, pan: k % 2 ? 0.25 : -0.25 }); hiss(t, 0.02, { type: 'highpass', f0: 6500, vol: 0.018 }); },
  // много искр разом (сундук подиума, покупка): звонкий каскад сверху вниз
  coins: (t) => { [15, 14, 13, 12, 11, 10].forEach((d, i) => bell(N(ui(d)), t + i * 0.05, { dur: 0.6, vol: 0.026, ratio: 5.1, index: 1.3, wet: 0.5, pan: i % 2 ? 0.35 : -0.35 })); },
  // крутка долетела до вкладки: шелест бумаги и мягкий звон
  ticket: (t, k = 0) => { hiss(t, 0.06, { f0: 2600, f1: 1700, q: 1.5, vol: 0.065 }); bell(N(ui(8 + (k % 3))), t + 0.02, { dur: 0.35, vol: 0.03, wet: 0.3 }); },
  // сундук встал: деревянный стук с телом
  chestLand: (t) => { wood(t, 230, 0.16); thump(t, 130, 70, 0.16, 0.09); },
  // сундук трясёт (k = 0…2, сильнее): стук крышки и звон монет внутри
  chestJolt: (t, k = 0) => {
    wood(t, 260 + k * 40, 0.12 + k * 0.03);
    for (let i = 0; i <= k + 1; i++) bell(N(ui(9 + i * 2)), t + 0.02 + i * 0.035, { dur: 0.22, vol: 0.026, ratio: 1.41, index: 3, pan: R(-0.5, 0.5) });
  },
  // крышка распахивается: свет, аккорд ре мажор и россыпь звона
  chestOpen: (t) => {
    hiss(t, 0.4, { f0: 900, f1: 5000, q: 0.9, vol: 0.08, a: 0.02 });
    thump(t, 130, 60, 0.25, 0.16);
    [ui(5), ui(7), ui(8), ui(10)].forEach((n, i) => bell(N(n), t + 0.04 + i * 0.05, { dur: 1.4, vol: 0.036, wet: 0.6 }));
    [14, 13, 12, 11, 10, 12, 14].forEach((d, i) => bell(N(ui(d)), t + 0.3 + i * 0.06, { dur: 0.5, vol: 0.02, ratio: 5.1, index: 1.3, pan: R(-0.7, 0.7), wet: 0.4 }));
    pad([ui(0), ui(3), ui(5), ui(7)].map(N), t + 0.05, 2.2, { vol: 0.03, att: 0.15, rel: 1.6, cutoff: 1600, out: sfxBus, wet: 0.5 });
  },
  // подарок от друга: конверт рвётся, аккорд ре мажор и блёстки
  gift: (t) => {
    hiss(t, 0.3, { type: 'highpass', f0: 1400, f1: 5200, vol: 0.08, a: 0.03 });
    [ui(5), ui(7), ui(8), ui(10)].forEach((n, i) => bell(N(n), t + 0.06 + i * 0.06, { dur: 1.2, vol: 0.04, wet: 0.6 }));
    [13, 12, 14].forEach((d, i) => bell(N(ui(d)), t + 0.35 + i * 0.07, { dur: 0.5, vol: 0.02, ratio: 5.1, index: 1.3, wet: 0.4 }));
  },
  // Преображение (fx.transformScene): гул, трещины, удар со вспышкой, звезда краснеет, табличка.
  // Тёмный си минор (B D F#) — ноты ре-мажорной пентатоники интерфейса; в конце разрешение в ре мажор.
  tf: (t, phase = 'hum') => {
    if (phase === 'hum') {
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(N(35), t); o.frequency.exponentialRampToValueAtTime(N(47), t + 1.3);
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(1600, t + 1.3);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.055, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
      o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + 1.5);
      pad([N(59), N(62), N(66)], t, 1.6, { vol: 0.03, att: 0.9, rel: 0.6, cutoff: 1100, out: sfxBus, wet: 0.4 });
      return;
    }
    if (phase === 'crack') {
      hiss(t, 0.07, { type: 'highpass', f0: 2400, vol: 0.13 });
      thump(t, 170, 80, 0.12, 0.1);
      bell(N(pick(UI, 95, 104)), t, { dur: 0.3, vol: 0.045, ratio: 5.1, index: 3, wet: 0.3 });
      return;
    }
    if (phase === 'boom') {
      thump(t, 72, 32, 0.9, 0.4);
      hiss(t, 0.6, { type: 'highpass', f0: 5200, f1: 1300, vol: 0.14 });
      [59, 62, 66, 71, 74].forEach((n) => bell(N(n), t + 0.02, { dur: 2.2, vol: 0.048, wet: 0.7 }));
      pad([N(47), N(54), N(59), N(62)], t, 2.6, { vol: 0.05, att: 0.2, rel: 2, cutoff: 1300, out: sfxBus, wet: 0.5 });
      return;
    }
    if (phase === 'star') {
      bell(N(71), t, { dur: 1.6, vol: 0.075, wet: 0.6 });
      bell(N(66), t + 0.06, { dur: 1.4, vol: 0.05, wet: 0.6 });
      [83, 86, 90].forEach((n, i) => bell(N(n), t + 0.12 + i * 0.06, { dur: 0.5, vol: 0.024, ratio: 5.1, index: 1.3, wet: 0.4 }));
      return;
    }
    [ui(5), ui(7), ui(8), ui(10)].forEach((n, i) => bell(N(n), t + i * 0.07, { dur: 1.3, vol: 0.055, wet: 0.5 }));
  },
  // предмет из сундука: щипок, каждый следующий выше
  loot: (t, k = 0) => pluck(N(ui(7 + (k % 6))), t, { vol: 0.05, dur: 0.9, wet: 0.5, bright: 3600 }),

  // ---------------- бой (ми минор)
  // «Позировать»: две вспышки камер, потом взмах по стилю — шёлковый шорох крыльев бабочки (Элегантная), резкий выдох
  // воздушного поцелуя (Дерзкая) или пузырьки сердечек (Милая)
  atk: (t, style = 'elegant') => {
    shutter(t + 0.04, 0.035); shutter(t + 0.15, 0.028);
    const s = t + 0.17;
    if (style === 'bold') { hiss(s, 0.2, { f0: 7000, f1: 1100, q: 1.2, vol: 0.11, a: 0.01 }); blip(s + 0.02, 380, 150, 0.15, 0.04, { type: 'triangle' }); return; }
    if (style === 'cute') { for (let i = 0; i < 3; i++) blip(s + i * 0.08, N(bt(7 + i)), N(bt(9 + i)), 0.07, 0.05); return; }
    hiss(s, 0.32, { f0: 1600, f1: 5200, q: 1.6, vol: 0.065, a: 0.08 });
    bell(N(bt(10)), s + 0.05, { dur: 0.5, vol: 0.02, ratio: 5.1, index: 1.2, wet: 0.5 });
  },
  // попадание: не глухой стук, а короткое «тело» повыше плюс звонкая атака по виду удара;
  // a = 'вид:крит:финал' — ослепительный удар с аккордом и блеском, последний удар боя — с раскатом
  impact: (t, a = 'elegant') => {
    const [kind, c, f] = String(a).split(':');
    const crit = c === '1', fin = f === '1';
    if (kind === 'kiss') { // воздушный поцелуй Дерзкой (обычная атака): звонкий «чмок» — щелчок губ, короткий хлопок, мягкое тело и блеск
      // громкость подогнана по записи из игры (10.11.2026): было на 4–5 дБ тише сердца и бабочки — удар казался слабее
      blip(t, 2100, 520, 0.045, 0.17);
      hiss(t + 0.012, 0.035, { type: 'highpass', f0: 3200, vol: 0.22 });
      thump(t, 240, 120, 0.08, 0.19);
      bell(N(bt(9)), t + 0.03, { dur: 0.35, vol: 0.045, ratio: 2, index: 1.2, wet: 0.35 });
    } else if (kind === 'bold') { // приёмы в красном (пила, хлыст, росчерк): хлёсткий щелчок, плотный удар, звон стали
      hiss(t, 0.06, { type: 'highpass', f0: 2600, vol: 0.17 });
      thump(t, 220, 90, 0.11, 0.16);
      bell(N(bt(5)), t + 0.005, { dur: 0.4, vol: 0.05, ratio: 2.76, index: 3, wet: 0.2 });
    } else if (kind === 'cute') { // сердечки: мягкий «чпок» и блёстки
      blip(t, 1300, 420, 0.06, 0.08);
      thump(t, 260, 140, 0.07, 0.07);
      [bt(12), bt(14)].forEach((n, i) => bell(N(n), t + 0.03 + i * 0.05, { dur: 0.5, vol: 0.028, wet: 0.5 }));
    } else if (kind === 'star') { // комета Звезды: вспышка и звон
      hiss(t, 0.3, { type: 'highpass', f0: 5000, f1: 2500, vol: 0.06 });
      thump(t, 160, 60, 0.16, 0.15);
      [bt(10), bt(12), bt(14)].forEach((n, i) => bell(N(n), t + i * 0.03, { dur: 0.9, vol: 0.032, wet: 0.6 }));
    } else if (kind === 'rebel') { // молния Бунтарки: треск и «сбой»
      hiss(t, 0.1, { f0: 2400, f1: 900, q: 1.6, vol: 0.15 });
      for (let i = 0; i < 3; i++) blip(t + i * 0.035, N(bt(8 - i)), N(bt(6 - i)), 0.04, 0.05, { type: 'square' });
      thump(t, 200, 80, 0.1, 0.12);
    } else { // золотая бабочка и приёмы в золотом: чистый звон и шорох
      bell(N(bt(10)), t, { dur: 0.5, vol: 0.055, ratio: 3.5, index: 2, wet: 0.35 });
      hiss(t, 0.07, { f0: 3600, f1: 1800, q: 1.2, vol: 0.09 });
      thump(t, 260, 120, 0.09, 0.12);
    }
    if (crit || fin) {
      [bt(6), bt(8), bt(10)].forEach((n, i) => bell(N(n), t + 0.04 + i * 0.03, { dur: 1, vol: 0.038, wet: 0.6 }));
      hiss(t, 0.4, { type: 'highpass', f0: 6000, f1: 3000, vol: 0.045, a: 0.02 });
    }
    if (fin) { thump(t, 110, 32, 0.6, 0.26); hiss(t + 0.02, 0.9, { type: 'lowpass', f0: 1800, f1: 120, q: 0.7, vol: 0.09 }); }
  },
  // навыки, подготовка (fx-роль)
  cast: (t, role = 'star') => {
    if (role === 'star') { // софит включается, щёлкают камеры папарацци
      thump(t, 150, 90, 0.12, 0.07);
      hiss(t, 0.7, { f0: 900, f1: 4800, q: 1.4, vol: 0.045, a: 0.25 });
      [bt(5), bt(8), bt(10)].forEach((n, i) => bell(N(n), t + 0.1 + i * 0.08, { dur: 1.1, vol: 0.028, wet: 0.7 }));
      for (let k = 0; k < 5; k++) shutter(t + 0.18 + k * 0.105, 0.04);
    } else if (role === 'rebel') { // картинку «заедает»: цифровые сбои
      for (let i = 0; i < 6; i++) {
        const s = t + i * 0.045 + R(0, 0.015);
        blip(s, N(bt(Math.floor(R(5, 12)))), N(bt(Math.floor(R(3, 8)))), 0.04, 0.055, { type: 'square' });
        hiss(s, 0.03, { type: 'highpass', f0: R(3000, 7000), vol: 0.06 });
      }
    } else if (role === 'muse') { // ноты и сердечки поднимаются: арпеджио арфой
      [5, 6, 7, 8, 10, 11].forEach((d, i) => pluck(N(bt(d)), t + i * 0.07, { vol: 0.034, dur: 1, wet: 0.6, bright: 3600 }));
      bell(N(bt(13)), t + 0.45, { dur: 1.2, vol: 0.018, wet: 0.8 });
    } else { // Икона: вспышка «обложки» — щелчок, грани щита звенят вверх
      shutter(t, 0.05);
      hiss(t, 0.15, { type: 'highpass', f0: 6000, vol: 0.04 });
      for (let i = 0; i < 6; i++) bell(N(bt(8 + i)), t + 0.05 + i * 0.04, { dur: 0.35, vol: 0.026, ratio: 5.1, index: 1.5, wet: 0.4 });
      thump(t, 110, 80, 0.4, 0.05);
    }
  },
  comet: (t) => { hiss(t, 0.33, { f0: 1200, f1: 5200, q: 1.5, vol: 0.07, a: 0.25 }); blip(t, N(bt(5)), N(bt(10)), 0.33, 0.022, { type: 'triangle', wet: 0.4 }); }, // звезда летит
  zap: (t) => { // молния: разряд сверху вниз и треск
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(N(bt(12)), t); o.frequency.exponentialRampToValueAtTime(N(bt(2)), t + 0.15);
    lp.type = 'lowpass'; lp.frequency.value = 3500;
    env(g, t, 0.01, 0.032, 0.16);
    o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + 0.2);
    for (let i = 0; i < 4; i++) hiss(t + i * 0.035, 0.03, { type: 'highpass', f0: R(2500, 6500), vol: 0.04 });
  },
  stun: (t) => { // Смущение: нота плывёт вниз с дрожью, потом капелька
    const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(N(bt(9)), t); o.frequency.exponentialRampToValueAtTime(N(bt(4)), t + 0.5);
    lfo.frequency.value = 9; lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    env(g, t, 0.02, 0.055, 0.5);
    o.connect(g).connect(sfxBus); o.start(t); lfo.start(t); o.stop(t + 0.6); lfo.stop(t + 0.6);
    blip(t + 0.34, N(bt(12)), N(bt(10)), 0.05, 0.028);
  },
  healGo: (t) => hiss(t, 0.4, { f0: 800, f1: 2400, q: 1.2, vol: 0.035, a: 0.3 }), // ноты летят к союзнице
  heal: (t) => [bt(6), bt(8), bt(9), bt(11)].forEach((n, i) => bell(N(n), t + i * 0.06, { dur: 1.1, vol: 0.03, ratio: 3.5, index: 1.4, wet: 0.7 })), // долетели: тёплый звон
  shield: (t) => { // щит Иконы: грани звенят сталью, низкий гул, «взгляды» — шорох
    bell(N(bt(5)), t, { dur: 1, vol: 0.036, ratio: 2.76, index: 2.5, wet: 0.4 });
    bell(N(bt(10)), t + 0.02, { dur: 0.8, vol: 0.022, ratio: 2.76, index: 2, wet: 0.4 });
    hiss(t, 0.4, { f0: 3000, f1: 1200, q: 1.5, vol: 0.035, a: 0.03 });
    thump(t, 90, 70, 0.5, 0.06);
  },
  orb: (t, k = 0) => bell(N(bt(10 + (k % 4))), t, { dur: 0.25, vol: 0.028, ratio: 5.1, index: 1, wet: 0.3 }), // сгусток Вдохновения долетел
  energy: (t, n = 3) => { for (let i = 0; i < Math.min(5, n); i++) bell(N(bt(8 + i)), t + 0.12 + i * 0.09, { dur: 0.3, vol: 0.018, ratio: 5.1, index: 1, wet: 0.3 }); }, // точки загораются
  ko: (t) => { blip(t, N(bt(7)), N(bt(0)) / 2, 0.55, 0.045, { type: 'triangle' }); hiss(t, 0.5, { f0: 2400, f1: 300, q: 1, vol: 0.05, a: 0.02 }); thump(t + 0.45, 160, 80, 0.16, 0.05); },
  enter: (t) => { hiss(t, 0.3, { f0: 600, f1: 3600, q: 1.2, vol: 0.05, a: 0.15 }); bell(N(bt(8)), t + 0.25, { dur: 0.6, vol: 0.028, wet: 0.5 }); },
  swap: (t) => hiss(t, 0.24, { f0: 3000, f1: 700, q: 1, vol: 0.11, a: 0.03 }), // уходит вниз; выход новой — звук enter
  turn: (t, mine = true) => { const [a, b] = mine ? [bt(5), bt(8)] : [bt(3), bt(1)]; bell(N(a), t, { dur: 0.6, vol: 0.028, wet: 0.5 }); bell(N(b), t + 0.09, { dur: 0.8, vol: 0.028, wet: 0.5 }); },
  aura: (t) => { // аура капитана: тёплое сияние
    pad([bt(0), bt(3), bt(5), bt(8)].map(N), t, 1.6, { vol: 0.014, att: 0.3, rel: 1.1, cutoff: 1800, out: sfxBus, wet: 0.5 });
    [bt(10), bt(12), bt(13)].forEach((n, i) => bell(N(n), t + 0.15 + i * 0.1, { dur: 0.9, vol: 0.016, wet: 0.7 }));
  },
  // вставка навыка: Legendary — полоса пролетает со свистом, аккорд соль мажор; Mythic — вдох шума,
  // хрустальный аккорд, удар и разрез, когда кадр расходится на две половины
  cutin: (t, tier = 'legendary') => {
    if (tier === 'mythic') { // время — как в bfx cutInMythic: кадр приземлился 0,28 · табличка-штамп 0,39 · блик 0,52 · разрез 0,84
      hiss(t, 0.34, { f0: 500, f1: 6000, q: 0.9, vol: 0.08, a: 0.3 });
      [bt(9), bt(12), bt(13), bt(15)].forEach((n, i) => bell(N(n), t + 0.28 + i * 0.03, { dur: 1, vol: 0.03, ratio: 5.1, index: 1.8, wet: 0.6, pan: (i - 1.5) * 0.4 }));
      thump(t + 0.28, 160, 70, 0.2, 0.08);
      thump(t + 0.39, 300, 150, 0.07, 0.06); hiss(t + 0.39, 0.04, { f0: 1800, q: 1.5, vol: 0.05 }); // штамп таблички
      [bt(14), bt(16), bt(17)].forEach((n, i) => bell(N(n), t + 0.52 + i * 0.06, { dur: 0.6, vol: 0.014, ratio: 5.1, index: 1.2, wet: 0.7, pan: (i - 1) * 0.5 })); // блик
      hiss(t + 0.84, 0.18, { f0: 7000, f1: 1500, q: 1.3, vol: 0.075, a: 0.005 });
      return;
    }
    hiss(t, 0.32, { f0: 900, f1: 5200, q: 0.9, vol: 0.1, a: 0.06 });
    hiss(t + 0.3, 0.3, { f0: 5200, f1: 1400, q: 0.9, vol: 0.055, a: 0.01 });
    [bt(6), bt(8), bt(9), bt(11)].forEach((n, i) => bell(N(n), t + 0.06 + i * 0.035, { dur: 0.8, vol: 0.042, wet: 0.5, pan: (i - 1.5) * 0.3 }));
  },
  // приёмы королев в Испытаниях (bfx.queenMove) — у каждой свой; ноты — ми минор боя, металл и стекло — как в POWER
  qmove: (t, kind = 'heal') => {
    if (kind === 'heal') { // Цунаде: печать «включается» — удар и колокол, линии бегут шорохом, потом тёплый звон
      thump(t, 180, 90, 0.25, 0.08);
      bell(N(bt(3)), t, { dur: 1.4, vol: 0.04, ratio: 2, index: 1.5, wet: 0.6 });
      hiss(t + 0.2, 0.35, { f0: 600, f1: 2600, q: 1.4, vol: 0.04, a: 0.2 });
    } else if (kind === 'surge') { // Йоруичи: треск разрядов, рывок вихря вверх
      for (let i = 0; i < 6; i++) hiss(t + i * 0.05 + R(0, 0.02), 0.03, { type: 'highpass', f0: R(3000, 7000), vol: 0.06 });
      hiss(t, 0.5, { f0: 500, f1: 4200, q: 1, vol: 0.07, a: 0.35 });
      blip(t + 0.1, N(bt(5)), N(bt(12)), 0.3, 0.03, { type: 'triangle' });
      thump(t, 150, 70, 0.18, 0.07);
    } else if (kind === 'crows') { // Мэй Мэй: стая хлопает крыльями, тёмный звон
      for (let i = 0; i < 9; i++) hiss(t + i * 0.06 + R(0, 0.03), 0.07, { f0: R(900, 1600), f1: R(500, 900), q: 1.2, vol: 0.06 });
      bell(N(bt(0)), t + 0.05, { dur: 1.2, vol: 0.035, ratio: 1.41, index: 2, wet: 0.6 });
      bell(N(bt(2)), t + 0.25, { dur: 1, vol: 0.028, ratio: 1.41, index: 2, wet: 0.6 });
    } else if (kind === 'drain') { // Макима: цепь сбегает со звоном, рывок (0,7 с, как DRAIN_TUG в battle-fx) — Вдохновение уходит
      POWER.chains(t + 0.05, 1);
      hiss(t + 0.7, 0.06, { type: 'highpass', f0: 3000, vol: 0.1 });
      bell(N(bt(7)), t + 0.7, { dur: 0.5, vol: 0.045, ratio: 1.41, index: 3.5, wet: 0.3 });
      thump(t + 0.7, 200, 90, 0.12, 0.08);
      blip(t + 0.82, N(bt(9)), N(bt(2)), 0.4, 0.035, { type: 'triangle' });
    } else if (kind === 'armor') { // Эрза: клинки звенят кольцом, вспышка переодевания
      POWER.swords(t + 0.12, 1);
      hiss(t, 0.7, { f0: 800, f1: 5000, q: 1.2, vol: 0.05, a: 0.5 });
      [bt(5), bt(9), bt(12)].forEach((n, i) => bell(N(n), t + 0.84 + i * 0.03, { dur: 1.2, vol: 0.035, ratio: 2.76, index: 1.8, wet: 0.6 }));
      thump(t + 0.84, 160, 70, 0.2, 0.09);
    } else if (kind === 'aoe') { // Хэнкок: сердце бьётся дважды, набирается аккорд
      thump(t, 140, 90, 0.2, 0.07); thump(t + 0.32, 140, 90, 0.2, 0.06);
      blip(t, 520, 340, 0.12, 0.05); blip(t + 0.32, 520, 340, 0.12, 0.04); // середина удара сердца — её слышно в телефоне
      [bt(5), bt(7), bt(9), bt(12)].forEach((n, i) => bell(N(n), t + 0.1 + i * 0.06, { dur: 1.2, vol: 0.03, wet: 0.7 }));
      hiss(t + 0.3, 0.4, { f0: 1500, f1: 4000, q: 1.2, vol: 0.04, a: 0.3 });
    } else if (kind === 'cleave') { // Мицури: хлыст раскручивается — свист по кругу
      hiss(t, 0.45, { f0: 1200, f1: 3800, q: 2.2, vol: 0.06, a: 0.15 });
      hiss(t + 0.2, 0.3, { f0: 3800, f1: 1500, q: 2.2, vol: 0.05, a: 0.1 });
      bell(N(bt(12)), t + 0.35, { dur: 0.6, vol: 0.025, wet: 0.5 });
    // ---- боссы-злодеи (09.11.2026); у каждого звука есть середина — низ телефон не играет
    } else if (kind === 'cage') { // Дофламинго: нити натягиваются — щипки сверху вниз и свист струны
      [bt(12), bt(10), bt(7), bt(5)].forEach((n, i) => pluck(N(n), t + i * 0.07, { vol: 0.045, dur: 0.7, wet: 0.5, bright: 4200 }));
      hiss(t, 0.5, { f0: 4200, f1: 1800, q: 3, vol: 0.04, a: 0.1 });
    } else if (kind === 'tsukuyomi') { // Итачи: колокол гендзюцу, тянущийся гул, хлопки вороньих крыльев
      bell(N(bt(0)), t, { dur: 2, vol: 0.05, ratio: 1.41, index: 3, wet: 0.7 });
      blip(t, 440, 300, 0.9, 0.03, { type: 'triangle' });
      for (let i = 0; i < 6; i++) hiss(t + 0.42 + i * 0.07 + R(0, 0.03), 0.07, { f0: R(900, 1600), f1: R(500, 900), q: 1.2, vol: 0.05 });
    } else if (kind === 'mirage') { // Айзен: стеклянное мерцание и шорох, нарастающий к концу
      [bt(14), bt(17), bt(19)].forEach((n, i) => bell(N(n), t + i * 0.09, { dur: 1.2, vol: 0.025, ratio: 3.5, index: 1.2, wet: 0.8 }));
      hiss(t, 0.7, { f0: 2500, f1: 7000, q: 1.5, vol: 0.035, a: 0.6 });
    } else if (kind === 'shrine') { // Сукуна: гул святилища, потом шквал разрезов
      thump(t, 160, 70, 0.3, 0.09); blip(t, 420, 300, 0.4, 0.04);
      for (let i = 0; i < 7; i++) hiss(t + 0.26 + i * 0.045, 0.05, { f0: R(4000, 7000), f1: 1500, q: 1.5, vol: 0.06 });
      POWER.slash(t + 0.25, 1);
    } else if (kind === 'regen') { // Музан: влажный шорох стягивающихся тканей, тёмный звон
      hiss(t, 0.6, { f0: 400, f1: 1400, q: 2.5, vol: 0.05, a: 0.4 });
      bell(N(bt(2)), t + 0.62, { dur: 1.2, vol: 0.035, ratio: 1.41, index: 1.8, wet: 0.6 });
      thump(t + 0.62, 200, 100, 0.15, 0.06);
    } else if (kind === 'rumbling') { // Эрен: шаги колоссов — тяжёлые удары с хрустом и гул
      for (let i = 0; i < 4; i++) { thump(t + i * 0.24, 130, 55, 0.3, 0.11); blip(t + i * 0.24, 340, 220, 0.2, 0.05); hiss(t + i * 0.24, 0.12, { f0: 900, vol: 0.05 }); }
      hiss(t, 1.1, { f0: 300, f1: 900, q: 0.8, vol: 0.05, a: 0.5 });
    } else if (kind === 'gun') { // Аки: щелчки затворов
      hiss(t, 0.03, { type: 'highpass', f0: 4000, vol: 0.09 }); hiss(t + 0.1, 0.03, { type: 'highpass', f0: 3000, vol: 0.08 });
      blip(t + 0.1, 900, 600, 0.05, 0.04, { type: 'square' });
    } else if (kind === 'adapt') { // Гароу: рык — нарастающий гул и серия ударов
      blip(t, 220, 520, 0.5, 0.05, { type: 'sawtooth' });
      POWER.jabs(t + 0.1, 1);
      thump(t + 0.56, 170, 70, 0.2, 0.09);
    } else if (kind === 'death') { // Зереф: тьма сгущается — гул сжимается, глухой минорный звон
      POWER.crush(t, 1);
      bell(N(bt(0)), t + 0.55, { dur: 1.4, vol: 0.04, ratio: 1.2, index: 2.5, wet: 0.7 });
    } else if (kind === 'riptide') { // Тарталья: вода закручивается шорохом, свист клинка, всплеск и звон метки
      hiss(t, 0.45, { f0: 500, f1: 1800, q: 1.6, vol: 0.06, a: 0.35 });
      hiss(t + 0.42, 0.12, { f0: 5200, f1: 2200, q: 2, vol: 0.06, a: 0.01 });
      thump(t + 0.68, 220, 110, 0.12, 0.07); hiss(t + 0.68, 0.3, { f0: 1600, f1: 700, q: 1.1, vol: 0.06, a: 0.01 });
      bell(N(bt(9)), t + 0.7, { dur: 0.9, vol: 0.03, ratio: 2.76, index: 1.4, wet: 0.6 });
    }
  },
  // удар приёма по тянке: стрела-сердце свистит, хлыст щёлкает, у злодеев — свои (дальше — обычное попадание impact)
  qhit: (t, kind = 'aoe') => {
    if (kind === 'cleave') { hiss(t + 0.15, 0.06, { type: 'highpass', f0: 3500, vol: 0.12 }); hiss(t, 0.16, { f0: 6000, f1: 1200, q: 1.5, vol: 0.08, a: 0.005 }); return; }
    if (kind === 'cage') { pluck(N(bt(12)), t, { vol: 0.04, dur: 0.3, bright: 5000 }); hiss(t, 0.1, { f0: 5000, f1: 2000, q: 2, vol: 0.06 }); return; }
    if (kind === 'shrine') { for (let i = 0; i < 3; i++) hiss(t + i * 0.06, 0.05, { f0: 6000, f1: 2000, q: 1.5, vol: 0.07 }); return; }
    if (kind === 'rumbling') { thump(t, 120, 60, 0.2, 0.1); blip(t, 320, 200, 0.15, 0.05); return; }
    if (kind === 'gun') { hiss(t, 0.05, { type: 'highpass', f0: 1800, vol: 0.14 }); thump(t, 300, 140, 0.06, 0.08); return; }
    if (kind === 'death' || kind === 'death:exec') {
      blip(t, 500, 180, 0.35, 0.05, { type: 'triangle' });
      if (kind === 'death:exec') bell(N(bt(0)), t + 0.35, { dur: 1.2, vol: 0.05, ratio: 1.41, index: 3, wet: 0.6 });
      return;
    }
    if (kind === 'riptide') { hiss(t, 0.2, { f0: 1400, f1: 600, q: 1.2, vol: 0.07, a: 0.01 }); blip(t, 700, 380, 0.08, 0.03, { type: 'triangle' }); return; } // волна Отлива: всплеск
    if (kind === 'mirage') { // морок разбит: звон стекла
      for (let i = 0; i < 5; i++) hiss(t + i * 0.03, 0.04, { type: 'highpass', f0: R(4000, 8000), vol: 0.07 });
      [bt(17), bt(21)].forEach((n, i) => bell(N(n), t + i * 0.05, { dur: 0.7, vol: 0.03, ratio: 3.5, wet: 0.5 }));
      return;
    }
    hiss(t, 0.26, { f0: 2500, f1: 5500, q: 2, vol: 0.06, a: 0.2 });
  },
};

const last = {};
export function sfx(name, arg) {
  if (!soundOn || document.hidden || !SFX[name]) return;
  if (!build()) return;
  if (ctx.state !== 'running') { ctx.resume().catch(() => {}); if (ctx.state !== 'running' && ctx.state !== 'suspended') return; }
  // один и тот же звук не чаще раза в 40 мс (очередь кликов, частые удары)
  const now = performance.now();
  if (now - (last[name] ?? -1e9) < 40) return;
  last[name] = now;
  try { SFX[name](ctx.currentTime + 0.01, arg); } catch (e) { console.warn('звук', name, e); }
  napLater();
}

// ---------------------------------------------------------------- голос эмоций
// Эмоции в бою со звуком, как в Clash Royale (10.11.2026): у каждой — короткая реакция голосом без слов (смешок, хохот,
// «вау», «м-хм», чмок, всхлип, «хмф», «э?!», насмешливое хихиканье, «бу-у»), один голос на все. Голос синтезом не сделать,
// поэтому это единственные звуки игры из файлов: sounds/emotes/<id>.mp3 (4–12 КБ, ElevenLabs через Higgsfield, громкость
// выровнена между собой — tools/prompts/emote-voices.md). Файлы грузятся заранее, когда открывается бой
// (`emoteVoicesLoad`), распаковываются при первом звуке; не успел — вместо голоса прежний щелчок, без опоздания.
// Слушается выключателя «Звуки», в свёрнутом приложении молчит, как остальные звуки.
const EMO_VOICE_VOL = 0.53; // 10.11.2026: голос Zoe, «чутка потише» — на 3 дБ тише первой сборки (0,75)
const emoRaw = {}, emoBuf = {};
export function emoteVoicesLoad(ids) {
  if (!soundOn) return;
  for (const id of ids) {
    emoRaw[id] ||= fetch(`/sounds/emotes/${id}.mp3?v=2`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }
}
function emoDecode(id) {
  emoteVoicesLoad([id]);
  return (emoRaw[id] || Promise.resolve(null))
    .then((ab) => (ab && !emoBuf[id] ? ctx.decodeAudioData(ab.slice(0)) : emoBuf[id] || null))
    .then((buf) => { if (buf) emoBuf[id] = buf; return buf; }, () => null);
}
// delay — через сколько секунд вступает голос (живой стикер играет своё действие не сразу — EMO_VOICE_AT в app.js);
// меньше нуля — голос начинается с этого места файла. Возвращает { stop() }: стикер убрали раньше — голос, который ещё
// не вступил, не вступит, а звучащий гаснет за ~0,1 с.
export function emote(id, delay = 0) {
  if (!soundOn || document.hidden) return null;
  if (!build()) return null;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const h = { off: false, src: null, g: null, at: 0,
    stop() {
      h.off = true;
      if (!h.src) return;
      const t = ctx.currentTime;
      try {
        if (h.at > t) h.src.stop(); // ещё не вступил
        else { h.g.gain.setTargetAtTime(0, t, 0.03); h.src.stop(t + 0.15); }
      } catch {}
    } };
  const play = (buf, late = 0) => {
    if (h.off) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = EMO_VOICE_VOL;
    src.connect(g).connect(sfxBus);
    h.at = ctx.currentTime + 0.01 + Math.max(0, delay - late);
    src.start(h.at, Math.min(Math.max(0, -delay), buf.duration));
    h.src = src; h.g = g;
    napLater();
  };
  if (emoBuf[id]) { play(emoBuf[id]); return h; }
  const t0 = performance.now();
  emoDecode(id).then((buf) => {
    const late = (performance.now() - t0) / 1000; // распаковка — миллисекунды; файл ещё не пришёл — щелчок
    if (buf && late < 0.3 + Math.max(0, delay)) play(buf, late);
    else if (!h.off) sfx('tap');
  });
  return h;
}

// ---------------------------------------------------------------- голоса злодеев
// Злодеи Испытаний и Бездны говорят в своих сценах (04.12.2026, хозяин игры: «сделай еще войсы для атак у боссов через
// фиш аудио в модели драма»): на удар — одна из двух реплик (через раз и не каждый удар), на замах навыка, на приём,
// у Айзена ещё и на разбитый морок. Файлы — sounds/bosses/<злодей>-<atk1|atk2|skill|move|shatter>.mp3 (Fish Audio,
// модель Drama 3; девять злодеев аниме говорят по-японски, Тарталья — по-английски: «для ген шина англ а для аниме
// японскую»; громкость выровнена, как у голосов эмоций, — tools/boss-voices.py, реплики — tools/prompts/boss-voices.md).
// Грузятся, когда открывается бой со злодеем (`bossVoicesLoad` из ownWarm), распаковываются при первом звуке; не успел
// за ~0,35 с — сцена идёт без голоса (опоздавшая реплика хуже молчания). Две реплики разом не звучат и на полуслове не
// обрываются: пока злодей говорит, удар молчит, а замах навыка обрывает только реплику удара; приём и разбитый морок
// звучат всегда — прежняя реплика гаснет за ~0,1 с (BV_RANK). Слушается выключателя «Звуки», в свёрнутом приложении молчит.
const BOSS_VOL = 0.55;
const BOSS_KINDS = ['atk1', 'atk2', 'skill', 'move'], BOSS_MORE = { aizen: ['shatter'] };
const BV_RANK = { atk: 0, skill: 1, move: 2, shatter: 2 };
const bvRaw = {}, bvBuf = {}, bvTurn = {};
let bvNow = null;
export function bossVoicesLoad(id) {
  // Новогодний рейд озвучен синтезом. У этих четверых нет файлов реплик.
  if (!soundOn || !id || ['douma', 'kuzan', 'kaeya', 'gray'].includes(id)) return;
  for (const k of [...BOSS_KINDS, ...(BOSS_MORE[id] || [])]) {
    const key = `${id}-${k}`;
    bvRaw[key] ||= fetch(`/sounds/bosses/${key}.mp3?v=3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }
}
function bvDecode(key) {
  return (bvRaw[key] || Promise.resolve(null))
    .then((ab) => (ab && !bvBuf[key] ? ctx.decodeAudioData(ab.slice(0)) : bvBuf[key] || null))
    .then((buf) => { if (buf) bvBuf[key] = buf; return buf; }, () => null);
}
// kind: 'atk' (удар — через раз и одна из двух реплик по очереди), 'skill', 'move', 'shatter'
export function bossVoice(id, kind) {
  if (!soundOn || document.hidden || !id) return;
  if (!build()) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const rank = BV_RANK[kind] ?? 1;
  const busy = () => bvNow && ctx.currentTime < bvNow.end && rank < 2 && rank <= bvNow.rank;
  if (busy()) return;
  let key = `${id}-${kind}`;
  if (kind === 'atk') {
    if (Math.random() < 0.5) return;
    bvTurn[id] = ((bvTurn[id] || 0) % 2) + 1;
    key = `${id}-atk${bvTurn[id]}`;
  }
  const play = (buf) => {
    if (busy()) return; // пока файл распаковывался, заговорила другая сцена
    if (bvNow && ctx.currentTime < bvNow.end) {
      try { const t = ctx.currentTime; bvNow.g.gain.setTargetAtTime(0, t, 0.03); bvNow.src.stop(t + 0.15); } catch {}
    }
    const src = ctx.createBufferSource(), g = ctx.createGain(), at = ctx.currentTime + 0.01;
    src.buffer = buf; g.gain.value = BOSS_VOL;
    src.connect(g).connect(sfxBus);
    src.start(at);
    const me = (bvNow = { src, g, rank, end: at + buf.duration });
    src.onended = () => { if (bvNow === me) bvNow = null; napLater(); };
    napLater();
  };
  if (bvBuf[key]) { play(bvBuf[key]); return; }
  if (!bvRaw[key]) bossVoicesLoad(id);
  const t0 = performance.now();
  bvDecode(key).then((buf) => { if (buf && performance.now() - t0 < 350) play(buf); });
}

// ---------------------------------------------------------------- музыка
// Две тихие петли: спокойная (вне боя) и чуть живее — в бою (`mood('battle' | 'calm')` из app.js).
// Такт заказывается целиком, когда до него ~1 с (таймер раз в 250 мс): его ноты лежат наперёд на весь такт, а аккорд
// звучит ещё ~2 с после — всего до ~10 с. Каждая петля играет в свою шину (songBus) и своё эхо (songBus.send): при
// смене старая гаснет за ~1 с вместе с уже заказанными нотами и их эхом, новая проступает поверх. Выключили музыку —
// петля уходит так же, за 0,8 с; включили — новая начинается сразу.
//
// Спокойная: Gmaj7 → F#m7 → Em7 → Dmaj9 по ~6,7 с, мягкий бас, редкие щипки пентатоники ре мажор
// с эхом и колокольчик раз в несколько тактов.
const BEAT = 60 / 72;
const CHORDS = [
  { bass: 43, notes: [55, 59, 62, 66] }, // Gmaj7
  { bass: 42, notes: [54, 57, 61, 64] }, // F#m7
  { bass: 40, notes: [52, 55, 59, 62] }, // Em7
  { bass: 38, notes: [50, 54, 57, 61, 64] }, // Dmaj9
];
const PENTA = [74, 76, 78, 81, 83, 86, 88]; // D E F# A B (5-я и 6-я октавы)
function calmBar(t, out) {
  const c = CHORDS[barN % CHORDS.length];
  const barLen = BEAT * 8;
  pad(c.notes.map(N), t, barLen + 2.4, { vol: 0.045, att: 2.4, rel: 2.6, cutoff: 820, out });
  // бас — тихий синус на сильные доли
  for (const b of [0, 4]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = N(c.bass); env(g, t + b * BEAT, 0.08, 0.07, BEAT * 3.2);
    o.connect(g).connect(out); o.start(t + b * BEAT); o.stop(t + b * BEAT + BEAT * 3.4);
  }
  // мелодия: редкие щипки, чаще — звуки аккорда
  let prev = 2;
  for (let s = 1; s < 16; s++) {
    if (Math.random() > (s % 2 ? 0.18 : 0.34)) continue;
    prev = Math.max(0, Math.min(PENTA.length - 1, prev + Math.round(R(-2, 2))));
    pluck(N(PENTA[prev]), t + s * BEAT * 0.5 + R(0, 0.03), { vol: R(0.035, 0.055), dur: 1.4, out, wet: 0.75, bright: 2400 });
  }
  if (barN % 3 === 2) bell(N(PENTA[Math.floor(R(3, 7))]), t + BEAT * R(2, 6), { dur: 2.4, vol: 0.03, out, wet: 0.9, ratio: 3.5, index: 1.4 });
  return barLen;
}

// Бой: 96 ударов в минуту, Em9 → Cmaj7 → G6 → D6 по 5 с. Бас пульсом на каждую долю (корень, на 4-ю — квинта),
// тихий шейкер восьмыми и мягкий хлопок на 2 и 4, мотив из звуков аккорда по долям — новый раз в четыре такта,
// между ними повторяется на смене аккордов (так мелодию узнаёшь), колокольчик раз в два такта.
const BEAT_B = 60 / 96;
const CHORDS_B = [
  { bass: 40, notes: [52, 55, 59, 62, 66] }, // Em9
  { bass: 36, notes: [48, 52, 55, 59] }, // Cmaj7
  { bass: 43, notes: [50, 55, 59, 64] }, // G6
  { bass: 38, notes: [50, 54, 57, 59] }, // D6
];
let motif = null;
function battleBar(t, out) {
  const c = CHORDS_B[barN % CHORDS_B.length], B = BEAT_B, barLen = B * 8;
  pad(c.notes.map(N), t, barLen + 1.2, { vol: 0.036, att: 0.9, rel: 1.4, cutoff: 1100, out, wet: 0.3 });
  for (let b = 0; b < 8; b++) {
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = N(c.bass + 12 + (b % 4 === 3 ? 7 : 0));
    lp.type = 'lowpass'; lp.frequency.value = 600;
    env(g, t + b * B, 0.01, b % 2 ? 0.042 : 0.06, B * 0.8);
    o.connect(lp).connect(g).connect(out); o.start(t + b * B); o.stop(t + b * B + B);
  }
  for (let s = 0; s < 16; s++) hiss(t + s * B / 2, 0.035, { type: 'highpass', f0: 7000, vol: s % 2 ? 0.014 : 0.008, out });
  for (const b of [2, 6]) hiss(t + b * B, 0.08, { f0: 1500, f1: 1100, q: 1.1, vol: 0.018, out, wet: 0.2 });
  if (!motif || barN % 4 === 0) motif = Array.from({ length: 8 }, (_, i) => (Math.random() < (i % 2 ? 0.3 : 0.55) ? Math.floor(Math.random() * 4) : -1));
  const tones = c.notes.slice(-4).map((n) => n + 12);
  motif.forEach((k, i) => {
    if (k >= 0) pluck(N(tones[k]), t + i * B + R(0, 0.02), { vol: R(0.04, 0.058), dur: 0.9, out, wet: 0.5, bright: 2800 });
  });
  if (barN % 2 === 1) bell(N(tones[Math.floor(R(1, 4))] + 12), t + B * R(4, 7), { dur: 1.6, vol: 0.028, out, wet: 0.8, index: 1.4 });
  return barLen;
}

const SONGS = { calm: calmBar, battle: battleBar };
let sched = 0, nextBar = 0, barN = 0, curMood = 'calm', songBus = null;
// шина петли: ноты — в неё (→ шина музыки), их эхо — в её .send (→ эхо музыки → шина музыки)
function newBus(level, sendTo) {
  const now = ctx.currentTime, bus = ctx.createGain(), send = ctx.createGain();
  bus.gain.setValueAtTime(level, now);
  send.gain.setValueAtTime(level, now);
  bus.connect(musicBus); send.connect(sendTo);
  bus.send = send;
  return bus;
}
// шина уходит (смена петли, выключили музыку, кончился бой): она и её эхо гаснут за sec и отключаются —
// ноты, заказанные в неё наперёд, больше не слышны: ни сразу, ни когда аудио проснётся после сна или сворачивания
function retire(bus, sec) {
  if (!bus) return;
  const now = ctx.currentTime;
  for (const g of [bus, bus.send]) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + sec);
  }
  setTimeout(() => { try { bus.disconnect(); bus.send.disconnect(); } catch {} }, sec * 1000 + 600);
}
function scheduleBar(t) {
  const len = SONGS[curMood](t, songBus);
  barN++;
  return len;
}
function tick() {
  if (!ctx || !musicOn || document.hidden || !songBus) return;
  while (nextBar < ctx.currentTime + 1.2) nextBar += scheduleBar(Math.max(nextBar, ctx.currentTime + 0.05));
  ambTick();
}
function stopScheduler() { clearInterval(sched); sched = 0; }
function startMusic() {
  if (!ctx || sched || !musicOn || document.hidden) return;
  clearTimeout(sleepTimer);
  // новая петля (первый раз, после выключения) — с первого такта и сразу; прежняя (вернулись в приложение) — дальше
  if (!songBus) { songBus = newBus(1, musicEcho); nextBar = 0; barN = 0; motif = null; }
  nextBar = Math.max(nextBar, ctx.currentTime + 0.1);
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime);
  musicBus.gain.linearRampToValueAtTime(musicLevel(), ctx.currentTime + 3);
  tick();
  sched = setInterval(tick, 250);
  ambStart(); // фон острова, если идёт бой
}
// бой начался / закончился — другая петля; если музыка сейчас не играет, нужная начнётся при включении
export function mood(m) {
  if (!SONGS[m] || m === curMood) return;
  curMood = m;
  barN = 0; motif = null;
  // громкость шины — под новую петлю (в бою тише, BATTLE_MUSIC), если музыка сейчас играет; иначе её выставит startMusic
  if (ctx && musicOn && sched) {
    const t = ctx.currentTime, g = musicBus.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(musicLevel(), t + 1.2);
  }
  if (!ctx || !songBus) return;
  retire(songBus, 1.2);
  songBus = null;
  if (!sched) return; // приложение свёрнуто — новая петля начнётся при возврате
  const now = ctx.currentTime;
  songBus = newBus(0.0001, musicEcho);
  for (const g of [songBus, songBus.send]) g.gain.linearRampToValueAtTime(1, now + 1.4);
  nextBar = now + 0.25;
  tick();
}

// ---------------------------------------------------------------- звук сцены боя
// Тихий фон острова под музыкой боя (10.11.2026, «звук острова в бою»): волны пляжа, ветер пустыни, сверчки у храма,
// гул ночного города, звон льда. Всё из того же белого шума и тех же инструментов — файлов нет, нагрузка — несколько
// звуковых узлов. Играет только вместе с музыкой и в её шине (выключил музыку — нет и фона); редкие звуки (колокольчики,
// сверчки, проезжающая машина) планирует тот же таймер, что и ноты. app.js: ambience(id острова) в бою, ambience(null) — вышли.
// громкость: фон каждого острова на ~10 дБ тише музыки боя (по записи из игры: музыка −29 дБ, фон −39…−40) — gain у острова
const AMB_VOL = 0.5;
let ambWant = null, amb = null; // amb: { id, bus, nodes, next }
// свой шум для фона, 6 с: в общем двухсекундном на слух проступал повтор (порыв «по кругу»)
let ambBufCache = null;
function ambBuf() {
  if (!ambBufCache) {
    ambBufCache = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const ch = ambBufCache.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  return ambBufCache;
}
// непрерывный слой: шум через фильтр; lfo — «дыхание» громкости (волны, порывы), flfo — частота фильтра гуляет (ветер)
function ambNoise(out, { type = 'lowpass', f = 600, q = 0.7, vol = 0.3, lfo = 0, depth = 0, flfo = 0, fdepth = 0, phase = 0 } = {}) {
  const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = ambBuf(); src.loop = true;
  fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  g.gain.value = vol;
  src.connect(fl).connect(g).connect(out);
  const nodes = [src];
  const mod = (rate, amount, param) => {
    const o = ctx.createOscillator(), d = ctx.createGain();
    o.frequency.value = rate; d.gain.value = amount;
    o.connect(d).connect(param); o.start(ctx.currentTime + phase); nodes.push(o);
  };
  if (lfo) mod(lfo, depth, g.gain);
  if (flfo) mod(flfo, fdepth, fl.frequency);
  src.start(0, Math.random() * 5.5);
  return nodes;
}
// низкий ровный гул (город): пара треугольников через тёплый фильтр
function ambHum(out, freqs, { cutoff = 240, vol = 0.05 } = {}) {
  const lp = ctx.createBiquadFilter(), g = ctx.createGain();
  lp.type = 'lowpass'; lp.frequency.value = cutoff; g.gain.value = vol;
  lp.connect(g).connect(out);
  return freqs.map((f, i) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = i ? 7 : -7; o.connect(lp); o.start(); return o; });
}
const chime = (t, out, n = 3, lo = 86, hi = 98, vol = 0.016) => {
  for (let i = 0; i < n; i++) bell(N(pick(UI, lo, hi)), t + i * R(0.12, 0.3), { dur: 1.8, vol, ratio: 3.1, index: 1.4, out, wet: 0.55 });
};
const AMB = {
  // пляж: волны накатывают и отходят, на гребне — шипение пены
  beach: { gain: 1.13, bed: (o) => [...ambNoise(o, { f: 480, vol: 0.34, lfo: 0.11, depth: 0.28 }), ...ambNoise(o, { type: 'highpass', f: 3000, vol: 0.05, lfo: 0.11, depth: 0.045 })] },
  // новички: далёкое море и лёгкий ветер, изредка — колокольчики павильона
  rookie: { gain: 1.6, bed: (o) => [...ambNoise(o, { f: 360, vol: 0.2, lfo: 0.08, depth: 0.15 }), ...ambNoise(o, { type: 'bandpass', f: 900, q: 0.6, vol: 0.05, lfo: 0.05, depth: 0.03 })],
    every: [9, 15], play: (t, o) => chime(t, o, 3) },
  // сакура ночью: тихий ветер, сверчки, раз в полминуты — низкий колокол храма
  sakura: { gain: 2.8, bed: (o) => ambNoise(o, { type: 'bandpass', f: 650, q: 0.6, vol: 0.06, lfo: 0.06, depth: 0.035 }),
    every: [1.4, 3], play: (t, o) => {
      const f = R(4200, 4700);
      for (let i = 0; i < 3 + ((Math.random() * 2) | 0); i++) blip(t + i * 0.075, f, f - 120, 0.03, 0.007, { out: o });
      if (Math.random() < 0.06) bell(N(bt(-7)), t + 0.4, { dur: 4.5, vol: 0.028, ratio: 2.4, index: 1.4, out: o, wet: 0.6 });
    } },
  // неон: низкий гул города, далёкий поток машин, иногда проезжает машина
  neon: { gain: 1.3, bed: (o) => [...ambHum(o, [55, 110], { vol: 0.035 }), ...ambNoise(o, { f: 300, vol: 0.12, lfo: 0.05, depth: 0.05 })],
    every: [8, 15], play: (t, o) => hiss(t, 2.6, { type: 'bandpass', f0: 320, f1: 900, q: 1.1, vol: 0.05, a: 1.3, out: o }) },
  // оазис: порывы горячего ветра, гуляющий по частоте, и шорох песка
  oasis: { gain: 2.2, bed: (o) => ambNoise(o, { type: 'bandpass', f: 750, q: 1.1, vol: 0.13, lfo: 0.09, depth: 0.1, flfo: 0.06, fdepth: 320 }),
    every: [5, 9], play: (t, o) => hiss(t, 1.3, { type: 'highpass', f0: 2600, f1: 4300, vol: 0.025, a: 0.5, out: o }) },
  // лёд: тонкий свистящий ветер и звон льдинок, изредка треск
  ice: { gain: 2.8, bed: (o) => ambNoise(o, { type: 'bandpass', f: 1300, q: 2.2, vol: 0.07, lfo: 0.07, depth: 0.05, flfo: 0.05, fdepth: 400 }),
    every: [6, 11], play: (t, o) => {
      chime(t, o, 2 + ((Math.random() * 2) | 0), 91, 103, 0.012);
      if (Math.random() < 0.25) { hiss(t + 0.9, 0.05, { type: 'highpass', f0: 2600, vol: 0.04, out: o }); thump(t + 0.9, 320, 90, 0.07, 0.025, o); }
    } },
  // небесный: высокий воздушный ветер, иногда — щипок арфы
  sky: { gain: 1.45, bed: (o) => [...ambNoise(o, { type: 'highpass', f: 2200, vol: 0.035, lfo: 0.05, depth: 0.02 }), ...ambNoise(o, { type: 'bandpass', f: 520, q: 0.5, vol: 0.06, lfo: 0.07, depth: 0.04 })],
    every: [8, 13], play: (t, o) => pluck(N(pick(BT, 76, 93)), t, { vol: 0.03, dur: 1.4, out: o, wet: 0.6, bright: 2600 }) },
  // Инферно (25.11.2026): низкий гул лавы и жар, изредка — глухой удар из глубины с шипением
  inferno: { gain: 1.9, bed: (o) => [...ambHum(o, [41, 82], { vol: 0.03 }), ...ambNoise(o, { f: 260, vol: 0.16, lfo: 0.07, depth: 0.1 }), ...ambNoise(o, { type: 'bandpass', f: 1800, q: 1.4, vol: 0.02, lfo: 0.13, depth: 0.015 })],
    every: [7, 13], play: (t, o) => { thump(t, 110, 42, 0.5, 0.05, o); hiss(t + 0.15, 1.1, { type: 'highpass', f0: 2400, f1: 3600, vol: 0.02, a: 0.2, out: o }); } },
  // Острова 10–13 (26.11.2026). Атлантида: глухой гул глубины и ток воды, изредка — россыпь высоких «капель» (пузырьки)
  atlantis: { gain: 2.0, bed: (o) => [...ambHum(o, [46, 92], { vol: 0.024 }), ...ambNoise(o, { f: 220, vol: 0.17, lfo: 0.06, depth: 0.1 }), ...ambNoise(o, { type: 'bandpass', f: 640, q: 0.9, vol: 0.03, lfo: 0.1, depth: 0.02, flfo: 0.05, fdepth: 180 })],
    every: [6, 11], play: (t, o) => chime(t, o, 3 + ((Math.random() * 3) | 0), 84, 98, 0.008) },
  // Драконий пик: ветер на вершине и жар, изредка — далёкий рык (низкий удар с шипением)
  dragon: { gain: 2.0, bed: (o) => [...ambNoise(o, { type: 'bandpass', f: 900, q: 0.9, vol: 0.09, lfo: 0.08, depth: 0.07, flfo: 0.05, fdepth: 360 }), ...ambNoise(o, { f: 240, vol: 0.12, lfo: 0.07, depth: 0.08 })],
    every: [9, 15], play: (t, o) => { thump(t, 86, 38, 0.9, 0.05, o); hiss(t + 0.1, 1.6, { type: 'bandpass', f0: 420, f1: 180, q: 0.8, vol: 0.03, a: 0.5, out: o }); } },
  // Зазеркалье: тихий «стеклянный» воздух, изредка — перезвон
  mirror: { gain: 2.4, bed: (o) => [...ambNoise(o, { type: 'bandpass', f: 1500, q: 1.8, vol: 0.05, lfo: 0.06, depth: 0.04, flfo: 0.04, fdepth: 300 }), ...ambNoise(o, { type: 'highpass', f: 2600, vol: 0.02, lfo: 0.05, depth: 0.015 })],
    every: [5, 9], play: (t, o) => chime(t, o, 3 + ((Math.random() * 2) | 0), 86, 101, 0.012) },
  // Звёздный трон: высокий «космический» воздух и низкий тон, иногда — медленное арпеджио арфы
  throne: { gain: 2.0, bed: (o) => [...ambHum(o, [55, 82.5], { vol: 0.02 }), ...ambNoise(o, { type: 'highpass', f: 2400, vol: 0.03, lfo: 0.04, depth: 0.02 }), ...ambNoise(o, { type: 'bandpass', f: 480, q: 0.5, vol: 0.05, lfo: 0.05, depth: 0.03 })],
    every: [9, 14], play: (t, o) => { const base = pick(BT, 69, 77); [0, 7, 12, 16].forEach((st, i) => pluck(N(base + st), t + i * 0.22, { vol: 0.024, dur: 1.6, out: o, wet: 0.7, bright: 3000 })); } },
  // Олимп: тёплый ветерок и далёкое море, иногда — короткое арпеджио арфы
  olympus: { gain: 2.2, bed: (o) => [...ambNoise(o, { type: 'bandpass', f: 800, q: 0.5, vol: 0.05, lfo: 0.06, depth: 0.03 }), ...ambNoise(o, { f: 340, vol: 0.14, lfo: 0.09, depth: 0.1 })],
    every: [10, 16], play: (t, o) => { const base = pick(BT, 71, 79); [0, 3, 7].forEach((st, i) => pluck(N(base + st + (i === 2 ? 5 : 0)), t + i * 0.16, { vol: 0.026, dur: 1.2, out: o, wet: 0.6, bright: 2800 })); } },
  // Бездна (разбор 04.12.2026, пункт 13; до этого на её аренах играли «Атлантида» и «Пляж»). Ключи — id арен (ABYSS_STAGES в app.js).
  // Остров с провалом (I–II этажи): ночное море и ветер у края, из провала — низкий гул; изредка — далёкий лязг цепей или колокол из глубины
  'abyss-isle': { gain: 2.0, bed: (o) => [...ambHum(o, [36.7, 55], { cutoff: 160, vol: 0.026 }), ...ambNoise(o, { f: 300, vol: 0.15, lfo: 0.07, depth: 0.1 }), ...ambNoise(o, { type: 'bandpass', f: 560, q: 0.8, vol: 0.045, lfo: 0.05, depth: 0.03, flfo: 0.04, fdepth: 220 })],
    every: [8, 14], play: (t, o) => (Math.random() < 0.6 ? abChains(t, o, 3 + ((Math.random() * 3) | 0), 0.007) : abBell(t, o, 0.024)) },
  // Провал изнутри (III–IV): шум водопада морской воды, ровный низкий гул шахты; чаще — лязг цепей, реже — колокол или глухой удар снизу
  'abyss-pit': { gain: 1.9, bed: (o) => [...ambHum(o, [32.7, 49], { cutoff: 140, vol: 0.032 }), ...ambNoise(o, { f: 480, vol: 0.11, lfo: 0.05, depth: 0.025 }), ...ambNoise(o, { type: 'bandpass', f: 1500, q: 0.7, vol: 0.025, flfo: 0.03, fdepth: 260 }), ...ambNoise(o, { f: 110, vol: 0.12, lfo: 0.04, depth: 0.06 })],
    every: [6, 11], play: (t, o) => {
      const r = Math.random();
      if (r < 0.55) abChains(t, o, 4 + ((Math.random() * 4) | 0), 0.008);
      else if (r < 0.8) abBell(t, o, 0.028);
      else { thump(t, 70, 30, 1.1, 0.05, o); hiss(t + 0.05, 1.4, { type: 'lowpass', f0: 600, f1: 200, vol: 0.03, a: 0.3, out: o }); }
    } },
};
// Бездна: лязг цепей — короткие железные удары вразнобой (негармоничные обертоны, щелчок металла), и низкий колокол из глубины
function abChains(t, out, n, vol) {
  let at = t;
  for (let i = 0; i < n; i++) {
    bell(R(900, 1700), at, { dur: R(0.18, 0.35), vol: vol * R(0.6, 1), ratio: R(2.6, 3.4), index: 2.6, out, wet: 0.45, pan: R(-0.4, 0.4) });
    hiss(at, 0.04, { type: 'highpass', f0: 3200, vol: vol * 1.4, out });
    at += R(0.06, 0.2);
  }
}
const abBell = (t, out, vol) => bell(N(pick(BT, 47, 55)), t, { dur: 6, vol, ratio: 2.4, index: 1.6, out, wet: 0.75 });
function ambStart() {
  if (!ctx || !musicOn || !ambWant || document.hidden || !noiseBuf) return;
  if (amb?.id === ambWant) return;
  ambStop();
  const A = AMB[ambWant];
  if (!A) return;
  // своя шина и своё эхо (колокольчики, арфа): эхо — в эхо музыки, полной громкости, как было с общим
  const now = ctx.currentTime, bus = newBus(0.0001, musicEcho);
  bus.gain.linearRampToValueAtTime(AMB_VOL * (A.gain || 1), now + 2.5);
  bus.send.gain.linearRampToValueAtTime(1, now + 2.5);
  amb = { id: ambWant, bus, nodes: A.bed(bus), next: now + R(1.5, 3.5) };
}
function ambStop() {
  if (!amb || !ctx) { amb = null; return; }
  const { bus, nodes } = amb;
  amb = null;
  retire(bus, 1.2);
  setTimeout(() => { for (const n of nodes) { try { n.stop(); } catch {} } }, 1500);
}
// редкие звуки фона — из того же таймера, что ноты музыки (tick)
function ambTick() {
  if (!amb) return;
  const A = AMB[amb.id];
  if (!A?.play || ctx.currentTime < amb.next) return;
  try { A.play(Math.max(amb.next, ctx.currentTime + 0.05), amb.bus); } catch (e) { console.warn('фон', e); }
  amb.next = ctx.currentTime + R(...A.every);
}
export function ambience(id) {
  ambWant = AMB[id] ? id : null;
  if (!ctx) return; // заведётся вместе с музыкой
  if (!ambWant) ambStop(); else ambStart();
}

export function setMusic(on) {
  musicOn = !!on;
  try { localStorage.setItem('uwuMusic', on ? 'on' : 'off'); } catch {}
  if (on) { wake(); return; }
  stopScheduler();
  ambStop();
  if (ctx) {
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime);
    musicBus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
    // петля уходит вместе с заказанными наперёд нотами и их эхом; включат — начнётся новая
    retire(songBus, 0.8);
    songBus = null;
    napLater();
  }
}
export function setSound(on) {
  soundOn = !!on;
  try { localStorage.setItem('uwuSound', on ? 'on' : 'off'); } catch {}
  if (on) wake();
}
