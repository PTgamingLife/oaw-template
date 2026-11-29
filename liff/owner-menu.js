// 事業官方帳號: the owner's own menu. It is the customers' menu drawn a little smaller, with
// one more row that only the owner sees: 設計中心 and 管理頁. Drawn here, sent to the server.
const DONE = 'oaw-owner-menu-1';
const LAYOUT = { x: 120, width: 960, height: 648 }; // the same numbers as outward-menu.ts

/** The owner's picture (1200x810) from the customers' menu already drawn on `source`. */
export function ownerCanvas(source) {
  const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 810 });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b1d3a';
  ctx.fillRect(0, 0, 1200, 810);
  ctx.drawImage(source, LAYOUT.x, 0, LAYOUT.width, LAYOUT.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  [
    ['🎨 設計中心', '#7c8cf0'],
    ['⚙️ 管理頁', '#3d4180'],
  ].forEach(([label, colour], i) => {
    const x = i * 600 + 24,
      y = LAYOUT.height + 22,
      w = 552,
      hgt = 810 - LAYOUT.height - 44;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hgt, 36);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x + w / 2, y + hgt / 2 + 2);
  });
  return c;
}

const png = (canvas) => canvas.toDataURL('image/png').split(',')[1];

/**
 * Give the owner their menu again. `source` is the customers' menu as it was just published
 * (with its pictures); without it the stored design is drawn. `republish`: also publish that
 * drawing to everyone. Never fails the page it runs on.
 */
export async function syncOwnerMenu(call, config, drawMenu, source = null, republish = false) {
  try {
    const main = document.createElement('canvas');
    drawMenu(main, config);
    await call('outward_menus', { image: png(main), ownerImage: png(ownerCanvas(source ?? main)), republish });
    try {
      localStorage.setItem(DONE, '1');
    } catch {}
    return true;
  } catch {
    return false;
  }
}

/** The manage page calls this: the first visit on a phone sets the menus up. */
export function ownerMenuOnce(call, config, drawMenu) {
  try {
    if (localStorage.getItem(DONE)) return;
  } catch {}
  return syncOwnerMenu(call, config, drawMenu);
}
