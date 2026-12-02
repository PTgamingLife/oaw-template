// 叫名字 at work. The owner says the mascot's name (皮可, or the name they gave it), in their
// own chat or in a group one of their orbs serves, and the secretary answers 「主人～有什麼好事？」
// with every 指令詞 that conversation has as buttons. 「沒事了」 sends it away; in the owner's own
// chat it also leaves by itself after 30 seconds of silence (in a group it stays quiet: a
// message there counts once per member against the account's free LINE messages).
// The same list answers the LINE menu button of an orb that has no page (「光球 1」), and this
// file also holds the 收到了 button of a 固定提醒. Nothing here uses the AI.
import type { Orb } from './orb-model.ts';
import { BYE, cheerFor, GREET, menuSlot, NEVERMIND, WAIT_MS, withWords, wordsFor } from './call-name-model.ts';
export { remindCard } from './call-name-model.ts';
import { cleanPico } from './pico-model.ts';
import { db, T } from './store.ts';

type Reply = (...m: unknown[]) => Promise<unknown>;
type Push = (to: string, m: unknown[]) => Promise<unknown>;
const KEY = (sourceId: string) => `call:${sourceId.slice(-20)}`;

async function petName() {
  const { data } = await db.from(T('owner')).select('pico').eq('id', 1).maybeSingle();
  return cleanPico(data?.pico, '2026-01-01', 0).name;
}
const waiting = async (sourceId: string) => {
  const { data } = await db.from(T('pending')).select('proposal,created_at').eq('line_user_id', KEY(sourceId)).maybeSingle();
  return data && Date.now() - new Date(data.created_at).getTime() < 5 * 60000 ? (data.proposal?.at as number) : 0;
};
const mark = (sourceId: string, at: number) => db.from(T('pending')).upsert({ line_user_id: KEY(sourceId), proposal: { at }, created_at: new Date().toISOString() });
/** The owner said something else: the secretary is no longer waiting. */
export const callSeen = (sourceId: string) => db.from(T('pending')).delete().eq('line_user_id', KEY(sourceId)).then(() => {}, () => {});

/**
 * The owner's text in a conversation. True when it was the name (answered with the words),
 * 沒事了 after the name, or a menu button of an orb without a page.
 */
export async function nameCall(text: string, sourceId: string, own: boolean, getOrbs: () => Promise<Orb[]> | Orb[], reply: Reply, push: Push | null) {
  const target = own ? 'me' : sourceId;
  if (text.length > 8) return false; // a name, 沒事了 or 「光球 1」: never longer
  if (text === NEVERMIND) {
    if (!(await waiting(sourceId))) return false;
    await callSeen(sourceId);
    await reply({ type: 'text', text: BYE });
    return true;
  }
  const slot = own ? menuSlot(text) : 0;
  if (slot) {
    const orb = (await getOrbs()).find((o) => o.slot === slot && o.on);
    if (!orb) return false;
    const does = orb.pieces.filter((p) => p.params).map((p) => `・${p.text}`).slice(0, 12).join('\n');
    await reply(withWords(`${orb.name} 目前會做：\n${does || '（還沒有設定）'}`, wordsFor([orb], 'me', true)));
    return true;
  }
  if (text !== (await petName())) return false;
  const at = Date.now();
  await mark(sourceId, at);
  await reply(withWords(GREET, wordsFor(await getOrbs(), target, own)));
  // Still silent after 30 seconds, in the owner's own chat: leave quietly.
  if (own && push) {
    const later = new Promise((ok) => setTimeout(ok, WAIT_MS)).then(async () => {
      if ((await waiting(sourceId)) !== at) return;
      await callSeen(sourceId);
      await push(sourceId, [{ type: 'text', text: BYE }]);
    }).catch(() => {});
    (globalThis as any).EdgeRuntime?.waitUntil?.(later);
  }
  return true;
}

/** 收到了 pressed (in the owner's chat or in a group): the messages to answer with, or null. */
export async function cheerPostback(data: string, getOrbs: () => Promise<Orb[]>) {
  if (!data.startsWith('rem:')) return null;
  const text = cheerFor(await getOrbs(), data);
  return text ? [{ type: 'text', text }] : null;
}
