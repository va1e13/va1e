import { split, lite, reduced } from '/fx.js';
import { $t, plural as pl, lang } from '/i18n.js';
// Проводница говорит (10.11.2026, «говорящая проводница в обучении»): у поз «думает» и «радуется» поверх картинки
// стоит окно на месте рта, в нём — лента кадров рта `visuals/mascot-<поза>-talk.webp` (рот взят из ролика генератора,
// сама картинка стоит — tools/mascot-talk.py; лицо, глаза и моргание — свои). Новая реплика — шаг обучения или
// подсказка — прогоняет ленту один раз: она едет ступеньками (CSS steps на transform, правила .m-talk в visuals.css),
// это делает видеочип — страница кадры не перерисовывает (анимированная картинка всей проводницы перерисовывала облачко
// на каждом кадре: ×4 CPU 50 → 190 мс работы в секунду). Перерисовка облачка посреди речи продолжает ленту с того же
// места (отрицательная задержка анимации). В лёгком режиме, при экономии трафика и «меньше движения» проводница
// молчит (как живые картинки в fx.js). Лента ещё грузится — реплика молчит, а если пришла за 1,5 с — начинает говорить.
// box — окно рта в процентах картинки 512×468, n — кадров в ленте, ms — длина (кадр 1/48 с). Пересобрал ленту —
// перепиши числа из вывода tools/mascot-talk.py и подними ?v= у адреса.
// 15.11.2026 проводница перерисована (рисовка островов, карта Ван-Писа в руке) — ленты сняты заново в Kling 4.0, ?v=2.
const TALK = {
  thinking: { box: [49.023, 34.402, 12.891, 15.812], n: 117, ms: 2438 },
  happy: { box: [44.727, 34.829, 15.625, 16.239], n: 151, ms: 3146 },
};
const talkUrl = (pose) => `/visuals/mascot-${pose}-talk.webp?v=2`;
const talkReady = {}, talkLoading = {}, talkKeep = [];
let talk = null, talkSeq = 0;
const talkOff = () => lite || reduced || !!navigator.connection?.saveData;
function talkLoad(pose) {
  if (!TALK[pose] || talkReady[pose]) return Promise.resolve();
  return (talkLoading[pose] ||= new Promise((ok) => {
    const im = new Image();
    im.src = talkUrl(pose);
    talkKeep.push(im); // держим картинку, чтобы браузер не выкинул распакованную ленту
    im.decode().then(() => { talkReady[pose] = true; }, () => {}).finally(() => { delete talkLoading[pose]; ok(); });
  }));
}
// разметка окна рта — сразу за картинкой проводницы
function talkHtml(pose) {
  const t = TALK[pose];
  if (!t || talkOff()) return '';
  const [x, y, w, h] = t.box;
  return `<span class="m-talk" aria-hidden="true"><span class="m-win" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><span class="m-strip" style="--n:${t.n};--d:${t.ms}ms;background-image:url('${talkUrl(pose)}')"></span></span></span>`;
}
function talkPlay(el, at) {
  const strip = el.querySelector('.m-strip');
  if (strip) strip.style.animationDelay = at > 0 ? `${-Math.round(at)}ms` : '';
  el.classList.add('on');
}
function talkEnd() {
  if (!talk) return;
  clearTimeout(talk.timer);
  talk = null;
  document.querySelector('#coach .m-talk.on')?.classList.remove('on');
}
// box — .coach-mascot только что нарисованного облачка, fresh — новая реплика
function talkTo(box, pose, fresh) {
  if (!box?.querySelector('.m-talk')) return;
  if (!fresh) { // перерисовка посреди речи — та же реплика с того же места
    if (talk && talk.pose === pose) talkPlay(box.querySelector('.m-talk'), performance.now() - talk.t0);
    return;
  }
  talkEnd();
  const seq = ++talkSeq, t0 = performance.now();
  const go = () => {
    const el = document.querySelector('#coach .coach-mascot .m-talk');
    if (seq !== talkSeq || !el || !talkReady[pose] || performance.now() - t0 > 1500) return;
    talk = { pose, t0: performance.now(), timer: setTimeout(talkEnd, TALK[pose].ms + 60) };
    talkPlay(el, 0);
  };
  if (talkReady[pose]) go();
  else talkLoad(pose).then(go);
}
// Полноэкранные сцены (паки, выпадения, сундуки, уровни, титулы, острова, сезон, заставка боя): их обёртки — прямые дети body.
const SCENES = '.op-wrap, .rv-wrap, .lg-wrap, .my-wrap, .ul-wrap, .pz-wrap, .su-wrap, .lb-wrap, .ch-wrap, .gf-wrap, .ia-wrap, .lv-wrap, .se-wrap, .tu-wrap, .vc-wrap, .vs-wrap, .pc-wrap, #chan-gate';
const HAND = '<svg viewBox="0 0 32 32"><path fill="#fcf3ff" stroke="#2e1840" stroke-width="1.6" stroke-linejoin="round" d="M12 3.5a2.2 2.2 0 0 1 4.4 0V14l1-.2a2.2 2.2 0 0 1 2.6 1.6l.1.6.8-.2a2.2 2.2 0 0 1 2.6 1.6l.1.6.6-.1a2.2 2.2 0 0 1 2.6 2l.3 4.6a7.5 7.5 0 0 1-2 5.6l-1 1H13.6l-5.3-6.4a2.3 2.3 0 0 1 3.4-3l.3.3z"/><path fill="none" stroke="#ec8fff" stroke-width="1.4" stroke-linecap="round" d="M7 5l2 1.5M5 10h2.4M8.5 1.5l.8 2.2"/></svg>';


// Пошаговое обучение: экран затемняется, подсвечен один элемент, рядом подсказка.
// Шаг «действие» пропускает дальше только после самого действия (нажал, открыл, ударил),
// шаг «инфо» — по кнопке «Дальше». Прогресс сохраняется на сервере по контрольным точкам.
//
// Режимы шага:
//   action — подсвеченный элемент можно нажать, остальное закрыто; ждём событие wait
//   info   — всё закрыто, кнопка «Дальше»
//   float  — подсказка без затемнения, ничего не закрыто; ждём событие wait
//   ghost  — подсказки нет вообще, просто ждём событие wait

export function createTutorial(ctx) {
  const { S, api } = ctx;
  const $ = (sel) => document.querySelector(sel);
  const toTeam = () => { if (S.tab !== 'collection' || S.colTab !== 'team') { S.colTab = 'team'; ctx.setTab('collection'); } };
  const toArena = () => { if (S.tab !== 'arena') ctx.setTab('arena'); };
  const firstUnlockedCard = () => [...document.querySelectorAll('.content .grid > [data-a="card"]')].find((el) => !el.querySelector('.card.locked') && !el.closest('[data-pv]'));
  // числа навыков в подсказках боя — из настроек боя, чтобы не расходились с балансом (старый сервер без них — прежние числа)
  const skillCosts = () => { const c = Object.values(S.roster?.skills || {}).map((s) => s.cost).filter(Number.isFinite); return c.length ? (Math.min(...c) === Math.max(...c) ? `${c[0]}` : `${Math.min(...c)}–${Math.max(...c)}`) : '1–3'; };
  // дробь — как пишут в языке игры: «1,8» по-русски, «1.8» по-английски (было «1,8×» и в английской версии; 14.12.2026)
  const starPower = () => String(S.roster?.skills?.star?.power ?? 2.2).replace('.', lang() === 'en' ? '.' : ',');
  // Повтор обучения (настройки → «Пройти обучение заново», 09.11.2026): награда за него уже получена, подарков нет,
  // а прежние шаги говорили «Тебе подарили 10 круток» и заставляли крутить за свои искры (1 билет + 1 620 искр),
  // «Держи 300 искр» и «Держи 500 искр» — без выдачи. Сервер награды и так даёт один раз (tutorial/gift и done по
  // флагам gift и rewarded) — здесь только тексты и шаги без обязательных трат. Ставится в start().
  let replay = false;
  let giftNow = false; // подарок на прокачку выдаётся именно сейчас (шаг «level») — только тогда «Держи 300 искр»
  const val = (x) => (typeof x === 'function' ? x() : x);
  const fmt = ctx.fmt || String;

  // Реплики (13.11.2026, «читаемо, приятно стилистически и визуально»): одна мысль — одна строка облачка.
  //   text — строки-мысли: строка, список или функция; в списке, кроме строк, бывают столбик определений
  //          ({ defs: [...], cols: 2 }) и цепочка «кто кого бьёт» ({ chain: [...] });
  //   act  — последняя строка: что сделать сейчас (у шагов-действий); она выделена косым штрихом;
  //   <b>…</b> — слово игры, которое стоит запомнить, <em>…</em> — название кнопки, на которую нажать.
  // Шаги не удалять и не переставлять: прогресс игрока хранится номером шага.
  const beats = () => { // стили по кругу: каждая бьёт следующую (из настроек боя; имена сервер уже перевёл)
    const s = S.roster?.styles || {};
    const out = [];
    for (let k = 'elegant', i = 0; s[k] && i < 3; k = s[k].beats, i++) out.push(s[k].label);
    return out.length === 3 ? [...out, out[0]] : null;
  };
  const STEPS = [
    { id: 'intro', cp: true, mode: 'info', title: $t('Добро пожаловать в UWU!'), btn: $t('Поехали'),
      text: () => [$t('Здесь собирают <b>тянок</b> из аниме и побеждают красотой.'), $t('Покажу всё за пару минут — жми на то, что подсвечено.'),
        replay ? '' : $t('В конце ждёт подарок.')] },

    // --- крутки ---
    { id: 'gachaTab', cp: true, mode: 'action', target: '.nav [data-t="gacha"]', wait: 'tab:gacha',
      text: $t('Начнём с круток: так приходят новые тянки.'), act: $t('Открой <em>«Крутки»</em> внизу.'), skipIf: () => S.tab === 'gacha' },
    { id: 'pull', cp: true, mode: 'action', target: '[data-a="pull"][data-kind="std"][data-n="10"]', wait: 'pulled',
      enter: () => { S.gTab = 'std'; if (S.tab !== 'gacha') ctx.setTab('gacha'); },
      text: $t('Дарю <b>10 круток</b> стандартного пака.'), act: $t('Жми <em>«10 круток»</em>.'),
      // только подаренными билетами (10 стандартных при входе): на повторе или без них — за свои искры не заставляем
      skipIf: () => replay || S.me.tickets.std < 10, skipGroup: 'pull' },
    // карты теперь открываются по одной на весь экран сами, до окна итога — кнопки «Открыть все» нет и шаг пропускается
    // (шаг не удалён: прогресс обучения хранится номером шага, номера следующих шагов не должны сдвинуться)
    { id: 'flip', mode: 'action', target: '[data-a="flipAll"]', wait: 'flipped', group: 'pull', skipIf: () => !document.querySelector('[data-a="flipAll"]'),
      text: $t('Свечение рубашки выдаёт редкость: серое — Common, синее — Rare, фиолетовое — Epic, золотое — Legendary, красное — Mythic. Открой все.') },
    { id: 'pullDone', mode: 'action', target: '.sheet [data-a="closeSheet"]', wait: 'sheetClosed', group: 'pull',
      text: [$t('Карты приходят <b>осколками</b>. Собрал сколько нужно — тянка твоя.'), $t('Лишние осколки пойдут ей на звёзды.')],
      act: $t('Жми <em>«Готово»</em>.') },

    // --- коллекция и прокачка ---
    { id: 'colTab', cp: true, mode: 'action', target: '.nav [data-t="collection"]', wait: 'tab:collection',
      text: $t('Посмотрим, кто у тебя уже есть.'), act: $t('Открой <em>«Коллекцию»</em>.'),
      enter: () => { S.colTab = 'cards'; }, skipIf: () => S.tab === 'collection' && S.colTab === 'cards' },
    { id: 'card', cp: true, mode: 'action', target: firstUnlockedCard, wait: 'cardOpened',
      enter: () => { if (S.tab !== 'collection' || S.colTab !== 'cards') { S.colTab = 'cards'; ctx.setTab('collection'); } },
      text: [$t('Слева сверху — <b>Красота</b>: сила тянки.'), $t('Справа — её <b>стиль</b>, под ним <b>роль</b>. От роли зависит навык в бою.')],
      act: $t('Открой эту карту.') },
    { id: 'stats', mode: 'info', target: '.sheet .statl',
      text: [{ cols: 2, defs: [$t('<b>Шарм</b> — урон'), $t('<b>Стиль</b> — защита'), $t('<b>Харизма</b> — здоровье'), $t('<b>Грация</b> — крит и первый ход')] },
        $t('Всё это растёт вместе с Красотой.')] },
    { id: 'level', mode: 'action', target: '.sheet [data-a="lvl"][data-n="1"]', wait: 'leveled',
      text: () => (giftNow ? $t('Держи <b>300 искр</b> на старт!') : ''), act: $t('Подними уровень — Красота вырастет.'),
      enter: async () => {
        giftNow = false;
        const r = await api('tutorial/gift', {}, { silent: true }).catch(() => null);
        giftNow = !!r?.iskry;
        ctx.reopenCard();
      },
      // на повторе прокачку не навязываем: она за свои искры
      skipIf: () => replay || !$('.sheet [data-a="lvl"][data-n="1"]'),
      // проверяем уже после подарка: если и с ним не хватает искр или потолок уровня — шаг пропускаем
      skipAfter: () => { const b = $('.sheet [data-a="lvl"][data-n="1"]'); return !b || b.disabled; } },
    // уровень после подарка обычно ещё не на потолке (у Common на 1★ — «Уровень 2, макс. 10»), прежнее «дошёл до максимума» было неправдой
    { id: 'star', mode: 'info', target: '.sheet [data-a="star"]',
      text: [$t('Потолок уровня — «макс.» у полоски.'), $t('Его поднимают <b>звёзды</b>, а звёзды открываются осколками этой же тянки.'),
        $t('Так что дубликаты всегда кстати.')],
      skipIf: () => !$('.sheet [data-a="star"]') },
    { id: 'closeCard', mode: 'action', target: '.sheet .x', wait: 'sheetClosed', act: $t('Закрой карточку — идём дальше.'), skipIf: () => !$('.sheet .x') },

    // --- команда ---
    { id: 'teamTab', cp: true, mode: 'action', target: '[data-a="colTab"][data-t="team"]', wait: 'colTab:team',
      text: $t('В бой идут <b>пять тянок</b>.'), act: $t('Открой <em>«Команду»</em>.'), enter: () => { if (S.tab !== 'collection') ctx.setTab('collection'); } },
    { id: 'slots', cp: true, mode: 'info', target: '.content .grid.five', enter: toTeam,
      text: [$t('Первые три выходят на <b>подиум</b>, две ждут в <b>запасе</b>.'), $t('Уйдёт одна с подиума — выйдет запасная.'),
        $t('Сменить тянку — нажми на её слот.')] },
    { id: 'bonuses', cp: true, mode: 'info', target: '[data-tut="bonuses"]', enter: toTeam,
      text: () => { const c = beats();
        return [$t('<b>Капитан</b> с короной даёт ауру, если он Epic или выше.'), $t('Три тянки из одного аниме — <b>союз верса</b>: +8% ко всему.'),
          ...(c ? [$t('<b>Стили</b> бьют друг друга по кругу:'), { chain: c }] : [])]; } },

    // --- бой ---
    { id: 'arenaTab', cp: true, mode: 'action', target: '.nav [data-t="arena"]', wait: 'tab:arena',
      text: $t('Команда готова — пора на подиум!'), act: $t('Открой <em>«Арену»</em>.'), skipIf: () => S.tab === 'arena' },
    { id: 'fight', cp: true, mode: 'action', target: '[data-a="battleStart"], [data-a="battleResume"]', wait: 'battleOpened',
      enter: () => { if (S.tab !== 'arena') ctx.setTab('arena'); },
      // тренировочный бой с Наставницей — только самый первый (сервер: inTutorialBattle), дальше — настоящий
      text: () => (S.me?.stats?.battles ? [$t('Это уже настоящий бой.'), $t('Победа даёт трофеи и искры, поражение может отнять трофеи.')]
        : $t('Первый бой — тренировочный: против тебя <b>Наставница</b>.')),
      act: $t('Жми <em>«На сцену!»</em>.') },
    { id: 'field', mode: 'info', target: '#battle [data-tut="enemy"]',
      text: [$t('Сверху — соперницы, внизу — твои.'), $t('Полоска под картой — <b>Харизма</b>. Кончилась — тянка уходит, и выходит запасная.'),
        $t('Победит тот, кто выбьет всех пятерых.')] },
    { id: 'energy', mode: 'info', target: '#battle .energy',
      // цены навыков — из настроек боя (S.roster.skills): с 08.11.2026 Бунтарка стоит 1, и «навыки — 2–3» стало неправдой
      // сколько в первый ход — из настроек боя (S.roster.battle): с 11.11.2026 первой команде 2 (было 1)
      text: () => [$t('Это <b>Вдохновение</b> — очки на ход. Удар стоит 1, навык — {0}.', skillCosts()), $t('Каждая тянка ходит один раз за ход.'),
        $t('Остаток копится — но не больше 5.'), $t('В первый ход у тебя {0}.', S.roster.battle?.firstTurnEnergy ?? 2)] },
    { id: 'select', mode: 'action', target: '#battle [data-tut="mine"]', wait: 'unitSelected',
      act: $t('Твой ход! Выбери свою тянку внизу.') },
    { id: 'attack', mode: 'action', target: '#battle [data-tut="enemy"]', wait: 'attacked',
      text: [$t('Под соперницами, у Харизмы — твой будущий урон.'), $t('Где цифра больше, там твой стиль сильнее.')],
      act: $t('Нажми на соперницу — и ударишь.') },
    // в первый ход Вдохновения на два удара (с 11.11.2026): после первого — «ударь ещё раз», когда кончилось — ход у Наставницы.
    // Подсказка без затемнения: игрок в это время ходит сам, поэтому она короткая и стоит у верхнего края, не на картах
    { id: 'theirTurn', mode: 'float', wait: 'myTurn',
      text: () => {
        const who = S.battle?.opp?.tutorial === false ? $t('сопернице') : $t('Наставнице');
        const st = S.battle?.state;
        if (st?.status === 'active' && st.active === 'A' && st.energy?.A > 0) return [$t('Вдохновение ещё есть — ударь другой тянкой.'), $t('Потом ход сам перейдёт к {0}.', who)];
        return [$t('Вдохновение кончилось — ход перешёл к {0}.', who), $t('Смотри, как она ответит.')];
      } },
    { id: 'skills', mode: 'info', target: '#battle .b-bottom',
      // с ячейками способностей навык роли — первая ячейка верхнего ряда (без них — средняя из трёх кнопок действий);
      // Вдохновения — сколько есть на самом деле: кончил первый ход раньше — остаток пришёл сверху (было «3» всегда; 14.12.2026)
      text: () => [((n) => $t('У тебя {0} {1}: ходи всеми тремя.', n, pl(n, 'Вдохновение', 'Вдохновения', 'Вдохновений')))(S.battle?.state?.energy?.A ?? 3),
        S.roster?.abilities && Array.isArray(S.battle?.state?.sides?.A?.units?.[0]?.ab)
          ? $t('Слева в верхнем ряду — <b>навык</b> тянки: нажми — увидишь, что он делает.') : $t('Средняя кнопка тянки — её <b>навык</b>.'),
        { defs: [$t('<b>Звезда</b> бьёт в {0} раза сильнее', starPower()), $t('<b>Икона</b> закрывает подруг'), $t('<b>Муза</b> лечит'), $t('<b>Бунтарка</b> сбивает ход соперницы')] }] },
    { id: 'free', mode: 'info', target: '#battle [data-a="battleAuto"]', btn: $t('Понятно'),
      text: () => (S.me?.autoBattle
        ? [$t('Дальше — сам. Или включи <em>«Автобой»</em>: команда будет ходить сама, пока не остановишь.'), $t('Время хода уходит из кнопки <em>«Завершить ход»</em>.')]
        : [$t('Дальше — сам. Или жми <em>«Автоход»</em>: один ход за тебя, без навыков.'), $t('Автобой на весь бой — в стартовом наборе в магазине.'),
          $t('Время хода уходит из кнопки <em>«Завершить ход»</em>.')]) },
    { id: 'play', mode: 'ghost', wait: 'result' },
    { id: 'result', mode: 'info', target: '.sheet .result',
      // сколько побед с наградой и через сколько сундук — из профиля (me.daily): с «Блеском» побед больше (14.12.2026)
      text: () => [$t('За победу дают <b>трофеи</b> и <b>искры</b>.'),
        $t('Наградных побед — {0} в день. За каждые {1} — сундук с осколками.', S.me?.daily?.winsPerDay || 15, S.me?.daily?.chestEvery || 5)] },
    { id: 'back', mode: 'action', target: '.sheet [data-a="battleClose"]', wait: 'resultClosed', act: $t('Вернись на арену.'),
      skipIf: () => !$('.sheet [data-a="battleClose"]') },

    // --- что дальше ---
    { id: 'island', cp: true, mode: 'info', target: '.content .island', enter: () => { if (S.tab !== 'arena') ctx.setTab('arena'); },
      // сколько островов — из ростера (14.12.2026, хозяин игры: «на последнем шаге пишет про 8 островов а их 13 уже»)
      text: () => [$t('Трофеи ведут по <b>{0} островам</b>.', S.roster?.islands?.length || 13),
        $t('Чем выше остров, тем больше искр за победу — и тем сильнее соперницы.')] },
    { id: 'tasks', cp: true, mode: 'info', target: '[data-tut="tasks"]', enter: toArena,
      text: [$t('<b>Задания дня</b> и подарки за вход — награды каждый день.'), $t('Заглядывай каждый день!')] },
    { id: 'friends', cp: true, mode: 'info', target: '.nav [data-t="profile"]', enter: toArena,
      text: [$t('В профиле — твой ник, витрина лучших тянок и ссылка для друзей.'), $t('За каждого друга — <b>1 000 искр</b> и осколок Epic. А ему — 10 круток.')] },
    { id: 'done', cp: true, mode: 'info', title: $t('Обучение пройдено!'), btn: () => (replay ? $t('Готово') : $t('Забрать награду')), final: true,
      text: () => [replay ? $t('Награду за обучение дают один раз — она уже у тебя.') : $t('Держи <b>500 искр</b> и <b>5 круток</b> баннера!'),
        $t('Дальше подскажу по ходу игры. Удачи на подиуме!')] },
  ];
  const TOTAL = STEPS.length;
  // Главы: в облачке вместо «3 / 30» — глава и шаг в ней, полоска из пяти отрезков-глав.
  // Номера шагов не трогаем (прогресс хранится номером); в главах только шаги, которые показываются
  // (flip теперь всегда пропускается, play — без подсказки).
  const CHAPTERS = [
    [$t('Крутки'), ['gachaTab', 'pull', 'pullDone']],
    [$t('Коллекция'), ['colTab', 'card', 'stats', 'level', 'star', 'closeCard']],
    [$t('Команда'), ['teamTab', 'slots', 'bonuses']],
    [$t('Бой'), ['arenaTab', 'fight', 'field', 'energy', 'select', 'attack', 'theirTurn', 'skills', 'free', 'result', 'back']],
    [$t('Что дальше'), ['island', 'tasks', 'friends']],
  ];
  const chapterOf = (id) => {
    for (let i = 0; i < CHAPTERS.length; i++) { const k = CHAPTERS[i][1].indexOf(id); if (k >= 0) return { i, name: CHAPTERS[i][0], k: k + 1, n: CHAPTERS[i][1].length }; }
    return null;
  };

  // ---------------------------------------------------------------- обучение гильдий
  // 16.11.2026, хозяин игры: «в один момент нужный, когда гильдии открываются у игроков, чтобы началось обучение
  // гильдий… Обучение в плане, что где находится». Два коротких обхода на том же движке шагов (LIST — список, по
  // которому сейчас идём: STEPS или шаги обхода; tour — сам обход или null):
  //   guildIntro — гильдии стали доступны игроку (обучение пройдено, уровень вступления набран, гильдии нет): вкладка
  //                в меню, что есть в гильдии, где создать свою, куда вступить;
  //   guildTour  — игрок первый раз на странице своей гильдии: её разделы по одному. Шаг сам открывает раздел
  //                (ctx.guildTab) и подсвечивает сразу два места — вкладку раздела (also) и главное на ней (target).
  // Каждый обход — один раз: пройденные хранит сервер (tutorial.tours, запрос tutorial/tour), копия — в телефоне;
  // переключатель подсказок их не сбрасывает. «Пропустить» есть на каждом шаге, пройти заново — кнопка «?» («Как устроена
  // гильдия») в шапке экрана без гильдии и в шапке «Состава» (guild.js → ctx.guildTour → tourGo). Начинается обход сам, когда
  // экран спокоен (нет боя, окна, сцены), — проверка там же, где у подсказок (hintCheck → tourDue).
  // label — подпись шага в шапке облачка: название раздела, о котором речь. Третий обход — abyssTour (лист Бездны, ниже).
  // seen — id подсказки по ходу игры о том же (шаг показан — подсказка не нужна); both — второе окно (also) вплотную
  // к главному: облачко обходит оба.
  const gcfg = () => S.roster?.guild || {};
  const gHas = (t) => !!ctx.guildHas?.(t);
  // раздел открывается с самого верха: прокрутка страницы у разделов общая, и после высокой панели прошлого шага
  // вкладки нового раздела оставались бы за краем
  const gTab = (t) => () => { ctx.guildTab?.(t); const c = $('#content'); if (c) c.scrollTop = 0; };
  const gTabBtn = (t) => `#content [data-a="gdTab"][data-t="${t}"]`;
  // Бездна: верхнее окно — её лист (не заставка новой недели и не окно «?»: у них нет класса ab-sh или есть ab-wk), выбранный
  // на листе этаж (S.abCur ставит abyss.js renderSheet); реплики, общие у обхода и подсказок по ходу игры
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const abList = () => !S.battle && !!S.abV?.open && !!$('#overlay .sheet')?.matches('.ab-sh:not(.ab-wk)');
  const abFloor = () => S.abV?.floors?.[S.abCur?.f ?? 0];
  const AB_CB = [$t('У соперниц этого этажа — <b>приёмы главаря</b>.'), $t('Нажми на приём — узнаешь, что он делает и когда.'),
    $t('В бою они — значками вверху: нажми на значок, чтобы вспомнить.')];
  const AB_HALVES = [$t('У зала IV этажа <b>две половины</b>, у каждой — свой забег.'), $t('Тянка бьётся только в одной из них. Звезда зала — та, что взята в обеих.')];
  const AB_RUN = $t('Идёт <b>забег</b>: под портретами — Харизма после прошлых боёв.');
  const TOURS = {
    guildIntro: [
      { id: 'gNav', label: $t('Гильдии'), mode: 'action', target: '.nav [data-t="guild"]', wait: 'tab:guild', skipIf: () => S.tab === 'guild',
        text: () => [$t('Тебе открылись <b>гильдии</b>!'), $t('Гильдия — команда до {0} игроков: свой чат, битвы и награды.', gcfg().max || 12)],
        act: $t('Открой <em>«Гильдию»</em> внизу.') },
      { id: 'gWhat', label: $t('Гильдии'), mode: 'info', target: '.ux-g-hero',
        text: () => [$t('Вот что даёт гильдия:'), { defs: [
          gHas('chat') && (gHas('duel') ? $t('<b>Чат</b> — переписка и дружеские бои') : $t('<b>Чат</b> — переписка своей гильдии')),
          gHas('war') && $t('<b>Битвы</b> — гильдия на гильдию, дважды в неделю'),
          gHas('war') && $t('<b>Магазин</b> — вещи для тянок за жетоны'),
          gHas('board') && $t('<b>Обмен</b> — осколки 1 к 1 со своими'),
        ].filter(Boolean) }] },
      // с 19.11.2026 шаги идут по порядку экрана: список «Куда вступить» выше, «Своя гильдия» — в самом низу (разбор экрана:
      // главное для игрока без гильдии — вступить)
      { id: 'gJoin', label: $t('Вступить'), mode: 'info', target: '[data-tut="g-join"]',
        text: [$t('А здесь — гильдии, куда можно вступить.'), $t('<b>Открытая</b> берёт сразу, <b>по заявке</b> — решает глава.')] },
      { id: 'gOwn', label: $t('Своя гильдия'), mode: 'info', target: '[data-tut="g-own"]', btn: $t('Понятно'), final: true,
        text: () => [$t('Свою гильдию создают здесь: с {0}-го уровня, за {1} искр.', gcfg().createLevel, fmt(gcfg().createCost)),
          $t('Вступишь или создашь — покажу, что где внутри.')] },
    ],
    guildTour: [
      { id: 'gHome', label: $t('Гильдия'), mode: 'info', target: () => document.querySelector(gTabBtn('members'))?.parentElement,
        text: [$t('Это страница твоей гильдии.'), $t('Сверху — её разделы. Покажу, что в каждом.')] },
      { id: 'gChat', label: $t('Чат'), mode: 'info', enter: gTab('chat'), target: '#content > .ux-g-say', also: gTabBtn('chat'), skipIf: () => !gHas('chat'),
        text: () => [gcfg().chat?.stickers ? $t('<b>Чат</b> гильдии. Справа в поле — стикеры.') : $t('<b>Чат</b> гильдии: здесь переписываются свои.'),
          gHas('duel') ? $t('<em>«+»</em> — позвать на дружеский бой: все карты на максимальном уровне.') : ''] },
      { id: 'gWar', label: $t('Битва'), mode: 'info', enter: gTab('war'), target: '#content > .ux-w-board, #content > .ux-w-wait', also: gTabBtn('war'), skipIf: () => !gHas('war'),
        text: () => { const n = gcfg().war?.attacks || 2;
          return [$t('<b>Битва</b> гильдий — по вторникам и пятницам, два дня.'),
            $t('У каждого {0} {1}. Награда — всем, кто атаковал.', n, pl(n, 'атака', 'атаки', 'атак'))]; } },
      { id: 'gShop', label: $t('Магазин'), mode: 'info', enter: gTab('shop'), target: '#content > .ux-w-chest', also: gTabBtn('shop'), skipIf: () => !gHas('war'),
        text: () => [$t('<b>Магазин</b>: сундук недели и вещи для тянок за жетоны.'),
          S.me?.abyss?.on ? $t('Сундук наполняет вся гильдия — победами на арене, в Бездне и в битвах.')
            : $t('Сундук наполняет вся гильдия — победами на арене, в Испытаниях и в битвах.')] },
      { id: 'gBoard', label: $t('Обмен'), mode: 'info', enter: gTab('board'), target: '#content > .ux-tr', also: gTabBtn('board'), skipIf: () => !gHas('board'),
        text: () => [$t('<b>Обмен</b> — доска объявлений: отдаю осколок — хочу осколок.'),
          $t('Меняются те, кто в гильдии от {0} дн.', gcfg().trade?.days || 3)] },
      // раздел зовётся «Состав» только в ряду из пяти вкладок и только по-русски (guild.js, tabsHtml)
      { id: 'gMembers', label: () => (gHas('war') && lang() !== 'en' ? $t('Состав') : $t('Участники')), mode: 'info', enter: gTab('members'),
        target: '#content > .ux-gm-head', also: gTabBtn('members'),
        text: () => [$t('Здесь уровень гильдии, участники и журнал.'),
          S.me?.abyss?.on ? $t('Гильдия растёт от побед каждого — на арене, в Бездне и битвах.') : $t('Гильдия растёт от побед каждого — на арене, в Испытаниях и битвах.')] },
      { id: 'gEnd', label: $t('Гильдия'), mode: 'info', target: '#content > .ux-gm-head [data-a="gHow"]', btn: $t('Понятно'), final: true,
        text: [$t('Вот и вся гильдия.'), $t('Забудешь — эта кнопка покажет всё заново.')] },
    ],
    // Бездна (06.12.2026, хозяин игры: «давай оформим красиво и сделаем логичные подсказки для бездны»): обход листа сверху вниз,
    // в порядке экрана — что это и когда обновляется, этажи с печатью и сундуком, залы, половины IV этажа, звёзды, приёмы главаря,
    // Дар, забег, «В бой». Шага о том, чего на листе нет (приёмов на I–II, половин, дара), нет и в счёте «2 из 7». Начинается сам,
    // когда лист открыт впервые (tourFor: не заставка недели и не окно «?»), пройти заново — «Показать, что где» в окне «?»
    // (abyss.js → tut.tour('abyssTour')). Только что делает механика: «что брать» в режимах выбора не подсказываем (правило
    // хозяина игры). Числа — из листа (S.abV). seen — подсказка по ходу игры о том же (HINTS ниже): шаг показан — она не нужна.
    // Облачко и подсветка — в цветах Бездны (TOUR_SKIN, блок ABYSSTIP06 в конце skin.css)
    abyssTour: [
      { id: 'abHero', label: $t('Бездна'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-hcap',
        text: () => { const m = S.abV?.moon;
          return [$t('Это <b>Бездна</b> — испытание на неделю.'), $t('В пятницу она обновляется: новые соперницы, звёзды — заново.'),
            m ? $t('<b>Луна недели</b> — «{0}»: тянки этого верса бьют на +{1}%.', esc(m.name), Math.round(m.bonus * 100)) : '']; } },
      { id: 'abFloors', label: $t('Этажи'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-fl-i', also: '#overlay .sheet.ab-sh .ab-floors', both: true,
        text: () => [$t('<b>Этажи</b> идут вглубь: ниже — сильнее соперницы и больше награда за звезду.'), $t('У этажа своя <b>печать</b> — правило боя.'),
          $t('Все {0} звёзд этажа — <b>сундук</b>.', abFloor()?.chest?.need || 9)] },
      { id: 'abRooms', label: $t('Залы'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-rooms',
        text: [$t('Три <b>зала</b> этажа, в третьем — злодей.'), $t('Звезда в зале открывает следующий, в третьем — новый этаж.'), $t('Нажми на зал — ниже будут его соперницы.')] },
      { id: 'abHalves', label: $t('Половины'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-halves', seen: 'abyssHalves', skipIf: () => !$('#overlay .sheet.ab-sh .ab-halves'),
        text: AB_HALVES },
      { id: 'abGoals', label: $t('Звёзды'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-goals',
        text: [$t('Звёзды можно брать по одной: взятая остаётся до конца недели.'), $t('За каждую новую — эссенция и искры.')] },
      { id: 'abCb', label: $t('Приёмы'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-cbs:not(.none)', seen: 'abyssCb', skipIf: () => !$('#overlay .sheet.ab-sh .ab-cbs:not(.none)'),
        text: AB_CB },
      { id: 'abGift', label: $t('Дар'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-gc', seen: 'abyssGift', skipIf: () => !$('#overlay .sheet.ab-sh .ab-gc'),
        text: [$t('<b>Дар Бездны</b> помогает до конца забега этажа.'), $t('Один на выбор — перед первым залом и после каждой победы, кроме последнего зала.')] },
      // идёт забег — о нём (Харизма уже не полная) и подсказка «забег» по ходу игры не нужна; нет — что первый бой закрепит команду
      { id: 'abTeam', label: $t('Забег'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-team', seen: () => ($('#overlay .sheet.ab-sh .ab-run') ? 'abyssRun' : ''),
        text: () => ($('#overlay .sheet.ab-sh .ab-run') ? [AB_RUN, $t('<em>«Начать этаж заново»</em> — забег с первого зала, звёзды останутся.')]
          : [$t('Первый бой этажа <b>закрепляет команду</b>: она пройдёт все три зала подряд.'), $t('<b>Харизма</b> и павшие переходят из зала в зал.')]) },
      { id: 'abGo', label: $t('В бой'), mode: 'info', target: '#overlay .sheet.ab-sh .ab-dock', btn: $t('Понятно'), final: true,
        text: [$t('<em>«В бой»</em> — в выбранный зал. Нельзя — здесь будет написано почему.'), $t('Все правила — под <em>«?»</em> у заголовка.')] },
    ],
  };
  // облачко и подсветка обхода — в цветах его экрана (класс на облачке и рамках; стили — skin.css)
  const TOUR_SKIN = { abyssTour: 'ux-co-ab' };
  let LIST = STEPS; // шаги, по которым сейчас идём
  let tour = null; // идёт обход: { id, order } — order: шаги, которые покажутся (для «2 из 6»)
  let tourFrom = 'members'; // раздел гильдии, с которого начался обход, — к нему же вернёмся
  let toursDone = new Set();

  let idx = -1;
  let active = false;
  let tries = 0;
  let shownStep = -1, shownAt = 0;
  let typedStep = -1; // подсказка печатается по словам только при первом показе шага, не при каждой перерисовке
  let nudgedStep = -1; // шаг, под который страницу уже подвигали (низкий экран, show)
  let skipAsk = false;
  let timer = null;
  const root = document.createElement('div');
  root.id = 'coach';
  document.body.append(root);
  // Под сценами и пока в итоге крутки есть закрытые карты облачко скрыто — и обучение, и подсказки (класс coach-off
  // на <html>, правило в visuals.css). Раньше это было правило body:has(…, #overlay .pull-res .flip:not(.open)):
  // браузер перепроверял его на каждую вставку элемента в любом месте страницы и пересчитывал стили всего документа —
  // в бою на каждый спрайт эффекта. Здесь следим только за прямыми детьми body и за #overlay.
  const coachOff = () => {
    const on = [...document.body.children].some((el) => el.matches(SCENES)) || !!document.querySelector('#overlay .pull-res .flip:not(.open)');
    const was = document.documentElement.classList.contains('coach-off');
    document.documentElement.classList.toggle('coach-off', on);
    // Сцена ушла — облачко снова видно. Пока оно было скрыто, у него не было размера, и место считалось от нуля:
    // первый шаг в бою (под заставкой «vs») вставал левым краем на середину экрана и уезжал за правый край.
    if (was && !on) later();
  };
  const coachMo = new MutationObserver(coachOff);
  coachMo.observe(document.body, { childList: true });
  const overlayEl = document.getElementById('overlay');
  if (overlayEl) coachMo.observe(overlayEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  coachOff();

  function start(from = 0) {
    // Продолжаем с ближайшей контрольной точки — с середины шага (например, посреди боя) не начнёшь.
    let k = Math.max(0, Math.min(from, TOTAL - 1));
    while (k > 0 && !STEPS[k].cp) k--;
    replay = !!S.me?.tutorial?.rewarded; // награду за обучение уже получил — это повтор
    LIST = STEPS; tour = null;
    active = true;
    shownStep = -1; typedStep = -1; nudgedStep = -1;
    idx = k - 1;
    advance();
  }

  function saveLocal(v) { try { localStorage.setItem('uwuTut:' + S.me?.id, JSON.stringify(v)); } catch {} }

  function stop() {
    const quiet = tour ? 6000 : 20000; // после обхода гильдии подсказки вернутся быстрее, чем после всего обучения
    if (!tour) saveLocal({ active: false });
    active = false;
    idx = -1;
    LIST = STEPS; tour = null;
    root.innerHTML = '';
    clearTimeout(timer);
    // после обучения подсказки не сыплются сразу: сначала дать спокойно поиграть
    quietUntil = Date.now() + quiet;
    hintSoon(quiet + 100);
  }

  async function advance() {
    skipAsk = false;
    while (true) {
      idx++;
      if (idx >= LIST.length) return tour ? tourEnd('done') : stop();
      const st = LIST[idx];
      if (st.group && LIST.find((x) => x.skipGroup === st.group)?._skipped) continue;
      st._skipped = false;
      if (st.skipIf && st.skipIf()) { st._skipped = true; continue; }
      if (st.cp) { api('tutorial/step', { step: idx }, { silent: true }).catch(() => {}); saveLocal({ active: true, step: idx }); }
      if (st.enter) { try { await st.enter(); } catch {} ctx.render(); }
      if (st.skipAfter && st.skipAfter()) { st._skipped = true; continue; }
      break;
    }
    tries = 0;
    show();
  }

  // Верх липкой полосы внизу окна (.ux-dock: «В бой» Бездны и Испытаний, прокачка в карточке тянки): что под ней — не видно.
  // Цель в самой полосе видна; у страниц полосы нет — Infinity (06.12.2026: третий зал Бездны уходил под «В бой»)
  const dockTop = (el, box) => {
    const d = box?.matches('.sheet') && !el.closest('.ux-dock') ? box.querySelector('.ux-dock') : null;
    return d ? d.getBoundingClientRect().top : Infinity;
  };

  // Соседние вкладки, собранные заранее для листания (app.js pvMake, [data-pv]), лежат в документе спрятанными: подсвечивать
  // можно только то, что на экране
  const onScreen = (sel) => { for (const el of document.querySelectorAll(sel)) if (!el.closest('[data-pv]')) return el; return null; };
  function resolve(target) {
    if (!target) return null;
    const el = typeof target === 'function' ? target() : onScreen(target);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width || r.height ? el : null;
  }

  function show() {
    clearTimeout(timer);
    if (!active) return;
    const st = LIST[idx];
    if (!st) return;
    if (st.mode === 'ghost') { root.innerHTML = ''; return; }
    const el = resolve(st.target);
    if (st.target && !el) {
      // элемент ещё не отрисован (открывается вкладка или окно) — ждём немного
      if (tries++ < 30) { timer = setTimeout(show, 120); return; }
    }
    // Цель — на экран: при показе шага и ещё раз в первые полторы секунды, если её сдвинуло. Разделы коллекции за экраном
    // браузер рисует, только когда они рядом (.cv-sec, content-visibility в theme.css): после прокрутки раздел выше
    // дорисовывался другой высоты, карта шага «Открой эту карту» уходила под нижнее меню, а палец ложился на «Крутки» —
    // нажатие по нему уводило с коллекции (14.12.2026, проход обучения новым игроком в WebKit)
    if (el && (shownStep !== idx || performance.now() - shownAt < 1500)) {
      // проверяем видимость внутри прокручиваемой области (страница, окно, бой), а не всего экрана:
      // кнопка под нижним меню формально «на экране», но её не видно
      if (shownStep !== idx) { shownStep = idx; shownAt = performance.now(); setTimeout(later, 300); setTimeout(later, 900); }
      const box = el.closest('.content, .sheet, .battle');
      const cr = box ? box.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const vb = Math.min(cr.bottom, dockTop(el, box)); // низ видимой части: над липкой полосой окна
      const r0 = el.getBoundingClientRect();
      // высокая цель (сцена команды, бонусы, итог боя) встаёт к верхнему краю: облачко ляжет под ней и закроет меньше
      if (box && r0.height > (vb - cr.top) * 0.45) {
        if (Math.abs(r0.top - cr.top - 12) > 6) { el.scrollIntoView({ block: 'start' }); box.scrollBy(0, -12); }
      } else if (r0.top < cr.top + 4 || r0.bottom > vb - 4) el.scrollIntoView({ block: 'center' });
    }
    const r = el ? inflate(el.getBoundingClientRect(), 6) : null;
    // второе окно в затемнении — вкладка раздела, о котором шаг (обход гильдии); только пока она на виду
    const el2 = r && st.also ? resolve(st.also) : null;
    const r2 = el2 && inView(el2) ? inflate(el2.getBoundingClientRect(), 3) : null;
    // both — окна стоят вплотную (этажи Бездны: ряд этажей и этаж под ним): облачко обходит оба, а не только главное, —
    // иначе ложится на второе. У обхода гильдии второе окно — вкладка далеко над разделом: там облачко обходит главное
    const rp = r && r2 && st.both ? (({ left, top, right, bottom }) => ({ left, top, right, bottom, width: right - left, height: bottom - top }))({
      left: Math.min(r.left, r2.left), top: Math.min(r.top, r2.top), right: Math.max(r.right, r2.right), bottom: Math.max(r.bottom, r2.bottom) }) : r;
    const fresh0 = typedStep !== idx;
    const skin = (tour && TOUR_SKIN[tour.id]) || '';
    const vw = innerWidth, vh = innerHeight;
    let html = '';
    if (st.mode !== 'float') {
      if (r) {
        // затемняет мягкий прожектор (тень вокруг рамки); блоки только не дают нажать мимо
        html += blk(0, 0, vw, r.top, true) + blk(0, r.bottom, vw, vh - r.bottom, true) + blk(0, r.top, r.left, r.height, true) + blk(r.right, r.top, vw - r.right, r.height, true);
        if (st.mode === 'info') html += blk(r.left, r.top, r.width, r.height, true);
        // тень вокруг рамки умеет одно окно — два окна вырезаны в одном слое
        if (r2) html += dimHtml(vw, vh, [r, r2]);
      } else {
        html += blk(0, 0, vw, vh);
      }
    }
    const ringAt = (q, cls) => `<div class="ring ${cls} ${fresh0 ? 'fresh' : ''}" style="left:${q.left}px;top:${q.top}px;width:${q.width}px;height:${q.height}px"></div>`;
    if (r) html += ringAt(r, `${st.mode === 'action' ? 'act' : ''} ${st.mode === 'float' ? '' : r2 ? 'ux-co-two' : 'spot'} ${skin}`);
    if (r2) html += ringAt(r2, `ux-co-two ux-co-mark ${skin}`);
    // палец показывает, куда нажать; у нижнего края экрана — сверху
    if (r && st.mode === 'action') {
      // у нижнего края экрана (меню) палец ложится прямо на кнопку, иначе — под ней
      const low = r.bottom + 48 > vh;
      html += `<i class="coach-hand" aria-hidden="true" style="left:${Math.round(r.left + r.width / 2)}px;top:${Math.round(low ? r.top + r.height * 0.42 : r.bottom - 8)}px">${HAND}</i>`;
    }
    // под сценой облачко скрыто (coach-off): шаг ещё не показан — появление и речь сыграют, когда сцена уйдёт
    const hidden = document.documentElement.classList.contains('coach-off');
    const fresh = typedStep !== idx;
    if (!hidden) typedStep = idx;
    // шаг обхода о том же, что подсказка по ходу игры, показан — подсказка уже ни к чему
    if (!hidden && fresh && st.seen) { const id = val(st.seen); if (id) markSeen(id); }
    const pose = !tour && idx === 0 ? 'welcome' : st.mode === 'action' ? 'thinking' : 'happy';
    // подсказка без затемнения (игрок в это время ходит сам) — узкая полоса у верхнего края: карты под ней не прячутся
    const mini = st.mode === 'float' && !skipAsk;
    const ch = chapterOf(st.id);
    let meta, say, foot;
    if (skipAsk) {
      // окно «пропустить обучение»: вопрос, что теряешь, и две кнопки — главная оставляет в обучении
      meta = `<h4>${$t('Пропустить обучение?')}</h4>`;
      say = sayHtml(replay ? [$t('Повтор закончится.'), $t('Запустить его снова можно в профиле.')]
        : [$t('Тогда подарок за обучение не достанется: его дают в конце.'), $t('Передумаешь — «Обучение заново» есть в профиле.')]);
      foot = `<div class="ux-co-foot ask"><button class="btn ux-co-quit" data-coach="skipYes">${$t('Пропустить')}</button><button class="btn primary coach-next" data-coach="skipNo">${$t('Остаться')}</button></div>`;
    } else {
      meta = tour ? tourHtml(st, fresh) : st.title ? `<h4>${val(st.title)}</h4>` : ch ? chapterHtml(ch, fresh) : '';
      say = sayHtml(st.text, st.act, mini);
      const nextBtn = st.mode === 'info' ? `<button class="btn ${st.final && !replay && !tour ? 'gold' : 'primary'} coach-next" data-coach="next">${val(st.btn) || $t('Дальше')}<span aria-hidden="true">→</span></button>` : '';
      // обход гильдии пропускается сразу, без вопроса: награды за него нет, а пройти заново можно кнопкой
      const skipBtn = tour ? `<button class="skip" data-coach="tourSkip">${$t('Пропустить')}</button>` : `<button class="skip" data-coach="skip">${$t('Пропустить обучение')}</button>`;
      foot = `<div class="ux-co-foot${st.final ? ' last' : ''}">${st.final ? '' : skipBtn}${nextBtn}</div>`;
    }
    // класс не «float»: так в бою называются всплывающие числа урона (.float сдвигает элемент на −50%)
    html += bubbleHtml({ cls: `${st.mode === 'float' ? 'coach-free' : ''} ${mini ? 'ux-co-mini' : ''} ${skipAsk ? 'ux-co-ask' : ''} ${fresh ? 'fresh' : ''} ${skin}`, attr: `data-step="${st.id}"`, pose, meta, say, foot, mini });
    root.innerHTML = html;
    if (fresh) split(root.querySelector('#coachBubble p'));
    if (!talkOff()) { talkLoad('thinking'); talkLoad('happy'); } // проводница говорит со второго шага — файлы заранее
    if (!hidden) talkTo(root.querySelector('.coach-mascot'), pose, fresh);
    placeBubble(rp, st.mode === 'float' ? 'top' : '');
    // Низкий экран (20.11.2026, проверка на 375×560): облачку не хватило места ни под невысокой целью, ни над ней, и оно
    // легло прямо на неё (шаг «бонусы» команды: фишки ауры и союза наполовину закрыты). Страница подвигается так, чтобы
    // цель встала к верхнему краю — под ней места больше всего. Один раз на шаг; высокие цели (сцена команды, итог боя),
    // которые с облачком на экран не помещаются вовсе, не трогаем — у них облачко лежит на нижней части, как и было.
    if (el && rp && !hidden && st.mode !== 'float' && nudgedStep !== idx) {
      const box = el.closest('.content, .sheet, .battle');
      const bb = $('#coachBubble')?.getBoundingClientRect();
      const bt = box ? box.getBoundingClientRect().top : 0;
      if (box && bb?.height && bb.top < rp.bottom - 1 && bb.bottom > rp.top + 1 && rp.height + bb.height + 26 <= innerHeight - bt) {
        nudgedStep = idx;
        const y0 = box.scrollTop;
        box.scrollBy(0, Math.round(rp.top + 6 - bt - 12));
        if (Math.abs(box.scrollTop - y0) > 1) { if (fresh) typedStep = -1; show(); }
      }
    }
  }

  // ---------------------------------------------------------------- разметка облачка (общая у обучения и подсказок)
  // Облачко — кадр манги: сверху полоса со скринтоном, в ней проводница (стоит на линии кадра, голова выступает над
  // краем), глава с шагом и дорожка глав; ниже — реплика во всю ширину и кнопки. Оформление — skin.css, «обучение».
  const GIFT = '<img class="ux-co-gift" src="/visuals/rewards/chest-1.webp" alt="" width="22" height="22" decoding="async">';
  const mascotHtml = (pose) => `<i class="coach-mascot"><img src="/visuals/mascot-${pose}.webp?v=2" alt="" width="88" height="80">${talkHtml(pose)}</i>`;
  // реплика: строки-мысли, столбик определений, цепочка, последней — что сделать.
  // flow — узкая полоса (шаг без затемнения): мысли идут одним абзацем, иначе каждая переносится сама и полоса вдвое выше
  function sayHtml(text, act, flow) {
    const list = [].concat(val(text) ?? []).filter(Boolean);
    if (flow && list.every((x) => typeof x === 'string')) return `<span class="ux-co-l">${[...list, val(act)].filter(Boolean).join(' ')}</span>`;
    const out = list.map((x) => {
      if (typeof x === 'string') return `<span class="ux-co-l">${x}</span>`;
      if (x.defs) return `<span class="ux-co-defs${x.cols === 2 ? ' two' : ''}">${x.defs.map((d) => `<span class="ux-co-def">${d}</span>`).join('')}</span>`;
      if (x.chain) return `<span class="ux-co-chain">${x.chain.map((c) => `<i>${c}</i>`).join('')}</span>`;
      return '';
    });
    const a = val(act);
    if (a) out.push(`<span class="ux-co-l ux-co-do">${a}</span>`);
    return out.join('');
  }
  // глава и шаг в ней, дорожка из пяти отрезков-глав; в конце дорожки — сундучок: за обучение ждёт награда
  function chapterHtml(ch, fresh) {
    const segs = CHAPTERS.map((_, i) => {
      if (i !== ch.i) return `<b class="${i < ch.i ? 'done' : ''}"></b>`;
      // отрезок своей главы дорастает от прошлого шага до этого (только при первом показе шага)
      return `<b class="cur"><i style="--p:${(ch.k / ch.n).toFixed(3)};--p0:${(fresh ? (ch.k - 1) / ch.n : ch.k / ch.n).toFixed(3)}"></i></b>`;
    }).join('');
    return `<div class="step"><span class="ux-co-ch"><b>${ch.name}</b></span><em>${$t('{0} из {1}', ch.k, ch.n)}</em></div>
      <i class="coach-prog seg">${segs}${replay ? '' : GIFT}</i>`;
  }
  // шапка шага обхода (обучение гильдий): раздел, о котором шаг, «2 из 6» и дорожка — по отрезку на шаг
  function tourHtml(st, fresh) {
    const k = Math.max(0, tour.order.indexOf(st)), n = tour.order.length;
    const segs = tour.order.map((_, i) => (i < k ? '<b class="done"></b>' : i === k ? `<b class="cur"><i style="--p:1;--p0:${fresh ? 0 : 1}"></i></b>` : '<b></b>')).join('');
    return `<div class="step"><span class="ux-co-ch"><b>${val(st.label)}</b></span><em>${$t('{0} из {1}', k + 1, n)}</em></div>
      <i class="coach-prog seg">${segs}</i>`;
  }
  // затемнение одним слоем с окнами под каждую рамку (скруглённые, как сами рамки)
  function dimHtml(vw, vh, list) {
    const hole = (q) => {
      const k = Math.min(14, q.width / 2, q.height / 2), w = q.width - 2 * k, h = q.height - 2 * k;
      return `M${q.left + k} ${q.top}h${w}a${k} ${k} 0 0 1 ${k} ${k}v${h}a${k} ${k} 0 0 1 ${-k} ${k}h${-w}a${k} ${k} 0 0 1 ${-k} ${-k}v${-h}a${k} ${k} 0 0 1 ${k} ${-k}z`;
    };
    return `<svg class="ux-co-dim" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}" aria-hidden="true"><path fill-rule="evenodd" d="M0 0h${vw}v${vh}h${-vw}z${list.map(hole).join('')}"/></svg>`;
  }
  function bubbleHtml({ cls = '', attr = '', pose, meta = '', say = '', foot = '', mini = false }) {
    const body = `<p class="ux-co-say">${say}</p>${foot}`;
    return `<div class="bubble ux-co ${cls}" id="coachBubble" ${attr}>${mini ? `${mascotHtml(pose)}<div class="ux-co-body">${body}</div>`
      : `<div class="ux-co-head">${mascotHtml(pose)}<div class="ux-co-meta">${meta}</div></div><div class="ux-co-body">${body}</div>`}</div>`;
  }

  function placeBubble(r, pin) {
    const b = $('#coachBubble');
    if (!b) return;
    const vw = innerWidth, vh = innerHeight;
    const w = b.offsetWidth, h = b.offsetHeight;
    if (!w) return; // облачко скрыто под сценой — расставим, когда покажется (coachOff)
    // голова проводницы выступает над верхним краем облачка (--ux-co-over в skin.css): место под неё — сверху экрана
    const over = b.classList.contains('ux-co-mini') ? 0 : parseFloat(getComputedStyle(b).getPropertyValue('--ux-co-over')) || 0;
    const minTop = 10 + over;
    let top, left;
    if (pin === 'top') { top = 8 + over; left = (vw - w) / 2; r = null; }
    else if (!r) { top = Math.max(minTop, (vh - h + over) / 2); left = (vw - w) / 2; }
    else {
      const below = vh - r.bottom, above = r.top;
      // палец под подсвеченной кнопкой: облачко встаёт ниже пальца, а не под него (он ложился на название главы)
      const hand = root.querySelector('.coach-hand');
      const gap = hand && parseFloat(hand.style.top) > r.bottom - 12 && below >= h + 46 ? 36 : 12;
      top = below >= h + 14 || below > above ? r.bottom + gap : r.top - h - 12;
      top = Math.max(minTop, Math.min(vh - h - 10, top));
      left = Math.max(10, Math.min(vw - w - 10, r.left + r.width / 2 - w / 2));
      // подсказка не должна закрывать сам подсвеченный элемент
      if (top < r.bottom && top + h > r.top) top = r.top > vh / 2 ? Math.max(minTop, r.top - h - 12) : Math.min(vh - h - 10, r.bottom + 12);
      // места под палец не нашлось (облачко вплотную под кнопкой) — палец ложится на саму кнопку, как у нижнего меню
      if (hand && parseFloat(hand.style.top) > r.bottom - 12 && top > r.top && top < r.bottom + 34) hand.style.top = `${Math.round(r.top + r.height * 0.42)}px`;
    }
    b.style.left = `${left}px`;
    b.style.top = `${top}px`;
    // хвостик облачка смотрит на подсвеченную кнопку
    b.classList.remove('tail-top', 'tail-bottom', 'ux-co-mr');
    // облачко легло на саму цель (она выше свободного места) — хвостику показывать некуда
    if (r && !(top < r.bottom - 1 && top + h > r.top + 1)) {
      const up = top >= r.bottom - 1;
      const tx = Math.max(24, Math.min(w - 24, r.left + r.width / 2 - left));
      b.classList.add(up ? 'tail-top' : 'tail-bottom');
      b.style.setProperty('--tx', `${tx}px`);
      // хвостик вышел сверху слева, там, где стоит проводница, — она переходит к правому краю
      if (up && tx < 116) b.classList.add('ux-co-mr');
    }
  }

  const inflate = (r, d) => ({ left: r.left - d, top: r.top - d, right: r.right + d, bottom: r.bottom + d, width: r.width + 2 * d, height: r.height + 2 * d });
  const blk = (x, y, w, h, clear) => (w > 0 && h > 0 ? `<div class="blk ${clear ? 'clear' : ''}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>` : '');

  async function onCoachClick(ev) {
    const b = ev.target.closest('[data-coach]');
    if (!b) return;
    ev.stopPropagation();
    const a = b.dataset.coach;
    if (a === 'next') {
      const st = LIST[idx];
      if (tour) return st?.final ? tourEnd('done') : advance();
      if (st.final) {
        stop();
        try {
          const r = await api('tutorial/done', {}, { silent: true });
          ctx.render();
          ctx.toast(r.iskry ? `${$t('Награда: +{0} {1} и {2} {3} баннера', r.iskry, pl(r.iskry, 'искра', 'искры', 'искр'), r.ticketsVerse, pl(r.ticketsVerse, 'крутка', 'крутки', 'круток'))}` : $t('Обучение пройдено'));
        } catch { ctx.toast($t('Обучение пройдено')); }
        return;
      }
      advance();
    } else if (a === 'skip') { skipAsk = true; show(); }
    else if (a === 'skipNo') { skipAsk = false; show(); }
    else if (a === 'skipYes') { stop(); api('tutorial/skip', {}, { silent: true }).catch(() => {}); }
    else if (a === 'tourSkip') tourEnd('skip');
    else if (a === 'hintOk') hintDone();
    else if (a === 'hintsOff') {
      if (cur) markSeen(cur.id);
      hintHide();
      setHints(false);
      ctx.toast($t('Подсказки выключены. Вернуть — в настройках'));
    }
  }
  root.addEventListener('click', onCoachClick);
  // Затемнение не даёт нажимать, но листать можно: свайп и колесо прокручивают то, что под ним.
  const scroller = () => document.querySelector('.sheet') || document.querySelector('#battle .battle') || document.querySelector('#content');
  root.addEventListener('wheel', (e) => {
    if (!e.target.classList.contains('blk')) return;
    e.preventDefault();
    scroller()?.scrollBy(0, e.deltaY);
    later();
  }, { passive: false });
  let touchY = null;
  root.addEventListener('touchstart', (e) => { touchY = e.target.classList.contains('blk') ? e.touches[0].clientY : null; }, { passive: true });
  root.addEventListener('touchmove', (e) => {
    if (touchY === null) return;
    e.preventDefault();
    const y = e.touches[0].clientY;
    scroller()?.scrollBy(0, touchY - y);
    touchY = y;
    later();
  }, { passive: false });
  root.addEventListener('touchend', () => { touchY = null; });
  // клики по затемнению никуда не проходят
  root.addEventListener('pointerdown', (ev) => { if (ev.target.classList.contains('blk')) ev.stopPropagation(); });
  // Пересчёт подсветки при прокрутке и анимациях — не чаще раза в 30 мс (по таймеру, не по кадрам:
  // в свёрнутом или фоновом окне кадры не рисуются).
  let pending = 0;
  const later = () => { if (pending || (!active && !cur)) return; pending = setTimeout(() => { pending = 0; if (active) show(); else hintCheck(false); }, 30); };
  addEventListener('resize', later);
  // подсказка ждёт, пока игрок сам долистает до того, о чём она: проверяем, когда прокрутка остановилась
  document.addEventListener('scroll', () => { if (LIST[idx]?.mode !== 'ghost') later(); if (!active && !cur && hintsOn) hintSoon(900); }, true);
  document.addEventListener('animationend', (e) => { if (!e.target.closest?.('#coach') && LIST[idx]?.mode !== 'ghost') later(); }, true);

  function emit(evt) {
    if (!active) return hintEmit(evt);
    const st = LIST[idx];
    if (st && st.wait === evt) return advance();
    // обход гильдии: начался бой (вызов, который игрок ждал) — обход закрывается, начнётся в другой раз
    if (tour) { if (evt === 'battleOpened') tourEnd('drop'); return; }
    // окно с картами из набора закрыли, не открыв все (обучение в это время скрыто, ничего не мешает), —
    // шаги про эти карты уже не выполнить, идём дальше, иначе подсказка ждёт кнопку, которой нет
    if (evt === 'sheetClosed' && st?.group === 'pull') {
      while (idx + 1 < TOTAL && STEPS[idx + 1].group === 'pull') idx++;
      return advance();
    }
    // бой закончился раньше, чем ждал сценарий, — сразу к разбору результата
    if (evt === 'result') {
      const from = STEPS.findIndex((x) => x.id === 'fight');
      const to = STEPS.findIndex((x) => x.id === 'result');
      if (idx > from && idx < to) { idx = to - 1; advance(); }
    }
  }

  // После каждой перерисовки игры элементы новые — пересчитываем подсветку.
  function refresh() {
    if (!active) { hintSoon(cur ? 60 : 650); return; }
    if (tour && !tourFits()) return tourEnd('drop');
    tries = 0;
    setTimeout(() => active && show(), 0);
    // окна выезжают с анимацией — пересчитываем, когда она закончится
    setTimeout(() => active && show(), 280);
  }

  // ---------------------------------------------------------------- обход гильдии: запуск и конец
  function tourGo(id) {
    const steps = TOURS[id];
    if (!steps || active || !S.me) return false;
    if (cur) hintHide();
    LIST = steps;
    tour = { id, order: steps.filter((x) => !(x.skipIf && x.skipIf())) };
    tourFrom = ctx.guildTabNow?.() || 'members';
    active = true;
    shownStep = -1; typedStep = -1; nudgedStep = -1;
    idx = -1;
    advance();
    return true;
  }
  // how: 'done' — дошёл до конца, 'skip' — нажал «Пропустить» (оба раза обход больше сам не начнётся),
  // 'drop' — экран ушёл из-под обхода (бой, исключение из гильдии): отметки нет, начнётся в другой раз
  function tourEnd(how) {
    const t = tour;
    if (!t) return;
    stop();
    if (how !== 'drop') tourMark(t.id);
    if (how === 'done' && t.id === 'guildTour') { // страница — как была до обхода: тот же раздел, с самого верха
      ctx.guildTab?.(tourFrom);
      const c = $('#content');
      if (c) c.scrollTop = 0;
    }
    // лист Бездны после обхода — снова сверху: залы и «В бой» на виду (обход уводил его к команде)
    if (how === 'done' && t.id === 'abyssTour') $('#overlay .sheet.ab-sh')?.scrollTo?.({ top: 0, behavior: reduced || lite ? 'auto' : 'smooth' });
    // кнопка «Как устроена гильдия» с 19.11.2026 — «?» в шапке: у экрана без гильдии — вверху, у гильдии — в «Составе»;
    // обход Бездны — «Показать, что где» в её окне «?»
    if (how === 'skip') ctx.toast(t.id === 'abyssTour' ? $t('Показать заново — кнопка «?» в Бездне')
      : t.id === 'guildTour' ? $t('Пройти заново — кнопка «?» в разделе «{0}»', gHas('war') && lang() !== 'en' ? $t('Состав') : $t('Участники'))
        : $t('Пройти заново — кнопка «?» вверху экрана'));
  }
  function tourMark(id) {
    if (toursDone.has(id)) return;
    toursDone.add(id);
    try { localStorage.setItem('uwuTours:' + S.me?.id, JSON.stringify([...toursDone])); } catch {}
    api('tutorial/tour', { id }, { silent: true }).catch(() => {});
  }
  // обход идёт по своему экрану: игрока исключили из гильдии или он попал в неё посреди обхода — экрана больше нет;
  // лист Бездны закрыли («Назад» Telegram) или начался бой — тоже
  const tourFits = () => (tour.id === 'abyssTour' ? abList() : tour.id === 'guildTour' ? S.tab === 'guild' && !!S.guild?.guild
    : !S.me?.guild && !S.guild?.guild && (LIST[idx]?.id === 'gNav' || S.tab === 'guild'));
  // Какой обход пора начать (пустая строка — никакой). Бездна — когда её лист открыт впервые (обучение пройдено). Гильдии
  // «открылись»: сервер их умеет, игроку они не закрыты (закрытый тест), обучение пройдено, уровень вступления набран. Обход
  // разделов ждёт, пока страница гильдии загрузится.
  function tourFor() {
    const m = S.me, cfg = S.roster?.guild;
    if (!m?.tutorial?.done || S.openingPack) return '';
    if (abList()) return toursDone.has('abyssTour') ? '' : 'abyssTour';
    if (!cfg || m.features?.guild === false || !calm()) return '';
    if (m.guild) return !toursDone.has('guildTour') && S.tab === 'guild' && S.guild?.guild && $(gTabBtn('members')) ? 'guildTour' : '';
    if (toursDone.has('guildIntro') || !(m.level >= (cfg.joinLevel || 1))) return '';
    if (S.tab === 'guild') return S.guild?.lobby && $('[data-tut="g-join"]') ? 'guildIntro' : '';
    return $('.nav [data-t="guild"]') ? 'guildIntro' : '';
  }
  const tourDue = () => { const id = tourFor(); return !!id && tourGo(id); };
  // обход заново: «Показать, что где» в окне «?» Бездны — её (id); «Как устроена гильдия» — тот, что подходит экрану
  const tourReplay = (id) => tourGo(id === 'abyssTour' ? id : S.guild?.guild ? 'guildTour' : 'guildIntro');

  // Пока идёт подсказка в бою, таймер хода стоит.
  const isBlocking = () => active && ['action', 'info', 'float'].includes(LIST[idx]?.mode);

  // ---------------------------------------------------------------- подсказки по ходу игры
  // После обучения проводница подсказывает про то, чего в обучении не было: одна подсказка за раз, каждая — один раз,
  // и только когда игрок сам дошёл до нужного места и видит то, о чём речь. Экран не затемняется, ничего не закрыто.
  // Подсказка уходит по «Понятно», по нажатию на то, на что она показывает, или когда игрок ушёл с экрана
  // (провисела дольше 4 с — считается увиденной). Какие уже видел — хранит сервер (tutorial.seen), копия — в телефоне.
  // В бою подсказок нет. Новая подсказка — не раньше чем через 2,5 с после прошлой.
  const RANKS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const rank = (id) => RANKS.indexOf(S.CARDS?.[id]?.rarity);
  const calm = (tab) => !S.battle && !$('#overlay .sheet') && (!tab || S.tab === tab);
  const visits = {};
  let navTaps = 0;
  const HINTS = [
    { id: 'claims', act: true, target: '.claim-banner', when: () => calm('arena'),
      text: $t('Тебе положена тянка на выбор. Нажми и выбери, кого забрать.') },
    { id: 'season', act: true, target: '.ss-mini.claim', when: () => calm('arena'),
      text: $t('Награды сезона готовы — нажми, чтобы забрать.') },
    { id: 'chest', act: true, target: '.dbox.ready', when: () => calm('arena'),
      text: $t('Сундук готов — внутри осколки. Открывай!') },
    { id: 'login', act: true, target: '.rw-hub [data-a="loginClaim"]', when: () => calm('arena'),
      text: $t('Подарок за вход готов. Заходи каждый день: последний день календаря — самый щедрый.') },
    { id: 'task', act: true, target: '.rw-hub .tk.ready, .rw-hub .tk-all.ready', when: () => calm('arena'),
      text: $t('Задание выполнено — нажми на него, чтобы забрать награду.') },
    { id: 'free', act: true, target: '.free-b.ready', when: () => calm('gacha'),
      text: () => `${$t('Раз в {0} часов здесь бесплатная крутка. Забирай!', S.roster.gacha?.freePullHours || 8)}` },
    { id: 'pity', target: '.pity2', when: () => calm('gacha') && S.gTab === 'verse',
      text: () => { const g = S.roster.gacha || {};
        return [$t('Это <b>гарант</b> баннера. Epic или выше — в каждой десятке.'), $t('Legendary — максимум за {0} круток, Mythic — за {1}.', g.pityLegendary || 30, g.pityMythic || 60),
          $t('Полоска показывает, сколько осталось.')]; } },
    { id: 'brag', act: true, target: '#overlay [data-a="brag"]', when: () => !S.battle && !S.me.bragToday && !!$('#overlay .pull-res'),
      text: () => `${$t('Похвастайся редкой тянкой перед друзьями — раз в день за это +{0} искр.', S.roster.brag?.iskry || 100)}` },
    { id: 'captain', act: true, target: '.sheet [data-a="makeCaptain"]',
      when: () => { const b = $('.sheet [data-a="makeCaptain"]'); return !S.battle && !!b && rank(b.dataset.id) >= 2 && rank(S.me.team?.captain) < 2; },
      text: [$t('Капитан Epic или выше даёт ауру: союзницам её стиля, а Mythic — всей команде.'), $t('Сделай её капитаном.')] },
    { id: 'best', act: true, target: '[data-a="teamBest"]:not(:disabled)', when: () => calm('collection') && S.colTab === 'team',
      text: $t('Появились тянки сильнее? Эта кнопка сама соберёт сильнейшую пятёрку.') },
    // Испытания: плашка на арене, как только открылись
    { id: 'trials', act: true, target: '.qt-plate:not(.locked):not(.ab-plate)', when: () => calm('arena'),
      text: [$t('Открылись <b>Испытания</b>: каждый день — новый босс со своим приёмом.'), $t('Три победы в день дают эссенцию для Преображения и осколки.')] },
    // Бездна (03.12.2026, public/abyss.js) — плитка на месте Испытаний. С 06.12.2026 только зовёт внутрь: что где — обход листа
    // (TOURS.abyssTour), прежний рассказ про этажи и звёзды здесь его повторял. «Что брать» не подсказываем
    { id: 'abyss', act: true, target: '.ab-plate:not(.locked)', when: () => calm('arena'), skin: 'ux-co-ab', label: $t('Бездна'),
      text: $t('Открылась <b>Бездна</b> — испытание на неделю.'), tap: $t('Загляни — покажу, что где.') },
    // Бездна по ходу игры (06.12.2026): каждая — когда то, о чём она, впервые на листе и игрок до него долистал; шаг обхода о том
    // же отмечает её увиденной (seen у шага). Приёмы главаря — с III этажа, половины — на IV, забег — когда команда уже шла по
    // этажу, Дар — в итоге первой победы забега (итог — поверх боя, поэтому без abList)
    { id: 'abyssCb', act: true, target: '#overlay .sheet.ab-sh .ab-cbs:not(.none) .ab-cb', when: abList, skin: 'ux-co-ab', label: $t('Бездна'), text: AB_CB },
    { id: 'abyssHalves', target: '#overlay .sheet.ab-sh .ab-halves', when: abList, skin: 'ux-co-ab', label: $t('Бездна'), text: AB_HALVES },
    { id: 'abyssRun', target: '#overlay .sheet.ab-sh .ab-team.ab-run', when: abList, skin: 'ux-co-ab', label: $t('Бездна'),
      text: [AB_RUN, $t('Проиграешь, а кто-то устоит — тот же зал снова. Падут все — забег с первого зала.'), $t('Взятые звёзды при этом остаются.')] },
    { id: 'abyssGift', act: true, target: '#overlay .ab-res .ab-gc:not(.done):not(.busy)', when: () => !!$('#overlay .sheet .ab-res .ab-gc:not(.done)'), skin: 'ux-co-ab', label: $t('Бездна'),
      text: [$t('Зал взят — выбери <b>Дар Бездны</b>.'), $t('Он помогает до конца забега этажа.')] },
    // Преображение: первая карта, которую можно преобразить (или взять следующую красно-чёрную звезду)
    { id: 'transform', act: true, target: '.card .tf-mark', when: () => calm('collection') && S.colTab === 'cards',
      text: $t('Эту тянку можно преобразить: первая звезда станет красно-чёрной, потолок уровня — 60, на карте — второй арт.') },
    { id: 'transformGo', act: true, target: '.sheet .tf-go:not(:disabled)', when: () => !S.battle && !!$('.sheet .tf-go:not(:disabled)'),
      text: $t('Дальше — ещё четыре красно-чёрные звезды, по одной на каждые 10 уровней, до 100-го. За них — осколки этой тянки и эссенция.') },
    { id: 'forge', target: '.forge-hero', when: () => calm('collection') && S.colTab === 'forge',
      text: $t('Два осколка одной редкости превращаются в осколок нужной тянки, а пять — в случайный осколок редкостью выше.') },
    { id: 'forgeTab', act: true, target: '[data-a="colTab"][data-t="forge"]',
      when: () => calm('collection') && S.colTab === 'cards' && (visits.collection || 0) >= 2 && !seen.has('forge'),
      text: $t('Лишние осколки не пропадают: в «Перековке» из них можно сделать осколки нужной тянки.') },
    { id: 'shop', target: '.sv-refresh', when: () => calm('shop'),
      text: $t('В лавке — осколки тянок за искры. Не нравится выбор — обнови витрину, до 3 раз в день.') },
    { id: 'profile', target: '[data-a="profEdit"]', when: () => calm('profile'),
      text: $t('Здесь меняются ник, аватарка, рамка и титул.') },
    { id: 'map', target: '.isl-path', when: () => calm('arena') && (visits.arena || 0) >= 2,
      text: () => { const n = S.roster?.islands?.length || 13;
        // на полосе — круглые значки островов (path-icons.webp), не ромбики, как было раньше
        return S.roster?.road ? [$t('Нажми на полосу островов — откроется путь наград.'), $t('Там все {0} островов и награды за трофеи между ними.', n)]
          : $t('Нажми на полосу островов — откроется карта всех {0} островов.', n); } },
    { id: 'swipe', target: '.nav', when: () => calm() && navTaps >= 2, wait: 'swipe',
      text: $t('Вкладки можно листать свайпом по экрану — влево и вправо.') },
  ];
  let hintsOn = false, seen = new Set(), cur = null, curSince = 0, quietUntil = 0, hintT = 0;
  const sceneOn = () => !!(document.getElementById('splash') || S.openingPack || document.documentElement.classList.contains('scene-on') || document.querySelector(SCENES));
  const holds = (h) => { try { return !!h.when(); } catch { return false; } };

  function initHints() {
    const t = S.me?.tutorial || {};
    seen = new Set(t.seen || []);
    try { for (const id of JSON.parse(localStorage.getItem('uwuHints:' + S.me?.id) || '[]')) seen.add(id); } catch {}
    toursDone = new Set(t.tours || []);
    try { for (const id of JSON.parse(localStorage.getItem('uwuTours:' + S.me?.id) || '[]')) toursDone.add(id); } catch {}
    hintsOn = t.hints !== false;
    visits[S.tab] = (visits[S.tab] || 0) + 1;
    quietUntil = Math.max(quietUntil, Date.now() + 3000); // после входа — сначала оглядеться
    hintSoon(3100);
  }
  function markSeen(id) {
    if (seen.has(id)) return;
    seen.add(id);
    try { localStorage.setItem('uwuHints:' + S.me?.id, JSON.stringify([...seen].slice(-60))); } catch {}
    api('tutorial/hint', { id }, { silent: true }).catch(() => {});
  }
  function setHints(on) {
    hintsOn = !!on;
    if (hintsOn) {
      seen.clear();
      try { localStorage.removeItem('uwuHints:' + S.me?.id); } catch {}
      quietUntil = Date.now() + 1500; hintSoon(1600);
    } else hintHide();
    api('tutorial/hints', { on: hintsOn }, { silent: true }).catch(() => {});
  }
  function hintSoon(ms) { clearTimeout(hintT); hintT = setTimeout(() => hintCheck(true), ms); }
  function hintHide() {
    if (cur && Date.now() - curSince > 4000) markSeen(cur.id);
    cur = null;
    if (!active) root.innerHTML = '';
  }
  function hintDone() {
    if (cur) markSeen(cur.id);
    hintHide();
    quietUntil = Date.now() + 2500;
    hintSoon(2600);
  }
  // виден ли элемент целиком: внутри своего окна или страницы и не под нижним меню
  function inView(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    if (el.classList.contains('nav')) return true;
    let top = 0, bottom = innerHeight;
    const box = el.closest('.sheet') || el.closest('.content');
    if (box) { const b = box.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom, dockTop(el, box)); }
    const nav = !el.closest('.sheet') && $('.nav');
    if (nav) bottom = Math.min(bottom, nav.getBoundingClientRect().top);
    return r.top >= top - 2 && r.bottom <= bottom + 2;
  }
  function hintCheck(full) {
    if (active || !S.me) { if (cur) hintHide(); return; }
    // Поверх сцен облачко скрыто (visuals.css) — ждём. Проверку повторяем сами: после заставки игры и после сцен страница
    // не перерисовывается, и обучение гильдий (а с ним и первая подсказка) ждало бы первого нажатия игрока.
    if (sceneOn()) { if (full) hintSoon(900); return; }
    // обучение гильдий — раньше подсказок и при выключенных подсказках тоже; тихое время после входа ждёт и оно
    if (full) {
      const quiet = quietUntil - Date.now();
      if (quiet <= 0) { if (tourDue()) return; } else if (!hintsOn) { hintSoon(quiet + 50); return; }
    }
    if (!hintsOn) { if (cur) hintHide(); return; }
    if (cur) {
      const el = holds(cur) && resolve(cur.target);
      if (el && inView(el)) return renderHint(el, false);
      hintHide();
    }
    if (!full) return;
    const wait = quietUntil - Date.now();
    if (wait > 0) { hintSoon(wait + 50); return; }
    for (const h of HINTS) {
      if (seen.has(h.id) || !holds(h)) continue;
      const el = resolve(h.target);
      if (!el || !inView(el)) continue;
      cur = h; curSince = Date.now();
      return renderHint(el, true);
    }
  }
  function renderHint(el, fresh) {
    const h = cur;
    const r = inflate(el.getBoundingClientRect(), h.target === '.nav' ? 0 : 5);
    const low = r.bottom + 48 > innerHeight;
    const handXY = `left:${Math.round(r.left + r.width / 2)}px;top:${Math.round(low ? r.top + r.height * 0.42 : r.bottom - 8)}px`;
    const ring = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    if (!fresh && root.querySelector(`#coachBubble.hint[data-h="${h.id}"]`)) {
      // та же подсказка — только двигаем рамку, палец и облачко (при прокрутке и перерисовке)
      root.querySelector('.ring').style.cssText = ring;
      const hand = root.querySelector('.coach-hand');
      if (hand) hand.style.cssText = handXY;
      placeBubble(r);
      return;
    }
    const pose = h.act ? 'thinking' : 'happy';
    // skin — облачко в цветах своего экрана (Бездна), label — чья подсказка вместо «Подсказка», tap — строка «что нажать»
    const skin = h.skin || '';
    root.innerHTML = `<div class="ring hint-ring ${h.act ? 'act' : ''} ${fresh ? 'fresh' : ''} ${skin}" style="${ring}"></div>
      ${h.act ? `<i class="coach-hand" aria-hidden="true" style="${handXY}">${HAND}</i>` : ''}
      ${bubbleHtml({ cls: `hint ${fresh ? 'fresh' : ''} ${skin}`, attr: `data-h="${h.id}"`, pose, say: sayHtml(h.text, h.tap),
        meta: `<div class="step"><span class="ux-co-ch"><b>${val(h.label) || $t('Подсказка')}</b></span></div>`,
        foot: `<div class="ux-co-foot"><button class="skip" data-coach="hintsOff">${$t('Хватит подсказок')}</button><button class="btn primary coach-next" data-coach="hintOk">${$t('Понятно')}</button></div>` })}`;
    if (fresh) split(root.querySelector('#coachBubble p'));
    talkTo(root.querySelector('.coach-mascot'), pose, fresh);
    placeBubble(r);
  }
  function hintEmit(evt) {
    if (evt.startsWith('tab:')) { const t = evt.slice(4); visits[t] = (visits[t] || 0) + 1; navTaps++; }
    if (evt === 'swipe') markSeen('swipe'); // уже листает сам — подсказка ни к чему
    if (cur && cur.wait === evt) { hintDone(); return; }
    hintSoon(cur ? 60 : 700);
  }
  // нажал на то, на что показывает подсказка, — она выполнена
  document.addEventListener('click', (e) => {
    if (!cur || active || e.target.closest('#coach')) return;
    const t = cur.target;
    if (typeof t === 'string' && e.target.closest(t)) hintDone();
  }, true);

  // poke — то же, что конец анимации на странице: подсветка и подсказка пересчитываются (fx.alignEntry переносит концы
  // анимаций появления и досылает сюда прежние моменты — подсказка встаёт на место тогда же, когда и раньше)
  return { start, stop, emit, refresh, isActive: () => active, isBlocking, initHints, setHints, hintsOn: () => hintsOn, tour: tourReplay, poke: later };
}
