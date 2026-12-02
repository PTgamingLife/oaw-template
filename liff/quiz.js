// ?view=quiz — 專注模式: the 學習 quiz (evening) and review (morning) taken on a page. Before it
// starts the owner is told the rules; once it has started, leaving this page for more than
// five seconds adds three questions (twice at most per session). The server decides: the page
// only reports when it goes out of sight and asks again when it is back.
import { securityMessage } from './security.js';

const MARK = ['Ａ', 'Ｂ', 'Ｃ', 'Ｄ'];

export async function quizView(h, show, call, kind) {
  if (!document.getElementById('quiz-css')) document.head.append(h('link', { id: 'quiz-css', rel: 'stylesheet', href: 'quiz.css' }));
  document.body.classList.add('brand');
  const box = h('div', { class: 'quiz' });
  show(box);
  const pick = /^[qr]$/.test(kind ?? '') ? { kind } : {};
  let data = null,
    answered = null;
  const ask = async (action, extra = {}) => {
    try {
      data = await call(action, { ...pick, ...extra });
      return true;
    } catch (e) {
      box.replaceChildren(h('p', { class: 'error' }, securityMessage(e.message)), h('a', { class: 'btn', href: '?view=orbs' }, '回我的 AI 秘書'));
      return false;
    }
  };
  const rules = () =>
    h('ul', { class: 'quiz-rules' },
      h('li', {}, '先喝口水再開始，有助於學習效果。'),
      h('li', {}, `考試進行中離開這個頁面，會多加 ${data.add} 題（一場最多加 ${data.max} 次）。`),
      h('li', {}, '請保持螢幕開著。切到別的 App、鎖螢幕、關掉頁面都算離開；5 秒內回來不算。'));

  // Out of sight: tell the server when. A beacon still goes out while the page is closing.
  const away = () => {
    if (!data?.state?.started || !data.state.current) return;
    const body = JSON.stringify({ action: 'quiz_away', idToken: liff.getIDToken(), ...pick });
    if (!(navigator.sendBeacon && navigator.sendBeacon(window.OAW.api, new Blob([body], { type: 'text/plain' })))) fetch(window.OAW.api, { method: 'POST', body, keepalive: true }).catch(() => {});
  };
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return away();
    if (data?.state?.started && (await ask('quiz_state'))) draw();
  });
  addEventListener('pagehide', away);

  const put = (...nodes) => box.replaceChildren(...nodes.flat().filter(Boolean));
  function draw() {
    if (data.none)
      return put(h('h1', {}, '現在沒有要考的題目'), h('p', { class: 'muted' }, data.title ? `「${data.title}」這個時段的題目都答完了。` : '還沒有學習資料。在聊天室說「學習資料」再傳教材檔，秘書就會開始出題。'), h('a', { class: 'btn', href: '?view=study' }, '看學習紀錄'));
    const s = data.state;
    const head = [h('h1', {}, s.kind === 'q' ? `第 ${s.n}／${data.days} 天的小考` : '早上的複習'), h('p', { class: 'muted' }, `${data.title}・${data.focus}`)];
    const note = data.note?.added
      ? h('p', { class: 'quiz-hit', role: 'alert' }, `你剛才離開了 ${data.note.seconds} 秒，多加 ${data.note.added} 題。`)
      : data.note?.capped
        ? h('p', { class: 'quiz-hit', role: 'alert' }, '你又離開了一次。這一場已經加滿，不再加題，請專心答完。')
        : null;
    if (data.over) {
      return put(...head, answered ? result() : null, h('section', { class: 'card' }, h('h3', {}, data.over.title), h('p', {}, data.over.text)), h('a', { class: 'btn primary', href: '?view=study' }, '看學習紀錄'));
    }
    if (!s.started) {
      const go = h('button', { class: 'btn primary', type: 'button' }, s.kind === 'q' ? '開始考試' : '開始複習');
      go.addEventListener('click', async () => (go.disabled = true, (await ask('quiz_start')) && draw()));
      return put(...head, h('section', { class: 'card', role: 'dialog', 'aria-label': '開始前' }, h('h3', {}, '準備好了嗎？'), rules(), h('p', { class: 'muted' }, `這一場共 ${s.total} 題。`), go));
    }
    if (answered) {
      const next = h('button', { class: 'btn primary', type: 'button' }, '下一題');
      next.addEventListener('click', () => ((answered = null), draw()));
      return put(...head, banner(), note, result(), next);
    }
    const q = s.current;
    const options = q.options.map((text, i) => {
      const b = h('button', { class: 'quiz-opt', type: 'button' }, h('b', {}, MARK[i]), h('span', {}, text));
      b.addEventListener('click', async () => {
        box.querySelectorAll('.quiz-opt').forEach((x) => (x.disabled = true));
        const asked = { q: q.q, options: q.options, pick: i };
        if (!(await ask('quiz_answer', { ref: q.ref, pick: i }))) return;
        answered = data.result?.stale ? null : { ...asked, ...data.result };
        draw();
      });
      return b;
    });
    put(...[...head, banner(), note,
      h('p', { class: 'quiz-count' }, `${s.done + 1}／${s.total}${q.extra ? '・加題' : ''}`),
      h('section', { class: 'card' }, h('h3', {}, q.q), h('div', { class: 'quiz-opts' }, options))].filter(Boolean));
  }
  const banner = () => h('p', { class: 'quiz-banner', role: 'note' }, `專注模式：離開這個頁面會多加 ${data.add} 題。`);
  const result = () =>
    h('section', { class: 'card ' + (answered.right ? 'quiz-right' : 'quiz-wrong') },
      h('h3', {}, answered.right ? '⭕ 答對了' : '❌ 答錯了'),
      h('p', {}, answered.q),
      h('p', {}, `正確答案：${MARK[answered.answer]} ${answered.options[answered.answer]}`),
      h('p', { class: 'muted' }, answered.explain));

  if (await ask('quiz_state')) draw();
}
