// 專注模式 (pure, testable with Node): the 學習 quiz taken on a page instead of in the chat.
// Leaving the page while a session is under way adds three more questions, twice at most per
// session. The extra questions cost no AI: every question was written with a second wording,
// and the extras use the wording the session itself does not.
import { answer, nextQuiz, nextReview, question, session, wrong, type Choice, type Course, type Log } from './study-model.ts';

export const LEAVE_ADD = 3; // questions added each time
export const LEAVE_MAX = 2; // times per session
export const LEAVE_GRACE_MS = 5000; // a shorter absence is not counted (a slip, a notification)
export type Kind = 'q' | 'r';
export type Focus = {
  started: Record<string, true>; // sessions the owner pressed 開始 on
  away: Record<string, number>; // when the page was last left (ms), per session
  left: Record<string, number>; // penalties given, per session
  more: Record<string, string[]>; // extra question refs, per session
  ans: Record<string, number>; // answers to extras, keyed "session:ref"
};
export type FocusLog = Log & { focus?: Focus };
const key = (kind: Kind, n: number) => `${kind}${n}`;
export const focusOf = (log: FocusLog): Focus => ({ started: {}, away: {}, left: {}, more: {}, ans: {}, ...(log.focus ?? {}) });
const put = (log: FocusLog, f: Focus): FocusLog => ({ ...log, focus: f });

/** The question still waiting in the session's own list, or null. */
const nextOwn = (course: Course, log: Log, kind: Kind, n: number) => (kind === 'q' ? nextQuiz(course, log, n) : nextReview(course, log, n));
export const extras = (log: FocusLog, kind: Kind, n: number) => focusOf(log).more[key(kind, n)] ?? [];
export const nextExtra = (log: FocusLog, kind: Kind, n: number) => extras(log, kind, n).find((ref) => focusOf(log).ans[`${key(kind, n)}:${ref}`] === undefined) ?? null;
/** The wording an extra uses: the one this kind of session does not. */
const wording = (course: Course, kind: Kind, ref: string): Choice => (kind === 'q' ? question(course, ref)!.again : question(course, ref)!);

/** Where the session stands: the question to show now (own ones first, then extras). */
export function standing(course: Course, log: FocusLog, kind: Kind, n: number) {
  const own = kind === 'q' ? session(course, log, n) : wrong(course, log, n);
  const more = extras(log, kind, n);
  const f = focusOf(log);
  const ref = nextOwn(course, log, kind, n);
  const extra = ref ? null : nextExtra(log, kind, n);
  const cur = ref ?? extra;
  const c: Choice | null = !cur ? null : ref ? (kind === 'q' ? question(course, ref)! : question(course, ref)!.again) : wording(course, kind, cur);
  const done = own.filter((r) => (kind === 'q' ? log.quiz : log.review)[`${n}:${r}`] !== undefined).length + more.filter((r) => f.ans[`${key(kind, n)}:${r}`] !== undefined).length;
  return {
    kind,
    n,
    total: own.length + more.length,
    done,
    added: more.length,
    left: f.left[key(kind, n)] ?? 0,
    started: f.started[key(kind, n)] === true,
    current: cur && c ? { ref: cur, extra: !ref, q: c.q, options: c.options } : null,
  };
}

/** The owner pressed 開始: from now on leaving counts. */
export const start = (log: FocusLog, kind: Kind, n: number): FocusLog => put(log, { ...focusOf(log), started: { ...focusOf(log).started, [key(kind, n)]: true } });
/** The page went out of sight at `now`. Only matters once started and while a question waits. */
export function leave(course: Course, log: FocusLog, kind: Kind, n: number, now: number): FocusLog {
  const f = focusOf(log);
  if (!f.started[key(kind, n)] || !standing(course, log, kind, n).current || f.away[key(kind, n)] !== undefined) return log;
  return put(log, { ...f, away: { ...f.away, [key(kind, n)]: now } });
}
/**
 * The page is back at `now`. An absence past the grace time adds three questions (wrong ones
 * first, then others already met), unless this session has had its two. Returns how many were
 * added and how long the owner was away.
 */
export function comeBack(course: Course, log: FocusLog, kind: Kind, n: number, now: number) {
  const f = focusOf(log);
  const k = key(kind, n);
  const since = f.away[k];
  if (since === undefined) return { log, added: 0, awayMs: 0, capped: false };
  const away = { ...f.away };
  delete away[k];
  const awayMs = now - since;
  const open = standing(course, log, kind, n).current;
  if (awayMs < LEAVE_GRACE_MS || !open) return { log: put(log, { ...f, away }), added: 0, awayMs, capped: false };
  if ((f.left[k] ?? 0) >= LEAVE_MAX) return { log: put(log, { ...f, away }), added: 0, awayMs, capped: true };
  const have = new Set(f.more[k] ?? []);
  const met: string[] = [];
  for (let d = 1; d <= Math.min(n, course.days.length); d++) course.days[d - 1].questions.forEach((_, i) => met.push(`${d}.${i}`));
  const missed = (ref: string) => Object.entries(log.quiz).some(([q, pick]) => q.endsWith(`:${ref}`) && pick !== question(course, ref)!.answer);
  const pool = met.filter((ref) => !have.has(ref) && !log.flag[ref]);
  const picked = [...pool.filter(missed), ...pool.filter((r) => !missed(r))].slice(0, LEAVE_ADD);
  return {
    log: put(log, { ...f, away, left: { ...f.left, [k]: (f.left[k] ?? 0) + 1 }, more: { ...f.more, [k]: [...have, ...picked] } }),
    added: picked.length,
    awayMs,
    capped: false,
  };
}

/** One answer on the page. Null when it is not the question that is waiting. */
export function answerOn(course: Course, log: FocusLog, kind: Kind, n: number, ref: string, pick: number) {
  if (!Number.isInteger(pick) || pick < 0 || pick > 3) return null;
  const now = standing(course, log, kind, n).current;
  if (!now || now.ref !== ref) return null;
  if (!now.extra) {
    const done = answer(course, log, kind, n, ref, pick);
    if (!done) return null;
    const c = kind === 'q' ? question(course, ref)! : question(course, ref)!.again;
    return { log: { ...done.log, focus: log.focus } as FocusLog, right: done.right, answer: c.answer, explain: c.explain };
  }
  const c = wording(course, kind, ref);
  const f = focusOf(log);
  return { log: put(log, { ...f, ans: { ...f.ans, [`${key(kind, n)}:${ref}`]: pick } }), right: pick === c.answer, answer: c.answer, explain: c.explain };
}
