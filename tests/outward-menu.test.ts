import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSetupMenu,
  OWNER_LAYOUT,
  ownerMenu,
} from '../template/supabase/functions/_shared/outward-menu-model.ts';
import { richMenu, validateConfig } from '../template/supabase/functions/_shared/logic.ts';

const cell = (label = '', action = 'message') => ({
  label,
  action,
  content: label ? 'x' : '',
  format: 'text',
});
const config = validateConfig({
  oaName: '小美甜點',
  grid: 6,
  theme: 0,
  welcome: '',
  failure: 'x',
  secretary: true,
  cells: [
    cell('關於我們'),
    cell('服務項目'),
    cell('聯絡我們'),
    cell('最新消息'),
    cell('小遊戲', 'full'),
    cell(),
    cell(),
    cell(),
  ],
});
const LIFF = 'https://liff.line.me/1-a';

test("the owner's menu: every customer cell, then 設計中心 and 管理頁, all inside the picture", () => {
  const main = richMenu(config, 'px', LIFF);
  const menu = ownerMenu(config, 'px', LIFF);
  assert.equal(menu.name, 'px-owner');
  assert.deepEqual(menu.size, { width: 1200, height: 810 });
  assert.equal(menu.areas.length, 8);
  assert.deepEqual(
    menu.areas.slice(0, 6).map((a: any) => a.action),
    main.areas.map((a: any) => a.action),
  );
  assert.deepEqual(
    menu.areas.slice(6).map((a: any) => [a.action.label, a.action.uri]),
    [
      ['設計中心', LIFF + '?view=design'],
      ['管理頁', LIFF + '?view=outward'],
    ],
  );
  for (const { bounds: b } of menu.areas) {
    assert.ok(
      b.x >= 0 && b.y >= 0 && b.x + b.width <= 1200 && b.y + b.height <= 810,
      JSON.stringify(b),
    );
    assert.ok(Number.isInteger(b.x + b.y + b.width + b.height));
  }
  // The customer cells stay above the owner's row.
  assert.ok(
    menu.areas.slice(0, 6).every((a: any) => a.bounds.y + a.bounds.height <= OWNER_LAYOUT.height),
  );
  assert.ok(menu.areas.slice(6).every((a: any) => a.bounds.y === OWNER_LAYOUT.height));
});

test('only a menu made at setup (or none) is replaced the first time', () => {
  assert.equal(isSetupMenu(undefined), true);
  assert.equal(
    isSetupMenu({ areas: [{ action: { type: 'uri', uri: LIFF + '?view=orbs' } }] }),
    true,
  );
  assert.equal(isSetupMenu(richMenu(config, 'px', LIFF)), false);
});
