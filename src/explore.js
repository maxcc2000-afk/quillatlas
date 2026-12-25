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
  for (const el of document.querySelectorAll(
    'main > .stack, #mapTools, #mapDock .edgeTab, #leaveFull, #mobilePanels, ' +
    '#popup:not([hidden]), #placement:not([hidden]), #actions:not([hidden]), .results:not(:empty)',
  )) {
    if (el.classList.contains('results') && getComputedStyle(el).position === 'static') continue;
    let b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const x = b.left - mapRect.left, y = b.top - mapRect.top;
    if (x >= w || x + b.width <= 0 || y >= h || y + b.height <= 0) continue;
    obstacles.push([x, y, b.width, b.height]);
    // Compact side drawers leave their regular view centered in the open area.
    if (innerWidth < 1000 && el.classList.contains('stack') && Math.abs(x) < 3 && b.width < w * 0.7)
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
  previewFrame = 0,
  mapPreviewCity = null,
  highlightMarkers = [];
const activeCityPreview = () => mapPreviewCity || previewCity;
function previewMapCity(city) {
  if (mapPreviewCity === city) return;
  mapPreviewCity = city;
  canvas.classList.toggle('overMatch', !!city);
  queue();
}
function highlightedCityAt(x, y, touch = false) {
  if (!$('near').open || !$('halos').checked) return null;
  let best = touch ? 16 : 10, found = null;
  for (const [city, u, v, radius] of highlightMarkers) {
    const gap = Math.hypot(x - u, y - v);
    if (gap < best && gap <= radius + (touch ? 13 : 5)) [best, found] = [gap, city];
  }
  return found;
}
function revealCityRow(city) {
  const row = displayRows.get(city)?.li;
  if (!row) return false;
  const list = $('places'), bounds = list.getBoundingClientRect(), item = row.getBoundingClientRect();
  if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
  else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  row.focus({ preventScroll: true });
  return true;
}
canvas.addEventListener('pointerleave', () => previewMapCity(null));
function syncCityPreview() {
  previewFrame = 0;
  const el = listPointer ? document.elementFromPoint(...listPointer) : document.activeElement;
  let row = el?.closest('#places li');
  if (
    !$('near').open ||
    $('tour').open ||
    $('modal').open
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
  previewMapCity(null);
  scheduleCityPreview();
});

function cityDotRadius(city) {
  // One population scale for every catalog city, independent of the current view or results.
  const size = clamp(Math.log10(Math.max(5000, cityPopulation(city)) / 5000) / Math.log10(2000), 0, 1);
  const zoomScale = 0.78 + 0.22 * clamp(Math.log2(s.z) / Math.log2(maxZoom), 0, 1);
  return (2 + 6 * size ** 1.4) * zoomScale;
}

function projectedRingStrokes() {
  const strokes = [];
  let previous;
  const stream = projection.stream({
    lineStart() { previous = null; },
    lineEnd() {},
    point(x, y) {
      if (previous) {
        const [u, v] = previous;
        if (Math.max(x, u) >= 0 && Math.min(x, u) <= w && Math.max(y, v) >= 0 && Math.min(y, v) <= h)
          strokes.push([u, v, x, y]);
      }
      previous = [x, y];
    },
  });
  for (const coordinates of paths) d3.geoStream({ type: 'LineString', coordinates }, stream);
  return strokes;
}

function ringTouchesBox(strokes, l, t, right, bottom) {
  return strokes.some(([x, y, u, v]) => {
    if (Math.max(x, u) < l || Math.min(x, u) > right || Math.max(y, v) < t || Math.min(y, v) > bottom)
      return false;
    const dx = u - x, dy = v - y;
    const a = dx * (t - y) - dy * (l - x), b = dx * (bottom - y) - dy * (right - x);
    const c = dx * (t - y) - dy * (right - x), d = dx * (bottom - y) - dy * (l - x);
    return Math.min(a, b, c, d) <= 0 && Math.max(a, b, c, d) >= 0;
  });
}

function cityLabelBox(x, y, radius, width, height, occupied, pins, strokes) {
  if (width > w - 4 || height > h - 4) return;
  for (const extra of [0, 8, 17]) {
    const gap = radius + 3 + extra;
    for (const [u, t] of [
      [x + gap, y - height / 2], [x - gap - width, y - height / 2],
      [x - width / 2, y - gap - height], [x - width / 2, y + gap],
      [x + gap, y - radius - height], [x - gap - width, y - radius - height],
      [x + gap, y + radius], [x - gap - width, y + radius],
    ]) {
      const l = clamp(u, 2, w - width - 2), right = l + width, bottom = t + height;
      if (t < 2 || bottom > h - 2 || covered(l, t, width, height) ||
          (l < x + radius + 1 && right > x - radius - 1 && t < y + radius + 1 && bottom > y - radius - 1) ||
          occupied.some(([a, b, c, d = 24]) => l < a + c + 2 && right > a - 2 && t < b + d + 2 && bottom > b - 2) ||
          pins.some(([a, b, r = 5]) => l < a + r && right > a - r && t < b + r && bottom > b - r) ||
          ringTouchesBox(strokes, l - 2, t - 2, right + 2, bottom + 2)) continue;
      return [l, t];
    }
  }
}

function cityLeader(x, y, radius, [l, t], width, height, color, strokes) {
  const u = clamp(x, l, l + width), v = clamp(y, t, t + height);
  const distance = Math.hypot(u - x, v - y);
  if (distance < radius + 10) return;
  const a = x + (u - x) * (radius + 1) / distance;
  const b = y + (v - y) * (radius + 1) / distance;
  if (ringTouchesBox(strokes, Math.min(a, u), Math.min(b, v), Math.max(a, u), Math.max(b, v))) return;
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(a, b);
  ctx.lineTo(u, v);
  ctx.stroke();
}

function drawCityLocator(city, band, width) {
  const radius = Math.min(112, h * 0.24, w * 0.23);
  const size = 2 * radius;
  const x = [w / 2, radius + 16, w - radius - 16].find((x) =>
    !covered(x - radius, 12, size, size + 28)) ?? w / 2;
  const y = radius + 12;
  // Frame a little beyond the selected ring. Bound the field for very small or very large rings.
  const viewAngle = clamp((band.m + band.tol) / R * 1.22, 10 * D, 86 * D);
  const type = s.proj || '3D Globe';
  const locator = views[type]()
    .rotate([-city[0], -city[1]])
    .translate([x, y])
    .scale(radius / (type === '3D Globe' ? Math.sin(viewAngle) : viewAngle * projectedScale[type]))
    .clipExtent([[x - radius, y - radius], [x + radius, y + radius]]);
  const trace = d3.geoPath(locator, ctx);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.clip();
  ctx.fillStyle = palette[1];
  ctx.fillRect(x - radius, y - radius, size, size);
  ctx.beginPath();
  trace(roughLand);
  ctx.fillStyle = palette[3];
  ctx.fill();
  ctx.beginPath();
  trace(roughBorders);
  ctx.strokeStyle = palette[8];
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.beginPath();
  trace({ type: 'LineString', coordinates: Array.from({ length: 361 }, (_, i) => dest(band.p, band.m, i * D)) });
  ctx.strokeStyle = band.color;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.strokeStyle = palette[10];
  ctx.lineWidth = 2;
  ctx.stroke();
  return { x, y, box: [x - width / 2, y + radius - 4] };
}

function drawCityPreview(used, strokes, band) {
  const city = activeCityPreview();
  if (!city || !band || !$('near').open) return;
  const { color } = band;
  let [x, y] = projection(city);
  const radius = cityDotRadius(city) + 1.6;
  const height = 22;
  ctx.save();
  ctx.font = palette[13].replace(/^(?:bold )?[\d.]+px/, '600 13px');
  const width = Math.min(ctx.measureText(city[2]).width + 16, w - 12, 260);
  const inset = !onMap(city) || covered(x - radius, y - radius, radius * 2, radius * 2);
  let box;
  if (inset) {
    ({ x, y, box } = drawCityLocator(city, band, width));
  } else {
    box = cityLabelBox(x, y, radius, width, height, used, [], strokes) ||
      cityLabelBox(x, y, radius, width, height, [], [], []);
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = palette[10];
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (box) {
    const [l, t] = box;
    if (!inset) cityLeader(x, y, radius, box, width, height, color, strokes);
    ctx.beginPath();
    ctx.roundRect(l, t, width, height, 6);
    const light = d3.lab(palette[10]).l > 50;
    ctx.fillStyle = light ? palette[12] : palette[10];
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = light ? palette[10] : palette[12];
    ctx.fillText(city[2], l + width / 2, t + height / 2, width - 8);
  }
  ctx.restore();
}

function visibleHighlights() {
  const count = +$('count').value;
  const listed = count === allNearbyCount || count === inViewNearby ? nearMatches : nearMatches.slice(0, count);
  return listed.filter(({ city }) => onMap(city));
}

function drawMatchedCities(used, anchors, candidates, strokes, band, dotsOnly = false) {
  pinnedCities.clear();
  if (!candidates.length || !band) return;
  const { color } = band, active = activeCityPreview();
  highlightMarkers = candidates.map(({ city }) => [city, ...projection(city), cityDotRadius(city)]);
  if (dotsOnly) {
    // One fill for live matches. Full label placement and the list refresh on release.
    ctx.beginPath();
    for (const [city, x, y, radius] of highlightMarkers) {
      pinnedCities.add(city);
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }
    ctx.fillStyle = color;
    ctx.fill();
    return;
  }
  const pins = [...highlightMarkers.map(([, x, y, radius]) => [x, y, radius + 2]), ...anchors];
  const matched = new Set(candidates.map(({ city }) => city));
  const ordinary = cityLabels.filter(([, , , city]) => city !== active && !matched.has(city))
    .map(([l, t, width]) => [l, t, width, 15]);
  const occupied = [...used, ...ordinary];
  ctx.save();
  ctx.font = palette[13];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const height = 15;
  for (const [city, x, y, radius] of highlightMarkers) {
    pinnedCities.add(city);
    if (city === active) continue;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    const width = ctx.measureText(city[2]).width + 4;
    const localStrokes = strokes.filter(([u, v, a, b]) =>
      Math.min(u, a) < x + width + 36 && Math.max(u, a) > x - width - 36 &&
      Math.min(v, b) < y + 45 && Math.max(v, b) > y - 45);
    const box = cityLabelBox(x, y, radius, width, height, occupied, pins, localStrokes);
    if (!box) continue;
    const [l, t] = box;
    const label = [l, t, width, height];
    occupied.push(label);
    used.push(label);
    cityLeader(x, y, radius, box, width, height, color, localStrokes);
    ctx.lineWidth = 3;
    ctx.strokeStyle = palette[10];
    ctx.fillStyle = color;
    ctx.strokeText(city[2], l + 2, t + height / 2);
    ctx.fillText(city[2], l + 2, t + height / 2);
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
  if (+slider.min !== low) slider.min = low;
  if (+slider.max !== high) slider.max = high;
  if (slider.disabled !== (high <= low)) slider.disabled = high <= low;
  const value = clamp(Math.round(meters / factor()), low, high);
  if (+slider.value !== value) slider.value = value;
  const tolerance = label(meters / factor());
  if (slider.getAttribute('aria-valuetext') !== tolerance) slider.setAttribute('aria-valuetext', tolerance);
  for (const [id, text] of [['tolUnit', tolerance], ['bandMin', label(low)], ['bandMax', label(high)]]) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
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
function denseDragMatches(band) {
  if (!drag?.moved || !drag.key || drag.ringPoint || +$('count').value !== allNearbyCount) return null;
  const hits = candidatesInBand(band.p, band.m, band.tol);
  if (hits.length < 100 && !drag.deferNearbyDetails) return null;
  drag.deferNearbyDetails = true;
  return hits.filter(({ city }) => onMap(city));
}
let lastNearKey = '',
  displayRows = new Map();
const placeCatalogHelp = 'Natural Earth selects places for regional significance and includes a sampling of smaller towns in sparsely populated areas.';
let nearbyGlobalPreference = false;
function syncNearbyScope(count) {
  const input = $('global'), scope = $('nearScope');
  if (!input.disabled) nearbyGlobalPreference = input.checked;
  const explanation = count === allNearbyCount ? 'All always includes matches worldwide.' :
    count === inViewNearby ? 'In view only includes matches visible on the map.' : '';
  input.disabled = !!explanation;
  input.checked = explanation ? count === allNearbyCount : nearbyGlobalPreference;
  scope.title = explanation;
  scope.setAttribute('aria-description', explanation);
  scope.tabIndex = explanation ? 0 : -1;
}
$('nearStatus').title = placeCatalogHelp;
for (const id of ['nearStatus', 'nearScope']) {
  const control = $(id);
  control.onfocus = () => {
    if (!control.title) return;
    const tip = $('tip');
    tip.textContent = control.title;
    tip.hidden = false;
    positionPopup(tip, control, true);
  };
  control.onblur = hideTip;
}
function nearby(band) {
  if (!$('near').open || !nearbyAvailable()) {
    listPointer = null;
    previewMapCity(null);
    scheduleCityPreview();
    return;
  }
  if (drag?.deferNearbyDetails && +$('count').value === allNearbyCount) return;
  // Reuse the band already computed for this frame, including the slider update.
  const { p, m, color } = band || syncOptions('sourceRing', ringChoices());
  const tol = band?.tol ?? updateBandSlider(m);
  const count = +$('count').value;
  const all = count === allNearbyCount;
  const inView = count === inViewNearby;
  const sort = $('nearSort').value;
  syncNearbyScope(count);
  const worldwide = all || $('global').checked;
  $('places').style.setProperty('--ring-color', color);
  const hits = candidatesInBand(p, m, tol);
  const key = [
    p[0],
    p[1],
    m,
    tol,
    s.unit,
    !!s.c,
    count,
    sort,
    worldwide,
    worldwide ? '' : cacheKey,
  ].join('|');
  if (key === lastNearKey) return;
  lastNearKey = key;
  const matches = worldwide ? hits : hits.filter(({ city }) => onMap(city));
  const rows = sort === 'distance'
    ? matches.slice().sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta)) : matches;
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
  const shown = all || inView ? rows : rows.slice(0, count);
  for (const [i, { city, delta }] of shown.entries()) {
    let entry = displayRows.get(city);
    if (!entry) {
      const li = document.createElement('li');
      li.tabIndex = -1;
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
      (all ? ' worldwide' : inView ? ' in view' : '') +
      (s.c ? ' · Both centers in use' : '')
    : offscreen
      ? 'No matches in view. Try zooming out or choose All.'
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
for (let id of ['sourceRing', 'global', 'count', 'nearSort', 'halos'])
  $(id).oninput = () => {
    previewMapCity(null);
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
