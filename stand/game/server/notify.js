// Напоминания от бота в личку игрока.
// Плановые («сундук ждёт», «давно не заходил») — не чаще одного в сутки и только днём по Москве.
// По событию (заявка в друзья, предложение обмена) — сразу, но не чаще раза в час на каждый вид.
// Игрок выключает их в настройках (u.notify.off); если бот заблокирован — больше не пишем (u.notify.blocked).
// Чат гильдии (19.11.2026, разбор чата, п. 9: «упомянули, позвали на бой или подарили осколок, а ты не в игре — бот пишет в
// личку; не чаще раза в час, выключатель в настройках»): виды gmention, gduel, ggift — только тем, кого сейчас нет в игре
// (offline), и у них свой выключатель «Чат гильдии в Telegram» (u.notify.guildOff).
// Бездна (04.12.2026, разбор Бездны, пункт 11): плановые abyssNew (первый день недели Бездны — пятница, с 05.12.2026; до этого
// понедельник) и abyssEnd (четверг вечером) — кому и когда, решает abyssReminder в game/abyss.js; в такой день они вместо
// сундука и «давно не заходил». Неделя в u.notify.abNew / abEnd — неделя Бездны (abyssWeekKey в cards.js).

import { loadUser, saveUser, tx } from './db.js';
import { dayKey, GUILD } from './config.js';
import { abyssWeekKey } from './cards.js';
import { abyssReminder } from './game/abyss.js';
import { botApi } from './telegram.js';
import { tr, botLang } from './i18n.js';

export const NOTIFY = {
  fromHour: 12, toHour: 21, // окно для плановых напоминаний, часы по Москве
  idleHours: 26,            // «давно не заходил» — после стольких часов без входа
  boxIdleHours: 3,          // «сундук ждёт» — если сундук не открыт и игрока не было столько часов
  eventGapMs: 3600e3,       // уведомления по событию одного вида — не чаще раза в час
  // свой промежуток у вида (иначе — eventGapMs): приглашение в гильдию — одному игроку не чаще раза в сутки на все
  // приглашения сразу, даже если зовут несколько гильдий (22.11.2026, хозяин игры: «Да, раз в сутки»; GUILD.invite)
  kindGapMs: { ginvite: GUILD.invite.notifyHours * 3600e3 },
  perRun: 200,              // сколько плановых сообщений за один проход
  everyMs: 10 * 60e3,       // как часто проверять
};
const GUEST_FROM = 9e11; // гости из браузера (не Telegram) — им писать некуда

export const TEXTS = {
  box: 'Сундук дня уже ждёт: внутри искры или крутки. Загляни!',
  idle: 'Тянки скучают! Сундук дня и задания обновились — загляни на подиум.',
  friend: (nick) => `${nick} хочет добавить тебя в друзья`,
  trade: (nick) => `${nick} предлагает обмен осколками`,
  duel: (nick) => `${nick} вызывает тебя на живой бой — вызов ждёт полторы минуты`,
  // чат гильдии (19.11.2026): text — само сообщение (обрезанное), card — имя тянки
  gmention: (nick, text) => `${nick} упоминает тебя в чате гильдии: «${text}»`,
  gduel: (nick) => `${nick} зовёт на дружеский бой в гильдии — вызов ждёт полторы минуты`,
  ggift: (nick, card, got, need) => `${nick} дарит тебе осколок ${card} — собрано ${got} из ${need}`,
  // «Напомнить» о битве гильдий (19.11.2026): сколько атак у игрока осталось и сколько часов до конца
  gwar: (left, hours) => `Битва гильдий идёт — у тебя осталось атак: ${left}, до конца ${hours} ч`,
  // бот сам зовёт в битву (19.11.2026, вторая пачка разбора вкладки «Битва», п. 9): в начале — всем из состава,
  // за GUILD.war.finalHours часов до конца — тем, у кого атаки остались (их копит guild-war.js, шлёт api.js)
  gwstart: (vs, n, hours) => `Битва гильдий началась — против «${vs}». Атак у тебя: ${n}, до конца ${hours} ч`,
  gwend: (left, hours) => `До конца битвы гильдий ${hours} ч — у тебя осталось атак: ${left}`,
  // «Состав», вторая пачка (19.11.2026): личный вызов на бой, «Позвать в игру», новая заявка в гильдию (главе и заместителям)
  gduelTo: (nick) => `${nick} вызывает тебя на дружеский бой в гильдии — вызов ждёт полторы минуты`,
  gcall: (nick, guild) => `${nick} зовёт тебя в игру — гильдия «${guild}» ждёт`,
  greq: (nick, guild) => `${nick} просится в гильдию «${guild}» — заявка ждёт решения`,
  // подарок за звёзды (20.11.2026, payments.js giftNotice): what — что подарено, в винительном («стартовый набор»)
  sgift: (nick, what) => `${nick} дарит тебе ${what} — подарок ждёт в почте игры`,
  // приглашение в гильдию письмом (22.11.2026, game/guild-invite.js): тому, кого позвали, если его нет в игре
  ginvite: (nick, guild) => `${nick} зовёт тебя в гильдию «${guild}» — приглашение ждёт в почте`,
  // Бездна (04.12.2026): новая неделя — тем, кто брал звёзды на прошлой; в последний день недели (четверг) вечером — сколько
  // часов и звёзд осталось
  abyssNew: 'Бездна обновилась: новые залы, злодеи и Луна недели — все звёзды снова ждут!',
  abyssEnd: (hours, left) => `До смены Бездны ${hours} ч — не взято звёзд: ${left}`,
};

const mskHour = (now) => new Date(now + 3 * 3600e3).getUTCHours();

// Какое плановое напоминание пора отправить игроку сейчас, или null.
export function dueReminder(u, now) {
  const n = u.notify || {};
  if (n.off || n.blocked || u.id >= GUEST_FROM) return null;
  const h = mskHour(now);
  if (h < NOTIFY.fromHour || h >= NOTIFY.toHour) return null;
  if (n.lastDay === dayKey(now)) return null;
  const ab = abyssReminder(u, now);
  if (ab === 'wait') return null;
  if (ab) return ab.kind;
  const idle = now - (u.lastSeen || 0);
  if (idle >= NOTIFY.idleHours * 3600e3) return n.idleSince === u.lastSeen ? null : 'idle';
  const boxOpened = u.daily && u.daily.day === dayKey(now) && u.daily.boxOpened;
  if (!boxOpened && idle >= NOTIFY.boxIdleHours * 3600e3) return 'box';
  return null;
}

// Можно ли сейчас прислать уведомление по событию этого вида (и отметить, что прислали).
export function takeEventSlot(u, kind, now) {
  const n = (u.notify ||= {});
  if (n.off || n.blocked || u.id >= GUEST_FROM) return false;
  n.ev ||= {};
  const gap = Object.hasOwn(NOTIFY.kindGapMs, kind) ? NOTIFY.kindGapMs[kind] : NOTIFY.eventGapMs;
  if (n.ev[kind] && now - n.ev[kind] < gap) return false;
  n.ev[kind] = now;
  return true;
}

// То же с условиями: offline — писать, только если игрок не заходил столько мс (в игре он и так увидит), guild — это
// чат гильдии (у него свой выключатель u.notify.guildOff). Слот вида берётся, только если всё остальное позволяет.
export function eventAllowed(u, kind, now, { offline = 0, guild = false } = {}) {
  if (offline && now - (u.lastSeen || 0) < offline) return false;
  if (guild && u.notify?.guildOff) return false;
  return takeEventSlot(u, kind, now);
}

// Картинка к напоминанию (public/visuals/bot/remind-<вид>.jpg, английская — remind-<вид>-en.jpg): проводница с сундуком,
// с подушкой, с письмом, с двумя картами; справа логотип, заголовок и плашка, как у приветствия и команд бота. Собирает
// promo/telegram/make.py remind из чистых артов box|idle|friend|trade.jpg той же папки (вызов на бой — арт обмена).
// Чат гильдии — те же картинки: упоминание — письмо, вызов на бой — вызов, подарок осколка — обмен (две карты);
// подарок за звёзды и приглашение в гильдию — письмо (они приходят в почту). Бездна — своя: проводница ночью на краю
// Бездны (арт итога победы visuals/abyss-victory.webp) с заголовком «бездна»
export const PHOTOS = { box: 'box', idle: 'idle', friend: 'friend', trade: 'trade', duel: 'duel', gmention: 'friend', gduel: 'duel', ggift: 'trade', gwar: 'duel', gwstart: 'duel', gwend: 'duel', gduelTo: 'duel', gcall: 'idle', greq: 'friend', sgift: 'friend', ginvite: 'friend', abyssNew: 'abyss', abyssEnd: 'abyss' };
// Заменил картинку напоминания — подними PHOTO_VER: Telegram берёт картинку по ссылке один раз и дальше шлёт свою копию
// по тому же адресу. 12.11.2026: манга-версии от 07.11 лежали по прежним адресам, и бот пять дней слал прежние глянцевые.
export const PHOTO_VER = 4; // 20.11.2026 — новые обложки карт (обмен, живой бой, «скучают»)
export const photoUrl = (kind, base, lang = 'ru') => new URL(`/visuals/bot/remind-${PHOTOS[kind]}${lang === 'en' ? '-en' : ''}.jpg?v=${PHOTO_VER}`, base).href;
const BLOCKED = /blocked|deactivated|chat not found|403/i;

export function makeNotifier({ db, env, appUrl }) {
  const send = async (id, text, kind) => {
    if (!env.BOT_TOKEN) return;
    const lang = botLang(loadUser(db, id)); // на языке, который игрок выбрал в игре
    text = tr(text, lang);
    const url = appUrl();
    const reply_markup = url ? { inline_keyboard: [[{ text: tr('Открыть UWU', lang), web_app: { url } }]] } : undefined;
    const markBlocked = () => tx(db, () => { const u = loadUser(db, id); if (u) { (u.notify ||= {}).blocked = true; saveUser(db, u); } });
    // сначала с картинкой (Telegram берёт её по ссылке с игры); не вышло, но чат жив — как раньше, текстом
    if (url && PHOTOS[kind]) {
      try {
        await botApi(env.BOT_TOKEN, 'sendPhoto', { chat_id: id, photo: photoUrl(kind, url, lang), caption: text, ...(reply_markup ? { reply_markup } : {}) });
        return;
      } catch (e) {
        if (BLOCKED.test(e.message)) return markBlocked();
      }
    }
    try {
      await botApi(env.BOT_TOKEN, 'sendMessage', { chat_id: id, text, ...(reply_markup ? { reply_markup } : {}) });
    } catch (e) {
      // бот заблокирован или чата нет — больше не пытаемся
      if (BLOCKED.test(e.message)) markBlocked();
    }
  };

  // Уведомление по событию: вызывается из api.js после успешного запроса. opts — eventAllowed (offline, guild).
  const event = (id, kind, text, now = Date.now(), opts = {}) => {
    if (!env.BOT_TOKEN) return;
    const ok = tx(db, () => {
      const u = loadUser(db, id);
      if (!u || !eventAllowed(u, kind, now, opts)) return false;
      saveUser(db, u);
      return true;
    });
    if (ok) send(id, text, kind);
  };

  // Пачка уведомлений по событию — начало битвы гильдий и «до конца N ч» приходят всем составам разом (guild-war.js):
  // отметки — сразу, отправка — по одному с паузой, как у плановых (лимиты Telegram). list — [{ id, kind, text }].
  const events = async (list, now = Date.now(), opts = {}) => {
    if (!env.BOT_TOKEN) return 0;
    const queue = [];
    for (const { id, kind, text } of list) {
      const ok = tx(db, () => {
        const u = loadUser(db, id);
        if (!u || !eventAllowed(u, kind, now, opts)) return false;
        saveUser(db, u);
        return true;
      });
      if (ok) queue.push([id, text, kind]);
    }
    for (const [id, text, kind] of queue) {
      await send(id, text, kind);
      await new Promise((r) => setTimeout(r, 60));
    }
    return queue.length;
  };

  // Плановый проход: отмечаем в базе, потом шлём по одному с паузой (лимиты Telegram).
  const run = async (now = Date.now()) => {
    if (!env.BOT_TOKEN) return 0;
    const h = mskHour(now);
    if (h < NOTIFY.fromHour || h >= NOTIFY.toHour) return 0;
    const ids = db.prepare('SELECT id FROM users WHERE id < ?').all(GUEST_FROM).map((r) => r.id);
    const queue = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (queue.length >= NOTIFY.perRun) break;
      // проход по всем игрокам — частями: при 10 тыс. игроков он шёл бы ~1 с подряд, и все запросы игры стояли бы
      // (24.11.2026, нагрузочная проверка); между частями сервер отвечает игрокам
      if (i && i % 200 === 0) await new Promise((r) => setImmediate(r));
      const job = tx(db, () => {
        const u = loadUser(db, id);
        const k = u && dueReminder(u, now);
        if (!k) return null;
        const n = (u.notify ||= {});
        n.lastDay = dayKey(now);
        if (k === 'idle') n.idleSince = u.lastSeen;
        let text = TEXTS[k];
        if (k === 'abyssNew') n.abNew = abyssWeekKey(now);
        if (k === 'abyssEnd') { const r = abyssReminder(u, now); text = TEXTS.abyssEnd(r.hours, r.left); n.abEnd = abyssWeekKey(now); }
        saveUser(db, u);
        return [text, k];
      });
      if (job) queue.push([id, ...job]);
    }
    for (const [id, text, kind] of queue) {
      await send(id, text, kind);
      await new Promise((r) => setTimeout(r, 60));
    }
    return queue.length;
  };

  const start = () => {
    if (!env.BOT_TOKEN) return;
    setTimeout(() => run().catch(() => {}), 60e3);
    setInterval(() => run().catch(() => {}), NOTIFY.everyMs);
  };

  return { event, events, run, start };
}
