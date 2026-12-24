const cities = require('./src/city-data.cjs');
const zoneDisplayLines = require('./src/zone-display.cjs');
const { zoneMesh } = require('./src/zone-mesh.cjs');
const topojson = require('./vendor/topo.js');
const fs = require('fs'),
  read = (f) =>
    fs.readFileSync(
      (f.endsWith('.json')
        ? 'data/'
        : f.endsWith('.txt') || ['d3.js', 'topo.js', 'projections.js'].includes(f)
          ? 'vendor/'
          : 'src/') + f,
      'utf8',
    );
const world = require('./data/map.json');
const layers = require('./data/layers.json');
const zones = read('zones.json');
const nationalBorders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
const land = topojson.feature(world, world.objects.land).features.flatMap(({ geometry }) =>
  geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
const zoneLines = zoneDisplayLines(zoneMesh(JSON.parse(zones), land).paths, nationalBorders.coordinates,
  layers.states.map((state) => state[3]));
const notices = ['d3@7.9.0', 'projections', 'topojson-client@3.1.0', 'world-atlas@2.0.2'].map((n) =>
  read(n + '.txt')
    .trim()
    .replaceAll('\r', ''),
);
const terms = notices.map((t) => t.slice(t.indexOf('\n')).split('MIT License for')[0].trim());
if (new Set(terms.map((t) => t.replace(/\s+/g, ' '))).size !== 1)
  throw Error('Review changed license terms');
const credits = [
  'ISC license',
  ['D3', 'D3 Geo Projection', 'TopoJSON Client', 'World Atlas']
    .map((name, i) => name + ' — ' + notices[i].split('\n')[0])
    .join('\n'),
  terms[0],
  notices[1].slice(notices[1].indexOf('MIT License for')),
].join('\n\n');
let parts = {
  CSS: read('style.css'),
  ZONES: zones,
  ZONELINES: JSON.stringify(zoneLines),
  AREAS: read('areas.json'),
  AIRPORTS: read('airports.json'),
  LAYERS: JSON.stringify({ ...layers, rivers: undefined }),
  LIBS: read('d3.js') + '\n;' + read('topo.js') + '\n;' + read('projections.js'),
  WORLD: read('map.json'),
  CITIES: JSON.stringify(cities),
  CREDITS: JSON.stringify(credits),
  APP:
    '/* Quill - Distance Atlas\n' + fs.readFileSync('LICENSE', 'utf8') + '*/\n' +
    read('search.js') +
    '\n' +
    read('view-state.js') +
    '\n' +
    read('app.js') +
    '\n' +
    read('city-index.js') +
    '\n' +
    read('explore.js') +
    '\n' +
    read('extras.js') +
    '\n' +
    read('events.js') +
    '\n' +
    read('exports.js') +
    '\n' +
    read('controls.js'),
};
fs.mkdirSync('dist', { recursive: true });
// Pages serves an SPA fallback for unknown paths unless a top-level 404 page exists.
fs.copyFileSync('src/404.html', 'dist/404.html');
fs.copyFileSync('docs/atlas.png', 'dist/social-preview.png');
fs.writeFileSync(
  'dist/index.html',
  read('template.html').replace(/\/\*(\w+)\*\//g, (_, k) =>
    parts[k].replace(/<\/script/gi, '<\\/script'),
  ),
);
