const assert = require('node:assert/strict');
const d3 = require('../vendor/d3.js');
const createCityIndex = require('../src/city-index.js');
const R = 6371008.8;
const dist = (a, b) => R * d3.geoDistance(a, b);
const cities = require('../data/cities.json').features.map(({ properties: p }) => [
  p.longitude,
  p.latitude,
  p.name,
  null,
  null,
  null,
  p.pop_max,
]);
const query = createCityIndex(cities, R, dist);
let cases = 0;
for (const center of [
  [-75, 40],
  [179.99, 1],
  [-179.5, 70],
  [0, -90],
  [0, 90],
  [29, 41],
  [0, 0],
]) {
  for (const radius of [0, 16093.44, 1609344, 10000000, Math.PI * R, dist(center, cities[500])]) {
    for (const tolerance of [0, 1609.344, 160934.4]) {
      const expected = cities.filter((city) => Math.abs(dist(city, center) - radius) <= tolerance);
      const actual = query(center, radius, tolerance);
      assert.deepEqual(new Set(actual.map((hit) => hit.city)), new Set(expected));
      assert.equal(actual.length, expected.length);
      assert.equal(query(center, radius, tolerance), actual);
      cases++;
    }
  }
}
console.log(cases + ' distance queries matched a full scan.');
