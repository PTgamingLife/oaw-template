import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFeatures, compile } from '../template/supabase/functions/_shared/feature-model.ts';
import { cleanOrb, menuButtons, orbMenu } from '../template/supabase/functions/_shared/orb-model.ts';

import * as mod from '../template/supabase/functions/_shared/call-name-model.ts';

const orbOf = (slot: number, targets: string[], list: unknown) => {
  const features = cleanFeatures(list);
  return cleanOrb({ name: `光球 ${slot}`, on: true, targets, features, pieces: compile(features), links: [] }, slot, ['C1']);
};

test('叫名字: the buttons are the 指令詞 of that conversation only, 整理 only in the owner\'s chat', () => {
  const mine = orbOf(1, ['me'], [{ key: 'calendar' }, { key: 'money' }, { key: 'divine' }]);
  const group = orbOf(2, ['C1'], [{ key: 'todo' }, { key: 'tally' }]);
  assert.deepEqual(mod.wordsFor([mine, group], 'me', true), ['行事曆', '帳', '卜卦', '整理']);
  assert.deepEqual(mod.wordsFor([mine, group], 'C1', false), ['待辦', '統計']);
  assert.deepEqual(mod.wordsFor([mine], 'C1', false), []);
  const msg = mod.withWords('主人～有什麼好事？', ['行事曆', '帳']);
  assert.deepEqual(msg.quickReply.items.map((i: any) => [i.action.type, i.action.text]), [['message', '行事曆'], ['message', '帳'], ['message', '沒事了']]);
  assert.deepEqual(['光球 2', '光球2', '光球 4', '光球'].map(mod.menuSlot), [2, 2, 0, 0]);
});

test('an orb with no page still has a LINE menu button, which lists its 指令 in the chat', () => {
  const quiet = orbOf(1, ['me'], [{ key: 'remind', cfg: { items: [{ say: '該喝水了', time: '15:00', cheer: '加油，每天喝水皮膚會漂亮！' }, { say: '站起來走走', time: '16:00' }] } }]);
  const paged = orbOf(2, ['me'], [{ key: 'money' }]);
  assert.deepEqual(menuButtons([quiet, paged]), ['指令', '記帳', '']);
  const areas = orbMenu([quiet, paged], 'cafe', 'https://liff.line.me/1-a').areas.map((a: any) => a.action);
  assert.deepEqual(areas[1], { type: 'message', label: '指令', text: '光球 1' });
  assert.equal(areas[2].uri, 'https://liff.line.me/1-a?view=show&slot=2');
  // 收到了: the line written for that reminder, else a plain one made from its words.
  const [a, b] = quiet.pieces;
  const card = mod.remindCard('該喝水了', 1, a.id);
  assert.deepEqual(card.contents.footer.contents[0].action, { type: 'postback', label: '收到了', data: `rem:1:${a.id}`, displayText: '收到了' });
  assert.equal(mod.cheerFor([quiet], `rem:1:${a.id}`), '加油，每天喝水皮膚會漂亮！');
  assert.equal(mod.cheerFor([quiet], `rem:1:${b.id}`), '做得好！「站起來走走」每天都做到，會越來越輕鬆。');
  assert.equal(mod.cheerFor([quiet], 'rem:3:99'), '收到，做得好！');
  assert.equal(mod.cheerFor([quiet], 'other'), null);
});
