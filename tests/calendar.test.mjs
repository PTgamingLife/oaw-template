import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthCells, shiftMonth } from '../liff/calendar.js';

test('month grid: leading blanks for the first weekday, then every date', () => {
  const nov = monthCells('2026-11'); // 1 Nov 2026 is a Sunday
  assert.equal(nov[0], '2026-11-01');
  assert.equal(nov.length, 30);
  const dec = monthCells('2026-12'); // 1 Dec 2026 is a Tuesday
  assert.deepEqual(dec.slice(0, 3), ['', '', '2026-12-01']);
  assert.equal(dec.at(-1), '2026-12-31');
  assert.equal(monthCells('2028-02').filter(Boolean).length, 29);
});

test('month navigation crosses the year', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-11', 0), '2026-11');
});

test('an event typed on the calendar page is cleaned before it is saved', async () => {
  // calendar.ts imports the database client, so the same rules are checked on a copy of the function.
  const src = (await import('node:fs')).readFileSync('template/supabase/functions/_shared/calendar.ts', 'utf8');
  const body = src.slice(src.indexOf('export function cleanEvent'), src.indexOf('export async function calendarAction'));
  const cleanEvent = new Function(`${body.replace('export function cleanEvent(v: any)', 'return function cleanEvent(v)')}`)();
  assert.deepEqual(cleanEvent({ day: '2026-12-01', time: '09:30', title: ' 開會 ', place: ' 台北 101 ', note: ' 分享：晨維 ' }), { day: '2026-12-01', time: '09:30', title: '開會', place: '台北 101', note: '分享：晨維' });
  assert.deepEqual(cleanEvent({ day: '2026-12-01', time: '25:00', title: 'x' }), { day: '2026-12-01', time: '', title: 'x', place: '', note: '' });
  assert.throws(() => cleanEvent({ day: '2026-13-01', title: 'x' }), /invalid_event/);
  assert.throws(() => cleanEvent({ day: '2026-12-01', title: '  ' }), /invalid_event/);
});
