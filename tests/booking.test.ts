import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_ISSUE,
  bookingNotice,
  cleanBooking,
  cleanFeatures,
  cleanGames,
  cleanForm,
  splitLink,
} from '../template/supabase/functions/_shared/booking-model.ts';

const today = '2026-12-10';
const form = cleanForm(null);
const ok = { name: '小美', phone: '', day: '2026-12-20', time: '18:30', people: 2, note: '靠窗' };

test('the form starts with a title, no note, and the phone optional', () => {
  assert.deepEqual(form, { title: '線上預約', note: '', phoneRequired: false });
  assert.deepEqual(cleanForm({ title: ' 訂位 ', note: 'x'.repeat(999), phoneRequired: true }), { title: '訂位', note: 'x'.repeat(300), phoneRequired: true });
});

test('a booking is cleaned; the phone is optional unless the owner asks for it', () => {
  assert.deepEqual(cleanBooking(ok, form, today), { booking: ok });
  assert.deepEqual((cleanBooking({ ...ok, phone: '0912-345-678 ' }, form, today) as any).booking.phone, '0912-345-678');
  assert.deepEqual(cleanBooking(ok, cleanForm({ phoneRequired: true }), today), { issue: 'phone' });
  // A phone that was typed must look like one, even when it is optional.
  assert.deepEqual(cleanBooking({ ...ok, phone: '12' }, form, today), { issue: 'phone' });
});

test('wrong fields are named one at a time, each with words for the customer', () => {
  const issue = (patch: object) => (cleanBooking({ ...ok, ...patch }, form, today) as any).issue;
  assert.equal(issue({ name: '  ' }), 'name');
  assert.equal(issue({ day: '2026-12-09' }), 'day'); // yesterday
  assert.equal(issue({ day: '2026-13-40' }), 'day');
  assert.equal(issue({ day: '2028-01-01' }), 'day'); // more than a year ahead
  assert.equal(issue({ day: today }), undefined);
  assert.equal(issue({ time: '25:00' }), 'time');
  assert.equal(issue({ people: 0 }), 'people');
  assert.equal(issue({ people: 100 }), 'people');
  assert.equal(issue({ people: 2.5 }), 'people');
  for (const k of ['name', 'phone', 'day', 'time', 'people', 'too_many', 'closed']) assert.ok(BOOKING_ISSUE[k], k);
});

test('the notice to the secretary says a booking came in, with a link and no customer details', () => {
  const text = bookingNotice('https://liff.line.me/1234567890-AbCdEfGh?view=outward');
  assert.doesNotMatch(text, /小美|0912/);
  assert.deepEqual(splitLink(text), { text: '有新預約，請到事業官方帳號的管理頁查看。', url: 'https://liff.line.me/1234567890-AbCdEfGh?view=outward' });
  // Only a LIFF address of LINE becomes a button; anything else stays plain words.
  for (const bad of ['https://evil.example.com/x', 'http://liff.line.me/1', 'javascript:alert(1)'])
    assert.equal(splitLink(`看這裡\n🔗${bad}`).url, '');
  assert.deepEqual(splitLink('沒有連結'), { text: '沒有連結', url: '' });
  assert.equal(bookingNotice(''), '有新預約，請到事業官方帳號的管理頁查看。');
});

test('cell features: eight slots, unknown values mean the designed content', () => {
  assert.deepEqual(cleanFeatures(['booking', 'divine', 'games', 'scratch', 'lottery', 3]), ['booking', 'divine', 'games', 'scratch', '', '', '', '']);
  assert.deepEqual(cleanFeatures('booking'), ['', '', '', '', '', '', '', '']);
});

test('小遊戲: the owner picks from three hosted games; the list is never empty', () => {
  assert.deepEqual(cleanGames(null), ['more-minesweeper', 'stair-kids-pro', 'cat-box']);
  assert.deepEqual(cleanGames(['cat-box', 'unknown', 'more-minesweeper']), ['more-minesweeper', 'cat-box']);
  assert.deepEqual(cleanGames([]), ['more-minesweeper', 'stair-kids-pro', 'cat-box']);
});
