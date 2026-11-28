// 群發 on a 事業官方帳號 at runtime: one card to every friend of the account. It uses the
// account's own LINE message quota (no AI). The owner sends from the manage page after a test
// send and their PIN; their secretary account can also ask for an announcement over the link
// between the two accounts (announce.ts), which is checked here in the same way.
import {
  ANNOUNCE_MARK,
  announceResult,
  broadcastCard,
  cleanDraft,
  DAILY_MAX,
  DAILY_MIN,
  draftIssue,
  draftKey,
  keepHistory,
  quotaOf,
  retryKey,
  sendIssue,
  type Draft,
  type Sent,
} from './broadcast-model.ts';
import { lineClient, statelessToken } from './line.ts';
import { cleanOutward } from './outward-model.ts';
import { isOutward } from './outward.ts';
import { db, env, loadConfig, ownerId, outwardRow, T } from './store.ts';

const line = async () => lineClient(await statelessToken(env('LINE_MSG_ID'), env('LINE_MSG_SECRET')));
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const KEY = 'broadcast:state'; // one row in the pending table
type State = { day: string; used: number; blocked: boolean; tested: string; history: Sent[] };

async function loadState(): Promise<State> {
  const { data } = await db.from(T('pending')).select('proposal').eq('line_user_id', KEY).maybeSingle();
  const p = (data?.proposal ?? {}) as Partial<State>;
  const same = p.day === today();
  return {
    day: today(),
    used: same ? Number(p.used) || 0 : 0,
    blocked: same && p.blocked === true,
    tested: typeof p.tested === 'string' ? p.tested : '',
    history: Array.isArray(p.history) ? p.history.slice(0, 5) : [],
  };
}
const saveState = (s: State) =>
  db.from(T('pending')).upsert({ line_user_id: KEY, proposal: s, created_at: new Date().toISOString() });

/** How many broadcasts a day the owner allows (3 unless they changed it, 1–10). */
const dailyLimit = async () => cleanOutward(await outwardRow()).broadcastDaily;

/** Friends who can receive a broadcast, and this month's LINE quota. */
async function reach(client: Awaited<ReturnType<typeof line>>) {
  const [quota, consumption, members] = await Promise.all([
    client.call('/v2/bot/message/quota', undefined, 'GET').catch(() => null),
    client.call('/v2/bot/message/quota/consumption', undefined, 'GET').catch(() => null),
    db.from(T('members')).select('line_user_id', { count: 'exact', head: true }),
  ]);
  // Without LINE's answer the quota is unknown (null), and nothing is sent.
  return { quota: quota && consumption ? quotaOf(quota, consumption) : null, friends: members.count ?? 0 };
}

async function info() {
  const [state, daily, r] = await Promise.all([loadState(), dailyLimit(), reach(await line())]);
  return { daily, usedToday: state.used, blocked: state.blocked, quota: r.quota, friends: r.friends, history: state.history };
}

/** Send to every friend. Returns the reason it was not sent, or '' with the number reached. */
async function sendAll(draft: Draft, by: Sent['by']) {
  const client = await line();
  const [state, daily, r] = await Promise.all([loadState(), dailyLimit(), reach(client)]);
  const issue = draftIssue(draft) || sendIssue(r.quota, r.friends, state.used, daily, state.blocked);
  if (issue) return { issue, friends: r.friends };
  const config = await loadConfig();
  // The same words on another day are a new send; the same words twice today are one send.
  const key = await draftKey(draft, today());
  // Count it before LINE is called: a send whose answer is lost must not be sent again.
  const next: State = { ...state, used: state.used + 1, tested: '' };
  await saveState(next);
  const res = await fetch('https://api.line.me/v2/bot/message/broadcast', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await statelessToken(env('LINE_MSG_ID'), env('LINE_MSG_SECRET'))}`,
      'Content-Type': 'application/json',
      'X-Line-Retry-Key': retryKey(key),
    },
    body: JSON.stringify({ messages: [broadcastCard(config.oaName, draft)] }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  // 409 = LINE already took this exact request: it was sent.
  const sent = res?.ok === true || res?.status === 409;
  // A clear refusal (4xx) sent nothing, so today's count is given back; anything else is unknown.
  const refused = res !== null && res.status >= 400 && res.status < 500 && res.status !== 409;
  if (refused) {
    await saveState({ ...next, used: state.used });
    return { issue: res.status === 429 ? 'quota_short' : 'refused', friends: r.friends };
  }
  const entry: Sent = { at: new Date().toISOString(), title: (draft.title || draft.body).slice(0, 30), friends: r.friends, status: sent ? 'sent' : 'unknown', by };
  await saveState({ ...next, blocked: !sent, history: keepHistory(state.history, entry) });
  return { issue: sent ? '' : 'unknown_result', friends: r.friends };
}

/** LIFF actions: broadcast_info, broadcast_test { draft }, broadcast_send { draft }, broadcast_daily { daily }. */
export async function broadcastAction(action: string, body: any) {
  if (!(await isOutward())) throw Error('not_outward');
  if (action === 'broadcast_daily') {
    const n = Number(body?.daily);
    if (!Number.isInteger(n) || n < DAILY_MIN || n > DAILY_MAX) throw Error('invalid_request');
    const { error } = await db.from(T('owner')).update({ outward: { ...cleanOutward(await outwardRow()), broadcastDaily: n } }).eq('id', 1);
    if (error) throw Error('save_failed');
    return info();
  }
  if (action === 'broadcast_info') return info();
  const draft = cleanDraft(body?.draft);
  if (draftIssue(draft)) return { ...(await info()), issue: draftIssue(draft) };
  if (action === 'broadcast_test') {
    const owner = await ownerId();
    if (!owner) throw Error('owner_only');
    await (await line()).push(owner, [broadcastCard((await loadConfig()).oaName, draft)]);
    await saveState({ ...(await loadState()), tested: await draftKey(draft) });
    return { ...(await info()), tested: true };
  }
  // broadcast_send: only the words the owner has just seen in their own chat.
  if ((await loadState()).tested !== (await draftKey(draft))) return { ...(await info()), issue: 'not_tested' };
  const out = await sendAll(draft, 'page');
  return { ...(await info()), issue: out.issue, sent: !out.issue, reached: out.friends };
}

/**
 * A message that arrived over a link. When it is an announcement request from the owner's own
 * secretary account, it is broadcast here and the result is returned for the secretary;
 * otherwise null, and the message is shown to the owner as usual.
 */
export async function announceIn(text: string, link: { auto?: boolean } | undefined) {
  if (!text.startsWith(ANNOUNCE_MARK) || link?.auto !== true || !(await isOutward())) return null;
  const out = await sendAll(cleanDraft({ body: text.slice(ANNOUNCE_MARK.length) }), 'secretary');
  return announceResult(out.issue, out.friends);
}
