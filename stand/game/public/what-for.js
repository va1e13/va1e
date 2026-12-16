// «За что» у титулов и рамок (01.12.2026, хозяин игры: «предлагаю добавить у каждого титула и рамки маленький значок вопроса нажимая
// на который будет видно за что дается эта рамка или титул оформи эт оч грамотно и реализуй удобно»). «?» стоит у каждого титула и
// каждой рамки в окнах «Титул» и «Рамка» и один на двоих — на рамке аватара в карточке игрока. Нажатие — плашка рядом со значком:
// сам титул или название рамки, есть ли он уже, одной строкой «За …», сколько осталось и что за него дают. Закрытые плитки и строки
// открывают её целиком: другого действия у них нет. Второе нажатие на «?»,
// нажатие в любое место, Esc и «назад» в Telegram её закрывают; нажатие мимо больше ничего не делает — под плашкой почти всё кнопки,
// и надеть что-то случайно, пока читаешь, нельзя. Листать окно с открытой плашкой можно: она едет вместе со своим значком.
// Числа — с сервера: S.roster.titleNeeds (server/game/user.js titleNeeds), награды — S.roster.titleRewards, прогресс — S.me.titleGoals.
// Новый титул (TITLES в config.js) — строка в TITLE_LINE, новая группа рамок — в frameLine: забыть не даст test/what-for.test.js.
// Обработчик — с приставкой wf, классы стилей — wf- (блок WHATFOR01 в конце skin.css); своих полей в S нет, вечных анимаций нет.
import { $t, plural, lang, locale } from '/i18n.js';
import { LOOKS, LOOK_SETS, SEASON_LOOKS } from '/cosmetics.js';

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" d="M5.5 12.8l4.2 4.2L18.5 7.6"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 10.5V8a4.5 4.5 0 019 0v2.5"/><rect x="5" y="10.5" width="14" height="9.5" rx="2.6"/></g></svg>';

export function createWhatFor(ctx) {
  const { S, esc, fmt, haptic, titlePlate, frames, verseProgress, rewardPills } = ctx;
  const need = (k) => S.roster?.titleNeeds?.[k];
  const island = (k) => esc(S.roster?.islands?.[k]?.name || '');
  const verse = (id) => esc(S.roster?.verses?.find((v) => v.id === id)?.name || '');
  const friends = (n) => $t('За {0} приглашённых друзей', n);
  const cards = (n) => $t('За {0} {1}', fmt(n), plural(n, 'открытую тянку', 'открытые тянки', 'открытых тянок'));
  const streak = (n) => $t('За {0} побед на арене подряд', n);
  const arrive = (n) => $t('За остров «{0}»', island(n - 1));
  // ступени «Покорившей Бездну» (06.12.2026, хозяин игры: «Покорившая бездну II and III за условно 4 прохождения бездны и так далее»):
  // n — сколько всего недель со всеми звёздами, первая — та, что дала саму «Покорившую Бездну»
  const weeksAll = (n) => $t('За {0} {1} со всеми звёздами Бездны', n, plural(n, 'неделю', 'недели', 'недель'));
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const listOf = (xs) => { try { return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(xs); } catch { return xs.join(', '); } };
  // «Дальше — ступени II–V: за 4, 8, 12 и 16 таких недель» — по titleNeeds сервера (ABYSS.tiers)
  function abyssTiers() {
    const t = Object.entries(S.roster?.titleNeeds || {}).map(([k, n]) => [Number(/^abyss(\d+)$/.exec(k)?.[1]), n])
      .filter(([i, n]) => i && n).sort((a, b) => a[0] - b[0]);
    if (!t.length) return '';
    const last = t[t.length - 1][1], top = ROMAN[t[t.length - 1][0]] || t[t.length - 1][0];
    return $t('Дальше — ступени II–{0}: за {1} {2}', top, listOf(t.map(([, n]) => fmt(n))), plural(last, 'такую неделю', 'такие недели', 'таких недель'));
  }

  // титул → за что; n — сколько нужно (S.roster.titleNeeds)
  const TITLE_LINE = {
    snack: () => $t('Всем — с первого входа в игру'),
    founder: (n) => $t('За приход в первые {0} {1} игры', n, plural(n, 'неделю', 'недели', 'недель')),
    unstoppable: streak, invincible: streak,
    veteran: (n) => $t('За {0} боёв на арене', fmt(n)),
    fortress: (n) => $t('За {0} отбитых атак на арене', n),
    duelist: (n) => $t('За {0} побед в живых боях и боях с друзьями', n),
    // с 03.12.2026 оба выдаёт Бездна (server/game/abyss.js finishAbyss); до неё «Гроза злодеев» — за V ступень Испытаний
    queen: () => $t('За первую победу над злодеем IV этажа Бездны'),
    abyss: (n) => $t('За все {0} звёзд Бездны за одну неделю', n),
    abyss2: weeksAll, abyss3: weeksAll, abyss4: weeksAll, abyss5: weeksAll,
    olympus: arrive, throne: arrive,
    connoisseur: cards, collector: cards,
    fullset: (n) => $t('За всех {0} тянок игры', fmt(n)),
    mythic: (n) => $t('За {0} открытых Mythic', n),
    shining: () => $t('За первое Преображение тянки'),
    absolute: (n) => $t('За тянку на {0} звёздах', n),
    beloved: (n) => $t('За {0} лайков профилю', n),
    generous: (n) => $t('За {0} подарков друзьям', n),
    oldtimer: (n) => $t('За {0} дней в игре', n),
    tireless: (n) => $t('За пропуск сезона, пройденный до {0}-го уровня', n),
    soul: friends, party: friends, legend: friends,
    guildLegend: (n) => $t('За гильдию {0}-го уровня', n),
    goth: () => promo('goth'),
    teyvat: () => promo('teyvat'), // «Дары Тейвата» (04.12.2026): «Путешественница»
    // новогодний ивент «12 огней» (14.12.2026, server/game/newyear.js): за всю гирлянду и за десятку лучших рейда
    nyDawn: (n) => $t('За все {0} огней новогодней гирлянды', n),
    nyIce: (n) => $t('За место в десятке лучших рейда новогоднего ивента', n),
  };
  const promo = (id) => $t('За набор «{0}» из акции', $t(LOOK_SETS[id].name));
  const friendNote = () => {
    const a = S.roster?.refActivation;
    return a ? $t('Друг засчитывается, когда дойдёт до острова «{0}» и поиграет {1} {2}', island(a.island), a.days, plural(a.days, 'день', 'дня', 'дней')) : '';
  };
  const quoted = (s) => (lang() === 'en' ? `“${s}”` : `«${s}»`);
  const lookOfVerse = (id) => LOOKS.find((l) => l.verse === id);
  const seasonTop = (k) => /^season-(\d+)-top(10|100)$/.exec(k);

  function titleLine(k) {
    const s = seasonTop(k);
    if (s) return $t('За топ-{0} {1}-го сезона', s[2], s[1]);
    if (k.startsWith('verse_')) return $t('За всех тянок верса «{0}»', verse(k.slice(6)));
    const line = Object.hasOwn(TITLE_LINE, k) ? TITLE_LINE[k] : null;
    return line && (line.length === 0 || need(k)) ? line(need(k)) : $t('Особая награда от команды UWU');
  }
  function titleNote(k) {
    const s = seasonTop(k);
    if (s) {
      const got = LOOKS.filter((l) => l.group === 'champions' && Number(s[2]) <= l.top).map((l) => quoted($t(l.name)));
      return got.length > 1 ? $t('С ним открываются рамки: {0}', got.join(', ')) : $t('С ним открывается рамка {0}', got[0]);
    }
    if (k.startsWith('verse_')) { const l = lookOfVerse(k.slice(6)); return l ? $t('С ним открывается рамка {0}', quoted($t(l.name))) : ''; }
    if (k === 'soul' || k === 'party' || k === 'legend') return friendNote();
    if (k === 'beloved') return $t('Один игрок ставит лайк один раз');
    if (k === 'queen') return $t('Злодеи Бездны меняются каждую неделю');
    if (k === 'abyss') return [$t('Звёзды Бездны обнуляются в пятницу'), abyssTiers()].filter(Boolean).join('<br>');
    if (/^abyss\d+$/.test(k)) return $t('Звёзды Бездны обнуляются в пятницу');
    if (k === 'shining') return $t('Нужна тянка на 5 звёздах и {0}-м уровне', S.roster?.transform?.level || 50);
    if (k === 'guildLegend') return $t('Достаётся всем, кто в ней состоит');
    if (k === 'nyDawn' || k === 'nyIce') return $t('Только в новогодний ивент 2026'); // после ивента больше не выдаются
    if (Object.values(LOOK_SETS).some((s) => s.title === k)) return $t('После акции больше не выдаётся'); // титулы наборов акций
    return '';
  }

  // рамка → за что; LOOKS — группами (острова, версы, чемпионы сезона), остальные — по одной
  function frameLine(k) {
    if (k === 'friend') return $t('За вход в игру по приглашению друга');
    if (k === 'anim') return friends(need('frame:anim') || 10);
    if (k === 'guild') return $t('За гильдию {0}-го уровня', need('frame:guild') || 9);
    if (k === 'look-ny') return $t('За 7-й огонь новогодней гирлянды'); // «Полночь» (14.12.2026, server/config.js NEWYEAR.garland)
    const set = Object.keys(LOOK_SETS).find((id) => LOOK_SETS[id].frame === k);
    if (set) return promo(set);
    const sl = SEASON_LOOKS.find((s) => s.frame === k);
    if (sl) return $t('За 20-й уровень премиум-пропуска {0}-го сезона', sl.id);
    const l = LOOKS.find((x) => x.id === k);
    if (l?.group === 'islands') return $t('За остров «{0}»', island(l.island));
    if (l?.group === 'verses') return $t('За всех тянок верса «{0}»', verse(l.verse));
    if (l?.group === 'champions') return $t('За топ-{0} сезона', l.top);
    return $t('Особая награда от команды UWU');
  }
  // сезон, за который давали рамку, прошёл — больше её не получить
  const seasonOver = (k) => { const sl = SEASON_LOOKS.find((s) => s.frame === k); return !!sl && (S.me?.season?.id || 0) > sl.id; };
  function frameNote(k, have) {
    if (k === 'friend') return $t('Даётся новичку вместе с подарком за приглашение');
    if (k === 'anim') return friendNote();
    if (k === 'guild') return $t('Достаётся всем, кто в ней состоит');
    if (k === 'look-ny') return $t('Только в новогодний ивент 2026');
    if (Object.values(LOOK_SETS).some((s) => s.frame === k)) return $t('После акции больше не выдаётся');
    if (SEASON_LOOKS.some((s) => s.frame === k)) return seasonOver(k) ? $t('Сезон прошёл — больше не выдаётся') : $t('Сезон идёт сейчас');
    const l = LOOKS.find((x) => x.id === k);
    if (l?.group === 'islands') { const from = S.roster?.islands?.[l.island]?.from || 0; return from ? $t('Остров открывается с {0} трофеев', fmt(from)) : $t('С него начинают все'); }
    if (l?.group === 'verses') return $t('С ней открывается титул {0}', $t('Знаток «{0}»', verse(l.verse)));
    if (l?.group === 'champions') return have ? '' : $t('Место — по трофеям в конце сезона');
    return '';
  }

  // сколько осталось: титулы за достижения — с сервера, версы — по коллекции, острова — по трофеям
  function progress(kind, k) {
    const vp = (id) => { const x = verseProgress().find((v) => v.v.id === id); return x ? { have: x.have, need: x.total } : null; };
    if (kind === 'title') {
      if (k.startsWith('verse_')) return vp(k.slice(6));
      return (S.me?.titleGoals || []).find((g) => g.k === k) || null;
    }
    const l = LOOKS.find((x) => x.id === k);
    if (l?.group === 'verses') return vp(l.verse);
    if (l?.group === 'islands') {
      const from = S.roster?.islands?.[l.island]?.from || 0;
      return from ? { have: Math.min(from, Math.max(S.me?.trophies || 0, l.island < 8 ? S.me?.stats?.best || 0 : 0)), need: from } : null;
    }
    return null;
  }

  // значок «?»: kind — title | frame; name — как называется (для плашки и подписи)
  const mark = (kind, k, name) => `<button class="wf-q" data-a="wfOpen" data-kind="${kind}" data-k="${esc(k)}" data-n="${esc(name)}" aria-expanded="false" aria-label="${esc($t('За что даётся «{0}»', name))}"><i aria-hidden="true">?</i></button>`;
  // карточка игрока: один значок на титул и рамку этого игрока
  const cardMark = (p) => `<button class="wf-q wf-qc" data-a="wfOpen" data-kind="card" data-k="${esc(p.titleKey || '')}" data-n="${esc(p.title || '')}" data-f="${esc(p.frame || '')}" aria-expanded="false" aria-label="${esc($t('За что титул и рамка'))}"><i aria-hidden="true">?</i></button>`;

  const part = (kind, k, name, mine) => {
    const t = kind === 'title', have = mine && (t ? S.me.profile.titles : S.me.profile.frames).includes(k);
    const note = t ? titleNote(k) : frameNote(k, have);
    const pr = mine && !have ? progress(kind, k) : null;
    const rw = mine && !have && t ? S.roster?.titleRewards?.[k] : null;
    const head = t ? titlePlate(k, esc(name), 'wf-tl') : `<b class="wf-nm">${$t('Рамка «{0}»', esc(name))}</b>`;
    return `<div class="wf-part"><div class="wf-top">${head}${mine ? `<i class="wf-st${have ? ' on' : ''}" role="img" aria-label="${have ? $t('Есть') : $t('Ещё нет')}">${have ? CHECK : LOCK}</i>` : ''}</div>
      <p class="wf-t">${t ? titleLine(k) : frameLine(k)}</p>${note ? `<p class="wf-n">${note}</p>` : ''}
      ${pr && pr.need > 1 ? `<div class="wf-pr"><i class="wf-bar" style="--p:${Math.max(0, Math.min(1, pr.have / pr.need)).toFixed(3)}"><i></i></i><b>${fmt(pr.have)}/${fmt(pr.need)}</b></div>` : ''}
      ${rw ? `<div class="wf-rw">${rewardPills(rw).map((x) => `<i>${x}</i>`).join('')}</div>` : ''}</div>`;
  };

  let cur = null; // { q, pop } — открытая плашка
  let down = null, swallow = 0;
  const live = () => { if (cur && !cur.pop.isConnected) cur = null; return cur; };
  function close() {
    if (!live()) return false;
    const { q, pop } = cur;
    cur = null;
    q.setAttribute('aria-expanded', 'false');
    pop.classList.add('wf-out');
    setTimeout(() => pop.remove(), 120);
    return true;
  }
  function place(q, pop, box) {
    const b = box.getBoundingClientRect(), dot = q.firstElementChild.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight, cx = dot.left + dot.width / 2 - b.left;
    const sheet = q.closest('.sheet')?.getBoundingClientRect();
    const top = Math.max(sheet?.top ?? 0, 0) + 8, bottom = Math.min(sheet?.bottom ?? innerHeight, innerHeight) - 8;
    const roomUp = dot.top - top, roomDown = bottom - dot.bottom, gap = 11;
    // у рамки плашка встаёт над значком — сама рамка остаётся видна; нет места — под ним. У титулов — под ним
    const up = q.dataset.kind === 'frame' ? roomUp >= h + gap || roomUp > roomDown : roomDown < h + gap && roomUp > roomDown;
    const x = Math.max(-9, Math.min(b.width - w + 9, cx - w / 2)); // значок на углу плитки стоит у самого края окна — плашка заходит на его поле
    pop.style.left = `${x.toFixed(1)}px`;
    pop.style.top = `${(up ? dot.top - b.top - h - gap : dot.bottom - b.top + gap).toFixed(1)}px`;
    pop.style.setProperty('--ax', `${Math.max(14, Math.min(w - 14, cx - x)).toFixed(1)}px`);
    pop.classList.toggle('wf-up', up);
    // не поместилась по высоте — окно подъезжает ровно настолько, чтобы она была видна целиком
    const p = pop.getBoundingClientRect(), sc = q.closest('.sheet');
    const over = p.bottom > bottom ? p.bottom - bottom : p.top < top ? p.top - top : 0;
    if (sc && over) sc.scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  const handlers = {
    // нажали «?» или саму закрытую плитку / строку (другого действия у неё нет) — плашка встаёт у её «?»
    wfOpen: (_, el) => {
      const q = el.closest('.wf-q') || el.closest('.frame-cell, .tp-l')?.querySelector('.wf-q');
      if (!q) return;
      const d = q.dataset, same = live()?.q === q;
      close();
      if (same) return;
      const box = q.closest('.wf-box');
      if (!box) return;
      const pop = document.createElement('div');
      pop.className = 'wf-pop';
      pop.setAttribute('role', 'status');
      pop.innerHTML = `<i class="wf-ar" aria-hidden="true"></i>${d.kind === 'card'
        ? `${d.k ? part('title', d.k, d.n, false) : ''}${d.f && frames()[d.f] ? part('frame', d.f, frames()[d.f].name, false) : ''}`
        : part(d.kind, d.k, d.n, true)}`;
      box.append(pop);
      cur = { q, pop };
      q.setAttribute('aria-expanded', 'true');
      place(q, pop, box);
      haptic('soft');
    },
  };

  // Закрытие — по нажатию в любое место: pointerup есть и у мест без обработчика (на iPhone click у них не приходит), а листание окна
  // вместо него даёт pointercancel — плашка остаётся. Само нажатие дальше не идёт; крестик окна закрывает и окно.
  const onQ = (e) => e.target?.closest?.('[data-a="wfOpen"]');
  document.addEventListener('pointerdown', (e) => { down = live() ? { x: e.clientX, y: e.clientY } : null; }, true);
  document.addEventListener('pointerup', (e) => {
    const from = down;
    down = null;
    if (!from || !live() || onQ(e) || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) return;
    close();
    if (!e.target?.closest?.('[data-a="closeSheet"]')) swallow = Date.now() + 500;
  }, true);
  document.addEventListener('click', (e) => {
    if (onQ(e)) return;
    if (Date.now() < swallow) { swallow = 0; e.stopPropagation(); e.preventDefault(); } else if (!e.detail) close(); // с клавиатуры — только закрыть
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && close()) e.stopPropagation(); }, true);

  return { mark, cardMark, titleLine, frameLine, seasonOver, close, handlers };
}
