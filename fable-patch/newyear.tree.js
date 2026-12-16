  // ---------- ёлка гильдии ----------
  // Ёлка нарисована кодом (SVG) в стилистике бота: сиреневая заливка в два тона с жёсткой границей, контур тушью, белые блики-грани.
  // Наряд — по игрушкам гильдии: шарики (первые — по одному на игрушку, дальше реже); на 60 — гирлянда «Полярная», на 150 — банты,
  // на 300 — подарки под ёлкой, на 500 — загорается звезда. Движение только разовое (trPlan, trFly): в покое на вкладке ничего не идёт.
  // Геометрия посчитана заранее и вшита постоянными — в игре ничего не считается.
  const TR_INK = '#160b2a';
  const TR_TOY = ['#ff5197', '#ffd35c', '#45eaff', '#45f2ac', '#ff9846', '#fff7ff'];
  const TR_TIER = ['M150 58Q163.4 92.8 198 114Q186 101.8 174 121.5Q162 106.8 150 124Q138 106.8 126 121.5Q114 101.8 102 114Q136.6 92.8 150 58Z','M150 92Q170.2 137.2 222 166Q207.6 153.2 193.2 172.4Q178.8 158 164.4 175.6Q150 159.6 135.6 175.6Q121.2 158 106.8 172.4Q92.4 153.2 78 166Q129.8 137.2 150 92Z','M150 138Q176.9 189 246 222Q230 208.8 214 227.6Q198 213.2 182 230.9Q166 215.4 150 232Q134 215.4 118 230.9Q102 213.2 86 227.6Q70 208.8 54 222Q123.1 189 150 138Z','M150 188Q183.6 243.7 270 280Q252.9 266.4 235.7 284.9Q218.6 270.5 201.4 288.2Q184.3 273 167.1 289.8Q150 273.8 132.9 289.8Q115.7 273 98.6 288.2Q81.4 270.5 64.3 284.9Q47.1 266.4 30 280Q116.4 243.7 150 188Z'];
  const TR_CAST = ['M150 67Q163.4 101.8 198 123Q186 110.8 174 130.5Q162 115.8 150 133Q138 115.8 126 130.5Q114 110.8 102 123Q136.6 101.8 150 67Z','M150 101Q170.2 146.2 222 175Q207.6 162.2 193.2 181.4Q178.8 167 164.4 184.6Q150 168.6 135.6 184.6Q121.2 167 106.8 181.4Q92.4 162.2 78 175Q129.8 146.2 150 101Z','M150 147Q176.9 198 246 231Q230 217.8 214 236.6Q198 222.2 182 239.9Q166 224.4 150 241Q134 224.4 118 239.9Q102 222.2 86 236.6Q70 217.8 54 231Q123.1 198 150 147Z'];
  const TR_HI = 'M145.2 71.2Q133.7 96.4 111.6 113Q137 102.4 145.2 71.2ZM142.8 109.2Q125.5 141.9 92.4 165Q130.6 149.7 142.8 109.2ZM140.4 157.4Q117.4 194.3 73.2 221Q124.1 203.1 140.4 157.4ZM138 209.1Q109.2 249.4 54 279Q117.6 259 138 209.1Z';
  const TR_HATCH = 'M167.3 94l3.4 6m-6.2 -1.8l2.9 5.4M176.9 106l3.4 6m-6.2 -1.8l2.9 5.4M159.6 109.6l3.4 6m-6.2 -1.8l2.9 5.4M175.9 138.8l5 7.8m-9.4 -2.3l4.3 7M190.3 154.4l5 7.8m-9.4 -2.3l4.3 7M164.4 159.1l5 7.8m-9.4 -2.3l4.3 7M184.6 190.8l6.7 8.8m-12.5 -2.6l5.8 7.9M203.8 208.4l6.7 8.8m-12.5 -2.6l5.8 7.9M169.2 213.7l6.7 8.8m-12.5 -2.6l5.8 7.9M193.2 245.6l8.4 9.6m-15.6 -2.9l7.2 8.6M217.2 264.8l8.4 9.6m-15.6 -2.9l7.2 8.6M174 270.6l8.4 9.6m-15.6 -2.9l7.2 8.6';
  const TR_WIRE = 'M108 115Q150 148 192 115M84 167Q150 200 216 167M60 223Q150 256 240 223';
  const TR_SKY = 'M28 34.5Q28 40 33.5 40Q28 40 28 45.5Q28 40 22.5 40Q28 40 28 34.5ZM264 23.5Q264 30 270.5 30Q264 30 264 36.5Q264 30 257.5 30Q264 30 264 23.5ZM240 90Q240 94 244 94Q240 94 240 98Q240 94 236 94Q240 94 240 90ZM50 108Q50 112 54 112Q50 112 50 116Q50 112 46 112Q50 112 50 108ZM20 188.5Q20 192 23.5 192Q20 192 20 195.5Q20 192 16.5 192Q20 192 20 188.5ZM282 167.5Q282 172 286.5 172Q282 172 282 176.5Q282 172 277.5 172Q282 172 282 167.5ZM72 18.5Q72 22 75.5 22Q72 22 72 25.5Q72 22 68.5 22Q72 22 72 18.5ZM212 19Q212 22 215 22Q212 22 212 25Q212 22 209 22Q212 22 212 19Z';
  const TR_DOTS = 'M38.3 72a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0ZM256.3 132a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0ZM28.6 152a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0ZM272.4 224a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0ZM14.5 252a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM244.6 58a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0ZM92.7 50a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0ZM282.6 264a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0ZM118.8 18a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0ZM188.8 52a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0Z';
  const TR_GOLD = 'M86 78Q86 84 92 84Q86 84 86 90Q86 84 80 84Q86 84 86 78ZM216 64.5Q216 70 221.5 70Q216 70 216 75.5Q216 70 210.5 70Q216 70 216 64.5ZM38 227Q38 232 43 232Q38 232 38 237Q38 232 33 232Q38 232 38 227ZM266 200Q266 206 272 206Q266 206 266 212Q266 206 260 206Q266 206 266 200ZM114 32Q114 36 118 36Q114 36 114 40Q114 36 110 36Q114 36 114 32ZM188 24Q188 28 192 28Q188 28 188 32Q188 28 184 28Q188 28 188 24ZM234 146.5Q234 150 237.5 150Q234 150 234 153.5Q234 150 230.5 150Q234 150 234 146.5ZM60 156.5Q60 160 63.5 160Q60 160 60 163.5Q60 160 56.5 160Q60 160 60 156.5Z';
  const TR_BULBS = [[129,135.9],[150,140],[171,135.9],[110.4,186.1],[136.8,191.3],[163.2,191.3],[189.6,186.1],[90,240.7],[120,246.2],[150,248],[180,246.2],[210,240.7]];
  const TR_BOWS = [[107,114],[217,166],[59,222]];
  // места шариков в порядке появления: каждое следующее — самое дальнее от занятых, поэтому ёлка наряжена ровно при любом их числе
  const TR_SEATS = [[158.3,150],[234.8,274],[96.8,274],[165.8,242],[105,200],[145.5,84],[211.5,212],[111.8,154],[138.8,274],[175.5,188],[194.3,270],[175.5,108],[194.3,158],[132.8,242],[124.5,108],[136.5,204],[183,216],[167.3,270],[107.3,246],[150,184],[87,216],[118.5,220],[194.3,246],[134.3,150],[215.3,262],[117.8,266],[124.5,188],[195,200],[163.5,204],[157.5,100],[87.8,258],[180.8,146],[139.5,100],[152.3,262],[135.8,258],[168.8,162],[121.5,204]];
  const TR_DEFS = `<defs><linearGradient id="nyTrF" x1="0" y1="0" x2="1" y2=".45"><stop offset=".6" stop-color="#d6adff"/><stop offset=".6" stop-color="#9a5cec"/></linearGradient>`
    + `<linearGradient id="nyTrP" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#ff88c2"/><stop offset=".55" stop-color="#dc347f"/></linearGradient>`
    + `<radialGradient id="nyTrGl"><stop offset="0" stop-color="#fff6d0" stop-opacity=".95"/><stop offset=".45" stop-color="#ffd35c" stop-opacity=".5"/><stop offset="1" stop-color="#ffd35c" stop-opacity="0"/></radialGradient>`
    + [1, 2, 3].map((k) => `<clipPath id="nyTrC${k}"><path d="${TR_TIER[k]}"/></clipPath>`).join('')
    + `<g id="nyTrBall"><rect x="-2" y="-8.6" width="4" height="3.8" rx=".9" fill="#ffd35c" stroke="${TR_INK}" stroke-width="1.3"/><circle r="5.6" fill="currentColor" stroke="${TR_INK}" stroke-width="2"/><path d="M4.9-2.8A5.6 5.6 0 0 1-2.8 4.9Z" fill="${TR_INK}" fill-opacity=".3"/><ellipse cx="-2.1" cy="-2.3" rx="1.7" ry="1" transform="rotate(-40 -2.1 -2.3)" fill="#fff"/></g>`
    + `<g id="nyTrBulb"><rect x="-2.1" y="-11.6" width="4.2" height="4.4" rx=".8" fill="#ffd35c" stroke="${TR_INK}" stroke-width="1.3"/><g transform="scale(.34) translate(-20 -33)"><path d="${MINI}" fill="currentColor" stroke="${TR_INK}" stroke-width="5.6" stroke-linejoin="round"/><path d="M20 8 26 22 35 19 32 28 40 33 31 38 33 46 26 43 20 57Z" fill="${TR_INK}" fill-opacity=".28"/><path d="M20 8 14 22 20 31Z" fill="#fff" fill-opacity=".6"/></g></g>`
    + `<g id="nyTrTop"><path d="${STAR}" fill="currentColor" stroke="${TR_INK}" stroke-width="3.6" stroke-linejoin="round"/><path d="M20 11 26 22 33 19 32 27 40 32 31 37 33 46 26 43 20 58Z" fill="${TR_INK}" fill-opacity=".26"/><path d="M20 11 14 22 20 32Z" fill="#fff" fill-opacity=".62"/></g>`
    + `<g id="nyTrBow" stroke="${TR_INK}" stroke-width="1.8" stroke-linejoin="round"><path d="M-1 2-8 13-3.4 10.4-.6 13 1 3ZM1 2 8 13 3.4 10.4.6 13Z" fill="#dc347f"/><path d="M0 0C-4-9-14-9-13 0-14 8-4 7 0 0ZM0 0C4-9 14-9 13 0 14 8 4 7 0 0Z" fill="url(#nyTrP)"/><circle r="3.2" fill="#ff88c2"/><circle cx="-.9" cy="-.9" r=".9" fill="#fff" stroke="none"/></g>`
    + `<g id="nyTrGift" stroke="${TR_INK}" stroke-linejoin="round"><path d="M2 11h26v19H2z" fill="currentColor" stroke-width="2.2"/><path d="M18 11h10v19H18z" fill="${TR_INK}" fill-opacity=".24" stroke="none"/><path d="M12 11h6v19h-6z" fill="#ffd35c" stroke-width="1.4"/><path d="M0 5h30v7H0z" fill="currentColor" stroke-width="2.2"/><path d="M12 5h6v7h-6z" fill="#ffd35c" stroke-width="1.4"/><path d="M15 5C10-3 2-1 6 5ZM15 5C20-3 28-1 24 5Z" fill="#ffd35c" stroke-width="1.6"/><path d="M4.6 14.5v11" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/></g></defs>`;
  // значок ступени в карточке — то, что на этой ступени появляется на ёлке: [рисунок, viewBox, цвет]
  const TR_STEP = [['nyTrBulb', '-10 -13 20 23', '#45eaff'], ['nyTrBow', '-16 -11 32 27', ''], ['nyTrGift', '-3 -4 36 37', '#ff5aa5'], ['nyTrTop', '-4 7 48 55', '#ffd35c']];
  const TR_FLY = 720; // полёт подаренной игрушки, мс
  // сколько шариков на ёлке при n игрушках гильдии: первые — по одному на игрушку, дальше реже (корень), все места — на последней ступени
  const trShown = (n, max) => Math.max(0, Math.min(n, TR_SEATS.length, Math.round(TR_SEATS.length * Math.sqrt(Math.min(n, max) / max))));
  // прошлое число игрушек, которое игрок видел на ёлке, — localStorage «uwuNyTr:<игрок>»; trMem — на случай, когда localStorage закрыт
  let trMem = null, trFx = null, trGiftFrom = null, trGot = null;
  const trKey = () => `uwuNyTr:${S.me?.id ?? S.me?.uid ?? 0}`;
  const trSeen = () => {
    if (trMem != null) return trMem;
    try { const v = localStorage.getItem(trKey()); if (v != null && v !== '') return Math.max(0, Math.floor(Number(v)) || 0); } catch {}
    return null;
  };
  const trSave = (n) => { trMem = n; try { localStorage.setItem(trKey(), String(n)); } catch {} };
  // Разовое появление. Игрушек стало больше, чем игрок видел, — новые шарики и новые ступени появляются один раз. План живёт в trFx,
  // пока не доиграет: окно перерисовывается целиком (draw), и повторная отрисовка продолжает ту же анимацию с того же места
  // (отрицательная задержка), а не запускает её снова. В облегчённом режиме и при «меньше движения» плана нет — сразу итог.
  function trPlan(t, max) {
    const seen = trSeen();
    if (seen !== t.n) {
      trSave(t.n);
      trFx = null;
      const was = seen ?? 0;
      if (!reduced() && t.n > was) {
        const from = trShown(was, max), to = trShown(t.n, max), gift = !!trGiftFrom && to > 0;
        const t0 = gift ? TR_FLY - 60 : 320, step = Math.min(70, 900 / Math.max(1, to - from));
        const t1 = t0 + (gift ? 0 : (to - from) * step * 0.6);
        let j = 0;
        const lv = t.levels.map((l) => (l.at > was && l.at <= t.n ? Math.round(t1 + 160 + 260 * j++) : -1));
        // подарок: игрушка летит на новое место, а если мест не прибавилось — на одно из занятых, каждый раз на другое
        const land = !gift ? -1 : to > from ? to - 1 : Math.floor(((t.n * 0.618034) % 1) * to);
        trFx = { at: performance.now(), n: t.n, from, gift, t0, step, lv, land, bump: gift && to === from, end: Math.max(t1, ...lv) + 1500 };
      }
    }
    if (!trFx || trFx.n !== t.n || reduced()) return (trFx = null);
    const el = performance.now() - trFx.at;
    if (el > trFx.end) return (trFx = null);
    return { ...trFx, el };
  }
  // сцена: n — шариков на ёлке, lv — достигнутые ступени [гирлянда, банты, подарки, звезда], fx — разовое появление или null
  function trScene(n, lv, fx) {
    const dl = (ms) => `animation-delay:${Math.round(ms - fx.el)}ms`;
    const fresh = (k) => (fx && fx.lv[k] >= 0 ? fx.lv[k] : -1);
    const cls = (k, c) => (fresh(k) >= 0 ? ` ${c}` : '');
    const st = (k, add = 0) => (fresh(k) >= 0 ? ` style="${dl(fresh(k) + add)}"` : '');
    const pine = [3, 2, 1, 0].map((k) => `<path d="${TR_TIER[k]}" fill="url(#nyTrF)" stroke="${TR_INK}" stroke-width="3" stroke-linejoin="round"/>${k ? `<path d="${TR_CAST[k - 1]}" clip-path="url(#nyTrC${k})" fill="${TR_INK}" fill-opacity=".32"/>` : ''}`).join('');
    const garland = !lv[0] ? '' : `<path class="ny-tr-wire${cls(0, 'ny-tr-fade')}"${st(0)} d="${TR_WIRE}" fill="none" stroke="${TR_INK}" stroke-width="4" stroke-linecap="round"/><path class="ny-tr-wire${cls(0, 'ny-tr-fade')}"${st(0)} d="${TR_WIRE}" fill="none" stroke="#ffd35c" stroke-width="1.7" stroke-dasharray="3.2 2.6"/>`
      + TR_BULBS.map(([x, y], i) => `<use class="ny-tr-bulb${cls(0, 'ny-tr-in')}" href="#nyTrBulb" x="${x}" y="${y}" style="color:${BULB[i % BULB.length]}${fresh(0) >= 0 ? `;${dl(fresh(0) + 120 + i * 45)}` : ''}"/>`).join('');
    const bows = !lv[1] ? '' : TR_BOWS.map(([x, y], i) => `<use class="ny-tr-bow${cls(1, 'ny-tr-in')}" href="#nyTrBow" x="${x}" y="${y}"${st(1, i * 110)}/>`).join('');
    const gifts = !lv[2] ? '' : `<g class="ny-tr-gifts${cls(2, 'ny-tr-drop')}"${st(2)}><use href="#nyTrGift" transform="translate(50 274) scale(1.2)" style="color:#ff5aa5"/><use href="#nyTrGift" transform="translate(206 288) scale(.78)" style="color:#b97dff"/><use href="#nyTrGift" transform="translate(174 280) scale(1)" style="color:#7fd8ff"/></g>`;
    const toys = TR_SEATS.slice(0, n).map(([x, y], i) => {
      const land = !!fx && fx.land === i, isNew = !!fx && i >= fx.from;
      const c = isNew ? ' ny-tr-in' : land && fx.bump ? ' ny-tr-bump' : '';
      return `<use class="ny-tr-toy${c}${land ? ' ny-tr-land' : ''}" href="#nyTrBall" x="${x}" y="${y}" style="color:${TR_TOY[i % TR_TOY.length]}${c ? `;${dl(fx.t0 + (isNew ? (i - fx.from) * fx.step : 0))}` : ''}"/>`;
    }).join('');
    // вспышка новой ступени — заранее нарисованная звезда-свечение: меняются только прозрачность и масштаб, в покое её нет в разметке
    const lit = fx ? fx.lv.filter((v) => v >= 0) : [];
    const flare = lit.length ? `<g transform="translate(150 166) scale(5.2) translate(-20 -33)"><path class="ny-tr-flare ny-tr-go" style="${dl(Math.min(...lit))}" d="${STAR}" fill="url(#nyTrGl)"/></g>` : '';
    return `<svg class="ny-tr-svg" viewBox="0 0 300 328" aria-hidden="true">${TR_DEFS}
      <circle cx="150" cy="174" r="132" fill="#2c1f6e" fill-opacity=".55"/><circle cx="150" cy="174" r="100" fill="#382a86" fill-opacity=".5"/>
      <path d="${TR_SKY}" fill="#7fd8ff" fill-opacity=".85"/><path d="${TR_DOTS}" fill="#fff" fill-opacity=".55"/>
      ${lv[3] ? `<path class="ny-tr-gold${cls(3, 'ny-tr-fade')}"${st(3, 200)} d="${TR_GOLD}" fill="#ffd35c"/><circle class="ny-tr-glow${cls(3, 'ny-tr-go')}"${st(3)} cx="150" cy="40" r="46" fill="url(#nyTrGl)"/>` : ''}
      <path d="M14 311Q70 291 150 297Q232 289 286 311Q296 324 150 324Q4 324 14 311Z" fill="#f2f8ff" stroke="${TR_INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M150 324Q296 324 286 311Q272 303 252 299Q258 313 150 315Q66 315 34 311Q8 324 150 324Z" fill="#9fd6ff"/>
      <path d="M137 280h26v24h-26z" fill="#8a45a8" stroke="${TR_INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M152 281.3h9.7v21.4H152z" fill="${TR_INK}" fill-opacity=".3"/>
      ${pine}<path d="${TR_HI}" fill="#fff" fill-opacity=".42"/><path d="${TR_HATCH}" fill="none" stroke="${TR_INK}" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round"/>
      ${garland}${toys}${bows}
      <g transform="translate(135.2 15.6) scale(.74)"><use class="ny-tr-starin${cls(3, 'ny-tr-in')}" href="#nyTrTop" style="color:${lv[3] ? '#ffd35c' : '#5b3d9e'}${fresh(3) >= 0 ? `;${dl(fresh(3))}` : ''}"/></g>
      ${gifts}${flare}</svg>`;
  }
  function tree() {
    const C = R(), t = S.nyV?.tree;
    if (!t) return `<div class="ny-load">${$t('Загружаем ёлку…')}</div>`;
    if (!t.guild) {
      return `<section class="ny-sec ny-tree"><div class="ny-tree-art">${trScene(0, [], null)}</div>
        <div class="ny-card ny-tr-card"><div class="ny-card-h"><b>${$t('Ёлка гильдии')}</b></div>
          <p>${$t('Дари подарки согильдийцам: тебе — снежинки, ей — ещё больше, а на общей ёлке появляется игрушка. Ступени ёлки дают награды всем, кто дарил.')}</p>
          <button class="btn primary ux-slash block" data-a="nyGo" data-t="guild"><span>${$t('Найти гильдию')}</span></button></div></section>`;
    }
    const L = C.tree.levels, max = L[L.length - 1].at;
    const fx = trPlan(t, max);
    const got = trGot && performance.now() - trGot.at < 900 && !reduced() ? trGot : (trGot = null);
    const steps = t.levels.map((l, k) => {
      const lit = !!fx && fx.lv[k] >= 0, ic = TR_STEP[k % TR_STEP.length];
      return `<div class="ny-tl${l.got ? ' got' : l.reached ? ' on' : ''}${lit ? ' ny-tr-lit' : ''}"${lit ? ` style="animation-delay:${Math.round(fx.lv[k] - fx.el)}ms"` : ''}><svg class="ny-tr-ic" viewBox="${ic[1]}" aria-hidden="true"><use href="#${ic[0]}"${ic[2] ? ` style="color:${ic[2]}"` : ''}/></svg><em>${fmt(l.at)}</em><span class="ny-tr-rws">${badgeRow(l.reward, 'sm')}</span>${l.got ? `<i class="ny-ck${got?.ks[k] ? ' ny-tr-in' : ''}">${CHECK}</i>` : ''}</div>`;
    }).join('');
    const sentAll = t.sent >= t.maxSent;
    const canFrom = t.canFrom > now();
    const mem = t.members.length ? t.members.map((m) => `<li><span class="ny-mav">${playerAva({ id: m.id, avatar: m.ava, photo: m.tgPhoto })}</span><b>${esc(m.nick)}</b>${m.given ? `<span class="ny-given">${CHECK}${$t('подарено')}</span>`
      : `<button class="btn${sentAll || canFrom ? '' : ' primary'} ny-giftb" data-a="nyGift" data-id="${m.id}"${sentAll || canFrom ? ' disabled' : ''}>${IC('gift')}<span>${$t('Подарить')}</span></button>`}</li>`).join('')
      : `<li class="empty"><span>${$t('В гильдии пока только ты')}</span></li>`;
    // подарки сегодня — шариками (если их в день не больше шести): отправленные залиты, оставшиеся пустые; только что отправленный появляется один раз
    const pips = !(t.maxSent > 0 && t.maxSent <= 6) ? '' : Array.from({ length: t.maxSent }, (_, i) => { const pop = !!fx && fx.gift && i === t.sent - 1; return `<i class="${i < t.sent ? 'on' : ''}${pop ? ' ny-tr-in' : ''}"${pop ? ` style="animation-delay:${Math.round(-fx.el)}ms"` : ''}></i>`; }).join('');
    return `<section class="ny-sec ny-tree">
      <div class="ny-tree-art">${trScene(trShown(t.n, max), t.levels.map((l) => t.n >= l.at), fx)}
        <div class="ny-tree-cnt"><b${fx ? ` class="ny-tr-bump" style="animation-delay:${Math.round(fx.t0 - fx.el)}ms"` : ''}>${fmt(t.n)}</b><small>${pl(t.n, 'игрушка', 'игрушки', 'игрушек')}</small></div></div>
      <div class="ny-card ny-tr-card"><div class="ny-card-h"><b>${$t('Ступени ёлки')}</b><small>${t.mine >= t.minSent ? $t('ты подарила {0} — награды твои', t.mine) : $t('награды — тем, кто подарил хотя бы {0}: у тебя {1}', t.minSent, t.mine)}</small></div>
        <div class="ny-tls">${steps}</div>
        ${t.ready ? `<button class="btn primary ux-slash ux-hot block" data-a="nyTreeClaim"><span>${$t('Забрать награды ёлки')}</span></button>` : ''}</div>
      <div class="ny-card ny-tr-card"><div class="ny-card-h ny-tr-hp"><b>${$t('Подарки сегодня: {0} из {1}', t.sent, t.maxSent)}</b><small>${canFrom ? $t('дарить можно со вторых суток в гильдии') : $t('тебе +{0}, ей +{1} снежинок', C.snow.giftSent, C.snow.giftGot)}</small>${pips ? `<span class="ny-tr-pips" aria-hidden="true">${pips}</span>` : ''}</div>
        <ul class="ny-mems">${mem}</ul></div>
    </section>`;
  }
  // После «Подарить» игрушка летит от нажатой кнопки на своё место на ёлке: два вложенных элемента дают дугу из двух сдвигов
  // (только transform и opacity), WAAPI без fill — доиграла, элемент убран, анимаций не остаётся. Шарик на месте появляется
  // в момент прилёта (trPlan, t0).
  function trFly() {
    const from = trGiftFrom;
    trGiftFrom = null;
    const seat = $('#overlay .ny-tr-land'), host = seat?.closest('.ny-tree-art'), pic = host?.querySelector('.ny-tr-svg');
    if (!from || !pic || !trFx?.gift || reduced() || !host.animate) return;
    const a = seat.getBoundingClientRect(), h = host.getBoundingClientRect(), k = pic.getBoundingClientRect().width / 300;
    const x = a.left + a.width / 2, y = a.top + a.height / 2;
    const fly = document.createElement('i');
    fly.className = 'ny-tr-fly';
    fly.style.cssText = `left:${(x - h.left).toFixed(1)}px;top:${(y - h.top).toFixed(1)}px;color:${seat.style.color}`;
    fly.innerHTML = `<b style="width:${(18 * k).toFixed(1)}px;height:${(20 * k).toFixed(1)}px;margin:${(-11 * k).toFixed(1)}px 0 0 ${(-9 * k).toFixed(1)}px"><svg viewBox="-9 -11 18 20" aria-hidden="true"><use href="#nyTrBall"/></svg></b>`;
    host.appendChild(fly);
    const dx = from.left + from.width / 2 - x, dy = from.top + from.height / 2 - y;
    const go = fly.animate([{ transform: `translateX(${dx.toFixed(1)}px)` }, { transform: 'translateX(0)' }], { duration: TR_FLY, easing: 'cubic-bezier(.45,0,.6,1)' });
    fly.firstChild.animate([{ transform: `translateY(${dy.toFixed(1)}px) scale(1.8)`, opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: TR_FLY, easing: 'cubic-bezier(.15,.75,.35,1)' });
    go.onfinish = go.oncancel = () => fly.remove();
  }
  async function gift(d) {
    const to = Number(d.id);
    if (!Number.isSafeInteger(to)) return;
    const btn = () => $(`#overlay .ny-giftb[data-id="${to}"]`)?.getBoundingClientRect();
    const at = btn();
    let r;
    try { r = await api('ny/gift', { to }); } catch { return; }
    if (S.nyV) S.nyV.tree = r.tree;
    haptic('light');
    sfx?.('gift');
    toast($t('Подарок отправлен: +{0} снежинок, игрушка — на ёлку', r.snow));
    trGiftFrom = btn() || at || null; // откуда летит игрушка: место нажатой кнопки на экране сейчас
    draw();
    trFly();
    if (r.path?.length) after({ path: r.path });
  }
  async function treeClaim() {
    const had = (S.nyV?.tree?.levels || []).map((l) => !!l.got);
    let r;
    try { r = await api('ny/tree/claim', {}); } catch { return; }
    if (S.nyV) S.nyV.tree = r.tree;
    const all = r.got.reduce((acc, g) => { for (const k in g) if (typeof g[k] === 'number') acc[k] = (acc[k] || 0) + g[k]; return acc; }, {});
    rewardToast(badges(all).map((b) => `${b.n} ${b.t}`).join(' · '), $t('Награды ёлки'), 'gift');
    trGot = { at: performance.now(), ks: (r.tree?.levels || []).map((l, k) => !!l.got && !had[k]) }; // галочки взятых сейчас ступеней появляются один раз
    draw();
  }
