// ?view=broadcast — 群發 on a 事業官方帳號: one card to every friend. The owner writes it,
// sees it, sends it to themselves first, reads what it will cost, and only then sends it to
// everyone (PIN). Nothing here uses AI.
import { securityMessage } from './security.js';

const ISSUES = {
  empty: '請先寫公告內容。',
  not_tested: '請先按「先發給自己看」，確認內容後再群發。',
  unknown_result: '上一次群發的結果不明。請先到 LINE 官方帳號後台確認有沒有送出，今天不再群發。',
  daily_limit: '今天的群發次數已經用完，明天再發。',
  no_friends: '這個帳號還沒有好友可以收到群發。',
  quota_short: '這個月 LINE 的免費訊息則數不夠發給所有好友。可以到 LINE 官方帳號後台升級方案，或下個月再發。',
  quota_unknown: '暫時查不到這個月 LINE 的訊息額度，為了避免超發，這次先不送。請稍後再試。',
  refused: 'LINE 沒有接受這次群發，訊息沒有送出。請稍後再試。',
};
const errorText = (code) =>
  ({ pin_cancelled: '', not_outward: '這個帳號不是事業官方帳號。', invalid_request: '內容格式不正確。', save_failed: '沒有存成功，請再試一次。' })[code] ??
  securityMessage(code);
const when = (iso) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export async function broadcastView(h, show, call) {
  document.body.classList.add('brand', 'outward');
  if (!document.getElementById('outward-css'))
    document.head.append(h('link', { id: 'outward-css', rel: 'stylesheet', href: './outward.css' }));
  let info = await call('broadcast_info');
  let tested = false; // the words on screen are the ones just sent to the owner
  const field = (tag, attrs) => h(tag, { ...attrs });
  const title = field('input', { type: 'text', maxlength: '40', placeholder: '標題（選填，沒填就用帳號名稱）', 'aria-label': '標題' });
  const body = field('textarea', { rows: '5', maxlength: '800', placeholder: '想告訴顧客的內容', 'aria-label': '內容' });
  const button = field('input', { type: 'text', maxlength: '20', placeholder: '按鈕文字（選填）', 'aria-label': '按鈕文字' });
  const url = field('input', { type: 'url', maxlength: '500', placeholder: '按鈕連結 https://…（選填）', 'aria-label': '按鈕連結' });
  const draft = () => ({ title: title.value, body: body.value, button: button.value, url: url.value });
  const note = h('p', { class: 'muted', role: 'status' });
  const preview = h('div', { class: 'bc-preview', 'aria-label': '預覽' });
  const cost = h('div', {});
  const testBtn = h('button', { class: 'btn', type: 'button' }, '① 先發給自己看');
  const sendBtn = h('button', { class: 'btn primary', type: 'button' }, '② 群發給全部顧客');
  const history = h('div', {});

  const say = (text) => (note.textContent = text);
  const paint = () => {
    const d = draft();
    const hasButton = d.button.trim() && /^https:\/\/\S+$/.test(d.url.trim());
    preview.replaceChildren(
      h('div', { class: 'bc-head' }, d.title.trim() || '（帳號名稱）'),
      h('div', { class: 'bc-body' }, d.body.trim() || '內容會顯示在這裡'),
      hasButton ? h('div', { class: 'bc-btn' }, d.button.trim()) : null,
    );
    const q = info.quota;
    const left = info.daily - info.usedToday;
    cost.replaceChildren(
      h('p', {}, `會發給約 ${info.friends} 位好友，用掉約 ${info.friends} 則 LINE 訊息。`),
      h(
        'p',
        { class: 'muted' },
        !q ? '暫時查不到這個月的 LINE 訊息額度。' : q.left === null ? '這個帳號的 LINE 方案沒有則數上限。' : `這個月 LINE 訊息還剩 ${q.left} 則（已用 ${q.used}／${q.limit}）。`,
      ),
      h('p', { class: 'muted' }, info.blocked ? ISSUES.unknown_result : `今天還可以群發 ${Math.max(0, left)} 次（每天最多 ${info.daily} 次）。`),
    );
    const blocked = info.blocked || left <= 0;
    testBtn.disabled = !d.body.trim() || blocked;
    sendBtn.disabled = !tested || blocked;
    history.replaceChildren(
      ...(info.history.length
        ? info.history.map((x) =>
            h('article', { class: 'feed-item' }, h('time', {}, `${when(x.at)}・${x.by === 'secretary' ? '從 AI 秘書' : '從這一頁'}`), h('p', {}, `${x.status === 'sent' ? '✓ 已送出' : '⚠ 結果不明'}・約 ${x.friends} 位・${x.title}`)),
          )
        : [h('p', { class: 'muted' }, '還沒有群發過。')]),
    );
  };
  // Any change to the words means they have not been seen in the chat yet.
  for (const el of [title, body, button, url])
    el.addEventListener('input', () => {
      tested = false;
      say('');
      paint();
    });
  const run = async (action, extra, busy) => {
    say(busy);
    testBtn.disabled = sendBtn.disabled = true;
    try {
      const r = await call(action, extra);
      info = r;
      return r;
    } catch (e) {
      say(errorText(e.message));
      return null;
    } finally {
      paint();
    }
  };
  testBtn.addEventListener('click', async () => {
    const r = await run('broadcast_test', { draft: draft() }, '傳送中…');
    if (!r) return;
    if (r.issue) return say(ISSUES[r.issue] ?? '暫時無法傳送。');
    tested = true;
    paint();
    say('✓ 已發到你和這個帳號的聊天室，請看一下樣子。沒問題再按「群發給全部顧客」。');
  });
  sendBtn.addEventListener('click', async () => {
    const r = await run('broadcast_send', { draft: draft() }, '群發中，請不要關閉這一頁…');
    if (!r) return;
    tested = false;
    paint();
    say(r.issue ? `沒有送出：${ISSUES[r.issue] ?? '暫時無法群發。'}` : `✓ 已群發給約 ${r.reached} 位好友。`);
  });
  const step = (delta, label) => {
    const b = h('button', { class: 'btn step', type: 'button', 'aria-label': label }, delta > 0 ? '＋' : '－');
    b.addEventListener('click', async () => {
      const next = info.daily + delta;
      if (next < 1 || next > 10) return;
      const r = await run('broadcast_daily', { daily: next }, '儲存中…');
      if (r) {
        daily.textContent = String(info.daily);
        say('✓ 已儲存');
      }
    });
    return b;
  };
  const daily = h('output', { class: 'cap' }, String(info.daily));
  show(
    h('a', { class: 'back', href: '?view=outward' }, '← 回事業官方帳號'),
    h('h1', {}, '群發給顧客'),
    h('p', { class: 'muted' }, '一次發一張卡片給這個帳號的所有好友。用的是這個帳號自己的 LINE 訊息則數，不扣 AI 額度。'),
    h('section', { class: 'card' }, h('h3', {}, '✏️ 內容'), h('div', { class: 'bc-form' }, title, body, button, url)),
    h('section', { class: 'card' }, h('h3', {}, '👀 預覽'), preview),
    h('section', { class: 'card' }, h('h3', {}, '📊 這次會用掉'), cost, testBtn, sendBtn, note),
    h(
      'section',
      { class: 'card' },
      h('h3', {}, '⚙️ 每天最多群發幾次'),
      h('div', { class: 'row' }, step(-1, '減少一次'), daily, step(1, '增加一次'), h('span', {}, '次（1–10）')),
    ),
    h('section', { class: 'card' }, h('h3', {}, '🗂 最近的群發'), history),
  );
  paint();
}
