// 預約表單 on a 事業官方帳號 (領航者版): the pure parts, testable with Node. A booking is a
// request the owner answers themselves: nothing here checks free slots or capacity.

export type BookingForm = { title: string; note: string; phoneRequired: boolean };
export const FORM_DEFAULT: BookingForm = { title: '線上預約', note: '', phoneRequired: false };
/** The owner's form settings; anything missing falls back to the default. */
export function cleanForm(v: unknown): BookingForm {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const s = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  return { title: s(o.title, 30) || FORM_DEFAULT.title, note: s(o.note, 300), phoneRequired: o.phoneRequired === true };
}

export type Booking = { name: string; phone: string; day: string; time: string; people: number; note: string };
/** How many requests one customer may send in a day. */
export const BOOKINGS_PER_DAY = 3;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * A customer's request, cleaned, or the name of the first field that is wrong. `today` is the
 * Taipei date (YYYY-MM-DD): a booking is for today or later, within a year.
 */
export function cleanBooking(v: unknown, form: BookingForm, today: string): { booking: Booking } | { issue: string } {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const s = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const name = s(o.name, 30);
  if (!name) return { issue: 'name' };
  const phone = s(o.phone, 20).replace(/[^\d+\-# ]/g, '');
  if (phone ? phone.replace(/\D/g, '').length < 6 : form.phoneRequired) return { issue: 'phone' };
  const day = s(o.day, 10);
  const limit = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  if (!DAY.test(day) || Number.isNaN(Date.parse(day)) || day < today || day > limit) return { issue: 'day' };
  const time = s(o.time, 5);
  if (!TIME.test(time)) return { issue: 'time' };
  const people = Number(o.people);
  if (!Number.isInteger(people) || people < 1 || people > 99) return { issue: 'people' };
  return { booking: { name, phone, day, time, people, note: s(o.note, 200) } };
}
export const BOOKING_ISSUE: Record<string, string> = {
  name: '請填寫姓名。',
  phone: '請填寫可以聯絡到你的電話。',
  day: '請選擇今天或之後的日期。',
  time: '請選擇時間。',
  people: '人數請填 1 到 99。',
  too_many: '今天送出的預約太多了，請明天再試，或直接傳訊息給我們。',
  closed: '這個帳號目前沒有開放預約。',
};

/**
 * What the secretary account is told: that there is a new booking, and where to read it. The
 * customer's details stay in this account's own database.
 */
export const LINK_MARK = '\n🔗';
export const bookingNotice = (manageUrl: string) => `有新預約，請到事業官方帳號的管理頁查看。${manageUrl ? LINK_MARK + manageUrl : ''}`;
/** A notice's words and its link (only a LIFF address of LINE is ever turned into a button). */
export function splitLink(text: string) {
  const at = text.lastIndexOf(LINK_MARK);
  const url = at >= 0 ? text.slice(at + LINK_MARK.length).trim() : '';
  return at >= 0 && /^https:\/\/liff\.line\.me\/[\w\-./?=&]+$/.test(url) ? { text: text.slice(0, at), url } : { text, url: '' };
}

/** 格子功能: what a menu cell opens instead of its designed content. */
export const FEATURES = ['', 'booking', 'divine', 'games', 'scratch'] as const;
export type Feature = (typeof FEATURES)[number];
export const FEATURE_NAME: Record<string, string> = { booking: '預約表單', divine: '今日卜卦', games: '小遊戲', scratch: '刮刮樂' };
/** Eight slots, one per menu cell; unknown values become '' (the designed content). */
export const cleanFeatures = (v: unknown): Feature[] =>
  Array.from({ length: 8 }, (_, i) => {
    const f = Array.isArray(v) ? v[i] : '';
    return (FEATURES as readonly string[]).includes(f) ? (f as Feature) : '';
  });

/**
 * 小遊戲: three games hosted on Aprico's own site (played on the customer's phone; scores stay
 * there, nothing is sent anywhere and no prize is given). The owner picks which ones to show.
 */
export const GAMES = ['more-minesweeper', 'stair-kids-pro', 'cat-box'] as const;
export type Game = (typeof GAMES)[number];
/** The owner's choice, in the fixed order; never empty (nothing chosen means all three). */
export function cleanGames(v: unknown): Game[] {
  const picked = GAMES.filter((g) => Array.isArray(v) && v.includes(g));
  return picked.length ? picked : [...GAMES];
}
