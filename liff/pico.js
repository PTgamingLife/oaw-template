// 煩惱獸 皮可 on the orb page: the mascot that grows with use. Small orbs (how often you talked
// to it) and ⚡ (each 回顧) circle around it; a tap pulls them in, and when both halves of the bar
// are full it glows and the next tap makes it grow. Movement is done with CSS on the still
// pictures; a blink or a tongue is the same picture with only the face changed, swapped in briefly.
const MOODS = ['m-hop', 'm-tilt', 'm-pop', 'm-proud', 'm-shy', 'm-step'];
const pic = (name) => `assets/pico/${name}.webp`;
// The pictures keep the stages' real proportions; the small ones are shown larger on the page.
const SCALE = [1.9, 1.65, 1.3, 1.12, 1];
const EMPTY = { name: '皮可', stage: 0, image: 'egg', floatTalk: 0, floatRev: 0, bar: { talk: 0, rev: 0 }, ready: false, grown: false };

/** The egg shows more of what is inside as it gets closer to hatching. */
export const eggLook = (bar) => (Math.min(bar.talk, bar.rev) >= 1 ? 'egg-peek' : bar.talk >= 0.5 || bar.rev >= 1 ? 'egg-peek-half' : 'egg');
/** How many small orbs and bolts to draw (a handful stands for many). */
export const floaters = (p) => ({ orbs: Math.min(10, Math.ceil(p.floatTalk / 3)), bolts: Math.min(4, p.floatRev) });

/** `ui` = { h, sheet, notice }, `call(action, extra)` talks to the server. Returns { el, stop }. */
export function pico(ui, start, call) {
  const { h, sheet, notice } = ui;
  let p = { ...EMPTY, ...(start ?? {}) },
    busy = false,
    timer = 0;
  const still = () => (p.stage === 0 ? eggLook(p.bar) : p.image);
  const img = h('img', { alt: '', src: pic(still()) });
  const ring = h('div', { class: 'ring', 'aria-hidden': 'true' });
  const talk = h('i', { class: 'xp-talk' }),
    rev = h('i', { class: 'xp-rev' });
  const name = h('button', { class: 'pico-name', type: 'button' });
  const fig = h('span', { class: 'pico-fig' }, img);
  const body = h('button', { class: 'pico-body', type: 'button' }, fig, ring);
  const el = h('div', { class: 'mascot pico' }, body, h('div', { class: 'xp', role: 'img' }, talk, rev), name);
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The face pictures are loaded ahead so a blink never flashes an empty frame.
  const preload = () => p.stage > 0 && ['blink', 'tongue'].forEach((f) => (new Image().src = pic(`${p.image}-${f}`)));

  function draw() {
    img.src = pic(still());
    fig.style.setProperty('--s', String(SCALE[p.stage] ?? 1));
    body.classList.toggle('glow', p.ready);
    const f = floaters(p);
    ring.replaceChildren(
      ...Array.from({ length: f.orbs }, (_, i) => h('span', { class: 'bit orb-bit', style: `--a:${(360 / Math.max(1, f.orbs + f.bolts)) * i}deg` })),
      ...Array.from({ length: f.bolts }, (_, i) => h('span', { class: 'bit bolt-bit', style: `--a:${(360 / Math.max(1, f.orbs + f.bolts)) * (f.orbs + i)}deg` }, '⚡')),
    );
    talk.style.width = `${p.bar.talk * 50}%`;
    rev.style.width = `${p.bar.rev * 50}%`;
    name.textContent = `煩惱獸 ${p.name}`;
    const food = p.floatTalk + p.floatRev;
    const say = p.grown ? '已經長成最成熟的樣子' : p.ready ? '養分夠了，點一下就會長大' : food ? '點一下，把光球和心電感應吸進來' : '多跟它說話、做回顧，它就會長大';
    body.setAttribute('aria-label', `煩惱獸 ${p.name}。${say}`);
    el.querySelector('.xp').setAttribute('aria-label', `成長進度：對話 ${Math.round(p.bar.talk * 100)}%，心電感應 ${Math.round(p.bar.rev * 100)}%`);
    preload();
  }
  const face = (kind, ms) => {
    if (p.stage === 0 || busy) return;
    img.src = pic(`${p.image}-${kind}`);
    setTimeout(() => !busy && (img.src = pic(still())), ms);
  };
  const move = (cls, ms) => {
    img.className = '';
    void img.offsetWidth;
    img.className = cls;
    setTimeout(() => (img.className = ''), ms);
  };
  async function tap() {
    if (busy) return;
    if (p.floatTalk + p.floatRev > 0) {
      busy = true;
      ring.classList.add('eat');
      await new Promise((done) => setTimeout(done, quiet ? 0 : 650));
      const r = await call('pico_eat').catch(() => null);
      ring.classList.remove('eat');
      busy = false;
      if (r?.pico) p = r.pico;
      draw();
      if (!quiet) move('m-pop', 700);
      return;
    }
    if (p.ready) {
      busy = true;
      if (!quiet) img.className = 'grow';
      await new Promise((done) => setTimeout(done, quiet ? 0 : 900));
      const r = await call('pico_evolve').catch(() => null);
      img.className = '';
      busy = false;
      if (r?.pico) p = r.pico;
      draw();
      if (r?.pico) notice(`${p.name}長大了`, '它更了解你了。繼續跟它說話、做回顧，它會再長大。');
      return;
    }
    if (quiet) return;
    Math.random() < 0.35 ? face('tongue', 900) : move(MOODS[Math.floor(Math.random() * MOODS.length)], 1700);
  }
  body.addEventListener('click', tap);
  name.addEventListener('click', () => {
    const input = h('input', { id: 'pico-name', maxlength: '8', 'aria-label': '名字' });
    input.value = p.name;
    sheet('幫牠取名字', '最多 8 個字。', [
      ['儲存', async () => {
        const r = await call('pico_name', { name: input.value }).catch(() => null);
        if (r?.pico) (p = r.pico), draw();
      }],
      ['取消', null, 'ghost'],
    ], [input], true);
  });
  if (!quiet) timer = setInterval(() => face('blink', 170), 3900);
  draw();
  return { el, stop: () => clearInterval(timer) };
}
