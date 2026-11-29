// A menu cell's one-page website (see page-model.js for the markup). Colours come from the
// account's menu theme. `slot(node, pic)` lets the 設計中心 put its picture buttons on a slot.
import { parsePage } from './page-model.js';

export function loadPageCss(h) {
  if (!document.getElementById('page-css'))
    document.head.append(h('link', { id: 'page-css', rel: 'stylesheet', href: './page.css' }));
}

/** Darken a theme colour until white text reads on it. */
function deep(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  if (!Number.isFinite(n)) return '#3d4180';
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.42));
  return `rgb(${c.join(',')})`;
}

export function pageNode(
  h,
  content,
  { colors = [], imageBase = '', slot = null, src = null } = {},
) {
  const page = parsePage(content);
  const [a = '#BDD0BE', b = '#DDD5BC', c = '#B9CCCF'] = colors;
  const url = (pic) => (pic?.name ? (src?.(pic.name) ?? imageBase + pic.name) : '');
  const root = h('article', {
    class: 'pg',
    style: `--pg-a:${a};--pg-b:${b};--pg-c:${c};--pg-deep:${deep(a)}`,
  });
  const hero = h('header', { class: 'pg-hero' + (url(page.hero) ? ' has-pic' : '') });
  if (url(page.hero))
    hero.style.backgroundImage = `linear-gradient(180deg, rgba(0,0,0,.08), rgba(0,0,0,.55)), url("${url(page.hero)}")`;
  hero.append(h('h1', {}, page.title), page.sub ? h('p', {}, page.sub) : null);
  if (page.hero && slot) hero.append(slot(page.hero, 'hero'));
  root.append(hero);
  for (const s of page.sections) {
    const box = h('section', { class: 'pg-sec' }, s.title ? h('h2', {}, s.title) : null);
    let points = null;
    for (const it of s.items) {
      if (it.type !== 'point') points = null;
      if (it.type === 'point') {
        if (!points) box.append((points = h('div', { class: 'pg-points' })));
        points.append(
          h(
            'div',
            { class: 'pg-point' },
            h('b', {}, it.title),
            it.text ? h('span', {}, it.text) : null,
          ),
        );
      } else if (it.type === 'qa')
        box.append(h('details', { class: 'pg-qa' }, h('summary', {}, it.q), h('p', {}, it.a)));
      else if (it.type === 'button')
        box.append(
          h('a', { class: 'pg-btn', href: it.url, target: '_blank', rel: 'noopener' }, it.label),
        );
      else if (it.type === 'pic') {
        const fig = h('figure', { class: 'pg-pic' + (url(it) ? '' : ' empty') });
        if (url(it)) fig.append(h('img', { src: url(it), alt: it.alt, loading: 'lazy' }));
        if (slot) fig.append(slot(it, 'section', s));
        if (url(it) || slot) box.append(fig);
      } else box.append(h('p', {}, it.text));
    }
    if (box.childElementCount > (s.title ? 1 : 0)) root.append(box);
  }
  return root;
}
