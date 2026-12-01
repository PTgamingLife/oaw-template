// 行事曆 page (?view=calendar): the owner's recorded events by month, with the chat each one
// came from. The owner can add an event, change one, or remove a wrong entry.
import { listGroups } from './groups.ts';
import { mapUrl } from './ics.ts';
import { db, ownerId, T } from './store.ts';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** An event typed on the page, cleaned. Throws `invalid_event`. */
export function cleanEvent(v: any) {
  const title = typeof v?.title === 'string' ? v.title.trim().slice(0, 80) : '';
  const day = typeof v?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.day) && !Number.isNaN(Date.parse(v.day)) ? v.day : '';
  if (!title || !day) throw Error('invalid_event');
  return {
    day,
    time: typeof v.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time) ? v.time : '',
    title,
    place: typeof v.place === 'string' ? v.place.trim().slice(0, 80) : '',
    note: typeof v.note === 'string' ? v.note.trim().slice(0, 200) : '',
  };
}

export async function calendarAction(action: string, body: any) {
  const idOf = () => {
    if (!Number.isSafeInteger(body.id) || body.id < 1) throw Error('invalid_event');
    return body.id as number;
  };
  if (action === 'cal_delete') await db.from(T('records')).delete().eq('id', idOf()).eq('kind', 'event');
  if (action === 'cal_add') {
    // Added by hand: it belongs to the owner's own chat, like something they told the secretary.
    const { error } = await db.from(T('records')).insert({ kind: 'event', ...cleanEvent(body.event), amount: null, source_id: await ownerId() });
    if (error) throw Error('event_save_failed');
  }
  if (action === 'cal_edit') {
    const { error } = await db.from(T('records')).update(cleanEvent(body.event)).eq('id', idOf()).eq('kind', 'event');
    if (error) throw Error('event_save_failed');
  }
  const month: string = MONTH.test(body.month ?? '')
    ? body.month
    : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const [{ data }, groups, owner] = await Promise.all([
    db
      .from(T('records'))
      .select('id,day,time,title,place,note,source_id')
      .eq('kind', 'event')
      .gte('day', first)
      .lt('day', next)
      .order('day', { ascending: true })
      .order('time', { ascending: true })
      .limit(400),
    listGroups(),
    ownerId(),
  ]);
  const names = new Map(groups.map((g, i) => [g.group_id, g.name || `群組 ${i + 1}`]));
  return {
    month,
    events: (data ?? []).map((e: any) => ({
      id: e.id,
      day: e.day,
      time: e.time,
      title: e.title,
      place: e.place ?? '',
      note: e.note ?? '',
      map: e.place ? mapUrl(e.place) : '',
      from: !e.source_id || e.source_id === owner ? '個人' : (names.get(e.source_id) ?? '群組'),
    })),
  };
}
