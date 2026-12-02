// 光球 storage and the 「確認」 step for one OA app. Shapes and checks live in orb-model.ts;
// Aprico's /orb turns the owner's plain words into piece parameters (billed to the owner).
import { listGroups } from './groups.ts';
import {
  applyPlan,
  cleanOrb,
  cleanParams,
  cleanPlan,
  cleanTemplate,
  explainPiece,
  FACES,
  hasGroup,
  defaultOrbs,
  localIssues,
  menuButtons,
  PERSONA_MAX,
  orbReady,
  PIECE_NAME,
  type Issue,
  type Orb,
} from './orb-model.ts';
import { cronAt, cronJobs, organizeTime } from './orb-logic.ts';
import { freeBlocks, freeBuild, suggest, writeCheers } from './feature-ai.ts';
import { cleanFeatures, compile, featureIssues, fromLegacy, organizeNotice, pagesOf, FEATURE_NAME, FEATURE_PAGE, FEATURE_WHERE, type Feature } from './feature-model.ts';
import { orbHints, orbSteps } from './orb-steps.ts';
import { cleanReview } from './review-model.ts';
import { DEFAULT_PERSONA } from './persona.ts';
import { picoAction, picoState } from './pico.ts';
import { VERSION } from './version.ts';
import { templateList, templateOrb } from './orb-templates.ts';
import { PX } from './px.ts';
import { DIGEST_TIME } from './outward-model.ts';
import { apricoKey, db, env, loadDaily, outwardRow, T } from './store.ts';

/** When 回顧 is looked at each day ('' on the health template, which has no secretary routines). */
async function reviewTime() {
  if (env('TEMPLATE') === 'health') return '';
  const { data } = await db.from(T('owner')).select('review').eq('id', 1).maybeSingle();
  return cleanReview(data?.review, '2026-01-01').time;
}

export async function loadOrbs(): Promise<Orb[]> {
  const groups = (await listGroups()).map((g) => g.group_id);
  const { data, error } = await db.from(T('orbs')).select('slot,data').order('slot');
  if (error) throw Error('orbs_unavailable');
  const base = defaultOrbs();
  if (!data?.length) {
    // First visit: orb 1 starts lit with the calendar secretary (dark on the health template,
    // which has its own reminders), and its timed pieces are registered right away.
    if (env('TEMPLATE') === 'health') base[0].on = false;
    await db.from(T('orbs')).upsert(base.map((o) => ({ slot: o.slot, data: o })));
    await syncCron(base).catch(() => false);
    return base;
  }
  const saved = new Map(data.map((r: { slot: number; data: unknown }) => [r.slot, r.data]));
  return [1, 2, 3, 4].flatMap((slot) => {
    const row = saved.get(slot);
    if (!row) return slot === 4 ? [] : [base[slot - 1]];
    try {
      return [cleanOrb(row, slot, groups)];
    } catch {
      return slot === 4 ? [] : [{ ...base[slot - 1], on: false, pieces: [], links: [], targets: [], target: '' }];
    }
  });
}

/** The owner's shared 性格 text; '' when they never edited it (the built-in default applies). */
export async function sharedPersona(): Promise<string> {
  const { data } = await db.from(T('owner')).select('persona').eq('id', 1).maybeSingle();
  return typeof data?.persona === 'string' ? data.persona.slice(0, PERSONA_MAX) : '';
}

async function saveOrb(orb: Orb) {
  // The first save under a new version keeps the orb as the older version left it, so a
  // conversion that went wrong can be undone by hand. One copy per slot and version.
  const { data: old } = await db.from(T('orbs')).select('data').eq('slot', orb.slot).maybeSingle();
  if (old?.data && VERSION && old.data.v !== VERSION)
    await db
      .from(T('pending'))
      .upsert({ line_user_id: `orb-backup:${orb.slot}:${String(old.data.v || 'before').slice(0, 20)}`, proposal: old.data, created_at: new Date().toISOString() })
      .then(() => {}, () => {});
  const { error } = await db
    .from(T('orbs'))
    .upsert({ slot: orb.slot, data: { ...orb, v: VERSION }, updated_at: new Date().toISOString() });
  if (error) throw Error('orb_save_failed');
}

/**
 * Register the timed jobs of the lit orbs in this app's database (pg_cron). Returns false
 * when timed jobs are not available there; the orbs still work, only the clock pieces wait.
 */
export async function syncCron(orbs: Orb[]) {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/${PX}-digest`;
  const daily = await loadDaily().catch(() => null);
  // An outward account (領航者版) has no timed secretary jobs, only its nightly customer summary.
  const out = await outwardRow().catch(() => null);
  const review = out ? '' : await reviewTime().catch(() => '');
  const jobs = out ? (out.digest === false ? [] : [{ name: 'outward', cron: cronAt(DIGEST_TIME) }]) : cronJobs(orbs, daily, review);
  const { error } = await db.rpc(T('cron_sync'), { jobs, url });
  if (error) console.warn('oaw cron sync failed:', error.code ?? 'unknown');
  return !error;
}

/** The first page of an orb of features, as the older `face` and layout (the LINE menu reads them). */
function faceOf(features: Feature[]): { face: Orb['face']; template: string } {
  const f = features.find((x) => pagesOf([x]).length);
  if (f?.key === 'calendar') return { face: 'calendar', template: 'month' };
  if (f?.key === 'money') return { face: 'stats', template: f.cfg.layout };
  if (f?.key === 'tally') return { face: 'stats', template: f.cfg.layout };
  if (f?.key === 'todo') return { face: 'notes', template: 'todo' };
  if (f?.key === 'memo') return { face: 'notes', template: f.cfg.layout };
  if (f?.key === 'free' && f.cfg.face) return { face: f.cfg.face, template: f.cfg.template };
  return { face: '', template: '' };
}
/** What the orb page shows for one orb: its features (an older orb is shown converted). */
const boardOf = (o: Orb) => {
  const features = o.features ?? fromLegacy(o);
  return { features, converted: !o.features && o.pieces.length > 0, pages: pagesOf(features), issues: featureIssues(features, o.targets) };
};

async function view(orbs: Orb[]) {
  return {
    orbs,
    // 功能拼圖: per orb, what is placed; and the catalogue the page draws its tray from.
    boards: Object.fromEntries(orbs.filter((o) => o.slot <= 3).map((o) => [o.slot, boardOf(o)])),
    catalog: Object.keys(FEATURE_NAME).map((key) => ({ key, name: (FEATURE_NAME as any)[key], where: (FEATURE_WHERE as any)[key], page: (FEATURE_PAGE as any)[key] ?? '' })),
    // 性格: the built-in text, and the owner's shared edit ('' = never edited, follows updates).
    persona: { default: DEFAULT_PERSONA, shared: await sharedPersona() },
    buttons: menuButtons(orbs),
    templates: templateList(),
    // 煩惱獸 皮可: how grown it is and what food is waiting (no numbers reach the page's bar).
    pico: await picoState(),
    // What every configured piece really does, written from its settings: { slot: { pieceId: text } }.
    real: Object.fromEntries(
      orbs.map((o) => [o.slot, Object.fromEntries(o.pieces.filter((p) => p.params).map((p) => [p.id, explainPiece(p, o)]))]),
    ),
    groups: (await listGroups()).map((g, i) => ({ id: g.group_id, name: g.name || `群組 ${i + 1}` })),
  };
}

const slotOf = (v: unknown) => {
  if (![1, 2, 3].includes(v as number)) throw Error('orb_invalid');
  return v as number;
};

/** Ask Aprico's /orb about one orb. Throws points_insufficient / rate_limited / orb_check_failed. */
export async function askOrb(orb: Orb, answers: Record<string, unknown>, request: string, requestId: string, patient = true) {
  const base = env('APRICO_URL'),
    key = await apricoKey();
  if (!base || !key) throw Error('aprico_not_connected');
  const res = await fetch(`${base}/orb`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestId,
      // This app waits long enough (below) for the model that thinks first.
      patient,
      // 記錄 and 整理分類 are one piece here.
      merged: true,
      // No conversation chosen yet: treat it as a group so group-only pieces can be proposed.
      target: !hasGroup(orb) && orb.targets.length ? 'me' : orb.targets.includes('me') ? 'both' : 'group',
      // 顯示介面: the AI picks one layout from this face's list (never anything else).
      ...(orb.face ? { face: orb.face, templates: FACES[orb.face], template: orb.template } : {}),
      // The owner's request in plain words (長按光球).
      ...(request.trim() ? { request: request.trim().slice(0, 300) } : {}),
      pieces: orb.pieces.map((p) => ({
        id: p.id,
        type: p.type,
        text: p.text || PIECE_NAME[p.type],
        ...(typeof answers[p.id] === 'string' && (answers[p.id] as string).trim()
          ? { answer: (answers[p.id] as string).slice(0, 200) }
          : {}),
      })),
    }),
    // 光球設定 runs on the model that thinks first: it may take up to two minutes.
    signal: AbortSignal.timeout(patient ? 130000 : 40000),
  }).catch(() => null);
  if (res?.status === 402) throw Error('points_insufficient');
  if (res?.status === 429) throw Error('rate_limited');
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (!Array.isArray(data?.pieces)) throw Error('orb_check_failed');
  return data;
}

/** LIFF actions: orb_list, orb_save (draft), orb_check (AI), orb_toggle. Owner only. */
export async function orbAction(action: string, body: any, requestId: string) {
  const orbs = await loadOrbs();
  if (action === 'orb_list') return view(orbs);
  if (action.startsWith('pico_')) return { pico: await picoAction(action, body) };
  if (action === 'orb_persona') {
    // Shared 性格: a text saves the owner's edit; null goes back to the built-in default.
    const text = body.text === null ? null : String(body.text ?? '').trim().slice(0, PERSONA_MAX);
    const { error } = await db.from(T('owner')).update({ persona: text || null }).eq('id', 1);
    if (error) throw Error('orb_save_failed');
    return view(orbs);
  }
  const slot = slotOf(body.slot);
  const groups = (await listGroups()).map((g) => g.group_id);
  const at = orbs.findIndex((o) => o.slot === slot);
  const put = async (orb: Orb) => {
    orbs[at] = orb;
    await saveOrb(orb);
  };

  if (action === 'orb_template') {
    // A ready-made set of pieces replaces what is on the orb (the page asked first).
    const made = templateOrb(String(body.id ?? ''), orbs[at]);
    if (!made) throw Error('orb_invalid');
    await put(made);
    return { ...(await view(orbs)), timed: await syncCron(orbs) };
  }
  if (action === 'orb_features') {
    // 功能拼圖: the whole orb as the owner arranged it. Nothing here asks the AI: the features'
    // forms are complete, and they are turned into the blocks the runtime runs. `on` lights the
    // orb when nothing stops it; otherwise it is saved unlit and the page says what is missing.
    const old = orbs[at];
    const features = cleanFeatures(body.features);
    // 自由設定's blocks come from the AI (or an older orb); the page cannot hand in its own.
    const kept = (old.features ?? fromLegacy(old)).find((f) => f.key === 'free');
    for (const f of features) if (f.key === 'free') Object.assign(f.cfg, await freeBlocks(slot, f, kept));
    // 固定提醒: the line said on 收到了 is written once, when a reminder is new or its words changed.
    for (const f of features) if (f.key === 'remind') await writeCheers(f, requestId);
    const draft = cleanOrb({ ...old, name: body.name ?? old.name, targets: body.targets, target: undefined, persona: body.persona ?? old.persona, features, pieces: compile(features), links: [], ...faceOf(features) }, slot, groups);
    const issues = featureIssues(features, draft.targets);
    await put({ ...draft, on: body.on === true && !issues.length });
    return { ...(await view(orbs)), issues, notice: organizeNotice(features), timed: await syncCron(orbs) };
  }
  if (action === 'orb_suggest') {
    // 用說的 (長按光球): the AI suggests features for the owner's words; the page shows them first.
    const request = typeof body.request === 'string' ? body.request.trim() : '';
    if (!request) throw Error('orb_invalid');
    const o = { ...orbs[at], targets: cleanOrb({ ...orbs[at], targets: body.targets ?? orbs[at].targets, target: undefined }, slot, groups).targets };
    return suggest(o.targets.length ? o : { ...o, targets: ['me'] }, o.features ?? fromLegacy(o), request, requestId);
  }
  if (action === 'orb_free') {
    // 自由設定: the owner's words → building blocks (AI, billed to the owner). Nothing is saved on
    // the orb until the owner agrees and the page saves the board.
    return freeBuild(slot, { ...orbs[at], targets: cleanOrb({ ...orbs[at], targets: body.targets, target: undefined }, slot, groups).targets }, body, requestId);
  }
  if (action === 'orb_toggle') {
    const orb = orbs[at];
    if (body.on === true && (orb.features ? featureIssues(orb.features, orb.targets).length > 0 : !orbReady(orb, orbs))) throw Error('orb_not_ready');
    await put({ ...orb, on: body.on === true });
    return { ...(await view(orbs)), timed: await syncCron(orbs) };
  }

  const orb = cleanOrb(body.orb, slot, groups);
  if (action === 'orb_plan' || action === 'orb_apply') {
    // 用說的設定: the AI proposes pieces (orb_plan, nothing saved); when the owner agrees the
    // page sends that proposal back (orb_apply) and the pieces are placed, unlit, to be checked.
    if (action === 'orb_apply') {
      await put(applyPlan(orb, cleanPlan(body.plan, orb)));
      return { ...(await view(orbs)), timed: await syncCron(orbs) };
    }
    const request = typeof body.request === 'string' ? body.request.trim().slice(0, 300) : '';
    if (!request) throw Error('orb_invalid');
    const data = await askOrb(orb, {}, request, requestId);
    return { proposal: cleanPlan(data, orb), note: typeof data.note === 'string' ? data.note.slice(0, 300) : '' };
  }
  if (action === 'orb_save') {
    // A draft: the orb stays lit. A piece whose words changed has no settings until 確認,
    // so only that piece rests; the others keep running.
    await put({ ...orb, on: orb.on && !localIssues(orb, orbs).length });
    return { ...(await view(orbs)), timed: await syncCron(orbs) };
  }
  if (action !== 'orb_check') throw Error('unknown_action');

  let issues: Issue[] = localIssues(orb, orbs);
  let note = '';
  let plan = cleanPlan(null, orb);
  const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
  const asked = typeof body.request === 'string' && body.request.trim();
  // Nothing to work out: every piece already has its settings (a template, or an orb that
  // was confirmed before) and the owner asked for nothing. No AI call, no quota.
  // A changed 顯示介面 still goes to the AI, which picks the layout that fits the pieces.
  const settled = orb.pieces.every((p) => p.params) && !asked && !Object.keys(answers).length && orbs[at].face === orb.face;
  if (!issues.length && !settled) {
    const data = await askOrb(orb, answers, typeof body.request === 'string' ? body.request : '', requestId);
    plan = cleanPlan(data, orb);
    for (const p of orb.pieces) {
      const got = data.pieces.find((x: any) => x?.id === p.id);
      if (!got) throw Error('orb_check_failed');
      if (typeof got.text === 'string' && got.text.trim()) p.text = got.text.trim().slice(0, 200);
      const question = typeof got.question === 'string' ? got.question.trim().slice(0, 200) : '';
      p.params = question ? null : cleanParams(p.type, got.params);
      if (!p.params)
        issues.push({
          piece: p.id,
          code: 'ask',
          text: question || `「${PIECE_NAME[p.type]}」還缺少必要的資訊，請再說清楚一點。`,
        });
    }
    orb.template = cleanTemplate(orb.face, data.template ?? orb.template);
    // Now that every reminder's kind is known, the data-source check can speak.
    if (!issues.length) issues = localIssues(orb, orbs);
    note = issues.length || typeof data.note !== 'string' ? '' : data.note.slice(0, 300);
  }
  // Confirming never lights the orb by itself; the owner presses 啟動 (orb_toggle) after this.
  // A lit orb stays lit while the AI still has a question: only the piece it asks about rests.
  await put({ ...orb, on: orb.on && !localIssues(orb, orbs).length });
  await syncCron(orbs);
  // `proposal`: pieces the AI suggests adding or removing; shown to the owner, applied only on agreement.
  // `does`: what each piece will really do, written from its settings (not the AI's wording).
  const does = orb.pieces.map((p) => ({ id: p.id, text: explainPiece(p, orb) }));
  // 五步檢查表: what the whole orb does, written from the settings, and questions about what looks
  // missing but breaks nothing (fixed rules). The AI's own suggestions come in `proposal`.
  const seen = await view(orbs);
  const names = new Map(seen.groups.map((g) => [g.id, g.name]));
  const steps = orbSteps(orb, (t) => (t === 'me' ? '個人對話' : (names.get(t) ?? '')), Boolean(seen.persona.shared));
  const hints = issues.length ? [] : orbHints(orb, organizeTime(orbs));
  return { ...seen, issues, note, ready: !issues.length, proposal: plan, does, steps, hints };
}
