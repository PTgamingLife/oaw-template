// 記帳: this month's expenses of one or more conversations, for the 記帳 page and for the card
// that answers the 記帳本 feature's 指令詞. Read from this app's own records; no AI.
import { noticeCard } from './onboarding.ts';
import { db, T } from './store.ts';

const taipei = (ms = Date.now()) => new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);

/** This month's expenses: total, biggest titles, the last 7 days and the newest entries. */
export async function money(sources: string[]) {
  const month = taipei().slice(0, 7);
  const { data } = await db
    .from(T('records'))
    .select('day,title,amount')
    .eq('kind', 'expense')
    .in('source_id', sources)
    .gte('day', `${month}-01`)
    .order('day', { ascending: true })
    .limit(500);
  const rows = (data ?? []).filter((r: any) => Number.isFinite(r.amount));
  const byTitle = new Map<string, number>();
  for (const r of rows) byTitle.set(r.title, (byTitle.get(r.title) ?? 0) + r.amount);
  const top = [...byTitle.entries()].sort((a, b) => b[1] - a[1]);
  const days = Array.from({ length: 7 }, (_, i) => taipei(Date.now() - (6 - i) * 86400000));
  return {
    month,
    count: rows.length,
    total: rows.reduce((n: number, r: any) => n + r.amount, 0),
    parts: [
      ...top.slice(0, 4).map(([name, amount]) => ({ name, amount })),
      ...(top.length > 4 ? [{ name: '其他', amount: top.slice(4).reduce((n, [, v]) => n + v, 0) }] : []),
    ],
    days: days.map((day) => ({
      day,
      amount: rows.filter((r: any) => r.day === day).reduce((n: number, r: any) => n + r.amount, 0),
    })),
    // The newest entries, so each one can be checked.
    items: rows.slice(-30).reverse().map((r: any) => ({ day: r.day, title: r.title, amount: r.amount })),
  };
}

/** The card for the 記帳本 word: this month's total and where it went. */
export async function moneyCard(sourceId: string, page?: { label: string; uri: string }) {
  const m = await money([sourceId]);
  const nt = (n: number) => `NT$${n.toLocaleString('en-US')}`;
  const body = m.count
    ? [`共 ${m.count} 筆，${nt(m.total)}`, '', ...m.parts.map((p) => `・${p.name} ${nt(p.amount)}`)].join('\n')
    : '這個月還沒有記帳。在這個對話說「午餐 120」，整理後就會出現（說「整理」可以馬上整理）。';
  return noticeCard(`💰 ${Number(m.month.slice(5))} 月花費`, body, page);
}
