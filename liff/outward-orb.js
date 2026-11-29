// 第 4 顆光球 on the secretary account: the owner's 事業官方帳號 (領航者版). Only a 領航者版
// member can open it; for anyone else it is shown locked. Opening it shows what the outward
// account sent over the link: instant notices and the nightly customer summaries.

/** The fourth orb on the orb page. `notice(title, text)` is the page's own message sheet. */
export function fourthOrb(h, state, notice) {
  const member = state.navigatorMember === true;
  const b = h(
    'button',
    {
      class: 'orb fourth' + (member ? '' : ' off locked'),
      type: 'button',
      'aria-label': member ? '事業官方帳號' : '事業官方帳號，領航者版才能打開',
    },
    h('span', { class: 'ball' }, member ? null : h('span', { class: 'lock', 'aria-hidden': 'true' }, '🔒')),
    h('span', { class: 'tag' }, '事業帳號 ', h('small', {}, member ? '' : '領航者版')),
  );
  b.addEventListener('click', () =>
    member
      ? (location.href = '?view=feed')
      : notice('領航者版才能打開', '這顆光球會整理你事業官方帳號的顧客互動：誰想找真人、每天的顧客摘要。開通領航者版後就可以使用。'),
  );
  return b;
}

const when = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** ?view=feed — read only. */
export async function feedView(h, show, call) {
  document.body.classList.add('brand', 'outward');
  if (!document.getElementById('outward-css'))
    document.head.append(h('link', { id: 'outward-css', rel: 'stylesheet', href: './outward.css' }));
  const back = h('a', { class: 'back', href: '?view=orbs' }, '← 回我的 AI 秘書');
  const data = await call('outward_feed');
  if (!data.member)
    return show(
      back,
      h('h1', {}, '事業官方帳號'),
      h('section', { class: 'card' }, h('h3', {}, '🔒 領航者版才能打開'), h('p', { class: 'muted' }, '開通領航者版後，這裡會整理你事業官方帳號的顧客互動。已經收到的內容會保留 30 天。')),
    );
  const list = (items, empty) =>
    items.length
      ? items.map((i) => {
          // A notice may end with a link to the business account's manage page.
          const [text, url] = i.text.split('\n🔗');
          const link = /^https:\/\/liff\.line\.me\/[\w\-./?=&]+$/.test(url || '') ? h('a', { class: 'btn', href: url }, '打開管理頁') : null;
          return h('article', { class: 'feed-item' }, h('time', {}, when(i.at)), h('p', {}, text), link);
        })
      : [h('p', { class: 'muted' }, empty)];
  show(
    back,
    h('h1', {}, '事業官方帳號'),
    data.linked
      ? null
      : h(
          'section',
          { class: 'card paused' },
          h('h3', {}, '還沒有連結'),
          h('p', {}, '到 Aprico 的建置中心打造你的事業官方帳號；兩個帳號都更新到最新版後會自動連結，不用輸入配對碼。'),
        ),
    h('section', { class: 'card' }, h('h3', {}, '🔔 即時通知（最近 7 天）'), list(data.notices, '最近沒有通知。')),
    h('section', { class: 'card' }, h('h3', {}, '📊 每晚顧客摘要（最近 7 天）'), list(data.digests, '還沒有摘要。事業帳號有顧客互動的那一天，晚上 9 點會送來一則。')),
  );
}
