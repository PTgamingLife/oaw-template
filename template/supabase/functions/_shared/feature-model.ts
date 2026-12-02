// 功能拼圖 (pure, testable with Node): since 2027.02 an orb holds up to three whole features
// (行事曆, 記帳本 …) instead of loose building blocks. A feature has a small form of settings and
// nothing else: no AI is involved in setting one up, except 自由設定, whose words the AI turns
// into building blocks once. This file knows the features, cleans their settings, turns them
// into the building blocks the runtime already runs (orb-model.ts pieces), and converts an orb
// saved before features existed.
import { cleanParams, PIECE_TYPES, type Orb, type Piece, type PieceType } from './orb-model.ts';

export const FEATURE_KEYS = ['calendar', 'money', 'todo', 'tally', 'notice', 'divine', 'remind', 'study', 'free'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export const FEATURE_MAX = 3;
export const REMIND_MAX = 3;
export const FEATURE_NAME: Record<FeatureKey, string> = {
  calendar: '行事曆', money: '記帳本', todo: '待辦備忘', tally: '群組統計',
  notice: '群組公告', divine: '每日一卦', remind: '固定提醒', study: '考試學習', free: '自由設定',
};
/** Where a feature can run: the owner's own chat, a group, or both. */
export const FEATURE_WHERE: Record<FeatureKey, ('me' | 'group')[]> = {
  calendar: ['me', 'group'], money: ['me', 'group'], todo: ['me', 'group'], tally: ['group'],
  notice: ['group'], divine: ['me'], remind: ['me', 'group'], study: ['me'], free: ['me', 'group'],
};
/** The page a feature shows (a tab of the orb's 介面); none for the rest. */
export const FEATURE_PAGE: Partial<Record<FeatureKey, string>> = {
  calendar: '行事曆', money: '記帳', todo: '待辦備忘', tally: '統計', divine: '卜卦', study: '學習', free: '個人頁面',
};
export const DAYS = ['all', 'weekdays', 'weekend'] as const;
export type Reminder = { say: string; time: string; days: (typeof DAYS)[number]; cheer: string };
export type Feature = { key: FeatureKey; cfg: Record<string, any> };

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const hhmm = (v: unknown, d: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
const pick = <T extends string>(v: unknown, list: readonly T[], d: T) => (list.includes(v as T) ? (v as T) : d);
const word = (v: unknown, d: string) => str(v, 8).replace(/\s/g, '') || d;
const at = (v: any, on: boolean, time: string) => ({ on: typeof v?.on === 'boolean' ? v.on : on, time: hhmm(v?.time, time) });

/** A feature's settings, cleaned; anything missing takes its default. */
export function cleanCfg(key: FeatureKey, c: any): Record<string, any> {
  c = c && typeof c === 'object' ? c : {};
  switch (key) {
    case 'calendar':
      return { organize: hhmm(c.organize, '21:00'), morning: at(c.morning, true, '07:00'), night: at(c.night, true, '21:00'), word: word(c.word, '行事曆') };
    case 'money':
      return { organize: hhmm(c.organize, '21:00'), layout: pick(c.layout, ['total', 'trend'] as const, 'total'), word: word(c.word, '帳') };
    case 'todo':
      return {
        organize: hhmm(c.organize, '21:00'),
        layout: pick(c.layout, ['wall', 'list', 'timeline'] as const, 'list'),
        morning: at(c.morning, true, '08:00'),
        who: c.who !== false,
        word: word(c.word, '待辦'),
      };
    case 'tally':
      return { subject: str(c.subject, 30) || '便當', close: hhmm(c.close, '11:00'), dedupe: pick(c.dedupe, ['last', 'sum'] as const, 'last'), layout: pick(c.layout, ['detail', 'rank'] as const, 'detail') };
    case 'notice':
      return {};
    case 'divine':
      return { word: word(c.word, '卜卦') };
    case 'remind': {
      const items: Reminder[] = (Array.isArray(c.items) ? c.items : [])
        .map((r: any) => ({ say: str(r?.say, 60), time: hhmm(r?.time, ''), days: pick(r?.days, DAYS, 'all'), cheer: str(r?.cheer, 60) }))
        .filter((r: Reminder) => r.say && r.time)
        .slice(0, REMIND_MAX);
      return { items };
    }
    case 'study':
      return { quiz: hhmm(c.quiz, '21:00'), review: hhmm(c.review, '07:30'), focus: c.focus !== false, word: word(c.word, '學習資料') };
    case 'free': {
      // What the owner wrote, and the building blocks the AI made of it (or that an older orb held).
      const seen = new Set<number>();
      const pieces: Piece[] = (Array.isArray(c.pieces) ? c.pieces : []).slice(0, 12).flatMap((p: any) => {
        if (!PIECE_TYPES.includes(p?.type) || !Number.isInteger(p?.id) || p.id < 1 || seen.has(p.id)) return [];
        seen.add(p.id);
        return [{ id: p.id, type: p.type as PieceType, text: str(p.text, 200), x: 0.5, y: 0.5, params: p.params ? cleanParams(p.type, p.params) : null }];
      });
      return {
        text: str(c.text, 600),
        page: c.page === true,
        pagePrompt: str(c.pagePrompt, 400),
        face: pick(c.face, ['', 'calendar', 'stats', 'notes'] as const, ''),
        template: str(c.template, 12),
        pieces,
      };
    }
  }
}

/** The features of one orb from untrusted data: known ones, each at most once, three at most. */
export function cleanFeatures(v: unknown): Feature[] {
  const out: Feature[] = [];
  const fromMemo = new Set<Feature>();
  for (const raw of Array.isArray(v) ? v : []) {
    // 備忘錄 became part of 待辦備忘 (2027.02.05). An orb saved with it gets 待辦備忘 that, like
    // 備忘錄, sends nothing in the morning and does not note who asked.
    const memo = raw?.key === 'memo';
    const key = (memo ? 'todo' : raw?.key) as FeatureKey;
    if (!FEATURE_KEYS.includes(key)) continue;
    const had = out.find((x) => x.key === key);
    if (had) {
      // 待辦清單 and 備忘錄 on one orb: one 待辦備忘 with the to-do settings and the memo layout.
      if (memo || fromMemo.has(had)) {
        had.cfg = cleanCfg('todo', memo ? { ...had.cfg, layout: raw.cfg?.layout } : { ...raw.cfg, layout: had.cfg.layout });
        fromMemo.delete(had);
      }
      continue;
    }
    if (out.length === FEATURE_MAX) continue;
    const f: Feature = { key, cfg: cleanCfg(key, memo ? { morning: { on: false }, who: false, ...raw.cfg } : raw?.cfg) };
    if (memo) fromMemo.add(f);
    out.push(f);
  }
  return out;
}

/**
 * A suggestion from the AI (用說的) as features. It names a key and a few plain settings;
 * '' keeps a default and 'off' switches a reminder off. Everything goes through cleanCfg.
 */
export function fromSuggestion(list: unknown): Feature[] {
  const hm = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);
  const timed = (v: unknown) => (v === 'off' ? { on: false } : hm(v) ? { on: true, time: v } : undefined);
  return cleanFeatures(
    (Array.isArray(list) ? list : []).map((s: any) => ({
      key: s?.key,
      cfg: {
        organize: hm(s?.organize),
        morning: timed(s?.morning),
        night: timed(s?.night),
        word: s?.word || undefined,
        subject: s?.subject || undefined,
        close: hm(s?.close),
        items: s?.reminders,
        quiz: hm(s?.quiz),
        review: hm(s?.review),
        text: s?.text,
      },
    })),
  );
}

/** True when the feature can run for these conversations. */
export const fits = (key: FeatureKey, targets: string[]) =>
  !targets.length || targets.some((t) => FEATURE_WHERE[key].includes(t === 'me' ? 'me' : 'group'));
/** A 自由設定 feature is ready once the AI has made its building blocks. */
export const ready = (f: Feature) => f.key !== 'free' || (f.cfg.pieces.length > 0 && f.cfg.pieces.every((p: Piece) => p.params));
/** The times at which features of this orb organise the chat, earliest first, no repeats. */
export const organizeTimes = (features: Feature[]) => [...new Set(features.map((f) => f.cfg.organize).filter(Boolean) as string[])].sort();

export type FeatureIssue = { key: FeatureKey | null; code: string; text: string };
/** What stops this orb from starting. Fixed rules only. */
export function featureIssues(features: Feature[], targets: string[]): FeatureIssue[] {
  const out: FeatureIssue[] = [];
  if (!targets.length) out.push({ key: null, code: 'target', text: '這顆光球要用在哪個對話？請先選「對話對象」。' });
  if (!features.length) out.push({ key: null, code: 'empty', text: '平面上還沒有拼圖，請先放一個上來。' });
  for (const f of features) {
    if (!fits(f.key, targets)) out.push({ key: f.key, code: 'where', text: `「${FEATURE_NAME[f.key]}」只能用在${FEATURE_WHERE[f.key][0] === 'me' ? '個人對話' : '群組'}。` });
    if (!ready(f)) out.push({ key: f.key, code: 'free', text: '「自由設定」還沒設定完成，請長按拼圖 → 設定。' });
    if (f.key === 'remind' && !f.cfg.items.length) out.push({ key: f.key, code: 'remind', text: '「固定提醒」至少要有一項提醒（內容和時間）。' });
  }
  const words = features.flatMap((f) => (f.cfg.word ? [[f.cfg.word as string, f.key] as const] : []));
  for (const [w, key] of words)
    if (words.find(([x]) => x === w)![1] !== key) out.push({ key, code: 'word', text: `指令詞「${w}」重複了，請幫「${FEATURE_NAME[key]}」換一個。` });
  return out;
}
/** A notice, not a stop: features of one orb that organise at different times. */
export function organizeNotice(features: Feature[]) {
  const timed = features.filter((f) => f.cfg.organize);
  return organizeTimes(features).length > 1 ? timed.map((f) => ({ key: f.key, name: FEATURE_NAME[f.key], time: f.cfg.organize as string })) : [];
}

/** The pages of this orb's 介面, in the order the features were placed (the first is home). */
export function pagesOf(features: Feature[]) {
  return features.flatMap((f) => {
    if (!FEATURE_PAGE[f.key] || (f.key === 'free' && !f.cfg.page && !f.cfg.face)) return [];
    return [{ key: f.key, label: FEATURE_PAGE[f.key]! }];
  });
}

/** The page that belongs to a feature's 指令詞 (the word opens it), or null. */
export const pageOfWord = (features: Feature[], w: string) => pagesOf(features.filter((f) => f.cfg.word === w))[0] ?? null;

/**
 * The building blocks the runtime runs for these features. Ids are stable: feature n (1–3)
 * uses n×20+1 … n×20+19, so a scheduled job keeps pointing at the same thing after an edit
 * elsewhere. Every block carries its params: nothing here waits for the AI.
 */
export function compile(features: Feature[]): Piece[] {
  const out: Piece[] = [];
  features.forEach((f, n) => {
    let id = (n + 1) * 20;
    const add = (type: PieceType, text: string, params: Record<string, unknown>) => {
      const clean = cleanParams(type, params);
      if (clean) out.push({ id: ++id, type, text, x: 0.5, y: 0.5, params: clean });
    };
    const c = f.cfg;
    const name = FEATURE_NAME[f.key];
    const record = () => add('record', `${name}：記下並整理`, { topic: '', as: 'summary', how: '', time: c.organize });
    switch (f.key) {
      case 'calendar':
        record();
        add('command', `說「${c.word}」看行程`, { word: c.word, show: 'calendar' });
        if (c.morning.on) add('push', '早上提醒今天的行程', { time: c.morning.time, show: 'calendar', day: 'today' });
        if (c.night.on) add('push', '晚上提醒明天的行程', { time: c.night.time, show: 'calendar', day: 'tomorrow' });
        break;
      case 'money':
        record();
        add('command', `說「${c.word}」看花費`, { word: c.word, show: 'stats' });
        break;
      case 'todo':
        record();
        add('command', `說「${c.word}」看待辦`, { word: c.word, show: 'list' });
        if (c.morning.on) add('push', '早上傳待辦清單', { time: c.morning.time, show: 'list', day: '' });
        break;
      case 'tally':
        add('stats', `統計${c.subject}`, { subject: c.subject, close: c.close, dedupe: c.dedupe, names: true, word: '統計' });
        break;
      case 'notice':
        add('announce', '發到群組前先給主人確認', {});
        break;
      case 'divine':
        add('divine', '每日一卦', {});
        break;
      case 'remind':
        for (const r of c.items as Reminder[]) add('push', `提醒：${r.say}`, { time: r.time, say: r.say, days: r.days === 'all' ? '' : r.days, cheer: r.cheer });
        break;
      case 'study':
        add('study', '考試學習', { time: c.quiz, review: c.review, focus: c.focus });
        break;
      case 'free':
        for (const p of c.pieces as Piece[]) if (p.params && id < (n + 1) * 20 + 19) out.push({ ...p, id: ++id });
        break;
    }
  });
  return out;
}

/**
 * An orb saved before features existed, as features. Known shapes become the matching
 * feature with their times carried over; whatever is left (an 回答 piece, extra reminders,
 * a second 指令 …) is kept whole inside one 自由設定, so nothing the orb did is lost.
 */
export function fromLegacy(orb: Pick<Orb, 'pieces' | 'face' | 'template' | 'targets'>): Feature[] {
  const live = orb.pieces.filter((p) => p.params);
  const used = new Set<number>();
  const take = (ok: (p: Piece) => boolean) => {
    const p = live.find((x) => !used.has(x.id) && ok(x));
    if (p) used.add(p.id);
    return p;
  };
  const feats: Feature[] = [];
  const put = (key: FeatureKey, cfg: object) => feats.push({ key, cfg: cleanCfg(key, cfg) });
  const rec = take((p) => p.type === 'record');
  if (rec) {
    const organize = String(rec.params!.time || '20:55');
    const words = `${rec.text}${rec.params!.topic}${rec.params!.how}`;
    const cmd = take((p) => p.type === 'command');
    const w = cmd ? String(cmd.params!.word) : '';
    const spends = /花費|支出|記帳|開銷|帳/.test(words);
    if (orb.face === 'calendar' || (!orb.face && rec.params!.as === 'calendar')) {
      const morning = take((p) => p.type === 'push' && !p.params!.say && p.params!.day === 'today');
      const night = take((p) => p.type === 'push' && !p.params!.say && p.params!.day !== 'today' && p.params!.show === 'calendar');
      put('calendar', { organize, morning: { on: Boolean(morning), time: morning?.params!.time }, night: { on: Boolean(night), time: night?.params!.time }, word: w });
      if (spends) put('money', { organize });
    } else if (orb.face === 'stats' && ['total', 'trend'].includes(orb.template)) put('money', { organize, layout: orb.template, word: w });
    else if (orb.face === 'notes' && orb.template === 'todo') {
      const morning = take((p) => p.type === 'push' && !p.params!.say && p.params!.show === 'list');
      put('todo', { organize, layout: 'list', morning: { on: Boolean(morning), time: morning?.params!.time }, word: w });
    } else put('todo', { organize, layout: orb.face === 'notes' ? orb.template : 'wall', morning: { on: false }, who: false, word: w || '備忘' });
  }
  const stats = take((p) => p.type === 'stats');
  if (stats) put('tally', { subject: stats.params!.subject, close: stats.params!.close, dedupe: stats.params!.dedupe, layout: orb.template === 'rank' ? 'rank' : 'detail' });
  if (take((p) => p.type === 'announce')) put('notice', {});
  if (take((p) => p.type === 'divine')) put('divine', {});
  const study = take((p) => p.type === 'study');
  if (study) put('study', { quiz: study.params!.time, review: study.params!.review, focus: false });
  const says: Piece[] = [];
  for (let p = take((x) => x.type === 'push' && Boolean(x.params!.say)); p && says.length < REMIND_MAX; p = take((x) => x.type === 'push' && Boolean(x.params!.say))) says.push(p);
  if (says.length) put('remind', { items: says.map((p) => ({ say: p.params!.say, time: p.params!.time, days: 'all' })) });
  // Three features at most: the ones that do not fit, and every block not placed, stay in 自由設定.
  const rest = live.filter((p) => !used.has(p.id));
  const kept = feats.slice(0, rest.length ? FEATURE_MAX - 1 : FEATURE_MAX);
  const over = feats.slice(kept.length);
  if (rest.length || over.length) {
    const extra = [...compile(over).map((p, i) => ({ ...p, id: 100 + i })), ...rest];
    kept.push({ key: 'free', cfg: cleanCfg('free', { text: extra.map((p) => p.text).filter(Boolean).join('；'), pieces: extra }) });
  }
  return kept;
}
