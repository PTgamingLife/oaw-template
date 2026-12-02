// ?view=orbs — 我的 AI 秘書: three orbs float above the secretary. Each orb serves one or more
// conversations (the owner's 1:1 chat, bound groups) and holds puzzle pieces. 確認 sends the
// pieces to the AI, which asks back about anything missing; only a complete orb can be lit.
import { securityMessage } from './security.js';
import { fourthOrb } from './outward-orb.js';
import { pico } from './pico.js';
import { featureBoard } from './board.js';
import { adjustSheet, doingCard, faceLabel, hold, planSheet } from './orb-extra.js';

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
        h(
          'div',
          { class: 'menu' },
          h('p', {}, 'LINE 選單（每顆光球的「顯示介面」變成一顆按鈕，啟動或關閉光球時自動更新）'),
          h(
            'div',
            { class: 'cells' },
            h('div', { class: 'cell' }, '打開秘書'),
            state.buttons.map((w) => h('div', { class: 'cell' + (w ? '' : ' empty') }, w || '未設定介面')),
          ),
          h('div', { class: 'tools' }, state.plan === 'navigator' ? design : menuBtn, more, fourthOrb(h, state, notice)), // 事業帳號: kept out of the sky
        ),
      ),
    );
  }
  function orbSheet(o) {
    const toggle = async (on) => {
      if (!(await server('orb_toggle', { slot: o.slot, on }))) return;
      if (menuChanged()) await publishMenu(true);
      home();
    };
    // The owner agreed: place the pieces (unlit), let the AI fill in their settings, then
    // open the board so they can look, pick the conversation and switch the orb on.
    const agree = async (plan) => {
      if (!(await server('orb_apply', { slot: o.slot, orb: o, plan }, '放上拼圖…'))) return;
      const placed = state.orbs.find((x) => x.slot === o.slot);
      board(placed);
      if (placed.target) await check({});
      else notice('拼圖放好了', '請先在上面選「對話對象」，再按右上角的「確認」。');
    };
    const offer = (plan, note, base) =>
      planSheet(ui, base, plan, note, { agree: () => agree(plan), again: () => orbSheet(base) });
    const has = (plan) => plan && (plan.suggest.length || plan.drop.length || plan.face);
    adjustSheet(ui, o, {
      open: () => board(o),
      toggle,
      // An orb that is not set up yet: ask what pieces it needs.
      plan: async (request) => {
        const r = await server('orb_plan', { slot: o.slot, orb: o, request }, 'AI 規劃中…');
        if (!r) return;
        if (has(r.proposal)) return offer(r.proposal, r.note, o);
        notice('秘書的建議', r.note || '這個需求目前的拼圖做不到，可以聯絡服務人員。');
      },
      // A working orb: the AI changes its pieces and layout, and may suggest more pieces.
      tune: async (request) => {
        const r = await server('orb_check', { slot: o.slot, orb: o, answers: {}, request }, 'AI 調整中…');
        if (!r) return;
        if (menuChanged()) await publishMenu(true);
        home();
        const now = state.orbs.find((x) => x.slot === o.slot);
        if (has(r.proposal)) return offer(r.proposal, r.note, now);
        notice(r.issues[0] ? 'AI 想確認一下' : '調整好了', r.issues[0]?.text ?? `${r.note || '已經照你說的調整。'}\n\n顯示介面：${faceLabel(now)}`);
      },
    });
  }

  /* ---------- board: 功能拼圖 (board.js) ---------- */
  function board(o) {
    mascot?.stop();
    cur = o;
    featureBoard({ h, stage, sheet, notice, server, targets }, () => state, o.slot, async () => {
      if (menuChanged()) await publishMenu(true);
      home();
    });
  }
  // 用說的 (長按光球) still places the older building blocks; it moves to features in a later step.
  const check = async () => {};

  home();
}
