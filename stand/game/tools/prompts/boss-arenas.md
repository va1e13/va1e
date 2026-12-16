# Арены боссов в Испытаниях

15.11.2026, хозяин игры: «давай теперь каждому боссу сделаем свой фон для сражения с ним в нашем стиле, опять же не иишно, с отсылкой на босса». В Испытании бой идёт не на арене острова игрока, а на арене босса: `public/battle/boss-<id>.webp` (1024×1536), подиум под картами `boss-<id>-base.webp` (480×117, с прозрачностью) и живой ролик `boss-<id>.mp4` (1024×1536, 30 к/с). Код — `bossStageOf`, `BOSS_AMB` и `battleStage` в app.js (арена грузится заранее, когда открыт лист Испытаний), `BOSS_STAGES` в fx.js, правила `#battle[data-stage="boss-<id>"]` в battle.css, эффект на ход — `stageTurn` в battle-fx.js. Посмотреть: `?scene=bosses` — боссы по кругу, каждый на своей арене со своим приёмом.

## Первая попытка забракована

Первые арены (`scenes/bossarena/prompts.py` у Claude) рисовались по заставке босса и двум аренам островов — и вышли той же сценой, что заставка: птичья клетка над Дресс-Розой, Цукуёми, Лас Ночес, храм Сукуны… Хозяин игры: «да хуйня арены, он рисует такие же, как и обложки фоны боссов». Вторая попытка (`prompts2.py`): у каждого босса **другое** узнаваемое место боя из его аниме, не то, что на заставке, а образцы — только арены островов (раскладка, свет, натуральные краски и рисовка), заставку генератору не показывать.

| Босс | Место | Эффект на ход |
| --- | --- | --- |
| Дофламинго | Колизей Корриды, Дресс-Роза (Ван-Пис): герб с перечёркнутой улыбкой, флаги, подсолнухи | розовые перья и лепестки подсолнухов |
| Итачи | квартал клана Утиха ночью (Наруто): храм Нака, веер Утиха на дверях и заборе, кунай в столбе | вороньи перья и пролёт вороны |
| Айзен | холм Сокёку в Сейрейтее днём (Блич): леса с алебардой Сокёку, город внизу, чёрные бабочки, осколки зеркала | осколки зеркала Кёка Суйгецу |
| Сукуна | внутри его расширения территории — Гробница зла (Магическая битва): храм с четырьмя рогами и пастью-входом на островке черепов, гигантские рёбра аркой, красное небо с тёмным солнцем, тёмная вода с отражением | тонкие белые разрезы Расщепления вспыхивают у краёв, над зданиями и небом |
| Мудзан | Асакуса эпохи Тайсё ночью (Клинок): башня Рёункаку, газовые фонари, горшок голубых ликорисов | лепестки голубого ликориса и блики фонарей |
| Эрен | площадь Сигансины (Атака титанов): Стена Мария с воротами, знамя «Крылья свободы», ключ на верёвке | порыв пыли и белые перья «Крыльев свободы» |
| Аки | храм Инари на закате (Человек-бензопила, Лис Аки): ряды тории, каменные лисы, катана у тории | кленовые листья |
| Гароу | поверхность Луны в космосе (Ванпанчмен: бой Сайтамы с космическим Гароу): галактики, Земля и Юпитер, парящие камни, порванный плащ героя | звёзды в космосе и лунная пыль, медленно всплывающая у краёв |
| Зереф | тронный зал империи Альварес (Хвост феи): чёрные колонны, витражи, трон, чёрная книга на аналое | искры свечей у краёв и блики витражей |

## Третий заход: Гароу и Сукуна заменены, ролики — на весь кадр

15.11.2026 ночью хозяин игры посмотрел арены в игре: «подсолнухи у дофламинго статичны и двигается другая часть отдельная, у аки движение у статуй идет, у гароу я бы в целом фулл фон поменял мб на космос с галактиками», потом «у сукуны я бы тоже фон заменил на его расширение мб».

- Гароу: вместо ринга Super Fight (ринг турнира Super Fight (Ванпанчмен): трибуны, табло без цифр, порванный плащ героя) — Луна в космосе. Заставка Гароу — разрушенный город под галактиками, поэтому арена — другое место того же боя: пол из лунной пыли, над горизонтом Земля, Юпитер, галактики и парящие камни.
- Сукуна: вместо перекрёстка Сибуи (перекрёсток Сибуи в «Инцидент в Сибуе» (Магическая битва): купол-завеса, экраны без букв, огни в углах) — его расширение. Первая заявка — храм «по мотивам»: деревянный храм вполоборота с одной огромной пастью в фасаде, бычьи рога на крыше, верёвка с бумажными лентами, курган черепов, красное небо, пол — кровавая вода («не канон расширение»); хозяин игры: «у сукуны не канон расширение сделай как в оригинале». Канон взят из вики (страница Malevolent Shrine): искажённый буддийский дзуси (похож на Тамамуси-дзуси Хорю-дзи) на основании из бычьих черепов; входов четыре, и каждый — огромная пасть с человеческими зубами и языком; в щипцах крыши ещё по два рта, клыкастые ротики в верхних углах проёмов, с четырёх углов крыши свисают человеческие черепа, из крыши растут рога, верх венчает маленький бычий череп, по углам — четыре кривых пня с ветками. Вторая заявка — храм по вики (дзуси на бычьих черепах, входы-пасти, черепа с углов крыши) посреди ночной Сибуи с порезанными домами — в ответ хозяин игры прислал картинку, какой он видит расширение: внутри него, с рёбрами, красным небом и водой: на ней храм стоял в Сибуе (расширение у Сукуны открытое, без барьера). Окончательная — по его картинке: внутри расширения, красное небо с тёмным солнцем, гигантские рёбра аркой вокруг храма, храм с четырьмя рогами, пастью-входом и маленькими зубастыми ртами, черепа с углов крыши, сухие деревья с фонариками, островок черепов и тёмная вода с отражением — пол под карты. Картинка хозяина игры — чужой фан-арт с подписью автора, образцом генератору её не давали: её вещи перечислены в заявке словами, рисовка — наша.
- Подсолнухи Дофламинго «разъезжались» не из-за заявки: Kling оживлял только середину кадра 9:16 (84% ширины арены 2:3), по бокам стояла картинка, а подсолнухи стоят как раз на стыке — внутренняя половина качалась, внешняя стояла. Теперь ролик — на весь кадр: вход Kling — арена 2:3 целиком в кадре 9:16 с чёрными полосами сверху и снизу (`kling3.py prep`, 1080×1620 на 1080×1920; в заявке сказано, что полосы стоят чёрными), полосы потом отрезаются. Полосы Kling держит (яркость в них 0–2 из 255 во всех кадрах), камера стоит (сдвиг 0,1–0,2 точки).
- Лисы Аки двигались по заявке: «красные нагрудники лис колышутся» — Kling шевелил и самих лис. Строка убрана, лисы названы каменными и неподвижными отдельной фразой; на карте движения (разброс яркости по кадрам) лисы теперь тёмные, как плиты.
- Качество — Topaz, а не 1080p у Kling («у тебя есть топаз»): после SVFI 30 к/с → Topaz Gaia HQ ×2 (1440×2560) → без полос → 1024×1536 → `motion-raw.py` по всему кадру (`kling3.py build`). У остальных шести арен ролики прежние (середина 9:16).
- Сменились картинки, подиумы и ролики — у арен боссов `?v=4` у всех трёх (battle.css, `stageLoad` в app.js, `stageLoop` в fx.js).

## Картинка

Nano Banana Pro на сайте Higgsfield (безлимит), 2:3, 2K. Образцы — две арены островов. Место в верхней трети, нижние две трети — пустой ровный пол под карты, предметы только по краям и в нижних углах. Из исходника в игру — `python tools/island-art.py stage boss-<id> <исходник>`.

Что важно в заявке: аниме и место названы по имени; знаки описаны словами (герб Донкихота — улыбка, перечёркнутая одной прямой; «Крылья свободы» — синее и белое крыло накрест); на экранах, знамёнах и вывесках — «без букв»; людей, лиц и животных нет; в конце — чего на этой арене быть не должно (у Дофламинго — ночи, нитей и клетки: иначе генератор снова рисует заставку).

### Дофламинго

Образцы: арены oasis и rookie.

```
Vertical 2:3 battle stage background for a mobile card game: the Corrida Colosseum of Dressrosa from One Piece in bright daylight, seen from inside its fighting ring. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: the curved stone wall of the ring with tall arched gates and rows of empty stone stands rising behind it; red-and-yellow Dressrosa flags and garlands of sunflowers on the walls; above the main gate a big stone emblem: a smiling face crossed out by one straight line; a bright blue Mediterranean sky with white outlined clouds. Floor: smooth golden sand of the arena with faint rake lines, a few pink feathers lying near the edges - completely empty and calm in the middle. Along the edges only: stone pillars with pots of tall sunflowers on the left and right edges; wooden weapon racks; pink feathers. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. Daylight, no night, no strings, no birdcage, no moon.
```

### Итачи

Образцы: арены sakura и rookie.

```
Vertical 2:3 battle stage background for a mobile card game: the Uchiha clan compound in the Hidden Leaf Village from Naruto on a calm night under a big full moon. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: the Naka Shrine of the Uchiha clan - a traditional wooden shrine with the red-and-white Uchiha fan crest on its doors - with low wooden clan houses on both sides, the fan crest painted on their white walls, paper lanterns. Floor: a wide stone-paved courtyard with thin grey seams between the slabs and a few fallen leaves near the edges - completely empty and calm in the middle. Along the edges only: stone lanterns and a wooden fence with the Uchiha fan crest on the left and right edges; a kunai stuck in a wooden post; a few black crow feathers. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No red sky, no crosses, no black moon - a normal calm moonlit night.
```

### Айзен

Образцы: арены rookie и oasis.

```
Vertical 2:3 battle stage background for a mobile card game: Sokyoku Hill in Seireitei from Bleach on a clear day, the execution ground where Sosuke Aizen revealed his betrayal. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: the flat top of the hill; in the background a gigantic wooden scaffold tower holding an enormous upright halberd blade (the Sokyoku); below the hill the white walls and blue-grey tiled roofs of Seireitei stretching to the horizon under a bright blue sky. Floor: a wide flat plateau of pale stone with a few thin cracks - completely empty and calm in the middle. Along the edges only: broken grey rocks and patches of dry grass on the left and right edges; two black butterflies; a few small shards of a broken mirror glinting on the ground in a bottom corner. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No desert, no white dome, no night.
```

### Сукуна

Образцы: арены neon и sakura.

```
Vertical 2:3 battle stage background for a mobile card game: the inside of Sukuna's Domain Expansion, the Malevolent Shrine (Fukuma Mizushi), from Jujutsu Kaisen, as it looks in the anime. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: in the middle stands the Malevolent Shrine on a low dark island of piled skulls and bones: a dark distorted Buddhist shrine with a sweeping temple roof whose edges are lined with rows of teeth, four huge curved horns rising from the roof (two on each side) and a small horned cattle skull on its top; its entrance is one giant open mouth with rows of big teeth and a tongue, with smaller toothed mouths on both sides of it; small human skulls hang from the corners of the roof; two bare dead trees stand beside the shrine with small paper lanterns hanging from their branches. Enormous curved rib bones rise on the left and right and arch inward around the shrine like a gigantic ribcage. A deep crimson sky with a big dark red sun disc right behind the roof. Floor: a wide, calm, dark mirror-like water of deep indigo and purple that reflects the shrine, the horns and the ribs, seen from a raised viewpoint, with soft ripples - completely empty and calm in the middle. Along the edges only: the lower ends of the giant rib bones rising out of the water along the left and right edges; a few cattle skulls and bones at the water's edge in the bottom corners. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No city, no buildings, no streets, no moon, no flames, no ropes or paper streamers, no cartoon eyes.
```

### Мудзан

Образцы: арены sakura и neon.

```
Vertical 2:3 battle stage background for a mobile card game: the Asakusa district of Tokyo in the Taisho era at night from Demon Slayer, where Tanjiro first met Muzan Kibutsuji. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: a street of wooden two-storey shops with paper lanterns and plain cloth noren curtains WITHOUT letters, western-style gas street lamps, telegraph poles, and far behind them the tall red-brick Ryounkaku tower under a full moon. Floor: a wide cobblestone street - completely empty and calm in the middle. Along the edges only: wooden carts and barrels on the left and right edges; a pot of blue spider lily flowers in a bottom corner. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No castle interior, no tatami.
```

### Эрен

Образцы: арены rookie и oasis.

```
Vertical 2:3 battle stage background for a mobile card game: the Shiganshina district inside Wall Maria from Attack on Titan on a sunny day. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: a town square surrounded by half-timbered medieval houses with red roofs; behind them the gigantic stone Wall Maria rises across the whole background with its big gate; a green banner with the Wings of Freedom emblem (one blue and one white wing, crossed) on a pole. Floor: a wide cobblestone square - completely empty and calm in the middle. Along the edges only: wooden crates, barrels and a stone well on the left and right edges; a small brass key on a string lying on a crate in a bottom corner. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No titans, no steam, no wasteland.
```

### Аки

Образцы: арены sakura и rookie.

```
Vertical 2:3 battle stage background for a mobile card game: an Inari fox shrine in Tokyo at sunset, a reference to Aki Hayakawa's Fox Devil from Chainsaw Man. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: rows of red torii gates leading to a small wooden shrine, stone fox statues with red bibs on both sides, autumn trees with orange leaves, and a few modern Tokyo apartment buildings behind the trees under a warm sunset sky. Floor: a wide stone-paved shrine courtyard with fallen orange leaves near the edges - completely empty and calm in the middle. Along the edges only: stone fox statues and stone lanterns on the left and right edges; a katana in its black sheath leaning against a torii pillar. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No snow, no night street, no guns.
```

### Гароу

Образцы: арены ice и neon.

```
Vertical 2:3 battle stage background for a mobile card game: the surface of the Moon in deep space, a reference to One Punch Man: the cosmic battle of Saitama and Garou in Cosmic Fear Mode. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: a deep space sky full of colorful spiral galaxies, purple and blue nebulae and bright stars; the blue-and-white planet Earth hangs big in the sky on one side and the striped giant planet Jupiter, smaller, on the other side; a few big grey moon boulders float in the air above the horizon. Floor: the flat grey dusty surface of the Moon seen from a raised viewpoint, soft grey moon dust; small shallow craters only near the edges, the middle is smooth and plain - completely empty and calm in the middle. Along the edges only: grey moon rocks, boulders and small craters along the left and right edges; a torn white hero cape caught on a rock in a bottom corner. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No buildings, no city, no ruins, no streetlights, no stadium, no ring - only the Moon and space.
```

### Зереф

Образцы: арены neon и ice.

```
Vertical 2:3 battle stage background for a mobile card game: the grand throne hall of the Alvarez Empire palace from Fairy Tail, the empire ruled by the black wizard Zeref. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: a vast hall with tall black columns with golden capitals, huge stained-glass windows with abstract patterns, red banners with a golden crown-like emblem WITHOUT letters, and a dark throne on high steps at the far end. Floor: a polished black marble floor with thin golden inlay lines and soft reflections - completely empty and calm in the middle. Along the edges only: golden candelabras on the left and right edges; an open black book with gold trim lying on a lectern in a bottom corner. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. No tree, no island, no meadow, no storm.
```

### Тарталья

04.12.2026 (хозяин игры: «вот босс генша, сделай фон способки и тд для него»). Образцы: арены dragon и oasis. Место — не гавань с заставки, а Золотая палата Ли Юэ (монетный двор и сокровищница, где Тарталья бьётся с Путешественником): круглая золотая дверь хранилища с ромбом Гео, красные колонны, горы моры; в конце заявки — чего быть не должно (неба, моря, воды, водоворота, дворца, луны). В игру — `python tools/island-art.py stage boss-tartaglia <исходник>` (`tartaglia` — в списке боссов `IDS`). **Ролика нет**: арена стоит картинкой (`STILL_STAGES` в fx.js убирает её из `LOOP_STAGES`), ход отмечает `stageTurn` — блики монет и золотая пыль. Ролик — Kling за кредиты, по слову хозяина игры; снимут — убрать из `STILL_STAGES`.

```
Vertical 2:3 battle stage background for a mobile card game: the great hall of the Golden House from Genshin Impact - the ancient Mora mint and treasury of Liyue, where Tartaglia (Childe) duels the Traveler - a vast indoor hall in warm golden light. References 1 and 2 are two battle stage backgrounds from the same game: copy their composition, slightly raised viewpoint, perspective, level of detail, natural colors and drawing style exactly, but draw a completely new place as described - do not copy their objects. The landmark fills the top third of the picture; the lower two thirds are one big flat EMPTY floor, completely clear and calm in the center (game cards will be placed there); decorative props stand only along the left and right edges and in the bottom corners; full-bleed picture, no vignette, no dark borders. Top third: at the far end of the hall a gigantic round golden vault door engraved with one big diamond-shaped Geo emblem, framed by tall red lacquered pillars with golden bands and carved golden brackets; golden lattice screens with geometric Liyue patterns on the back wall; heavy stacks of gold Mora coins - round gold coins with a small diamond Geo emblem in the middle - piled on both sides of the vault door; golden lanterns hanging from carved dark wooden roof beams. Floor: polished warm golden-brown stone tiles with large inlaid geometric Geo patterns and thin brass lines, a few gold Mora coins lying near the edges - completely empty and calm in the middle. Along the edges only: red lacquered pillars with golden bands on the left and right edges; bronze incense burners and open wooden chests of gold Mora; jade-green silk banners without any letters. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with straight clean architecture and consistent perspective. No people, no characters, no faces, no statues of people, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole picture is one single continuous scene. Indoors: no sky, no sea, no rain, no water, no whirlpool, no floating palace, no moon.
```

## Подиум

Отдельный предмет на ровном зелёном #00FF00 (кадр тоже 2:3: пропорции на сайте меняются только настоящим нажатием), образец — лист прежних восьми подиумов. Зелёного в самом подиуме быть не должно: фон вырезается по зелёному. В игру — `python tools/stage-base.py boss-<id> <исходник> --wide=3.4`: ключ по зелёному, обрезка по краю, вписывается в 480×117 по нижнему краю. Генератор рисует подиумы в 2–2,4 раза шире высоты, хотя в заявке «в четыре раза», и вписанные по высоте они выходили вдвое уже подиумов островов; `--wide` растягивает их в ширину (не больше чем в 1,6 раза) — в бою подиум около 110×27 точек, растяжку не видно. Бывает, генератор рисует два подиума один над другим (у Гароу) — тогда заявку повторить со словами «ровно один».

Сайт показывает в окне загрузок только недавние картинки: образец, загруженный за час до этого, к заявке уже не цеплялся, и заявки получали «NOT STARTED». Образец перед пачкой загружать заново.

```
Wide game prop sprite for a mobile card game: Reference 1 shows eight podiums from the same game: copy their drawing style, shape and proportions exactly (a flat round podium seen from the front at a low angle, about four times wider than its height, the top surface visible as a flat ellipse), but draw a NEW podium: a round low mound of smooth golden arena sand with two pink feathers and a sunflower petal lying on its edge. It is the spot where a playing card stands - nothing stands on top of it. One single object centered on a flat solid pure green (#00FF00) background, filling about 85% of the image width; the background is perfectly uniform pure green: no shadow, no glow, no gradient, no floor, no other objects. No green anywhere on the object itself. Style: clean colored manga illustration, crisp black ink outline around the whole object, flat cel colors with simple two-tone shading, fine halftone screentone dots. No text, no people.
```

У остальных та же заявка, свой предмет:

- Дофламинго: a round low mound of smooth golden arena sand with two pink feathers and a sunflower petal lying on its edge
- Итачи: a round flat slab of grey paving stone with thin seams and a small red-and-white Uchiha fan crest painted on its front edge
- Айзен: a round flat slab of pale grey stone with a few thin cracks and a small black butterfly resting on its edge
- Сукуна: a round flat slab of dark wet stone with a few small bleached bones and a little horned cattle skull lying on its edge
- Мудзан: a round low platform of grey cobblestones with a small blue spider lily flower lying on its edge
- Эрен: a round low platform of brown cobblestones with a few wisps of straw on its edge
- Аки: a round flat slab of grey shrine paving stone with a few orange autumn leaves on its edge
- Гароу: a round flat slab of grey moon rock with a few small craters on its top surface
- Зереф: a round low dais of polished black marble with thin golden inlay lines around its edge
- Тарталья: a round low dais of polished warm golden-brown stone with thin brass inlay lines around its edge and a few gold coins lying on its edge

## Ролик

Kling 4.0, **image-to-video, первый кадр — сама картинка** (середина 9:16, 1080×1920, `kling.py prep`), 720p, 5 с, 11,25 кредита. `reference-to-video`, как у арен островов, здесь не годится: он рисует сцену заново (у первой арены Итачи луна выросла, кресты встали иначе — ролик, проявляясь поверх картинки, прыгал) и двигает камеру (до 22%). Проверка камеры — `drift.py` у Claude (особые точки нижней половины против первого кадра: «стоит» — масштаб меньше 1%, сдвиг меньше 6 точек); у всех девяти — меньше 0,5 точки.

Цена первого кадра — повторы: Kling в image-to-video держит кадры «через три» (70–80 из 120 почти повторяют соседний — `cadence.py`). Поэтому дальше SVFI (повторы убираются, D3, ×8 → 192 к/с; `hq/svfi_batch.py` у Claude), из него 30 к/с, и петля в игру — `kling.py build` (`tools/motion-raw.py --region 0.078125,0,0.921875,1`: ролик целиком, по бокам картинка, стык наплывом в 12 кадров; `build2.py` делает всё это разом). Петли 0,6–1,1 МБ.

Заявка — общая (камера на штативе, свет не меняется, пол внизу пустой и стоит, без повторов кадров, петля), своё у каждого — что движется и что стоит:

**Дофламинго**

- The sunflowers in the pots at the left and right edges sway gently but clearly in the warm breeze. Each plant bends as one whole piece - the stems, the leaves and the flower heads move together from the pot up - each plant with its own rhythm; they visibly move the whole time.
- The red-and-yellow flags on top of the walls wave in the wind; the sunflower garlands on the walls sway slightly.
- Two or three small pink feathers drift slowly near the bottom corners, close to the sunflowers.
- White clouds drift slowly across the blue sky.

Стоит: The colosseum walls, the stands, the gates, the stone emblem, the weapon racks and the weapons, the pillars, the pots and the sand.

**Итачи**

- The paper lanterns sway gently and their warm light flickers softly the whole time.
- A few autumn leaves drift slowly across the edges of the courtyard.
- Thin clouds pass slowly in front of the full moon.
- The flames inside the stone lanterns flicker.

Стоит: The shrine, the houses, the fan crests, the fence, the stone lanterns, the post with the kunai and the paving stones.

**Айзен**

- The patches of dry grass at the edges sway gently but clearly in the wind; they visibly move the whole time.
- The two black butterflies flutter their wings and drift slowly.
- White clouds drift slowly across the blue sky.
- The small mirror shards on the ground glint now and then.

Стоит: The scaffold tower with the halberd, the hill, the walls and roofs of the town, the rocks and the stone plateau.

**Сукуна**

- Slow soft ripples and gentle highlights move across the dark mirror-like water the whole time; the reflection of the shrine wavers gently.
- Thin wisps of dark red mist drift slowly through the air between the giant rib bones.
- The small paper lanterns hanging from the dead trees sway slightly and their warm light flickers softly.
- A few tiny embers of red light float up slowly near the shrine.

Стоит: The shrine, its mouths, teeth and tongues (the mouths stay open and never move), its horns and skulls, the giant rib bones, the dead trees, the island of skulls and the dark red sun.

**Мудзан**

- The paper lanterns of the shops sway gently and their warm light flickers the whole time.
- The blue spider lily flowers in the pot sway gently but clearly.
- The flames of the gas street lamps flicker softly.
- Thin clouds pass slowly in front of the moon.

Стоит: The shops, the tower, the telegraph poles, the carts, the barrels and the cobblestones.

**Эрен**

- The green banner with the Wings of Freedom waves in the wind the whole time.
- Wisps of straw stir and roll slightly near the crates.
- Thin smoke rises slowly from the chimneys of the houses.
- White clouds drift slowly across the sky above the wall.

Стоит: The wall, the gate, the houses, the well, the crates, the barrels and the cobblestones.

**Аки**

- Orange autumn leaves fall slowly from the trees and drift down along the left and right edges the whole time.
- The branches and leaves of the autumn trees sway gently in the breeze.
- The flames inside the stone lanterns flicker softly.
- Clouds drift slowly across the sunset sky; the power lines sway very slightly.

Стоит: The stone fox statues are solid carved stone: their bodies, heads, ears, tails and their red bibs never move, never turn and never flutter - exactly like the torii gates, the shrine, the stone lanterns, the katana, the buildings and the paving stones, which.

**Гароу**

- The colorful spiral galaxies and nebulae swirl very slowly; the stars twinkle softly the whole time.
- The big grey boulders floating in the sky drift and turn very slowly, each with its own rhythm.
- The torn white cape on the rock flutters slightly.
- A little fine grey moon dust drifts slowly near the bottom corners.

Стоит: The planets Earth and Jupiter stay perfectly round and in the same place; the moon ground, the craters, the rocks on the ground and the horizon.

**Зереф**

- The candle flames on the golden candelabras flicker the whole time.
- The red banners sway gently.
- Dust motes float slowly in the colored light from the stained-glass windows.
- The pages of the open black book stir slightly.

Стоит: The columns, the windows, the throne, the steps, the lectern and the marble floor.
