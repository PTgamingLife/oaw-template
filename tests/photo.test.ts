import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFound, foundText, total, wantText } from '../template/supabase/functions/_shared/photo-model.ts';

test('讀圖: what was found is listed for the owner to check, and bad items are left out', () => {
  const f = cleanFound({
    events: [
      { date: '2026-12-05', time: '14:00', title: '親師座談', place: '通泉草幼稚園' },
      { date: '2026-12-09', time: '25:00', title: '校外教學', place: '' }, // a time that cannot be: kept without it
      { date: '12/6', time: '', title: '日期不對', place: '' },
      { date: '2026-12-07', time: '', title: '  ', place: '' },
    ],
    expenses: [{ date: '2026-12-01', amount: 1280, note: '全聯' }, { date: '2026-12-01', amount: 0, note: 'x' }, { date: '2026-12-02', amount: 12.5, note: 'y' }],
    todos: [{ text: '回條週五前交' }, { text: '' }],
    summary: '12 月的行事曆',
  })!;
  assert.equal(total(f), 4);
  assert.deepEqual(f.events.map((e) => [e.date, e.time, e.title]), [['2026-12-05', '14:00', '親師座談'], ['2026-12-09', '', '校外教學']]);
  assert.equal(
    foundText(f),
    ['12 月的行事曆', '', '📅 行程（2）', '12/5 14:00 親師座談＠通泉草幼稚園', '12/9 校外教學', '', '💰 花費（1）', '12/1 全聯 NT$1,280', '', '✅ 待辦（1）', '回條週五前交', '', '圖片上的字可能讀錯，請看過再按「加入」。'].join('\n'),
  );
  // Anything that is not the expected shape is refused whole.
  assert.equal(cleanFound(null), null);
  assert.equal(cleanFound({ events: [], expenses: 'x', todos: [] }), null);
  assert.equal(total(cleanFound({ events: [], expenses: [], todos: [] })!), 0);
});

test('what the picture is read for follows the 記錄整理 piece', () => {
  assert.equal(wantText('行程與花費'), '和「行程與花費」有關的內容');
  assert.equal(wantText(''), '行程、花費和待辦');
});
