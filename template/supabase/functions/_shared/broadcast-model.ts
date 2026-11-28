// 群發 on a 事業官方帳號 (領航者版): the pure parts, testable with Node. One message goes to
// every friend of the account, so each step that costs something is checked here first.

export type Draft = { title: string; body: string; button: string; url: string };
export const TITLE_MAX = 40;
export const BODY_MAX = 800;
export const BUTTON_MAX = 20;
export const DAILY_DEFAULT = 3;
export const DAILY_MIN = 1;
export const DAILY_MAX = 10;
/** A request from the owner's secretary account starts with this (see announce.ts). */
export const ANNOUNCE_MARK = '【發公告給顧客】';

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** A draft with every field within its limit. The button needs both its words and an https link. */
export function cleanDraft(v: unknown): Draft {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const url = text(o.url, 500);
  const button = text(o.button, BUTTON_MAX);
  const ok = button && /^https:\/\/[^\s]+$/.test(url);
  return { title: text(o.title, TITLE_MAX), body: text(o.body, BODY_MAX), button: ok ? button : '', url: ok ? url : '' };
}
/** Why a draft cannot be sent, or ''. */
export const draftIssue = (d: Draft) => (!d.body ? 'empty' : '');

/** A stable fingerprint of a draft: the test send and the real send must be the same words. */
export async function draftKey(d: Draft, salt = '') {
  const bytes = new TextEncoder().encode(JSON.stringify([d.title, d.body, d.button, d.url, salt]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
/** LINE's retry key is a UUID; made from the fingerprint so a repeated send is the same send. */
export const retryKey = (hex: string) =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;

/** The card every friend receives. */
export function broadcastCard(oaName: string, d: Draft) {
  const title = d.title || oaName || '公告';
  return {
    type: 'flex',
    altText: `${title}：${d.body}`.slice(0, 400),
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#E4E8FF',
        contents: [{ type: 'text', text: title, weight: 'bold', wrap: true, color: '#2B2A4A' }],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [{ type: 'text', text: d.body, wrap: true, size: 'sm', color: '#2B2A4A' }],
      },
      ...(d.button
        ? {
            footer: {
              type: 'box',
              layout: 'vertical',
              contents: [{ type: 'button', style: 'primary', color: '#5866D6', action: { type: 'uri', label: d.button, uri: d.url } }],
            },
          }
        : {}),
    },
  };
}

/** LINE's monthly message quota as the page shows it. `left` is null when the plan has no limit. */
export type Quota = { limited: boolean; limit: number; used: number; left: number | null };
export function quotaOf(quota: any, consumption: any): Quota {
  const limited = quota?.type === 'limited';
  const limit = limited ? Math.max(0, Number(quota.value) || 0) : 0;
  const used = Math.max(0, Number(consumption?.totalUsage) || 0);
  return { limited, limit, used, left: limited ? Math.max(0, limit - used) : null };
}
/** Why the account cannot broadcast to `friends` people right now, or ''. */
export function sendIssue(q: Quota | null, friends: number, usedToday: number, daily: number, blocked: boolean) {
  if (blocked) return 'unknown_result';
  if (!q) return 'quota_unknown';
  if (usedToday >= daily) return 'daily_limit';
  if (friends < 1) return 'no_friends';
  if (q.left !== null && q.left < friends) return 'quota_short';
  return '';
}
export const ISSUE_TEXT: Record<string, string> = {
  empty: '請先寫公告內容。',
  not_tested: '請先按「先發給自己看」，確認內容後再群發。',
  refused: 'LINE 沒有接受這次群發，訊息沒有送出。請稍後再試。',
  quota_unknown: '暫時查不到這個月 LINE 的訊息額度，為了避免超發，這次先不送。請稍後再試。',
  unknown_result: '上一次群發的結果不明。請先到 LINE 官方帳號後台確認有沒有送出，今天不再群發。',
  daily_limit: '今天的群發次數已經用完，明天再發。',
  no_friends: '這個帳號還沒有好友可以收到群發。',
  quota_short: '這個月 LINE 的免費訊息則數不夠發給所有好友。可以到 LINE 官方帳號後台升級方案，或下個月再發。',
};

/** One line of the send history kept for the page (newest first, five at most). */
export type Sent = { at: string; title: string; friends: number; status: 'sent' | 'unknown'; by: 'page' | 'secretary' };
export const keepHistory = (list: unknown, next: Sent): Sent[] =>
  [next, ...(Array.isArray(list) ? list : [])].slice(0, 5);

/** What the secretary account is told after an announcement it asked for. */
export const announceResult = (issue: string, friends: number) =>
  issue ? `📣 公告沒有發出：${ISSUE_TEXT[issue] ?? '暫時無法群發。'}` : `📣 公告已群發給 ${friends} 位顧客。`;
