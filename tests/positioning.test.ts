import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_MAX, QUESTIONS, REQUEST_MAX, cleanAnswers, positioningRequest } from '../liff/positioning-model.js';

test('six questions, in the order of the old build flow', () => {
  assert.deepEqual(
    QUESTIONS.map((q) => q.key),
    ['audience', 'purpose', 'scenario', 'success', 'failure', 'human'],
  );
});

test('answers become one request that names each answered question', () => {
  const text = positioningRequest({ audience: '喜歡甜點的上班族', purpose: '接受預訂', human: '  店長\n小美 ' });
  assert.match(text, /^請依照我的定位重新起草/);
  assert.match(text, /服務對象：喜歡甜點的上班族；主要目的：接受預訂；需要真人：店長 小美$/);
  assert.doesNotMatch(text, /使用情境/);
});

test('nothing answered means nothing is sent; the longest answers still fit the design centre', () => {
  assert.equal(positioningRequest({}), '');
  assert.equal(positioningRequest({ audience: '   ', other: 'x' }), '');
  const full = Object.fromEntries(QUESTIONS.map((q) => [q.key, '字'.repeat(200)]));
  assert.ok(Object.values(cleanAnswers(full)).every((v) => v.length === ANSWER_MAX));
  const text = positioningRequest(full);
  assert.ok(text.length <= REQUEST_MAX, String(text.length));
  assert.ok(text.endsWith('字'.repeat(ANSWER_MAX)), 'the last answer is not cut off');
});
