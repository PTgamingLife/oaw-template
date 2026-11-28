// 定位 6 題 on the outward account's manage page. Answering sends the owner to the 介面設計中心,
// where the AI's draft appears; nothing is applied until they publish there.
import { ANSWER_MAX, QUESTIONS, cleanAnswers, positioningRequest } from './positioning-model.js';

const SAVED = 'oaw-positioning-answers'; // this device only: the last answers, to edit later
const HANDOFF = 'oaw-positioning-request'; // read once by the design centre

const read = () => {
  try {
    return cleanAnswers(JSON.parse(localStorage.getItem(SAVED)));
  } catch {
    return cleanAnswers(null);
  }
};

/** Used by the design centre: the waiting request, removed as it is read. */
export function takePositioning() {
  try {
    const text = sessionStorage.getItem(HANDOFF) || '';
    sessionStorage.removeItem(HANDOFF);
    return text;
  } catch {
    return '';
  }
}

export function positioningCard(h, paused) {
  const answers = read();
  const done = QUESTIONS.some((q) => answers[q.key]);
  const fields = QUESTIONS.map((q, i) => {
    const input = h('input', { type: 'text', maxlength: String(ANSWER_MAX), placeholder: q.hint, value: answers[q.key], 'aria-label': q.ask });
    return { q, input, el: h('label', { class: 'pos-q' }, h('span', {}, `${i + 1}. ${q.ask}`), input) };
  });
  const note = h('p', { class: 'muted', role: 'status' });
  for (const f of fields) f.input.addEventListener('input', () => (note.textContent = ''));
  const go = h('button', { class: 'btn primary', type: 'button', ...(paused ? { disabled: '' } : {}) }, paused ? '暫時停用' : '請 AI 幫我起草');
  go.addEventListener('click', () => {
    const next = Object.fromEntries(fields.map((f) => [f.q.key, f.input.value]));
    const request = positioningRequest(next);
    if (!request) return void (note.textContent = '至少回答一題，AI 才知道怎麼起草。');
    try {
      localStorage.setItem(SAVED, JSON.stringify(cleanAnswers(next)));
      sessionStorage.setItem(HANDOFF, request);
    } catch {
      return void (note.textContent = '這個瀏覽器不允許暫存，請改用 LINE 內建瀏覽器開啟。');
    }
    location.href = '?view=design';
  });
  const form = h(
    'div',
    { class: 'pos-form' },
    fields.map((f) => f.el),
    h('p', { class: 'muted' }, '可以只回答一部分。送出後會打開介面設計中心，AI 起草選單、歡迎訊息和預設回覆（會用一次 AI 額度）；你確認並發布後才會生效。'),
    go,
    note,
  );
  return h(
    'section',
    { class: 'card pos' },
    h('h3', {}, '🧭 定位：回答 6 個問題，讓 AI 幫你起草'),
    // Answered before: one line that opens the questions again.
    done ? h('details', {}, h('summary', {}, '重新回答定位問題'), form) : form,
  );
}
