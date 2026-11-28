// 領航者版 對外官方帳號 at runtime. Aprico's /status tells an app that it is its owner's
// outward account (`outward`) and whether its AI is paused (`aiPaused`: the owner is not on
// the 領航者版 right now). The first time the app learns this it saves the owner's outward
// settings; that mark also switches off the secretary routines (每日關心, nightly digest).
import { textIntent, type Config } from './logic.ts';
import { lineClient } from './line.ts';
import { listLinks, sendLink } from './links.ts';
import { noticeCard } from './onboarding.ts';
import { loadOrbs, syncCron } from './orbs.ts';
import {
  capNotice,
  capText,
  cleanOutward,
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
async function notifySecretary(text: string) {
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
    '✅ 對外官方帳號已啟用',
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
  const name = async () => (await line.profile(userId).catch(() => null))?.displayName ?? '';
  const settings = await loadOutward();
  if (wantsHuman(text)) {
    await reply(noticeCard(config.oaName || '已收到', HUMAN_TEXT));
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
    if (owner && settings.notifyCap && (await onceToday(`cap:${userId}`)))
      await notifySecretary(capNotice(await name(), settings.cap));
    return true;
  }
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
  }
  const linked = await listLinks()
    .then((links) => links.some((l) => l.status === 'active'))
    .catch(() => false);
  return { settings: await loadOutward(), linked, aiPaused: status.aiPaused === true, paid: status.paid === true };
}
