import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFeatures, compile, featureIssues, fits, fromLegacy, organizeNotice, organizeTimes, pagesOf } from '../template/supabase/functions/_shared/feature-model.ts';
import { cleanOrb, defaultOrbs } from '../template/supabase/functions/_shared/orb-model.ts';
import { cronAt, cronJobs } from '../template/supabase/functions/_shared/orb-logic.ts';

const kinds = (pieces: { type: string }[]) => pieces.map((p) => p.type);

test('功能拼圖: three at most, each once, and every setting has a default', () => {
  const f = cleanFeatures([{ key: 'calendar' }, { key: 'calendar' }, { key: 'nope' }, { key: 'money', cfg: { organize: '22:00', layout: 'x', word: ' 花 費 ' } }, { key: 'remind' }, { key: 'todo' }]);
  assert.deepEqual(f.map((x) => x.key), ['calendar', 'money', 'remind']);
  assert.deepEqual(f[0].cfg, { organize: '21:00', morning: { on: true, time: '07:00' }, night: { on: true, time: '21:00' }, word: '行事曆' });
  assert.deepEqual(f[1].cfg, { organize: '22:00', layout: 'total', word: '花費' });
  assert.deepEqual(organizeTimes(f), ['21:00', '22:00']);
  assert.deepEqual(organizeNotice(f).map((x) => `${x.name} ${x.time}`), ['行事曆 21:00', '記帳本 22:00']);
  assert.deepEqual(organizeNotice(cleanFeatures([{ key: 'calendar' }, { key: 'money' }])), []);
});

test('features turn into the building blocks the runtime runs, with every setting filled', () => {
  const f = cleanFeatures([
    { key: 'calendar', cfg: { night: { on: false } } },
    { key: 'remind', cfg: { items: [{ say: '該喝水了', time: '15:00', days: 'weekdays', cheer: '加油！' }, { say: '', time: '09:00' }, { say: '吃維他命', time: '07:30' }] } },
    { key: 'study' },
  ]);
  const pieces = compile(f);
  assert.deepEqual(kinds(pieces), ['record', 'command', 'push', 'push', 'push', 'study']);
  assert.deepEqual(pieces.map((p) => p.id), [21, 22, 23, 41, 42, 61]);
  assert.ok(pieces.every((p) => p.params));
  assert.deepEqual(pieces[2].params, { time: '07:00', show: 'calendar', day: 'today', say: '', days: '', cheer: '' });
  assert.deepEqual(pieces[3].params, { time: '15:00', show: 'calendar', day: '', say: '該喝水了', days: 'weekdays', cheer: '加油！' });
  assert.deepEqual(pieces[5].params, { time: '21:00', review: '07:30', focus: true });
  // The blocks survive the orb's own cleaning (what is stored is what runs).
  const orb = cleanOrb({ name: 'x', on: true, targets: ['me'], pieces, links: [] }, 1, []);
  assert.deepEqual(orb.pieces.map((p) => p.params), pieces.map((p) => p.params));
  // Weekday reminders: 15:00 Taipei is 07:00 UTC the same day; 07:30 Taipei is the day before in UTC.
  assert.equal(cronAt('15:00', 'weekdays'), '0 7 * * 1,2,3,4,5');
  assert.equal(cronAt('07:30', 'weekdays'), '30 23 * * 0,1,2,3,4');
  assert.equal(cronAt('07:30', 'weekend'), '30 23 * * 5,6');
  assert.ok(cronJobs([orb]).some((j) => j.name === 'push-1-41' && j.cron === '0 7 * * 1,2,3,4,5'));
});

test('what stops an orb from starting: where it runs, an unfinished 自由設定, a repeated 指令詞', () => {
  const texts = (features: unknown, targets: string[]) => featureIssues(cleanFeatures(features), targets).map((i) => i.code);
  assert.deepEqual(texts([{ key: 'calendar' }], ['me']), []);
  assert.deepEqual(texts([], []), ['target', 'empty']);
  assert.deepEqual(texts([{ key: 'tally' }, { key: 'divine' }], ['me']), ['where']);
  assert.deepEqual(texts([{ key: 'tally' }, { key: 'divine' }], ['me', 'C1']), []);
  assert.deepEqual(texts([{ key: 'free', cfg: { text: '記熱量' } }], ['me']), ['free']);
  assert.deepEqual(texts([{ key: 'remind' }], ['me']), ['remind']);
  assert.deepEqual(texts([{ key: 'calendar' }, { key: 'money', cfg: { word: '行事曆' } }], ['me']), ['word']);
  assert.equal(fits('study', ['C1']), false);
  // Pages: the first feature placed is home; 群組公告 and 固定提醒 have none.
  assert.deepEqual(pagesOf(cleanFeatures([{ key: 'money' }, { key: 'notice' }, { key: 'calendar' }])).map((p) => p.label), ['記帳', '行事曆']);
  assert.deepEqual(pagesOf(cleanFeatures([{ key: 'remind', cfg: { items: [{ say: 'x', time: '09:00' }] } }])), []);
});

test('an orb from before features: known shapes become features, the rest is kept in 自由設定', () => {
  // The default orb: record + 行事曆 command + 21:00 calendar push + 07:00 today's events.
  const first = fromLegacy(defaultOrbs()[0]);
  assert.deepEqual(first, [{ key: 'calendar', cfg: { organize: '20:55', morning: { on: true, time: '07:00' }, night: { on: true, time: '21:00' }, word: '行事曆' } }]);
  // 行程與花費 on a calendar orb: the expenses get their own 記帳本.
  const both = cleanOrb({ ...defaultOrbs()[0], pieces: defaultOrbs()[0].pieces.map((p) => (p.type === 'record' ? { ...p, params: { topic: '行程與花費', as: 'calendar', how: '花費另外記錄', time: '22:00' } } : p)) }, 1, []);
  assert.deepEqual(fromLegacy(both).map((f) => [f.key, f.cfg.organize]), [['calendar', '22:00'], ['money', '22:00']]);
  // A group orb with 統計 and an 回答 piece: the 回答 piece has no feature, so it stays as it was.
  const group = cleanOrb({ name: 'g', on: true, targets: ['C1'], face: 'stats', template: 'rank', pieces: [
    { id: 1, type: 'stats', text: '統計便當', x: 0.5, y: 0.5, params: { subject: '便當', close: '11:00', dedupe: 'sum' } },
    { id: 2, type: 'answer', text: '每則都回', x: 0.5, y: 0.5, params: {} },
    { id: 3, type: 'push', text: '喝水', x: 0.5, y: 0.5, params: { time: '15:00', say: '該喝水了' } },
  ], links: [] }, 2, ['C1']);
  const f = fromLegacy(group);
  assert.deepEqual(f.map((x) => x.key), ['tally', 'remind', 'free']);
  assert.deepEqual(f[0].cfg, { subject: '便當', close: '11:00', dedupe: 'sum', layout: 'rank' });
  assert.deepEqual(f[2].cfg.pieces.map((p: any) => p.type), ['answer']);
  // Converting and compiling keeps what ran before.
  assert.deepEqual(kinds(compile(f)).sort(), ['answer', 'push', 'stats']);
  assert.deepEqual(featureIssues(f, ['C1']), []);
  assert.deepEqual(fromLegacy({ pieces: [], face: '', template: '', targets: [] }), []);
});

test('features that organise at different times each get a run; an orb of features names its menu button', async () => {
  const { organizeTimes: times } = await import('../template/supabase/functions/_shared/orb-logic.ts');
  const { menuButtons } = await import('../template/supabase/functions/_shared/orb-model.ts');
  const features = cleanFeatures([{ key: 'money', cfg: { organize: '22:00' } }, { key: 'calendar', cfg: { organize: '20:30' } }, { key: 'remind', cfg: { items: [{ say: 'x', time: '09:00' }] } }]);
  const orb = cleanOrb({ name: 'x', on: true, targets: ['me'], features, pieces: compile(features), links: [] }, 1, []);
  assert.deepEqual(orb.features!.map((f) => f.key), ['money', 'calendar', 'remind']);
  assert.deepEqual(times([orb]), ['20:30', '22:00']);
  const jobs = cronJobs([orb]).filter((j) => j.name.startsWith('digest'));
  assert.deepEqual(jobs, [{ name: 'digest', cron: '30 12 * * *' }, { name: 'digest2', cron: '0 14 * * *' }]);
  // Two 指令詞 on one orb are fine for an orb of features; an older orb still takes one.
  assert.equal(orb.pieces.filter((p) => p.type === 'command').length, 2);
  assert.throws(() => cleanOrb({ name: 'x', targets: ['me'], pieces: orb.pieces, links: [] }, 1, []), /orb_one_command/);
  // The LINE menu button is the first page (記帳); an orb with no page gets 指令.
  assert.deepEqual(menuButtons([orb]), ['記帳', '', '']);
  const quiet = cleanFeatures([{ key: 'remind', cfg: { items: [{ say: 'x', time: '09:00' }] } }]);
  assert.deepEqual(menuButtons([cleanOrb({ name: 'x', on: true, targets: ['me'], features: quiet, pieces: compile(quiet), links: [] }, 1, [])]), ['指令', '', '']);
});

test('用說的: a suggestion becomes features; empty settings keep their defaults, "off" switches a reminder off', async () => {
  const { fromSuggestion } = await import('../template/supabase/functions/_shared/feature-model.ts');
  const f = fromSuggestion([
    { key: 'calendar', organize: '22:00', morning: 'off', night: '', word: '', subject: '', close: '', reminders: [], quiz: '', review: '', text: '' },
    { key: 'remind', organize: '', morning: '', night: '', word: '', subject: '', close: '', reminders: [{ say: '喝水', time: '15:00', days: 'weekdays' }], quiz: '', review: '', text: '' },
    { key: 'free', organize: '', morning: '', night: '', word: '', subject: '', close: '', reminders: [], quiz: '', review: '', text: '估算我吃的熱量' },
    { key: 'nope' },
  ]);
  assert.deepEqual(f.map((x) => x.key), ['calendar', 'remind', 'free']);
  assert.deepEqual(f[0].cfg, { organize: '22:00', morning: { on: false, time: '07:00' }, night: { on: true, time: '21:00' }, word: '行事曆' });
  assert.deepEqual(f[1].cfg.items, [{ say: '喝水', time: '15:00', days: 'weekdays', cheer: '' }]);
  assert.equal(f[2].cfg.text, '估算我吃的熱量');
  assert.deepEqual(featureIssues(f, ['me']).map((i) => i.code), ['free']); // 自由設定 still has to be set up by the owner
});

test('待辦備忘: an orb saved with 備忘錄 gets 待辦備忘; 待辦清單 and 備忘錄 together become one', () => {
  // 備忘錄 alone: same layout and word, nothing sent in the morning, nobody's name noted.
  const memo = cleanFeatures([{ key: 'memo', cfg: { layout: 'wall', word: '備忘' } }, { key: 'calendar' }]);
  assert.deepEqual(memo.map((f) => f.key), ['todo', 'calendar']);
  assert.deepEqual(memo[0].cfg, { organize: '21:00', layout: 'wall', morning: { on: false, time: '08:00' }, who: false, word: '備忘' });
  // Both, in either order: the to-do settings with the memo layout, in one place.
  for (const order of [['todo', 'memo'], ['memo', 'todo']]) {
    const cfg = { todo: { morning: { on: true, time: '07:30' }, word: '待辦' }, memo: { layout: 'timeline', word: '備忘' } } as any;
    const f = cleanFeatures([...order.map((key) => ({ key, cfg: cfg[key] })), { key: 'money' }, { key: 'calendar' }]);
    assert.deepEqual(f.map((x) => x.key), ['todo', 'money', 'calendar']);
    assert.deepEqual(f[0].cfg, { organize: '21:00', layout: 'timeline', morning: { on: true, time: '07:30' }, who: true, word: '待辦' });
  }
  assert.deepEqual(pagesOf(memo).map((p) => p.label), ['待辦備忘', '行事曆']);
  // An older 備註記事 orb (not the 待辦 layout) also becomes 待辦備忘, keeping its layout.
  const old = cleanOrb({ name: 'n', on: true, targets: ['me'], face: 'notes', template: 'wall', pieces: [{ id: 1, type: 'record', text: 'x', x: 0.5, y: 0.5, params: { topic: '', as: 'summary', how: '', time: '21:00' } }], links: [] }, 1, []);
  assert.deepEqual(fromLegacy(old).map((f) => [f.key, f.cfg.layout, f.cfg.morning.on]), [['todo', 'wall', false]]);
});
