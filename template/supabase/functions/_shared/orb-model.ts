// 光球 (orbs): each orb serves one or more conversations — the owner's 1:1 chat ('me') and/or
// bound groups — and a conversation may be served by several orbs. An orb holds puzzle pieces (fixed building blocks). The owner describes each piece in plain
// words; Aprico's AI turns the words into `params` (never code). This file is pure: shapes,
// validation, the default orb, local checks and the menu buttons. Testable with Node.
import { cleanFeatures, pagesOf, type Feature } from './feature-model.ts';

// 'record' is 「記錄整理」: what to keep and how the nightly run files it. Until 2026.12.29 these
// were two pieces (record + organize); mergeOrganize() folds saved ones together.
export const PIECE_TYPES = ['record', 'command', 'push', 'stats', 'announce', 'answer', 'study', 'divine'] as const;
export type PieceType = (typeof PIECE_TYPES)[number];
export const PIECE_NAME: Record<PieceType, string> = {
  record: '記錄整理',
  command: '指令',
  push: '定時提醒',
  stats: '統計',
  announce: '公告',
  answer: '回答',
  study: '學習',
  divine: '卜卦',
};
export const VIEWS = ['calendar', 'list', 'summary', 'stats'] as const;

/**
 * 顯示介面: the one page an orb opens from the LINE menu, and the layouts it may use. The AI
 * (or the owner, in plain words) picks a layout; nothing outside this list can be shown.
 */
export const FACES = {
  calendar: ['month'],
  stats: ['rank', 'detail', 'trend', 'total'],
  notes: ['list', 'todo', 'wall', 'timeline'],
} as const;
export type Face = keyof typeof FACES;
export const FACE_NAME: Record<Face, string> = { calendar: '行事曆', stats: '統計圖表', notes: '備註記事' };
export const cleanFace = (v: unknown): Face | '' => (typeof v === 'string' && v in FACES ? (v as Face) : '');
/** A layout of that face, or the face's first one. */
export const cleanTemplate = (face: Face | '', v: unknown) =>
  !face ? '' : (FACES[face] as readonly string[]).includes(v as string) ? (v as string) : FACES[face][0];
export const PERSONA_MAX = 800;

export type Piece = {
  id: number;
  type: PieceType;
  text: string;
  x: number;
  y: number;
  params: Record<string, unknown> | null;
};
export type Orb = {
  slot: number; // 1–3 are the owner's; 4 is a hidden orb received from a 領航者 account
  name: string;
  on: boolean;
  targets: string[]; // the conversations it serves: 'me' and/or LINE group ids
  target: string; // targets[0] or '' (kept for pages and data from before several were allowed)
  face: Face | ''; // 顯示介面; '' = none chosen yet (the menu cell shows 未設定介面)
  template: string; // a layout of `face`
  persona: string; // this conversation's own 性格; '' = use the shared one
  pieces: Piece[];
  links: [number, number][];
  // 功能拼圖 (since 2027.02): what the owner placed; `pieces` are made from them. Absent on an
  // orb saved before, which keeps running on its own pieces until the owner saves it again.
  features?: Feature[];
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hhmm = (v: unknown) =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '';
const pick = <T extends string>(v: unknown, list: readonly T[], d: T) =>
  list.includes(v as T) ? (v as T) : d;
const frac = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : 0.5);

/** Params per piece type, cleaned. Returns null when a required value is missing. */
export function cleanParams(type: PieceType, p: any): Record<string, unknown> | null {
  if (!p || typeof p !== 'object') return null;
  switch (type) {
    case 'record':
      // topic: what to keep ('' = everything). how: the owner's wish for sorting, passed to
      // the nightly run (it still files things as events, expenses, todos and life notes).
      // time: when the nightly run starts ('' = the usual time, just before 21:00).
      return { topic: str(p.topic, 60), as: pick(p.as, VIEWS, 'summary'), how: str(p.how, 80), time: hhmm(p.time) };
    case 'command': {
      // The owner's cue: the word alone shows this orb's page; the word followed by a
      // request hands that request to the AI.
      const word = str(p.word, 8).replace(/\s/g, '');
      return word ? { word, show: pick(p.show, VIEWS, 'calendar') } : null;
    }
    case 'push': {
      // day set = that day's events (what the old 提醒 piece did); otherwise `show`.
      const time = hhmm(p.time);
      // Sends exactly one thing: `say` (a fixed sentence), else that `day`'s events, else `show`.
      return time
        ? {
            time,
            show: pick(p.show, VIEWS, 'calendar'),
            day: pick(p.day, ['', 'today', 'tomorrow'] as const, ''),
            say: str(p.say, 200),
            // 固定提醒: which days ('' = every day), and the line said when 收到了 is pressed.
            days: pick(p.days, ['', 'weekdays', 'weekend'] as const, ''),
            cheer: str(p.cheer, 60),
          }
        : null;
    }
    case 'stats': {
      const subject = str(p.subject, 30);
      if (!subject) return null;
      const items = (Array.isArray(p.items) ? p.items : [])
        .map((i: any) => ({
          name: str(i?.name, 20),
          price: Number.isSafeInteger(i?.price) && i.price >= 0 && i.price <= 1000000 ? i.price : 0,
        }))
        .filter((i: { name: string }) => i.name)
        .slice(0, 30);
      return {
        subject,
        items,
        // Numbers the AI estimates for each entry (e.g. 熱量 kcal); the app adds them up.
        measures: (Array.isArray(p.measures) ? p.measures : [])
          .map((m: any) => ({ name: str(m?.name, 8), unit: str(m?.unit, 6) }))
          .filter((m: { name: string }) => m.name)
          .slice(0, 3),
        open: hhmm(p.open),
        close: hhmm(p.close),
        dedupe: pick(p.dedupe, ['last', 'sum'] as const, 'last'),
        names: p.names !== false,
        word: str(p.word, 8).replace(/\s/g, '') || '統計',
      };
    }
    case 'announce':
      return {};
    case 'answer':
      return {}; // replies to every message in this conversation
    case 'study':
      // Evening quiz and next-morning review of the material the owner uploads.
      // focus: 專注模式, the quiz is taken on a page that adds questions when it is left.
      return { time: hhmm(p.time) || '21:00', review: hhmm(p.review) || '07:30', focus: p.focus === true };
    case 'divine':
      return {}; // 今日一卦 has no settings
  }
}

/**
 * Pieces saved by an older version: 提醒 became a 定時提醒 that sends that day's events, and
 * 回答 with a call word became 指令 (the cue word); 回答 itself now answers every message.
 */
function upgradePiece(p: any) {
  if (p?.type === 'remind')
    return { ...p, type: 'push', params: p.params ? { ...p.params, show: 'calendar', day: p.params.day || 'today' } : null };
  if (p?.type === 'answer' && p.params?.wake)
    return { ...p, type: 'command', params: { word: p.params.wake, show: 'summary' } };
  return p;
}

/**
 * 記錄 and 整理分類 became one piece. A saved 整理 piece is folded into the orb's 記錄 piece: its
 * sorting wish and time move over, the words are joined, and its links move to the 記錄 piece.
 * An orb that only had 整理 keeps it as a 記錄整理 piece that keeps everything.
 */
export function mergeOrganize(raw: any[], rawLinks: any[]): { pieces: any[]; links: any[] } {
  const org = raw.filter((p) => p?.type === 'organize');
  if (!org.length) return { pieces: raw, links: rawLinks };
  const o = org[0];
  const sort = { as: o.params?.as, how: o.params?.how, time: o.params?.time };
  let rec = raw.find((p) => p?.type === 'record');
  const join = (a: unknown, b: unknown) => [a, b].map((t) => (typeof t === 'string' ? t.trim() : '')).filter(Boolean).join('；').slice(0, 200);
  if (rec) rec = { ...rec, text: join(rec.text, o.text), params: rec.params ? { ...rec.params, ...(o.params ? sort : {}) } : null };
  else rec = { ...o, type: 'record', params: o.params ? { topic: '', ...sort } : null };
  const gone = new Set(org.map((p) => p.id));
  const to = (id: unknown) => (gone.has(id as number) ? rec.id : id);
  return {
    pieces: raw.filter((p) => p?.type !== 'organize' || p === o).map((p) => (p === o || p?.id === rec.id ? rec : p)).filter((p, i, all) => all.indexOf(p) === i),
    links: (Array.isArray(rawLinks) ? rawLinks : []).map((l) => (Array.isArray(l) ? [to(l[0]), to(l[1])] : l)),
  };
}

/** Validate an orb coming from the page or the database. Throws `orb_invalid`. */
export function cleanOrb(v: any, slot: number, groups: string[]): Orb {
  if (!v || typeof v !== 'object') throw Error('orb_invalid');
  // A page from before several were allowed only changes `target`: when the two disagree, it wins.
  const many = Array.isArray(v.targets) && (v.target === undefined || v.target === (v.targets[0] ?? ''));
  const targets = [...new Set<string>(many ? v.targets : [v.target])]
    .filter((t) => t === 'me' || groups.includes(t))
    .slice(0, 8);
  const seen = new Set<number>();
  const merged = mergeOrganize((Array.isArray(v.pieces) ? v.pieces : []).slice(0, 12), v.links);
  const pieces: Piece[] = merged.pieces.flatMap((raw: any) => {
    const p = upgradePiece(raw);
    if (!PIECE_TYPES.includes(p?.type) || !Number.isInteger(p?.id) || p.id < 1 || seen.has(p.id))
      return [];
    seen.add(p.id);
    return [
      {
        id: p.id,
        type: p.type,
        text: str(p.text, 200),
        x: frac(p.x),
        y: frac(p.y),
        params: p.params ? cleanParams(p.type, p.params) : null,
      },
    ];
  });
  // An orb of features has one 指令詞 per feature; an older orb takes a single 指令.
  const features = Array.isArray(v.features) ? cleanFeatures(v.features) : null;
  if (!features && pieces.filter((p) => p.type === 'command').length > 1) throw Error('orb_one_command');
  const links: [number, number][] = [];
  for (const l of Array.isArray(merged.links) ? merged.links : []) {
    const [a, b] = Array.isArray(l) ? l : [];
    if (a !== b && seen.has(a) && seen.has(b) && !links.some(([c, d]) => (c === a && d === b) || (c === b && d === a)))
      links.push([a, b]);
  }
  // Orbs saved before 顯示介面 existed: the default orb was a calendar.
  const face = v.face === undefined && pieces.some((p) => p.type === 'record' && p.params?.as === 'calendar')
    ? 'calendar'
    : cleanFace(v.face);
  return {
    slot,
    name: str(v.name, 12) || `光球 ${slot}`,
    on: v.on === true,
    targets,
    target: targets[0] ?? '',
    face,
    template: cleanTemplate(face, v.template),
    persona: str(v.persona, PERSONA_MAX),
    pieces,
    links: links.slice(0, 40),
    ...(features ? { features } : {}),
  };
}

export type Plan = { suggest: { type: PieceType; text: string }[]; drop: number[]; face: Face | '' };
/** What the AI proposed, limited to what this orb may hold. Nothing is applied here. */
export function cleanPlan(v: any, orb: Orb): Plan {
  const ids = new Set(orb.pieces.map((p) => p.id));
  const drop: number[] = (Array.isArray(v?.drop) ? v.drop : []).filter((id: unknown) => ids.has(id as number));
  let command = orb.pieces.some((p) => p.type === 'command' && !drop.includes(p.id));
  const room = 12 - (orb.pieces.length - drop.length);
  const suggest = (Array.isArray(v?.suggest) ? v.suggest : [])
    .flatMap((s: any) => {
      const text = str(s?.text, 200);
      if (!PIECE_TYPES.includes(s?.type) || !text) return [];
      // 統計 and 公告 only make sense in a group; an orb takes one 指令.
      if (orb.targets.length && !hasGroup(orb) && GROUP_ONLY.includes(s.type)) return [];
      if (s.type === 'command') {
        if (command) return [];
        command = true;
      }
      return [{ type: s.type as PieceType, text }];
    })
    .slice(0, Math.max(0, room));
  return { suggest, drop, face: orb.face ? '' : cleanFace(v?.face) };
}

/** The orb after the owner agreed to a plan: pieces added (chained by links) and removed. */
export function applyPlan(orb: Orb, plan: Plan): Orb {
  const pieces = orb.pieces.filter((p) => !plan.drop.includes(p.id));
  const links = orb.links.filter(([a, b]) => !plan.drop.includes(a) && !plan.drop.includes(b));
  let id = Math.max(0, ...orb.pieces.map((p) => p.id));
  for (const s of plan.suggest) {
    const n = pieces.length;
    const last = pieces[pieces.length - 1];
    pieces.push({ id: ++id, type: s.type, text: s.text, x: 0.22 + (n % 3) * 0.28, y: 0.2 + (Math.floor(n / 3) % 3) * 0.3, params: null });
    if (last) links.push([last.id, id]);
  }
  const face = orb.face || plan.face;
  return { ...orb, on: false, pieces, links, face, template: cleanTemplate(face, orb.template) };
}

/** A new account starts with orb 1 lit: the owner's own calendar secretary. */
export function defaultOrbs(): Orb[] {
  const P = (id: number, type: PieceType, text: string, x: number, y: number, params: object): Piece => ({
    id,
    type,
    text,
    x,
    y,
    params: params as Record<string, unknown>,
  });
  return [
    {
      slot: 1,
      name: '光球 1',
      on: true,
      targets: ['me'],
      target: 'me',
      face: 'calendar',
      template: 'month',
      persona: '',
      pieces: [
        P(1, 'record', '記下跟行程有關的內容，做成行事曆放在介面', 0.44, 0.2, { topic: '行程', as: 'calendar', how: '', time: '' }),
        P(3, 'command', '輸入「行事曆」就跳出行事曆', 0.44, 0.5, { word: '行事曆', show: 'calendar' }),
        P(4, 'push', '每天 21:00 推播行事曆', 0.2, 0.8, { time: '21:00', show: 'calendar', day: '' }),
        P(5, 'push', '早上 07:00 提醒當日行程', 0.7, 0.8, { time: '07:00', show: 'calendar', day: 'today' }),
      ],
      links: [
        [1, 3],
        [3, 4],
        [4, 5],
      ],
    },
    { slot: 2, name: '光球 2', on: false, targets: [], target: '', face: '', template: '', persona: '', pieces: [], links: [] },
    { slot: 3, name: '光球 3', on: false, targets: [], target: '', face: '', template: '', persona: '', pieces: [], links: [] },
  ];
}

/**
 * What a confirmed piece will really do, written from its settings (not from the owner's or
 * the AI's wording), so the two can be compared before the orb is lit.
 */
export function explainPiece(p: Piece, orb: Pick<Orb, 'target' | 'face'>): string {
  const v = (p.params ?? {}) as any;
  if (!p.params) return '還沒有設定完成。';
  switch (p.type) {
    case 'record':
      return `${v.topic ? `只記下和「${v.topic}」有關的內容` : '記下這個對話裡的所有文字訊息'}，每晚 ${v.time || '9 點'}整理成行程、記帳、待辦、生活四類${v.how ? `，並參考你的分類方式「${v.how}」` : ''}。`;
    case 'command':
      return `只說「${v.word}」會顯示這顆光球的介面；「${v.word}」後面接問題，AI 會回答（還不能代你新增或修改資料）。`;
    case 'push':
      return v.say
        ? `每天 ${v.time} 傳這句話：「${v.say}」。`
        : v.day
          ? `每天 ${v.time} 傳${v.day === 'tomorrow' ? '明天' : '今天'}的行程（沒有行程就不傳）。`
          : `每天 ${v.time} 傳${{ calendar: '接下來 7 天的行程', list: '待辦清單', summary: '行程和待辦的整理', stats: '統計結果' }[v.show as string] ?? '整理'}（沒有內容就不傳）。`;
    case 'stats': {
      const window = v.open || v.close ? `每天 ${v.open || '00:00'}${v.close ? ` 到 ${v.close}` : ' 起'}` : '當天';
      const what = v.measures?.length
        ? `，並由 AI 估算每一筆的${v.measures.map((m: any) => `${m.name}（${m.unit || '數值'}）`).join('、')}`
        : v.items?.some((i: any) => i.price)
          ? '，並依價格算出金額'
          : '';
      return `統計${window}的「${v.subject}」：誰、什麼、幾份${what}。同一個人${v.dedupe === 'sum' ? '多次登記會加總' : '以最後一次為準'}。說「${v.word}」或在顯示頁按按鈕才會統計${v.close ? `，${v.close} 截止時會私訊結果給你` : ''}。${v.measures?.length ? '估算值只憑文字推估，僅供參考。' : ''}`;
    }
    case 'announce':
      return '你在個人對話說「發到群組：內容」，秘書會把內容發到這個群組。';
    case 'answer':
      return '這個對話的每一則訊息都會回覆（每天最多 60 次，會用到 AI 額度）；只是交辦時回得很短。';
    case 'divine':
      return '你說「卜卦」，秘書會給你今天的卜卦頁面：點 6 次龜殼成一卦，顯示卦辭、變爻和白話說明。一天一卦，不用 AI 額度。';
    case 'study':
      return `你說「學習資料」再傳 .txt 或 Word 檔，秘書會一次出好 1 到 5 天的選擇題（只有這一次用到 AI 額度）。每天 ${v.time} 考當天的題目，隔天 ${v.review} 複習答錯的；還是答錯的，當晚會再出現。`;
  }
}

/** 統計 and 公告 only run in groups; 學習 and 卜卦 only in the owner's own chat. */
export const GROUP_ONLY: PieceType[] = ['stats', 'announce'];
export const ME_ONLY: PieceType[] = ['study', 'divine'];
export const hasGroup = (orb: Pick<Orb, 'targets'>) => orb.targets.some((t) => t !== 'me');

export type Issue = { piece: number | null; code: string; text: string };

/** Checks that need no AI. An orb can only be lit when this returns []. */
export function localIssues(orb: Orb, others: Orb[]): Issue[] {
  const out: Issue[] = [];
  if (!orb.targets.length) out.push({ piece: null, code: 'target', text: '這顆光球要用在哪個對話？請先選「對話對象」。' });
  if (!orb.pieces.length) out.push({ piece: null, code: 'empty', text: '平面上還沒有拼圖，請先放一片上來。' });
  for (const p of orb.pieces)
    if (!p.text) out.push({ piece: p.id, code: 'no_text', text: `「${PIECE_NAME[p.type]}」還沒有設定內容。你想讓它做什麼？` });
  // A 定時提醒 that sends a fixed sentence reads no records, so it needs no source. Until the
  // AI has read a new reminder's words nobody knows which kind it is; it is checked again after.
  const needs = orb.pieces.some((p) => p.type === 'push' && p.params && !p.params.say);
  if (needs && !orb.pieces.some((p) => p.type === 'record' || p.type === 'stats'))
    out.push({ piece: null, code: 'no_source', text: '傳記錄內容的定時提醒需要資料來源，但這裡沒有「記錄整理」拼圖。' });
  // A piece that fits none of the chosen conversations would never run.
  if (orb.targets.length && !hasGroup(orb) && orb.pieces.some((p) => GROUP_ONLY.includes(p.type)))
    out.push({ piece: null, code: 'group_only', text: '「公告」和「統計」只在群組運作，請在對話對象加上一個群組。' });
  if (orb.targets.length && !orb.targets.includes('me') && orb.pieces.some((p) => ME_ONLY.includes(p.type)))
    out.push({ piece: null, code: 'me_only', text: '「學習」和「卜卦」只在你自己的個人對話運作，請在對話對象加上個人對話。' });
  return out;
}

/** Ready to run: local checks pass and every piece has params from the AI. */
export const orbReady = (orb: Orb, others: Orb[]) =>
  !localIssues(orb, others).length && orb.pieces.every((p) => p.params);

/** LINE menu labels: one per orb slot — the name of a lit orb's 顯示介面, or '' when none. */
export function menuButtons(orbs: Orb[]) {
  return [1, 2, 3].map((slot) => {
    const orb = orbs.find((o) => o.slot === slot && o.on);
    // An orb of features without a page still gets a button: it lists the orb's 指令 in the chat.
    if (orb?.features) return pagesOf(orb.features)[0]?.label ?? '指令';
    return orb?.face ? FACE_NAME[orb.face] : '';
  });
}

/** Pieces joined by links form one group of related functions. */
export function linkedGroups(orb: Orb): number[][] {
  const parent = new Map(orb.pieces.map((p) => [p.id, p.id]));
  const find = (a: number): number => (parent.get(a) === a ? a : find(parent.get(a)!));
  for (const [a, b] of orb.links) parent.set(find(a), find(b));
  const groups = new Map<number, number[]>();
  for (const p of orb.pieces) groups.set(find(p.id), [...(groups.get(find(p.id)) ?? []), p.id]);
  return [...groups.values()];
}

/**
 * The fixed secretary-edition LINE menu: 打開秘書 plus one cell per orb. A lit orb with a
 * 顯示介面 opens that page; the other cells (未設定介面) open the orb page.
 */
export function orbMenu(orbs: Orb[], px: string, liffUrl: string) {
  const open = { type: 'uri', label: '打開秘書', uri: `${liffUrl}?view=orbs` };
  const cells = [
    open,
    ...menuButtons(orbs).map((label, i) =>
      label
        ? label === '指令' && orbs.find((o) => o.slot === i + 1)?.features
          ? { type: 'message', label, text: `光球 ${i + 1}` }
          : { type: 'uri', label, uri: `${liffUrl}?view=show&slot=${i + 1}` }
        : { type: 'uri', label: '未設定介面', uri: `${liffUrl}?view=orbs` },
    ),
  ];
  return {
    size: { width: 1200, height: 405 },
    selected: true,
    name: `${px}-main`,
    chatBarText: '打開秘書選單',
    areas: cells.map((action, i) => ({ bounds: { x: i * 300, y: 0, width: 300, height: 405 }, action })),
  };
}
