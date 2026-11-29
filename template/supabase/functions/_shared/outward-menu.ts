// 領航者版 事業官方帳號: publishing its menus (see outward-menu-model.ts). The pictures are
// drawn on the owner's phone (liff/owner-menu.js) and sent here.
import { richMenu } from './logic.ts';
import { lineClient, statelessToken } from './line.ts';
import { cleanOutward } from './outward-model.ts';
import { isOutward } from './outward.ts';
import { isSetupMenu, ownerMenu } from './outward-menu-model.ts';
import { PX } from './px.ts';
import { db, env, loadConfig, outwardRow, T } from './store.ts';

const SEEN = 'outward:menus'; // one row in the pending table: the first set-up is done

/**
 * LIFF action outward_menus { image, ownerImage } (owner only). The first time, when customers
 * still have no menu of the owner's own, the stored design is published to everyone and a
 * 小遊戲 cell starts as the games page. Every time, the owner's own menu is made again.
 */
export async function outwardMenus(
  userId: string,
  image: Uint8Array<ArrayBuffer>,
  ownerImage: Uint8Array<ArrayBuffer>,
  republish = false,
) {
  if (!(await isOutward())) throw Error('not_outward');
  const config = await loadConfig();
  const liff = env('LIFF_URL');
  const line = lineClient(await statelessToken(env('LINE_MSG_ID'), env('LINE_MSG_SECRET')));
  const { data: seen } = await db
    .from(T('pending'))
    .select('line_user_id')
    .eq('line_user_id', SEEN)
    .maybeSingle();
  let first = false;
  // After the owner changed what a cell opens: everyone's menu is published again as stored.
  if (republish) await line.publishMenu(richMenu(config, PX, liff), image, `${PX}-main`);
  if (!seen) {
    const { richmenus = [] } = await line.call('/v2/bot/richmenu/list', undefined, 'GET');
    const current = await line
      .call('/v2/bot/user/all/richmenu', undefined, 'GET')
      .catch(() => ({}));
    const live = richmenus.find((m: any) => m.richMenuId === current?.richMenuId);
    if (!republish && isSetupMenu(live)) {
      await line.publishMenu(richMenu(config, PX, liff), image, `${PX}-main`);
      first = true;
    }
    const cell = config.cells.findIndex((c) => c.label === '小遊戲' && c.action === 'full');
    const saved = cleanOutward(await outwardRow());
    if (cell >= 0 && saved.features.every((f) => !f)) {
      saved.features[cell] = 'games';
      await db.from(T('owner')).update({ outward: saved }).eq('id', 1);
    }
    await db
      .from(T('pending'))
      .upsert({
        line_user_id: SEEN,
        proposal: { at: Date.now() },
        created_at: new Date().toISOString(),
      });
  }
  await line.publishMenu(
    ownerMenu(config, PX, liff),
    ownerImage,
    `${PX}-owner`,
    'image/png',
    userId,
    true,
  );
  return { ok: true, first };
}
