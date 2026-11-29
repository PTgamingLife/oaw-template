import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNOUNCE_MARK,
  announceResult,
  broadcastCard,
  cleanDraft,
  draftIssue,
  draftKey,
  ISSUE_TEXT,
  keepHistory,
  quotaOf,
  retryKey,
  sendIssue,
} from '../template/supabase/functions/_shared/broadcast-model.ts';

test('a draft is trimmed to its limits; the button needs words and an https link', () => {
  const d = cleanDraft({ title: ' 週年慶 ', body: 'x'.repeat(2000), button: '看活動', url: 'https://example.com/a' });
  assert.equal(d.title, '週年慶');
  assert.equal(d.body.length, 800);
  assert.equal(d.button, '看活動');
  for (const bad of [{ button: '看活動', url: 'http://example.com' }, { button: '', url: 'https://example.com' }, { button: '看', url: 'javascript:alert(1)' }]) {
    const c = cleanDraft({ body: 'hi', ...bad });
    assert.equal(c.button + c.url, '');
  }
  assert.equal(draftIssue(cleanDraft({ title: '只有標題' })), 'empty');
  assert.equal(draftIssue(cleanDraft({ body: '內容' })), '');
});

test('the card carries the words, and a button only when the draft has one', () => {
  const plain = broadcastCard('小美甜點', cleanDraft({ body: '本週公休' }));
  assert.equal(plain.contents.header.contents[0].text, '小美甜點');
  assert.equal((plain.contents as any).footer, undefined);
  assert.match(plain.altText, /小美甜點：本週公休/);
  const withButton = broadcastCard('小美甜點', cleanDraft({ title: '週年慶', body: '全館九折', button: '看活動', url: 'https://example.com' }));
  assert.equal((withButton.contents as any).footer.contents[0].action.uri, 'https://example.com');
});

test('the test send and the real send must be the same words; a retry is the same request', async () => {
  const a = cleanDraft({ body: '本週公休' });
  assert.equal(await draftKey(a), await draftKey(cleanDraft({ body: ' 本週公休 ' })));
  assert.notEqual(await draftKey(a), await draftKey(cleanDraft({ body: '本週公休！' })));
  // The same words on another day are a new request.
  assert.notEqual(await draftKey(a, '2026-12-01'), await draftKey(a, '2026-12-02'));
  assert.match(retryKey(await draftKey(a, '2026-12-01')), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('nothing is sent when it could cost more than the account has, or more often than allowed', () => {
  const free = quotaOf({ type: 'limited', value: 200 }, { totalUsage: 150 });
  assert.deepEqual(free, { limited: true, limit: 200, used: 150, left: 50 });
  assert.equal(sendIssue(free, 50, 0, 3, false), '');
  assert.equal(sendIssue(free, 51, 0, 3, false), 'quota_short');
  assert.equal(sendIssue(free, 10, 3, 3, false), 'daily_limit');
  assert.equal(sendIssue(free, 0, 0, 3, false), 'no_friends');
  // LINE could not be asked: unknown is never treated as enough.
  assert.equal(sendIssue(null, 10, 0, 3, false), 'quota_unknown');
  // After a send whose result is unknown, today is closed whatever else is true.
  assert.equal(sendIssue(free, 10, 0, 3, true), 'unknown_result');
  const unlimited = quotaOf({ type: 'none' }, { totalUsage: 99999 });
  assert.equal(unlimited.left, null);
  assert.equal(sendIssue(unlimited, 5000, 0, 3, false), '');
  for (const code of ['empty', 'not_tested', 'unknown_result', 'daily_limit', 'no_friends', 'quota_short', 'quota_unknown', 'refused'])
    assert.ok(ISSUE_TEXT[code], code);
});

test('history keeps the newest five; the secretary is told what happened in plain words', () => {
  let h: any[] = [];
  for (let i = 0; i < 7; i++) h = keepHistory(h, { at: String(i), title: 't', friends: 1, status: 'sent', by: 'page' });
  assert.deepEqual(h.map((x) => x.at), ['6', '5', '4', '3', '2']);
  assert.equal(announceResult('', 128), '📣 公告已群發給 128 位顧客。');
  assert.match(announceResult('daily_limit', 128), /公告沒有發出：今天的群發次數已經用完/);
  assert.match(announceResult('something_new', 1), /暫時無法群發/);
  assert.ok(ANNOUNCE_MARK.length > 0);
});
