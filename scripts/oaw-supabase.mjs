// Which Supabase project this app lives in. Supabase accounts differ (a brand-new one has no
// Organization, a free one may already hold its two projects, an old project may be paused),
// so the setup looks first and then takes the first path that can work. The rules are fixed
// and written here: nothing is decided by an AI, and nothing of the owner's is ever deleted.
// Every table, function and secret of this app carries its own prefix, so it can share a
// project with whatever is already there.
const refOf = (p) => p?.ref ?? p?.id ?? '';
const PAUSED = ['INACTIVE', 'PAUSED'];
const GONE = ['REMOVED', 'GOING_DOWN', 'INIT_FAILED', 'PAUSE_FAILED', 'RESTORE_FAILED'];
export const isLimit = (message) => /free projects|maximum limits|project limit|limit of \d+ .*projects/i.test(message);

/**
 * Before creating anything. `known` is the project picked by the owner or used last time.
 * `projects` is what the token can see (null when it may not list them).
 * → { ref, restore } to use a project, { create: true } to make one, or { error }.
 */
export function chooseProject(px, known, projects) {
  if (!Array.isArray(projects)) return known ? { ref: known, restore: false } : { create: true };
  const mine = known
    ? projects.find((p) => refOf(p) === known)
    : // An earlier run made the project and then failed before it could remember it.
      projects.find((p) => p.name === `${px}-oa` && !GONE.includes(p.status));
  if (known && !mine)
    return {
      error: `這組 Supabase Token 看不到專案 ${known}：專案可能已刪除，或 Token 屬於另一個 Supabase 帳號。請重新選擇專案，或換一組 Token 再試一次`,
    };
  if (!mine) return { create: true };
  if (GONE.includes(mine.status))
    return { error: `Supabase 專案「${mine.name}」目前無法使用（${mine.status}）：請重新選擇另一個專案再試一次` };
  return { ref: refOf(mine), restore: PAUSED.includes(mine.status), name: mine.name };
}

/** The free plan is full: the newest working project of the account takes this app in. */
export function spareProject(projects) {
  return (
    (projects ?? [])
      .filter((p) => p.status === 'ACTIVE_HEALTHY')
      .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0] ?? null
  );
}

/**
 * Returns { ref, reused } where `reused` names an existing project this app moved into.
 * `sb(path, { method, body })` calls the Supabase Management API and throws on an error.
 */
export async function supabaseProject(sb, { px, known, org, region, pass }) {
  // The app already has its project (an update, or a retry): look at that project alone. A
  // token limited to it is enough then; the account's organizations need not be readable.
  if (known) {
    const mine = await sb(`/v1/projects/${known}`).catch((e) => {
      if (/HTTP 401/.test(e.message)) throw Error(`Supabase Token 不能用（${e.message.replace(/^.*→ /, '')}）：請到 Supabase 的 Access Tokens 重新產生一組再試一次`);
      return null; // not visible this way: fall through to the full look below, which says why
    });
    const plan = mine && typeof mine === 'object' && refOf(mine) === known ? chooseProject(px, known, [mine]) : null;
    if (plan?.ref && !plan.restore) return { ref: plan.ref, reused: '' };
  }
  const orgs = await sb('/v1/organizations').catch((e) => {
    // Keep Supabase's own reason: without it nobody can tell an expired token from a limited one.
    if (/HTTP 40[13]/.test(e.message))
      throw Error(
        `Supabase Token 不能用（${e.message.replace(/^.*→ /, '')}）：請到 Supabase 的 Access Tokens 重新產生一組再試一次`,
      );
    throw e;
  });
  const projects = await sb('/v1/projects').catch(() => null);
  const plan = chooseProject(px, known, projects);
  if (plan.error) throw Error(plan.error);
  if (plan.ref) {
    if (plan.restore)
      await sb(`/v1/projects/${plan.ref}/restore`, { method: 'POST' }).catch((e) => {
        if (isLimit(e.message))
          throw Error(
            `Supabase 專案「${plan.name}」已暫停，而免費方案的 2 個專案額度已滿，無法恢復：請到 Supabase 暫停一個不用的專案，或重新選擇另一個專案`,
          );
        throw Error(`Supabase 專案「${plan.name}」已暫停，自動恢復沒有成功：請到 Supabase 按 Restore project 後再試一次`);
      });
    return { ref: plan.ref, reused: '' };
  }
  // A brand-new Supabase account has no organization yet: make one, so the owner need not.
  let ids = org ? [org] : orgs.map((o) => o.id);
  if (!ids.length) {
    const made = await sb('/v1/organizations', { method: 'POST', body: { name: 'My Secretary' } }).catch(() => null);
    if (!made?.id)
      throw Error('Supabase 帳號還沒有 Organization：請先到 Supabase 建立一個 Organization（名稱隨意、方案選 Free）再試一次');
    ids = [made.id];
  }
  // The free limit is counted per account, but a paid Organization is not bound by it: try each.
  for (const id of ids.slice(0, 5)) {
    try {
      const made = await sb('/v1/projects', {
        method: 'POST',
        body: { name: `${px}-oa`, organization_id: id, region, db_pass: pass },
      });
      return { ref: refOf(made), reused: '' };
    } catch (e) {
      if (!isLimit(e.message)) throw e;
    }
  }
  const spare = spareProject(projects);
  if (spare) return { ref: refOf(spare), reused: spare.name || refOf(spare) };
  throw Error(
    `Supabase 免費方案最多 2 個專案，已經滿了，而且沒有可以共用的專案：請到 Supabase 暫停或刪除一個不用的專案再試一次`,
  );
}
