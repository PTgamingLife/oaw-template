// 回顧 at work: the scheduled look back, the owner's commands (回顧 / 回顧 每週 / 回顧時間 …),
// the buttons on the card, and the owner's own words about what did not go well. The numbers
// and findings are fixed rules (review-model.ts). Only the owner's words go to the AI, which
// answers with a suggestion; nothing changes until the owner presses 套用.
import { noticeCard, quotaCard } from './onboarding.ts';
import { loadOrbs, orbAction, syncCron } from './orbs.ts';
import { applyProposal, ASK, cleanReview, due, gap, lookBack, reviewSetting, settingText, type Proposal, type Review } from './review-model.ts';
import { apricoKey, db, env, T } from './store.ts';

type Line = { reply: (token: string, m: unknown[]) => Promise<unknown>; push: (to: string, m: unknown[]) => Promise<unknown> };
const LAST = 'review:last',
  WAIT = 'review:wait',
  IDEA = 'review:idea';
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() + 8 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10);

async function get(key: string, minutes: number) {
  const { data } = await db.from(T('pending')).select('proposal,created_at').eq('line_user_id', key).maybeSingle();
  return data && Date.now() - new Date(data.created_at).getTime() <= minutes * 60000 ? data.proposal : null;
}
const put = (key: string, proposal: unknown) =>
  db.from(T('pending')).upsert({ line_user_id: key, proposal, created_at: new Date().toISOString() });
const drop = (...keys: string[]) => db.from(T('pending')).delete().in('line_user_id', keys);

export async function loadReview(): Promise<Review> {
  const { data } = await db.from(T('owner')).select('review').eq('id', 1).maybeSingle();
  return cleanReview(data?.review, today());
}
const saveReview = (r: Review) => db.from(T('owner')).update({ review: r }).eq('id', 1);

const button = (label: string, data: string) => ({ type: 'action', action: { type: 'postback', label: label.slice(0, 20), data, displayText: label.slice(0, 20) } });

/** Build and send the look back for the last `period` days. Returns what was sent. */
async function send(owner: string, to: (m: unknown[]) => Promise<unknown>, r: Review, scheduled: boolean) {
  const period = r.last ? Math.max(1, Math.round((Date.parse(today()) - Date.parse(r.last)) / 86400000)) : gap(r);
  const since = ago(Math.min(period, 31));
  const [orbs, stats, records] = await Promise.all([
    loadOrbs(),
    db.from(T('stats')).select('key,n').gte('day', since).limit(3000),
    db.from(T('records')).select('source_id').gte('created_at', new Date(Date.now() - Math.min(period, 31) * 86400000).toISOString()).limit(3000),
  ]);
  const counts: Record<string, number> = {};
  for (const s of stats.data ?? []) counts[s.key] = (counts[s.key] ?? 0) + s.n;
  const kept: Record<string, number> = {};
  for (const x of records.data ?? []) {
    const k = !x.source_id || x.source_id === owner ? 'me' : x.source_id;
    kept[k] = (kept[k] ?? 0) + 1;
  }
  const look = lookBack(orbs, counts, kept, Math.min(period, 31));
  await put(LAST, { proposals: look.proposals });
  const body = [
    `這 ${Math.min(period, 31)} 天：`,
    ...look.lines.map((l) => `・${l}`),
    ...(look.findings.length ? ['', '我注意到：', ...look.findings.map((f) => `・${f}`)] : []),
    ...(look.proposals.length ? ['', '建議：', ...look.proposals.map((p, i) => `${i + 1}. ${p.text}`)] : []),
    '',
    `${ASK}\n按「我想說」直接告訴我。`,
  ].join('\n');
  await to([
    {
      ...noticeCard('⚡ 回顧', body),
      quickReply: {
        items: [
          ...look.proposals.map((p, i) => button(`套用 ${i + 1}`, `review:apply:${i}`)),
          button('我想說', 'review:talk'),
          button('都很好', 'review:fine'),
        ],
      },
    },
  ]);
  // Only a scheduled look back moves the rhythm on and feeds 皮可 one 心電感應; asking for one by
  // hand (「回顧」) can be done any number of times and counts for neither.
  if (scheduled) await saveReview({ ...r, last: today(), count: r.count + 1 });
  return 'sent';
}

/** The scheduled job: runs every day at the chosen time, sends only when one is due. */
export async function reviewJob(owner: string, line: Line) {
  const r = await loadReview();
  if (!r.last && r.count === 0) await saveReview(r); // remember when this account began
  return due(r, today()) ? send(owner, (m) => line.push(owner, m), r, true) : 'not_due';
}

/** Owner text: 回顧 (now), 回顧 每週 / 每兩週 / 每月 / 自動, 回顧時間 …, or words after 「我想說」. */
export async function reviewText(text: string, replyToken: string, owner: string, line: Line, rid: string) {
  const reply = (...m: unknown[]) => line.reply(replyToken, m);
  // Anything that is not a 回顧 command only matters while the owner was asked to speak.
  if (!text.startsWith('回顧')) return (await get(WAIT, 30)) ? feedback(text, reply, rid) : false;
  const r = await loadReview();
  if (text === '回顧') {
    await send(owner, (m) => line.reply(replyToken, m), r, false);
    return true;
  }
  if (/^回顧\s*(關閉|停止|取消|不要)$/.test(text)) {
    await reply(noticeCard('⚡ 回顧不能關閉', `回顧是我和你對一下的時間，不能關掉，但可以調整。\n目前：${settingText(r)}\n\n可以說「回顧 每月」或「回顧時間 週三 21:00」。`));
    return true;
  }
  const changed = reviewSetting(text, r);
  if (changed) {
    await saveReview(changed);
    await syncCron(await loadOrbs()).catch(() => false);
    await reply(noticeCard('⚡ 回顧已調整', `之後的回顧：${settingText(changed)}`));
    return true;
  }
  return false;
}

/** The owner's own words after 「我想說」. */
async function feedback(text: string, reply: (...m: unknown[]) => Promise<unknown>, rid: string) {
  await drop(WAIT);
  const idea = await ask(text, rid);
  if (idea === 'quota') {
    await reply(quotaCard(env('APRICO_SUBSCRIBE_URL')));
    return true;
  }
  if (!idea) {
    await reply(noticeCard('⚡ 收到', '我記下了，這次沒辦法馬上想出調整方式，可以長按光球用說的調整。'));
    return true;
  }
  if (!idea.slot || !idea.request) {
    await reply(noticeCard('⚡ 收到', idea.say));
    return true;
  }
  await put(IDEA, { slot: idea.slot, request: idea.request });
  await reply({
    ...noticeCard('⚡ 我的建議', `${idea.say}\n\n要我照這樣調整嗎？調整會用到 AI 額度，改完會告訴你結果。`),
    quickReply: { items: [button('套用', 'review:do'), button('不要', 'review:fine')] },
  });
  return true;
}

/** The owner's words → Aprico's /review → what to say back and, when it fits, one adjustment. */
async function ask(feedback: string, rid: string) {
  const base = env('APRICO_URL'),
    key = await apricoKey();
  if (!base || !key) return null;
  const orbs = (await loadOrbs()).filter((o) => o.slot <= 3 && o.pieces.length);
  const res = await fetch(`${base}/review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestId: `review-${rid}`.slice(0, 80),
      feedback: feedback.slice(0, 300),
      orbs: orbs.map((o) => ({ slot: o.slot, name: o.name, on: o.on, pieces: o.pieces.map((p) => ({ type: p.type, text: p.text.slice(0, 200) })) })),
    }),
    signal: AbortSignal.timeout(40000),
  }).catch(() => null);
  if (res?.status === 402) return 'quota' as const;
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (typeof data?.say !== 'string' || !data.say.trim()) return null;
  const slot = [1, 2, 3].includes(data.slot) && orbs.some((o) => o.slot === data.slot) ? (data.slot as number) : 0;
  return { say: data.say.trim().slice(0, 300), slot, request: slot && typeof data.request === 'string' ? data.request.trim().slice(0, 300) : '' };
}

/** Buttons on the review cards. Null when the postback is not ours. */
export async function reviewPostback(data: string): Promise<unknown[] | null> {
  if (!data.startsWith('review:')) return null;
  if (data === 'review:fine') return [noticeCard('⚡ 好', '那就維持現在這樣。之後想調整，隨時說「回顧」。')];
  if (data === 'review:talk') {
    await put(WAIT, { at: Date.now() });
    return [noticeCard('⚡ 請說', '直接打字告訴我哪裡不順，或想要我多做、少做什麼。（30 分鐘內的下一句話我會當成回饋）')];
  }
  if (data === 'review:do') {
    const idea: any = await get(IDEA, 60);
    await drop(IDEA);
    const orb = idea && (await loadOrbs()).find((o) => o.slot === idea.slot);
    if (!orb) return [noticeCard('⚡ 已經過期', '請再說一次「回顧」。')];
    try {
      const out: any = await orbAction('orb_check', { slot: orb.slot, orb, answers: {}, request: idea.request }, `review-do-${Date.now()}`);
      const ask = out.issues?.[0]?.text;
      return [noticeCard(ask ? '⚡ 還差一點' : '⚡ 調整好了', ask ? `${ask}\n\n請到光球頁點那片拼圖回答。` : out.note || '已經照建議調整。')];
    } catch (e) {
      const code = (e as Error).message;
      return [code === 'points_insufficient' ? quotaCard(env('APRICO_SUBSCRIBE_URL')) : noticeCard('⚡ 沒有調整成功', '請稍後再試，或長按光球用說的調整。')];
    }
  }
  const i = Number(data.match(/^review:apply:([0-2])$/)?.[1] ?? -1);
  const last: any = i >= 0 ? await get(LAST, 60 * 24 * 3) : null;
  const p: Proposal | undefined = last?.proposals?.[i];
  if (!p) return [noticeCard('⚡ 已經過期', '請再說一次「回顧」。')];
  const next = applyProposal(await loadOrbs(), p);
  if (!next) return [noticeCard('⚡ 已經不需要了', '那片拼圖已經不在了。')];
  await orbAction('orb_save', { slot: next.slot, orb: next }, `review-apply-${Date.now()}`);
  return [noticeCard('⚡ 已套用', `${p.text}。其他拼圖照常運作。`)];
}
