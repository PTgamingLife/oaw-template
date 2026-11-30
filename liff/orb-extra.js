// Parts of the orb page that are not the plane itself: the piece catalogue with its plain-word
// explanations, the tray (顯示介面 / 運行拼圖 / 秘書性格), adding a group, and 調整設定.
export const TYPES = {
  record: ['記錄整理', '例如：記下跟行程有關的內容，做成行事曆，每晚十點整理', '希望 AI 秘書記下對話裡的什麼重點、整理時怎麼分類、每晚幾點整理（沒說就是晚上 9 點）。有這片拼圖，秘書才會記下內容並在每晚整理。'],
  // Pieces saved before 記錄 and 整理分類 became one are shown under this name until the server folds them.
  organize: ['整理分類', '', ''],
  command: ['指令', '例如：說「秘書」就執行後面交辦的事', '你叫秘書做事的口令，說了馬上執行。例如：「秘書幫我⋯⋯」就會幫你馬上執行後面交辦的事項。只說指令，會直接顯示這顆光球的介面。'],
  push: ['定時提醒', '例如：每天早上 07:00 提醒我今天的行程', '在什麼時間，推播什麼特定內容。可以是一句固定的話（例如：每天早上八點提醒我喝水），或是記下來的資料（例如：每天早上提醒我今天的行程、待辦事項）。'],
  stats: ['統計', '例如：統計便當，每天 11:00 截止，每人以最後一次為準', '統計對話中的事件或數量，比如今天大家訂的便當清單數量。也可以請 AI 估算數值，比如每個人飲食的熱量（估算值僅供參考）。（只能用在群組）'],
  announce: ['公告', '例如：我說「發到群組：…」就發到這個群組', '從主對話要求秘書，把訊息發送到這個群組。（只能用在群組）'],
  answer: ['回答', '例如：這個對話裡的訊息都要回覆', '任何訊息 AI 都會回覆，但很消耗用量。只是日常交辦、沒有問問題時，會用最少的字數回答；和秘書性格有衝突的地方，以秘書性格設定為主。'],
  study: ['學習', '例如：每晚九點考我上傳的資料，隔天早上七點半複習', '把教材變成每天的小考。在聊天室輸入「學習資料」再傳 .txt 或 Word 檔，秘書會一次出好 1 到 5 天的選擇題；每晚考當天的題目，隔天早上複習答錯的。只有出題那一次會用到 AI 額度。（只能用在個人對話）'],
  divine: ['卜卦', '例如：我說「卜卦」就給我今天的一卦', '每天一卦（三錢法・周易 64 卦）。在聊天室說「卜卦」，打開頁面點 6 次龜殼成卦，顯示卦辭、變爻和白話說明。不會用到 AI 額度。（只能用在個人對話）'],
};
export const FACES = {
  calendar: ['行事曆', '月曆，點日期看當天的行程。', { month: '月曆' }],
  stats: ['統計圖表', '數量或金額的圖表。', { rank: '數量排行', detail: '每人明細', trend: '每日趨勢', total: '金額合計' }],
  notes: ['備註記事', '清單、待辦或筆記。', { list: '條列清單', todo: '待辦勾選', wall: '卡片牆', timeline: '時間軸' }],
};
export const faceLabel = (o) => (o.face ? `${FACES[o.face][0]}・${FACES[o.face][2][o.template] ?? ''}` : '未設定介面');

/** Fire `onHold` after a long press; a quick tap still reaches the click handler. */
export function hold(el, onHold) {
  let timer = 0,
    held = false;
  el.addEventListener('pointerdown', () => {
    held = false;
    timer = setTimeout(() => ((held = true), onHold()), 550);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, () => clearTimeout(timer));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return () => held;
}

/**
 * The tray under the plane. `ui` = { h, sheet, notice, server }, `cur` = the orb being edited,
 * `state` = the page state, `on` = { add(type), change() }.
 */
export function tray(ui, cur, state, on) {
  const { h, sheet, notice } = ui;
  const box = h('div', { class: 'tray' });
  const pick = h(
    'select',
    { id: 'tray-kind', 'aria-label': '拼圖分類' },
    h('option', { value: 'run' }, '運行拼圖'),
    h('option', { value: 'face' }, '顯示介面'),
    h('option', { value: 'persona' }, '秘書性格'),
  );
  pick.value = tray.kind ?? 'run';
  const body = h('div', {});
  const draw = () => {
    tray.kind = pick.value;
    if (pick.value === 'run') {
      const row = h('div', { class: 'row' });
      for (const [type, [name, , help]] of Object.entries(TYPES)) {
        if (!help) continue; // a piece type that can no longer be placed
        const b = h('button', { class: `piece s-${type}`, type: 'button' }, name);
        const held = hold(b, () => notice(`「${name}」是什麼`, help));
        b.addEventListener('click', () => !held() && on.add(type));
        row.append(b);
      }
      const tpl = h('button', { class: 'btn3d ghost small', id: 'tpl-open', type: 'button' }, '📋 從模板開始');
      tpl.addEventListener('click', () => templateSheet(ui, cur, state, on.placed));
      return body.replaceChildren(h('p', {}, '點拼圖放到上面的平面；長按拼圖看說明。不知道怎麼拼，可以先選一個模板再改。'), row, tpl);
    }
    if (pick.value === 'face') {
      const row = h('div', { class: 'faces' });
      for (const [face, [name, about]] of Object.entries(FACES)) {
        const b = h('button', { class: 'face' + (cur.face === face ? ' on' : ''), type: 'button', 'aria-pressed': String(cur.face === face) }, h('b', {}, name), h('small', {}, about));
        b.addEventListener('click', () => {
          cur.face = cur.face === face ? '' : face;
          cur.template = cur.face ? Object.keys(FACES[face][2])[0] : '';
          on.change();
          draw();
        });
        row.append(b);
      }
      return body.replaceChildren(
        h('p', {}, '每顆光球選一個。它決定在 LINE 選單按下這顆光球後，會打開什麼頁面；版型由 AI 依拼圖內容挑選。'),
        row,
        h('a', { class: 'btn3d ghost small', href: 'templates.html' }, '範例'),
      );
    }
    const own = Boolean(cur.persona);
    const text = cur.persona || state.persona.shared || state.persona.default;
    const edit = h('button', { class: 'btn3d small', type: 'button' }, '編輯');
    edit.addEventListener('click', () => {
      const ta = h('textarea', { id: 'persona-text', rows: '9', maxlength: '800' });
      ta.value = text;
      const save = async (onlyHere) => {
        const v = ta.value.trim();
        if (!v) return;
        if (onlyHere) (cur.persona = v), on.change();
        else {
          if (!(await ui.server('orb_persona', { text: v }, '儲存中…'))) return;
          if (cur.persona) (cur.persona = ''), on.change();
        }
        draw();
      };
      sheet('秘書性格', '調整講話的方式、習慣和限制。最多 800 字。', [
        ['全部光球都用', () => save(false)],
        ['只用在這顆光球', () => save(true), 'ghost'],
        ['取消', null, 'ghost'],
      ], [ta]);
    });
    const reset = h('button', { class: 'btn3d ghost small', type: 'button' }, '回到預設');
    reset.addEventListener('click', async () => {
      if (own) (cur.persona = ''), on.change();
      else if (!(await ui.server('orb_persona', { text: null }, '還原中…'))) return;
      draw();
    });
    const source = own ? '這顆光球自己的設定' : state.persona.shared ? '你修改過的共用設定' : '預設（版本更新時會跟著更新）';
    body.replaceChildren(
      h('p', {}, `目前使用：${source}`),
      h('div', { class: 'persona' }, text),
      h('div', { class: 'tools' }, edit, own || state.persona.shared ? reset : null),
    );
  };
  pick.addEventListener('change', draw);
  box.append(h('label', { class: 'target' }, '分類', pick), body);
  draw();
  return box;
}

/** LINE has no join-by-link for official accounts: a member has to invite it into the group. */
export function addGroupHelp(ui, basicId, refresh) {
  const { h, sheet } = ui;
  const pic = (name, alt) => h('img', { src: `assets/help/${name}.jpg`, alt, loading: 'lazy' });
  const steps = [
    ['到 LINE 官方帳號管理後台的「設定 → 帳號」，把「加入群組或多人聊天室」設成「允許」。', pic('group-allow', '功能切換裡的「加入群組或多人聊天室」設為允許')],
    [`在要加入的群組裡按「邀請」，選這個官方帳號${basicId ? `（${basicId}）` : ''}。`],
    ['官方帳號進群後，由你本人在群組裡說一句「綁定」，秘書會回覆「已綁定這個群組」。', pic('group-bind', '在群組裡傳「綁定」')],
    ['按下面的「我綁定好了」，對話對象就會出現那個群組。'],
  ];
  sheet('新增群組', '官方帳號沒有辦法用連結自己加入群組，要由群組成員邀請它。', [['我綁定好了', refresh], ['先不用', null, 'ghost']], [h('ol', { class: 'steps' }, steps.map((t) => h('li', {}, t)))], true);
}

/**
 * 五步檢查表, shown after 確認: what the whole orb will do, step by step (written by the server from
 * the settings), then questions about what looks missing. `act` = { start(), answer(hint, text),
 * accept(suggestion) }. Nothing is lit until the owner presses the first button.
 */
export function stepsSheet(ui, cur, r, act) {
  const { h, sheet } = ui;
  const cannot = /做不到/.test(r.note || '');
  const close = (el) => el.closest('.scrim')?.remove();
  const steps = h(
    'ol',
    { class: 'steps5' },
    (r.steps ?? []).map((s) => h('li', {}, h('b', {}, s.title), h('ul', {}, s.lines.map((l) => h('li', {}, l))))),
  );
  const asks = (r.hints ?? []).map((hint) => {
    const input = h('input', { class: 'late', maxlength: '120', placeholder: hint.example, 'aria-label': hint.ask }); // not focused on open: the steps are read first
    const go = h('button', { class: 'btn3d small', type: 'button' }, '補上');
    go.addEventListener('click', () => input.value.trim() && (close(go), act.answer(hint, input.value.trim())));
    return h('div', { class: 'hint' }, h('p', {}, hint.ask), h('div', { class: 'hint-row' }, input, go));
  });
  const ideas = (r.proposal?.suggest ?? []).map((sug) => {
    const go = h('button', { class: 'btn3d small', type: 'button' }, '加上');
    go.addEventListener('click', () => (close(go), act.accept(sug)));
    return h('div', { class: 'hint' }, h('p', {}, `AI 建議加一片「${TYPES[sug.type][0]}」：${sug.text}`), h('div', { class: 'hint-row' }, go));
  });
  const more = asks.length + ideas.length;
  sheet(
    cannot ? '整理好了，但有做不到的部分' : '請確認這五步',
    cannot ? null : '這是這顆光球會做的事，由設定直接整理出來。每一步都對了再啟動。',
    [
      [cur.on ? '都正確，更新光球' : '都正確，啟動光球', act.start],
      ['再調整', null, 'ghost'],
    ],
    [
      cannot ? h('div', { class: 'issue' }, r.note) : null,
      steps,
      !cannot && r.note ? h('p', { class: 'ai-note' }, r.note) : null,
      more ? h('p', { class: 'hint-title' }, '要不要補上？（不補也可以啟動）') : null,
      ...asks,
      ...ideas,
    ],
    true,
  );
}

/**
 * 模板: ready-made sets of pieces (from the server). Picking one replaces what is on the orb,
 * after asking when the orb is not empty. The pieces arrive with their settings, so no AI is used.
 */
export function templateSheet(ui, cur, state, placed) {
  const { h, sheet, server } = ui;
  const place = async (t) => {
    if (!(await server('orb_template', { slot: cur.slot, id: t.id }, '放上拼圖…'))) return;
    placed(t);
  };
  const list = h(
    'div',
    { class: 'tpls' },
    (state.templates ?? []).map((t) => {
      const b = h(
        'button',
        { class: 'tpl', type: 'button' },
        h('b', {}, t.name, h('i', {}, t.where === 'me' ? '個人對話' : '群組')),
        h('small', {}, t.blurb),
        h('span', {}, t.pieces.map((p) => TYPES[p.type][0]).join('・')),
      );
      b.addEventListener('click', () => {
        b.closest('.scrim')?.remove();
        if (!cur.pieces.length) return place(t);
        sheet(`換成「${t.name}」？`, '這顆光球目前的拼圖會被模板取代，光球會先關閉，等你看過再啟動。', [['取代', () => place(t)], ['取消', null, 'ghost']], [], true);
      });
      return b;
    }),
  );
  sheet('從模板開始', '選一個最接近的，放好之後每片拼圖都可以再改。模板本身不用 AI 額度。', [['取消', null, 'ghost']], [list]);
}

/**
 * 對話對象: an orb may serve several conversations, and a conversation may have several orbs.
 * `changed()` marks the orb edited; `refresh()` reads the group list again.
 */
export function targetPicker(ui, cur, state, targets, changed, refresh) {
  const { h, sheet } = ui;
  const btn = h('button', { id: 'orb-target', type: 'button', 'aria-haspopup': 'dialog' });
  const draw = () => (btn.textContent = cur.targets.map((id) => targets().find((t) => t.id === id)?.name).filter(Boolean).join('、') || '請選擇…');
  const open = () => {
    const list = h(
      'div',
      { class: 'checks' },
      targets().map((t) => {
        const others = state.orbs.filter((o) => o.slot !== cur.slot && o.slot <= 3 && (o.targets ?? [o.target]).includes(t.id)).map((o) => o.name);
        const box = h('input', { type: 'checkbox', value: t.id });
        box.checked = cur.targets.includes(t.id);
        return h('label', {}, box, h('span', {}, t.name, others.length ? h('small', {}, `${others.join('、')}也在這個對話`) : null));
      }),
    );
    sheet('對話對象（可複選）', '這顆光球的拼圖會在每個勾選的對話運作。「統計」「公告」只在群組運作；「學習」「卜卦」只在個人對話運作。', [
      ['好了', () => {
        cur.targets = [...list.querySelectorAll('input:checked')].map((i) => i.value);
        cur.target = cur.targets[0] ?? '';
        changed();
        draw();
      }],
      ['＋ 新增群組', () => addGroupHelp(ui, window.OAW?.basicId, async () => (await refresh()) && open()), 'ghost'],
      ['取消', null, 'ghost'],
    ], [list]);
  };
  btn.addEventListener('click', open);
  draw();
  return btn;
}

/** Long-press on an orb: say in plain words what it should do, or switch it on and off. */
export function adjustSheet(ui, o, act) {
  const { h, sheet } = ui;
  const ready = o.pieces.length && (o.targets?.length || o.target) && o.pieces.every((p) => p.params);
  const ta = h('textarea', {
    id: 'adjust-text',
    rows: '3',
    maxlength: '300',
    placeholder: ready ? '例如：改成每天晚上八點提醒／統計改成看每個人點了什麼' : '例如：幫我統計午餐群每天的便當，十一點截止',
  });
  sheet(
    `${ready ? '調整' : '設定'}「${o.name}」`,
    ready
      ? `顯示介面：${faceLabel(o)}。直接用說的告訴秘書想怎麼調整；版型只能在範例裡的幾種之間換，想要其他形式請聯絡服務人員。`
      : '直接用說的告訴秘書，這顆光球要幫你做什麼。秘書會建議需要的拼圖，你同意後才會放上去。也可以自己點進去放拼圖。',
    [
      [ready ? '送出調整' : '請秘書建議', () => ta.value.trim() && (ready ? act.tune : act.plan)(ta.value.trim())],
      o.on ? ['關閉光球', () => act.toggle(false), 'ghost'] : ready ? ['開啟光球', () => act.toggle(true), 'ghost'] : ['自己設定', act.open, 'ghost'],
      ['取消', null, 'ghost'],
    ],
    [ta],
  );
}

/** Show what the AI proposes to add or remove. Nothing changes until the owner agrees. */
export function planSheet(ui, o, plan, note, act) {
  const { h, sheet } = ui;
  const rows = [
    plan.face ? h('li', {}, h('b', {}, '顯示介面'), `：${FACES[plan.face][0]}`) : null,
    ...plan.suggest.map((s) => h('li', {}, h('b', {}, `新增「${TYPES[s.type][0]}」`), `：${s.text}`)),
    ...plan.drop.map((id) => {
      const p = o.pieces.find((x) => x.id === id);
      return p ? h('li', {}, h('b', {}, `拿掉「${TYPES[p.type][0]}」`), p.text ? `：${p.text}` : '') : null;
    }),
  ].filter(Boolean);
  sheet(
    '秘書的建議',
    note || null,
    [
      ['同意，幫我設定', act.agree],
      ['再改一下', act.again, 'ghost'],
      ['取消', null, 'ghost'],
    ],
    [h('ul', { class: 'plan' }, rows), h('p', {}, '同意後會把拼圖放好，但光球先不會開啟，你看過再開。')],
    true,
  );
}

/**
 * 「會做」 for one piece: what its settings really do (from the server, not the wording).
 * A piece that was just added or edited has no settings yet, so it says what to do next.
 */
export function realLine(h, p, real = {}) {
  if (!p.text) return null;
  const text = p.params ? real[p.id] : '';
  return h('small', { class: 'real' }, text ? `會做：${text}` : '按右上角「確認」後，AI 會把這句話變成設定，這裡會顯示會做的事。');
}

/** What one orb does now, as a list: each piece with the sentence that describes it. */
export function doesList(h, orb, real = {}) {
  const rows = orb.pieces.map((p) => h('li', { class: p.params ? '' : 'todo' }, h('b', {}, TYPES[p.type][0]), p.text ? `：${p.text}` : '：還沒有設定內容', realLine(h, p, real)));
  return rows.length ? h('ul', {}, rows) : h('p', {}, '還沒有拼圖。');
}

/** Home page: every lit orb with what it does, so the owner need not open each one. */
export function doingCard(h, orbs, targetName, real) {
  const lit = orbs.filter((o) => o.on && o.pieces.length);
  if (!lit.length) return null;
  // Folded by default: the list is long, and the orbs and the mascot come first.
  return h(
    'details',
    { class: 'doing' },
    h('summary', { class: 'doing-title' }, `目前開啟的功能（${lit.length} 顆光球）`),
    lit.map((o) => h('div', { class: 'doing-orb' }, h('b', {}, `${o.name}・${targetName(o) || '未指定對話'}`), doesList(h, o, real?.[o.slot]))),
  );
}
