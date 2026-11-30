// 記憶 (pure, testable with Node): lasting facts the secretary keeps for its owner, in four
// topics. 主人 is always there; the owner names up to three more (電玩, 美食, 兒童運動公園…).
// A fact the owner said themselves is kept at once. One that somebody else said, or that is
// sensitive (health, address, phone, money…), waits until the owner says 記住.
export const OWNER_TOPIC = '主人';
export const PER_TOPIC = 30;
export const FACT_MAX = 60;
export const ASKS_MAX = 6;

export type Item = { slot: number; text: string }; // slot 0 = 主人, 1–3 = the owner's topics
export type Ask = { id: number; slot: number; text: string; why: 'other' | 'sensitive' };
export type Memory = { topics: [string, string, string]; items: Item[]; asks: Ask[]; seq: number };
export type Fact = { slot: string; text: string; by: string; sensitive: boolean };

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const slotOk = (v: unknown) => [0, 1, 2, 3].includes(v as number);

export function cleanMemory(v: any): Memory {
  const topics = [0, 1, 2].map((i) => clip(v?.topics?.[i], 12)) as [string, string, string];
  const live = (slot: number) => slot === 0 || Boolean(topics[slot - 1]);
  const items: Item[] = (Array.isArray(v?.items) ? v.items : [])
    .map((i: any) => ({ slot: i?.slot, text: clip(i?.text, FACT_MAX) }))
    .filter((i: Item) => slotOk(i.slot) && live(i.slot) && i.text);
  const asks: Ask[] = (Array.isArray(v?.asks) ? v.asks : [])
    .map((a: any) => ({ id: a?.id, slot: a?.slot, text: clip(a?.text, FACT_MAX), why: a?.why === 'sensitive' ? 'sensitive' : 'other' }))
    .filter((a: Ask) => Number.isSafeInteger(a.id) && slotOk(a.slot) && live(a.slot) && a.text)
    .slice(0, ASKS_MAX);
  return { topics, items, asks, seq: Number.isSafeInteger(v?.seq) && v.seq >= 0 ? v.seq : 0 };
}

/** Topic names in slot order ('' for a slot the owner has not named). */
export const names = (m: Memory) => [OWNER_TOPIC, ...m.topics];
export const inSlot = (m: Memory, slot: number) => m.items.filter((i) => i.slot === slot);
/** What the AI is told is already remembered. */
export const knownLines = (m: Memory) => m.items.map((i) => `${names(m)[i.slot]}：${i.text}`);

/**
 * Facts from one organising run. Kept: the owner's own, not sensitive, with room in the topic.
 * Asked: said by someone else, or sensitive. Dropped: an unknown topic, something already
 * remembered or already asked about, or no room.
 */
export function addFacts(m: Memory, facts: Fact[]) {
  const next: Memory = { ...m, items: [...m.items], asks: [...m.asks] };
  const asked: Ask[] = [];
  const full = new Set<string>();
  let kept = 0;
  for (const f of facts) {
    const slot = names(next).indexOf(clip(f.slot, 12));
    const text = clip(f.text, FACT_MAX);
    if (slot < 0 || !text || (slot > 0 && !next.topics[slot - 1])) continue;
    if (next.items.some((i) => i.text === text) || next.asks.some((a) => a.text === text)) continue;
    if (f.by !== 'owner' || f.sensitive) {
      if (next.asks.length >= ASKS_MAX) continue;
      const ask: Ask = { id: ++next.seq, slot, text, why: f.sensitive ? 'sensitive' : 'other' };
      next.asks.push(ask);
      asked.push(ask);
    } else if (inSlot(next, slot).length >= PER_TOPIC) full.add(names(next)[slot]);
    else {
      next.items.push({ slot, text });
      kept++;
    }
  }
  return { memory: next, asked, kept, full: [...full] };
}

/** The owner's answer to one question (or to all with id 0 and yes false). */
export function answer(m: Memory, id: number, yes: boolean) {
  if (!id) return { memory: { ...m, asks: [] }, result: 'cleared' as const };
  const ask = m.asks.find((a) => a.id === id);
  if (!ask) return { memory: m, result: 'gone' as const };
  const asks = m.asks.filter((a) => a.id !== id);
  if (!yes) return { memory: { ...m, asks }, result: 'dropped' as const };
  if (inSlot(m, ask.slot).length >= PER_TOPIC) return { memory: m, result: 'full' as const };
  return { memory: { ...m, asks, items: [...m.items, { slot: ask.slot, text: ask.text }] }, result: 'kept' as const };
}

/** 「忘記 美食 2」: remove the n-th fact of a topic. Null when there is no such fact. */
export function forget(m: Memory, topic: string, n: number): Memory | null {
  const slot = names(m).indexOf(topic.trim());
  const target = slot < 0 ? undefined : inSlot(m, slot)[n - 1];
  return target ? { ...m, items: m.items.filter((i) => i !== target) } : null;
}

const wantedTopics = (wanted: unknown[]) => {
  const out: string[] = [];
  for (const w of wanted) {
    const t = clip(w, 12);
    if (t && t !== OWNER_TOPIC && !out.includes(t) && out.length < 3) out.push(t);
  }
  return out;
};
/** Topics that would disappear with these new names, and how many facts each still holds. */
export function dropped(m: Memory, wanted: unknown[]) {
  const keep = wantedTopics(wanted);
  return m.topics
    .map((name, i) => ({ name, count: inSlot(m, i + 1).length }))
    .filter((t) => t.name && !keep.includes(t.name) && t.count > 0);
}
/** New names for the three topics. A topic that stays (by name) keeps its facts; one that goes loses them. */
export function setTopics(m: Memory, wanted: unknown[]): Memory {
  const keep = wantedTopics(wanted);
  const topics = [0, 1, 2].map((i) => keep[i] ?? '') as [string, string, string];
  const move = (slot: number) => (slot === 0 ? 0 : topics.indexOf(m.topics[slot - 1]) + 1);
  const carry = <T extends { slot: number }>(list: T[]) =>
    list.filter((x) => x.slot === 0 || (m.topics[x.slot - 1] && move(x.slot) > 0)).map((x) => ({ ...x, slot: move(x.slot) }));
  return { ...m, topics, items: carry(m.items), asks: carry(m.asks) };
}

/** Facts as short lines for the AI that answers the owner (several facts per line). */
export function recallLines(m: Memory, max = 480) {
  const out: string[] = [];
  names(m).forEach((name, slot) => {
    let line = '';
    for (const i of inSlot(m, slot)) {
      if (line && line.length + i.text.length + 1 > max) (out.push(line), (line = ''));
      line = line ? `${line}；${i.text}` : `（秘書記得・${name}）${i.text}`;
    }
    if (line) out.push(line);
  });
  return out.slice(0, 16);
}

/** 「記憶主題 電玩 美食 兒童運動公園」 → the names, or null when the text is something else. */
export function topicsCommand(text: string): string[] | null {
  const m = text.trim().match(/^記憶主題\s*[:：]?\s*(.*)$/);
  return m ? m[1].split(/[\s,，、]+/).filter(Boolean).slice(0, 3) : null;
}
/** 「忘記 美食 2」 or 「忘記 2」 (主人). */
export function forgetCommand(text: string): { topic: string; n: number } | null {
  const m = text.trim().match(/^忘記\s*(\S+?)?\s*(\d{1,2})$/);
  return m ? { topic: m[1] || OWNER_TOPIC, n: Number(m[2]) } : null;
}

/** The whole memory as text for the owner's chat. */
export function listText(m: Memory) {
  const out: string[] = [];
  names(m).forEach((name, slot) => {
    if (!name) return;
    const items = inSlot(m, slot);
    out.push(`【${name}】${items.length ? '' : '（還沒有）'}`, ...items.map((i, n) => `${n + 1}. ${i.text}`));
  });
  if (m.asks.length) out.push('', `還有 ${m.asks.length} 件事等你決定要不要記。`);
  out.push('', '設定主題：記憶主題 電玩 美食 公園', '刪除：忘記 美食 2（主人那格說「忘記 2」）');
  return out.join('\n').slice(0, 4500);
}
