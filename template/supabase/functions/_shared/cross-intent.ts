// 跨組公告 (pure, testable with Node): the owner's one command that lets recorded content of
// one conversation be announced in another group. Everything else keeps conversations apart.
//   跨組公告：把〈來源〉的〈內容〉發到〈群組〉      來源 = a group's name, or 個人
type Group = { group_id: string; name: string };
export type CrossIntent =
  | { help: string }
  | { from: { id: 'me' | string; name: string }; to: Group; what: string };

const ME = ['個人對話', '個人', '我自己', '我'];
const FORMAT = '請這樣說：\n跨組公告：把〈來源〉的〈內容〉發到〈群組〉\n\n例如：跨組公告：把家庭群的這週行程發到親戚群\n來源可以是群組名稱，或「個人」。';

/**
 * `all` = every bound group (a source), `targets` = the groups that take announcements.
 * Null when the text is not this command; `help` when it is but cannot be carried out.
 */
export function crossIntent(text: string, all: Group[], targets: Group[]): CrossIntent | null {
  const m = text.trim().match(/^跨組公告\s*[:：]?\s*([\s\S]*)$/);
  if (!m) return null;
  const rest = m[1].trim().replace(/^把\s*/, '');
  const names = all.filter((g) => g.name).map((g) => g.name);
  const list = `目前綁定的群組：${names.join('、') || '（還沒有）'}`;
  if (!rest) return { help: `${FORMAT}\n\n${list}` };
  // The source is matched against known names (longest first), so a name may contain 的.
  const sources = [...ME.map((name) => ({ id: 'me', name: '個人' as string, key: name })), ...all.filter((g) => g.name).map((g) => ({ id: g.group_id, name: g.name, key: g.name }))].sort((a, b) => b.key.length - a.key.length);
  const from = sources.find((s) => rest.startsWith(s.key));
  if (!from) return { help: `找不到來源。${FORMAT}\n\n${list}` };
  const tail = rest.slice(from.key.length).replace(/^\s*的?\s*/, '');
  const cut = Math.max(tail.lastIndexOf('發到'), tail.lastIndexOf('發給'), tail.lastIndexOf('公告到'));
  if (cut < 1) return { help: FORMAT };
  const what = tail.slice(0, cut).trim().slice(0, 200);
  const toName = tail.slice(cut).replace(/^(發到|發給|公告到)\s*/, '').trim();
  const to = targets.find((g) => g.name === toName);
  if (!what) return { help: FORMAT };
  if (!to) return { help: `找不到可以公告的群組「${toName.slice(0, 20)}」。\n${list}\n（有設定光球的群組，要有「公告」拼圖才收公告。）` };
  if (to.group_id === from.id) return { help: '來源和要發到的群組是同一個，直接用「發到群組：內容」就可以了。' };
  return { from: { id: from.id, name: from.name }, to, what };
}

/** Recorded items of the source as short labelled lines for the AI (it sees nothing else). */
export function crossLines(rows: { kind: string; day: string | null; title: string; amount: number | null }[]) {
  const label: Record<string, string> = { todo: '待辦', expense: '支出', life: '生活紀錄' };
  return rows
    .filter((r) => label[r.kind] && r.title)
    .map((r) => `${label[r.kind]}${r.day ? ` ${r.day.slice(5)}` : ''}：${r.title}${r.kind === 'expense' && r.amount != null ? ` ${r.amount} 元` : ''}`.slice(0, 200))
    .slice(0, 40);
}
