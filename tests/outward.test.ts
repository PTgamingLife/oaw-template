import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  capNotice,
  capText,
  cleanOutward,
  humanNotice,
  ownerPasses,
  wantsHuman,
  bump,
  cleanTally,
  digestText,
  hasActivity,
  splitFeed,
  DIGEST_MARK,
} from '../template/supabase/functions/_shared/outward-model.ts';
import { cronJobs } from '../template/supabase/functions/_shared/orb-logic.ts';
import { pairNotice } from '../template/supabase/functions/_shared/pair-model.ts';

test('outward settings: AI on and 5 replies a day by default; the limit stays within 1–20', () => {
  const { features, booking, games, scratch, ...basic } = cleanOutward(null);
  assert.equal(scratch.on, false);
  assert.equal(games.length, 3);
  assert.deepEqual(basic, { ai: true, cap: 5, notifyHuman: true, notifyCap: true, digest: true, broadcastDaily: 3, notifyBooking: true, notifyScratch: false });
  assert.deepEqual(features, ['', '', '', '', '', '', '', '']);
  assert.deepEqual(booking, { title: '線上預約', note: '', phoneRequired: false });
  const set = cleanOutward({ ai: false, cap: 12, notifyHuman: false, notifyCap: false, digest: false, broadcastDaily: 7, notifyBooking: false, features: ['booking', 'x', 'divine'] });
  assert.deepEqual([set.ai, set.cap, set.notifyHuman, set.notifyCap, set.digest, set.broadcastDaily, set.notifyBooking], [false, 12, false, false, false, 7, false]);
  assert.deepEqual(set.features.slice(0, 3), ['booking', '', 'divine']);
  for (const broadcastDaily of [0, 11, 2.5, 'x']) assert.equal(cleanOutward({ broadcastDaily }).broadcastDaily, 3);
  // Settings saved before the notice switches existed keep both notices on.
  assert.equal(cleanOutward({ ai: true, cap: 5 }).notifyCap, true);
  assert.equal(cleanOutward({ notifyHuman: 'off' }).notifyHuman, true);
  for (const cap of [0, 21, 2.5, '7x', null]) assert.equal(cleanOutward({ cap }).cap, 5);
  assert.equal(cleanOutward({ ai: 'no' }).ai, true);
});

test('on the outward account the owner can connect and design, nothing else', () => {
  for (const kind of ['connect', 'bind', 'design', 'apply', 'cancel']) assert.equal(ownerPasses(kind, 'x'), true);
  // The 領航者 unlock code typed in the chat still reaches its handler.
  assert.equal(ownerPasses('secretary', 'ABCD-EFGH-JKLM'), true);
  for (const kind of ['secretary', 'fallback', 'cell']) assert.equal(ownerPasses(kind, '明天三點開會'), false);
});

test('a customer asking for a person is recognised; ordinary questions are not', () => {
  for (const t of ['我要找真人', '可以轉人工嗎', '有客服嗎', '請老闆聯絡我', '有人在嗎', '請盡快回覆我'])
    assert.equal(wantsHuman(t), true, t);
  for (const t of ['營業時間是幾點', '這個多少錢', '人數上限是幾位', '我想預約兩個人'])
    assert.equal(wantsHuman(t), false, t);
});

test('notices to the secretary name the customer and keep long messages short', () => {
  assert.equal(humanNotice('小美', '我要找真人'), '顧客「小美」想找真人：我要找真人');
  assert.match(humanNotice('', 'x'.repeat(300)), /^一位顧客想找真人：x{120}…$/);
  assert.match(capNotice('小美', 5), /顧客「小美」今天的 AI 回覆已達上限（5 則）/);
  assert.match(capText(8), /每天 8 則/);
});

test('the pairing notice no longer points at a page that is not open yet', () => {
  assert.doesNotMatch(pairNotice('事業官方帳號').body, /跨帳號連結/);
});

test('cronJobs still schedules the secretary routines (an outward account passes no jobs at all)', () => {
  assert.ok(cronJobs([], null).some((j) => j.name === 'digest'));
});

test('the nightly summary counts what happened and names who asked for a person', () => {
  let t = cleanTally(null);
  assert.equal(hasActivity(t), false);
  t = bump(t, 'friends');
  for (let i = 0; i < 14; i++) t = bump(t, 'messages');
  for (let i = 0; i < 9; i++) t = bump(t, 'ai');
  t = bump(bump(bump(t, 'human', '小美'), 'human', '小美'), 'human', '阿明');
  t = bump(t, 'capped');
  assert.equal(hasActivity(t), true);
  assert.match(digestText(bump(bump(t, 'bookings'), 'bookings'), '11/29'), /\n新預約 2 筆$/);
  assert.equal(hasActivity(bump(cleanTally(null), 'bookings')), true);
  assert.equal(
    digestText(t, '11/29'),
    '【今日顧客摘要】11/29\n新好友 1 位｜顧客訊息 14 則｜AI 回覆 9 則\n想找真人 3 位：小美、阿明 等\nAI 回覆達上限 1 位',
  );
  // A quiet line is left out; saved junk becomes zero.
  assert.equal(digestText(bump(cleanTally(null), 'messages'), '12/1').split('\n').length, 2);
  assert.deepEqual(cleanTally({ friends: -3, messages: 'x', people: [1, '', '小美'] }), {
    friends: 0, messages: 0, ai: 0, human: 0, capped: 0, bookings: 0, scratch: 0, wins: 0, people: ['小美'],
  });
  // At most five names are kept.
  let many = cleanTally(null);
  for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) many = bump(many, 'human', n);
  assert.equal(many.people.length, 5);
  assert.equal(many.human, 7);
});

test('the fourth orb shows the last 7 days: summaries apart from instant notices, newest first', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const at = (daysAgo: number) => new Date(now - daysAgo * 86400000).toISOString();
  const feed = splitFeed(
    [
      { id: '1', text: `${DIGEST_MARK}12/9\n新好友 2 位`, created_at: at(1) },
      { id: '2', text: '顧客「小美」想找真人：在嗎', created_at: at(0.1) },
      { id: '3', text: '顧客「阿明」今天的 AI 回覆已達上限（5 則）', created_at: at(2) },
      { id: '4', text: `${DIGEST_MARK}12/1\n新好友 9 位`, created_at: at(9) },
      { id: '5', text: `${DIGEST_MARK}12/8\n新好友 1 位`, created_at: at(2) },
    ],
    now,
  );
  assert.deepEqual(feed.digests.map((d) => d.id), ['1', '5']);
  assert.equal(feed.digests[0].text, '12/9\n新好友 2 位');
  assert.deepEqual(feed.notices.map((n) => n.id), ['2', '3']);
});
