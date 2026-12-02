// 專注模式 at work: the quiz page (?view=quiz). The evening quiz and the morning review are
// answered on the page; while a session is under way the page reports when it goes out of
// sight, and coming back after more than five seconds adds three questions (study-focus-model).
import { activeCourse, finishCourse, saveLog } from './study.ts';
import { answerOn, comeBack, leave, standing, start, LEAVE_ADD, LEAVE_MAX, type FocusLog, type Kind } from './study-focus-model.ts';
import { dayNumber, score } from './study-model.ts';

const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const hour = () => new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();

/** quiz_state / quiz_start / quiz_away / quiz_answer. Owner only (checked by the caller). */
export async function quizAction(action: string, body: any) {
  const row = await activeCourse();
  if (!row) return { none: true };
  const n = dayNumber(row.start_day, today());
  // Which session: the one the card named, else the morning review before noon, the quiz after.
  const want: Kind = body.kind === 'q' || body.kind === 'r' ? body.kind : hour() < 12 ? 'r' : 'q';
  const open = (kind: Kind) => {
    const day = kind === 'q' ? n : n - 1;
    return day >= 1 && day <= row.course.days.length && standing(row.course, row.log, kind, day).current ? { kind, day } : null;
  };
  const at = open(want) ?? open(want === 'q' ? 'r' : 'q');
  if (!at) return { none: true, title: row.title };
  let log: FocusLog = row.log;
  let note: Record<string, unknown> = {};
  let result: Record<string, unknown> = {};
  if (action === 'quiz_away') log = leave(row.course, log, at.kind, at.day, Date.now());
  else {
    // Any other call means the page is in sight again: settle an absence first.
    const back = comeBack(row.course, log, at.kind, at.day, Date.now());
    log = back.log;
    if (back.added || back.capped) note = { added: back.added, capped: back.capped, seconds: Math.round(back.awayMs / 1000) };
    if (action === 'quiz_start') log = start(log, at.kind, at.day);
    if (action === 'quiz_answer') {
      const done = answerOn(row.course, log, at.kind, at.day, String(body.ref ?? ''), Number(body.pick));
      if (!done) result = { stale: true };
      else {
        log = done.log;
        result = { right: done.right, answer: done.answer, explain: done.explain };
      }
    }
  }
  if (log !== row.log) await saveLog(row.id, log);
  const s = standing(row.course, log, at.kind, at.day);
  let over: Record<string, unknown> | null = null;
  if (!s.current) {
    const sc = score(row.course, log, at.day);
    // The last morning's review closes the course, as it does in the chat.
    if (at.kind === 'r' && at.day === row.course.days.length) await finishCourse(row);
    over = at.kind === 'q' ? { title: `今晚考完了：${sc.right}／${sc.total}`, text: sc.right === sc.total ? '全對！好好睡一覺，明天早上再回顧重點。' : '好好睡一覺，明天早上會針對答錯的題目複習。' } : { title: '複習完成', text: '還是答錯的題目，今晚的小考會再出現一次。' };
  }
  return { title: row.title, days: row.course.days.length, focus: row.course.days[at.day - 1].focus, add: LEAVE_ADD, max: LEAVE_MAX, state: s, note, result, over };
}
