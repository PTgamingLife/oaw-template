// 顯示介面 (?view=show&slot=N): the data one orb's page needs. The page can only draw the
// layouts listed in orb-model.ts (FACES); everything here is read from this app's own
// database, limited to the orb's own conversation.
import { pieceOf } from './orb-logic.ts';
import { FACE_NAME, type Orb } from './orb-model.ts';
import { tallyData } from './orb-run.ts';
import { countToday, db, T } from './store.ts';
import { dailyCap } from './caps.ts';

type Line = Parameters<typeof tallyData>[2];
const taipei = (ms = Date.now()) => new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);

/** This month's expenses of one conversation: total, biggest titles, and the last 7 days. */
async function money(sources: string[]) {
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

/**
 * Pages of one orb's 顯示介面. The face the owner chose is the home page (first). A calendar orb
 * that also keeps expenses gets a 記帳 page, and a money orb that also has events gets a 行事曆
 * page, so what was recorded can be seen without a second orb.
 */
async function tabsOf(orb: Orb, sources: string[]) {
  const CAL = { key: 'calendar', label: '行事曆' },
    MONEY = { key: 'money', label: '記帳' };
  const has = async (kind: string) => {
    const { count } = await db.from(T('records')).select('id', { count: 'exact', head: true }).eq('kind', kind).in('source_id', sources);
    return (count ?? 0) > 0;
  };
  if (orb.face === 'calendar') {
    const record = pieceOf(orb, 'record');
    const said = /花費|支出|記帳|開銷|帳/.test(`${record?.text ?? ''}${record?.params?.topic ?? ''}${record?.params?.how ?? ''}`);
    return said || (await has('expense')) ? [CAL, MONEY] : [];
  }
  // 統計圖表 with a money layout (not the group counting layouts).
  if (orb.face === 'stats' && !['rank', 'detail'].includes(orb.template)) return (await has('event')) ? [MONEY, CAL] : [];
  return [];
}

async function notes(sources: string[]) {
  const { data } = await db
    .from(T('records'))
    .select('id,kind,day,time,title,amount,done,created_at')
    .in('source_id', sources)
    .gte('created_at', new Date(Date.now() - 30 * 86400000).toISOString())
    .order('created_at', { ascending: false })
    .limit(80);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    kind: r.kind,
    day: r.day ?? '',
    time: r.time ?? '',
    title: r.title,
    amount: r.amount ?? null,
    done: r.done === true,
    at: r.created_at,
  }));
}

/**
 * `count: true` runs the 統計 piece now (it uses the owner's AI quota, so it only happens when
 * the owner presses the button, at most 20 times a day).
 */
export async function showData(orb: Orb, owner: string, line: Line, body: any, requestId: string) {
  if (!orb.face) throw Error('orb_no_face');
  // An orb serving several conversations shows them together; 統計 counts its first group.
  const sources = orb.targets.map((t) => (t === 'me' ? owner : t));
  const source = orb.targets.find((t) => t !== 'me') ?? owner;
  const head = { slot: orb.slot, name: orb.name, face: orb.face, faceName: FACE_NAME[orb.face], template: orb.template };
  const tabs = await tabsOf(orb, sources).catch(() => []);
  if (orb.face === 'calendar') {
    if (body.tab === 'money' && tabs.length) return { ...head, tabs, tab: 'money', money: await money(sources) };
    return { ...head, tabs, tab: 'calendar' };
  }
  if (orb.face === 'notes') {
    if (Number.isSafeInteger(body.id) && typeof body.done === 'boolean')
      await db.from(T('records')).update({ done: body.done }).eq('id', body.id).in('source_id', sources).eq('kind', 'todo');
    return { ...head, notes: await notes(sources) };
  }
  const piece = source === owner ? null : pieceOf(orb, 'stats');
  let tally = null,
    tallyNote = '';
  if (piece && body.count === true) {
    if ((await countToday(`tally:${source}`, await dailyCap(20))) < 0) tallyNote = '今天統計的次數已達上限，明天再試。';
    else {
      const d = await tallyData(piece, source, line, requestId);
      if (d === 'quota') tallyNote = '本月 AI 額度已用完，暫時無法統計。';
      else if (d === 'empty') tallyNote = `目前還沒有人登記${(piece.params as any).subject}。`;
      else if (!d) tallyNote = '暫時無法統計，請稍後再試。';
      else
        tally = {
          count: d.totals.count,
          total: d.totals.total,
          items: d.totals.perItem.map(([name, qty]) => ({ name, qty })),
          people: d.totals.people.map((p) => ({ who: d.nameOf(p.who), lines: p.lines, amount: p.amount, values: p.values })),
          sums: d.totals.sums,
        };
    }
  }
  // A money orb's second page is the calendar, which the page draws itself.
  if (body.tab === 'calendar' && tabs.length) return { ...head, tabs, tab: 'calendar' };
  return {
    ...head,
    ...(tabs.length ? { tabs, tab: 'money' } : {}),
    subject: piece ? String((piece.params as any).subject) : '',
    canCount: Boolean(piece),
    measures: piece ? (((piece.params as any).measures ?? []) as { name: string; unit: string }[]) : [],
    tally,
    tallyNote,
    money: await money(sources),
  };
}
