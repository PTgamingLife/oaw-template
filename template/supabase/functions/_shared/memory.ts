// 記憶 at work: what the secretary keeps about its owner, across chats and days. The rules are
// in memory-model.ts. Facts come from organising (Aprico's /digest returns `facts`); the owner's
// own are kept at once, the rest wait for 記住 / 不要. The memory is used only when the owner
// asks in their own 1:1 chat. It is a setting of the account, not of any orb.
import { noticeCard } from './onboarding.ts';
import { addFacts, answer, cleanMemory, dropped, forget, forgetCommand, inSlot, knownLines, listText, names, recallLines, setTopics, topicsCommand, PER_TOPIC, type Ask, type Memory } from './memory-model.ts';
import { db, env, T } from './store.ts';

export async function loadMemory(): Promise<Memory> {
  const { data } = await db.from(T('owner')).select('memory').eq('id', 1).maybeSingle();
  return cleanMemory(data?.memory);
}
const save = (m: Memory) => db.from(T('owner')).update({ memory: m }).eq('id', 1);

/** What goes to /digest: the topic names, and (only for the owner's own chat) what is known. */
export async function digestMemory(own: boolean) {
  const m = await loadMemory().catch(() => null);
  return m ? { topics: m.topics.filter(Boolean), ...(own ? { known: knownLines(m).slice(0, 120) } : {}) } : undefined;
}
/** Extra lines for the AI that answers the owner in their own chat. */
export const recall = async () => recallLines(await loadMemory().catch(() => cleanMemory(null)));

const WHY = { other: '別人說的', sensitive: '比較私人' };
function askCard(m: Memory, asks: Ask[]) {
  const btn = (label: string, data: string, primary: boolean) => ({
    type: 'button', style: primary ? 'primary' : 'secondary', height: 'sm', flex: 1,
    action: { type: 'postback', label, data, displayText: label },
  });
  const base: any = noticeCard('🧠 這些要記住嗎？', '整理時看到下面這些事。別人說的、或比較私人的，我先問你。');
  base.contents.body.spacing = 'md';
  for (const a of asks)
    base.contents.body.contents.push(
      { type: 'separator' },
      { type: 'text', text: `【${names(m)[a.slot]}】${a.text}`, wrap: true, size: 'sm' },
      { type: 'text', text: WHY[a.why], size: 'xs', color: '#8a8a8a' },
      { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [btn('記住', `mem:yes:${a.id}`, true), btn('不要', `mem:no:${a.id}`, false)] },
    );
  return base;
}

/** Facts from one organising run: keep or queue them. Returns the card to send, if any. */
export async function keepFacts(digest: any) {
  const facts = Array.isArray(digest?.facts) ? digest.facts : [];
  if (!facts.length) return null;
  const r = addFacts(await loadMemory(), facts);
  if (!r.kept && !r.asked.length) return null;
  await save(r.memory);
  return r.asked.length ? askCard(r.memory, r.asked) : null;
}

/** 記住 / 不要 on the card. */
export async function memoryPostback(data: string) {
  const hit = data.match(/^mem:(yes|no):(\d+)$/);
  if (!hit) return null;
  const m = await loadMemory();
  const r = answer(m, Number(hit[2]), hit[1] === 'yes');
  if (r.result === 'kept' || r.result === 'dropped') await save(r.memory);
  const text = { kept: '記住了。', dropped: '好，這件事不記。', gone: '這件事已經處理過了。', cleared: '', full: `這個主題已經記滿 ${PER_TOPIC} 條，請先說「記憶」看看要忘記哪一條。` }[r.result];
  return [noticeCard('🧠 記憶', text)];
}

/** Owner text: 記憶 / 記憶主題 … / 忘記 …. Returns false when the text is something else. */
export async function memoryText(text: string, reply: (...m: unknown[]) => Promise<unknown>) {
  const liff = env('LIFF_URL');
  const open = liff ? { label: '打開記憶設定', uri: `${liff}?view=secretary` } : undefined;
  if (text === '記憶') {
    await reply(noticeCard('🧠 我記得的事', listText(await loadMemory()), open));
    return true;
  }
  const topics = topicsCommand(text);
  if (topics) {
    const m = await loadMemory();
    const lost = dropped(m, topics);
    if (lost.length) {
      await reply(noticeCard('🧠 主題沒有更改', `${lost.map((t) => `「${t.name}」還有 ${t.count} 條記憶`).join('、')}，換掉主題會一起刪除。\n請到設定頁確認後再換。`, open));
      return true;
    }
    const next = setTopics(m, topics);
    await save(next);
    await reply(noticeCard('🧠 記憶主題', `現在我會記這四類：${names(next).filter(Boolean).join('、')}\n\n每類最多 ${PER_TOPIC} 條。每次整理時我會挑出值得長期記住的事。`));
    return true;
  }
  const f = forgetCommand(text);
  if (f) {
    const m = await loadMemory();
    if (!names(m).includes(f.topic)) return false; // 「忘記帶3號」 is an ordinary message
    const target = inSlot(m, names(m).indexOf(f.topic))[f.n - 1];
    const next = forget(m, f.topic, f.n);
    if (next) await save(next);
    await reply(noticeCard('🧠 記憶', next ? `已忘記：${target.text}` : `「${f.topic}」沒有第 ${f.n} 條。說「記憶」可以看清單。`));
    return true;
  }
  return false;
}

/** The settings page. `memory_topics` needs `confirm: true` when facts would be lost. */
export async function memoryAction(action: string, body: any) {
  let m = await loadMemory();
  if (action === 'memory_topics') {
    const wanted = Array.isArray(body.topics) ? body.topics.slice(0, 3) : [];
    const lost = dropped(m, wanted);
    if (lost.length && body.confirm !== true) return { needConfirm: lost };
    await save((m = setTopics(m, wanted)));
  } else if (action === 'memory_forget') {
    const target = inSlot(m, Number(body.slot))[Number(body.n) - 1];
    if (target) await save((m = { ...m, items: m.items.filter((i) => i !== target) }));
  } else if (action === 'memory_answer') {
    const r = answer(m, Number(body.id), body.yes === true);
    if (r.result === 'full') return { error: 'full' };
    if (r.memory !== m) await save((m = r.memory));
  }
  return { topics: m.topics, slots: names(m).map((name, slot) => ({ name, items: inSlot(m, slot).map((i) => i.text) })), asks: m.asks.map((a) => ({ ...a, topic: names(m)[a.slot] })), max: PER_TOPIC };
}
