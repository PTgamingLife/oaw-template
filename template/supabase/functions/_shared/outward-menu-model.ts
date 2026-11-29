// 領航者版 事業官方帳號: the owner's own menu (pure). Customers get the designed menu; the owner
// gets the same menu a little smaller, with one more row only they see: 設計中心 and 管理頁.
import { menuAreas, MENU_SIZE, richMenu, type Config } from './logic.ts';

/** Where the customer menu sits inside the owner's picture, and the row under it. */
export const OWNER_LAYOUT = { x: 120, width: 960, height: 648 };

/** The owner's own menu: every cell of the customer menu, then 設計中心 and 管理頁. */
export function ownerMenu(config: Config, px: string, liffUrl: string) {
  const k = OWNER_LAYOUT.width / MENU_SIZE.width;
  const main = richMenu(config, px, liffUrl);
  const cells = menuAreas(config.grid).map(({ bounds }, i) => ({
    bounds: {
      x: Math.round(OWNER_LAYOUT.x + bounds.x * k),
      y: Math.round(bounds.y * k),
      width: Math.round(bounds.width * k),
      height: Math.round(bounds.height * k),
    },
    action: main.areas[i].action,
  }));
  const row = {
    y: OWNER_LAYOUT.height,
    width: MENU_SIZE.width / 2,
    height: MENU_SIZE.height - OWNER_LAYOUT.height,
  };
  return {
    size: MENU_SIZE,
    selected: true,
    name: `${px}-owner`,
    chatBarText: main.chatBarText,
    areas: [
      ...cells,
      {
        bounds: { x: 0, ...row },
        action: { type: 'uri', label: '設計中心', uri: `${liffUrl}?view=design` },
      },
      {
        bounds: { x: row.width, ...row },
        action: { type: 'uri', label: '管理頁', uri: `${liffUrl}?view=outward` },
      },
    ],
  };
}

/** A menu made at setup for a secretary account (打開秘書 + 光球), not one the owner designed. */
export const isSetupMenu = (menu: any) =>
  !menu || (menu.areas ?? []).some((a: any) => String(a?.action?.uri ?? '').includes('view=orbs'));
