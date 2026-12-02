// The only places a 功能拼圖 uses the AI (each billed to the owner's own quota, and each said
// so on the page before it happens):
//   自由設定 — the owner's words become building blocks. Two calls: a quick one that decides
//             which blocks, then the careful one that fills in every block's settings.
//   固定提醒 — one short line per reminder, said when 收到了 is pressed.
// What the AI returns is cleaned by the same rules as everything else (orb-model.ts); it never
// writes code and can only use the blocks the app already has.
import { cleanFeatures, FEATURE_KEYS, fromSuggestion, type Feature, type Reminder } from './feature-model.ts';
import { applyPlan, cleanParams, cleanPlan, cleanTemplate, explainPiece, PIECE_NAME, type Orb, type Piece } from './orb-model.ts';
import { askOrb } from './orbs.ts';
import { apricoKey, db, env, T } from './store.ts';

const KEY = (slot: number) => `free:${slot}`;

/**
 * 自由設定: build the blocks for `body.text`. Returns what they will do, what could not be
 * done, and anything the AI still needs to be told. The result waits (one hour) until the
 * owner agrees and saves the board; `freeBlocks` picks it up then.
 */
export async function freeBuild(slot: number, orb: Orb, body: any, requestId: string) {
  const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim().slice(0, 600) : '';
  if (!text) throw Error('orb_invalid');
  const page = body.page === true ? (typeof body.pagePrompt === 'string' ? body.pagePrompt.trim().slice(0, 400) : '') || '依功能挑一個最合適的頁面' : '';
  // An empty board for this conversation: the AI proposes blocks for the words alone.
  const blank: Orb = { ...orb, on: false, pieces: [], links: [], face: '', template: '', features: undefined };
  const first = await askOrb(blank, {}, `${text}${page ? `\n（還要一個顯示頁面：${page}）` : '\n（不需要顯示頁面）'}`.slice(0, 300), `${requestId}-a`, false);
  const plan = cleanPlan(first, blank);
  const note1 = typeof first.note === 'string' ? first.note.slice(0, 300) : '';
  if (!plan.suggest.length) return { ready: false, does: [], asks: [], cant: note1 || '這個需求用現有的功能做不到。可以換個說法，或改用上面現成的拼圖。' };
  const draft = applyPlan(blank, { ...plan, suggest: plan.suggest.slice(0, 8), face: page ? plan.face : '' });
  const second = await askOrb(draft, {}, '', `${requestId}-b`);
  const asks: string[] = [];
  const pieces: Piece[] = draft.pieces.map((p) => {
    const got = second.pieces.find((x: any) => x?.id === p.id);
    const question = typeof got?.question === 'string' ? got.question.trim().slice(0, 200) : '';
    const params = question ? null : cleanParams(p.type, got?.params);
    if (!params) asks.push(question || `「${PIECE_NAME[p.type]}」還缺少必要的資訊，請在描述裡說清楚一點。`);
    return { ...p, text: typeof got?.text === 'string' && got.text.trim() ? got.text.trim().slice(0, 200) : p.text, params };
  });
  const face = page ? draft.face : '';
  const template = cleanTemplate(face, second.template ?? draft.template);
  const ready = !asks.length;
  if (ready) await db.from(T('pending')).upsert({ line_user_id: KEY(slot), proposal: { text, pieces, face, template }, created_at: new Date().toISOString() });
  return {
    ready,
    does: pieces.filter((p) => p.params).map((p) => explainPiece(p, { target: orb.targets[0] ?? 'me', face })),
    asks,
    cant: [note1, typeof second.note === 'string' ? second.note.slice(0, 300) : ''].filter(Boolean).join('\n'),
    page: face ? template : '',
  };
}

/** The blocks a 自由設定 keeps on save: the ones just built for these words, else the ones it had. */
export async function freeBlocks(slot: number, f: Feature, kept: Feature | undefined) {
  const { data } = await db.from(T('pending')).select('proposal,created_at').eq('line_user_id', KEY(slot)).maybeSingle();
  const built = data && Date.now() - new Date(data.created_at).getTime() < 3600000 && data.proposal?.text === f.cfg.text ? data.proposal : null;
  if (built) {
    await db.from(T('pending')).delete().eq('line_user_id', KEY(slot));
    const clean = cleanFeatures([{ key: 'free', cfg: { ...f.cfg, pieces: built.pieces, face: built.face, template: built.template } }])[0].cfg;
    return { pieces: clean.pieces, face: clean.face, template: clean.template };
  }
  return kept && kept.cfg.text === f.cfg.text ? { pieces: kept.cfg.pieces, face: kept.cfg.face, template: kept.cfg.template } : { pieces: [], face: '', template: '' };
}

/** 用說的: ask Aprico which features fit the owner's words. Nothing is placed here. */
export async function suggest(orb: Orb, current: Feature[], request: string, requestId: string) {
  const base = env('APRICO_URL'),
    key = await apricoKey();
  if (!base || !key) throw Error('aprico_not_connected');
  const res = await fetch(`${base}/suggest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId, request: request.slice(0, 300), target: orb.targets.some((t) => t !== 'me') ? 'group' : 'me', current: current.map((f) => f.key) }),
    signal: AbortSignal.timeout(40000),
  }).catch(() => null);
  if (res?.status === 402) throw Error('points_insufficient');
  if (res?.status === 429) throw Error('rate_limited');
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (!Array.isArray(data?.features)) throw Error('orb_check_failed');
  return { features: fromSuggestion(data.features), note: typeof data.note === 'string' ? data.note.slice(0, 300) : '' };
}

/** One line for 收到了, from Aprico; '' when it cannot be had (a plain line is used instead). */
async function cheer(say: string, requestId: string) {
  const base = env('APRICO_URL'),
    key = await apricoKey();
  if (!base || !key) return '';
  const res = await fetch(`${base}/compose`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId, mode: 'cheer', text: say }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  const data = res?.ok ? await res.json().catch(() => null) : null;
  return typeof data?.text === 'string' ? data.text.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
}
/** Fill in the line of every reminder that has none yet (new, or its words changed). */
export async function writeCheers(f: Feature, requestId: string) {
  const items = f.cfg.items as Reminder[];
  await Promise.all(items.map(async (r, i) => (r.cheer ||= await cheer(r.say, `${requestId}-c${i}`).catch(() => ''))));
}
export const FEATURE_AI = FEATURE_KEYS.filter((k) => k === 'free' || k === 'remind');
