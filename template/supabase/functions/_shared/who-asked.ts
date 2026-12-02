// 誰交辦的: in a group whose 待辦清單 has 「記下是誰交辦的」 on, each line goes to the organising
// AI with a speaker label (M1, M2 …) instead of a name, and each to-do comes back with the label
// of whoever asked for it. The names are looked up here, after the answer, and are never sent
// to the AI. The owner is 主人.
import { orbsFor } from './orb-logic.ts';
import type { Orb } from './orb-model.ts';

type Msg = { is_owner: boolean; sender?: string | null };
type Call = (path: string, body?: unknown, method?: string) => Promise<any>;

/** True when a lit orb serving this group keeps to-dos and notes who asked. */
export const notesWho = (orbs: Orb[], groupId: string) => orbsFor(orbs, groupId).some((o) => o.features?.some((f) => f.key === 'todo' && f.cfg.who === true));

/** A label per speaker, in the order they first speak (pure). */
export function speakerLabels(msgs: Msg[]) {
  const labels = new Map<string, string>();
  for (const m of msgs) if (m.sender && !labels.has(m.sender)) labels.set(m.sender, `M${labels.size + 1}`);
  return labels;
}
/** The to-dos of a digest with 「某某交辦」 as their note (pure). A label with no name is left out. */
export function stampTodos<T extends { todos?: { text: string; by?: string; note?: string }[] }>(digest: T, names: Map<string, string>): T {
  return { ...digest, todos: (digest.todos ?? []).map((t) => ({ ...t, note: t.by && names.get(t.by) ? `${names.get(t.by)}交辦` : '' })) };
}

/** Names for the labels that asked for something. One LINE call per person, only for those. */
export async function namesOf(call: Call, groupId: string, labels: Map<string, string>, owner: string, digest: { todos?: { by?: string }[] }) {
  const asked = new Set((digest.todos ?? []).map((t) => t.by).filter(Boolean));
  const names = new Map<string, string>();
  const kind = groupId.startsWith('R') ? 'room' : 'group';
  for (const [uid, label] of labels) {
    if (!asked.has(label)) continue;
    if (uid === owner) names.set(label, '主人');
    else {
      const prof = await call(`/v2/bot/${kind}/${groupId}/member/${uid}`, undefined, 'GET').catch(() => null);
      if (typeof prof?.displayName === 'string' && prof.displayName.trim()) names.set(label, prof.displayName.trim().slice(0, 20));
    }
  }
  return names;
}
