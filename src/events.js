function rotate(p, a, b) {
  const vec = ([l, t]) => [
      Math.cos(l * D) * Math.cos(t * D),
      Math.sin(l * D) * Math.cos(t * D),
      Math.sin(t * D),
    ],
    cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u],
    dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
  let u = vec(a),
    v = vec(b),
    k = cross(u, v),
    c = dot(u, v),
    x = vec(p),
    y = cross(k, x),
    q = x.map((n, i) => n * c + y[i] + (k[i] * dot(k, x)) / Math.max(1e-12, 1 + c));
  return point([Math.atan2(q[1], q[0]) / D, Math.atan2(q[2], Math.hypot(q[0], q[1])) / D]);
}
function pos(e) {
  let box = canvas.getBoundingClientRect(),
    x = e.clientX - box.left,
    y = e.clientY - box.top;
  return [x, y, inverse(x, y)];
}
const touches = new Map();
let pinch, zoomTimer, zoomAnchor;
function touchPair() {
  const [[x, y], [u, v]] = touches.values();
  return { x: (x + u) / 2, y: (y + v) / 2, span: Math.max(1, Math.hypot(x - u, y - v)) };
}
function nearestHandle(x, y, touch) {
  let key, best = touch ? 26 : 17;
  function consider(id, u, v) {
    const gap = Math.hypot(x - u, y - v);
    if (gap < best) {
      key = id;
      best = gap;
    }
  }
  for (const mark of marks) consider(...mark);
  if (!touch) best = Math.min(best, 13);
  if (!s.mode) {
    for (const k of s.c ? [0, 1] : [0])
      for (const [i, m] of (k ? s.r2 : s.r).entries()) {
        const q = dest(k ? s.c : s.a, m, k ? -1.15 : 1.15);
        if (onMap(q)) consider('ring' + k + i, ...projection(q));
      }
  }
  return key;
}
function hidePlacement() {
  $('placement').hidden = true;
}
document.addEventListener('pointerdown', (e) => {
  if (!$('placement').contains(e.target)) hidePlacement();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hidePlacement();
});
function setMapPoint(p) {
  place(target, point(p), false);
  if (s.mode && !s.locked) target = target === 'a' ? 'b' : 'a';
  ui();
}
function confirmPlacement(p) {
  $('position').textContent = cardinal(p);
  $('placePoint').textContent = 'Set ' +
    (s.mode ? target.toUpperCase() : target === 'c' ? 'center 2' : 'center 1');
  $('placement').hidden = false;
  $('placePoint').onclick = () => setMapPoint(p);
  $('cancelPoint').onclick = hidePlacement;
}
canvas.onpointerdown = (e) => {
  const touch = e.pointerType === 'touch';
  if (e.button !== 0 || (!touch && e.ctrlKey) || !r || w < 24 || h < 60 || (drag && !touch)) return;
  const [x, y, p] = pos(e);
  if (touch) {
    $('coords').hidden = true;
    if (touches.size >= 2 || (drag && !touches.size)) return;
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, [x, y]);
    if (touches.size === 2) {
      const pair = touchPair();
      pinch = { ...pair, z: s.z, p: inverse(pair.x, pair.y) };
      drag = { moved: true };
      $('coords').hidden = true;
      return;
    }
  }
  if (!p) return;
  if (!touch && hoverCross(x, y)) return;
  if (!touch) canvas.setPointerCapture(e.pointerId);
  let key = nearestHandle(x, y, touch);
  if (!key && s.mode && s.locked &&
      paths.some((line) => line.some((q) => d3.geoDistance(p, q) * r < 15)))
    key = 'move';
  drag = { x, y, p, key, center: s.center, a: s.a, b: s.b, id: e.pointerId };
};
function resizeRingAt(key, p) {
  const k = +key[4], i = +key[5];
  $('slide' + k + '-' + i).moveRing(dist(k ? s.c : s.a, p));
}
canvas.onpointermove = (e) => {
  const [x, y, p] = pos(e);
  if (touches.has(e.pointerId)) {
    touches.set(e.pointerId, [x, y]);
    if (pinch) {
      const pair = touchPair();
      s.z = clamp(pinch.z * pair.span / pinch.span, 0.6, 16);
      zoomAnchor = { ...pair, p: pinch.p };
      queue();
      return;
    }
  }
  if (!drag) {
    if (e.pointerType !== 'touch') hoverCross(x, y);
    return;
  }
  if (drag.id !== e.pointerId) return;
  const dx = x - drag.x, dy = y - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 8 : 4)) return;
  drag.moved = true;
  if (!drag.key) {
    s.center = [
      ((((drag.center[0] - dx / r / D) % 360) + 540) % 360) - 180,
      clamp(drag.center[1] + dy / r / D, -90, 90),
    ];
  } else if (p) {
    if (drag.key.startsWith('ring')) {
      resizeRingAt(drag.key, p);
    } else if (drag.key === 'move' || (s.mode && s.locked && drag.key === 'a')) {
      s.a = rotate(drag.a, drag.p, p);
      s.b = rotate(drag.b, drag.p, p);
      s.seeded = false;
    } else place(drag.key, point(p), false);
    if ($('value')) $('value').textContent = fmt(lengthM());
  }
  queue();
};
function finishPointer(e, cancel) {
  const touch = touches.delete(e.pointerId);
  if (touch && pinch) {
    // The remaining finger starts a fresh pan and can never become a tap.
    pinch = null;
    const [[id, [x, y]]] = touches;
    drag = { x, y, id, center: s.center, moved: true };
    queue();
    return;
  }
  if (drag?.id !== e.pointerId) return;
  const { key, moved } = drag;
  drag = null;
  if (moved && key?.startsWith('ring')) {
    // Pointerup can be newer than the last coalesced move. Lost capture and
    // cancellation have no reliable position, so keep the last valid radius.
    if (!cancel) {
      const p = pos(e)[2];
      if (p) resizeRingAt(key, p);
    }
    if ($('near').open && !$('halos').checked) nearby();
    queue();
    return;
  }
  if (!cancel && !moved) {
    const [x, y, p] = pos(e);
    if (touch && hoverCross(x, y, 20)) return;
    if (!key && p) {
      if (touch) confirmPlacement(p);
      else setMapPoint(p);
    }
  } else ui();
}
canvas.onpointerup = (e) => finishPointer(e, false);
canvas.onpointercancel = canvas.onlostpointercapture = (e) => finishPointer(e, true);
function zoom(k) {
  hidePlacement();
  s.z = clamp(s.z * k, 0.6, 16);
  queue();
}
canvas.onwheel = (e) => {
  e.preventDefault();
  const [x, y, p] = pos(e);
  zoomAnchor = { x, y, p };
  clearTimeout(zoomTimer);
  zoomTimer = setTimeout(() => {
    zoomTimer = null;
    queue();
  }, 140);
  zoom(Math.exp(-e.deltaY * 0.0015));
};
$('plus').onclick = () => zoom(1.35);
$('minus').onclick = () => zoom(1 / 1.35);
$('home').onclick = focusMap;
$('rings').onclick = () => {
  s.mode = 0;
  target = 'a';
  ui();
};
$('measure').onclick = () => {
  if (!s.mode && s.locked) s.b = point(dest(s.a, lengthM(), bearing(s.a, s.b)));
  if (!s.mode) seedMeasure();
  s.mode = 1;
  target = 'a';
  ui();
};
$('reset').onclick = () => {
  let { mode, theme, proj } = s;
  s = { ...start(), mode, theme, proj };
  if (mode) seedMeasure();
  setFlight();
  $('notice').textContent = '';
  target = 'a';
  focusMap();
  ui();
};
$('feedback').onclick = () => {
  window.open('https://docs.google.com/forms/d/e/1FAIpQLSfaOKyn0zR9XpcoPYhdH4rsf1sW4cShpK-GMIX8nJnLZnSDhQ/viewform', '_blank', 'noopener,noreferrer');
};
$('about').onclick = () => {
  $('info').innerHTML =
    '<h2>About Quill</h2><div class="aboutBody"><p>Distances follow the shortest path on a sphere with a mean Earth radius of 6,371.0088 km. Actual flights may follow longer routes.</p><h3>Place search</h3><p>Airport data is an offline snapshot, not a live schedule. Search 7,342 places and 4,332 airports marked for scheduled service by OurAirports (ourairports.com/data). Use an airport name, IATA, ICAO or local code or enter latitude, longitude. At opposite points more than one shortest path exists.</p><h3>Map and distances</h3><p>1 nautical mile = 1.852 km ≈ 1.151 miles. Geography, water, administrative boundaries and places from Natural Earth.</p><h3>Population sources</h3><p>City populations use <a href="https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv">U.S. Census Bureau 2025 place estimates</a> and <a href="https://unstats.un.org/unsd/demographic-social/products/dyb/dyb_2024/">UN Demographic Yearbook 2024, table 8</a> city proper figures. Years and municipal boundaries vary. Additional locality estimates come from <a href="https://www.geonames.org/">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), matched using <a href="https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/">Natural Earth</a> identifiers, alternate names and coordinates. GeoNames describes populated localities, which may differ from municipal boundaries. Dates vary by place. Additional figures cover <a href="https://www.london.gov.uk/sites/default/files/2026-01/Housing%20in%20London%202025%20report%20%28002%29.pdf#page=9">Greater London</a> and <a href="https://nip.tuik.gov.tr/Export/ExportPdf?name=CinsiyeteGoreNufus&amp;value=%C4%B0STANBUL">Istanbul province</a>. These two figures cover the entire named region. The nearby cities list ranks all available population figures from largest to smallest, regardless of source, before applying the Top 5, 10 or 25 limit. Ties and places without figures are ordered by distance to the ring. Choose All to see every match within the current filters. Rendering by D3 and TopoJSON.</p><h3>Time zones</h3><p>Approximate zones from <a href="https://github.com/evansiroky/timezone-boundary-builder/releases/tag/2026f">Timezone Boundary Builder 2026f</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. <button id="zoneFile">Download simplified data</button> under <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>. Clock offsets use browser time rules.</p><details><summary>Software licenses and copyright notices</summary></details></div>';
  const licenses = $('info').querySelector('details');
  const split = credits.indexOf('MIT License for');
  for (let [title, body] of [
    ['ISC license', credits.slice(0, split).replace(/^ISC license\s*/, '')],
    ['MIT license', credits.slice(split)],
  ]) {
    const section = document.createElement('section'),
      heading = document.createElement('h3'),
      notice = document.createElement('pre');
    section.className = 'license';
    heading.textContent = title;
    notice.textContent = body
      .trim()
      .split(/\n{2,}/)
      .map((p) => (p.includes(' — ') ? p : p.replace(/\n/g, ' ')))
      .join('\n\n');
    section.append(heading, notice);
    licenses.append(section);
  }
  $('modal').showModal();
};
$('share').onclick = () => {
  let hash = viewCode(),
    local = location.protocol === 'file:';
  $('info').innerHTML =
    '<h2>' +
    (local ? 'Save this view' : 'Share this view') +
    '</h2><p>' +
    (local
      ? 'This copy is offline. Send the HTML file and this view code together. To load a code, paste it below and choose Open view. A hosted copy will generate a public link.'
      : 'Anyone with this link can open the same view.') +
    '</p><input id="link" aria-label="View link or code"><div class="row" style="margin-top:12px"><button id="copy">Copy</button><button id="open">Open view</button></div>';
  $('link').value = local ? hash : location.href.split('#')[0] + hash;
  $('modal').showModal();
  $('link').select();
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('link').value);
      $('copy').textContent = 'Copied';
    } catch {
      $('link').select();
      $('copy').textContent = 'Select and copy';
    }
  };
  $('open').onclick = () => {
    const code = $('link').value.trim().split('#').pop();
    if (!load(code)) {
      $('link').setCustomValidity('Invalid Quill view. Check the complete link or code.');
      $('link').reportValidity();
      return;
    }
    $('modal').close();
    ui();
    // Use the validated code, including for offline files.
    location.hash = code;
  };
  $('link').oninput = () => $('link').setCustomValidity('');
};
function openLocation() {
  if (!location.hash) return;
  if (!load(location.hash)) {
    $('notice').textContent = 'Invalid view link';
    return;
  }
  ui();
}
window.onhashchange = () => {
  openLocation();
  remember();
};
let restored = false;
try {
  // Reload only. A fresh navigation, including a new shared link, gets its own view.
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    const saved = JSON.parse(sessionStorage.getItem('quillView'));
    if (saved?.url === location.href) restored = load(saved.code);
  }
} catch { /* Storage may be disabled in embeds. */ }
if (!restored && location.hash && !load(location.hash))
  $('notice').textContent = 'Invalid view link';
new ResizeObserver(resize).observe(canvas);
resize();
ui();
