// 設計中心: the preview of a cell that is a one-page website, and its picture slots. Each slot
// offers 上傳照片 or AI 生成; the picture lands in the draft, nothing is live until 發布.
import { isPage, parsePage, setSlot } from './page-model.js';
import { loadPageCss, pageNode } from './page.js';

const IMAGE_ERRORS = {
  points_insufficient: '本月 AI 額度不夠生成圖片了，可以改用「上傳照片」，或先加值。',
  image_limit: '這個月的 AI 生成張數已經用完（每月 10 張），可以改用「上傳照片」。',
  image_refused: '這個畫面沒辦法生成，請換個描述再試，或改用「上傳照片」。這次沒有扣額度。',
  image_failed: '圖片這次沒有生成成功，請稍後再試。',
  rate_limited: '操作太頻繁了，請一分鐘後再試。',
};

/**
 * t: { h, call, say, log, input, draft(), change(edit, text), busy(on), store(blob) → name,
 *      pickFile(then), src(name), colours() }.
 */
export function pageTools(t) {
  const { h } = t;
  loadPageCss(h);
  const cellOf = (i) => t.draft().cells[i];
  const put = (i, slot, name, text) =>
    t.change(() => (cellOf(i).content = setSlot(cellOf(i).content, slot, name)), text);

  /** What the picture is about: the headline for the top one, else its section's words. */
  function about(i, pic, section) {
    const page = parsePage(cellOf(i).content);
    if (!section) return { kind: 'hero', title: page.title, text: page.sub };
    const words = section.items.map((it) => it.text || it.title || it.q || '').filter(Boolean);
    return {
      kind: 'section',
      title: section.title || page.title,
      text: words.join(' ').slice(0, 400),
    };
  }

  async function generate(i, pic, section, wish) {
    t.busy(true);
    const wait = h(
      'div',
      { class: 'm ai wait' },
      'AI 生成圖片中，大約需要 1 分鐘，請不要關掉這一頁…',
    );
    t.log.append(wait);
    t.log.scrollTop = t.log.scrollHeight;
    try {
      const r = await t.call('design_image', { ...about(i, pic, section), wish });
      const blob = await (await fetch(`data:image/jpeg;base64,${r.image}`)).blob();
      const name = await t.store(blob);
      wait.remove();
      t.busy(false);
      put(
        i,
        pic.index,
        name,
        `圖片生成好了，已經放上去。本月還可以再生成 ${r.left} 張；不滿意可以按「重新生成」或改用上傳。`,
      );
    } catch (e) {
      wait.remove();
      t.busy(false);
      t.say(IMAGE_ERRORS[e.message] ?? IMAGE_ERRORS.image_failed, 'ai warn');
    }
  }

  /** Before spending quota: say what it costs and how many are left, then wait for a yes. */
  async function ask(i, pic, section) {
    let info;
    try {
      info = await t.call('design_image', { check: true });
    } catch (e) {
      return t.say(IMAGE_ERRORS[e.message] ?? IMAGE_ERRORS.image_failed, 'ai warn');
    }
    if (!info.left) return t.say(IMAGE_ERRORS.image_limit, 'ai warn');
    const box = h(
      'div',
      { class: 'm ai' },
      `AI 會依這一段的內容生成一張高畫質圖片，大約使用本月額度的 ${info.percent}%。本月還可以生成 ${info.left} 張（每月 ${info.monthly} 張）。想指定畫面，先在下面的輸入框寫好（例如「木質桌面上的手沖咖啡」）再按開始。`,
    );
    const row = h('div', { class: 'd-where' });
    const go = h('button', { class: 'chip', type: 'button' }, '開始生成');
    const no = h('button', { class: 'chip', type: 'button' }, '先不要');
    go.addEventListener('click', () => {
      const wish = t.input.value.trim().slice(0, 120);
      t.input.value = '';
      row.remove();
      generate(i, pic, section, wish);
    });
    no.addEventListener('click', () => box.remove());
    row.append(go, no);
    box.append(row);
    t.log.append(box);
    t.log.scrollTop = t.log.scrollHeight;
  }

  /** The page of cell `i` as it will look, with the buttons on every picture slot. */
  function preview(i, disabled) {
    const off = disabled ? { disabled: '' } : {};
    const slot = (pic, _kind, section) => {
      const up = h('button', { type: 'button', ...off }, pic.name ? '換照片' : '上傳照片');
      const ai = h(
        'button',
        { class: 'ai', type: 'button', ...off },
        pic.name ? '重新生成' : 'AI 生成',
      );
      up.addEventListener('click', () =>
        t.pickFile((name) => put(i, pic.index, name, '照片放上去了。')),
      );
      ai.addEventListener('click', () => ask(i, pic, section));
      const row = h('div', { class: 'pg-slot' }, up, ai);
      if (pic.name) {
        const off2 = h('button', { type: 'button', ...off }, '拿掉');
        off2.addEventListener('click', () => put(i, pic.index, '', '這張圖片拿掉了。'));
        row.append(off2);
      }
      return row;
    };
    return h(
      'div',
      { class: 'd-page' },
      pageNode(h, cellOf(i).content, { colors: t.colours(), slot, src: t.src }),
    );
  }

  return { preview, isPage: (i) => cellOf(i)?.action === 'full' && isPage(cellOf(i).content) };
}
