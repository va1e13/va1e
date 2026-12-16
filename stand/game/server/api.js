// HTTP API игры. Каждый вызов: проверка входа → транзакция → действие → сохранение игрока.

import fs from 'node:fs';
import path from 'node:path';
import { CARDS, VERSE, VERSE_IDS, artInfo, activeBanners, currentBanner, stats, CARD, BOSS, bossArt } from './cards.js';
import { RARITY, STYLES, ROLES, SKILLS, AURAS, ISLANDS, TROPHIES, GACHA, BATTLE, REWARDS, XP, LEVEL_REWARDS, TITLES, SHOP, PROFILE, TUTORIAL, TRADE, FORGE, SUB, BRAG, FRIENDS, DAILY_BOX, TRANSFORM, DISTILL, GUILD, DUO, ITEMS, ABILITY, ABILITIES, ABILITY_OF, levelCost, plural, TITLE_REWARDS, REFERRAL, STARS_PACKS, ABYSS } from './config.js';
import { openDailyBox, boxesLeft, boxBonus } from './game/dailybox.js';
// новогодний ивент «12 огней» (14.12.2026): гирлянда, снежинки, Путь, рулетка, ёлка гильдии, рейд — game/newyear.js; наряды — game/skins.js
import { nyBox, nyTask, nyBrief, nyView, nySpin, nySeen, nyPost, nyGift, treeView, treeClaim, raidView, startRaid, nyTick, nyRoster } from './game/newyear.js';
import { wearSkin } from './game/skins.js';
import { TEXTS } from './notify.js';
import { loadUser, saveUser, tx, getMeta, setMeta } from './db.js';
import { verifyInitData, createInvoiceLink, botApi } from './telegram.js';
import { GameError, ensureDay, newUser, makeNick, islandGot, islandIndex, checkTitles, titleGoals, titleNeeds, grant, subActive, winsCap, chestsCap, fail, hasAutoBattle, trophiesMoved } from './game/user.js';
import { pull, freePull, freePullReadyAt } from './game/gacha.js';
import { logPulls, pullHistory } from './game/pulls.js';
import { trialsView, trialsBrief, startTrial } from './game/trials.js';
import { abyssView, abyssBrief, startAbyss, pickGift, resetRun, SEAL_MIN } from './game/abyss.js';
import { levelUp, starUp, transform, setArt, distill, distillView, sellShards, sellSpare, setTeam, setSlot, setMainSlot, slotsView, resolveClaim, claimOptions, setNick, setProfile, cardView, titleName, unlockedLooks, checkLook } from './game/progress.js';
import { SEASON_LOOKS } from '../public/cosmetics.js'; // рамки сезонов — для dev/grant { frames }
import { startBattle, battleAction, currentBattle, themeOfDay, startFriendly, battleHistory } from './game/arena.js';
import { invite as duelInvite, inviteStatus as duelStatus, cancelInvite as duelCancel, inbox as duelInbox,
  accept as duelAccept, decline as duelDecline, poll as duelPoll, emote as battleEmote, watch as watchDuel } from './game/duel.js';
import { postReq, giveReq, reqNext, reqEpicOpen } from './game/guild-req.js';
import { mailBrief, mailList, mailRead, mailClaim, mailClaimAll, adminMailSend, adminMailRevoke, adminMailView } from './game/mail.js';
import { addFriend, acceptFriend, declineFriend, removeFriend, sendGift, sendGiftAll, claimGifts, friendsView, socialBadges, likePlayer, leaderboards, playerCard, rankView } from './game/social.js';
import { tradeOptions, offerTrade, acceptTrade, declineTrade, tradesView } from './game/trade.js';
import { adsView, adOptions, postAd, dropAd, takeAd } from './game/guild-trade.js';
import { duelBoard, postDuel, joinDuel, leaveDuel, duelWait, pickDraft, duelNews, duelSeated, chatCards } from './game/guild-duel.js';
import { forgeConvert, forgeConvertMany, forgeKeep, forgeUpgrade, forgeUpgradeMany, forgeView } from './game/forge.js';
import { ensureSeason, seasonView, seasonStartView, seasonChamp, claimPass, claimPassAll, claimPassOver } from './game/season.js';
import { ROAD_TILES, roadView, claimRoad, claimRoadAll, roadFriends } from './game/road.js';
import { isOpen, openNew } from './game/opening.js';
import { claimLogin, claimTask, claimNewbie, loginView, tasksView, newbieView } from './game/rewards.js';
import { shopView, shopGift, buySlot, refreshShop, buyWeekly, buyEssence, buyTickets } from './game/shop.js';
import { packsView, checkPack, grantPack, subDaily, refundPurchase, paymentsReport, checkGift, grantGift, giftPacksView, giftWho, giftNotice, dealText, starterText, dealsOn } from './game/payments.js';
import { grantLooks, emoDeckOf } from './game/looks.js';
import { makePay, cleanEmail } from './game/money.js';
import { attachReferrer, resolveRef, inviteeGift, processInviter, checkActivation, refView, isFounders, INVITE_IMAGE, INVITE_IMAGE_EN, inviteMessage } from './game/referral.js';
import { gameUrl } from './welcome.js';
import { ADMIN_KINDS, isAdminId, adminFind, adminGrant, adminSetLevel, adminPlayer, adminLog, logGrant, betaView, betaAdd, betaRemove, betaOpen, adPost, adPlayers } from './game/admin-panel.js';
import { BETA_KEYS, hasFeature } from './game/beta.js';
import { wearItem, takeOffItem, sewItems, itemsView } from './game/items.js';
import { reportError, errorGroups, supportLink } from './game/errors.js';
import { trackDay, milestone, statsView, adJoin, adOpen, adStats } from './game/analytics.js';
import { tr } from './i18n.js';
import { worldLatest, worldNews, worldFeed, worldSay, worldUnsay } from './game/chat.js';
import { promoGift } from './game/promo.js';
import { channelNeed, channelCheck, channelUrl } from './game/channel.js';
import { alert as ownerAlert, escHtml } from './alerts.js';
import { guildView, guildBrief, listGuilds, guildCard, createGuild, joinGuild, cancelRequest, acceptRequest, declineRequest,
  leaveGuild, kickMember, setRole, transferLeader, editGuild, disbandGuild, chatView, chatSay, chatUnsay, chatUnread, chatMentions, memberOf, guildRow,
  chatPin, chatUnpin, muteMember, chatBrag, callMember, guildTag } from './game/guild.js';
import { lootView, claimChest, buyShop, tokensOf, chestReady, buyBox, sellItems, giftShop } from './game/guild-loot.js';
import { setGuildArt, artView, configureArt } from './game/guild-art.js';
import { weekSummary, noteWeek, chronicle } from './game/guild-week.js';
import { warTick, warView, warAttack, claimWar, warBrief, warChat, remindWar, warScout, warWatch, takeWarNotes } from './game/guild-war.js';
import { sendInvite, inviteWho, cardInvite, attachInvites, answerInvite } from './game/guild-invite.js';

// guild/chat и guild/say — чат гильдии: клиент опрашивает его раз в несколько секунд, профиль там не нужен
// gacha/history — история круток (окно «Шансы за крутку»): в профиле от неё ничего не меняется
const FAV_MAX = 200; // избранных карт не больше (card/fav)
// guild/invite, guild/invite/who — приглашение в гильдию письмом (22.11.2026): профиль позвавшего от них не меняется
// Как часто обновлять время захода игрока (getOrCreate) и пересобирать ростер (roster) — см. там же.
export const SEEN_EVERY = 30e3;
export const ROSTER_TTL = 60e3;
// Повтор запроса после обрыва связи (03.12.2026, handle ниже и public/net.js): сколько помнить ответ на метку x-req и
// сколько меток держать на сервер (старые — прочь). Клиент повторяет запрос до 25 с, медленные — по 45 с на попытку.
export const REPLAY = { ms: 120e3, max: 3000 };
const LIGHT = new Set(['battle/act', 'battle/emote', 'pvp/poll', 'duel/status', 'duel/inbox', 'client/error', 'client/kbtrace', 'guild/chat', 'guild/say',
  'guild/duel/wait', 'guild/duel/pick', 'guild/duels', 'guild/ads', 'guild/war', 'guild/loot', 'guild/duel/watch', 'guild/war/scout', 'guild/war/watch', 'guild/pin', 'guild/unpin',
  'world/chat', 'world/say', 'world/unsay', 'gacha/history', 'battles/history', 'mail', 'mail/read', 'gift/who', 'guild/invite', 'guild/invite/who', 'road/friends']);

// promo — выдавать новичкам подарок акции (config.js PROMO_GIFT): включает только боевой сервер (index.js), тесты и
// симуляции создают игроков без него
// channelGate — проверять подписку на канал после обучения (config.js CHANNEL): включает боевой сервер, если есть бот
// betaGate — закрытый тест (game/beta.js): новое (сейчас — гильдии) видят только админы и тестеры из списка, пока его
// не откроют всем в админке; включает боевой сервер, в разработке и тестах новое видят все
// payFetch / payProviders — оплата деньгами (game/money.js): тесты подставляют свои запросы к ЮKassa и lava.top
export function makeApi({ db, env, notify = null, avatars = null, bot = null, promo = false, channelGate = false, betaGate = false, artDir = null,
  payFetch = null, payProviders = null }) {
  configureArt(artDir); // своя шапка гильдии (game/guild-art.js): папка файлов рядом с базой; без неё загрузка отказывает
  const feat = (u, key) => hasFeature(db, betaGate, key, u.id, isAdminId(db, env, u.id));
  // гильдии открыты игроку с этим id (приглашение в гильдию: звать можно только того, кому они открыты)
  const canGuild = (id) => feat({ id }, 'guild');
  // запросы к Bot API (тесты подставляют свой)
  const tgBot = bot || ((method, body) => botApi(env.BOT_TOKEN, method, body));
  // оплата деньгами: ЮKassa (рубли) и lava.top (доллары), если в .env есть их ключи (game/money.js)
  const pay = makePay({ db, env, fetchFn: payFetch || globalThis.fetch, bot: bot || env.BOT_TOKEN ? tgBot : null, notify, providers: payProviders });
  const DEV = env.DEV === '1';
  // Пока тестим с друзьями: покупки за Stars проходят бесплатно (Stars не списываются).
  const TEST_BUY = env.TEST_PURCHASES === '1';
  // Вход без Telegram по ключу в заголовке x-guest — только если его включили сами: GUEST=1 в .env. До 11.11.2026
  // он был включён, пока не выключишь (GUEST=0), а игра им не пользуется: любой мог завести сколько угодно игроков без
  // Telegram и накрутить ими награды за приглашённых друзей (docs/audit-2026-11-11.md).
  const GUEST = env.GUEST === '1';

  // Тестовый вход (?u=…) и dev-кнопки — только с этого компьютера, не через туннель.
  function isLocal(req) {
    const addr = req.socket?.remoteAddress;
    const loopback = !addr || ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr);
    return loopback && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'];
  }

  function auth(req) {
    const initData = req.headers['x-init-data'];
    if (initData && env.BOT_TOKEN) {
      const v = verifyInitData(initData, env.BOT_TOKEN);
      if (v) return v;
    }
    const startParam = req.headers['x-start'] || req.headers['x-dev-start'] || null;
    if (DEV && req.headers['x-dev-user'] && isLocal(req)) {
      const id = Number(req.headers['x-dev-user']);
      if (Number.isSafeInteger(id) && id > 0) return { user: { id, first_name: `Тест${id}` }, startParam };
    }
    // Гость из браузера (ссылка без Telegram): браузер хранит случайный ключ, по нему — свой игрок.
    if (GUEST && req.headers['x-guest']) {
      const key = String(req.headers['x-guest']);
      if (/^[a-f0-9]{32}$/.test(key)) {
        let id = Number(getMeta(db, `guest:${key}`));
        if (!id) {
          id = (Number(getMeta(db, 'guest_seq')) || 900000000000) + 1;
          setMeta(db, 'guest_seq', id);
          setMeta(db, `guest:${key}`, id);
        }
        return { user: { id, first_name: 'Гость' }, startParam, guest: true };
      }
    }
    return null;
  }

  function getOrCreate(a, now) {
    let u = loadUser(db, a.user.id);
    let created = false;
    if (!u) {
      u = newUser({ id: a.user.id, tg: a.user, now, founders: isFounders(db, now) });
      u.nick = makeNick(db, a.user, a.user.id);
      if (promo) promoGift(u, now);
      // реф-код — из ссылки на игру (startapp) или из /start у бота (meta pendref: «ref_…», у прежних записей — число)
      const pend = getMeta(db, `pendref:${a.user.id}`);
      const ref = resolveRef(db, a.startParam) || resolveRef(db, pend && /^\d+$/.test(pend) ? `ref_${pend}` : pend);
      if (ref?.id) attachReferrer(db, u, ref.id);
      else if (ref?.gift) inviteeGift(u); // ссылку её хозяин сменил: подарок есть, пригласившего нет
      adJoin(db, u.id, a.startParam, now); // пришёл по рекламной ссылке ad_<код> — от бота или сразу в игру (game/analytics.js)
      created = true;
    } else if (a.startParam) adOpen(db, u.id, a.startParam, now); // прежний игрок открыл игру по рекламной ссылке
    // время захода — не чаще раза в SEEN_EVERY: «в сети» считается за GUILD.chat.onlineMs (2 мин), а неизменённый игрок
    // не пишется в базу (db.js saveUser) — иначе опрос раз в 4 с переписывал бы профиль ради одной этой отметки
    if (created || !(now - u.lastSeen < SEEN_EVERY)) u.lastSeen = now;
    if (a.lang) u.lang = a.lang; // язык в игре — для сообщений бота (i18n.js botLang); фоновые запросы без x-lang его не трогают
    // аналитика: в какие дни заходил; титулы за игру (18.11.2026): дни в игре («Старожил») и подарки друзьям («Щедрое сердце») —
    // счётчики у игрока, у прежних игроков — один раз из базы (activity и gifts не чистятся)
    if (trackDay(db, u.id, now) || u.stats.days === undefined) u.stats.days = db.prepare('SELECT COUNT(*) AS n FROM activity WHERE user_id = ?').get(u.id).n;
    if (u.stats.giftsSent === undefined) u.stats.giftsSent = db.prepare('SELECT COUNT(*) AS n FROM gifts WHERE from_id = ?').get(u.id).n;
    if (created) milestone(db, u.id, 'start', now);
    u.tg = { ...u.tg, first: a.user.first_name || u.tg.first, username: a.user.username || u.tg.username, premium: !!a.user.is_premium };
    ensureDay(u, now);
    checkActivation(db, u, now); // приглашённый друг засчитывается и без боя: третий день мог быть просто входом в игру
    ensureSeason(db, u, now);
    checkLook(u);
    subDaily(u, now);
    nyTick(db, u, now); // новогодний ивент: сундуки рейда по общей шкале, после конца — обмен снежинок и титул лучшим
    return { u, created };
  }

  function refLink(u) {
    const code = u.ref?.code || u.id; // сменённая ссылка — свой код вместо id (game/referral.js resetRefCode)
    if (env.BOT_USERNAME && env.APP_SHORT_NAME) return `https://t.me/${env.BOT_USERNAME}/${env.APP_SHORT_NAME}?startapp=ref_${code}`;
    if (env.BOT_USERNAME) return `https://t.me/${env.BOT_USERNAME}?start=ref_${code}`;
    return `ref_${code}`;
  }

  // Ссылка-приглашение в гильдию (game/guild.js): как реф-ссылка, но с g_<id> — игра откроет карточку гильдии
  function guildLink(id) {
    if (env.BOT_USERNAME && env.APP_SHORT_NAME) return `https://t.me/${env.BOT_USERNAME}/${env.APP_SHORT_NAME}?startapp=g_${id}`;
    if (env.BOT_USERNAME) return `https://t.me/${env.BOT_USERNAME}?start=g_${id}`;
    return `g_${id}`;
  }
  // страница гильдии после любого действия с ней — в том же ответе (view), со ссылкой-приглашением
  const guildPage = (u, now, extra = {}) => {
    const v = guildView(db, u, now);
    if (v.guild) {
      const g = guildRow(db, v.guild.id);
      v.guild.link = guildLink(v.guild.id);
      v.guild.art = artView(g); // своя шапка гильдии (её же отдаёт карточка гильдии — guild/view)
      // итоги прошлой недели и летопись (19.11.2026, «Состав», вторая пачка); строка «Итоги недели» в ленте — раз в неделю
      v.guild.summary = weekSummary(db, g, now);
      v.guild.chron = chronicle(db, g, now);
      noteWeek(db, g, v.guild.summary, now);
    }
    return { ...extra, view: v };
  };

  // Идущий бой для кнопки на арене (16.11.2026, разбор арены, п. 5: у «Продолжить бой» вместо силы команды — ход и соперник):
  // battleActive — как раньше, battleInfo — { turn, max, opp, kind }; JSON боя не разбирается целиком — json_extract в базе.
  // Живой бой: соперник — тот из pvp.a / pvp.b, кто не я
  const activeBattleQ = db.prepare(`SELECT json_extract(state, '$.turn') AS turn, json_extract(meta, '$.opp.name') AS opp,
    json_extract(meta, '$.opp.kind') AS kind, json_extract(meta, '$.pvp.a.id') AS pa, json_extract(meta, '$.pvp.a.nick') AS pan,
    json_extract(meta, '$.pvp.b.nick') AS pbn FROM battles WHERE (user_id = ? OR opp_id = ? OR ally_id = ? OR opp2_id = ?) AND status = 'active' LIMIT 1`);
  function activeBattle(u) {
    const r = activeBattleQ.get(u.id, u.id, u.id, u.id); // и бой 2 на 2: союзник (ally_id) и второй соперник (opp2_id)
    if (!r) return { battleActive: false, battleInfo: null };
    const duel = r.pa !== null && r.pa !== undefined;
    return { battleActive: true, battleInfo: { turn: Math.max(1, r.turn || 1), max: BATTLE.maxTurns,
      opp: duel ? (Number(r.pa) === u.id ? r.pbn : r.pan) || null : r.opp || null, kind: duel ? 'duel' : r.kind || null } };
  }

  // Гильдия в профиле (me). Часть «г» (ключ закрытого теста gwar): war — идёт ли битва и сколько у игрока атак, ждёт
  // ли награда; chest — ждёт ли сундук прошлой недели. По ним клиент ставит метки на вкладках.
  function guildMe(u, now) {
    if (!feat(u, 'guild')) return { guild: null, guildWait: null };
    const r = guildBrief(db, u, now, { duels: feat(u, 'guildb') });
    // просьбы об осколках (19.11.2026): когда можно снова; reqEpic — сейчас можно Epic (воскресенье, просьба доступна, Epic ещё не просил)
    if (r.guild && feat(u, 'guildb')) { r.guild.reqNext = reqNext(u); r.guild.reqEpic = reqEpicOpen(u, now); }
    if (r.guild && feat(u, 'gwar')) {
      r.guild.war = warBrief(db, r.guild.id, u.id, now);
      r.guild.chest = chestReady(memberOf(db, u.id), guildRow(db, r.guild.id), now);
    }
    return r;
  }

  // Ответ ленты чата гильдии: карточки вызовов и просьб (часть «б», ключ guildb) и строка битвы гильдий над лентой
  // (часть «г», ключ gwar; 19.11.2026, разбор чата, п. 6) — не в истории (before)
  function chatOut(u, r, body, now) {
    const out = feat(u, 'guildb') ? chatCards(db, u, r, body.cu, now) : r;
    if (feat(u, 'gwar') && !out.older) { const m = memberOf(db, u.id); out.war = m ? warChat(db, m.guild_id, u.id, now) : null; }
    return out;
  }

  // Хвастовство в чате гильдии (19.11.2026, разбор чата, п. 8): в крутке выпала Mythic — карточка в ленту гильдии от
  // имени игрока (до трёх разных; open — какие этой круткой открылись). Гильдии игроку закрыты — ничего.
  function bragPull(u, results, now) {
    const my = (results || []).filter((x) => x.rarity === 'mythic');
    if (!my.length || !feat(u, 'guild')) return;
    chatBrag(db, u, { w: 'mythic', ids: [...new Set(my.map((x) => x.id))].slice(0, 3), open: [...new Set(my.filter((x) => x.unlocked).map((x) => x.id))] }, now);
  }

  function meView(u, now) {
    const isl = islandIndex(u.trophies);
    const banner = currentBanner(now);
    const cards = {};
    for (const id of Object.keys(u.cards)) cards[id] = cardView(u, id);
    const sv = seasonView(u, now);
    return {
      id: u.id, nick: u.nick, level: u.level, xp: u.xp, xpNeed: XP.perLevel * u.level,
      iskry: u.iskry, essence: u.essence || 0, distill: distillView(u, now), tickets: u.tickets, trophies: u.trophies, power: u.power,
      trials: trialsBrief(u, now),
      abyss: abyssBrief(u, now), // Бездна (03.12.2026, game/abyss.js): плитка на арене вместо Испытаний
      ny: nyBrief(u, now) || undefined, // новогодний ивент (game/newyear.js): снежинки, огни, вращения, атаки рейда, новости
      island: { index: isl, ...ISLANDS[isl], next: ISLANDS[isl + 1] || null },
      islandGot: islandGot(u), // до какого острова награды «за первое прибытие» уже получены (один раз на аккаунт)
      // путь наград (game/road.js, 26.11.2026): best — лучшие кубки за всё время, got — забранные плитки, ready — сколько ждут
      road: isOpen() ? roadView(u) : undefined, // до открытия (game/opening.js) пути нет
      stats: u.stats, team: u.team, slots: slotsView(u), mainSlot: Math.max(0, u.mainSlot || 0), cards,
      daily: { winsRewarded: u.daily.winsRewarded, winsPerDay: winsCap(u, now), chestProgress: u.daily.chestProgress,
        chestEvery: REWARDS.chestEvery, chests: u.daily.chests, chestsPerDay: chestsCap(u, now), boxReady: boxesLeft(u, now) > 0,
        boxLeft: boxesLeft(u, now), boxBonus: boxBonus(u, now) },
      tasks: tasksView(u), login: loginView(u, now), newbie: newbieView(u), newbieDays: u.newbie.days,
      freePullReadyAt: freePullReadyAt(u),
      banner: { verse: banner.verse, name: VERSE[banner.verse].name, endsAt: banner.endsAt }, // для старого клиента
      // два баннера версов (09.11.2026): сначала новый, потом тот, что уйдёт раньше
      banners: activeBanners(now).map((b) => ({ verse: b.verse, name: VERSE[b.verse].name, startsAt: b.startsAt, endsAt: b.endsAt, isNew: b.isNew })),
      pity: u.pity,
      claims: u.claims.map((c) => ({ ...c, options: claimOptions(c) })),
      photo: u.tgPhoto?.v || null, // фото из Telegram есть (показ — profile.avaTg)
      profile: { ...u.profile, frames: [...new Set([...(u.profile.frames || []), ...unlockedLooks(u)])], emoDeck: emoDeckOf(u),
        titleName: titleName(u.profile.title), titleNames: Object.fromEntries(u.profile.titles.map((k) => [k, titleName(k)])) },
      titleRw: u.titleRw || [], // титулы, за которые выдана награда (сцена «Новый титул» показывает её только у них)
      champ: seasonChamp(db, now) === u.id, // «#1 сезона»: закончил прошлый сезон первым по кубкам (game/season.js; 27.11.2026)
      titleGoals: titleGoals(u), // окно титулов: «За достижения» — что ещё не получено, прогресс и награда
      theme: themeOfDay(now),
      refLink: refLink(u),
      ...activeBattle(u),
      // обязательная подписка на канал после обучения (game/channel.js): need — показать экран подписки
      channel: { need: channelNeed(u, now, channelGate), url: channelUrl() },
      // tours — пройденные обходы новых разделов (обучение гильдий, 16.11.2026): каждый показывается один раз
      tutorial: u.tutorial ? { step: u.tutorial.step, done: u.tutorial.done, gift: u.tutorial.gift, rewarded: u.tutorial.rewarded,
        seen: u.tutorial.seen || [], hints: u.tutorial.hints !== false, tours: u.tutorial.tours || [] }
        : { step: 0, done: true, gift: true, rewarded: true, seen: [], hints: true, tours: [] },
      // фаза 2
      season: { id: sv.id, endsAt: sv.endsAt, tier: sv.tier, tiers: sv.tiers, points: sv.points, perTier: sv.perTier, premium: sv.premium,
        claimable: sv.track.reduce((n, t) => n + (t.tier <= sv.tier ? (!t.freeDone) + (sv.premium && !t.premDone) : 0), 0) + (sv.over.ready ? 1 : 0), // сколько наград можно забрать (сундуки сезона — одной)
        next: sv.track[sv.tier] ? { tier: sv.tier + 1, free: sv.track[sv.tier].free, prem: sv.track[sv.tier].prem } : null },
      seasonReport: u.seasonReport || null,
      sub: { active: subActive(u, now), until: u.sub?.until || null },
      shopGift: shopGift(u, now), // подарок дня в Лавке не забран — точка на вкладке «Магазин» (17.11.2026)
      deals: dealsOn(u, now), // идущие акции, которых у игрока нет: «+N» на вкладке «Магазин», пока он их не видел (04.12.2026)
      mail: mailBrief(db, u, now, { invites: feat(u, 'guild') }), // почта (17.11.2026): сколько писем ждут — счётчик на конверте в верхней полосе
      createdAt: u.createdAt || null, // «в игре с …» в профиле (17.11.2026)
      autoBattle: hasAutoBattle(u), // автобой открыт (стартовый набор); нет — в бою кнопка «Автоход»
      paid: u.purchases?.totalStars || 0, // звёзд за все покупки: после оплаты клиент ждёт, пока зачисление дойдёт вебхуком
      // оплата деньгами (game/money.js): почта для чека и заказ, который ещё ждёт оплату; null — способов нет
      pay: pay.meView(u, now),
      badges: socialBadges(db, u, now),
      bragToday: !!u.daily.bragged,
      settings: { notify: !u.notify?.off, blocked: !!u.notify?.blocked, gnotify: !u.notify?.guildOff },
      // «Отключить 18+ арты» (настройки, 09.11.2026): у этого игрока первый арт везде, даже у преображённых карт.
      // Выключено — второй арт преображённых видят все. Прежний displayMode (до Преображения) больше не читается.
      // «Отключить 18+ арты»: с 12.11.2026 галочка стоит у всех, пока игрок сам её не снимет (u.firstArt === false)
      firstArt: u.firstArt !== false,
      favs: Array.isArray(u.favs) ? u.favs : [], // избранные карты (card/fav): сердечко, фильтр и порядок в коллекции
      forgeKeep: Array.isArray(u.forgeKeep) ? u.forgeKeep : [], // «Не трогать» из Перековки — их лишние осколки не продаются
      admin: isAdminId(db, env, u.id) || undefined, // админка в игре — окно «Админка» в профиле
      rosterVer: rosterVer(), // поменялся состав или арт в админке, открылось новое — клиент перечитает ростер
      likes: u.likes || 0,
      // закрытый тест (game/beta.js): что из нового этот игрок видит; false — клиент раздел не показывает
      features: Object.fromEntries(BETA_KEYS.map((k) => [k, feat(u, k)])),
      // гильдия (game/guild.js): { id, name, emblem, role, level, requests, unread } или null; guildWait — до какого времени
      // пауза после выхода. Игроку, которому гильдии пока закрыты, — как будто гильдии у него нет.
      ...guildMe(u, now),
      gtok: tokensOf(u), // жетоны гильдии (game/guild-loot.js)
      // вещи для карт (game/items.js): сколько каких есть и сколько из них свободно; что надето — у карт (cards[id].it)
      items: itemsView(u),
      now,
    };
  }

  // Ростер одинаков для всех, а собирать его дорого: папки артов и время ~800 файлов (≈11 мс на каждое открытие игры,
  // нагрузочная проверка 24.11.2026). Поэтому он собирается раз в ROSTER_TTL или сразу после правки в админке (она
  // поднимает meta roster_ver); файл арта, подменённый на сервере руками, подхватится не позже чем через ROSTER_TTL.
  // Отданный объект — общий: менять его нельзя (index.js переводит и сжимает копию).
  let rosterMemo = null;
  // метка ростера: пока новое закрыто (game/opening.js) — со своей пометкой, в миг открытия она меняется
  const rosterVer = () => (getMeta(db, 'roster_ver') || '0') + (isOpen() ? '' : '-0');
  function roster() {
    const ver = rosterVer(), at = Date.now();
    if (rosterMemo && rosterMemo.ver === ver && at - rosterMemo.at < ROSTER_TTL) return rosterMemo.data;
    rosterMemo = { ver, at, data: buildRoster(ver) };
    return rosterMemo.data;
  }
  function buildRoster(ver) {
    const art = artInfo(1), art2 = artInfo(2), bart = bossArt();
    return {
      ver,
      cards: CARDS.map((c) => ({ ...c, base: stats(c, 1, 1), art: art[c.id] || null, art2: art2[c.id] || null })),
      // боссы Испытаний — отдельно: в коллекции их нет, клиент кладёт их в S.CARDS только ради боя и экрана Испытаний
      bosses: Object.values(BOSS).map((c) => ({ ...c, base: stats(c, 1, 1), art: bart[c.id] || null, art2: null })),
      verses: [...VERSE_IDS.map((id) => VERSE[id]), VERSE.special],
      // путь наград: плитки между островами — { at: кубки, reward }; нет поля (старый сервер) — клиент открывает прежний список островов
      // до открытия (game/opening.js) — тоже нет
      road: isOpen() ? ROAD_TILES.map((t) => ({ at: t.at, reward: t.reward })) : undefined,
      rarity: RARITY, styles: STYLES, roles: ROLES, skills: SKILLS, auras: AURAS, islands: [...ISLANDS], xp: XP, levelRewards: LEVEL_REWARDS, titleRewards: TITLE_REWARDS,
      titleNeeds: titleNeeds(), refActivation: REFERRAL.activation, // подсказка «за что» у титулов и рамок (public/what-for.js)
      trophies: { streakFrom: TROPHIES.streakFrom, streakBonus: TROPHIES.streakBonus },
      gacha: GACHA, battle: BATTLE, titles: TITLES, shop: SHOP, profile: PROFILE, testPurchases: TEST_BUY,
      trade: TRADE, forge: FORGE, sub: SUB, brag: BRAG, friendsCfg: FRIENDS, dailyBox: DAILY_BOX,
      levelCosts: Object.fromEntries(Object.keys(RARITY).map((r) => [r, Array.from({ length: 100 }, (_, i) => levelCost(i + 1, r))])),
      transform: TRANSFORM, distill: DISTILL,
      guild: GUILD, // гильдии (docs/gildii.md): пока этого поля нет (старый сервер), клиент вкладку не показывает
      duo: DUO, // бой 2 на 2 (дружеский бой гильдии): карт у игрока, Вдохновение за ход и его потолок
      items: ITEMS, // вещи для карт: слоты по редкостям, виды, прибавки; нет поля (старый сервер) — клиент их не показывает
      // способности карт (вторая и третья ячейки): с каких уровней и островов, у какой роли и редкости какие, сами
      // способности; нет поля (старый сервер) — клиент ячейки не показывает
      abilities: { levels: ABILITY.levels, islands: ABILITY.islands, from: ABILITY.from, of: ABILITY_OF, list: ABILITIES },
      // Бездна: сколько тянок стиля просит печать «Не меньше N …» (05.12.2026 — 2 из 5) — сборки стиля под неё в app.js
      abyss: { sealMin: SEAL_MIN },
      ny: nyRoster(), // новогодний ивент: награды гирлянды и Пути, призы и шансы рулетки, рейд-боссы, способность капитана
      support: supportLink(db, env), // «Поддержка» в настройках — личка владельца в Telegram (или SUPPORT из .env)
      // оплата деньгами (game/money.js): { yookassa: { email } | false, lava: { email, via } | false }; нет поля — старый сервер
      pay: pay.methods(),
      dev: DEV,
    };
  }

  const needAdmin = (u) => { if (!isAdminId(db, env, u.id)) fail('Только для админов'); };

  // name → (ctx) => data. ctx: { u, body, now }
  const routes = {
    me: ({ u, now }) => {
      // приглашение в гильдию по ссылке через /start у бота (index.js): отдаём один раз — клиент откроет карточку гильдии.
      // Пока гильдии этому игроку закрыты (закрытый тест), приглашение ждёт.
      const pg = feat(u, 'guild') ? getMeta(db, `pendguild:${u.id}`) : null;
      if (pg) setMeta(db, `pendguild:${u.id}`, '');
      return { granted: processInviter(db, u, now), ...(pg ? { guildInvite: Number(pg) } : {}) };
    },
    pull: ({ u, body, now }) => { const r = pull(u, body.kind, Number(body.count), body.pay, body.banner || null, now); milestone(db, u.id, 'pull', now); logPulls(db, u.id, body.kind, r.verse, r.results, now); bragPull(u, r.results, now); return r; },
    'free-pull': ({ u, now }) => { const r = freePull(u, now); milestone(db, u.id, 'pull', now); logPulls(db, u.id, 'std', null, r.results, now); bragPull(u, r.results, now); return r; },
    'gacha/history': ({ u }) => ({ items: pullHistory(db, u.id) }),
    'battles/history': ({ u }) => ({ items: battleHistory(db, u) }), // последние бои — окно в профиле (17.11.2026)
    'card/level': ({ u, body }) => levelUp(u, body.id, Math.min(100, Math.max(1, Number(body.n) || 1))),
    'card/star': ({ u, body }) => starUp(u, body.id),
    'card/transform': ({ u, body, now }) => { const r = transform(u, body.id); if (feat(u, 'guild')) chatBrag(db, u, { w: 'transform', ids: [String(body.id)] }, now); return r; },
    'card/art': ({ u, body }) => setArt(u, body.id, body.art),
    // Избранные карты (16.11.2026, разбор коллекции): сердечко в карточке; в коллекции — фильтр «Избранные», и они первыми.
    // id — только строка из состава (массив [id] как ключ читался бы так же); on: true — добавить, иначе — убрать
    'card/fav': ({ u, body }) => {
      if (typeof body.id !== 'string' || !Object.hasOwn(CARD, body.id)) fail('Нет такой карты');
      const favs = new Set((Array.isArray(u.favs) ? u.favs : []).filter((x) => typeof x === 'string' && Object.hasOwn(CARD, x)));
      if (body.on === true) favs.add(body.id); else favs.delete(body.id);
      u.favs = [...favs].slice(-FAV_MAX);
      return { favs: u.favs };
    },
    // вещи для карт (game/items.js, docs/gildii.md §7): надеть, снять, сшить три одинаковые в одну получше
    'item/wear': ({ u, body }) => wearItem(u, body),
    'item/off': ({ u, body }) => takeOffItem(u, body),
    'item/sew': ({ u, body }) => sewItems(u, body),
    'essence/distill': ({ u, body, now }) => distill(u, body, now),
    'card/sell': ({ u, body }) => sellShards(u, body.id, Number(body.n)),
    'card/sell-spare': ({ u, body }) => sellSpare(u, body.ids), // лишние осколки разом, всё или ничего (панель «Лишние осколки»)
    team: ({ u, body }) => setTeam(u, body.ids, body.captain),
    'team/slot': ({ u, body }) => setSlot(u, body.slot, body.ids ?? null, body.captain),
    'team/main': ({ u, body }) => setMainSlot(u, body.slot),
    'claim/resolve': ({ u, body }) => resolveClaim(u, Number(body.claimId), body.cardId),
    'login/claim': ({ u, now }) => claimLogin(u, now),
    // новогодний ивент: каждое забранное задание — снежинки (бонус за все — не задание)
    'task/claim': ({ u, body, now }) => {
      const was = u.daily.tasksClaimed.length;
      const r = claimTask(u, body.id);
      let ny = null;
      for (let k = was; k < u.daily.tasksClaimed.length; k++) ny = nyTask(u, now) || ny;
      return ny ? { ...r, ny: { ...ny, snow: ny.snow * (u.daily.tasksClaimed.length - was) } } : r;
    },
    'newbie/claim': ({ u, body }) => claimNewbie(u, Number(body.day)),
    'battle/start': ({ u, now }) => startBattle(db, u, now),
    'battle/current': ({ u, now }) => currentBattle(db, u, now),
    'battle/act': ({ u, body, now }) => battleAction(db, u, body.battleId, body.action || {}, now, Number.isInteger(body.since) ? body.since : null),
    // живой бой с другом (game/duel.js): вызов, ответ, опрос боя
    'duel/invite': ({ u, body, now }) => duelInvite(db, u, body.id, now),
    'duel/status': ({ u, now }) => duelStatus(db, u, now),
    'duel/cancel': ({ u }) => duelCancel(db, u),
    // тем же опросом (клиент шлёт его раз в 4 с) уходит число непрочитанных сообщений чата гильдии — gchat
    // и самый свежий вызов на доске гильдии (gduel) — «его видят все, кто в игре»; с арены (body.arena) — ещё последнее
    // сообщение общего чата (worldLatest) для плашки на арене
    'duel/inbox': ({ u, now, body }) => {
      const r = duelInbox(db, u, now);
      const n = feat(u, 'guild') ? chatUnread(db, u, { duels: feat(u, 'guildb') }) : null;
      if (n !== null) { r.gchat = n; r.gment = chatMentions(db, u); }
      const gdOn = feat(u, 'guild') && feat(u, 'guildb');
      const gd = gdOn ? duelNews(db, u, now) : null;
      if (gd) r.gduel = gd;
      // игрок сам стоит в вызове гильдии (позвал, в сборе, выбирает карты) — клиент снова ждёт бой после перезапуска игры
      if (gdOn && duelSeated(db, u, now)) r.gwait = true;
      if (body.arena) r.worldLatest = worldLatest(db);
      // точка на значке общего чата (13.12.2026): клиент шлёт свою комнату — в ответ номер последнего чужого сообщения в ней
      if (typeof body.room === 'string') r.world = worldNews(db, u, body.room);
      // почта (20.11.2026, подарки за звёзды): подарок пришёл, пока игрок в игре, — плашка и счётчик на ящике через секунды
      r.mail = mailBrief(db, u, now, { invites: feat(u, 'guild') });
      return r;
    },
    'world/chat': ({ u, body, now }) => worldFeed(db, body.since, now, u, body.room), // room — 'ru' / 'en' (комната общего чата)
    'world/say': ({ u, body, now }) => worldSay(db, u, body, now),
    'world/unsay': ({ u, body, now }) => worldUnsay(db, u, body, now), // удалить своё сообщение (20.11.2026)
    'duel/accept': ({ u, body, now }) => duelAccept(db, u, body.from, now),
    'duel/decline': ({ u, body }) => duelDecline(db, u, body.from),
    'pvp/poll': ({ u, body, now }) => duelPoll(db, u, body.battleId, body.since, now, !!body.emoOnly),
    // эмоция в бою: в живом бою её увидит соперник (game/duel.js: emote)
    'battle/emote': ({ u, body, now }) => battleEmote(db, u, body.battleId, String(body.e || ''), now),
    // --- Испытания (с 03.12.2026 закрыты: вместо них Бездна; лист отвечает старому клиенту, бой не начинается) ---
    trials: ({ u, now }) => trialsView(u, now),
    'trials/start': ({ u, body, now }) => (ABYSS.on ? fail('Испытания закрыты — теперь вместо них Бездна') : startTrial(db, u, body, now)),
    // --- Бездна (game/abyss.js) ---
    abyss: ({ u, now }) => abyssView(db, u, now),
    // новогодний ивент «12 огней» (14.12.2026, game/newyear.js)
    ny: ({ u, now }) => nyView(db, u, now),
    'ny/spin': ({ u, body, now }) => nySpin(u, body, now), // рулетка подарков: n — 1 или 10, pay — snow | tickets
    'ny/seen': ({ u, body, now }) => nySeen(u, body, now), // новости показаны, открытка просмотрена, итог ивента показан
    'ny/post': ({ u, body, now }) => nyPost(u, body, now), // открытка главы: подарок внутри — при первом открытии (k — с нуля)
    'ny/gift': ({ u, body, now }) => nyGift(db, u, body, now), // подарок согильдийке — игрушка на ёлку гильдии
    'ny/tree': ({ u, now }) => treeView(db, u, now),
    'ny/tree/claim': ({ u, now }) => treeClaim(db, u, now),
    'ny/raid': ({ u, now }) => raidView(db, u, now),
    'ny/raid/start': ({ u, body, now }) => startRaid(db, u, body, now),
    'skin/wear': ({ u, body }) => wearSkin(u, body), // наряды (game/skins.js): надеть или снять
    'abyss/start': ({ u, body, now }) => startAbyss(db, u, body, now),
    'abyss/gift': ({ u, body, now }) => pickGift(db, u, body, now), // Дар Бездны после зала забега
    'abyss/reset': ({ u, body, now }) => resetRun(db, u, body, now), // «Начать этаж заново»
    // gifts — всё, что продаётся за звёзды, для «Подарить» (20.11.2026, payments.js giftPacksView)
    shop: ({ u, now }) => ({ ...shopView(u, now), packs: packsView(u, now, db), gifts: giftPacksView(db, u, now) }),
    // подарок за звёзды: кому — друзья, участники гильдии (если гильдии игроку открыты), поиск по id, @нику и нику
    'gift/who': ({ u, body, now }) => giftWho(db, u, body, now, feat(u, 'guild')),
    // почта для чека при оплате деньгами (game/money.js): «Изменить» в окне «Как оплатить?» — без оплаты
    'pay/email': ({ u, body }) => { const e = cleanEmail(body.email) || fail('Проверь почту — в ней ошибка'); u.payEmail = e; return { email: e }; },
    'shop/buy': ({ u, body, now }) => buySlot(u, Number(body.i), now),
    'shop/refresh': ({ u, now }) => refreshShop(u, now),
    'shop/weekly': ({ u, body, now }) => buyWeekly(u, now, body.id || null),
    'shop/essence': ({ u, now }) => buyEssence(u, now),
    'shop/tickets': ({ u, body }) => buyTickets(u, body.kind, body.n),
    profile: ({ u, body }) => setProfile(u, body),
    nick: ({ u, body, now }) => setNick(db, u, body.nick, now),
    ref: ({ u, now }) => refView(db, u, now),
    leaderboard: ({ u, body, now }) => {
      const kind = body.kind || 'trophies';
      if (kind === 'guilds' && !feat(u, 'guild')) fail('Гильдии пока открыты не всем'); // топ гильдий — как и сами гильдии (game/beta.js)
      return leaderboards(db, u, kind, now);
    },
    rank: ({ u }) => rankView(db, u),
    // гильдия игрока — в его карточке (19.11.2026), если гильдии открыты тому, кто смотрит (game/beta.js)
    // приглашение в гильдию (22.11.2026): смотрит глава или заместитель, а игрок не в гильдии — invite { can, why?, sent? }
    'player': ({ u, body, now }) => {
      const r = playerCard(db, u, Number(body.id), now);
      r.guild = feat(u, 'guild') ? guildTag(db, r.id) : null;
      const inv = feat(u, 'guild') ? cardInvite(db, u, loadUser(db, r.id), now, canGuild) : null;
      if (inv) r.invite = inv;
      return r;
    },

    // --- друзья ---
    friends: ({ u, now }) => ({ ...friendsView(db, u, now), trades: tradesView(db, u, now, { guild: feat(u, 'guildb') }) }),
    'friends/add': ({ u, body, now }) => addFriend(db, u, body.query, now),
    'friends/accept': ({ u, body, now }) => acceptFriend(db, u, Number(body.id), now),
    'friends/decline': ({ u, body }) => declineFriend(db, u, Number(body.id)),
    'friends/remove': ({ u, body }) => removeFriend(db, u, Number(body.id)),
    'friends/gift': ({ u, body, now }) => sendGift(db, u, Number(body.id), now),
    'friends/gift-all': ({ u, now }) => sendGiftAll(db, u, now),
    // почта (game/mail.js): письма от разработчиков, награда — по нажатию «Забрать»; у приглашения в гильдию — поле
    // invite (game/guild-invite.js), если гильдии игроку открыты
    'mail': ({ u, now }) => { const r = mailList(db, u, now); if (feat(u, 'guild')) attachInvites(db, u, r.list, now); return r; },
    // ответ на приглашение в гильдию (22.11.2026): answer — 'join' (вступить — в ответе ещё страница гильдии, как у
    // guild/join) или 'no'; гильдии закрыты игроку — отказ, как у запросов guild*
    'mail/invite': ({ u, body, now }) => {
      if (!feat(u, 'guild')) fail('Гильдии пока открыты не всем');
      const r = answerInvite(db, u, body, now);
      return r.joined ? guildPage(u, now, r) : r;
    },
    'mail/read': ({ u, body, now }) => mailRead(db, u, body.id, now),
    'mail/claim': ({ u, body, now }) => mailClaim(db, u, body.id, now),
    'mail/claim-all': ({ u, now }) => mailClaimAll(db, u, now),
    'friends/claim-gifts': ({ u, now }) => claimGifts(db, u, now),
    'friends/duel': ({ u, body, now }) => startFriendly(db, u, Number(body.id), now),
    like: ({ u, body, now }) => likePlayer(db, u, Number(body.id), now),

    // --- гильдии (game/guild.js, docs/gildii.md): действия отвечают свежей страницей гильдии (view) ---
    guild: ({ u, now }) => guildPage(u, now),
    'guild/list': ({ u, body, now }) => listGuilds(db, u, body.q, now),
    // карточка гильдии — с её шапкой (своя картинка или гифка; 19.11.2026, хозяин игры про карточку: «оставим шапку… которая
    // загружается и стоит как гиф»): шапку теперь видят все, кто открыл гильдию, убрать её можно из админки в игре
    'guild/view': ({ u, body, now }) => { const r = guildCard(db, u, body.id, now); r.card.link = guildLink(r.card.id); r.card.art = artView(guildRow(db, r.card.id)); return r; },
    'guild/create': ({ u, body, now }) => guildPage(u, now, createGuild(db, u, body, now)),
    'guild/join': ({ u, body, now }) => guildPage(u, now, joinGuild(db, u, body.id, now, body.note)),
    // «Позвать в игру» участника (19.11.2026): бот пишет ему в личку (guildNotices)
    'guild/call': ({ u, body, now }) => guildPage(u, now, callMember(db, u, body.user, now)),
    // приглашение в гильдию письмом (22.11.2026, game/guild-invite.js): позвать игрока { to } и кого позвать { q } —
    // глава и заместители; бот пишет приглашённому, если его нет в игре (guildNotices)
    'guild/invite': ({ u, body, now }) => sendInvite(db, u, body, now, canGuild),
    'guild/invite/who': ({ u, body, now }) => inviteWho(db, u, body, now, canGuild),
    'guild/cancel': ({ u, body, now }) => guildPage(u, now, cancelRequest(db, u, body.id)),
    'guild/accept': ({ u, body, now }) => guildPage(u, now, acceptRequest(db, u, body.user, now)),
    'guild/decline': ({ u, body, now }) => guildPage(u, now, declineRequest(db, u, body.user)),
    'guild/leave': ({ u, now }) => guildPage(u, now, leaveGuild(db, u, now)),
    'guild/kick': ({ u, body, now }) => guildPage(u, now, kickMember(db, u, body.user, now)),
    'guild/role': ({ u, body, now }) => guildPage(u, now, setRole(db, u, body.user, body.role, now)),
    'guild/transfer': ({ u, body, now }) => guildPage(u, now, transferLeader(db, u, body.user, now)),
    'guild/edit': ({ u, body, now }) => guildPage(u, now, editGuild(db, u, body, now)),
    // своя шапка гильдии — картинка или гифка (19.11.2026, разбор «Состава», п. 1); { remove: true } — снова нарисованная
    'guild/art': ({ u, body, now }) => guildPage(u, now, setGuildArt(db, u, body, now)),
    'guild/disband': ({ u, now }) => guildPage(u, now, disbandGuild(db, u)),
    // чат гильдии: лента и опрос новых (since), история (before); написать; удалить
    // в ленте — ещё карточки вызовов на дружеский бой (часть «б», закрытый тест guildb): их живой вид — chatCards
    'guild/chat': ({ u, body, now }) => chatOut(u, chatView(db, u, body, { duels: feat(u, 'guildb') }), body, now),
    'guild/say': ({ u, body, now }) => chatOut(u, chatSay(db, u, body, now, { duels: feat(u, 'guildb') }), body, now),
    'guild/unsay': ({ u, body }) => chatUnsay(db, u, body.id),
    // 19.11.2026 (разбор чата): объявление главы над лентой, заглушка участника, просьбы об осколках, смотреть бой
    'guild/pin': ({ u, body, now }) => chatPin(db, u, body.id, now),
    'guild/unpin': ({ u }) => chatUnpin(db, u),
    'guild/mute': ({ u, body, now }) => guildPage(u, now, muteMember(db, u, body.user, body.hours, now)),
    'guild/req/post': ({ u, body, now }) => postReq(db, u, body, now),
    'guild/req/give': ({ u, body, now }) => giveReq(db, u, body, now),
    'guild/duel/watch': ({ u, body, now }) => watchDuel(db, u, memberOf(db, u.id)?.guild_id || 0, body, now),
    // часть «б»: доска обмена (game/guild-trade.js) и доска вызовов на дружеский бой (game/guild-duel.js)
    'guild/ads': ({ u, now }) => adsView(db, u, now),
    'guild/ad/options': ({ u, body }) => adOptions(db, u, body.rarity),
    'guild/ad/post': ({ u, body, now }) => postAd(db, u, body, now),
    'guild/ad/drop': ({ u, body, now }) => dropAd(db, u, body.id, now),
    'guild/ad/take': ({ u, body, now }) => takeAd(db, u, body.id, now, body.pick), // pick — какую из предложенных берёт (28.11.2026)
    'guild/duels': ({ u, now }) => duelBoard(db, u, now),
    'guild/duel/post': ({ u, body, now }) => postDuel(db, u, body, now),
    'guild/duel/join': ({ u, body, now }) => joinDuel(db, u, body, now),
    'guild/duel/leave': ({ u, now }) => leaveDuel(db, u, now),
    'guild/duel/wait': ({ u, body, now }) => duelWait(db, u, now, body),
    // режим «Выбор карт»: выбрать тянку из пары этого шага (i — 0 или 1); в ответе — следующая пара или бой
    'guild/duel/pick': ({ u, body, now }) => pickDraft(db, u, body, now),
    // часть «г»: битва гильдий (game/guild-war.js), сундук недели и лавка (game/guild-loot.js)
    'guild/war': ({ u, now }) => warView(db, u, now),
    'guild/war/attack': ({ u, body, now }) => warAttack(db, u, body, now),
    'guild/war/claim': ({ u, now }) => claimWar(db, u, now),
    // «Напомнить» о битве (19.11.2026): глава и заместители — тем, у кого остались атаки (строка в чат и бот)
    'guild/war/remind': ({ u, now }) => remindWar(db, u, now),
    // вторая пачка разбора вкладки «Битва» (19.11.2026): разведка перед атакой (п. 1), смотреть атаку своего (п. 8)
    'guild/war/scout': ({ u, body, now }) => warScout(db, u, body, now),
    'guild/war/watch': ({ u, body, now }) => warWatch(db, u, body, now),
    'guild/loot': ({ u, now }) => lootView(db, u, now),
    'guild/chest/claim': ({ u, now }) => claimChest(db, u, now),
    'guild/shop/buy': ({ u, body, now }) => buyShop(db, u, body, now),
    // магазин гильдии, вторая пачка (19.11.2026): шкатулка с вещью и продажа свободных вещей за жетоны
    'guild/shop/box': ({ u, now }) => buyBox(db, u, now),
    'guild/shop/sell': ({ u, body }) => sellItems(u, body),
    // подарок вещи с витрины соклановцу — письмом в почту (19.11.2026)
    'guild/shop/gift': ({ u, body, now }) => giftShop(db, u, body, now),

    // --- обмен ---
    // обмен: с друзьями и (часть «б» гильдий, пока под закрытым тестом — guildb) с участниками своей гильдии
    'trade/options': ({ u, body, now }) => tradeOptions(db, u, Number(body.id), body.rarity, now, { guild: feat(u, 'guildb') }),
    'trade/offer': ({ u, body, now }) => offerTrade(db, u, body, now, { guild: feat(u, 'guildb') }),
    'trade/accept': ({ u, body, now }) => acceptTrade(db, u, Number(body.id), now, { guild: feat(u, 'guildb') }),
    'trade/decline': ({ u, body, now }) => declineTrade(db, u, Number(body.id), now),

    // --- перековка ---
    forge: ({ u, now }) => forgeView(u, now),
    // n — ×N одним запросом (ответ — сколько сделано и почему встали); без n — одна, как раньше (старый клиент)
    'forge/convert': ({ u, body, now }) => (body.n === undefined || body.dry ? forgeConvert(u, body.id, now, !!body.dry) : forgeConvertMany(u, body.id, body.n, now)),
    'forge/upgrade': ({ u, body, now }) => (body.n === undefined || body.dry ? forgeUpgrade(u, body.rarity, body.verse, now, !!body.dry) : forgeUpgradeMany(u, body.rarity, body.verse, body.n, now)),
    'forge/keep': ({ u, body, now }) => forgeKeep(u, body.id, body.on, now),

    // --- сезон и пропуск ---
    // start — с какого острова игрок начнёт следующий сезон (сброс по силе колоды, season.js): только здесь, в окне
    // сезона, — в me его нет (перебор всех карт на каждый запрос ни к чему)
    season: ({ u, now }) => ({ ...seasonView(u, now), start: seasonStartView(u) }),
    'season/claim': ({ u, body }) => (body.all ? claimPassAll(u) : body.over ? claimPassOver(u) : claimPass(u, Number(body.tier), !!body.premium)),
    // путь наград: { at } — одна плитка (кубки плитки, только целое число), { all: true } — всё открытое
    'road/claim': ({ u, body }) => (!isOpen() ? fail('Такой награды на пути нет') : body.all === true ? claimRoadAll(u) : claimRoad(u, body.at)),
    // друзья на шкале пути (27.11.2026): ник, трофеи и ава — лёгкий ответ без профиля
    'road/friends': ({ u }) => roadFriends(db, u),
    'season/buy-pass': () => fail('Премиум-пропуск теперь только за Stars — кнопка в окне сезона'), // за искры не продаётся с 08.11.2026
    'season/report-seen': ({ u }) => { delete u.seasonReport; return {}; },

    // --- картинка «Поделиться картой»: клиент рисует JPEG, сервер хранит один файл на игрока
    // (data/share/<id>.jpg), чтобы Telegram мог взять его по ссылке для сторис ---
    'share/card': ({ u, body }) => {
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.jpg || ''));
      const buf = m ? Buffer.from(m[1], 'base64') : null;
      if (!buf || buf.length < 100 || buf.length > 700_000 || buf[0] !== 0xff || buf[1] !== 0xd8) fail('Не получилось собрать картинку');
      const dir = env.SHARE_DIR || path.join(import.meta.dirname, '..', 'data', 'share');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${u.id}.jpg`), buf);
      return { url: `/share/${u.id}.jpg?v=${Date.now()}` };
    },

    'daily/box': ({ u, now }) => { const r = openDailyBox(u, now); const ny = nyBox(u, now); return ny ? { ...r, ny } : r; }, // сундук дня — условие огня гирлянды
    // Настройки на сервере — напоминания от бота и режим отображения карт (звук, вибрация и эффекты хранит сам телефон).
    settings: ({ u, body }) => {
      const n = (u.notify ||= {});
      if (body.notify !== undefined) { n.off = !body.notify; if (body.notify) n.blocked = false; }
      if (body.firstArt !== undefined) u.firstArt = !!body.firstArt;
      // «Чат гильдии в Telegram» (19.11.2026): упоминания, вызовы на бой и подарки осколков, пока игрока нет в игре
      if (body.gnotify !== undefined) n.guildOff = !body.gnotify;
      return {};
    },

    // Админка в игре (09.11.2026, game/admin-panel.js): найти игрока и выдать ему ресурс. Права — на каждый запрос.
    'admin/kinds': ({ u }) => { needAdmin(u); return { kinds: ADMIN_KINDS, log: adminLog(db) }; },
    'admin/find': ({ u, body, now }) => { needAdmin(u); return adminFind(db, body.q, now); },
    'admin/errors': ({ u, now }) => { needAdmin(u); return { groups: errorGroups(db, now) }; },
    'admin/payments': ({ u, now }) => { needAdmin(u); return paymentsReport(db, now); }, // отчёт по журналу транзакций
    // «Игроки»: удержание, воронка, оплаты и рекламные ссылки (game/analytics.js); adBot — из чего собрать ссылку t.me/<бот>?start=ad_<код>
    // adApp — короткое имя мини-приложения: ссылка сразу в игру t.me/<бот>/<имя>?startapp=ad_<код>
    'admin/stats': ({ u, now }) => { needAdmin(u); return { ...statsView(db, now), ads: adStats(db, now), adBot: env.BOT_USERNAME || null, adApp: env.APP_SHORT_NAME || null }; },
    // игроки одной рекламной ссылки — каждый по отдельности (admin-panel.js adPlayers)
    'admin/adplayers': ({ u, body, now }) => { needAdmin(u); return adPlayers(db, body.code, now); },
    // закрытый тест (game/beta.js): список тестеров и «открыть всем» — вкладка «Тест» админки
    'admin/beta': ({ u, now }) => { needAdmin(u); return { beta: betaView(db, betaGate, now), log: adminLog(db) }; },
    'admin/beta/add': ({ u, body, now }) => {
      needAdmin(u);
      const r = betaAdd(db, body, now);
      if (r.found) return { found: r.found };
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: r.to, toNick: r.toNick, text: r.text });
      return { text: r.text, beta: betaView(db, betaGate, now), log: adminLog(db) };
    },
    'admin/beta/remove': ({ u, body, now }) => {
      needAdmin(u);
      const r = betaRemove(db, body.id);
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: r.to, toNick: r.toNick, text: r.text });
      return { text: r.text, beta: betaView(db, betaGate, now), log: adminLog(db) };
    },
    'admin/beta/open': ({ u, body, now }) => {
      needAdmin(u);
      const r = betaOpen(db, body.key, body.open);
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: u.id, toNick: r.toNick, text: r.text });
      return { text: r.text, beta: betaView(db, betaGate, now), log: adminLog(db) };
    },
    // почта в админке (game/mail.js): отправленные письма, отправить (всем или игроку), отозвать — всё в журнал
    'admin/mail': ({ u, now }) => { needAdmin(u); return { mail: adminMailView(db, now), log: adminLog(db) }; },
    'admin/mail/send': ({ u, body, now }) => {
      needAdmin(u);
      const all = body?.to === 'all';
      const t = all ? null : (Number.isSafeInteger(Number(body?.to)) && Number(body.to) > 0 && loadUser(db, Number(body.to))) || fail('Игрок не найден');
      const r = adminMailSend(db, u, body, now, t);
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: t ? t.id : 0, toNick: t ? t.nick : 'всем', text: r.text });
      return { text: r.text, mail: adminMailView(db, now), log: adminLog(db) };
    },
    'admin/mail/revoke': ({ u, body, now }) => {
      needAdmin(u);
      const r = adminMailRevoke(db, body?.id, now);
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: r.to || 0, toNick: r.to ? String(r.to) : 'всем', text: r.text });
      return { text: r.text, mail: adminMailView(db, now), log: adminLog(db) };
    },
    // ошибки у игроков (game/errors.js): шлёт сама игра (index.html), ответ без профиля
    'client/error': ({ u, body, now }) => reportError(db, u.id, body || {}, now),
    'admin/grant': ({ u, body, now }) => {
      needAdmin(u);
      const to = Number(body.to);
      // себе — прямо в u: иначе сохранение вызывающего в конце запроса затёрло бы выдачу
      const t = to === u.id ? u : (Number.isSafeInteger(to) && to > 0 && loadUser(db, to)) || fail('Игрок не найден');
      const { text } = adminGrant(db, t, body, now);
      if (t !== u) { checkTitles(t); saveUser(db, t); }
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: t.id, toNick: t.nick, text });
      return { text, player: adminPlayer(t, now, db), log: adminLog(db) };
    },
    // уровень своей тянки — только админам, в любом боте, каждая правка — в журнал (admin-panel.js adminSetLevel, 06.12.2026)
    'admin/level': ({ u, body, now }) => {
      needAdmin(u);
      const { text } = adminSetLevel(u, body);
      logGrant(db, { at: now, by: u.id, byNick: u.nick, to: u.id, toNick: u.nick, text });
      return { text };
    },

    // --- «Похвастаться» ---
    brag: ({ u }) => {
      if (u.daily.bragged) return { iskry: 0 };
      u.daily.bragged = true;
      u.iskry += BRAG.iskry;
      return { iskry: BRAG.iskry };
    },
    // Обучение. Старым игрокам (до обучения) оно не навязывается, но доступно из профиля.
    'tutorial/step': ({ u, body }) => { tut(u).step = Math.max(0, Math.min(200, Number(body.step) || 0)); return {}; },
    'tutorial/gift': ({ u }) => { const t = tut(u); if (t.gift) return {}; t.gift = true; return grant(u, TUTORIAL.gift, 'tutorial-gift'); },
    'tutorial/done': ({ u }) => {
      const t = tut(u);
      t.done = true;
      if (t.rewarded) return {};
      t.rewarded = true;
      milestone(db, u.id, 'tutorial');
      return grant(u, TUTORIAL.reward, 'tutorial');
    },
    'tutorial/skip': ({ u }) => { const t = tut(u); t.done = true; if (!t.rewarded) milestone(db, u.id, 'skip'); return {}; },
    'tutorial/restart': ({ u }) => { const t = tut(u); t.step = 0; t.done = false; return {}; },
    // Подсказки по ходу игры (после обучения): каждая показывается один раз — запоминаем, какие уже видел.
    'tutorial/hint': ({ u, body }) => {
      const id = String(body.id || '');
      if (!/^[a-z][a-zA-Z0-9]{1,23}$/.test(id)) return {};
      const t = tut(u);
      t.seen = (t.seen || []).filter((x) => x !== id).concat(id).slice(-60);
      return {};
    },
    // Переключатель в настройках. Включил снова — подсказки покажутся заново.
    'tutorial/hints': ({ u, body }) => { const t = tut(u); t.hints = !!body.on; if (t.hints) t.seen = []; return {}; },
    // Обход нового раздела (обучение гильдий: guildIntro — гильдии открылись, guildTour — разделы своей гильдии)
    // пройден или пропущен — сам он больше не начнётся. Список отдельный от подсказок: переключатель подсказок его не
    // сбрасывает, и подсказки его не вытесняют.
    'tutorial/tour': ({ u, body }) => {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!/^[a-z][a-zA-Z0-9]{1,23}$/.test(id)) return {};
      const t = tut(u);
      t.tours = (t.tours || []).filter((x) => x !== id).concat(id).slice(-20);
      return {};
    },
  };
  function tut(u) {
    if (!u.tutorial) u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; // старые игроки
    return u.tutorial;
  }
  if (DEV) {
    // Только для тестов без Telegram: подкинуть себе искр и круток.
    routes['dev/grant'] = ({ u, body }) => {
      u.iskry += Number(body.iskry) || 0;
      u.tickets.verse += Number(body.verse) || 0;
      u.tickets.std += Number(body.std) || 0;
      if (body.frames) for (const f of ['friend', 'anim', ...SEASON_LOOKS.map((s) => s.frame)]) if (!u.profile.frames.includes(f)) u.profile.frames.push(f);
      // украшения набора акции (26.11.2026, game/looks.js) — для проверок без покупки: { looks: 'goth' }
      if (typeof body.looks === 'string') grantLooks(u, STARS_PACKS.find((p) => p.id === body.looks && p.looks)?.looks);
      if (body.seasonPoints && u.season) u.season.points += Number(body.seasonPoints) || 0;
      if (body.sub) u.sub = { ...(u.sub || {}), until: Date.now() + SUB.days * 86400e3 };
      if (body.autoBattle) u.purchases.autoBattle = true; // автобой без стартового набора — для тестов и симуляций
      // кубки — для проверки того, что зависит от острова (ячейки способностей работают с Сакуры и с Небесного)
      if (body.trophies !== undefined) {
        const was = u.trophies, n = Math.floor(Number(body.trophies));
        u.trophies = n >= 0 ? Math.min(n, 99999) : 0;
        u.stats.island = Math.max(u.stats.island || 0, islandIndex(u.trophies));
        u.stats.best = Math.max(u.stats.best || 0, u.trophies);
        trophiesMoved(u, was);
      }
      return { ok: true };
    };
    // Что телефон сообщает игре об экранной клавиатуре (app.js, kbTrace) — строкой в журнал сервера: как ведёт себя
    // клавиатура, видно только на настоящем телефоне. Только в режиме разработки (тестовый бот; через туннель тоже).
    routes['client/kbtrace'] = ({ u, body }) => {
      const cell = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : String(v ?? '').slice(0, 16));
      const list = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
      const log = list(body.log, 160).filter(Array.isArray).map((e) => e.slice(0, 10).map(cell));
      const line = JSON.stringify({ ua: String(body.ua || '').slice(0, 200), k: cell(body.k), screen: list(body.screen, 2).map(cell), log });
      console.log(`[kb] ${u.id} ${line.slice(0, 12000)}`);
      return {};
    };
  }

  // Повтор после обрыва связи (03.12.2026; клиент — public/net.js). У всех попыток одного запроса игры одна метка x-req.
  // Первая могла дойти и выполниться, а ответ — пропасть в обрыве туннеля: повтор с той же меткой получает её ответ, а
  // действие (крутка, покупка, ход) второй раз не выполняется; пока первая ещё идёт, повтор ждёт её. Ответ помнится
  // REPLAY.ms, меток — не больше REPLAY.max (старые — прочь); профиль (me) не хранится — повтор получает свежий.
  // Метка — игрок, запрос и сама x-req: чужой ответ или ответ другого запроса так не получить. Отказ игры (GameError)
  // повторяется тем же отказом, сбой сервера не запоминается — повтор выполнит запрос заново (первый откатился).
  // Без x-req (опросы, старый клиент, тесты) — как раньше.
  const replay = new Map(); // ключ → { at, uid, p } — идёт; { at, uid, r, me } или { at, uid, err } — готов
  const replayN = { hit: 0, done: 0 };
  // сколько повторов узнано — в журнал раз в минуту, если были: по нему видно, что обрывы ловятся
  setInterval(() => {
    if (!replayN.hit) return;
    console.log(`Повторы запросов после обрыва связи: ${replayN.hit}, из них уже выполненных — ${replayN.done}`);
    replayN.hit = replayN.done = 0;
  }, 60e3).unref();

  async function handle(name, req, body) {
    const xr = String(req.headers?.['x-req'] || '');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(xr) || name === 'roster' || name.startsWith('dev/')) return handleOnce(name, req, body);
    const a = auth(req);
    if (!a) return handleOnce(name, req, body);
    const key = `${a.user.id}|${name}|${xr}`;
    const now = Date.now();
    const hit = replay.get(key);
    if (hit && now - hit.at < REPLAY.ms) {
      replayN.hit++;
      if (hit.p) return hit.p; // первая попытка ещё идёт — её ответ
      replayN.done++;
      if (hit.err) throw hit.err;
      const u = hit.me ? loadUser(db, hit.uid) : null;
      return u ? { ...hit.r, me: meView(u, now) } : hit.r;
    }
    for (const [k, v] of replay) { // Map помнит порядок добавления: первые — самые старые
      if (now - v.at < REPLAY.ms && replay.size < REPLAY.max) break;
      replay.delete(k);
    }
    const p = handleOnce(name, req, body, a);
    const e = { at: now, uid: a.user.id, p };
    replay.set(key, e);
    p.then((r) => { const { me, ...rest } = r || {}; e.r = rest; e.me = !!me; delete e.p; },
      (err) => { if (err instanceof GameError) { e.err = err; delete e.p; } else if (replay.get(key) === e) replay.delete(key); });
    return p;
  }

  // a0 — игрок, которого уже узнал handle (повтор после обрыва): второй раз подпись Telegram не проверяется
  async function handleOnce(name, req, body, a0 = null) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {}; // тело не объектом (null, массив, число) — как пустое
    openNew(Date.now()); // путь наград и новые острова: время пришло — открыты до всего остального в запросе
    if (name === 'roster') return { ok: true, data: roster() };
    if (name.startsWith('dev/') && !(DEV && isLocal(req))) return { status: 403, ok: false, error: 'Недоступно' };
    const a = a0 || auth(req);
    if (!a) return { status: 401, ok: false, error: 'Нужно открыть игру через Telegram' };
    const xl = req.headers['x-lang'];
    if (xl === 'en' || xl === 'ru') a.lang = xl;
    const now = Date.now();

    // Подписка на канал: бот спрашивает Telegram — вне транзакции, игрок потом перечитывается и пишется заново.
    if (name === 'channel/check') {
      tx(db, () => { const r = getOrCreate(a, now); saveUser(db, r.u); });
      const res = channelGate ? await channelCheck(tgBot, a.user.id) : { ok: true, soft: false };
      if (res.soft) ownerAlert('channel-check', `⚠️ <b>Подписку на канал проверить не вышло</b> — игроков пока пускаю без неё: бот должен быть администратором канала. <code>${escHtml(res.error)}</code>`, { every: 3 * 3600e3 });
      const me = tx(db, () => {
        const u = loadUser(db, a.user.id);
        if (channelGate) u.chan = { ok: res.ok, at: Date.now(), ...(res.soft ? { soft: true } : {}) };
        saveUser(db, u);
        return meView(u, Date.now());
      });
      return { ok: true, data: { ok: res.ok, ...(res.soft ? { soft: true } : {}) }, me };
    }

    // Счёт в Stars создаётся запросом в Telegram — вне транзакции.
    // Подарок (body.to — кому, 20.11.2026): тот же набор по той же цене, в payload ещё g — получатель; «Блеск» в подарок —
    // разовая оплата, а не подписка. Название счёта — «Подарок для <ник>: …»
    if (name === 'stars/invoice') {
      const u = tx(db, () => { const r = getOrCreate(a, now); saveUser(db, r.u); return r.u; });
      // акция-конструктор (10.12.2026, game/deal-parts.js): body.parts — какие части оставлены; p — набор из них (цена и
      // состав счёта — его), выбор едет в payload (s) и сверяется перед списанием
      const gift = body.to !== undefined ? checkGift(db, u, body.pack, body.to, now, body.parts) : null;
      const p = gift ? gift.p : checkPack(u, body.pack, now, db, body.parts);
      if (!env.BOT_TOKEN) throw new GameError('Оплата заработает, когда подключим бота');
      const lang = a.lang || u.lang; // счёт показывает Telegram — сразу на языке игрока
      const what = p.sub ? 'Подписка «Блеск»' : p.pass ? 'Премиум-пропуск сезона' : p.once ? 'Стартовый набор' : p.deal || p.nyTickets || p.skin ? p.name : `${p.iskry} ${plural(p.iskry, 'искра', 'искры', 'искр')}`;
      // набор акции недели (20.11.2026): что внутри — тянки на выбор, искры, крутки баннера, эссенция (payments.js dealText)
      const dealIn = p.deal ? dealText(p, lang) : '';
      // подарок: в описании — что именно дарится (у «Блеска» — дни, а не подписка) и что оно придёт в почту
      // «Блеск»: крутки в день — числом (25.11.2026: их стало 2)
      const giftDesc = !gift ? '' : p.sub ? `«Блеск» на ${SUB.days} дней: каждый день ${SUB.dailyIskry} искр и ${SUB.dailyStd} ${plural(SUB.dailyStd, 'крутка', 'крутки', 'круток')}, второй сундук дня, +${SUB.extraWins} наградных побед и ещё один сундук подиума. Придёт в почту игры`
        : p.pass ? 'Премиум-пропуск сезона: премиум-награды на всех уровнях пропуска. Придёт в почту игры'
        : p.once ? `Стартовый набор: ${starterText(p)}. Придёт в почту игры`
        : p.deal ? `«${p.name}»: ${dealIn}. Придёт в почту игры`
        : p.nyTickets || p.skin ? `«${p.name}». Придёт в почту игры` // вращения рулетки и наряд (14.12.2026)
        : `${p.iskry} ${plural(p.iskry, 'искра', 'искры', 'искр')}. Придут в почту игры`;
      const link = await createInvoiceLink(env.BOT_TOKEN, {
        title: gift ? `${tr('Подарок для {0}', lang).replace('{0}', gift.to.nick)}`.slice(0, 32) : tr(what, lang),
        description: gift ? tr(giftDesc, lang) : tr(p.sub ? `30 дней: каждый день ${SUB.dailyIskry} ${plural(SUB.dailyIskry, 'искру', 'искры', 'искр')}, ${SUB.dailyStd} ${plural(SUB.dailyStd, 'крутка', 'крутки', 'круток')} и второй сундук дня, +${SUB.extraWins} наградных побед и ещё один сундук подиума`
          : p.pass ? 'Премиум-награды на всех уровнях пропуска этого сезона'
          : p.once ? starterText(p) // 25.11.2026: «Legendary на выбор, 5 000 искр, 30 круток баннера и автобой навсегда»
          : p.deal ? (p.nySpins ? `${dealIn} — новогодняя акция, одна на игрока` : `${dealIn} — акция недели, один на игрока`)
          : p.nyTickets ? `${p.nyTickets} ${plural(p.nyTickets, 'вращение', 'вращения', 'вращений')} рулетки подарков` // новогодний ивент (14.12.2026)
          : p.skin ? `Наряд навсегда: свой арт тянки. Надеть — в её карточке` : `Пакет искр для игры`, lang),
        payload: JSON.stringify({ u: u.id, p: p.id, ...(gift ? { g: gift.to.id } : {}), ...(p.sel ? { s: p.sel } : {}) }),
        stars: p.stars,
        subscription: !!p.sub && !gift,
      });
      return { ok: true, data: { link } };
    }
    // «Поделиться в чат»: сообщение готовит бот, отправляет сам игрок (Telegram.WebApp.shareMessage). Карта — картинка
    // игрока /share/<id>.jpg с его подписью; приглашение друга (kind: 'invite') — общая картинка, подарок другу и кнопка
    // с реферальной ссылкой (inviteMessage в referral.js). Картинку приглашения Telegram берёт с адреса игры (gameUrl),
    // а если его нет в .env — с адреса, откуда открыта игра (origin).
    if (name === 'share/prepare') {
      if (!env.BOT_TOKEN && !bot) throw new GameError('Отправка в чат работает только в Telegram');
      let result;
      if (body.kind === 'invite') {
        const link = refLink({ id: a.user.id });
        const base = [gameUrl(env), String(body.origin || '')].find((x) => /^https:\/\/[^/?#\s]+\/?$/.test(x || ''));
        if (!/^https:\/\//.test(link) || !base) throw new GameError('Приглашение с картинкой работает только в Telegram');
        result = { id: `inv${now}`, ...inviteMessage(link, new URL(a.lang === 'en' ? INVITE_IMAGE_EN : INVITE_IMAGE, base).href, a.lang) };
      } else {
        const url = String(body.url || '');
        const expected = `/share/${a.user.id}.jpg?v=`;
        const u0 = (() => { try { return new URL(url); } catch { return null; } })();
        if (!u0 || u0.protocol !== 'https:' || !(u0.pathname + u0.search).startsWith(expected) || !/^\d+$/.test(u0.searchParams.get('v') || '')) throw new GameError('Не та картинка');
        result = { type: 'photo', id: `card${now}`, photo_url: url, thumbnail_url: url, caption: String(body.caption || '').slice(0, 900) };
      }
      const msg = await tgBot('savePreparedInlineMessage', {
        user_id: a.user.id, result,
        allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true,
      });
      return { ok: true, data: { id: msg.id } };
    }
    // Оплата деньгами (20.11.2026, game/money.js): заказ и платёж у провайдера — запрос к ЮKassa или lava.top, вне транзакции.
    // pay/create { pack, method: yookassa | lava, via: card | paypal, to?, email?, origin } → { order, url } — ссылку
    // открывает клиент; pay/status { order } — опрос (спрашивает провайдера не чаще раза в PAY.checkSeconds), после
    // оплаты — с me; pay/cancel { order } — игрок бросил оплату: метка «идёт оплата» снимается
    if (name === 'pay/create' || name === 'pay/status' || name === 'pay/cancel') {
      const u0 = tx(db, () => { const r = getOrCreate(a, now); saveUser(db, r.u); return r.u; });
      const data = name === 'pay/create' ? await pay.create(u0.id, body, now, a.lang || u0.lang, String(body.origin || ''))
        : name === 'pay/status' ? await pay.status(u0.id, body.order, now) : pay.cancel(u0.id, body.order);
      return { ok: true, data, ...(name === 'pay/status' && data.status === 'wait' ? {} : { me: meView(loadUser(db, u0.id), Date.now()) }) };
    }

    // тестовая покупка (стенд, TEST_PURCHASES) — и подарок: body.to — кому, проверки как перед списанием
    if (name === 'stars/dev-buy') {
      if (!TEST_BUY && !(DEV && isLocal(req))) throw new GameError('Тестовые покупки выключены');
      const gift = body.to !== undefined;
      tx(db, () => { const r = getOrCreate(a, now); saveUser(db, r.u); if (gift) checkGift(db, r.u, body.pack, body.to, now, body.parts); else checkPack(r.u, body.pack, now, db, body.parts); });
      const got = tx(db, () => (gift ? grantGift(db, a.user.id, body.pack, body.to, `dev-${a.user.id}-${now}`, now, null, body.parts)
        : grantPack(db, a.user.id, body.pack, `dev-${a.user.id}-${now}`, now, null, false, null, body.parts)));
      if (gift) giftNotice(notify, got, now);
      const u = loadUser(db, a.user.id);
      return { ok: true, data: got, me: meView(u, now) };
    }

    // Рекламный пост (24.11.2026): бот присылает админу в личку ролик, текст (promo/telegram/ad-post.html) и кнопку
    // «🎮 Играть бесплатно» со ссылкой t.me/<бот>?start=ad_<код> — пост пересылают продавцу рассылки (admin-panel.js adPost).
    // Запрос в Telegram — вне транзакции; ролик Telegram берёт с адреса игры (gameUrl), а без него — откуда открыта игра.
    if (name === 'admin/adpost') {
      const adm = tx(db, () => { const r = getOrCreate(a, now); saveUser(db, r.u); return r.u; });
      needAdmin(adm);
      if (!env.BOT_TOKEN && !bot) throw new GameError('Пост присылает бот — на сервере без бота нельзя');
      const base = [gameUrl(env), String(body.origin || '')].find((x) => /^https:\/\/[^/?#\s]+\/?$/.test(x || ''));
      const p = adPost(env, body.code, base);
      await tgBot('sendAnimation', { chat_id: adm.id, ...p.msg });
      logGrant(db, { at: now, by: adm.id, byNick: adm.nick, to: adm.id, toNick: adm.nick, text: `Рекламный пост с кнопкой: ${p.link}` });
      return { ok: true, data: { code: p.code, link: p.link } };
    }

    // Возврат звёзд из админки: запрос в Telegram — вне транзакции (game/payments.js refundPurchase)
    if (name === 'admin/refund') {
      const adm = tx(db, () => { const r = getOrCreate(a, now); saveUser(db, r.u); return r.u; });
      needAdmin(adm);
      const res = await refundPurchase(db, String(body.charge || ''), tgBot, now, pay); // pay — возврат денег ЮKassa (game/money.js)
      logGrant(db, { at: now, by: adm.id, byNick: adm.nick, to: res.to, toNick: res.toNick, text: res.text });
      const t = loadUser(db, res.to);
      return { ok: true, data: { text: res.text, player: t ? adminPlayer(t, now, db) : null, log: adminLog(db) }, me: meView(loadUser(db, adm.id), now) };
    }

    // только свои имена: routes['constructor'], routes['toString'] — не запросы (отдавали игроку его запись целиком или 500)
    const fn = Object.hasOwn(routes, name) ? routes[name] : null;
    if (!fn) return { status: 404, ok: false, error: 'Нет такого запроса' };
    takeWarNotes(); // уведомления битвы гильдий от запроса, который упал до записи в базу, — не слать
    const r = tx(db, () => {
      const { u, created } = getOrCreate(a, now);
      // закрытый тест: запросы гильдий — только тем, кому гильдии открыты (вкладки у остальных нет; это от старой страницы)
      if ((name === 'guild' || name.startsWith('guild/')) && !feat(u, 'guild')) fail('Гильдии пока открыты не всем');
      // часть «б» гильдий (обмен и дружеские бои) — свой ключ закрытого теста
      if (/^guild\/(ads?|duels?|req)(\/|$)/.test(name) && !feat(u, 'guildb')) fail('Обмен и бои в гильдии пока открыты не всем');
      // вещи для карт — свой ключ закрытого теста
      if (name.startsWith('item/') && !feat(u, 'items')) fail('Вещи пока открыты не всем');
      // часть «г» гильдий — свой ключ
      if (/^guild\/(war|loot|chest|shop)(\/|$)/.test(name) && !feat(u, 'gwar')) fail('Битвы, сундук и магазин гильдии пока открыты не всем');
      // битвы гильдий идут без фоновых таймеров: начало окна расписания и итог — по запросу игрока. Пока часть «г»
      // на закрытом тесте, по расписанию битвы не начинаются (их запускает админ для своей гильдии).
      // Перед вступлением, выходом и исключением — тоже: состав битвы снимается до того, как он изменится (уход
      // после начала окна — уже после снимка; от этого считается запрет на возврат в гильдию, guild.js backUntil)
      // опрос зрителя атаки (guild/war/watch, раз в секунду) — без этого: ему нужен только ход боя
      // вступление по приглашению из почты (mail/invite, answer 'join', 22.11.2026) — так же, как guild/join
      if (name === 'me' || name === 'guild' || (/^guild\/(war|join|accept|leave|kick)(\/|$)/.test(name) && name !== 'guild/war/watch')
        || (name === 'mail/invite' && body.answer === 'join')) warTick(db, now, u, { open: hasFeature(db, betaGate, 'gwar', 0, false) });
      const data = fn({ u, body, now });
      checkTitles(u);
      saveUser(db, u);
      // Лёгкие ответы: ход в бою и опросы живого боя — без профиля (~13 КБ на каждый ход), пока бой не закончен:
      // до итога в профиле ничего не меняется. Клиент обновляет профиль, только если он пришёл.
      if (LIGHT.has(name) && !data?.result) return { ok: true, data, created };
      return { ok: true, data, created, me: meView(loadUser(db, u.id), now) };
    });
    // ава из Telegram — проверяется в фоне (раз в сутки), ответ не ждёт
    if (avatars && !a.guest) avatars.refresh(a.user.id);
    // уведомления в Telegram — после записи в базу, не задерживая ответ
    if (notify) {
      if (name === 'friends/add' && r.data?.requested) notify.event(r.data.id, 'friend', TEXTS.friend(r.me.nick), now);
      if (name === 'trade/offer') notify.event(Number(body.to), 'trade', TEXTS.trade(r.me.nick), now);
      if (name === 'duel/invite') notify.event(Number(body.id), 'duel', TEXTS.duel(r.me.nick), now);
      // чат гильдии (19.11.2026, разбор чата, п. 9): тем, кого сейчас нет в игре (не заходили GUILD.chat.onlineMs), со
      // своим выключателем и не чаще раза в час на вид (notify.js eventAllowed)
      if (name.startsWith('guild/')) guildNotices(name, r, a.user.id, now);
      // битва гильдий началась / до конца finalHours ч (вторая пачка разбора вкладки «Битва», п. 9): их копит warTick
      // в любом запросе, где он идёт, — тем, кого нет в игре, с выключателем «Чат гильдии в Telegram»
      warNotes(takeWarNotes(), now);
    }
    return r;
  }

  function warNotes(list, now) {
    if (!list.length) return;
    const opts = { offline: GUILD.chat.onlineMs, guild: true };
    const msgs = list.map((n) => ({ id: n.id, kind: n.kind, text: TEXTS[n.kind](...n.args) }));
    if (notify.events) notify.events(msgs, now, opts).catch(() => {});
    else for (const m of msgs) notify.event(m.id, m.kind, m.text, now, opts);
  }

  // Уведомления чата гильдии после запроса: упоминание (guild/say — своё новое сообщение с men), вызов на бой
  // (guild/duel/post — остальным участникам гильдии), подарок осколка (guild/req/give — тому, кто просил)
  function guildNotices(name, r, uid, now) {
    const opts = { offline: GUILD.chat.onlineMs, guild: true };
    const nick = () => r.me?.nick || loadUser(db, uid)?.nick || '';
    if (name === 'guild/say') {
      const m = r.data?.msgs?.findLast?.((x) => x.uid === uid && x.men?.length);
      if (!m) return;
      const text = m.raw.length > 90 ? `${m.raw.slice(0, 88)}…` : m.raw;
      for (const id of m.men) notify.event(id, 'gmention', TEXTS.gmention(nick(), text), now, opts);
    } else if (name === 'guild/duel/post' && r.data?.to) {
      notify.event(r.data.to, 'gduel', TEXTS.gduelTo(nick()), now, opts); // личный вызов — только ему
    } else if (name === 'guild/duel/post') {
      const ids = db.prepare('SELECT user_id FROM guild_members WHERE guild_id = (SELECT guild_id FROM guild_members WHERE user_id = ?) AND user_id != ?').all(uid, uid);
      for (const { user_id: id } of ids) notify.event(id, 'gduel', TEXTS.gduel(nick()), now, opts);
    } else if (name === 'guild/call' && r.data?.called) {
      const c = r.data.called;
      notify.event(c.id, 'gcall', TEXTS.gcall(nick(), c.guild), now, opts);
    } else if (name === 'guild/invite' && r.data?.sent) {
      // приглашение в гильдию (22.11.2026, хозяин игры: «Да, раз в сутки»): приглашённому, которого нет в игре, — не
      // чаще раза в GUILD.invite.notifyHours часов на все приглашения сразу (notify.js NOTIFY.kindGapMs)
      const g = db.prepare('SELECT g.name FROM guild_members m JOIN guilds g ON g.id = m.guild_id WHERE m.user_id = ?').get(uid);
      if (g) notify.event(r.data.sent.id, 'ginvite', TEXTS.ginvite(nick(), g.name), now, opts);
    } else if (name === 'guild/join' && r.data?.requested) {
      // новая заявка — главе и заместителям, кого нет в игре
      const g = db.prepare('SELECT name FROM guilds WHERE id = ?').get(r.data.requested);
      const ids = db.prepare("SELECT user_id FROM guild_members WHERE guild_id = ? AND role != 'member'").all(r.data.requested);
      if (g) for (const { user_id: id } of ids) notify.event(id, 'greq', TEXTS.greq(nick(), g.name), now, opts);
    } else if (name === 'guild/war/remind' && r.data?.lag) {
      for (const x of r.data.lag) notify.event(x.id, 'gwar', TEXTS.gwar(x.left, r.data.hours), now, opts);
    } else if (name === 'guild/req/give' && r.data?.req) {
      const row = db.prepare('SELECT user_id FROM guild_chat WHERE id = ?').get(r.data.msg);
      const q = r.data.req;
      if (row && CARD[q.card]) notify.event(row.user_id, 'ggift', TEXTS.ggift(nick(), CARD[q.card].name, q.got, q.need), now, opts);
    }
  }

  // вебхуки провайдеров оплаты (index.js: POST /pay/yookassa, /pay/lava) — game/money.js hook
  const payHook = (provider, r) => pay.hook(provider, r);

  return { handle, roster, meView, payHook };
}
