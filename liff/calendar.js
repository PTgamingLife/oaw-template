// ?view=calendar — 行事曆: a month grid of the events the secretary recorded. Tap a day to
// see its events and which chat each came from. The owner can add an event, change one (time,
// title, place) or remove a wrong entry (PIN). A place opens Google Maps.
import { securityMessage } from './security.js';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (n) => String(n).padStart(2, '0');
const todayTaipei = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

/** Day cells for one month: leading blanks, then each date as YYYY-MM-DD. */
export function monthCells(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array(first).fill(''), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
}
export const shiftMonth = (month, by) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

export async function calendarView(h, show, call, tabs = null) {
  if (!document.getElementById('cal-css')) {
    const link = h('link', { id: 'cal-css', rel: 'stylesheet', href: 'calendar.css' });
    document.head.append(link);
    await new Promise((done) => ((link.onload = done), (link.onerror = done)));
  }
  document.body.classList.add('cal-mode');
  const stage = h('div', { id: 'cal-stage' });
  show(stage);
  const today = todayTaipei();
  let month = today.slice(0, 7),
    picked = today,
    events = [],
    editing = null; // null, 'new', or the id of the event being changed
  const status = h('p', { class: 'cal-note' });

  /** The add / change form. Saving sends the whole event; the server checks every value. */
  function form(e) {
    const field = (label, attrs, value) => {
      const input = h('input', attrs);
      input.value = value ?? '';
      return [h('label', {}, h('span', {}, label), input), input];
    };
    const [dayRow, day] = field('日期', { type: 'date', required: '' }, e?.day ?? picked);
    const [timeRow, time] = field('時間（不填就是整天）', { type: 'time' }, e?.time);
    const [titleRow, title] = field('行程', { type: 'text', maxlength: '80', placeholder: '例如：和王經理開會', required: '' }, e?.title);
    const [placeRow, place] = field('地點（可不填）', { type: 'text', maxlength: '80', placeholder: '例如：台北 101、信義路五段 7 號' }, e?.place);
    const [noteRow, note] = field('備註（可不填）', { type: 'text', maxlength: '200', placeholder: '例如：示範：世華；要帶筆電' }, e?.note);
    const save = h('button', { class: 'cal-save', type: 'submit' }, e ? '儲存修改' : '加入行事曆');
    const cancel = h('button', { class: 'cal-cancel', type: 'button' }, '取消');
    cancel.addEventListener('click', () => ((editing = null), render()));
    const box = h('form', { class: 'cal-form' }, titleRow, dayRow, timeRow, placeRow, noteRow, h('div', { class: 'cal-acts' }, cancel, save));
    box.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!title.value.trim() || !day.value) return;
      const event = { day: day.value, time: time.value, title: title.value.trim(), place: place.value.trim(), note: note.value.trim() };
      editing = null;
      picked = event.day;
      month = event.day.slice(0, 7);
      await load(e ? 'cal_edit' : 'cal_add', { event, ...(e ? { id: e.id } : {}) });
    });
    return box;
  }

  async function load(action = 'cal_month', extra = {}) {
    try {
      const r = await call(action, { month, ...extra });
      events = r.events;
      status.textContent = '';
    } catch (e) {
      if (e.message !== 'pin_cancelled')
        status.textContent = { invalid_event: '請填行程和日期。', event_save_failed: '沒有存成功，請再試一次。' }[e.message] ?? securityMessage(e.message);
    }
    render();
  }
  function render() {
    const byDay = new Map();
    for (const e of events) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
    const [y, m] = month.split('-').map(Number);
    const nav = (label, by, name) => {
      const b = h('button', { class: 'cal-nav', type: 'button', 'aria-label': name }, label);
      b.addEventListener('click', () => {
        month = shiftMonth(month, by);
        picked = month === today.slice(0, 7) ? today : `${month}-01`;
        load();
      });
      return b;
    };
    const grid = h('div', { class: 'cal-grid' }, WEEK.map((w) => h('span', { class: 'wd' }, w)));
    for (const day of monthCells(month)) {
      if (!day) {
        grid.append(h('span', {}));
        continue;
      }
      const n = byDay.get(day)?.length ?? 0;
      const b = h(
        'button',
        {
          class: 'day' + (day === picked ? ' on' : '') + (day === today ? ' today' : ''),
          type: 'button',
          'aria-label': `${Number(day.slice(8))} 日${n ? `，${n} 個行程` : ''}`,
          'aria-pressed': String(day === picked),
        },
        String(Number(day.slice(8))),
        h('i', { class: n ? 'dot' : '' }),
      );
      b.addEventListener('click', () => ((picked = day), (editing = null), render()));
      grid.append(b);
    }
    const list = byDay.get(picked) ?? [];
    const add = h('button', { class: 'cal-add', type: 'button' }, '＋ 新增');
    add.addEventListener('click', () => ((editing = 'new'), render()));
    const dayTitle = `${Number(picked.slice(5, 7))} 月 ${Number(picked.slice(8))} 日（${WEEK[new Date(picked + 'T00:00:00Z').getUTCDay()]}）`;
    stage.replaceChildren(
      h(
        'div',
        { class: 'cal-bar' },
        h('a', { class: 'cal-back', href: '?view=orbs', 'aria-label': '回我的 AI 秘書' }, '←'),
        h('h1', {}, '行事曆'),
      ),
      ...(tabs ? [tabs] : []),
      h(
        'section',
        { class: 'cal-card' },
        h('div', { class: 'cal-head' }, nav('‹', -1, '上個月'), h('b', {}, `${y} 年 ${m} 月`), nav('›', 1, '下個月')),
        grid,
      ),
      h(
        'section',
        { class: 'cal-card' },
        h('div', { class: 'cal-head' }, h('h2', {}, dayTitle), editing === 'new' ? null : add),
        editing === 'new' ? form(null) : null,
        list.length
          ? list.map((e) => {
              if (editing === e.id) return form(e);
              const del = h('button', { class: 'cal-del', type: 'button', 'aria-label': `刪除 ${e.title}` }, '刪除');
              del.addEventListener('click', () => load('cal_delete', { id: e.id }));
              const edit = h('button', { class: 'cal-edit', type: 'button', 'aria-label': `修改 ${e.title}` }, '修改');
              edit.addEventListener('click', () => ((editing = e.id), render()));
              return h(
                'div',
                { class: 'cal-event' },
                h('time', {}, e.time || '整天'),
                h(
                  'div',
                  {},
                  h('b', {}, e.title),
                  e.place ? h('a', { class: 'cal-place', href: e.map, target: '_blank', rel: 'noopener' }, `📍 ${e.place}`) : null,
                  e.note ? h('p', { class: 'cal-memo' }, e.note) : null,
                  h('small', {}, e.from),
                ),
                h('div', { class: 'cal-btns' }, edit, del),
              );
            })
          : editing === 'new'
            ? null
            : h('p', { class: 'cal-note' }, '這天沒有行程。按「＋ 新增」直接加，或把行程傳給秘書，晚上整理後就會出現在這裡。'),
      ),
      status,
    );
  }
  await load();
}
