// 叫名字 (pure, testable with Node): the buttons under 「主人～有什麼好事？」, the LINE menu button
// of an orb without a page, and the 收到了 button of a 固定提醒.
import { noticeCard } from './onboarding.ts';
import { orbFor } from './orb-logic.ts';
import type { Orb } from './orb-model.ts';

export const GREET = '主人～有什麼好事？';
export const BYE = '小的退下（默默⋯⋯）';
export const NEVERMIND = '沒事了';
export const WAIT_MS = 30000;

/** The 指令詞 one conversation answers to (pure). `own` adds 整理, which only works in the owner's chat. */
export function wordsFor(orbs: Orb[], target: string, own: boolean) {
  const orb = orbFor(orbs, target);
  const words = (orb?.pieces ?? []).filter((p) => p.type === 'command' || p.type === 'stats').map((p) => String(p.params!.word ?? '')).filter(Boolean);
  if (orb?.pieces.some((p) => p.type === 'divine')) words.push('卜卦');
  if (orb?.pieces.some((p) => p.type === 'study')) words.push('學習資料');
  if (own && orb?.pieces.some((p) => p.type === 'record')) words.push('整理');
  return [...new Set(words)].slice(0, 11);
}
/** A text message with the words as buttons under it, 沒事了 last. */
export const withWords = (text: string, words: string[]) => ({
  type: 'text',
  text,
  quickReply: { items: [...words, NEVERMIND].map((w) => ({ type: 'action', action: { type: 'message', label: w.slice(0, 20), text: w } })) },
});
/** 「光球 2」 from the LINE menu → 2. */
export const menuSlot = (text: string) => Number(text.match(/^光球\s*([1-3])$/)?.[1] ?? 0);

/** A 固定提醒 as it is sent: the sentence, and a 收到了 button. */
export function remindCard(say: string, slot: number, piece: number) {
  const card: any = noticeCard('⏰ 提醒', say);
  card.contents.footer = {
    type: 'box',
    layout: 'vertical',
    contents: [{ type: 'button', style: 'primary', height: 'sm', color: '#5866D6', action: { type: 'postback', label: '收到了', data: `rem:${slot}:${piece}`, displayText: '收到了' } }],
  };
  return card;
}
/** The line said when 收到了 is pressed: the one written for this reminder, else a plain one. */
export function cheerFor(orbs: Orb[], data: string) {
  const m = data.match(/^rem:([1-3]):(\d{1,3})$/);
  if (!m) return null;
  const p = orbs.find((o) => o.slot === Number(m[1]))?.pieces.find((x) => x.id === Number(m[2]) && x.type === 'push');
  const say = String(p?.params?.say ?? '');
  return String(p?.params?.cheer ?? '') || (say ? `做得好！「${say.slice(0, 20)}」每天都做到，會越來越輕鬆。` : '收到，做得好！');
}

