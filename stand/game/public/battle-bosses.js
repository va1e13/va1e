// Злодеи Испытаний и Бездны: свои удары, навыки и приёмы (04.12.2026, хозяин игры: «давай всем боссам также дорисуем
// недостающие атаки» — вслед за Тартальей, она в battle-own.js). Способности с приёмом Mythic у злодея нет, и его удар,
// навык роли и фирменный приём шли общими эффектами: воздушный поцелуй Дерзкой, комета Звезды, щит Иконы, приём кодом
// (battle-fx.js qCage…). Теперь у каждого — сцены в манере приёмов версии 3: картинки Nano Banana Pro
// (visuals/own/<злодей>/; заявки — tools/prompts/mythic-moves-v3.md, раздел «Злодеи»; нарезка —
// E:/uwu-trial/scenes/own3/cut_bosses.sh), мелочь (перья, угли, снег, звёзды) — кодом.
// Виды записи BOSS[злодей][вид] (battle-abilities.js bossPlay): attack — удар; skill — замах навыка роли; hit — удар
// навыка (Звезда, Бунтарка); stun — Смущение от навыка Бунтарки; taunt — щит и провокация Иконы; приём (cage, tsukuyomi,
// mirage, shrine, regen, rumbling, gun, adapt, death); qhit — удар приёма по тянке; shatter — удар по мороку Айзена
// разбивает иллюзию. voice у записи — чей голос звучит в начале сцены (sound.js bossVoice: atk, skill, move, shatter).
// Модуль собирает battle-own.js: createBosses(h) получает его кирпичи и отдаёт { BOSS, LOOK, ART }.
import { kit as K } from '/battle-fx.js';
import { sfx } from '/sound.js';
import { $t } from '/i18n.js';

export function createBosses(h) {
  const { hitLite, live, rowBox, P, shade, world, drawOn, glints, waveOn, strike, flashA, pop, charge, fall, rise, bossRun, hitKit, PIC, spark, petalAt, featherAt, INK, TAU, tools } = h;

  // ================================================================= общее
  const SK = 620; // замах навыка; дальше — удар (Звезда, Бунтарка) или щит (Икона)
  const SK_ALL = { star: SK + 1150, rebel: SK + 1600, icon: SK + 950 }; // сколько держится мир навыка
  const pics = (card, pre, names) => Object.fromEntries(names.map((n) => [`${pre}-${n}`, PIC(card, `${pre}-${n}`)]));
  // мелочь над ареной (fall / rise): лист 320×240 кодом
  const motes = (seed, draw) => { const T = tools(); return T.make(320, 240, (g) => draw(g, T.rng(seed))); };
  const on = (to, o) => (live(to) ? to : o.def?.()); // цель сейчас: за время удара бой мог её перерисовать
  const bx = (t, d) => (live(t) ? K.box(t) : d);
  const after = (o, t) => t + (o.final ? 900 : o.crit ? 520 : 400); // t — миг попадания
  const afterBig = (o, t) => t + (o.final ? 900 : o.crit ? 640 : 560);
  const said = (rec, voice) => Object.assign(rec, { voice });
  // попадание: «Ослепительно!» и удар, решивший бой, — полным попаданием (K.impact) с наклейками; остальное —
  // облегчённым, а наклейку стиля ставим сами
  const hitter = (id, L) => (to, from, { dmg = '', crit = false, adv = 0, final = false, onImpact, power = 1 } = {}) => {
    sfx('ab', `boss@${id}:hit`);
    if (crit || final) { K.impact(to, from, { kind: L.kind, dmg, crit, adv, final, onImpact, power }); return; }
    hitLite(to, from, { kind: L.kind, dmg, onImpact, power });
    if (adv && live(to)) K.label(to, adv > 0 ? $t('удачный стиль') : $t('неудачный стиль'), adv > 0 ? 'adv' : 'dis', K.HITSTOP + 40);
  };
  // карта злодея: замах назад и выпад к цели (at — доля, где выпад)
  const lunge = (c, ux, uy, { back = 7, fwd = 14, dur = 620, at = 0.4 } = {}) => K.move(c, [
    { transform: 'none', easing: 'ease-out' },
    { transform: `translate(${(-ux * back).toFixed(1)}px, ${(-uy * back).toFixed(1)}px) scale(1.03, .97)`, offset: at * 0.7, easing: 'cubic-bezier(.1,.9,.2,1)' },
    { transform: `translate(${(ux * fwd).toFixed(1)}px, ${(uy * fwd).toFixed(1)}px) scale(.98, 1.03)`, offset: at, easing: 'ease-out' },
    { transform: 'none' },
  ], { duration: dur, easing: 'linear' });
  // круг на месте: раскрывается (from), поворачивается на turn градусов и уходит (to); flat — лёжа на земле
  const spin = (name, b, size, ms, { delay = 0, turn = 200, under = true, peak = 1, flat = 1, from = 0.3, to = 1.3 } = {}) => {
    const f = (s, r) => P(b, `scale(${s.toFixed(3)}, ${(s * flat).toFixed(3)}) rotate(${r.toFixed(1)}deg)`);
    K.play((under ? K.sprUnder : K.spr)(name, size), [
      { transform: f(from, 0), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: f(1, turn * 0.3), opacity: peak, offset: 0.3, easing: 'linear' },
      { transform: f(1.03, turn * 0.8), opacity: peak, offset: 0.8, easing: 'ease-in' },
      { transform: f(to, turn), opacity: 0 },
    ], { duration: ms, delay, easing: 'linear' });
  };
  // встаёт из земли: картинка растёт от нижнего края (пламя, шипы, кристаллы, аура); bottom — где земля
  const grow = (name, x, bottom, w, hh, { delay = 0, up = 200, hold = 260, out = 260, under = false, peak = 1, sink = 0.08 } = {}) => {
    const e = (under ? K.sprUnder : K.spr)(name, 0, { w, h: hh }), y = bottom - hh / 2, all = up + hold + out, f = (ms) => ms / all;
    e.style.transformOrigin = '50% 100%';
    K.play(e, [
      { transform: K.pos(x, y, 'scale(.85, .06)'), opacity: 0, easing: 'cubic-bezier(.15,.9,.25,1.25)' },
      { transform: K.pos(x, y, 'scale(1, 1)'), opacity: peak, offset: f(up) },
      { transform: K.pos(x, y, 'scale(1.02, .98)'), opacity: peak, offset: f(up + hold), easing: 'ease-in' },
      { transform: K.pos(x, y + hh * sink, 'scale(1.04, .88)'), opacity: 0 },
    ], { duration: all, delay, easing: 'linear' });
  };
  // ударный кадр злодея: два кадра арены его цветами (L.sk — [фон, карта] тёмного и светлого), силуэты поверх карт
  const frames = (A, L, cards, w, k, delay = 0, put = 'tops') => strike(A, [
    { bg: L.sk[0], ms: 50, cards, cardCol: L.sk[1], [put]: [w] },
    { bg: L.sk[2], ms: 50, cards, cardCol: L.sk[3], [put]: [k] },
  ], delay) || 0;
  // огромный росчерк через цель (картинка нарисована слева направо, в другую сторону — зеркалом) и ударный кадр;
  // r — высота к ширине; land(dd) — что ещё на цели в миг удара
  const slashBig = (S, o, L, hit, name, r, { rot = -12, k = 3.6, land, power = 1.5 } = {}) => {
    const { a, to, d, A } = S, dirx = d.x >= a.x ? 1 : -1;
    const bw = Math.min(A.w * 0.98, d.w * k), bh = bw * r, rr = rot * dirx;
    // через цель, но целиком в арене: у карты с краю росчерк уходил бы за экран
    const half = bw * 0.515 + 4, at = { x: Math.min(Math.max(d.x, A.left + half), A.left + A.w - half), y: d.y };
    drawOn(name, at, bw, bh, { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot: rr, delay: 60, dur: 100, hold: 180, out: 220, ease: 'cubic-bezier(.3,0,.2,1)' });
    const item = (n) => ({ name: n, x: at.x, y: at.y, w: bw * 1.04, h: bh * 1.04, extra: `rotate(${rr}deg)${dirx < 0 ? ' scale(-1, 1)' : ''}` });
    const t = frames(A, L, [d], item(`${name}-w`), item(`${name}-k`), 160);
    K.later(160 + t, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d);
      flashA(A, L.fl, 0.5, 230);
      K.shake(9, 380);
      K.shockAt({ x: dd.x, y: dd.y }, L.kind, { from: 0.3, to: 1.3, size: dd.w * 2.2, dur: 560, flat: 0.44 });
      land?.(dd);
      hit(tt, { x: a.x, y: a.y }, { ...o, power });
    });
  };
  // снаряд от злодея вонзается в цель (картинка остриём вправо) и ударный кадр; возвращает миг попадания
  const spear = (S, o, L, hit, name, r, { k = 0.85, fly = 200, land, power = 1.5 } = {}) => {
    const { a, to, d, A, ux, uy, deg, L: dist } = S;
    const sw = Math.min(A.w * 0.9, Math.max(dist * k, d.w * 2.2)), sh = sw * r;
    const tip = { x: d.x + ux * d.h * 0.06, y: d.y + uy * d.h * 0.06 }, end = { x: tip.x - ux * sw * 0.5, y: tip.y - uy * sw * 0.5 };
    const st = { x: end.x - ux * dist * 0.6, y: end.y - uy * dist * 0.6 }, all = fly + 380, at = 60 + fly;
    const tf = (p, s) => K.pos(p.x, p.y, `rotate(${deg.toFixed(1)}deg) scale(${s})`);
    K.play(K.spr(name, 0, { w: sw, h: sh }), [
      { transform: tf(st, 0.7), opacity: 0, easing: 'cubic-bezier(.6,0,.9,.4)' },
      { transform: tf(end, 1), opacity: 1, offset: fly / all, easing: 'ease-out' },
      { transform: tf(end, 1), opacity: 1, offset: (fly + 200) / all, easing: 'ease-in' },
      { transform: tf(end, 1.04), opacity: 0 },
    ], { duration: all, delay: 60, easing: 'linear' });
    const item = (n) => ({ name: n, x: end.x, y: end.y, w: sw, h: sh, extra: `rotate(${deg.toFixed(1)}deg)` });
    const t = frames(A, L, [d], item(`${name}-w`), item(`${name}-k`), at);
    K.later(at + t, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d);
      flashA(A, L.fl, 0.5, 230);
      K.shake(9, 380);
      K.shockAt({ x: dd.x, y: dd.y }, L.kind, { from: 0.3, to: 1.3, size: dd.w * 2.2, dur: 560, flat: 0.44 });
      land?.(dd);
      hit(tt, { x: a.x, y: a.y }, { ...o, power });
    });
    return at;
  };
  // Смущение от злодея: пузырь паузы, карта съёживается и покачивается, «Смущение» (как bfx.stun, но в его сцене)
  const stunned = (get, onImpact, at = 200) => K.later(at, () => {
    onImpact?.();
    const t = get();
    if (!K.layer || !live(t)) return;
    sfx('stun');
    const d = K.box(t), art = K.hasArt('skill-rebel-pause');
    K.play(art ? K.spr('skill-rebel-pause', 92, { w: 92, h: 61 }) : K.spr('pause', 62, { w: 62, h: 42 }), [
      { transform: K.pos(d.x + d.w * 0.18, d.top - 8, 'scale(.2) rotate(-10deg)'), opacity: 0 },
      { transform: K.pos(d.x + d.w * 0.18, d.top - 16, 'scale(1.12) rotate(4deg)'), opacity: 1, offset: 0.16 },
      { transform: K.pos(d.x + d.w * 0.18, d.top - 14, 'scale(1) rotate(0deg)'), opacity: 1, offset: 0.3 },
      { transform: K.pos(d.x + d.w * 0.18, d.top - 18, 'scale(1)'), opacity: 1, offset: 0.85 },
      { transform: K.pos(d.x + d.w * 0.18, d.top - 22, 'scale(.9)'), opacity: 0 },
    ], { duration: 1300, easing: K.SPRING });
    K.move(t, [{ transform: 'none' }, { transform: 'scale(.92, .96) translateY(4px)', offset: 0.2 }, { transform: 'scale(.96) rotate(-2.5deg)', offset: 0.42 }, { transform: 'scale(.97) rotate(2deg)', offset: 0.62 },
      { transform: 'rotate(-1deg)', offset: 0.82 }, { transform: 'none' }], { duration: 760 });
    K.number(t, $t('Смущение'), 'stun', { delay: 80 });
    K.haptic('light');
  });
  // провокация злодея: его щит рисует сцена; здесь «взгляды» от соперниц, кольцо, «Щит +N» (как bfx.taunt)
  const taunted = (S, o, L, at = 330) => {
    const { c, a } = S;
    (o.foes?.() || []).filter(live).forEach((e, k) => {
      const s = K.box(e), ang = (Math.atan2(a.y - s.y, a.x - s.x) * 180) / Math.PI, n = Math.hypot(a.x - s.x, a.y - s.y), m = { x: (s.x + a.x) / 2, y: (s.y + a.y) / 2 };
      K.play(K.spr('ink-icon', n, { w: n, h: 15 }), [
        { transform: K.pos(m.x, m.y, `rotate(${ang.toFixed(1)}deg) scaleX(.05)`), opacity: 0 },
        { transform: K.pos(m.x, m.y, `rotate(${ang.toFixed(1)}deg) scaleX(1)`), opacity: 0.95, offset: 0.35 },
        { transform: K.pos(m.x, m.y, `rotate(${ang.toFixed(1)}deg) scaleX(1)`), opacity: 0 },
      ], { duration: 700, delay: 260 + k * 60, easing: 'ease-out' });
    });
    K.later(at, () => {
      o.onImpact?.();
      if (!K.layer || !live(c)) return;
      const b = K.box(c), m = Math.max(b.w, b.h);
      K.shockAt(b, L.kind, { from: 0.5, to: 1.35, size: m, dur: 520 });
      K.linesAt(b, L.kind, m * 1.75, { dur: 330 });
      K.move(c, [{ transform: 'none' }, { transform: 'scale(1.07, .95)', offset: 0.3 }, { transform: 'scale(.98, 1.03)', offset: 0.65 }, { transform: 'none' }], { duration: 380 });
      if (o.shield) K.number(c, o.shield, 'shield');
      K.haptic('medium');
    });
  };
  // замах навыка: арена темнеет его цветом, встаёт фон, мелочь, карта заряжается, растр и линии стягиваются; under —
  // что встаёт у его карты (своё у каждого)
  const windup = (id, L, role, { bg, dust, up = false, drift = 34, under }) => said(bossRun(() => SK, (S) => {
    const { c, a, A } = S, all = SK_ALL[role], D = Math.hypot(a.w, a.h);
    sfx('ab', `boss@${id}:skill`);
    shade(L.dark, 0.86, all);
    world(bg, A, all, { dx: 0, dy: 16 });
    (up ? rise : fall)(dust, A, all - 60, { drift });
    charge(c, SK + 200);
    under(S);
    K.htAt(a, L.kind, D * 1.3, { dur: 520, delay: 60, under: true });
    K.linesAt(a, L.kind, D * 1.8, { dur: 340, delay: 140, inward: true });
    glints({ x: a.x, y: a.y, w: a.w * 1.5, h: a.h * 1.1 }, 160, SK, { every: 170, size: 20 });
  }), 'skill');
  // мир приёма: арена темнеет, фон, мелочь; ms — сколько держится
  const stage = (L, S, ms, { bg, dust, up = false, peak = 0.86, drift = 30, col }) => {
    shade(col || L.dark, peak, ms + 300);
    world(bg, S.A, ms + 260, { dx: 0, dy: 10 });
    (up ? rise : fall)(dust, S.A, ms + 200, { drift });
  };
  const noTarget = (o) => { o.onImpact?.(); };

  // ================================================================= Дофламинго — нити и «Птичья клетка»
  // Удар — пять нитей веером из пальцев и крест-разрез на цели; навык Звезды — паутина под ним, перья, «Перегрев»:
  // огненный канат через цель; приём — клетка из нитей опускается на твой ряд (с каждым разом теснее), удары — нить сверху.
  const DF = { kind: 'o2-df', dark: '#1a0412', a: '#ff4fa8', b: '#ffe0f0', veil: 'rgba(26, 4, 18, .86)', soft: '#ffb3d9', sk: ['#1a0412', '#5a1238', '#ff4fa8', '#ffe3f1'], fl: '#ffd6ec' };
  const dfArt = () => {
    const PK = '#ff4fa8';
    const plume = motes(411, (g, rnd) => {
      for (let k = 0; k < 11; k++) featherAt(g, 22 + rnd() * 276, 26 + rnd() * 188, 30 + rnd() * 22, rnd() * TAU, k % 3 ? PK : '#ffc2df', '#ffe6f2');
      for (let k = 0; k < 8; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 6, k % 2 ? '#fff' : PK);
    });
    return { 'o2-df-plume': plume, ...pics('doflamingo', 'o2-df', ['bg', 'threads', 'cut', 'web', 'cage', 'cage-w', 'cage-k', 'burst', 'big', 'big-w', 'big-k']), ...hitKit(DF.kind, PK, ['spark', 'shard', 'dot'], 3411) };
  };
  const dfHit = hitter('doflamingo', DF);
  // нити: из точки (картинка — точка слева, нити веером вправо) до цели; w — длина, fan — ширина веера к длине
  const dfThreads = (p0, p1, { delay = 0, dur = 120, hold = 150, out = 200, fan = 291 / 800 } = {}) => {
    const n = Math.hypot(p1.x - p0.x, p1.y - p0.y), deg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    drawOn('o2-df-threads', { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }, n, n * fan, { dir: 'r', rot: deg, delay, dur, hold, out });
  };
  const dfCut = (dd, k = 1.35) => pop('o2-df-cut', dd, dd.w * k, dd.w * k, { s: [0.4, 1.12, 1, 1.25], rot: [-20, 0, 4, 12], inMs: 60, settle: 50, hold: 90, out: 200 });
  const dfAttack = said(bossRun((o) => after(o, 200), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d, ux, uy } = S, p0 = { x: a.x + ux * a.h * 0.22, y: a.y + uy * a.h * 0.22 };
    sfx('ab', 'boss@doflamingo:attack');
    lunge(c, ux, uy, { back: 6, fwd: 10, dur: 560, at: 0.3 });
    dfThreads(p0, { x: d.x + ux * d.h * 0.1, y: d.y + uy * d.h * 0.1 }, { delay: 50, dur: 130 });
    K.flareAt(p0, 40, 220, 40);
    K.later(200, () => {
      if (!K.layer) return;
      const tt = on(to, o);
      dfCut(bx(tt, d));
      dfHit(tt, p0, o);
    });
  }), 'atk');
  const dfSkill = windup('doflamingo', DF, 'star', { bg: 'o2-df-bg', dust: 'o2-df-plume', drift: 40, under: ({ a }) => spin('o2-df-web', a, Math.hypot(a.w, a.h) * 1.35, SK + 420, { turn: 70 }) });
  // «Перегрев»: огненный канат через цель, кольцо раскалённых искр
  const dfBig = bossRun((o) => afterBig(o, 260), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@doflamingo:big');
    slashBig(S, o, DF, dfHit, 'o2-df-big', 264 / 800, { rot: -10, land: (dd) => pop('o2-df-burst', dd, dd.w * 2.1, dd.w * 2.1, { s: [0.4, 1.05, 1, 1.25], inMs: 80, settle: 60, hold: 90, out: 260, under: true }) });
  });
  // «Птичья клетка»: клетка опускается на твой ряд (lvl — какой раз: теснее), ударный кадр её силуэтом
  const CG = 1150;
  const dfCage = said(bossRun(() => CG, (S, o) => {
    const { c, a, A } = S;
    sfx('ab', 'boss@doflamingo:cage');
    stage(DF, S, CG, { bg: 'o2-df-bg', dust: 'o2-df-plume', drift: 36 });
    charge(c, 520);
    spin('o2-df-web', a, Math.hypot(a.w, a.h) * 1.3, 900, { turn: 60 });
    const r = rowBox(o.targets?.() || []) || (S.d && { x: S.d.x, W: S.d.w, w: S.d.w, h: S.d.h, bottom: S.d.bottom, bs: [S.d] });
    if (!r) { K.later(420, () => o.onImpact?.()); return; }
    const lvl = o.lvl || 1, tight = Math.max(0.9, 1.16 - (lvl - 1) * 0.06);
    const cw = Math.min(A.w * 0.98, Math.max(r.W + r.w * 0.7, r.w * 2.3) * tight), ch = cw * (525 / 800), at = { x: r.x, y: r.bottom + r.h * 0.05 - ch / 2 };
    // нити тянутся от него к прутьям, клетка падает сверху и встаёт с отскоком
    for (const k of [-0.36, 0, 0.36]) dfThreads({ x: a.x, y: a.y + a.h * 0.1 }, { x: at.x + cw * k, y: at.y - ch * 0.42 }, { delay: 120, dur: 160, hold: 380, out: 260, fan: 0.12 });
    const fallMs = 340, all = 1250;
    K.play(K.spr('o2-df-cage', 0, { w: cw, h: ch }), [
      { transform: K.pos(at.x, at.y - A.h * 0.32, 'scale(.9)'), opacity: 0, easing: 'cubic-bezier(.5,0,.9,.5)' },
      { transform: K.pos(at.x, at.y, 'scale(1.02, .95)'), opacity: 1, offset: fallMs / all, easing: 'cubic-bezier(.2,.9,.3,1.3)' },
      { transform: K.pos(at.x, at.y, 'scale(1)'), opacity: 1, offset: (fallMs + 120) / all },
      { transform: K.pos(at.x, at.y, 'scale(1)'), opacity: 1, offset: 0.84, easing: 'ease-in' },
      { transform: K.pos(at.x, at.y + 6, 'scale(1.03)'), opacity: 0 },
    ], { duration: all, delay: 200, easing: 'linear' });
    K.later(200 + fallMs, () => {
      if (!K.layer) return;
      o.onImpact?.();
      const bs = (o.targets?.() || []).filter(live).map(K.box), item = (n) => ({ name: n, x: at.x, y: at.y, w: cw, h: ch });
      const t = frames(A, DF, bs, item('o2-df-cage-w'), item('o2-df-cage-k'));
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, DF.fl, 0.4, 220);
        K.shake(6, 300); K.haptic('heavy');
        K.shockAt({ x: at.x, y: r.bottom }, DF.kind, { from: 0.3, to: 1.2, size: cw, dur: 520, flat: 0.3 });
      });
    });
  }), 'move');
  // удар клетки: нить хлещет сверху, крест-разрез
  const dfQhit = bossRun((o) => 130 + (o.final ? 900 : 420), (S, o) => {
    if (!S.d) return noTarget(o);
    const { a, to, d, A } = S, p0 = { x: a.x + (Math.random() - 0.5) * a.w * 0.8, y: Math.max(A.top + 6, a.top - a.h * 0.2) };
    sfx('ab', 'boss@doflamingo:qhit');
    dfThreads(p0, { x: d.x, y: d.y }, { dur: 100, hold: 80, out: 160, fan: 0.16 });
    K.later(120, () => {
      if (!K.layer) return;
      const tt = on(to, o);
      dfCut(bx(tt, d), 1.2);
      dfHit(tt, p0, o);
    });
  });

  // ================================================================= Итачи — Аматэрасу и «Цукуёми»
  // Удар — шаринган вспыхивает на его карте, на цели встаёт чёрное пламя; навык Бунтарки — за ним рёбра Сусаноо, удар —
  // огненный полумесяц, Смущение — три томоэ и кольцо вороньих перьев; приём — шаринган во всю арену, вороны к цели.
  const IT = { kind: 'o2-it', dark: '#12030a', a: '#ff2a3a', b: '#ffd2d2', veil: 'rgba(18, 3, 8, .86)', soft: '#ff8e96', sk: ['#12030a', '#5c0a14', '#ff2a3a', '#ffe0e0'], fl: '#ffd0d0' };
  const itArt = () => {
    const plume = motes(421, (g, rnd) => {
      for (let k = 0; k < 12; k++) featherAt(g, 22 + rnd() * 276, 26 + rnd() * 188, 28 + rnd() * 22, rnd() * TAU, '#1a0d14', '#5c1a28');
      for (let k = 0; k < 9; k++) spark(g, rnd() * 320, rnd() * 240, 5 + rnd() * 6, k % 3 ? '#ff2a3a' : '#fff');
    });
    return { 'o2-it-plume': plume, ...pics('itachi', 'o2-it', ['bg', 'eye', 'eye-w', 'eye-k', 'flame', 'crow', 'susanoo', 'tomoe', 'feathers', 'big', 'big-w', 'big-k']), ...hitKit(IT.kind, IT.a, ['shard', 'dot', 'diamond'], 3421) };
  };
  const itHit = hitter('itachi', IT);
  const itFlame = (dd, k = 1.35, delay = 0) => grow('o2-it-flame', dd.x, dd.bottom + dd.h * 0.06, dd.w * k, dd.w * k * (720 / 630), { delay, up: 170, hold: 300, out: 280, peak: 0.94 });
  const itAttack = said(bossRun((o) => after(o, 300), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d } = S;
    sfx('ab', 'boss@itachi:attack');
    // взгляд: шаринган вспыхивает на его карте
    pop('o2-it-eye', { x: a.x, y: a.y - a.h * 0.16 }, a.w * 0.5, a.w * 0.5, { s: [0.2, 1.1, 1, 1.4], rot: [-90, 0, 30, 60], inMs: 90, settle: 40, hold: 120, out: 160, peak: 0.95 });
    K.move(c, [{ transform: 'none' }, { transform: 'scale(1.03)', offset: 0.3 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
    // на цели из-под карты встаёт чёрное пламя
    K.later(180, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d);
      itFlame(dd);
      K.later(120, () => { if (K.layer) itHit(on(to, o), { x: dd.x, y: dd.bottom }, o); });
    });
  }), 'atk');
  const itSkill = windup('itachi', IT, 'rebel', {
    bg: 'o2-it-bg', dust: 'o2-it-plume', drift: 30,
    // за его картой встаёт рёберный каркас Сусаноо
    under: ({ a, A }) => { const sh = Math.min(a.h * 1.5, a.bottom - A.top + a.h * 0.15); grow('o2-it-susanoo', a.x, a.bottom + a.h * 0.08, sh * (600 / 800), sh, { up: 260, hold: SK + 300, out: 320, under: true, peak: 0.95 }); },
  });
  const itBig = bossRun((o) => afterBig(o, 260), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@itachi:big');
    slashBig(S, o, IT, itHit, 'o2-it-big', 254 / 800, { rot: 10, land: (dd) => itFlame(dd, 1.2) });
  });
  // Смущение: три томоэ слетаются на карту и крутятся, вокруг — кольцо вороньих перьев
  const itTomoe = (dd, delay = 0) => {
    K.play(K.spr('o2-it-tomoe', dd.w * 1.05), [
      { transform: K.pos(dd.x, dd.y, 'scale(1.9) rotate(-220deg)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: K.pos(dd.x, dd.y, 'scale(1) rotate(0deg)'), opacity: 0.95, offset: 0.3, easing: 'linear' },
      { transform: K.pos(dd.x, dd.y, 'scale(.97) rotate(150deg)'), opacity: 0.9, offset: 0.8, easing: 'ease-in' },
      { transform: K.pos(dd.x, dd.y, 'scale(.6) rotate(250deg)'), opacity: 0 },
    ], { duration: 900, delay, easing: 'linear' });
    spin('o2-it-feathers', dd, dd.w * 2, 950, { delay, turn: 120, under: false, peak: 0.92, from: 1.5, to: 1.15 });
  };
  const itStun = bossRun(() => 650, (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@itachi:stun');
    itTomoe(bx(on(S.to, o), S.d));
    stunned(() => on(S.to, o), o.onImpact, 260);
  });
  // «Цукуёми»: мир краснеет, посреди арены раскрывается шаринган (ударный кадр), вороны слетаются к самой сильной
  const TY = 1750;
  const itTsukuyomi = said(bossRun(() => TY, (S, o) => {
    const { c, to, d, A } = S;
    sfx('ab', 'boss@itachi:tsukuyomi');
    stage(IT, S, TY, { bg: 'o2-it-bg', dust: 'o2-it-plume', col: '#3a0008', peak: 0.82 });
    charge(c, 700);
    const E = { x: A.x, y: A.top + A.h * 0.32 }, es = Math.min(A.w * 0.62, A.h * 0.42);
    pop('o2-it-eye', E, es, es, { s: [0.2, 1.06, 1, 1.25], rot: [-120, 0, 40, 90], inMs: 160, settle: 80, hold: 560, out: 260, life: { s: 0.03, r: 4, half: 130 } });
    frames(A, IT, [], { name: 'o2-it-eye-w', x: E.x, y: E.y, w: es, h: es }, { name: 'o2-it-eye-k', x: E.x, y: E.y, w: es, h: es }, 240, 'items');
    K.later(340, () => { if (K.layer) { flashA(A, '#ff8a92', 0.35, 260); K.haptic('medium'); } });
    if (!d) { K.later(700, () => o.onImpact?.()); return; }
    const n = K.lite ? 2 : 4, start = 520, dur = 560, step = 90;
    for (let k = 0; k < n; k++) {
      const from = { x: E.x + (Math.random() - 0.5) * es * 0.4, y: E.y + (Math.random() - 0.3) * es * 0.3 };
      const end = { x: d.x + (Math.random() - 0.5) * d.w * 0.6, y: d.y + (Math.random() - 0.5) * d.h * 0.4 };
      const pts = K.arc(from, end, (60 + Math.random() * 50) * (k % 2 ? 1 : -1), 9), cw = d.w * (0.7 + Math.random() * 0.2);
      K.play(K.spr('o2-it-crow', 0, { w: cw, h: cw * (330 / 540) }), pts.map((p, i) => {
        // ворона нарисована летящей вправо: влево — зеркалом; клюв по ходу полёта, крылья машут
        const q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)], ang = (Math.atan2(q.y - r.y, q.x - r.x) * 180) / Math.PI;
        const left = q.x < r.x, tilt = Math.max(-65, Math.min(65, left ? ang - 180 + (ang < 0 ? 360 : 0) : ang)), flap = i % 2 ? 0.55 : 1;
        return { transform: K.pos(p.x, p.y, `rotate(${(left ? (tilt > 180 ? tilt - 360 : tilt) : tilt).toFixed(1)}deg) scale(${left ? -1 : 1}, ${flap})`), opacity: i === 0 ? 0 : i >= pts.length - 2 ? 0.5 : 1 };
      }), { duration: dur, delay: start + k * step, easing: 'linear' });
    }
    const land = start + Math.round(dur + (n - 1) * step * 0.6);
    K.later(land - 160, () => { if (K.layer) itTomoe(bx(on(to, o), d)); });
    stunned(() => on(to, o), o.onImpact, land);
  }), 'move');

  // ================================================================= Айзен — «Кёка Суйгэцу»
  // Удар — шаг сквозь пространство и тонкий росчерк; навык Иконы — кольцо лилового пламени, сгусток реацу, щит —
  // хрустальный щит; приём — знак Кёка Суйгэцу (цветок над водой), рябь, карта колеблется; удар по мороку — трещина
  // в стекле и осколки: это было отражение.
  const AI = { kind: 'o2-ai', dark: '#0b0618', a: '#a77bff', b: '#f1e8ff', veil: 'rgba(11, 6, 24, .86)', soft: '#cdb6ff', sk: ['#0b0618', '#3a2470', '#a77bff', '#f3ecff'], fl: '#ece2ff' };
  const aiArt = () => {
    const motesAi = motes(431, (g, rnd) => {
      g.lineJoin = 'round';
      for (let k = 0; k < 14; k++) {
        const s = 6 + rnd() * 8;
        g.save(); g.translate(rnd() * 320, rnd() * 240); g.rotate(rnd() * TAU);
        g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.55, s * 0.6); g.lineTo(-s * 0.5, s * 0.4); g.closePath();
        g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke(); g.fillStyle = k % 3 ? '#cdb6ff' : '#f6f0ff'; g.fill();
        g.restore();
      }
      for (let k = 0; k < 9; k++) spark(g, rnd() * 320, rnd() * 240, 5 + rnd() * 6, k % 2 ? '#fff' : '#a77bff');
    });
    return { 'o2-ai-motes': motesAi, ...pics('aizen', 'o2-ai', ['bg', 'slash', 'orb', 'shield', 'aura', 'flower', 'flower-w', 'flower-k', 'crack']), ...hitKit(AI.kind, AI.a, ['shard', 'diamond', 'dot'], 3431) };
  };
  const aiHit = hitter('aizen', AI);
  const aiAttack = said(bossRun((o) => after(o, 170), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d } = S, dirx = d.x >= a.x ? 1 : -1, sw = d.w * 2.1, sh = sw * (131 / 800);
    sfx('ab', 'boss@aizen:attack');
    // шаг сквозь пространство: карта на миг тает, по цели — росчерк и его отзвук
    K.move(c, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.97)', opacity: 0.35, offset: 0.15 }, { transform: 'scale(1.02)', opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'ease-out' });
    drawOn('o2-ai-slash', d, sw, sh, { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot: -24 * dirx, delay: 90, dur: 70, hold: 80, out: 170, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
    if (!K.lite) drawOn('o2-ai-slash', { x: d.x, y: d.y + d.h * 0.12 }, sw * 0.8, sh * 0.8, { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot: -16 * dirx, delay: 140, dur: 70, hold: 40, out: 160, pass: true, peak: 0.55 });
    K.later(170, () => { if (K.layer) aiHit(on(to, o), { x: a.x, y: a.y }, o); });
  }), 'atk');
  const aiSkill = windup('aizen', AI, 'icon', {
    bg: 'o2-ai-bg', dust: 'o2-ai-motes', up: true, drift: 24,
    under: ({ a }) => {
      spin('o2-ai-aura', a, Math.hypot(a.w, a.h) * 1.3, SK + 500, { turn: 90 });
      pop('o2-ai-orb', { x: a.x, y: a.y - a.h * 0.2 }, a.w * 0.55, a.w * 0.55, { s: [0.2, 1.1, 1, 1.5], inMs: 140, settle: 80, hold: 260, out: 220, peak: 0.9, life: { s: 0.06, half: 110 } });
    },
  });
  const aiTaunt = bossRun(() => 900, (S, o) => {
    const { a } = S, sw = a.w * 1.45, sh = sw * (720 / 540);
    sfx('ab', 'boss@aizen:taunt');
    pop('o2-ai-shield', a, sw, sh, { s: [1.6, 0.96, 1, 1.06], rot: [-25, 2, 0, 0], inMs: 200, settle: 120, hold: 480, out: 300, peak: 0.82 });
    glints({ x: a.x, y: a.y, w: sw, h: sh }, 140, 700, { every: 150, size: 18 });
    taunted(S, o, AI);
  });
  // «Кёка Суйгэцу»: цветок над водой раскрывается на нём (ударный кадр), по воде рябь, карта колеблется — дальше бьют
  // по отражению
  const MG = 1150;
  const aiMirage = said(bossRun(() => MG, (S, o) => {
    const { c, a, A } = S, fs = Math.min(A.w * 0.5, a.w * 1.5);
    sfx('ab', 'boss@aizen:mirage');
    stage(AI, S, MG, { bg: 'o2-ai-bg', dust: 'o2-ai-motes', up: true, drift: 20 });
    pop('o2-ai-flower', a, fs, fs, { s: [0.3, 1.08, 1, 1.3], rot: [-30, 0, 0, 8], inMs: 160, settle: 90, hold: 380, out: 260, peak: 0.95, life: { s: 0.03, half: 140 } });
    const item = (n) => ({ name: n, x: a.x, y: a.y, w: fs, h: fs });
    frames(A, AI, [a], item('o2-ai-flower-w'), item('o2-ai-flower-k'), 260);
    for (let k = 0; k < 3; k++) K.shockAt({ x: a.x, y: a.bottom }, AI.kind, { from: 0.3, to: 1.5, size: a.w * 2, dur: 640, delay: 380 + k * 160, flat: 0.32 });
    K.later(420, () => { if (K.layer && live(c)) K.move(c, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-5px)', opacity: 0.45, offset: 0.2 }, { transform: 'translateX(4px)', opacity: 0.8, offset: 0.45 }, { transform: 'translateX(-2px)', opacity: 0.5, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: 'ease-in-out' }); });
    K.later(640, () => { o.onImpact?.(); if (K.layer && live(c)) K.number(c, $t('морок'), 'info'); });
  }), 'move');
  // удар по мороку: по его карте бежит трещина, стекло осыпается — это было отражение (S.c — Айзен, S.d — кто бил)
  const aiShatter = said(bossRun(() => 560, (S, o) => {
    const { c, a } = S, m = Math.max(a.w, a.h);
    sfx('ab', 'boss@aizen:shatter');
    pop('o2-ai-crack', a, m * 1.05, m * 1.05, { s: [0.6, 1.04, 1, 1.12], inMs: 50, settle: 40, hold: 220, out: 240 });
    K.burst(a, 'shard-mirage', K.few(12), { dist: [a.w * 0.3, a.w * 0.95], size: [10, 20], dur: 820 });
    K.flareAt(a, m * 0.8, 260);
    K.shockAt(a, AI.kind, { from: 0.4, to: 1.5, size: m, dur: 520 });
    K.move(c, [{ opacity: 1 }, { opacity: 0.2, offset: 0.2 }, { opacity: 0.25, offset: 0.5 }, { opacity: 1 }], { duration: 620, easing: 'ease-out' });
    o.onImpact?.();
    K.number(c, $t('морок'), 'info');
    K.haptic('light');
  }), 'shatter');

  // ================================================================= Сукуна — «Расщепление» и «Гробница зла»
  // Удар — три разреза крест-накрест; навык Звезды — кольцо шипов, огненное кольцо «Печи», удар — огненная стрела и
  // ударный кадр кометой; приём — гробница встаёт посреди арены (ударный кадр её силуэтом), удары — разрезы и звезда.
  const SKN = { kind: 'o2-sk', dark: '#140306', a: '#ff2846', b: '#ffd9c8', veil: 'rgba(20, 3, 6, .86)', soft: '#ff9a86', sk: ['#140306', '#5c0c14', '#ff2846', '#ffe6dc'], fl: '#ffd9cc' };
  const skArt = () => {
    const embers = motes(441, (g, rnd) => {
      for (let k = 0; k < 26; k++) { const s = 2 + rnd() * 4; g.fillStyle = k % 3 ? '#ff2846' : k % 2 ? '#ffb27a' : '#2a0508'; g.beginPath(); g.ellipse(rnd() * 320, rnd() * 240, s * 0.7, s * 1.3, rnd() * TAU, 0, TAU); g.fill(); }
      for (let k = 0; k < 8; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 6, k % 2 ? '#fff' : '#ff6a3a');
    });
    return { 'o2-sk-embers': embers, ...pics('sukuna', 'o2-sk', ['bg', 'cut', 'arrow', 'ring', 'blast', 'xcut', 'shrine', 'shrine-w', 'shrine-k', 'big', 'big-w', 'big-k']), ...hitKit(SKN.kind, SKN.a, ['shard', 'spark', 'dot'], 3441) };
  };
  const skHit = hitter('sukuna', SKN);
  const skCuts = (dd, n, { t0 = 0, gap = 60, k = 1.8 } = {}) => {
    const cw = dd.w * k, ch = cw * (123 / 800), rots = [-30, 24, 72];
    for (let i = 0; i < n; i++) drawOn('o2-sk-cut', { x: dd.x + (i - 1) * dd.w * 0.06, y: dd.y + (i - 1) * dd.h * 0.05 }, cw, ch, { rot: rots[i % 3] + (Math.random() - 0.5) * 14, delay: t0 + i * gap, dur: 55, hold: 60, out: 150, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
  };
  const skX = (dd, k = 1.3, delay = 0) => pop('o2-sk-xcut', dd, dd.w * k, dd.w * k, { s: [0.3, 1.1, 1, 1.3], rot: [-25, 0, 6, 14], inMs: 50, settle: 40, hold: 70, out: 180, delay });
  const skAttack = said(bossRun((o) => after(o, 210), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d } = S;
    sfx('ab', 'boss@sukuna:attack');
    K.move(c, [{ transform: 'none' }, { transform: 'scale(1.04, .96)', offset: 0.25 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    skCuts(d, 3, { t0: 40, gap: 60 });
    K.later(210, () => { if (K.layer) skHit(on(to, o), { x: a.x, y: a.y }, o); });
  }), 'atk');
  const skSkill = windup('sukuna', SKN, 'star', {
    bg: 'o2-sk-bg', dust: 'o2-sk-embers', up: true, drift: 26,
    under: ({ a }) => {
      spin('o2-sk-ring', a, Math.hypot(a.w, a.h) * 1.3, SK + 420, { turn: -140 });
      pop('o2-sk-blast', a, a.w * 1.7, a.w * 1.7, { delay: 200, s: [0.3, 1.05, 1, 1.25], inMs: 110, settle: 80, hold: 180, out: 260, under: true });
    },
  });
  // «Печь, откройся»: огненная стрела с его руки к цели, ударный кадр кометой через цель
  const skBig = bossRun((o) => afterBig(o, 300), (S, o) => {
    if (!S.d) return noTarget(o);
    const { a, to, d, A, ux, uy, deg, L: dist } = S;
    sfx('ab', 'boss@sukuna:big');
    const aw = Math.min(a.w * 1.7, dist * 0.7), ah = aw * (307 / 800), p0 = { x: a.x + ux * a.h * 0.25, y: a.y + uy * a.h * 0.25 }, p1 = { x: d.x - ux * aw * 0.35, y: d.y - uy * aw * 0.35 };
    const tf = (p, s) => K.pos(p.x, p.y, `rotate(${deg.toFixed(1)}deg) scale(${s})`);
    K.play(K.spr('o2-sk-arrow', 0, { w: aw, h: ah }), [
      { transform: tf(p0, 0.4), opacity: 0, easing: 'ease-out' },
      { transform: tf(p0, 1), opacity: 1, offset: 0.4, easing: 'cubic-bezier(.55,0,.9,.55)' },
      { transform: tf(p1, 1.08), opacity: 1, offset: 0.92 },
      { transform: tf(p1, 1.15), opacity: 0 },
    ], { duration: 300, easing: 'linear' });
    K.flareAt(p0, 50, 220, 60);
    const bw = Math.min(A.w * 0.98, d.w * 3.2), bh = bw * (238 / 800), item = (n) => ({ name: n, x: d.x - ux * bw * 0.2, y: d.y - uy * bw * 0.2, w: bw, h: bh, extra: `rotate(${deg.toFixed(1)}deg)` });
    const t = frames(A, SKN, [d], item('o2-sk-big-w'), item('o2-sk-big-k'), 290);
    K.later(290 + t, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d);
      flashA(A, SKN.fl, 0.5, 230);
      K.shake(9, 380);
      pop('o2-sk-blast', dd, dd.w * 2.1, dd.w * 2.1, { s: [0.4, 1.05, 1, 1.25], inMs: 80, settle: 60, hold: 90, out: 260, under: true });
      skX(dd, 1.4);
      K.shockAt({ x: dd.x, y: dd.y }, SKN.kind, { from: 0.3, to: 1.3, size: dd.w * 2.2, dur: 560, flat: 0.44 });
      skHit(tt, p0, { ...o, power: 1.5 });
    });
  });
  // «Гробница зла»: гробница встаёт посреди арены за картами, ударный кадр её силуэтом, разрезы по твоему ряду
  const SH = 1150;
  const skShrine = said(bossRun(() => SH, (S, o) => {
    const { c, A } = S;
    sfx('ab', 'boss@sukuna:shrine');
    stage(SKN, S, SH, { bg: 'o2-sk-bg', dust: 'o2-sk-embers', up: true, col: '#0a0103', peak: 0.9, drift: 24 });
    charge(c, 600);
    const sw = Math.min(A.w * 0.92, A.h * 0.6 * (800 / 686)), sh = sw * (686 / 800), at = { x: A.x, y: A.y };
    K.play(K.sprUnder('o2-sk-shrine', 0, { w: sw, h: sh }), [
      { transform: K.pos(at.x, at.y + sh * 0.12, 'scale(.86)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: K.pos(at.x, at.y, 'scale(1)'), opacity: 1, offset: 0.25 },
      { transform: K.pos(at.x, at.y - 4, 'scale(1.02)'), opacity: 1, offset: 0.82, easing: 'ease-in' },
      { transform: K.pos(at.x, at.y - 8, 'scale(1.04)'), opacity: 0 },
    ], { duration: SH + 200, easing: 'linear' });
    const bs = (o.targets?.() || []).filter(live).map(K.box), item = (n) => ({ name: n, x: at.x, y: at.y, w: sw, h: sh });
    const t = frames(A, SKN, bs, item('o2-sk-shrine-w'), item('o2-sk-shrine-k'), 260, 'items');
    K.later(260 + t, () => { if (K.layer) { flashA(A, SKN.fl, 0.45, 240); K.shake(8, 420); K.haptic('heavy'); } });
    bs.forEach((b, i) => skCuts(b, 1, { t0: 420 + i * 60, k: 1.6 }));
    K.later(380, () => o.onImpact?.());
  }), 'move');
  const skQhit = bossRun((o) => 100 + (o.final ? 900 : 420), (S, o) => {
    if (!S.d) return noTarget(o);
    const { a, to, d } = S;
    sfx('ab', 'boss@sukuna:qhit');
    skCuts(d, 2, { gap: 50, k: 1.7 });
    K.later(100, () => {
      if (!K.layer) return;
      const tt = on(to, o);
      skX(bx(tt, d), 1.1);
      skHit(tt, { x: a.x, y: a.y }, o);
    });
  });

  // ================================================================= Музан — плоть и «Регенерация»
  // Удар — хлыст из руки до цели и шипы плоти из-под неё; навык Иконы — бива и Бесконечная крепость, щит — кокон из
  // сплетённой плоти; приём — спираль плоти, кольцо паучьих лилий и голубая лилия вспыхивает на нём.
  const MZ = { kind: 'o2-mz', dark: '#12030a', a: '#e0284f', b: '#ffd9e0', veil: 'rgba(18, 3, 10, .86)', soft: '#ff8fa6', sk: ['#12030a', '#55101f', '#e0284f', '#ffe3e9'], fl: '#ffd6de' };
  const mzArt = () => {
    const T = tools();
    T.SH.o2petal = 'M0 -12C8 -6 9 5 0 12C-9 5 -8 -6 0 -12Z';
    const fallp = motes(451, (g, rnd) => { for (let k = 0; k < 28; k++) petalAt(g, 10 + rnd() * 300, 10 + rnd() * 220, 10 + rnd() * 12, rnd() * TAU, k % 4 ? '#e0284f' : '#ff8fa6', k % 4 ? '#ff6f8e' : '#ffd6de', 2.4); });
    return { 'o2-mz-fallp': fallp, ...pics('muzan', 'o2-mz', ['bg', 'petals', 'coil', 'cocoon', 'lily', 'lily-w', 'lily-k', 'biwa', 'spikes', 'big']), ...hitKit(MZ.kind, MZ.a, ['o2petal', 'spark', 'dot'], 3451) };
  };
  const mzHit = hitter('muzan', MZ);
  const mzAttack = said(bossRun((o) => after(o, 250), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d, ux, uy, deg, L: dist } = S;
    sfx('ab', 'boss@muzan:attack');
    lunge(c, ux, uy, { back: 8, fwd: 12, dur: 640, at: 0.38 });
    // хлыст из его руки до цели: разматывается и бьёт волной
    const p0 = { x: a.x + ux * a.h * 0.15, y: a.y + uy * a.h * 0.15 }, ww = Math.max(dist - a.h * 0.15, d.w), wh = Math.min(ww * (173 / 800), d.w * 0.4);
    waveOn('o2-mz-big', { x: p0.x + ux * ww * 0.5, y: p0.y + uy * ww * 0.5 }, ww, wh, { rot: deg, delay: 60, dur: 160, hold: 110, out: 200, n: 14, amp: 0.12, waves: 1.1, period: 420 });
    K.later(230, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d);
      grow('o2-mz-spikes', dd.x, dd.bottom + dd.h * 0.06, dd.w * 1.45, dd.w * 1.45, { up: 120, hold: 200, out: 240 });
      K.later(20, () => { if (K.layer) mzHit(on(to, o), { x: dd.x, y: dd.bottom + 30 }, o); });
    });
  }), 'atk');
  const mzSkill = windup('muzan', MZ, 'icon', {
    bg: 'o2-mz-bg', dust: 'o2-mz-fallp', drift: 34,
    under: ({ a, A }) => {
      spin('o2-mz-coil', a, Math.hypot(a.w, a.h) * 1.25, SK + 420, { turn: 160 });
      // бива: звон струны — и Бесконечная крепость
      const bw = a.w * 0.5, side = a.x > A.x ? 1 : -1;
      pop('o2-mz-biwa', { x: a.x - side * a.w * 0.78, y: a.y }, bw, bw * 2, { s: [0.5, 1.06, 1, 1.1], rot: [-30 * side, -8 * side, -12 * side, -16 * side], inMs: 120, settle: 80, hold: 340, out: 240, life: { r: 3, half: 120 } });
    },
  });
  const mzTaunt = bossRun(() => 900, (S, o) => {
    const { a } = S, cw = a.w * 1.35, ch = cw * (800 / 593);
    sfx('ab', 'boss@muzan:taunt');
    pop('o2-mz-cocoon', a, cw, ch, { s: [1.5, 0.94, 1, 1.08], rot: [20, -2, 0, 0], inMs: 200, settle: 120, hold: 460, out: 300, peak: 0.85 });
    taunted(S, o, MZ);
  });
  // «Регенерация»: спираль плоти, кольцо лилий, голубая лилия вспыхивает на нём (ударный кадр), «+N»
  const RG = 1250;
  const mzRegen = said(bossRun(() => RG, (S, o) => {
    const { c, a, A } = S, ls = a.w * 1.2;
    sfx('ab', 'boss@muzan:regen');
    stage(MZ, S, RG, { bg: 'o2-mz-bg', dust: 'o2-mz-fallp', drift: 30 });
    spin('o2-mz-coil', a, Math.hypot(a.w, a.h) * 1.3, RG, { turn: 220 });
    pop('o2-mz-petals', a, a.w * 2.1, a.w * 2.1, { s: [0.4, 1.05, 1, 1.25], rot: [0, 20, 30, 50], inMs: 160, settle: 80, hold: 420, out: 280, under: true });
    pop('o2-mz-lily', a, ls, ls, { s: [0.2, 1.1, 1, 1.4], rot: [-60, 0, 10, 30], inMs: 140, settle: 60, hold: 260, out: 240, delay: 260 });
    const item = (n) => ({ name: n, x: a.x, y: a.y, w: ls * 1.05, h: ls * 1.05 });
    frames(A, MZ, [a], item('o2-mz-lily-w'), item('o2-mz-lily-k'), 300);
    K.later(440, () => {
      o.onImpact?.();
      if (!K.layer || !live(c)) return;
      const b = K.box(c);
      K.shockAt(b, MZ.kind, { from: 0.4, to: 1.4, size: Math.max(b.w, b.h), dur: 600 });
      K.htAt(b, MZ.kind, Math.hypot(b.w, b.h) * 1.2, { dur: 600, under: true });
      K.move(c, [{ transform: 'none' }, { transform: 'scale(1.08, .95)', offset: 0.25 }, { transform: 'scale(.97, 1.05)', offset: 0.55 }, { transform: 'none' }], { duration: 560 });
      if (o.amt) K.number(c, o.amt, 'heal', { big: !!o.low });
      K.haptic('medium');
    });
  }), 'move');

  // ================================================================= Эрен — кристаллы и «Гул земли»
  // Удар — кулак в землю, под целью вырастают кристаллы; навык Звезды — молния в его карту и взрыв пара, удар —
  // кристальное копьё пронзает цель; приём — земля дрожит, стена пыли катится по твоему ряду, земля трескается; удары —
  // трещина с лавой под тянкой (и в запасе).
  const ER = { kind: 'o2-er', dark: '#0a0b10', a: '#7fe0ff', b: '#ffd23a', veil: 'rgba(10, 11, 16, .86)', soft: '#c8f2ff', sk: ['#0a0b10', '#1d3a4a', '#7fe0ff', '#eafaff'], fl: '#fff6c8' };
  const erArt = () => {
    const ash = motes(461, (g, rnd) => {
      for (let k = 0; k < 26; k++) { const s = 2 + rnd() * 4; g.fillStyle = k % 4 ? (k % 2 ? '#4a4f5a' : '#8a909c') : '#ffb43a'; g.beginPath(); g.ellipse(rnd() * 320, rnd() * 240, s * 1.2, s * 0.7, rnd() * TAU, 0, TAU); g.fill(); }
      for (let k = 0; k < 6; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 5, k % 2 ? '#fff' : '#ffd23a');
    });
    return { 'o2-er-ash': ash, ...pics('eren', 'o2-er', ['bg', 'spikes', 'bolt', 'steam', 'dust', 'crack', 'crack-w', 'crack-k', 'rocks', 'big', 'big-w', 'big-k']), ...hitKit(ER.kind, ER.a, ['shard', 'diamond', 'dot'], 3461) };
  };
  const erHit = hitter('eren', ER);
  const erRocks = (dd, k = 1.6, delay = 0) => pop('o2-er-rocks', dd, dd.w * k, dd.w * k, { s: [0.3, 1, 1.15, 1.45], rot: [0, 10, 14, 20], inMs: 120, settle: 120, hold: 60, out: 260, delay });
  const erDust = (dd, k = 2, delay = 0) => pop('o2-er-dust', { x: dd.x, y: dd.bottom - dd.h * 0.04 }, dd.w * k, dd.w * k * (275 / 800), { s: [0.5, 1, 1.06, 1.3], inMs: 90, settle: 100, hold: 120, out: 300, under: true, delay });
  const erCrack = (dd, k = 1.5, delay = 0) => pop('o2-er-crack', { x: dd.x, y: dd.bottom - dd.h * 0.06 }, dd.w * k, dd.w * k * (540 / 720), { s: [0.4, 1.04, 1, 1.08], inMs: 70, settle: 60, hold: 200, out: 260, under: true, delay });
  const erAttack = said(bossRun((o) => after(o, 220), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d } = S;
    sfx('ab', 'boss@eren:attack');
    // кулак в землю: карта бьёт вниз, по земле кольцо, под целью вырастают кристаллы
    K.move(c, [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.03)', offset: 0.3, easing: 'cubic-bezier(.5,0,.9,.5)' }, { transform: 'translateY(5px) scale(.97, 1.03)', offset: 0.45 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
    K.shockAt({ x: a.x, y: a.bottom }, ER.kind, { from: 0.3, to: 1.1, size: a.w * 1.6, dur: 420, delay: 230, flat: 0.3 });
    K.later(160, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d), sw = dd.w * 1.55;
      grow('o2-er-spikes', dd.x, dd.bottom + dd.h * 0.1, sw, sw * (630 / 690), { up: 110, hold: 250, out: 260 });
      erDust(dd); erRocks(dd);
      K.later(60, () => { if (K.layer) erHit(on(to, o), { x: dd.x, y: dd.bottom + 30 }, o); });
    });
  }), 'atk');
  const erSkill = windup('eren', ER, 'star', {
    bg: 'o2-er-bg', dust: 'o2-er-ash', up: true, drift: 30,
    // молния бьёт в его карту, взрыв пара
    under: ({ a, A }) => {
      const top = A.top + 4, bot = a.y + a.h * 0.15, bh = Math.max(a.h, bot - top), bw = bh * (216 / 800);
      drawOn('o2-er-bolt', { x: a.x + a.w * 0.08, y: bot - bh / 2 }, bw, bh, { dir: 'd', delay: 60, dur: 70, hold: 110, out: 160 });
      K.later(130, () => { if (K.layer) { flashA(A, ER.fl, 0.55, 200); K.shake(8, 320); K.haptic('heavy'); } });
      pop('o2-er-steam', { x: a.x, y: a.y + a.h * 0.1 }, a.w * 2.3, a.w * 2.3 * (600 / 720), { delay: 150, s: [0.3, 1.05, 1.1, 1.35], inMs: 110, settle: 160, hold: 140, out: 320, peak: 0.95 });
    },
  });
  const erBig = bossRun((o) => afterBig(o, 260), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@eren:big');
    spear(S, o, ER, erHit, 'o2-er-big', 286 / 800, { land: (dd) => { erCrack(dd, 1.6); erRocks(dd, 1.8); erDust(dd, 2.2); } });
  });
  // «Гул земли»: земля дрожит, стена пыли катится по низу арены, ударный кадр — трещина под твоим рядом
  const RB = 1250;
  const erRumbling = said(bossRun(() => RB, (S, o) => {
    const { c, A } = S;
    sfx('ab', 'boss@eren:rumbling');
    stage(ER, S, RB, { bg: 'o2-er-bg', dust: 'o2-er-ash', up: true, drift: 26 });
    charge(c, 700, 8);
    K.shake(6, 1100);
    const tg = (o.targets?.() || []).filter(live).map(K.box), bench = (o.bench?.() || []).filter(live).map(K.box), row = tg.length ? tg : bench;
    const y = row.length ? Math.max(...row.map((b) => b.bottom)) : A.bottom - A.h * 0.1, dw = A.w * 0.9, dh = dw * (275 / 800);
    for (let k = 0; k < (K.lite ? 1 : 2); k++) {
      const yy = y - dh * (0.2 + k * 0.35), fl = k ? ' scale(-1, 1)' : '';
      K.play(K.spr('o2-er-dust', 0, { w: dw, h: dh }), [
        { transform: K.pos(A.left - dw * 0.35, yy, `scale(.9)${fl}`), opacity: 0 },
        { transform: K.pos(A.left + A.w * 0.3, yy - 4, `scale(1)${fl}`), opacity: 0.95, offset: 0.35 },
        { transform: K.pos(A.left + A.w + dw * 0.35, yy - 10, `scale(1.1)${fl}`), opacity: 0 },
      ], { duration: 1000, delay: 200 + k * 140, easing: 'cubic-bezier(.3,0,.6,1)' });
    }
    const L0 = row.length ? Math.min(...row.map((b) => b.left)) : 0, R0 = row.length ? Math.max(...row.map((b) => b.right)) : 0; // карты — не по порядку слева направо
    const cw = Math.min(A.w * 0.9, (row.length ? R0 - L0 : A.w * 0.6) + 40), ch = cw * (540 / 720), at = { x: row.length ? (L0 + R0) / 2 : A.x, y: y - ch * 0.3 };
    const item = (n) => ({ name: n, x: at.x, y: at.y, w: cw, h: ch });
    const t = frames(A, ER, [...tg, ...bench], item('o2-er-crack-w'), item('o2-er-crack-k'), 420, 'items');
    K.later(420 + t, () => { if (K.layer) { flashA(A, ER.fl, 0.35, 220); K.haptic('heavy'); } });
    K.later(420, () => o.onImpact?.());
  }), 'move');
  const erQhit = bossRun((o) => 90 + (o.final ? 900 : 420), (S, o) => {
    if (!S.d) return noTarget(o);
    const { to, d } = S;
    sfx('ab', 'boss@eren:qhit');
    erCrack(d); erRocks(d, 1.4);
    K.puffAt({ x: d.x - d.w * 0.3, y: d.bottom }, -1, d.w * 0.6);
    K.puffAt({ x: d.x + d.w * 0.3, y: d.bottom }, 1, d.w * 0.6);
    K.later(90, () => { if (K.layer) erHit(on(to, o), { x: d.x, y: d.bottom + 40 }, { ...o, power: 1.2 }); });
  });

  // ================================================================= Аки — клинок, Демон проклятия и «Пистолет»
  // Удар — рывок и разрез катаной; навык Бунтарки — кольцо дыма проклятия, удар — гвоздь проклятия вонзается в цель,
  // Смущение — дым сжимается кольцом на ней; приём — кольцо стволов над ним, гильзы; удары — вспышка дула и пуля.
  const AK = { kind: 'o2-ak', dark: '#070a12', a: '#9b7bff', b: '#ffe2a8', veil: 'rgba(7, 10, 18, .86)', soft: '#cbb8ff', sk: ['#070a12', '#2a2050', '#9b7bff', '#efeaff'], fl: '#ece6ff' };
  const akArt = () => {
    const snow = motes(471, (g, rnd) => {
      for (let k = 0; k < 34; k++) { const r = 1.6 + rnd() * 3.4; g.globalAlpha = 0.55 + rnd() * 0.45; g.fillStyle = k % 5 ? '#fff' : '#dfe6ff'; g.beginPath(); g.arc(rnd() * 320, rnd() * 240, r, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      for (let k = 0; k < 5; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 5, '#fff');
    });
    return { 'o2-ak-snow': snow, ...pics('aki', 'o2-ak', ['bg', 'slash', 'flash', 'curse', 'ring', 'ring-w', 'ring-k', 'bullet', 'casings', 'big', 'big-w', 'big-k']), ...hitKit(AK.kind, AK.a, ['shard', 'dot', 'diamond'], 3471) };
  };
  const akHit = hitter('aki', AK);
  const akCurse = (dd, delay = 0) => K.play(K.spr('o2-ak-curse', dd.w * 1.7), [
    { transform: K.pos(dd.x, dd.y, 'scale(1.6) rotate(0deg)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
    { transform: K.pos(dd.x, dd.y, 'scale(.9) rotate(60deg)'), opacity: 0.95, offset: 0.35 },
    { transform: K.pos(dd.x, dd.y, 'scale(.86) rotate(110deg)'), opacity: 0.9, offset: 0.8 },
    { transform: K.pos(dd.x, dd.y, 'scale(.7) rotate(140deg)'), opacity: 0 },
  ], { duration: 900, delay, easing: 'linear' });
  const akAttack = said(bossRun((o) => after(o, 200), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d, ux, uy } = S, dirx = d.x >= a.x ? 1 : -1, sw = d.w * 2.1;
    sfx('ab', 'boss@aki:attack');
    lunge(c, ux, uy, { back: 8, fwd: 26, dur: 680, at: 0.32 });
    drawOn('o2-ak-slash', d, sw, sw * (139 / 800), { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot: -28 * dirx, delay: 130, dur: 70, hold: 90, out: 170, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
    K.later(200, () => { if (K.layer) akHit(on(to, o), { x: a.x, y: a.y }, o); });
  }), 'atk');
  const akSkill = windup('aki', AK, 'rebel', { bg: 'o2-ak-bg', dust: 'o2-ak-snow', drift: 30, under: ({ a }) => spin('o2-ak-curse', a, Math.hypot(a.w, a.h) * 1.2, SK + 420, { turn: -100 }) });
  const akBig = bossRun((o) => afterBig(o, 260), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@aki:big');
    spear(S, o, AK, akHit, 'o2-ak-big', 218 / 800, { k: 0.75, land: (dd) => akCurse(dd) });
  });
  const akStun = bossRun(() => 650, (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@aki:stun');
    akCurse(bx(on(S.to, o), S.d));
    stunned(() => on(S.to, o), o.onImpact, 260);
  });
  // «Пистолет»: кольцо стволов над ним (ударный кадр), гильзы; выстрелы — следом (qhit)
  const GN = 760;
  const akGun = said(bossRun(() => GN, (S, o) => {
    const { c, a, A } = S, rs = Math.min(A.w * 0.6, a.w * 1.9);
    sfx('ab', 'boss@aki:gun');
    stage(AK, S, GN + (o.shots || 5) * 380, { bg: 'o2-ak-bg', dust: 'o2-ak-snow', peak: 0.8 });
    charge(c, 520);
    spin('o2-ak-ring', a, rs, GN + 500, { turn: 40 });
    const item = (n) => ({ name: n, x: a.x, y: a.y, w: rs, h: rs });
    frames(A, AK, [a], item('o2-ak-ring-w'), item('o2-ak-ring-k'), 200, 'items');
    pop('o2-ak-casings', a, a.w * 2, a.w * 2, { delay: 300, s: [0.4, 1.05, 1.15, 1.4], rot: [0, 20, 30, 45], inMs: 120, settle: 200, hold: 160, out: 300 });
    K.later(320, () => { o.onImpact?.(); if (K.layer) { K.shake(5, 240); K.haptic('medium'); } });
  }), 'move');
  const akQhit = bossRun((o) => 110 + (o.final ? 900 : 260), (S, o) => {
    if (!S.d) return noTarget(o);
    const { a, to, d } = S, from = { x: a.x + (Math.random() - 0.5) * a.w * 0.8, y: a.y + (Math.random() - 0.2) * a.h * 0.4 };
    const aim = { x: d.x + (Math.random() - 0.5) * d.w * 0.4, y: d.y + (Math.random() - 0.5) * d.h * 0.3 }, ang = Math.atan2(aim.y - from.y, aim.x - from.x), deg = (ang * 180) / Math.PI;
    sfx('ab', 'boss@aki:qhit');
    pop('o2-ak-flash', from, 64, 64, { s: [0.3, 1.1, 1, 1.3], rot: [deg, deg, deg, deg], inMs: 30, settle: 30, hold: 30, out: 100 });
    const bw = Math.min(120, Math.hypot(aim.x - from.x, aim.y - from.y) * 0.4), bh = bw * (165 / 800);
    K.play(K.spr('o2-ak-bullet', 0, { w: bw, h: bh }), [
      { transform: K.pos(from.x, from.y, `rotate(${deg.toFixed(1)}deg) scale(.6)`), opacity: 0.6 },
      { transform: K.pos(aim.x - Math.cos(ang) * bw * 0.4, aim.y - Math.sin(ang) * bw * 0.4, `rotate(${deg.toFixed(1)}deg) scale(1)`), opacity: 1 },
    ], { duration: 110, easing: 'linear' });
    K.later(110, () => { if (K.layer) akHit(on(to, o), from, { ...o, power: 0.8 }); });
  });

  // ================================================================= Гароу — «Текущая вода» и «Адаптация»
  // Удар — вихрь воды закручивается на цели, голубой взрыв; навык Бунтарки — лиловое пламя встаёт за ним, удар —
  // энергетический клинок через цель, Смущение — галактика с камнями вокруг неё; приём — пламя, атом над ним, кольцо
  // стиля, к которому он привык.
  const GA = { kind: 'o2-ga', dark: '#06041a', a: '#6ff3ff', b: '#c58bff', veil: 'rgba(6, 4, 26, .86)', soft: '#b8f9ff', sk: ['#06041a', '#2b1a5a', '#6ff3ff', '#eafdff'], fl: '#e0fbff' };
  const gaArt = () => {
    const stars = motes(481, (g, rnd) => {
      for (let k = 0; k < 22; k++) { g.globalAlpha = 0.5 + rnd() * 0.5; g.fillStyle = k % 3 ? '#fff' : k % 2 ? '#6ff3ff' : '#c58bff'; g.beginPath(); g.arc(rnd() * 320, rnd() * 240, 1 + rnd() * 2.4, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      for (let k = 0; k < 10; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 8, k % 3 ? '#6ff3ff' : k % 2 ? '#fff' : '#c58bff');
    });
    return { 'o2-ga-stars': stars, ...pics('garou', 'o2-ga', ['bg', 'swirl', 'impact', 'halo', 'atom', 'aura', 'aura-w', 'aura-k', 'big', 'big-w', 'big-k']), ...hitKit(GA.kind, GA.a, ['spark', 'shard', 'dot'], 3481) };
  };
  const gaHit = hitter('garou', GA);
  const gaBurst = (dd, k = 1.5) => pop('o2-ga-impact', dd, dd.w * k, dd.w * k, { s: [0.3, 1.1, 1, 1.35], rot: [0, 12, 15, 25], inMs: 60, settle: 50, hold: 70, out: 200 });
  const gaAura = (a, A, { hold = 400, under = true } = {}) => {
    const ah = Math.min(a.h * 1.6, a.bottom - A.top + a.h * 0.2);
    grow('o2-ga-aura', a.x, a.bottom + a.h * 0.06, ah * (686 / 800), ah, { up: 220, hold, out: 320, under, peak: 0.92 });
  };
  const gaAttack = said(bossRun((o) => after(o, 260), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d, ux, uy } = S, sw = d.w * 1.8, sh = sw * (668 / 800), p0 = { x: d.x - ux * d.h * 0.6, y: d.y - uy * d.h * 0.6 };
    sfx('ab', 'boss@garou:attack');
    lunge(c, ux, uy, { back: 10, fwd: 22, dur: 640, at: 0.38 });
    // поток воды: ладони ведут вихрь, он закручивается на цели
    K.play(K.spr('o2-ga-swirl', 0, { w: sw, h: sh }), [
      { transform: K.pos(p0.x, p0.y, 'rotate(-160deg) scale(.4)'), opacity: 0, easing: 'cubic-bezier(.3,.6,.4,1)' },
      { transform: K.pos(d.x, d.y, 'rotate(-40deg) scale(1)'), opacity: 0.95, offset: 0.4, easing: 'linear' },
      { transform: K.pos(d.x, d.y, 'rotate(40deg) scale(1.06)'), opacity: 0.9, offset: 0.75, easing: 'ease-in' },
      { transform: K.pos(d.x, d.y, 'rotate(90deg) scale(1.3)'), opacity: 0 },
    ], { duration: 640, delay: 40, easing: 'linear' });
    K.later(260, () => {
      if (!K.layer) return;
      const tt = on(to, o);
      gaBurst(bx(tt, d));
      gaHit(tt, { x: a.x, y: a.y }, o);
    });
  }), 'atk');
  const gaSkill = windup('garou', GA, 'rebel', { bg: 'o2-ga-bg', dust: 'o2-ga-stars', up: true, drift: 20, under: ({ a, A }) => gaAura(a, A, { hold: SK + 200 }) });
  const gaBig = bossRun((o) => afterBig(o, 260), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@garou:big');
    slashBig(S, o, GA, gaHit, 'o2-ga-big', 254 / 800, { rot: -14, land: (dd) => gaBurst(dd, 1.8) });
  });
  const gaStun = bossRun(() => 650, (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@garou:stun');
    const dd = bx(on(S.to, o), S.d);
    spin('o2-ga-halo', dd, dd.w * 2, 950, { turn: 160, under: false, peak: 0.95, from: 1.6, to: 1.1 });
    stunned(() => on(S.to, o), o.onImpact, 260);
  });
  // «Адаптация»: лиловое пламя за ним (ударный кадр его силуэтом), атом над картой, кольцо привычного стиля и подпись
  const AD = 1150;
  const gaAdapt = said(bossRun(() => AD, (S, o) => {
    const { c, a, A } = S;
    sfx('ab', 'boss@garou:adapt');
    stage(GA, S, AD, { bg: 'o2-ga-bg', dust: 'o2-ga-stars', up: true, drift: 20 });
    charge(c, 600);
    gaAura(a, A, { hold: 600 });
    const ah = Math.min(a.h * 1.6, a.bottom - A.top + a.h * 0.2), aw = ah * (686 / 800), item = (n) => ({ name: n, x: a.x, y: a.bottom + a.h * 0.06 - ah / 2, w: aw, h: ah });
    frames(A, GA, [a], item('o2-ga-aura-w'), item('o2-ga-aura-k'), 240, 'items');
    spin('o2-ga-atom', { x: a.x, y: a.y }, a.w * 1.15, 1000, { delay: 200, turn: 300, under: false, peak: 0.9 });
    K.later(520, () => {
      o.onImpact?.();
      if (!K.layer || !live(c)) return;
      const b = K.box(c);
      K.shockAt(b, ['elegant', 'bold', 'cute'].includes(o.style) ? o.style : GA.kind, { from: 0.4, to: 1.4, size: Math.max(b.w, b.h) * 1.1, dur: 520 });
      if (o.label) K.number(c, o.label, 'info');
      K.haptic('medium');
    });
  }), 'move');

  // ================================================================= Зереф — чёрная магия и «Анкселам»
  // Удар — тёмный полумесяц с лепестками через цель; навык Иконы — золотой круг под ним и раскрытая книга, щит — вихрь
  // тьмы; приём — чёрная сфера растёт перед ним (добивание — ударный кадр), удар — сфера летит в тянку.
  const ZR = { kind: 'o2-zr', dark: '#07020f', a: '#b06bff', b: '#ffd98a', veil: 'rgba(7, 2, 15, .88)', soft: '#d9b3ff', sk: ['#07020f', '#2e1450', '#b06bff', '#f4eaff'], fl: '#e9d6ff' };
  const zrArt = () => {
    const T = tools();
    T.SH.o2petal = 'M0 -12C8 -6 9 5 0 12C-9 5 -8 -6 0 -12Z';
    const fallp = motes(491, (g, rnd) => { for (let k = 0; k < 28; k++) petalAt(g, 10 + rnd() * 300, 10 + rnd() * 220, 10 + rnd() * 12, rnd() * TAU, k % 3 ? '#2a1046' : '#6a2fb0', k % 3 ? '#7a3fd0' : '#d9b3ff', 2.4); });
    return { 'o2-zr-fallp': fallp, ...pics('zeref', 'o2-zr', ['bg', 'orb', 'orb-w', 'orb-k', 'circle', 'burst', 'book', 'petals', 'mist', 'big']), ...hitKit(ZR.kind, ZR.a, ['o2petal', 'dot', 'diamond'], 3491) };
  };
  const zrHit = hitter('zeref', ZR);
  const zrPetals = (dd, k = 1.8, delay = 0) => pop('o2-zr-petals', dd, dd.w * k, dd.w * k, { s: [0.4, 1.05, 1.15, 1.4], rot: [0, 25, 35, 60], inMs: 100, settle: 120, hold: 100, out: 280, delay });
  const zrAttack = said(bossRun((o) => after(o, 170), (S, o) => {
    if (!S.d) return noTarget(o);
    const { c, a, to, d } = S, dirx = d.x >= a.x ? 1 : -1, bw = d.w * 2.3;
    sfx('ab', 'boss@zeref:attack');
    K.move(c, [{ transform: 'none' }, { transform: 'scale(1.04)', offset: 0.3 }, { transform: 'none' }], { duration: 460, easing: 'ease-out' });
    drawOn('o2-zr-big', d, bw, bw * (255 / 800), { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot: -18 * dirx, delay: 60, dur: 110, hold: 80, out: 180, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
    K.later(170, () => {
      if (!K.layer) return;
      const tt = on(to, o);
      zrPetals(bx(tt, d));
      zrHit(tt, { x: a.x, y: a.y }, o);
    });
  }), 'atk');
  const zrSkill = windup('zeref', ZR, 'icon', {
    bg: 'o2-zr-bg', dust: 'o2-zr-fallp', drift: 30,
    under: ({ a, A }) => {
      spin('o2-zr-circle', { x: a.x, y: a.bottom - a.h * 0.08 }, a.w * 2.2, SK + 520, { turn: 120, flat: 0.42 });
      const bw = a.w * 0.85, side = a.x > A.x ? 1 : -1;
      pop('o2-zr-book', { x: a.x - side * a.w * 0.62, y: a.y - a.h * 0.18 }, bw, bw * 0.75, { s: [0.4, 1.06, 1, 1.12], rot: [-20 * side, 4 * side, 0, -6 * side], inMs: 140, settle: 90, hold: 320, out: 240, life: { s: 0.03, r: 3, half: 130 } });
    },
  });
  const zrTaunt = bossRun(() => 900, (S, o) => {
    const { a } = S, m = Math.max(a.w, a.h);
    sfx('ab', 'boss@zeref:taunt');
    spin('o2-zr-mist', a, m * 1.3, 1100, { turn: 200, under: false, peak: 0.78, from: 1.6, to: 0.9 });
    K.flareAt(a, m * 0.6, 300, 280);
    taunted(S, o, ZR);
  });
  // «Чёрная магия»: сфера тьмы растёт перед ним; добивание — ударный кадр её силуэтом; удар — следом (qhit)
  const DT = 900;
  const zrDeath = said(bossRun(() => DT, (S, o) => {
    const { c, a, A } = S, orb = { x: a.x, y: a.y + a.h * 0.3 }, os = a.w * 0.8;
    sfx('ab', 'boss@zeref:death');
    stage(ZR, S, DT + 500, { bg: 'o2-zr-bg', dust: 'o2-zr-fallp', drift: 26 });
    charge(c, 500);
    spin('o2-zr-mist', a, Math.max(a.w, a.h) * 1.4, DT + 200, { turn: 220 });
    pop('o2-zr-orb', orb, os, os, { s: [0.15, 1.05, 1, 0.6], inMs: 260, settle: 120, hold: 300, out: 160, life: { s: 0.05, half: 110 } });
    if (o.exec) {
      const item = (n) => ({ name: n, x: orb.x, y: orb.y, w: os * 1.4, h: os * 1.4 });
      frames(A, ZR, [a], item('o2-zr-orb-w'), item('o2-zr-orb-k'), 380);
    }
    zrPetals(a, 2, 120);
    K.later(560, () => { o.onImpact?.(); if (K.layer && o.exec) { K.shake(5, 260); K.haptic('heavy'); } });
  }), 'move');
  const zrQhit = bossRun((o) => 380 + (o.exec ? 100 : 0) + (o.final ? 900 : 520), (S, o) => {
    if (!S.d) return noTarget(o);
    const { a, to, d, A } = S, from = { x: a.x, y: a.y + a.h * 0.3 }, dur = 380, os = a.w * 0.5;
    sfx('ab', 'boss@zeref:qhit');
    K.play(K.spr('o2-zr-orb', os), K.arc(from, d, 40, 7).map((p, i) => ({ transform: K.pos(p.x, p.y, `scale(${(0.7 + i * 0.06).toFixed(2)}) rotate(${i * 30}deg)`), opacity: 1 })), { duration: dur, easing: K.IN });
    K.later(dur, () => {
      if (!K.layer) return;
      const tt = on(to, o), dd = bx(tt, d);
      pop('o2-zr-burst', dd, dd.w * (o.exec ? 2.3 : 1.9), dd.w * (o.exec ? 2.3 : 1.9), { s: [0.3, 1.05, 1, 1.3], inMs: 80, settle: 60, hold: 120, out: 260, under: true });
      spin('o2-zr-mist', dd, dd.w * 1.5, 700, { turn: 160, under: false, peak: 0.6, from: 0.6, to: 1.4 });
      // добивание — сначала ударный кадр (его звук — свой, у strike), удар — следом: два звука 'ab' в один миг слились бы в один
      let t = 0;
      if (o.exec) {
        const item = (n) => ({ name: n, x: dd.x, y: dd.y, w: dd.w * 1.3, h: dd.w * 1.3 });
        t = frames(A, ZR, [dd], item('o2-zr-orb-w'), item('o2-zr-orb-k'));
        K.shake(7, 360);
      }
      K.later(t, () => { if (K.layer) zrHit(tt, from, { ...o, power: o.exec ? 1.4 : 1.1 }); });
    });
  });

  // ================================================================= «12 огней»
  // Рисунки — только описания для ART. Координаты в эскизах логические, мелкие детали рисуем с запасом.
  const iceArt = (w, h, draw, scale = 2) => tools().make(Math.round(w * scale), Math.round(h * scale), (g) => {
    g.scale(scale, scale);
    const path = (d, fill, edge, width = 1) => {
      const p = new Path2D(d);
      if (fill) { g.fillStyle = fill; g.fill(p); }
      if (edge) { g.lineWidth = width; g.strokeStyle = edge; g.stroke(p); }
    };
    const tint = (gradient, colors) => {
      colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
      return gradient;
    };
    const grad = (x, y, u, v, ...colors) => tint(g.createLinearGradient(x, y, u, v), colors);
    const put = (x, y, deg, sx, sy, fn) => {
      g.save(); g.translate(x, y); g.rotate(deg * TAU / 360); g.scale(sx, sy); fn(); g.restore();
    };
    const ring = (x, y, r, col, line = 1, fill) => {
      g.beginPath(); g.arc(x, y, r, 0, TAU);
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (col) { g.strokeStyle = col; g.lineWidth = line; g.stroke(); }
    };
    const glow = (x, y, w, h, col) => put(x, y, 0, w, h, () => {
      const light = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, col); light.addColorStop(1, col.slice(0, 7) + '00');
      g.fillStyle = light; g.fillRect(-1, -1, 2, 2);
    });
    const star = (x, y, r, col = '#fff') => put(x, y, 0, r, r, () => {
      path('M0 -1 Q.05 -.08 .75 0 Q.05 .08 0 1 Q-.05 .08 -.75 0 Q-.05 -.08 0 -1', col);
    });
    draw({ g, path, grad, put, ring, glow, star, rnd: tools().rng(w * 31 + h) });
  });
  // Ключи [мс, x, y, угол, размер, прозрачность, растяжение по Y, кривая].
  // Каждый слой один раз проходит через play и уходит в штатную пакетную уборку.
  const iceBeat = (name, w, h, keys, delay = 0, under = false) => {
    const duration = keys[keys.length - 1][0];
    K.play((under ? K.sprUnder : K.spr)(name, 0, { w, h }), keys.map(([ms, x, y, r, s, opacity, sy = s, easing = 'linear']) => ({
      offset: ms / duration, opacity, easing, transform: K.pos(x, y, 'rotate(' + r + 'deg) scale(' + s + ',' + sy + ')'),
    })), { duration, delay, easing: 'linear' });
  };
  const iceStage = (L, { A, c }, ms, lift) => {
    shade(L.dark, K.lite ? 0.55 : 0.85, ms, 180, 300);
    world(L.kind + '-bg', A, ms, { inMs: 200, outMs: 320, dy: -16 });
    charge(c, lift);
  };
  const iceHit = (id, L) => {
    const hit = hitter(id, L);
    return (S, o, at, power, land) => K.later(at, () => {
      if (!K.layer) return;
      const t = on(S.to, o);
      if (!live(t)) return noTarget(o);
      land?.(bx(t, S.d));
      hit(t, S.a, { ...o, power });
    });
  };
  // Время добивания включает общую остановку финала.
  const iceQ = (at) => (o) => at + (o.final ? 900 : 350);

  // Доума. Складки золотых вееров, капли крови в сердцевине ледяных цветов.
  const DM = { kind: 'o2-dm', a: '#f95c86', b: '#ffe9a6', soft: '#ffcfb4', dark: '#230d21', veil: 'rgba(51,7,28,.87)' };
  const dmArt = () => ({
    'o2-dm-bg': iceArt(480, 640, ({ path, grad, put, glow, ring, star, rnd }) => {
      path('M0 0H480V640H0Z', grad(0, 0, 0, 640, '#120c21', '#681430', '#2c172e', '#185062', '#070f23'));
      glow(240, 260, 190, 238, '#e3375766');
      for (let x = 0; x <= 480; x += 48) {
        path('M' + x + ' 0v412', null, '#230f22', 5);
        path('M' + (x + 3) + ' 0v412', null, '#eba65666');
      }
      for (const dir of [-1, 1]) put(240, 0, 0, dir, 1, () => {
        path('M0 330Q120 316 240 244V255Q140 315 0 334', '#170e21', '#ffbd6b99');
        for (let i = 0; i < 3; i++) put(68 + 48 * i, 300 - i * i * 7, 0, 1, 1, () => {
          path('M0 -80V40', null, '#dfab69');
          glow(0, 0, 40, 56, '#ff9033ae');
          path('M-6 -14H6Q14 0 6 14H-6Q-14 0 -6 -14', grad(-9, 0, 9, 0, '#df3426', '#ffec91', '#df3426'), '#ffbc5f');
          path('M-6 -14H6M-6 14H6', null, '#3b111b', 3);
        });
      });
      for (let i = 0; i < 70; i++) {
        const x = rnd() * 480, y = 320 + rnd() * 300;
        ring(x, y, rnd() * 2, null, 0, '#ffedbb94');
        if (i < 20) star(x, y, 6, '#b3faff');
      }
    }, 1),
    'o2-dm-fan': iceArt(240, 168, ({ path, grad, put, ring, glow, star }) => {
      glow(120, 72, 120, 70, '#ff962458');
      put(120, 128, 0, 1, 1, () => {
        for (let i = -8; i < 8; i++) put(0, 0, i * 8, 1, 1, () => {
          const fold = i % 2 ? ['#9c4822', '#fcbb4c', '#ffe891'] : ['#fff3af', '#ffc854', '#c58430'];
          path('M0 -117L16.3 -116L6 -42L0 -43Z', grad(0, -108, 15, -106, ...fold), '#6e3318', 0.6);
          path('M0 -117L16.3 -116M0 -112L15.6 -111M0 -49L7 -48.5', null, '#fff8ba', 1.6);
          path('M0 -109L15.3 -108M0 -52L7 -51.5', null, '#863219', 1.2);
          path('M0 -117L2 2H-2Z', '#512228', '#321324', 0.7);
          path('M1 -97L1.4 -3', null, '#ffe6a1', 0.8);
          if (i % 2) path('M0 -60Q-10 -75 0 -94Q11 -77 0 -60M0 -60Q-16 -66 -16 -79Q-4 -76 0 -60M0 -60Q16 -66 16 -79Q4 -76 0 -60', '#9b342653', '#84261d', 1.1);
        });
        for (const dir of [-1, 1]) put(0, 0, dir * 64, 1, 1, () => {
          path('M-2 -119H2L4 7H-4Z', '#411a28', '#fff4a1', 1.7);
          path('M0 -118V0', null, '#f3923f');
        });
        path('M0 0Q-16 18 7 20L10 34L0 28L3 20Q-19 13 0 0', '#e22853', '#7c1029');
        ring(0, 0, 7, '#602324', 2, '#ffdf75'); ring(0, 0, 4, '#fff3ac', 1, '#cb1844');
        star(2, -3, 9); star(-68, -91, 14); star(78, -79, 9);
      });
    }),
    'o2-dm-lotus': iceArt(240, 148, ({ path, grad, put, star, glow }) => {
      glow(120, 86, 120, 62, '#53e8ffdc');
      for (let j = 0; j < 3; j++) {
        const n = [3, 4, 2][j];
        for (let i = -n; i <= n; i++) put(120, 112 + j * 5, i * [23, 21, 39][j], 1, [1, 0.83, 0.56][j], () => {
          path('M0 0C-46 -34 -9 -78 0 -106C7 -77 44 -32 0 0', grad(0, -99, 0, 0, '#fffeff', '#bafaff', '#4698ce', '#923563'), '#ebffff', 2);
          path('M0 -103L-6 -43L0 -5L18 -45Z', '#3189c866');
          path('M0 -100L3 -55L-15 -24L-4 -51Z', '#ffffffa8');
          path('M0 0Q-14 -19 0 -62Q1 -34 10 -29L8 -17L15 -28Q9 -10 0 0', grad(0, -55, 0, 0, '#ff92a600', '#ff4477', '#710d42'));
          path('M0 -98Q-5 -68 0 -30L8 -51', null, '#ffffffc0', 1.25);
          star(0, -104, 5 + (i % 3));
        });
      }
      // Алые внутренние лепестки ближе к зрителю, золотые тычинки ловят свет.
      glow(120, 105, 53, 39, '#ff2562e6');
      for (let i = -3; i <= 3; i++) put(120, 125, i * 24, 1, 1, () => {
        path('M0 0Q-18 -9 0 -42Q16 -13 0 0', grad(0, -42, 0, 0, '#ffe5eb', '#f64173', '#9c193d'), '#fffada', 1.4);
        path('M0 -39L4 -15L0 -3Z', '#ffc79c9c');
      });
      glow(120, 112, 35, 14, '#ffde85');
      for (let i = -2; i <= 2; i++) star(120 + i * 9, 98 + i * i * 2.7, 7, '#ffffcb');
      star(120, 110, 15);
      for (const x of [65, 178, 96]) star(x, 66, 12);
    }),
    'o2-dm-mist': iceArt(360, 140, ({ path, grad, put, glow, rnd, star }) => {
      for (let i = 0; i < 36; i++) glow(60 + rnd() * 240, 41 + rnd() * 60, 60, 8 + rnd() * 30, '#acfcff63');
      for (let i = 0; i < 4; i++) put(180, 44 + i * 16, -i * 3, 1 - i * 0.08, 1, () => {
        path('M-174 10C-60 -65 52 55 174 -10C45 73 -68 -57 -174 10', grad(-170, 0, 170, 0, '#f2ffff00', '#ffffffde', '#b3eaff00'));
      });
      for (let i = 0; i < 23; i++) star(20 + rnd() * 320, 10 + rnd() * 120, 2 + rnd() * 6);
    }, 1.5),
    'o2-dm-edge': iceArt(340, 140, ({ path, grad, glow, put, star, rnd }) => {
      glow(170, 92, 154, 44, '#ff194eb5');
      path('M6 9Q105 159 334 37Q101 231 6 9', grad(6, 10, 265, 90, '#82deda00', '#bd174da9', '#ff285b', '#ffc766'));
      path('M6 9Q113 205 334 37Q111 225 6 9', '#fff6bb');
      path('M34 27Q146 141 293 51Q137 160 34 27M65 94Q161 171 308 72Q161 180 65 94', '#d7ffff');
      for (let i = 0; i < 21; i++) put(28 + rnd() * 280, 34 + rnd() * 64, -80 + rnd() * 136, 1, 1, () => {
        path('M-3 6Q-5 0 5 -12Q2 0 4 3Q3 11 -3 6', i % 2 ? '#ff4774' : '#9bedff', '#fffad9');
      });
      star(232, 95, 20); star(76, 87, 14);
    }, 1.5),
    ...hitKit(DM.kind, '#ff6383', ['o2petal', 'spark', 'shard'], 4118),
  });
  const dmHit = iceHit('douma', DM);
  const dmFans = ({ a, A }, ms) => {
    const w = Math.min(A.w * 0.48, a.w * 2.1);
    for (const dir of [-1, 1]) {
      const x = a.x + dir * w * 0.47, y = a.y + a.h * 0.2;
      iceBeat('o2-dm-fan', w, w * 0.7, [
        [0, a.x, y + 25, -dir * 35, 0.08, 0, 0.7, 'ease-out'],
        [245, x, y - 12, dir * 36, 1, 1], [ms - 210, x, y, dir * 55, 1, 1],
        [ms, a.x, y + 50, dir * 126, 0.25, 0],
      ], 0, true);
    }
  };
  const dmSlice = (d, w, dir, delay, ms) => iceBeat('o2-dm-edge', w, w * 0.41, [
    [0, d.x - dir * 36, d.y - 24, -dir * 50, 0.12, 0, 0.8, 'ease-in'],
    [ms, d.x, d.y - 8, dir * 9, 1, 1, 1, 'ease-out'],
    [ms + 80, d.x + dir * 5, d.y, dir * 19, 1.1, 1],
    [ms + 270, d.x + dir * 15, d.y + 6, dir * 32, 1.17, 0],
  ], delay);
  const dmAttack = bossRun((o) => after(o, 310), (S, o) => {
    const { a, d, c, ux, uy } = S;
    if (!d) return noTarget(o);
    sfx('ab', 'boss@douma:attack');
    lunge(c, ux, uy, { at: 0.35 });
    const w = a.w * 1.66;
    iceBeat('o2-dm-fan', w, w * 0.7, [
      [0, a.x - 20, a.y, -100, 0.15, 0, 0.6, 'ease-out'],
      [160, a.x - 38, a.bottom, -30, 1, 1, 1, 'ease-in'],
      [310, d.x, d.y - d.h * 0.35, 91, 0.95, 1, 0.95, 'ease-out'],
      [540, d.x + 54, d.y + 26, 175, 0.45, 0],
    ]);
    if (!K.lite) pop('o2-dm-mist', { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 }, S.L, w * 0.7, { rot: [S.deg, S.deg, S.deg, S.deg], delay: 110, hold: 70, peak: 0.75 });
    dmSlice(d, d.w * 2.35, 1, 165, 145);
    dmHit(S, o, 310, 1);
  });
  const dmSkill = bossRun(() => SK, (S) => {
    const { a } = S;
    sfx('ab', 'boss@douma:skill');
    iceStage(DM, S, 1450, SK);
    dmFans(S, 910);
    if (!K.lite) grow('o2-dm-lotus', a.x, a.bottom + 34, a.w * 1.6, a.w, { delay: 160, up: 230, hold: 250 });
  });
  const dmBig = bossRun((o) => afterBig(o, 295), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@douma:big');
    const { d, A } = S, w = Math.min(A.w * 0.94, d.w * 3.1);
    const p = { x: Math.max(w * 0.38, Math.min(A.w - w * 0.38, d.x)), y: d.y };
    dmSlice(p, w, 1, 0, 190); dmSlice(p, w, -1, 105, 190);
    dmHit(S, o, 295, 1.5, (b) => {
      grow('o2-dm-lotus', b.x, b.bottom + 10, b.w * 2.1, b.w * 1.3, { up: 130, hold: 120 });
      K.shake(6, 260);
    });
  });
  const dmShrine = bossRun(() => 1420, (S, o) => {
    const { A } = S, r = rowBox(o.targets?.());
    if (!r) return noTarget(o);
    sfx('ab', 'boss@douma:shrine');
    iceStage(DM, S, 1420, 840);
    dmFans(S, 980);
    const w = Math.min(A.w, r.W + r.w * 1.8);
    for (const side of K.lite ? [1] : [-1, 1]) {
      const y = r.y + side * r.h * 0.22;
      iceBeat('o2-dm-mist', w, w * 0.39, [
        [0, r.x - side * w * 0.65, y - 64, 0, 0.6, 0],
        [390, r.x - side * w * 0.14, y, -side * 8, 1, 0.82],
        [770, r.x + side * w * 0.06, y, side * 5, 1.35, 0.88],
        [1160, r.x + side * w * 0.56, y - 24, side * 8, 1.55, 0],
      ], 190);
    }
    r.bs.forEach((b, i) => grow('o2-dm-lotus', b.x, b.bottom + 14, b.w * 1.44, b.w * 0.91,
      { delay: 320 + i * 65, up: 290, hold: 285, out: 315 }));
    dmSlice(r, w, -1, 610, 190);
    K.later(800, () => {
      o.onImpact?.();
      if (!K.layer) return;
      K.shake(5, 280);
      if (!K.lite) flashA(A, '#ffbfd7', 0.34, 210);
    });
  });
  const dmQhit = bossRun(iceQ(140), (S, o) => {
    if (!S.d) return noTarget(o);
    sfx('ab', 'boss@douma:qhit');
    if (!K.lite) grow('o2-dm-lotus', S.d.x, S.d.bottom, S.d.w * 1.26, S.d.w * 0.8, { up: 110, hold: 80, out: 230 });
    dmSlice(S.d, S.d.w * 1.8, -1, 0, 140);
    dmHit(S, o, 140, 0.92);
  });

  // Кудзан. У летящего ледяного фазана отдельно движутся крылья. При заморозке
  // трещина бежит от его руки к одной карте, и только на ней смыкается лёд.
  const KZ = { kind: 'o2-kz', a: '#43d7ed', b: '#edffff', soft: '#90fff2', dark: '#031b32', veil: 'rgba(1,35,62,.88)' };
  const kzArt = () => ({
    'o2-kz-bg': iceArt(480, 640, ({ path, grad, glow, put, rnd, ring }) => {
      path('M0 0H480V640H0Z', grad(0, 0, 0, 640, '#081c3d', '#136281', '#a6f5eb', '#08839c', '#012943', '#03152d'));
      glow(295, 305, 200, 200, '#d4fffcdb');
      for (const dir of [1, -1]) put(240, 0, 0, dir, 1, () => {
        path('M0 370L34 335L55 353L96 276L120 311L160 198L215 320L240 298V395Z', '#307895', '#c7ffff', 2);
        path('M0 370L34 335L19 363L55 353L96 276L74 349L120 311L160 198L149 288L177 273L144 345L240 298V376Z', '#98dfeb');
        path('M0 392L110 370L192 375L240 362V396Z', '#e6ffff');
        for (let i = 0; i < 50; i++) {
          const x = rnd() * 240, y = 397 + rnd() * 202;
          path('M' + x + ' ' + y + 'l68 -2l-26 4Z', '#b3ffff48');
        }
      });
      for (let i = 0; i < 90; i++) ring(480 * rnd(), 640 * rnd(), rnd() * 2, null, 0, '#c6ffffa6');
    }, 1),
    'o2-kz-wing': iceArt(180, 178, ({ path, grad, put, star, glow }) => {
      glow(83, 96, 87, 80, '#4ffcffee');
      path('M4 153Q30 63 83 68L170 5L137 94L21 164Z', grad(5, 151, 139, 12, '#005583', '#23cedf', '#e9ffff'), '#edffff', 3);
      for (let i = 0; i < 8; i++) put(15 + i * 2, 152 - i * 2, -8 * i, 1 - i * 0.05, 1 - i * 0.065, () => {
        path('M0 0Q68 8 157 -14L113 5L132 5Q61 29 0 15Z', grad(0, 10, 149, -9, '#064675', '#0d9dcc', '#82f8fb', '#fff'), '#d5ffff', 1.5);
        path('M0 7L113 5L141 -8L56 16Z', '#ccffffbc');
      });
      path('M1 151L40 88L80 63L102 45L82 79L97 71L59 114L70 109L31 149', '#92fbff', '#fff', 2);
      path('M9 152L48 92L88 65L53 104L65 100L27 147', '#1387b3');
      star(102, 47, 14); star(61, 113, 10);
    }),
    'o2-kz-bird': iceArt(124, 256, ({ path, grad, put, star, glow }) => {
      glow(62, 141, 62, 106, '#b4ffff');
      for (const s of [-1, 1]) put(62, 0, 0, s, 1, () => {
        path('M0 209Q-8 137 10 90Q36 45 3 2Q54 37 21 109L42 85L25 142L56 128L32 171L19 213Z', grad(0, 10, 0, 210, '#edffff00', '#5ae5ff', '#e1ffff', '#0392bf'), '#cbffff', 1.5);
        path('M0 205L7 111L16 156L44 138L19 185Z', '#06518c');
        path('M0 183L9 144L12 171L31 165L15 199L25 192L17 219L0 245Z', '#a9ffff', '#fff', 2);
        path('M3 206L12 195L21 193L14 207Z', '#062747');
        path('M6 204L14 199L11 204Z', '#ffb833');
        path('M0 208L9 216L0 244', s > 0 ? '#f8ffff' : '#2389ae');
      });
      star(62, 167, 13);
    }),
    'o2-kz-wave': iceArt(174, 280, ({ path, grad, put, ring, rnd }) => {
      path('M172 264Q14 287 7 138Q-1 8 93 13Q149 11 160 69Q114 30 76 91Q38 195 172 264Z',
        grad(0, 245, 85, 29, '#005e90', '#18b7c6', '#0c5891', '#8afff3'), '#cfffff', 3);
      for (let i = 0; i < 6; i++) put(9 + i * 9, 31 + i * 6, -i * 2, 1 - 0.075 * i, 1 - 0.065 * i, () => {
        path('M136 228C-31 188 -21 -67 127 0C-9 -54 -24 172 136 228', i % 2 ? '#b6fffb' : '#53d5ef');
      });
      path('M4 114Q5 59 34 38L25 35Q70 -5 114 20L107 7Q156 19 162 74L140 53L144 67L122 49L122 61L94 48L71 63L80 46L48 71L50 46L22 87L24 65Z', '#ebffff');
      path('M6 134L50 207L41 159L60 183L66 129L100 202L91 159L132 221L164 241L121 247L146 265L54 241Z', '#a1fbffbc', '#edffff', 2);
      for (let i = 0; i < 62; i++) ring(9 + rnd() * 152, 7 + rnd() * 87, rnd() * 3, null, 0, '#eeffffcc');
    }, 1.5),
    'o2-kz-floe': iceArt(212, 280, ({ path, grad, glow, star, put, rnd }) => {
      glow(106, 145, 106, 133, '#50efff77');
      path('M106 12L168 31L192 90L186 205L163 247L103 265L38 249L18 198L22 72L53 26Z',
        grad(0, 0, 86, 265, '#ebffffc9', '#5beff553', '#14a9e881', '#c7ffffcb'), '#edffff', 3);
      for (const s of [-1, 1]) put(106, 0, 0, s, 1, () => {
        path('M0 12L57 26L84 76L88 204L57 247L0 265L45 214L60 178L58 66L38 50L24 96L19 40Z',
          grad(10, 25, 91, 200, '#ffffff', '#7ffdfb', '#0369aa', '#bdfffc'), '#e5ffff', 2);
        path('M10 16L52 32L82 83L67 66L76 167L70 191L45 228L54 151L59 56Z', '#eeffff99');
        path('M2 264L29 223L45 235L45 160L65 215L96 157L80 244L96 237L88 258Z', '#4dcadf', '#fff', 2);
        path('M2 264L29 223L23 250L45 235L45 160L55 241L96 157L71 251Z', '#deffff');
        path('M76 58L21 103L41 102L3 144M92 187L56 173L48 150L22 132M46 154L47 122', null, '#edffff', 1.8);
        for (let i = 0; i < 8; i++) star(19 + rnd() * 72, 18 + rnd() * 236, 3 + rnd() * 10);
      });
      path('M47 36L15 133L36 68L27 155L61 69L160 23L92 28L70 44L83 26Z', '#efffffad');
    }, 1.5),
    'o2-kz-rift': iceArt(320, 142, ({ path, put, glow, rnd }) => {
      glow(160, 71, 159, 55, '#42e9ffe5');
      path('M0 71L77 52L98 71L169 43L220 78L274 62L320 70L225 93L169 67L91 98L63 74Z', '#17789b', '#c8ffff', 2);
      path('M0 71L77 58L98 81L169 53L224 82L271 64L320 70L224 88L169 61L97 90L71 65Z', '#fff');
      for (let i = 0; i < 17; i++) put(38 + rnd() * 243, 71, rnd() * 80 - 40, 1, (i % 2 ? -1 : 1) * (0.4 + rnd() * 0.6), () => {
        path('M0 0L-16 31L-9 28L-21 60L-5 25L-12 28L5 1', '#fff');
        path('M-13 25L-32 21L-49 6', null, '#d9ffff', 1.5);
      });
    }, 1.5),
    ...hitKit(KZ.kind, '#68f8f6', ['shard', 'dot', 'shard'], 4218),
  });
  const kzHit = iceHit('kuzan', KZ);
  const kzAttack = bossRun((o) => after(o, 360), (S, o) => {
    const { a, d, c, A, ux, uy, deg } = S;
    if (!d) return noTarget(o);
    sfx('ab', 'boss@kuzan:attack');
    lunge(c, ux, uy, { at: 0.34 });
    const k = Math.min(A.w / 368, S.L / 284, 1.1);
    // Один взмах. Ось птицы направлена вдоль полёта, клюв в конце у центра цели.
    const poses = [
      [0, a.x, a.y, 0.3, 0, 0.28], [135, a.x + ux * 48, a.y + uy * 48, 0.78, 1, 0.82],
      [265, d.x - ux * 165 * k, d.y - uy * 165 * k, 1, 1, 1],
      [360, d.x - ux * 91 * k, d.y - uy * 91 * k, 1, 1, 0.72],
      [590, d.x - ux * 14, d.y - uy * 14, 0.75, 0, 0.18],
    ];
    for (const s of [-1, 1]) {
      iceBeat('o2-kz-wing', 180 * k, 178 * k, poses.map(([ms, x, y, size, opacity, spread]) => {
        const u = 76 * s * spread * k, v = 58 * size * k;
        return [ms, x + uy * u - ux * v, y - ux * u - uy * v, deg - 90, spread * s, opacity, size];
      }));
    }
    iceBeat('o2-kz-bird', 124 * k, 256 * k, poses.map(([ms, x, y, size, opacity]) =>
      [ms, x - ux * 27 * k * size, y - uy * 27 * k * size, deg - 90, size, opacity]));
    kzHit(S, o, 360, 1.1, (b) => {
      if (!K.lite) pop('o2-kz-rift', b, b.w * 1.96, b.h * 0.7, { rot: [-14, -14, -14, -14], inMs: 55, hold: 40, out: 170 });
    });
  });
  const kzWaves = ({ a, A }, ms) => {
    const w = Math.min(A.w * 0.48, a.w * 1.12), h = Math.min(a.h * 1.25, w * 1.62);
    for (const s of [-1, 1]) {
      const x = a.x - s * w * 0.54;
      iceBeat('o2-kz-wave', w, h, [
        [0, a.x, a.bottom - 12, -s * 70, 0.24 * s, 0, 0.24, 'ease-out'],
        [360, x, a.y + 30, -s * 9, s, 1, 1],
        [ms - 275, x, a.y, s * 9, s, 1, 1, 'ease-in'],
        [ms, a.x, a.y + 10, s * 55, s * 0.7, 0, 0.75],
      ], 0, true);
    }
  };
  const kzSkill = bossRun(() => SK, (S) => {
    sfx('ab', 'boss@kuzan:skill');
    iceStage(KZ, S, 1690, SK);
    kzWaves(S, 960);
    if (!K.lite) pop('o2-kz-rift', { x: S.a.x, y: S.a.bottom }, S.A.w, 80, { inMs: 250, hold: 350, under: true });
  });
  const kzTaunt = bossRun(() => 1090, (S, o) => {
    const { a } = S;
    sfx('ab', 'boss@kuzan:taunt');
    grow('o2-kz-floe', a.x, a.bottom + 28, a.w * 1.57, a.h * 1.26, { up: 300, hold: 380, out: 360 });
    if (!K.lite) K.later(300, () => { if (K.layer) flashA(S.A, '#cfffff', 0.3, 215); });
    taunted(S, o, KZ, 300);
  });
  const kzFreeze = bossRun(() => 1780, (S, o) => {
    const { d, a, A, deg, ux, uy, L } = S;
    if (!d) return noTarget(o);
    sfx('ab', 'boss@kuzan:tsukuyomi');
    iceStage(KZ, S, 1780, 795);
    if (!K.lite) kzWaves(S, 930);
    const p = (n) => [a.x + ux * n * L, a.y + uy * n * L];
    iceBeat('o2-kz-rift', L, d.w * 1.35, [
      [0, ...p(0.12), deg, 0.04, 0, 0.4, 'ease-in'], [315, ...p(0.55), deg, 0.9, 1, 1],
      [430, ...p(0.55), deg, 0.9, 1, 1.22], [780, ...p(0.72), deg, 0.6, 0, 1.55],
    ], 235);
    grow('o2-kz-floe', d.x, d.bottom + 25, d.w * 1.46, d.h * 1.32, { delay: 535, up: 275, hold: 562, out: 350, sink: 0.02 });
    if (!K.lite) K.shockAt(d, KZ.kind, { size: d.w * 2, from: 0.25, to: 1.32, flat: 0.38, dur: 520, delay: 550 });
    K.later(810, () => {
      if (!K.layer) return;
      K.haptic('medium');
      if (!K.lite) flashA(A, '#ccffff', 0.45, 205);
    });
    stunned(() => on(S.to, o), o.onImpact, 810);
  });

  // Кэйа. Золото эфеса, шестилучевой крио-знак и танец пяти льдинок.
  const KE = { kind: 'o2-ke', a: '#7495ff', b: '#fff2ae', soft: '#a2daff', dark: '#100e36', veil: 'rgba(13,19,72,.9)' };
  const keArt = () => ({
    'o2-ke-bg': iceArt(480, 640, ({ path, grad, put, glow, star, rnd }) => {
      path('M0 0H480V640H0Z', grad(0, 0, 0, 640, '#080b30', '#252267', '#484fc1', '#122456', '#0c0930'));
      glow(240, 325, 240, 240, '#589afeb3');
      for (const s of [-1, 1]) put(240, 360, 0, s, 1, () => {
        for (let i = 0; i < 3; i++) put(33 * i, 20 * i, 0, 1, 1, () => {
          path('M0 -270Q192 -208 192 -94V96H167V-87Q167 -203 0 -270Z', '#100e3d6b', '#a4c5ff77', 1.4);
          path('M0 -266Q179 -201 179 -94V96M164 -75H197L181 -52Z', null, '#f9db878a');
          path('M179 -167L191 -132L179 -98L167 -132Z', '#9bdefc75', '#ffe7ae');
        });
        path('M0 43L183 -26L240 1V47L109 97Z', '#7ba6ff45', '#91e3ff74');
      });
      for (let i = 0; i < 100; i++) star(480 * rnd(), 640 * rnd(), 1 + rnd() ** 3 * 10, i % 3 ? '#ecffffdd' : '#ffda84');
    }, 1),
    'o2-ke-sword': iceArt(368, 100, ({ path, grad, put, ring, glow, star }) => {
      glow(205, 50, 163, 43, '#4acbfff2');
      const gold = grad(0, 8, 0, 91, '#a05a20', '#fff2aa', '#d08826', '#ffffc6', '#995020');
      path('M10 50L25 39L37 44H102V56H37L25 61Z', '#101643', gold, 4);
      for (let i = 0; i < 6; i++) put(37 + 9 * i, 0, 0, 1, 1, () => path('M0 44L6 56', null, '#ffd789', 2));
      path('M95 50L120 33L307 41L362 50L307 59L120 67Z', grad(0, 33, 0, 67, '#fff', '#aaffff', '#427aca', '#0d358a', '#92ebff', '#fff'), '#f5ffff', 2);
      path('M115 50L175 42L153 49L353 50L166 52L188 59Z', '#f4ffff');
      for (const s of [1, -1]) put(99, 50, 0, 1, s, () => {
        path('M-26 0L-5 -8L-21 -23L-23 -40L3 -24L29 -34L17 -14L52 0Z', gold, '#673a23', 2);
        path('M-14 -31L3 -18L21 -27L12 -13L28 -6L1 -11Z', '#262b65', '#fffbb6');
        path('M-22 0L1 -22L31 0Z', '#151945', '#f7c560', 3);
      });
      path('M79 50L99 35L121 50L99 65Z', grad(94, 35, 103, 66, '#e3ffff', '#20c0ff', '#3349c4'), '#fff4b2', 2);
      ring(25, 50, 5, '#f2dc6a', 1.5, '#5ddfff'); star(99, 49, 12); star(288, 41, 16); star(151, 64, 11);
    }, 1.5),
    'o2-ke-arc': iceArt(354, 228, ({ path, grad, put, glow, star, rnd }) => {
      glow(187, 148, 149, 70, '#3561ff9f');
      path('M9 20C-3 226 283 187 345 17C287 243 -21 300 9 20', grad(12, 125, 343, 61, '#369dff00', '#4364ee9c', '#84faff', '#ffffff'));
      path('M8 38C15 257 297 172 344 20C302 187 17 284 8 38M30 66C65 223 266 138 334 22C277 148 52 244 30 66', '#eaffff');
      path('M24 139Q152 295 313 100Q149 310 24 139M67 132Q150 171 247 103Q151 180 67 132', '#ffdf8d');
      for (let i = 0; i < 26; i++) put(184, 5, 28 + rnd() * 128, 1, 1, () => star(121 + rnd() * 86, 0, 3 + rnd() * 10));
    }, 1.5),
    'o2-ke-cryo': iceArt(260, 260, ({ path, put, glow, ring, star }) => {
      glow(130, 130, 129, 129, '#5689ffdc');
      ring(130, 130, 96, '#ffde89', 1.8); ring(130, 130, 91, '#969cff', 2);
      for (let i = 0; i < 6; i++) put(130, 130, 60 * i, 1, 1, () => {
        path('M0 -123L14 -86L5 -67L37 -82L28 -60L7 -48L7 -31L0 -17L-7 -31L-7 -48L-28 -60L-37 -82L-5 -67L-14 -86Z', '#3584da', '#bcffff', 2);
        path('M0 -117L8 -85L0 -66L0 -23L-4 -49L-25 -64L-29 -74L-1 -60L-10 -86Z', '#f2ffff');
        path('M0 -42L28 -48L14 -24L28 0L0 -14L-28 0L-14 -24L-28 -48Z', '#a5faff', '#fff', 1.5);
        put(0, 0, 30, 1, 1, () => {
          path('M0 -103L7 -88L0 -67L-7 -88Z', '#ffcf67', '#fff2ad', 2);
          star(0, -90, 11);
        });
      });
      ring(130, 130, 21, '#ffde88', 3, '#334291'); star(130, 130, 22);
    }, 1.5),
    'o2-ke-shard': iceArt(92, 176, ({ path, grad, glow, star }) => {
      glow(46, 78, 46, 78, '#77f1ffeb');
      path('M46 9L76 45L53 133L46 169L14 55Z', grad(14, 39, 68, 81, '#fff', '#53bbff', '#383fad', '#6bfaff'), '#f0ffff', 3);
      path('M46 13L39 55L16 55L46 166L54 56L74 46L47 43Z', '#b2faff');
      path('M46 13L39 55L47 164L24 57L39 47Z', '#fff');
      path('M18 53L46 32L74 47L46 80Z', '#30368d', '#ffe697', 3);
      path('M46 34L53 50L68 48L53 57L46 75L39 57L24 53L39 51Z', '#62edff', '#fff');
      star(28, 43, 15); star(53, 111, 10);
    }),
    ...hitKit(KE.kind, '#89cfff', ['diamond', 'spark', 'shard'], 4318),
  });

  const keHit = iceHit('kaeya', KE);
  const keBlade = (big) => bossRun((o) => big ? 220 + (o.final ? 900 : 430) : after(o, 300), (S, o) => {
    const { c, a, A, d, ux, uy } = S;
    if (!d) return noTarget(o);
    const dir = d.x < a.x ? -1 : 1, w = Math.min(A.w * 0.81, d.w * (big ? 3 : 2.4)), t = big ? 220 : 300;
    const x = d.x - dir * w * 0.25, y = d.y - w * 0.17;
    sfx('ab', big ? 'boss@kaeya:big' : 'boss@kaeya:attack');
    if (!big) lunge(c, ux, uy, { at: 0.34, fwd: 18 });
    iceBeat('o2-ke-sword', w, w / 3.68, [
      [0, a.x, a.bottom, dir * -54, dir * 0.35, 0, 0.35, 'ease-out'],
      [t - 143, a.x, a.bottom - 18, dir * -22, dir, 1, 1, 'ease-in'],
      [t, x, y, dir * 34, dir, 1, 1, 'ease-out'],
      [t + 150, d.x + dir * 18, d.y + 12, dir * 94, dir * 0.9, 0.78, 0.9],
      [t + 302, d.x + dir * 54, d.y + 42, dir * 124, dir * 0.67, 0, 0.67],
    ]);
    if (!K.lite || big) iceBeat('o2-ke-arc', w * 1.16, w * 0.75, [
      [0, a.x, a.bottom, dir * -90, 0.32 * dir, 0, 0.5],
      [120, x + dir * 25, y, dir * -22, dir, 1, 1, 'ease-out'],
      [230, x + dir * 56, y + 12, dir * 42, 1.1 * dir, 0.94, 1.1],
      [392, x + dir * 60, y + 18, dir * 70, 1.2 * dir, 0, 1.2],
    ], t - 120);
    keHit(S, o, t, big ? 1.38 : 1, (b) => {
      if (big) {
        spin('o2-ke-cryo', b, b.w * 1.64, 425, { turn: 104, under: false });
        K.shake(4, 205);
      }
    });
  });
  const keAttack = keBlade(false), keBig = keBlade(true);
  const keSkill = bossRun(() => SK, (S) => {
    const { a, A } = S, w = Math.min(A.w * 0.86, a.w * 2.25);
    sfx('ab', 'boss@kaeya:skill');
    iceStage(KE, S, 1750, SK);
    spin('o2-ke-cryo', a, w * 1.08, 945, { turn: 155 });
    if (!K.lite) spin('o2-ke-arc', { x: a.x, y: a.bottom - 50 }, w, 795, { turn: -220, flat: 0.46, peak: 0.8, under: false });
    iceBeat('o2-ke-sword', w, w / 3.68, [
      [0, a.x, a.y + 12, 77, 0.33, 0, 0.33, 'ease-out'],
      [350, a.x, a.bottom - 28, -22, 1, 1], [560, a.x, a.bottom - 15, -20, 1, 1],
      [655, a.x, a.bottom, -22, 0.8, 0],
    ]);
  });
  const keStun = bossRun(() => 700, (S, o) => {
    const { d } = S;
    if (!d) return noTarget(o);
    sfx('ab', 'boss@kaeya:stun');
    pop('o2-ke-cryo', { x: d.x, y: d.y + 10 }, d.w * 1.16, d.w * 1.16,
      { s: [1.85, 1, 1, 0.7], rot: [-94, 0, 0, 12], inMs: 155, settle: 50, hold: 220, out: 245, peak: 0.88 });
    if (!K.lite) K.shockAt(d, KE.kind, { size: d.w * 1.32, from: 1.43, to: 0.4, dur: 210 });
    stunned(() => on(S.to, o), o.onImpact, 155);
  });
  const keGun = bossRun(() => 1350, (S, o) => {
    const { a, A } = S, n = o.shots || 5, w = Math.min(A.w * 0.43, a.w * 1.05), y = a.bottom - 12;
    sfx('ab', 'boss@kaeya:gun');
    iceStage(KE, S, 1350, 940);
    if (!K.lite) spin('o2-ke-cryo', { x: a.x, y }, w * 2.17, 1310, { turn: -202, flat: 0.47 });
    // Координаты орбиты — разовые опорные точки. Ближняя дуга крупнее дальней.
    // За последнюю долю разводим соседние осколки в ближайшие места веера.
    const orbit = Array.from({ length: n }, (_, i) => i).sort((i, j) =>
      Math.cos(TAU * (i / n + 0.8)) - Math.cos(TAU * (j / n + 0.8)));
    for (let i = 0; i < n; i++) {
      const keys = [[0, a.x, y, 0, 0.12, 0]];
      for (let j = 0; j <= 8; j++) {
        const theta = TAU * (i / n + j / 10), depth = Math.sin(theta);
        keys.push([140 + j * 92, a.x + Math.cos(theta) * w * 0.91, y + depth * w * 0.32,
          -Math.cos(theta) * 36, 0.81 + depth * 0.19, 0.89 + depth * 0.11]);
      }
      const u = (orbit.indexOf(i) - (n - 1) * 0.5) / Math.max(1, n - 1);
      keys.push([1020, a.x + u * w * 1.72, y + (0.25 - u * u * 1.3) * w, -u * 58, 1, 1],
        [1170, a.x + u * w * 1.77, y + (0.33 - u * u * 1.3) * w, -u * 58, 1, 1, 1, 'ease-in'],
        [1330, a.x, y, 0, 0.16, 0]);
      iceBeat('o2-ke-shard', w * 0.38, w * 0.76, keys);
    }
    if (!K.lite) K.shockAt({ x: a.x, y }, KE.kind, { delay: 655, dur: 345, flat: 0.43, size: w * 1.6 });
    K.later(1020, () => o.onImpact?.());
  });
  const keQhit = bossRun(iceQ(125), (S, o) => {
    const { d, a, deg, ux, uy, L } = S;
    if (!d) return noTarget(o);
    sfx('ab', 'boss@kaeya:qhit');
    const h = d.w * 1.29, r = deg - 90;
    iceBeat('o2-ke-shard', h * 0.52, h, [
      [0, a.x + ux * L * 0.21, a.y + uy * L * 0.21, r - 24, 0.6, 0.35, 0.6, 'ease-in'],
      [125, d.x - ux * h * 0.43, d.y - uy * h * 0.43, r, 1, 1],
      [172, d.x - ux * h * 0.31, d.y - uy * h * 0.31, r, 1, 1],
      [323, d.x, d.y, r, 0.24, 0],
    ]);
    keHit(S, o, 125, 0.85, (b) => {
      if (!K.lite) spin('o2-ke-cryo', b, b.w * 1.25, 325, { turn: 67, under: false, peak: 0.83 });
    });
  });

  // Грей. «Созидание льда» — из одной и той же печати выходят топор, молот и строй копий.
  const GR = { kind: 'o2-gr', a: '#46fbd0', b: '#dcd5ff', soft: '#a6ffeb', dark: '#0a1030', veil: 'rgba(8,28,54,.9)' };
  const grArt = () => ({
    'o2-gr-bg': iceArt(480, 640, ({ path, grad, put, glow, star, rnd }) => {
      path('M0 0H480V640H0Z', grad(0, 0, 0, 640, '#060c23', '#102e56', '#2c4380', '#0c1835', '#061028'));
      for (let i = 0; i < 68; i++) {
        const x = 6 + i * 7, y = 248 + 86 * Math.sin(i * 0.108) + 51 * Math.cos(i * 0.17);
        put(x, y, 18, 1, 1, () => {
          path('M-10 0L-5 -310H13L12 -16Z', grad(0, -280, 0, 8, '#474aff00', '#926fff1e', '#39ffbc61', '#48ffb800'));
        });
      }
      for (let i = 0; i < 115; i++) star(rnd() * 480, rnd() * 470, rnd() ** 4 * 6 + 1, '#ffffffde');
      glow(240, 370, 213, 157, '#6cacfb91');
      for (const s of [-1, 1]) put(240, 440, 0, s, 1, () => {
        for (let i = 0; i < 11; i++) put(16 + i * 23, 0, 0, 1, 0.3 + rnd(), () => {
          path('M-17 0V-110L-23 -120L-14 -120L0 -197L13 -120L19 -120L13 -110V0', '#142653', '#779ee5', 1.5);
          path('M0 -197L-3 -124L-14 -120M-15 -109L-8 -111V-26H-15Z', '#a4e5ff');
          path('M-3 -80V-96L0 -101L3 -96V-80Z', '#79ffd6');
        });
        path('M0 -20L140 -52L240 -17V130L0 120', '#0b1839', '#8fdcff');
      });
    }, 1),
    'o2-gr-seal': iceArt(286, 286, ({ path, put, ring, star, glow }) => {
      glow(143, 143, 143, 143, '#20fdbcb8');
      for (const r of [130, 126, 109, 104, 59, 52]) ring(143, 143, r, r % 2 ? '#eefcff' : '#62ffda', r % 2 ? 1.5 : 3);
      for (let i = 0; i < 24; i++) put(143, 143, 15 * i, 1, 1, () => {
        path(i % 2 ? 'M-4 -118L2 -122L5 -114L-2 -113Z' : 'M-5 -121L0 -114L6 -121M-6 -114H5', null, '#f1ffff', 1.7);
        if (i % 6) return;
        path('M0 -103L98 0L0 103L-98 0Z', null, '#b3eaff', 1.6);
        path('M0 -100L30 -30L-32 -31Z M0 -83L-23 -36L20 -36Z', '#7affd98c', '#68ffdc', 1.4);
        path('M0 -136L9 -105L0 -85L-9 -105Z', '#24a8ba', '#ffffff', 2);
        path('M0 -51L13 -19L43 0L11 9L0 41L-9 9L-43 0L-11 -14Z', '#a6fff38c', '#f5ffff', 1.4);
        star(0, -107, 17); star(-76, -76, 9);
      });
      star(143, 143, 34);
    }, 1.5),
    'o2-gr-axe': iceArt(264, 272, ({ path, put, grad, glow, star }) => {
      glow(132, 161, 131, 108, '#55ffcfb5');
      path('M130 5L147 30L139 151H121L122 32Z', grad(120, 0, 147, 0, '#cffff4', '#5389c3', '#22376a', '#65ffeb'), '#eaffff', 2);
      for (let i = 0; i < 5; i++) put(130, 38 + i * 13, 0, 1, 1, () => path('M-11 0L13 8L10 14L-10 6Z', '#47bdc6', '#eaffff'));
      for (const s of [-1, 1]) put(132, 0, 0, s, 1, () => {
        path('M0 134L62 156L91 136L92 154L124 102Q125 248 0 261Z',
          grad(0, 138, 65, 247, '#d4ffff', '#228da8', '#193674', '#7dffff'), '#eaffff', 3);
        path('M0 203L37 169L86 165L60 199L32 235Z', '#75e7ff');
        path('M0 225L53 176L71 175L26 223L66 211L102 147L43 182L8 174Z', '#214d87');
        path('M0 236L50 221L105 175L121 123Q112 241 0 260Z', '#8fffe7', '#eaffff', 2);
        path('M0 247L52 230L89 202Q60 245 0 260Z', '#fff');
        path('M0 108L38 150L14 191L0 198Z', s === 1 ? '#127eb2' : '#4be5c9', '#f5ffff', 3);
        star(89, 201, 14);
      });
      star(132, 152, 28);
    }, 1.5),
    'o2-gr-hammer': iceArt(310, 280, ({ path, grad, put, glow, star }) => {
      glow(155, 176, 155, 104, '#55ffcfdd');
      path('M145 154L141 28L155 5L169 28L165 154Z', grad(142, 0, 168, 0, '#c3ffef', '#056984', '#73b8ff'), '#d6ffff', 3);
      path('M23 133L89 111H247L290 134L268 244L205 264H72L31 244Z',
        grad(130, 117, 130, 265, '#c8ffff', '#5579c7', '#203069', '#15b3be'), '#efffff', 3);
      for (const s of [-1, 1]) put(155, 0, 0, s, 1, () => {
        path('M0 123L68 104L66 151L22 166L0 212Z', '#47bdd2', '#90fff6', 2);
        path('M0 246L61 200L78 127L85 254L30 267Z', '#4577bf', '#b5fffe', 2);
        path('M58 145L64 105L102 86L138 127L145 219L118 261L67 264L53 234Z', grad(64, 90, 118, 251, '#e2ffff', '#29bba9', '#244595', '#a0fdfb'), '#e9ffff', 3);
        path('M61 147L101 92L111 146L133 129L110 228L71 253Z', '#6bdce2', '#c0ffff', 2);
        path('M61 147L83 164L101 92L114 145L95 223L71 253Z', '#1b69a5');
        path('M90 102L68 158L74 230L56 233L58 142Z M91 239L122 213L137 140L141 223L115 259L68 261Z', '#d5fffd');
        path('M0 95L51 176L0 254Z', s === 1 ? '#3fb7cb' : '#1963a2', '#ffffff', 3);
        star(111, 144, 18);
      });
      path('M155 129L167 165L189 174L167 187L155 217L143 187L121 174L143 165Z', '#efffff');
    }, 1.5),
    'o2-gr-lance': iceArt(98, 300, ({ path, grad, glow, star }) => {
      glow(49, 151, 49, 149, '#61ffd4c2');
      path('M49 2L63 50L58 111L89 141L49 293L9 141L39 112L34 50Z',
        grad(8, 160, 90, 160, '#f4ffff', '#77f7e0', '#188ab7', '#293f91', '#9df9ff'), '#e8ffff', 2);
      path('M49 5L48 292L27 152L47 99L37 53Z', '#a4fff8');
      path('M49 293L37 156L49 96L57 151Z', '#ecffff');
      path('M10 140L20 83L41 147L35 215Z M61 147L81 88L88 141L63 220Z', '#55e9ce', '#fff', 2);
      path('M10 140L20 89L24 144L35 207Z M61 147L83 132L65 203Z', '#3384bb');
      path('M49 113L67 144L49 186L30 144Z', '#226094', '#88ffe5', 2);
      star(49, 145, 23); star(34, 52, 10); star(62, 226, 11);
    }, 1.5),
    'o2-gr-shards': iceArt(270, 144, ({ path, put, grad, rnd, star }) => {
      for (let i = -6; i <= 6; i++) put(135 + i * 6, 118, i * 10, 0.7 + rnd() * 0.4, 0.55 + rnd() * 0.5, () => {
        path('M0 0L-15 -43L0 -105L15 -46Z', grad(0, 0, 0, -97, '#244596', '#67eed1', '#fff'), '#ccfffc', 1.5);
        path('M1 -104L0 -29L-15 -43Z', '#217bb3');
        path('M1 -104L1 -52L13 -46Z', '#fff');
        star(0, -105, 8);
      });
    }, 1.5),
    ...hitKit(GR.kind, '#61ffd0', ['shard', 'diamond', 'spark'], 4418),
  });
  const grHit = iceHit('gray', GR);
  const grSmash = (hammer) => bossRun((o) => hammer ? afterBig(o, 355) : after(o, 345), (S, o) => {
    const { a, d, c, A, ux, uy } = S;
    if (!d) return noTarget(o);
    const t = hammer ? 355 : 345, w = Math.min(A.w * 0.67, d.w * (hammer ? 2.2 : 1.64)), h = w * (hammer ? 0.9 : 1.03);
    const s = d.x < a.x ? -1 : 1, x = Math.max(w * 0.44, Math.min(A.w - w * 0.44, d.x));
    sfx('ab', hammer ? 'boss@gray:big' : 'boss@gray:attack');
    if (!hammer) lunge(c, ux, uy, { at: 0.42 });
    if (!K.lite) spin('o2-gr-seal', { x: a.x, y: a.bottom - 26 }, w * 1.34, t + 200, { turn: -115, flat: 0.43, under: false });
    const angle = hammer ? 0 : 360 * s;
    iceBeat(hammer ? 'o2-gr-hammer' : 'o2-gr-axe', w, h, [
      [0, a.x, a.bottom, -s * 90, 0.16, 0, 0.16, 'ease-out'],
      [165, a.x, a.bottom - 47, hammer ? -s * 24 : s * 132, 1, 1, 1, 'ease-in'],
      [t, x, d.y - h * 0.39, angle, 1, 1, 1, 'ease-out'],
      [t + 60, x, d.y - h * 0.35, angle, 1.05, 1, 0.93],
      [t + 340, x + 12 * s, d.y - h * 0.58, angle + 15 * s, 1.13, 0],
    ]);
    grHit(S, o, t, hammer ? 1.55 : 1.05, (b) => {
      if (hammer || !K.lite) grow('o2-gr-shards', b.x, b.bottom, w * 1.24, w * 0.63, { up: 90, hold: 64, out: hammer ? 260 : 186 });
      if (hammer) { K.shake(8, 320); K.shockAt(b, GR.kind, { size: w, flat: 0.36, dur: 456 }); }
    });
  });
  const grAttack = grSmash(false), grBig = grSmash(true);
  const grSkill = bossRun(() => SK, (S) => {
    const { a, A } = S;
    sfx('ab', 'boss@gray:skill');
    iceStage(GR, S, 1510, SK);
    spin('o2-gr-seal', a, Math.min(A.w * 0.94, a.w * 2.35), 985, { turn: 138 });
    if (!K.lite) spin('o2-gr-seal', { x: a.x, y: a.bottom - 18 }, a.w * 1.62, 770, { turn: -157, flat: 0.4, under: false });
    grow('o2-gr-shards', a.x, a.bottom + 30, a.w * 1.8, a.w * 0.84, { delay: 165, up: 260, hold: 120, out: 290 });
  });
  const grCage = bossRun(() => 1490, (S, o) => {
    const r = rowBox(o.targets?.()), { A, a } = S;
    if (!r) return noTarget(o);
    // Уровень берётся из события, без счётчика на клиенте. Добавочные пики
    // собираются в один лист на цель. Размер плавно ограничен высотой арены.
    const level = Math.max(1, o.lvl || 1), force = 1 - 1 / level;
    const h = Math.min(A.h * 0.62, r.h * (1.21 + force * 0.75)), w = h * (0.29 + force * 0.1);
    sfx('ab', 'boss@gray:cage');
    iceStage(GR, S, 1490, 950);
    spin('o2-gr-seal', a, Math.min(A.w, a.w * (1.7 + force * 0.7)), 1230, { turn: 140 + force * 184 });
    if (!K.lite) spin('o2-gr-seal', { x: r.x, y: r.bottom - r.h * 0.09 }, r.W * 1.07, 1210, { delay: 230, turn: -144, flat: 0.22 });
    for (const b of r.bs) {
      const x = b.x, y = b.y - h * 0.46;
      // Центральное копьё вытягивается в длину в самом броске, открывая лицо на замахе.
      const center = Math.abs(x - a.x) < a.w * 0.4;
      const ready = center ? 0.66 : 1, top = Math.max(A.top + h * 0.48, y - r.h * 0.68) + (1 - ready) * h * 0.46;
      if (level > 1) {
        const n = 0.58 + force;
        iceBeat('o2-gr-shards', w * 1.44, h * 0.52, [
          [0, x, top, 180, 0.1, 0], [250, x, top + 18, 180, n, 0.88],
          [400, x, top + 10, 180, n, 0.98, n, 'ease-in'],
          [560, x, y + 8, 180, n, 1], [852, x, y + 46, 180, n, 0],
        ], 306);
      }
      iceBeat('o2-gr-lance', w, h, [
        [0, a.x, a.bottom - 24, 90, 0.18, 0, 0.18, 'ease-out'],
        [296, x, top + 10, 0, 0.86, 1, 0.86 * ready], [518, x, top, 0, 1, 1, ready, 'ease-in'],
        [676, x, y, 0, 1, 1], [802, x, y + 6, 0, 1, 1],
        [1180, x, y + 38, 0, 1.09, 0],
      ], 190);
    }
    if (level >= 3 && !K.lite) spin('o2-gr-seal', { x: r.x, y: r.top }, r.W, 870, { delay: 280, flat: 0.25, turn: 230, under: false });
    K.later(866, () => {
      o.onImpact?.();
      if (!K.layer) return;
      K.shake(5 + force * 6, 335); K.haptic('heavy');
      if (!K.lite) flashA(A, '#a7ffed', 0.27 + force * 0.3, 214);
      K.shockAt({ x: r.x, y: r.bottom }, GR.kind, { size: r.W * (0.82 + force * 0.43), flat: 0.28, dur: 475 });
    });
  });
  const grQhit = bossRun(iceQ(144), (S, o) => {
    const { d } = S;
    if (!d) return noTarget(o);
    sfx('ab', 'boss@gray:qhit');
    const h = d.h * 1.22;
    iceBeat('o2-gr-lance', h * 0.33, h, [
      [0, d.x - 44, d.y - h, -14, 0.7, 0, 0.7, 'ease-in'],
      [144, d.x - h * 0.11, d.y - h * 0.44, -14, 1, 1],
      [225, d.x - h * 0.09, d.y - h * 0.39, -14, 1, 1],
      [428, d.x, d.y - h * 0.13, -14, 0.6, 0],
    ]);
    grHit(S, o, 144, 1.12, (b) => {
      if (!K.lite) grow('o2-gr-shards', b.x, b.bottom, b.w * 1.55, b.h * 0.6, { up: 80, hold: 65, out: 172 });
    });
  });

  // ================================================================= таблицы
  const BOSS = {
    gray: { attack: grAttack, skill: grSkill, hit: grBig, cage: grCage, qhit: grQhit },
    kaeya: { attack: keAttack, skill: keSkill, hit: keBig, stun: keStun, gun: keGun, qhit: keQhit },
    kuzan: { attack: kzAttack, skill: kzSkill, taunt: kzTaunt, tsukuyomi: kzFreeze },
    douma: { attack: dmAttack, skill: dmSkill, hit: dmBig, shrine: dmShrine, qhit: dmQhit },
    doflamingo: { attack: dfAttack, skill: dfSkill, hit: dfBig, cage: dfCage, qhit: dfQhit },
    itachi: { attack: itAttack, skill: itSkill, hit: itBig, stun: itStun, tsukuyomi: itTsukuyomi },
    aizen: { attack: aiAttack, skill: aiSkill, taunt: aiTaunt, mirage: aiMirage, shatter: aiShatter },
    sukuna: { attack: skAttack, skill: skSkill, hit: skBig, shrine: skShrine, qhit: skQhit },
    muzan: { attack: mzAttack, skill: mzSkill, taunt: mzTaunt, regen: mzRegen },
    eren: { attack: erAttack, skill: erSkill, hit: erBig, rumbling: erRumbling, qhit: erQhit },
    aki: { attack: akAttack, skill: akSkill, hit: akBig, stun: akStun, gun: akGun, qhit: akQhit },
    garou: { attack: gaAttack, skill: gaSkill, hit: gaBig, stun: gaStun, adapt: gaAdapt },
    zeref: { attack: zrAttack, skill: zrSkill, taunt: zrTaunt, death: zrDeath, qhit: zrQhit },
  };
  // вставка навыка и приёма в его цветах; своего названия нет — на табличке имя и навык (приём), как было
  const cut = (L, move) => ({ skill: { ...L, title: () => '' }, [move]: { ...L, title: () => '' } });
  const LOOK = {
    gray: cut(GR, 'cage'),
    kaeya: cut(KE, 'gun'),
    kuzan: cut(KZ, 'tsukuyomi'),
    douma: cut(DM, 'shrine'),
    doflamingo: cut(DF, 'cage'), itachi: cut(IT, 'tsukuyomi'), aizen: cut(AI, 'mirage'), sukuna: cut(SKN, 'shrine'), muzan: cut(MZ, 'regen'),
    eren: cut(ER, 'rumbling'), aki: cut(AK, 'gun'), garou: cut(GA, 'adapt'), zeref: cut(ZR, 'death'),
  };
  const ART = {
    gray: grArt,
    kaeya: keArt,
    kuzan: kzArt,
    doflamingo: dfArt, itachi: itArt, aizen: aiArt, sukuna: skArt, muzan: mzArt, eren: erArt, aki: akArt, garou: gaArt, zeref: zrArt,
    douma: dmArt,
  };
  return { BOSS, LOOK, ART };
}
