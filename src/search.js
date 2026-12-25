function norm(t) {
  return t.normalize('NFD')
    .replace(/[\u0300-\u036f.]/g, '')
    .toLowerCase()
    .replace(/[đð]/g, 'd')
    .replace(/[\s,]+/g, ' ')
    .trim()
    .replace(/^saint /, 'st ');
}

function createPlaceSearch(cities, airports) {
  const towns = cities.map((city) => {
    const names = [...new Set([city[2], ...city[4].split('|')].map(norm).filter(Boolean))];
    const regions = [...city[3].split(', '), city[3]].map(norm);
    const keys = names.flatMap((name) => [name, ...regions.map((region) => name + ' ' + region)]);
    return { city, names, keys };
  });
  const ports = airports.map(([x, y, iata, icao, local, name, town, country, id]) => {
    const codes = [...new Set([iata, icao, local, id].filter(Boolean))];
    const desc = [name, town, country].filter(Boolean).join(' · ');
    return [x, y, codes[0] + ' · ' + name, ' ', norm(desc), codes.map(norm)];
  });
  return (q) => {
    const exactCities = [], otherCities = [], exactCodes = [], otherPorts = [];
    for (const { city, names, keys } of towns) {
      if (names.includes(q)) exactCities.push(city);
      else if (keys.some((key) => key.startsWith(q))) otherCities.push(city);
    }
    for (const p of ports) {
      if (p[5].includes(q)) exactCodes.push(p);
      else if (p[5].some((code) => code.startsWith(q)) || (q.length > 1 && p[4].includes(q)))
        otherPorts.push(p);
    }
    exactCodes.sort((a, b) => a[5].indexOf(q) - b[5].indexOf(q));
    return [...exactCities.slice(0, 3), ...exactCodes, ...exactCities.slice(3),
      ...otherCities.slice(0, 3), ...otherPorts, ...otherCities.slice(3)].slice(0, 16);
  };
}
function placeSearchLabel(place, query) {
  if (!place[5]) return place[2];
  const code = place[5].find((code) => code === query) || place[5].find((code) => code.startsWith(query));
  if (!code) return place[2];
  return code.toUpperCase() + place[2].slice(place[2].indexOf(' · '));
}

if (typeof module !== 'undefined') module.exports = { norm, createPlaceSearch, placeSearchLabel };
