// Общий каталог для клиента и серверной проверки доступности. За что каждая рамка — public/what-for.js (frameLine).
const islands = [
  ['rookie', 'Жемчужный рассвет'], ['beach', 'Морская жемчужина'],
  ['neon', 'Неоновая ночь'], ['sakura', 'Цветение сакуры'],
  ['ice', 'Ледяной дворец'], ['oasis', 'Золотой оазис'],
  ['sky', 'Небесный шёлк'], ['olympus', 'Солнечный Олимп'],
  // острова 9–13 (27.11.2026, хозяин игры, разбор пути наград: «10» — рамки островов 9–13 и титул за вершину; Nano Banana Pro,
  // листы s10–s12 в E:/uwu-trial/scenes/frames): index — номер острова с нуля, открывается, когда остров достигнут
  ['inferno', 'Багровая лилия'], ['atlantis', 'Трезубец глубин'],
  ['dragon', 'Драконья чешуя'], ['mirror', 'Лунное зеркало'], ['throne', 'Звёздный венец'],
];
const verses = [
  ['onepiece', 'Морской компас'], ['naruto', 'Скрытый лист'],
  ['bleach', 'Серебряная луна'], ['jjk', 'Аметистовый талисман'],
  ['kny', 'Цветы глицинии'], ['aot', 'Бронзовое крыло'],
  ['csm', 'Алая сталь'], ['sxf', 'Изумрудный шифр'],
  ['opm', 'Золотая вспышка'], ['ft', 'Малиновое пламя'],
  // «Геншин Импакт» (30.11.2026): своя картинка visuals/frames/look-verse-genshin.webp, место в векторном атласе не нужно
  ['genshin', 'Семь стихий'],
];
const champions = [
  ['crown', 'Корона сезона', 10], ['star', 'Звезда сезона', 10],
  ['laurel', 'Лавр сезона', 100],
];

export const LOOKS = [
  ...islands.map(([key, name], index) => ({
    id: `look-island-${key}`, name, group: 'islands', index,
    cols: 4, rows: 2, island: index,
  })),
  ...verses.map(([verse, name], index) => ({
    id: `look-verse-${verse}`, name, group: 'verses', index,
    cols: 5, rows: 2, verse,
  })).filter((look) => look.verse !== 'sxf'), // «Семья шпиона» убрана; index остальных — место в атласе, не сдвигать
  ...champions.map(([key, name, top], index) => ({
    id: `look-champion-${key}`, name, group: 'champions', index,
    cols: 3, rows: 1, top,
  })),
];

// Оформление сезонов (26.11.2026, хозяин игры: «давай для 2 сезона сделаем новый фон и рамку» → рамка профиля, щит в шапке
// пропуска, эмблема, фон шапки): у сезона свои фон шапки окна пропуска (hero), щит (шапка окна пропуска и плашка сезона на
// арене — shield), эмблема строки сезона в профиле (emblem) и рамка профиля за 20-й уровень премиума (frame — её отдаёт
// passReward в server/config.js). Сезон без своей строки берёт последнюю до него — новый сезон без новых картинок выглядит как
// прошлый, а за 20-й уровень даёт ту же рамку (у кого она есть, ничего не получит): к новому сезону — новая строка.
// Рамка с 2-го сезона — ключ look-season-N: стоит на общих правилах рамок-образов (visuals.css, skin.css FRAMES-ART), но в
// LOOKS её нет — открывается не условием, а наградой пропуска (u.profile.frames). Картинки — tools/prompts/season-looks.md.
export const SEASON_LOOKS = [
  { id: 1, frame: 'season', frameName: 'Сезонная', hero: '/visuals/season/hero.webp?v=2',
    shield: '/visuals/icons/season-shield.webp?v=2', emblem: '/visuals/season/emblem.webp' },
  { id: 2, frame: 'look-season-2', frameName: 'Первый снег', hero: '/visuals/season/s2/hero.webp?v=1',
    shield: '/visuals/season/s2/shield.webp?v=1', emblem: '/visuals/season/s2/shield.webp?v=1' },
];
export const seasonLook = (id) => SEASON_LOOKS.reduce((last, s) => (s.id <= id ? s : last), SEASON_LOOKS[0]);

// Украшения акции «Сладкая тьма» (26.11.2026, хозяин игры: «давай сделаем новую акцию в которую будут входить новая рамка
// профиля, титул, фон профиля, витрина в профиле и анимированные эмодзи, все в стиле готик куроми блек крестики черепки»;
// по ходу — «и после покупки акции чтоб можно было здесь менять фон профиля и витрину профиля»). Набор акции (server/config.js
// STARS_PACKS, поле looks) выдаёт их навсегда (server/game/looks.js). Рамка — ключ look-<набор>: общие правила рамок-образов,
// как у look-season-N (строка в FRAMES-ART skin.css, FRAME_FX и FRAMES в app.js), в LOOKS её нет. Титул — TITLES в config.js.
// Фон профиля (паспорт: img — свой профиль 3:4, sq — карточка игрока 1:1) и витрина (сцена с тремя пьедесталами на тех же местах,
// что у прежней) — u.profile.bgs / stages, надето — bg / stage. Эмодзи — набор стикеров u.profile.emotes: ids — картинки
// visuals/emotes/<id>.webp и живые anim/<id>.avif (адрес — emoteSrc ниже); голос — свои файлы sounds/emotes/<id>.mp3 (с 26.11.2026,
// хозяин игры: «и озвучку давай сделаем другую для этих эмодзи»; tools/prompts/emote-voices.md). Файл общий: сервер по нему
// проверяет, что можно надеть и прислать (progress.js setProfile, looks.js emoteOk), клиент рисует. Картинки — tools/prompts/promo-goth.md.
export const PROFILE_BGS = {
  goth: { name: 'Сладкая тьма', img: '/visuals/profile/goth/pass.webp?v=1', sq: '/visuals/profile/goth/pass-sq.webp?v=1' },
  teyvat: { name: 'Дары Тейвата', img: '/visuals/profile/teyvat/pass.webp?v=1', sq: '/visuals/profile/teyvat/pass-sq.webp?v=1' },
  // новогодний ивент «12 огней» (14.12.2026): награда Пути Основательницы за 4 000 снежинок (server/config.js NEWYEAR.path)
  ny: { name: 'Новогодняя ночь', img: '/visuals/profile/ny/pass.webp?v=1', sq: '/visuals/profile/ny/pass-sq.webp?v=1' },
};
export const SHOWCASES = {
  goth: { name: 'Сладкая тьма', img: '/visuals/profile/goth/stage.webp?v=1' },
  teyvat: { name: 'Дары Тейвата', img: '/visuals/profile/teyvat/stage.webp?v=1' },
};
// «Дары Тейвата» (04.12.2026): шесть тянок «Геншина» — Райдэн, Яэ Мико, Мавуика, Арлекино, Навия, Клоринда; живые — Kling 4.0
// (хозяин игры: «анимируй стикеры через килинг и озвучь через фиш аудио»; tools/prompts/promo-teyvat.md), голоса — свои, Fish Audio
// (sounds/emotes/teyvat-*.mp3, дубли выбрал хозяин игры — tools/prompts/emote-voices.md)
export const EMOTE_PACKS = {
  goth: { name: 'Сладкая тьма', ids: ['goth-hi', 'goth-giggle', 'goth-heart', 'goth-boo', 'goth-tears', 'goth-pout'] },
  teyvat: { name: 'Дары Тейвата', ids: ['teyvat-hi', 'teyvat-giggle', 'teyvat-heart', 'teyvat-boo', 'teyvat-tears', 'teyvat-pout'] },
};
// Версия картинки стикера — ?v= в адресе статичной и живой картинки: с ?v= они кэшируются навсегда, поэтому перерисованный
// стикер — с новой версией (иначе у игрока остаётся прежний). 26.11.2026 «Привет» набора перерисован (хозяин игры: «этот
// переделай тут второй руки нету будто») — 2. Адрес статичной — emoteSrc; живой — emoAnimSrc в app.js
export const EMOTE_V = { 'goth-hi': 2 };
export const emoteSrc = (id) => `/visuals/emotes/${id}.webp?v=${EMOTE_V[id] || 1}`;
// Наборы украшений акций: что выдаёт набор (STARS_PACKS.looks в config.js) и что надевает «Надеть всё» в окне «Профиль»
// «Дары Тейвата» (04.12.2026, хозяин игры: «сделай еще 6 стикеров рамку титул фон профиля и подиума в стилистике геншина только
// не иишно») — к набору акции teyvat: рамка Инадзумы (знак Электро, сакура; «давай рамку с инадзумой которая получилась»),
// титул «Путешественница», звёздная ночь Тейвата, сцена с
// пьедесталами из Камней Истока и шесть стикеров тянок «Геншина»
export const LOOK_SETS = {
  goth: { name: 'Сладкая тьма', frame: 'look-goth', title: 'goth', bg: 'goth', stage: 'goth', emotes: 'goth' },
  teyvat: { name: 'Дары Тейвата', frame: 'look-teyvat', title: 'teyvat', bg: 'teyvat', stage: 'teyvat', emotes: 'teyvat' },
};

// Наряды (14.12.2026, хозяин игры: «и в магазин еще добавим скины как планировали»; план — 08–10.12.2026): наряд — свой арт той же
// тянки, на силу не влияет. Купленные — u.profile.skins, надетый — у карты (e.skin; server/game/skins.js). Продаются за звёзды
// (server/config.js STARS_PACKS, поле skin) в разделе «Наряды» магазина; надеть — в карточке тянки, если она открыта (купить можно и
// заранее). В бою, на аватаре, в профиле и витрине — наряд; в крутках и сценах выпадения — обычный арт. Картинки (Nano Banana 3, 2:3) —
// visuals/skins/<id>.webp и sm/<id>.webp (400 px), tools/prompts/newyear-2026.md. Первая коллекция — новогодняя (until — до конца
// ивента 15.01.2027 00:00 МСК): тянки, которые открыты у большинства игроков (счёт живой базы 10.12.2026 — пары Йоруичи + Унохана и
// Хэнкок + Ямато)
export const SKIN_SETS = { ny: { name: 'Новогодняя коллекция', until: Date.UTC(2027, 0, 14, 21) } };
const skin = (card, name) => ({ card, name, set: 'ny', img: `/visuals/skins/${card}-ny.webp?v=1`, sm: `/visuals/skins/sm/${card}-ny.webp?v=1` });
export const SKINS = {
  'bleach-1-ny': skin('bleach-1', 'Кошачья ночь'),
  'bleach-4-ny': skin('bleach-4', 'Тихий сад'),
  'onepiece-1-ny': skin('onepiece-1', 'Императрица зимы'),
  'onepiece-4-ny': skin('onepiece-4', 'Праздник в Вано'),
};
