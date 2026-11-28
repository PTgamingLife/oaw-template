// 領航者版 對外官方帳號: the pure parts (testable with Node). This account serves the owner's
// customers. The owner keeps nothing private here (that is the AI secretary account's job);
// they only design the account and decide how the AI answers.

/**
 * What the owner can set: whether the AI answers customers, how often per customer a day, and
 * which events are sent to their secretary account (each one uses a LINE push there).
 */
export type Outward = { ai: boolean; cap: number; notifyHuman: boolean; notifyCap: boolean };
export const OUTWARD_DEFAULT: Outward = { ai: true, cap: 5, notifyHuman: true, notifyCap: true };
export const CAP_MIN = 1;
export const CAP_MAX = 20;

/** Saved settings, cleaned; anything missing or out of range falls back to the default. */
export function cleanOutward(v: unknown): Outward {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const cap = Number(o.cap);
  return {
    ai: typeof o.ai === 'boolean' ? o.ai : OUTWARD_DEFAULT.ai,
    cap: Number.isInteger(cap) && cap >= CAP_MIN && cap <= CAP_MAX ? cap : OUTWARD_DEFAULT.cap,
    notifyHuman: typeof o.notifyHuman === 'boolean' ? o.notifyHuman : OUTWARD_DEFAULT.notifyHuman,
    notifyCap: typeof o.notifyCap === 'boolean' ? o.notifyCap : OUTWARD_DEFAULT.notifyCap,
  };
}

/** Owner messages that still work in this chat: connecting, binding, and changing the design. */
const OWNER_KINDS = ['connect', 'bind', 'design', 'apply', 'cancel'];
export const ownerPasses = (kind: string, text: string) =>
  OWNER_KINDS.includes(kind) || /^(領航者)?[A-HJ-NP-Z2-9]{12}$/.test(text.toUpperCase().replace(/[\s-]/g, ''));

/** A customer asking for a person rather than the AI. */
export const wantsHuman = (text: string) =>
  /真人|人工|專人|客服|找人|有人在嗎|有人嗎|請.{0,4}(聯絡|回電|回覆)我|跟.{0,3}(老闆|店長|負責人).{0,3}(說|講|聯絡)/.test(text);

export const OWNER_TITLE = '這是你的對外官方帳號';
export const OWNER_BODY =
  '這裡是給顧客用的，私人的行程、記帳和待辦請到你的 AI 秘書帳號。要調整這個帳號，請打開管理頁；也可以傳「修改：你的需求」。';
export const HUMAN_TEXT = '好的，已經通知負責人，會盡快親自回覆你。';
export const PAUSED_TEXT = 'AI 回覆目前暫時停用。請直接留言，我們看到後會盡快回覆你。';
export const capText = (cap: number) => `今天的 AI 回覆次數已用完（每天 ${cap} 則）。明天可以再問，或直接留言給我們。`;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);
const who = (name: string) => (name.trim() ? `顧客「${clip(name.trim(), 20)}」` : '一位顧客');
/** What the owner reads on their secretary account. */
export const humanNotice = (name: string, text: string) => `${who(name)}想找真人：${clip(text.trim(), 120)}`;
export const capNotice = (name: string, cap: number) => `${who(name)}今天的 AI 回覆已達上限（${cap} 則），之後的訊息需要你親自回覆。`;
