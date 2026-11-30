// 回顧 (pure, testable with Node): every week or so the secretary looks back with its owner.
// It cannot be switched off, only moved. The numbers and the findings come from fixed rules
// (no AI): what each orb did, and what looks unused. It proposes at most three changes and
// changes nothing until the owner presses 套用.
import { PIECE_NAME, type Orb } from './orb-model.ts';

export const EVERY = ['auto', 'week', '2week', 'month'] as const;
export type Every = (typeof EVERY)[number];
export type Review = { every: Every; day: number; time: string; first: string; last: string; count: number };
export const EVERY_NAME: Record<Every, string> = { auto: '自動（前兩次每三天，之後每週）', week: '每週', '2week': '每兩週', month: '每月' };
/** Every look back ends with this question. */
export const ASK = '還有什麼煩惱，我可以替你解決得更好嗎？';
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Stored settings, cleaned. Default: every three days for the first two, then weekly on Sunday, 20:00. */
export function cleanReview(v: any, today: string): Review {
  return {
    every: EVERY.includes(v?.every) ? v.every : 'auto',
    day: Number.isInteger(v?.day) && v.day >= 0 && v.day <= 6 ? v.day : 0,
    time: typeof v?.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time) ? v.time : '20:00',
    first: YMD.test(v?.first ?? '') ? v.first : today,
    last: YMD.test(v?.last ?? '') ? v.last : '',
    count: Number.isSafeInteger(v?.count) && v.count >= 0 ? v.count : 0,
  };
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const weekday = (ymd: string) => new Date(ymd + 'T00:00:00Z').getUTCDay();
/** The first two come quickly, three days apart, while the owner is still settling in. */
const early = (r: Review) => r.every === 'auto' && r.count < 2;
/** Days that must pass between two reviews. */
export const gap = (r: Review) => (early(r) ? 3 : r.every === 'week' || r.every === 'auto' ? 7 : r.every === 'month' ? 28 : 14);

/**
 * Is a review due on `today` (Taipei date)? The first two come three days after the account
 * began and three days after that, on whatever weekday that is. From then on only on the chosen
 * weekday, once enough days have passed since the last one.
 */
export function due(r: Review, today: string) {
  if (early(r)) return days(r.last || r.first, today) >= 3;
  if (weekday(today) !== r.day) return false;
  if (!r.last) return days(r.first, today) >= 5;
  return days(r.last, today) >= gap(r) - 1;
}

/** 「回顧 每週」「回顧 每兩週」「回顧 每月」「回顧 自動」「回顧時間 週三 21:30」 → changed settings, or null. */
export function reviewSetting(text: string, r: Review): Review | null {
  const t = text.trim();
  const every = ({ 回顧每週: 'week', 回顧每兩週: '2week', 回顧每月: 'month', 回顧自動: 'auto' } as Record<string, Every>)[t.replace(/\s+/g, '')];
  if (every) return { ...r, every };
  const m = t.match(/^回顧時間\s*(?:週|星期|禮拜)?\s*([日天一二三四五六])?\s*(\d{1,2})\s*[:：點]\s*(\d{2})?\s*分?$/);
  if (!m) return null;
  const h = Number(m[2]),
    min = Number(m[3] ?? 0);
  if (h > 23 || min > 59) return null;
  return { ...r, day: m[1] ? WEEK.indexOf(m[1] === '天' ? '日' : m[1]) : r.day, time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` };
}
export const settingText = (r: Review) => `${EVERY_NAME[r.every]}，週${WEEK[r.day]} ${r.time}`;

/** Counter keys written while the secretary works (see store.bump). */
export const K = {
  sent: (slot: number, piece: number) => `push:${slot}:${piece}:sent`,
  quiet: (slot: number, piece: number) => `push:${slot}:${piece}:none`,
  cue: (slot: number) => `cue:${slot}`,
  answer: (slot: number) => `answer:${slot}`,
  tally: (slot: number) => `tally:${slot}`,
  talk: 'talk',
};

export type Counts = Record<string, number>; // key → total over the period
export type Proposal = { kind: 'drop'; slot: number; piece: number; text: string };
export type Look = { lines: string[]; findings: string[]; proposals: Proposal[] };

/**
 * What happened in the period and what stands out. `records` = organised items per conversation
 * ('me' or a group id). Rules, in order; at most three proposals.
 */
export function lookBack(orbs: Orb[], counts: Counts, records: Record<string, number>, periodDays: number): Look {
  const n = (k: string) => counts[k] ?? 0;
  const lines: string[] = [];
  const findings: string[] = [];
  const proposals: Proposal[] = [];
  for (const o of orbs.filter((x) => x.slot <= 3 && x.on && x.pieces.length)) {
    const kept = o.targets.reduce((sum, t) => sum + (records[t] ?? 0), 0);
    const parts: string[] = [];
    if (o.pieces.some((p) => p.type === 'record')) parts.push(`記下並整理 ${kept} 筆`);
    const pushes = o.pieces.filter((p) => p.type === 'push' && p.params);
    const sent = pushes.reduce((sum, p) => sum + n(K.sent(o.slot, p.id)), 0);
    if (pushes.length) parts.push(`提醒送出 ${sent} 次`);
    if (o.pieces.some((p) => p.type === 'command')) parts.push(`指令用了 ${n(K.cue(o.slot))} 次`);
    if (o.pieces.some((p) => p.type === 'answer')) parts.push(`回答 ${n(K.answer(o.slot))} 次`);
    if (o.pieces.some((p) => p.type === 'stats')) parts.push(`統計 ${n(K.tally(o.slot))} 次`);
    lines.push(`${o.name}：${parts.join('、') || '沒有可以計數的拼圖'}`);
    // A reminder that had nothing to send on most days is only noise in the setup.
    for (const p of pushes) {
      const quiet = n(K.quiet(o.slot, p.id));
      if (!p.params!.say && quiet >= Math.max(3, Math.floor(periodDays * 0.7)) && n(K.sent(o.slot, p.id)) === 0) {
        findings.push(`${o.name}的 ${p.params!.time} 提醒這段時間都沒有內容可以送。`);
        if (proposals.length < 3) proposals.push({ kind: 'drop', slot: o.slot, piece: p.id, text: `拿掉${o.name}的 ${p.params!.time}「${PIECE_NAME.push}」` });
      }
    }
    if (o.pieces.some((p) => p.type === 'record') && kept === 0) findings.push(`${o.name}這段時間沒有記到任何內容。`);
    if (o.pieces.some((p) => p.type === 'command') && n(K.cue(o.slot)) === 0) findings.push(`${o.name}的指令這段時間沒有用過。`);
    const answers = n(K.answer(o.slot));
    if (answers >= periodDays * 40) findings.push(`${o.name}的「回答」用了 ${answers} 次，是最花 AI 額度的地方。`);
  }
  if (!lines.length) lines.push('目前沒有開啟的光球。');
  return { lines, findings: findings.slice(0, 5), proposals };
}

/** Apply one accepted proposal to the orbs. Returns the changed orb, or null when it no longer fits. */
export function applyProposal(orbs: Orb[], p: Proposal): Orb | null {
  const orb = orbs.find((o) => o.slot === p.slot);
  if (!orb || p.kind !== 'drop' || !orb.pieces.some((x) => x.id === p.piece && x.type === 'push')) return null;
  return { ...orb, pieces: orb.pieces.filter((x) => x.id !== p.piece), links: orb.links.filter((l) => !l.includes(p.piece)) };
}
