// 小遊戲 (事業官方帳號): a cell of the menu can open this list. The games run on Aprico's
// site, on the customer's own phone: scores stay on that phone, no prize is given.
const BASE = 'https://ptgaminglife.github.io/Aprico-LINE-OA-KIT/games/';
export const GAME_LIST = [
  { id: 'more-minesweeper', icon: '💣', name: '踩地雷', about: '翻開格子，避開地雷' },
  { id: 'stair-kids-pro', icon: '🪜', name: '極光下樓梯', about: '一路往下，別掉出畫面' },
  { id: 'cat-box', icon: '🐱', name: '貓咪躲紙箱', about: '幫貓咪找到牠的紙箱' },
];

/** What a customer sees. */
export function gamesView(h, show, me) {
  document.body.classList.add('brand', 'outward');
  if (!document.getElementById('outward-css'))
    document.head.append(h('link', { id: 'outward-css', rel: 'stylesheet', href: './outward.css' }));
  const on = Array.isArray(me.games) && me.games.length ? me.games : GAME_LIST.map((g) => g.id);
  show(
    h('h1', {}, '小遊戲'),
    h('p', { class: 'muted' }, '點一個開始玩。成績只會留在你的手機上。'),
    GAME_LIST.filter((g) => on.includes(g.id)).map((g) =>
      h('a', { class: 'game', href: `${BASE}${g.id}/index.html` }, h('span', { 'aria-hidden': 'true' }, g.icon), h('div', {}, h('b', {}, g.name), h('small', {}, g.about))),
    ),
  );
}

/** The owner's card on the manage page: which games the cell lists. */
export function gamesCard(h, settings, save) {
  const boxes = GAME_LIST.map((g) => {
    const box = h('input', { type: 'checkbox', ...(settings.games.includes(g.id) ? { checked: '' } : {}) });
    box.addEventListener('change', () => {
      const picked = boxes.filter((b) => b.box.checked).map((b) => b.id);
      // At least one game stays listed: unticking the last one puts it back.
      if (!picked.length) return void (box.checked = true);
      save({ ...settings, games: picked });
    });
    return { id: g.id, box, row: h('label', { class: 'row' }, box, ` ${g.icon} ${g.name}`) };
  });
  return h(
    'section',
    { class: 'card' },
    h('h3', {}, '🎮 小遊戲'),
    h('p', { class: 'muted' }, '選擇要讓顧客玩的遊戲。純娛樂：成績只存在顧客的手機上，沒有排行榜，也不發獎。'),
    boxes.map((b) => b.row),
  );
}
