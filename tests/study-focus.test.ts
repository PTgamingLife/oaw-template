import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerOn, comeBack, leave, standing, start, LEAVE_ADD, type FocusLog } from '../template/supabase/functions/_shared/study-focus-model.ts';
import { emptyLog, type Course } from '../template/supabase/functions/_shared/study-model.ts';

const Q = (d: number, i: number) => ({ q: `第${d}天題${i}`, options: ['a', 'b', 'c', 'd'], answer: 0, explain: '因為 a', point: `重點${d}.${i}`, again: { q: `換個問法${d}.${i}`, options: ['w', 'x', 'y', 'z'], answer: 1, explain: '因為 x' } });
const course: Course = { days: [1, 2].map((d) => ({ focus: `第 ${d} 天`, questions: [0, 1, 2, 3, 4].map((i) => Q(d, i)) })) };

test('專注模式: leaving the page for more than five seconds adds three questions, twice at most', () => {
  let log: FocusLog = emptyLog();
  // Before 開始 is pressed, leaving does not count.
  assert.equal(leave(course, log, 'q', 1, 1000), log);
  log = start(log, 'q', 1);
  let s = standing(course, log, 'q', 1);
  assert.deepEqual([s.total, s.done, s.current!.ref, s.current!.q, s.started], [5, 0, '1.0', '第1天題0', true]);
  // A wrong answer and a right one.
  let a = answerOn(course, log, 'q', 1, '1.0', 2)!;
  assert.deepEqual([a.right, a.answer, a.explain], [false, 0, '因為 a']);
  log = answerOn(course, a.log, 'q', 1, '1.1', 0)!.log;
  assert.equal(answerOn(course, log, 'q', 1, '1.0', 0), null); // not the question that is waiting
  // Away for 3 seconds: nothing. Away for 20: three more, the missed one first, in the other wording.
  let back = comeBack(course, leave(course, log, 'q', 1, 10_000), 'q', 1, 13_000);
  assert.deepEqual([back.added, back.capped], [0, false]);
  back = comeBack(course, leave(course, back.log, 'q', 1, 20_000), 'q', 1, 40_000);
  assert.deepEqual([back.added, back.awayMs, back.capped], [LEAVE_ADD, 20_000, false]);
  log = back.log;
  s = standing(course, log, 'q', 1);
  assert.deepEqual([s.total, s.done, s.added, s.left, s.current!.ref], [8, 2, 3, 1, '1.2']);
  assert.deepEqual(log.focus!.more.q1, ['1.0', '1.1', '1.2']);
  // The session's own questions come first, then the extras.
  for (const ref of ['1.2', '1.3', '1.4']) log = answerOn(course, log, 'q', 1, ref, 0)!.log;
  s = standing(course, log, 'q', 1);
  assert.deepEqual([s.current!.ref, s.current!.extra, s.current!.q], ['1.0', true, '換個問法1.0']);
  a = answerOn(course, log, 'q', 1, '1.0', 1)!;
  assert.deepEqual([a.right, a.explain], [true, '因為 x']);
  log = a.log;
  // A second absence adds three more (two are left to pick from); a third adds nothing.
  back = comeBack(course, leave(course, log, 'q', 1, 50_000), 'q', 1, 60_000);
  assert.deepEqual([back.added, back.log.focus!.left.q1], [2, 2]);
  back = comeBack(course, leave(course, back.log, 'q', 1, 70_000), 'q', 1, 90_000);
  assert.deepEqual([back.added, back.capped], [0, true]);
  log = back.log;
  // Extras do not change the evening's score, and when all are answered nothing waits.
  for (const ref of ['1.1', '1.2', '1.3', '1.4']) log = answerOn(course, log, 'q', 1, ref, 1)!.log;
  s = standing(course, log, 'q', 1);
  assert.deepEqual([s.current, s.done, s.total], [null, 10, 10]);
  assert.equal(Object.keys(log.quiz).length, 5);
  // Once the session is over, leaving is nothing.
  assert.equal(leave(course, log, 'q', 1, 99_000), log);
});

test('the morning review on the page: its own questions use the second wording, extras the first', () => {
  let log: FocusLog = { ...emptyLog(), quiz: { '1:1.0': 3, '1:1.1': 0, '1:1.2': 0, '1:1.3': 0, '1:1.4': 0 } };
  log = start(log, 'r', 1);
  let s = standing(course, log, 'r', 1);
  assert.deepEqual([s.total, s.current!.ref, s.current!.q], [1, '1.0', '換個問法1.0']);
  const back = comeBack(course, leave(course, log, 'r', 1, 0), 'r', 1, 9000);
  assert.equal(back.added, 3);
  log = answerOn(course, back.log, 'r', 1, '1.0', 1)!.log;
  s = standing(course, log, 'r', 1);
  assert.deepEqual([s.current!.extra, s.current!.q, s.total], [true, '第1天題0', 4]);
});
