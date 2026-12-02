import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanOrb,
  cleanParams,
  defaultOrbs,
  linkedGroups,
  localIssues,
  menuButtons,
  orbMenu,
  orbReady,
} from '../template/supabase/functions/_shared/orb-model.ts';

test('a new account has orb 1 lit, ready, and one menu button from its 指令 piece', () => {
  const orbs = defaultOrbs();
  assert.deepEqual(orbs.map((o) => o.on), [true, false, false]);
  assert.ok(orbReady(orbs[0], orbs));
  assert.deepEqual(menuButtons(orbs), ['行事曆', '', '']);
  assert.equal(linkedGroups(orbs[0]).length, 1);
});

test('piece params are cleaned and required values are enforced', () => {
  assert.equal(cleanParams('push', { time: '9點', show: 'calendar' }), null);
  assert.deepEqual(cleanParams('push', { time: '21:00', show: 'hack' }), { time: '21:00', show: 'calendar', day: '', say: '', days: '', cheer: '' });
  assert.equal(cleanParams('push', { time: '07:00', day: 'tomorrow' })?.day, 'tomorrow');
  assert.equal(cleanParams('command', { word: ' ' }), null);
  assert.deepEqual(cleanParams('command', { word: '行 事 曆', show: 'list' }), { word: '行事曆', show: 'list' });
  assert.deepEqual(cleanParams('answer', {}), {}); // 回答 needs no settings: it answers everything
  const s = cleanParams('stats', {
    subject: '便當',
    items: [{ name: '雞腿', price: 100 }, { name: '', price: 5 }, { name: '排骨', price: -1 }],
    close: '11:00',
    open: 'x',
  });
  assert.deepEqual(s?.items, [{ name: '雞腿', price: 100 }, { name: '排骨', price: 0 }]);
  assert.equal(s?.open, '');
  assert.equal(s?.dedupe, 'last');
});

test('orbs from the page are validated: unknown groups, bad pieces and links are dropped', () => {
  const orb = cleanOrb(
    {
      on: true,
      target: 'Cunknown',
      pieces: [
        { id: 1, type: 'record', text: ' 記下 ', x: 2, y: 0.3 },
        { id: 1, type: 'push', text: 'dup id' },
        { id: 2, type: 'evil', text: 'x' },
        { id: 3, type: 'remind', text: '提醒', params: { time: '07:00' } },
      ],
      links: [[1, 3], [3, 1], [1, 1], [1, 9]],
    },
    2,
    ['Cabc'],
  );
  assert.equal(orb.target, '');
  assert.deepEqual(orb.pieces.map((p) => p.id), [1, 3]);
  assert.equal(orb.pieces[0].x, 0.5);
  assert.deepEqual(orb.links, [[1, 3]]);
  assert.throws(
    () => cleanOrb({ pieces: [{ id: 1, type: 'command', text: 'a' }, { id: 2, type: 'command', text: 'b' }] }, 1, []),
    /orb_one_command/,
  );
});

test('local checks: target, data source, pieces that fit none of the conversations', () => {
  const orbs = defaultOrbs();
  // Two orbs may serve the same conversation: that is no longer an issue.
  const two = cleanOrb({ target: 'me', pieces: [{ id: 1, type: 'push', text: '', params: { time: '08:00', day: 'today' } }] }, 2, []);
  const codes = localIssues(two, orbs).map((i) => i.code);
  assert.deepEqual(codes, ['no_text', 'no_source']);
  const stats = cleanOrb({ target: 'me', pieces: [{ id: 1, type: 'stats', text: '統計便當' }] }, 3, []);
  assert.ok(localIssues(stats, [stats]).some((i) => i.code === 'group_only'));
  // With a group among its conversations the same piece has somewhere to run.
  const both = cleanOrb({ targets: ['me', 'C1'], pieces: [{ id: 1, type: 'stats', text: '統計便當' }] }, 3, ['C1']);
  assert.deepEqual(both.targets, ['me', 'C1']);
  assert.equal(both.target, 'me');
  assert.ok(!localIssues(both, [both]).some((i) => i.code === 'group_only'));
  assert.deepEqual(localIssues(cleanOrb({}, 2, []), orbs).map((i) => i.code), ['target', 'empty']);
  // A dark orb contributes no menu button.
  assert.deepEqual(menuButtons([{ ...orbs[0], on: false }]), ['', '', '']);
});

import {
  cronAt,
  cronJobs,
  orbClaims,
  orbFor,
  parseJob,
  tallyText,
  tallyTotals,
  windowStart,
} from '../template/supabase/functions/_shared/orb-logic.ts';

test('cron jobs: Taipei times become UTC, only lit orbs with params are scheduled', () => {
  assert.equal(cronAt('21:00'), '0 13 * * *');
  assert.equal(cronAt('07:05'), '5 23 * * *');
  const orbs = defaultOrbs();
  assert.deepEqual(cronJobs(orbs), [
    { name: 'digest', cron: '55 12 * * *' },
    { name: 'push-1-4', cron: '0 13 * * *' },
    { name: 'push-1-5', cron: '0 23 * * *' },
  ]);
  assert.equal(cronJobs([{ ...orbs[0], on: false }]).length, 1);
  // A job registered by an older version still finds its (upgraded) piece.
  assert.deepEqual(parseJob('remind-1-5'), { kind: 'push', slot: 1, piece: 5 });
  assert.equal(parseJob('drop-1-5'), null);
  assert.equal(orbFor(orbs, 'me')?.slot, 1);
  assert.equal(orbFor([{ ...orbs[0], on: false }], 'me'), null);
  assert.ok(orbClaims([{ ...orbs[0], on: false }], 'me'));
  assert.equal(windowStart('10:00', Date.parse('2026-11-24T03:00:00Z')), '2026-11-24T02:00:00.000Z');
});

test('tally: latest line wins per member, cancel removes, totals use item prices', () => {
  const items = [{ name: '雞腿', price: 100 }, { name: '排骨', price: 90 }];
  const entries = [
    { who: 'M1', item: '雞腿', qty: 1, note: '', line: 1 },
    { who: 'M2', item: '排骨', qty: 2, note: '不要辣', line: 2 },
    { who: 'M1', item: '排骨', qty: 1, note: '', line: 3 }, // M1 changes their order
    { who: 'M3', item: '雞腿', qty: 1, note: '', line: 4 },
    { who: 'M3', item: '雞腿', qty: 0, note: '', line: 5 }, // M3 cancels
  ];
  const last = tallyTotals(entries, items, 'last');
  assert.deepEqual(last.perItem, [['排骨', 3]]);
  assert.equal(last.total, 270);
  assert.equal(last.count, 2);
  const sum = tallyTotals(entries, items, 'sum');
  assert.deepEqual(new Map(sum.perItem), new Map([['雞腿', 1], ['排骨', 3]]));
  assert.equal(sum.total, 370);
  const text = tallyText(last, '便當', true, (l) => ({ M1: '小明', M2: '小華' })[l] ?? l);
  assert.match(text, /共 2 人/);
  assert.match(text, /合計 270 元/);
  assert.match(text, /小華：排骨×2（不要辣） 180 元/);
  assert.equal(tallyText(tallyTotals([], items, 'last'), '便當', true, (l) => l), '目前還沒有人登記便當。');
});

test('the secretary menu has four cells: 打開秘書, then each orb\'s word or a way into the orb page', () => {
  const m = orbMenu(defaultOrbs(), 'cafe', 'https://liff.line.me/1-a');
  assert.deepEqual(m.size, { width: 1200, height: 405 });
  assert.equal(m.name, 'cafe-main');
  assert.deepEqual(m.areas.map((a) => a.bounds.x), [0, 300, 600, 900]);
  assert.deepEqual(m.areas.map((a: any) => a.action.label), ['打開秘書', '行事曆', '未設定介面', '未設定介面']);
  assert.deepEqual(m.areas[1].action, { type: 'uri', label: '行事曆', uri: 'https://liff.line.me/1-a?view=show&slot=1' });
  assert.equal((m.areas[2].action as any).uri, 'https://liff.line.me/1-a?view=orbs');
});

test('顯示介面: one face per orb, layouts limited to the list, old orbs upgraded', () => {
  const groups: string[] = [];
  const base = { on: false, target: 'me', pieces: [], links: [] };
  assert.equal(cleanOrb({ ...base, face: 'stats', template: 'trend' }, 2, groups).template, 'trend');
  // A layout from another face, or an unknown one, falls back to the face's first layout.
  assert.equal(cleanOrb({ ...base, face: 'notes', template: 'trend' }, 2, groups).template, 'list');
  assert.equal(cleanOrb({ ...base, face: 'hologram', template: 'x' }, 2, groups).face, '');
  assert.equal(cleanOrb({ ...base, persona: 'x'.repeat(2000) }, 2, groups).persona.length, 800);
  // Saved before faces existed: a calendar orb keeps opening the calendar.
  const old = cleanOrb(
    {
      ...base,
      pieces: [
        { id: 1, type: 'organize', text: '做成行事曆', params: { as: 'calendar' } },
        { id: 2, type: 'remind', text: '早上提醒', params: { time: '07:00', day: 'today' } },
        { id: 3, type: 'answer', text: '叫小秘就回答', params: { wake: '小秘' } },
      ],
    },
    1,
    groups,
  );
  assert.equal(old.face, 'calendar');
  assert.deepEqual(old.pieces.map((p) => p.type), ['record', 'push', 'command']);
  assert.deepEqual(old.pieces[1].params, { time: '07:00', show: 'calendar', day: 'today', say: '', days: '', cheer: '' });
  assert.equal(old.pieces[2].params?.word, '小秘');
});

test('a recorded line is acknowledged with 「收到」 in one of ten languages plus Chinese', async () => {
  const { GOT_IT, gotIt } = await import('../template/supabase/functions/_shared/persona.ts');
  assert.equal(new Set(GOT_IT).size, 10);
  assert.equal(gotIt(0), 'Got it!（收到）');
  assert.equal(gotIt(0.999), 'Recebido!（收到）');
  assert.equal(gotIt(1), 'Recebido!（收到）'); // never out of range
});

test('AI proposals are limited to what the orb may hold, and applying one never lights the orb', async () => {
  const { cleanPlan, applyPlan } = await import('../template/supabase/functions/_shared/orb-model.ts');
  const mine = defaultOrbs()[0]; // 1:1 chat, calendar, has a 指令
  const plan = cleanPlan(
    {
      face: 'stats',
      drop: [5, 99],
      suggest: [
        { type: 'stats', text: '統計便當' }, // groups only
        { type: 'command', text: '第二個指令' }, // already has one
        { type: 'push', text: '每天 08:00 提醒我待辦' },
        { type: 'shell', text: 'x' },
      ],
    },
    mine,
  );
  assert.deepEqual(plan, { face: '', drop: [5], suggest: [{ type: 'push', text: '每天 08:00 提醒我待辦' }] });
  const next = applyPlan(mine, plan);
  assert.equal(next.on, false);
  assert.deepEqual(next.pieces.map((p) => p.id), [1, 3, 4, 6]);
  assert.equal(next.pieces.at(-1)?.params, null); // still has to pass 確認
  assert.ok(next.links.every(([a, b]) => a !== 5 && b !== 5));
  assert.deepEqual(next.links.at(-1), [4, 6]);
  // An empty group orb takes the whole set and the proposed page.
  const empty = { ...defaultOrbs()[1], target: 'C1', targets: ['C1'] };
  const whole = cleanPlan({ face: 'stats', suggest: [{ type: 'record', text: '記下訂餐' }, { type: 'stats', text: '統計便當' }], drop: [] }, empty);
  const built = applyPlan(empty, whole);
  assert.equal(built.face, 'stats');
  assert.equal(built.template, 'rank');
  assert.deepEqual(built.pieces.map((p) => p.type), ['record', 'stats']);
  assert.deepEqual(built.links, [[1, 2]]);
});

test('what a piece really does is written from its settings, and measures are added up', async () => {
  const { explainPiece } = await import('../template/supabase/functions/_shared/orb-model.ts');
  const piece = (type: any, params: any) => ({ id: 1, type, text: 'x', x: 0.5, y: 0.5, params: cleanParams(type, params) });
  const orb = { target: 'C1', face: 'stats' as const };
  assert.match(explainPiece(piece('push', { time: '08:00', say: '記得喝水' }), orb), /每天 08:00 傳這句話：「記得喝水」/);
  assert.match(explainPiece(piece('push', { time: '07:00', day: 'today' }), orb), /今天的行程/);
  assert.match(explainPiece(piece('record', { topic: '客戶', how: '依客戶分類', time: '22:30' }), orb), /只記下和「客戶」有關的內容，每晚 22:30整理成行程、記帳、待辦、生活四類，並參考你的分類方式「依客戶分類」/);
  const stats = piece('stats', { subject: '飲食', measures: [{ name: '熱量', unit: 'kcal' }, { name: '', unit: 'g' }, { name: '蛋白質', unit: 'g' }], dedupe: 'sum' });
  assert.deepEqual(stats.params?.measures, [{ name: '熱量', unit: 'kcal' }, { name: '蛋白質', unit: 'g' }]);
  assert.match(explainPiece(stats, orb), /由 AI 估算每一筆的熱量（kcal）、蛋白質（g）.*會加總.*僅供參考/);
  assert.equal(explainPiece({ ...stats, params: null }, orb), '還沒有設定完成。');
  // Two meals by one member add up; another member is separate.
  const t = tallyTotals(
    [
      { who: 'M1', item: '雞腿便當', qty: 1, note: '', line: 1, values: [780, 35] },
      { who: 'M1', item: '豆漿', qty: 1, note: '', line: 2, values: [120, 7] },
      { who: 'M2', item: '排骨飯', qty: 1, note: '', line: 3, values: [820, 30] },
    ],
    [],
    'sum',
    2,
  );
  assert.deepEqual(t.people.map((p) => p.values), [[900, 42], [820, 30]]);
  assert.deepEqual(t.sums, [1720, 72]);
  const text = tallyText(t, '飲食', true, (l) => l, [], [{ name: '熱量', unit: 'kcal' }, { name: '蛋白質', unit: 'g' }]);
  assert.match(text, /估算合計：熱量 1720kcal、蛋白質 72g/);
  assert.match(text, /M1：.*（熱量 900kcal、蛋白質 42g）/);
  assert.match(text, /僅供參考/);
  // Without measures nothing about estimates appears.
  assert.doesNotMatch(tallyText(tallyTotals([{ who: 'M1', item: '雞腿', qty: 1, note: '', line: 1 }], [], 'last'), '便當', true, (l) => l), /估算/);
});

test('several orbs on one conversation act as one; one orb serves several conversations', async () => {
  const { orbFor, orbsFor, orbClaims, pieceOf } = await import('../template/supabase/functions/_shared/orb-logic.ts');
  const P = (id: number, type: any, params: object | null) => ({ id, type, text: 'x', x: 0.5, y: 0.5, params });
  const mk = (slot: number, targets: string[], pieces: any[], on = true) =>
    ({ ...defaultOrbs()[1], slot, name: `光球 ${slot}`, on, targets, target: targets[0] ?? '', pieces }) as any;
  const a = mk(1, ['me', 'C1'], [P(1, 'record', { topic: '行程' }), P(2, 'command', { word: '行事曆', show: 'calendar' }), P(3, 'stats', { subject: '便當', word: '統計' }), P(4, 'divine', {})]);
  const b = mk(2, ['C1'], [P(1, 'record', { topic: '' }), P(2, 'command', { word: '小秘', show: 'summary' }), P(3, 'push', null)]);
  const off = mk(3, ['C1'], [P(1, 'answer', {})], false);
  const orbs = [a, b, off];
  assert.deepEqual(orbsFor(orbs, 'C1').map((o: any) => o.slot), [1, 2]);
  const group = orbFor(orbs, 'C1')!;
  // The lower slot wins a disagreement; a piece waiting for 確認 and a dark orb do nothing.
  assert.equal(pieceOf(group, 'record')?.params?.topic, '行程');
  assert.equal(pieceOf(group, 'push'), null);
  assert.equal(pieceOf(group, 'answer'), null);
  // 卜卦 is for the owner's chat only, 統計 for groups only.
  assert.equal(pieceOf(group, 'divine'), null);
  assert.ok(pieceOf(group, 'stats'));
  const me = orbFor(orbs, 'me')!;
  assert.equal(pieceOf(me, 'stats'), null);
  assert.ok(pieceOf(me, 'divine'));
  // Each orb keeps its own cue word.
  assert.deepEqual(group.parts.map((o: any) => pieceOf(o, 'command')?.params?.word), ['行事曆', '小秘']);
  assert.equal(group.target, 'C1');
  assert.ok(orbClaims(orbs, 'C1') && !orbClaims(orbs, 'C2'));
  assert.equal(orbFor(orbs, 'C2'), null);
});

test('a reminder card links each place to a map search', async () => {
  const { eventsCard } = await import('../template/supabase/functions/_shared/event-card.ts');
  const { mapUrl, buildIcs } = await import('../template/supabase/functions/_shared/ics.ts');
  assert.equal(mapUrl('台北 101'), 'https://www.google.com/maps/search/?api=1&query=%E5%8F%B0%E5%8C%97%20101');
  const card = eventsCard('⏰ 今天的行程', [{ time: '10:00', title: '開會', place: '台北 101' }, { time: '', title: '交報告', place: '' }]) as any;
  const rows = card.contents.body.contents;
  assert.equal(rows.length, 3);
  assert.equal(rows[1].action.uri, mapUrl('台北 101'));
  assert.match(card.altText, /10:00 開會＠台北 101、交報告/);
  assert.match(buildIcs([{ id: 1, day: '2026-11-30', time: '10:00', title: '開會', place: '台北 101, 89F' }], 'x', 't1'), /LOCATION:台北 101\\, 89F\r\n/);
});

test('a page from before several conversations still changes the conversation', () => {
  // It sends back the stored `targets` untouched and only edits `target`.
  assert.deepEqual(cleanOrb({ targets: ['me'], target: 'C1', pieces: [] }, 2, ['C1']).targets, ['C1']);
  assert.deepEqual(cleanOrb({ targets: ['me', 'C1'], target: '', pieces: [] }, 2, ['C1']).targets, []);
  // The current page keeps the two in step.
  assert.deepEqual(cleanOrb({ targets: ['C1', 'me'], target: 'C1', pieces: [] }, 2, ['C1']).targets, ['C1', 'me']);
});

test('templates: ten ready sets, every piece already has settings and passes the local checks', async () => {
  const { ORB_TEMPLATES, templateOrb, templateList } = await import('../template/supabase/functions/_shared/orb-templates.ts');
  assert.equal(ORB_TEMPLATES.length, 10);
  assert.equal(new Set(ORB_TEMPLATES.map((t: any) => t.id)).size, 10);
  const empty = defaultOrbs()[1];
  for (const t of ORB_TEMPLATES as any[]) {
    const orb = templateOrb(t.id, empty)!;
    assert.ok(orb.pieces.every((p) => p.params), t.id);
    assert.equal(orb.on, false);
    // What comes out is exactly what the page may send back.
    const again = cleanOrb(JSON.parse(JSON.stringify(orb)), 2, ['C1']);
    assert.deepEqual(again.pieces, orb.pieces, t.id);
    assert.ok(orb.pieces.filter((p) => p.type === 'command').length <= 1);
    // A personal template is ready at once; a group one only waits for its group.
    const placed = t.where === 'me' ? orb : { ...orb, targets: ['C1'], target: 'C1' };
    assert.deepEqual(localIssues(placed, [placed]), [], t.id);
    assert.deepEqual(orb.targets, t.where === 'me' ? ['me'] : []);
  }
  // Conversations that fit are kept; the others are dropped.
  const mixed = { ...empty, targets: ['me', 'C1'], target: 'me' };
  assert.deepEqual(templateOrb('tally', mixed)!.targets, ['C1']);
  assert.deepEqual(templateOrb('study', mixed)!.targets, ['me']);
  assert.equal(templateOrb('nope', empty), null);
  assert.ok(templateList().every((t: any) => t.blurb && t.pieces.length && !('parts' in t)));
  // A reminder that sends a fixed sentence needs no 紀錄; one that sends recorded data still does.
  const say = cleanOrb({ target: 'me', pieces: [{ id: 1, type: 'push', text: 'x', params: { time: '09:00', say: '喝水' } }] }, 2, []);
  assert.deepEqual(localIssues(say, [say]), []);
  const data = cleanOrb({ target: 'me', pieces: [{ id: 1, type: 'push', text: 'x', params: { time: '09:00', day: 'today' } }] }, 2, []);
  assert.deepEqual(localIssues(data, [data]).map((i) => i.code), ['no_source']);
});

test('a new reminder is not asked for a 紀錄 before the AI has read what it sends', () => {
  const fresh = cleanOrb({ target: 'me', pieces: [{ id: 1, type: 'push', text: '每天九點提醒我喝水' }] }, 2, []);
  assert.deepEqual(localIssues(fresh, [fresh]), []);
});

test('the same reminder on two orbs reaches a conversation once', async () => {
  const { pushTwin } = await import('../template/supabase/functions/_shared/orb-logic.ts');
  const { templateOrb } = await import('../template/supabase/functions/_shared/orb-templates.ts');
  const first = defaultOrbs()[0]; // 07:00 today's events to the owner's chat
  const second = { ...templateOrb('schedule', defaultOrbs()[1])!, on: true, targets: ['me', 'C1'], target: 'me' };
  const orbs = [first, second];
  const morning = second.pieces.find((p) => p.params?.time === '07:00')!;
  const evening = second.pieces.find((p) => p.params?.time === '21:00')!; // tomorrow's events: the first orb sends something else at 21:00
  assert.equal(pushTwin(orbs, second, morning, 'me'), true);
  assert.equal(pushTwin(orbs, second, morning, 'C1'), false); // the first orb does not serve that group
  assert.equal(pushTwin(orbs, second, evening, 'me'), false);
  assert.equal(pushTwin(orbs, first, first.pieces[3], 'me'), false); // the earlier one always sends
  assert.equal(pushTwin([{ ...first, on: false }, second], second, morning, 'me'), false); // a dark orb sends nothing
});

test('the nightly organise run starts when the owner says; the earliest lit orb wins', async () => {
  const { cronJobs, organizeTime } = await import('../template/supabase/functions/_shared/orb-logic.ts');
  assert.deepEqual(cleanParams('record', { as: 'calendar', time: '23:00' }), { topic: '', as: 'calendar', how: '', time: '23:00' });
  assert.equal(cleanParams('record', { time: 'late' })!.time, '');
  const withTime = (slot: number, time: string, on = true) => ({
    ...defaultOrbs()[0],
    slot,
    on,
    pieces: [{ id: 1, type: 'record' as const, text: 'x', x: 0.5, y: 0.5, params: cleanParams('record', { time }) }],
  });
  assert.equal(organizeTime(defaultOrbs()), '');
  assert.equal(cronJobs(defaultOrbs())[0].cron, '55 12 * * *'); // 20:55 Taipei, as before
  const orbs = [withTime(1, '23:00'), withTime(2, '22:30'), withTime(3, '19:00', false)];
  assert.equal(organizeTime(orbs), '22:30'); // a dark orb does not count
  assert.deepEqual(cronJobs(orbs)[0], { name: 'digest', cron: '30 14 * * *' });
  const { explainPiece } = await import('../template/supabase/functions/_shared/orb-model.ts');
  assert.match(explainPiece(orbs[0].pieces[0], orbs[0]), /每晚 23:00整理成/);
});

test('update impact: a release names what it touches; only this owner\'s orbs and pieces are listed', async () => {
  const { cleanImpacts, affected, impactLines, impactReport } = await import('../template/supabase/functions/_shared/update-impact.ts');
  const impacts = cleanImpacts([
    { id: 'record-and-command', effect: 'convert', text: '「記錄整理」和「指令」的設定會自動調整，功能不變', match: { allPieces: ['record', 'command'] } },
    { id: 'keep-15-days', effect: 'change', text: '原始對話改成保留 15 天（原本 30 天）', match: { everyone: true } },
    { id: 'stats-new-layout', effect: 'change', text: '統計頁版型調整', match: { anyPiece: ['stats'] } },
    { id: 'x', effect: 'convert', text: 'bad id', match: { everyone: true } },
    { id: 'no-match', effect: 'convert', text: 'nothing to match', match: {} },
    { id: 'bad-effect', effect: 'delete', text: 'x', match: { everyone: true } },
  ]);
  assert.deepEqual(impacts.map((i: any) => i.id), ['record-and-command', 'keep-15-days', 'stats-new-layout']);
  const list = affected(impacts, defaultOrbs()); // orb 1 records and has a cue word; no stats anywhere
  assert.deepEqual(list.map((a: any) => a.id), ['record-and-command', 'keep-15-days']);
  assert.deepEqual(list[0].where, [{ slot: 1, name: '光球 1', pieces: ['記錄整理', '指令'] }]);
  assert.deepEqual(list[1].where, []);
  assert.deepEqual(impactLines(list), [
    '🔁 「記錄整理」和「指令」的設定會自動調整，功能不變（你的光球 1的「記錄整理、指令」）',
    '⚠️ 原始對話改成保留 15 天（原本 30 天）',
  ]);
  // The report carries types and slot names only, never what the owner wrote on a piece.
  assert.ok(!JSON.stringify(impactReport(list)).includes('記下跟行程有關的內容'));
  assert.deepEqual(affected(impacts, []).map((a: any) => a.id), ['keep-15-days']);
});

test('記錄 and 整理分類 saved as two pieces become one 記錄整理 piece that behaves the same', async () => {
  const { explainPiece, orbReady } = await import('../template/supabase/functions/_shared/orb-model.ts');
  // The default orb exactly as every app before 2026.12.29 stored it.
  const old = {
    name: '光球 1', on: true, target: 'me', targets: ['me'], face: 'calendar', template: 'month', persona: '',
    pieces: [
      { id: 1, type: 'record', text: '記下跟行程有關的內容', x: 0.2, y: 0.2, params: { topic: '行程' } },
      { id: 2, type: 'organize', text: '做成行事曆放在介面', x: 0.68, y: 0.2, params: { as: 'calendar', how: '依客戶', time: '22:00' } },
      { id: 3, type: 'command', text: '輸入「行事曆」就跳出行事曆', x: 0.44, y: 0.5, params: { word: '行事曆', show: 'calendar' } },
      { id: 4, type: 'push', text: '每天 21:00 推播行事曆', x: 0.2, y: 0.8, params: { time: '21:00', show: 'calendar', day: '' } },
    ],
    links: [[1, 2], [2, 3], [3, 4]],
  };
  const orb = cleanOrb(old, 1, []);
  assert.deepEqual(orb.pieces.map((p) => [p.id, p.type]), [[1, 'record'], [3, 'command'], [4, 'push']]);
  assert.deepEqual(orb.pieces[0].params, { topic: '行程', as: 'calendar', how: '依客戶', time: '22:00' });
  assert.equal(orb.pieces[0].text, '記下跟行程有關的內容；做成行事曆放在介面');
  // The chain stays whole: 1–2–3 became 1–3 (the link from 1 to itself is dropped).
  assert.deepEqual(orb.links, [[1, 3], [3, 4]]);
  // Still lit and still complete: the update switches nothing off.
  assert.equal(orb.on, true);
  assert.ok(orbReady(orb, [orb]));
  assert.match(explainPiece(orb.pieces[0], orb), /只記下和「行程」有關的內容，每晚 22:00整理成.*「依客戶」/);
  // Converting twice changes nothing.
  assert.deepEqual(cleanOrb(JSON.parse(JSON.stringify(orb)), 1, []), orb);
  // Only 整理, no 記錄: it becomes a piece that keeps everything.
  const lone = cleanOrb({ ...old, pieces: [old.pieces[1]], links: [] }, 2, []);
  assert.deepEqual(lone.pieces.map((p) => [p.id, p.type, p.params]), [[2, 'record', { topic: '', as: 'calendar', how: '依客戶', time: '22:00' }]]);
  // A 整理 piece still waiting for 確認 does not un-confirm the 記錄 piece.
  const waiting = cleanOrb({ ...old, pieces: [old.pieces[0], { ...old.pieces[1], params: null }], links: [[1, 2]] }, 2, []);
  assert.deepEqual(waiting.pieces[0].params, { topic: '行程', as: 'summary', how: '', time: '' });
  // 記錄 without 整理 (kept but never organised before) is now organised every night.
  const only = cleanOrb({ ...old, pieces: [old.pieces[0]], links: [] }, 2, []);
  assert.equal(only.pieces[0].params?.as, 'summary');
});

test('daily caps are fixed; a 領航者版 member gets three times as many', async () => {
  // caps.ts imports the Aprico status call, so the arithmetic is checked on a copy.
  const src = (await import('node:fs')).readFileSync('template/supabase/functions/_shared/caps.ts', 'utf8');
  assert.match(src, /NAVIGATOR_TIMES = 3;/);
  const capFor = (base: number, navigator: boolean) => base * (navigator ? 3 : 1);
  assert.deepEqual([60, 30, 20].map((n) => capFor(n, false)), [60, 30, 20]);
  assert.deepEqual([60, 30, 20].map((n) => capFor(n, true)), [180, 90, 60]);
  const store = (await import('node:fs')).readFileSync('template/supabase/functions/_shared/store.ts', 'utf8');
  assert.match(store, /MESSAGE_DAYS = 15;/);
});
