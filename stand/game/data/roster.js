// Состав карт: по 15 тянок в каждом версе (05.11.2026). Полный список кандидаток с причинами —
// в документе «UWU — все тянки и их статы» (ссылка в README).
// Только совершеннолетние персонажи (правило из диздока).
// Старух не берём (кроме показанных молодыми, как Шарлотта Линлин). Редкость внутри верса — по красоте:
// избранное AniList + число фан-артов Safebooru (06.11.2026); Резе и тройка Ван-Писа — Mythic по решению хозяина.
//
// Формат: [имя, редкость, стиль, роль]
//   редкость: common | rare | epic | legendary | mythic
//   стиль:    elegant | bold | cute
//   роль:     star (урон) | icon (танк) | muse (лечение) | rebel (контроль)
//
// Арт: положить public/cards/<id>.webp (статичный кадр) и public/cards/<id>.mp4 (анимация).
// id карты = <id верса>-<номер по порядку в списке>, например onepiece-1.

export const VERSES = [
  { id: 'onepiece', name: 'Ван-Пис', color: '#e4573d', cards: [
    ['Хэнкок', 'mythic', 'elegant', 'star'], // 1
    ['Робин', 'mythic', 'elegant', 'rebel'], // 2
    ['Нами', 'mythic', 'cute', 'star'], // 3
    ['Ямато', 'legendary', 'bold', 'icon'], // 4
    ['Ута', 'legendary', 'cute', 'muse'], // 5, было «Тянка R1»
    ['Виви', 'legendary', 'elegant', 'muse'], // 6, было «Тянка R2»
    ['Рэйдзю', 'epic', 'bold', 'rebel'], // 7, было «Тянка R3», была legendary
    ['Перона', 'legendary', 'cute', 'rebel'], // 8, было «Тянка C1», была epic
    ['Хиёри', 'rare', 'elegant', 'muse'], // 9, было «Тянка C2», была epic
    ['Шарлотта Линлин', 'rare', 'bold', 'icon'], // 10, было «Тянка C3», была epic
    ['Бэби 5', 'common', 'bold', 'star'], // 11, было «Тянка C4», была rare
    ['Ульти', 'rare', 'bold', 'star'], // 12, было «Виола»
    ['Моне', 'common', 'elegant', 'icon'], // 13, была rare
    ['Ташиги', 'epic', 'bold', 'icon'], // 14, была common
    ['Коала', 'epic', 'cute', 'rebel'], // 15, было «Блэк Мария»
  ] },
  { id: 'naruto', name: 'Наруто', color: '#f08a24', cards: [
    ['Цунаде', 'legendary', 'bold', 'icon'], // 1, была mythic
    ['Хината', 'mythic', 'cute', 'muse'], // 2
    ['Конан', 'legendary', 'elegant', 'rebel'], // 3
    ['Темари', 'legendary', 'bold', 'star'], // 4
    ['Сакура', 'mythic', 'cute', 'icon'], // 5, было «Тянка R1», была legendary
    ['Кагуя', 'common', 'elegant', 'rebel'], // 6, было «Тянка R2», была legendary
    ['Кушина', 'legendary', 'bold', 'icon'], // 7, было «Тянка R3»
    ['Ино', 'legendary', 'cute', 'muse'], // 8, было «Тянка C1», была epic
    ['Мэй Тэруми', 'rare', 'elegant', 'star'], // 9, было «Тянка C2», была epic
    ['Тэнтэн', 'epic', 'bold', 'star'], // 10, было «Тянка C3»
    ['Карин', 'common', 'cute', 'muse'], // 11, было «Тянка C4», была rare
    ['Шизунэ', 'rare', 'elegant', 'muse'], // 12, было «Тянка C5»
    ['Анко', 'epic', 'bold', 'star'], // 13, была rare
    ['Куренай', 'rare', 'elegant', 'rebel'], // 14, была common
    ['Ханаби', 'epic', 'elegant', 'rebel'], // 15, было «Эйда» (ей 16)
  ] },
  { id: 'bleach', name: 'Блич', color: '#5b6c8f', cards: [
    ['Йоруичи', 'mythic', 'bold', 'star'], // 1
    ['Рангику', 'legendary', 'cute', 'rebel'], // 2
    ['Харрибел', 'epic', 'elegant', 'icon'], // 3, была legendary
    ['Унохана', 'legendary', 'elegant', 'muse'], // 4
    ['Рукия', 'mythic', 'elegant', 'rebel'], // 5, было «Тянка R1»
    ['Орихимэ', 'legendary', 'cute', 'muse'], // 6, было «Тянка R2»
    ['Сой Фон', 'legendary', 'bold', 'star'], // 7, было «Тянка R3»
    ['Нелл', 'legendary', 'cute', 'icon'], // 8, было «Тянка C1», была epic
    ['Бамбиетта', 'epic', 'bold', 'star'], // 9, было «Тянка C2»
    ['Нэму', 'epic', 'cute', 'icon'], // 10, было «Тянка C3»
    ['Нанао Исэ', 'rare', 'elegant', 'icon'], // 11, было «Тянка C4»
    ['Исанэ Котэцу', 'common', 'cute', 'muse'], // 12, было «Тянка C5», была rare
    ['Момо Хинамори', 'rare', 'cute', 'star'], // 13
    ['Кукаку', 'rare', 'bold', 'star'], // 14, была common
    ['Лиза Ядомару', 'common', 'bold', 'rebel'], // 15
  ] },
  { id: 'jjk', name: 'Магическая битва', color: '#5a4fcf', cards: [
    ['Юки Цукумо', 'legendary', 'bold', 'star'], // 1, была mythic
    ['Мэй Мэй', 'mythic', 'elegant', 'rebel'], // 2
    ['Утахимэ', 'legendary', 'cute', 'muse'], // 3
    ['Сёко Иэйри', 'mythic', 'bold', 'muse'], // 4, была legendary
    ['Уро Такако', 'legendary', 'bold', 'icon'], // 5, было «Тянка R1»
    ['Ураумэ', 'epic', 'elegant', 'rebel'], // 6, было «Тянка R2», была legendary
    ['Каори Итадори', 'rare', 'elegant', 'star'], // 7, было «Тянка R3», была epic
    ['Момо Нисимия', 'legendary', 'cute', 'star'], // 8, было «Тянка C1», была epic
    ['Нобуко Такада', 'epic', 'cute', 'star'], // 9, айдол Такада-тян; было «Огами» (старуха 87 лет)
    ['Мисато Курои', 'rare', 'elegant', 'icon'], // 10, было «Тянка C3»
    ['Акари Нитта', 'epic', 'cute', 'muse'], // 11, было «Тянка C4», была rare
    ['Тихару Миягуни', 'common', 'elegant', 'star'], // 12, было «Тянка C5», была rare
    ['Наги Ёсино', 'rare', 'cute', 'icon'], // 13, была common
    ['Саори', 'common', 'cute', 'muse'], // 14
    ['Кёко Томоэ', 'common', 'elegant', 'icon'], // 15
  ] },
  // short — имя для тесных мест (подпись на карте, кольца версов, кнопки перековки, билеты баннеров); в шапках — name
  { id: 'kny', name: 'Клинок, рассекающий демонов', short: 'Клинок', color: '#2a9d8f', cards: [
    ['Мицури', 'mythic', 'cute', 'star'], // 1
    ['Шинобу', 'mythic', 'elegant', 'rebel'], // 2
    ['Даки', 'legendary', 'bold', 'star'], // 3
    ['Тамаё', 'legendary', 'elegant', 'muse'], // 4
    ['Накимэ', 'rare', 'elegant', 'rebel'], // 5, было «Тянка R1», была legendary
    ['Хинацуру', 'epic', 'elegant', 'icon'], // 6, было «Тянка R2»
    ['Макио', 'epic', 'bold', 'star'], // 7, было «Тянка R3»
    ['Сума', 'legendary', 'cute', 'icon'], // 8, было «Тянка C1», была epic
    ['Амане Убуясики', 'rare', 'elegant', 'muse'], // 9, было «Тянка C2»
    ['Койнацу', 'common', 'elegant', 'star'], // 10, было «Тянка C3», была rare
    ['Рука Рэнгоку', 'epic', 'bold', 'icon'], // 11, было «Тянка C4», была rare
    ['Мукаго', 'common', 'bold', 'rebel'], // 12, было «Тянка C5», была rare
    ['Киэ Камадо', 'rare', 'cute', 'muse'], // 13, была common
    ['Ута Цугикуни', 'common', 'cute', 'muse'], // 14
    ['Цутако Томиока', 'rare', 'elegant', 'icon'], // 15, была common
  ] },
  { id: 'aot', name: 'Атака титанов', color: '#7d6b4f', cards: [
    ['Микаса', 'mythic', 'bold', 'star'], // 1
    ['Энни', 'legendary', 'bold', 'icon'], // 2, была mythic
    ['Хистория', 'mythic', 'cute', 'muse'], // 3, была legendary
    ['Пик', 'legendary', 'elegant', 'rebel'], // 4
    ['Ханджи', 'legendary', 'bold', 'rebel'], // 5, было «Тянка R1»
    ['Саша', 'legendary', 'cute', 'star'], // 6, было «Тянка R2»
    ['Имир', 'epic', 'bold', 'star'], // 7, было «Тянка R3»
    ['Йелена', 'epic', 'elegant', 'rebel'], // 8, было «Тянка C1»
    ['Петра', 'epic', 'cute', 'muse'], // 9, было «Тянка C2»
    ['Имир Фриц', 'rare', 'elegant', 'icon'], // 10, было «Тянка C3»
    ['Фрида Райс', 'common', 'elegant', 'rebel'], // 11, было «Тянка C4», была rare
    ['Хитч', 'rare', 'cute', 'star'], // 12, было «Тянка C5»
    ['Рико', 'common', 'bold', 'icon'], // 13
    ['Карла', 'rare', 'elegant', 'muse'], // 14, была common
    ['Лара Тайбер', 'common', 'elegant', 'icon'], // 15
  ] },
  { id: 'csm', name: 'Человек-бензопила', color: '#d1453b', cards: [
    ['Макима', 'mythic', 'elegant', 'rebel'], // 1
    ['Пауэр', 'legendary', 'bold', 'star'], // 2
    ['Химэно', 'legendary', 'cute', 'muse'], // 3
    ['Кванси', 'legendary', 'bold', 'star'], // 4
    ['Резе', 'mythic', 'cute', 'star'], // 5, было «Тянка R1»
    ['Фами', 'legendary', 'elegant', 'rebel'], // 6, было «Тянка R2»
    ['Кобэни', 'legendary', 'cute', 'icon'], // 7, было «Тянка R3»
    ['Принци', 'rare', 'elegant', 'rebel'], // 8, было «Тянка C1», была epic
    ['Акане Саватари', 'rare', 'elegant', 'star'], // 9, было «Тянка C2», была epic
    ['Дьявол Падения', 'rare', 'elegant', 'rebel'], // 10, было «Тянка C3», была epic
    ['Фумико Мифунэ', 'epic', 'elegant', 'muse'], // 11, было «Тянка C4», была rare
    ['Космо', 'epic', 'cute', 'muse'], // 12, было «Тянка C5», была rare
    ['Митико Тэндо', 'epic', 'bold', 'icon'], // 13, была rare
    ['Пинцы', 'common', 'bold', 'icon'], // 14
    ['Лонг', 'common', 'bold', 'icon'], // 15
  ] },
  { id: 'opm', name: 'Ванпанчмен', color: '#d9a400', cards: [
    // 06.11.2026: только взрослые красивые тянки, редкость — по популярности (избранное AniList: Тацумаки 8730,
    // Фубуки 4488, Мидзуки 196, Принцесса монстров 182, Девушка-комар 123, Психос 57, Суйко 47, Юта 23); номера карт прежние
    ['Тацумаки', 'mythic', 'bold', 'star'], // 1
    ['Фубуки', 'mythic', 'elegant', 'rebel'], // 2
    ['Психос', 'legendary', 'bold', 'rebel'], // 3
    ['Девушка-комар', 'legendary', 'elegant', 'star'], // 4
    ['Принцесса монстров', 'legendary', 'bold', 'rebel'], // 5, в оригинале Kaijin Hime Do-S (было «До-Эс»)
    ['Майко Плазма', 'common', 'elegant', 'star'], // 6, была legendary
    ['Юта', 'epic', 'bold', 'star'], // 7, было «Окамаитати»
    ['Суйко', 'epic', 'cute', 'star'], // 8
    ['Капитан Мидзуки', 'legendary', 'bold', 'icon'], // 9, была epic
    ['Асами', 'rare', 'bold', 'icon'], // 10, было «Мадам Сибабава» (старуха)
    ['Богиня в очках', 'common', 'elegant', 'rebel'], // 11, была rare
    ['Нория', 'rare', 'cute', 'muse'], // 12, было «Теневое кольцо» (лицо закрыто)
    ['Эрика', 'rare', 'elegant', 'muse'], // 13, было «Девушка в майке» (возраст не ясен)
    ['Раптора', 'common', 'bold', 'icon'], // 14
    ['Луна', 'epic', 'elegant', 'rebel'], // 15, была common «Луна (Майя)»
  ] },
  { id: 'ft', name: 'Хвост Феи', color: '#b83a52', cards: [
    ['Эрза', 'mythic', 'bold', 'icon'], // 1
    ['Мираджейн', 'legendary', 'cute', 'star'], // 2
    ['Ирэн', 'rare', 'elegant', 'rebel'], // 3, была legendary
    ['Люси', 'mythic', 'cute', 'star'], // 4, было «Тянка E2»
    ['Джувия', 'legendary', 'cute', 'icon'], // 5, было «Тянка R1»
    ['Кана Альберона', 'legendary', 'bold', 'rebel'], // 6, было «Тянка R2»
    ['Ультир', 'legendary', 'elegant', 'muse'], // 7, было «Тянка R3»
    ['Минерва', 'rare', 'elegant', 'rebel'], // 8, было «Тянка C1», была epic
    ['Кагура Микадзути', 'epic', 'bold', 'star'], // 9, было «Тянка C2»
    ['Ур', 'common', 'bold', 'icon'], // 10, было «Тянка C3», была epic
    ['Леви', 'legendary', 'cute', 'muse'], // 11, было «Тянка C4», была rare
    ['Эвергрин', 'common', 'elegant', 'rebel'], // 12, было «Тянка C5», была rare
    ['Брэндиш', 'epic', 'cute', 'icon'], // 13, была rare
    ['Лисанна', 'epic', 'cute', 'star'], // 14, была common
    ['Юкино', 'rare', 'cute', 'muse'], // 15, была common
  ] },
  // 30.11.2026, хозяин игры: «Геншин Импакт» — 15 тянок; редкость и роль (по названию навыка) — его, стиль подобран по
  // характеру героини (он его не задавал). В тот же день роли трёх — по раскладке Claude (хозяин игры: «поставь как ты
  // выбрал»): Клоринда — Икона (была Бунтарка), Мавуика — Звезда (была Икона), Эскофье — Муза (была Звезда). Имена — официальной русской локализации игры: «Е Лань» и «Цзы Бай» раздельно.
  // На основном с 30.11.2026. Баннер — с пятницы 04.12.2026, сразу за «Магической битвой» (хозяин игры: «давай поставим
  // новый банер геншина на эту пятницу»; BANNER_CIRCLES в server/cards.js; до этого — в конце круга, с 08.01.2027);
  // на стенде раньше — BANNER_PREVIEW=genshin.
  { id: 'genshin', name: 'Геншин Импакт', short: 'Геншин', color: '#3f9fd9', cards: [
    ['Райдэн', 'mythic', 'elegant', 'star'], // 1, хозяин игры: «давай без сёгун просто райдэн»
    ['Царица', 'mythic', 'elegant', 'muse'], // 2
    ['Арлекино', 'mythic', 'bold', 'rebel'], // 3
    ['Скирк', 'legendary', 'elegant', 'star'], // 4
    ['Клоринда', 'legendary', 'bold', 'icon'], // 5, была rebel: телохранитель Фурины, принимает дуэли за других
    ['Мавуика', 'legendary', 'bold', 'star'], // 6, была icon: огромный урон, появление на огненном байке
    ['Коломбина', 'legendary', 'cute', 'muse'], // 7
    ['Яэ Мико', 'epic', 'bold', 'rebel'], // 8
    ['Сандроне', 'epic', 'cute', 'icon'], // 9
    ['Лаума', 'epic', 'elegant', 'muse'], // 10
    ['Е Лань', 'rare', 'elegant', 'rebel'], // 11
    ['Нефер', 'rare', 'bold', 'star'], // 12
    ['Навия', 'rare', 'cute', 'icon'], // 13
    ['Цзы Бай', 'common', 'cute', 'icon'], // 14
    ['Эскофье', 'common', 'cute', 'muse'], // 15, была star: повариха, в Геншине лечит команду едой
  ] },
];

// Убранные из игры версы. Их карты у игроков при старте сервера переезжают в такие же карты других версов
// (server/migrate.js). Id версов отсюда больше не использовать: у старых игроков могли остаться ссылки в логах.
//   sxf — «Семья шпиона», убран 05.11.2026
export const RETIRED = [{ id: 'sxf', name: 'Семья шпиона' }];

// Эксклюзивная карта за 25 приглашённых друзей. В крутки не попадает.
// boost — множитель Красоты, а от неё — всех статов, силы в бою и рейтинга подбора (beauty в server/cards.js):
// Основательница на 10% сильнее обычной Mythic того же уровня и звёзд (16.11.2026, хозяин игры: «статы ей чуть больше
// обычного мифика»). Поменял boost — рейтинг подбора у всех пересчитается при запуске (подпись mpow_sig в arena.js).
export const SPECIAL = [
  { id: 'founder', name: 'Основательница', verse: 'special', rarity: 'mythic', style: 'cute', role: 'star', boost: 1.1 },
  // Новогодняя Основательница (14.12.2026, хозяин игры: «анимированный арт новогодней основательницы это будет отдельная карта в версе
  // особые у нее будет +15% силы от обычного мифика у нее будет особое градиентово голубое новогоднее свечение вокруг карты а не красное
  // как у мифика и получить ее можно будет пройдя весь ивент что будет очень сложно или выбив в рулетке подарков»): путь
  // Основательницы или рулетка подарков (config.js NEWYEAR, game/newyear.js); в крутки не попадает; glow — голубое свечение вместо
  // свечения редкости (клиент), на время ивента — способность капитана (NEWYEAR.captain). Арт — public/cards/founder-ny.webp + .mp4
  { id: 'founder-ny', name: 'Новогодняя Основательница', verse: 'special', rarity: 'mythic', style: 'cute', role: 'muse', boost: 1.15, glow: 'ice' },
];

export const SPECIAL_VERSE = { id: 'special', name: 'Особые', color: '#e05fa0' };
