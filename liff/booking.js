// 預約表單 (事業官方帳號). bookingView is what a customer sees when a menu cell opens the
// form; bookingCards is the owner's part of the manage page (form settings and the list).
const ISSUE_FIELD = { name: 'name', phone: 'phone', day: 'day', time: 'time', people: 'people' };
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function bookingView(h, show, call, me, profile) {
  document.body.classList.add('brand', 'outward');
  if (!document.getElementById('outward-css'))
    document.head.append(h('link', { id: 'outward-css', rel: 'stylesheet', href: './outward.css' }));
  const form = me.booking;
  const input = (key, label, attrs) => {
    const el = h('input', { ...attrs, 'aria-label': label });
    return { key, el, row: h('label', { class: 'pos-q' }, h('span', {}, label), el) };
  };
  const fields = [
    input('name', '姓名', { type: 'text', maxlength: '30', value: profile?.displayName || '', autocomplete: 'name' }),
    input('phone', form.phoneRequired ? '電話' : '電話（選填）', { type: 'tel', maxlength: '20', autocomplete: 'tel', inputmode: 'tel' }),
    input('day', '日期', { type: 'date', min: today(), value: today() }),
    input('time', '時間', { type: 'time', value: '12:00' }),
    input('people', '人數', { type: 'number', min: '1', max: '99', value: '1', inputmode: 'numeric' }),
    input('note', '備註（選填）', { type: 'text', maxlength: '200' }),
  ];
  const note = h('p', { class: 'muted', role: 'status' });
  const send = h('button', { class: 'btn primary', type: 'button' }, '送出預約');
  send.addEventListener('click', async () => {
    const booking = Object.fromEntries(fields.map((f) => [f.key, f.key === 'people' ? Number(f.el.value) : f.el.value]));
    send.disabled = true;
    note.textContent = '送出中…';
    for (const f of fields) f.el.classList.remove('bad');
    try {
      const r = await call('booking_send', { booking });
      if (r.ok)
        return show(
          h('h1', {}, form.title),
          h('section', { class: 'card' }, h('h3', {}, '✓ 已收到你的預約'), h('p', {}, `${booking.day} ${booking.time}・${booking.people} 位`), h('p', { class: 'muted' }, '我們會再跟你確認，請留意這個帳號的訊息。')),
        );
      note.textContent = r.text || '沒有送出，請再試一次。';
      fields.find((f) => f.key === ISSUE_FIELD[r.issue])?.el.classList.add('bad');
    } catch {
      note.textContent = '暫時連不上，請再試一次。';
    }
    send.disabled = false;
  });
  show(
    h('h1', {}, form.title),
    form.note ? h('p', { class: 'muted bk-note' }, form.note) : null,
    h('section', { class: 'card' }, fields.map((f) => f.row), send, note),
  );
}

/** The owner's cards on the manage page. `save(next)` stores the outward settings. */
export function bookingCards(h, call, settings, save, say) {
  const title = h('input', { type: 'text', maxlength: '30', value: settings.booking.title, 'aria-label': '表單標題' });
  const note = h('textarea', { rows: '3', maxlength: '300', placeholder: '例如：營業時間 11:00–20:00，週一公休', 'aria-label': '給顧客看的說明' }, settings.booking.note);
  const phone = h('input', { type: 'checkbox', ...(settings.booking.phoneRequired ? { checked: '' } : {}) });
  const keep = h('button', { class: 'btn', type: 'button' }, '儲存表單設定');
  keep.addEventListener('click', () => save({ ...settings, booking: { title: title.value, note: note.value, phoneRequired: phone.checked } }));
  const list = h('div', {}, h('p', { class: 'muted' }, '讀取中…'));
  const draw = (rows) =>
    list.replaceChildren(
      ...(rows.length
        ? rows.map((b) => {
            const done = h('button', { class: 'btn', type: 'button' }, '已處理');
            done.addEventListener('click', async () => {
              done.disabled = true;
              try {
                draw((await call('booking_done', { id: b.id })).bookings);
              } catch {
                done.disabled = false;
                say('沒有存成功，請再試一次。');
              }
            });
            return h(
              'article',
              { class: 'feed-item' },
              h('time', {}, `${b.day} ${b.time}・${b.people} 位`),
              h('p', {}, [b.name, b.phone, b.note].filter(Boolean).join('｜')),
              done,
            );
          })
        : [h('p', { class: 'muted' }, '目前沒有待處理的預約。')]),
    );
  call('booking_list')
    .then((r) => draw(r.bookings))
    .catch(() => list.replaceChildren(h('p', { class: 'muted' }, '預約清單暫時讀不到，請重新整理。')));
  return [
    h('section', { class: 'card' }, h('h3', {}, '📅 預約清單'), h('p', { class: 'muted' }, '顧客送出的預約。聯絡並確認後按「已處理」。'), list),
    h(
      'section',
      { class: 'card' },
      h('h3', {}, '📝 預約表單設定'),
      h('div', { class: 'bc-form' }, title, note),
      h('label', { class: 'row' }, phone, ' 電話必填'),
      keep,
    ),
  ];
}
