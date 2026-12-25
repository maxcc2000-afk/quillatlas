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
        s = { ...start(), proj, zones: true, z: 2, unit: 'km', r: [3000000, 2000000, 1000000],
          bandPreference: mode === 'all' ? 160000 : undefined };
        $('near').open = mode !== 'closed';
        $('halos').checked = true;
        $('count').value = mode === 'all' ? '7342' : '5';
        $('global').checked = mode === 'all';
        ui();
        draw();
        draw();
        const initialMatches = nearMatches;
        if (mode === 'all') check(initialMatches.length >= 100, 'The dense drag fixture had too few city matches');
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
        if (mode === 'top 5') check(mutations > 0, proj + ': small city results stopped updating during centroid drag');
        if (mode === 'all') {
          const { meters } = bandSettings(s.r[0]);
          const live = cities.filter((city) => onMap(city) && Math.abs(dist(city, s.a) - s.r[0]) <= meters);
          check(!mutations && nearMatches === initialMatches, proj + ': dense city rows changed during centroid drag');
          check(live.length === highlightMarkers.length && live.every((city) => pinnedCities.has(city)),
            proj + ': dense city dots did not track the moving ring');
        }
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

    $('near').open = false;
    const actualObstacles = updateObstacles;
    function checkDistanceLabels(expected = s.r) {
      const labels = new Map(), fillText = ctx.fillText;
      ctx.fillText = function (name, x, y, ...args) {
        if (name === s.a[2] || s.r.some((m) => name === fmt(m))) {
          const width = ctx.measureText(name).width + 16;
          labels.set(name, [x - width / 2, y - 16, width]);
        }
        return fillText.call(this, name, x, y, ...args);
      };
      try {
        draw();
      } finally {
        ctx.fillText = fillText;
      }
      for (const m of s.r) {
        const box = labels.get(fmt(m));
        if (!expected.includes(m)) {
          check(!box, s.proj + ': an obscured ring showed a detached label');
          continue;
        }
        check(box, s.proj + ': distance label disappeared');
        const [l, t, width] = box;
        check(l >= 1 && t >= 1 && l + width <= w - 1 && t + 24 <= h - 1 &&
          !covered(l, t, width, 24), s.proj + ': label overlapped a control or screen edge');
      }
      return labels;
    }
    for (const proj of Object.keys(views)) {
      const lat = proj === 'North polar' ? 70 : proj === 'South polar' ? -70 : 0;
      s = { ...start(), proj, center: [0, lat], a: point([0, lat]), r: [1250000], z: 1.25, zones: false };
      updateObstacles = () => { obstacles = []; mapLeft = 0; };
      checkDistanceLabels();
      const [x, y] = projection(dest(s.a, s.r[0], 1.15));
      updateObstacles = () => { obstacles = [[x - 34, y - 34, 68, 68]]; };
      checkDistanceLabels();
      const mark = ringMarks.find(([key]) => key === 'ring00');
      check(mark && !covered(mark[1], mark[2]) && nearestHandle(mark[1], mark[2], false) === 'ring00',
        proj + ': relocated distance marker could not be dragged');
      check(Math.abs(dist(s.a, inverse(mark[1], mark[2])) - s.r[0]) < 0.01,
        proj + ': relocated distance marker drifted off the ring');
      results.push({ fixture: proj, mode: 'distance label avoids controls' });
    }
    updateObstacles = actualObstacles;
    s = { ...start(), proj: '3D Globe', center: [-86, 0], a: point([0, 0]), r: [1500000], zones: false };
    checkDistanceLabels();
    check(d3.geoDistance(dest(s.a, s.r[0], 1.15), s.center) > Math.PI / 2 && ringMarks.length === 1,
      'Ring handle did not move to the visible hemisphere');
    s.center = [180, 0];
    s.r.push(2000000);
    check(!checkDistanceLabels([]).has(s.a[2]), 'The globe labeled a fully hidden centroid');
    check(ringMarks.length === 0, 'The globe showed a handle for a fully hidden ring');
    s = { ...start(), proj: 'Mercator', center: [-60, 0], a: point([116, 5]), r: [1500000], z: 4, zones: false };
    check(!checkDistanceLabels([]).has(s.a[2]), 'The flat map labeled a fully offscreen centroid');
    check(ringMarks.length === 0, 'The flat map showed a handle for a fully offscreen ring');
    s.z = 1;
    updateObstacles = () => { obstacles = []; mapLeft = 0; };
    checkDistanceLabels();
    check(ringMarks.length === 1 && ringMarks[0][1] < w / 2 && projection(s.a)[0] > w / 2,
      'The flat map did not keep the handle on the visible wrapped arc');
    updateObstacles = actualObstacles;
    results.push({ fixture: 'Distance labels', mode: 'globe horizon, wrapped arc and offscreen rings' });

    s = { ...start(), proj: '3D Globe', center: [0, 0], a: point([0, 0]), r: [1800000], zones: false };
    updateObstacles = () => { obstacles = []; mapLeft = 0; };
    const distance = fmt(s.r[0]);
    const markerBoxes = checkDistanceLabels();
    const preferredBox = markerBoxes.get(distance);
    const centerBox = markerBoxes.get(s.a[2]);
    const [l, t, width] = preferredBox;
    const ordinaryCity = [...inverse(l + width / 2, t + 10), 'Test city'];
    const map = basemap, highlights = visibleHighlights;
    basemap = (...args) => {
      map(...args);
      cityLabels = [[l, t, width, ordinaryCity, l + width / 2, t + 10]];
    };
    check(checkDistanceLabels().get(distance).every((n, i) => n === preferredBox[i]),
      'Ordinary map text displaced the distance label');
    const oldStroke = ctx.stroke;
    let leaders = 0;
    ctx.stroke = function (...args) {
      if (ctx.lineWidth === 0.8 && ctx.strokeStyle === s.inks[0].toLowerCase()) leaders++;
      return oldStroke.apply(this, args);
    };
    $('near').open = true;
    $('halos').checked = true;
    visibleHighlights = () => [{ city: ordinaryCity }];
    const [shiftedLeft, shiftedTop] = checkDistanceLabels().get(distance);
    const [cityX, cityY] = projection(ordinaryCity);
    check((shiftedLeft >= cityX + 12 || shiftedLeft + width <= cityX - 12 ||
      shiftedTop >= cityY + 12 || shiftedTop + 24 <= cityY - 12) && leaders === 0,
      'A highlighted city failed to move the distance label without a leader');
    ctx.stroke = oldStroke;
    basemap = map;
    visibleHighlights = highlights;
    $('near').open = false;
    s.r = [1800000];
    const inner = checkDistanceLabels().get(distance);
    s.r = [1801000, 1800000];
    const sorted = checkDistanceLabels();
    check(sorted.get(distance).every((n, i) => n === inner[i]), 'Outer ring displaced the inner label');
    s.r = [80000, 1800000];
    check(checkDistanceLabels().get(s.a[2]).every((n, i) => n === centerBox[i]),
      'A ring displaced the centroid label');
    updateObstacles = actualObstacles;
    results.push({ fixture: 'Distance labels', mode: 'ordinary text, highlighted cities and ring priority' });

    s = { ...start(), proj: '3D Globe', center: [0, 0], a: point([0, 0]), r: [300000, 2200000], zones: false };
    updateObstacles = () => { obstacles = []; mapLeft = 0; };
    checkDistanceLabels();
    const [centroidX, centroidY] = projectMarker(s.a);
    // Put the open menu next to the dot and block the standard placements above and below it.
    updateObstacles = () => {
      obstacles = [[0, 0, centroidX - 5, h], [centroidX - 5, centroidY - 17, 180, 8],
        [centroidX - 5, centroidY + 11, 180, 8]];
    };
    const centerAtEdge = checkDistanceLabels().get(s.a[2]);
    check(centerAtEdge && !covered(centerAtEdge[0], centerAtEdge[1], centerAtEdge[2], 24),
      'Visible centroid lost its coordinates beside an open menu');
    updateObstacles = () => { obstacles = [[0, 0, centroidX + 28, h]]; };
    const outsideMenu = checkDistanceLabels([s.r[1]]);
    check(!outsideMenu.has(s.a[2]) && ringMarks.some(([key]) => key === 'ring01'),
      'A covered centroid was labeled or a visible outer ring was lost');
    updateObstacles = actualObstacles;
    results.push({ fixture: 'Map menus', mode: 'visible centroid and obscured inner ring' });

    function coordinateLabels() {
      const names = new Map(), fillText = bg.fillText;
      bg.fillText = function (text, x, y, ...args) {
        if (/^\d+(?:\.\d+)?°[NSEW]$/.test(text)) names.set(text, [x, y - 3]);
        return fillText.call(this, text, x, y, ...args);
      };
      try {
        edgeLabels(grids.get(gridStep));
      } finally {
        bg.fillText = fillText;
      }
      return names;
    }
    for (const proj of Object.keys(views)) {
      s = { ...start(), proj, center: [0, 0], z: 1.2, zones: false, degrees: true };
      updateObstacles = () => { obstacles = []; mapLeft = 0; };
      draw();
      const before = coordinateLabels();
      check([...before.keys()].some((text) => /[NS]$/.test(text)) &&
        [...before.keys()].some((text) => /[EW]$/.test(text)), proj + ': grid labels lost one coordinate axis');
      obstacles = [[0, 0, 160, h], [0, h - 100, w, 100]];
      const after = coordinateLabels();
      check(after.size && [...after.values()].every(([x, y]) => !covered(x - 22, y - 9, 44, 18)),
        proj + ': grid label was drawn behind a menu');
      if (proj === 'Mercator') {
        const [parallel, [left]] = [...before].filter(([text]) => /[NS]$/.test(text))
          .sort((a, b) => Math.abs(a[1][1] - h / 2) - Math.abs(b[1][1] - h / 2))[0];
        obstacles = [[0, 0, left + 55, h]];
        const shiftedWest = coordinateLabels().get(parallel);
        check(shiftedWest && shiftedWest[0] > left, 'Latitude label did not slide inward from the left');
        const [meridian, [, bottom]] = [...before].filter(([text]) => /[EW]$/.test(text))
          .sort((a, b) => Math.abs(a[1][0] - w / 2) - Math.abs(b[1][0] - w / 2))[0];
        obstacles = [[0, bottom - 50, w, h - bottom + 50]];
        const shiftedSouth = coordinateLabels().get(meridian);
        check(shiftedSouth && shiftedSouth[1] < bottom, 'Longitude label did not slide up from the bottom');
      }
      results.push({ fixture: proj, mode: 'coordinate labels follow visible grid lines around menus' });
    }
    updateObstacles = actualObstacles;

    s = { ...start(), proj: '3D Globe', center: [-72, 9], r: [2185.8 * 1609.344], z: 7,
      bandPreference: 50 * 1609.344 };
    setNearby({ ...defaultNearby, open: true, count: allNearbyCount });
    for (const miles of [2185.8, 2209.6]) {
      s.r[0] = miles * factor();
      draw();
      const expected = cities.filter((city) => Math.abs(dist(city, s.a) - s.r[0]) <= s.bandPreference);
      const guanare = expected.find((city) => city[2] === 'Guanare');
      check(nearMatches.length === expected.length && expected.length === list.childElementCount &&
        nearMatches.every(({ city }) => expected.includes(city)), 'All did not list every catalog match');
      check(guanare && nearMatches.findIndex(({ city }) => city === guanare) >= 10 && pinnedCities.has(guanare),
        'Guanare was not highlighted beyond the first ten results');
    }
    check($('global').disabled && $('global').checked && $('nearScope').title.includes('worldwide') &&
      $('nearScope').getBoundingClientRect().height > 0, 'All hid the map-view checkbox or failed to explain its scope');
    const populationOrder = nearMatches.map(({ city }) => city);
    check($('nearSort').value === 'population' && populationOrder.every((city, i) =>
      i === 0 || cityPopulation(populationOrder[i - 1]) >= cityPopulation(city)),
      'Nearby cities did not default to population order');
    $('nearSort').value = 'distance';
    $('nearSort').dispatchEvent(new Event('input'));
    check(nearMatches.length === populationOrder.length && nearMatches.every(({ delta }, i) =>
      i === 0 || Math.abs(nearMatches[i - 1].delta) <= Math.abs(delta)),
      'Closest to ring did not rank both sides by distance to the boundary');
    check(nearMatches.slice(0, 10).some(({ delta }) => delta < 0) &&
      nearMatches.slice(0, 10).some(({ delta }) => delta > 0), 'The closest results did not mix inside and outside matches');
    const closestView = viewCode();
    const legacyView = JSON.parse(decodeURIComponent(closestView.slice(1)));
    delete legacyView.nearby.sort;
    check(load(encodeView(legacyView)) && $('nearSort').value === 'population', 'Older view links lost the default sort');
    check(load(closestView) && $('nearSort').value === 'distance', 'The selected sort did not follow its view link');
    $('count').value = String(inViewNearby);
    draw();
    const inView = cities.filter((city) => onMap(city) && Math.abs(dist(city, s.a) - s.r[0]) <= s.bandPreference);
    check($('global').disabled && !$('global').checked && nearMatches.length === inView.length &&
      list.childElementCount === inView.length, 'In view did not list every visible match');
    $('count').value = '5';
    draw();
    check(!$('nearScope').hidden && !$('global').checked && nearMatches.every(({ city }) => onMap(city)),
      'Returning to Top 5 did not restore the map-view filter');
    check(list.childElementCount === Math.min(5, nearMatches.length) &&
      list.firstElementChild?.querySelector('b').textContent === nearMatches[0]?.city[2] &&
      nearMatches.every(({ delta }, i) => i === 0 || Math.abs(nearMatches[i - 1].delta) <= Math.abs(delta)),
      'Top 5 did not apply its limit after sorting by ring distance');
    $('near').open = false;
    results.push({ fixture: 'Guanare', mode: 'all catalog matches listed and visible cities highlighted' });

    s = { ...start(), proj: '3D Globe', theme: 'Vintage Atlas', center: [-105, 52], a: point([-95.99, 39.387]),
      r: [1000 * 1609.344], bandPreference: 100 * 1609.344, z: maxZoom };
    setNearby({ ...defaultNearby, open: true, count: allNearbyCount });
    draw();
    const biggar = cities.find((city) => city[2] === 'Biggar');
    const [x, y] = projection(biggar);
    const metro = biggar.slice();
    metro[6] = 10000000;
    check(cityDotRadius(metro) === cityDotRadius(biggar) * 4, 'The catalog-wide city dot scale was incorrect');
    const stroke = [[x + 16, y - 20, x + 16, y + 20]];
    const [labelX, labelY] = cityLabelBox(x, y, 3, 50, 15, [], [], stroke);
    check(!ringTouchesBox(stroke, labelX, labelY, labelX + 50, labelY + 15),
      'A matched city label crossed the ring when space was available');
    const ordinaryLabel = [x - 25, y - 20, 50, biggar, x, y];
    cityLabels.push(ordinaryLabel);
    const { left, top } = canvas.getBoundingClientRect();
    const dot = { clientX: left + x, clientY: top + y, pointerType: 'mouse', pointerId: 1, button: 0 };
    canvas.onpointermove(dot);
    check(mapPreviewCity === biggar, 'Hovering over Biggar did not reveal its name');
    const names = [], drawText = ctx.fillText;
    ctx.fillText = function (text, ...args) {
      if (text === biggar[2]) names.push(this.font);
      return drawText.call(this, text, ...args);
    };
    draw();
    ctx.fillText = drawText;
    check(names.length === 1 && names[0].includes('Georgia'), 'The hovered city drew a duplicate label or ignored the basemap font');
    if (cityLabels.includes(ordinaryLabel)) cityLabels.splice(cityLabels.indexOf(ordinaryLabel), 1);
    const centerBeforeClick = s.a;
    const row = displayRows.get(biggar)?.li;
    const filterTop = $('sourceRing').getBoundingClientRect().top;
    const statusTop = $('nearStatus').getBoundingClientRect().top;
    canvas.onpointerdown(dot);
    canvas.onpointerup(dot);
    check(document.activeElement === row && s.a === centerBeforeClick && list.scrollTop > 0 &&
      $('nearStatus').getBoundingClientRect().top === statusTop && $('sourceRing').getBoundingClientRect().top === filterTop,
      'Clicking Biggar did not scroll only the results and focus its row');
    syncCityPreview();
    check(previewCity === biggar, 'Focusing the results row did not reveal its name');
    check($('nearStatus').title.includes('Natural Earth'), 'Match count lacked the catalog explanation');
    $('about').click();
    check($('info').textContent.includes(placeCatalogHelp), 'About did not include the catalog explanation');
    $('modal').close();
    row.blur();
    syncCityPreview();
    const distant = nearMatches.find(({ city }) => !onMap(city))?.city;
    check(distant, 'The locator fixture did not include an offscreen match');
    const box = drawCityLocator(distant, { p: s.a, m: s.r[0], tol: s.bandPreference, color: s.inks[0] }, 70);
    check(box.box[1] - box.y > 70, 'The offscreen locator did not use the larger inset');
    $('near').open = false;
    results.push({ fixture: 'Biggar', mode: 'dot hover, row focus and fixed filter header' });

    for (const proj of Object.keys(views)) {
      const referenceLat = { 'Albers conic': 35, 'North polar': 90, 'South polar': -90 }[proj] || 0;
      for (const z of [3, maxZoom]) {
        s = { ...start(), proj, center: [0, referenceLat], z, degrees: false, zones: false };
        draw();
        const [x, y] = projection(dest(s.center, R * 0.001, Math.PI / 2));
        const [u, v] = projection(dest(s.center, R * 0.001, 3 * Math.PI / 2));
        const [a, b] = projection(dest(s.center, R * 0.001, 0));
        const [c, d] = projection(dest(s.center, R * 0.001, Math.PI));
        const expected = Math.min((w - mapLeft) * 0.46, h * 0.438) * z;
        const measured = (Math.hypot(x - u, y - v) + Math.hypot(a - c, b - d)) / 0.004;
        check(Math.abs(measured - expected) / expected < 0.005, proj + ': detailed zoom scale differs from the globe');
      }
      for (const [level, delta, button, other] of [[maxZoom, -120, 'plus', 'minus'], [minZoom, 120, 'minus', 'plus']]) {
        s.z = level;
        draw();
        check($(button).disabled && !$(other).disabled, proj + ': zoom limit buttons were incorrect');
        const key = cacheKey, { left, top } = canvas.getBoundingClientRect();
        canvas.onwheel({ deltaY: delta, clientX: left + w / 2, clientY: top + h / 2, preventDefault() {} });
        check(s.z === level && !zoomTimer && !zoomAnchor && !frame && cacheKey === key,
          proj + ': wheel at zoom limit started an unnecessary preview');
        $(other).click();
        draw();
        check(s.z !== level && !$(button).disabled, proj + ': moving away from the limit did not re-enable zoom');
      }
      results.push({ fixture: proj, mode: 'shared detail scale and inactive zoom limits' });
    }

    s = { ...start(), proj: 'Mercator', labels: 1, zones: false };
    ui();
    const paintGrid = paint;
    let gridDrawn = false;
    paint = function (shape, ...args) {
      if (shape === grids.get(gridStep)) gridDrawn = true;
      return paintGrid(shape, ...args);
    };
    try {
      for (const level of [0, 1, 2, 0]) {
        gridDrawn = false;
        draw();
        check($('degrees').dataset.level === String(level) && gridDrawn === (level !== 2) &&
          !!edgeBoxes.length === (level === 0), 'Latitude and longitude did not cycle labels and lines together');
        $('degrees').click();
      }
      check(load(encodeView({ ...s, degrees: false })), 'The legacy coordinate setting did not load');
      ui();
      gridDrawn = false;
      cacheKey = '';
      draw();
      check(s.degrees === 1 && gridDrawn && !edgeBoxes.length, 'Legacy hidden labels did not retain grid lines');
      $('degrees').click();
      check(load(viewCode()) && s.degrees === 2, 'The hidden grid setting did not survive a shared view');
      check(load(encodeView({ ...s, degrees: true })), 'The legacy visible coordinate setting did not load');
      ui();
      gridDrawn = false;
      cacheKey = '';
      draw();
      check(s.degrees === 0 && gridDrawn && edgeBoxes.length, 'Legacy visible labels did not retain the full grid');
    } finally {
      paint = paintGrid;
    }
    results.push({ fixture: 'Latitude and longitude', mode: 'three grid modes and legacy view links' });

    s = { ...start(), mode: 1, zones: true };
    ui();
    $('flight').open = true;
    $('scheduled').checked = false;
    flight();
    for (const id of ['delta', 'total']) {
      const value = $(id), label = value.nextElementSibling;
      check(label && value.getBoundingClientRect().right < label.getBoundingClientRect().left,
        'The flight clock number was not to the left of its label');
    }
    const input = $('a');
    input.focus();
    input.value = 'paris';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const suggestion = $('alist').querySelector('button');
    const focus = getComputedStyle(suggestion);
    check(document.activeElement === suggestion && focus.outlineWidth === '2px' && focus.outlineOffset === '-3px',
      'Keyboard focus outline extended outside the search suggestion');
    for (const mode of [1, 0]) {
      s.mode = mode;
      ui();
      const key = mode ? 'b' : 'a', input = $(key), list = $(key + 'list');
      input.focus();
      input.value = 'y';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const box = list.getBoundingClientRect(), field = input.parentElement.getBoundingClientRect();
      const panel = input.closest('.menuScroll').getBoundingClientRect();
      const fourRows = list.children[3].getBoundingClientRect().bottom - box.top;
      const expectedHeight = Math.min(innerHeight - field.bottom - 8, Math.max(panel.bottom - field.bottom, fourRows));
      check(list.children.length > 4 && list.scrollHeight > list.clientHeight &&
        Math.abs(box.height - expectedHeight) < 1,
        key + ': search did not use the larger of the remaining menu space or four results');
      if (mode) {
        const menuRight = $('measureTools').getBoundingClientRect().right;
        check(box.width > field.width && box.right > menuRight &&
          list.contains(document.elementFromPoint((menuRight + box.right) / 2, box.top + 12)),
          'Measure suggestions could not extend outside the side panel');
      }
      list.lastElementChild.focus();
      check(list.scrollTop > 0, key + ': keyboard focus could not reach results past the first four');
      activeSearch.close();
    }
    results.push({ fixture: 'Inspector and search', mode: 'focus, flight alignment and adaptive results height' });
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
  ], { windowsHide: true, encoding: 'utf8', timeout: 120000, maxBuffer: 30000000 });
  if (result.error) throw result.error;
  const report = result.stdout.match(/<pre id="report">([^<]+)<\/pre>/);
  if (result.status || !report) throw Error('No drag report. ' + result.stderr.slice(-300));
  const rows = JSON.parse(report[1]);
  console.table(rows);
  if (rows.length !== 71 || rows.some((r) => r.failure)) process.exitCode = 1;
}
