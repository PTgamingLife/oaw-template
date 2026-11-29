// 領航者版 事業官方帳號: the pure parts (testable with Node). This account serves the owner's
// customers. The owner keeps nothing private here (that is the AI secretary account's job);
// they only design the account and decide how the AI answers.

import { cleanFeatures, cleanForm, cleanGames, FORM_DEFAULT, type BookingForm, type Feature, type Game } from './booking-model.ts';
import { cleanScratch, SCRATCH_DEFAULT, type Scratch } from './scratch-model.ts';

/**
 * What the owner can set: whether the AI answers customers, how often per customer a day, and
 * which events are sent to their secretary account (each one uses a LINE push there).
 */
export type Outward = {
  ai: boolean;
  cap: number;
  notifyHuman: boolean;
  notifyCap: boolean;
  digest: boolean;
  /** 群發: how many times a day the owner lets this account send to every friend (1–10). */
  broadcastDaily: number;
  /** 格子功能: what each menu cell opens ('' = its designed content). */
  features: Feature[];
  /** 預約表單: the owner's form settings, and whether a new booking is told to the secretary. */
  booking: BookingForm;
  notifyBooking: boolean;
  /** 小遊戲: which of the hosted games the games cell lists. */
  games: Game[];
  /** 刮刮樂: the activity, and whether a win is told to the secretary (off unless switched on). */
  scratch: Scratch;
  notifyScratch: boolean;
};
export const OUTWARD_DEFAULT: Outward = {
  ai: true,
  cap: 5,
  notifyHuman: true,
  notifyCap: true,
  digest: true,
  broadcastDaily: 3,
  features: cleanFeatures(null),
  booking: FORM_DEFAULT,
  notifyBooking: true,
  games: cleanGames(null),
  scratch: SCRATCH_DEFAULT,
  notifyScratch: false,
};
export const CAP_MIN = 1;
export const CAP_MAX = 20;

/** Saved settings, cleaned; anything missing or out of range falls back to the default. */
export function cleanOutward(v: unknown): Outward {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const cap = Number(o.cap);
  const daily = Number(o.broadcastDaily);
  return {
    ai: typeof o.ai === 'boolean' ? o.ai : OUTWARD_DEFAULT.ai,
    cap: Number.isInteger(cap) && cap >= CAP_MIN && cap <= CAP_MAX ? cap : OUTWARD_DEFAULT.cap,
    notifyHuman: typeof o.notifyHuman === 'boolean' ? o.notifyHuman : OUTWARD_DEFAULT.notifyHuman,
    notifyCap: typeof o.notifyCap === 'boolean' ? o.notifyCap : OUTWARD_DEFAULT.notifyCap,
    digest: typeof o.digest === 'boolean' ? o.digest : OUTWARD_DEFAULT.digest,
    broadcastDaily: Number.isInteger(daily) && daily >= 1 && daily <= 10 ? daily : OUTWARD_DEFAULT.broadcastDaily,
    features: cleanFeatures(o.features),
    booking: cleanForm(o.booking),
    games: cleanGames(o.games),
    scratch: cleanScratch(o.scratch),
    notifyScratch: o.notifyScratch === true,
    notifyBooking: typeof o.notifyBooking === 'boolean' ? o.notifyBooking : OUTWARD_DEFAULT.notifyBooking,
  };
}

/** Owner messages that still work in this chat: connecting, binding, and changing the design. */
const OWNER_KINDS = ['connect', 'bind', 'design', 'apply', 'cancel'];
export const ownerPasses = (kind: string, text: string) =>
  OWNER_KINDS.includes(kind) || /^(領航者)?[A-HJ-NP-Z2-9]{12}$/.test(text.toUpperCase().replace(/[\s-]/g, ''));

/** A customer asking for a person rather than the AI. */
export const wantsHuman = (text: string) =>
  /真人|人工|專人|客服|找人|有人在嗎|有人嗎|請.{0,4}(聯絡|回電|回覆)我|跟.{0,3}(老闆|店長|負責人).{0,3}(說|講|聯絡)/.test(text);

export const OWNER_TITLE = '這是你的事業官方帳號';
export const OWNER_BODY =
  '這裡是給顧客用的，私人的行程、記帳和待辦請到你的 AI 秘書帳號。要調整這個帳號，請打開管理頁；也可以傳「修改：你的需求」。';
export const HUMAN_TEXT = '好的，已經通知負責人，會盡快親自回覆你。';
export const PAUSED_TEXT = 'AI 回覆目前暫時停用。請直接留言，我們看到後會盡快回覆你。';
export const capText = (cap: number) => `今天的 AI 回覆次數已用完（每天 ${cap} 則）。明天可以再問，或直接留言給我們。`;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);
const who = (name: string) => (name.trim() ? `顧客「${clip(name.trim(), 20)}」` : '一位顧客');
/** What the owner reads on their secretary account. */
export const humanNotice = (name: string, text: string) => `${who(name)}想找真人：${clip(text.trim(), 120)}`;
export const capNotice = (name: string, cap: number) => `${who(name)}今天的 AI 回覆已達上限（${cap} 則），之後的訊息需要你親自回覆。`;

// ---- 每晚顧客摘要: counted on the outward account, sent to the secretary once a night ----
/** When the summary goes out (Taipei). */
export const DIGEST_TIME = '21:00';
export const DIGEST_MARK = '【今日顧客摘要】';
const NAMES_MAX = 5;
/** What happened since the last summary. `people` are customers who asked for a person. */
export type Tally = { friends: number; messages: number; ai: number; human: number; capped: number; bookings: number; scratch: number; wins: number; people: string[] };
export type TallyKey = 'friends' | 'messages' | 'ai' | 'human' | 'capped' | 'bookings' | 'scratch' | 'wins';
const count = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? Math.min(v as number, 99999) : 0);
export function cleanTally(v: unknown): Tally {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    friends: count(o.friends),
    messages: count(o.messages),
    ai: count(o.ai),
    human: count(o.human),
    capped: count(o.capped),
    bookings: count(o.bookings),
    scratch: count(o.scratch),
    wins: count(o.wins),
    people: (Array.isArray(o.people) ? o.people : []).filter((n) => typeof n === 'string' && n.trim()).slice(0, NAMES_MAX),
  };
}
/** One more of `key`; a customer who asked for a person is remembered by name (first five). */
export function bump(tally: Tally, key: TallyKey, name = ''): Tally {
  const next = { ...tally, [key]: tally[key] + 1 };
  const who = name.trim().slice(0, 20);
  if (key === 'human' && who && !next.people.includes(who) && next.people.length < NAMES_MAX)
    next.people = [...next.people, who];
  return next;
}
export const hasActivity = (t: Tally) => t.friends + t.messages + t.ai + t.human + t.capped + t.bookings + t.scratch > 0;
/** The summary the owner reads on their secretary account. `md` is the date, like 11/29. */
export function digestText(t: Tally, md: string) {
  const lines = [`${DIGEST_MARK}${md}`, `新好友 ${t.friends} 位｜顧客訊息 ${t.messages} 則｜AI 回覆 ${t.ai} 則`];
  if (t.human) lines.push(`想找真人 ${t.human} 位${t.people.length ? `：${t.people.join('、')}${t.human > t.people.length ? ' 等' : ''}` : ''}`);
  if (t.capped) lines.push(`AI 回覆達上限 ${t.capped} 位`);
  if (t.bookings) lines.push(`新預約 ${t.bookings} 筆`);
  if (t.scratch) lines.push(`刮刮樂 ${t.scratch} 次，中獎 ${t.wins} 次`);
  return lines.join('\n');
}

// ---- 第 4 顆光球 on the secretary account: what the outward account sent, newest first ----
export type FeedRow = { id: string; text: string; created_at: string };
/** Nightly summaries and instant notices of the last `days` days, each newest first. */
export function splitFeed(rows: FeedRow[], now: number, days = 7) {
  const since = now - days * 86400000;
  const recent = rows
    .filter((r) => typeof r?.text === 'string' && Date.parse(r.created_at) >= since)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const item = (r: FeedRow) => ({ id: r.id, at: r.created_at, text: r.text.replace(DIGEST_MARK, '').slice(0, 600) });
  return {
    digests: recent.filter((r) => r.text.startsWith(DIGEST_MARK)).slice(0, days).map(item),
    notices: recent.filter((r) => !r.text.startsWith(DIGEST_MARK)).slice(0, 50).map(item),
  };
}
