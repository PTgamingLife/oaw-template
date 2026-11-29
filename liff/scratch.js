// 刮刮樂 (事業官方帳號). scratchView is the customer's card: the result is drawn on the
// server at the first touch and stays the same on reload; the silver layer is only a cover.
// scratchCards is the owner's part of the manage page: the activity, its prizes, and redeeming.
const css = (h) => {
  document.body.classList.add('brand', 'outward');
  if (!document.getElementById('outward-css'))
    document.head.append(h('link', { id: 'outward-css', rel: 'stylesheet', href: './outward.css' }));
};

export async function scratchView(h, show, call) {
  css(h);
  let data = await call('scratch_get');
  const head = [h('h1', {}, data.title), data.note ? h('p', { class: 'muted bk-note' }, data.note) : null];
  if (!data.open) return show(...head, h('section', { class: 'card' }, h('p', { class: 'muted' }, '活動目前沒有開放，請之後再來看看。')));
  const result = (card) =>
    card.prize
      ? [h('b', { class: 'sc-win' }, `🎉 ${card.prize}`), h('span', {}, card.redeemed ? '已兌換' : `兌獎碼 ${card.code}`)]
      : [h('span', { class: 'sc-miss' }, data.miss)];
  const again = data.every === 'once' ? '每人限刮一次。' : '每天可以刮一次，明天再來！';
  const face = h('div', { class: 'sc-face' }, data.card ? result(data.card) : h('span', { class: 'muted' }, '…'));
  const cover = h('canvas', { class: 'sc-cover', width: '600', height: '300', 'aria-label': '刮開這張卡' });
  const note = h('p', { class: 'muted', role: 'status' }, data.card ? again : '用手指刮開銀色的地方。');
  const box = h('div', { class: 'sc-card' }, face, data.card ? null : cover);
  show(...head, h('section', { class: 'card' }, box, note, data.card?.prize && !data.card.redeemed ? h('p', { class: 'muted' }, '請把兌獎碼給店家核銷。') : null));
  if (data.card) return;

  const ctx = cover.getContext('2d');
  ctx.fillStyle = '#c9cef2';
  ctx.fillRect(0, 0, 600, 300);
  ctx.fillStyle = '#5866d6';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('刮 開 看 看', 300, 165);
  let asked = false,
    down = false,
    strokes = 0;
  const reveal = () => {
    cover.remove();
    note.textContent = again;
    if (data.card?.prize) box.after(h('p', { class: 'muted' }, '請把兌獎碼給店家核銷。'));
  };
  const drawOnce = async () => {
    if (asked) return;
    asked = true;
    try {
      data = await call('scratch_draw');
      face.replaceChildren(...(data.card ? result(data.card) : [h('span', { class: 'muted' }, '活動目前沒有開放。')]));
    } catch {
      asked = false;
      note.textContent = '暫時連不上，請再刮一次。';
    }
  };
  const rub = (e) => {
    if (!down) return;
    const r = cover.getBoundingClientRect();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(((e.clientX - r.left) / r.width) * 600, ((e.clientY - r.top) / r.height) * 300, 42, 0, Math.PI * 2);
    ctx.fill();
    // Enough rubbing shows the whole card; nobody has to clear every corner.
    if (++strokes > 28 && data.card) reveal();
  };
  cover.addEventListener('pointerdown', (e) => {
    down = true;
    cover.setPointerCapture?.(e.pointerId);
    drawOnce();
    rub(e);
  });
  cover.addEventListener('pointermove', rub);
  for (const ev of ['pointerup', 'pointercancel']) cover.addEventListener(ev, () => (down = false));
  // For anyone who cannot rub (keyboard, assistive tools): one button does the same.
  const open = h('button', { class: 'link', type: 'button' }, '直接看結果');
  open.addEventListener('click', async () => {
    await drawOnce();
    if (data.card) reveal();
    open.remove();
  });
  note.after(open);
}

const blank = () => ({ name: '', rate: 10, limit: 10 });

/** The owner's cards. `save(next)` stores the outward settings; `say` shows one line. */
export function scratchCards(h, call, settings, save, say) {
  const sc = settings.scratch;
  let prizes = sc.prizes.map((p) => ({ ...p }));
  const on = h('input', { type: 'checkbox', ...(sc.on ? { checked: '' } : {}) });
  const title = h('input', { type: 'text', maxlength: '30', value: sc.title, 'aria-label': '活動名稱' });
  const note = h('textarea', { rows: '2', maxlength: '200', placeholder: '活動說明（選填），例如：消費滿 300 元可刮一張', 'aria-label': '活動說明' }, sc.note);
  const miss = h('input', { type: 'text', maxlength: '60', value: sc.miss, 'aria-label': '沒中獎時顯示的文字' });
  const every = h('select', { 'aria-label': '每位顧客多久能刮一次' }, [
    h('option', { value: 'day', ...(sc.every === 'day' ? { selected: '' } : {}) }, '每天一次'),
    h('option', { value: 'once', ...(sc.every === 'once' ? { selected: '' } : {}) }, '這一輪活動只能一次'),
  ]);
  const rows = h('div', {});
  const total = h('p', { class: 'muted' });
  const paint = () => {
    rows.replaceChildren(
      ...prizes.map((p, i) => {
        const name = h('input', { type: 'text', maxlength: '20', value: p.name, placeholder: '獎項名稱', 'aria-label': `獎項 ${i + 1} 名稱` });
        const rate = h('input', { type: 'number', min: '0.1', max: '100', step: '0.1', value: String(p.rate), 'aria-label': `獎項 ${i + 1} 機率` });
        const limit = h('input', { type: 'number', min: '1', max: '9999', step: '1', value: String(p.limit), 'aria-label': `獎項 ${i + 1} 張數` });
        name.addEventListener('input', () => (p.name = name.value));
        rate.addEventListener('input', () => ((p.rate = Number(rate.value)), sum()));
        limit.addEventListener('input', () => (p.limit = Number(limit.value)));
        const del = h('button', { class: 'btn step', type: 'button', 'aria-label': `移除獎項 ${i + 1}` }, '✕');
        del.addEventListener('click', () => {
          prizes.splice(i, 1);
          paint();
        });
        return h('div', { class: 'sc-prize' }, name, h('label', {}, rate, h('span', {}, '%')), h('label', {}, limit, h('span', {}, '張')), del);
      }),
    );
    add.disabled = prizes.length >= 5;
    sum();
  };
  const sum = () => {
    const t = Math.round(prizes.reduce((n, p) => n + (Number(p.rate) || 0), 0) * 10) / 10;
    total.textContent = t > 100 ? `中獎機率合計 ${t}%，超過 100%，請調低。` : `中獎機率合計 ${t}%，沒中獎 ${Math.round((100 - t) * 10) / 10}%。`;
    total.className = t > 100 ? 'oaw-bad' : 'muted';
    return t;
  };
  const add = h('button', { class: 'btn', type: 'button' }, '＋ 新增獎項（最多 5 個）');
  add.addEventListener('click', () => {
    prizes.push(blank());
    paint();
  });
  const keep = h('button', { class: 'btn primary', type: 'button' }, '儲存刮刮樂設定');
  keep.addEventListener('click', () => {
    if (sum() > 100) return say('中獎機率合計超過 100%，請先調低。');
    if (prizes.some((p) => !String(p.name).trim())) return say('每個獎項都要有名稱。');
    if (on.checked && !prizes.length) return say('至少要有一個獎項才能開啟活動。');
    save({ ...settings, scratch: { ...sc, on: on.checked, title: title.value, note: note.value, miss: miss.value, every: every.value, prizes } });
  });
  paint();

  const stats = h('div', {}, h('p', { class: 'muted' }, '讀取中…'));
  const code = h('input', { type: 'text', maxlength: '8', placeholder: '輸入顧客的兌獎碼', autocapitalize: 'characters', 'aria-label': '兌獎碼' });
  const redeem = h('button', { class: 'btn', type: 'button' }, '核銷');
  const drawStats = (r) => {
    if (r.note) say(r.note);
    stats.replaceChildren(
      h('p', {}, `第 ${r.round} 輪：已刮 ${r.plays} 次。`),
      ...sc.prizes.map((p) => h('p', { class: 'muted' }, `${p.name}：已送出 ${r.given[p.name] ?? 0}／${p.limit} 張`)),
      h('p', { class: 'muted' }, r.waiting.length ? `等待核銷 ${r.waiting.length} 張：` : '目前沒有等待核銷的獎項。'),
      ...r.waiting.map((w) => h('article', { class: 'feed-item' }, h('p', {}, `${w.code}・${w.prize}`))),
    );
  };
  const load = (action, extra) =>
    call(action, extra)
      .then(drawStats)
      .catch(() => say('暫時讀不到刮刮樂的紀錄，請重新整理。'));
  redeem.addEventListener('click', async () => {
    if (!code.value.trim()) return;
    await load('scratch_redeem', { code: code.value });
    code.value = '';
  });
  const reset = h('button', { class: 'link', type: 'button' }, '開始新的一輪（次數歸零，所有人可以再刮）');
  reset.addEventListener('click', () => confirm('開始新的一輪後，這一輪還沒核銷的兌獎碼就不能再核銷。確定嗎？') && load('scratch_reset'));
  load('scratch_list');
  return [
    h('section', { class: 'card' }, h('h3', {}, '🎟 刮刮樂核銷'), stats, h('div', { class: 'row' }, code, redeem), reset),
    h(
      'section',
      { class: 'card' },
      h('h3', {}, '🎁 刮刮樂設定'),
      h('label', { class: 'row' }, on, ' 開啟活動'),
      h('div', { class: 'bc-form' }, title, note, miss, every),
      h('p', { class: 'muted' }, '獎項（名稱／中獎機率／總張數）。某個獎項送完後，原本會中它的人改為沒中獎。'),
      rows,
      total,
      add,
      keep,
    ),
  ];
}
