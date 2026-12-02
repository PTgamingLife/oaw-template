import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { inputs, normalizeBindCode, render, seedSql } from '../scripts/oaw-setup.mjs';

test('inputs validate the prefix and derive the Pages URL', () => {
  const env = { OAW_PX: 'cafe', GITHUB_REPOSITORY: 'Someone/cafe-oa' };
  assert.deepEqual(inputs(env), {
    px: 'cafe',
    UP: 'CAFE',
    pagesOrigin: 'https://someone.github.io',
    pagesUrl: 'https://someone.github.io/cafe-oa/',
  });
  assert.equal(inputs({ ...env, OAW_PX: ' Cafe ' }).px, 'cafe');
  for (const px of ['', 'a', '1abc', 'toolongname', 'ca-fe'])
    assert.throws(() => inputs({ ...env, OAW_PX: px }));
});

test('render applies the prefix to SQL, function folders and px.ts', () => {
  const out = 'build-test';
  const sql = render('cafe', out);
  try {
    assert.ok(!sql.includes('__px__'));
    assert.match(sql, /create table if not exists public\.cafe_config/);
    assert.match(sql, /enable row level security/);
    assert.ok(existsSync(`${out}/supabase/functions/cafe-webhook/index.ts`));
    assert.ok(existsSync(`${out}/supabase/functions/cafe-api/index.ts`));
    assert.ok(existsSync(`${out}/supabase/functions/cafe-digest/index.ts`));
    assert.ok(existsSync(`${out}/supabase/functions/cafe-health/index.ts`));
    assert.match(sql, /cafe_h_caregivers/);
    assert.match(sql, /cafe_messages/);
    assert.equal(
      readFileSync(`${out}/supabase/functions/_shared/px.ts`, 'utf8'),
      "export const PX = 'cafe';\n",
    );
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('seed SQL stores only a hash of the bind code and never overwrites a bound owner', () => {
  const sql = seedSql('cafe', { oaName: 'x' }, '123456');
  assert.ok(!sql.includes('123456'));
  assert.match(sql, /on conflict \(id\) do nothing/);
  assert.match(sql, /where public\.cafe_owner\.line_user_id is null/);
  assert.throws(() => seedSql('cafe', { oaName: 'x' }, '12345'));
  assert.throws(() => seedSql('cafe', { oaName: '$oaw$' }, ''));
});

test('bind code accepts full-width digits, spaces and dashes', () => {
  assert.equal(normalizeBindCode('１２３ ４５６'), '123456');
  assert.equal(normalizeBindCode('123-456'), '123456');
  assert.match(seedSql('cafe', { oaName: 'x' }, '１２３４５６'), /cafe_owner/);
});

test('owner menu splits 2500x843 into two settings links', async () => {
  const { ownerMenu } = await import('../scripts/oaw-setup.mjs');
  const m = ownerMenu('cafe', 'https://liff.line.me/1-a');
  assert.equal(m.name, 'cafe-owner');
  assert.deepEqual(
    m.areas.map((a) => a.action.uri),
    ['https://liff.line.me/1-a?view=secretary', 'https://liff.line.me/1-a?view=interface'],
  );
  assert.equal(m.areas[0].bounds.width + m.areas[1].bounds.width, 2500);
});

test('health template gets one 4-tab menu into the health pages', async () => {
  const { ownerMenu } = await import('../scripts/oaw-setup.mjs');
  const m = ownerMenu('cafe', 'https://liff.line.me/1-a', true);
  assert.equal(m.name, 'cafe-owner');
  assert.deepEqual(
    m.areas.map((a) => a.action.uri.split('tab=')[1]),
    ['today', 'scan', 'calendar', 'family'],
  );
  assert.equal(
    m.areas.reduce((w, a) => w + a.bounds.width, 0),
    2500,
  );
});

test('the health menu only takes over a missing default or our own old one', async () => {
  const { takeDefault } = await import('../scripts/oaw-setup.mjs');
  const menus = [
    { richMenuId: 'r-old', name: 'cafe-owner' },
    { richMenuId: 'r-mine', name: 'cafe-main' },
    { richMenuId: 'r-console', name: 'Spring sale' },
  ];
  assert.equal(takeDefault(undefined, menus, 'cafe'), true);
  assert.equal(takeDefault('r-old', menus, 'cafe'), true);
  assert.equal(takeDefault('r-mine', menus, 'cafe'), false);
  assert.equal(takeDefault('r-console', menus, 'cafe'), false);
  assert.equal(takeDefault('r-unknown', menus, 'cafe'), false);
});

test('supabase preflight: use, restore, create, share, or say why not', async () => {
  const { chooseProject, spareProject, supabaseProject } = await import('../scripts/oaw-supabase.mjs');
  const P = (id, name, status, created_at = '2026-01-01') => ({ id, name, status, created_at });
  const list = [P('aaa', 'shop', 'ACTIVE_HEALTHY'), P('bbb', 'old', 'INACTIVE'), P('ccc', 'blog', 'ACTIVE_HEALTHY', '2026-06-01')];
  assert.deepEqual(chooseProject('t1', 'aaa', list), { ref: 'aaa', restore: false, name: 'shop' });
  assert.equal(chooseProject('t1', 'bbb', list).restore, true);
  assert.match(chooseProject('t1', 'zzz', list).error, /看不到專案 zzz/);
  assert.deepEqual(chooseProject('t1', '', list), { create: true });
  // An earlier run made the project but could not remember it.
  assert.equal(chooseProject('t1', '', [...list, P('ddd', 't1-oa', 'COMING_UP')]).ref, 'ddd');
  // A token that may not list projects: behave as before.
  assert.deepEqual(chooseProject('t1', 'aaa', null), { ref: 'aaa', restore: false });
  assert.equal(spareProject(list).id, 'ccc');
  assert.equal(spareProject([P('bbb', 'old', 'INACTIVE')]), null);

  const run = (routes) => {
    const calls = [];
    const sb = async (path, o = {}) => {
      calls.push(`${o.method ?? 'GET'} ${path}`);
      const r = routes[`${o.method ?? 'GET'} ${path}`];
      if (r instanceof Error) throw r;
      return r ?? {};
    };
    return { calls, go: (opts = {}) => supabaseProject(sb, { px: 't1', known: '', org: '', region: 'ap-northeast-1', pass: 'p', ...opts }) };
  };
  const full = Error('api.supabase.com/v1/projects → HTTP 400：The following organization members have reached their maximum limits for the number of active free projects');
  // Free plan full: the newest working project takes the app in.
  let t = run({ 'GET /v1/organizations': [{ id: 'o1' }], 'GET /v1/projects': list, 'POST /v1/projects': full });
  assert.deepEqual(await t.go(), { ref: 'ccc', reused: 'blog' });
  // Full and nothing to share: a plain reason.
  t = run({ 'GET /v1/organizations': [{ id: 'o1' }], 'GET /v1/projects': [], 'POST /v1/projects': full });
  await assert.rejects(t.go(), /最多 2 個專案/);
  // An app that already has its project: a token limited to that project is enough (it cannot
  // list organizations), and nothing else about the account is asked.
  const noOrgs = Error('api.supabase.com/v1/organizations → HTTP 403：Missing required permission(s): organizations_read');
  t = run({ 'GET /v1/projects/aaa': P('aaa', 'shop', 'ACTIVE_HEALTHY'), 'GET /v1/organizations': noOrgs });
  assert.deepEqual(await t.go({ known: 'aaa' }), { ref: 'aaa', reused: '' });
  assert.deepEqual(t.calls, ['GET /v1/projects/aaa']);
  // Its project is paused or cannot be seen: the full look follows, and says what is wrong.
  t = run({ 'GET /v1/projects/bbb': P('bbb', 'old', 'INACTIVE'), 'GET /v1/organizations': [{ id: 'o1' }], 'GET /v1/projects': list });
  assert.deepEqual(await t.go({ known: 'bbb' }), { ref: 'bbb', reused: '' });
  assert.ok(t.calls.includes('POST /v1/projects/bbb/restore'));
  t = run({ 'GET /v1/projects/aaa': Error('x → HTTP 404：not found'), 'GET /v1/organizations': noOrgs });
  await assert.rejects(t.go({ known: 'aaa' }), /Missing required permission\(s\): organizations_read/);
  t = run({ 'GET /v1/projects/aaa': Error('x → HTTP 401：Invalid access token') });
  await assert.rejects(t.go({ known: 'aaa' }), /Supabase Token 不能用（HTTP 401：Invalid access token）/);
  // No organization yet: one is made first.
  t = run({ 'GET /v1/organizations': [], 'GET /v1/projects': [], 'POST /v1/organizations': { id: 'o9' }, 'POST /v1/projects': { id: 'new' } });
  assert.deepEqual(await t.go(), { ref: 'new', reused: '' });
  assert.ok(t.calls.includes('POST /v1/organizations'));
  // A paused project of ours is restored, never replaced.
  t = run({ 'GET /v1/organizations': [{ id: 'o1' }], 'GET /v1/projects': list });
  assert.deepEqual(await t.go({ known: 'bbb' }), { ref: 'bbb', reused: '' });
  assert.ok(t.calls.includes('POST /v1/projects/bbb/restore') && !t.calls.includes('POST /v1/projects'));
  // A dead token is named before anything is created.
  t = run({ 'GET /v1/organizations': Error('api.supabase.com/v1/organizations → HTTP 401：Unauthorized') });
  await assert.rejects(t.go(), /Supabase Token 不能用（HTTP 401：Unauthorized）/);
});

test('a new release is announced once, with its notes; the built functions know their version', async () => {
  // update-notice.ts imports the database client, so its pure parts are checked on a copy.
  const src = readFileSync('template/supabase/functions/_shared/update-notice.ts', 'utf8');
  const body = src.slice(src.indexOf('const SHAPE'), src.indexOf('/** The card for one release'));
  const newer = new Function(`${body.replace('export function newer(latest: string, mine: string)', 'function newer(latest, mine)')}; return newer;`)();
  assert.equal(newer('2026.12.26', '2026.12.25'), true);
  assert.equal(newer('2026.12.25.10', '2026.12.25.9'), true); // by number, not by text
  assert.equal(newer('2026.12.25.1', '2026.12.25'), true);
  assert.equal(newer('2026.12.25', '2026.12.25'), false);
  assert.equal(newer('2026.12.24', '2026.12.25'), false);
  assert.equal(newer('2026.12.26', ''), false); // an app that does not know its version stays quiet
  assert.equal(newer('latest', '2026.12.25'), false);
  process.env.OAW_PX = 'vt';
  render('vt', 'build-vtest');
  const shipped = JSON.parse(readFileSync('liff/version.json', 'utf8')).version;
  assert.equal(readFileSync('build-vtest/supabase/functions/_shared/version.ts', 'utf8'), `export const VERSION = '${shipped}';\n`);
  rmSync('build-vtest', { recursive: true, force: true });
});
