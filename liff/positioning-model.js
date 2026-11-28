// 定位 6 題 (領航者版 對外官方帳號): the owner's short answers become one request to the
// 介面設計中心's AI, which drafts the menu, the welcome message and the fallback reply. Pure;
// tested with Node.
export const QUESTIONS = [
  { key: 'audience', label: '服務對象', ask: '誰會加入這個官方帳號？', hint: '例如：住附近、喜歡甜點的上班族' },
  { key: 'purpose', label: '主要目的', ask: '這個帳號要幫你做什麼？', hint: '例如：介紹商品、接受預訂' },
  { key: 'scenario', label: '使用情境', ask: '顧客通常會怎麼用它？', hint: '例如：看本週菜單，再傳訊息預訂' },
  { key: 'success', label: '完成服務', ask: '怎樣算是服務完成？', hint: '例如：顧客留下取貨日期與品項' },
  { key: 'failure', label: '遇到問題', ask: '回答不了的時候，希望怎麼處理？', hint: '例如：請顧客留言，隔天回覆' },
  { key: 'human', label: '需要真人', ask: '顧客要找真人時，找誰、怎麼找？', hint: '例如：店長小美，營業時間內回覆' },
];
export const ANSWER_MAX = 55;
/** The design centre takes at most this many characters in one request. */
export const REQUEST_MAX = 500;
const LEAD = '請依照我的定位重新起草：四格選單的名稱與回覆內容、歡迎訊息、預設回覆。';

/** Answers trimmed to one short line each; unknown keys are dropped. */
export function cleanAnswers(v) {
  const o = v && typeof v === 'object' ? v : {};
  return Object.fromEntries(
    QUESTIONS.map((q) => [q.key, typeof o[q.key] === 'string' ? o[q.key].replace(/\s+/g, ' ').trim().slice(0, ANSWER_MAX) : '']),
  );
}

/** The request for the AI, or '' when nothing was answered. Always within REQUEST_MAX. */
export function positioningRequest(answers) {
  const a = cleanAnswers(answers);
  const parts = QUESTIONS.filter((q) => a[q.key]).map((q) => `${q.label}：${a[q.key]}`);
  return parts.length ? (LEAD + parts.join('；')).slice(0, REQUEST_MAX) : '';
}
