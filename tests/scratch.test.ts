import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode, cleanPrizes, cleanScratch, codeOf, draw, slotOf, winNotice } from '../template/supabase/functions/_shared/scratch-model.ts';
import { bump, cleanTally, digestText } from '../template/supabase/functions/_shared/outward-model.ts';
import { splitLink } from '../template/supabase/functions/_shared/booking-model.ts';

const prizes = [
  { name: '免費飲料', rate: 10, limit: 2 },
  { name: '九折券', rate: 30, limit: 100 },
];

test('prizes: up to five, each with a name, a chance and a number of cards; chances never pass 100 %', () => {
  assert.deepEqual(cleanPrizes(prizes), prizes);
  assert.deepEqual(cleanPrizes([{ name: '', rate: 10, limit: 1 }, { name: 'a', rate: 0, limit: 1 }, { name: 'b', rate: 10, limit: 0 }, { name: 'c', rate: 10, limit: 2.5 }]), []);
  // The one that would push the total past 100 % is left out; later ones that fit are kept.
  assert.deepEqual(cleanPrizes([{ name: 'a', rate: 60, limit: 1 }, { name: 'b', rate: 50, limit: 1 }, { name: 'c', rate: 40, limit: 1 }]).map((p) => p.name), ['a', 'c']);
  assert.equal(cleanPrizes(Array.from({ length: 9 }, (_, i) => ({ name: `p${i}`, rate: 5, limit: 1 }))).length, 5);
  assert.deepEqual(cleanPrizes([{ name: 'a', rate: 12.34, limit: 1 }, { name: 'a', rate: 5, limit: 1 }]), [{ name: 'a', rate: 12.3, limit: 1 }]);
});

test('an activity cannot be on without prizes; defaults are once a day, round 1', () => {
  const none = cleanScratch({ on: true });
  assert.equal(none.on, false);
  assert.deepEqual([none.every, none.round, none.title], ['day', 1, '刮刮樂']);
  assert.equal(cleanScratch({ on: true, prizes }).on, true);
  assert.equal(slotOf(cleanScratch({ prizes }), '2026-12-10'), '2026-12-10');
  assert.equal(slotOf(cleanScratch({ prizes, every: 'once' }), '2026-12-10'), 'once');
});

test('the draw follows the chances, and a prize that has run out gives nothing', () => {
  assert.equal(draw(prizes, {}, 0), '免費飲料');
  assert.equal(draw(prizes, {}, 9.99), '免費飲料');
  assert.equal(draw(prizes, {}, 10), '九折券');
  assert.equal(draw(prizes, {}, 39.99), '九折券');
  assert.equal(draw(prizes, {}, 40), '');
  assert.equal(draw(prizes, {}, 99.9), '');
  // Both cards of the first prize are out: its share becomes "nothing", not the next prize.
  assert.equal(draw(prizes, { 免費飲料: 2 }, 5), '');
  assert.equal(draw(prizes, { 免費飲料: 2 }, 20), '九折券');
  // Over many rolls the share is close to the chance.
  let hit = 0;
  for (let i = 0; i < 10000; i++) if (draw(prizes, {}, (i / 10000) * 100) === '九折券') hit++;
  assert.equal(hit, 3000);
});

test('redeem codes are six unambiguous letters; typing them loosely still matches', () => {
  const code = codeOf(Uint8Array.from([0, 31, 32, 63, 200, 255, 9, 9]));
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(cleanCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `), code);
  for (const bad of ['', 'ABC', 'ABCDEF0', 'ABCDO1', 123]) assert.equal(cleanCode(bad), '');
});

test('a win is told without customer details; the nightly summary counts plays and wins', () => {
  const text = winNotice('免費飲料', 'https://liff.line.me/1234567890-AbCdEfGh?view=outward');
  assert.equal(splitLink(text).text, '刮刮樂有人中獎：「免費飲料」。到管理頁核銷兌獎碼。');
  assert.match(splitLink(text).url, /^https:\/\/liff\.line\.me\//);
  let t = cleanTally(null);
  t = bump(bump(bump(t, 'scratch'), 'scratch'), 'wins');
  assert.match(digestText(t, '12/10'), /\n刮刮樂 2 次，中獎 1 次$/);
});
