// 記憶 (更多設定): four topics the secretary keeps lasting facts for. 主人 is fixed; the owner
// names three more. Facts arrive from organising; here the owner renames topics, answers what
// is waiting (記住 / 不要) and removes what should be forgotten. Not tied to any orb.
export function memoryCard(h, call, securityMessage) {
  if (!document.getElementById('memory-css')) document.head.append(h('link', { id: 'memory-css', rel: 'stylesheet', href: 'memory.css' }));
  const out = h('div', {}, h('p', { class: 'muted' }, '讀取中…'));
  const section = h(
    'section',
    { class: 'card memory' },
    h('h3', {}, '🧠 記憶'),
    h('p', { class: 'muted' }, '秘書會長期記住四類事情：「主人」加上你取名的三個主題（例如 電玩、美食、兒童運動公園）。每次整理時挑出來，每類最多 30 條。你自己說的直接記；別人說的、或比較私人的，會先問你。密碼、身分證、帳號卡號不會記。只有你在個人對話問秘書時才會用到，群組裡不會。'),
    out,
  );
  const run = async (action, extra, msg) => {
    try {
      return await call(action, extra);
    } catch (e) {
      if (msg) msg.textContent = e.message === 'pin_cancelled' ? '' : e.message === 'full' ? '這個主題已經記滿，請先刪掉一條。' : securityMessage(e.message);
      return null;
    }
  };
  const show = (data, note = '') => {
    const msg = h('p', { class: note.startsWith('✓') ? 'muted' : 'error' }, note);
    const inputs = [0, 1, 2].map((i) => h('input', { type: 'text', maxlength: '12', value: data.topics[i] ?? '', placeholder: `主題 ${i + 1}`, 'aria-label': `主題 ${i + 1}` }));
    const save = h('button', { class: 'btn primary', type: 'button' }, '儲存主題');
    save.addEventListener('click', async () => {
      const topics = inputs.map((i) => i.value.trim());
      let r = await run('memory_topics', { topics }, msg);
      if (r?.needConfirm) {
        const lost = r.needConfirm.map((t) => `「${t.name}」的 ${t.count} 條記憶`).join('、');
        if (!confirm(`換掉主題會刪除${lost}，確定嗎？`)) return;
        r = await run('memory_topics', { topics, confirm: true }, msg);
      }
      if (r) show(r, '✓ 已儲存');
    });
    const asks = data.asks.map((a) => {
      const btn = (label, yes) => {
        const b = h('button', { class: yes ? 'btn primary' : 'btn', type: 'button' }, label);
        b.addEventListener('click', async () => {
          const r = await run('memory_answer', { id: a.id, yes }, msg);
          if (r) show(r, yes ? '✓ 記住了' : '✓ 不記這件事');
        });
        return b;
      };
      return h('div', { class: 'memory-ask' }, h('p', {}, `【${a.topic}】${a.text}`), h('p', { class: 'muted' }, a.why === 'sensitive' ? '比較私人' : '別人說的'), h('div', { class: 'memory-btns' }, btn('記住', true), btn('不要', false)));
    });
    const slots = data.slots.map((s, slot) =>
      !s.name
        ? null
        : h(
            'details',
            { class: 'memory-slot' },
            h('summary', {}, `${s.name}（${s.items.length}/${data.max}）`),
            s.items.length
              ? s.items.map((text, n) => {
                  const del = h('button', { class: 'memory-del', type: 'button', 'aria-label': `忘記：${text}` }, '✕');
                  del.addEventListener('click', async () => {
                    if (!confirm(`要忘記「${text}」嗎？`)) return;
                    const r = await run('memory_forget', { slot, n: n + 1 }, msg);
                    if (r) show(r, '✓ 已忘記');
                  });
                  return h('div', { class: 'memory-item' }, h('span', {}, text), del);
                })
              : h('p', { class: 'muted' }, '還沒有。整理後會慢慢出現。'),
          ),
    );
    out.replaceChildren(
      ...[
        h('div', { class: 'memory-topics' }, h('input', { type: 'text', value: '主人', disabled: '', 'aria-label': '固定主題' }), ...inputs),
        save,
        msg,
        asks.length ? h('h4', {}, `等你決定（${asks.length}）`) : null,
        ...asks,
        ...slots,
      ].filter(Boolean),
    );
  };
  call('memory_get')
    .then((r) => show(r))
    .catch(() => section.remove()); // an older backend has no memory yet
  return section;
}
