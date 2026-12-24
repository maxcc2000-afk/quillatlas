// Map geometry and independent inspector panels
let intersections = [],
  nearTimer,
  nearMatches = [],
  snapTimer;
let obstacles = [], mapLeft = 0;
function updateObstacles() {
  obstacles = [];
  mapLeft = 0;

  let mapRect = canvas.getBoundingClientRect();
  for (let el of document.querySelectorAll('main > .stack, #mapTools')) {
    let b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const x = b.left - mapRect.left, y = b.top - mapRect.top;
    if (y >= h || y + b.height <= 0) continue;
    obstacles.push([x, y, b.width, b.height]);
    // Compact side drawers leave their regular view centered in the open area.
    if (innerWidth < 1000 && el.id !== 'mapTools' && Math.abs(x) < 3 && b.width < w * 0.7)
      mapLeft = Math.max(mapLeft, b.width);
  }
}
function covered(l, t, width = 0, height = 0) {
  return obstacles.some(
    ([x, y, w, h]) => l < x + w && l + width > x && t < y + h && t + height > y,
  );
}
function onMap(p) {
  if (globe && d3.geoDistance(p, s.center) > Math.PI / 2) return false;
  let [x, y] = projection(p);
  return (
    !covered(x, y) &&
    x >= 0 &&
    x <= w &&
    y >= 0 &&
    y <= h &&
    y >= extent[0][1] &&
    y <= extent[1][1] &&
    Number.isFinite(x + y)
  );
}
function circleCrossings(a, b, m, n) {
  const d = dist(a, b),
    lo = Math.abs(d - m),
    hi = Math.min(d + m, 2 * max - d - m);
  if (d < 0.0001 || max - d < 0.0001 || n < lo - 0.00001 || n > hi + 0.00001) return [];
  let t = bearing(a, b),
    u = m / R,
    v = d / R;
  if (Math.abs(n - lo) < 0.00001) return [dest(a, m, t)];
  if (Math.abs(n - hi) < 0.00001) return [dest(a, m, t + Math.PI)];
  let angle = Math.acos(
    clamp((Math.cos(n / R) - Math.cos(u) * Math.cos(v)) / (Math.sin(u) * Math.sin(v)), -1, 1),
  );
  return [dest(a, m, t + angle), dest(a, m, t - angle)];
}
function getCrossings() {
  intersections = [];
  $('coords').hidden = true;
  if (s.mode || !s.c) return;
  s.r.forEach((m, i) =>
    s.r2.forEach((n, j) => {
      for (let p of circleCrossings(s.a, s.c, m, n)) {
        if (!onMap(p)) continue;
        let [x, y] = projection(p);
        intersections.push({ p, x, y, i, j });
      }
    }),
  );
}
function showCrossings() {
  ctx.save();
  for (let { x, y } of intersections) {
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#072433';
    ctx.stroke();
  }
  ctx.restore();
}
function hoverCross(x, y, distance = 11) {
  let hit;
  for (const cross of intersections) {
    const gap = Math.hypot(cross.x - x, cross.y - y);
    if (gap < distance) {
      distance = gap;
      hit = cross;
    }
  }
  if (!hit) return false;
  showPointCoordinates(hit.p, x, y);
  return true;
}
function showPointCoordinates(p, x, y, coordsShown = false) {
  const t = $('coords');
  const [coords, offset] = t.children;
  const text = coordsShown ? '' : cardinal(p, 4);
  const zone = pointZoneLabel(p);
  if (coords.textContent !== text) coords.textContent = text;
  if (offset.textContent !== zone) offset.textContent = zone;
  coords.hidden = !text;
  offset.hidden = !zone;
  t.hidden = false;
  t.style.left = clamp(x - t.offsetWidth / 2, 4, w - t.offsetWidth - 4) + 'px';
  const above = y - t.offsetHeight - 10;
  t.style.top = clamp(above < 4 ? y + 14 : above, 4, h - t.offsetHeight - 4) + 'px';
}
function hoverEndpoint(x, y, distance = 9) {
  if (!s.zones) return false;
  for (const [key, u, v, coordsShown] of marks) {
    if (Math.hypot(u - x, v - y) < distance) {
      showPointCoordinates(s[key], x, y, coordsShown);
      return true;
    }
  }
  return false;
}
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType !== 'touch') $('coords').hidden = true;
});
function snapRadius(k, i, m, slider = false) {
  if (!s.c || s.ratios[i] || !$('snap')?.checked) return m;
  let d = dist(s.a, s.c),
    best = m,
    gap = slider
      ? Math.min(85000, (max / Math.max(120, $('slide' + k + '-' + i).clientWidth)) * 0.65)
      : Math.min(40000, (3 * R) / r);
  if (d < 0.001 || max - d < 0.001) return m;
  for (let n of k ? s.r : s.r2)
    for (let q of [Math.abs(d - n), Math.min(d + n, 2 * max - d - n)]) {
      if (q >= minimumRing() * factor() && Math.abs(q - m) < gap) {
        gap = Math.abs(q - m);
        best = q;
      }
    }
  if (best !== m) {
    $('snapStatus').textContent = 'Touching · ' + fmt(best);
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => {
      if ($('snapStatus')) $('snapStatus').textContent = '';
    }, 1600);
  }
  return best;
}
function ringChoices() {
  if (s.mode) return [{ p: s.a, m: lengthM(), label: 'A → B', color: s.measureColor }];
  return [s.a, s.c].flatMap((p, k) =>
    p
      ? (k ? s.r2 : s.r).map((m, i) => ({
          p,
          m,
          color: s.inks[k * 3 + i],
          label: 'Center ' + (k + 1) + ' · Ring ' + (i + 1),
        }))
      : [],
  );
}
function syncOptions(id, options) {
  let el = $(id),
    html = options
      .map((o, i) => '<option value="' + i + '">' + o.label + ' · ' + fmt(o.m) + '</option>')
      .join('');
  if (el.dataset.options !== html) {
    let i = el.selectedIndex;
    el.innerHTML = html;
    el.dataset.options = html;
    el.selectedIndex = clamp(i, 0, options.length - 1);
  }
  el.hidden = options.length === 1;
  return options[el.selectedIndex] || options[0];
}
function flight() {
  if (!$('flight').open) return;
  let { m } = syncOptions('route', ringChoices()),
    speed = +$('speed').value;
  let mph = $('speedUnit').value === 'mph',
    convert = (n) => (mph ? ((n * 1852) / 1609.344).toFixed(1) : String(n)),
    unit = mph ? ' mph' : ' kt';
  $('speedNumber').textContent = convert(speed);
  $('speed').setAttribute('aria-valuetext', convert(speed) + unit);
  $('slow').textContent = convert(400) + unit;
  $('fast').textContent = convert(500) + unit;
  let mins = Math.round((60 * m) / 1852 / speed);
  flightClock(mins);
  $('duration').textContent =
    speed > 0 && Number.isFinite(mins)
      ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min'
      : 'Enter a positive speed';
  $('flightDistance').textContent = fmt(m) + ' at constant speed';
}
// The active row is a temporary preview, never part of the saved map state.
let previewCity = null,
  previewRow = null,
  listPointer = null,
  previewFrame = 0;
function syncCityPreview() {
  previewFrame = 0;
  const el = listPointer ? document.elementFromPoint(...listPointer) : document.activeElement;
  let row = el?.closest('#places li');
  if (
    !$('near').open ||
    $('tour').open ||
    $('modal').open ||
    (!listPointer && !el?.matches(':focus-visible'))
  )
    row = null;
  const city = row
    ? nearMatches[Number(row.querySelector('[data-city]').dataset.city)]?.city
    : null;
  if (previewRow !== row) {
    previewRow?.classList.remove('preview');
    row?.classList.add('preview');
    previewRow = row;
  }
  if (city !== previewCity) {
    previewCity = city;
    queue();
  }
}
function scheduleCityPreview() {
  if (!previewFrame) previewFrame = requestAnimationFrame(syncCityPreview);
}
for (const event of ['pointerenter', 'pointermove'])
  $('places').addEventListener(event, (e) => {
    if (e.pointerType === 'touch') return;
    listPointer = [e.clientX, e.clientY];
    scheduleCityPreview();
  });
$('places').addEventListener('pointerleave', () => {
  listPointer = null;
  scheduleCityPreview();
});
$('places').addEventListener('focusin', () => {
  listPointer = null;
  scheduleCityPreview();
});
$('places').addEventListener('focusout', scheduleCityPreview);
document.addEventListener(
  'scroll',
  () => {
    if (listPointer) scheduleCityPreview();
  },
  true,
);
window.addEventListener('blur', () => {
  listPointer = null;
  scheduleCityPreview();
});

function drawCityPreview(used) {
  if (!previewCity || !$('near').open) return;
  const color = ringChoices()[+$('sourceRing').value]?.color;
  if (!color) return;
  const city = previewCity;
  let [x, y] = projection(city);
  const inset =
    !onMap(city) || covered(x - 6, y - 6, 12, 12) || x < 6 || x > w - 6 || y < 6 || y > h - 6;
  ctx.save();
  ctx.font = '600 14px "Segoe UI",sans-serif';
  const width = Math.min(ctx.measureText(city[2]).width + 24, w - 20, 260);
  let box;
  if (inset) {
    // Keep the main view still, even for cities on the far side of the globe.
    const radius = Math.min(68, h * 0.2, w * 0.18);
    x = w / 2;
    y = radius + 20;
    const locator = d3
      .geoOrthographic()
      .rotate([-city[0], -city[1]])
      .translate([x, y])
      .scale(radius);
    const trace = d3.geoPath(locator, ctx);
    ctx.beginPath();
    trace(sphere);
    ctx.fillStyle = '#cee1ea';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    trace(roughLand);
    ctx.fillStyle = '#739689';
    ctx.fill();
    ctx.beginPath();
    trace(roughBorders);
    ctx.strokeStyle = '#ffffff99';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    box = [x - width / 2, y + radius - 6];
  } else {
    const candidates = [];
    for (let offset of [0, 20, 40]) {
      for (let [u, v] of [
        [x - width / 2, y - 47 - offset],
        [x - width / 2, y + 19 + offset],
        [x + 18 + offset, y - 14],
        [x - width - 18 - offset, y - 14],
      ]) {
        let l = clamp(u, 4, w - width - 4);
        if (
          v < 4 ||
          v + 28 > h - 4 ||
          covered(l, v, width, 28) ||
          (l < x + 12 && l + width > x - 12 && v < y + 12 && v + 28 > y - 12)
        )
          continue;
        candidates.push([l, v]);
      }
    }
    const clear = ([l, t]) =>
      !used.some(([a, b, c, height = 24]) => l < a + c && l + width > a && t < b + height + 1 && t + 28 > b);
    box = candidates.find(clear) || candidates[0] || [w / 2 - width / 2, 10];
  }
  const [l, t] = box;
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(clamp(x, l + 6, l + width - 6), clamp(y, t, t + 28));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, 2 * Math.PI);
  ctx.fillStyle = color + '55';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(l, t, width, 28, 7);
  ctx.fillStyle = '#102e38';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'white';
  ctx.fillText(city[2], l + width / 2, t + 14, width - 12);
  ctx.restore();
}

function visibleHighlights() {
  return nearMatches
    .slice(0, +$('count').value)
    .filter(({ city }) => onMap(city))
    .slice(0, 10);
}
function drawHalos(used, anchors) {
  pinnedCities.clear();
  if (!$('near').open || !$('halos').checked) return;
  let color = ringChoices()[+$('sourceRing').value]?.color;
  if (!color) return;
  let candidates = nearMatches.slice(0, +$('count').value).filter(({ city }) => onMap(city)),
    visible = candidates
      .filter((v) => v.city !== previewCity)
      .slice(0, previewCity && onMap(previewCity) ? 9 : 10),
    crowded = candidates.length > 10;
  let pins = visible.map(({ city }) => projection(city));
  ctx.save();
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  let names = [];
  for (let [i, { city }] of visible.entries()) {
    let [u, v] = pins[i],
      grad = ctx.createRadialGradient(u, v, 1, u, v, 12);
    grad.addColorStop(0, color + 'c0');
    grad.addColorStop(0.55, color + '66');
    grad.addColorStop(1, color + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(u, v, 12, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(u, v, 5, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(u, v, 2.6, 0, 7);
    ctx.fill();
    pinnedCities.set(city, color);
    if (cityLabels.some((b) => b[3] === city)) continue;
    let width = ctx.measureText(city[2]).width + 8,
      box;
    for (let step = 0; step < (crowded ? 2 : 12) && !box; step++) {
      let y = step * 19;
      for (let [dx, dy] of [
        [10, -9 - y],
        [-width - 10, -9 - y],
        [-width / 2, 10 + y],
        [-width / 2, -28 - y],
        [10, -26 - y],
        [-width - 10, -26 - y],
        [10, 10 + y],
        [-width - 10, 10 + y],
      ]) {
        let l = clamp(u + dx, 2, w - width - 2),
          t = v + dy;
        if (covered(l, t, width, 18) || t < 1 || t + 18 > h || (l + width > w - 52 && t > h - 190))
          continue;
        if (
          used.some(
            ([x, j, k, height = 24]) => l < x + k + 3 && l + width > x - 3 && t + 18 > j && t < j + height + 1,
          ) ||
          cityLabels.some(([x, j, k]) => l < x + k && l + width > x && t + 18 > j && t < j + 19)
        )
          continue;
        let blocks = ([x, j]) => x > l - 7 && x < l + width + 7 && j > t - 7 && j < t + 25;
        if (
          anchors.some(blocks) ||
          pins.some(blocks) ||
          edgeBoxes.some(([x, j]) => x > l - 20 && x < l + width + 20 && Math.abs(t + 9 - j) < 16)
        )
          continue;
        box = [l, t, width];
        break;
      }
    }
    if (!box && crowded) continue;
    let [l, t] = box || [clamp(u + 10, 2, w - width - 2), clamp(v - 25, 1, h - 19)];
    used.push([l, t, width]);
    if (Math.hypot(clamp(u, l, l + width) - u, clamp(v, t, t + 18) - v) > 22) {
      ctx.strokeStyle = palette[12];
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(u, v);
      ctx.lineTo(clamp(u, l, l + width), clamp(v, t, t + 18));
      ctx.stroke();
    }
    names.push([city[2], l + 4, t + 13]);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette[10];
  ctx.fillStyle = color;
  for (let [name, x, y] of names) {
    ctx.strokeText(name, x, y);
    ctx.fillText(name, x, y);
  }
  ctx.restore();
}
// Distances in state are meters. Only user edits snap to the active unit.
function bandSettings(m) {
  const unit = factor(),
    radius = m / unit;
  const [minimum, maximum, defaultCap] = { mi: [1, 100, 50], km: [2, 160, 80], nmi: [1, 85, 43] }[
    s.unit
  ];
  const half = radius / 2;
  // A very short Measure route may not fit even a single five-unit step.
  const high = Math.min(
    maximum,
    half >= 5 - 1e-9
      ? 5 * Math.floor(half / 5 + 1e-9)
      : Math.max(Math.min(half, minimum), Math.floor(half + 1e-9)),
  );
  const low = Math.min(minimum, high);
  const preferred =
    Number.isFinite(s.bandPreference) && s.bandPreference > 0
      ? s.bandPreference / unit
      : Math.min(defaultCap, Math.floor(radius * 0.05 + 0.500000001));
  const kept = s.convertedBand;
  const preserve =
    kept &&
    Math.abs(kept.radius - m) < 0.001 &&
    Number.isFinite(kept.meters) &&
    kept.meters >= 0 &&
    kept.meters <= Math.min(m / 2, 161000) + 0.001;
  const meters = preserve ? kept.meters : clamp(preferred, low, high) * unit;
  return { low, high, meters };
}
function changeDistanceUnit(unit) {
  const { m } = syncOptions('sourceRing', ringChoices());
  s.convertedBand = { radius: m, meters: bandSettings(m).meters };
  s.unit = unit;
  ui();
  nearby();
}
function updateBandSlider(m) {
  const { low, high, meters } = bandSettings(m),
    slider = $('tolerance');
  const label = (n) => Number(n.toFixed(2)) + ' ' + s.unit;
  slider.min = low;
  slider.max = high;
  slider.step = 1;
  slider.disabled = high <= low;
  slider.value = clamp(Math.round(meters / factor()), low, high);
  $('tolUnit').textContent = label(meters / factor());
  slider.setAttribute('aria-valuetext', $('tolUnit').textContent);
  $('bandMin').textContent = label(low);
  $('bandMax').textContent = label(high);
  return meters;
}
function nearbyAvailable() {
  return !(s.mode && s.view === 'Line');
}
function syncNearbyAvailability() {
  const near = $('near'), summary = near.querySelector('summary');
  const disabled = !nearbyAvailable();
  summary.setAttribute('aria-disabled', String(disabled));
  summary.setAttribute('aria-describedby', 'nearHelp');
  $('nearHelp').hidden = !disabled;
  $('mobileNearHelp').hidden = !disabled;
  document.querySelector('#mobilePanels [data-panel="near"]').disabled = disabled;
  if (disabled) near.open = false;
  if (disabled && document.body.dataset.mobilePanel === 'near') showMobilePanel('');
}
$('near').querySelector('summary').addEventListener('click', (event) => {
  if (!nearbyAvailable()) event.preventDefault();
});
function drawSearchBand() {
  if (!$('near').open || !nearbyAvailable()) return;
  const { p, m, color } = syncOptions('sourceRing', ringChoices());
  const tol = updateBandSlider(m);
  const band = { p, m, color, tol };
  if (!tol) return band;
  const circle = d3.geoCircle().center(p.slice(0, 2)).precision(0.5);
  // Clip both caps in the current projection, then subtract the smaller one.
  ctx.save();
  ctx.beginPath();
  for (const distance of [Math.min(max, m + tol), Math.max(0, m - tol)]) {
    if (distance > 0) path(distance >= max ? sphere : circle.radius(distance / R / D)());
  }
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = d3.interpolateRgb(color, '#ffffff')(0.28);
  ctx.fill('evenodd');
  ctx.restore();
  return band;
}

const candidatesInBand = createCityIndex(cities, R, dist);
let lastNearKey = '',
  displayRows = new Map();
function nearby(band) {
  if (!$('near').open || !nearbyAvailable()) {
    listPointer = null;
    scheduleCityPreview();
    return;
  }
  // Reuse the band already computed for this frame, including the slider update.
  const { p, m, color } = band || syncOptions('sourceRing', ringChoices());
  const tol = band?.tol ?? updateBandSlider(m);
  const worldwide = $('global').checked;
  $('places').style.setProperty('--ring-color', color);
  const hits = candidatesInBand(p, m, tol);
  const key = [
    p[0],
    p[1],
    m,
    tol,
    s.unit,
    !!s.c,
    $('count').value,
    worldwide,
    worldwide ? '' : cacheKey,
  ].join('|');
  if (key === lastNearKey) return;
  lastNearKey = key;
  const rows = worldwide ? hits : hits.filter(({ city }) => onMap(city));
  const offscreen = hits.length - rows.length;
  nearMatches = rows;
  function populationDetail(city) {
    if (city[6])
      return city[8] === 'Census' ? 'U.S. Census Bureau - incorporated place' : 'UN - city proper';
    if (!city[9]) return 'No population estimate available';
    return city[9][2] || 'GeoNames locality - boundaries and dates vary';
  }
  function populationLabel(city) {
    const number = (n) => n.toLocaleString('en-US');
    if (city[6] > 0)
      return (
        'Population: ' +
        number(city[6]) +
        ' · ' +
        (city[8] === 'Census' ? 'U.S. Census' : city[8]) +
        ' ' +
        city[7]
      );
    if (city[9]) {
      const [n, id, source] = city[9];
      return (
        'Population: ' +
        (id === '2643743' ? '≈9.09 million' : number(n)) +
        ' · ' +
        (source ? source.split(' (')[0] : 'GeoNames')
      );
    }
    return 'Population: unavailable';
  }
  // Keep existing nodes (and their keyboard focus) when a city stays on the list.
  const list = $('places'),
    next = new Map();
  const shown = rows.slice(0, +$('count').value);
  for (const [i, { city, delta }] of shown.entries()) {
    let entry = displayRows.get(city);
    if (!entry) {
      const li = document.createElement('li');
      li.innerHTML =
        '<div><b></b><span></span><span class="population"></span><span></span></div><button title="Center options">+ Center</button>';
      const [name, region, population, distance] = li.firstChild.children;
      name.textContent = city[2];
      region.textContent = city[3];
      population.title = populationDetail(city);
      population.textContent = populationLabel(city);
      const button = li.lastChild;
      button.setAttribute('aria-label', 'Center options for ' + city[2]);
      entry = { li, distance, button };
    }
    if (entry.button.dataset.city !== String(i)) entry.button.dataset.city = i;
    const label =
      fmt(Math.abs(delta)) +
      (delta < 0 ? ' inside' : ' outside') +
      ' · ' +
      fmt(m + delta) +
      ' away';
    if (entry.distance.textContent !== label) entry.distance.textContent = label;
    next.set(city, entry);
  }
  for (const [city, { li }] of displayRows) if (!next.has(city)) li.remove();
  let cursor = list.firstChild;
  for (const { li } of next.values()) {
    if (li !== cursor) list.insertBefore(li, cursor);
    cursor = li.nextSibling;
  }
  displayRows = next;
  scheduleCityPreview();
  const status = rows.length
    ? rows.length +
      (rows.length === 1 ? ' match' : ' matches') +
      (s.c ? ' · Both centers in use' : '')
    : offscreen
      ? 'No matches in view. Try zooming out or include cities outside the map view.'
      : tol < bandSettings(m).high * factor() - 0.001
        ? 'No matches. Try a wider distance band.'
        : 'No matches within this distance. Try a different ring or center.';
  if ($('nearStatus').textContent !== status) $('nearStatus').textContent = status;
}
$('places').onclick = (e) => {
  let button = e.target.closest('[data-city]'),
    item = button && nearMatches[button.dataset.city];
  if (!item) return;
  let city = item.city.slice(0, 3),
    k = s.c && !s.mode && +$('sourceRing').value >= s.r.length ? 'c' : 'a';
  if (
    !popup(
      button,
      '<div class="fileOptions centerMenu">' +
        (!s.c ? '<button id="newCenter">Add second center</button>' : '') +
        '<button id="replaceCenter">Replace ' +
        (s.c ? (k === 'c' ? 'Center 2' : 'Center 1') : 'current center') +
        '</button></div>',
      true,
    )
  )
    return;
  function choose(add) {
    dismiss();
    if (s.mode) {
      let m = lengthM();
      if (enoughForRing(m) && !s.r.some((v) => Math.abs(v - m) < 0.001) && s.r.length < 3) {
        addRadius(m, s.measureColor);
      }
    }
    if (add) {
      s.c = city;
      startSecondCenter();
    } else {
      s[k] = city;
      target = k;
    }
    s.mode = 0;
    delete s.pan;
    s.center = s.c ? d3.geoInterpolate(s.a, s.c)(0.5) : s.a.slice(0, 2);
    ui();
    $('panel').scrollIntoView({ block: 'nearest' });
  }
  if ($('newCenter')) $('newCenter').onclick = () => choose(true);
  $('replaceCenter').onclick = () => choose(false);
};
function refreshTools() {
  flight();
  clearTimeout(nearTimer);
  if ($('near').open && !$('halos').checked) nearTimer = setTimeout(nearby, 90);
}
$('flight').ontoggle = () => {
  flight();
  queue();
};
$('near').ontoggle = () => {
  nearby();
  queue();
};
for (let id of ['speed', 'route', 'speedUnit']) $(id).oninput = flight;
$('tolerance').oninput = () => {
  s.bandPreference = +$('tolerance').value * factor();
  delete s.convertedBand;
  nearby();
  queue();
};
for (let id of ['sourceRing', 'global', 'count', 'halos'])
  $(id).oninput = () => {
    nearby();
    queue();
  };
// A new point from search, drag or click automatically drops its predecessor.
const antipodeOrigins = new WeakMap();
function wireExtras() {
  for (let k of ['a', 'b', 'c'])
    if ($('anti' + k))
      $('anti' + k).onclick = () => {
        let p = s[k],
          original = antipodeOrigins.get(p);
        let q = original || point([p[0] >= 0 ? p[0] - 180 : p[0] + 180, -p[1]]);
        if (!original) antipodeOrigins.set(q, p);
        place(k, q, false);
        delete s.pan;
        s.center = q.slice(0, 2);
        target = k;
        ui();
      };
  if ($('swap'))
    $('swap').onclick = () => {
      [s.a, s.b] = [s.b, s.a];
      s.seeded = false;
      target = 'a';
      ui();
    };
  if ($('snap')) {
    $('snap').checked = s.snap !== false;
    $('snap').onchange = () => (s.snap = $('snap').checked);
  }
}
document.addEventListener('click', (e) => {
  if ($('actions') && !$('actions').hidden && !e.target.closest('.useWrap')) $('use').click();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('actions') && !$('actions').hidden) {
    $('use').click();
    $('use').focus();
  }
});
function pngMap() {
  if (!canvas.width || !canvas.height) return;
  draw(true);
  let out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  let c = out.getContext('2d');
  c.fillStyle = getComputedStyle(document.body).backgroundColor;
  c.fillRect(0, 0, out.width, out.height);
  c.drawImage(canvas, 0, 0);
  out.toBlob((blob) => {
    if (!blob) return;
    let a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Quill-' + s.proj.replaceAll(' ', '-') + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }, 'image/png');
}

new ResizeObserver(() => {
  $('inspectors').style.setProperty('--flightHeight', $('flight').offsetHeight + 'px');
  queue();
}).observe($('flight'));
