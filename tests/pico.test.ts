import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, cleanPico, eat, evolve, feed, NEED, picoView, ready, STAGES } from '../template/supabase/functions/_shared/pico-model.ts';

test('皮可 starts as an egg; talk is handed out the day after, at most 30 a day; reviews become ⚡', () => {
  assert.deepEqual(STAGES, ['egg', 'baby', 'teen', 'adult', 'pro']);
  assert.deepEqual(NEED[0], { talk: 20, rev: 1 });
  // An account that already had three reviews still starts from zero.
  let p = cleanPico(null, '2026-12-01', 3);
  assert.deepEqual(p, { name: '皮可', stage: 0, talk: 0, rev: 0, floatTalk: 0, floatRev: 0, through: '2026-12-01', revSeen: 3 });
  // Dec 2 had 45 talks (capped at 30), Dec 3 had 8; today (Dec 4) is not finished and does not count.
  p = feed(p, { '2026-12-01': 99, '2026-12-02': 45, '2026-12-03': 8, '2026-12-04': 12 }, '2026-12-03', 4);
  assert.equal(p.floatTalk, 38);
  assert.equal(p.floatRev, 1);
  assert.equal(p.through, '2026-12-03');
  // Asking again the same day hands out nothing twice.
  assert.deepEqual(feed(p, { '2026-12-02': 45, '2026-12-03': 8 }, '2026-12-03', 4), p);
  // Nothing is eaten until the tap.
  assert.equal(ready(p), false);
  assert.deepEqual(picoView(p).bar, { talk: 0, rev: 0 });
  p = eat(p);
  assert.deepEqual([p.talk, p.rev, p.floatTalk, p.floatRev], [38, 1, 0, 0]);
  assert.equal(ready(p), true);
  assert.deepEqual(picoView(p).bar, { talk: 1, rev: 1 });
  // Growing takes a tap of its own; what was eaten beyond the need carries over.
  p = evolve(p);
  assert.deepEqual([p.stage, p.talk, p.rev], [1, 18, 0]);
  assert.equal(picoView(p).image, 'baby');
  assert.deepEqual(picoView(p).bar, { talk: 0.18, rev: 0 });
  assert.equal(evolve(p), p); // not ready: nothing happens
});

test('both kinds of food are needed; the last stage has nothing left to reach; the page gets no counts for the bar', () => {
  const base = cleanPico({ stage: 0, talk: 500, rev: 0, through: '2026-12-01', revSeen: 0 }, '2026-12-01', 0);
  assert.equal(ready(base), false); // talked a lot, never looked back
  assert.equal(picoView(base).bar.talk, 1);
  const top = cleanPico({ stage: 4, talk: 9, rev: 9, through: '2026-12-01' }, '2026-12-01', 0);
  assert.deepEqual([ready(top), picoView(top).grown, picoView(top).bar.talk], [false, true, 1]);
  assert.equal(cleanPico({ stage: 99 }, '2026-12-01', 0).stage, 4);
  assert.equal(cleanName('  小  煩  '), '小 煩');
  assert.equal(cleanName(''), '皮可');
  assert.equal(cleanName('一二三四五六七八九十'), '一二三四五六七八');
});
