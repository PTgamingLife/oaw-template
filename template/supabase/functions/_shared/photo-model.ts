// 讀圖 (pure, testable with Node): what the secretary says about a picture its owner sent.
export type Found = {
  events: { date: string; time: string; title: string; place?: string }[];
  expenses: { date: string; amount: number; note: string }[];
  todos: { text: string }[];
  summary?: string;
};
export const PHOTO_DAILY = 10; // pictures read per day (×3 for 領航者版)
export const PHOTO_BYTES = 2_900_000; // the picture as LINE delivers it

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
export const total = (f: Found) => f.events.length + f.expenses.length + f.todos.length;

/** What the picture is asked for, in the owner's words (from the 記錄整理 piece), or everything. */
export const wantText = (topic: string) => (topic.trim() ? `和「${topic.trim().slice(0, 30)}」有關的內容` : '行程、花費和待辦');

/** The list the owner checks before anything is saved. */
export function foundText(f: Found) {
  const out: string[] = [];
  if (f.summary) out.push(f.summary, '');
  if (f.events.length)
    out.push(`📅 行程（${f.events.length}）`, ...f.events.slice(0, 20).map((e) => `${md(e.date)} ${e.time} ${e.title}${e.place ? `＠${e.place}` : ''}`.replace(/\s+/g, ' ')));
  if (f.events.length > 20) out.push(`…還有 ${f.events.length - 20} 個`);
  if (f.expenses.length)
    out.push('', `💰 花費（${f.expenses.length}）`, ...f.expenses.slice(0, 10).map((e) => `${md(e.date)} ${e.note || '支出'} NT$${e.amount.toLocaleString('en-US')}`));
  if (f.todos.length) out.push('', `✅ 待辦（${f.todos.length}）`, ...f.todos.slice(0, 10).map((t) => t.text));
  out.push('', '圖片上的字可能讀錯，請看過再按「加入」。');
  return out.join('\n').replace(/^\n+/, '').slice(0, 1900);
}

/** What was found, from untrusted JSON (Aprico's answer or the waiting row), or null. */
export function cleanFound(v: any): Found | null {
  if (!v || !Array.isArray(v.events) || !Array.isArray(v.expenses) || !Array.isArray(v.todos)) return null;
  const ymd = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const text = (s: unknown, n: number) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
  return {
    events: v.events
      .filter((e: any) => ymd(e?.date) && text(e?.title, 80))
      .slice(0, 50)
      .map((e: any) => ({ date: e.date, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time) ? e.time : '', title: text(e.title, 80), place: text(e.place, 80) })),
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
