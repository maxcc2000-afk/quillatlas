const localities = require('./data/localities.json');
const populations = require('./data/population.json');
const regionNames = require('./data/regions.json');
const fs = require('fs'),
  read = (f) =>
    fs.readFileSync(
      (f.endsWith('.json')
        ? 'data/'
        : f.endsWith('.txt') || ['d3.js', 'topo.js', 'projections.js'].includes(f)
          ? 'vendor/'
          : 'src/') + f,
      'utf8',
    ),
  cities = require('./data/cities.json')
    .features.sort((a, b) => b.properties.pop_max - a.properties.pop_max)
    .map(({ properties: p }) => [
      p.longitude,
      p.latitude,
      p.name.replace(/\s+/g, ' ').trim(),
      regionNames[p.ne_id] || [(p.adm1name || '').replace(/^[\u0060’‘']+/, ''), p.adm0name].filter(Boolean).join(', '),
      [p.nameascii, p.namealt, p.ne_id === 1159151575 ? 'New York City' : '']
        .filter((alias) => alias && alias !== p.name).join('|'),
      null,
      ...(populations[p.ne_id] || [null, null, null]),
      localities[p.ne_id] || null,
    ]);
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
  ZONES: read('zones.json'),
  AREAS: read('areas.json'),
  AIRPORTS: read('airports.json'),
  LAYERS: JSON.stringify({ ...require('./data/layers.json'), rivers: undefined }),
  LIBS: read('d3.js') + '\n;' + read('topo.js') + '\n;' + read('projections.js'),
  WORLD: read('map.json'),
  CITIES: JSON.stringify(cities),
  CREDITS: JSON.stringify(credits),
  APP:
    '/* Quill - Distance Atlas\n' + fs.readFileSync('LICENSE', 'utf8') + '*/\n' +
    read('search.js') +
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
fs.writeFileSync(
  'dist/index.html',
  read('template.html').replace(/\/\*(\w+)\*\//g, (_, k) =>
    parts[k].replace(/<\/script/gi, '<\\/script'),
  ),
);
