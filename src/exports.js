function saveFile(blob, extension, kind = '') {
  let a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Quill-' + s.proj.replaceAll(' ', '-') + kind + '.' + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
// Split geographic paths at the antimeridian. No map projection is applied.
function splitPath(points) {
  let parts = [],
    line = [points[0]];
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1],
      b = points[i],
      delta = b[0] - a[0];
    if (Math.abs(delta) > 180) {
      let edge = delta < 0 ? 180 : -180,
        span = delta + 2 * edge;
      let lat = span === 0 ? a[1] : a[1] + ((b[1] - a[1]) * (edge - a[0])) / span;
      if (a[0] !== edge) line.push([edge, lat]);
      if (line.length > 1) parts.push(line);
      line = [[-edge, lat]];
    }
    if (b[0] !== line.at(-1)[0] || b[1] !== line.at(-1)[1]) line.push(b);
  }
  if (line.length > 1) parts.push(line);
  return parts;
}
function gisData(points) {
  let features = [];
  function put(type, coordinates, kind, name, at, m, color) {
    features.push({
      type: 'Feature',
      properties: {
        kind,
        name,
        origin: at[2],
        lon: at[0],
        lat: at[1],
        meters: m,
        miles: m / 1609.344,
        km: m / 1000,
        nmi: m / 1852,
        color,
      },
      geometry: { type, coordinates },
    });
  }
  if (points) {
    for (let key of s.mode ? ['a', 'b'] : s.c ? ['a', 'c'] : ['a']) {
      let p = s[key];
      put(
        'Point',
        p.slice(0, 2),
        s.mode ? key.toUpperCase() : key === 'a' ? 'Center 1' : 'Center 2',
        p[2],
        p,
        0,
        s.mode ? s.measureColor : s.inks[key === 'a' ? 0 : 3],
      );
    }
    if (!s.mode && s.c)
      s.r.forEach((m, i) =>
        s.r2.forEach((n, j) =>
          circleCrossings(s.a, s.c, m, n).forEach((p) =>
            put('Point', p, 'Crossing', 'Rings ' + (i + 1) + ' / ' + (j + 1), s.a, m, s.inks[i]),
          ),
        ),
      );
  } else {
    function line(coords, ...props) {
      let parts = splitPath(coords);
      if (parts.length) put('MultiLineString', parts, ...props);
    }
    if (!s.mode || s.view !== 'Line')
      for (let { p, m, label, color } of ringChoices()) {
        let coords = Array.from({ length: 1440 }, (_, i) => dest(p, m, (i * Math.PI) / 720));
        coords.push(coords[0]);
        line(coords, 'Ring', label, p, m, color);
      }
    if (s.mode && s.view !== 'Ring') {
      let m = lengthM(),
        t = bearing(s.a, s.b),
        coords = Array.from({ length: 721 }, (_, i) => dest(s.a, (m * i) / 720, t));
      coords[0] = s.a.slice(0, 2);
      coords[720] = s.b.slice(0, 2);
      line(coords, 'Route', s.a[2] + ' to ' + s.b[2], s.a, m, s.measureColor);
    }
  }
  return { type: 'FeatureCollection', features };
}
// Replay the two canvas layers as vector paths, gradients and selectable text.
function vectorMap() {
  let out = [],
    defs = [],
    restore = [],
    gradients = new Map();
  let n = (x) => +x.toFixed(3),
    color = (v) => gradients.get(v) || v;
  function track(c) {
    let d = '',
      shape = '';
    function hook(key, fn) {
      let original = c[key];
      c[key] = function (...args) {
        let result = original.apply(c, args);
        fn(...args, result);
        return result;
      };
      restore.push(() => (c[key] = original));
    }
    hook('createRadialGradient', (x, y, r, u, v, z, g) => {
      let id = 'g' + gradients.size,
        stops = [];
      gradients.set(g, 'url(#' + id + ')');
      let add = g.addColorStop.bind(g);
      g.addColorStop = (offset, col) => {
        stops.push('<stop offset="' + offset + '" stop-color="' + col + '"/>');
        add(offset, col);
      };
      defs.push(
        () =>
          '<radialGradient id="' +
          id +
          '" gradientUnits="userSpaceOnUse" cx="' +
          u +
          '" cy="' +
          v +
          '" r="' +
          z +
          '" fx="' +
          x +
          '" fy="' +
          y +
          '" fr="' +
          r +
          '">' +
          stops.join('') +
          '</radialGradient>',
      );
    });
    hook('beginPath', () => {
      shape = '';
      d = '';
    });
    hook('moveTo', (x, y) => (d += 'M' + n(x) + ' ' + n(y)));
    hook('lineTo', (x, y) => (d += 'L' + n(x) + ' ' + n(y)));
    hook('closePath', () => (d += 'Z'));
    hook(
      'arc',
      (x, y, r) => (shape = '<circle cx="' + n(x) + '" cy="' + n(y) + '" r="' + n(r) + '"'),
    );
    hook(
      'roundRect',
      (x, y, w, h, r) =>
        (shape =
          '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"'),
    );
    function style(fill) {
      return (
        ' opacity="' +
        c.globalAlpha +
        '" ' +
        (fill
          ? 'fill="' + color(c.fillStyle) + '"'
          : 'fill="none" stroke="' +
            color(c.strokeStyle) +
            '" stroke-width="' +
            c.lineWidth +
            '" stroke-linejoin="round"' +
            (c.getLineDash().length ? ' stroke-dasharray="' + c.getLineDash().join(' ') + '"' : ''))
      );
    }
    for (let key of ['stroke', 'fill']) {
      hook(key, (rule) => {
        if (shape || d)
          out.push(
            (shape || '<path d="' + d + '"') +
              style(key === 'fill') +
              (rule === 'evenodd' ? ' fill-rule="evenodd"' : '') +
              '/>',
          );
      });
      hook(key + 'Text', (text, x, y) => {
        let align = { center: 'middle', right: 'end' }[c.textAlign] || 'start';
        out.push(
          '<text x="' +
            n(x) +
            '" y="' +
            n(y) +
            '" text-anchor="' +
            align +
            '" dominant-baseline="' +
            (c.textBaseline === 'middle' ? 'central' : 'alphabetic') +
            '" style="font:' +
            esc(c.font) +
            ';letter-spacing:' +
            esc(c.letterSpacing || '0px') +
            '"' +
            style(key === 'fill') +
            '>' +
            esc(text) +
            '</text>',
        );
      });
    }
  }
  try {
    track(bg);
    track(ctx);
    cacheKey = '';
    draw(true);
  } finally {
    restore.forEach((fn) => fn());
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" width="' +
    w +
    '" height="' +
    h +
    '"><defs>' +
    defs.map((f) => f()).join('') +
    '</defs><rect width="100%" height="100%" fill="' +
    getComputedStyle(document.body).backgroundColor +
    '"/>' +
    out.join('') +
    '</svg>'
  );
}
$('export').onclick = () => {
  const trigger = $('export');
  if (
    !popup(
      trigger,
      '<div class="fileOptions" role="group" aria-label="Download formats"><button id="png">PNG image</button><button id="svg">SVG vector map</button><button id="geoLines">GeoJSON · Lines</button><button id="geoPoints">GeoJSON · Points</button></div>',
    )
  )
    return;
  const formats = $('popup').querySelector('.fileOptions');
  function closeFormats() {
    dismiss();
    trigger.focus({ preventScroll: true });
  }
  formats.onkeydown = (event) => {
    if (event.key !== 'Tab') return;
    if (event.shiftKey && event.target === formats.firstElementChild) {
      event.preventDefault();
      closeFormats();
    } else if (!event.shiftKey && event.target === formats.lastElementChild) {
      closeFormats();
    }
  };
  formats.firstElementChild.focus({ preventScroll: true });
  $('png').onclick = () => {
    closeFormats();
    pngMap();
  };
  $('svg').onclick = () => {
    closeFormats();
    saveFile(new Blob([vectorMap()], { type: 'image/svg+xml;charset=utf-8' }), 'svg');
  };
  for (let points of [true, false])
    $(points ? 'geoPoints' : 'geoLines').onclick = () => {
      closeFormats();
      let data = gisData(points);
      if (!data.features.length) {
        alert('Choose two different points to export a line.');
        return;
      }
      saveFile(
        new Blob([JSON.stringify(data)], { type: 'application/geo+json' }),
        'geojson',
        points ? '-points' : '-lines',
      );
    };
};
