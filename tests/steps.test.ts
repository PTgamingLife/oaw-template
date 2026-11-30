import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orbHints, orbSteps } from '../template/supabase/functions/_shared/orb-steps.ts';
import { cleanOrb, defaultOrbs } from '../template/supabase/functions/_shared/orb-model.ts';
import { templateOrb } from '../template/supabase/functions/_shared/orb-templates.ts';

const where = (t: string) => (t === 'me' ? '個人對話' : t === 'C1' ? '午餐群' : '');

test('the five steps are written from the settings; only limits the owner set are listed', () => {
  const steps = orbSteps(defaultOrbs()[0], where, true);
  assert.deepEqual(steps.map((s) => s.title), ['什麼時候動', '看哪些內容', '怎麼處理', '結果送到哪', '你設的界線']);
  assert.deepEqual(steps[0].lines, ['你說「行事曆」的時候', '每天 21:00', '每天 07:00', '每晚 9 點（整理）']);
  assert.deepEqual(steps[1].lines, ['對話裡和「行程」有關的內容']);
  assert.deepEqual(steps[2].lines, ['整理成行程、記帳、待辦、生活四類']);
  assert.deepEqual(steps[3].lines, ['21:00 傳接下來 7 天的行程到個人對話', '07:00 傳今天的行程到個人對話', '指令的回覆出現在說指令的那個對話', 'LINE 選單按鈕打開「行事曆」頁']);
  assert.deepEqual(steps[4].lines, ['用在：個人對話', '只記「行程」，其他不記', '依你寫的秘書性格說話']);
  // No daily caps, no "data is kept apart": the system's own limits are not shown.
  assert.doesNotMatch(JSON.stringify(steps), /上限|最多|30 次|60 次/);
  // A reminder that sends a fixed sentence: nothing is read or processed.
  const say = orbSteps(templateOrb('remind', defaultOrbs()[1])!, where);
  assert.deepEqual(say.map((s) => s.lines), [['每天 09:00'], ['不記下任何內容'], ['不需要處理'], ['09:00 傳這句話：「記得喝水」到個人對話'], ['用在：個人對話']]);
  // A group tally, on an orb that also serves the owner's chat.
  const tally = { ...templateOrb('tally', defaultOrbs()[1])!, targets: ['me', 'C1'], target: 'me' };
  const t = orbSteps(tally, where);
  assert.deepEqual(t[0].lines, ['有人說「統計」的時候', '每天 11:00（統計截止）']);
  assert.deepEqual(t[3].lines, ['LINE 選單按鈕打開「統計圖表」頁', '統計截止時，結果私訊給你']);
  assert.deepEqual(t[4].lines, ['用在：個人對話、午餐群', '「統計」「公告」只在群組運作']);
  // A piece still waiting for 確認 says nothing; no conversation chosen is said plainly.
  const empty = cleanOrb({ pieces: [{ id: 1, type: 'push', text: '提醒我' }] }, 2, []);
  assert.deepEqual(orbSteps(empty, where).map((s) => s.lines[0]), ['沒有任何時候會動', '不記下任何內容', '不需要處理', '不會主動送出任何東西', '還沒有選對話對象']);
});

test('hints ask about what looks missing but breaks nothing; a complete orb gets none', () => {
  assert.deepEqual(orbHints(defaultOrbs()[0]), []);
  const P = (id: number, type: any, params: any) => ({ id, type, text: 'x', params });
  const only = cleanOrb({ target: 'me', face: '', pieces: [P(1, 'record', { topic: '行程', as: 'calendar' })] }, 2, []);
  assert.deepEqual(orbHints(only).map((h) => [h.code, h.add]), [['no_view', 'command'], ['no_remind', 'push']]);
  // With a face there is a way to look, so only the reminder is asked about.
  assert.deepEqual(orbHints({ ...only, face: 'calendar' }).map((h) => h.code), ['no_remind']);
  // A fixed-sentence reminder does not count as reminding about what was recorded.
  const say = cleanOrb({ target: 'me', pieces: [P(1, 'record', { topic: '行程' }), P(2, 'push', { time: '09:00', say: '喝水' }), P(3, 'command', { word: '行程' })] }, 2, []);
  assert.deepEqual(orbHints(say).map((h) => h.code), ['no_remind']);
  // A tally without a closing time: the answer is added to that piece.
  const stats = cleanOrb({ target: 'C1', pieces: [P(7, 'stats', { subject: '便當' })] }, 2, ['C1']);
  assert.deepEqual(orbHints(stats).map((h) => [h.code, h.edit]), [['no_close', 7]]);
  // An evening reminder before the nightly run: the answer goes to the 記錄整理 piece.
  const late = cleanOrb({ target: 'me', pieces: [P(1, 'record', { topic: '行程', time: '23:00' }), P(2, 'push', { time: '21:00', day: 'tomorrow' }), P(3, 'command', { word: '行程' })] }, 2, []);
  assert.deepEqual(orbHints(late, '23:00').map((h) => [h.code, h.edit]), [['early_push', 1]]);
  assert.match(orbHints(late, '23:00')[0].ask, /21:00 的提醒比每晚整理（23:00）早/);
  assert.deepEqual(orbHints({ ...late, pieces: late.pieces.map((p) => (p.id === 2 ? { ...p, params: { ...p.params!, time: '07:00' } } : p)) }, '23:00'), []);
});
