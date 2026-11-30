// Starts the page. After an update the browser can still hold some of the old files for a few
// minutes, and old and new files mixed together break the layout. So: read the version fresh
// every time; when it changed since the last visit, fetch every file this page has used again
// (replacing the cached copies) before the app starts.
const KEY_V = 'oaw_version',
  KEY_F = 'oaw_files';
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode: nothing to remember */
  }
};
const files = () => {
  try {
    return JSON.parse(read(KEY_F) || '[]').filter((u) => typeof u === 'string');
  } catch {
    return [];
  }
};
const here = location.origin + location.pathname.replace(/[^/]*$/, '');

try {
  const live = await fetch('version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
  const version = typeof live?.version === 'string' ? live.version : '';
  if (version && read(KEY_V) && read(KEY_V) !== version) {
    const list = [...new Set(['style.css', 'app.js', ...files()])].slice(0, 80);
    await Promise.race([
      Promise.all(list.map((u) => fetch(here + u, { cache: 'reload' }).catch(() => null))),
      new Promise((done) => setTimeout(done, 6000)),
    ]);
    // The stylesheet in the page was read before this ran: load the fresh copy.
    const css = document.querySelector('link[href="style.css"]');
    if (css) css.href = `style.css?v=${version}`;
  }
  if (version) write(KEY_V, version);
} catch {
  /* offline or blocked: start anyway */
}

// Remember which of this app's files the page used, for the next update.
const remember = () => {
  const used = performance
    .getEntriesByType('resource')
    .map((e) => e.name.split('?')[0])
    .filter((u) => u.startsWith(here) && /\.(js|css)$/.test(u))
    .map((u) => u.slice(here.length));
  write(KEY_F, JSON.stringify([...new Set([...files(), ...used])].slice(-80)));
};
setTimeout(remember, 4000);
addEventListener('pagehide', remember);

await import('./app.js');
