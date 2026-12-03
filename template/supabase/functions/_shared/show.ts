// 顯示介面 (?view=show&slot=N): the data one orb's page needs. The page can only draw the
// layouts listed in orb-model.ts (FACES); everything here is read from this app's own
// database, limited to the orb's own conversation.
import { pieceOf } from './orb-logic.ts';
import { FACE_NAME, type Orb } from './orb-model.ts';
import { tallyData } from './orb-run.ts';
import { countToday, db, T } from './store.ts';
import { dailyCap } from './caps.ts';

import { money } from './money.ts';
import { pagesOf, type Feature } from './feature-model.ts';

type Line = Parameters<typeof tallyData>[2];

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

/**
 * Recent records of these conversations. `kinds` keeps only those kinds (all when omitted);
 * `stash` true reads the 庫存 (archived) ones, false the others, over a longer span.
 */
async function notes(sources: string[], kinds?: string[], stash?: boolean) {
  let q = db
    .from(T('records'))
    .select('id,kind,day,time,title,amount,done,note,created_at')
    .in('source_id', sources);
  if (kinds) q = q.in('kind', kinds);
  if (stash !== undefined) q = q.eq('archived', stash);
  const { data } = await q
    .gte('created_at', new Date(Date.now() - (stash ? 365 : 30) * 86400000).toISOString())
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
    note: r.note ?? '',
    at: r.created_at,
  }));
}

/**
 * `count: true` runs the 統計 piece now (it uses the owner's AI quota, so it only happens when
 * the owner presses the button, at most 20 times a day).
 */
export async function showData(orb: Orb, owner: string, line: Line, body: any, requestId: string): Promise<Record<string, unknown>> {
  // An orb serving several conversations shows them together; 統計 counts its first group.
  const sources = orb.targets.map((t) => (t === 'me' ? owner : t));
  const source = orb.targets.find((t) => t !== 'me') ?? owner;
  if (orb.features) {
    if (!pagesOf(orb.features).length) throw Error('orb_no_face');
    return featurePage(orb, orb.features, sources, owner, line, body, requestId);
  }
  if (!orb.face) throw Error('orb_no_face');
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

/**
 * An orb of features: each feature with a page is one tab (the first placed is home). The
 * answer names an older face and layout, so the page draws it with the layouts it already has.
 */
async function featurePage(orb: Orb, features: Feature[], sources: string[], owner: string, line: Line, body: any, requestId: string): Promise<Record<string, unknown>> {
  const tabs = pagesOf(features);
  const tab = tabs.find((t) => t.key === body.tab) ?? tabs[0];
  const f = features.find((x) => x.key === tab.key)!;
  const head = { slot: orb.slot, name: orb.name, faceName: tab.label, tabs, tab: tab.key };
  if (f.key === 'calendar') return { ...head, face: 'calendar', template: 'month' };
  if (f.key === 'money') return { ...head, face: 'stats', template: f.cfg.layout, full: true, subject: '', canCount: false, measures: [], tally: null, tallyNote: '', money: await money(sources) };
  if (f.key === 'todo') {
    // 待辦備忘: to-dos and what was noted down (events and expenses have pages of their own).
    // A long press moves one to 庫存 and back; the page shows either the 庫存 or the rest.
    const KINDS = ['todo', 'life'];
    if (Number.isSafeInteger(body.id) && typeof body.archived === 'boolean')
      await db.from(T('records')).update({ archived: body.archived }).eq('id', body.id).in('source_id', sources).in('kind', KINDS);
    const stash = body.stash === true;
    return { ...head, face: 'notes', template: f.cfg.layout, mixed: true, stash, notes: await notes(sources, KINDS, stash) };
  }
  // 卜卦 and 學習 have pages of their own: this tab leads there.
  if (f.key === 'divine') return { ...head, face: 'link', link: { title: '今日一卦', text: '心裡默想今天最在意的一件事，點 6 次龜殼成卦。一天只占一卦，不用 AI 額度。', label: '開始卜卦', view: 'divine' } };
  if (f.key === 'study') return { ...head, face: 'link', link: { title: '考試學習', text: '每天的題目會在你設定的時間傳來。這裡可以看進度、每天的分數和還沒學會的重點。', label: '打開學習紀錄', view: 'study' } };
  // 群組統計, and 自由設定 with a page: drawn like an older orb of that face.
  const old = await showData({ ...orb, features: undefined, face: f.key === 'tally' ? 'stats' : f.cfg.face, template: f.key === 'tally' ? f.cfg.layout : f.cfg.template }, owner, line, body, requestId);
  return { ...old, ...head };
}
