// ?view=outward — 領航者版 事業官方帳號: the owner's manage page. No orbs here: this account
// serves customers. The owner designs it, publishes the menu, and decides how the AI answers.
import { positioningCard } from './positioning.js';
import { securityMessage } from './security.js';

const CAP_MIN = 1;
const CAP_MAX = 20;
const errorText = (code) =>
  ({
    pin_cancelled: '',
    not_outward: '這個帳號不是事業官方帳號。',
    save_failed: '沒有存成功，請再試一次。',
  })[code] ?? securityMessage(code);

export async function outwardView(h, show, call) {
  document.body.classList.add('brand', 'outward');
  if (!document.getElementById('outward-css'))
    document.head.append(h('link', { id: 'outward-css', rel: 'stylesheet', href: './outward.css' }));
  let data = await call('outward_get');
  const note = h('p', { class: 'muted', role: 'status' });

  const render = () => {
    const { settings, linked, aiPaused } = data;
    const off = aiPaused ? { disabled: '' } : {};
    const cap = h('output', { class: 'cap' }, String(settings.cap));
    const save = async (next) => {
      note.textContent = '儲存中…';
      try {
        data = await call('outward_save', next);
        render();
        note.textContent = '✓ 已儲存';
      } catch (e) {
        note.textContent = errorText(e.message);
      }
    };
    const step = (delta, label) =>
      h(
        'button',
        {
          class: 'btn step',
          type: 'button',
          'aria-label': label,
          ...off,
          ...(!settings.ai || settings.cap + delta < CAP_MIN || settings.cap + delta > CAP_MAX ? { disabled: '' } : {}),
          onclick: () => save({ ...settings, cap: settings.cap + delta }),
        },
        delta > 0 ? '＋' : '－',
      );
    const toggle = h('input', {
      type: 'checkbox',
      ...(settings.ai ? { checked: '' } : {}),
      ...off,
      onchange: (e) => save({ ...settings, ai: e.target.checked }),
    });
    const notify = (key, label) =>
      h(
        'label',
        { class: 'row' },
        h('input', {
          type: 'checkbox',
          ...(settings[key] ? { checked: '' } : {}),
          ...(linked ? {} : { disabled: '' }),
          onchange: (e) => save({ ...settings, [key]: e.target.checked }),
        }),
        ` ${label}`,
      );
    show(
      h('h1', {}, '事業官方帳號'),
      h('p', { class: 'muted' }, '這個帳號是給顧客用的。私人的行程與記帳，請到你的 AI 秘書帳號。'),
      aiPaused
        ? h(
            'section',
            { class: 'card paused' },
            h('h3', {}, 'AI 功能暫時停用'),
            h('p', {}, '目前不是領航者版，介面設計中心的 AI 對話和顧客的 AI 回覆都先停用。選單、卡片和歡迎訊息照常運作；回到領航者版後就會恢復。'),
          )
        : null,
      positioningCard(h, aiPaused),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, '🎨 介面設計中心'),
        h('p', { class: 'muted' }, '用說的修改選單、配色、卡片和歡迎訊息，確認後才會套用。'),
        aiPaused
          ? h('button', { class: 'btn', type: 'button', disabled: '' }, '暫時停用')
          : h('a', { class: 'btn primary', href: '?view=design' }, '打開介面設計中心'),
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, '📋 圖文選單'),
        h('p', { class: 'muted' }, '把設計好的選單發布給所有顧客。'),
        h('a', { class: 'btn', href: '?view=admin' }, '發布圖文選單'),
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, '📣 群發給顧客'),
        h('p', { class: 'muted' }, '把公告、活動或優惠做成一張卡片，發給這個帳號的所有好友。也可以在 AI 秘書帳號說「發公告給顧客：內容」。'),
        h('a', { class: 'btn', href: '?view=broadcast' }, '打開群發'),
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, '💬 顧客 AI 回覆'),
        h('p', { class: 'muted' }, '顧客傳文字時由 AI 回答，每位顧客每天有次數上限。'),
        h('label', { class: 'row' }, toggle, aiPaused ? ' 由 AI 回覆顧客（暫時停用）' : ' 由 AI 回覆顧客'),
        h('div', { class: 'row' }, h('span', {}, '每位顧客每天'), step(-1, '減少一則'), cap, step(1, '增加一則'), h('span', {}, '則')),
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, '🔔 通知我的 AI 秘書'),
        h('p', { class: 'muted' }, '發生下面的事情時，立刻傳一則通知到你的 AI 秘書帳號。每則通知會用掉秘書帳號一則 LINE 推播；同一位顧客同一種通知一天最多一則。'),
        notify('notifyHuman', '顧客想找真人'),
        notify('notifyCap', '顧客當天的 AI 回覆達到上限'),
        notify('digest', '每晚 9 點的顧客摘要（當天有顧客互動才會發）'),
        linked ? null : h('p', { class: 'muted' }, '和 AI 秘書連結後才能通知。'),
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, '🔗 和 AI 秘書的連結'),
        h(
          'p',
          { class: linked ? 'ok' : 'muted' },
          linked ? '✓ 已和你的 AI 秘書連結。' : '等待連結中。請確認你的 AI 秘書已更新到最新版，打開它一次就會自動連結。',
        ),
      ),
      note,
    );
  };
  render();
}
