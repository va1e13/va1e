import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Игрок хранится одной строкой: часть полей колонками (по ним ищем и сортируем),
// всё остальное — JSON в data. Для MVP этого хватает с запасом.
export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      nick TEXT UNIQUE COLLATE NOCASE,
      created_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      trophies INTEGER NOT NULL DEFAULT 0,
      power INTEGER NOT NULL DEFAULT 0,
      referrer_id INTEGER,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS users_trophies ON users(trophies);
    CREATE INDEX IF NOT EXISTS users_referrer ON users(referrer_id);
    CREATE TABLE IF NOT EXISTS battles (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state TEXT NOT NULL,
      meta TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS battles_user ON battles(user_id, status);
    CREATE TABLE IF NOT EXISTS purchases (
      charge_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      pack TEXT NOT NULL,
      stars INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      iskry INTEGER,
      refunded_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

    -- Фаза 2: друзья хранятся в обе стороны (a → b и b → a)
    CREATE TABLE IF NOT EXISTS friends (a INTEGER NOT NULL, b INTEGER NOT NULL, since INTEGER NOT NULL, PRIMARY KEY (a, b));
    CREATE TABLE IF NOT EXISTS friend_requests (from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (from_id, to_id));
    CREATE INDEX IF NOT EXISTS friend_requests_to ON friend_requests(to_id);
    CREATE TABLE IF NOT EXISTS gifts (from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, day TEXT NOT NULL, claimed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (from_id, to_id, day));
    CREATE INDEX IF NOT EXISTS gifts_to ON gifts(to_id, claimed);
    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL, to_id INTEGER NOT NULL,
      give TEXT NOT NULL, want TEXT NOT NULL, rarity TEXT NOT NULL,
      status TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS trades_to ON trades(to_id, status);
    CREATE INDEX IF NOT EXISTS trades_from ON trades(from_id, status);
    CREATE TABLE IF NOT EXISTS likes (from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (from_id, to_id, day));
    CREATE INDEX IF NOT EXISTS likes_to ON likes(to_id, day);
  `);
  // «Лидеры» (18.11.2026, game/social.js): лучший результат дня против босса дня (выше ступень, при равной — меньше ходов) и
  // победы на арене за неделю — пишутся в итоге боя (arena.js finishBattle); старые дни и недели убирает lbPrune
  db.exec(`
    CREATE TABLE IF NOT EXISTS lb_boss (day TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), step INTEGER NOT NULL,
      turns INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (day, user_id));
    CREATE INDEX IF NOT EXISTS lb_boss_rank ON lb_boss(day, step DESC, turns, at);
    CREATE TABLE IF NOT EXISTS lb_week (week TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), wins INTEGER NOT NULL,
      at INTEGER NOT NULL, PRIMARY KEY (week, user_id));
    CREATE INDEX IF NOT EXISTS lb_week_rank ON lb_week(week, wins DESC, at);
  `);
  // «Лидеры» → «Бездна» (03.12.2026, game/abyss.js): звёзды недели; при равных выше тот, кто набрал раньше
  db.exec(`
    CREATE TABLE IF NOT EXISTS lb_abyss (week TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), stars INTEGER NOT NULL,
      at INTEGER NOT NULL, PRIMARY KEY (week, user_id));
    CREATE INDEX IF NOT EXISTS lb_abyss_rank ON lb_abyss(week, stars DESC, at);
  `);
  // Фаза 3, живой бой с другом (game/duel.js): вторая сторона боя — opp_id (к старой базе столбец добавляется),
  // вызовы — duel_invites (один исходящий на игрока; status: wait → declined, пока вызвавший не увидит отказ).
  if (!db.prepare('PRAGMA table_info(battles)').all().some((c) => c.name === 'opp_id')) db.exec('ALTER TABLE battles ADD COLUMN opp_id INTEGER');
  // Рейтинг подбора соперника (config.js, MATCH_RATING; 08.11.2026): к старой базе столбец добавляется, у старых игроков
  // он 0 до пересчёта при запуске сервера (arena.js, backfillMatchRating).
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'mpow')) db.exec('ALTER TABLE users ADD COLUMN mpow INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE INDEX IF NOT EXISTS users_mpow ON users(mpow)');
  db.exec(`
    CREATE INDEX IF NOT EXISTS battles_opp ON battles(opp_id, status);
    CREATE TABLE IF NOT EXISTS duel_invites (from_id INTEGER PRIMARY KEY, to_id INTEGER NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'wait');
    CREATE INDEX IF NOT EXISTS duel_invites_to ON duel_invites(to_id);
  `);
  // Гильдии (14.11.2026, game/guild.js, docs/gildii.md). guilds — строка на гильдию: name_key — имя без регистра (одно
  // на игру), emblem — «форма:цвет», entry — open / request / closed, xp и level — прокачка, data — JSON (журнал).
  // guild_members — игрок состоит не больше чем в одной гильдии (user_id — ключ); role — leader / deputy / member;
  // xp — его вклад всего, wxp — за неделю week. guild_requests — заявки на вступление. Связи — внешние ключи.
  db.exec(`
    CREATE TABLE IF NOT EXISTS guilds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE,
      emblem TEXT NOT NULL,
      about TEXT NOT NULL DEFAULT '',
      entry TEXT NOT NULL DEFAULT 'open',
      min_trophies INTEGER NOT NULL DEFAULT 0,
      leader_id INTEGER NOT NULL REFERENCES users(id),
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      data TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS guild_members (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      guild_id INTEGER NOT NULL REFERENCES guilds(id),
      role TEXT NOT NULL DEFAULT 'member',
      joined_at INTEGER NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      week TEXT NOT NULL DEFAULT '',
      wxp INTEGER NOT NULL DEFAULT 0,
      chat_seen INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS guild_members_guild ON guild_members(guild_id);
    CREATE TABLE IF NOT EXISTS guild_requests (
      guild_id INTEGER NOT NULL REFERENCES guilds(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      created_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS guild_requests_user ON guild_requests(user_id);
    CREATE TABLE IF NOT EXISTS guild_chat (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id INTEGER NOT NULL REFERENCES guilds(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      at INTEGER NOT NULL,
      text TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS guild_chat_guild ON guild_chat(guild_id, id);
    CREATE TABLE IF NOT EXISTS world_chat (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED,
      at INTEGER NOT NULL,
      text TEXT NOT NULL,
      client_key TEXT NOT NULL,
      UNIQUE (user_id, client_key)
    );
  `);
  // Чат гильдии: guild_chat — сообщения (номер растёт по всей игре), guild_members.chat_seen — номер последнего
  // сообщения, которое участник видел (по нему считается «непрочитанных»); к базе без столбца он добавляется.
  if (!db.prepare('PRAGMA table_info(guild_members)').all().some((c) => c.name === 'chat_seen')) db.exec('ALTER TABLE guild_members ADD COLUMN chat_seen INTEGER NOT NULL DEFAULT 0');
  // muted_until — до какого времени участнику нельзя писать в чат гильдии (19.11.2026: глава и заместители заглушают на
  // GUILD.chat.muteHours часов; 0 — можно)
  if (!db.prepare('PRAGMA table_info(guild_members)').all().some((c) => c.name === 'muted_until')) db.exec('ALTER TABLE guild_members ADD COLUMN muted_until INTEGER NOT NULL DEFAULT 0');
  // Общий чат: reply_to — номер сообщения, на которое это ответ (20.11.2026, хозяин игры: «чтоб можно было отвечать на
  // сообщения»). Без внешнего ключа: старые сообщения стираются (в ленте — последние GUILD.chat.keep), а ответ остаётся
  // и показывает «Сообщение удалено» (game/chat.js worldFeed).
  if (!db.prepare('PRAGMA table_info(world_chat)').all().some((c) => c.name === 'reply_to')) db.exec('ALTER TABLE world_chat ADD COLUMN reply_to INTEGER');
  // room — комната общего чата: 'ru' или 'en' (20.11.2026, хозяин игры: «сделай тут значок ру флага и сша для анг чата»);
  // прежние сообщения остаются в русской
  if (!db.prepare('PRAGMA table_info(world_chat)').all().some((c) => c.name === 'room')) db.exec("ALTER TABLE world_chat ADD COLUMN room TEXT NOT NULL DEFAULT 'ru'");
  db.exec('CREATE INDEX IF NOT EXISTS world_chat_room ON world_chat(room, id)');
  // Гильдии, часть «б» (15.11.2026, docs/gildii.md §5–8). guild_ads — доска обмена: «отдам осколок give, хочу осколок
  // want» (одной редкости). guild_duels — доска вызовов на дружеский бой: один вызов на игрока (from_id), mode и rule,
  // seats — JSON { a: [id…], b: [id…] } (кто уже встал в бой 2 на 2; в остальных режимах a — тот, кто позвал),
  // touched — от него идёт ожидание. У боя 2 на 2 четыре игрока: к battles добавляются ally_id (второй игрок стороны A)
  // и opp2_id (второй стороны B) — по ним бой находится у всех четверых (loadBattle в arena.js).
  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id INTEGER NOT NULL REFERENCES guilds(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      give TEXT NOT NULL, want TEXT NOT NULL, rarity TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS guild_ads_guild ON guild_ads(guild_id);
    CREATE INDEX IF NOT EXISTS guild_ads_user ON guild_ads(user_id);
    CREATE TABLE IF NOT EXISTS guild_duels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id INTEGER NOT NULL REFERENCES guilds(id),
      from_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
      mode TEXT NOT NULL, rule TEXT NOT NULL DEFAULT '',
      seats TEXT NOT NULL,
      created_at INTEGER NOT NULL, touched INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS guild_duels_guild ON guild_duels(guild_id);
  `);
  // opts — объявление «хочу want — отдам одну из этих на выбор» (28.11.2026): JSON-список предложенных тянок, первая из них
  // лежит и в give (старый клиент видит и берёт её). У объявлений до 28.11.2026 — NULL: предложена одна, give
  if (!db.prepare('PRAGMA table_info(guild_ads)').all().some((c) => c.name === 'opts')) db.exec('ALTER TABLE guild_ads ADD COLUMN opts TEXT');
  {
    const cols = db.prepare('PRAGMA table_info(battles)').all().map((c) => c.name);
    for (const c of ['ally_id', 'opp2_id']) if (!cols.includes(c)) db.exec(`ALTER TABLE battles ADD COLUMN ${c} INTEGER`);
    db.exec('CREATE INDEX IF NOT EXISTS battles_ally ON battles(ally_id, status); CREATE INDEX IF NOT EXISTS battles_opp2 ON battles(opp2_id, status);');
  }
  // Чат гильдии, часть «б» (15.11.2026): в ленте не только текст. kind — '' (текст), 'st' (стикер: в text — id эмоции
  // EMOTES) или 'duel' (карточка вызова на дружеский бой: data — JSON с номером вызова, режимом и тем, что с ним стало;
  // upd — номер последнего изменения карточки из общего счётчика meta chat_upd: по нему клиент забирает изменившиеся).
  // Вызов помнит свою карточку — guild_duels.msg_id.
  {
    const cols = db.prepare('PRAGMA table_info(guild_chat)').all().map((c) => c.name);
    if (!cols.includes('kind')) db.exec("ALTER TABLE guild_chat ADD COLUMN kind TEXT NOT NULL DEFAULT ''");
    if (!cols.includes('data')) db.exec('ALTER TABLE guild_chat ADD COLUMN data TEXT');
    if (!cols.includes('upd')) db.exec('ALTER TABLE guild_chat ADD COLUMN upd INTEGER NOT NULL DEFAULT 0');
    // reply_to — номер сообщения, на которое это ответ (28.11.2026, ответы в чате гильдии — как в общем чате). Без внешнего
    // ключа: исходное стирается (сутки, предел по числу, «Удалить»), а ответ остаётся — в ленте у него «Сообщение удалено»
    if (!cols.includes('reply_to')) db.exec('ALTER TABLE guild_chat ADD COLUMN reply_to INTEGER');
    db.exec('CREATE INDEX IF NOT EXISTS guild_chat_upd ON guild_chat(guild_id, upd)');
    if (!db.prepare('PRAGMA table_info(guild_duels)').all().some((c) => c.name === 'msg_id')) db.exec('ALTER TABLE guild_duels ADD COLUMN msg_id INTEGER');
    // режим «Выбор карт» (16.11.2026): пока двое выбирают карты, вызов остаётся в таблице, а в data — JSON выбора
    // (что предложено и что уже выбрано; guild-duel.js draftOf). У остальных вызовов data пуст.
    if (!db.prepare('PRAGMA table_info(guild_duels)').all().some((c) => c.name === 'data')) db.exec('ALTER TABLE guild_duels ADD COLUMN data TEXT');
    // личный вызов (19.11.2026, «Состав», вторая пачка): кому — to_id; принять может только он. У открытых вызовов — NULL
    if (!db.prepare('PRAGMA table_info(guild_duels)').all().some((c) => c.name === 'to_id')) db.exec('ALTER TABLE guild_duels ADD COLUMN to_id INTEGER');
    // заявка с сообщением главе (19.11.2026): пара слов от вступающего, уже почищенная (guild.js cleanNote)
    if (!db.prepare('PRAGMA table_info(guild_requests)').all().some((c) => c.name === 'note')) db.exec("ALTER TABLE guild_requests ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  }
  // Гильдии, часть «г» (15.11.2026, docs/gildii.md §4 и §9).
  // Недельный сундук: у гильдии — week / wpts (ключ текущей недели и очки за неё) и pweek / pwpts (прошлая неделя);
  // у участника — так же week / wxp (были с части «а») и pweek / pwxp, chest_week — за какую неделю сундук уже открыт.
  // Прошлая неделя хранится, пока идёт текущая: сундук забирают руками (game/guild-loot.js).
  // guild_wars — битвы гильдий: slot — номер окна расписания (0 — битва вне расписания: тест из админки), a_id и
  // b_id — гильдии (b_id NULL — гильдия ботов; ссылок на guilds нет: гильдию могут распустить, битва остаётся),
  // data — JSON: составы сторон на момент начала, атаки, план атак ботов, итог, кто забрал награду.
  {
    const gc = db.prepare('PRAGMA table_info(guilds)').all().map((c) => c.name);
    if (!gc.includes('week')) db.exec("ALTER TABLE guilds ADD COLUMN week TEXT NOT NULL DEFAULT ''");
    if (!gc.includes('wpts')) db.exec('ALTER TABLE guilds ADD COLUMN wpts INTEGER NOT NULL DEFAULT 0');
    if (!gc.includes('pweek')) db.exec("ALTER TABLE guilds ADD COLUMN pweek TEXT NOT NULL DEFAULT ''");
    if (!gc.includes('pwpts')) db.exec('ALTER TABLE guilds ADD COLUMN pwpts INTEGER NOT NULL DEFAULT 0');
    const mc = db.prepare('PRAGMA table_info(guild_members)').all().map((c) => c.name);
    if (!mc.includes('pweek')) db.exec("ALTER TABLE guild_members ADD COLUMN pweek TEXT NOT NULL DEFAULT ''");
    if (!mc.includes('pwxp')) db.exec('ALTER TABLE guild_members ADD COLUMN pwxp INTEGER NOT NULL DEFAULT 0');
    if (!mc.includes('chest_week')) db.exec("ALTER TABLE guild_members ADD COLUMN chest_week TEXT NOT NULL DEFAULT ''");
    db.exec(`
      CREATE TABLE IF NOT EXISTS guild_wars (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slot INTEGER NOT NULL DEFAULT 0,
        a_id INTEGER NOT NULL,
        b_id INTEGER,
        starts_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS guild_wars_a ON guild_wars(a_id, starts_at);
      CREATE INDEX IF NOT EXISTS guild_wars_b ON guild_wars(b_id, starts_at);
      CREATE INDEX IF NOT EXISTS guild_wars_live ON guild_wars(status, ends_at);
    `);
  }
  // Платежи (09.11.2026). purchases — строка на платёж Telegram: выдача идемпотентна по charge_id, iskry — сколько искр
  // дала покупка (столько снимет возврат), refunded_at — когда вернули звёзды. transactions — журнал всех движений звёзд
  // (game/payments.js logTransaction): id, user_id, услуга (service — набор из STARS_PACKS), дата, вид (payment — оплата,
  // renewal — продление подписки, refund — возврат, test — тестовая покупка), звёзды (возврат — с минусом), платёж
  // и что выдано или снято. Связи — внешние ключи, проверку включает PRAGMA foreign_keys в конце openDb: игрок → users,
  // платёж → purchases. Старая purchases (без связи и без iskry / refunded_at) пересобирается с теми же строками.
  if (!db.prepare('PRAGMA foreign_key_list(purchases)').all().length) {
    const cols = db.prepare('PRAGMA table_info(purchases)').all().map((c) => c.name);
    const col = (c) => (cols.includes(c) ? c : 'NULL');
    tx(db, () => db.exec(`
      CREATE TABLE purchases_new (
        charge_id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        pack TEXT NOT NULL,
        stars INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        iskry INTEGER,
        refunded_at INTEGER
      );
      INSERT INTO purchases_new (charge_id, user_id, pack, stars, created_at, iskry, refunded_at)
        SELECT charge_id, user_id, pack, stars, created_at, ${col('iskry')}, ${col('refunded_at')} FROM purchases;
      DROP TABLE purchases;
      ALTER TABLE purchases_new RENAME TO purchases;
    `));
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS purchases_user ON purchases(user_id, created_at);
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      service TEXT NOT NULL,
      date INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('payment', 'renewal', 'refund', 'test')),
      stars INTEGER NOT NULL,
      charge_id TEXT REFERENCES purchases(charge_id),
      details TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS transactions_charge ON transactions(charge_id, kind);
    CREATE INDEX IF NOT EXISTS transactions_user ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS transactions_date ON transactions(date);
    -- перенос покупок, которых ещё нет в журнале: оплата (dev-… — тестовая) и возврат, если был. Только у покупок без
    -- единой записи в журнале (20.11.2026): уникальный ключ — платёж и вид, и покупка, записанная продлением (renewal)
    -- или тестовой оплатой деньгами (test, game/money.js), при каждом запуске получала вторую строку «оплата» без суммы
    INSERT OR IGNORE INTO transactions (user_id, service, date, kind, stars, charge_id)
      SELECT user_id, pack, created_at, CASE WHEN charge_id LIKE 'dev-%' THEN 'test' ELSE 'payment' END, stars, charge_id
      FROM purchases WHERE user_id IN (SELECT id FROM users)
        AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.charge_id = purchases.charge_id);
    INSERT OR IGNORE INTO transactions (user_id, service, date, kind, stars, charge_id)
      SELECT user_id, pack, refunded_at, 'refund', -stars, charge_id
      FROM purchases WHERE refunded_at IS NOT NULL AND user_id IN (SELECT id FROM users);
  `);
  // Подарки за звёзды (20.11.2026, game/payments.js grantGift): платит user_id, набор уходит письмом игроку gift_to
  // (gift_mail — номер письма в mail: по нему возврат звёзд узнаёт, забран ли подарок); в журнале — тоже gift_to.
  // Поиск получателя по @нику в Telegram — индекс по выражению (без него каждый поиск читал бы JSON всех игроков).
  {
    const pc = db.prepare('PRAGMA table_info(purchases)').all().map((c) => c.name);
    if (!pc.includes('gift_to')) db.exec('ALTER TABLE purchases ADD COLUMN gift_to INTEGER REFERENCES users(id)');
    if (!pc.includes('gift_mail')) db.exec('ALTER TABLE purchases ADD COLUMN gift_mail INTEGER');
    if (!db.prepare('PRAGMA table_info(transactions)').all().some((c) => c.name === 'gift_to')) db.exec('ALTER TABLE transactions ADD COLUMN gift_to INTEGER REFERENCES users(id)');
    db.exec(`CREATE INDEX IF NOT EXISTS purchases_gift ON purchases(gift_to) WHERE gift_to IS NOT NULL;
      CREATE INDEX IF NOT EXISTS users_tgname ON users(lower(json_extract(data, '$.tg.username')));`);
  }
  // Оплата деньгами (20.11.2026, game/money.js): ЮKassa (рубли: СБП и карты РФ) и lava.top (доллары: PayPal и карты
  // Visa / Mastercard). pay_orders — заказ игрока: что, кому (gift_to — подарок), у кого (provider), каким способом (via:
  // card / paypal у lava.top), сумма в копейках или центах (amount) и валюта, номер платежа у провайдера (ext_id: id
  // платежа ЮKassa / контракта lava.top), ссылка на оплату, почта для чека, состояние (new → pending → paid; failed —
  // не прошла, conflict — деньги пришли, а набор уже нельзя выдать, mismatch — сумма не та, refunded — деньги вернули).
  // Выдача — тем же путём, что за звёзды (payments.js grantPack / grantGift), платёж в purchases и transactions — с
  // charge_id «yk:<id платежа>» / «lava:<id контракта>», stars = 0, сумма и валюта — в amount / currency.
  {
    const pc = db.prepare('PRAGMA table_info(purchases)').all().map((c) => c.name);
    if (!pc.includes('provider')) db.exec('ALTER TABLE purchases ADD COLUMN provider TEXT');
    if (!pc.includes('amount')) db.exec('ALTER TABLE purchases ADD COLUMN amount INTEGER');
    if (!pc.includes('currency')) db.exec('ALTER TABLE purchases ADD COLUMN currency TEXT');
    // акция-конструктор (10.12.2026, game/deal-parts.js): какие части набора куплены — id через точку («m.i»); у прочих покупок пусто
    if (!pc.includes('parts')) db.exec('ALTER TABLE purchases ADD COLUMN parts TEXT');
    const tc = db.prepare('PRAGMA table_info(transactions)').all().map((c) => c.name);
    if (!tc.includes('amount')) db.exec('ALTER TABLE transactions ADD COLUMN amount INTEGER');
    if (!tc.includes('currency')) db.exec('ALTER TABLE transactions ADD COLUMN currency TEXT');
    db.exec(`
      CREATE TABLE IF NOT EXISTS pay_orders (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        pack TEXT NOT NULL,
        gift_to INTEGER REFERENCES users(id),
        provider TEXT NOT NULL,
        via TEXT,
        amount INTEGER NOT NULL,
        currency TEXT NOT NULL,
        ext_id TEXT,
        url TEXT,
        email TEXT,
        lang TEXT,
        status TEXT NOT NULL,
        error TEXT,
        test INTEGER,
        created_at INTEGER NOT NULL,
        checked_at INTEGER,
        paid_at INTEGER
      );
      CREATE UNIQUE INDEX IF NOT EXISTS pay_orders_ext ON pay_orders(provider, ext_id) WHERE ext_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS pay_orders_user ON pay_orders(user_id, created_at);
    `);
    // заказ акции-конструктора: какие части оставлены (так же, как в purchases.parts)
    if (!db.prepare('PRAGMA table_info(pay_orders)').all().some((c) => c.name === 'parts')) db.exec('ALTER TABLE pay_orders ADD COLUMN parts TEXT');
  }
  // Ошибки у игроков (09.11.2026, game/errors.js): строка — игрок × вид ошибки, n — сколько раз; хранится 14 дней.
  db.exec(`
    CREATE TABLE IF NOT EXISTS client_errors (
      user_id INTEGER NOT NULL, sig TEXT NOT NULL, kind TEXT NOT NULL, first_at INTEGER NOT NULL, at INTEGER NOT NULL,
      n INTEGER NOT NULL DEFAULT 1, msg TEXT NOT NULL, src TEXT, stack TEXT, place TEXT, ua TEXT, tg TEXT, ver TEXT,
      PRIMARY KEY (user_id, sig)
    );
    CREATE INDEX IF NOT EXISTS client_errors_at ON client_errors(at);
  `);
  // Аналитика (09.11.2026, game/analytics.js): дни, когда игрок заходил, и первые шаги новичка (воронка).
  db.exec(`
    CREATE TABLE IF NOT EXISTS activity (user_id INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (user_id, day)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS activity_day ON activity(day);
    CREATE TABLE IF NOT EXISTS milestones (user_id INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, kind)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS users_created ON users(created_at);
  `);
  // Рекламные ссылки (24.11.2026, game/analytics.js adStart / adJoin / adStats): ad_starts — нажатия «Старт» по ссылке
  // t.me/<бот>?start=ad_<код> (и входы в игру со startapp=ad_<код>): строка на код и игрока, n — сколько раз нажимал,
  // was_player — был ли он уже в игре при первом нажатии; ad_players — новые игроки и код, по которому пришли.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ad_starts (code TEXT NOT NULL, user_id INTEGER NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL,
      n INTEGER NOT NULL DEFAULT 1, was_player INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (code, user_id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS ad_players (user_id INTEGER PRIMARY KEY, code TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS ad_players_code ON ad_players(code);
    CREATE INDEX IF NOT EXISTS ad_starts_user ON ad_starts(user_id);
  `);
  // История круток (16.11.2026, game/pulls.js): последние 100 круток игрока — что выпало, когда и с какого пака; seq — место
  // в десятке. Осколки из сундуков сюда не идут: только крутки за билеты, искры и бесплатная.
  db.exec(`
    CREATE TABLE IF NOT EXISTS pulls (user_id INTEGER NOT NULL, at INTEGER NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL, verse TEXT,
      card TEXT NOT NULL, rarity TEXT NOT NULL, shards INTEGER NOT NULL, unlocked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, at, seq)) WITHOUT ROWID;
  `);
  // Почта (17.11.2026, game/mail.js): mail — письма админов (to_id NULL — всем; new_too — и тем, кто придёт, пока письмо
  // действует; reward — JSON награды), mail_state — что игрок прочитал и забрал.
  db.exec(`
    CREATE TABLE IF NOT EXISTS mail (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      to_id INTEGER REFERENCES users(id),
      title TEXT NOT NULL, body TEXT NOT NULL, title_en TEXT, body_en TEXT, reward TEXT,
      from_id INTEGER NOT NULL, from_nick TEXT,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, new_too INTEGER NOT NULL DEFAULT 0, revoked_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS mail_to ON mail(to_id, expires_at);
    CREATE TABLE IF NOT EXISTS mail_state (
      user_id INTEGER NOT NULL REFERENCES users(id),
      mail_id INTEGER NOT NULL REFERENCES mail(id),
      read_at INTEGER, claimed_at INTEGER,
      PRIMARY KEY (user_id, mail_id)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS mail_state_mail ON mail_state(mail_id);
  `);
  // Приглашения в гильдию (22.11.2026, game/guild-invite.js): у письма — kind, что это за письмо ('' — обычное или подарок,
  // 'ginv' — приглашение; к старой базе столбец добавляется). guild_invites — строка на приглашение: из какой гильдии
  // (guild_id — без внешнего ключа: гильдию могут распустить, а письмо покажет «гильдии больше нет»; её имя и значок на
  // момент приглашения — g_name, g_emblem), кого (user_id), кто позвал (from_id, его роль — role), письмо (mail_id), когда,
  // ответ (answer: join — вступил, no — отказался, renew — заменено новым приглашением той же гильдии, письмо отозвано).
  if (!db.prepare('PRAGMA table_info(mail)').all().some((c) => c.name === 'kind')) db.exec("ALTER TABLE mail ADD COLUMN kind TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      from_id INTEGER NOT NULL REFERENCES users(id),
      role TEXT NOT NULL,
      g_name TEXT NOT NULL, g_emblem TEXT NOT NULL,
      mail_id INTEGER NOT NULL REFERENCES mail(id),
      created_at INTEGER NOT NULL,
      answered_at INTEGER,
      answer TEXT
    );
    CREATE INDEX IF NOT EXISTS guild_invites_user ON guild_invites(user_id, created_at);
    CREATE INDEX IF NOT EXISTS guild_invites_pair ON guild_invites(guild_id, user_id);
    CREATE INDEX IF NOT EXISTS guild_invites_day ON guild_invites(guild_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS guild_invites_mail ON guild_invites(mail_id);
  `);
  // Убранные иллюстрированные аватары заменяем открытой картой игрока.
  tx(db, () => {
    const rows = db.prepare("SELECT id, data FROM users WHERE json_extract(data, '$.profile.avatar') GLOB 'look-*'").all();
    const update = db.prepare('UPDATE users SET data = ? WHERE id = ?');
    for (const row of rows) {
      const data = JSON.parse(row.data);
      const candidates = [...(data.team?.ids || []), ...Object.keys(data.cards || {})];
      data.profile.avatar = candidates.find((id) => data.cards[id]?.u) || null;
      update.run(JSON.stringify(data), row.id);
    }
  });
  db.exec('PRAGMA foreign_keys = ON'); // связи transactions / purchases → users, purchases (вне транзакции — иначе не включится)
  return db;
}

export function getMeta(db, k) {
  return db.prepare('SELECT v FROM meta WHERE k = ?').get(k)?.v ?? null;
}
export function setMeta(db, k, v) {
  db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, String(v));
}

// Запросы игрока подготовлены один раз на базу (prepare на каждый запрос заметно стоил: игрок читается и пишется в
// каждом запросе игры).
const USER_SQL = new WeakMap();
function userSql(db) {
  let s = USER_SQL.get(db);
  if (!s) {
    s = {
      load: db.prepare('SELECT * FROM users WHERE id = ?'),
      save: db.prepare(`INSERT INTO users (id, nick, created_at, last_seen, trophies, power, mpow, referrer_id, data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET nick = excluded.nick, last_seen = excluded.last_seen,
          trophies = excluded.trophies, power = excluded.power, mpow = excluded.mpow, referrer_id = excluded.referrer_id, data = excluded.data`),
    };
    USER_SQL.set(db, s);
  }
  return s;
}
// Каким игрок был в базе, когда его прочитал loadUser (строка data и столбцы): saveUser не переписывает строку, в которой
// ничего не поменялось (24.11.2026, нагрузочная проверка: опрос duel/inbox раз в 4 с у каждого игрока онлайн писал
// профиль целиком на каждый запрос). Объект, прочитанный не через loadUser (новый игрок, копия), пишется всегда.
const SNAP = new WeakMap();
const cols = (nick, lastSeen, trophies, power, mpow, referrerId) => `${nick ?? ''}|${lastSeen}|${trophies}|${power}|${mpow || 0}|${referrerId ?? ''}`;

export function loadUser(db, id) {
  const row = userSql(db).load.get(id);
  if (!row) return null;
  const u = { id: row.id, nick: row.nick, createdAt: row.created_at, lastSeen: row.last_seen,
    trophies: row.trophies, power: row.power, mpow: row.mpow, referrerId: row.referrer_id, ...JSON.parse(row.data) };
  SNAP.set(u, { data: row.data, cols: cols(row.nick, row.last_seen, row.trophies, row.power, row.mpow, row.referrer_id) });
  return u;
}

export function saveUser(db, u) {
  const { id, nick, createdAt, lastSeen, trophies, power, mpow, referrerId, ...data } = u;
  const json = JSON.stringify(data), c = cols(nick, lastSeen, trophies, power, mpow, referrerId);
  const was = SNAP.get(u);
  if (was && was.data === json && was.cols === c) return; // как в базе — не пишем
  userSql(db).save.run(id, nick, createdAt, lastSeen, trophies, power, mpow || 0, referrerId ?? null, json);
  SNAP.set(u, { data: json, cols: c });
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
