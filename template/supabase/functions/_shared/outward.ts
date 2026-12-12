// 領航者版 事業官方帳號 at runtime. Aprico's /status tells an app that it is its owner's
// outward account (`outward`) and whether its AI is paused (`aiPaused`: the owner is not on
// the 領航者版 right now). The first time the app learns this it saves the owner's outward
// settings; that mark also switches off the secretary routines (每日關心, nightly digest).
import { textIntent, type Config } from './logic.ts';
import { lineClient } from './line.ts';
import { listLinks, sendLink } from './links.ts';
import { noticeCard } from './onboarding.ts';
import { loadOrbs, syncCron } from './orbs.ts';
import {
  bump,
  capNotice,
  capText,
  cleanOutward,
  cleanTally,
  digestText,
  hasActivity,
  splitFeed,
  type TallyKey,
  HUMAN_TEXT,
  humanNotice,
  OWNER_BODY,
  OWNER_TITLE,
  ownerPasses,
  PAUSED_TEXT,
  wantsHuman,
  type Outward,
} from './outward-model.ts';
import { afterStatus, STATUS_BODY } from './pair.ts';
import { apricoKey, countToday, db, env, onceToday, T } from './store.ts';

type Line = ReturnType<typeof lineClient>;
let cached: { at: number; status: any } | null = null;

/** Aprico's /status reply, kept for 30 seconds. null (not connected, or no answer) is never kept. */
export async function apricoStatus(): Promise<any> {
  if (cached && Date.now() - cached.at < 30000) return cached.status;
  const base = env('APRICO_URL'),
    key = await apricoKey();
  if (!base || !key) return null;
  try {
    const res = await fetch(`${base}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: STATUS_BODY,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const status = await res.json();
    cached = { at: Date.now(), status };
    await afterStatus(status);
    if (status?.outward === true) await markOutward();
    return status;
  } catch {
    return null;
  }
}
export const isOutward = async () => (await apricoStatus())?.outward === true;
/**
 * The owner paused this secretary in Aprico (會員中心 → 秘書設定 → 暫停個人 OA 的秘書): no replies,
 * no 整理, no reminders until resumed. No answer from Aprico counts as not paused.
 */
export const secretaryPaused = async () => (await apricoStatus())?.secretaryPaused === true;
export async function pausedNotice(reply: (...messages: unknown[]) => Promise<unknown>) {
  if (!(await onceToday('paused-notice'))) return;
  await reply(noticeCard('⏸️ 秘書暫停中', '你在 Aprico 會員中心暫停了這裡的秘書：不回覆、不整理、不傳提醒，資料都保留。要恢復請到 Aprico 會員中心 →「秘書設定」按「恢復個人 OA 的秘書」。'));
}

/** Save the default settings once, and take the secretary's timed jobs out of the database. */
async function markOutward() {
  const { data } = await db.from(T('owner')).select('outward').eq('id', 1).maybeSingle();
  if (!data || data.outward) return;
  const { error } = await db.from(T('owner')).update({ outward: cleanOutward(null) }).eq('id', 1);
  if (!error) await syncCron(await loadOrbs()).catch(() => false);
}

export async function loadOutward(): Promise<Outward> {
  const { data } = await db.from(T('owner')).select('outward').eq('id', 1).maybeSingle();
  return cleanOutward(data?.outward);
}

/** Tell the owner on their secretary account, over the link between the two accounts. */
export async function notifySecretary(text: string) {
  try {
    const link = (await listLinks()).find((l) => l.status === 'active');
    if (link) await sendLink(link.id, 'notices', text);
  } catch {
    // No link yet, or today's limit is used up: the customer still gets their reply.
  }
}

/** 秘書版: after connecting, one card that opens the orb page. */
export function welcomeOwner(text: string) {
  const liff = env('LIFF_URL');
  return noticeCard(
    '✅ 連接完成',
    `${text}\n\n第一顆光球已經幫你開好行事曆秘書：直接跟我說行程，我就會記下來。輸入「行事曆」可以隨時查看。`,
    liff ? { label: '打開秘書', uri: `${liff}?view=orbs` } : undefined,
  );
}

const manageButton = () => {
  const liff = env('LIFF_URL');
  return liff ? { label: '打開管理頁', uri: `${liff}?view=outward` } : undefined;
};
/** The card an owner gets after connecting an outward account, or null on any other account. */
export async function outwardWelcome() {
  if (!(await isOutward())) return null;
  return noticeCard(
    '✅ 事業官方帳號已啟用',
    '你是這個帳號的管理者。它會自動和你的 AI 秘書連結；接著到管理頁設計選單與歡迎訊息，再發布給顧客。',
    manageButton(),
  );
}

/**
 * A 1:1 text on an outward account. Returns true when it was answered here. false lets the
 * usual flow go on: menu cells, the owner's design commands, and the AI reply once a customer
 * is within today's limit.
 */
export async function outwardText(
  text: string,
  config: Config,
  owner: string,
  userId: string,
  reply: (...messages: unknown[]) => Promise<unknown>,
  line: Line,
) {
  if (!(await isOutward())) return false;
  const kind = textIntent(text, config, owner === userId).kind;
  if (owner === userId) {
    if (ownerPasses(kind, text)) return false;
    await reply(noticeCard(OWNER_TITLE, OWNER_BODY, manageButton()));
    return true;
  }
  if (kind !== 'secretary' && kind !== 'fallback') return false;
  await track('messages');
  const name = async () => (await line.profile(userId).catch(() => null))?.displayName ?? '';
  const settings = await loadOutward();
  if (wantsHuman(text)) {
    await reply(noticeCard(config.oaName || '已收到', HUMAN_TEXT));
    await track('human', await name());
    if (owner && settings.notifyHuman && (await onceToday(`human:${userId}`)))
      await notifySecretary(humanNotice(await name(), text));
    return true;
  }
  // The AI is off for this account: the usual flow answers with the owner's fallback text.
  if (kind === 'fallback' || !settings.ai) {
    await reply(noticeCard(config.oaName || '小提醒', config.failure));
    return true;
  }
  if ((await apricoStatus())?.aiPaused === true) {
    await reply(noticeCard(config.oaName || '小提醒', PAUSED_TEXT));
    return true;
  }
  if ((await countToday(`ai:${userId}`, settings.cap)) < 0) {
    await reply(noticeCard(config.oaName || '小提醒', capText(settings.cap)));
    if (await onceToday(`capped:${userId}`)) await track('capped');
    if (owner && settings.notifyCap && (await onceToday(`cap:${userId}`)))
      await notifySecretary(capNotice(await name(), settings.cap));
    return true;
  }
  await track('ai');
  return false;
}

/** LIFF actions for the owner's page: outward_get, outward_save { ai, cap, notifyHuman, notifyCap }. */
export async function outwardAction(action: string, body: any) {
  const status = await apricoStatus();
  if (status?.outward !== true) throw Error('not_outward');
  if (action === 'outward_save') {
    const next = cleanOutward(body);
    const { error } = await db.from(T('owner')).update({ outward: next }).eq('id', 1);
    if (error) throw Error('save_failed');
    // The nightly summary is a timed job: put it in, or take it out.
    await syncCron(await loadOrbs()).catch(() => false);
  }
  const linked = await listLinks()
    .then((links) => links.some((l) => l.status === 'active'))
    .catch(() => false);
  return { settings: await loadOutward(), linked, aiPaused: status.aiPaused === true, paid: status.paid === true };
}

// ---- 每晚顧客摘要 ----
const TALLY = 'outward:tally'; // one row in the pending table, emptied when the summary is sent
async function loadTally() {
  const { data } = await db.from(T('pending')).select('proposal').eq('line_user_id', TALLY).maybeSingle();
  return cleanTally(data?.proposal);
}
/** Count one event for tonight's summary. Never fails the reply it is part of. */
export async function track(key: TallyKey, name = '') {
  try {
    const next = bump(await loadTally(), key, name);
    await db.from(T('pending')).upsert({ line_user_id: TALLY, proposal: next, created_at: new Date().toISOString() });
  } catch {
    // The summary is one short; the customer is not affected.
  }
}
/** A new friend on an outward account (nothing is counted on any other account). */
export async function outwardFollow() {
  if (await isOutward()) await track('friends');
}
/** The 21:00 job: send what was counted since the last summary, then start again from zero. */
export async function outwardDigest() {
  const tally = await loadTally();
  if (!hasActivity(tally)) return 'quiet';
  if (!(await loadOutward()).digest) return 'off';
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  await notifySecretary(digestText(tally, `${now.getUTCMonth() + 1}/${now.getUTCDate()}`));
  await db.from(T('pending')).delete().eq('line_user_id', TALLY);
  return 'sent';
}

// ---- 第 4 顆光球 (secretary account): what the owner's outward account has sent ----
/** LIFF action outward_feed. `member` is false unless the owner is on the 領航者版 right now. */
export async function outwardFeed() {
  const status = await apricoStatus();
  if (status?.navigatorMember !== true) return { member: false, linked: false, digests: [], notices: [] };
  const linked = await listLinks()
    .then((links) => links.some((l) => l.status === 'active'))
    .catch(() => false);
  const { data } = await db
    .from(T('link_inbox'))
    .select('id,text,created_at')
    .eq('kind', 'notices')
    .order('created_at', { ascending: false })
    .limit(200);
  return { member: true, linked, ...splitFeed(data ?? [], Date.now()) };
}
