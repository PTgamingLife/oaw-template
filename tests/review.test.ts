import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyProposal, cleanReview, due, gap, K, lookBack, reviewSetting, settingText } from '../template/supabase/functions/_shared/review-model.ts';
import { defaultOrbs } from '../template/supabase/functions/_shared/orb-model.ts';

test('回顧 comes weekly for the first four, then every two weeks; it can be moved but not switched off', () => {
  const r = cleanReview(null, '2026-12-01'); // a Tuesday
  assert.deepEqual(r, { every: 'auto', day: 0, time: '20:00', first: '2026-12-01', last: '', count: 0 });
  assert.equal(due(r, '2026-12-02'), false); // not a Sunday
  assert.equal(due(r, '2026-12-06'), true); // first Sunday, five days in
  assert.equal(due(cleanReview({ first: '2026-12-04' }, ''), '2026-12-06'), false); // too soon to look back
  assert.equal(due({ ...r, last: '2026-12-06', count: 1 }, '2026-12-13'), true);
  assert.equal(gap({ ...r, count: 3 }), 7);
  assert.equal(gap({ ...r, count: 4 }), 14);
  assert.equal(due({ ...r, last: '2026-12-27', count: 4 }, '2027-01-03'), false);
  assert.equal(due({ ...r, last: '2026-12-27', count: 4 }, '2027-01-10'), true);
  assert.equal(due({ ...r, every: 'month', last: '2026-12-06', count: 1 }, '2026-12-27'), false);
  assert.equal(due({ ...r, every: 'month', last: '2026-12-06', count: 1 }, '2027-01-03'), true);
  // There is no value that means "never".
  assert.equal(cleanReview({ every: 'off' }, '2026-12-01').every, 'auto');
  assert.equal(reviewSetting('回顧 關閉', r), null);
  assert.equal(reviewSetting('回顧 每月', r)!.every, 'month');
  assert.equal(reviewSetting('回顧每兩週', r)!.every, '2week');
  assert.deepEqual([reviewSetting('回顧時間 週三 21:30', r)!.day, reviewSetting('回顧時間 週三 21:30', r)!.time], [3, '21:30']);
  assert.equal(reviewSetting('回顧時間 9點', r)!.time, '09:00');
  assert.equal(reviewSetting('回顧時間 25:00', r), null);
  assert.equal(settingText(reviewSetting('回顧時間 星期天 8:05', { ...r, every: 'week' })!), '每週，週日 08:05');
});

test('the look back counts what each orb did and proposes dropping a reminder that never had anything to send', () => {
  const orbs = defaultOrbs(); // orb 1: 記錄整理, 指令, push 21:00 (id 4), push 07:00 today (id 5)
  const counts = { [K.sent(1, 4)]: 6, [K.quiet(1, 4)]: 1, [K.quiet(1, 5)]: 7, [K.cue(1)]: 0 };
  const look = lookBack(orbs, counts, { me: 12 }, 7);
  assert.deepEqual(look.lines, ['光球 1：記下並整理 12 筆、提醒送出 6 次、暗號用了 0 次']);
  assert.deepEqual(look.findings, ['光球 1的 07:00 提醒這段時間都沒有內容可以送。', '光球 1的暗號這段時間沒有用過。']);
  assert.deepEqual(look.proposals, [{ kind: 'drop', slot: 1, piece: 5, text: '拿掉光球 1的 07:00「定時提醒」' }]);
  // Applying it removes exactly that piece and its links; the orb stays lit.
  const next = applyProposal(orbs, look.proposals[0])!;
  assert.deepEqual(next.pieces.map((p) => p.id), [1, 3, 4]);
  assert.deepEqual(next.links, [[1, 3], [3, 4]]);
  assert.equal(next.on, true);
  // A proposal for a piece that is gone, or of another kind, does nothing.
  assert.equal(applyProposal([next], look.proposals[0]), null);
  assert.equal(applyProposal(orbs, { kind: 'drop', slot: 1, piece: 1, text: 'x' }), null);
  // A fixed-sentence reminder is never "empty"; dark orbs are not counted.
  assert.deepEqual(lookBack([{ ...orbs[0], on: false }], counts, {}, 7), { lines: ['目前沒有開啟的光球。'], findings: [], proposals: [] });
  assert.match(lookBack(orbs, {}, {}, 7).findings.join(''), /沒有記到任何內容/);
});

test('回顧 has its own daily job at the chosen time', async () => {
  const { cronJobs } = await import('../template/supabase/functions/_shared/orb-logic.ts');
  assert.ok(!cronJobs(defaultOrbs()).some((j: any) => j.name === 'review')); // no time given: no job
  // 20:00 in Taipei is 12:00 UTC.
  assert.deepEqual(cronJobs(defaultOrbs(), null, '20:00').find((j: any) => j.name === 'review'), { name: 'review', cron: '0 12 * * *' });
});
