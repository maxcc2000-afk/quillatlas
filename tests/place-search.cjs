const assert = require('node:assert/strict');
const fs = require('node:fs');
const { norm, createPlaceSearch, placeSearchLabel } = require('../src/search.js');
const html = fs.readFileSync(require.resolve('../dist/index.html'), 'utf8');
// Exercise the aliases and display names actually shipped in the single-file build.
const cities = JSON.parse(html.slice(html.indexOf(',cities=[') + 8, html.indexOf(',credits=')));
const matches = createPlaceSearch(cities, require('../data/airports.json'));
assert.equal(cities.length, 7342);
assert(cities.every((p) => !/[?�]|\s{2,}/.test(p[2] + p[3])));
for (const [query, expected] of [
  ['Paris, France', 'Paris'],
  ['Paris Île-de-France', 'Paris'],
  ['New York City', 'New York'],
  ['Washington DC', 'Washington, D.C.'],
  ['Washington,   D.C.', 'Washington, D.C.'],
  ['St. Paul', 'St. Paul'],
  ['Saint Louis', 'St. Louis'],
  ['Kiev', 'Kyiv'],
  ['Huế', 'Hue'],
  ['Hue, Vietnam', 'Hue'],
  ['Kapan, Armenia', 'Kapan'],
  ['Agartala, India', 'Agartala'],
  ['Arauca, Colombia', 'Arauca'],
]) {
  assert.equal(matches(norm(query))[0]?.[2], expected, query);
}
assert.match(matches('hue')[1][2], /^HUE · /);
assert.match(matches('hahu')[0][2], /^HUE · /);
assert.match(matches('jfk')[0][2], /^JFK · /);
const numeric = matches('0');
assert(numeric.length > 0 && numeric.every((place) => /^0[A-Z0-9]* · /.test(placeSearchLabel(place, '0'))));
assert(numeric.some((place) => placeSearchLabel(place, '0') === '05AA · Chatham Seaplane Base'));
assert.equal(placeSearchLabel(matches('0ak')[0], '0ak'), '0AK · Pilot Station Airport');
assert.equal(placeSearchLabel(matches('hahu')[0], 'hahu'), 'HAHU · Humera Airport');
assert.match(matches('chatham seaplane')[0][2], /Chatham Seaplane Base$/);
assert.deepEqual(matches('00'), []);
assert(fs.existsSync(require.resolve('../dist/404.html')));
console.log('Place names, aliases, regions, airport ranking and 404 output passed.');
