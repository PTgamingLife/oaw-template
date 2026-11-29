import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore: plain browser module
import { isPage, pageSlots, parsePage, setSlot } from '../liff/page-model.js';
import { keepPagePics, pagePics } from '../template/supabase/functions/_shared/design-model.ts';
import { validateConfig } from '../template/supabase/functions/_shared/logic.ts';

const A = 'aaaaaaaaaaaaaaaa.jpg',
  B = 'bbbbbbbbbbbbbbbb.jpg';
const PAGE = `# 小美甜點工作室
每日現做的手作甜點
![主視覺](${A})
## 我們的特色
- 天然食材｜不加人工香料
- 每日限量
## 關於我們
從一個小烤箱開始。
![工作室]()
## 常見問題
Q：可以預訂嗎？
A：三天前私訊即可。
[立即預約](https://example.com/book)
[壞連結](javascript:alert(1))`;

test('a page is read into a headline, a top picture and typed sections', () => {
  assert.equal(isPage(PAGE), true);
  assert.equal(isPage('一般的文字內容'), false);
  const p = parsePage(PAGE);
  assert.equal(p.title, '小美甜點工作室');
  assert.equal(p.sub, '每日現做的手作甜點');
  assert.deepEqual(p.hero, { type: 'pic', index: 0, alt: '主視覺', name: A });
  assert.deepEqual(
    p.sections.map((s: any) => s.title),
    ['我們的特色', '關於我們', '常見問題'],
  );
  assert.deepEqual(p.sections[0].items, [
    { type: 'point', title: '天然食材', text: '不加人工香料' },
    { type: 'point', title: '每日限量', text: '' },
  ]);
  assert.deepEqual(p.sections[1].items[1], { type: 'pic', index: 1, alt: '工作室', name: '' });
  const faq = p.sections[2].items;
  assert.deepEqual(faq[0], { type: 'qa', q: '可以預訂嗎？', a: '三天前私訊即可。' });
  assert.deepEqual(faq[1], { type: 'button', label: '立即預約', url: 'https://example.com/book' });
  // Anything that is not https or tel stays plain text, never a link.
  assert.equal(faq[2].type, 'text');
});

test('picture slots are listed and filled by position; only stored file names are accepted', () => {
  assert.deepEqual(
    pageSlots(PAGE).map((s: any) => s.name),
    [A, ''],
  );
  const filled = setSlot(PAGE, 1, B);
  assert.deepEqual(
    pageSlots(filled).map((s: any) => s.name),
    [A, B],
  );
  assert.deepEqual(
    pageSlots(setSlot(PAGE, 0, 'https://evil/x.jpg')).map((s: any) => s.name),
    ['', ''],
  );
  assert.deepEqual(pageSlots('![x](../../etc/passwd)'), []);
});

test('the AI never chooses pictures: slots keep the draft pictures, by name then by position', () => {
  const ai = PAGE.replace(`(${A})`, '(cccccccccccccccc.jpg)').replace(
    '![工作室]()',
    `![工作室](${B})`,
  );
  assert.deepEqual(pagePics(keepPagePics(ai, PAGE)), [A]);
  // The AI moved the sections around: the picture follows its label.
  const moved = `# 新標題\n![工作室]()\n## 段落\n![主視覺]()`;
  assert.equal(keepPagePics(moved, PAGE), `# 新標題\n![工作室]()\n## 段落\n![主視覺](${A})`);
  // Not a page any more: nothing to keep.
  assert.equal(keepPagePics('純文字', PAGE), '純文字');
});

test('a cell that opens a page can hold 2000 characters; other cells stay at 1000', () => {
  const cell = (action: string, n: number) => ({
    label: 'x',
    action,
    content: 'a'.repeat(n),
    format: 'text',
  });
  const config = (c: any) => ({
    oaName: 'x',
    grid: 4,
    theme: 0,
    welcome: '',
    failure: '',
    secretary: true,
    cells: [c, ...Array(7).fill(cell('message', 0))],
  });
  assert.equal(validateConfig(config(cell('full', 2000))).cells[0].content.length, 2000);
  assert.throws(() => validateConfig(config(cell('full', 2001))));
  assert.throws(() => validateConfig(config(cell('message', 1001))));
});
