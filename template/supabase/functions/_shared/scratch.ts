// 刮刮樂 at runtime (事業官方帳號). A menu cell opens the card; the draw is made here and
// stored, so reloading the page shows the same card. A winner gets a redeem code that the
// owner ticks off on the manage page. No AI.
import { cleanOutward } from './outward-model.ts';
import { isOutward, notifySecretary, track } from './outward.ts';
import { cleanCode, codeOf, draw, slotOf, winNotice } from './scratch-model.ts';
import { db, env, outwardRow, T } from './store.ts';

const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const settings = async () => cleanOutward(await outwardRow());
const open = (s: Awaited<ReturnType<typeof settings>>) => s.features.includes('scratch') && s.scratch.on;

async function mine(userId: string, round: number, slot: string) {
  const { data } = await db
    .from(T('scratch'))
    .select('prize,code,redeemed')
    .eq('line_user_id', userId)
    .eq('round', round)
    .eq('slot', slot)
    .maybeSingle();
  return data ? { prize: data.prize as string, code: data.code as string, redeemed: data.redeemed === true } : null;
}

/** Customer: scratch_get (the card, and what they already scratched) and scratch_draw. */
export async function scratchPlay(action: string, userId: string) {
  const s = await settings();
  const sc = s.scratch;
  const view = { title: sc.title, note: sc.note, miss: sc.miss, every: sc.every };
  if (!open(s)) return { ...view, open: false, card: null };
  const slot = slotOf(sc, today());
  let card = await mine(userId, sc.round, slot);
  if (!card && action === 'scratch_draw') {
    const { data: wins } = await db.from(T('scratch')).select('prize').eq('round', sc.round).neq('prize', '');
    const given: Record<string, number> = {};
    for (const w of wins ?? []) given[w.prize] = (given[w.prize] ?? 0) + 1;
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    // 32 random bits → a number in [0, 100).
    const roll = (new DataView(bytes.buffer).getUint32(6) / 2 ** 32) * 100;
    const prize = draw(sc.prizes, given, roll);
    // The unique key (customer, round, slot) makes a second tap a no-op: the first row stays.
    await db.from(T('scratch')).insert({ line_user_id: userId, round: sc.round, slot, prize, code: prize ? codeOf(bytes) : '' });
    card = await mine(userId, sc.round, slot);
    if (card) {
      await track('scratch');
      if (card.prize) {
        await track('wins');
        const liff = env('LIFF_URL');
        if (s.notifyScratch) await notifySecretary(winNotice(card.prize, liff ? `${liff}?view=outward` : ''));
      }
    }
  }
  return { ...view, open: true, card };
}

/** Owner: scratch_list, scratch_redeem { code }, scratch_reset (a new round). */
export async function scratchAction(action: string, body: any) {
  if (!(await isOutward())) throw Error('not_outward');
  const s = await settings();
  let note = '';
  if (action === 'scratch_redeem') {
    const code = cleanCode(body?.code);
    const { data } = code
      ? await db.from(T('scratch')).update({ redeemed: true }).eq('round', s.scratch.round).eq('code', code).eq('redeemed', false).select('prize')
      : { data: null };
    note = data?.length ? `✓ 已核銷：${data[0].prize}` : '找不到這組兌獎碼，或已經核銷過了。';
  }
  if (action === 'scratch_reset') {
    const next = { ...s, scratch: { ...s.scratch, round: s.scratch.round + 1, on: false } };
    const { error } = await db.from(T('owner')).update({ outward: next }).eq('id', 1);
    if (error) throw Error('save_failed');
    s.scratch = next.scratch;
    note = '✓ 已開始新的一輪，活動先關閉；確認獎項後再開啟。';
  }
  const { data: rows } = await db
    .from(T('scratch'))
    .select('prize,code,redeemed,created_at')
    .eq('round', s.scratch.round)
    .order('created_at', { ascending: false })
    .limit(500);
  const all = rows ?? [];
  const given: Record<string, number> = {};
  for (const r of all) if (r.prize) given[r.prize] = (given[r.prize] ?? 0) + 1;
  return {
    note,
    round: s.scratch.round,
    plays: all.length,
    given,
    waiting: all.filter((r: any) => r.prize && !r.redeemed).slice(0, 50).map((r: any) => ({ prize: r.prize, code: r.code, at: r.created_at })),
  };
}
