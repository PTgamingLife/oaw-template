// 刮刮樂 on a 事業官方帳號 (領航者版): the pure parts, testable with Node. The owner sets up
// to five prizes, each with a chance and a number of cards; the draw happens on the server,
// once per customer per day (or once for the whole round), so a card cannot be scratched again.

export type Prize = { name: string; rate: number; limit: number };
export type Scratch = {
  on: boolean;
  title: string;
  note: string;
  /** Shown when nothing was won. */
  miss: string;
  every: 'day' | 'once';
  /** Starting the activity again raises the round: everyone may play again, counts start over. */
  round: number;
  prizes: Prize[];
};
export const PRIZES_MAX = 5;
export const SCRATCH_DEFAULT: Scratch = { on: false, title: '刮刮樂', note: '', miss: '這次沒有中獎，謝謝參加！', every: 'day', round: 1, prizes: [] };

const s = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Prizes with a name, a chance of 0.1–100 % and 1–9,999 cards; the chances never add up past 100 %. */
export function cleanPrizes(v: unknown): Prize[] {
  const out: Prize[] = [];
  let sum = 0;
  for (const p of Array.isArray(v) ? v : []) {
    const name = s(p?.name, 20);
    const rate = Math.round(Number(p?.rate) * 10) / 10;
    const limit = Number(p?.limit);
    if (!name || !(rate >= 0.1 && rate <= 100) || !Number.isInteger(limit) || limit < 1 || limit > 9999) continue;
    if (out.some((o) => o.name === name) || sum + rate > 100.0001) continue;
    sum += rate;
    out.push({ name, rate, limit });
    if (out.length === PRIZES_MAX) break;
  }
  return out;
}
export function cleanScratch(v: unknown): Scratch {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const round = Number(o.round);
  const prizes = cleanPrizes(o.prizes);
  return {
    // An activity without prizes cannot be switched on.
    on: o.on === true && prizes.length > 0,
    title: s(o.title, 30) || SCRATCH_DEFAULT.title,
    note: s(o.note, 200),
    miss: s(o.miss, 60) || SCRATCH_DEFAULT.miss,
    every: o.every === 'once' ? 'once' : 'day',
    round: Number.isInteger(round) && round >= 1 && round <= 99999 ? round : 1,
    prizes,
  };
}

/** Which card a customer is on: one per day, or one for the whole round. */
export const slotOf = (sc: Scratch, today: string) => (sc.every === 'once' ? 'once' : today);

/**
 * One draw. `roll` is a number in [0, 100); `given` says how many of each prize are already
 * out. A prize that has run out leaves its share to "nothing won". Returns the prize name or ''.
 */
export function draw(prizes: Prize[], given: Record<string, number>, roll: number) {
  let edge = 0;
  for (const p of prizes) {
    edge += p.rate;
    if (roll < edge) return (given[p.name] ?? 0) < p.limit ? p.name : '';
  }
  return '';
}

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
/** A 6-letter redeem code from random bytes. */
export const codeOf = (bytes: Uint8Array) => Array.from(bytes.slice(0, 6), (b) => CODE[b % 32]).join('');
export const cleanCode = (v: unknown) => {
  const c = typeof v === 'string' ? v.toUpperCase().replace(/[\s-]/g, '') : '';
  return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : '';
};

/** What the secretary account is told (no customer details). */
export const winNotice = (prize: string, manageUrl: string) => `刮刮樂有人中獎：「${prize}」。到管理頁核銷兌獎碼。${manageUrl ? '\n🔗' + manageUrl : ''}`;
