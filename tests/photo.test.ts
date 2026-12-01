import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFound, doubts, fitEvents, foundText, sameEvent, sureOnly, total, wantText } from '../template/supabase/functions/_shared/photo-model.ts';
import { buildIcs } from '../template/supabase/functions/_shared/ics.ts';

const found = () =>
  cleanFound({
    events: [
      { date: '2026-12-09', time: '', title: '紐崔萊', place: '', note: '分享：晨維；PM：Mandy；H/C：Mandy／立煒哥', sure: true },
      { date: '2026-12-13', time: '14:00', title: '右腦經濟', place: '台北車站', note: '', sure: true },
      { date: '2026-12-04', time: '', title: 'RC', place: '', note: '', sure: false },
      { date: '2026-12-09', time: '25:00', title: '時間不對', place: '' }, // a time that cannot be: kept without it
      { date: '12/6', time: '', title: '日期不對', place: '' },
      { date: '2026-12-07', time: '', title: '  ', place: '' },
    ],
    expenses: [{ date: '2026-12-01', amount: 1280, note: '全聯' }, { date: '2026-12-01', amount: 0, note: 'x' }, { date: '2026-12-02', amount: 12.5, note: 'y' }],
    todos: [{ text: '回條週五前交' }, { text: '' }],
    summary: '艋舺 513 課表 2026.12 月',
  })!;

test('讀圖: every entry keeps the rest of its cell as a note; doubtful ones are listed apart', () => {
  const f = found();
  assert.equal(total(f), 6);
  assert.deepEqual(doubts(f).map((e) => e.title), ['RC']);
  assert.equal(total(sureOnly(f)), 5);
  assert.equal(f.events[0].note, '分享：晨維；PM：Mandy；H/C：Mandy／立煒哥');
  assert.equal(f.events[3].time, '');
  const text = foundText(f);
  assert.match(text, /📅 行程（3）\n12\/9 紐崔萊｜分享：晨維；PM：Mandy；H\/C：Mandy…\n12\/13 14:00 右腦經濟＠台北車站\n12\/9 時間不對\n\n❓ 不確定要不要記（1）\n12\/4 RC\n\n💰 花費（1）\n12\/1 全聯 NT\$1,280\n\n✅ 待辦（1）\n回條週五前交/);
  assert.match(text, /「加入」只記確定的；「全部加入」連不確定的一起記。/);
  assert.equal(cleanFound(null), null);
  assert.equal(cleanFound({ events: [], expenses: 'x', todos: [] }), null);
  assert.equal(wantText('行程與花費'), '和「行程與花費」有關的內容');
  assert.equal(wantText(''), '行程、花費和待辦');
});

test('reading the same timetable again updates what is there instead of doubling it', () => {
  const kept = [
    { id: 1, day: '2026-12-09', time: '', title: '紐崔萊 分享：晨維', place: '', note: '' }, // from the first read, details in the title
    { id: 2, day: '2026-12-13', time: '14:00', title: '右腦經濟', place: '台北車站', note: '' }, // already the same
    { id: 3, day: '2026-12-09', time: '19:30', title: '看牙醫', place: '', note: '' }, // something else that day
  ];
  const fit = fitEvents(found().events.slice(0, 3), kept);
  assert.deepEqual(fit.add.map((e) => e.title), ['RC']);
  assert.deepEqual(fit.change, [{ id: 1, before: kept[0], after: { day: '2026-12-09', time: '', title: '紐崔萊', place: '', note: '分享：晨維；PM：Mandy；H/C：Mandy／立煒哥' } }]);
  // A time or place the owner already set is kept when the picture has none.
  const timed = fitEvents([{ date: '2026-12-09', time: '', title: '紐崔萊', place: '', note: '', sure: true }], [{ id: 9, day: '2026-12-09', time: '19:30', title: '紐崔萊', place: '624 教室', note: '帶筆電' }]);
  assert.deepEqual(timed, { add: [], change: [] });
  assert.equal(sameEvent('2026-12-09', '醒獅團(APEX)', { id: 1, day: '2026-12-09', time: '', title: '醒獅團（APEX） 健康專業班', place: '', note: '' }), true);
  assert.equal(sameEvent('2026-12-10', '紐崔萊', kept[0]), false);
});

test('備註 goes out in the calendar feed', () => {
  assert.match(buildIcs([{ id: 1, day: '2026-12-09', time: '', title: '紐崔萊', note: '分享：晨維；PM：Mandy' }], 'x', 't1'), /SUMMARY:紐崔萊\r\nDESCRIPTION:分享：晨維；PM：Mandy\r\n/);
});
