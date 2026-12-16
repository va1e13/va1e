// Украшения из акций (26.11.2026, акция «Сладкая тьма»): рамка, титул, фон профиля, витрина и набор эмодзи — каталог в
// public/cosmetics.js (PROFILE_BGS, SHOWCASES, EMOTE_PACKS), что входит в набор — поле looks у набора STARS_PACKS
// (config.js). Выдаются навсегда: покупка (payments.js grantPack), подарок — когда получатель забрал письмо (mail.js
// grantMail). Возврат покупки снимает их (payments.js revokeDeal): надетое снимается, титул — на «Перекус дня».
// Хранение: рамка — u.profile.frames (как награды рамок), титул — u.profile.titles, фоны — u.profile.bgs (надет — bg),
// витрины — u.profile.stages (надета — stage), эмодзи — u.profile.emotes (наборы).
import { TITLES, EMOTES } from '../config.js';
import { PROFILE_BGS, SHOWCASES, EMOTE_PACKS } from '../../public/cosmetics.js';

const listOf = (u, k) => (u.profile[k] ||= []);
const put = (list, v) => (list.includes(v) ? false : (list.push(v), true));

// Выдать украшения набора; возвращает, что из них добавилось ({ frame, title, bg, stage, emotes }) — уже бывшее не повторяется.
export function grantLooks(u, L) {
  const out = {};
  if (!L) return out;
  if (L.frame && put(listOf(u, 'frames'), L.frame)) out.frame = L.frame;
  if (L.title && TITLES[L.title] && put(listOf(u, 'titles'), L.title)) out.title = L.title;
  if (L.bg && PROFILE_BGS[L.bg] && put(listOf(u, 'bgs'), L.bg)) out.bg = L.bg;
  if (L.stage && SHOWCASES[L.stage] && put(listOf(u, 'stages'), L.stage)) out.stage = L.stage;
  if (L.emotes && EMOTE_PACKS[L.emotes] && put(listOf(u, 'emotes'), L.emotes)) out.emotes = L.emotes;
  return out;
}

// Снять украшения набора (возврат покупки): из списков игрока и с него самого. u меняется, сохраняет вызывающий.
// Возвращает строки для текста возврата.
export function revokeLooks(u, L) {
  if (!L) return [];
  const pr = u.profile, out = [];
  const drop = (k, v) => { const list = pr[k] || []; const i = list.indexOf(v); if (i < 0) return false; list.splice(i, 1); return true; };
  if (L.frame && drop('frames', L.frame)) { if (pr.frame === L.frame) pr.frame = null; out.push('рамка'); }
  if (L.title && drop('titles', L.title)) { if (pr.title === L.title) pr.title = pr.titles.includes('snack') ? 'snack' : pr.titles[0] || 'snack'; out.push('титул'); }
  if (L.bg && drop('bgs', L.bg)) { if (pr.bg === L.bg) pr.bg = null; out.push('фон профиля'); }
  if (L.stage && drop('stages', L.stage)) { if (pr.stage === L.stage) pr.stage = null; out.push('витрина'); }
  if (L.emotes && drop('emotes', L.emotes)) {
    out.push('эмодзи');
    // из колоды — тоже; пустая колода — снова по умолчанию
    const ids = EMOTE_PACKS[L.emotes]?.ids || [];
    if (Array.isArray(pr.emoDeck)) { pr.emoDeck = pr.emoDeck.filter((e) => !ids.includes(e)); if (!pr.emoDeck.length) delete pr.emoDeck; }
  }
  return out.length ? [`украшения сняты: ${out.join(', ')}`] : [];
}

// Колода эмодзи игрока (26.11.2026): выбранная (u.profile.emoDeck) — только то, что ещё его; не выбирал или пусто — по умолчанию
export function emoDeckOf(u) {
  const own = (u?.profile?.emoDeck || []).filter((e) => emoteOk(u, e)).slice(0, EMOTES.deck);
  return own.length ? own : [...EMOTES.defaultDeck];
}
// Выбор колоды (setProfile в progress.js): массив своих эмодзи без повторов, от одной до EMOTES.deck
export function setEmoDeck(u, deck) {
  if (!Array.isArray(deck) || !deck.length || deck.length > EMOTES.deck || new Set(deck).size !== deck.length) return false;
  if (!deck.every((e) => emoteOk(u, e))) return false;
  u.profile.emoDeck = [...deck];
  return true;
}

// Можно ли игроку прислать эту эмоцию (бой — duel.js emote, стикер в чате гильдии — guild.js chatSay): прежние десять — всем,
// из набора акции — тому, у кого набор есть
export const emoteOk = (u, e) => typeof e === 'string'
  && (EMOTES.ids.includes(e) || (u?.profile?.emotes || []).some((k) => EMOTE_PACKS[k]?.ids.includes(e)));
