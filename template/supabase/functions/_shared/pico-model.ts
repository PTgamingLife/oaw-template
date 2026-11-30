// 煩惱獸 皮可 (pure, testable with Node): the mascot grows as its owner uses the secretary.
// Two kinds of food: 光球 (how often the owner talked to it, at most 30 a day, handed out the
// day after) and ⚡ 心電感應 (one for each scheduled 回顧). Food floats around the mascot until the
// owner taps it; when both needs of a stage are met it glows, and another tap makes it grow.
export const STAGES = ['egg', 'baby', 'teen', 'adult', 'pro'] as const;
/** What each stage needs to grow into the next (the last stage needs nothing). */
export const NEED = [
  { talk: 20, rev: 1 },
  { talk: 100, rev: 3 },
  { talk: 300, rev: 6 },
  { talk: 800, rev: 12 },
];
export const TALK_A_DAY = 30;
export const DEFAULT_NAME = '皮可';

export type Pico = {
  name: string;
  stage: number; // index into STAGES
  talk: number; // food eaten towards the next stage
  rev: number;
  floatTalk: number; // food waiting to be tapped
  floatRev: number;
  through: string; // talk has been handed out up to and including this day
  revSeen: number; // scheduled 回顧 already turned into ⚡
};

const int = (v: unknown, max = 100000) => (Number.isSafeInteger(v) && (v as number) >= 0 ? Math.min(v as number, max) : 0);
export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 8) : '') || DEFAULT_NAME;

/** Stored state, cleaned. A new one starts as an egg and counts from `yesterday` on. */
export function cleanPico(v: any, yesterday: string, reviews: number): Pico {
  const fresh = !v || typeof v !== 'object';
  return {
    name: cleanName(v?.name),
    stage: Math.min(int(v?.stage), STAGES.length - 1),
    talk: int(v?.talk),
    rev: int(v?.rev),
    floatTalk: int(v?.floatTalk),
    floatRev: int(v?.floatRev),
    through: /^\d{4}-\d{2}-\d{2}$/.test(v?.through ?? '') ? v.through : yesterday,
    // Reviews from before the mascot existed do not count: everyone starts from the egg.
    revSeen: fresh ? reviews : int(v?.revSeen),
  };
}

/**
 * Hand out new food. `talkByDay` = how often the owner talked on each day (only finished days,
 * after `through`, count); `reviews` = scheduled 回顧 so far.
 */
export function feed(p: Pico, talkByDay: Record<string, number>, yesterday: string, reviews: number): Pico {
  let add = 0;
  for (const [day, n] of Object.entries(talkByDay)) if (day > p.through && day <= yesterday) add += Math.min(TALK_A_DAY, int(n));
  return {
    ...p,
    floatTalk: p.floatTalk + add,
    floatRev: p.floatRev + Math.max(0, reviews - p.revSeen),
    through: yesterday > p.through ? yesterday : p.through,
    revSeen: Math.max(p.revSeen, reviews),
  };
}

const need = (p: Pico) => NEED[p.stage] ?? null;
export const ready = (p: Pico) => Boolean(need(p)) && p.talk >= need(p)!.talk && p.rev >= need(p)!.rev;

/** A tap that eats everything floating around it. */
export const eat = (p: Pico): Pico => ({ ...p, talk: p.talk + p.floatTalk, rev: p.rev + p.floatRev, floatTalk: 0, floatRev: 0 });

/** A tap on a glowing mascot: the next stage; what was eaten beyond the need carries over. */
export function evolve(p: Pico): Pico {
  if (!ready(p)) return p;
  const n = need(p)!;
  return { ...p, stage: p.stage + 1, talk: p.talk - n.talk, rev: p.rev - n.rev };
}

/** What the page draws: no numbers, only how full each half of the bar is. */
export function picoView(p: Pico) {
  const n = need(p);
  const part = (have: number, want: number) => Math.round(Math.min(1, have / want) * 100) / 100;
  return {
    name: p.name,
    stage: p.stage,
    image: STAGES[p.stage],
    floatTalk: p.floatTalk,
    floatRev: p.floatRev,
    bar: n ? { talk: part(p.talk, n.talk), rev: part(p.rev, n.rev) } : { talk: 1, rev: 1 },
    ready: ready(p),
    grown: !n,
  };
}
