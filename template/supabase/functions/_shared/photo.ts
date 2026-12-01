// 讀圖 at work: a picture the owner sends in their own chat (a timetable, a calendar
// screenshot, a poster, a receipt). The secretary asks first (reading costs AI quota), reads
// only on 讀這張圖, shows what it found — entries it is not sure about listed apart — and saves
// only on 加入. What it looks for follows the 記錄整理 piece of the owner's own chat. An event
// already on the calendar is updated, not doubled, and the last save can be undone.
// The picture itself is never stored. Pictures in groups are not read.
import { noticeCard, quotaCard } from './onboarding.ts';
import { dailyCap } from './caps.ts';
import { digestRows } from './digest.ts';
import { lineClient, statelessToken } from './line.ts';
import { orbFor, pieceOf } from './orb-logic.ts';
import { loadOrbs } from './orbs.ts';
import { cleanFound, doubts, fitEvents, foundText, sureOnly, total, wantText, PHOTO_BYTES, PHOTO_DAILY, type Found, type Kept } from './photo-model.ts';
import { apricoKey, countToday, db, env, T } from './store.ts';

const LAST = 'photo:last',
  FOUND = 'photo:found',
  UNDO = 'photo:undo';
const REPLY_WAIT = 40000; // a reply must go out within a minute; a slower read is pushed instead
async function get(key: string, minutes: number) {
  const { data } = await db.from(T('pending')).select('proposal,created_at').eq('line_user_id', key).maybeSingle();
  return data && Date.now() - new Date(data.created_at).getTime() <= minutes * 60000 ? data.proposal : null;
}
const put = (key: string, proposal: unknown) => db.from(T('pending')).upsert({ line_user_id: key, proposal, created_at: new Date().toISOString() });
const forget = (...keys: string[]) => db.from(T('pending')).delete().in('line_user_id', keys);
const buttons = (card: any, items: [string, string][]) => ({
  ...card,
  quickReply: { items: items.map(([label, data]) => ({ type: 'action', action: { type: 'postback', label, data, displayText: label } })) },
});
const record = async () => pieceOf(orbFor(await loadOrbs(), 'me'), 'record');
const lineToken = () => statelessToken(env('LINE_MSG_ID'), env('LINE_MSG_SECRET'));

/** A picture from the owner: remember which one and ask. */
export async function photoAsk(message: any) {
  if (message?.contentProvider?.type && message.contentProvider.type !== 'line') return null;
  await put(LAST, { id: String(message.id) });
  const want = wantText(String((await record())?.params?.topic ?? ''));
  return buttons(noticeCard('🖼 收到一張圖片', `要我讀出圖片裡${want}嗎？\n\n讀一張會用到一些 AI 額度。讀完會先給你看，按「加入」才會記下來。圖片不會保存。`), [
    ['讀這張圖', 'photo:read'],
    ['不用', 'photo:no'],
  ]);
}

async function read() {
  const last: any = await get(LAST, 30);
  if (!last?.id) return noticeCard('🖼 讀圖', '找不到剛才的圖片，請再傳一次。');
  if ((await countToday('photo', await dailyCap(PHOTO_DAILY))) < 0) return noticeCard('🖼 讀圖', '今天讀圖的次數已達上限，明天再試。');
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(last.id)}/content`, {
    headers: { Authorization: `Bearer ${await lineToken()}` },
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!res?.ok) return noticeCard('🖼 讀圖', '這張圖片已經拿不到了，請再傳一次。');
  const type = (res.headers.get('content-type') ?? '').split(';')[0];
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!['image/jpeg', 'image/png'].includes(type)) return noticeCard('🖼 讀圖', '只能讀 JPG 或 PNG 圖片。');
  if (bytes.length > PHOTO_BYTES) return noticeCard('🖼 讀圖', '這張圖片太大了。請截圖要讀的部分，或用一般畫質再傳一次。');
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const piece = await record();
  const base = env('APRICO_URL'),
    key = await apricoKey();
  const ai =
    base && key
      ? await fetch(`${base}/vision`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: `photo-${last.id}-${Date.now().toString(36)}`.slice(0, 80),
            image: { type, data: btoa(bin) },
            today: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10),
            focus: String(piece?.params?.topic ?? ''),
            sort: String(piece?.params?.how ?? ''),
          }),
          signal: AbortSignal.timeout(110000),
        }).catch(() => null)
      : null;
  if (ai?.status === 402) return quotaCard(env('APRICO_SUBSCRIBE_URL'));
  const found = ai?.ok ? cleanFound(await ai.json().catch(() => null)) : null;
  if (!found) return noticeCard('🖼 讀圖', '暫時無法讀這張圖，請稍後再試。');
  await forget(LAST);
  if (!total(found)) return noticeCard('🖼 讀完了', `${found.summary ? `${found.summary}\n\n` : ''}圖片裡沒有找到${wantText(String(piece?.params?.topic ?? ''))}。`);
  await put(FOUND, found);
  const unsure = doubts(found).length;
  return buttons(noticeCard(`🖼 讀到 ${total(found)} 筆${unsure ? `（${unsure} 筆不確定）` : ''}`, foundText(found)), [
    ['加入', 'photo:save'],
    ...(unsure ? ([['全部加入', 'photo:all']] as [string, string][]) : []),
    ['不要', 'photo:drop'],
  ]);
}

/** Read now. A read that outlasts the reply window goes on in the background and is pushed. */
async function readSoon(owner: string) {
  const work = read().catch(() => noticeCard('🖼 讀圖', '暫時無法讀這張圖，請稍後再試。'));
  const first = await Promise.race([work, new Promise<null>((done) => setTimeout(() => done(null), REPLY_WAIT))]);
  if (first) return first;
  const later = work.then(async (card) => lineClient(await lineToken()).push(owner, [card])).catch(() => {});
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(later);
  return noticeCard('🖼 還在讀', '這張圖內容比較多，讀好了會直接傳給你（大約一分鐘內）。');
}

/** Save what the owner accepted. Events fit into the calendar; the rest are added. */
async function save(found: Found, owner: string) {
  const days = found.events.map((e) => e.date).sort();
  const { data: kept } = days.length
    ? await db.from(T('records')).select('id,day,time,title,place,note').eq('kind', 'event').eq('source_id', owner).gte('day', days[0]).lte('day', days[days.length - 1]).limit(1000)
    : { data: [] };
  const fit = fitEvents(found.events, (kept ?? []) as Kept[]);
  const rows = [
    ...fit.add.map((e) => ({ kind: 'event', day: e.date, time: e.time, title: e.title, amount: null, place: e.place, note: e.note, source_id: owner })),
    ...digestRows({ expenses: found.expenses, todos: found.todos } as any, owner).map((r) => ({ ...r, note: '' })),
  ];
  const { data: added, error } = rows.length ? await db.from(T('records')).insert(rows).select('id') : { data: [], error: null };
  if (error) return null;
  for (const c of fit.change) await db.from(T('records')).update(c.after).eq('id', c.id).eq('kind', 'event');
  await put(UNDO, { ids: (added ?? []).map((r: any) => r.id), before: fit.change.map((c) => c.before) });
  return { events: fit.add.length, changed: fit.change.length, same: found.events.length - fit.add.length - fit.change.length };
}

async function undo(owner: string) {
  const u: any = await get(UNDO, 1440);
  const ids = (Array.isArray(u?.ids) ? u.ids : []).filter((n: unknown) => Number.isSafeInteger(n)).slice(0, 200);
  const before = (Array.isArray(u?.before) ? u.before : []).filter((k: any) => Number.isSafeInteger(k?.id)).slice(0, 200);
  if (!ids.length && !before.length) return noticeCard('🖼 讀圖', '沒有可以復原的內容（只能復原最近一次、一天內的加入）。');
  if (ids.length) await db.from(T('records')).delete().in('id', ids).eq('source_id', owner);
  for (const k of before as Kept[]) await db.from(T('records')).update({ time: k.time, title: k.title, place: k.place, note: k.note }).eq('id', k.id).eq('kind', 'event');
  await forget(UNDO);
  return noticeCard('🖼 已復原', `剛才加入的 ${ids.length} 筆已拿掉${before.length ? `，改過的 ${before.length} 個行程也改回原樣` : ''}。`);
}

/** 讀這張圖 / 不用 / 加入 / 全部加入 / 不要 / 復原. */
export async function photoPostback(data: string, owner: string) {
  if (!data.startsWith('photo:')) return null;
  if (data === 'photo:no' || data === 'photo:drop') {
    await forget(LAST, FOUND);
    return [noticeCard('🖼 讀圖', data === 'photo:no' ? '好，這張圖不讀。' : '好，沒有記下任何東西。')];
  }
  if (data === 'photo:read') return [await readSoon(owner)];
  if (data === 'photo:undo') return [await undo(owner)];
  if (data === 'photo:save' || data === 'photo:all') {
    const all = cleanFound(await get(FOUND, 60));
    const found = all && data === 'photo:save' ? sureOnly(all) : all;
    if (!found || !total(found)) return [noticeCard('🖼 讀圖', all ? '確定的項目是 0 筆。要記不確定的那些，請按「全部加入」。' : '這份內容已經處理過，或放太久了。請再傳一次圖片。')];
    const done = await save(found, owner);
    if (!done) return [noticeCard('🖼 讀圖', '沒有存成功，請再按一次。')];
    await forget(FOUND);
    const liff = env('LIFF_URL');
    const parts = [
      done.events && `新增 ${done.events} 個行程`,
      done.changed && `更新 ${done.changed} 個已有的行程`,
      done.same && `${done.same} 個本來就一樣`,
      found.expenses.length && `${found.expenses.length} 筆花費`,
      found.todos.length && `${found.todos.length} 件待辦`,
    ].filter(Boolean);
    const skipped = all && data === 'photo:save' ? doubts(all).length : 0;
    return [
      buttons(noticeCard('🖼 已加入', `${parts.join('、')}。${skipped ? `\n不確定的 ${skipped} 筆沒有記。` : ''}\n\n記錯了可以按「復原」（一天內）。`, liff && found.events.length ? { label: '打開行事曆', uri: `${liff}?view=calendar` } : undefined), [['復原', 'photo:undo']]),
    ];
  }
  return null;
}
