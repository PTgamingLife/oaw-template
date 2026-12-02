// ?view=orbs — 我的 AI 秘書: three orbs float above the secretary. Each orb serves one or more
// conversations (the owner's 1:1 chat, bound groups) and holds puzzle pieces. 確認 sends the
// pieces to the AI, which asks back about anything missing; only a complete orb can be lit.
import { securityMessage } from './security.js';
import { fourthOrb } from './outward-orb.js';
import { pico } from './pico.js';
import { featureBoard, suggestSheet } from './board.js';
import { adjustSheet, doingCard, hold } from './orb-extra.js';

const errorText = (code) =>
  ({
    pin_cancelled: '',
    points_insufficient: '本月 AI 額度已用完，暫時無法整理。',
    rate_limited: '操作太頻繁了，請一分鐘後再試。',
    aprico_not_connected: '這個帳號還沒連接 Aprico。',
    orb_check_failed: 'AI 暫時無法整理，請稍後再試。',
    orb_not_ready: '這顆光球還沒設定完成，請先點進去按「確認」。',
    orb_one_command: '每顆光球只能有一片「指令」拼圖。',
    orb_save_failed: '沒有存成功，請再試一次。',
  })[code] ?? securityMessage(code);

export async function orbsView(h, show, call) {
  if (!document.getElementById('orbs-css')) {
    const link = h('link', { id: 'orbs-css', rel: 'stylesheet', href: 'orbs.css' });
    document.head.append(link);
    await new Promise((done) => ((link.onload = done), (link.onerror = done)));
  }
  document.body.classList.add('orbs-mode');
  const stage = h('div', { id: 'orbs-stage' });
  show(stage);
  let state;
  try {
    state = await call('orb_list');
  } catch (e) {
    return stage.append(h('p', { class: 'sub' }, errorText(e.message)));
  }
  let cur = null,
    mascot = null;
  const targets = () => [{ id: 'me', name: '個人對話（我和秘書）' }, ...state.groups.map((g) => ({ id: g.id, name: `群組：${g.name}` }))];
  // Every conversation an orb serves, as short names.
  const where = (o) => (o.targets ?? [o.target]).map((id) => targets().find((t) => t.id === id)?.name.replace(/^群組：|（.*$/g, '')).filter(Boolean).join('、');
  /* ---------- shared: sheet, busy, server calls ---------- */
  function sheet(title, text, actions, extra = [], center = false) {
    const scrim = h('div', { class: 'scrim' + (center ? ' center' : '') });
    const acts = h('div', { class: 'acts' });
    for (const [label, fn, style] of actions) {
      const b = h('button', { class: 'btn3d ' + (style || ''), type: 'button' }, label);
      b.addEventListener('click', () => (scrim.remove(), fn && fn()));
      acts.prepend(b);
    }
    scrim.append(
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': title }, h('h2', {}, title), text ? h('p', {}, text) : null, ...extra, acts),
    );
    scrim.addEventListener('click', (e) => e.target === scrim && scrim.remove());
    stage.append(scrim);
    const field = scrim.querySelector('textarea,input:not(.late)');
    if (field) setTimeout(() => field.focus(), 50);
  }
  const notice = (title, text) => sheet(title, text, [['知道了', null]], [], true);
  async function server(action, extra, label = '處理中…') {
    const busy = h('div', { class: 'busy' }, label);
    stage.append(busy);
    try {
      const r = await call(action, extra);
      state = { ...state, ...r };
      return r;
    } catch (e) {
      const msg = errorText(e.message);
      if (msg) notice('沒有完成', msg);
      return null;
    } finally {
      busy.remove();
    }
  }

  /* ---------- the fixed four-cell LINE menu, drawn here and published by the server ---------- */
  const ui = { h, sheet, notice, server };
  let published = state.buttons.join('|');
  async function drawMenu() {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 405;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 1200, 405);
    sky.addColorStop(0, '#EDE7FB');
    sky.addColorStop(0.55, '#D9E4FB');
    sky.addColorStop(1, '#F7F2FF');
    g.fillStyle = sky;
    g.fillRect(0, 0, 1200, 405);
    const face = await new Promise((done) => {
      const im = new Image();
      im.onload = () => done(im);
      im.onerror = () => done(null);
      im.src = 'assets/secretary.png';
    });
    const labels = ['打開秘書', ...state.buttons.map((w) => w || '未設定介面')];
    labels.forEach((label, i) => {
      const x = 22 + i * 294,
        lit = i === 0 || Boolean(state.buttons[i - 1]);
      g.fillStyle = '#C9CEF2';
      g.beginPath();
      g.roundRect(x, 34, 274, 360, 44);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.95)';
      g.beginPath();
      g.roundRect(x, 22, 274, 360, 44);
      g.fill();
      const cx = x + 137,
        cy = 160;
      const orb = g.createRadialGradient(cx - 28, cy - 34, 6, cx, cy, 88);
      (lit ? ['#fff', '#FFF6C9', '#FFE07A', '#FFC53D', '#FFA826'] : ['#fff', '#E9EAF3', '#D7DAE8', '#C9CCDD', '#AEB2C8']).forEach((col, k) => orb.addColorStop(k / 4, col));
      g.shadowColor = lit ? 'rgba(255,214,92,.9)' : 'rgba(120,125,160,.25)';
      g.shadowBlur = 34;
      g.fillStyle = orb;
      g.beginPath();
      g.arc(cx, cy, 88, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      if (i === 0 && face) {
        const hgt = 138,
          wid = (face.width / face.height) * hgt;
        g.drawImage(face, cx - wid / 2, cy - hgt / 2, wid, hgt);
      }
      g.fillStyle = '#2B2A4A';
      g.font = "900 44px 'Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label.slice(0, 5), cx, 318, 250);
    });
    return c.toDataURL('image/png').split(',')[1];
  }
  async function publishMenu(quiet) {
    const r = await server('orb_menu_publish', { image: await drawMenu() }, '更新 LINE 選單…');
    if (r) published = state.buttons.join('|');
    if (r && !quiet) notice('LINE 選單已更新', '關閉這個頁面，回到聊天室就能看到新的四格選單。');
  }
  // 領航者版 designs its own menu in the design centre; the four-cell menu is never forced on it.
  const menuChanged = () => state.plan !== 'navigator' && published !== state.buttons.join('|');

  /* ---------- home ---------- */
  function home() {
    cur = null;
    const orbBox = h('div', { class: 'orbs' });
    state.orbs
      .filter((o) => o.slot <= 3)
      .forEach((o) => {
        const b = h(
          'button',
          { class: 'orb' + (o.on ? '' : ' off'), type: 'button', 'aria-label': `${o.name}，${o.on ? '已開啟' : '未開啟'}` },
          h('span', { class: 'ball' }),
          h('span', { class: 'tag' }, o.name + ' ', h('small', {}, o.on ? where(o) : '未開啟')),
        );
        const held = hold(b, () => orbSheet(o));
        b.addEventListener('click', () => !held() && board(o));
        orbBox.append(b);
      });
    // 煩惱獸 皮可: grows with use; a tap feeds it or makes it grow (pico.js).
    mascot?.stop();
    mascot = pico(ui, state.pico, async (action, extra) => {
      const r = await call(action, extra);
      state = { ...state, ...r };
      return r;
    });
    const menuBtn = h('button', { class: 'btn3d ghost small', type: 'button' }, '更新 LINE 選單介面');
    menuBtn.addEventListener('click', () => publishMenu(false));
    const more = h('a', { class: 'btn3d ghost small', href: '?view=secretary' }, '更多設定');
    const design = state.plan === 'navigator' ? h('a', { class: 'btn3d ghost small', href: '?view=design' }, '🎨 設計中心') : null;
    stage.replaceChildren(
      h(
        'section',
        { class: 'view' },
        h('h1', {}, '我的 AI 秘書'),
        h('p', { class: 'sub' }, '點光球設定功能，長按可以用說的調整，或開啟、關閉。'),
        h('div', { class: 'sky' }, orbBox, mascot.el),
        doingCard(h, state.orbs, where, state.real),
        // The LINE menu follows the orbs by itself; what each orb does is listed in the card above.
        h('div', { class: 'menu' }, h('div', { class: 'tools' }, state.plan === 'navigator' ? design : menuBtn, more, fourthOrb(h, state, notice))), // 事業帳號: kept out of the sky
      ),
    );
  }
  function orbSheet(o) {
    const toggle = async (on) => {
      if (!(await server('orb_toggle', { slot: o.slot, on }))) return;
      if (menuChanged()) await publishMenu(true);
      home();
    };
    // 用說的: the AI suggests which features to place and how to set them. Nothing is placed
    // until the owner agrees; then the board opens with them, unlit, to look over and start.
    const suggest = async (request) => {
      const r = await server('orb_suggest', { slot: o.slot, request }, 'AI 規劃中…');
      if (!r) return;
      if (!r.features.length) return notice('秘書的建議', r.note || '這個需求用現有的拼圖做不到，可以換個說法，或聯絡服務人員。');
      suggestSheet(ui, state, r, { agree: () => board(o, r.features), again: () => orbSheet(o) });
    };
    adjustSheet(ui, o, { open: () => board(o), toggle, plan: suggest, tune: suggest });
  }

  /* ---------- board: 功能拼圖 (board.js) ---------- */
  function board(o, suggested) {
    // The page was updated but the app behind it was not (its update stopped half way).
    if (!state.boards || !state.catalog) return notice('更新還沒完成', '頁面已經是新版，但秘書的後台還停在舊版，所以光球暫時打不開。請回 Aprico 官方帳號的更新頁再按一次更新；如果顯示金鑰失效，照畫面重新填一次 Supabase 金鑰。原本的功能不受影響。');
    mascot?.stop();
    cur = o;
    featureBoard({ h, stage, sheet, notice, server, targets }, () => state, o.slot, async () => {
      if (menuChanged()) await publishMenu(true);
      home();
    }, suggested);
  }

  home();
}
