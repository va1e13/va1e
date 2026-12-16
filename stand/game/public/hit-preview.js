// Прогноз удара по цели — подсказка в бою: штрихованный кусок на полосе Харизмы цели и «−N» / «добьёт» рядом с ней
// (второй разбор боя 16.11.2026, п. 1). Модуль без DOM: его зовёт app.js (unitParts, пояснение по нажатию) и сверяет с
// настоящим ударом сервера test/hit-preview.test.js.
//
// 05.12.2026, хозяин игры: «надо сделать чтобы эта хрень которая показывает скок ты нанесешь урона учитывала твои
// дебаффы» — на III этаже Бездны «Узы верса» режут удар тянки не из верса вдвое, а подсказка считала только Харизму, стиль и
// «Мишень» и обещала «добьёт». Теперь прогноз повторяет сервер (server/game/battle.js: hit → rollDamage → damage) во всём,
// кроме случайности: «Ослепительно» и разброс (BATTLE.spread) не берутся — это средний удар без крита, как и раньше.
// Что учитывается:
//  - стиль, сила удара, «Мишень» (def.mark), накал (BATTLE.heat; в бою со злодеем — st.trial — накала нет, как на сервере);
//  - злодей (bossMult): +verseBonus тянкам его верса, привычный ему стиль («Адаптация», def.resist) — слабее на move.cut;
//  - Бездна (foeMult): Луна недели (att.moon) и «Узы верса» (def.bond, def.bondCut: тянки не из верса бьют слабее);
//  - морок (def.mirage — первый удар уходит в иллюзию), «Ослепление» самой бьющей (att.blind — первый удар мимо) и
//    отражение (def.reflect — столько первых ударов вернётся бьющей: «Отражение» Иконы, «Зеркальный доспех» Бездны);
//  - барьер главаря Бездны (def.barrier — первым принимает любой урон, и пробивной), щит (кроме пробивного удара и щита,
//    который снимает навык Бунтарки);
//  - «Добивание» (execute): ниже доли Харизмы цель падает сразу — не злодей и без барьера.
// Поменял формулу урона на сервере — поменяй и здесь (тест скажет).
//
// st — бой, как его видит клиент; att — кто бьёт; def — цель; o — { power, hits, pierce, breakGuard, execute }
// (execute — доля Харизмы «Добивания»); R — числа из ростера: { styles, battle, mark } (S.roster.styles, S.roster.battle,
// множитель «Мишени»).
// Ответ: { dmg, hp, ko, why, mods }: dmg — сколько урона дойдёт до цели (сумма ударов до барьера и щита — число «−N»);
// hp — Харизма цели после; ko — удар её добьёт; why — почему удар (или первый из нескольких) до неё не дойдёт: 'mirage',
// 'miss', 'mirror' — или null; mods — что поменяло силу удара, для пояснения: [{ k: 'bond' | 'moon' | 'heat' | 'boss' |
// 'resist' | 'mark', pct }] (pct — на сколько процентов сильнее, со знаком).
export function hitPreview(st, att, def, o = {}, R = {}) {
  const hp0 = Math.max(0, def.hp);
  if (o.execute && !def.queen && !(def.barrier > 0) && def.hp <= def.maxHp * o.execute) return { dmg: hp0, hp: 0, ko: true, why: null, mods: [] };
  const B = R.battle || {}, styles = R.styles || {};
  const adv = styles[att.style]?.beats === def.style ? 1 : styles[def.style]?.beats === att.style ? -1 : 0;
  const amp = def.mark > 0 ? R.mark || 1 : 1;
  const heat = B.heat && !st.trial ? 1 + B.heat.step * Math.max(0, st.turn - B.heat.from + 1) : 1;
  const T = st.trial, boss = def.queen && T;
  const vb = boss && T.verse && att.verse === T.verse ? 1 + (T.verseBonus || 0) : 1;
  const rs = boss && def.resist && att.style === def.resist ? 1 - (T.move?.cut || 0) : 1;
  const moon = att.moon ? 1 + att.moon : 1;
  const bond = def.bond && att.verse !== def.bond ? 1 - (def.bondCut || 0) : 1;
  // тот же порядок умножений, что в rollDamage: иначе округление на границе разойдётся на единицу
  const P = (o.power ?? 1) * amp;
  let foe = 1;
  if (att.moon) foe *= moon;
  if (def.bond && att.verse !== def.bond) foe *= bond;
  let d = (att.charm * att.charm) / (att.charm + def.sty);
  d *= adv > 0 ? B.styleAdv : adv < 0 ? B.styleDis : 1;
  d *= P * heat * (vb * rs) * foe;
  const one = Math.max(1, Math.round(d));
  // удары по очереди: морок, «Ослепление» и отражение забирают первые; барьер, потом щит, потом Харизма
  let mirage = !!def.mirage, blind = !!att.blind, refl = def.reflect > 1 ? def.reflect : def.reflect ? 1 : 0;
  let bar = def.barrier > 0 ? def.barrier : 0, sh = o.breakGuard ? 0 : def.shield || 0, hp = hp0, dmg = 0, why = null;
  const n = Math.max(1, o.hits || 1);
  for (let k = 0; k < n && hp > 0; k++) {
    if (mirage) { mirage = false; why ||= 'mirage'; continue; }
    if (blind) { blind = false; why ||= 'miss'; continue; }
    if (refl > 0 && att !== def) { refl -= 1; why ||= 'mirror'; continue; }
    dmg += one;
    const b = Math.min(bar, one);
    bar -= b;
    const s = o.pierce ? 0 : Math.min(sh, one - b);
    sh -= s;
    hp = Math.max(0, hp - (one - b - s));
  }
  const pct = (k) => Math.round((k - 1) * 100);
  const mods = [];
  if (bond !== 1) mods.push({ k: 'bond', pct: pct(bond) });
  if (moon !== 1) mods.push({ k: 'moon', pct: pct(moon) });
  if (heat !== 1) mods.push({ k: 'heat', pct: pct(heat) });
  if (vb !== 1) mods.push({ k: 'boss', pct: pct(vb) });
  if (rs !== 1) mods.push({ k: 'resist', pct: pct(rs) });
  if (amp !== 1) mods.push({ k: 'mark', pct: pct(amp) });
  return { dmg, hp, ko: dmg > 0 && hp <= 0, why, mods };
}

// Чем бьёт выбранная тянка в режиме боя mode ('attack', 'skill', 'ab0', 'ab1' — S.mode в app.js): параметры удара для
// hitPreview или null — у действия нет прогноза (навык Музы и Иконы, способность без удара; «Подстава» и «Раздор» — бьёт
// не она). R — из ростера: { battle, skills, abilities } (S.roster.battle, S.roster.skills, S.roster.abilities.list).
// Обычный удар — сила «Позировать» (BATTLE.pose, как posePower на сервере); пробивной удар щит не держит, «Добивание» —
// доля Харизмы, ниже которой цель падает сразу; навык Бунтарки с breakGuard снимает щит до удара
export function hitOptions(mode, me, R = {}) {
  if (mode === 'attack') return { power: R.battle?.pose ?? 1 };
  if (mode === 'skill') {
    const sk = R.skills?.[me.role];
    return sk && (me.role === 'star' || me.role === 'rebel') ? { power: sk.power, breakGuard: me.role === 'rebel' && !!sk.breakGuard } : null;
  }
  const k = mode === 'ab0' ? 0 : mode === 'ab1' ? 1 : -1, id = me.ab?.[k], A = id ? R.abilities?.[id] : null;
  if (!A?.power || A.target === 'none' || id === 'frame' || id === 'discord') return null;
  return { power: A.power, hits: A.hits, pierce: id === 'pierce', execute: id === 'execute' ? A.below : 0 };
}
