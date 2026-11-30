// 煩惱獸 皮可 storage and the three taps (eat, grow, rename). Rules are in pico-model.ts.
import { cleanName, cleanPico, eat, evolve, feed, picoView, type Pico } from './pico-model.ts';
import { cleanReview } from './review-model.ts';
import { db, T } from './store.ts';

const day = (offset = 0) => new Date(Date.now() + 8 * 3600 * 1000 + offset * 86400000).toISOString().slice(0, 10);

/** The mascot with today's food handed out (saved when something changed). */
async function load(): Promise<Pico> {
  const { data } = await db.from(T('owner')).select('pico,review').eq('id', 1).maybeSingle();
  const reviews = cleanReview(data?.review, day()).count;
  const before = cleanPico(data?.pico, day(-1), reviews);
  const { data: rows } = await db.from(T('stats')).select('day,n').eq('key', 'talk').gt('day', before.through).lte('day', day(-1)).limit(120);
  const after = feed(before, Object.fromEntries((rows ?? []).map((r: any) => [r.day, r.n])), day(-1), reviews);
  if (!data?.pico || JSON.stringify(after) !== JSON.stringify(before)) await save(after);
  return after;
}
const save = (p: Pico) => db.from(T('owner')).update({ pico: p }).eq('id', 1);

export const picoState = async () => picoView(await load().catch(() => cleanPico(null, day(-1), 0)));

/** pico_eat / pico_evolve / pico_name. Returns what the page draws next. */
export async function picoAction(action: string, body: any) {
  const p = await load();
  const next = action === 'pico_eat' ? eat(p) : action === 'pico_evolve' ? evolve(p) : action === 'pico_name' ? { ...p, name: cleanName(body?.name) } : p;
  if (next !== p) await save(next);
  return picoView(next);
}
