// Test and diagnostic builds only. No profiling script is added to dist/.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

function monitorDrags() {
  // Never retain input text, pointer positions, map state, or a history of gestures.
  const badge = document.createElement('output');
  Object.assign(badge.style, {
    position: 'fixed', bottom: '0', left: '50%', transform: 'translateX(-50%)',
    background: '#10344d', color: 'white', font: '13px system-ui',
    padding: '6px 10px', zIndex: '101', pointerEvents: 'none',
  });
  badge.textContent = 'Local diagnostics · Drag a ring handle';
  document.body.append(badge);
  let stats;
  const render = draw;
  draw = function (...args) {
    if (!stats || !drag?.moved || !drag.key?.startsWith('ring')) return render(...args);
    const before = cacheKey, start = performance.now();
    render(...args);
    const ms = performance.now() - start;
    stats.frames++;
    stats.total += ms;
    stats.max = Math.max(stats.max, ms);
    if (cacheKey !== before) stats.rebuilds++;
  };
  canvas.addEventListener('pointerdown', () => {
    stats = drag?.key?.startsWith('ring')
      ? { frames: 0, total: 0, max: 0, rebuilds: 0, moves: 0 }
      : null;
  });
  canvas.addEventListener('pointermove', () => {
    if (stats) stats.moves++;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, () => {
      if (!stats || drag) return;
      const { moves, frames, total, max, rebuilds } = stats;
      stats = null;
      if (!moves) return;
      badge.textContent = moves + ' moves · ' + frames + ' draws · ' +
        (total / Math.max(1, frames)).toFixed(1) + ' ms avg · ' + max.toFixed(1) +
        ' ms max · ' + rebuilds + ' map rebuilds';
    });
  }
}

function replay() {
  const results = [];
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  try {
    if ($('tour').open) $('tour').close();
    // Synthetic pointers have no OS capture. Use the real handlers and projection,
    // running one synchronous draw and layout per sample instead of waiting for vsync.
    canvas.setPointerCapture = () => {};
    const list = $('places');
    const changes = new MutationObserver(() => {});
    changes.observe(list, { childList: true, subtree: true, characterData: true });
    for (const fixture of ['reykjavik', 'paris']) {
      for (const mode of ['closed', 'top 5', 'all', 'no highlights']) {
        const a = matches(fixture)[0].slice(0, 3);
        s = { ...start(), a, center: a.slice(0, 2), r: [3000000, 2000000, 1000000],
          unit: 'km', z: 1.82 };
        $('near').open = mode !== 'closed';
        $('halos').checked = mode !== 'no highlights';
        $('count').value = mode === 'all' ? '7342' : '5';
        $('global').checked = mode === 'all';
        ui();
        resize();
        draw();
        nearby();
        draw();
        draw();
        const { left, top } = canvas.getBoundingClientRect();
        function pointer(m) {
          const [x, y] = projection(dest(s.a, m, 1.15));
          return { pointerId: 1, pointerType: 'mouse', button: 0,
            clientX: left + x, clientY: top + y };
        }
        canvas.onpointerdown(pointer(s.r[0]));
        check(drag?.key === 'ring00', 'Missed outer handle');
        const times = [];
        let rebuilds = 0;
        changes.takeRecords();
        for (let i = 1; i <= 40; i++) {
          const m = 3000000 - 74000 * i;
          const event = pointer(m), key = cacheKey, start = performance.now();
          canvas.onpointermove(event);
          draw();
          list.getBoundingClientRect();
          times.push(performance.now() - start);
          if (key !== cacheKey) rebuilds++;
          check(Math.abs(s.r[0] - m) < 0.01, 'Handle stopped following the pointer');
          check(s.r[1] === 2000000 && s.r[2] === 1000000, 'Crossing changed another ring');
        }
        const mutations = changes.takeRecords().length;
        times.sort((a, b) => a - b);
        results.push({ fixture, mode, frames: times.length,
          meanMs: +(times.reduce((a, b) => a + b) / times.length).toFixed(2),
          p95Ms: +times[37].toFixed(2), worstMs: +times[39].toFixed(2),
          rebuilds, mutations });
        check(!rebuilds, 'Nearby panel resized the cached basemap during the drag');
        if (mode === 'all' || mode === 'top 5') check(mutations > 0, 'No live city updates');
        // The last move was 40 km. The release event arrived a little farther in.
        canvas.onpointerup(pointer(30000));
        draw();
        check(!drag && Math.abs(s.r[0] - 30000) < 0.01, 'Missed release position');
        check(+$('slide0-0').value === 30, 'Stale radius control');
        if ($('near').open) {
          const band = bandSettings(s.r[0]);
          const expected = cities.filter((city) =>
            Math.abs(dist(city, s.a) - s.r[0]) <= band.meters && ($('global').checked || onMap(city)));
          check(nearMatches.length === expected.length &&
            nearMatches.every(({ city }) => expected.includes(city)), 'Stale final matches');
          check(list.childElementCount === Math.min(expected.length, +$('count').value),
            'Stale city rows');
        }
      }
    }
  } catch (error) {
    results.push({ failure: error.message });
  }
  document.documentElement.innerHTML = '<pre id="report"></pre>';
  document.querySelector('pre').textContent = JSON.stringify(results);
}

const html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
function inject(fn) {
  return html.replace('</html>', () => '<script>(' + fn.toString() + ')()</script></html>');
}
const browser = process.argv[2];
if (browser === '--manual') {
  const file = path.join(__dirname, 'ring-diagnostics.local.html');
  fs.writeFileSync(file, inject(monitorDrags));
  console.log('Open this local copy and drag a ring handle', file);
} else {
  if (!browser) throw Error('Supply the Chrome executable path or --manual.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quill-ring-test-'));
  const page = path.join(dir, 'replay.html');
  fs.writeFileSync(page, inject(replay));
  const result = spawnSync(browser, [
    '--headless', '--user-data-dir=' + path.join(dir, 'browser'), '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--window-size=1440,960',
    '--dump-dom', pathToFileURL(page).href,
  ], { windowsHide: true, encoding: 'utf8', timeout: 60000, maxBuffer: 30000000 });
  if (result.error) throw result.error;
  const report = result.stdout.match(/<pre id="report">([^<]+)<\/pre>/);
  if (result.status || !report) throw Error('No drag report. ' + result.stderr.slice(-300));
  const rows = JSON.parse(report[1]);
  console.table(rows);
  if (rows.length !== 8 || rows.some((r) => r.failure)) process.exitCode = 1;
}
