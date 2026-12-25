function cityPopulation(city) {
  return city[6] || city[9]?.[0] || 0;
}

function createCityIndex(cities, R, dist) {
  const D = Math.PI / 180,
    max = Math.PI * R;
  // Cache each city's unit vector. The dot product is the cosine of the
  // central angle, so only cities in the annulus need an exact distance.
  const cityVectors = new Float64Array(cities.length * 3);
  cities.forEach(([lon, lat], i) => {
    const cos = Math.cos(lat * D);
    cityVectors.set([cos * Math.cos(lon * D), cos * Math.sin(lon * D), Math.sin(lat * D)], 3 * i);
  });
  let lastBandKey = '',
    bandCandidates = [];
  function candidatesInBand(p, m, tol) {
    const key = [p[0], p[1], m, tol].join('/');
    if (key === lastBandKey) return bandCandidates;
    lastBandKey = key;
    const cos = Math.cos(p[1] * D),
      x = cos * Math.cos(p[0] * D),
      y = cos * Math.sin(p[0] * D),
      z = Math.sin(p[1] * D);
    const low = Math.cos(Math.min(max, m + tol) / R) - 1e-12;
    const high = Math.cos(Math.max(0, m - tol) / R) + 1e-12;
    const hits = [];
    for (let i = 0; i < cityVectors.length; i += 3) {
      const dot = x * cityVectors[i] + y * cityVectors[i + 1] + z * cityVectors[i + 2];
      if (dot < low || dot > high) continue;
      const city = cities[i / 3],
        delta = dist(city, p) - m;
      if (Math.abs(delta) <= tol) hits.push({ city, delta });
    }
    bandCandidates = hits.sort(
      (a, b) =>
        cityPopulation(b.city) - cityPopulation(a.city) ||
        Math.abs(a.delta) - Math.abs(b.delta) ||
        a.city[2].localeCompare(b.city[2]),
    );
    return bandCandidates;
  }

  return candidatesInBand;
}
if (typeof module !== 'undefined') module.exports = createCityIndex;
