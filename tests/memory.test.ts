import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFacts, answer, cleanMemory, dropped, forget, forgetCommand, knownLines, listText, names, recallLines, setTopics, topicsCommand } from '../template/supabase/functions/_shared/memory-model.ts';

const F = (slot: string, text: string, by = 'owner', sensitive = false) => ({ slot, text, by, sensitive });

test('記憶: the owner\'s own facts are kept; what others said or what is sensitive is asked first', () => {
  let m = setTopics(cleanMemory(null), ['電玩', '美食', '兒童運動公園']);
  assert.deepEqual(names(m), ['主人', '電玩', '美食', '兒童運動公園']);
  const r = addFacts(m, [
    F('主人', '大寶的學校是通泉草幼稚園'),
    F('美食', '巷口的拉麵店很好吃'),
    F('美食', '小美說南京東路有一家好吃的鍋貼', 'other'),
    F('主人', '我有高血壓', 'owner', true),
    F('旅遊', '去過京都'), // not one of the topics
    F('主人', '大寶的學校是通泉草幼稚園'), // said twice
  ]);
  m = r.memory;
  assert.equal(r.kept, 2);
  assert.deepEqual(r.asked.map((a) => [a.text, a.why]), [['小美說南京東路有一家好吃的鍋貼', 'other'], ['我有高血壓', 'sensitive']]);
  assert.deepEqual(knownLines(m), ['主人：大寶的學校是通泉草幼稚園', '美食：巷口的拉麵店很好吃']);
  // The same fact again is neither kept twice nor asked twice.
  assert.deepEqual(addFacts(m, [F('主人', '我有高血壓', 'owner', true), F('美食', '巷口的拉麵店很好吃')]).asked, []);
  // 記住 moves it into the memory; 不要 drops it; an old button does nothing.
  let a = answer(m, r.asked[1].id, true);
  assert.equal(a.result, 'kept');
  assert.ok(knownLines(a.memory).includes('主人：我有高血壓'));
  a = answer(a.memory, r.asked[0].id, false);
  assert.equal(a.result, 'dropped');
  assert.equal(a.memory.asks.length, 0);
  assert.equal(answer(a.memory, 99, true).result, 'gone');
  m = a.memory;
  // 忘記, by topic and number.
  assert.equal(forget(m, '美食', 2), null);
  assert.deepEqual(knownLines(forget(m, '美食', 1)!), ['主人：大寶的學校是通泉草幼稚園', '主人：我有高血壓']);
  assert.deepEqual(forgetCommand('忘記 美食 2'), { topic: '美食', n: 2 });
  assert.deepEqual(forgetCommand('忘記 2'), { topic: '主人', n: 2 });
  assert.equal(forgetCommand('忘記帶傘'), null);
  assert.deepEqual(topicsCommand('記憶主題 電玩、美食 兒童運動公園 第四個'), ['電玩', '美食', '兒童運動公園']);
  assert.equal(topicsCommand('記憶'), null);
  assert.match(listText(m), /【主人】\n1\. 大寶的學校是通泉草幼稚園\n2\. 我有高血壓\n【電玩】（還沒有）/);
});

test('each topic holds 30; renaming a topic keeps its facts, emptying it removes them', () => {
  let m = setTopics(cleanMemory(null), ['美食']);
  const many = Array.from({ length: 35 }, (_, i) => F('美食', `店家 ${i + 1}`));
  const r = addFacts(m, many);
  assert.equal(r.kept, 30);
  assert.deepEqual(r.full, ['美食']);
  m = r.memory;
  // A topic that stays keeps its facts wherever it moves; one that goes loses them (after a warning).
  const moved = setTopics(m, ['電玩', '美食']);
  assert.deepEqual(names(moved), ['主人', '電玩', '美食', '']);
  assert.equal(moved.items.filter((i) => i.slot === 2).length, 30);
  assert.deepEqual(dropped(m, ['電玩', '美食']), []);
  assert.deepEqual(dropped(m, ['吃的']), [{ name: '美食', count: 30 }]);
  assert.equal(setTopics(m, ['吃的']).items.length, 0);
  // 主人 cannot be taken as a topic name, a name is not repeated, and stored data is cleaned on the way in.
  assert.deepEqual(setTopics(m, ['主人', '電玩', '電玩']).topics, ['電玩', '', '']);
  const lines = recallLines(m);
  assert.ok(lines.length >= 1 && lines.every((l) => l.length <= 500) && lines[0].startsWith('（秘書記得・美食）店家 1；店家 2'));
  assert.equal(cleanMemory({ topics: ['美食'], items: [{ slot: 2, text: 'x' }, { slot: 1, text: ' ok ' }, { slot: 9, text: 'y' }] }).items.length, 1);
});
