// 白話改行程: the owner asks in plain words (after their 指令, or by @-mentioning the account in a
// group) for an event to be added, moved or cancelled. Aprico's /voice works out the change and
// repeats it back; nothing is changed until the owner presses 確認修改. Only the owner can do
// this, and only events of the conversation it was said in can be touched.
import { noticeCard, quotaCard } from './onboarding.ts';
import { apricoKey, db, env, T } from './store.ts';
import { cleanOps, opLine, type Op } from './voice-model.ts';

type Reply = (...m: unknown[]) => Promise<unknown>;
const KEY = (owner: string) => `change:${owner}`;
const day = (offset = 0) => new Date(Date.now() + 8 * 3600 * 1000 + offset * 86400000).toISOString().slice(0, 10);

/** Changes that may be applied: an add, or a move/remove of an event that was really listed. */
export const allowedOps = (ops: unknown, ids: number[]) => cleanOps(ops).filter((o) => o.op === 'add' || ids.includes(o.id));

/** The owner's request. Always answers (a proposal with buttons, a plain answer, or why not). */
export async function changeAsk(text: string, reply: Reply, owner: string, sourceId: string, rid: string) {
  const base = env('APRICO_URL'),
    key = await apricoKey();
  const { data: events } = await db
    .from(T('records'))
    .select('id,day,time,title')
    .eq('kind', 'event')
    .eq('source_id', sourceId)
    .gte('day', day())
    .lte('day', day(30))
    .order('day', { ascending: true })
    .order('time', { ascending: true })
    .limit(60);
  const res =
    base && key
      ? await fetch(`${base}/voice`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: `change-${rid}`.slice(0, 80), text: text.slice(0, 500), events: events ?? [], turns: [] }),
          signal: AbortSignal.timeout(30000),
        }).catch(() => null)
      : null;
  if (res?.status === 402) return void (await reply(quotaCard(env('APRICO_SUBSCRIBE_URL'))));
  const out = res?.ok ? await res.json().catch(() => null) : null;
  if (typeof out?.say !== 'string' || !out.say) return void (await reply(noticeCard('🗓 改行程', '暫時無法處理，請稍後再試，或到行事曆頁直接修改。')));
  const ops = allowedOps(out.ops, (events ?? []).map((e: any) => e.id));
  if (!ops.length) return void (await reply(noticeCard('🗓 行程', out.say.slice(0, 500))));
  await db.from(T('pending')).upsert({ line_user_id: KEY(owner), proposal: { ops, sourceId }, created_at: new Date().toISOString() });
  const button = (label: string, data: string) => ({ type: 'action', action: { type: 'postback', label, data, displayText: label } });
  await reply({
    ...noticeCard('🗓 請確認要改的行程', `${ops.map(opLine).join('\n')}\n\n按「確認修改」才會真的改。`),
    quickReply: { items: [button('確認修改', 'change:yes'), button('取消', 'change:no')] },
  });
}

/** 確認修改 / 取消. Null when the postback is not ours. */
export async function changePostback(data: string, owner: string): Promise<unknown[] | null> {
  if (data !== 'change:yes' && data !== 'change:no') return null;
  const { data: row } = await db.from(T('pending')).select('proposal,created_at').eq('line_user_id', KEY(owner)).maybeSingle();
  await db.from(T('pending')).delete().eq('line_user_id', KEY(owner));
  if (data === 'change:no') return [noticeCard('🗓 已取消', '行程沒有更動。')];
  const fresh = row && Date.now() - new Date(row.created_at).getTime() <= 30 * 60000;
  const ops: Op[] = fresh ? cleanOps(row.proposal?.ops) : [];
  const sourceId = typeof row?.proposal?.sourceId === 'string' ? row.proposal.sourceId : '';
  if (!ops.length || !sourceId) return [noticeCard('🗓 已經過期', '請再說一次要改什麼。')];
  for (const o of ops) {
    if (o.op === 'add') await db.from(T('records')).insert({ kind: 'event', day: o.day, time: o.time, title: o.title, source_id: sourceId });
    else if (o.op === 'move') await db.from(T('records')).update({ day: o.day, time: o.time }).eq('id', o.id).eq('kind', 'event').eq('source_id', sourceId);
    else await db.from(T('records')).delete().eq('id', o.id).eq('kind', 'event').eq('source_id', sourceId);
  }
  return [noticeCard('🗓 已更改', ops.map(opLine).join('\n'))];
}
