function cardinal(p, digits = 3) {
  return (
    Math.abs(p[1]).toFixed(digits) +
    '°' +
    (p[1] < 0 ? 'S' : 'N') +
    ', ' +
    Math.abs(p[0]).toFixed(digits) +
    '°' +
    (p[0] < 0 ? 'W' : 'E')
  );
}
function coordinates(text) {
  const match = text
    .trim()
    .match(
      /^([ns])?\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*°?\s*([ns])?(?:\s*,\s*|\s+)([ew])?\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*°?\s*([ew])?$/i,
    );
  if (!match) return null;
  function part(i) {
    let dir = match[i] || match[i + 2],
      n = match[i + 1];
    if (!dir) return +n;
    if ((match[i] && match[i + 2]) || /^[+-]/.test(n)) return NaN;
    return /[sw]/i.test(dir) ? -n : +n;
  }
  let lat = part(1),
    lon = part(4);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? point([lon, lat]) : null;
}
function degreeLevel(value) {
  // Older shared views only toggled the labels. They always showed the grid.
  if (value === false) return 1;
  return value === 1 || value === 2 ? value : 0;
}
function mapButtons() {
  if (![0, 1, 2].includes(s.labels)) s.labels = 0;
  s.degrees = degreeLevel(s.degrees);
  s.zones = s.zones === true;
  for (let p of [s.a, s.b, s.c]) if (p && /^-?\d+\.\d+, -?\d+\.\d+$/.test(p[2])) p[2] = cardinal(p);
  for (let id of ['labels', 'degrees', 'zones']) {
    let el = $(id),
      title =
        id === 'labels'
          ? [
              'All labels and borders · Switch to borders and oceans',
              'Borders and oceans · Hide both',
              'Base labels and borders hidden · Show all',
            ][s.labels]
          : id === 'degrees'
            ? [
                'Latitude and longitude labels and lines · Show lines only',
                'Latitude and longitude lines only · Hide the grid',
                'Latitude and longitude grid hidden · Show labels and lines',
              ][s.degrees]
            : (s.zones ? 'Hide ' : 'Show ') + 'time zones';
    el.title = title;
    el.setAttribute('aria-label', title);
    if (id === 'zones') el.setAttribute('aria-pressed', s.zones);
    else el.dataset.level = s[id];
  }
}
for (let id of ['labels', 'degrees', 'zones'])
  $(id).onclick = () => {
    s[id] = id === 'zones' ? !s.zones : (s[id] + 1) % 3;
    mapButtons();
    flight();
    queue();
  };
// The simplified polygons lose narrow sections along these borders.
const placeZones = [
  [-70.761635, 7.090664, 'America/Bogota'], // Arauca
  [-70.7369, 7.06888, 'America/Bogota'],    // AUC
  [91.279999, 23.835404, 'Asia/Kolkata'],  // Agartala
  [91.240402, 23.886999, 'Asia/Kolkata'],  // IXA
];
function zoneAt(p) {
  let [x, y] = p;
  for (const [lon, lat, zone] of placeZones)
    if (Math.abs(x - lon) < 0.005 && Math.abs(y - lat) < 0.005) return zone;
  for (let [name, l, b, r, t, rings] of zones) {
    if (x < l || x > r || y < b || y > t) continue;
    if (
      d3.polygonContains(rings[0], p) &&
      !rings.some((ring, i) => i && d3.polygonContains(ring, p))
    )
      return name;
  }
  return null;
}
const formatters = new Map();
function offsetAt(name, date) {
  if (!name) return null;
  try {
    if (!formatters.has(name))
      formatters.set(
        name,
        new Intl.DateTimeFormat('en', { timeZone: name, timeZoneName: 'longOffset' }),
      );
    let value = formatters
      .get(name)
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName').value;
    if (value === 'GMT') return 0;
    let [, sign, h, m] = value.match(/GMT([+-])(\d+):(\d+)/);
    return (sign === '-' ? -1 : 1) * (60 * h + Number(m));
  } catch {
    return null;
  }
}
function utcLabel(minutes) {
  if (!minutes) return 'UTC';
  const n = Math.abs(minutes);
  return 'UTC' + (minutes < 0 ? '−' : '+') + Math.floor(n / 60) +
    (n % 60 ? ':' + String(n % 60).padStart(2, '0') : '');
}
const pointZoneLabels = new WeakMap();
function pointZoneLabel(p) {
  if (!s.zones) return '';
  const minute = Math.floor(zoneMoment() / 60000);
  const cached = pointZoneLabels.get(p);
  if (cached?.minute === minute) return cached.label;
  const offset = offsetAt(zoneAt(p), minute * 60000);
  const label = offset === null ? 'Time zone unavailable' : utcLabel(offset);
  pointZoneLabels.set(p, { minute, label });
  return label;
}
function signedMinutes(n) {
  return (
    (n < 0 ? '−' : n > 0 ? '+' : '') +
    Math.floor(Math.abs(n) / 60) +
    ' h' +
    (n % 60 ? ' ' + (Math.abs(n) % 60) + ' min' : '')
  );
}
// Resolve a wall clock at A using the offsets either side of a possible DST transition.
function departures(zone, wall) {
  let offsets = new Set([-1, 0, 1].map((d) => offsetAt(zone, wall + d * 86400000)));
  return [...offsets]
    .filter((n) => n !== null && offsetAt(zone, wall - n * 60000) === n)
    .map((n) => wall - n * 60000)
    .sort((a, b) => a - b);
}
function localStamp(ms) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(ms);
}
function zoneMoment() {
  if (s.mode && $('flight').open && $('scheduled').checked) {
    const d = $('leaveDate'),
      t = $('leaveTime');
    if (d.value && t.value && d.validity.valid && t.validity.valid) {
      const moment = departures(zoneAt(s.a), d.valueAsNumber + t.valueAsNumber)[0];
      if (moment != null) return moment;
    }
  }
  return Date.now();
}
function flightClock(mins) {
  let el = $('clockChange');
  el.hidden = !(s.mode && s.zones);
  if (el.hidden) return;
  const custom = $('scheduled').checked,
    origin = zoneAt(s.a),
    destination = zoneAt(s.b);
  $('when').hidden = !custom;
  $('math').hidden = true;
  $('depart').textContent = '';
  let now = Math.floor(Date.now() / 60000) * 60000,
    start = now,
    repeat = false;
  const error = (msg) => {
    $('arrival').textContent = msg;
  };
  if (custom) {
    let date = $('leaveDate'),
      time = $('leaveTime');
    if (!date.value || !time.value || !date.validity.valid || !time.validity.valid)
      return error('Enter a date from 2026 to 2099 and a local time at A.');
    if (!origin) return error('Time zone unavailable at A.');
    let options = departures(origin, date.valueAsNumber + time.valueAsNumber);
    if (!options.length) return error('The clocks skip this time at A. Choose another time.');
    start = options[0];
    repeat = options.length > 1;
  }
  let end = start + mins * 60000,
    a = offsetAt(origin, start),
    b = offsetAt(destination, end);
  if (a === null || b === null) return error('Time zone unavailable for this route.');
  $('math').hidden = false;
  $('delta').textContent = signedMinutes(b - a) || '0 h';
  if (a === b) $('delta').textContent = '+0 h';
  $('total').textContent = signedMinutes(mins + b - a);
  flightIcon(
    'depart',
    false,
    (custom ? 'Depart A · ' : 'Depart A · Now · ') +
      localStamp(start + a * 60000) +
      (repeat ? ' (first occurrence)' : ''),
  );
  flightIcon('arrival', true, 'Arrive B · ' + localStamp(end + b * 60000));
}
$('scheduled').onchange = () => {
  if ($('scheduled').checked && !$('leaveDate').value) {
    let now = Date.now(),
      iso = new Date(now + (offsetAt(zoneAt(s.a), now) || 0) * 60000).toISOString();
    $('leaveDate').value = iso.slice(0, 10);
    $('leaveTime').value = iso.slice(11, 16);
  }
  flight();
  queue();
};
$('leaveDate').oninput = $('leaveTime').oninput = () => {
  flight();
  queue();
};
function zoneBorders() {
  bg.save();
  bg.setLineDash([]);
  const tint = {
    'Light Gray': '#82628a98',
    'Vintage Atlas': '#78556e89',
    Midnight: '#d6bade84',
    Blueprint: '#ffdead87',
  };
  paint(zoneLines, null, tint[s.theme], 0.95);
  bg.restore();
}

let zoneBadges = [];
function drawZoneBadges() {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.letterSpacing = '0px';
  for (let [x, y, width, t, light] of zoneBadges) {
    ctx.fillStyle = light ? '#fffaf5' : '#122938';
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 9, width, 18, 5);
    ctx.fill();
    ctx.fillStyle = light ? '#574859' : '#f3ddc4';
    ctx.fillText(t, x, y);
  }
  ctx.restore();
}
function waterAndZones() {
  zoneBadges = [];
  bg.save();
  bg.textAlign = 'center';
  bg.textBaseline = 'middle';
  const light = s.theme === 'Light Gray' || s.theme === 'Vintage Atlas';
  let boxes = cityLabels.map(([x, y, l]) => [x, y, l, 16]);
  function place(x, y, t, clock) {
    let width = bg.measureText(t).width + 10,
      l = x - width / 2;
    if (
      l < 2 ||
      l + width > w - 2 ||
      y < 12 ||
      y > h - 12 ||
      covered(l, y - 10, width, 20) ||
      (!(clock && !globe && y < extent[0][1]) && (!inverse(l, y) || !inverse(l + width, y))) ||
      boxes.some(([a, b, c, d]) => a < l + width && a + c > l && b < y + 11 && b + d > y - 11) ||
      edgeBoxes.some(([a, b]) => Math.abs(a - x) < width / 2 + 23 && Math.abs(b - y) < 18)
    )
      return false;
    if (clock) zoneBadges.push([x, y, width, t, light]);
    else bg.fillText(t, x, y);
    boxes.push([l, y - 9, width, 18]);
    return true;
  }
  if (s.labels !== 2) {
    let vintage = s.theme === 'Vintage Atlas';
    bg.font = vintage
      ? 'italic 15px Georgia, serif'
      : s.theme === 'Blueprint'
        ? '12px monospace'
        : '500 11px "Segoe UI", system-ui, sans-serif';
    bg.fillStyle = {
      'Light Gray': '#506a74',
      'Vintage Atlas': '#395f66',
      Blueprint: '#95d8fa',
      Midnight: '#91c6d9',
    }[s.theme];
    bg.letterSpacing = vintage ? '1px' : '1.6px';
    for (let [name, ...pts] of [
      ['Atlantic', [-41, 27], [-37, 9], [-47, 40]],
      ['Atlantic', [-17, -26], [-21, -13]],
      ['Pacific', [-153, 20], [162, 24], [-132, 12]],
      ['Pacific', [-132, -25], [174, -29], [-105, -14]],
      ['Indian', [80, -18], [68, -31], [69, 2]],
      ['Arctic', [0, 85], [-147, 79], [115, 82]],
      ['Southern', [0, -60], [100, -59], [-128, -61]],
    ]) {
      for (let p of pts)
        if (
          onMap(p) &&
          place(...projection(p), vintage ? name + ' Ocean' : name.toUpperCase() + ' OCEAN', false)
        )
          break;
    }
  }
  if (s.zones) {
    bg.font = '600 11px "Segoe UI", system-ui, sans-serif';
    bg.letterSpacing = '0px';

    // Follow the upper limb until the viewport clips it, then follow the screen edge.
    const memo = new Map(),
      now = zoneMoment(),
      runs = [];
    const cx = (w + mapLeft) / 2,
      cy = h * 0.476,
      inset = Math.min(42, r * 0.22),
      radius = r - inset;
    function bandY(x) {
      if (!globe) return Math.max(0, extent[0][1]) + Math.min(42, h * 0.1);
      return Math.max(40, cy - Math.sqrt(Math.max(0, radius ** 2 - (x - cx) ** 2)));
    }
    let run;
    for (let x = 2; x < w; x += 3) {
      if (globe && Math.abs(x - cx) > radius) {
        run = null;
        continue;
      }
      let y = bandY(x),
        p = !covered(x, y) && inverse(x, y);
      if (!p) {
        run = null;
        continue;
      }
      let id = zoneAt(p);
      if (!memo.has(id)) memo.set(id, offsetAt(id, now));
      let n = memo.get(id);
      if (n === null) {
        run = null;
        continue;
      }
      if (!run || run.n !== n) {
        run = { left: x, right: x, n };
        runs.push(run);
      }
      run.right = x;
    }
    const shown = new Set();
    for (let { left, right, n } of runs.sort((a, b) => b.right - b.left - (a.right - a.left))) {
      if (shown.has(n) || right - left < 6) continue;
      const t = utcLabel(n);
      for (let f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        let x = left + (right - left) * f,
          y = !globe && extent[0][1] >= 42 ? extent[0][1] - 30 : bandY(x);
        if (place(x, y, t, true)) {
          shown.add(n);
          edgeBoxes.push([x, y], [x - 15, y], [x + 15, y]);
          break;
        }
      }
    }
  }
  bg.restore();
}
setInterval(() => {
  if (s.zones) {
    flight();
    queue();
  }
}, 60000);
document.addEventListener('click', (e) => {
  if (e.target.id !== 'zoneFile') return;
  let a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(zones)], { type: 'application/json' }));
  a.download = 'zones.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
