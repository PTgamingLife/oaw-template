// 讀圖 at work: a picture the owner sends in their own chat (a calendar screenshot, a poster,
// a receipt). The secretary asks first (reading costs AI quota), reads only on 讀這張圖, shows
// what it found, and saves only on 加入. What it looks for follows the 記錄整理 piece of the
// owner's own chat. The picture itself is never stored. Pictures in groups are not read.
import { noticeCard, quotaCard } from './onboarding.ts';
import { dailyCap } from './caps.ts';
import { digestRows } from './digest.ts';
import { statelessToken } from './line.ts';
import { orbFor, pieceOf } from './orb-logic.ts';
import { loadOrbs } from './orbs.ts';
import { cleanFound, foundText, total, wantText, PHOTO_BYTES, PHOTO_DAILY } from './photo-model.ts';
import { apricoKey, countToday, db, env, saveRecords, T } from './store.ts';

const LAST = 'photo:last',
  FOUND = 'photo:found';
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
  const token = await statelessToken(env('LINE_MSG_ID'), env('LINE_MSG_SECRET'));
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(last.id)}/content`, {
    headers: { Authorization: `Bearer ${token}` },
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
          signal: AbortSignal.timeout(100000),
        }).catch(() => null)
      : null;
  if (ai?.status === 402) return quotaCard(env('APRICO_SUBSCRIBE_URL'));
  const found = ai?.ok ? cleanFound(await ai.json().catch(() => null)) : null;
  if (!found) return noticeCard('🖼 讀圖', '暫時無法讀這張圖，請稍後再試。');
  await forget(LAST);
  if (!total(found)) return noticeCard('🖼 讀完了', `${found.summary ? `${found.summary}\n\n` : ''}圖片裡沒有找到${wantText(String(piece?.params?.topic ?? ''))}。`);
  await put(FOUND, found);
  return buttons(noticeCard(`🖼 讀到 ${total(found)} 筆`, foundText(found)), [
    ['加入', 'photo:save'],
    ['不要', 'photo:drop'],
  ]);
}

/** 讀這張圖 / 不用 / 加入 / 不要. */
export async function photoPostback(data: string, owner: string) {
  if (!data.startsWith('photo:')) return null;
  if (data === 'photo:no' || data === 'photo:drop') {
    await forget(LAST, FOUND);
    return [noticeCard('🖼 讀圖', data === 'photo:no' ? '好，這張圖不讀。' : '好，沒有記下任何東西。')];
  }
  if (data === 'photo:read') return [await read()];
  if (data === 'photo:save') {
    const found = cleanFound(await get(FOUND, 60));
    if (!found || !total(found)) return [noticeCard('🖼 讀圖', '這份內容已經處理過，或放太久了。請再傳一次圖片。')];
    await forget(FOUND);
    await saveRecords(digestRows({ ...found, life: [] } as any, owner));
    const liff = env('LIFF_URL');
    const parts = [found.events.length && `${found.events.length} 個行程`, found.expenses.length && `${found.expenses.length} 筆花費`, found.todos.length && `${found.todos.length} 件待辦`].filter(Boolean);
    return [noticeCard('🖼 已加入', `記下了 ${parts.join('、')}。`, liff && found.events.length ? { label: '打開行事曆', uri: `${liff}?view=calendar` } : undefined)];
  }
  return null;
}
