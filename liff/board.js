// 光球裡面 (功能拼圖): a flat board holding up to three whole features. Tap a feature in the
// tray to place it; long-press (or tap) a placed one for 設定 / 移除. Settings are forms: times,
// choices and switches. Nothing here asks the AI except 自由設定. The server keeps the rules
// (feature-model.ts); this page only draws them and sends the whole orb back on save.
import { targetPicker } from './orb-extra.js';

const T = (id, label) => ({ kind: 'time', id, label });
const S = (id, label, options) => ({ kind: 'select', id, label, options });
const X = (id, label, max = 8) => ({ kind: 'text', id, label, max });
const O = (id, label, timed = false) => ({ kind: 'toggle', id, label, timed });
const ORGANIZE = T('organize', '每天幾點整理');
/** Each feature's colour, lower edge, form and the note under its 指令詞. */
export const FORMS = {
  calendar: { color: '#7c8cf0', edge: 'wave', fields: [ORGANIZE, O('morning', '早上提醒今天的行程', true), O('night', '晚上提醒明天的行程', true), X('word', '指令詞')],
    word: '在這個對話說這個詞，秘書會傳接下來的行程，並附上打開行事曆頁面的按鈕。後面接問題（例如「行事曆 週五有空嗎」）會由 AI 回答。它不是用來整理的，要馬上整理請說「整理」。' },
  money: { color: '#5fbfa8', edge: 'puzzle', fields: [ORGANIZE, S('layout', '版型', [['total', '本月總額'], ['trend', '最近 7 天']]), X('word', '指令詞')],
    word: '說這個詞，秘書會傳這個月花了多少，並附上打開記帳頁面的按鈕。要馬上把剛說的花費整理進去，請說「整理」。' },
  todo: { color: '#f0b060', edge: 'zig', fields: [ORGANIZE, S('layout', '版型', [['wall', '筆記牆'], ['list', '列表'], ['timeline', '今天的時間軸']]), O('morning', '早上把待辦傳給我', true), O('who', '群組裡記下是誰交辦的'), X('word', '指令詞')],
    tip: '要做的事和想記下的事放在同一頁。在頁面上長按一則就收進庫存，按「庫存」可以看到、長按再拿回來。',
    word: '說這個詞，秘書會傳還沒收進庫存的待辦，並附上打開待辦備忘頁面的按鈕。' },
  tally: { color: '#f09ab4', edge: 'steps', fields: [X('subject', '統計什麼', 30), T('close', '每天幾點截止'), S('dedupe', '同一個人說了兩次', [['last', '以最後一次為準'], ['sum', '全部加起來']]), S('layout', '版型', [['detail', '每人明細'], ['rank', '數量排行']])] },
  notice: { color: '#9aa0c3', edge: 'chevron', fields: [], tip: '在個人對話說「發到群組：內容」，秘書會先給你看，按確認才發到這個群組。沒有需要設定的地方。' },
  divine: { color: '#a78bfa', edge: 'ripple', fields: [X('word', '指令詞')], tip: '一天一卦，不用 AI 額度。', word: '說這個詞，秘書會傳今天的卜卦頁面。' },
  remind: { color: '#f0b060', edge: 'drip', fields: [], reminders: true },
  study: { color: '#5fbfa8', edge: 'stamp', fields: [T('quiz', '每晚幾點考試'), T('review', '隔天幾點複習答錯的'), O('focus', '專注模式：考試和複習時離開頁面，就多加 3 題'), X('word', '指令詞')],
    tip: '只有出題那一次會用到 AI 額度，之後每天考試都不再扣。', word: '說這個詞，再傳教材檔（.txt 或 Word），秘書就會開始出題。它是用來「交教材」的，不是用來看題目；每天的題目會在你設定的時間自己傳來。' },
  free: { color: '#2b2a4a', edge: 'notch', fields: [], free: true },
};
// A piece's lower edge, drawn in its own colour (a background, not a mask: iOS LINE sometimes painted masked pieces only half).
const svg = (w, d, color) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${w}' height='12' viewBox='0 0 ${w} 12'%3E%3Cpath fill='${color.replace('#', '%23')}' d='${d}'/%3E%3C/svg%3E")`;
const EDGES = {
  wave: [40, 'M0 0H40V5Q30 12 20 5T0 5Z'], zig: [20, 'M0 0H20V2L10 12L0 2Z'], cloud: [28, 'M0 0H28V3A14 9 0 0 1 0 3Z'], puzzle: [72, 'M0 0H72V2H48C60 15 12 15 24 2H0Z'],
  stamp: [20, 'M0 0H20V12H15A5 5 0 0 0 5 12H0Z'], steps: [24, 'M0 0H24V12H12V5H0Z'], chevron: [48, 'M0 0H48V3L24 12L0 3Z'], drip: [32, 'M0 0H32V3H22V8A6 4 0 0 1 10 8V3H0Z'],
  ripple: [16, 'M0 0H16V6Q12 12 8 6T0 6Z'], notch: [36, 'M0 0H36V12H24L18 5L12 12H0Z'],
};
const DAYS = [['all', '每天'], ['weekdays', '週一到週五'], ['weekend', '週末']];
/** The defaults of a newly placed feature (the server fills the same ones in). */
const FRESH = {
  calendar: { organize: '21:00', morning: { on: true, time: '07:00' }, night: { on: true, time: '21:00' }, word: '行事曆' },
  money: { organize: '21:00', layout: 'total', word: '帳' },
  todo: { organize: '21:00', layout: 'list', morning: { on: true, time: '08:00' }, who: true, word: '待辦' },
  tally: { subject: '便當', close: '11:00', dedupe: 'last', layout: 'detail' },
  notice: {}, divine: { word: '卜卦' },
  remind: { items: [{ say: '該喝水了', time: '15:00', days: 'all', cheer: '' }] },
  study: { quiz: '21:00', review: '07:30', focus: true, word: '學習資料' },
  free: { text: '', page: false, pagePrompt: '', pieces: [] },
};

/** One line under a placed feature's name: what it will do, from its settings. */
export function summaryOf(f) {
  const c = f.cfg, out = [];
  if (f.key === 'free') return c.pieces?.length || c.built ? `已設定${c.page ? '・有個人頁面' : ''}${c.built ? '（儲存後生效）' : ''}` : '還沒設定，長按 → 設定';
  if (c.organize) out.push(`${c.organize} 整理`);
  if (c.morning?.on) out.push(`${c.morning.time} 早上${f.key === 'todo' ? '傳清單' : '提醒'}`);
  if (c.night?.on) out.push(`${c.night.time} 晚上提醒`);
  if (c.close) out.push(`${c.subject}・${c.close} 截止`);
  if (c.items) out.push(c.items.map((r) => `${r.time}「${r.say}」`).join('、') || '還沒有提醒');
  if (c.quiz) out.push(`${c.quiz} 考試・${c.review} 複習`);
  if (!out.length && c.word) out.push(`說「${c.word}」`);
  return out.join('・') || '放上去就能用';
}
/** Features that organise at different times: [{ name, time }], or [] when they agree. */
export function mismatch(features, names) {
  const timed = features.filter((f) => f.cfg.organize);
  return new Set(timed.map((f) => f.cfg.organize)).size > 1 ? timed.map((f) => ({ f, name: names[f.key], time: f.cfg.organize })) : [];
}

/** 用說的: what the AI suggests placing. Nothing is placed until the owner agrees. */
export function suggestSheet(ui, state, r, act) {
  const { h, sheet } = ui;
  const names = Object.fromEntries(state.catalog.map((c) => [c.key, c.name]));
  sheet('秘書的建議', r.note || null, [['同意，放上去', act.agree], ['重新說', act.again, 'ghost'], ['取消', null, 'ghost']], [
    h('ul', { class: 'b-suggest' }, r.features.map((f) => h('li', {}, h('b', {}, names[f.key]), `：${f.key === 'free' ? f.cfg.text || '依你的描述設定' : summaryOf(f)}`))),
    h('p', {}, '放上去之後還沒啟動，可以先看過、調整，再按「啟動光球」。'),
  ]);
}

export async function featureBoard(ui, getState, slot, done, suggested = null) {
  const { h, stage, sheet, notice, server, targets } = ui;
  if (!document.getElementById('board-css')) {
    const link = h('link', { id: 'board-css', rel: 'stylesheet', href: 'board.css' });
    document.head.append(link);
    await new Promise((ok) => ((link.onload = ok), (link.onerror = ok)));
  }
  const orb = () => getState().orbs.find((o) => o.slot === slot);
  const names = Object.fromEntries(getState().catalog.map((c) => [c.key, c.name]));
  const cur = { name: orb().name, targets: [...(orb().targets ?? [])], target: orb().target, features: structuredClone(getState().boards[slot].features) };
  // A suggestion the owner agreed to replaces what was on the board (saved only when they start it).
  if (suggested) cur.features = structuredClone(suggested);
  let dirty = Boolean(suggested);
  const touch = () => ((dirty = true), draw());
  const fitsHere = (c) => !cur.targets.length || cur.targets.some((t) => c.where.includes(t === 'me' ? 'me' : 'group'));

  async function save(on) {
    const r = await server('orb_features', { slot, name: cur.name, targets: cur.targets, features: cur.features, on }, on ? '啟動中…' : '儲存中…');
    if (!r) return false;
    dirty = false;
    cur.features = structuredClone(r.boards[slot].features);
    if (r.issues.length) notice(on ? '還不能啟動' : '已儲存，但還不能啟動', r.issues.map((i) => `・${i.text}`).join('\n'));
    else if (on && r.timed === false) notice('光球已啟動', '定時功能暫時無法排程，其他功能正常。請稍後再存一次，或聯絡專員。');
    draw();
    return !r.issues.length;
  }
  function launch() {
    const diff = mismatch(cur.features, names);
    if (!diff.length) return save(true);
    const first = diff[0].time;
    sheet('整理時間不一樣', `${diff.map((d) => `${d.name} ${d.time}`).join('、')}。時間不同時，秘書會在這幾個時間各整理一次。`, [
      [`都改成 ${first}`, () => (diff.forEach((d) => (d.f.cfg.organize = first)), save(true))],
      ['維持各自的時間', () => save(true), 'ghost'],
    ], [], true);
  }

  /* ---------- settings ---------- */
  const row = (...kids) => h('div', { class: 'b-field' }, ...kids);
  function field(def, f) {
    const c = f.cfg, id = `b-${f.key}-${def.id}`;
    if (def.kind === 'toggle') {
      const v = def.timed ? c[def.id] : { on: c[def.id] };
      const box = h('input', { type: 'checkbox', class: 'b-switch', id, ...(v.on ? { checked: '' } : {}) });
      box.addEventListener('change', () => (def.timed ? (c[def.id].on = box.checked) : (c[def.id] = box.checked)));
      const time = def.timed ? h('input', { type: 'time', class: 'late', value: v.time, 'aria-label': `${def.label}的時間` }) : null;
      time?.addEventListener('change', () => time.value && (c[def.id].time = time.value));
      return row(h('div', { class: 'b-two' }, box, h('label', { for: id }, def.label), time));
    }
    let input;
    if (def.kind === 'select') {
      input = h('select', { id }, def.options.map(([v, t]) => h('option', { value: v, ...(v === c[def.id] ? { selected: '' } : {}) }, t)));
    } else input = h('input', { type: def.kind, id, class: 'late', value: c[def.id] ?? '', ...(def.max ? { maxlength: String(def.max) } : {}) });
    input.addEventListener('change', () => input.value.trim() && (c[def.id] = input.value.trim()));
    return row(h('label', { for: id }, def.label), input, def.id === 'word' && FORMS[f.key].word ? h('span', { class: 'b-help' }, FORMS[f.key].word) : null);
  }
  function reminders(f, box) {
    const items = f.cfg.items;
    const redo = () => box.replaceChildren(...reminders(f, box));
    const rows = items.map((r, i) => {
      const say = h('input', { type: 'text', class: 'late', id: `b-rem-${i}`, value: r.say, maxlength: '60' });
      say.addEventListener('change', () => ((r.say = say.value.trim()), (r.cheer = '')));
      const time = h('input', { type: 'time', class: 'late', value: r.time, 'aria-label': `提醒 ${i + 1} 的時間` });
      time.addEventListener('change', () => time.value && (r.time = time.value));
      const days = h('select', { 'aria-label': `提醒 ${i + 1} 哪幾天` }, DAYS.map(([v, t]) => h('option', { value: v, ...(v === r.days ? { selected: '' } : {}) }, t)));
      days.addEventListener('change', () => (r.days = days.value));
      const del = items.length > 1 ? h('button', { class: 'b-x', type: 'button' }, '移除') : null;
      del?.addEventListener('click', () => (items.splice(i, 1), redo()));
      return h('div', { class: 'b-rem' }, row(h('label', { for: `b-rem-${i}` }, `提醒 ${i + 1} 的內容`), say), h('div', { class: 'b-two' }, time, days, del));
    });
    const more = items.length < 3 ? h('button', { class: 'btn3d ghost', type: 'button' }, '＋ 再加一項提醒') : null;
    more?.addEventListener('click', () => (items.push({ say: '', time: '09:00', days: 'all', cheer: '' }), redo()));
    return [h('p', {}, '最多 3 項。提醒卡片上有「收到了」按鈕，按下後秘書會回一句鼓勵的話。'), ...rows, more].filter(Boolean);
  }
  const warning = () => h('div', { class: 'b-warn', role: 'note' }, h('b', {}, '使用前請注意'), h('span', {}, '1. 本功能會消耗你自己的 AI 額度。'), h('span', {}, '2. 提示詞所使用的功能，請注意是否有洩密風險或流程問題，需自行負責。'));
  function settings(f) {
    const form = FORMS[f.key];
    const before = JSON.stringify(f.cfg);
    const close = () => (JSON.stringify(f.cfg) !== before ? touch() : draw());
    if (form.free) {
      const text = h('textarea', { id: 'b-free-text', placeholder: '例如：把我說吃了什麼都記下來，估算熱量，每天晚上 9 點告訴我今天總共多少', maxlength: '600' }, f.cfg.text);
      text.addEventListener('input', () => (f.cfg.text = text.value));
      const prompt = h('textarea', { id: 'b-free-page', class: 'late', placeholder: '例如：上面顯示本週總熱量，下面列出每天吃了什麼', maxlength: '400' }, f.cfg.pagePrompt);
      prompt.addEventListener('input', () => (f.cfg.pagePrompt = prompt.value));
      const extra = row(h('label', { for: 'b-free-page' }, '頁面提示詞：這個頁面要顯示什麼、怎麼排'), prompt);
      extra.hidden = !f.cfg.page;
      const page = h('input', { type: 'checkbox', class: 'b-switch', id: 'b-free-toggle', ...(f.cfg.page ? { checked: '' } : {}) });
      page.addEventListener('change', () => ((f.cfg.page = page.checked), (extra.hidden = !page.checked)));
      // 確定 → the two warnings once more → the AI builds it → the owner sees what it will and will not do.
      const result = (r) => sheet(r.ready ? 'AI 理解成這樣' : 'AI 還需要你補充', null, r.ready
        ? [['就這樣', () => ((f.cfg.built = true), touch())], ['重新描述', () => settings(f), 'ghost']]
        : [['回去修改', () => settings(f)]], [
          r.does.length ? h('div', { class: 'b-does' }, h('b', {}, '會做'), h('ul', {}, r.does.map((t) => h('li', {}, t)))) : null,
          r.asks.length ? h('div', { class: 'b-does' }, h('b', {}, '還需要知道'), h('ul', {}, r.asks.map((t) => h('li', {}, t)))) : null,
          r.cant ? h('div', { class: 'b-does no' }, h('b', {}, '說明與做不到的部分'), h('p', {}, r.cant)) : null,
        ].filter(Boolean), true);
      const send = async () => {
        const r = await server('orb_free', { slot, targets: cur.targets, text: f.cfg.text, page: f.cfg.page, pagePrompt: f.cfg.pagePrompt }, 'AI 設定中，大約需要一分鐘…');
        if (r) result(r);
        else settings(f);
      };
      const confirm = () => {
        if (!f.cfg.text.trim()) return settings(f);
        if (!cur.targets.length) return notice('請先選對話對象', '自由設定要知道用在個人對話還是群組，才能設定。');
        if (JSON.stringify(f.cfg) === before && f.cfg.pieces?.length) return draw(); // nothing changed: no AI call
        sheet('確定要送給 AI 設定嗎？', null, [['我了解，送出', send], ['回去修改', () => settings(f), 'ghost']], [warning()], true);
      };
      return sheet('自由設定', null, [['確定', confirm], ['取消', () => ((f.cfg = JSON.parse(before)), draw()), 'ghost']], [
        warning(),
        row(h('label', { for: 'b-free-text' }, '這個拼圖要在這個對話做到什麼'), text),
        row(h('div', { class: 'b-two' }, page, h('label', { for: 'b-free-toggle' }, '製作專屬的個人頁面（用我的 AI 額度設計）'))),
        extra,
        h('p', {}, '頁面只能用固定的積木組成（標題、數字、清單、待辦勾選、表格、長條圖、按鈕），AI 不會寫程式碼。'),
      ]);
    }
    const box = h('div', { class: 'b-rems' });
    if (form.reminders) box.replaceChildren(...reminders(f, box));
    sheet(`${names[f.key]}設定`, form.tip ?? null, [['儲存', () => { if (form.reminders) f.cfg.items = f.cfg.items.filter((r) => r.say); close(); }]], [...form.fields.map((d) => field(d, f)), form.reminders ? box : null].filter(Boolean));
  }
  const menu = (f, i) => sheet(names[f.key], null, [['取消', null, 'ghost'], ['移除', () => (cur.features.splice(i, 1), touch()), 'danger'], ['設定', () => settings(f)]]);

  /* ---------- the board ---------- */
  function draw() {
    const o = orb(), b = getState().boards[slot];
    const full = cur.features.length >= 3;
    const placed = cur.features.map((f, i) => {
      const [tile, shape] = EDGES[FORMS[f.key].edge];
      const el = h('button', { class: 'b-piece', type: 'button', style: `background-color:${FORMS[f.key].color};--edge:${svg(tile, shape, FORMS[f.key].color)};--tile:${tile}px`, 'aria-label': `${names[f.key]}，長按或點一下打開選單` },
        h('b', {}, names[f.key]), h('small', {}, summaryOf(f)), h('span', { class: 'b-dots', 'aria-hidden': 'true' }, '⋯'));
      el.addEventListener('click', () => menu(f, i));
      el.addEventListener('contextmenu', (e) => (e.preventDefault(), menu(f, i)));
      return h('div', { class: 'b-slot' }, el);
    });
    const chips = getState().catalog.filter((c) => FORMS[c.key] && fitsHere(c)).map((c) => {
      const chip = h('button', { class: 'b-chip', type: 'button', style: `background:${FORMS[c.key].color}`, ...(full || cur.features.some((f) => f.key === c.key) ? { disabled: '' } : {}) }, `＋ ${c.name}`);
      chip.addEventListener('click', () => (cur.features.push({ key: c.key, cfg: structuredClone(FRESH[c.key]) }), touch()));
      return chip;
    });
    const back = h('button', { class: 'back', type: 'button', 'aria-label': '返回' }, '←');
    back.addEventListener('click', async () => { if (dirty) await save(o.on); done(); });
    const go = h('button', { class: 'btn3d', type: 'button', ...(cur.features.length ? {} : { disabled: '' }) }, o.on ? (dirty ? '儲存並繼續運作' : '運作中') : '啟動光球');
    if (o.on && !dirty) go.disabled = true;
    go.addEventListener('click', launch);
    const off = o.on ? h('button', { class: 'btn3d ghost', type: 'button' }, '關閉光球') : null;
    off?.addEventListener('click', async () => (await server('orb_toggle', { slot, on: false }, '關閉中…')) && draw());
    const sel = targetPicker(ui, cur, getState(), targets, () => { cur.features = cur.features.filter((f) => fitsHere(getState().catalog.find((c) => c.key === f.key))); touch(); }, () => server('orb_list', {}, '讀取群組…'));
    stage.replaceChildren(
      h('section', { class: 'view b-view' },
        h('div', { class: 'bar' }, back, h('h1', {}, cur.name), h('span', { class: 'b-tag' + (o.on ? ' on' : '') }, o.on ? '運作中' : '未啟動')),
        h('div', { class: 'target' }, '對話對象', sel),
        b.converted && !dirty ? h('p', { class: 'b-note' }, '這顆光球是舊版的設定，下面是轉成新拼圖後的樣子。按「儲存」之前，它會照原本的方式繼續運作。') : null,
        h('div', { class: 'b-plane' }, placed.length ? placed : h('p', { class: 'b-hint' }, '點下面的拼圖放上來。一顆光球最多 3 個。')),
        h('p', { class: 'b-count' }, `${cur.features.length}／3 個拼圖`),
        h('div', { class: 'b-tray' }, h('h3', {}, full ? '已經放滿 3 個，要換請先移除一個' : '可以放的拼圖'), h('div', { class: 'b-chips' }, chips)),
        h('div', { class: 'b-acts' }, go, off),
        b.converted ? h('button', { class: 'btn3d ghost', type: 'button', onclick: () => save(o.on) }, '儲存成新拼圖') : null,
      ),
    );
  }
  draw();
}
