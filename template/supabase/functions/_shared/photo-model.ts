// 讀圖 (pure, testable with Node): what the secretary says about a picture its owner sent,
// and how what it read is fitted into what is already on the calendar.
export type FoundEvent = { date: string; time: string; title: string; place: string; note: string; sure: boolean };
export type Found = {
  events: FoundEvent[];
  expenses: { date: string; amount: number; note: string }[];
  todos: { text: string }[];
  summary?: string;
};
export type Kept = { id: number; day: string; time: string; title: string; place: string; note: string };
export const PHOTO_DAILY = 10; // pictures read per day (×3 for 領航者版)
export const PHOTO_BYTES = 2_900_000; // the picture as LINE delivers it

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
export const total = (f: Found) => f.events.length + f.expenses.length + f.todos.length;
export const doubts = (f: Found) => f.events.filter((e) => !e.sure);
/** The same, without the entries the AI was not sure about. */
export const sureOnly = (f: Found): Found => ({ ...f, events: f.events.filter((e) => e.sure) });

/** What the picture is asked for, in the owner's words (from the 記錄整理 piece), or everything. */
export const wantText = (topic: string) => (topic.trim() ? `和「${topic.trim().slice(0, 30)}」有關的內容` : '行程、花費和待辦');

const eventLine = (e: FoundEvent) => `${md(e.date)} ${e.time} ${e.title}${e.place ? `＠${e.place}` : ''}${e.note ? `｜${e.note.length > 24 ? `${e.note.slice(0, 24)}…` : e.note}` : ''}`.replace(/\s+/g, ' ');

/** The list the owner checks before anything is saved. Doubtful entries are listed apart. */
export function foundText(f: Found) {
  const out: string[] = [];
  const sure = f.events.filter((e) => e.sure),
    unsure = doubts(f);
  if (f.summary) out.push(f.summary, '');
  if (sure.length) out.push(`📅 行程（${sure.length}）`, ...sure.slice(0, 24).map(eventLine));
  if (sure.length > 24) out.push(`…還有 ${sure.length - 24} 個`);
  if (unsure.length) out.push('', `❓ 不確定要不要記（${unsure.length}）`, ...unsure.slice(0, 10).map(eventLine), ...(unsure.length > 10 ? [`…還有 ${unsure.length - 10} 個`] : []));
  if (f.expenses.length)
    out.push('', `💰 花費（${f.expenses.length}）`, ...f.expenses.slice(0, 8).map((e) => `${md(e.date)} ${e.note || '支出'} NT$${e.amount.toLocaleString('en-US')}`));
  if (f.todos.length) out.push('', `✅ 待辦（${f.todos.length}）`, ...f.todos.slice(0, 8).map((t) => t.text));
  out.push('', unsure.length ? '「加入」只記確定的；「全部加入」連不確定的一起記。已經在行事曆上的同一個行程會更新內容，不會重複。' : '圖片上的字可能讀錯，請看過再按「加入」。已經在行事曆上的同一個行程會更新內容，不會重複。');
  return out.join('\n').replace(/^\n+/, '').slice(0, 1950);
}

/** What was found, from untrusted JSON (Aprico's answer or the waiting row), or null. */
export function cleanFound(v: any): Found | null {
  if (!v || !Array.isArray(v.events) || !Array.isArray(v.expenses) || !Array.isArray(v.todos)) return null;
  const ymd = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const text = (s: unknown, n: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  return {
    events: v.events
      .filter((e: any) => ymd(e?.date) && text(e?.title, 80))
      .slice(0, 80)
      .map((e: any) => ({ date: e.date, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time) ? e.time : '', title: text(e.title, 80), place: text(e.place, 80), note: text(e.note, 200), sure: e.sure !== false })),
    expenses: v.expenses
      .filter((e: any) => ymd(e?.date) && Number.isSafeInteger(e?.amount) && e.amount > 0)
      .slice(0, 50)
      .map((e: any) => ({ date: e.date, amount: e.amount, note: text(e.note, 60) })),
    todos: v.todos
      .map((t: any) => ({ text: text(t?.text, 120) }))
      .filter((t: any) => t.text)
      .slice(0, 50),
    summary: text(v.summary, 60),
  };
}

const squash = (s: string) => s.replace(/[\s：:，,、｜|／/()（）]/g, '').toLowerCase();
/** The same event said two ways: same day, and one title begins with the other. */
export const sameEvent = (day: string, title: string, k: Kept) => {
  const a = squash(title),
    b = squash(k.title);
  return k.day === day && Boolean(a) && Boolean(b) && (a.startsWith(b) || b.startsWith(a));
};

/**
 * Fit the events read from a picture into what the calendar already holds: an event that is
 * already there (same day, same name) is updated, the rest are added. Reading the same
 * picture twice therefore never makes doubles. A time or place already on the calendar is
 * kept when the picture gives none.
 */
export function fitEvents(found: FoundEvent[], kept: Kept[]) {
  const add: FoundEvent[] = [];
  const change: { id: number; before: Kept; after: Omit<Kept, 'id'> }[] = [];
  const used = new Set<number>();
  for (const e of found) {
    const hit = kept.find((k) => !used.has(k.id) && sameEvent(e.date, e.title, k));
    if (!hit) {
      add.push(e);
      continue;
    }
    used.add(hit.id);
    const after = { day: e.date, time: e.time || hit.time, title: e.title, place: e.place || hit.place, note: e.note || hit.note };
    if (after.time !== hit.time || after.title !== hit.title || after.place !== hit.place || after.note !== hit.note) change.push({ id: hit.id, before: hit, after });
  }
  return { add, change };
}
