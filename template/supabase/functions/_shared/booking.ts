// 預約表單 and 格子功能 at runtime (事業官方帳號). The owner chooses on the manage page which
// menu cell opens the booking form or 今日卜卦; a customer's booking is stored here, counted
// for tonight's summary, and the owner's secretary account is told that one came in.
import { BOOKING_ISSUE, bookingNotice, BOOKINGS_PER_DAY, cleanBooking, cleanFeatures, FEATURE_NAME } from './booking-model.ts';
import { publicConfig, validateConfig } from './logic.ts';
import { cleanOutward } from './outward-model.ts';
import { isOutward, notifySecretary, track } from './outward.ts';
import { countToday, db, env, loadConfig, outwardRow, saveConfig, T } from './store.ts';

const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

/** What every visitor's page needs: the cell features and the booking form (no private data). */
export async function publicFeatures() {
  const row = await outwardRow();
  if (!row) return null;
  const s = cleanOutward(row);
  return s.features.some(Boolean) ? { features: s.features, booking: s.booking, games: s.games } : null;
}

/**
 * Owner: outward_features { features }. A cell with a feature must open a page, so its action
 * becomes 全頁; a cell that has no name yet takes the feature's name.
 */
export async function saveFeatures(body: any) {
  if (!(await isOutward())) throw Error('not_outward');
  const features = cleanFeatures(body?.features);
  const config = await loadConfig();
  const cells = config.cells.map((c, i) =>
    features[i] && i < config.grid ? { ...c, action: 'full' as const, label: c.label || FEATURE_NAME[features[i]] } : c,
  );
  const changed = cells.some((c, i) => c.action !== config.cells[i].action || c.label !== config.cells[i].label);
  const saved = changed ? await saveConfig(validateConfig({ ...config, cells })) : config;
  const { error } = await db.from(T('owner')).update({ outward: { ...cleanOutward(await outwardRow()), features } }).eq('id', 1);
  if (error) throw Error('save_failed');
  // The rich menu is a picture with tap areas: it has to be published again to open pages.
  return { features, republish: changed, config: publicConfig(saved) };
}

/** Customer: booking_send. */
export async function bookingSend(userId: string, body: any) {
  const s = cleanOutward(await outwardRow());
  if (!s.features.includes('booking')) return { issue: 'closed', text: BOOKING_ISSUE.closed };
  const got = cleanBooking(body?.booking, s.booking, today());
  if ('issue' in got) return { issue: got.issue, text: BOOKING_ISSUE[got.issue] };
  if ((await countToday(`book:${userId}`, BOOKINGS_PER_DAY)) < 0) return { issue: 'too_many', text: BOOKING_ISSUE.too_many };
  const { error } = await db.from(T('bookings')).insert({ line_user_id: userId, ...got.booking });
  if (error) throw Error('save_failed');
  await track('bookings');
  if (s.notifyBooking) {
    const liff = env('LIFF_URL');
    await notifySecretary(bookingNotice(liff ? `${liff}?view=outward` : ''));
  }
  return { ok: true };
}

/** Owner: booking_list (upcoming, not handled yet) and booking_done { id }. */
export async function bookingAction(action: string, body: any) {
  if (action === 'booking_done') {
    if (typeof body?.id !== 'string' || !/^[0-9a-f-]{36}$/.test(body.id)) throw Error('invalid_request');
    await db.from(T('bookings')).update({ done: true }).eq('id', body.id);
  }
  const yesterday = new Date(Date.now() + 8 * 3600 * 1000 - 86400000).toISOString().slice(0, 10);
  const { data } = await db
    .from(T('bookings'))
    .select('id,name,phone,day,time,people,note,created_at')
    .eq('done', false)
    .gte('day', yesterday)
    .order('day', { ascending: true })
    .order('time', { ascending: true })
    .limit(50);
  return { bookings: data ?? [] };
}
