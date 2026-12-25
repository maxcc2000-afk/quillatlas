const $ = (id) => document.getElementById(id),
  canvas = $('map'),
  ctx = canvas.getContext('2d'),
  R = 6371008.8,
  D = Math.PI / 180,
  max = Math.PI * R,
  minZoom = 0.6,
  maxZoom = 16,
  colors = ['#dcff82', '#ffae79', '#83ddff', '#f8a2e2', '#fff4bc'],
  clamp = (n, a, b) => Math.min(b, Math.max(a, n)),
  esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
  dist = (a, b) => R * d3.geoDistance(a, b);
function dest(a, m, t) {
  const p = a[1] * D,
    l = a[0] * D,
    u = m / R,
    x = Math.cos(u) * Math.cos(p) - Math.sin(u) * Math.cos(t) * Math.sin(p),
    y = Math.sin(u) * Math.sin(t);
  return [
    (((l + Math.atan2(y, x)) / D + 540) % 360) - 180,
    Math.atan2(
      Math.cos(u) * Math.sin(p) + Math.sin(u) * Math.cos(t) * Math.cos(p),
      Math.hypot(x, y),
    ) / D,
  ];
}
function bearing(a, b) {
  let t = (b[0] - a[0]) * D,
    p = a[1] * D,
    q = b[1] * D;
  return Math.atan2(
    Math.sin(t) * Math.cos(q),
    Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(t),
  );
}
const defaults = ['#dcff82', '#ffae79', '#83ddff', '#fe99dc', '#ffe273', '#87ffdf'];
const swatches = [
  ...defaults,
  '#00858e',
  '#b6bdcc',
  '#4d5873',
  '#151922',
  '#fc5656',
  '#ff791f',
  '#ffc400',
  '#65d553',
  '#00b99b',
  '#0090ff',
  '#4046ed',
  '#a971ff',
  '#e83db3',
  '#be2451',
];
const shadeNames = [
  'Lime',
  'Apricot',
  'Sky',
  'Rose',
  'Lemon',
  'Mint',
  'Deep teal',
  'Silver',
  'Slate',
  'Ink',
  'Coral',
  'Orange',
  'Gold',
  'Green',
  'Teal',
  'Blue',
  'Indigo',
  'Violet',
  'Magenta',
  'Crimson',
];
const tips = {
  '3D Globe':
    'A view from space. Shapes and scale look most natural near the center and compress toward the rim.',
  Mercator:
    'Preserves local angles and straight compass bearings. Scale and area inflate toward the poles.',
  'Equal Earth':
    'Preserves relative area for fair comparisons. Angles and shapes change, especially near the poles.',
  Robinson:
    'Balances shape and area for world maps. Neither angles nor scale are exact throughout.',
  'Albers conic':
    'Preserves area. Scale is true along 20°N and 50°N. Shapes stretch farther from these parallels.',
  'North polar':
    'True distances and directions from the North Pole. East–west scale stretches toward the opposite pole.',
  'South polar':
    'True distances and directions from the South Pole. East–west scale stretches toward the opposite pole.',
  Mollweide:
    'Preserves area in an oval world map. Angles and shapes distort toward the outer edges.',
  'Winkel Tripel':
    'Balances area, distance and angle errors for world overviews. No single property is exact everywhere.',
};
function positionPopup(el, button, above) {
  let b = button.getBoundingClientRect(),
    W = el.offsetWidth,
    H = el.offsetHeight;
  const bottom = Math.min(innerHeight, (window.visualViewport?.height ?? innerHeight) + (window.visualViewport?.offsetTop ?? 0));
  let up = above ? b.top > H + 10 : b.bottom + H + 10 > bottom && b.top > H + 10;
  el.style.left = clamp(b.left, 7, Math.max(7, innerWidth - W - 7)) + 'px';
  el.style.top =
    clamp(up ? b.top - H - 6 : b.bottom + 6, 6, Math.max(6, bottom - H - 6)) + 'px';
}
let anchor, delay;
function hideTip() {
  clearTimeout(delay);
  $('tip').hidden = true;
}
function dismiss() {
  hideTip();
  if (!$('popup').hidden) queue();
  $('popup').hidden = true;
  anchor?.setAttribute('aria-expanded', 'false');
  anchor = null;
}
function popup(button, content, above = false) {
  let same = anchor === button;
  dismiss();
  if (same) return false;
  anchor = button;
  anchor.startTop = button.getBoundingClientRect().top;
  anchor.setAttribute('aria-expanded', 'true');
  let box = $('popup');
  box.innerHTML = content;
  box.hidden = false;
  positionPopup(box, button, above);
  queue();
  return true;
}
document.addEventListener('pointerdown', (e) => {
  if (anchor && !anchor.contains(e.target) && !$('popup').contains(e.target)) dismiss();
});
document.addEventListener('keydown', (e) => {
  if (anchor && e.key === 'Escape') {
    e.preventDefault();
    let b = anchor;
    dismiss();
    b.focus({ preventScroll: true });
  }
});
window.addEventListener('resize', dismiss);
window.addEventListener(
  'scroll',
  (e) => {
    if (
      anchor &&
      !$('popup').contains(e.target) &&
      Math.abs(anchor.getBoundingClientRect().top - anchor.startTop) > 1
    )
      dismiss();
  },
  true,
);
function pickColor(index, button) {
  let current = index === -1 ? s.measureColor : s.inks[index];
  if (
    !popup(
      button,
      '<div class="swatches">' +
        swatches
          .map(
            (c, j) =>
              '<button title="' +
              shadeNames[j] +
              '" aria-label="' +
              shadeNames[j] +
              '" aria-pressed="' +
              (current === c) +
              '" style="background:' +
              c +
              ';color:' +
              (d3.lab(c).l < 58 ? 'white' : '#132f33') +
              '">' +
              (current === c ? '✓' : '') +
              '</button>',
          )
          .join('') +
        '</div>',
      true,
    )
  )
    return;
  $('popup')
    .querySelectorAll('button')
    .forEach(
      (b, j) =>
        (b.onclick = () => {
          if (index === -1) s.measureColor = swatches[j];
          else s.inks[index] = swatches[j];
          button.style.background = swatches[j];
          dismiss();
          button.focus({ preventScroll: true });
          queue();
        }),
    );
  $('popup').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
}
const infoButton = $('projectionInfo');
function explainProjection() {
  hideTip();
  let tip = $('tip');
  tip.textContent = tips[s.proj];
  tip.hidden = false;
  positionPopup(tip, infoButton, false);
}
infoButton.onmouseenter = () => {
  hideTip();
  delay = setTimeout(explainProjection, 850);
};
infoButton.onfocus = infoButton.onclick = explainProjection;
infoButton.onmouseleave = infoButton.onblur = hideTip;
function seedMeasure() {
  // An explicit endpoint belongs to the user, even when ring 1 changes.
  if (s.locked || s.seeded === false) return;
  if (s.seed !== s.r[0] || Math.abs(dist(s.a, s.b) - s.r[0]) > 0.001) {
    let direction = bearing(s.a, s.b);
    s.b = point(dest(s.a, s.r[0], direction));
    s.seed = s.r[0];
    s.seeded = true;
  }
}
function minimumRing() {
  return s.unit === 'km' ? 15 : 10;
}
function enoughForRing(m) {
  return m + 0.0001 >= minimumRing() * factor();
}
function measureActions() {
  let m = lengthM(),
    short = !enoughForRing(m),
    duplicate = s.r.some((n) => Math.abs(n - m) < 0.001),
    full = s.r.length >= 3;
  return (
    '<div class="useWrap"><button class="primary wide" id="use" aria-expanded="false" aria-controls="actions">Use this distance ▾</button><div id="actions" hidden><button id="apply" ' +
    (short || duplicate || full ? 'disabled' : '') +
    '>' +
    (duplicate ? 'Already in rings' : full ? 'Add to rings · full' : 'Add to rings') +
    '</button><button id="replace" ' +
    (short ? 'disabled' : '') +
    '>' +
    (short ? 'Minimum ring: ' + minimumRing() + ' ' + s.unit : 'Replace all rings with this one') +
    '</button><button id="lock">' +
    (s.locked ? 'Unlock distance' : 'Lock and move distance') +
    '</button>' +
    (s.c
      ? '<p>Adding creates a matching pair. Replacing keeps only Center 1 and this ring.</p>'
      : '') +
    '</div></div>' +
    (s.locked ? '<button class="wide" id="restore">Original pair</button>' : '')
  );
}
function wireMeasure() {
  $('measureInk').onclick = () => pickColor(-1, $('measureInk'));
  $('use').disabled = lengthM() < 0.01;
  $('use').onclick = () => {
    let panel = $('actions');
    panel.hidden = !panel.hidden;
    $('use').setAttribute('aria-expanded', String(!panel.hidden));
    $('use').textContent = 'Use this distance ' + (panel.hidden ? '▾' : '▴');
    queue();
  };
  $('lock').onclick = () => {
    s.locked = s.locked ? null : [s.a, s.b];
    s.seeded = false;
    target = 'a';
    ui();
    $('use').focus();
  };
  if (s.locked)
    $('restore').onclick = () => {
      [s.a, s.b] = s.locked;
      focusMap();
      ui();
    };
  $('apply').onclick = () => {
    addRadius(lengthM(), s.measureColor);
    $('rings').click();
  };
  $('replace').onclick = () => {
    let m = lengthM(),
      i = s.r.findIndex((v) => Math.abs(v - m) < 0.001);
    if (i > 0) [s.inks[0], s.inks[i]] = [s.inks[i], s.inks[0]];
    s.inks[0] = s.measureColor;
    s.c = null;
    s.r = [m];
    s.r2 = [m];
    s.ratios = [null];
    s.seed = m;
    $('rings').click();
  };
}

function setupPairs(o, pt) {
  o.r = o.r.slice(0, 3);
  if (!pt(o.c)) o.c = null;
  o.r2 = o.r.map((m, i) => {
    let n = o.r2?.[i];
    return Number.isFinite(n) && n > 0 && n <= max ? n : m;
  });
  o.inks = defaults.map((d, i) =>
    typeof o.inks?.[i] === 'string' && /^#[0-9a-f]{6}$/i.test(o.inks[i])
      ? o.inks[i].toLowerCase() === '#ffffff'
        ? '#00858e'
        : o.inks[i]
      : d,
  );
  o.ratios = o.r.map((m, i) => (o.c && o.ratios?.[i] ? o.r2[i] / m : null));
}
const matches = createPlaceSearch(cities, airports);
// Allocate only new slots. Deliberate color choices on existing rings stay intact.
function assignRingColors(indices, preferred) {
  const used = new Set(
    s.inks
      .filter((_, i) => !indices.includes(i) && i % 3 < s.r.length && (i < 3 || s.c))
      .map((c) => c.toLowerCase()),
  );
  for (const i of indices) {
    const color = [
      preferred,
      s.inks[i],
      '#0090ff',
      '#ff791f',
      '#4046ed',
      '#be2451',
      '#00b99b',
      '#a971ff',
      ...swatches,
    ].find((c) => c && !used.has(c.toLowerCase()));
    s.inks[i] = color;
    used.add(color.toLowerCase());
    preferred = null;
  }
}
function startSecondCenter() {
  assignRingColors(s.r.map((_, i) => 3 + i));
  s.r2 = s.r.slice();
  s.ratios = s.r.map(() => 1);
  target = 'c';
}
function addRadius(m, preferred) {
  if (s.r.length >= 3) return;
  const i = s.r.length;
  assignRingColors(s.c ? [i, i + 3] : [i], preferred);
  s.r.push(m);
  s.r2.push(m);
  s.ratios.push(s.c ? 1 : null);
}
const grouped = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
function ringPanel() {
  let inputs = (i, k) => {
    let id = k + '-' + i,
      title = 'Center ' + (k + 1) + ', ring ' + (i + 1),
      m = (k ? s.r2 : s.r)[i];
    return (
      '<div class="radius"><div class="row"><button class="chip" aria-haspopup="dialog" aria-label="' +
      title +
      ' color" title="Change ring color" id="ink' +
      id +
      '" style="background:' +
      s.inks[3 * k + i] +
      '"></button><input type="text" inputmode="decimal" aria-label="' +
      title +
      ' (' +
      s.unit +
      ')" id="num' +
      id +
      '" value="' +
      grouped(m / factor()) +
      '"><span class="radiusUnit">' +
      s.unit +
      '</span></div><input aria-label="Adjust ' +
      title +
      '" id="slide' +
      id +
      '" type="range" min="' +
      minimumRing() +
      '" max="' +
      Math.floor(max / factor()) +
      '" value="' +
      m / factor() +
      '"></div>'
    );
  };
  return (
    '<p>Search a city, airport code or coordinates. Click a color to change it.</p>' +
    field('a', 'Center 1', s.a) +
    (s.c ? field('c', 'Center 2', s.c) : '') +
    '<button id="second" class="wide">' +
    (s.c ? '− Remove second center' : '+ Add second center') +
    '</button>' +
    (s.c
      ? '<div class="row snaprow"><label class="check"><input type="checkbox" title="Unlock a pair and drag its colored dot to snap" id="snap">Snap unlocked rings</label><span id="snapStatus"></span></div><div class="pairhead"><span>Center 1</span><span>Ratio</span><span>Center 2</span></div>'
      : '') +
    s.r
      .map(
        (m, i) =>
          '<section class="pair"><div class="row"><span class="tag">Ring ' +
          (i + 1) +
          '</span>' +
          (s.c
            ? '<span class="ratio" id="ratio' +
              i +
              '">' +
              (s.ratios[i] ? 'Locked · 1 : ' + Number(s.ratios[i].toPrecision(4)) : 'Independent') +
              '</span>'
            : '') +
          '<button class="push remove" aria-label="Remove ring ' +
          (i + 1) +
          '" ' +
          (s.r.length === 1 ? 'disabled' : '') +
          '>×</button></div><div class="' +
          (s.c ? 'paired' : 'single') +
          '">' +
          inputs(i, 0) +
          (s.c
            ? '<button class="link" id="link' +
              i +
              '" data-locked="' + !!s.ratios[i] + '" aria-label="' +
              (s.ratios[i] ? 'Unlock' : 'Lock') +
              ' ratio for ring ' +
              (i + 1) +
              '" title="Link or unlock this pair at its current ratio">' +
              (s.ratios[i] ? 'Unlock' : 'Lock') +
              '</button>' +
              inputs(i, 1)
            : '') +
          '</div></section>',
      )
      .join('') +
    (s.r.length < 3
      ? '<button class="primary wide" id="add">+ Add ring' + (s.c ? ' pair' : '') + '</button>'
      : '')
  );
}
function wireRings() {
  if (s.c) search('c');
  $('second').onclick = () => {
    if (s.c) {
      s.c = null;
      target = 'a';
      s.ratios = s.r.map(() => null);
    } else {
      s.c = [...s.b];
      if (dist(s.a, s.c) < 1000) s.c = point(dest(s.a, 500000, 1));
      startSecondCenter();
    }
    ui();
    if (s.c) $('c').focus({ preventScroll: true });
  };
  if ($('add'))
    $('add').onclick = () => {
      const step = 500 * factor();
      let m = Math.min(max, Math.max(...s.r) + step);
      // At the antipode, step inward until the new handle is distinct.
      while ([...s.r, ...(s.c ? s.r2 : [])].some((n) => Math.abs(n - m) < factor()))
        m -= step;
      addRadius(m);
      ui();
    };
  document.querySelectorAll('.pair').forEach((el, i) => {
    el.querySelector('.remove').onclick = () => {
      for (let a of [s.r, s.r2, s.ratios]) a.splice(i, 1);
      for (let j of [3, 0]) {
        s.inks.splice(j + i, 1);
        s.inks.splice(j + 2, 0, defaults[j + 2]);
      }
      ui();
    };
    if (s.c)
      $('link' + i).onclick = () => {
        s.ratios[i] = s.ratios[i] ? null : s.r2[i] / s.r[i];
        ui();
        $('link' + i).focus();
      };
    for (let k of s.c ? [0, 1] : [0]) {
      let id = k + '-' + i,
        ink = $('ink' + id),
        num = $('num' + id),
        slide = $('slide' + id);
      ink.onclick = () => pickColor(3 * k + i, ink);
      function update(value, kind) {
        let a = k ? s.r2 : s.r,
          b = k ? s.r : s.r2,
          ratio = s.ratios[i],
          mult = ratio ? (k ? 1 / ratio : ratio) : 1;
        const floor = minimumRing() * factor(),
          upper = Math.min(max, max / mult);
        let m = clamp(value * factor(), Math.min(upper, Math.max(floor, floor / mult)), upper);
        if (kind) m = snapRadius(k, i, m, kind === 'slider');
        a[i] = m;
        if (ratio) b[i] = Math.min(max, m * mult);
        for (let j of s.c ? [0, 1] : [0]) {
          let n = (j ? s.r2 : s.r)[i] / factor();
          $('num' + j + '-' + i).value = grouped(n);
          $('slide' + j + '-' + i).value = n;
        }
        queue();
      }
      slide.oninput = () => update(+slide.value, 'slider');
      slide.moveRing = (m) => update(m / factor(), 'map');
      num.onfocus = () => num.select();
      num.onchange = () => {
        let value = Number(num.value.replaceAll(',', ''));
        if (Number.isFinite(value) && num.value.trim()) update(value);
        else num.value = grouped((k ? s.r2 : s.r)[i] / factor());
      };
      num.onkeydown = (e) => {
        if (e.key === 'Enter') num.blur();
      };
    }
  });
}

let s = start(),
  target = 'a',
  w,
  h,
  r,
  frame,
  drag,
  marks = [],
  ringMarks = [],
  paths = [];
function flightSettings() {
  return {
    scheduled: $('scheduled').checked,
    date: $('leaveDate').value,
    time: $('leaveTime').value,
    speed: +$('speed').value,
    speedUnit: $('speedUnit').value,
    route: Math.max(0, $('route').selectedIndex),
  };
}
const defaultFlight = flightSettings();
const mobileLayout = matchMedia('(max-width: 800px), (max-width: 999px) and (max-height: 540px)');
const mobileButtons = [...$('mobilePanels').querySelectorAll('button')];
const allNearbyCount = 7342;
const inViewNearby = 0;
function nearbySettings() {
  return {
    open: $('near').open === true,
    ring: Math.max(0, $('sourceRing').selectedIndex),
    count: +$('count').value,
    sort: $('nearSort').value,
    global: $('global').disabled ? nearbyGlobalPreference : $('global').checked,
    halos: $('halos').checked,
  };
}
const defaultNearby = { open: false, ring: 0, count: 5, sort: 'population', global: false, halos: true };
function setNearby(settings = defaultNearby) {
  const choices = ringChoices();
  syncOptions('sourceRing', choices);
  $('sourceRing').selectedIndex = clamp(settings.ring, 0, choices.length - 1);
  $('count').value = String(settings.count);
  $('nearSort').value = settings.sort ?? defaultNearby.sort;
  $('global').checked = settings.global;
  $('global').disabled = false;
  syncNearbyScope(settings.count);
  $('halos').checked = settings.halos;
  const open = settings.open && nearbyAvailable();
  if (mobileLayout.matches && (open || document.body.dataset.mobilePanel === 'near'))
    showMobilePanel(open ? 'near' : '');
  else $('near').open = open;
}
function setFlight(f = defaultFlight) {
  $('scheduled').checked = f.scheduled;
  $('leaveDate').value = f.date;
  $('leaveTime').value = f.time;
  $('speed').value = f.speed;
  $('speedUnit').value = f.speedUnit;
  syncOptions('route', ringChoices());
  $('route').selectedIndex = clamp(f.route, 0, $('route').options.length - 1);
}
function viewCode() {
  return encodeView({ ...s, flight: flightSettings(), nearby: nearbySettings() });
}
function validFlight(f) {
  if (!f || typeof f.scheduled !== 'boolean' ||
      !Number.isInteger(f.speed) || f.speed < 400 || f.speed > 500 ||
      !['kt', 'mph'].includes(f.speedUnit) || !Number.isInteger(f.route) ||
      f.route < 0 || f.route > 5 || typeof f.date !== 'string' || typeof f.time !== 'string')
    return false;
  return (!f.date || (/^\d{4}-\d\d-\d\d$/.test(f.date) &&
    new Date(f.date).toISOString().slice(0, 10) === f.date)) &&
    (!f.time || /^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(f.time));
}
function load(code) {
  try {
    const { flight, nearby, ...o } = JSON.parse(decodeURIComponent(code.replace(/^#/, '')));
    const pt = (p) =>
      Array.isArray(p) && p.length === 3 &&
      Number.isFinite(p[0]) && Math.abs(p[0]) <= 180 &&
      Number.isFinite(p[1]) && Math.abs(p[1]) <= 90 &&
      typeof p[2] === 'string' && p[2].length < 240;
    const radius = (n) => Number.isFinite(n) && n > 0 && n <= max;
    if (
      !pt(o.a) || !pt(o.b) || (o.c != null && !pt(o.c)) ||
      ![0, 1].includes(o.mode) ||
      !['mi', 'km', 'nmi'].includes(o.unit) ||
      !['Both', 'Line', 'Ring'].includes(o.view) ||
      !Array.isArray(o.r) || !o.r.length || o.r.length > 5 || !o.r.every(radius) ||
      (o.r2 != null && (!Array.isArray(o.r2) || !o.r2.every(radius))) ||
      !Array.isArray(o.center) || !pt([...o.center, '']) ||
      (o.pan != null && (!Array.isArray(o.pan) || o.pan.length !== 2 ||
        !o.pan.every((n) => Number.isFinite(n) && Math.abs(n) <= 20))) ||
      !(Number.isFinite(o.z) && o.z >= minZoom && o.z <= maxZoom) ||
      (o.proj != null && (typeof o.proj !== 'string' || !Object.hasOwn(views, o.proj))) ||
      (o.theme != null && (typeof o.theme !== 'string' || !Object.hasOwn(styles, o.theme))) ||
      (o.locked !== null && (!Array.isArray(o.locked) || o.locked.length !== 2 || !o.locked.every(pt))) ||
      (flight !== undefined && !validFlight(flight)) ||
      (nearby !== undefined && (!nearby || typeof nearby.open !== 'boolean' ||
        !Number.isInteger(nearby.ring) || nearby.ring < 0 || nearby.ring > 5 ||
        ![inViewNearby, 5, 10, 25, allNearbyCount].includes(nearby.count) ||
        (nearby.sort !== undefined && !['population', 'distance'].includes(nearby.sort)) ||
        typeof nearby.global !== 'boolean' || typeof nearby.halos !== 'boolean'))
    ) return false;
    setupPairs(o, pt);
    s = o;
    target = 'a';
    setFlight(flight);
    setNearby(nearby);
    $('notice').textContent = '';
    return true;
  } catch {
    return false;
  }
}
const distanceFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const factor = () => (s.unit === 'mi' ? 1609.344 : s.unit === 'nmi' ? 1852 : 1000),
  fmt = (n) => distanceFormat.format(n / factor()) + ' ' + s.unit,
  lengthM = () => (s.locked ? dist(...s.locked) : dist(s.a, s.b)),
  point = (p) => [p[0], p[1], cardinal(p)];
let projection = d3.geoOrthographic().precision(0.45),
  path = d3.geoPath(projection, ctx),
  land = topojson.feature(world, world.objects.land),
  borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b),
  grid = d3.geoGraticule().step([15, 15])(),
  sphere = { type: 'Sphere' };
function queue() {
  if (!frame) frame = requestAnimationFrame(draw);
}
function resize() {
  w = canvas.clientWidth;
  h = canvas.clientHeight;
  let k = Math.min(2, devicePixelRatio);
  canvas.width = w * k;
  canvas.height = h * k;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  queue();
}
function paint(shape, fill, stroke, width = 1) {
  const ctx = path.context();
  ctx.beginPath();
  path(shape);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
const cache = document.createElement('canvas'),
  bg = cache.getContext('2d'),
  coarse = layers.coarse,
  roughLand = topojson.feature(coarse, coarse.objects.land),
  roughBorders = topojson.mesh(coarse, coarse.objects.countries, (a, b) => a !== b);
let cacheKey = '',
  cityLabels = [],
  gridStep;
const grids = new Map();
const styles = {
  'Light Gray': [
    '#d3d9db',
    '#ced5d7',
    '#c3cbce',
    '#f2f2f0',
    '#bfc8cb',
    '#c3c8c9',
    '#ced5d7',
    '#bfc8cb',
    '#a1a9ac',
    '#687c872e',
    '#f4f5f4',
    '#637378',
    '#323b40',
    '12px "Segoe UI", system-ui, sans-serif',
  ],
  Midnight: [
    '#205674',
    '#10344d',
    '#0a253a',
    '#477c79',
    '#79aaa1',
    '#123541b0',
    '#18435d',
    '#82c0d5',
    '#0e3544ce',
    '#d5f4ff38',
    '#0d3045',
    '#c4e1e8',
    '#edf7ef',
    '12px "Segoe UI", system-ui, sans-serif',
  ],
  'Vintage Atlas': [
    '#f4e6c9',
    '#e2cca3',
    '#c0a47c',
    '#a8b696',
    '#766e4c',
    '#805c45ac',
    '#d5e2d9',
    '#627f76',
    '#795644',
    '#70492950',
    '#f1e4ca',
    '#69492d',
    '#322c21',
    'bold 13px Georgia, serif',
  ],
  Blueprint: [
    '#174f9b',
    '#103d82',
    '#092859',
    '#205fa0',
    '#bbecfc',
    '#addbff9a',
    '#10397b',
    '#a4ddff',
    '#caeaff',
    '#9fdbff64',
    '#0a3276',
    '#bceaff',
    '#f2fbff',
    '12px Consolas, monospace',
  ],
};
// Project to a finite world square directly. Avoid rectangular polygon
// clipping at the poles, where the uncapped Mercator tends to infinity.
function finiteMercator() {
  const limit = Math.atan(Math.sinh(Math.PI));
  function raw(lon, lat) {
    return [lon, Math.asinh(Math.tan(clamp(lat, -limit, limit)))];
  }
  raw.invert = (x, y) => [x, Math.atan(Math.sinh(y))];
  return d3.geoProjection(raw);
}
const views = {
  '3D Globe': d3.geoOrthographic,
  Mercator: finiteMercator,
  'Equal Earth': d3.geoEqualEarth,
  Robinson: d3.geoRobinson,
  'Albers conic': () => d3.geoConicEqualArea().parallels([20, 50]).center([0, 0]),
  'North polar': () => d3.geoAzimuthalEquidistant().clipAngle(179.95),
  'South polar': () => d3.geoAzimuthalEquidistant().clipAngle(179.95),
  Mollweide: d3.geoMollweide,
  'Winkel Tripel': d3.geoWinkel3,
};
const projectedScale = Object.fromEntries(Object.entries(views).map(([name, create]) => {
  const latitude = { 'Albers conic': 35, 'North polar': 90, 'South polar': -90 }[name] || 0;
  const reference = create().scale(1).rotate([0, Math.abs(latitude) === 90 ? -latitude : 0]);
  const center = [0, latitude], step = 0.001;
  const diameter = (angle) => {
    const [x, y] = reference(dest(center, step * R, angle));
    const [u, v] = reference(dest(center, step * R, angle + Math.PI));
    return Math.hypot(x - u, y - v);
  };
  return [name, (diameter(0) + diameter(Math.PI / 2)) / (4 * step)];
}));
let globe = true,
  palette = styles.Midnight,
  extent,
  flatPan,
  edgeBoxes = [];
function setView(x, y) {
  const type = s.proj || '3D Globe';
  const viewScale = Math.min((w - mapLeft) * 0.46, h * 0.438);
  globe = type === '3D Globe';
  palette = styles[s.theme || 'Light Gray'];
  projection = views[type]().precision(0.45);
  if (globe) {
    r = viewScale * s.z;
    projection.translate([x, y]).rotate([-s.center[0], -s.center[1]]).scale(r);
    extent = d3.geoPath(projection).bounds(sphere);
  } else {
    let pole = type === 'North polar' ? -90 : type === 'South polar' ? 90 : 0,
      merc = type === 'Mercator',
      lat = clamp(s.center[1], merc ? -85 : -90, merc ? 85 : 90);
    projection.rotate([-s.center[0], pole]);
    projection.fitExtent(
      [
        [mapLeft + 10, 12],
        [w - 10, h - 45],
      ],
      sphere,
    );
    const fitScale = projection.scale();
    // Retain each world overview, then converge on a shared ground scale by 3×.
    const detailScale = viewScale / projectedScale[type];
    r = d3.interpolateNumber(fitScale, Math.max(fitScale, detailScale))(clamp((s.z - 1) / 2, 0, 1)) * s.z;
    projection.scale(r).translate([x, y]);
    const bounds = d3.geoPath(projection).bounds(sphere);
    const [[left, top], [right, bottom]] = bounds;
    const midX = (left + right) / 2, midY = (top + bottom) / 2;
    const fitY = (12 + h - 45) / 2;
    // The extra width and height above the fitted view are available for panning.
    // They shrink continuously on zoom-out, reaching zero at the fitted scale.
    const allowance = Math.max(0, 1 - fitScale / r) / (2 * r);
    const maxX = (right - left) * allowance, maxY = (bottom - top) * allowance;
    const focusY = clamp((midY - projection([s.center[0], lat])[1]) / r, -maxY, maxY);
    const [panX, panY] = s.pan || [0, 0];
    flatPan = [clamp(panX, -maxX, maxX), clamp(panY, -maxY - focusY, maxY - focusY)];
    const dx = x - midX + flatPan[0] * r, dy = fitY - midY + (focusY + flatPan[1]) * r;
    projection.translate([x + dx, y + dy]);
    extent = [[left + dx, top + dy], [right + dx, bottom + dy]];
  }
  path.projection(projection);
}
// Keep the point under the cursor (or pinch midpoint) fixed as scale changes.
function anchorZoom({ x, y, p }, cx, cy) {
  const wrap = (lon) => ((lon % 360 + 540) % 360) - 180;
  if (globe) {
    const east = (x - cx) / r, north = (cy - y) / r;
    const front = Math.sqrt(Math.max(0, 1 - east ** 2 - north ** 2));
    const latitude = Math.asin(clamp(Math.sin(p[1] * D) / Math.hypot(front, north), -1, 1))
      - Math.atan2(north, front);
    const longitude = Math.atan2(east, front * Math.cos(latitude) - north * Math.sin(latitude));
    if (Number.isFinite(latitude + longitude))
      s.center = [wrap(p[0] - longitude / D), clamp(latitude / D, -90, 90)];
    return;
  }
  // A translation also works for oblique and polar projections, where rotating
  // longitude alone cannot hold a projected point fixed.
  const [u, v] = projection(p), [a, b] = flatPan;
  s.pan = [a + (x - u) / r, b + (y - v) / r];
}
function inverse(x, y) {
  if (!r || !extent || w < 24 || h < 60) return null;
  if (globe && Math.hypot(x - (w + mapLeft) / 2, y - h * 0.476) > r) return null;
  if (!globe && (x < extent[0][0] || x > extent[1][0] || y < extent[0][1] || y > extent[1][1]))
    return null;
  let p = projection.invert([x, y]);
  if (!p || !Number.isFinite(p[0] + p[1]) || Math.abs(p[1]) > 90) return null;
  let q = projection(p);
  return Math.hypot(q[0] - x, q[1] - y) < 0.5 ? p : null;
}
function projectMarker(p) {
  if (globe || Math.abs(p[1]) !== 90) return projection(p);
  // Store the exact pole, but draw just inside the projection's numerical clip.
  const antipode = (s.proj === 'North polar' && p[1] === -90) || (s.proj === 'South polar' && p[1] === 90);
  const inset = (antipode ? 89.95 : 90) - 0.00001;
  const [x, y] = projection([p[0], Math.sign(p[1]) * inset]);
  return [clamp(x, extent[0][0], extent[1][0]), clamp(y, extent[0][1], extent[1][1])];
}
function edgeLabels(grid) {
  edgeBoxes = [];
  if (w <= 52 || h <= 26) return;
  const viewport = [26, 13, w - 26, h - 13];
  const menus = obstacles.map(([l, t, width, height]) => [l - 25, t - 10, l + width + 25, t + height + 10]);
  function clipped(x, y, dx, dy, [l, t, r, b], lo = 0, hi = 1) {
    if ((!dx && (x < l || x > r)) || (!dy && (y < t || y > b))) return;
    if (dx) {
      lo = Math.max(lo, ((dx > 0 ? l : r) - x) / dx);
      hi = Math.min(hi, ((dx > 0 ? r : l) - x) / dx);
    }
    if (dy) {
      lo = Math.max(lo, ((dy > 0 ? t : b) - y) / dy);
      hi = Math.min(hi, ((dy > 0 ? b : t) - y) / dy);
    }
    if (lo <= hi) return [lo, hi];
  }
  let latitude, previous, best, distance;
  const stream = projection.stream({
    lineStart() { previous = null; },
    lineEnd() {},
    point(u, v) {
      const start = previous;
      previous = [u, v];
      if (!start) return;
      const [x, y] = start, dx = u - x, dy = v - y;
      const visible = clipped(x, y, dx, dy, viewport);
      if (!visible) return;
      const [lo, hi] = visible;
      const forward = latitude ? dx >= 0 : dy <= 0;
      let near = forward ? lo : hi;
      const far = forward ? hi : lo;
      const closest = latitude ? x + dx * near : h - (y + dy * near);
      if (closest >= distance) return;
      // Skip any blocked part of this line without changing its preferred side.
      const hidden = [];
      for (const menu of menus) {
        const span = clipped(x, y, dx, dy, menu, lo, hi);
        if (span) hidden.push(span);
      }
      hidden.sort((a, b) => forward ? a[0] - b[0] : b[1] - a[1]);
      const inset = 1 / Math.max(1, Math.hypot(dx, dy));
      for (const [a, b] of hidden) {
        if (near >= a && near <= b) near = forward ? b + inset : a - inset;
      }
      if (forward ? near > far : near < far) return;
      const px = x + dx * near, py = y + dy * near;
      const score = latitude ? px : h - py;
      if (score < distance) {
        best = [px, py];
        distance = score;
      }
    },
  });
  const candidates = [];
  for (const coordinates of grid.coordinates) {
    latitude = coordinates[0][1] === coordinates[1][1];
    const degree = coordinates[0][latitude ? 1 : 0];
    best = null;
    distance = Infinity;
    d3.geoStream({ type: 'LineString', coordinates }, stream);
    if (best) candidates.push({ latitude, degree, best, distance });
  }
  for (const { latitude, degree, best: [u, v] } of candidates.sort((a, b) => a.distance - b.distance)) {
    if (edgeBoxes.some(([i, j]) => Math.abs(i - u) < 46 && Math.abs(j - v) < 17)) continue;
    const t = Math.abs(degree) + '°' + (!degree ? '' : latitude ? (degree > 0 ? 'N' : 'S') : degree > 0 ? 'E' : 'W');
    bg.strokeText(t, u, v + 3);
    bg.fillText(t, u, v + 3);
    edgeBoxes.push([u, v]);
  }
}
function syncViews() {
  mapButtons();
  if (!Object.hasOwn(styles, s.theme)) s.theme = 'Light Gray';
  if (!Object.hasOwn(views, s.proj)) s.proj = '3D Globe';
  $('theme').value = s.theme;
  $('proj').value = s.proj;
  hideTip();
  document.body.dataset.theme = s.theme;
}
for (let id of ['proj', 'theme'])
  $(id).onchange = (e) => {
    s[id] = e.target.value;
    if (id === 'proj') delete s.pan;
    syncViews();
    hint();
    queue();
  };

function basemap(x, y, preview) {
  const degrees = degreeLevel(s.degrees);
  let key = [
    preview,
    ...obstacles.flat(),
    s.labels,
    degrees,
    !preview && s.zones && Math.floor(zoneMoment() / 60000),
    s.theme,
    s.proj,
    w,
    h,
    r,
    ...s.center,
    ...(s.pan || []),
    canvas.width,
  ].join('/');

  if (cacheKey !== key) {
    cacheKey = key;
    if (cache.width !== canvas.width || cache.height !== canvas.height) {
      cache.width = canvas.width;
      cache.height = canvas.height;
    }
    bg.setTransform(ctx.getTransform());
    bg.clearRect(0, 0, w, h);
    path.context(bg);
    let ocean = bg.createRadialGradient(x - r * 0.34, y - r * 0.36, 0, x, y, r);
    ocean.addColorStop(0, palette[0]);
    ocean.addColorStop(0.86, palette[1]);
    ocean.addColorStop(1, palette[2]);
    if (!preview && globe && s.z < 1.4) {
      bg.shadowColor = s.theme === 'Light Gray' ? '#21373c28' : '#55c7dd55';
      bg.shadowBlur = 26;
    }
    paint(sphere, globe ? ocean : palette[1]);
    bg.shadowBlur = 0;
    if (preview) {
      paint(roughLand, palette[3], palette[4], 0.65);
      if (s.labels !== 2) paint(roughBorders, null, palette[8], 1);
      path.context(ctx);
      cityLabels = [];
      edgeBoxes = [];
      zoneBadges = [];
      ctx.drawImage(cache, 0, 0, w, h);
      return;
    }
    paint(land, palette[3], palette[4], 0.65);
    let angle = !globe ? Math.PI : Math.asin(Math.min(1, Math.hypot(x, h - y) / r)) + 0.02;
    function layer(data, rank, c, weight) {
      let lines = [];
      for (let [p, b, n, line] of data) {
        if (
          n > rank ||
          Math.abs(p[1] - s.center[1]) * D > b + angle ||
          d3.geoDistance(p, s.center) > angle + b
        )
          continue;
        lines.push(line);
      }
      paint({ type: 'MultiLineString', coordinates: lines }, null, c, weight);
    }
    paint(
      {
        type: 'GeometryCollection',
        geometries: layers.lakes.filter(([n]) => n <= (s.z < 1.5 ? 2 : 4)).map((a) => a[1]),
      },
      globe ? ocean : palette[1],
      palette[4],
      0.6,
    );

    let grid;
    if (degrees !== 2) {
      gridStep = [30, 15, 10, 5, 2, 1, 0.5].find((n) => n * r * D <= 106) || 0.5;
      if (!grids.has(gridStep))
        grids.set(gridStep, d3.geoGraticule().step([gridStep, gridStep]).precision(2)());
      grid = grids.get(gridStep);
      paint(grid, null, palette[9], 0.55);
    }
    bg.setLineDash(s.theme === 'Light Gray' ? [] : [3, 2]);
    if (s.labels !== 2 && r >= 760 && s.z >= 1.65) layer(layers.states, Infinity, palette[5], 1.05);
    bg.setLineDash([]);
    if (s.labels !== 2) paint(borders, null, palette[8], 1.25);
    let shade = bg.createRadialGradient(x, y, r * 0.72, x, y, r);
    shade.addColorStop(0, '#00111b00');
    shade.addColorStop(0.97, s.theme === 'Light Gray' ? '#00111b16' : '#00111b60');
    shade.addColorStop(1, '#93eef22b');
    paint(sphere, globe ? shade : null, '#9edadb88', 1);
    if (s.zones) zoneBorders();
    path.context(ctx);
    cityLabels = [];
    ctx.font = palette[13];
    if (!s.labels)
      for (
        let i = 0;
        i < Math.min(cities.length, Math.round(34 * Math.min(1, w / 800, h / 560) * s.z ** 1.83));
        i++
      ) {
        let p = cities[i];
        if (p[3] === 'Antarctica') continue;
        if (globe && d3.geoDistance(p, s.center) > Math.min(1.4, angle)) continue;
        let [u, v] = projection(p);
        if (v < extent[0][1] || v > extent[1][1] || u < 2 || u > w - 2 || v < 12 || v > h - 30)
          continue;
        let width = ctx.measureText(p[2]).width + 8,
          left = u - width / 2,
          top = v - 19;
        if (
          covered(left, top, width, 20) ||
          v > h - 39 ||
          left < 0 ||
          left + width > w ||
          cityLabels.some(
            (b) => left < b[0] + b[2] && left + width > b[0] && Math.abs(top - b[1]) < 31,
          )
        )
          continue;
        cityLabels.push([left, top, width, p, u, v]);
      }
    bg.font = '11px "Segoe UI", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.lineWidth = 3;
    bg.strokeStyle = palette[10];
    bg.fillStyle = palette[11];
    edgeBoxes = [];
    if (degrees === 0) edgeLabels(grid);
    if (!s.labels) regionNames();
    waterAndZones();
  }
  ctx.drawImage(cache, 0, 0, w, h);
}
function regionNames() {
  const occupied = cityLabels.map(([x, y, l]) => [x, y, l, 21]);
  const gray = s.theme === 'Light Gray',
    vintage = s.theme === 'Vintage Atlas';
  bg.save();
  bg.textAlign = 'center';
  bg.textBaseline = 'middle';
  for (let level = 0; level < 2; level++) {
    if (level && (r < 780 || s.z < 1.65)) continue;
    bg.font = level ? '500 10px "Segoe UI", system-ui, sans-serif' : '600 11px "Segoe UI", system-ui, sans-serif';
    bg.letterSpacing = level ? '1px' : '2px';
    bg.fillStyle = gray
      ? level
        ? '#898f91'
        : '#727d80'
      : vintage
        ? level
          ? '#596045'
          : '#484c35'
        : level
          ? '#c7e3ec'
          : '#e2f2fa';
    bg.globalAlpha = gray ? 0.83 : 0.72;
    for (let p of areas[level]) {
      let span = p[3] * r;
      if (span < (level ? 43 : 77)) break;
      if ((!level && span > 590) || !onMap(p) || (globe && d3.geoDistance(p, s.center) > 1.26))
        continue;
      let [u, v] = projection(p),
        name = p[2].toUpperCase(),
        width = bg.measureText(name).width + 8;
      if (width > span * 1.42 || v < 23 || v > h - 57 || u < width / 2 + 8 || u > w - width / 2 - 8)
        continue;
      for (let [dx, dy] of [
        [0, 0],
        [0, -22],
        [0, 22],
        [-22, 0],
        [22, 0],
        [0, -39],
        [0, 39],
      ]) {
        let l = u + dx - width / 2,
          cy = v + dy;
        if (cy < 14 || cy > h - 42 || l < 1 || l + width > w - 1) continue;
        if (
          occupied.some(
            ([x, y, b, t]) => x < l + width + 6 && x + b > l - 6 && cy > y - 9 && cy < y + t + 9,
          ) ||
          edgeBoxes.some(([x, y]) => Math.abs(u + dx - x) < width / 2 + 18 && Math.abs(cy - y) < 18)
        )
          continue;
        bg.fillText(name, u + dx, cy);
        occupied.push([l, cy - 10, width, 20]);
        break;
      }
    }
  }
  bg.restore();
}

const pinnedCities = new Set();
function citiesOnTop(matchedColor) {
  ctx.save();
  ctx.font = palette[13];
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette[10];
  ctx.fillStyle = palette[12];
  const active = activeCityPreview();
  for (let [left, top, width, p, u, v] of cityLabels) {
    const matched = pinnedCities.has(p);
    if (p === active || (matched && !matchedColor)) continue;
    ctx.fillStyle = matched ? matchedColor : palette[12];
    if (!matched) {
      ctx.beginPath();
      ctx.arc(u, v, 1.8, 0, 7);
      ctx.fill();
    }
    ctx.strokeText(p[2], u, top + 11);
    ctx.fillText(p[2], u, top + 11);
  }
  ctx.restore();
}

function draw(exporting = false) {
  frame = 0;
  if (w < 24 || h < 60 || !canvas.width || !canvas.height) return;
  $('minus').disabled = s.z <= minZoom;
  $('plus').disabled = s.z >= maxZoom;
  const preview = exporting !== true && !!(zoomTimer || (drag?.moved && !drag.key));
  marks = [];
  ringMarks = [];
  highlightMarkers = [];
  paths = [];
  // A changing city count resizes the inspector. Keep the label obstacles from
  // pointer-down until release so moving a center or radius can reuse the map.
  const draggingHandle = drag?.moved && drag.key;
  if (!draggingHandle || exporting === true) updateObstacles();
  ctx.clearRect(0, 0, w, h);
  let x = (w + mapLeft) / 2,
    y = h * 0.476;
  setView(x, y);
  if (zoomAnchor?.p) {
    anchorZoom(zoomAnchor, x, y);
    setView(x, y);
  }
  zoomAnchor = null;
  if (!globe && s.pan) {
    if (flatPan[0] || flatPan[1]) s.pan = flatPan;
    else delete s.pan;
  }
  basemap(x, y, preview);
  const band = drawSearchBand();
  const rings = [];
  function line(coords, c) {
    let obj = { type: 'LineString', coordinates: coords };
    paint(obj, null, c, 2.6);
    paths.push(coords);
  }
  function ring(center, m, color, key, angle) {
    const coords = Array.from({ length: 361 }, (_, j) => dest(center, m, j * D));
    line(coords, color);
    if (key) rings.push({ center, m, color, key, angle, coords });
  }
  if (s.mode) {
    if (s.view !== 'Line') ring(s.a, lengthM(), s.measureColor);
  } else {
    s.r.forEach((m, i) => ring(s.a, m, s.inks[i], 'ring0' + i, 1.15));
    if (s.c) s.r2.forEach((m, i) => ring(s.c, m, s.inks[3 + i], 'ring1' + i, -1.15));
  }
  if (s.mode && s.view !== 'Ring') {
    let m = lengthM(),
      t = bearing(s.a, s.b);
    line(
      Array.from({ length: 181 }, (_, i) => dest(s.a, (m * i) / 180, t)),
      s.measureColor,
    );
  }
  drawZoneBadges();
  getCrossings();
  let used = [],
    labels = [];
  let anchors = (s.mode ? [s.a, s.b] : [s.a, ...(s.c ? [s.c] : [])])
    .filter((p) => !globe || d3.geoDistance(p, s.center) < 1.57)
    .map(projectMarker);
  const highlightPins = [];
  const liveDragMatches = exporting !== true && !preview && band && $('halos').checked
    ? denseDragMatches(band) : null;
  let highlights = [];
  if (!preview && band && $('halos').checked) {
    if (liveDragMatches) highlights = liveDragMatches;
    else {
      nearby(band);
      highlights = visibleHighlights();
    }
    const highlighted = new Set(highlights.map(({ city }) => city));
    if (activeCityPreview() && onMap(activeCityPreview())) highlighted.add(activeCityPreview());
    for (const city of highlighted) highlightPins.push(projection(city));
  }
  const labelFont = '600 14px "Segoe UI", system-ui, sans-serif';
  function labelWidth(name) {
    ctx.font = labelFont;
    return ctx.measureText(name).width + 16;
  }
  const overlapsLabel = (l, t, width) =>
    used.some(([x, y, w]) => l < x + w + 3 && l + width > x - 3 && Math.abs(t - y) < 26);
  function clearBox(l, t, width) {
    return l >= 1 && l + width <= w - 1 && t >= 1 && t + 24 <= h - 1 &&
      !covered(l, t, width, 24) && !overlapsLabel(l, t, width) &&
      !highlightPins.some(([x, y]) => l < x + 12 && l + width > x - 12 && t < y + 12 && t + 24 > y - 12);
  }
  function clearLabelLeader(x, y, u, v) {
    const dx = u - x, dy = v - y, lengthSquared = dx * dx + dy * dy;
    const passesNear = (a, b, radius) => {
      const t = clamp(((a - x) * dx + (b - y) * dy) / lengthSquared, 0, 1);
      return Math.hypot(x + t * dx - a, y + t * dy - b) < radius;
    };
    return !highlightPins.some(([a, b]) => passesNear(a, b, 12));
  }
  function labelBox(x, y, width) {
    const left = x - width / 2;
    const candidate = (dx, dy) => [clamp(left + dx, 1, w - width - 1), y + dy];
    const free = ([l, t]) => clearBox(l, t, width) &&
      !anchors.some(([u, v]) => l < u + 7 && l + width > u - 7 && t < v + 7 && t + 24 > v - 7) &&
      !(l < x + 6 && l + width > x - 6 && t < y + 6 && t + 24 > y - 6);
    for (const dy of [-37, 12, -42, 17]) {
      for (const dx of [0, -12, 12, -24, 24]) {
        const box = candidate(dx, dy);
        if (free(box)) return box;
      }
    }
    // Use open space beside a menu edge even when the preset offsets all miss it.
    const blocked = [...obstacles,
      ...highlightPins.map(([u, v]) => [u - 12, v - 12, 24, 24]),
      ...used.map(([l, t, w]) => [l - 3, t - 2, w + 6, 28])];
    const cols = [candidate(0, 0)[0]], rows = [clamp(y - 37, 1, h - 25), clamp(y + 12, 1, h - 25)];
    for (const [l, t, w, h] of blocked) {
      if (l > x + width + 28 || l + w < x - width - 28 || t > y + 55 || t + h < y - 55) continue;
      cols.push(l - width - 1, l + w + 1);
      rows.push(t - 25, t + h + 1);
    }
    let nearbyBox, best = Infinity;
    for (const l of cols) {
      for (const t of rows) {
        const shift = Math.hypot(l - left, Math.min(Math.abs(t - (y - 37)), Math.abs(t - (y + 12))));
        if (shift < best && shift <= Math.max(28, width / 2) && free([l, t])) {
          best = shift;
          nearbyBox = [l, t];
        }
      }
    }
    if (nearbyBox) return nearbyBox;
    // Only a map annotation can justify putting this label farther away on a leader.
    if (!overlapsLabel(...candidate(0, -37), width)) return;
    for (const dy of [-63, 39, -90, 66]) {
      for (const dx of [0, -width / 2, width / 2]) {
        const box = candidate(dx, dy), [l, t] = box;
        if (free(box) && clearLabelLeader(x, y, clamp(x, l, l + width), clamp(y, t, t + 24)))
          return [...box, true];
      }
    }
  }
  function labelDot(x, y, color, radius = 6) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 7);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function drawLabel(name, color, width, [left, top, leader], anchor) {
    if (anchor) {
      const [xx, yy] = anchor;
      if (leader) {
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(clamp(xx, left, left + width), clamp(yy, top, top + 24));
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      labelDot(xx, yy, color);
    }
    used.push([left, top, width]);
    labels.push(() => {
      ctx.fillStyle = d3.lab(color).l < 50 ? '#fffdf4' : '#061922';
      ctx.beginPath();
      ctx.roundRect(left, top, width, 24, 6);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.font = labelFont;
      ctx.textAlign = 'center';
      ctx.fillText(name, left + width / 2, top + 16);
    });
  }
  function label(p, name, color) {
    if (globe && d3.geoDistance(p, s.center) > 1.57) return;
    const [xx, yy] = projectMarker(p);
    if (yy < extent[0][1] || yy > extent[1][1]) return;
    if (xx < 0 || xx > w || yy < 0 || yy > h) return;
    if (covered(xx, yy)) return labelDot(xx, yy, color, 5);
    const width = labelWidth(name), box = labelBox(xx, yy, width);
    if (!box) return labelDot(xx, yy, color, 5);
    drawLabel(name, color, width, box, [xx, yy]);
    return true;
  }
  for (let key of s.mode ? ['a', 'b'] : s.c ? ['a', 'c'] : ['a']) {
    const p = s[key];
    const shown = label(
      p,
      s.mode
        ? key === 'a'
          ? 'A · ' + p[2]
          : s.locked
            ? 'B · ' + fmt(lengthM())
            : 'B · ' + p[2]
        : p[2],
      s.mode ? s.measureColor : s.inks[key === 'a' ? 0 : 3],
    );
    if (!globe || d3.geoDistance(p, s.center) < 1.57) {
      const coordsShown = shown && s.zones && !(key === 'b' && s.locked) && !!coordinates(p[2]);
      marks.push([key, ...projectMarker(p), coordsShown]);
    }
  }
  for (const { center, m, color, key, angle, coords } of rings.sort((a, b) => a.m - b.m)) {
    const name = fmt(m), width = labelWidth(name);
    const direction = drag?.key === key && drag.moved && drag.ringPoint?.[2]
      ? bearing(center, drag.ringPoint[2]) : angle;
    let visibleAnchor;
    function placeOnRing(p) {
      if (globe && d3.geoDistance(p, s.center) > Math.PI / 2) return false;
      const [x, y] = projection(p);
      if (!Number.isFinite(x + y) || x < 0 || x > w || y < 0 || y > h || covered(x, y) ||
          used.some(([l, t, w]) => x > l - 6 && x < l + w + 6 && y > t - 6 && y < t + 30)) return false;
      visibleAnchor ??= [x, y];
      const box = labelBox(x, y, width);
      if (!box) return false;
      drawLabel(name, color, width, box, [x, y]);
      ringMarks.push([key, x, y]);
      anchors.push([x, y]);
      return true;
    }
    if (placeOnRing(dest(center, m, direction))) continue;
    // Walk both ways from the preferred bearing. Reuse the rendered ring samples.
    const start = ((Math.round(direction / D) % 360) + 360) % 360;
    let placed = false;
    for (let offset = 0; offset <= 180 && !placed; offset++) {
      placed = placeOnRing(coords[(start + offset) % 360]) ||
        (offset > 0 && offset < 180 && placeOnRing(coords[(start - offset + 360) % 360]));
    }
    if (!placed && visibleAnchor) {
      labelDot(...visibleAnchor, color);
      ringMarks.push([key, ...visibleAnchor]);
      anchors.push(visibleAnchor);
    }
  }
  const ringStrokes = !preview && !liveDragMatches && (highlights.length || activeCityPreview()) ? projectedRingStrokes() : [];
  if (!preview) drawMatchedCities(used, anchors, highlights, ringStrokes, band, !!liveDragMatches);
  citiesOnTop(liveDragMatches ? band.color : undefined);
  labels.forEach((render) => render());
  showCrossings();
  if (!preview) {
    if (!liveDragMatches) drawCityPreview(used, ringStrokes, band);
    refreshTools();
  }
}
function focusMap() {
  delete s.pan;
  let mid = s.mode ? (s.locked ? s.a : d3.geoInterpolate(s.a, s.b)(0.5)) : s.a;
  s.center = mid.slice(0, 2);
  s.z = s.mode ? clamp(0.44 / Math.max(0.001, lengthM() / R), 1, 12) : 1;
  queue();
}
function place(key, p, focus = true) {
  if (focus) delete s.pan;
  if (s.mode) s.seeded = false;
  else if (key === 'a' && s.seeded) s.seed = null;
  if (s.mode && s.locked) {
    let t = key === 'a' ? bearing(s.a, s.b) : bearing(s.a, p);
    if (key === 'a') s.a = p;
    s.b = point(dest(s.a, lengthM(), t));
  } else s[key] = p;
  if (focus && !s.mode) {
    s.center = p.slice(0, 2);
    queue();
    return;
  }
  if (focus && s.mode && key === 'a' && !s.locked) {
    s.center = p.slice(0, 2);
    s.z = 1;
    queue();
  } else if (focus) focusMap();
  else queue();
}
const field = (k, title, p) =>
  '<div class="field"><label for="' +
  k +
  '">' +
  title +
  '</label><div class="location"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.7"/><path d="m15.6 15.6 5 5"/></svg><input id="' +
  k +
  '" autocomplete="off" placeholder="City, airport or lat, lon" value="' +
  esc(p[2]) +
  '"><button class="anti" title="Go to antipode" aria-label="Antipode of ' +
  title +
  '" id="anti' +
  k +
  '"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.3"/><path d="M6 18 18 6" stroke-dasharray="2 2"/><circle cx="6" cy="18" r="2.2" fill="currentColor"/><circle cx="18" cy="6" r="2.2" fill="currentColor"/></svg></button></div><div class="results" id="' +
  k +
  'list"></div></div>';
let activeSearch;
document.addEventListener('pointerdown', (event) => {
  if (activeSearch && !activeSearch.field.contains(event.target)) activeSearch.close();
});
window.addEventListener('resize', () => activeSearch?.fit());
window.addEventListener('scroll', (event) => {
  if (!activeSearch?.field.isConnected || !event.target.contains?.(activeSearch.field) ||
      !activeSearch.list.classList.contains('floating')) return;
  activeSearch.fit(false);
  queue();
}, true);
function search(k) {
  const input = $(k), list = $(k + 'list'), field = input.closest('.field');
  let items = [], fourRows = 0;
  function fit(measure = true) {
    const first = list.firstElementChild;
    if (!first) return;
    const floating = !mobileLayout.matches;
    const anchor = input.parentElement.getBoundingClientRect();
    const panel = input.closest('.menuScroll');
    const scrollTop = list.scrollTop;
    if (measure) {
      list.classList.toggle('floating', floating);
      list.style.maxHeight = '';
      list.style.width = floating ? Math.min(innerWidth - 16, anchor.width + (s.mode ? 112 : 0)) + 'px' : '';
      if (!floating) {
        list.style.left = '';
        list.style.top = '';
        list.style.visibility = '';
      }
      const last = list.children[Math.min(3, list.childElementCount - 1)];
      fourRows = last.getBoundingClientRect().bottom - first.getBoundingClientRect().top;
    }
    const menu = panel.getBoundingClientRect();
    const height = Math.max(fourRows, menu.bottom - anchor.bottom);
    if (floating) {
      const width = parseFloat(list.style.width);
      list.style.left = clamp(anchor.left, 8, innerWidth - width - 8) + 'px';
      list.style.visibility = anchor.bottom <= menu.top || anchor.top >= menu.bottom ? 'hidden' : '';
      const below = innerHeight - anchor.bottom - 8, above = anchor.top - 8;
      const openUp = below < fourRows && above > below;
      const limit = Math.max(0, Math.min(height, openUp ? above : below));
      list.style.top = (openUp ? anchor.top - limit : anchor.bottom) + 'px';
      list.style.maxHeight = limit + 'px';
    } else list.style.maxHeight = height + 'px';
    if (measure) list.scrollTop = scrollTop;
  }
  function close() {
    if (activeSearch?.field === field) activeSearch = null;
    if (list.childElementCount) queue();
    list.replaceChildren();
    items = [];
    input.value = s[k][2];
  }
  function pick(i, keyboard) {
    if (!items[i]) return;
    place(k, items[i].slice(0, 3));
    target = s.mode ? (k === 'a' && !s.locked ? 'b' : 'a') : k;
    close();
    ui();
    if (keyboard) $(target).focus();
  }
  input.onfocus = (e) => {
    target = k;
    if (!list.contains(e.relatedTarget)) input.select();
    hint();
  };
  input.oninput = () => {
    activeSearch = { field, list, close, fit };
    queue();
    const q = norm(input.value);
    if (!q) {
      list.replaceChildren();
      items = [];
      return;
    }
    const pair = coordinates(input.value);
    items = pair ? [pair] : matches(q);
    list.innerHTML = items.map((p) =>
      '<button>' + (p[5] ? '✈ ' : '') + esc(placeSearchLabel(p, q)) +
      (p[3] && !p[5] ? ', ' + esc(p[3]) : '') + '</button>',
    ).join('') || '<p class="searchEmpty">Try a city, airport code or latitude, longitude.</p>';
    [...list.children].forEach((b, i) => (b.onclick = (e) => pick(i, !e.detail)));
    list.toggleAttribute('data-overflow', items.length > 4);
    list.scrollTop = 0;
    fit();
    if (mobileLayout.matches) revealSearch(input);
  };
  list.onpointerdown = (e) => {
    if (e.target.closest('button')) e.preventDefault();
  };
  field.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      input.focus({ preventScroll: true });
    } else if (e.target === input && e.key === 'Enter') {
      e.preventDefault();
      pick(0, true);
    } else if (items.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const i = [...list.children].indexOf(e.target);
      const next = i + (e.key === 'ArrowDown' ? 1 : -1);
      (next < 0 ? input : list.children[Math.min(next, items.length - 1)]).focus();
    }
  };
  field.addEventListener('focusout', (e) => {
    if (activeSearch?.field === field && !field.contains(e.relatedTarget)) close();
  });
}
function revealSearch(input) {
  const scroll = input.closest('.menuScroll');
  if (!scroll) return;
  const result = $(input.id + 'list').firstElementChild;
  const box = scroll.getBoundingClientRect(), top = input.getBoundingClientRect().top;
  const bottom = (result || input).getBoundingClientRect().bottom;
  if (top < box.top || bottom > box.bottom)
    scroll.scrollTop += Math.min(top - box.top - 3, bottom - box.bottom + 3);
}
function hint() {
  $('hint').textContent =
    !s.mode && s.c
      ? 'Drag a ring dot · Hover over crossings'
      : s.mode && s.locked
        ? 'Drag the line to move · Drag B to pivot'
        : (s.proj === '3D Globe' ? 'Drag to rotate' : 'Drag to pan') +
          ' · Click to set ' +
          (s.mode ? target.toUpperCase() : target === 'c' ? 'center 2' : 'center 1');
}
function ui() {
  activeSearch?.close();
  hidePlacement();
  dismiss();
  syncViews();
  if (!swatches.includes(s.measureColor)) s.measureColor = s.inks[0];
  $('rings').className = s.mode ? '' : 'active';
  $('measure').className = s.mode ? 'active' : '';
  $('panel').innerHTML = s.mode
    ? '<p>' +
      (s.locked
        ? esc(s.locked[0][2]) +
          ' → ' +
          esc(s.locked[1][2]) +
          ' · Distance locked. Choose a new center or drag the ring.'
        : 'Search cities or airports or click twice on the globe. Drag either point to adjust.') +
      '</p>' +
      field('a', s.locked ? 'New center' : 'A · From', s.a) +
      (s.locked ? '' :
        '<div class="swapRow"><button id="swap" title="Swap endpoints"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10a8 8 0 0 0-14-4L3 9m0 0V4m0 5h5m-4 5a8 8 0 0 0 14 4l3-3m0 0v5m0-5h-5"/></svg>Swap</button></div>' +
        field('b', 'B · To', s.b)) +
      '<div class="row readout"><div class="measureValue"><button id="measureInk" aria-label="Measurement color" class="chip" style="background:' +
      s.measureColor +
      '"></button><strong id="value">' +
      fmt(lengthM()) +
      '</strong></div><select id="view" aria-label="Display"><option>Both</option><option>Line</option><option>Ring</option></select></div>' +
      measureActions()
    : ringPanel();
  $('unit').value = s.unit;
  $('unit').onchange = (e) => {
    changeDistanceUnit(e.target.value);
  };
  search('a');
  if ($('b')) search('b');
  if (s.unit === 'nmi')
    $('panel').insertAdjacentHTML(
      'beforeend',
      '<p style="margin:12px 0 0">1 nautical mile = 1.852 km ≈ 1.151 miles</p>',
    );
  if (s.mode) {
    $('view').value = s.view;
    $('view').onchange = (e) => {
      s.view = e.target.value;
      syncNearbyAvailability();
      queue();
    };
    wireMeasure();
  } else {
    wireRings();
  }
  wireExtras();
  syncNearbyAvailability();
  hint();
  queue();
}
