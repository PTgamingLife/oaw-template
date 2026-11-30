// 「有新版本」: once for each new release, the secretary tells its owner in LINE that an
// update is waiting and what is in it. It never updates anything by itself; the card only
// opens Aprico's update page, where the owner decides.
import { noticeCard } from './onboarding.ts';
import { loadOrbs } from './orbs.ts';
import { apricoStatus } from './outward.ts';
import { affected, cleanImpacts, impactLines, impactReport, type Affected } from './update-impact.ts';
import { apricoKey, db, env, T } from './store.ts';
import { VERSION } from './version.ts';

const SHAPE = /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/;
const UPDATE_URL = 'https://ptgaminglife.github.io/Aprico-LINE-OA-KIT/build.html?update=1';

/** Versions compare part by part (2026.12.25.9 < 2026.12.25.10). */
export function newer(latest: string, mine: string) {
  if (!SHAPE.test(latest) || !SHAPE.test(mine)) return false;
  const a = latest.split('.').map(Number),
    b = mine.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
}

/** The card for one release; `notes` come from Aprico (plain sentences, shown as they are). */
export function updateCard(latest: string, notes: unknown, touched: string[] = []) {
  const lines = (Array.isArray(notes) ? notes : [])
    .filter((n) => typeof n === 'string' && n.trim())
    .slice(0, 5)
    .map((n) => `・${String(n).trim().slice(0, 80)}`);
  return noticeCard(
    `✨ 有新版本 ${latest}`,
    `${lines.length ? `這次更新：\n${lines.join('\n')}\n\n` : ''}${
      touched.length ? `和你目前的設定有關：\n${touched.join('\n')}\n\n` : ''
    }更新不會刪掉你的光球和拼圖設定，大約 3 分鐘。`.slice(0, 1900),
    { label: '前往更新', uri: UPDATE_URL },
  );
}

async function tellAprico(version: string, list: Affected[]) {
  const base = env('APRICO_URL'),
    key = await apricoKey();
  if (!base || !key) return;
  await fetch(`${base}/impact`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ version, from: VERSION, items: impactReport(list) }),
    signal: AbortSignal.timeout(8000),
  });
}

type Line = { push: (to: string, messages: unknown[]) => Promise<unknown> };

/** Called once a night. Sends at most one card per release. Returns what it did. */
export async function updateNotice(owner: string, line: Line) {
  const status = await apricoStatus();
  const latest = typeof status?.latest === 'string' ? status.latest : '';
  if (!newer(latest, VERSION)) return 'current';
  // What this release touches in this owner's own orbs (fixed rules, no AI). Aprico keeps the
  // answer so its update page can warn before updating; it holds no words the owner wrote.
  // `impactsSince` holds every impact on record with its version: only those after this app's
  // own version apply, so a version that was skipped is not left out.
  const since = Array.isArray(status.impactsSince) ? status.impactsSince.filter((i: any) => newer(String(i?.since ?? ''), VERSION)) : status.latestImpacts;
  const list: Affected[] = affected(cleanImpacts(since), await loadOrbs().catch(() => []));
  await tellAprico(latest, list).catch(() => {});
  const key = 'notice:update';
  const { data } = await db.from(T('pending')).select('proposal').eq('line_user_id', key).maybeSingle();
  if (data?.proposal?.version === latest) return 'told';
  await line.push(owner, [updateCard(latest, status.latestNotes, impactLines(list))]);
  await db.from(T('pending')).upsert({ line_user_id: key, proposal: { version: latest }, created_at: new Date().toISOString() });
  return 'sent';
}
