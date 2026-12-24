const localities = require('../data/localities.json');
const populations = require('../data/population.json');
const regionNames = require('../data/regions.json');

module.exports = require('../data/cities.json')
  .features.slice().sort((a, b) => b.properties.pop_max - a.properties.pop_max)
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
