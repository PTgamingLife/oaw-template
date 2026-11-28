import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  capNotice,
  capText,
  cleanOutward,
  humanNotice,
  ownerPasses,
  wantsHuman,
} from '../template/supabase/functions/_shared/outward-model.ts';
import { cronJobs } from '../template/supabase/functions/_shared/orb-logic.ts';
import { pairNotice } from '../template/supabase/functions/_shared/pair-model.ts';

test('outward settings: AI on and 5 replies a day by default; the limit stays within 1–20', () => {
  assert.deepEqual(cleanOutward(null), { ai: true, cap: 5, notifyHuman: true, notifyCap: true });
  assert.deepEqual(cleanOutward({ ai: false, cap: 12, notifyHuman: false, notifyCap: false }), {
    ai: false,
    cap: 12,
    notifyHuman: false,
    notifyCap: false,
  });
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
  assert.doesNotMatch(pairNotice('對外官方帳號').body, /跨帳號連結/);
});

test('cronJobs still schedules the secretary routines (an outward account passes no jobs at all)', () => {
  assert.ok(cronJobs([], null).some((j) => j.name === 'digest'));
});
