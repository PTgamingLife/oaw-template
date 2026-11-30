// Daily caps on what spends AI quota in a conversation (每則都回答 60, 指令 30, 統計 20).
// They are fixed for everyone; a 領航者版 member gets three times as many.
import { apricoStatus } from './outward.ts';

export const NAVIGATOR_TIMES = 3;
export const capFor = (base: number, navigator: boolean) => base * (navigator ? NAVIGATOR_TIMES : 1);
/** The cap for this account. When Aprico cannot be reached the ordinary cap applies. */
export const dailyCap = async (base: number) => capFor(base, (await apricoStatus().catch(() => null))?.navigatorMember === true);
