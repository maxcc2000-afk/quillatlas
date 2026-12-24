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

    for (const proj of ['3D Globe', 'Equal Earth']) {
      for (const mode of ['closed', 'top 5', 'all']) {
        s = { ...start(), proj, zones: true, z: 2, unit: 'km', r: [3000000, 2000000, 1000000] };
        $('near').open = mode !== 'closed';
        $('halos').checked = true;
        $('count').value = mode === 'all' ? '7342' : '5';
        $('global').checked = mode === 'all';
        ui();
        draw();
        draw();
        const { left, top } = canvas.getBoundingClientRect();
        const [x, y] = projectMarker(s.a);
        const pointer = (i) => ({ pointerId: 1, pointerType: 'mouse', button: 0,
          clientX: left + x + i * 4, clientY: top + y + i * 2 });
        canvas.onpointerdown(pointer(0));
        check(drag?.key === 'a', proj + ': missed the centroid for profiling');
        const times = [];
        let rebuilds = 0;
        changes.takeRecords();
        for (let i = 1; i <= 32; i++) {
          const event = pointer(i), key = cacheKey, start = performance.now();
          canvas.onpointermove(event);
          draw();
          list.getBoundingClientRect();
          times.push(performance.now() - start);
          if (key !== cacheKey) rebuilds++;
          check(dist(s.a, pos(event)[2]) < 0.01, proj + ': center did not track the pointer');
        }
        const mutations = changes.takeRecords().length;
        times.sort((a, b) => a - b);
        results.push({ fixture: proj, mode: 'centroid · ' + mode, frames: times.length,
          meanMs: +(times.reduce((a, b) => a + b) / times.length).toFixed(2),
          p95Ms: +times[30].toFixed(2), rebuilds, mutations });
        check(!rebuilds, proj + ': the inspector invalidated the basemap during centroid drag');
        if (mode !== 'closed') check(mutations > 0, proj + ': city results stopped updating during centroid drag');
        const release = pointer(33), expectedPoint = pos(release)[2];
        canvas.onpointerup(release);
        draw();
        check(!drag && dist(s.a, expectedPoint) < 0.01, proj + ': missed the centroid release position');
        if ($('near').open) {
          const { meters } = bandSettings(s.r[0]);
          const expected = cities.filter((city) => Math.abs(dist(city, s.a) - s.r[0]) <= meters &&
            ($('global').checked || onMap(city)));
          check(nearMatches.length === expected.length && nearMatches.every(({ city }) => expected.includes(city)),
            proj + ': stale city matches after centroid release');
        }
      }
    }

    // A pointer can cross a curved world edge between two events. Start close
    // to the seam so a growing ring meets the edge well before its limit.
    for (const proj of ['3D Globe', 'Mollweide', 'Robinson']) {
      const a = proj === '3D Globe' ? [0, 0, 'Test center'] : [140, 0, 'Test center'];
      s = { ...start(), a, proj, center: [0, 0], r: [1000000], unit: 'km', z: 1 };
      $('near').open = false;
      ui();
      draw();
      const [cx, cy] = projection(a);
      const [x, y] = projection(dest(a, s.r[0], 1.15));
      const run = Math.hypot(x - cx, y - cy);
      const dx = (x - cx) / run, dy = (y - cy) / run;
      const { left, top } = canvas.getBoundingClientRect();
      const pointer = (n) => ({ pointerId: 1, pointerType: 'mouse', button: 0,
        clientX: left + x + n * dx, clientY: top + y + n * dy });
      let edge = 0;
      while (edge < w + h && inverse(x + edge * dx, y + edge * dy)) edge += 2;
      check(edge < w + h, proj + ': no edge in drag path');
      canvas.onpointerdown(pointer(0));
      check(drag?.key === 'ring00', proj + ': missed handle');
      canvas.onpointermove(pointer(edge + 12));
      const first = s.r[0];
      canvas.onpointermove(pointer(edge + 42));
      const farther = s.r[0];
      canvas.onpointermove(pointer(edge + 22));
      const back = s.r[0];
      canvas.onpointerup(pointer(edge + 32));
      check(!drag && first > 1000000 && first < back && back < s.r[0] && s.r[0] < farther,
        proj + ': outside moves or release failed to adjust the ring');

      s.r[0] = 1000000;
      ui();
      draw();
      canvas.onpointerdown(pointer(0));
      canvas.onpointermove(pointer(edge + 30));
      canvas.onpointermove(pointer(edge / 2));
      const returnPoint = inverse(x + edge * dx / 2, y + edge * dy / 2);
      check(Math.abs(s.r[0] - dist(a, returnPoint)) < 0.01, proj + ': re-entry lost the pointer');
      canvas.onpointercancel(pointer(edge + 30));
      check(!drag && Math.abs(s.r[0] - dist(a, returnPoint)) < 0.01, proj + ': cancel moved the radius');
      results.push({ fixture: proj, mode: 'projection edge' });
    }

    for (const proj of Object.keys(views)) {
      const polar = proj.includes('polar');
      const north = proj !== 'North polar';
      const lat = north ? 90 : -90;
      s = { ...start(), a: point([0, polar ? lat * 0.64 : 20]), proj, center: [0, 0], r: [1200000] };
      ui();
      draw();
      const { left, top } = canvas.getBoundingClientRect();
      const pointer = (x, y) => ({ pointerId: 1, pointerType: 'mouse', button: 0,
        clientX: left + x, clientY: top + y });
      const [x, y] = projectMarker(s.a), [[west, upper], [east, lower]] = extent;
      canvas.onpointerdown(pointer(x, y));
      check(drag?.key === 'a', proj + ': missed the centroid');
      const outsideX = east + 70;
      canvas.onpointermove(pointer(outsideX, (upper + lower) / 2));
      const first = s.a;
      canvas.onpointermove(pointer(outsideX, (upper + lower) / 2 - 45));
      check(dist(first, s.a) > 1000 || polar, proj + ': centroid did not slide outside the edge');
      if (globe) {
        const [px, py] = projectMarker(s.a), [cx, cy] = projection.translate();
        check(Math.abs(Math.hypot(px - cx, py - cy) - r) < 0.5, 'Globe center was not on the rim');
      } else {
        const [poleX, poleY] = projectMarker([0, lat]);
        const dx = poleX - x, dy = poleY - y, length = Math.hypot(dx, dy);
        const release = pointer(poleX + 24 * dx / length, poleY + 24 * dy / length);
        canvas.onpointerup(release);
        check(!drag && s.a[1] === lat, proj + ': release did not place the centroid at the pole');
      }
      if (drag) canvas.onpointerup(pointer(outsideX, (upper + lower) / 2 - 60));
      draw();
      check(!drag && $('a').value === cardinal(s.a), proj + ': release did not refresh coordinates');

      if (proj !== '3D Globe') {
        // Sweep diagonally beyond the outline, where several cursor points
        // previously mapped to the same corner even while the mouse moved.
        const edge = {};
        const samples = [upper - 100, upper - 75, upper - 50].map((v) => {
          const p = pointAtMapEdge(edge, east + 85, v);
          return p && projectMarker(p);
        });
        check(samples.every(Boolean) && Math.hypot(samples[2][0] - samples[0][0], samples[2][1] - samples[0][1]) > 1,
          proj + ': pointer movement stalled beyond a corner');

        for (const pole of [-90, 90]) {
          s.a = point([42, pole]);
          const circles = [];
          const arc = ctx.arc;
          ctx.arc = function (u, v, radius, ...args) {
            circles.push([u, v, radius]);
            return arc.call(this, u, v, radius, ...args);
          };
          draw();
          ctx.arc = arc;
          const [u, v] = projectMarker(s.a);
          check(circles.some(([x, y, radius]) => radius >= 5 && Math.hypot(x - u, y - v) < 0.01) &&
            nearestHandle(u, v, false) === 'a', proj + ': the pole centroid was not drawn and draggable');
        }
      }
      results.push({ fixture: proj, mode: 'centroid edge drag' });
    }

    for (const proj of Object.keys(views).filter((name) => name !== '3D Globe')) {
      s = { ...start(), proj };
      ui();
      draw();
      const { left, top } = canvas.getBoundingClientRect();
      const pointer = (x, y) => ({ pointerId: 1, pointerType: 'mouse', button: 0,
        clientX: left + x, clientY: top + y, preventDefault() {} });
      const x = w / 2 + 40, y = h * 0.476 + 8, point = inverse(x, y);
      check(point, proj + ': no map at the zoom anchor');
      canvas.onwheel({ ...pointer(x, y), deltaY: -400 });
      draw();
      const [u, v] = projection(point);
      check(Math.hypot(u - x, v - y) < 0.01, proj + ': unconstrained zoom lost the cursor anchor');
      clearTimeout(zoomTimer);
      zoomTimer = null;

      canvas.onpointerdown(pointer(x, y));
      check(drag && !drag.key, proj + ': missed the pan gesture');
      canvas.onpointermove(pointer(x + 180, y - 430));
      canvas.onpointerup(pointer(x + 180, y - 430));
      draw();
      // Exercise a large offset of the kind stored in older shared views.
      s.pan = [18, -18];
      draw();
      while (s.z > 1) {
        $('minus').click();
        draw();
      }
      const [[west, north], [east, south]] = extent;
      check(Math.abs((west + east) / 2 - w / 2) < 0.01 &&
        Math.abs((north + south) / 2 - (h - 33) / 2) < 0.01 && !s.pan,
        proj + ': zoom-out kept an old camera offset');
      check(!inverse(w / 2, 4), proj + ': expected a blank map margin');
      const center = s.center[0], selection = s.a;
      canvas.onpointerdown(pointer(w / 2, 4));
      canvas.onpointermove(pointer(w / 2 + 30, 4));
      canvas.onpointerup(pointer(w / 2 + 30, 4));
      check(s.center[0] !== center && s.a === selection, proj + ': blank area did not accept a pan');
      results.push({ fixture: proj, mode: 'pan and zoom out' });
    }

    s = { ...start(), zones: true };
    ui();
    draw();
    check(cityLabels.length && zoneBadges.length, 'Missing map detail at rest');
    drag = { moved: true };
    draw();
    check(!cityLabels.length && !edgeBoxes.length && !zoneBadges.length, 'Map detail persisted during pan');
    drag = null;
    draw();
    check(cityLabels.length && zoneBadges.length, 'Map detail did not return after pan');
    results.push({ fixture: '3D Globe', mode: 'details on release' });

    function hover(p) {
      const [x, y] = projection(p), box = canvas.getBoundingClientRect();
      canvas.onpointermove({ pointerType: 'mouse', clientX: box.left + x, clientY: box.top + y });
    }
    hover(dest(s.a, s.r[0], 0.8));
    check($('coords').hidden, 'Ring boundary displayed a coordinate label');
    hover(s.a);
    check(!$('coords').hidden && $('coords').firstElementChild.textContent === cardinal(s.a, 4) &&
      $('coords').lastElementChild.textContent === pointZoneLabel(s.a), 'Missing UTC offset on a ring center');
    const coordinateStyle = getComputedStyle($('coords').firstElementChild);
    const offsetStyle = getComputedStyle($('coords').lastElementChild);
    const fullWidth = $('coords').offsetWidth;
    check(coordinateStyle.color === offsetStyle.color && coordinateStyle.fontFamily === offsetStyle.fontFamily &&
      parseFloat(offsetStyle.fontSize) < parseFloat(coordinateStyle.fontSize) && offsetStyle.textAlign === 'center',
      'UTC readout styling did not match');
    s.c = [...s.b];
    ui();
    draw();
    check(intersections.length, 'Missing ring intersections');
    hover(intersections[0].p);
    check(!$('coords').hidden && !$('coords').firstElementChild.hidden &&
      $('coords').lastElementChild.textContent === pointZoneLabel(intersections[0].p), 'Intersection omitted its UTC offset');

    s.mode = 1;
    s.view = 'Line';
    ui();
    draw();
    hover(dest(s.a, lengthM() / 2, bearing(s.a, s.b)));
    check($('coords').hidden, 'Measurement line displayed a coordinate label');
    hover(s.b);
    check(!$('coords').hidden && $('coords').lastElementChild.textContent === pointZoneLabel(s.b),
      'Missing UTC offset on the measurement endpoint');

    const delhi = [77.21, 28.61];
    confirmPlacement(delhi);
    check($('position').textContent === cardinal(delhi) && pointZoneLabel(delhi) === 'UTC+5:30',
      'Wrong placement text or half-hour offset');
    s = { ...start(), a: point(delhi), center: delhi, zones: true };
    ui();
    const text = [];
    const write = ctx.fillText;
    ctx.fillText = function (value, x, y, ...args) {
      text.push({ value, x, y, font: this.font, color: this.fillStyle });
      return write.call(this, value, x, y, ...args);
    };
    draw();
    ctx.fillText = write;
    check(text.some(({ value }) => value === cardinal(delhi)) &&
      !text.some(({ value, font }) => value === 'UTC+5:30' && font.includes('12px')),
      'The map did not keep the standalone coordinate label');
    hover(s.a);
    check(!$('coords').hidden && $('coords').firstElementChild.hidden &&
      $('coords').lastElementChild.textContent === 'UTC+5:30' && $('coords').offsetWidth < fullWidth,
      'Coordinate centroid did not get a compact, UTC-only callout');
    results.push({ fixture: 'Highlighted points', mode: 'UTC offsets' });

    const pointKey = ([x, y]) => (x === 180 ? -180 : +x.toFixed(6)) + ',' + +y.toFixed(6);
    const edges = new Set(), vertices = new Set(), endpoints = new Map();
    for (const line of zoneLines.coordinates) {
      for (const p of [line[0], line.at(-1)]) if (Math.abs(p[1]) < 90) {
        const key = pointKey(p);
        endpoints.set(key, (endpoints.get(key) || 0) + 1);
      }
      for (let i = 1; i < line.length; i++) {
        const a = pointKey(line[i - 1]), b = pointKey(line[i]);
        const key = a < b ? a + ';' + b : b + ';' + a;
        check(a !== b && !edges.has(key), 'Display mesh contains a duplicate edge');
        edges.add(key);
        vertices.add(a);
        vertices.add(b);
      }
    }
    check(edges.size > 20000 && ![...endpoints.values()].includes(1), 'Display mesh contains an unsupported end');
    for (const [name, bounds, layer, ratio] of [
      ['Morocco–Algeria', [-4, 30.1, -1.4, 32.2], borders.coordinates, 0.9],
      ['Myanmar–Thailand', [97, 15, 99, 18.6], borders.coordinates, 0.9],
      ['Finnmark', [24, 68, 30, 70.7], borders.coordinates, 0.9],
      ['Andes', [-71, -19, -68, -12], borders.coordinates, 0.9],
      ['Volgograd–Astrakhan', [44.8, 46, 47.6, 50.5], layers.states.map((state) => state[3]), 0.7],
      ['Karakol', [79.4, 42.1, 80.5, 43], borders.coordinates, 0.9],
    ]) {
      const [west, south, east, north] = bounds;
      const region = [...new Set(layer.flat().filter(([x, y]) => x > west && x < east && y > south && y < north).map(pointKey))];
      check(region.length > 10 && region.filter((key) => vertices.has(key)).length >= region.length * ratio,
        name + ' did not reuse its basemap border');
    }
    check(!zoneLines.coordinates.some((line) => line.every(([x, y]) => x > 110 && x < 116 && y > 7 && y < 13) &&
      pointKey(line[0]) === pointKey(line.at(-1))), 'Offshore outlines persisted west of Palawan');
    check(zoneLines.coordinates.some((line) => line.every(([x, y]) => x > 146 && x < 158 && y > 44 && y < 53) &&
      pointKey(line[0]) === pointKey(line.at(-1))), 'A visible Kuril island lost its outline');
    s.labels = 2;
    const paintMap = paint;
    const shapes = [];
    paint = function (shape, ...args) {
      shapes.push(shape);
      return paintMap(shape, ...args);
    };
    draw();
    paint = paintMap;
    check(shapes.includes(zoneLines) && !shapes.includes(borders), 'Hidden borders changed the time-zone overlay');
    results.push({ fixture: 'World time-zone mesh', mode: 'topology and national, state, and offshore checks' });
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
  if (rows.length !== 37 || rows.some((r) => r.failure)) process.exitCode = 1;
}
