// A menu cell that opens a page of its own can hold a one-page website, written as a small
// markup in the cell's content (the 設計中心's AI writes it; see PAGE_INSTRUCTIONS on Aprico):
//   # 標題            headline (first line: this is what makes the content a page)
//   副標              a plain line right after the headline
//   ![主視覺](name)   a picture slot; `name` is a file in the owner's bucket, empty = not chosen
//   ## 小標           a section
//   - 重點｜說明      a feature point
//   Q：… / A：…       a question and its answer
//   [文字](https://…) a button (https or tel only)
// Pure: used by the page (liff/page.js), the 設計中心 and, as a copy of PIC, the server.
export const PIC = /^!\[([^\]\n]*)\]\(([^)\s]*)\)\s*$/;
const FILE = /^[a-f0-9]{16}\.jpg$/;
const LINK = /^\[([^\]\n]{1,30})\]\(((?:https:\/\/|tel:)[^)\s]{1,300})\)\s*$/;

export const isPage = (content) =>
  typeof content === 'string' && /^#\s+\S/.test(content.trimStart());

/** content → { title, sub, hero, sections: [{ title, items }] }; items are typed blocks. */
export function parsePage(content) {
  const page = { title: '', sub: '', hero: null, sections: [] };
  if (!isPage(content)) return page;
  let section = null,
    pic = 0,
    first = true;
  const into = () => section ?? (page.sections.push((section = { title: '', items: [] })), section);
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    let m;
    if (first) {
      page.title = line.replace(/^#\s+/, '').slice(0, 60);
      first = false;
    } else if (/^##\s+/.test(line))
      page.sections.push((section = { title: line.replace(/^##\s+/, '').slice(0, 40), items: [] }));
    else if ((m = PIC.exec(line))) {
      const slot = {
        type: 'pic',
        index: pic++,
        alt: m[1].slice(0, 30),
        name: FILE.test(m[2]) ? m[2] : '',
      };
      if (!section && !page.hero) page.hero = slot;
      else into().items.push(slot);
    } else if ((m = LINK.exec(line))) into().items.push({ type: 'button', label: m[1], url: m[2] });
    else if (/^[-・•]\s*/.test(line)) {
      const [head, ...rest] = line.replace(/^[-・•]\s*/, '').split(/[｜|]/);
      into().items.push({ type: 'point', title: head.trim(), text: rest.join('｜').trim() });
    } else if (/^Q[：:]/i.test(line))
      into().items.push({ type: 'qa', q: line.replace(/^Q[：:]\s*/i, ''), a: '' });
    else if (/^A[：:]/i.test(line)) {
      const last = section?.items.at(-1);
      if (last?.type === 'qa' && !last.a) last.a = line.replace(/^A[：:]\s*/i, '');
      else into().items.push({ type: 'text', text: line });
    } else if (!section && !page.sub && !page.sections.length) page.sub = line.slice(0, 120);
    else into().items.push({ type: 'text', text: line });
  }
  return page;
}

/** Every picture slot in order: [{ index, alt, name }]. */
export function pageSlots(content) {
  if (!isPage(content)) return [];
  const out = [];
  for (const raw of content.split('\n')) {
    const m = PIC.exec(raw.trim());
    if (m) out.push({ index: out.length, alt: m[1], name: FILE.test(m[2]) ? m[2] : '' });
  }
  return out;
}

/** The content with picture slot `index` set to `name` ('' empties it). */
export function setSlot(content, index, name) {
  let i = -1;
  return content
    .split('\n')
    .map((raw) => {
      const m = PIC.exec(raw.trim());
      if (!m) return raw;
      i++;
      return i === index ? `![${m[1]}](${FILE.test(name) ? name : ''})` : raw;
    })
    .join('\n');
}
