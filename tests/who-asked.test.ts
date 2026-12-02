import { test } from 'node:test';
import assert from 'node:assert/strict';
import { namesOf, notesWho, speakerLabels, stampTodos } from '../template/supabase/functions/_shared/who-asked.ts';
import { digestRows } from '../template/supabase/functions/_shared/digest.ts';
import { cleanFeatures, compile } from '../template/supabase/functions/_shared/feature-model.ts';
import { cleanOrb } from '../template/supabase/functions/_shared/orb-model.ts';

test('誰交辦的: speakers go to the AI as labels; names come back onto the to-dos afterwards', async () => {
  const msgs = [{ is_owner: false, sender: 'Uaaa' }, { is_owner: true, sender: 'Uowner' }, { is_owner: false, sender: 'Uaaa' }, { is_owner: false, sender: 'Ubbb' }, { is_owner: false, sender: null }];
  const labels = speakerLabels(msgs);
  assert.deepEqual([...labels], [['Uaaa', 'M1'], ['Uowner', 'M2'], ['Ubbb', 'M3']]);
  const digest = { todos: [{ text: '幫忙影印 20 份', by: 'M1' }, { text: '買咖啡', by: 'M2' }, { text: '訂會議室', by: '' }, { text: '寄樣品', by: 'M3' }] };
  // Only the people who asked for something are looked up; the owner is 主人; a failed lookup leaves the note empty.
  const asked: string[] = [];
  const names = await namesOf(async (path) => (asked.push(path), path.endsWith('Uaaa') ? { displayName: ' 小美 ' } : Promise.reject(Error('x'))), 'C1', labels, 'Uowner', digest);
  assert.deepEqual(asked, ['/v2/bot/group/C1/member/Uaaa', '/v2/bot/group/C1/member/Ubbb']);
  const rows = digestRows(stampTodos(digest, names), 'C1');
  assert.deepEqual(rows.map((r) => [r.title, r.note]), [['幫忙影印 20 份', '小美交辦'], ['買咖啡', '主人交辦'], ['訂會議室', ''], ['寄樣品', '']]);
});

test('it only happens for a group whose 待辦清單 has the switch on', () => {
  const orb = (cfg: object) => {
    const features = cleanFeatures([{ key: 'todo', cfg }]);
    return cleanOrb({ name: 'x', on: true, targets: ['C1'], features, pieces: compile(features), links: [] }, 1, ['C1']);
  };
  assert.equal(notesWho([orb({})], 'C1'), true);
  assert.equal(notesWho([orb({ who: false })], 'C1'), false);
  assert.equal(notesWho([orb({})], 'C2'), false);
  assert.equal(notesWho([{ ...orb({}), on: false }], 'C1'), false);
});
