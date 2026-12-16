// Анимации боя: удар «Позировать» по стилям, навыки четырёх ролей, сгустки Вдохновения, урон и лечение,
// выход на подиум, замена, уход с подиума, смена хода.
//
// Правило для телефонов: всё на Web Animations API и только transform/opacity (это считает видеокарта,
// страница не перерисовывается); картинки (свечение, звёзды, сердца, вспышки, луч софита, щит) рисуются
// один раз в canvas при первом бое; элементы эффектов живут меньше секунды и сами удаляются.
// Между действиями в бою не двигается ничего — телефон не греется, пока игрок думает.

import * as fx from '/fx.js';
import { softBlur } from '/bg-draw.js';
import { stretch } from '/anim-long.js';
import { sfx } from '/sound.js';
import { $t } from '/i18n.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const R = (a, b) => a + Math.random() * (b - a);
const haptic = (kind) => fx.haptic(kind); // слушается настройки «Вибрация»
const OUT = 'cubic-bezier(.16, 1, .3, 1)';
const IN = 'cubic-bezier(.5, 0, .75, 0)';
const SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';

// цвета: стили удара и роли навыков
export const COLOR = {
  elegant: '#f7c96c', bold: '#ff3d6e', cute: '#ff8fcb',
  star: '#ffd86b', icon: '#6fd8ff', muse: '#7cf0c4', rebel: '#b77bff',
  energy: '#ff5fa2', white: '#ffffff', grey: '#9a90a8',
  // приёмы королев в Испытаниях: печать Цунаде, разряды Йоруичи, поводок Макимы, сердце Хэнкок
  seal: '#b46bff', bolt: '#9fe8ff', leash: '#e0314f', love: '#ff4fa3',
  // приёмы боссов-злодеев (09.11.2026): нити Дофламинго, шаринган Итачи, морок Айзена, Гробница Сукуны, кровь Музана,
  // пыль Гула земли, выстрелы Аки, аура Гароу, чёрная магия Зерефа, вода «Отлива» Тартальи
  string: '#ff9fd9', tomoe: '#e8152f', mirage: '#9fe3ff', shrine: '#ff2a3d', blood: '#c01431',
  rumble: '#e3a160', gun: '#ffd35c', monster: '#9d6bff', death: '#7b3cff', tide: '#2fd3e0',
};
const BOSS_FX = ['string', 'tomoe', 'mirage', 'shrine', 'blood', 'rumble', 'gun', 'monster', 'death', 'tide'];

let layer = null;
let root = null;
let art = null;
const few = (n) => (fx.lite ? Math.max(1, Math.ceil(n / 2)) : n);

export function attach(battleRoot) {
  root = battleRoot;
  layer = battleRoot.querySelector('.bfx');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'bfx';
    layer.setAttribute('aria-hidden', 'true');
    battleRoot.append(layer);
  }
  prepareSprites(); // бой открыли раньше, чем начали рисовать заранее (вход сразу в начатый бой), — начинаем сейчас
  // полосы линий для вставок навыков — заранее и не в ходу боя: обычно они готовы ещё до первого боя (prepareCuts идёт
  // следом за очередью спрайтов после запуска игры); здесь — если бой открыли раньше, и только когда заставка и выход
  // бойцов уже прошли
  setTimeout(prepareCuts, CUTS_AFTER_MS);
}

// ---------------------------------------------------------------- картинки (один раз)
// Спрайты эффектов (~140 картинок PNG из canvas) рисуются один раз за сеанс. Все разом при открытии первого боя —
// это ~270 мс главного потока при ×4 CPU, рывок прямо в заставке «vs». Поэтому app.js после запуска зовёт
// prepareSprites: по одной картинке в свободное время. Бой открыли раньше, чем они дорисовались (вход сразу в начатый
// бой), — attach ничего не рисует разом (до 09.11.2026 рисовал всё оставшееся: длинная задача ~300 мс при ×4):
// очередь идёт дальше в свободное время, а спрайт, который эффекту нужен прямо сейчас, spr рисует сам — одну картинку.
// Картинки других модулей (battle-abilities.js — анимации способностей): модуль при загрузке отдаёт функцию, plan() зовёт
// её вместе со своими и передаёт те же инструменты рисования — так способности рисуются тем же языком, что и весь бой
const EXTRA = [];
export function addSprites(fn) { EXTRA.push(fn); }
let pending = null; // имя → как нарисовать (ещё не нарисованные)
let preparing = false;
const raw = {}; // крупный спрайт нарисован, но ссылка blob: ещё кодируется
let known = new Set(); // имена всех спрайтов из plan()
const keep = []; // картинки крупных спрайтов держим в памяти: первый показ в бою — без ожидания
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 32));
function drawSprite(name) {
  const p = pending.get(name);
  if (!p) return;
  pending.delete(name);
  const c = document.createElement('canvas');
  c.width = p.w; c.height = p.h;
  p.draw(c.getContext('2d'), p.w, p.h);
  // мелкие — строкой data: (как раньше); крупные (манга-набор попаданий, до 320 px) — ссылкой blob:: длинную строку
  // data: браузер разбирал бы заново у каждого элемента, а кодирование toBlob идёт не в главном потоке
  if (p.w * p.h <= 128 * 128 || !c.toBlob) { art[name] = c.toDataURL('image/png'); return; }
  raw[name] = c;
  c.toBlob((b) => {
    delete raw[name];
    if (!b) return;
    art[name] = URL.createObjectURL(b);
    const im = new Image(); im.src = art[name]; keep.push(im);
  });
}
export function prepareSprites() {
  plan();
  if (preparing) return;
  preparing = true;
  // Пока идёт полноэкранная сцена (открытие набора, выпадение карты), спрайты не рисуем — продолжим после неё.
  // Шаг — до 50 мс главного потока при ×4 CPU, а «свободное время» с тайм-аутом 1,5 с наступает и посреди сцены:
  // набор открыли в первые секунды после входа — и в его показ попадало по шагу каждые полторы секунды.
  // Спрайт, который бою нужен прямо сейчас, по-прежнему дорисовывает spriteUrl.
  // Ждём конца сцены по сигналу (fx.onSceneEnd, 20.11.2026), а не опросом: бой — тоже «сцена», и опрос раз в 0,5 с шёл
  // весь бой — два лишних пробуждения в секунду, пока игрок думает над ходом. Нет сигнала (старый fx.js) — опрос, как был.
  const step = () => {
    if (fx.sceneOn()) { if (fx.onSceneEnd) fx.onSceneEnd(() => idle(step)); else setTimeout(() => idle(step), 500); return; }
    const next = pending.keys().next(); if (next.done) { preparing = false; prepareCuts(); return; } drawSprite(next.value); idle(step);
  };
  idle(step);
}
// Шесть картинок вставок навыков Legendary и Mythic (cutStrip, cutM ниже). До 20.11.2026 все шесть рисовались разом через
// 1,2 с после открытия боя — в первом бою сеанса это попадало в заставку «vs»: одна задача главного потока на 0,58–0,64 с
// при ×4 CPU (снять готовый холст для кодирования — отдельная работа на каждый; замер с видеочипом), и заставка начиналась
// на столько же позже. Теперь — по одной и только когда главный поток свободен (requestIdleCallback без срока: в заставке и
// посреди эффектов он не срабатывает); нет его (iOS) — по одной раз в четверть секунды. Вставка понадобилась раньше —
// cutUrl / cutMNow рисуют нужную сами, как и раньше.
const CUTS_AFTER_MS = 4500; // заставка 2,05 с + посадка карт и выход бойцов 1,3 с + ауры капитанов
const CUT_JOBS = [() => cutStrip('legendary'), () => cutStrip('mythic'), () => cutM('rays'), () => cutM('speed'), () => cutM('ring'), () => cutM('rise')];
let cutsDone = 0, cutsBusy = false;
const calm = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn) : setTimeout(fn, 250));
function prepareCuts() {
  if (cutsBusy || cutsDone >= CUT_JOBS.length) return;
  cutsBusy = true;
  const step = () => {
    if (cutsDone >= CUT_JOBS.length) { cutsBusy = false; return; }
    try { CUT_JOBS[cutsDone](); } catch {}
    cutsDone++;
    calm(step);
  };
  calm(step);
}
// Картинки, которые нужны не каждому бою (приёмы Mythic — battle-own.js): описания добавляются, когда героиня вышла в
// бой, и рисуются в той же очереди в свободное время; нужна раньше — spriteUrl дорисует её сам. defs — { имя: make(…) }
// Описание может быть готовой картинкой — { url } (приёмы Mythic, версия 3, 19.11.2026: фоны и главные элементы нарисованы
// Nano Banana Pro, файлы visuals/own/<карта>/…): адрес — сразу, сама картинка грузится и раскодируется заранее (decode),
// чтобы в ходу боя первый показ не ждал файла
function define(defs) {
  plan();
  let added = false;
  for (const [name, d] of Object.entries(defs)) {
    if (known.has(name)) continue;
    known.add(name);
    if (d?.url) {
      art[name] = d.url;
      const im = new Image();
      im.decoding = 'async';
      im.src = d.url;
      im.decode?.().catch(() => {});
      keep.push(im);
      continue;
    }
    pending.set(name, d);
    added = true;
  }
  if (added) prepareSprites();
}
// адрес картинки спрайта; не нарисован — рисуем сейчас (одну); такого нет — мягкое белое свечение
function spriteUrl(name) {
  if (!art[name] && !raw[name]) drawSprite(name);
  if (art[name]) return art[name];
  if (raw[name]) return (art[name] = raw[name].toDataURL('image/png')); // нужен раньше, чем закодировался, — один раз строкой
  if (!art['glow-white']) drawSprite('glow-white');
  return art['glow-white'];
}
function plan() {
  if (art) return;
  art = {};
  const make = (w, h, draw) => ({ w, h, draw }); // только описание: рисует drawSprite
  const glow = (col) => make(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(0.22, col); r.addColorStop(0.55, col + '55'); r.addColorStop(1, col + '00');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
  const star = (col) => make(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    r.addColorStop(0, col + 'aa'); r.addColorStop(1, col + '00');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#fff';
    g.shadowColor = col; g.shadowBlur = 8;
    g.beginPath();
    g.moveTo(32, 2); g.quadraticCurveTo(35, 29, 62, 32); g.quadraticCurveTo(35, 35, 32, 62); g.quadraticCurveTo(29, 35, 2, 32); g.quadraticCurveTo(29, 29, 32, 2);
    g.fill();
  });
  const heartPath = new Path2D('M32 56C16 45 5 35 5 22C5 13 12 7 20 7C25.5 7 30 10 32 15C34 10 38.5 7 44 7C52 7 59 13 59 22C59 35 48 45 32 56Z');
  const heart = (col) => make(64, 64, (g) => {
    g.shadowColor = col; g.shadowBlur = 10;
    g.fillStyle = col; g.fill(heartPath);
    g.shadowBlur = 0;
    const r = g.createRadialGradient(24, 20, 0, 24, 20, 18);
    r.addColorStop(0, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fill(heartPath);
  });
  const ring = (col) => make(128, 128, (g) => {
    g.strokeStyle = col; g.lineWidth = 7; g.shadowColor = col; g.shadowBlur = 16;
    g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.stroke();
    g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2;
    g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.stroke();
  });
  const streak = (col) => make(256, 48, (g) => {
    g.setTransform(1, 0, 0, 0.17, 0, 24 - 24 * 0.17);
    const r = g.createRadialGradient(150, 24, 0, 150, 24, 128);
    r.addColorStop(0, '#fff'); r.addColorStop(0.18, col); r.addColorStop(0.6, col + '44'); r.addColorStop(1, col + '00');
    g.fillStyle = r; g.fillRect(0, 0, 256, 48 / 0.17);
  });
  const shard = (col) => make(32, 32, (g) => {
    g.shadowColor = col; g.shadowBlur = 6;
    g.fillStyle = col;
    g.beginPath(); g.moveTo(16, 2); g.lineTo(27, 22); g.lineTo(12, 30); g.lineTo(5, 14); g.closePath(); g.fill();
    g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.7)';
    g.beginPath(); g.moveTo(16, 4); g.lineTo(22, 16); g.lineTo(13, 13); g.closePath(); g.fill();
  });
  const note = (col) => make(48, 48, (g) => {
    g.shadowColor = col; g.shadowBlur = 8; g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 3.4;
    g.beginPath(); g.ellipse(16, 36, 8, 6, -0.4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(23, 34); g.lineTo(23, 8); g.quadraticCurveTo(32, 12, 38, 20); g.stroke();
  });
  const sp = {
    flash: make(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, '#fff'); r.addColorStop(0.2, 'rgba(255,255,255,.9)'); r.addColorStop(0.5, 'rgba(255,240,250,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineCap = 'round';
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, L = k % 2 ? 40 : 62;
        g.lineWidth = k % 2 ? 1.5 : 2.5;
        g.beginPath(); g.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10); g.lineTo(64 + Math.cos(a) * L, 64 + Math.sin(a) * L); g.stroke();
      }
    }),
    // луч софита: сверху узко, книзу шире и тусклее
    cone: make(200, 400, (g) => {
      const v = g.createLinearGradient(0, 0, 0, 400);
      v.addColorStop(0, 'rgba(255,248,225,.9)'); v.addColorStop(0.7, 'rgba(255,236,190,.28)'); v.addColorStop(1, 'rgba(255,236,190,0)');
      g.fillStyle = v;
      g.beginPath(); g.moveTo(84, 0); g.lineTo(116, 0); g.lineTo(200, 400); g.lineTo(0, 400); g.closePath(); g.fill();
      const h = g.createLinearGradient(0, 0, 200, 0);
      h.addColorStop(0, 'rgba(20,10,30,.9)'); h.addColorStop(0.25, 'rgba(20,10,30,0)'); h.addColorStop(0.75, 'rgba(20,10,30,0)'); h.addColorStop(1, 'rgba(20,10,30,.9)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = h; g.fillRect(0, 0, 200, 400);
    }),
    // шестигранный щит Иконы
    hex: make(200, 220, (g) => {
      const pts = Array.from({ length: 6 }, (_, k) => { const a = Math.PI / 6 + (k * Math.PI) / 3; return [100 + Math.cos(a) * 92, 110 + Math.sin(a) * 100]; });
      const path = new Path2D(); pts.forEach(([x, y], k) => (k ? path.lineTo(x, y) : path.moveTo(x, y))); path.closePath();
      const f = g.createLinearGradient(0, 0, 200, 220);
      f.addColorStop(0, 'rgba(160,235,255,.28)'); f.addColorStop(0.5, 'rgba(111,216,255,.08)'); f.addColorStop(1, 'rgba(160,235,255,.24)');
      g.fillStyle = f; g.fill(path);
      g.strokeStyle = COLOR.icon; g.lineWidth = 6; g.shadowColor = COLOR.icon; g.shadowBlur = 14; g.stroke(path);
      g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.6; g.stroke(path);
      g.strokeStyle = 'rgba(200,245,255,.35)'; g.lineWidth = 1;
      for (const [x, y] of pts) { g.beginPath(); g.moveTo(100, 110); g.lineTo(x, y); g.stroke(); }
    }),
    // «…» — неловкая пауза
    pause: make(112, 76, (g) => {
      g.fillStyle = '#fff'; g.strokeStyle = COLOR.rebel; g.lineWidth = 4; g.shadowColor = COLOR.rebel; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(24, 6); g.lineTo(88, 6); g.quadraticCurveTo(106, 6, 106, 26); g.lineTo(106, 36); g.quadraticCurveTo(106, 56, 88, 56);
      g.lineTo(46, 56); g.lineTo(28, 72); g.lineTo(32, 56); g.lineTo(24, 56); g.quadraticCurveTo(6, 56, 6, 36); g.lineTo(6, 26); g.quadraticCurveTo(6, 6, 24, 6); g.closePath();
      g.fill(); g.shadowBlur = 0; g.stroke();
      g.fillStyle = '#5b2a99';
      for (const x of [34, 56, 78]) { g.beginPath(); g.arc(x, 31, 6, 0, Math.PI * 2); g.fill(); }
    }),
    drop: make(32, 44, (g) => {
      const p = new Path2D('M16 3C16 3 4 20 4 29C4 36 9.5 41 16 41C22.5 41 28 36 28 29C28 20 16 3 16 3Z');
      g.fillStyle = '#9fe3ff'; g.shadowColor = '#bdf0ff'; g.shadowBlur = 6; g.fill(p);
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(11, 27, 3, 6, -0.3, 0, Math.PI * 2); g.fill();
    }),
  };
  for (const k of ['elegant', 'bold', 'cute', 'star', 'icon', 'muse', 'rebel', 'energy', 'white', 'grey', 'seal', 'bolt', 'leash', 'love', ...BOSS_FX]) {
    sp['glow-' + k] = glow(COLOR[k]);
    sp['ring-' + k] = ring(COLOR[k]);
  }
  for (const k of ['elegant', 'star', 'icon', 'muse', 'energy', 'white']) sp['star-' + k] = star(COLOR[k]);
  for (const k of ['cute', 'muse', 'energy', 'love']) sp['heart-' + k] = heart(COLOR[k]);
  for (const k of ['bold', 'star', 'rebel', 'icon', 'cute', 'elegant', 'bolt', 'love']) sp['streak-' + k] = streak(COLOR[k]);
  // приёмы королев: ромб печати, ворона (смотрит вправо, крыло поднято), перо, звено цепи, клинок, магический круг
  sp.seal = make(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, COLOR.seal + '99'); r.addColorStop(1, COLOR.seal + '00');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const d = new Path2D('M32 8L50 32L32 56L14 32Z');
    g.shadowColor = COLOR.seal; g.shadowBlur = 10; g.fillStyle = COLOR.seal; g.fill(d);
    g.shadowBlur = 0; g.fillStyle = '#f4e9ff'; g.fill(new Path2D('M32 18L42.5 32L32 46L21.5 32Z'));
    g.strokeStyle = '#160b2a'; g.lineWidth = 2; g.stroke(d);
  });
  sp.crow = make(64, 40, (g) => {
    const p = new Path2D('M4 20L14 17C20 16 24 17 28 18C24 10 18 5 12 2C22 4 32 10 38 17C44 15 50 13 54 15L62 18L54 20C50 25 40 28 28 27C20 26 14 24 4 20Z');
    g.shadowColor = '#b9a6ff'; g.shadowBlur = 8; g.fillStyle = '#120a1c'; g.fill(p);
    g.shadowBlur = 0; g.strokeStyle = '#c9b8ff'; g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke(p);
    g.fillStyle = '#ff4fa3'; g.beginPath(); g.arc(51, 16.5, 1.5, 0, Math.PI * 2); g.fill();
  });
  sp.feather = make(24, 48, (g) => {
    const p = new Path2D('M12 2C19 12 20 28 12 44C4 28 5 12 12 2Z');
    g.fillStyle = '#2a1640'; g.fill(p);
    g.strokeStyle = '#8a6bff'; g.lineWidth = 1.4; g.stroke(p);
    g.strokeStyle = '#b9a6ff'; g.lineWidth = 1; g.beginPath(); g.moveTo(12, 6); g.lineTo(12, 46); g.stroke();
  });
  // звено цепи плашмя (кольцо) и ребром (полоска): в цепи они чередуются
  sp.link = make(24, 14, (g) => {
    g.beginPath(); g.ellipse(12, 7, 9, 4.5, 0, 0, Math.PI * 2);
    g.strokeStyle = '#160b2a'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = COLOR.leash; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(255,225,230,.85)'; g.lineWidth = 1; g.beginPath(); g.ellipse(12, 6.2, 8, 3.4, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  });
  sp.linkside = make(24, 8, (g) => {
    const p = new Path2D('M4 4H20');
    g.lineCap = 'round';
    g.strokeStyle = '#160b2a'; g.lineWidth = 6; g.stroke(p);
    g.strokeStyle = '#a81f38'; g.lineWidth = 3.4; g.stroke(p);
    g.strokeStyle = 'rgba(255,215,222,.8)'; g.lineWidth = 1; g.stroke(new Path2D('M6 3.2H18'));
  });
  sp.blade = make(16, 80, (g) => {
    const p = new Path2D('M8 2L12 14L11 60L5 60L4 14Z');
    const f = g.createLinearGradient(0, 0, 16, 0);
    f.addColorStop(0, '#c9d2e6'); f.addColorStop(0.5, '#ffffff'); f.addColorStop(1, '#8e97ad');
    g.shadowColor = '#ffd0d0'; g.shadowBlur = 6; g.fillStyle = f; g.fill(p);
    g.shadowBlur = 0; g.strokeStyle = '#160b2a'; g.lineWidth = 1.2; g.stroke(p);
    g.fillStyle = '#ff5a5a'; g.fillRect(1, 60, 14, 4);
    g.fillStyle = '#5a2a2a'; g.fillRect(6, 64, 4, 14);
  });
  sp.circle = make(128, 128, (g) => {
    g.strokeStyle = '#ff5a5a'; g.shadowColor = '#ff5a5a'; g.shadowBlur = 8;
    g.lineWidth = 2.5; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.5; g.beginPath(); g.arc(64, 64, 48, 0, Math.PI * 2); g.stroke();
    g.shadowBlur = 0; g.strokeStyle = 'rgba(255,235,235,.9)'; g.lineWidth = 1.2;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, r0 = k % 2 ? 50 : 52;
      g.beginPath(); g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); g.stroke();
    }
    g.strokeStyle = '#ffb0b0'; g.lineWidth = 1.6; // шестиконечная звезда
    for (const off of [0, Math.PI / 3]) {
      g.beginPath();
      for (let k = 0; k <= 3; k++) { const a = off - Math.PI / 2 + (k * 2 * Math.PI) / 3; const x = 64 + Math.cos(a) * 46, y = 64 + Math.sin(a) * 46; if (k) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    }
  });
  for (const k of ['bold', 'rebel', 'grey', 'icon']) sp['shard-' + k] = shard(COLOR[k]);
  sp['note-muse'] = note(COLOR.muse);
  sp['note-cute'] = note(COLOR.cute);
  // манга-частицы красного и золотого ударов (09.11.2026): плоский цвет, контур тушью, блик — без размытого свечения,
  // как сердечки «Милой» и картинки навыков (свечение выглядело глянцевым «ИИ-стилем» рядом с ними)
  const INK = '#160b2a';
  sp['ink-bold'] = make(256, 28, (g) => { // линия скорости: толстая у хвоста, остриё к цели
    const p = new Path2D('M4 14C60 6 150 9 252 13C150 17 60 21 4 14Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 4; g.stroke(p);
    g.fillStyle = COLOR.bold; g.fill(p);
    g.fillStyle = '#ffd0d8'; g.fill(new Path2D('M40 12C110 9 170 10 236 12.6C170 12.4 110 12 40 12Z'));
  });
  sp['spark-elegant'] = make(48, 48, (g) => { // искра-четырёхлучник
    const p = new Path2D('M24 3C26 18 30 22 45 24C30 26 26 30 24 45C22 30 18 26 3 24C18 22 22 18 24 3Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 3; g.stroke(p);
    g.fillStyle = COLOR.elegant; g.fill(p);
    g.fillStyle = '#fff3d6'; g.fill(new Path2D('M24 10C25 19 27 21 33 24C27 23 25 21 24 10Z'));
  });
  sp['inkshard-bold'] = make(32, 32, (g) => { // осколок удара
    const p = new Path2D('M16 3L28 22L12 30L5 14Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 3; g.stroke(p);
    g.fillStyle = COLOR.bold; g.fill(p);
    g.fillStyle = '#ffd0d8'; g.fill(new Path2D('M16 7L22 17L14 14Z'));
  });
  // приёмы боссов-злодеев: шаринган, чёрная сфера, клуб пыли, капля крови, осколок зеркала, вспышка выстрела и пуля
  sp.tomoe = make(64, 64, (g) => { // красная радужка, кольцо, зрачок и три запятые
    g.fillStyle = COLOR.tomoe; g.beginPath(); g.arc(32, 32, 29, 0, Math.PI * 2); g.fill();
    g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
    g.lineWidth = 1.4; g.beginPath(); g.arc(32, 32, 17, 0, Math.PI * 2); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(32, 32, 6, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + (k * Math.PI * 2) / 3, x = 32 + Math.cos(a) * 17, y = 32 + Math.sin(a) * 17;
      g.beginPath(); g.arc(x, y, 4.4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(x + Math.cos(a + 1.6) * 4.3, y + Math.sin(a + 1.6) * 4.3);
      g.quadraticCurveTo(x + Math.cos(a + 0.5) * 11, y + Math.sin(a + 0.5) * 11, x + Math.cos(a - 0.6) * 4.4, y + Math.sin(a - 0.6) * 4.4); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(24, 22, 4, 2.6, -0.6, 0, Math.PI * 2); g.fill();
  });
  sp['orb-dark'] = make(64, 64, (g) => { // чёрная сфера с фиолетовой каймой
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#05010c'); r.addColorStop(0.5, '#12042a'); r.addColorStop(0.72, COLOR.death); r.addColorStop(1, COLOR.death + '00');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.4; g.beginPath(); g.arc(32, 32, 17, -2.5, -1.3); g.stroke();
  });
  sp.dust = make(64, 64, (g) => { // клуб пыли
    for (const [x, y, r] of [[22, 40, 19], [42, 36, 20], [32, 24, 16]]) {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(238,208,164,.9)'); rg.addColorStop(0.6, 'rgba(210,160,110,.45)'); rg.addColorStop(1, 'rgba(210,160,110,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    }
  });
  sp['drop-blood'] = make(32, 44, (g) => {
    const p = new Path2D('M16 3C16 3 4 20 4 29C4 36 9.5 41 16 41C22.5 41 28 36 28 29C28 20 16 3 16 3Z');
    g.fillStyle = COLOR.blood; g.shadowColor = '#ff3d55'; g.shadowBlur = 6; g.fill(p);
    g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(11, 27, 3, 6, -0.3, 0, Math.PI * 2); g.fill();
  });
  sp['shard-mirage'] = shard(COLOR.mirage);
  // сцены островов (stageTurn): лепесток, песчинка, полоса ветра с песком, снежинка, облачко, луч, неоновая полоса, сияние
  const petal = (col, ink) => make(36, 28, (g) => {
    const p = new Path2D('M3 14C8 4 22 1 33 9C30 12 30 16 33 19C22 27 8 24 3 14Z');
    g.fillStyle = col; g.fill(p); g.strokeStyle = ink; g.lineWidth = 1.6; g.stroke(p);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(13, 11, 6, 2.4, -0.3, 0, Math.PI * 2); g.fill();
  });
  sp['stage-petal'] = petal('#ffc6dc', '#9c4a72');
  sp['stage-rose'] = petal('#e8425e', '#5c1024');
  // арены боссов (вторая попытка, 15.11.2026): лепесток подсолнуха (Дофламинго), голубой ликорис (Мудзан),
  // перья — розовое (Дофламинго) и белое («Крылья свободы» Эрена), кленовый лист (Аки)
  sp['stage-sunpetal'] = petal('#ffd23a', '#8a5a00');
  sp['stage-lily'] = petal('#86aaff', '#1b2f7a');
  const plume = (col, ink, spine) => make(24, 48, (g) => {
    const p = new Path2D('M12 2C19 12 20 28 12 44C4 28 5 12 12 2Z');
    g.fillStyle = col; g.fill(p); g.strokeStyle = ink; g.lineWidth = 1.4; g.stroke(p);
    g.strokeStyle = spine; g.lineWidth = 1; g.beginPath(); g.moveTo(12, 6); g.lineTo(12, 46); g.stroke();
  });
  sp['stage-plume-pink'] = plume('#ff8fc4', '#7a1f4c', '#ffd2e8');
  sp['stage-plume-white'] = plume('#f7f7ff', '#3b3f5c', '#c9cde6');
  sp['stage-maple'] = make(36, 36, (g) => {
    const p = new Path2D('M18 2L21 9L27 6L25 13L33 12L28 18L31 21L23 22L24 28L19 25L18 31L17 25L12 28L13 22L5 21L8 18L3 12L11 13L9 6L15 9Z');
    g.fillStyle = '#ff8a2a'; g.fill(p); g.strokeStyle = '#7a2c06'; g.lineWidth = 1.4; g.lineJoin = 'round'; g.stroke(p);
    g.beginPath(); g.moveTo(18, 25); g.lineTo(18, 35); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(14, 13, 4, 2, -0.6, 0, Math.PI * 2); g.fill();
  });
  sp['stage-grain'] = make(16, 16, (g) => {
    const r = g.createRadialGradient(8, 8, 0, 8, 8, 8); r.addColorStop(0, '#fff2cf'); r.addColorStop(0.45, '#f0cf8acc'); r.addColorStop(1, '#f0cf8a00');
    g.fillStyle = r; g.fillRect(0, 0, 16, 16);
  });
  // арены Гароу (Луна) и Сукуны (его расширение), третий заход 15.11.2026: серая лунная пыль; разрез — тонкое белое веретено
  // с контуром тушью (Расщепление Гробницы зла режет всё вокруг)
  // Инферно (25.11.2026): искра от лавы — жёлтая сердцевина в рыжем свечении
  sp['stage-ember'] = make(16, 16, (g) => {
    const r = g.createRadialGradient(8, 8, 0, 8, 8, 8); r.addColorStop(0, '#fff6c2'); r.addColorStop(0.4, '#ff9a3ccc'); r.addColorStop(1, '#ff4a1a00');
    g.fillStyle = r; g.fillRect(0, 0, 16, 16);
  });
  // Атлантида (26.11.2026): пузырёк — тонкий светлый обод и блик
  sp['stage-bubble'] = make(24, 24, (g) => {
    g.beginPath(); g.arc(12, 12, 9.5, 0, Math.PI * 2); g.fillStyle = 'rgba(190,245,255,.14)'; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = 'rgba(228,255,255,.9)'; g.stroke();
    g.beginPath(); g.ellipse(8.4, 8.2, 2.6, 1.7, -0.7, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
  });
  sp['stage-moondust'] = make(16, 16, (g) => {
    const r = g.createRadialGradient(8, 8, 0, 8, 8, 8); r.addColorStop(0, '#f6f6fb'); r.addColorStop(0.45, '#c9cbdacc'); r.addColorStop(1, '#c9cbda00');
    g.fillStyle = r; g.fillRect(0, 0, 16, 16);
  });
  sp['stage-slash'] = make(160, 12, (g) => {
    const p = new Path2D('M2 6L80 2.6L158 6L80 9.4Z');
    g.fillStyle = 'rgba(255,255,255,.95)'; g.fill(p); g.strokeStyle = 'rgba(22,11,42,.6)'; g.lineWidth = 1; g.stroke(p);
  });
  sp['stage-sand'] = make(256, 64, (g) => {
    g.setTransform(1, 0, 0, 0.25, 0, 32 - 32 * 0.25);
    const r = g.createRadialGradient(128, 32, 0, 128, 32, 128); r.addColorStop(0, '#f6dca2aa'); r.addColorStop(0.5, '#e9c47f55'); r.addColorStop(1, '#e9c47f00');
    g.fillStyle = r; g.fillRect(0, 0, 256, 64 / 0.25);
  });
  sp['stage-snow'] = make(20, 20, (g) => {
    const r = g.createRadialGradient(10, 10, 0, 10, 10, 10); r.addColorStop(0, '#ffffff'); r.addColorStop(0.35, '#eaf6ffdd'); r.addColorStop(1, '#eaf6ff00');
    g.fillStyle = r; g.fillRect(0, 0, 20, 20);
  });
  sp['stage-cloud'] = make(200, 96, (g) => {
    const puffs = [[52, 62, 30], [86, 46, 36], [124, 50, 32], [152, 64, 26], [100, 70, 30]];
    g.fillStyle = 'rgba(255,255,255,.9)';
    for (const [x, y, r] of puffs) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(190,210,235,.5)'; g.fillRect(30, 74, 140, 12);
  });
  sp['stage-ray'] = make(96, 360, (g) => {
    const l = g.createLinearGradient(0, 0, 0, 360); l.addColorStop(0, '#fff3c4cc'); l.addColorStop(0.6, '#ffd77a44'); l.addColorStop(1, '#ffd77a00');
    g.fillStyle = l; g.beginPath(); g.moveTo(38, 0); g.lineTo(58, 0); g.lineTo(96, 360); g.lineTo(0, 360); g.closePath(); g.fill();
  });
  const neonBar = (col) => make(256, 24, (g) => {
    const l = g.createLinearGradient(0, 0, 256, 0); l.addColorStop(0, col + '00'); l.addColorStop(0.2, col); l.addColorStop(0.8, col); l.addColorStop(1, col + '00');
    g.shadowColor = col; g.shadowBlur = 10; g.fillStyle = l; g.fillRect(0, 9, 256, 6);
    g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(40, 11, 176, 2);
  });
  sp['stage-neon-c'] = neonBar('#5ff3ff');
  sp['stage-neon-p'] = neonBar('#ff5fc8');
  sp['stage-aurora'] = make(256, 96, (g) => {
    g.setTransform(1, 0, 0, 0.4, 0, 48 - 48 * 0.4);
    const r = g.createRadialGradient(128, 48, 0, 128, 48, 128); r.addColorStop(0, '#9dffcb88'); r.addColorStop(0.5, '#4fe0a044'); r.addColorStop(1, '#4fe0a000');
    g.fillStyle = r; g.fillRect(0, 0, 256, 96 / 0.4);
  });
  sp['star-gun'] = star(COLOR.gun);
  sp['streak-gun'] = streak(COLOR.gun);
  sp['streak-tide'] = streak(COLOR.tide);

  // ---- манга-набор попаданий и навыков (11.11.2026, «сочно и детализированно, не деревянно») ----
  // Деталь берётся не числом элементов (каждый спрайт в бою пересчитывается в каждом кадре), а картинкой: «взрыв-ёж»,
  // линии удара кольцом, растр точками, ударное кольцо, россыпь осколков, пыль, вспышка камеры, круг навыка, трещины —
  // каждая нарисована один раз (контур тушью, плоский цвет, блик) и двигается одним элементом. Зерно случайности своё:
  // картинки одинаковы от запуска к запуску.
  const rng = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const mix = (a, b, t) => {
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const A = p(a), Z = p(b);
    return '#' + A.map((v, i) => Math.round(v + (Z[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  // мелкие фигуры в рамке 24×24 вокруг нуля
  const SH = {
    spark: 'M0 -12C1.6 -3 3 -1.6 12 0C3 1.6 1.6 3 0 12C-1.6 3 -3 1.6 -12 0C-3 -1.6 -1.6 -3 0 -12Z',
    shard: 'M1 -12L9 3L-3 12L-9 -3Z',
    heart: 'M0 10.5C-8 4 -12 -0.5 -12 -5.5C-12 -9.5 -9 -12 -5.8 -12C-3.2 -12 -1 -10.4 0 -8C1 -10.4 3.2 -12 5.8 -12C9 -12 12 -9.5 12 -5.5C12 -0.5 8 4 0 10.5Z',
    star: 'M0 -12L3.5 -4.8L11.4 -3.7L5.7 1.8L7.1 9.7L0 6L-7.1 9.7L-5.7 1.8L-11.4 -3.7L-3.5 -4.8Z',
    drop: 'M0 -12C5 -4 8 0 8 4.5C8 9 4.4 12 0 12C-4.4 12 -8 9 -8 4.5C-8 0 -5 -4 0 -12Z',
    diamond: 'M0 -12L8 0L0 12L-8 0Z',
    plus: 'M-4 -12H4V-4H12V4H4V12H-4V4H-12V-4H-4Z',
  };
  const bit = (g, shape, x, y, s, rot, fill, light) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s / 24, s / 24);
    let p;
    if (shape === 'dot') { p = new Path2D(); p.arc(0, 0, 4.6, 0, 6.3); } else p = new Path2D(SH[shape]);
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 120 / s; g.stroke(p);
    g.fillStyle = fill; g.fill(p);
    if (shape !== 'dot' && light) { g.translate(-2.5, -3.5); g.scale(0.44, 0.44); g.fillStyle = light; g.fill(p); }
    g.restore();
  };
  // «взрыв-ёж»: цветные шипы с растром, внутри белые; big — длинные неровные шипы («Ослепительно», последний удар)
  const pow = (col, spikes, seed, big) => make(320, 320, (g) => {
    const rnd = rng(seed), c = 160;
    const burstPath = (r0, r1, jit) => {
      const p = new Path2D(), n = spikes * 2;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + (rnd() - 0.5) * jit, r = k % 2 ? r0 : r1 * (1 - rnd() * (big ? 0.32 : 0.18));
        const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r;
        if (k) p.lineTo(x, y); else p.moveTo(x, y);
      }
      p.closePath();
      return p;
    };
    g.lineJoin = 'round';
    const outer = burstPath(big ? 68 : 78, 148, 0.16);
    g.strokeStyle = INK; g.lineWidth = 10; g.stroke(outer);
    g.fillStyle = col; g.fill(outer);
    g.save(); g.clip(outer); g.fillStyle = mix(col, '#ffffff', 0.5);
    for (let row = 0, y = 4; y < 320; y += 11.3, row++) {
      for (let x = (row % 2 ? 6.5 : 0) + 4; x < 320; x += 13) {
        const d = Math.hypot(x - c, y - c) / 150;
        if (d < 0.4 || d > 1) continue;
        g.beginPath(); g.arc(x, y, 1.2 + (1 - d) * 4.4, 0, 6.3); g.fill();
      }
    }
    g.restore();
    const inner = burstPath(big ? 42 : 50, 104, 0.2);
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke(inner);
    g.fillStyle = '#fff'; g.fill(inner);
  });
  // линии удара кольцом: клинья остриём к центру, белые и цветные, в контуре тушью
  const lines = (col, seed) => make(320, 320, (g) => {
    const rnd = rng(seed), c = 160, n = 34;
    const wedge = (a, r0, r1, w) => {
      g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      g.lineTo(c + Math.cos(a - w) * r1, c + Math.sin(a - w) * r1); g.lineTo(c + Math.cos(a + w) * r1, c + Math.sin(a + w) * r1);
      g.closePath(); g.fill();
    };
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.14, r0 = 62 + rnd() * 46, r1 = 120 + rnd() * 36, w = 0.014 + rnd() * 0.022;
      g.fillStyle = INK; wedge(a, r0 - 7, r1 + 2, w + 0.016);
      g.fillStyle = k % 3 === 1 ? col : '#fff'; wedge(a, r0, r1, w);
    }
  });
  // растр: точки тем крупнее, чем ближе к центру (скринтон вместо размытого свечения)
  const ht = (col) => make(192, 192, (g) => {
    g.fillStyle = col;
    for (let row = 0, y = 5; y < 192; y += 10.4, row++) {
      for (let x = (row % 2 ? 6 : 0) + 5; x < 192; x += 12) {
        const d = Math.hypot(x - 96, y - 96) / 94;
        if (d >= 1) continue;
        g.beginPath(); g.arc(x, y, Math.max(0.6, (1 - d) ** 0.5 * 6.4), 0, 6.3); g.fill();
      }
    }
  });
  // ударное кольцо: цвет в двойном контуре тушью, белые блики-дуги
  const shock = (col) => make(256, 256, (g) => {
    const circ = (r, w, s) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.arc(128, 128, r, 0, 6.3); g.stroke(); };
    circ(108, 17, INK); circ(108, 10, col);
    g.strokeStyle = '#fff'; g.lineWidth = 3.4; g.lineCap = 'round';
    for (const [a0, a1] of [[-2.6, -1.5], [-0.9, -0.2], [0.8, 1.7], [2.5, 3.0]]) { g.beginPath(); g.arc(128, 128, 105.5, a0, a1); g.stroke(); }
  });
  // россыпь осколков кольцом — одна картинка вместо десятка летящих частиц; два слоя (a, b) дают глубину
  const debris = (shapes, col, seed, n = 18) => make(320, 320, (g) => {
    const rnd = rng(seed), light = mix(col, '#ffffff', 0.6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.6, r = 56 + rnd() * 86, s = 11 + rnd() * 13;
      bit(g, shapes[k % shapes.length], 160 + Math.cos(a) * r, 160 + Math.sin(a) * r, s, a + Math.PI / 2 + (rnd() - 0.5), k % 4 === 3 ? '#fff' : col, light);
    }
  });
  // столбик поднимающихся значков (ноты и плюсы лечения, звёзды софита)
  const rise = (shapes, col, seed) => make(200, 300, (g) => {
    const rnd = rng(seed), light = mix(col, '#ffffff', 0.6);
    for (let k = 0; k < 13; k++) bit(g, shapes[k % shapes.length], 20 + rnd() * 160, 20 + ((k + rnd() * 0.8) / 13) * 258, 13 + rnd() * 16, (rnd() - 0.5) * 0.8, k % 3 === 2 ? '#fff' : col, light);
  });
  // круг навыка за картой: два кольца, насечки, восьмиконечная звезда из двух квадратов, искры
  const halo = (col) => make(320, 320, (g) => {
    const c = 160, pale = mix(col, '#ffffff', 0.55);
    const circ = (r, w, s) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.arc(c, c, r, 0, 6.3); g.stroke(); };
    g.lineCap = 'round'; g.lineJoin = 'round';
    circ(146, 9, INK); circ(146, 5, col); circ(121, 6, INK); circ(121, 2.6, pale);
    for (const [w, s] of [[5, INK], [2, pale]]) {
      g.strokeStyle = s; g.lineWidth = w;
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2, r0 = k % 3 ? 130 : 126;
        g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * 138, c + Math.sin(a) * 138); g.stroke();
      }
    }
    for (const off of [0, Math.PI / 4]) {
      const p = new Path2D();
      for (let k = 0; k < 4; k++) { const a = off + (k * Math.PI) / 2, x = c + Math.cos(a) * 119, y = c + Math.sin(a) * 119; if (k) p.lineTo(x, y); else p.moveTo(x, y); }
      p.closePath();
      g.strokeStyle = INK; g.lineWidth = 6; g.stroke(p); g.strokeStyle = col; g.lineWidth = 2.6; g.stroke(p);
    }
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; bit(g, 'spark', c + Math.cos(a) * 133.5, c + Math.sin(a) * 133.5, k % 2 ? 17 : 24, a, '#fff', null); }
  });
  // линия скорости тушью своего цвета: толстая у хвоста, остриё к цели
  const inkLine = (col) => make(256, 28, (g) => {
    const p = new Path2D('M4 14C60 6 150 9 252 13C150 17 60 21 4 14Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 4; g.stroke(p);
    g.fillStyle = col; g.fill(p);
    g.fillStyle = mix(col, '#ffffff', 0.72); g.fill(new Path2D('M40 12C110 9 170 10 236 12.6C170 12.4 110 12 40 12Z'));
  });
  const inkHeart = (col) => make(64, 64, (g) => {
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 5; g.stroke(heartPath);
    g.fillStyle = col; g.fill(heartPath);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(21, 20, 7, 4, -0.6, 0, 6.3); g.fill();
  });
  const inkNote = (col) => make(48, 56, (g) => {
    const stem = new Path2D('M25 42V10C31 13 38 18 41 26');
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 9; g.stroke(stem);
    g.beginPath(); g.ellipse(16, 43, 9.5, 7, -0.4, 0, 6.3); g.fillStyle = INK; g.fill(); g.lineWidth = 4; g.stroke();
    g.strokeStyle = col; g.lineWidth = 4.4; g.stroke(stem);
    g.beginPath(); g.ellipse(16, 43, 8, 5.6, -0.4, 0, 6.3); g.fillStyle = col; g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(13, 41, 3, 1.6, -0.4, 0, 6.3); g.fill();
  });
  const HITS = { elegant: ['spark', 'dot', 'diamond'], bold: ['shard', 'drop', 'dot'], cute: ['heart', 'dot', 'spark'], star: ['star', 'spark', 'dot'],
    rebel: ['shard', 'diamond', 'dot'], white: ['spark', 'dot', 'diamond'] };
  const colOf = (k) => (k === 'white' ? '#e6d8ff' : COLOR[k]);
  Object.keys(HITS).forEach((k, i) => {
    sp['pow-' + k] = pow(colOf(k), 11, 11 + i * 7, false);
    sp['powx-' + k] = pow(colOf(k), 15, 29 + i * 5, true);
    sp['lines-' + k] = lines(colOf(k), 3 + i * 13);
    sp[`debris-${k}-a`] = debris(HITS[k], colOf(k), 5 + i * 17);
    sp[`debris-${k}-b`] = debris([...HITS[k]].reverse(), colOf(k), 41 + i * 3, 14);
  });
  for (const [k, shapes] of [['grey', ['shard', 'dot']], ['energy', ['diamond', 'spark']], ['muse', ['plus', 'spark', 'heart']], ['icon', ['diamond', 'shard']]]) {
    sp[`debris-${k}-a`] = debris(shapes, COLOR[k], 61 + k.length * 9, 16);
    sp['lines-' + k] = lines(COLOR[k], 71 + k.length * 5);
  }
  for (const k of ['elegant', 'bold', 'cute', 'star', 'rebel', 'muse', 'icon', 'energy', 'white']) {
    sp['ht-' + k] = ht(colOf(k));
    sp['shock-' + k] = shock(colOf(k));
  }
  for (const k of ['star', 'rebel', 'muse', 'icon']) sp['halo-' + k] = halo(COLOR[k]);
  sp['rise-muse'] = rise(['plus', 'heart', 'spark'], COLOR.muse, 19);
  sp['rise-star'] = rise(['star', 'spark', 'star', 'dot'], COLOR.star, 23);
  for (const k of ['icon', 'star', 'rebel']) sp['ink-' + k] = inkLine(COLOR[k]);
  for (const k of ['muse', 'cute']) { sp['iheart-' + k] = inkHeart(COLOR[k]); sp['inote-' + k] = inkNote(COLOR[k]); }
  // клуб пыли в манге: облачко с контуром и двумя завитками
  sp.puff = make(128, 96, (g) => {
    const p = new Path2D('M14 76C3 76 1 60 13 56C8 41 24 30 37 38C42 19 70 16 77 35C92 24 113 35 108 53C124 54 126 76 110 76Z');
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 5; g.stroke(p);
    g.fillStyle = '#fff6e6'; g.fill(p);
    g.strokeStyle = '#cdb69a'; g.lineWidth = 3;
    g.stroke(new Path2D('M30 60C38 51 50 54 52 63')); g.stroke(new Path2D('M72 54C80 46 94 50 94 60'));
  });
  // вспышка камеры: восьмилучевая звезда
  sp.flare = make(128, 128, (g) => {
    const p = new Path2D();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, r = k % 2 ? 13 : k % 4 ? 36 : 60, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
      if (k) p.lineTo(x, y); else p.moveTo(x, y);
    }
    p.closePath();
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 5; g.stroke(p);
    g.fillStyle = '#fff'; g.fill(p);
    g.fillStyle = '#fff1b0'; g.beginPath(); g.arc(64, 64, 9, 0, 6.3); g.fill();
  });
  // сгусток Вдохновения: гранёный кристалл с хвостом (летит кристаллом вперёд)
  sp['orb-energy'] = make(144, 56, (g) => {
    g.lineJoin = 'round';
    const tail = new Path2D('M92 28C66 12 34 20 6 28C34 36 66 44 92 28Z');
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke(tail);
    g.fillStyle = '#ffb3d6'; g.fill(tail);
    g.fillStyle = '#fff'; g.fill(new Path2D('M88 28C66 21 44 24 24 28C44 30 66 33 88 28Z'));
    const gem = new Path2D('M112 6L136 28L112 50L88 28Z');
    g.stroke(gem);
    g.fillStyle = COLOR.energy; g.fill(gem);
    g.fillStyle = '#ffd0e6'; g.fill(new Path2D('M112 6L136 28L112 28Z'));
    g.fillStyle = '#c42a76'; g.fill(new Path2D('M112 50L88 28L112 28Z'));
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(121, 19, 5, 2.4, 0.75, 0, 6.3); g.fill();
  });
  // трещины по карте (уход с подиума): ломаные от точки удара, тушь и белая середина
  sp.crack = make(200, 300, (g) => {
    const rnd = rng(77), cx = 104, cy = 128, paths = [];
    for (let k = 0; k < 7; k++) {
      let a = (k / 7) * Math.PI * 2 + (rnd() - 0.5) * 0.5, x = cx, y = cy;
      const p = new Path2D(); p.moveTo(x, y);
      const segs = 4 + Math.floor(rnd() * 3);
      for (let i = 0; i < segs; i++) {
        a += (rnd() - 0.5) * 0.9;
        const L = 22 + rnd() * 34;
        x += Math.cos(a) * L; y += Math.sin(a) * L * 1.3; p.lineTo(x, y);
        if (i === 1) { const b = a + (rnd() < 0.5 ? 0.8 : -0.8); p.lineTo(x + Math.cos(b) * 26, y + Math.sin(b) * 30); p.moveTo(x, y); }
      }
      paths.push(p);
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const p of paths) { g.strokeStyle = INK; g.lineWidth = 6; g.stroke(p); }
    for (const p of paths) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(p); }
    const chip = new Path2D(`M${cx - 12} ${cy - 4}L${cx + 2} ${cy - 14}L${cx + 13} ${cy + 3}L${cx - 2} ${cy + 12}Z`);
    g.strokeStyle = INK; g.lineWidth = 3; g.stroke(chip); g.fillStyle = '#fff'; g.fill(chip);
  });

  for (const f of EXTRA) f(sp, { make, INK, mix, rng, bit, pow, lines, ht, shock, debris, SH });
  // сначала рисуется то, что нужно первому же удару (взрыв, линии, кольцо, россыпь, растр), остальное — следом
  known = new Set(Object.keys(sp));
  const urgent = Object.keys(sp).filter((k) => /^(pow|powx|lines|shock|debris|ht)-/.test(k) || k === 'puff');
  pending = new Map([...urgent.map((k) => [k, sp[k]]), ...Object.entries(sp).filter(([k]) => !urgent.includes(k))]);
  // удары — картинки в манге (tools/prompts/attack-fx.json): сердце Милой, с 10.11.2026 поцелуй Дерзкой и бабочка Элегантной
  // (до этого — красный росчерк и золотая лента)
  for (const style of ['elegant', 'bold', 'cute']) {
    const image = new Image();
    const src = `/visuals/attack-${style}.webp?v=3`;
    image.onload = () => { art['attack-' + style] = src; };
    image.src = src;
  }
  // способности ролей (нарисованы в Codex): пока картинка не загрузилась, играет спрайт из canvas
  for (const name of ['star-comet', 'star-burst', 'rebel-glitch', 'rebel-pause', 'muse-heart', 'icon-shield', 'aura-halo']) {
    const image = new Image();
    const src = `/visuals/skills/${name}.${name === 'icon-shield' || name === 'aura-halo' ? 'svg' : 'webp'}`; // щит и аура — векторы: стоят точно вокруг карты
    image.onload = () => { art['skill-' + name] = src; };
    image.src = src;
  }
}

// ---------------------------------------------------------------- основа
const box = (el) => {
  const card = el?.querySelector?.('.card') || el;
  const r = card.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
};
const pos = (x, y, extra = '') => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${extra}`;

function spr(name, size, { w, h, cls = '' } = {}) {
  const el = document.createElement('i');
  el.className = 'bfx-s ' + cls;
  el.dataset.sprite = name;
  const W = w || size, Ht = h || size;
  el.style.cssText = `width:${W}px;height:${Ht}px;margin:${-Ht / 2}px 0 0 ${-W / 2}px;background-image:url(${spriteUrl(name)})`;
  layer.append(el);
  return el;
}
// спрайт ЗА картами (слой сцены .b-scene): круг навыка, растр за атакующей — карты его перекрывают, арт не засвечен
function sprUnder(name, size, opt) {
  const el = spr(name, size, opt);
  root?.querySelector('.b-scene')?.append(el);
  return el;
}
// Разовая анимация спрайта: доиграла — элемент убран.
// С 20.11.2026 (нагрев, docs/perf-2026-11-20.md, «Третья часть») частица, которая к концу прозрачна, ведётся «длинной»
// анимацией (anim-long.js, stretch): до прежнего конца значения в каждый момент те же, дальше она невидимо стоит, а
// убирает её общая уборка (sweep) — пачкой, раз в SWEEP_MS. Так у частиц пропадают «окна концовок»: последние ~40 мс
// каждой конечной анимации браузер считает на главном потоке каждый кадр, а её уборка — ещё кадр со стилями и слоями;
// у пачки частиц с разной длительностью это сливалось в сплошную работу. Что переписать точно нельзя (конец виден,
// повторы, ступени…) — ведётся как раньше. Перед удалением анимация отменяется: анимацию на убранном элементе Chrome
// считал бы на главном потоке каждый кадр до её конца.
// Уборка реже — меньше кадров, но невидимые частицы дольше держат свои слои (подбор периода на шести тяжёлых сценах:
// раз в 0,3 с — минус 11% работы главного потока, 0,7–1,2 с — минус 12–15%, 2 с — минус 7%). Итог на окончательном коде:
// ход соперника в настоящем бою −19%, обычные удары и навыки −17…−41%, показ способностей −7% (×4 CPU, 60 кадров).
const LINGER_MS = 4000; // на сколько длиннее анимация: уборка приходит гораздо раньше, до своего конца она не доходит
const SWEEP_MS = 900;
const lingering = []; // { el, a, end } — частицы на длинном ведении; end — прежний конец в часах анимации
const longEl = new WeakMap(); // элемент → его запись (второй play на том же элементе — ниже)
const plain = new WeakSet(); // элементы, которым длинное ведение больше не положено
let sweepT = 0;
function sweep() {
  sweepT = 0;
  let keep = 0;
  for (let i = 0; i < lingering.length; i++) {
    const x = lingering[i];
    let t = null;
    try { t = x.a.currentTime; } catch {}
    if (t === null || t >= x.end || !x.el.isConnected) { try { x.a.cancel(); } catch {} x.el.remove(); } else lingering[keep++] = x;
  }
  lingering.length = keep;
  if (keep) sweepT = setTimeout(sweep, SWEEP_MS);
}
function play(el, frames, opts) {
  const o = { fill: 'both', easing: OUT, ...opts };
  // Второй play на элементе, который уже ведётся длинной анимацией (в эффектах боя такого нет — на случай новых): прежнее
  // правило «первая доигравшая убирает элемент» соблюдается точно — пустая анимация кончается в прежний конец первой
  const first = longEl.get(el);
  if (first) {
    longEl.delete(el); plain.add(el);
    const g = el.animate([], { duration: Math.max(1, first.end - (first.a.currentTime ?? first.end)) });
    const drop = () => el.remove();
    g.finished.then(drop, drop);
  }
  let long = null, a = null;
  // Длинное ведение — только в верхнем слое эффектов (.bfx): выше него в бою лишь слой эмоций. Частица слоя за картами
  // (.b-scene: круг навыка, растр за атакующей, эффекты арены, фоны приёмов Mythic) или внутри карты убирается по-старому,
  // в миг своего конца: пока под картами числится частица с бегущей анимацией, пусть и невидимая, браузер держит карты и
  // таблички над ней отдельными слоями — дольше прежнего. Покадровая сверка 20.11.2026 с такими частицами на длинном
  // ведении дала лишнее отличие (первый кадр полосы вставки после сцены с частицами за картами), без них его нет.
  // Переписать не вышло или браузер не принял переписанное — тоже по-старому: эффект не должен упасть из-за экономии
  if (!plain.has(el) && layer?.contains(el)) { try { long = stretch(frames, o, LINGER_MS); if (long) a = el.animate(long.frames, long.opts); } catch { a = null; } }
  if (!a) {
    a = el.animate(frames, o);
    const done = () => el.remove();
    a.finished.then(done, done);
    return a;
  }
  const x = { el, a, end: long.end };
  lingering.push(x);
  longEl.set(el, x);
  if (!sweepT) sweepT = setTimeout(sweep, SWEEP_MS);
  return a;
}
// Анимация живого элемента (карты): без удаления, с возвратом в покой.
// Если на элементе ещё бежит анимация того же свойства, Chrome ведёт новую на главном потоке до самого конца (замер
// 11.11.2026: «у цели есть несовместимые анимации»), а в каждом таком кадре пересчитываются все спрайты эффекта —
// в показе навыков так шло 5,2 с из 30. Обычный случай — поза навыка (1,3 с) ещё не кончилась, а карта уже пошла
// в атаку. Прежнюю анимацию отменяем, когда новая её всё равно целиком закрывает: те же свойства в каждом кадре, без
// задержки, прежняя кончается не позже новой и после конца ничего не держит (fill). На вид ничего не меняется:
// при обычном сложении анимаций верхняя и так заменяет нижнюю. Не закрывает — оставляем как было.
const moving = new WeakMap(); // элемент → его ещё бегущие анимации move: [{ a, props }]
function move(el, frames, opts) {
  if (!el) return null;
  const o = { easing: OUT, ...opts };
  const props = new Set();
  for (const f of frames) for (const k in f) if (k !== 'offset' && k !== 'easing' && k !== 'composite') props.add(k);
  let list = moving.get(el);
  if (list) {
    list = list.filter((x) => x.a.playState === 'running');
    if (list.length && !o.delay && [...props].every((k) => frames.every((f) => k in f))) {
      for (const x of list) {
        const t = x.a.effect.getComputedTiming();
        const left = t.endTime - (x.a.currentTime ?? 0);
        if (left <= o.duration && (t.fill === 'none' || t.fill === 'backwards') && [...x.props].every((k) => props.has(k))) x.a.cancel();
      }
      list = list.filter((x) => x.a.playState === 'running');
    }
  }
  const a = el.animate(frames, o);
  (list ||= []).push({ a, props });
  moving.set(el, list);
  return a;
}
// таймер эффекта. До 21.11.2026 здесь была и скорость боя ×2 (setSpeed: Element.animate подменялся, playbackRate = 2, таймеры
// вдвое короче) — «Бой ×2» убран целиком по слову хозяина игры: «давай уберем 2х бой полностью»
const later = (ms, fn) => setTimeout(fn, ms);
// точки квадратичной кривой a → b с выгибом h (поперёк направления)
function arc(a, b, h, n = 5) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
  const cx = (a.x + b.x) / 2 - (dy / L) * h, cy = (a.y + b.y) / 2 + (dx / L) * h;
  return Array.from({ length: n }, (_, k) => {
    const t = k / (n - 1), u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y };
  });
}

// контрольная точка той же дуги — для SVG-ленты
function ctrl(a, b, h) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
  return { x: (a.x + b.x) / 2 - (dy / L) * h, y: (a.y + b.y) / 2 + (dx / L) * h };
}
// лента по дуге: рисуется за летящей искрой и гаснет (маленький SVG-путь, меньше полсекунды)
function ribbon(a, b, h, color, dur, delay, ink = false) {
  const c = ctrl(a, b, h);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bfx-svg');
  const d = `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  // ink — манга: контур тушью и плоский цвет (золотой удар); иначе — светящаяся полоса со светлой серединой
  svg.innerHTML = ink ? `<path d="${d}" pathLength="1" class="ri"/><path d="${d}" pathLength="1" class="rk" style="stroke:${color}"/>`
    : `<path d="${d}" pathLength="1" class="rg" style="stroke:${color}"/><path d="${d}" pathLength="1" class="rc"/>`;
  layer.append(svg);
  for (const p of svg.querySelectorAll('path')) p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay, fill: 'both', easing: 'cubic-bezier(.4,0,.6,1)' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: dur + 380, delay, easing: 'ease-in' });
}

// разлёт частиц из точки
function burst(at, name, n, { dist = [40, 90], size = [10, 18], dur = 600, spin = true, up = 0 } = {}) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R(-0.35, 0.35), d = R(...dist), s = R(...size);
    const el = spr(name, s);
    const r0 = spin ? R(-40, 40) : 0, r1 = spin ? r0 + R(-160, 160) : 0;
    play(el, [
      { transform: pos(at.x, at.y, `rotate(${r0}deg) scale(.4)`), opacity: 1 },
      { transform: pos(at.x + Math.cos(a) * d * 0.7, at.y + Math.sin(a) * d * 0.7 - up * 0.6, `rotate(${(r0 + r1) / 2}deg) scale(1)`), opacity: 1, offset: 0.45 },
      { transform: pos(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d - up, `rotate(${r1}deg) scale(.5)`), opacity: 0 },
    ], { duration: dur * R(0.85, 1.15) });
  }
}
// Разлёт при попадании обычной атаки: от точки удара разлетаются маленькие копии самого удара — бабочки (головой
// вперёд, машут крыльями), поцелуи, сердечки — вперемешку с искрами своего цвета. Это те же плавные анимации спрайтов,
// что и весь бой, и столько же элементов, сколько было у прежних частиц.
// 10.11.2026 здесь полдня стоял покадровый лист из ролика (12 кадров за полсекунды): богаче, но шёл рывками —
// «просадка фпс в момент взрыва», «не плавно». Убран; как он делался — tools/prompts/motion.md.
const MINI = { elegant: { w: 0.9, h: 1, spark: 'spark-elegant' }, bold: { w: 1, h: 0.75, spark: 'inkshard-bold' }, cute: { w: 1, h: 1, spark: 'heart-cute' } };
function miniBurst(at, kind, big, reach) {
  const M = MINI[kind], name = 'attack-' + kind;
  if (!M) return false;
  const n = few(big ? 8 : 5); // мелочь теперь летит россыпью-картинкой (debrisAt), здесь — только крупные копии удара
  for (let k = 0; k < n; k++) {
    const ang = (k / n) * Math.PI * 2 + R(-0.32, 0.32), dist = reach * R(0.55, big ? 1.35 : 1);
    const own = art[name] && k % 3 !== 2; // две из трёх — картинка удара, третья — искра
    const size = own ? R(24, big ? 40 : 32) : R(12, big ? 24 : 19);
    const el = own ? spr(name, 0, { w: size * M.w, h: size * M.h }) : spr(M.spark, size);
    // бабочка смотрит туда, куда летит (картинка — головой вправо); поцелуй и сердце только покачиваются
    const r0 = own && kind === 'elegant' ? (ang * 180) / Math.PI : R(-28, 28), spin = own && kind === 'elegant' ? R(-20, 20) : R(-70, 70);
    const drop = kind === 'elegant' ? -R(4, 14) : R(6, 18); // бабочки чуть взмывают, остальное оседает
    const frames = [0, 0.3, 0.55, 0.78, 1].map((t, i) => {
      const e = 1 - (1 - t) ** 2.2, sc = t < 0.3 ? 0.3 + t * 2.4 : 1.02 - (t - 0.3) * 0.75;
      const flap = own && kind === 'elegant' && i % 2 ? 0.5 : 1;
      return { transform: pos(at.x + Math.cos(ang) * dist * e, at.y + Math.sin(ang) * dist * e + drop * t * t, `rotate(${(r0 + spin * t).toFixed(1)}deg) scale(${sc.toFixed(2)}, ${(sc * flap).toFixed(2)})`), opacity: t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4, offset: t };
    });
    play(el, frames, { duration: (big ? 720 : 620) * R(0.85, 1.15), easing: 'linear' });
  }
  return true;
}
function ringAt(at, color, { from = 0.3, to = 1.7, size = 120, dur = 480, delay = 0 } = {}) {
  play(spr('ring-' + color, size), [
    { transform: pos(at.x, at.y, `scale(${from})`), opacity: 1 },
    { transform: pos(at.x, at.y, `scale(${to})`), opacity: 0 },
  ], { duration: dur, delay });
}
function flashAt(at, size = 120, dur = 220, delay = 0) {
  play(spr('flash', size), [
    { transform: pos(at.x, at.y, 'scale(.4) rotate(0deg)'), opacity: 0 },
    { transform: pos(at.x, at.y, 'scale(1) rotate(12deg)'), opacity: 1, offset: 0.3 },
    { transform: pos(at.x, at.y, 'scale(1.25) rotate(20deg)'), opacity: 0 },
  ], { duration: dur, delay, easing: 'ease-out' });
}
function glowAt(at, color, size, dur, delay = 0, peak = 0.9) {
  play(spr('glow-' + color, size), [
    { transform: pos(at.x, at.y, 'scale(.5)'), opacity: 0 },
    { transform: pos(at.x, at.y, 'scale(1)'), opacity: peak, offset: 0.35 },
    { transform: pos(at.x, at.y, 'scale(1.2)'), opacity: 0 },
  ], { duration: dur, delay, easing: 'ease-out' });
}

// ---------------------------------------------------------------- манга-набор (11.11.2026)
// Кирпичи попаданий и навыков: каждый — одна заранее нарисованная картинка (plan) и одна анимация transform/opacity.
const HIT_KIND = new Set(['elegant', 'bold', 'cute', 'star', 'rebel']);
const hitKind = (kind) => (HIT_KIND.has(kind) ? kind : 'white');
// «взрыв-ёж» на точке удара: выскакивает сразу, стоит паузу попадания и лопается
function powAt(at, color, size, big = false, hold = HITSTOP) {
  const rot = R(-28, 28), dur = hold + 250;
  play(spr((big ? 'powx-' : 'pow-') + color, size), [
    { transform: pos(at.x, at.y, `rotate(${rot.toFixed(1)}deg) scale(.3)`), opacity: 1, easing: 'cubic-bezier(.1,.9,.2,1)' },
    { transform: pos(at.x, at.y, `rotate(${(rot + 7).toFixed(1)}deg) scale(1)`), opacity: 1, offset: 55 / dur, easing: 'linear' },
    { transform: pos(at.x, at.y, `rotate(${(rot + 9).toFixed(1)}deg) scale(1.05)`), opacity: 1, offset: (hold + 45) / dur, easing: 'ease-in' },
    { transform: pos(at.x, at.y, `rotate(${(rot + 18).toFixed(1)}deg) scale(1.34)`), opacity: 0 },
  ], { duration: dur, easing: 'linear' });
}
// линии удара: кольцо клиньев разлетается от точки (inward — наоборот, стягивается: заряд навыка)
function linesAt(at, color, size, { dur = 340, delay = 0, inward = false, under = false } = {}) {
  const r = R(0, 360), s = inward ? [1.35, 0.95, 0.62] : [0.5, 1.02, 1.28], o = inward ? [0, 1, 0] : [1, 0.9, 0];
  play((under ? sprUnder : spr)('lines-' + color, size), [
    { transform: pos(at.x, at.y, `rotate(${r.toFixed(1)}deg) scale(${s[0]})`), opacity: o[0] },
    { transform: pos(at.x, at.y, `rotate(${(r + 9).toFixed(1)}deg) scale(${s[1]})`), opacity: o[1], offset: 0.5 },
    { transform: pos(at.x, at.y, `rotate(${(r + 15).toFixed(1)}deg) scale(${s[2]})`), opacity: o[2] },
  ], { duration: dur, delay, easing: inward ? 'cubic-bezier(.5,0,.8,.4)' : 'cubic-bezier(.1,.7,.3,1)' });
}
// растр точками: вспыхивает и расходится (скринтон вместо размытого свечения); under — за картами
function htAt(at, color, size, { dur = 460, delay = 0, peak = 0.95, under = false } = {}) {
  play((under ? sprUnder : spr)('ht-' + color, size), [
    { transform: pos(at.x, at.y, 'scale(.45) rotate(0deg)'), opacity: 0 },
    { transform: pos(at.x, at.y, 'scale(.92) rotate(6deg)'), opacity: peak, offset: 0.3 },
    { transform: pos(at.x, at.y, 'scale(1.2) rotate(14deg)'), opacity: 0 },
  ], { duration: dur, delay, easing: 'ease-out' });
}
// ударное кольцо в контуре тушью
function shockAt(at, color, { from = 0.25, to = 1.5, size = 120, dur = 460, delay = 0, flat = 1 } = {}) {
  play(spr('shock-' + color, size), [
    { transform: pos(at.x, at.y, `scale(${from}, ${from * flat})`), opacity: 1 },
    { transform: pos(at.x, at.y, `scale(${from + (to - from) * 0.72}, ${(from + (to - from) * 0.72) * flat})`), opacity: 0.9, offset: 0.5 },
    { transform: pos(at.x, at.y, `scale(${to}, ${to * flat})`), opacity: 0 },
  ], { duration: dur, delay, easing: 'cubic-bezier(.1,.75,.3,1)' });
}
// россыпь осколков: два слоя одной картинкой каждый — ближний быстрее и крупнее, дальний медленнее и в другую сторону;
// one — только ближний (удары способностей, которые идут внахлёст: меньше частей в кадре)
function debrisAt(at, kind, size, big = false, delay = 0, one = false) {
  const r = R(0, 360), k = big ? 1.22 : 1;
  play(spr(`debris-${kind}-a`, size), [
    { transform: pos(at.x, at.y, `rotate(${r.toFixed(1)}deg) scale(.28)`), opacity: 1 },
    { transform: pos(at.x, at.y + 3, `rotate(${(r + 14).toFixed(1)}deg) scale(${k})`), opacity: 1, offset: 0.5 },
    { transform: pos(at.x, at.y + 14, `rotate(${(r + 22).toFixed(1)}deg) scale(${k * 1.2})`), opacity: 0 },
  ], { duration: big ? 660 : 560, delay, easing: 'cubic-bezier(.1,.8,.3,1)' });
  if (one || fx.lite || !known.has(`debris-${kind}-b`)) return; // второй слой есть только у стилей и ролей с уроном
  play(spr(`debris-${kind}-b`, size * 0.78), [
    { transform: pos(at.x, at.y, `rotate(${(r + 40).toFixed(1)}deg) scale(.2)`), opacity: 0 },
    { transform: pos(at.x, at.y + 2, `rotate(${(r + 22).toFixed(1)}deg) scale(${k * 0.8})`), opacity: 1, offset: 0.4 },
    { transform: pos(at.x, at.y + 18, `rotate(${(r + 10).toFixed(1)}deg) scale(${k * 1.12})`), opacity: 0 },
  ], { duration: big ? 820 : 700, delay: delay + 30, easing: 'cubic-bezier(.15,.7,.3,1)' });
}
// клуб пыли из-под карты: выкатывается в сторону dir и тает
function puffAt(at, dir, size = 42, delay = 0) {
  play(spr('puff', 0, { w: size, h: size * 0.75 }), [
    { transform: pos(at.x, at.y, `scale(${0.3 * dir}, .3)`), opacity: 0 },
    { transform: pos(at.x + dir * size * 0.45, at.y - 3, `scale(${dir}, 1)`), opacity: 0.96, offset: 0.3 },
    { transform: pos(at.x + dir * size * 0.95, at.y - 10, `scale(${1.25 * dir}, 1.2)`), opacity: 0 },
  ], { duration: 540, delay, easing: 'cubic-bezier(.1,.7,.3,1)' });
}
// вспышка камеры: звезда щёлкает и гаснет
function flareAt(at, size = 60, dur = 220, delay = 0) {
  const r = R(-20, 20);
  play(spr('flare', size), [
    { transform: pos(at.x, at.y, `rotate(${r.toFixed(1)}deg) scale(.2)`), opacity: 0 },
    { transform: pos(at.x, at.y, `rotate(${(r + 14).toFixed(1)}deg) scale(1.1)`), opacity: 1, offset: 0.28 },
    { transform: pos(at.x, at.y, `rotate(${(r + 20).toFixed(1)}deg) scale(.9)`), opacity: 1, offset: 0.55 },
    { transform: pos(at.x, at.y, `rotate(${(r + 32).toFixed(1)}deg) scale(.3)`), opacity: 0 },
  ], { duration: dur, delay, easing: 'ease-out' });
}
// круг навыка за картой: раскручивается, держится и расходится
function haloAt(c, color, dur = 1100, delay = 0) {
  const S0 = Math.hypot(c.w, c.h) * 1.3, r = R(0, 90);
  play(sprUnder('halo-' + color, S0), [
    { transform: pos(c.x, c.y, `rotate(${(r - 60).toFixed(1)}deg) scale(.4)`), opacity: 0, easing: OUT },
    { transform: pos(c.x, c.y, `rotate(${r.toFixed(1)}deg) scale(1)`), opacity: 1, offset: 0.26, easing: 'linear' },
    { transform: pos(c.x, c.y, `rotate(${(r + 36).toFixed(1)}deg) scale(1.03)`), opacity: 0.95, offset: 0.72, easing: 'ease-in' },
    { transform: pos(c.x, c.y, `rotate(${(r + 56).toFixed(1)}deg) scale(1.18)`), opacity: 0 },
  ], { duration: dur, delay, easing: 'linear' });
}
// столбик значков поднимается вдоль карты (ноты и плюсы лечения, звёзды софита): одна картинка, а не десяток частиц
function riseAt(c, color, { dur = 950, delay = 0, dx = 0, k = 1 } = {}) {
  const w = c.w * 1.25 * k, h = w * 1.5, x = c.x + dx;
  play(spr('rise-' + color, 0, { w, h }), [
    { transform: pos(x, c.y + c.h * 0.3, 'scale(.8)'), opacity: 0 },
    { transform: pos(x, c.y - c.h * 0.05, 'scale(1)'), opacity: 1, offset: 0.35 },
    { transform: pos(x, c.y - c.h * 0.5, 'scale(1.06)'), opacity: 0 },
  ], { duration: dur, delay, easing: 'cubic-bezier(.2,.6,.4,1)' });
}
// белая вспышка на весь экран («Ослепительно», последний удар): один слой, только прозрачность
function screenFlash(peak = 0.32, dur = 180) {
  if (!layer || fx.lite || reduced) return;
  const el = document.createElement('i');
  el.className = 'bfx-flash';
  layer.append(el);
  play(el, [{ opacity: peak }, { opacity: 0 }], { duration: dur, easing: 'ease-out' });
}
// соседки по подиуму вздрагивают от сильного удара
function nudge(defEl) {
  [defEl.previousElementSibling, defEl.nextElementSibling].forEach((el, i) => {
    if (!el || !el.classList.contains('unit') || el.classList.contains('empty')) return;
    const dir = i ? 1 : -1;
    move(el, [{ transform: 'none' }, { transform: `translateX(${dir * 6}px) rotate(${dir * 1.6}deg)`, offset: 0.28 }, { transform: `translateX(${-dir * 1.5}px)`, offset: 0.7 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  });
}

// цифра урона / лечения / щита над картой
export function number(unitEl, text, kind = 'dmg', { big = false, delay = 0, dy = 0 } = {}) { // dy — сдвиг по высоте: подписи соседних карт не слипаются
  if (!layer || !unitEl) return;
  const b = box(unitEl);
  const el = document.createElement('div');
  el.className = `bfx-num ${kind}${big ? ' big' : ''}`;
  el.textContent = text;
  layer.append(el);
  // урон выскакивает рывком, с наклоном, и отлетает вбок по дуге; лечение, щит и подписи — ровно вверх
  const hit = kind === 'dmg', side = Math.random() < 0.5 ? -1 : 1;
  const dx = hit ? side * R(8, 18) : 0, rot = hit ? side * R(4, 9) : 0;
  // у крайних карт надпись не уезжает за край экрана: ширина — оценкой по числу букв (без замера вёрстки)
  const pop = hit ? (big ? 1.6 : 1.38) : 1.22, size = hit ? (big ? 40 : 28) : kind === 'heal' ? 26 : 17;
  // не ближе 8 px к краю (второй разбор боя, п. 13; было 4)
  const half = Math.min(innerWidth / 2 - 8, String(text).length * size * 0.34 * pop + 4);
  // запасная соперника стоит вплотную под верхней панелью («Снайпер» бьёт и по запасу): число встаёт на саму карту
  // и почти не всплывает — иначе уезжает на панель с ходом и темой дня
  const tight = underTop(unitEl, b), up = tight ? 0.3 : 1;
  const x = Math.max(half + 8, Math.min(innerWidth - half - 8, b.x + R(-6, 6))), y = (tight ? b.bottom : b.y - b.h * (kind === 'stun' ? -0.14 : 0.12)) + dy; // «Смущение» — ниже цифры урона
  const tr = (px, py, s, r) => pos(px, py, `translate(-50%, -50%) rotate(${r.toFixed(1)}deg) scale(${s})`);
  play(el, [
    { transform: tr(x, y + 8 * up, 0.2, 0), opacity: 0, easing: 'cubic-bezier(.15,.9,.3,1)' },
    { transform: tr(x + dx * 0.35, y - 20 * up, pop, rot * 1.4), opacity: 1, offset: 0.13, easing: 'ease-in-out' },
    { transform: tr(x + dx * 0.55, y - 25 * up, 0.92, rot), opacity: 1, offset: 0.23, easing: 'ease-out' },
    { transform: tr(x + dx * 0.65, y - 29 * up, 1.05, rot), opacity: 1, offset: 0.33 },
    { transform: tr(x + dx * 0.85, y - 38 * up, 1, rot), opacity: 1, offset: 0.76, easing: 'ease-in' },
    { transform: tr(x + dx, y - 56 * up, 0.86, rot), opacity: 0 },
  ], { duration: big ? 1250 : 1050, delay, easing: 'linear' });
}
// карта в запасе соперника — над ней сразу верхняя панель боя
const underTop = (unitEl, b) => !!unitEl.classList?.contains('mini') && b.y < innerHeight / 2;
// подпись над картой («Ослепительно!», «удачный стиль») — штампом: падает крупной, пружинит и встаёт с наклоном; row 1 —
// строкой ниже первой (две подписи сразу). По горизонтали — не ближе 8 px к краю экрана, ширина — оценкой по числу букв,
// без замера вёрстки: у крайней карты «Ослепительно!» вставало вплотную к краю (второй разбор боя, п. 13)
function label(unitEl, text, kind, delay = 0, row = 0) {
  const b = box(unitEl);
  const el = document.createElement('div');
  el.className = `bfx-label ${kind}`;
  el.textContent = text;
  layer.append(el);
  const half = Math.min(innerWidth / 2 - 8, String(text).length * 4.6 + 14);
  const x = Math.max(half + 8, Math.min(innerWidth - half - 8, b.x));
  const y = (underTop(unitEl, b) ? b.bottom + 34 : b.top - 6) + row * 30, r = kind === 'crit' ? -5 : kind === 'adv' || kind === 'dis' ? 3 : 0; // у запасной соперника — под картой
  const tr = (py, s) => pos(x, py, `translate(-50%, -100%) rotate(${r}deg) scale(${s})`);
  play(el, [
    { transform: tr(y + 4, 2.1), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
    { transform: tr(y, 0.9), opacity: 1, offset: 0.13, easing: 'ease-out' },
    { transform: tr(y, 1.08), opacity: 1, offset: 0.2 },
    { transform: tr(y - 2, 1), opacity: 1, offset: 0.28 },
    { transform: tr(y - 5, 1), opacity: 1, offset: 0.8, easing: 'ease-in' },
    { transform: tr(y - 12, 0.94), opacity: 0 },
  ], { duration: 1150, delay, easing: 'linear' });
}
// Подпись навыка у карты (второй разбор боя, п. 5; раньше — строкой «Имя: «Навык»» посреди экрана): имя мелко, навык
// крупно; над своей картой (свой ряд внизу), под картой соперницы — ниже её Харизмы (её ряд вверху); не ближе 8 px к краю
// экрана, ширина — оценкой по числу букв. Mythic и Legendary её не получают: там имя и навык показывает вставка (cutIn)
let tagHide = 0;
export const TAG_MS = 1450; // столько подпись хода посередине спрятана под подписью навыка (класс tagfx)
export function skillTag(unitEl, who, what, mine) {
  if (!layer || !unitEl) return;
  // пока подпись на экране, подпись хода посередине («Твой ход») спрятана — как под баннером хода (turnfx)
  root?.classList.add('tagfx');
  clearTimeout(tagHide);
  tagHide = setTimeout(() => root?.classList.remove('tagfx'), TAG_MS);
  const b = box(unitEl);
  const el = document.createElement('div');
  el.className = `bfx-skill ${mine ? 'mine' : 'opp'}`;
  el.innerHTML = `<small>${who}</small><b>${what}</b>`;
  layer.append(el);
  const half = Math.min(innerWidth / 2 - 8, Math.max(String(what).length * 5.4, String(who).length * 3.7) + 16);
  const x = Math.max(half + 8, Math.min(innerWidth - half - 8, b.x)), y = mine ? b.top - 10 : b.bottom + 38;
  const tr = (s, dy) => pos(x, y + dy, `translate(-50%, ${mine ? '-100%' : '0'}) scale(${s})`);
  play(el, [
    { transform: tr(0.6, mine ? 8 : -8), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
    { transform: tr(1.04, 0), opacity: 1, offset: 0.14, easing: 'ease-out' },
    { transform: tr(1, 0), opacity: 1, offset: 0.22 },
    { transform: tr(1, mine ? -4 : 4), opacity: 1, offset: 0.82, easing: 'ease-in' },
    { transform: tr(0.96, mine ? -10 : 10), opacity: 0 },
  ], { duration: 1500, easing: 'linear' });
}
// Значок летит от карты к карте по дуге и тает у цели (06.12.2026, Бездна, «Похищение навыков»: навык — от тянки к главарю).
// html — рисунок в медальоне (.bfx-fly, стили — блок ABYSS09 в конце skin.css). Отдаёт, когда он долетит
export function fly(fromEl, toEl, html, { delay = 0, dur = 720 } = {}) {
  if (!layer || !fromEl || !toEl) return 0;
  const a = box(fromEl), b = box(toEl);
  const el = document.createElement('i');
  el.className = 'bfx-fly';
  el.innerHTML = html;
  layer.append(el);
  // дуга: взлёт над картой и снижение к цели; точка изгиба — над серединой, чуть в сторону от прямой
  const x0 = a.x, y0 = a.top + a.h * 0.3, x2 = b.x, y2 = b.y;
  const cx = (x0 + x2) / 2 + (x2 >= x0 ? -1 : 1) * Math.min(48, Math.abs(y2 - y0) * 0.2), cy = Math.min(y0, y2) - 26;
  const at = (t) => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y2];
  const frames = [{ transform: pos(x0, y0 + 10, 'translate(-50%, -50%) scale(.3)'), opacity: 0 },
    { transform: pos(x0, y0 - 6, 'translate(-50%, -50%) scale(1.18)'), opacity: 1, offset: 0.16 }];
  for (const t of [0.2, 0.4, 0.6, 0.8]) { const [x, y] = at(t); frames.push({ transform: pos(x, y, `translate(-50%, -50%) scale(${(1.1 - t * 0.3).toFixed(2)})`), opacity: 1, offset: 0.16 + t * 0.7 }); }
  frames.push({ transform: pos(x2, y2, 'translate(-50%, -50%) scale(.45)'), opacity: 0 });
  play(el, frames, { duration: dur, delay, easing: 'linear' });
  return delay + dur;
}
// тряска: поле (.battle) и слой эффектов вместе — искры не отстают от карт, фон сцены стоит. Только «Ослепительно» и
// последний удар: transform на .battle заставляет браузер заново растеризовать всё поле в отдельный слой (замер ×4 CPU,
// 11.11.2026: +60…220 мс главного потока на эффект) — на каждом ударе, уходе и щите это слишком дорого; обычное
// попадание «трясёт» сама карта (recoil). Пока идёт приближение последнего удара (finale, тоже на .battle), тряска несёт
// его масштаб в своих кадрах: иначе она перебила бы приближение и кадр «отпрыгнул» бы назад.
let zoomUntil = 0;
function shake(strength = 6, dur = 320) {
  const el = root?.querySelector('.battle');
  if (!el || fx.lite || reduced) return;
  const s = strength;
  const steps = [[0, 0], [-s, s * 0.6], [s * 0.8, -s * 0.5], [-s * 0.55, s * 0.35], [s * 0.3, -s * 0.2], [0, 0]];
  const frames = (zoom) => steps.map(([x, y]) => ({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${zoom}` }));
  move(el, frames(performance.now() < zoomUntil ? ' scale(1.12)' : ''), { duration: dur, easing: 'linear' });
  move(layer, frames(''), { duration: dur, easing: 'linear' });
}
// Пауза попадания (10.11.2026): карта рывком отлетает и на миг замирает под белым кадром, и только потом
// разлетаются кольцо, лучи, частицы и цифра — удар читается телом, а не одной цифрой. Тем же элементам, без новых.
const HITSTOP = 70;
// отклик карты на попадание: отлетает от удара, замирает на HITSTOP и пружинит обратно, чуть проскочив своё место.
// flash — «Ослепительно» или последний удар: белый кадр почти сплошной и держится дольше
function recoil(unitEl, from, power = 1, flash = false) {
  const b = box(unitEl);
  const dx = b.x - from.x, dy = b.y - from.y, L = Math.hypot(dx, dy) || 1;
  const k = 14 * power;
  const ux = (dx / L) * k, uy = (dy / L) * k, rot = dx > 0 ? 4 : -4;
  // карта сминается от удара (уже и ниже), после паузы распрямляется с перелётом и ещё раз качается назад — пружина,
  // а не один толчок
  const dur = 520 + power * 70;
  const snap = 0.08, hold = snap + HITSTOP / dur, rest = 1 - hold;
  const out = `translate(${ux.toFixed(1)}px, ${uy.toFixed(1)}px) rotate(${rot}deg) scale(.9, .95)`;
  move(unitEl, [
    { transform: 'none', easing: 'cubic-bezier(.1,.8,.2,1)' },
    { transform: out, offset: snap, easing: 'linear' },
    { transform: out, offset: hold, easing: 'cubic-bezier(.3,0,.3,1)' },
    { transform: `translate(${(-ux * 0.28).toFixed(1)}px, ${(-uy * 0.28).toFixed(1)}px) rotate(${-rot * 0.35}deg) scale(1.05, 1.03)`, offset: hold + rest * 0.38, easing: 'ease-in-out' },
    { transform: `translate(${(ux * 0.1).toFixed(1)}px, ${(uy * 0.1).toFixed(1)}px) rotate(${rot * 0.12}deg) scale(.99)`, offset: hold + rest * 0.7, easing: 'ease-out' },
    { transform: 'none' },
  ], { duration: dur, easing: 'linear' });
  // белый кадр по самой карте — элементом поверх, без фильтров; едет вместе с картой и гаснет после паузы
  const veil = document.createElement('i');
  veil.className = 'bfx-veil';
  veil.style.cssText = `width:${b.w}px;height:${b.h}px;margin:${-b.h / 2}px 0 0 ${-b.w / 2}px`;
  layer.append(veil);
  const peak = flash ? 0.95 : 0.6, vdur = HITSTOP + (flash ? 300 : 210);
  const at = pos(b.x + ux, b.y + uy, `rotate(${rot}deg) scale(${flash ? '1' : '.9, .95'})`);
  play(veil, [
    { transform: pos(b.x, b.y, 'rotate(0deg) scale(1)'), opacity: peak, easing: 'cubic-bezier(.1,.8,.2,1)' },
    { transform: at, opacity: peak, offset: (snap * dur) / vdur, easing: 'linear' },
    { transform: at, opacity: peak, offset: (HITSTOP + (flash ? 30 : 0)) / vdur, easing: 'ease-out' },
    { transform: at, opacity: 0 },
  ], { duration: vdur, easing: 'linear' });
}

// ---------------------------------------------------------------- Вдохновение
// Сгустки летят из шкалы Вдохновения (или от соперницы сверху) в карту: по одному на каждое очко.
export function orbs(n, toEl, { fromEls = [], side = 'A' } = {}) {
  if (!layer || !toEl || n <= 0 || reduced) return 0;
  const to = box(toEl);
  const top = root.querySelector('.b-top')?.getBoundingClientRect();
  const step = 70, dur = 360;
  for (let k = 0; k < n; k++) {
    const src = fromEls[k] ? box(fromEls[k]) : { x: (top ? top.left + top.width / 2 : innerWidth / 2) + (k - (n - 1) / 2) * 18, y: top ? top.bottom : 40 };
    if (fromEls[k]) move(fromEls[k], [{ transform: 'scale(1.5)', opacity: 1 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, delay: k * step });
    const pts = arc(src, { x: to.x + R(-to.w * 0.2, to.w * 0.2), y: to.y }, (side === 'A' ? -1 : 1) * R(30, 60) * (k % 2 ? 1 : -1), 7);
    // сгусток — гранёный кристалл с хвостом, летит кристаллом вперёд по касательной к дуге (один элемент вместо двух)
    let prev = null;
    const frames = pts.map((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let ang = Math.atan2(q.y - o.y, q.x - o.x);
      if (prev !== null) { while (ang - prev > Math.PI) ang -= 2 * Math.PI; while (prev - ang > Math.PI) ang += 2 * Math.PI; }
      prev = ang;
      const last = i === pts.length - 1;
      return { transform: pos(p.x, p.y, `rotate(${ang.toFixed(3)}rad) translateX(-17px) scale(${i === 0 ? 0.5 : last ? 1.15 : 1})`), opacity: last ? 0.3 : 1 };
    });
    play(spr('orb-energy', 0, { w: 62, h: 24 }), frames, { duration: dur, delay: k * step, easing: 'cubic-bezier(.5,0,.6,1)' });
    later(k * step + dur - 30, () => sfx('orb', k));
  }
  const end = dur + (n - 1) * step;
  later(end - 40, () => {
    if (!layer) return;
    const m = Math.max(to.w, to.h);
    shockAt(to, 'energy', { from: 0.35, to: 1.25, size: m * 0.95, dur: 400 });
    if (!fx.lite) debrisAt(to, 'energy', m * 1.25);
    move(toEl, [{ transform: 'none' }, { transform: 'scale(1.07, .96)', offset: 0.3 }, { transform: 'scale(.98, 1.03)', offset: 0.62 }, { transform: 'none' }], { duration: 360 });
  });
  return end;
}
// В начале своего хода точки загораются по одной
export function energyGain(pips) {
  if (!layer || reduced) return;
  sfx('energy', pips.length);
  pips.forEach((p, k) => {
    move(p, [{ transform: 'scale(.3)', opacity: 0.3 }, { transform: 'scale(1.45)', opacity: 1, offset: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 120 + k * 90, easing: SPRING, fill: 'backwards' });
    later(120 + k * 90 + 180, () => { if (layer) flareAt(box(p), 30, 280); });
  });
}

// ---------------------------------------------------------------- «Позировать» (обычный удар), по стилю
// Тянка встаёт в позу под вспышки камер и посылает волну очарования своего стиля. Размеры волн и попадания
// подняты 10.11.2026 (сердце Милой было ~50 px на экране в 390 — терялось); число элементов то же.
// Сколько длится удар (чтобы бой знал, сколько ждать): подготовка позы + полёт волны + попадание.
const TRAVEL = { elegant: 330, bold: 210, cute: 400 };
export const attackTime = (style, crit, final) => 170 + (TRAVEL[style] || 330) + (final ? 900 : crit ? 520 : 420);
export const CAST_MS = { star: 720, rebel: 400, muse: 430, icon: 300 };

// delay — когда начать (после полёта Вдохновения); элементы ищутся заново в момент начала
export function attack(getAtt, getDef, { style = 'elegant', crit = false, adv = 0, final = false, dmg = '', side = 'A', onImpact, delay = 0 } = {}) {
  later(delay, () => attackNow(getAtt(), getDef(), { style, crit, adv, final, dmg, side, onImpact }));
  return delay + attackTime(style, crit, final);
}
function attackNow(attEl, defEl, { style, crit, adv = 0, final, dmg, side, onImpact }) {
  if (!layer || !attEl || !defEl) { onImpact?.(); return; }
  if (final) finale(defEl);
  sfx('atk', style); // щелчки камер и взмах по стилю (бабочка, поцелуй, сердечки) — в такт анимации ниже
  const a = box(attEl), d = box(defEl);
  const start = 170, travel = TRAVEL[style] || TRAVEL.elegant;
  // поза и выпад (11.11.2026): присела и отклонилась назад — замах; рывком подалась к сопернице вместе с волной; держит
  // позу до попадания и пружинит на место. Раньше карта только приподнималась на 12 px — удар читался одной волной
  const L = Math.hypot(d.x - a.x, d.y - a.y) || 1, nx = (d.x - a.x) / L, ny = (d.y - a.y) / L, tilt = nx * 6 + R(-1.5, 1.5);
  const T = start + travel + 340, at = (ms) => ms / T;
  const tf = (k, r, sx, sy) => `translate(${(nx * k).toFixed(1)}px, ${(ny * k).toFixed(1)}px) rotate(${r.toFixed(1)}deg) scale(${sx}, ${sy})`;
  move(attEl, [
    { transform: 'none', easing: 'cubic-bezier(.3,0,.5,1)' },
    { transform: tf(-9, -tilt * 0.7, 1.06, 0.94), offset: at(start - 45), easing: 'cubic-bezier(.1,.9,.2,1)' },
    { transform: tf(26, tilt, 0.96, 1.08), offset: at(start + 60), easing: 'ease-out' },
    { transform: tf(20, tilt * 0.7, 1.05, 1.05), offset: at(start + travel), easing: 'cubic-bezier(.4,0,.3,1)' },
    { transform: tf(-4, -tilt * 0.2, 0.99, 0.99), offset: at(start + travel + 220), easing: 'ease-out' },
    { transform: 'none' },
  ], { duration: T, easing: 'linear' });
  // вспышки камер и растр её стиля за картой (свечение поверх карты засвечивало арт)
  flareAt({ x: a.x - a.w * 0.44, y: a.top + a.h * 0.2 }, 62, 230, 30);
  if (!fx.lite) flareAt({ x: a.x + a.w * 0.46, y: a.top + a.h * 0.48 }, 50, 210, 140);
  htAt(a, style, Math.hypot(a.w, a.h) * 1.35, { dur: 560, delay: 40, under: true });
  if (style === 'bold') waveBold(a, d, start);
  else if (style === 'cute') waveCute(a, d, start);
  else waveElegant(a, d, start);
  later(start + travel, () => impact(defEl, a, { kind: style, crit, adv, final, dmg, onImpact, mini: true }));
}
// Элегантная: золотая бабочка (картинка в манге, головой вправо) летит по дуге головой вперёд и машет крыльями,
// за ней — лента тушью и искры-четырёхлучники
function waveElegant(a, d, delay) {
  const h = R(50, 80) * (Math.random() < 0.5 ? 1 : -1);
  const pts = arc(a, d, h, 9);
  const dur = 330;
  ribbon(a, d, h, COLOR.elegant, dur, delay, true);
  if (art['attack-elegant']) {
    // долетев, бабочка остаётся на сопернице на паузу попадания (HITSTOP) и исчезает, когда начинается разлёт
    let prev = null;
    const all = dur + HITSTOP, fly = dur / all;
    const frames = pts.map((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let ang = Math.atan2(q.y - o.y, q.x - o.x); // по касательной к дуге
      if (prev !== null) { while (ang - prev > Math.PI) ang -= 2 * Math.PI; while (prev - ang > Math.PI) ang += 2 * Math.PI; }
      prev = ang;
      const sc = 0.72 + (i / (pts.length - 1)) * 0.38;
      // взмах: крылья сжимаются поперёк туловища через кадр
      return { transform: pos(p.x, p.y, `rotate(${ang.toFixed(3)}rad) scale(${sc.toFixed(3)}, ${(sc * (i % 2 ? 0.5 : 1)).toFixed(3)})`), opacity: 1, offset: (i / (pts.length - 1)) * fly };
    });
    const end = pts[pts.length - 1];
    frames.push({ transform: pos(end.x, end.y, `rotate(${prev.toFixed(3)}rad) scale(1.22, .7)`), opacity: 1 });
    // шлейф: две полупрозрачные копии летят следом с отставанием и гаснут у цели — движение читается мазком
    if (!fx.lite) {
      for (const [lag, op] of [[76, 0.2], [38, 0.42]]) {
        play(spr('attack-elegant', 0, { w: 104, h: 116 }), frames.map((f, i) => ({ ...f, opacity: i >= pts.length - 1 ? 0 : op })), { duration: all, delay: delay + lag, easing: 'cubic-bezier(.4,0,.6,1)' });
      }
    }
    play(spr('attack-elegant', 0, { w: 104, h: 116 }), frames, { duration: all, delay, easing: 'cubic-bezier(.4,0,.6,1)' });
  } else {
    play(spr('spark-elegant', 40), pts.map((p, i) => ({ transform: pos(p.x, p.y, `rotate(${i * 40}deg)`), opacity: 1 })), { duration: dur, delay, easing: 'cubic-bezier(.4,0,.6,1)' });
  }
  const trail = few(6);
  for (let k = 1; k <= trail; k++) {
    const p = pts[Math.round((k / (trail + 1)) * (pts.length - 1))];
    play(spr('spark-elegant', R(16, 26)), [
      { transform: pos(p.x, p.y, 'scale(0)'), opacity: 1 },
      { transform: pos(p.x + R(-6, 6), p.y + R(-6, 6), 'scale(1)'), opacity: 1, offset: 0.3 },
      { transform: pos(p.x + R(-10, 10), p.y + R(4, 16), 'scale(.2)'), opacity: 0 },
    ], { duration: 520, delay: delay + (k / (trail + 1)) * dur });
  }
  return dur;
}
// Дерзкая: воздушный поцелуй (картинка в манге) летит напрямую, не поворачиваясь к цели, и остаётся отпечатком
// на сопернице, пока идёт попадание; по бокам — линии скорости тушью
const KISS_STAY = 200; // сколько отпечаток держится после прилёта: пауза попадания и хлопок, дальше — разлёт поцелуев
function waveBold(a, d, delay) {
  const ang = (Math.atan2(d.y - a.y, d.x - a.x) * 180) / Math.PI;
  const L = Math.hypot(d.x - a.x, d.y - a.y);
  const dur = 210;
  const lines = few(3);
  for (let k = 0; k < lines; k++) {
    const off = (k - (lines - 1) / 2) * 18;
    const nx = -Math.sin((ang * Math.PI) / 180) * off, ny = Math.cos((ang * Math.PI) / 180) * off;
    const central = k === Math.floor(lines / 2);
    const custom = central && art['attack-bold'];
    if (custom) { // один элемент и одна анимация: полёт, шлепок, отпечаток гаснет
      const tilt = R(-14, 14), all = dur + KISS_STAY, land = dur / all, pop = (dur + HITSTOP) / all;
      const rot = `rotate(${tilt.toFixed(1)}deg)`;
      // шлейф: бледная копия поцелуя летит следом и гаснет у цели
      if (!fx.lite) {
        play(spr('attack-bold', 0, { w: 112, h: 84 }), [
          { transform: pos(a.x, a.y, `${rot} scale(.4)`), opacity: 0 },
          { transform: pos((a.x + d.x) / 2, (a.y + d.y) / 2, `${rot} scale(.8)`), opacity: 0.4, offset: 0.5 },
          { transform: pos(d.x, d.y, `${rot} scale(1.15)`), opacity: 0 },
        ], { duration: dur, delay: delay + 45, easing: 'cubic-bezier(.6,0,.4,1)' });
      }
      play(spr('attack-bold', 0, { w: 112, h: 84 }), [
        { transform: pos(a.x, a.y, `rotate(${(tilt * 0.3).toFixed(1)}deg) scale(.45)`), opacity: 0, easing: 'cubic-bezier(.6,0,.4,1)' },
        { transform: pos((a.x + d.x) / 2, (a.y + d.y) / 2, `rotate(${(tilt * 0.7).toFixed(1)}deg) scale(.9)`), opacity: 1, offset: land * 0.45, easing: 'cubic-bezier(.6,0,.4,1)' },
        { transform: pos(d.x, d.y, `${rot} scale(1.3)`), opacity: 1, offset: land, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: pos(d.x, d.y, `${rot} scale(.94)`), opacity: 1, offset: pop, easing: 'ease-out' },
        { transform: pos(d.x, d.y, `${rot} scale(1.5)`), opacity: 0 },
      ], { duration: all, delay, easing: 'linear' });
      continue;
    }
    const w = central ? 280 : 200;
    const h = central ? 30 : 22;
    play(spr('ink-bold', w, { w, h }), [
      { transform: pos(a.x + nx, a.y + ny, `rotate(${ang}deg) scaleX(.15)`), opacity: 0 },
      { transform: pos((a.x + d.x) / 2 + nx, (a.y + d.y) / 2 + ny, `rotate(${ang}deg) scaleX(${Math.min(1.6, L / w)})`), opacity: 1, offset: 0.5 },
      { transform: pos(d.x + nx * 0.3, d.y + ny * 0.3, `rotate(${ang}deg) scaleX(.3)`), opacity: 0 },
    ], { duration: dur + k * 30, delay: delay + k * 25, easing: 'cubic-bezier(.6,0,.4,1)' });
  }
  return dur;
}
// Милая: стайка сердечек прыгает по дуге
function waveCute(a, d, delay) {
  const n = few(5);
  const dur = 400;
  for (let k = 0; k < n; k++) {
    const pts = arc({ x: a.x + R(-12, 12), y: a.y }, { x: d.x + R(-14, 14), y: d.y + R(-10, 10) }, R(40, 90) * (k % 2 ? 1 : -1), 6);
    const custom = k === 0 && art['attack-cute'];
    // свита большого сердца — сердечки и ноты с контуром тушью, как оно само (были размытые, со свечением)
    const note = !custom && k % 3 === 2, s = custom ? 84 : R(26, 38);
    const el = custom ? spr('attack-cute', s) : note ? spr('inote-cute', 0, { w: s * 0.86, h: s }) : spr('iheart-cute', s);
    play(el, pts.map((p, i) => ({ transform: pos(p.x, p.y, `rotate(${Math.sin(i) * 25}deg) scale(${0.7 + (i / pts.length) * 0.5})`), opacity: 1 })), { duration: dur, delay: delay + k * 55, easing: 'cubic-bezier(.45,.05,.55,.95)' });
  }
  return dur;
}

// линии удара: тонкие лучи от точки попадания наружу
function speedLines(at, color, n, len, dur = 360) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 360 + R(-12, 12), L = len * R(0.7, 1.15);
    const rad = (a * Math.PI) / 180, r0 = len * 0.25;
    play(spr('streak-' + color, L, { w: L, h: 14 }), [
      { transform: pos(at.x + Math.cos(rad) * r0, at.y + Math.sin(rad) * r0, `rotate(${a}deg) scaleX(.2)`), opacity: 0.95 },
      { transform: pos(at.x + Math.cos(rad) * (r0 + L * 0.55), at.y + Math.sin(rad) * (r0 + L * 0.55), `rotate(${a}deg) scaleX(1)`), opacity: 0 },
    ], { duration: dur, easing: 'cubic-bezier(.1,.8,.3,1)' });
  }
}

// попадание: отлёт карты, кольцо, частицы стиля/навыка, вспышка, цифра
// mini — разлёт маленьких копий удара (бабочки, поцелуи, сердечки): только у обычной атаки «Позировать»
function impact(defEl, from, { kind = 'elegant', crit = false, adv = 0, final = false, dmg = '', onImpact, power = 1, mini = false } = {}) {
  if (!defEl?.isConnected) { onImpact?.(); return; }
  const d = box(defEl);
  onImpact?.();
  const big = crit || final, k = hitKind(kind), m = Math.max(d.w, d.h);
  // сам удар: рывок карты, белый кадр, «взрыв-ёж» на точке удара, звук и отдача в руке — сразу; всё, что разлетается, —
  // после паузы попадания
  recoil(defEl, from, big ? 1.6 : power, big);
  powAt({ x: d.x, y: d.y - d.h * 0.04 }, k, m * (big ? 1.2 : 0.86), big);
  if (big) screenFlash(final ? 0.5 : 0.3, final ? 260 : 170);
  const bits = { elegant: 'spark-elegant', bold: 'inkshard-bold', cute: 'iheart-cute', star: 'star-star', rebel: 'shard-rebel' }[kind] || 'star-white';
  sfx('impact', `${mini && kind === 'bold' ? 'kiss' : kind}:${crit ? 1 : 0}:${final ? 1 : 0}`); // у поцелуя свой звук — «чмок», а не звон стали
  haptic(big ? 'heavy' : 'medium');
  later(HITSTOP, () => {
    if (!layer) return; // бой закрыли за время паузы
    shockAt(d, k, { size: m * 1.12, dur: 440 });
    if (big) shockAt(d, k, { size: m * 1.4, dur: 600, delay: 80, to: 1.6 });
    linesAt(d, k, m * (big ? 2.15 : 1.75), { dur: big ? 430 : 340 });
    // разлёт: россыпь осколков одной картинкой (два слоя) и поверх неё несколько живых частиц — у обычной атаки это
    // маленькие копии самого удара, у навыков и приёмов боссов — осколки своего цвета
    debrisAt(d, k, m * (big ? 1.95 : 1.55), big);
    if (!(mini && miniBurst(d, kind, big, d.w))) burst(d, bits, few(big ? 7 : 4), { dist: [d.w * 0.5, d.w * (big ? 1.3 : 0.95)], size: [13, big ? 28 : 21], dur: 620 });
    // пыль из-под карты в обе стороны
    if (!fx.lite) { puffAt({ x: d.x - d.w * 0.28, y: d.bottom - 6 }, -1, big ? 54 : 40); puffAt({ x: d.x + d.w * 0.28, y: d.bottom - 6 }, 1, big ? 54 : 40, 30); }
    // цифра и подпись меряют саму карту — только пока она на месте; кольцо и частицы летят из запомненной точки
    if (dmg && defEl.isConnected) number(defEl, dmg, 'dmg', { big });
    if (crit && defEl.isConnected) label(defEl, $t('Ослепительно!'), 'crit');
    // стиль сильнее или слабее стиля цели — наклейкой у цифры (второй разбор боя, п. 5; раньше — хвостом строки посреди
    // экрана «Карин → Акане · удачный стиль»); вместе с «Ослепительно!» — строкой ниже
    if (adv && defEl.isConnected) label(defEl, adv > 0 ? $t('удачный стиль') : $t('неудачный стиль'), adv > 0 ? 'adv' : 'dis', 40, crit ? 1 : 0);
    if (big) shake(final ? 10 : 7, final ? 440 : 340);
    if (big && !fx.lite && defEl.isConnected) nudge(defEl);
  });
}

// ---------------------------------------------------------------- навыки ролей (подготовка)
// Вызывается на событии «skill», до самого результата (урон, лечение, щит).
export function cast(role, casterEl, delay = 0) {
  if (delay) { later(delay, () => cast(role, casterEl?.isConnected ? casterEl : null)); return delay + (CAST_MS[role] || 0); }
  if (!layer || !casterEl) return 0;
  sfx('cast', role);
  const c = box(casterEl);
  if (role === 'star') return castStar(casterEl, c);
  if (role === 'rebel') return castRebel(casterEl, c);
  if (role === 'muse') return castMuse(casterEl, c);
  if (role === 'icon') return castIcon(casterEl, c);
  return 0;
}
// Звезда — «Ослепительный выход»: софит сверху, папарацци, карта выходит вперёд в золотом сиянии
function castStar(el, c) {
  const coneH = c.bottom + 20, coneW = c.w * 2.2;
  play(spr('cone', coneW, { w: coneW, h: coneH }), [
    { transform: pos(c.x, coneH / 2, 'scaleY(.05)'), opacity: 0 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0.95, offset: 0.25 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0.8, offset: 0.75 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0 },
  ], { duration: 1500, easing: 'ease-out' });
  move(el, [{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.1)', offset: 0.36 }, { transform: 'translateY(-7px) scale(1.07)', offset: 0.85 }, { transform: 'none' }], { duration: 1300 });
  // за картой — золотой круг навыка и растр; поверх — вспышки камер и столбик звёзд (одна картинка вместо шести искр)
  haloAt(c, 'star', 1300);
  htAt(c, 'star', Math.hypot(c.w, c.h) * 1.5, { dur: 900, delay: 100, under: true });
  const shots = few(5);
  for (let k = 0; k < shots; k++) {
    const side = k % 2 ? 1 : -1;
    flareAt({ x: c.x + side * R(c.w * 0.5, c.w * 0.9), y: c.y + R(-c.h * 0.45, c.h * 0.35) }, R(46, 72), 230, 180 + k * 105);
  }
  later(220, () => haptic('light'));
  later(500, () => haptic('light'));
  riseAt(c, 'star', { dur: 1000, delay: 80 });
  return 720;
}
// Бунтарка — «Неловкая пауза»: картинка на миг «заедает» (полосы помех), ухмылка-вспышка
function castRebel(el, c) {
  const bars = few(4);
  for (let k = 0; k < bars; k++) {
    const bar = document.createElement('i');
    bar.className = 'bfx-glitch';
    const h = R(5, 12), y = c.top + R(0.1, 0.9) * c.h;
    bar.style.cssText = `width:${c.w * 1.15}px;height:${h}px;margin:${-h / 2}px 0 0 ${-c.w * 0.575}px;background:${k % 2 ? COLOR.rebel : '#6ff3ff'}`;
    layer.append(bar);
    play(bar, [
      { transform: pos(c.x, y, 'translateX(-10px) scaleX(.6)'), opacity: 0 },
      { transform: pos(c.x, y, 'translateX(8px) scaleX(1)'), opacity: 0.85, offset: 0.2 },
      { transform: pos(c.x, y, 'translateX(-6px)'), opacity: 0.2, offset: 0.45 },
      { transform: pos(c.x, y, 'translateX(4px)'), opacity: 0.8, offset: 0.65 },
      { transform: pos(c.x, y, 'translateX(0)'), opacity: 0 },
    ], { duration: 340, delay: k * 40, easing: 'steps(6)' });
  }
  move(el, [{ transform: 'none' }, { transform: 'translateX(-5px) skewX(-5deg)', offset: 0.25 }, { transform: 'translateX(4px) skewX(4deg)', offset: 0.5 }, { transform: 'translateX(-2px) skewX(-1.5deg)', offset: 0.75 }, { transform: 'none' }], { duration: 380, easing: 'steps(6)' });
  // заряд: линии стягиваются к ней, за картой — фиолетовый круг навыка
  const m = Math.hypot(c.w, c.h);
  haloAt(c, 'rebel', 760);
  linesAt(c, 'rebel', m * 1.7, { dur: 360, inward: true, under: true });
  return 400;
}
// Муза — «Комплимент»: от неё поднимаются ноты и сердечки
function castMuse(el, c) {
  // ноты, плюсы и сердечки поднимаются двумя столбиками-картинками (вместо шести отдельных значков), за картой — круг
  haloAt(c, 'muse', 900);
  riseAt(c, 'muse', { dur: 900 });
  if (!fx.lite) riseAt(c, 'muse', { dur: 1000, delay: 150, dx: c.w * 0.18, k: 0.8 });
  shockAt(c, 'muse', { from: 0.45, to: 1.3, size: Math.max(c.w, c.h), dur: 560 });
  move(el, [{ transform: 'none' }, { transform: 'scale(1.07, .96) rotate(-1.5deg)', offset: 0.3 }, { transform: 'scale(.98, 1.04) rotate(1deg)', offset: 0.62 }, { transform: 'none' }], { duration: 560 });
  return 430;
}
// Икона — «Все взгляды на меня»: вспышка «обложки», рамка-щит собирается из граней
function castIcon(el, c) {
  // «обложка»: вспышка камеры у края карты, за картой — голубой круг навыка
  flareAt({ x: c.x + c.w * 0.42, y: c.top + c.h * 0.14 }, 78, 280);
  haloAt(c, 'icon', 950);
  move(el, [{ transform: 'none' }, { transform: 'scale(1.09)', offset: 0.3 }, { transform: 'scale(1.03)', offset: 0.8 }, { transform: 'none' }], { duration: 900 });
  return 300;
}

// ---------------------------------------------------------------- вставка навыка Mythic / Legendary
// Как кадр-вставка в аниме: косая полоса через экран, по ней бегут линии скорости в цветах редкости
// (Legendary — золото, Mythic — розовый с голубым), выезжает героиня крупно (её арт), имя и название навыка.
// ~0,7 с, только transform и opacity; полоса линий рисуется в canvas один раз на редкость и кодируется в картинку
// не на главном потоке (toBlob). У соперницы полоса зеркальная. Арт крупно прогревает app.js в начале боя.
const CUT = {
  legendary: { a: '#ffc53d', b: '#ff8a3d', ink: '#2b1606' },
  mythic: { a: '#ff2e88', b: '#3fe0ff', ink: '#1c0a26' },
};
const CUT_MS = 720;
const cutArt = {}, cutCanvas = {};
function cutStrip(rarity) {
  if (cutArt[rarity] || cutCanvas[rarity]) return cutArt[rarity] || '';
  const P = CUT[rarity] || CUT.legendary;
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, P.ink); bg.addColorStop(0.5, P.a + '55'); bg.addColorStop(1, P.ink);
  g.fillStyle = P.ink; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 256);
  // линии скорости: длинные и короткие, в два цвета редкости и белым; по краям полосы реже и бледнее
  for (let i = 0; i < 150; i++) {
    const y = R(4, 252), mid = 1 - Math.abs(y - 128) / 128;
    const h = Math.random() < 0.12 ? R(3, 6) : R(0.8, 2.4), x = R(0, 1024), w = R(60, 460);
    g.globalAlpha = R(0.2, 0.95) * (0.35 + 0.65 * mid);
    g.fillStyle = [P.a, P.b, '#ffffff'][(Math.random() * 3) | 0];
    g.fillRect(x, y, w, h);
    if (x + w > 1024) g.fillRect(x - 1024, y, w, h); // полоса повторяется по ширине без шва
  }
  g.globalAlpha = 1;
  cutCanvas[rarity] = c;
  c.toBlob((b) => { if (b && !cutArt[rarity]) cutArt[rarity] = URL.createObjectURL(b); });
  return '';
}
// нужна прямо сейчас: если картинка ещё кодируется в фоне — один раз синхронно
const cutUrl = (rarity) => cutStrip(rarity) || (cutArt[rarity] = cutCanvas[rarity].toDataURL());

// look — вставка каноничного приёма Mythic (battle-own.js): её два цвета вместо общих розового и голубого, свой тёмный
// цвет экрана и название приёма крупно: { a, b, veil, title }
export function cutIn({ rarity = 'legendary', art = '', name = '', skill = '', side = 'A', look = null } = {}) {
  if (!layer || reduced) return 0;
  if (rarity === 'mythic') return cutInMythic({ art, name, skill, side, look });
  const P = CUT[rarity] || CUT.legendary;
  const mid = root.querySelector('.b-mid')?.getBoundingClientRect();
  const y = mid ? mid.top + mid.height / 2 : innerHeight * 0.45;
  const mine = side === 'A';
  const el = document.createElement('div');
  el.className = `bfx-cut ${mine ? 'mine' : 'opp'}`;
  el.style.setProperty('--ca', P.a);
  el.style.setProperty('--cb', P.b);
  el.style.setProperty('--ci', P.ink);
  const strip = cutUrl(rarity);
  el.innerHTML = `<i class="ct-lines" style="background-image:url(${strip})"></i>`
    + (art ? `<div class="ct-art"><img src="${art}" alt="" decoding="async"></div><i class="ct-fade"></i>` : '')
    + `<div class="ct-text">${name ? `<small>${name}</small>` : ''}<b>${skill}</b></div>`;
  layer.append(el);
  const tilt = mine ? -6 : 6, dir = mine ? 1 : -1;
  const at = (k) => pos(innerWidth / 2, y, `rotate(${tilt}deg) scaleY(${k})`);
  play(el, [
    { transform: at(0.02), opacity: 0.6 },
    { transform: at(1.06), opacity: 1, offset: 0.14, easing: OUT },
    { transform: at(1), opacity: 1, offset: 0.22 },
    { transform: at(1), opacity: 1, offset: 0.84, easing: IN },
    { transform: at(0.02), opacity: 0.4 },
  ], { duration: CUT_MS, easing: 'linear' });
  const opt = { duration: CUT_MS, fill: 'both' };
  el.querySelector('.ct-lines').animate([{ transform: 'none' }, { transform: `translateX(${-dir * 33}%)` }], { ...opt, easing: 'linear' });
  el.querySelector('.ct-art')?.animate([
    { transform: `translateX(${dir * 45}%)`, opacity: 0 },
    { transform: 'none', opacity: 1, offset: 0.26, easing: OUT },
    { transform: `translateX(${-dir * 7}%)`, opacity: 1 },
  ], { ...opt, easing: 'linear' });
  el.querySelector('.ct-text').animate([
    { transform: `translateX(${-dir * 40}px)`, opacity: 0 },
    { transform: `translateX(${-dir * 40}px)`, opacity: 0, offset: 0.14 },
    { transform: 'none', opacity: 1, offset: 0.34, easing: OUT },
    { transform: `translateX(${dir * 12}px)`, opacity: 1 },
  ], { ...opt, easing: 'linear' });
  haptic('medium');
  sfx('cutin', rarity);
  return CUT_MS;
}

// Вставка Mythic — не полоса, а кадр манги во весь рост: экран темнеет, фокус-линии розовым и голубым сходятся к центру,
// вертикальный кадр с героиней влетает в двойной рамке, снизу табличка с именем и навыком; уходит кадр, разрезаясь
// по диагонали на две половины, которые разлетаются. Пока кадр на экране, он не стоит: камера наезжает на героиню,
// по кадру бегут линии скорости и проходит блик, розовая и голубая рамки дрожат (сдвиг цветов), фокус-линии
// поворачиваются, табличка падает штампом и по ней проходит блеск, на прилёте разлетаются искры, перед разлётом
// кадр рассекает светлая черта. ~1,1 с, только transform/opacity; диагональ — неподвижный clip-path у половин,
// фокус-линии и линии скорости рисуются в canvas один раз.
const CUT_M_MS = 1100;
// Линии и искры вставки рисуются в canvas один раз на пару цветов: общая — розовый с голубым, у каноничного приёма
// (look) — два цвета героини. Виды: speed — линии скорости поверх кадра (только сами линии на прозрачном: тёмная
// подложка полосы Legendary затемнила бы арт), rays — фокус-линии, ring и rise — искры (две готовые картинки, вспышка
// кольцом и столбик поднимающихся искр, а не 26 отдельных спрайтов: каждый спрайт в бою пересчитывается в каждом кадре,
// замер на CPU x4: искры одни давали +60% работы потока).
const CUT_M = ['#ff2e88', '#3fe0ff'];
const cutMUrl = {}, cutMCanvas = {};
function cutM(kind, a = CUT_M[0], b = CUT_M[1]) {
  const key = `${kind}|${a}|${b}`;
  if (cutMUrl[key] || cutMCanvas[key]) return cutMUrl[key] || '';
  const cols = [a, b, '#ffffff'], c = document.createElement('canvas');
  let g;
  if (kind === 'speed') {
    c.width = 512; c.height = 512; g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const y = R(0, 512), w = R(80, 300), x = R(0, 512), h = Math.random() < 0.15 ? R(2.5, 4) : R(0.8, 2.2);
      g.globalAlpha = R(0.3, 0.85);
      g.fillStyle = cols[(Math.random() * 3) | 0];
      g.fillRect(x, y, w, h);
      if (x + w > 512) g.fillRect(x - 512, y, w, h); // повторяется по ширине без шва
    }
  } else if (kind === 'rays') {
    const S = 512, m = S / 2;
    c.width = c.height = S; g = c.getContext('2d');
    for (let i = 0; i < 150; i++) {
      const an = (i / 150) * Math.PI * 2 + R(-0.02, 0.02), r0 = m * R(0.34, 0.58), dw = R(0.004, 0.016);
      g.globalAlpha = R(0.25, 0.85);
      g.fillStyle = cols[(Math.random() * 3) | 0];
      g.beginPath();
      g.moveTo(m + Math.cos(an) * r0, m + Math.sin(an) * r0);
      g.lineTo(m + Math.cos(an - dw) * m * 1.45, m + Math.sin(an - dw) * m * 1.45);
      g.lineTo(m + Math.cos(an + dw) * m * 1.45, m + Math.sin(an + dw) * m * 1.45);
      g.closePath(); g.fill();
    }
  } else {
    const ring = kind === 'ring', W = ring ? 320 : 200, H = ring ? 320 : 360;
    c.width = W; c.height = H; g = c.getContext('2d');
    const starAt = (x, y, s, col) => {
      g.save(); g.translate(x, y); g.rotate(R(0, Math.PI));
      g.shadowColor = col; g.shadowBlur = s * 0.9; g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s * 0.12, -s * 0.12, s, 0); g.quadraticCurveTo(s * 0.12, s * 0.12, 0, s);
      g.quadraticCurveTo(-s * 0.12, s * 0.12, -s, 0); g.quadraticCurveTo(-s * 0.12, -s * 0.12, 0, -s); g.fill();
      g.restore();
    };
    if (ring) { // вспышка: искры кольцом от краёв кадра наружу
      for (let i = 0; i < 26; i++) { const an = (i / 26) * Math.PI * 2 + R(-0.12, 0.12), r = R(95, 150); starAt(W / 2 + Math.cos(an) * r, H / 2 + Math.sin(an) * r, R(5, 9), cols[i % 3]); }
    } else { // столбик: искры вразброс по высоте — поднимается вдоль кадра
      for (let i = 0; i < 9; i++) starAt(R(20, W - 20), R(20, H - 20), R(4, 7), cols[i % 2]);
    }
  }
  g.globalAlpha = 1;
  cutMCanvas[key] = c;
  c.toBlob((bl) => { if (bl && !cutMUrl[key]) cutMUrl[key] = URL.createObjectURL(bl); });
  return '';
}
// нужна прямо сейчас: если картинка ещё кодируется в фоне — один раз синхронно
const cutMNow = (kind, a = CUT_M[0], b = CUT_M[1]) => cutM(kind, a, b) || (cutMUrl[`${kind}|${a}|${b}`] = cutMCanvas[`${kind}|${a}|${b}`].toDataURL());
// вставка каноничного приёма скоро понадобится (героиня вышла в бой): её линии и искры — заранее, не в ходу боя
export function cutWarm(look) { if (look?.a) for (const k of ['speed', 'rays', 'ring', 'rise']) cutM(k, look.a, look.b); }
function sparkEl(kind, w, h, a, b) {
  const el = document.createElement('i');
  el.className = 'bfx-s';
  el.style.cssText = `width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;margin:${(-h / 2).toFixed(0)}px 0 0 ${(-w / 2).toFixed(0)}px;background-image:url(${cutMNow(kind, a, b)})`;
  layer.append(el);
  return el;
}

function cutInMythic({ art = '', name = '', skill = '', side = 'A', look = null } = {}) {
  const mine = side === 'A', dir = mine ? 1 : -1;
  const ca = look?.a || CUT_M[0], cb = look?.b || CUT_M[1];
  const mid = root.querySelector('.b-mid')?.getBoundingClientRect();
  const cy = mid ? mid.top + mid.height / 2 : innerHeight * 0.45;
  const ph = Math.min(innerHeight * 0.5, 420), pw = ph * 0.66, rs = Math.hypot(innerWidth, innerHeight) * 1.25;
  const el = document.createElement('div');
  el.className = `bfx-cutm ${mine ? 'mine' : 'opp'}`;
  el.style.cssText = `--cx:${(innerWidth / 2).toFixed(1)}px;--cy:${cy.toFixed(1)}px;--pw:${pw.toFixed(1)}px;--ph:${ph.toFixed(1)}px;--rs:${rs.toFixed(1)}px`
    + (look ? `;--ca:${ca};--cb:${cb}${look.veil ? `;--cv:${look.veil}` : ''}${look.soft ? `;--cs:${look.soft}` : ''}` : '');
  const panel = `<div class="cm-panel">${art ? `<img src="${art}" alt="" decoding="async">` : '<i class="cm-ph"></i>'}`
    + `<i class="cm-speed" style="background-image:url(${cutMNow('speed', ca, cb)})"></i><i class="cm-gloss"></i></div>`;
  el.innerHTML = `<i class="cm-veil"></i><i class="cm-rays" style="background-image:url(${cutMNow('rays', ca, cb)})"></i>`
    + `<i class="cm-frame p"></i><i class="cm-frame c"></i>`
    + `<div class="cm-half a">${panel}</div><div class="cm-half b">${panel}</div><i class="cm-slash"></i>`
    + `<div class="cm-plate">${look?.title ? `<small>${name ? `${name} · ` : ''}${skill}</small><b>${look.title}</b>` : `${name ? `<small>${name}</small>` : ''}<b>${skill}</b>`}<i class="cm-shine"></i></div>`;
  layer.append(el);
  const T = CUT_M_MS, f = (ms) => ms / T, tilt = -4 * dir;
  const LAND = 280, SPLIT = 840; // кадр приземлился · начал расходиться
  const opt = { duration: T, fill: 'both', easing: 'linear' };
  play(el, [{ opacity: 1 }, { opacity: 1, offset: f(1040) }, { opacity: 0 }], { duration: T, easing: 'linear' });
  const q = (s) => el.querySelector(s);
  const all = (s, frames) => el.querySelectorAll(s).forEach((x) => x.animate(frames, opt)); // в обеих половинах кадра одинаково
  q('.cm-veil').animate([{ opacity: 0 }, { opacity: 1, offset: f(180) }, { opacity: 1, offset: f(SPLIT) }, { opacity: 0 }], opt);
  // фокус-линии: сходятся, вздрагивают на приземлении кадра и медленно поворачиваются, пока он на экране
  q('.cm-rays').animate([
    { transform: `scale(1.4) rotate(${-10 * dir}deg)`, opacity: 0 },
    { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: f(LAND), easing: OUT },
    { transform: `scale(1.06) rotate(${3 * dir}deg)`, opacity: 1, offset: f(LAND + 80) },
    { transform: `scale(.98) rotate(${13 * dir}deg)`, opacity: 1, offset: f(SPLIT) },
    { transform: `scale(1.14) rotate(${18 * dir}deg)`, opacity: 0 },
  ], opt);
  // две рамки — розовая и голубая: влетают разведёнными, сходятся на кадре и дрожат вокруг него, как сдвиг цветов
  [['.cm-frame.p', -1], ['.cm-frame.c', 1]].forEach(([s, k]) => q(s).animate([
    { transform: `translate(${k * 26 * dir}px, ${k * -14}px) scale(1.3) rotate(${tilt}deg)`, opacity: 0 },
    { transform: `translate(${k * 26 * dir}px, ${k * -14}px) scale(1.3) rotate(${tilt}deg)`, opacity: 0, offset: f(80) },
    { transform: `translate(${k * 4}px, ${k * -3}px) rotate(${tilt}deg)`, opacity: 1, offset: f(300), easing: OUT },
    { transform: `translate(${k * 8}px, ${k * -5}px) rotate(${tilt}deg)`, opacity: 1, offset: f(380) },
    { transform: `translate(${k * 2}px, ${k * -1}px) rotate(${tilt}deg)`, opacity: 1, offset: f(470) },
    { transform: `translate(${k * 7}px, ${k * -4}px) rotate(${tilt}deg)`, opacity: 1, offset: f(580) },
    { transform: `translate(${k * 3}px, ${k * -2}px) rotate(${tilt}deg)`, opacity: 1, offset: f(700) },
    { transform: `translate(${k * 6}px, ${k * -4}px) rotate(${tilt}deg)`, opacity: 1, offset: f(SPLIT) },
    { transform: `translate(${k * 14}px, ${k * -9}px) scale(1.06) rotate(${tilt}deg)`, opacity: 0, offset: f(980) },
    { opacity: 0 },
  ], opt));
  // кадр влетает целиком и чуть надвигается, на выходе половины расходятся по диагонали
  [['.cm-half.a', -1], ['.cm-half.b', 1]].forEach(([s, k]) => q(s).animate([
    { transform: `scale(1.45) rotate(${tilt}deg)`, opacity: 0 },
    { transform: `scale(1.45) rotate(${tilt}deg)`, opacity: 0, offset: f(100) },
    { transform: `scale(.96) rotate(${tilt}deg)`, opacity: 1, offset: f(LAND), easing: OUT },
    { transform: `rotate(${tilt}deg)`, opacity: 1, offset: f(LAND + 60) },
    { transform: `scale(1.025) rotate(${tilt}deg)`, opacity: 1, offset: f(SPLIT), easing: IN },
    { transform: `translate(${k * pw * 0.42}px, ${k * ph * 0.22}px) rotate(${tilt + k * 6}deg)`, opacity: 0 },
  ], opt));
  // камера наезжает на героиню
  all('.cm-panel img, .cm-panel .cm-ph', [
    { transform: 'scale(1.2) translateY(3%)' },
    { transform: 'scale(1.2) translateY(3%)', offset: f(100) },
    { transform: 'scale(1.05)', offset: f(LAND + 60), easing: OUT },
    { transform: 'scale(1.12) translateY(-2.5%)', offset: f(SPLIT) },
    { transform: 'scale(1.14) translateY(-3%)' },
  ]);
  // линии скорости по кадру
  all('.cm-speed', [
    { transform: 'none', opacity: 0 },
    { transform: `translateX(${-dir * 5}%)`, opacity: 0.5, offset: f(LAND + 20) },
    { transform: `translateX(${-dir * 27}%)`, opacity: 0.32, offset: f(SPLIT) },
    { transform: `translateX(${-dir * 33}%)`, opacity: 0 },
  ]);
  // блик по кадру — один проход
  all('.cm-gloss', [
    { transform: 'translateX(-130%)', opacity: 0 },
    { transform: 'translateX(-130%)', opacity: 0, offset: f(420) },
    { transform: 'translateX(-40%)', opacity: 1, offset: f(520) },
    { transform: 'translateX(270%)', opacity: 0.9, offset: f(760) },
    { transform: 'translateX(270%)', opacity: 0 },
  ]);
  // табличка падает штампом, по ней проходит блеск
  q('.cm-plate').animate([
    { transform: 'translateY(-10px) scale(1.5)', opacity: 0 },
    { transform: 'translateY(-10px) scale(1.5)', opacity: 0, offset: f(300) },
    { transform: 'scale(.94)', opacity: 1, offset: f(390), easing: IN },
    { transform: 'scale(1.03)', opacity: 1, offset: f(450), easing: OUT },
    { transform: 'none', opacity: 1, offset: f(510) },
    { transform: 'none', opacity: 1, offset: f(SPLIT) },
    { transform: 'translateY(-8px)', opacity: 0, offset: f(980) },
    { opacity: 0 },
  ], opt);
  q('.cm-shine').animate([
    { transform: 'translateX(-120%)', opacity: 0 },
    { transform: 'translateX(-120%)', opacity: 0, offset: f(520) },
    { transform: 'translateX(-20%)', opacity: 1, offset: f(600) },
    { transform: 'translateX(300%)', opacity: 0.8, offset: f(800) },
    { transform: 'translateX(300%)', opacity: 0 },
  ], opt);
  // разрез: по диагонали кадра пробегает светлая черта — и половины расходятся
  const cutAng = (Math.atan2(-0.26 * ph, pw) * 180) / Math.PI + tilt;
  q('.cm-slash').animate([
    { transform: `translate(-50%, -50%) rotate(${cutAng}deg) scaleX(0)`, opacity: 0 },
    { transform: `translate(-50%, -50%) rotate(${cutAng}deg) scaleX(0)`, opacity: 0, offset: f(SPLIT - 50) },
    { transform: `translate(-50%, -50%) rotate(${cutAng}deg) scaleX(1)`, opacity: 1, offset: f(SPLIT + 20), easing: OUT },
    { transform: `translate(-50%, -50%) rotate(${cutAng}deg) scaleX(1.12)`, opacity: 0, offset: f(SPLIT + 150) },
    { opacity: 0 },
  ], opt);
  const at = { x: innerWidth / 2, y: cy };
  flashAt(at, ph * 0.9, 220, LAND - 10);
  later(LAND - 10, () => haptic('heavy'));
  // искры от краёв кадра, розовые и голубые: одна картинка-кольцо раскрывается и гаснет
  const ringEl = sparkEl('ring', pw * 2.1, pw * 2.1, ca, cb);
  play(ringEl, [
    { transform: pos(at.x, at.y, 'scale(.45) rotate(0deg)'), opacity: 0 },
    { transform: pos(at.x, at.y, 'scale(.95) rotate(10deg)'), opacity: 1, offset: 0.3 },
    { transform: pos(at.x, at.y, 'scale(1.3) rotate(22deg)'), opacity: 0 },
  ], { duration: 820, delay: LAND - 10, easing: OUT });
  // пока кадр на экране — искры поднимаются вдоль него (две половины столбика по бокам)
  // правой половине разворот не нужен — пустая добавка, а не 'none': «translate(…) none» браузер кадром не считает, и правый
  // столбик искр стоял в углу экрана, а не у кадра (20.11.2026, предупреждение «Invalid keyframe value» во вставке Mythic)
  [-1, 1].forEach((k) => play(sparkEl('rise', pw * 0.62, ph * 1.05, ca, cb), [
    { transform: pos(at.x + k * pw * 0.42, cy + ph * 0.12, k < 0 ? 'scaleX(-1)' : ''), opacity: 0 },
    { transform: pos(at.x + k * pw * 0.42, cy - ph * 0.08, k < 0 ? 'scaleX(-1)' : ''), opacity: 1, offset: 0.35 },
    { transform: pos(at.x + k * pw * 0.42, cy - ph * 0.32, k < 0 ? 'scaleX(-1)' : ''), opacity: 0 },
  ], { duration: 900, delay: LAND + 60 + (k > 0 ? 90 : 0), easing: 'ease-out' }));
  later(SPLIT, () => haptic('light'));
  sfx('cutin', 'mythic');
  return T;
}

// ---------------------------------------------------------------- навыки ролей (результат)
// урон навыком: Звезда — золотая комета, Бунтарка — фиолетовая ломаная молния
export function skillHit(role, casterEl, defEl, { crit = false, adv = 0, final = false, dmg = '', onImpact } = {}) {
  if (!layer || !casterEl || !defEl) { onImpact?.(); return 0; }
  if (final) finale(defEl);
  const a = box(casterEl), d = box(defEl);
  if (role === 'star') {
    sfx('comet');
    const h = R(30, 60) * (Math.random() < 0.5 ? 1 : -1);
    const pts = arc(a, d, h, 9);
    const dur = 330;
    ribbon(a, d, h, COLOR.star, dur, 0);
    play(spr('glow-star', 70), pts.map((p) => ({ transform: pos(p.x, p.y), opacity: 1 })), { duration: dur, easing: IN });
    if (art['skill-star-comet']) {
      // комета повёрнута по касательной к дуге: хвост тянется за звездой
      play(spr('skill-star-comet', 150, { w: 150, h: 75 }), pts.map((p, i) => {
        const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
        return { transform: pos(p.x, p.y, `rotate(${Math.atan2(q.y - o.y, q.x - o.x)}rad) translateX(-64px)`), opacity: 1 };
      }), { duration: dur, easing: IN });
    } else {
      play(spr('star-star', 44), pts.map((p, i) => ({ transform: pos(p.x, p.y, `rotate(${i * 45}deg)`), opacity: 1 })), { duration: dur, easing: IN });
    }
    const trail = few(6);
    for (let k = 1; k <= trail; k++) {
      const p = pts[Math.round((k / (trail + 1)) * (pts.length - 1))];
      play(spr('star-star', R(10, 18)), [
        { transform: pos(p.x, p.y, 'scale(0)'), opacity: 1 },
        { transform: pos(p.x + R(-8, 8), p.y + R(-8, 8), 'scale(1)'), opacity: 1, offset: 0.25 },
        { transform: pos(p.x + R(-14, 14), p.y + R(6, 22), 'scale(.2)'), opacity: 0 },
      ], { duration: 560, delay: (k / (trail + 1)) * dur * 1.1 });
    }
    later(dur, () => {
      impact(defEl, a, { kind: 'star', crit: true, adv, final, dmg, onImpact });
      htAt(d, 'star', Math.max(d.w, d.h) * 2, { dur: 620, under: true });
      if (art['skill-star-burst']) {
        const S0 = Math.max(d.w, d.h) * 1.5;
        play(spr('skill-star-burst', S0), [
          { transform: pos(d.x, d.y, 'scale(.3) rotate(-20deg)'), opacity: 0 },
          { transform: pos(d.x, d.y, 'scale(1) rotate(0deg)'), opacity: 1, offset: 0.25 },
          { transform: pos(d.x, d.y, 'scale(1.25) rotate(12deg)'), opacity: 0 },
        ], { duration: 620, easing: OUT });
      }
    });
    return dur + (final ? 900 : 560);
  }
  // Бунтарка: молния тушью (контур, цвет, белая середина) с двумя ветками рисуется за 0,15 с и в момент удара бьёт
  // второй раз по другому пути — вспышкой
  sfx('zap');
  const boltPts = () => {
    const pts = [a], steps = 6;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      pts.push({ x: a.x + (d.x - a.x) * t + R(-26, 26), y: a.y + (d.y - a.y) * t + R(-14, 14) });
    }
    pts.push(d);
    return pts;
  };
  const boltSvg = (pts, branch) => {
    const base = Math.atan2(d.y - a.y, d.x - a.x);
    const forks = !branch || fx.lite ? [] : [2, 4].map((i, n) => {
      const p = pts[i], ang = base + (n ? -0.85 : 0.9) + R(-0.2, 0.2), bend = ang + R(-0.7, 0.7);
      const q = { x: p.x + Math.cos(ang) * R(20, 32), y: p.y + Math.sin(ang) * R(20, 32) };
      return pathOf([p, q, { x: q.x + Math.cos(bend) * R(12, 22), y: q.y + Math.sin(bend) * R(12, 22) }]);
    });
    const main = pathOf(pts), tri = (p, f) => ['bi', 'bg', 'bc'].map((cls) => `<path d="${p}" pathLength="1" class="${cls}${f}"/>`).join('');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'bfx-svg');
    // ветки — под основной ломаной, одной группой: она проявляется, когда молния до них дошла
    svg.innerHTML = `${forks.length ? `<g class="fk">${forks.map((p) => tri(p, ' f')).join('')}</g>` : ''}<g class="mn">${tri(main, '')}</g>`;
    layer.append(svg);
    return svg;
  };
  const svg = boltSvg(boltPts(), true);
  for (const p of svg.querySelectorAll('.mn path')) p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 150, fill: 'both', easing: 'ease-in' });
  svg.querySelector('.fk')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 60, delay: 80, fill: 'both' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 400 });
  later(150, () => {
    if (layer && !fx.lite) play(boltSvg(boltPts(), false), [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 210, easing: 'steps(3)' });
    impact(defEl, a, { kind: 'rebel', crit, adv, final, dmg, onImpact, power: 0.8 });
    if (art['skill-rebel-glitch']) {
      const S0 = Math.max(d.w, d.h) * 1.15;
      play(spr('skill-rebel-glitch', S0), [
        { transform: pos(d.x, d.y, 'scale(.4)'), opacity: 0 },
        { transform: pos(d.x + 6, d.y, 'scale(1.05) skewX(-6deg)'), opacity: 1, offset: 0.2 },
        { transform: pos(d.x - 5, d.y, 'scale(1) skewX(5deg)'), opacity: 0.7, offset: 0.45 },
        { transform: pos(d.x + 3, d.y, 'scale(1.08)'), opacity: 0.9, offset: 0.65 },
        { transform: pos(d.x, d.y, 'scale(1.15)'), opacity: 0 },
      ], { duration: 460, easing: 'steps(7)' });
    }
  });
  return 150 + (final ? 900 : 430);
}
// Смущение: над картой «…», капелька, карта съёживается
export function stun(defEl, { onImpact } = {}) {
  if (!layer || !defEl) { onImpact?.(); return 0; }
  sfx('stun');
  const d = box(defEl);
  onImpact?.();
  const pauseArt = !!art['skill-rebel-pause'];
  play(pauseArt ? spr('skill-rebel-pause', 92, { w: 92, h: 61 }) : spr('pause', 62, { w: 62, h: 42 }), [
    { transform: pos(d.x + d.w * 0.18, d.top - 8, 'scale(.2) rotate(-10deg)'), opacity: 0 },
    { transform: pos(d.x + d.w * 0.18, d.top - 16, 'scale(1.12) rotate(4deg)'), opacity: 1, offset: 0.16 },
    { transform: pos(d.x + d.w * 0.18, d.top - 14, 'scale(1) rotate(0deg)'), opacity: 1, offset: 0.3 },
    { transform: pos(d.x + d.w * 0.18, d.top - 18, 'scale(1)'), opacity: 1, offset: 0.85 },
    { transform: pos(d.x + d.w * 0.18, d.top - 22, 'scale(.9)'), opacity: 0 },
  ], { duration: 1300, easing: SPRING });
  // у нарисованного пузыря капелька своя
  if (!pauseArt) play(spr('drop', 16, { w: 16, h: 22 }), [
    { transform: pos(d.x - d.w * 0.3, d.top + d.h * 0.12), opacity: 0 },
    { transform: pos(d.x - d.w * 0.3, d.top + d.h * 0.14), opacity: 1, offset: 0.2 },
    { transform: pos(d.x - d.w * 0.32, d.top + d.h * 0.42), opacity: 0 },
  ], { duration: 1000, delay: 120, easing: 'ease-in' });
  // карта съёживается и покачивается, по ней расходится кольцо
  move(defEl, [{ transform: 'none' }, { transform: 'scale(.92, .96) translateY(4px)', offset: 0.2 }, { transform: 'scale(.96) rotate(-2.5deg)', offset: 0.42 }, { transform: 'scale(.97) rotate(2deg)', offset: 0.62 },
    { transform: 'rotate(-1deg)', offset: 0.82 }, { transform: 'none' }], { duration: 760 });
  shockAt(d, 'rebel', { from: 0.5, to: 1.2, size: Math.max(d.w, d.h) * 0.9, dur: 420 });
  number(defEl, $t('Смущение'), 'stun', { delay: 80 });
  haptic('light');
  return 650;
}
// Комплимент: лента нот и сердец к союзнице, мягкое сияние, искры вверх, «+N»
export function heal(casterEl, allyEl, { amt = '', onImpact } = {}) {
  if (!layer || !allyEl) { onImpact?.(); return 0; }
  sfx('healGo');
  const t = box(allyEl);
  let travel = 0;
  if (casterEl && casterEl !== allyEl) {
    const a = box(casterEl);
    const n = few(6);
    travel = 420;
    ribbon(a, t, R(36, 60) * (Math.random() < 0.5 ? 1 : -1), COLOR.muse, 380, 0, true); // лента тушью, вдоль неё летят ноты
    for (let k = 0; k < n; k++) {
      const pts = arc(a, { x: t.x + R(-10, 10), y: t.y + R(-12, 12) }, R(40, 80) * (k % 2 ? 1 : -1), 6);
      const custom = k === 0 && art['skill-muse-heart'];
      const s = R(16, 22);
      play(custom ? spr('skill-muse-heart', 46) : k % 2 ? spr('inote-muse', 0, { w: s * 0.86, h: s }) : spr('iheart-muse', s), pts.map((p, i) => ({ transform: pos(p.x, p.y, `rotate(${Math.sin(i * 1.3) * 20}deg)`), opacity: i ? 1 : 0 })), { duration: travel, delay: k * 50, easing: 'cubic-bezier(.45,.05,.55,.95)' });
    }
    travel += (n - 1) * 50 * 0.5;
  }
  later(travel, () => {
    sfx('heal');
    onImpact?.();
    htAt(t, 'muse', Math.hypot(t.w, t.h) * 1.45, { dur: 800, under: true });
    shockAt(t, 'muse', { from: 0.4, to: 1.4, size: Math.max(t.w, t.h), dur: 600 });
    // крылатое сердце поднимается над союзницей
    if (art['skill-muse-heart']) {
      const S0 = t.w * 0.75;
      play(spr('skill-muse-heart', S0), [
        { transform: pos(t.x, t.y, 'scale(.4)'), opacity: 0 },
        { transform: pos(t.x, t.y - t.h * 0.15, 'scale(1.05)'), opacity: 1, offset: 0.3 },
        { transform: pos(t.x, t.y - t.h * 0.3, 'scale(1)'), opacity: 0.9, offset: 0.7 },
        { transform: pos(t.x, t.y - t.h * 0.5, 'scale(.8)'), opacity: 0 },
      ], { duration: 1000, easing: OUT });
    }
    // плюсы, сердечки и искры поднимаются вдоль карты двумя столбиками-картинками (было девять отдельных значков)
    riseAt(t, 'muse', { dur: 950 });
    if (!fx.lite) riseAt(t, 'muse', { dur: 1050, delay: 160, dx: -t.w * 0.16, k: 0.82 });
    move(allyEl, [{ transform: 'none' }, { transform: 'scale(1.08, .95)', offset: 0.25 }, { transform: 'scale(.97, 1.05)', offset: 0.55 }, { transform: 'none' }], { duration: 560 });
    if (amt) number(allyEl, amt, 'heal');
    haptic('light');
  });
  return travel + 620;
}
// Все взгляды на меня: шестигранный щит собирается вокруг Иконы, от соперниц тянутся «взгляды»
// bare — щит уже показала сама способность («Шипы», «Овации», «Отражение» — battle-abilities.js): только «взгляды»,
// кольцо и число, и встаёт всё сразу
export function taunt(casterEl, enemyEls = [], { shield = '', onImpact, bare = false } = {}) {
  if (!layer || !casterEl) { onImpact?.(); return 0; }
  if (!bare) sfx('shield');
  const c = box(casterEl);
  // нарисованный щит вытянут под карту (3:4), старый спрайт — почти правильный шестиугольник
  const shieldArt = !!art['skill-icon-shield'];
  const W = shieldArt ? c.w * 1.7 : Math.max(c.w, c.h * 0.9) * 1.25, H = shieldArt ? W / 0.75 : W * 1.1;
  if (!bare) play(spr(shieldArt ? 'skill-icon-shield' : 'hex', W, { w: W, h: H }), [
    // сборка — пружиной, потом щит держится на карте и мягко гаснет (плавность по участкам, а не на всю анимацию)
    { transform: pos(c.x, c.y, 'scale(1.6) rotate(-30deg)'), opacity: 0, easing: OUT },
    { transform: pos(c.x, c.y, 'scale(.96) rotate(0deg)'), opacity: 1, offset: 0.3 },
    { transform: pos(c.x, c.y, 'scale(1)'), opacity: 0.9, offset: 0.75, easing: 'ease-in' },
    { transform: pos(c.x, c.y, 'scale(1.04)'), opacity: 0 },
  ], { duration: 1300, easing: 'linear' });
  // грани прилетают в рамку
  const n = bare ? 0 : few(4);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    play(spr('shard-icon', 18), [
      { transform: pos(c.x + Math.cos(a) * W * 0.9, c.y + Math.sin(a) * H * 0.9, `rotate(${k * 60}deg) scale(1.2)`), opacity: 0 },
      { transform: pos(c.x + Math.cos(a) * W * 0.45, c.y + Math.sin(a) * H * 0.45, `rotate(${k * 60 + 90}deg) scale(1)`), opacity: 1, offset: 0.7 },
      { transform: pos(c.x + Math.cos(a) * W * 0.42, c.y + Math.sin(a) * H * 0.42, `rotate(${k * 60 + 110}deg) scale(.3)`), opacity: 0 },
    ], { duration: 420, delay: k * 25, easing: IN });
  }
  // «взгляды»: от каждой соперницы к Иконе — тонкий луч
  enemyEls.filter(Boolean).forEach((e, k) => {
    const s = box(e);
    const ang = (Math.atan2(c.y - s.y, c.x - s.x) * 180) / Math.PI, L = Math.hypot(c.x - s.x, c.y - s.y);
    play(spr('ink-icon', L, { w: L, h: 15 }), [
      { transform: pos((s.x + c.x) / 2, (s.y + c.y) / 2, `rotate(${ang}deg) scaleX(.05)`), opacity: 0 },
      { transform: pos((s.x + c.x) / 2, (s.y + c.y) / 2, `rotate(${ang}deg) scaleX(1)`), opacity: 0.95, offset: 0.35 },
      { transform: pos((s.x + c.x) / 2, (s.y + c.y) / 2, `rotate(${ang}deg) scaleX(1)`), opacity: 0 },
    ], { duration: 700, delay: (bare ? 20 : 260) + k * 60, easing: 'ease-out' });
  });
  later(bare ? 60 : 330, () => {
    onImpact?.();
    // щит встал: кольцо и линии удара от него, карта «упирается»
    const m = Math.max(c.w, c.h);
    shockAt(c, 'icon', { from: 0.5, to: 1.35, size: m, dur: 520 });
    linesAt(c, 'icon', m * 1.75, { dur: 330 });
    if (casterEl.isConnected) move(casterEl, [{ transform: 'none' }, { transform: 'scale(1.07, .95)', offset: 0.3 }, { transform: 'scale(.98, 1.03)', offset: 0.65 }, { transform: 'none' }], { duration: 380 });
    if (shield) number(casterEl, shield, 'shield');
    haptic('medium');
  });
  return bare ? 480 : 900;
}

// ---------------------------------------------------------------- приёмы королев (Испытания)
// Королева одна против пятёрки и раз в несколько ходов делает свой приём: перед ним — вставка во весь экран (app.js),
// потом сам приём (queenMove). Удары приёма по подиуму (событие qhit) — queenHit: стрела-сердце Хэнкок, хлыст Мицури.
// Как и навыки ролей: спрайты рисуются в canvas один раз, двигаются только transform и opacity (линии печати, разряды
// и хлыст — короткая отрисовка SVG-штриха), элементы живут меньше полутора секунд и сами удаляются.
export const QUEEN_MS = { heal: 1300, surge: 1150, crows: 1600, drain: 1550, armor: 1450, aoe: 780, cleave: 640,
  // боссы-злодеи (09.11.2026)
  cage: 1000, tsukuyomi: 1750, mirage: 1100, shrine: 950, regen: 1250, rumbling: 1150, gun: 520, adapt: 1150, death: 900, riptide: 1350 };
const pathOf = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
// несколько штрихов в одном SVG: у каждого пути — подложка-свечение и светлая середина (классы в battle.css)
function svgPaths(list, cls) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bfx-svg');
  svg.innerHTML = list.map((d) => cls.map((c) => `<path d="${d}" pathLength="1" class="${c}"/>`).join('')).join('');
  layer.append(svg);
  return svg;
}
function drawOn(svg, dur, { delay = 0, stagger = 0, easing = 'ease-out' } = {}) {
  [...svg.querySelectorAll('path')].forEach((p, i) => p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
    { duration: dur, delay: delay + Math.floor(i / 2) * stagger, fill: 'both', easing }));
}

export function queenMove(kind, qEl, opts = {}) {
  const fn = { heal: qHeal, surge: qSurge, crows: qCrows, drain: qDrain, armor: qArmor, aoe: qAoe, cleave: qCleave,
    cage: qCage, tsukuyomi: qTsukuyomi, mirage: qMirage, shrine: qShrine, regen: qRegen, rumbling: qRumbling, gun: qGun, adapt: qAdapt, death: qDeath,
    riptide: qRiptide }[kind];
  if (!layer || !qEl || !fn || reduced) { opts.onImpact?.(); return 0; }
  return fn(qEl, box(qEl), opts);
}

// Цунаде — «Печать сотни»: ромб на лбу вспыхивает, от него по карте бегут линии печати, Харизма возвращается
function qHeal(el, c, { amt = '', onImpact }) {
  sfx('qmove', 'heal');
  const top = { x: c.x, y: c.top + c.h * 0.2 };
  play(spr('seal', 46), [
    { transform: pos(top.x, top.y, 'scale(.2) rotate(-90deg)'), opacity: 0 },
    { transform: pos(top.x, top.y, 'scale(1.3) rotate(0deg)'), opacity: 1, offset: 0.22 },
    { transform: pos(top.x, top.y, 'scale(1)'), opacity: 1, offset: 0.7 },
    { transform: pos(top.x, top.y, 'scale(1.5)'), opacity: 0 },
  ], { duration: 1250 });
  flashAt(top, 90, 260, 120);
  const n = few(8), lines = [];
  for (let k = 0; k < n; k++) {
    const dir = k % 2 ? 1 : -1, lane = Math.floor(k / 2) + 1;
    let x = top.x, y = top.y;
    const pts = [{ x, y }];
    for (let s = 0; s < 4; s++) {
      x += dir * c.w * (s ? R(0.03, 0.09) : 0.07 * lane);
      y += c.h * R(0.1, 0.19);
      pts.push({ x: Math.max(c.left + 5, Math.min(c.right - 5, x)), y: Math.min(c.bottom - 8, y) });
    }
    lines.push(pathOf(pts));
  }
  const svg = svgPaths(lines, ['sg', 'sc']);
  drawOn(svg, 380, { delay: 220, stagger: 35 });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], { duration: 1250, easing: 'ease-in' });
  later(560, () => {
    sfx('heal');
    onImpact?.();
    glowAt(c, 'muse', Math.max(c.w, c.h) * 1.5, 800, 0, 0.75);
    ringAt(c, 'seal', { from: 0.4, to: 1.5, size: Math.max(c.w, c.h), dur: 620 });
    const m = few(8);
    for (let k = 0; k < m; k++) {
      const x0 = c.x + R(-c.w * 0.45, c.w * 0.45), y0 = c.bottom - R(0, c.h * 0.3);
      play(spr(k % 3 ? 'star-muse' : 'star-white', R(9, 15)), [
        { transform: pos(x0, y0, 'scale(.3)'), opacity: 0 },
        { transform: pos(x0, y0 - c.h * 0.35, 'scale(1)'), opacity: 1, offset: 0.4 },
        { transform: pos(x0 + R(-8, 8), y0 - c.h * 0.85, 'scale(.4)'), opacity: 0 },
      ], { duration: 900, delay: k * 45, easing: 'ease-out' });
    }
    move(el, [{ transform: 'none' }, { transform: 'scale(1.06)', offset: 0.35 }, { transform: 'none' }], { duration: 520 });
    if (amt) number(el, amt, 'heal');
    haptic('light');
  });
  return QUEEN_MS.heal;
}

// Йоруичи — «Шунко»: вокруг неё трещат белые разряды, вихрь раскрывается кольцом, и в карту влетает Вдохновение
function qSurge(el, c, { add = 2, onImpact }) {
  sfx('qmove', 'surge');
  const S0 = Math.max(c.w, c.h);
  const n = few(7), bolts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R(-0.25, 0.25);
    const p0 = { x: c.x + Math.cos(a) * c.w * 0.42, y: c.y + Math.sin(a) * c.h * 0.42 };
    const p1 = { x: c.x + Math.cos(a) * c.w * 0.92, y: c.y + Math.sin(a) * c.h * 0.74 };
    const pts = [p0];
    for (let s = 1; s < 4; s++) pts.push({ x: p0.x + (p1.x - p0.x) * (s / 4) + R(-9, 9), y: p0.y + (p1.y - p0.y) * (s / 4) + R(-9, 9) });
    pts.push(p1);
    bolts.push(pathOf(pts));
  }
  const svg = svgPaths(bolts, ['yg', 'yc']);
  drawOn(svg, 110, { stagger: 45, easing: 'ease-in' });
  play(svg, [{ opacity: 1 }, { opacity: 0.25, offset: 0.25 }, { opacity: 1, offset: 0.4 }, { opacity: 0.3, offset: 0.58 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], { duration: 760, easing: 'linear' });
  ringAt(c, 'bolt', { from: 0.5, to: 1.7, size: S0 * 1.05, dur: 540 });
  ringAt(c, 'bolt', { from: 0.3, to: 1.4, size: S0 * 0.9, dur: 520, delay: 160 });
  speedLines(c, 'bolt', few(10), S0 * 0.85, 460);
  glowAt(c, 'bolt', S0 * 1.4, 760, 0, 0.7);
  move(el, [{ transform: 'none' }, { transform: 'translateX(-3px)', offset: 0.2 }, { transform: 'translateX(3px)', offset: 0.4 },
    { transform: 'translateX(-2px)', offset: 0.6 }, { transform: 'translateX(2px)', offset: 0.8 }, { transform: 'none' }], { duration: 420, easing: 'linear' });
  haptic('medium');
  later(380, () => { const t = orbs(add, el, { side: 'B' }); later(t, () => onImpact?.()); });
  return QUEEN_MS.surge;
}

// Мэй Мэй — «Вороны»: стая слетает с неё к тянке игрока, сыплются перья, и та в Смущении
function qCrows(el, c, { target, onImpact }) {
  sfx('qmove', 'crows');
  if (!target) { onImpact?.(); return 500; }
  const d = box(target);
  const n = few(6), dur = 640, step = 70;
  for (let k = 0; k < n; k++) {
    const from = { x: c.x + R(-c.w * 0.3, c.w * 0.3), y: c.y + R(-c.h * 0.15, c.h * 0.2) };
    const to = { x: d.x + R(-d.w * 0.3, d.w * 0.3), y: d.y + R(-d.h * 0.25, d.h * 0.15) };
    const pts = arc(from, to, R(60, 120) * (k % 2 ? 1 : -1), 9);
    const left = to.x < from.x, size = R(42, 56);
    // взмахи крыльев — сжатие по вертикали через кадр; летит влево — отражена
    play(spr('crow', size, { w: size, h: size * 0.62 }), pts.map((p, i) => ({
      transform: pos(p.x, p.y, `scale(${left ? -1 : 1}, ${i % 2 ? 0.5 : 1}) rotate(18deg)`),
      opacity: i === 0 ? 0 : i >= pts.length - 2 ? 0.6 : 1,
    })), { duration: dur, delay: k * step, easing: 'linear' });
  }
  const land = Math.round(dur + (n - 1) * step * 0.6);
  later(land - 120, () => burst(d, 'feather', few(9), { dist: [d.w * 0.25, d.w * 0.75], size: [10, 16], dur: 950, up: -20 }));
  later(land, () => stun(target, { onImpact }));
  return land + 700;
}

// Макима — «Поводок»: от неё к твоей шкале Вдохновения сбегает цепь — провисает дугой, звенья через одно плашмя
// и ребром, — потом рывок: цепь натягивается в струну, Вдохновение вырывается из шкалы и уходит по ней к ней,
// а цепь сматывается обратно. Каждое звено — один спрайт со своими кадрами (появление по очереди, рывок — у всех разом).
const DRAIN_TUG = 700; // мс от начала приёма до рывка (под него — щелчок натянутой цепи в sound.js)
function qDrain(el, c, { pips = [], took = 1, onImpact }) {
  sfx('qmove', 'drain');
  const eye = { x: c.x, y: c.top + c.h * 0.32 }; // кольца в глазах
  ringAt(eye, 'elegant', { from: 0.2, to: 1.1, size: c.w * 0.8, dur: 600 });
  ringAt(eye, 'elegant', { from: 0.2, to: 0.8, size: c.w * 0.8, dur: 600, delay: 90 });
  const pip = pips[0] || null;
  const S = { x: c.x, y: c.bottom - 6 }; // поводок у неё в руке — от нижнего края карты
  const E = pip ? box(pip) : { x: innerWidth / 2, y: innerHeight - 80 };
  const L = Math.hypot(E.x - S.x, E.y - S.y) || 1, ux = (E.x - S.x) / L, uy = (E.y - S.y) / L;
  // провисание — в сторону, где больше места
  const side = E.x > innerWidth / 2 ? -1 : 1, sag = L * 0.2 * side;
  const C = { x: (S.x + E.x) / 2 - uy * sag, y: (S.y + E.y) / 2 + ux * sag };
  const bez = (t) => { const u = 1 - t; return { x: u * u * S.x + 2 * u * t * C.x + t * t * E.x, y: u * u * S.y + 2 * u * t * C.y + t * t * E.y }; };
  // точки дуги через равную длину: звенья ложатся вплотную, без дыр и наездов
  const samples = [{ t: 0, p: S, d: 0 }];
  for (let i = 1; i <= 80; i++) { const p = bez(i / 80), q = samples[i - 1]; samples.push({ t: i / 80, p, d: q.d + Math.hypot(p.x - q.p.x, p.y - q.p.y) }); }
  const arcLen = samples[80].d;
  const atLen = (s) => {
    const j = Math.max(1, samples.findIndex((x) => x.d >= s));
    const a = samples[j - 1], b = samples[Math.min(80, j)], k = b.d > a.d ? (s - a.d) / (b.d - a.d) : 0;
    return { x: a.p.x + (b.p.x - a.p.x) * k, y: a.p.y + (b.p.y - a.p.y) * k, ang: Math.atan2(b.p.y - a.p.y, b.p.x - a.p.x) };
  };
  const step = fx.lite ? 17 : 12;
  const n = Math.max(8, Math.round(arcLen / step));
  const D = 1300, tug = DRAIN_TUG, appear = 420;
  const lineAng = Math.atan2(uy, ux);
  for (let k = 0; k < n; k++) {
    const s = (k + 0.5) / n;
    const a = atLen(s * arcLen); // на провисшей дуге
    const b = { x: S.x + (E.x - S.x) * s, y: S.y + (E.y - S.y) * s }; // в натянутой струне
    const r = { x: S.x + (b.x - S.x) * 0.35, y: S.y + (b.y - S.y) * 0.35 }; // смотана к ней
    const face = k % 2 === 0, turn = (x) => `rotate(${x.toFixed(3)}rad)`;
    const t0 = 60 + (k / n) * appear;
    play(spr(face ? 'link' : 'linkside', 24, { w: 24, h: face ? 14 : 8 }), [
      { offset: 0, transform: pos(a.x, a.y, `${turn(a.ang)} scale(.3)`), opacity: 0 },
      { offset: t0 / D, transform: pos(a.x, a.y, `${turn(a.ang)} scale(.3)`), opacity: 0 },
      { offset: (t0 + 90) / D, transform: pos(a.x, a.y, `${turn(a.ang)} scale(1)`), opacity: 1 },
      { offset: tug / D, transform: pos(a.x, a.y, `${turn(a.ang)} scale(1)`), opacity: 1, easing: 'cubic-bezier(.3,1.4,.5,1)' },
      { offset: (tug + 150) / D, transform: pos(b.x, b.y, `${turn(lineAng)} scale(1)`), opacity: 1, easing: IN },
      { offset: 1, transform: pos(r.x, r.y, `${turn(lineAng)} scale(.8)`), opacity: 0 },
    ], { duration: D, easing: 'linear' });
  }
  later(tug, () => {
    onImpact?.();
    if (pip) {
      move(pip, [{ transform: 'scale(1.6)' }, { transform: 'scale(.5)', opacity: 0.4, offset: 0.5 }, { transform: 'none' }], { duration: 460 });
      number(pip, `−${took}`, 'info');
    }
    flashAt(E, 54, 220);
    // Вдохновение уходит по натянутой цепи к ней
    const frames = Array.from({ length: 6 }, (_, i) => { const t = 1 - i / 5; return { transform: pos(S.x + (E.x - S.x) * t, S.y + (E.y - S.y) * t, `scale(${i ? 1 : 0.5})`), opacity: i === 5 ? 0.3 : 1 }; });
    play(spr('glow-leash', 38), frames, { duration: 420, delay: 120, easing: IN });
    play(spr('star-energy', 18), frames, { duration: 420, delay: 120, easing: IN });
    later(540, () => {
      glowAt(c, 'leash', Math.max(c.w, c.h) * 1.3, 600, 0, 0.7);
      ringAt(c, 'leash', { from: 0.5, to: 1.3, size: Math.max(c.w, c.h) * 0.9, dur: 480 });
      haptic('medium');
    });
  });
  return QUEEN_MS.drain;
}

// Эрза — «Смена доспехов»: под ней раскрывается магический круг, клинки слетаются по кругу, вспышка — новый стиль
function qArmor(el, c, { style = 'bold', label = '', onImpact }) {
  sfx('qmove', 'armor');
  const S0 = Math.max(c.w, c.h) * 1.2;
  play(spr('circle', S0), [
    { transform: pos(c.x, c.y, 'scale(.3) rotate(0deg)'), opacity: 0 },
    { transform: pos(c.x, c.y, 'scale(1) rotate(70deg)'), opacity: 0.95, offset: 0.3 },
    { transform: pos(c.x, c.y, 'scale(1.02) rotate(150deg)'), opacity: 0.85, offset: 0.78 },
    { transform: pos(c.x, c.y, 'scale(1.15) rotate(190deg)'), opacity: 0 },
  ], { duration: 1400, easing: 'linear' });
  const n = few(8);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, r0 = S0 * 0.72, deg = (a * 180) / Math.PI - 90;
    play(spr('blade', 56, { w: 12, h: 60 }), [
      { transform: pos(c.x + Math.cos(a) * r0, c.y + Math.sin(a) * r0, `rotate(${deg}deg) scale(.5)`), opacity: 0 },
      { transform: pos(c.x + Math.cos(a + 0.7) * r0 * 0.85, c.y + Math.sin(a + 0.7) * r0 * 0.85, `rotate(${deg + 40}deg) scale(1)`), opacity: 1, offset: 0.45 },
      { transform: pos(c.x + Math.cos(a + 1.2) * r0 * 0.3, c.y + Math.sin(a + 1.2) * r0 * 0.3, `rotate(${deg + 69}deg) scale(.85)`), opacity: 1, offset: 0.85 },
      { transform: pos(c.x, c.y, `rotate(${deg + 75}deg) scale(.3)`), opacity: 0 },
    ], { duration: 680, delay: 140 + k * 30, easing: 'cubic-bezier(.5,0,.5,1)' });
  }
  const coneH = c.bottom + 30, coneW = c.w * 1.8; // столп света сверху — на миг переодевания
  play(spr('cone', coneW, { w: coneW, h: coneH }), [
    { transform: pos(c.x, coneH / 2, 'scaleY(.05)'), opacity: 0 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0.9, offset: 0.3 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0 },
  ], { duration: 760, delay: 620, easing: 'ease-out' });
  later(860, () => {
    onImpact?.();
    const col = { elegant: 'elegant', bold: 'bold', cute: 'cute' }[style] || 'white';
    flashAt(c, S0 * 1.05, 300);
    glowAt(c, col, S0 * 1.25, 760, 0, 0.85);
    ringAt(c, col, { from: 0.4, to: 1.6, size: S0 * 0.85, dur: 560 });
    burst(c, 'shard-grey', few(10), { dist: [c.w * 0.4, c.w * 0.95], size: [10, 16], dur: 700 });
    move(el, [{ transform: 'none' }, { transform: 'scale(1.09)', offset: 0.3 }, { transform: 'none' }], { duration: 560 });
    if (label) number(el, label, 'info');
    haptic('heavy');
  });
  return QUEEN_MS.armor;
}

// Хэнкок — «Любовная стрела»: над ней складывается большое сердце и бьётся; стрелы-сердца летят следом (queenHit)
function qAoe(el, c, { onImpact }) {
  sfx('qmove', 'aoe');
  onImpact?.();
  const S0 = c.w * 0.95, at = { x: c.x, y: c.top + c.h * 0.36 };
  play(spr('heart-love', S0), [
    { transform: pos(at.x, at.y, 'scale(.2)'), opacity: 0 },
    { transform: pos(at.x, at.y, 'scale(1.15)'), opacity: 1, offset: 0.3 },
    { transform: pos(at.x, at.y, 'scale(.92)'), opacity: 1, offset: 0.48 },
    { transform: pos(at.x, at.y, 'scale(1.12)'), opacity: 1, offset: 0.66 },
    { transform: pos(at.x, at.y, 'scale(1.7)'), opacity: 0 },
  ], { duration: 820, easing: 'ease-out' });
  glowAt(at, 'love', S0 * 2.1, 820, 0, 0.85);
  ringAt(at, 'love', { from: 0.3, to: 2.1, size: S0, dur: 560, delay: 420 });
  later(380, () => burst(at, 'heart-love', few(8), { dist: [S0 * 0.5, S0 * 1.1], size: [10, 18], dur: 760 }));
  move(el, [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.06)', offset: 0.4 }, { transform: 'none' }], { duration: 700 });
  haptic('medium');
  return QUEEN_MS.aoe;
}

// Мицури — «Хлыст любви»: гибкий клинок раскручивается вокруг неё розово-зелёной лентой; удары следом (queenHit)
function qCleave(el, c, { onImpact }) {
  sfx('qmove', 'cleave');
  onImpact?.();
  const N = 30, turns = 1.5, pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = -Math.PI / 2 + t * turns * Math.PI * 2;
    pts.push({ x: c.x + Math.cos(a) * c.w * (0.42 + 0.3 * t), y: c.y + Math.sin(a) * c.h * (0.34 + 0.16 * t) });
  }
  const svg = svgPaths([pathOf(pts)], ['wg', 'wc']);
  drawOn(svg, 420, { easing: 'cubic-bezier(.3,0,.7,1)' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 700, easing: 'ease-in' });
  later(300, () => burst({ x: c.x, y: c.y }, 'heart-cute', few(6), { dist: [c.w * 0.5, c.w * 0.9], size: [10, 16], dur: 600 }));
  move(el, [{ transform: 'none' }, { transform: 'rotate(-3deg) scale(1.04)', offset: 0.35 }, { transform: 'rotate(2deg)', offset: 0.7 }, { transform: 'none' }], { duration: 620 });
  return QUEEN_MS.cleave;
}

// ---------------------------------------------------------------- приёмы боссов-злодеев (с 09.11.2026)
// Те же правила, что у королев: спрайты из canvas, двигаются transform и opacity, штрихи — короткая отрисовка SVG,
// всё живёт меньше двух секунд и само удаляется. Удары приёмов по тянкам (qhit) — в queenHit ниже.

// Дофламинго — «Птичья клетка»: над ним натягиваются нити и расходятся на весь экран и к твоим тянкам;
// с каждым разом нитей больше (lvl — какой раз). Сами удары — queenHit('cage')
function qCage(el, c, { targets = [], lvl = 1, onImpact }) {
  sfx('qmove', 'cage');
  const P = { x: c.x, y: Math.max(8, c.top - c.h * 0.3) };
  const n = few(6 + Math.min(4, lvl) * 2), lines = [];
  for (let k = 0; k < n; k++) lines.push(pathOf([P, { x: (innerWidth * (k + 0.5)) / n + R(-12, 12), y: innerHeight * 0.98 }]));
  for (const t of targets) { const d = box(t); lines.push(pathOf([P, { x: d.x, y: d.top + d.h * 0.2 }])); }
  const svg = svgPaths(lines, ['dg', 'dc']);
  drawOn(svg, 420, { stagger: 22, easing: 'cubic-bezier(.3,0,.6,1)' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1000, easing: 'ease-in' });
  glowAt(P, 'string', c.w * 1.4, 900, 0, 0.8);
  ringAt(P, 'string', { from: 0.2, to: 1.3, size: c.w, dur: 520 });
  move(el, [{ transform: 'none' }, { transform: 'translateY(-5px) scale(1.04)', offset: 0.4 }, { transform: 'none' }], { duration: 640 });
  haptic('medium');
  later(380, () => onImpact?.());
  return QUEEN_MS.cage;
}

// Итачи — «Цукуёми»: над ним раскрывается шаринган, мир на миг краснеет, к тянке слетают вороны — она в Смущении
function qTsukuyomi(el, c, { target, onImpact }) {
  sfx('qmove', 'tsukuyomi');
  const eye = { x: c.x, y: c.top + c.h * 0.3 }, S0 = c.w * 0.9;
  play(spr('tomoe', S0), [
    { transform: pos(eye.x, eye.y, 'scale(.2) rotate(0deg)'), opacity: 0 },
    { transform: pos(eye.x, eye.y, 'scale(1.1) rotate(200deg)'), opacity: 1, offset: 0.35 },
    { transform: pos(eye.x, eye.y, 'scale(1) rotate(330deg)'), opacity: 1, offset: 0.75 },
    { transform: pos(eye.x, eye.y, 'scale(1.6) rotate(420deg)'), opacity: 0 },
  ], { duration: 1150, easing: 'cubic-bezier(.3,0,.4,1)' });
  glowAt({ x: innerWidth / 2, y: innerHeight / 2 }, 'tomoe', Math.max(innerWidth, innerHeight) * 1.3, 1100, 0, 0.42);
  ringAt(eye, 'tomoe', { from: 0.3, to: 2.2, size: S0, dur: 640, delay: 300 });
  haptic('medium');
  if (!target) { later(600, () => onImpact?.()); return 900; }
  const d = box(target);
  const n = few(4), dur = 560, step = 80, start = 420;
  for (let k = 0; k < n; k++) {
    const from = { x: eye.x + R(-c.w * 0.25, c.w * 0.25), y: eye.y + R(-c.h * 0.05, c.h * 0.15) };
    const to = { x: d.x + R(-d.w * 0.3, d.w * 0.3), y: d.y + R(-d.h * 0.25, d.h * 0.15) };
    const pts = arc(from, to, R(50, 100) * (k % 2 ? 1 : -1), 9);
    const left = to.x < from.x, size = R(38, 50);
    play(spr('crow', size, { w: size, h: size * 0.62 }), pts.map((p, i) => ({
      transform: pos(p.x, p.y, `scale(${left ? -1 : 1}, ${i % 2 ? 0.5 : 1}) rotate(18deg)`),
      opacity: i === 0 ? 0 : i >= pts.length - 2 ? 0.6 : 1,
    })), { duration: dur, delay: start + k * step, easing: 'linear' });
  }
  const land = start + Math.round(dur + (n - 1) * step * 0.6);
  later(land - 100, () => burst(d, 'feather', few(6), { dist: [d.w * 0.25, d.w * 0.7], size: [10, 16], dur: 900, up: -20 }));
  later(land, () => stun(target, { onImpact }));
  return land + 650;
}

// Айзен — «Кёка Суйгецу»: карта идёт рябью и двоится, вокруг кружат осколки зеркала — следующий удар уйдёт в морок
function qMirage(el, c, { onImpact }) {
  sfx('qmove', 'mirage');
  const S0 = Math.max(c.w, c.h);
  for (let k = 0; k < 3; k++) ringAt(c, 'mirage', { from: 0.3, to: 1.4, size: S0, dur: 700, delay: k * 160 });
  glowAt(c, 'mirage', S0 * 1.4, 1000, 0, 0.7);
  const n = few(8);
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, r = S0 * 0.6;
    play(spr('shard-mirage', R(12, 20)), [
      { transform: pos(c.x + Math.cos(a0) * r * 0.4, c.y + Math.sin(a0) * r * 0.4, 'scale(.3)'), opacity: 0 },
      { transform: pos(c.x + Math.cos(a0 + 1) * r, c.y + Math.sin(a0 + 1) * r * 0.8, `rotate(${R(-90, 90).toFixed(0)}deg)`), opacity: 1, offset: 0.5 },
      { transform: pos(c.x + Math.cos(a0 + 2) * r * 0.9, c.y + Math.sin(a0 + 2) * r * 0.7, 'scale(.5)'), opacity: 0 },
    ], { duration: 1000, delay: k * 40, easing: 'ease-in-out' });
  }
  move(el, [{ opacity: 1, transform: 'none' }, { opacity: 0.35, transform: 'translateX(-4px)', offset: 0.25 }, { opacity: 0.8, transform: 'translateX(4px)', offset: 0.5 },
    { opacity: 0.45, transform: 'translateX(-2px)', offset: 0.7 }, { opacity: 1, transform: 'none' }], { duration: 900 });
  later(700, () => { onImpact?.(); number(el, $t('морок'), 'info'); haptic('light'); });
  return QUEEN_MS.mirage;
}

// Сукуна — «Гробница зла»: вокруг него алое зарево, по всему твоему подиуму полосуют разрезы. Урон — queenHit('shrine')
function qShrine(el, c, { targets = [], onImpact }) {
  sfx('qmove', 'shrine');
  const S0 = Math.max(c.w, c.h);
  glowAt(c, 'shrine', S0 * 1.6, 1000, 0, 0.85);
  ringAt(c, 'shrine', { from: 0.4, to: 1.8, size: S0, dur: 600 });
  const bs = targets.map(box);
  const area = bs.length ? { l: Math.min(...bs.map((b) => b.left)), r: Math.max(...bs.map((b) => b.right)), t: Math.min(...bs.map((b) => b.top)), b: Math.max(...bs.map((b) => b.bottom)) }
    : { l: innerWidth * 0.1, r: innerWidth * 0.9, t: innerHeight * 0.55, b: innerHeight * 0.85 };
  const n = few(9), cuts = [];
  for (let k = 0; k < n; k++) {
    const x = R(area.l, area.r), y = R(area.t, area.b), a = R(-0.9, 0.9) + (k % 2 ? Math.PI / 2 : 0), L = R(60, 130);
    cuts.push(pathOf([{ x: x - (Math.cos(a) * L) / 2, y: y - (Math.sin(a) * L) / 2 }, { x: x + (Math.cos(a) * L) / 2, y: y + (Math.sin(a) * L) / 2 }]));
  }
  const svg = svgPaths(cuts, ['kg', 'kc']);
  drawOn(svg, 90, { delay: 260, stagger: 45, easing: 'ease-in' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], { duration: 1000, easing: 'ease-in' });
  later(260, () => shake(5, 380));
  move(el, [{ transform: 'none' }, { transform: 'scale(1.06)', offset: 0.3 }, { transform: 'none' }], { duration: 560 });
  later(300, () => { onImpact?.(); haptic('heavy'); });
  return QUEEN_MS.shrine;
}

// Музан — «Регенерация»: со всех сторон в карту стягиваются капли крови, раны затягиваются; раненый — сильнее (low)
function qRegen(el, c, { amt = '', low = false, onImpact }) {
  sfx('qmove', 'regen');
  const S0 = Math.max(c.w, c.h), n = few(low ? 12 : 8);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R(-0.2, 0.2), r = S0 * R(0.7, 0.95);
    const from = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * 0.8 };
    const turn = `rotate(${(Math.atan2(c.y - from.y, c.x - from.x) + Math.PI / 2).toFixed(3)}rad)`;
    play(spr('drop-blood', 16, { w: 12, h: 16 }), [
      { transform: pos(from.x, from.y, `${turn} scale(.4)`), opacity: 0 },
      { transform: pos((from.x + c.x) / 2, (from.y + c.y) / 2, `${turn} scale(1)`), opacity: 1, offset: 0.5 },
      { transform: pos(c.x, c.y, `${turn} scale(.5)`), opacity: 0 },
    ], { duration: 620, delay: k * 35, easing: 'cubic-bezier(.5,0,.8,.6)' });
  }
  later(640, () => {
    onImpact?.();
    glowAt(c, 'blood', S0 * (low ? 1.7 : 1.4), 760, 0, 0.8);
    ringAt(c, 'blood', { from: 0.5, to: 1.3, size: S0 * 0.9, dur: 520 });
    move(el, [{ transform: 'none' }, { transform: 'scale(1.07)', offset: 0.35 }, { transform: 'none' }], { duration: 520 });
    if (amt) number(el, amt, 'heal', { big: low });
    haptic('light');
  });
  return QUEEN_MS.regen;
}

// Эрен — «Гул земли»: земля трясётся, по низу экрана катится стена пыли. Удары — queenHit('rumbling'), и по запасу
function qRumbling(el, c, { onImpact }) {
  sfx('qmove', 'rumbling');
  shake(10, 1000);
  const n = few(9), y0 = innerHeight * 0.86;
  for (let k = 0; k < n; k++) {
    const y = y0 + R(-30, 30), size = R(90, 150);
    play(spr('dust', size), [
      { transform: pos(-size, y, 'scale(.6)'), opacity: 0 },
      { transform: pos(innerWidth * R(0.2, 0.5), y - 10, 'scale(1)'), opacity: 0.9, offset: 0.4 },
      { transform: pos(innerWidth + size, y - 30, 'scale(1.4)'), opacity: 0 },
    ], { duration: 1100, delay: k * 60, easing: 'ease-out' });
  }
  glowAt({ x: innerWidth / 2, y: innerHeight }, 'rumble', innerWidth * 1.4, 1100, 0, 0.6);
  ringAt(c, 'rumble', { from: 0.4, to: 1.7, size: Math.max(c.w, c.h), dur: 620 });
  move(el, [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.05)', offset: 0.35 }, { transform: 'none' }], { duration: 700 });
  haptic('heavy');
  later(500, () => onImpact?.());
  return QUEEN_MS.rumbling;
}

// Аки — «Пистолет»: дугой над ним вспыхивают дула; пули — queenHit('gun'), по одной на удар
function qGun(el, c, { shots = 5, onImpact }) {
  sfx('qmove', 'gun');
  const n = Math.min(few(shots), 6), r = Math.max(c.w, c.h) * 0.62;
  for (let k = 0; k < n; k++) {
    const a = -Math.PI / 2 + (k - (n - 1) / 2) * 0.45;
    const at = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
    play(spr('star-gun', R(30, 42)), [
      { transform: pos(at.x, at.y, 'scale(.2) rotate(0deg)'), opacity: 0 },
      { transform: pos(at.x, at.y, 'scale(1) rotate(45deg)'), opacity: 1, offset: 0.3 },
      { transform: pos(at.x, at.y, 'scale(.4) rotate(90deg)'), opacity: 0 },
    ], { duration: 360, delay: k * 50, easing: 'ease-out' });
  }
  glowAt(c, 'gun', Math.max(c.w, c.h) * 1.2, 500, 0, 0.6);
  move(el, [{ transform: 'none' }, { transform: 'translateY(3px)', offset: 0.2 }, { transform: 'none' }], { duration: 300 });
  onImpact?.();
  return QUEEN_MS.gun;
}

// Гароу — «Адаптация»: вокруг него рвётся аура монстра, кольцо цвета стиля, к которому он привык
function qAdapt(el, c, { style = 'bold', label: text = '', onImpact }) {
  sfx('qmove', 'adapt');
  const S0 = Math.max(c.w, c.h), n = few(10), spikes = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R(-0.15, 0.15);
    const p0 = { x: c.x + Math.cos(a) * c.w * 0.45, y: c.y + Math.sin(a) * c.h * 0.42 };
    const p1 = { x: c.x + Math.cos(a) * c.w * R(0.85, 1.05), y: c.y + Math.sin(a) * c.h * R(0.62, 0.78) };
    spikes.push(pathOf([p0, { x: (p0.x + p1.x) / 2 + R(-10, 10), y: (p0.y + p1.y) / 2 + R(-10, 10) }, p1]));
  }
  const svg = svgPaths(spikes, ['mg', 'mc']);
  drawOn(svg, 160, { stagger: 18, easing: 'ease-out' });
  play(svg, [{ opacity: 1 }, { opacity: 0.4, offset: 0.3 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 900, easing: 'linear' });
  glowAt(c, 'monster', S0 * 1.5, 900, 0, 0.8);
  ringAt(c, 'monster', { from: 0.4, to: 1.6, size: S0, dur: 560 });
  move(el, [{ transform: 'none' }, { transform: 'scale(1.08)', offset: 0.3 }, { transform: 'scale(.98)', offset: 0.6 }, { transform: 'none' }], { duration: 640 });
  later(560, () => {
    onImpact?.();
    ringAt(c, COLOR[style] ? style : 'white', { from: 0.4, to: 1.3, size: S0 * 0.8, dur: 480 });
    if (text) number(el, text, 'info');
    haptic('medium');
  });
  return QUEEN_MS.adapt;
}

// Зереф — «Чёрная магия»: тьма стягивается в чёрную сферу перед ним; летит она в тянку — queenHit('death')
function qDeath(el, c, { onImpact }) {
  sfx('qmove', 'death');
  const at = { x: c.x, y: c.y + c.h * 0.05 }, S0 = c.w * 0.7;
  play(spr('orb-dark', S0), [
    { transform: pos(at.x, at.y, 'scale(.1)'), opacity: 0 },
    { transform: pos(at.x, at.y, 'scale(1.1)'), opacity: 1, offset: 0.55 },
    { transform: pos(at.x, at.y, 'scale(.9)'), opacity: 1, offset: 0.8 },
    { transform: pos(at.x, at.y, 'scale(.6)'), opacity: 0 },
  ], { duration: 820, easing: 'ease-out' });
  glowAt(at, 'death', S0 * 2.4, 820, 0, 0.85);
  const n = few(8);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, r = S0 * 1.6;
    play(spr('glow-death', 26), [
      { transform: pos(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r, 'scale(1)'), opacity: 0 },
      { transform: pos(at.x + Math.cos(a) * r * 0.5, at.y + Math.sin(a) * r * 0.5, 'scale(.8)'), opacity: 0.9, offset: 0.5 },
      { transform: pos(at.x, at.y, 'scale(.3)'), opacity: 0 },
    ], { duration: 640, delay: k * 30, easing: 'ease-in' });
  }
  move(el, [{ transform: 'none' }, { transform: 'scale(1.05)', offset: 0.5 }, { transform: 'none' }], { duration: 700 });
  haptic('medium');
  later(600, () => onImpact?.());
  return QUEEN_MS.death;
}

// Тарталья — «Отлив»: вода стягивается к нему кольцами, к помеченной летит водяной клинок, на ней — водоворот и брызги.
// Удары по остальным, когда он бьёт помеченную, — queenHit('riptide'): волна от неё
function qRiptide(el, c, { target, onImpact }) {
  sfx('qmove', 'riptide');
  const S0 = Math.max(c.w, c.h);
  glowAt(c, 'tide', S0 * 1.4, 900, 0, 0.75);
  for (let k = 0; k < 2; k++) ringAt(c, 'tide', { from: 1.4, to: 0.4, size: S0, dur: 520, delay: k * 150 });
  move(el, [{ transform: 'none' }, { transform: 'scale(1.06)', offset: 0.35 }, { transform: 'none' }], { duration: 560 });
  haptic('medium');
  if (!target) { later(500, () => onImpact?.()); return 800; }
  const d = box(target), ang = Math.atan2(d.y - c.y, d.x - c.x), start = 420, dur = 260;
  play(spr('streak-tide', 140, { w: 140, h: 18 }), [
    { transform: pos(c.x, c.y, `rotate(${ang}rad) translateX(-70px) scaleX(.3)`), opacity: 0 },
    { transform: pos(d.x, d.y, `rotate(${ang}rad) translateX(-70px) scaleX(1)`), opacity: 1 },
  ], { duration: dur, delay: start, easing: IN });
  later(start + dur, () => {
    onImpact?.();
    const D = Math.max(d.w, d.h);
    for (let k = 0; k < 3; k++) ringAt(d, 'tide', { from: 0.25, to: 1.05 + k * 0.15, size: D, dur: 560, delay: k * 120 });
    glowAt(d, 'tide', D * 1.3, 700, 0, 0.7);
    burst(d, 'drop', few(7), { dist: [d.w * 0.3, d.w * 0.75], size: [10, 16], dur: 700, spin: false, up: 16 });
    if (target.isConnected) {
      move(target, [{ transform: 'none' }, { transform: 'translateY(2px) scale(.97)', offset: 0.3 }, { transform: 'none' }], { duration: 380 });
      number(target, $t('отлив'), 'info');
    }
    haptic('light');
  });
  return start + dur + 650;
}

// Морок Айзена: удар долетает — и босс рассыпается осколками зеркала (это была иллюзия), урона нет.
// role — удар навыком (Звезда, Бунтарка), иначе обычное «Позировать» по стилю
// own(onImpact) — у злодея своя сцена разбитого морока (battle-bosses.js, shatter): осколки, подпись и onImpact — её
export function mirage(getAtt, getDef, { style = 'elegant', role = null, side = 'A', onImpact, delay = 0, own = null } = {}) {
  const shatter = () => {
    if (own) { own(onImpact); return; }
    const el = getDef();
    if (el && layer && !reduced) {
      const c = box(el);
      sfx('qhit', 'mirage');
      burst(c, 'shard-mirage', few(12), { dist: [c.w * 0.3, c.w * 0.95], size: [10, 20], dur: 820 });
      flashAt(c, Math.max(c.w, c.h) * 1.1, 260);
      ringAt(c, 'mirage', { from: 0.4, to: 1.5, size: Math.max(c.w, c.h), dur: 520 });
      number(el, $t('морок'), 'info');
    }
    onImpact?.();
  };
  if (role) return skillHit(role, getAtt(), getDef(), { dmg: '', onImpact: shatter });
  return attack(getAtt, getDef, { style, dmg: '', side, onImpact: shatter, delay });
}

// удары приёмов боссов по тянке: a — бокс босса, d — бокс цели
function hitCage(a, defEl, d, { crit, final, dmg, onImpact }) { // нить хлещет сверху
  sfx('qhit', 'cage');
  const from = { x: a.x, y: Math.max(8, a.top - a.h * 0.3) }, dur = 140;
  const svg = svgPaths([pathOf([from, { x: d.x + R(-d.w * 0.2, d.w * 0.2), y: d.y }])], ['dg', 'dc']);
  drawOn(svg, dur, { easing: 'ease-in' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: dur + 300, easing: 'ease-in' });
  later(dur, () => impact(defEl, from, { kind: 'bold', crit, final, dmg, onImpact }));
  return dur + (final ? 900 : 420);
}
function hitShrine(a, defEl, d, { crit, final, dmg, onImpact }) { // три разреза крест-накрест
  sfx('qhit', 'shrine');
  const cuts = [], L = Math.max(d.w, d.h) * 0.9;
  for (let k = 0; k < 3; k++) {
    const ang = R(-0.8, 0.8) + (k === 1 ? Math.PI / 2 : 0);
    cuts.push(pathOf([{ x: d.x - (Math.cos(ang) * L) / 2, y: d.y - (Math.sin(ang) * L) / 2 }, { x: d.x + (Math.cos(ang) * L) / 2, y: d.y + (Math.sin(ang) * L) / 2 }]));
  }
  const svg = svgPaths(cuts, ['kg', 'kc']);
  drawOn(svg, 70, { stagger: 60, easing: 'ease-in' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: 520, easing: 'ease-in' });
  later(80, () => impact(defEl, a, { kind: 'bold', crit, final, dmg, onImpact }));
  return 80 + (final ? 900 : 420);
}
function hitRumbling(a, defEl, d, { crit, final, dmg, onImpact }) { // пыль из-под земли
  sfx('qhit', 'rumbling');
  burst({ x: d.x, y: d.bottom - d.h * 0.1 }, 'dust', few(5), { dist: [d.w * 0.2, d.w * 0.6], size: [30, 52], dur: 700, spin: false, up: -10 });
  later(60, () => impact(defEl, { x: d.x, y: d.bottom + 40 }, { kind: 'bold', crit, final, dmg, onImpact, power: 1.2 }));
  return 60 + (final ? 900 : 420);
}
function hitGun(a, defEl, d, { crit, final, dmg, onImpact }) { // пуля: вспышка дула и золотой след
  sfx('qhit', 'gun');
  const from = { x: a.x + R(-a.w * 0.3, a.w * 0.3), y: a.top + a.h * 0.25 }, ang = Math.atan2(d.y - from.y, d.x - from.x), dur = 110;
  flashAt(from, 50, 120);
  play(spr('streak-gun', 120, { w: 120, h: 14 }), [
    { transform: pos(from.x, from.y, `rotate(${ang}rad) translateX(-60px) scaleX(.4)`), opacity: 0.6 },
    { transform: pos(d.x + R(-d.w * 0.25, d.w * 0.25), d.y + R(-d.h * 0.2, d.h * 0.2), `rotate(${ang}rad) translateX(-60px) scaleX(1)`), opacity: 1 },
  ], { duration: dur, easing: 'linear' });
  later(dur, () => impact(defEl, from, { kind: 'elegant', crit, final, dmg, onImpact, power: 0.8 }));
  return dur + (final ? 900 : 260);
}
function hitDeath(a, defEl, d, { crit, final, dmg, exec, onImpact }) { // чёрная сфера летит в тянку; добивание — сильнее
  sfx('qhit', exec ? 'death:exec' : 'death');
  const from = { x: a.x, y: a.y + a.h * 0.05 }, dur = 380;
  play(spr('orb-dark', a.w * 0.45), arc(from, d, 40, 7).map((p, i) => ({ transform: pos(p.x, p.y, `scale(${(0.7 + i * 0.05).toFixed(2)})`), opacity: 1 })), { duration: dur, easing: IN });
  later(dur, () => {
    glowAt(d, 'death', Math.max(d.w, d.h) * (exec ? 1.8 : 1.3), 700, 0, 0.9);
    ringAt(d, 'death', { from: 0.3, to: exec ? 1.9 : 1.4, size: Math.max(d.w, d.h), dur: 560 });
    if (exec) shake(7, 360);
    impact(defEl, from, { kind: 'elegant', crit, final, dmg, onImpact, power: exec ? 1.4 : 1.1 });
  });
  return dur + (final ? 900 : 520);
}

function hitRiptide(a, defEl, d, { crit, final, dmg, onImpact }) { // волна «Отлива»: от помеченной к соседке по подиуму
  sfx('qhit', 'riptide');
  const from = { x: a.x, y: a.y + a.h * 0.1 }, ang = Math.atan2(d.y - from.y, d.x - from.x), dur = 220;
  ringAt(a, 'tide', { from: 0.3, to: 1.15, size: Math.max(a.w, a.h), dur: 420 });
  play(spr('streak-tide', 110, { w: 110, h: 16 }), [
    { transform: pos(from.x, from.y, `rotate(${ang}rad) translateX(-55px) scaleX(.3)`), opacity: 0.5 },
    { transform: pos(d.x, d.y, `rotate(${ang}rad) translateX(-55px) scaleX(1)`), opacity: 1 },
  ], { duration: dur, easing: IN });
  later(dur, () => {
    burst({ x: d.x, y: d.y + d.h * 0.1 }, 'drop', few(4), { dist: [d.w * 0.2, d.w * 0.55], size: [9, 14], dur: 600, spin: false, up: 12 });
    impact(defEl, from, { kind: 'elegant', crit, final, dmg, onImpact, power: 0.8 });
  });
  return dur + (final ? 900 : 300);
}

// Удар приёма по тянке игрока: стрела-сердце (Хэнкок), хлыст (Мицури), у боссов-злодеев — свои (hitCage и т. д.);
// у остальных — комета, как у Звезды
export function queenHit(kind, qEl, defEl, { crit = false, final = false, dmg = '', exec = false, onImpact } = {}) {
  if (!layer || !qEl || !defEl) { onImpact?.(); return 0; }
  const own = { cage: hitCage, shrine: hitShrine, rumbling: hitRumbling, gun: hitGun, death: hitDeath, riptide: hitRiptide }[kind];
  if (own) { if (final) finale(defEl); return own(box(qEl), defEl, box(defEl), { crit, final, dmg, exec, onImpact }); }
  if (kind !== 'aoe' && kind !== 'cleave') return skillHit('star', qEl, defEl, { crit, final, dmg, onImpact });
  if (final) finale(defEl);
  const a = box(qEl), d = box(defEl);
  sfx('qhit', kind);
  if (kind === 'aoe') { // древко — розовая полоса, на острие — сердце (остриём сердца вперёд)
    const from = { x: a.x, y: a.top + a.h * 0.36 }, ang = Math.atan2(d.y - from.y, d.x - from.x), dur = 270;
    play(spr('streak-love', 120, { w: 120, h: 22 }), [
      { transform: pos(from.x, from.y, `rotate(${ang}rad) translateX(-60px) scaleX(.3)`), opacity: 0 },
      { transform: pos(d.x, d.y, `rotate(${ang}rad) translateX(-60px) scaleX(1)`), opacity: 1 },
    ], { duration: dur, easing: IN });
    play(spr('heart-love', 30), [
      { transform: pos(from.x, from.y, `rotate(${ang - Math.PI / 2}rad) scale(.5)`), opacity: 0.4 },
      { transform: pos(d.x, d.y, `rotate(${ang - Math.PI / 2}rad) scale(1.1)`), opacity: 1 },
    ], { duration: dur, easing: IN });
    later(dur, () => impact(defEl, from, { kind: 'cute', crit, final, dmg, onImpact }));
    return dur + (final ? 900 : 480);
  }
  // хлыст: волнистая лента от неё до тянки, на конце — щелчок
  const dx = d.x - a.x, dy = d.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const amp = R(12, 22) * (Math.random() < 0.5 ? 1 : -1), pts = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20, w = Math.sin(t * Math.PI * 3) * amp * (1 - t * 0.7); pts.push({ x: a.x + dx * t + nx * w, y: a.y + dy * t + ny * w }); }
  const svg = svgPaths([pathOf(pts)], ['wg', 'wc']), dur = 170;
  drawOn(svg, dur, { easing: 'ease-in' });
  play(svg, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: dur + 320, easing: 'ease-in' });
  later(dur, () => impact(defEl, a, { kind: 'cute', crit, final, dmg, onImpact, power: 1.2 }));
  return dur + (final ? 900 : 480);
}

// ---------------------------------------------------------------- аура капитана (в начале боя)
// Над капитаном раскрывается золотой ореол с короной, к усиленным союзницам тянутся лучи, над ними — «+10% Шарма».
export function aura(capEl, allyEls = [], { text = $t('Аура капитана'), short = '' } = {}) {
  if (!layer || !capEl) return 0;
  sfx('aura');
  const c = box(capEl);
  const S0 = Math.max(c.w, c.h) * 1.35;
  if (art['skill-aura-halo']) {
    play(spr('skill-aura-halo', S0), [
      { transform: pos(c.x, c.y, 'scale(.3) rotate(-40deg)'), opacity: 0, easing: OUT },
      { transform: pos(c.x, c.y, 'scale(1) rotate(0deg)'), opacity: 1, offset: 0.3 },
      { transform: pos(c.x, c.y, 'scale(1.04) rotate(8deg)'), opacity: 0.9, offset: 0.75, easing: 'ease-in' },
      { transform: pos(c.x, c.y, 'scale(1.15) rotate(14deg)'), opacity: 0 },
    ], { duration: 1500, easing: 'linear' });
  } else ringAt(c, 'star', { from: 0.4, to: 1.5, size: Math.max(c.w, c.h), dur: 700 });
  htAt(c, 'star', S0 * 1.3, { dur: 1100, under: true });
  move(capEl, [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.06)', offset: 0.35 }, { transform: 'none' }], { duration: 900 });
  // надпись над капитаном всплывает, как цифры (плашка над картой пряталась под лентой хода)
  number(capEl, text, 'aura cap', { delay: 120 });
  riseAt(c, 'star', { dur: 1000, delay: 100 }); // столбик звёзд одной картинкой (было семь искр)
  allyEls.filter((e) => e && e !== capEl).forEach((e, k) => {
    const t = box(e);
    const ang = (Math.atan2(t.y - c.y, t.x - c.x) * 180) / Math.PI, L = Math.hypot(t.x - c.x, t.y - c.y);
    play(spr('ink-star', L, { w: L, h: 16 }), [
      { transform: pos((c.x + t.x) / 2, (c.y + t.y) / 2, `rotate(${ang}deg) scaleX(.05)`), opacity: 0 },
      { transform: pos((c.x + t.x) / 2, (c.y + t.y) / 2, `rotate(${ang}deg) scaleX(1)`), opacity: 0.95, offset: 0.4 },
      { transform: pos((c.x + t.x) / 2, (c.y + t.y) / 2, `rotate(${ang}deg) scaleX(1)`), opacity: 0 },
    ], { duration: 700, delay: 380 + k * 70, easing: 'ease-out' });
    later(620 + k * 70, () => {
      shockAt(t, 'star', { from: 0.5, to: 1.15, size: Math.max(t.w, t.h) * 0.9, dur: 480 });
      if (short && e.isConnected) number(e, short, 'aura');
    });
  });
  later(150, () => haptic('medium'));
  return 1500;
}

// ---------------------------------------------------------------- подиум: выход, замена, уход
// Снимок карты (клон) — чтобы доиграть уход, когда её уже нет на поле
export function capture(unitEl) {
  if (!layer || !unitEl) return null;
  const card = unitEl.querySelector('.card') || unitEl;
  const r = card.getBoundingClientRect();
  const clone = card.cloneNode(true);
  clone.classList.add('bfx-clone');
  clone.style.cssText = `width:${r.width}px;height:${r.height}px;margin:${-r.height / 2}px 0 0 ${-r.width / 2}px`;
  return { clone, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}
// уход с подиума: свет гаснет, карта клонится и уходит вниз, серые искры
export function ko(shot) {
  if (!layer || !shot) return 0;
  sfx('ko');
  const { clone, x, y, w, h } = shot;
  layer.append(clone);
  // по карте бегут трещины под белой вспышкой, карта вздрагивает, замирает и падает, темнея; из-под неё — пыль.
  // Трещины и белый кадр — отдельные элементы слоя с теми же кадрами, что у снимка карты: анимации внутри самого снимка
  // (детьми) заставляли браузер делить его на слои — уход стоил вдвое дороже (замер ×4 CPU, 11.11.2026)
  const shade = document.createElement('i');
  shade.className = 'bfx-shade';
  clone.append(shade);
  shade.animate([{ opacity: 0 }, { opacity: 0.78 }], { duration: 440, delay: 130, fill: 'both', easing: 'ease-out' });
  const side = Math.random() < 0.5 ? -1 : 1;
  const frames = [
    { transform: pos(x, y, 'scale(1.05)'), opacity: 1 },
    { transform: pos(x - side * 4, y, `rotate(${-side * 2}deg) scale(1.03)`), opacity: 1, offset: 0.05 },
    { transform: pos(x + side * 4, y - 2, `rotate(${side * 2}deg) scale(1.03)`), opacity: 1, offset: 0.1 },
    { transform: pos(x, y - 3, `rotate(${side}deg) scale(1.02)`), opacity: 1, offset: 0.17, easing: 'ease-out' },
    { transform: pos(x, y - 9, `rotate(${side * 4}deg) scale(1.03)`), opacity: 1, offset: 0.3, easing: 'cubic-bezier(.5,0,.8,.4)' },
    { transform: pos(x + side * 10, y + h * 0.2, `rotate(${side * 13}deg) scale(.93)`), opacity: 1, offset: 0.72 },
    { transform: pos(x + side * 18, y + h * 0.42, `rotate(${side * 20}deg) scale(.84)`), opacity: 0 },
  ];
  play(clone, frames, { duration: 820, easing: 'linear' });
  play(spr('crack', 0, { w, h }), frames, { duration: 820, easing: 'linear' });
  const veil = document.createElement('i');
  veil.className = 'bfx-veil';
  veil.style.cssText = `width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px`;
  layer.append(veil);
  play(veil, [{ transform: pos(x, y, 'scale(1.05)'), opacity: 0.92 }, { transform: pos(x, y - 2, 'scale(1.03)'), opacity: 0 }], { duration: 230, easing: 'ease-out' });
  const m = Math.max(w, h);
  debrisAt({ x, y }, 'grey', m * 1.45);
  burst({ x, y: y + h * 0.1 }, 'shard-grey', few(3), { dist: [w * 0.3, w * 0.75], size: [8, 13], dur: 800 });
  if (!fx.lite) { puffAt({ x: x - w * 0.3, y: y + h * 0.48 }, -1, 46, 430); puffAt({ x: x + w * 0.3, y: y + h * 0.48 }, 1, 46, 460); }
  haptic('heavy');
  return 760;
}
// выход на подиум (после ухода или замены): поднимается из-за кадра под софитом
export function enter(unitEl, delay = 0) {
  if (!layer || !unitEl) return 0;
  const c = box(unitEl);
  // поднимается из-за кадра, проскакивает своё место, приседает на подиум (сплющилась) и распрямляется
  move(unitEl, [
    { transform: 'translateY(40px) scale(.84)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
    { transform: 'translateY(-8px) scale(1.03, 1.07)', opacity: 1, offset: 0.5, easing: 'ease-in' },
    { transform: 'translateY(0) scale(1.07, .93)', opacity: 1, offset: 0.68, easing: 'ease-out' },
    { transform: 'translateY(-2px) scale(.98, 1.03)', opacity: 1, offset: 0.85, easing: 'ease-in-out' },
    { transform: 'none', opacity: 1 },
  ], { duration: 560, delay, easing: 'linear', fill: 'backwards' });
  if (delay) { later(delay, () => { sfx('enter'); enterLight(c); }); return delay + 560; }
  sfx('enter');
  enterLight(c);
  return 560;
}
function enterLight(c) {
  const coneH = c.bottom + 10, coneW = c.w * 1.9;
  play(spr('cone', coneW, { w: coneW, h: coneH }), [
    { transform: pos(c.x, coneH / 2, 'scaleY(.05)'), opacity: 0 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0.7, offset: 0.3 },
    { transform: pos(c.x, coneH / 2, 'scaleY(1)'), opacity: 0 },
  ], { duration: 900, easing: 'ease-out' });
  // приземление (~0,38 с): плоское кольцо по полу, пыль в обе стороны, блик у края карты
  shockAt({ x: c.x, y: c.bottom - 6 }, 'white', { from: 0.3, to: 1.25, size: c.w * 1.3, dur: 480, delay: 370, flat: 0.32 });
  if (!fx.lite) { puffAt({ x: c.x - c.w * 0.3, y: c.bottom - 6 }, -1, 40, 375); puffAt({ x: c.x + c.w * 0.3, y: c.bottom - 6 }, 1, 40, 395); }
  flareAt({ x: c.x + c.w * 0.4, y: c.top + c.h * 0.12 }, 44, 260, 300);
}
// замена: уходящая карта (снимок) скользит вниз в запас, новая выходит на подиум
export function swap(outShot, inEl) {
  sfx('swap');
  if (outShot && layer) {
    const { clone, x, y, h } = outShot;
    layer.append(clone);
    play(clone, [
      { transform: pos(x, y), opacity: 1 },
      { transform: pos(x, y + h * 0.5, 'scale(.55)'), opacity: 0 },
    ], { duration: 420, easing: IN });
  }
  enter(inEl, 160);
  return 720;
}

// ---------------------------------------------------------------- ход
// лента «Твой ход» / «Ход соперника» через середину
// sub — вторая строка баннера (второе дыхание, накал). Пока баннер на экране, подпись боя под ним спрятана
// (класс turnfx на #battle): иначе два текста «Ход соперника» лежат друг на друге.
// Сцена острова отзывается на каждый ход (10.11.2026, «чтобы каждый ход какие-то эффекты шли с задника лёгкие»):
// за картами, в слое .b-scene, 1–1,8 с, 3–10 спрайтов, только transform и opacity. Остров — #battle[data-stage]
// (ставит app.js: battleStage). Ветер и частицы летят в сторону того, чей ход: к своим картам снизу или к соперницам.
function stageTurn(mine) {
  const id = root?.dataset.stage, host = root?.querySelector('.b-scene');
  if (!id || !host || fx.reduced) return;
  const W = innerWidth, H = innerHeight;
  const rowA = root.querySelector('.b-side:not(.opp-side) .b-field')?.getBoundingClientRect();
  const rowB = root.querySelector('.opp-side .b-field')?.getBoundingClientRect();
  const yA = rowA ? rowA.top + rowA.height / 2 : H * 0.62, yB = rowB ? rowB.top + rowB.height / 2 : H * 0.3;
  const yMid = (yA + yB) / 2, dir = mine ? 1 : -1;
  const add = (name, w, h, frames, opt) => {
    const el = document.createElement('i');
    el.className = 'bfx-s';
    el.style.cssText = `width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;background-image:url(${spriteUrl(name)})`;
    host.append(el);
    play(el, frames, { easing: 'linear', ...opt });
  };
  const fall = (name, n, { x0 = [0, 1], size = [16, 26], dur = [1300, 1800], drift = 60, spin = 300, ratio = 0.78 } = {}) => {
    for (let k = 0; k < few(n); k++) {
      const x = W * R(...x0), y = -20 - R(0, 60), s = R(...size), dx = R(-drift, drift) + drift * 0.6, r0 = R(0, 360);
      const yEnd = H * R(0.55, 0.85);
      add(name, s, s * ratio, [
        { transform: pos(x, y, `rotate(${r0}deg)`), opacity: 0 },
        { transform: pos(x + dx * 0.3, y + (yEnd - y) * 0.25, `rotate(${r0 + spin * 0.3}deg)`), opacity: 0.95, offset: 0.2 },
        { transform: pos(x + dx, yEnd, `rotate(${r0 + spin}deg)`), opacity: 0 },
      ], { duration: R(...dur), delay: k * 90 + R(0, 120), easing: 'cubic-bezier(.3,.1,.6,1)' });
    }
  };
  const gust = (name, ys, { w = W * 1.1, h = 70, dur = 1300 } = {}) => {
    ys.forEach((y, k) => {
      const from = dir > 0 ? -w / 2 : W + w / 2, to = dir > 0 ? W + w / 2 : -w / 2;
      add(name, w, h, [
        { transform: pos(from, y, 'scaleY(.7)'), opacity: 0 },
        { transform: pos((from + to) / 2, y + R(-8, 8), 'scaleY(1)'), opacity: 0.85, offset: 0.45 },
        { transform: pos(to, y, 'scaleY(.8)'), opacity: 0 },
      ], { duration: dur, delay: k * 140, easing: 'cubic-bezier(.4,.1,.5,1)' });
    });
  };
  const grains = (n, y, spread) => {
    for (let k = 0; k < few(n); k++) {
      const yy = y + R(-spread, spread), x0 = dir > 0 ? R(-30, W * 0.3) : R(W * 0.7, W + 30), dist = dir * W * R(0.5, 0.9), s = R(5, 9);
      add('stage-grain', s, s, [
        { transform: pos(x0, yy), opacity: 0 },
        { transform: pos(x0 + dist * 0.4, yy - R(4, 14)), opacity: 0.9, offset: 0.35 },
        { transform: pos(x0 + dist, yy + R(-6, 10)), opacity: 0 },
      ], { duration: R(900, 1400), delay: R(0, 300), easing: 'ease-out' });
    }
  };
  // искры и пылинки поднимаются от краёв (огни в углах у Сукуны, свечи у Зерефа)
  const rise = (name, n, { xs = [[0, 0.22], [0.78, 1]], y0 = [0.8, 1], size = [6, 10], dur = [1400, 2000], drift = 30 } = {}) => {
    for (let k = 0; k < few(n); k++) {
      const band = xs[k % xs.length], x = W * R(...band), y = H * R(...y0), s = R(...size), dx = R(-drift, drift), yEnd = y - H * R(0.25, 0.45);
      add(name, s, s, [
        { transform: pos(x, y), opacity: 0 },
        { transform: pos(x + dx * 0.4, y - (y - yEnd) * 0.3), opacity: 1, offset: 0.25 },
        { transform: pos(x + dx, yEnd), opacity: 0 },
      ], { duration: R(...dur), delay: k * 110 + R(0, 140), easing: 'cubic-bezier(.3,.2,.5,1)' });
    }
  };
  const twinkle = (n, box, name = 'star-white') => {
    for (let k = 0; k < few(n); k++) {
      const x = box.x + R(0, box.w), y = box.y + R(0, box.h), s = R(16, 28);
      add(name, s, s, [
        { transform: pos(x, y, 'scale(.2) rotate(0deg)'), opacity: 0 },
        { transform: pos(x, y, 'scale(1) rotate(25deg)'), opacity: 1, offset: 0.4 },
        { transform: pos(x, y, 'scale(.3) rotate(60deg)'), opacity: 0 },
      ], { duration: 800, delay: k * 160 + R(0, 120), easing: 'ease-out' });
    }
  };
  if (id === 'rookie') fall('stage-petal', 6, { x0: [0.45, 1.05], drift: -90 });
  else if (id === 'sakura') fall('stage-petal', 9, { x0: [-0.05, 1.05], drift: 70 });
  else if (id === 'olympus') {
    [-14, 0, 14].forEach((deg, k) => add('stage-ray', W * 0.32, H * 0.75, [
      { transform: pos(W * 0.5 + deg * 3, H * 0.3, `rotate(${deg}deg) scaleY(.6)`), opacity: 0 },
      { transform: pos(W * 0.5 + deg * 3, H * 0.33, `rotate(${deg * 1.15}deg) scaleY(1)`), opacity: 0.7, offset: 0.4 },
      { transform: pos(W * 0.5 + deg * 3, H * 0.35, `rotate(${deg * 1.3}deg) scaleY(1.05)`), opacity: 0 },
    ], { duration: 1500, delay: k * 120, easing: 'ease-out' }));
    fall('stage-rose', 4, { x0: [0.1, 0.9], size: [14, 20] });
  } else if (id === 'oasis') { gust('stage-sand', [yMid - 30, yA + 60, yB - 40], { h: 80 }); grains(12, yMid, H * 0.18); }
  else if (id === 'beach') { gust('stage-sand', [yMid, yA + 70], { h: 60, dur: 1500 }); twinkle(4, { x: W * 0.1, y: H * 0.02, w: W * 0.8, h: H * 0.1 }); }
  else if (id === 'ice' || id === 'raid') { // арена рейда — тот же лёд: сияние и снег
    add('stage-aurora', W * 1.3, H * 0.28, [
      { transform: pos(W / 2 - dir * 30, H * 0.08, 'scaleX(.9)'), opacity: 0 },
      { transform: pos(W / 2, H * 0.09, 'scaleX(1.05)'), opacity: 0.9, offset: 0.45 },
      { transform: pos(W / 2 + dir * 30, H * 0.1, 'scaleX(1.1)'), opacity: 0 },
    ], { duration: 1700, easing: 'ease-in-out' });
    fall('stage-snow', 10, { x0: [-0.05, 1.05], size: [8, 14], drift: 50 * dir, spin: 0 });
  } else if (id === 'sky') {
    [yB + 70, yMid + 10, yA + 80].forEach((y, k) => {
      const from = dir > 0 ? -120 : W + 120, to = dir > 0 ? W * 0.55 : W * 0.45, s = R(0.8, 1.15);
      add('stage-cloud', 200 * s, 96 * s, [
        { transform: pos(from, y), opacity: 0 },
        { transform: pos((from + to) / 2, y - 6), opacity: 0.75, offset: 0.5 },
        { transform: pos(to, y - 10), opacity: 0 },
      ], { duration: 1800, delay: k * 160, easing: 'ease-out' });
    });
  } else if (id === 'neon') {
    [['stage-neon-c', 0], ['stage-neon-p', 160]].forEach(([name, delay], k) => {
      const y0 = k ? H * 0.85 : H * 0.12, y1 = k ? H * 0.15 : H * 0.82;
      add(name, W * 1.2, 24, [
        { transform: pos(W / 2, y0), opacity: 0 },
        { transform: pos(W / 2, (y0 + y1) / 2), opacity: 0.9, offset: 0.3 },
        { transform: pos(W / 2, y1), opacity: 0 },
      ], { duration: 1200, delay, easing: 'cubic-bezier(.5,0,.5,1)' });
    });
  // арены боссов — места боя из их аниме (bossarena/prompts2.py), эффект хода — по месту
  } else if (id === 'boss-doflamingo') { // Колизей Корриды: перья Дофламинго и лепестки подсолнухов
    fall('stage-plume-pink', 4, { x0: [-0.05, 1.05], size: [9, 13], ratio: 2, drift: 50, spin: 200 });
    fall('stage-sunpetal', 4, { x0: [-0.05, 1.05], size: [12, 18], drift: 40 });
  } else if (id === 'boss-itachi') { fall('feather', 5, { size: [14, 22], drift: 50, spin: 160 }); gust('crow', [yB - 60], { w: 64, h: 44, dur: 1700 }); } // квартал Утиха: вороны
  else if (id === 'boss-aizen') fall('shard-mirage', 5, { size: [14, 24], drift: 30, spin: 120 }); // холм Сокёку: осколки Кёка Суйгецу
  else if (id === 'inferno') rise('stage-ember', 10, { xs: [[0, 0.3], [0.7, 1]], y0: [0.7, 1], size: [5, 10], dur: [1500, 2300], drift: 26 }); // искры от лавы поднимаются у краёв
  // острова 10–13 (26.11.2026): пузырьки со дна; искры и пепел; осколки зеркала и блики; звёзды и звёздная пыль
  else if (id === 'atlantis') rise('stage-bubble', 12, { xs: [[0, 0.28], [0.72, 1], [0.3, 0.7]], y0: [0.55, 1], size: [7, 15], dur: [1700, 2600], drift: 18 });
  else if (id === 'dragon') { rise('stage-ember', 11, { xs: [[0, 0.3], [0.7, 1]], y0: [0.65, 1], size: [5, 10], dur: [1400, 2200], drift: 30 }); fall('stage-moondust', 5, { x0: [-0.05, 1.05], size: [5, 8], dur: [1700, 2300], drift: 40, spin: 0, ratio: 1 }); }
  else if (id === 'mirror') { fall('shard-mirage', 6, { x0: [-0.05, 1.05], size: [12, 22], drift: 36, spin: 140 }); twinkle(4, { x: W * 0.08, y: H * 0.05, w: W * 0.84, h: H * 0.3 }); }
  else if (id === 'throne') { twinkle(7, { x: W * 0.04, y: H * 0.03, w: W * 0.92, h: H * 0.42 }); fall('stage-moondust', 7, { x0: [-0.05, 1.05], size: [5, 9], dur: [1700, 2400], drift: 24, spin: 0, ratio: 1 }); }
  else if (id === 'boss-sukuna') { // Гробница зла в Сибуе: тонкие разрезы Расщепления вспыхивают у краёв, над зданиями и небом
    for (let k = 0; k < few(4); k++) {
      const left = k % 2 === 0, x = W * (left ? R(0.06, 0.3) : R(0.7, 0.94)), y = H * R(0.06, 0.4), len = R(90, 150);
      const ang = (left ? -1 : 1) * R(15, 50);
      add('stage-slash', len, len * 0.075, [
        { transform: pos(x, y, `rotate(${ang}deg) scaleX(0)`), opacity: 1 },
        { transform: pos(x, y, `rotate(${ang}deg) scaleX(1)`), opacity: 1, offset: 0.25 },
        { transform: pos(x, y, `rotate(${ang}deg) scaleX(1.05)`), opacity: 0 },
      ], { duration: 520, delay: k * 140 + R(0, 90), easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  }
  else if (id === 'boss-muzan') { // Асакуса: лепестки голубого ликориса и блики фонарей
    fall('stage-lily', 5, { x0: [0.55, 1.05], size: [12, 18], drift: -50, spin: 240 });
    twinkle(3, { x: W * 0.08, y: H * 0.05, w: W * 0.84, h: H * 0.18 });
  } else if (id === 'boss-eren') { // Сигансина: пыль площади и белые перья «Крыльев свободы»
    gust('stage-sand', [yMid - 20], { h: 70 });
    fall('stage-plume-white', 3, { size: [9, 13], ratio: 2, drift: 60 * dir, spin: 220 });
  } else if (id === 'boss-aki') fall('stage-maple', 8, { x0: [-0.05, 1.05], size: [14, 20], drift: 40 * dir, spin: 260 }); // храм Инари: кленовые листья
  else if (id === 'boss-garou') { // Луна: звёзды в космосе и лунная пыль, медленно всплывающая у краёв
    twinkle(7, { x: W * 0.04, y: H * 0.02, w: W * 0.92, h: H * 0.28 });
    rise('stage-moondust', 6, { xs: [[0.02, 0.25], [0.75, 0.98]], y0: [0.72, 0.95], size: [5, 9], dur: [2200, 2800], drift: 16 });
  }
  else if (id === 'boss-zeref') { // тронный зал Альвареса: искры свечей у краёв и блики витражей
    rise('stage-grain', 8, { xs: [[0, 0.18], [0.82, 1]], y0: [0.55, 0.8], size: [6, 10], drift: 18 });
    twinkle(3, { x: W * 0.1, y: H * 0.02, w: W * 0.8, h: H * 0.14 });
  }
  else if (id === 'boss-tartaglia') { // Золотая палата: блики на грудах моры у двери хранилища и золотая пыль у краёв
    twinkle(5, { x: W * 0.04, y: H * 0.12, w: W * 0.92, h: H * 0.24 }, 'star-gun');
    rise('stage-grain', 7, { xs: [[0, 0.2], [0.8, 1]], y0: [0.6, 0.85], size: [5, 9], drift: 16 });
  }
  // Бездна (04.12.2026, app.js ABYSS_STAGES): у края провала — звёзды над ним и лунная пыль с неба; в самом провале
  // пыль поднимается из темноты у краёв, как от холодного тумана снизу
  else if (id === 'abyss-isle') {
    twinkle(3, { x: W * 0.06, y: H * 0.03, w: W * 0.88, h: H * 0.2 });
    fall('stage-moondust', 6, { x0: [-0.05, 1.05], size: [5, 8], dur: [1800, 2400], drift: 30, spin: 0, ratio: 1 });
  } else if (id === 'abyss-pit') rise('stage-moondust', 9, { xs: [[0, 0.3], [0.7, 1]], y0: [0.6, 1], size: [4, 8], dur: [1800, 2600], drift: 16 });
}
let turnHide = 0;
export function turn(text, mine, sub = '') {
  if (!layer) return;
  sfx('turn', mine);
  const mid = root.querySelector('.b-mid')?.getBoundingClientRect();
  const y = mid ? mid.top + mid.height / 2 : innerHeight / 2;
  const el = document.createElement('div');
  el.className = `bfx-turn ${mine ? 'mine' : 'opp'}`;
  // косая плашка в контуре тушью (.tb-bar), внутри бегут линии скорости (.tb-lines — та же картинка, что у вставки Mythic)
  el.innerHTML = `<i class="tb-bar"><i class="tb-lines" style="background-image:url(${cutMNow('speed')})"></i></i><b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`;
  layer.append(el);
  root.classList.add('turnfx');
  clearTimeout(turnHide);
  turnHide = setTimeout(() => root?.classList.remove('turnfx'), 720);
  const x = innerWidth / 2, dir = mine ? 1 : -1;
  // второй разбор боя, п. 10: короче и легче — приходит со стороны того, чей ход (своя внизу — снизу, соперницы — сверху),
  // стоит и уходит дальше в ту же сторону; прежде полоса во весь экран пролетала поперёк на каждой смене хода (0,9 с)
  play(el, [
    { transform: pos(x, y + dir * 46, 'translate(-50%, -50%) scaleY(.4)'), opacity: 0, easing: 'cubic-bezier(.15,.85,.25,1)' },
    { transform: pos(x, y - dir * 3, 'translate(-50%, -50%) scaleY(1.04)'), opacity: 1, offset: 0.24, easing: 'ease-out' },
    { transform: pos(x, y, 'translate(-50%, -50%)'), opacity: 1, offset: 0.32 },
    { transform: pos(x, y, 'translate(-50%, -50%)'), opacity: 1, offset: 0.76, easing: 'cubic-bezier(.6,0,.9,.4)' },
    { transform: pos(x, y - dir * 34, 'translate(-50%, -50%) scaleY(.6)'), opacity: 0 },
  ], { duration: 760, easing: 'linear' });
  el.querySelector('.tb-lines').animate([{ transform: 'translateX(0)' }, { transform: `translateX(${mine ? '-55%' : '55%'})` }], { duration: 760, easing: 'linear', fill: 'both' });
  el.querySelector('b').animate([{ transform: 'scale(1.9)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, delay: 130, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
  stageTurn(mine); // сцена острова отзывается на ход
}

// последний удар боя — короткое приближение к цели (без фильтров, только масштаб)
export function finale(defEl) {
  const el = root?.querySelector('.battle');
  if (!el || !defEl || fx.lite) return;
  const d = box(defEl), r = el.getBoundingClientRect();
  el.style.transformOrigin = `${d.x - r.left}px ${d.y - r.top}px`;
  move(el, [{ transform: 'none' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'scale(1.12)', offset: 0.7 }, { transform: 'none' }], { duration: 1300, easing: 'cubic-bezier(.3,.8,.3,1)' });
  zoomUntil = performance.now() + 900; // пока кадр приближен — тряска попадания держит этот масштаб (shake)
  // фокус-линии сходятся к цели на всё время приближения (та же картинка, что у вставки Mythic) — один слой
  const rays = document.createElement('i'), S0 = Math.hypot(innerWidth, innerHeight) * 1.5;
  rays.className = 'bfx-s';
  rays.style.cssText = `width:${S0.toFixed(0)}px;height:${S0.toFixed(0)}px;margin:${(-S0 / 2).toFixed(0)}px 0 0 ${(-S0 / 2).toFixed(0)}px;background-image:url(${cutMNow('rays')})`;
  layer.append(rays);
  play(rays, [
    { transform: pos(d.x, d.y, 'scale(1.5) rotate(0deg)'), opacity: 0 },
    { transform: pos(d.x, d.y, 'scale(1.05) rotate(8deg)'), opacity: 0.85, offset: 0.3 },
    { transform: pos(d.x, d.y, 'scale(1) rotate(14deg)'), opacity: 0.7, offset: 0.7 },
    { transform: pos(d.x, d.y, 'scale(1.3) rotate(18deg)'), opacity: 0 },
  ], { duration: 1300, easing: 'linear' });
}

// Размытый фон острова без filter: картинку один раз уменьшаем до 360 px по ширине и размываем в canvas
// (три прохода прямоугольного размытия ≈ гауссово, как CSS blur(5px) на полной картинке; softBlur в bg-draw.js).
// Дальше фон только плавно двигается (transform) — видеокарте не нужно пересчитывать размытие каждый кадр.
// Делает это поток живого фона (в бою он всё равно стоит): в главном потоке чтение пикселей, размытие и JPEG
// стоили ~400 мс при ×4 CPU прямо при открытии боя. Нет потока — то же здесь. Кеш — на остров, ссылка blob:.
const softCache = new Map();
export function softArt(url) {
  if (softCache.has(url)) return softCache.get(url);
  const p = fx.offThread('soft', url, 360)
    .then((blob) => blob || softHere(url))
    .then((blob) => (blob ? URL.createObjectURL(blob) : null), () => null);
  softCache.set(url, p);
  return p;
}
function softHere(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = softBlur(img, img.naturalWidth, img.naturalHeight, 360, (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
        c.toBlob((b) => resolve(b), 'image/jpeg', 0.86);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// ---------------------------------------------------------------- набор для анимаций способностей
// battle-abilities.js собирает свои анимации из тех же кирпичей: спрайт одним элементом, только transform и opacity,
// «взрыв-ёж», линии, растр, кольцо, осколки, пыль, отдача карты, цифры. Слой и корень боя меняются с каждым боем —
// поэтому отдаются геттерами.
export const kit = {
  get layer() { return layer; }, get root() { return root; }, get lite() { return fx.lite; },
  reduced, OUT, IN, SPRING, HITSTOP, R, few, later, box, pos, arc, spr, sprUnder, play, move, ribbon, burst, define, spriteUrl,
  powAt, linesAt, htAt, shockAt, debrisAt, puffAt, flareAt, haloAt, riseAt, screenFlash, shake, recoil, impact, nudge, number, label, haptic,
  hasArt: (name) => !!art?.[name],
  // волна обычного удара по стилю, без позы и попадания (возвращает время полёта): «Отражение» шлёт её обратно
  wave: (style, a, d, delay = 0) => (style === 'bold' ? waveBold : style === 'cute' ? waveCute : waveElegant)(a, d, delay),
};
