// Pure runtime helpers for 光球 (testable with Node): which orb answers a conversation,
// the database cron jobs a set of orbs needs, and the arithmetic of a 「統計」 tally.
import { GROUP_ONLY, ME_ONLY, type Orb, type Piece } from './orb-model.ts';
import { addMinutes, NIGHT_WAIT_MINUTES, type Daily } from './daily-model.ts';

/** The lit orbs serving one conversation ('me' or a group id), in slot order. */
export const orbsFor = (orbs: Orb[], target: string) =>
  orbs.filter((o) => o.on && o.targets.includes(target));
/**
 * One conversation as a single orb: the confirmed pieces of every lit orb serving it, minus
 * the ones that cannot run there (group-only pieces in the owner's chat and the reverse).
 * Name, face and 性格 are the first orb's, and `pieceOf` finds the first orb's piece, so when
 * two orbs disagree the lower slot wins. `parts` keeps the real orbs (each has its own 指令).
 */
export function orbFor(orbs: Orb[], target: string): (Orb & { parts: Orb[] }) | null {
  const out = target === 'me' ? GROUP_ONLY : ME_ONLY;
  const parts = orbsFor(orbs, target).map((o) => ({
    ...o,
    target,
    targets: [target],
    pieces: o.pieces.filter((p) => p.params && !out.includes(p.type)),
  }));
  return parts.length ? { ...parts[0], pieces: parts.flatMap((o) => o.pieces), parts } : null;
}
/**
 * Two lit orbs may hold the same 定時提醒 for one conversation (for example the first orb and
 * a template placed on another). True when an earlier one (lower slot, then lower piece id)
 * already sends exactly this at this time to `target`, so this one stays quiet there.
 */
export function pushTwin(orbs: Orb[], orb: Orb, piece: Piece, target: string) {
  const sig = (p: Piece) => p.type === 'push' && p.params && ['time', 'day', 'show', 'say'].map((k) => p.params![k] ?? '').join('|');
  const mine = sig(piece);
  return (
    Boolean(mine) &&
    orbsFor(orbs, target).some((o) =>
      o.pieces.some((p) => sig(p) === mine && (o.slot < orb.slot || (o.slot === orb.slot && p.id < piece.id))),
    )
  );
}
/** True when some orb (lit or not) is set to this conversation. */
export const orbClaims = (orbs: Orb[], target: string) => orbs.some((o) => o.targets.includes(target));
export const pieceOf = (orb: Orb | null, type: Piece['type']) =>
  orb?.pieces.find((p) => p.type === type && p.params) ?? null;

/** Taipei HH:MM → a daily pg_cron expression in UTC. */
export function cronAt(hhmm: string, days = '') {
  const [h, m] = hhmm.split(':').map(Number);
  // Before 08:00 in Taipei it is still the day before in UTC, so the weekdays move back one.
  const dow = (list: number[]) => list.map((d) => (h < 8 ? (d + 6) % 7 : d)).sort().join(',');
  return `${m} ${(h + 16) % 24} * * ${days === 'weekdays' ? dow([1, 2, 3, 4, 5]) : days === 'weekend' ? dow([0, 6]) : '*'}`;
}

/**
 * When the nightly organise run starts. The run is one for the whole account, so when several
 * lit orbs name a time the earliest wins; '' when none does (the usual 20:55).
 */
export const organizeTime = (orbs: Orb[]) =>
  orbs
    .filter((o) => o.on)
    .flatMap((o) => o.pieces)
    .filter((p) => p.type === 'record' && p.params?.time)
    .map((p) => String(p.params!.time))
    .sort()[0] ?? '';

/** Every time a lit orb organises at, earliest first (features of one orb may differ). */
export const organizeTimes = (orbs: Orb[]) => [
  ...new Set(orbs.filter((o) => o.on).flatMap((o) => o.pieces).filter((p) => p.type === 'record' && p.params?.time).map((p) => String(p.params!.time))),
].sort();

export type CronJob = { name: string; cron: string };
/**
 * Jobs for the lit orbs: the nightly organise run (20:55), one per 定時提醒 piece, and
 * one per 統計 piece with a closing time (the result goes to the owner privately).
 * 每日關心 (`daily`) adds the morning briefing and the evening questions; with the evening
 * questions on, the organise run waits for the answers (it runs right after the last one,
 * and this job is the fallback when the owner does not answer).
 */
export function cronJobs(orbs: Orb[], daily: Daily | null = null, reviewTime = ''): CronJob[] {
  const night = daily?.night.on ? daily.night.time : '';
  const jobs: CronJob[] = [
    // 每日關心's evening questions come first when they are on; else the owner's time, else 20:55.
    { name: 'digest', cron: cronAt(night ? addMinutes(night, NIGHT_WAIT_MINUTES) : organizeTime(orbs) || '20:55') },
  ];
  // Other organise times the owner set (the run takes whatever is new, so each is one more run).
  if (!night) organizeTimes(orbs).slice(1, 3).forEach((t, i) => jobs.push({ name: `digest${i + 2}`, cron: cronAt(t) }));
  // 回顧: looked at every day at its time; it only goes out when one is due.
  if (reviewTime) jobs.push({ name: 'review', cron: cronAt(reviewTime) });
  if (daily?.morning.on) jobs.push({ name: 'morning', cron: cronAt(daily.morning.time) });
  if (night) jobs.push({ name: 'night', cron: cronAt(night) });
  for (const o of orbs.filter((o) => o.on))
    for (const p of o.pieces) {
      if (!p.params) continue;
      if (p.type === 'push')
        jobs.push({ name: `push-${o.slot}-${p.id}`, cron: cronAt(String(p.params.time), String(p.params.days ?? '')) });
      if (p.type === 'stats' && p.params.close)
        jobs.push({ name: `stats-${o.slot}-${p.id}`, cron: cronAt(String(p.params.close)) });
      // 學習: the evening quiz and the next-morning review.
      if (p.type === 'study')
        jobs.push(
          { name: `studyq-${o.slot}-${p.id}`, cron: cronAt(String(p.params.time)) },
          { name: `studyr-${o.slot}-${p.id}`, cron: cronAt(String(p.params.review)) },
        );
    }
  return jobs.slice(0, 30);
}
export function parseJob(name: string) {
  if (name === 'digest') return { kind: 'digest' as const, slot: 0, piece: 0 };
  // 'remind-…' names come from jobs registered by an older version; they run as 定時提醒.
  const m = name.match(/^(push|remind|stats|studyq|studyr)-([1-4])-(\d{1,3})$/);
  if (!m) return null;
  if (m[1] === 'studyq' || m[1] === 'studyr') return { kind: m[1] as 'studyq' | 'studyr', slot: Number(m[2]), piece: Number(m[3]) };
  return { kind: (m[1] === 'stats' ? 'stats' : 'push') as 'push' | 'stats', slot: Number(m[2]), piece: Number(m[3]) };
}

/** Start of today's counting window (Taipei) as an ISO time: `open` today, else midnight. */
export function windowStart(open: string, now = Date.now()) {
  const day = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
  return new Date(`${day}T${open || '00:00'}:00+08:00`).toISOString();
}

export type TallyEntry = { who: string; item: string; qty: number; note: string; line: number; values?: number[] };
type Item = { name: string; price: number };

/**
 * Apply entries in line order. dedupe 'last': a member's newest line replaces their earlier
 * ones (qty 0 cancels). 'sum': quantities add up per item (qty 0 clears that item).
 */
export function tallyTotals(entries: TallyEntry[], items: Item[], dedupe: 'last' | 'sum', measures = 0) {
  type Mine = { qty: number; note: string; values: number[] };
  const zero = () => Array.from({ length: measures }, () => 0);
  const vals = (e: TallyEntry) => zero().map((_, i) => Number(e.values?.[i]) || 0);
  const byWho = new Map<string, Map<string, Mine>>();
  const lastLine = new Map<string, number>();
  for (const e of [...entries].sort((a, b) => a.line - b.line)) {
    let mine = byWho.get(e.who) ?? new Map<string, Mine>();
    if (dedupe === 'last' && lastLine.get(e.who) !== e.line) mine = new Map();
    lastLine.set(e.who, e.line);
    const had = mine.get(e.item);
    if (e.qty === 0) mine.delete(e.item);
    else if (dedupe === 'sum' && had)
      mine.set(e.item, { qty: had.qty + e.qty, note: e.note || had.note, values: had.values.map((v, i) => v + vals(e)[i]) });
    else mine.set(e.item, { qty: e.qty, note: e.note, values: vals(e) });
    byWho.set(e.who, mine);
  }
  const price = new Map(items.map((i) => [i.name, i.price]));
  const perItem = new Map<string, number>();
  const people: { who: string; lines: string[]; amount: number; values: number[] }[] = [];
  let total = 0;
  const sums = zero();
  for (const [who, mine] of byWho) {
    if (!mine.size) continue;
    let amount = 0;
    const lines: string[] = [];
    const own = zero();
    for (const [item, v] of mine) {
      perItem.set(item, (perItem.get(item) ?? 0) + v.qty);
      amount += (price.get(item) ?? 0) * v.qty;
      v.values.forEach((x, i) => ((own[i] += x), (sums[i] += x)));
      lines.push(`${item}×${v.qty}${v.note ? `（${v.note}）` : ''}`);
    }
    total += amount;
    people.push({ who, lines, amount, values: own.map((x) => Math.round(x)) });
  }
  return { perItem: [...perItem.entries()], people, total, count: people.length, sums: sums.map((x) => Math.round(x)) };
}

/** Card text for a tally. `nameOf` turns a speaker label back into a display name. */
export function tallyText(
  t: ReturnType<typeof tallyTotals>,
  subject: string,
  showNames: boolean,
  nameOf: (label: string) => string,
  unclear: { who: string; text: string }[] = [],
  measures: { name: string; unit: string }[] = [],
) {
  if (!t.count) return `目前還沒有人登記${subject}。`;
  const out = [`共 ${t.count} 人`, ...t.perItem.map(([item, qty]) => `・${item}：${qty}`)];
  if (t.total) out.push(`合計 ${t.total} 元`);
  const est = (values: number[]) => measures.map((m, i) => `${m.name} ${values[i] ?? 0}${m.unit}`).join('、');
  if (measures.length) out.push(`估算合計：${est(t.sums)}`);
  if (showNames) {
    out.push('', '明細');
    for (const p of t.people)
      out.push(`${nameOf(p.who)}：${p.lines.join('、')}${p.amount ? ` ${p.amount} 元` : ''}${measures.length ? `（${est(p.values)}）` : ''}`);
  }
  if (unclear.length) {
    out.push('', '看不懂的訊息（請本人再說一次）');
    for (const u of unclear.slice(0, 5)) out.push(`${nameOf(u.who)}：${u.text}`);
  }
  if (measures.length) out.push('', '※ 估算值只憑文字推估，僅供參考。');
  return out.join('\n').slice(0, 1900);
}
