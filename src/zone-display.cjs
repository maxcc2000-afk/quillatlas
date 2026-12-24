// Align the shared time-zone linework with the atlas basemap.
const { geoInterpolate } = require('../vendor/d3.js');
const { stitchAdminLines, splitIntersections } = require('./zone-mesh.cjs');
const corridor = 0.74;
const anchorDistance = 0.18;
const radians = Math.PI / 180;
const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1];
const lonScale = (lat) => Math.max(0.14, Math.cos(lat * radians));
const groundLength = (a, b) => Math.hypot((a[0] - b[0]) * lonScale((a[1] + b[1]) / 2), a[1] - b[1]);

function closest(a, b, p, scale = 1) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const weight = scale ** 2;
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx * weight + (p[1] - a[1]) * dy) /
    (dx * dx * weight + dy * dy) || 0));
  const distance = ((p[0] - a[0] - t * dx) * scale) ** 2 + (p[1] - a[1] - t * dy) ** 2;
  return { t, distance };
}

function borderIndex(lines) {
  const cells = new Map();
  lines.forEach((line, path) => {
    let along = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      if (Math.abs(a[0] - b[0]) > 180 || samePoint(a, b)) continue;
      const length = groundLength(a, b);
      const edge = { a, b, path, i, along, length, last: line.length - 1 };
      along += length;
      const reach = corridor / lonScale(Math.max(Math.abs(a[1]), Math.abs(b[1])) + corridor);
      for (let x = Math.floor(Math.min(a[0], b[0]) - reach); x <= Math.floor(Math.max(a[0], b[0]) + reach); x++) {
        for (let y = Math.floor(Math.min(a[1], b[1]) - corridor); y <= Math.floor(Math.max(a[1], b[1]) + corridor); y++) {
          const key = x + ',' + y;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(edge);
        }
      }
    }
  });
  return function candidates(p) {
    const hits = new Map();
    const scale = lonScale(p[1]);
    for (const edge of cells.get(Math.floor(p[0]) + ',' + Math.floor(p[1])) || []) {
      const { distance, t } = closest(edge.a, edge.b, p, scale);
      if (distance >= (hits.get(edge.path)?.distance ?? corridor ** 2)) continue;
      const at = edge.i + t;
      hits.set(edge.path, { at, along: edge.along + t * edge.length, distance,
        terminal: at === 0 || at === edge.last });
    }
    return hits;
  };
}

function borderRuns(ring, candidates) {
  const points = ring.map(candidates);
  const runs = [];
  for (let start = 0; start < ring.length - 1; start++) {
    let chosen;
    for (const [path, first] of points[start]) {
      if (first.distance > anchorDistance ** 2) continue;
      let previous = first, direction = 0, furthest = 0, walked = 0, anchored = 0;
      // Follow one national border between close anchors. Intermediate deviations
      // can be much wider where the two sources generalize bends differently.
      for (let end = start + 1; end < ring.length; end++) {
        const here = points[end].get(path);
        const step = groundLength(ring[end - 1], ring[end]);
        if (!here || Math.abs(ring[end][0] - ring[end - 1][0]) > 180 ||
            Math.abs(here.along - previous.along) > Math.max(0.52, step * 3.5)) break;
        walked += step;
        if (Math.max(here.distance, previous.distance) <= anchorDistance ** 2) anchored += step;
        const advance = here.along - first.along;
        if (!direction && Math.abs(advance) > 0.15) direction = Math.sign(advance);
        const progress = direction * advance;
        if (furthest - progress > 0.30) break;
        furthest = Math.max(furthest, progress);
        previous = here;
        // Require substantial agreement, retaining genuinely separate zone paths
        // that pass briefly near a border or diverge for most of the run.
        const anchoredEnd = here.distance <= anchorDistance ** 2 ||
          (here.terminal && here.distance <= 0.28 ** 2 && anchored >= 0.40);
        if (!anchoredEnd || progress < 0.22 || progress < walked * 0.48 ||
            progress > walked * 2 || anchored < Math.max(0.10, walked * 0.30)) continue;
        if (!chosen || end > chosen.end || (end === chosen.end && progress > chosen.progress))
          chosen = { end, path, from: first.at, to: here.at, progress };
      }
    }
    if (chosen) {
      const { end, path, from, to } = chosen;
      runs.push([start, end, path, +from.toFixed(6), +to.toFixed(6)]);
      start = end - 1;
    }
  }
  return runs;
}

function sharedBorderVertices(lines) {
  const byPoint = new Map();
  const pairs = new Map();
  lines.forEach((line, path) => line.forEach((point, at) => {
    const key = String(point);
    if (!byPoint.has(key)) byPoint.set(key, []);
    for (const [other, index] of byPoint.get(key)) {
      if (other === path) continue;
      const pair = other + ',' + path;
      if (!pairs.has(pair)) pairs.set(pair, []);
      pairs.get(pair).push([index, at, point]);
    }
    byPoint.get(key).push([path, at]);
  }));
  return pairs;
}

function joinBorderRuns(ring, runs, lines, junctions) {
  function sample(path, at) {
    const i = Math.floor(at), t = at - i;
    const a = lines[path][i], b = lines[path][i + 1] || a;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  for (let i = 1; i < runs.length; i++) {
    const prev = runs[i - 1], next = runs[i];
    const path = prev[2], following = next[2];
    if (path === following) continue;
    let gap = 0;
    for (let j = prev[1]; j < next[0]; j++) gap += groundLength(ring[j], ring[j + 1]);
    if (gap > 0.5) continue;
    const reverse = path > following;
    const key = reverse ? following + ',' + path : path + ',' + following;
    const from = sample(path, prev[4]), to = sample(following, next[3]);
    let best = 0.55, match;
    for (const [u, v, point] of junctions.get(key) || []) {
      const a = reverse ? v : u, b = reverse ? u : v;
      if ((a - prev[3]) * (prev[4] - prev[3]) <= 0 || (next[4] - b) * (next[4] - next[3]) <= 0)
        continue;
      const distance = groundLength(from, point) + groundLength(point, to);
      if (distance >= best) continue;
      best = distance;
      match = [a, b];
    }
    // Follow the national paths into their common junction instead of drawing
    // a shortcut between two independently snapped ends.
    if (match) {
      [prev[4], next[3]] = match;
      prev[1] = next[0];
    }
  }
}

function simplify(points, tolerance = 0.054) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length), last = points.length - 1;
  keep[0] = keep[last] = 1;
  const sections = [[0, last]];
  while (sections.length) {
    const [start, end] = sections.pop();
    const a = points[start], b = points[end], scale = lonScale((a[1] + b[1]) / 2);
    let split = start, error = tolerance ** 2;
    for (let i = start + 1; i < end; i++) {
      const { distance } = closest(a, b, points[i], scale);
      if (distance > error) {
        error = distance;
        split = i;
      }
    }
    if (split !== start) {
      keep[split] = 1;
      sections.push([start, split], [split, end]);
    }
  }
  const line = points.filter((_, i) => keep[i]);
  // A visible island should not lose its whole outline to simplification.
  return samePoint(points[0], points[last]) && line.length < 4 ? points : line;
}

function sampleLine(points) {
  const line = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const count = Math.ceil(groundLength(a, b) / 0.16);
    for (let j = 1; j < count; j++)
      line.push([a[0] + (b[0] - a[0]) * j / count, a[1] + (b[1] - a[1]) * j / count]);
    line.push(b);
  }
  return line;
}

function pointOnBorder(lines, path, at) {
  const i = Math.floor(at), border = lines[path];
  return at === i ? border[i] : geoInterpolate(border[i], border[i + 1])(at - i);
}

function matchEndpoint(points, paths, runs, candidates, end) {
  const run = end ? runs.at(-1) : runs[0];
  if (!run) return null;
  const point = end ? points.at(-1) : points[0];
  const index = end ? points.length - 1 : 0;
  const slot = end ? 4 : 3;
  const other = end ? 3 : 4;
  const at = pointOnBorder(paths, run[2], run[slot]);
  if (index !== run[end ? 1 : 0]) {
    const hit = candidates(point).get(run[2]);
    if (!hit || groundLength(point, points[run[end ? 1 : 0]]) > 0.36 ||
        hit.distance > 0.27 ** 2 || (hit.at - run[other]) * (run[slot] - run[other]) <= 0) return null;
    const projected = pointOnBorder(paths, run[2], hit.at);
    if (groundLength(projected, at) > 0.6) return null;
    run[end ? 1 : 0] = index;
    run[slot] = hit.at;
  }
  return { run, slot, path: run[2], distance: groundLength(point, pointOnBorder(paths, run[2], run[slot])) };
}

function snapJunction(node, paths, junctions, countryCount) {
  const matches = node.matches;
  if (!matches.length || Math.abs(node.point[0]) === 180 || Math.abs(node.point[1]) === 90) return node.point;
  const allPaths = [...new Set(matches.map(({ path }) => path))].sort((a, b) => a - b);
  if (allPaths.length > 1) {
    const shared = allPaths.slice(1).map((path) => junctions.get(allPaths[0] + ',' + path) || []);
    const choices = shared[0].filter(([,, p]) => shared.slice(1).every((group) => group.some(([,, q]) => samePoint(p, q))));
    const best = choices.reduce((hit, j) => groundLength(node.point, j[2]) < groundLength(node.point, hit?.[2] || [999, 999]) ? j : hit, null);
    if (best && groundLength(node.point, best[2]) <= 0.47) {
      const positions = new Map([[allPaths[0], best[0]]]);
      shared.forEach((group, i) => positions.set(allPaths[i + 1], group.find(([,, q]) => samePoint(best[2], q))[1]));
      if (matches.every(({ run, slot, path }) => (positions.get(path) - run[slot === 3 ? 4 : 3]) *
          (run[slot] - run[slot === 3 ? 4 : 3]) > 0)) {
        for (const { run, slot, path } of matches) run[slot] = positions.get(path);
        return best[2];
      }
    }
  }
  // Natural Earth's state and national datasets do not all have identical nodes.
  // Attach all incident edges to the same point, preferring the national network.
  const best = matches.reduce((a, b) => {
    const score = ({ path, distance }) => distance + (path < countryCount ? 0 : 0.12);
    return score(a) <= score(b) ? a : b;
  });
  return pointOnBorder(paths, best.path, best.run[best.slot]);
}

function renderLine(points, runs, paths, cuts, start, end) {
  const line = [start];
  const append = (p) => { if (!samePoint(line.at(-1), p)) line.push(p); };
  let index = 0;
  for (const [from, to, path, a, b] of runs) {
    const first = pointOnBorder(paths, path, a);
    if (from > index) simplify([line.at(-1), ...points.slice(index + 1, from), first]).forEach(append);
    else append(first);
    const min = Math.min(a, b), max = Math.max(a, b);
    const knots = cuts.get(path).filter((t) => min < t && t < max);
    for (let t = Math.floor(min) + 1; t < max; t++) knots.push(t);
    const section = [...new Set(knots)].sort((x, y) => x - y).map((t) => pointOnBorder(paths, path, t));
    if (b < a) section.reverse();
    section.forEach(append);
    append(pointOnBorder(paths, path, b));
    index = to;
  }
  simplify([line.at(-1), ...points.slice(index + 1, -1), end]).forEach(append);
  return line;
}

function keepOutline(line, borderPoints) {
  const [x, y] = line[0];
  if (!samePoint(line[0], line.at(-1))) return true;
  let area = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1], [c, d] = line[i];
    area += (a - x) * (d - y) - (b - y) * (c - x);
  }
  // A tiny display-only patch is distracting at atlas scale. Keep a small
  // outline if it actually follows geometry that is visible in the basemap.
  return Math.abs(area) * lonScale(y) / 2 >= 0.027 ||
    line.filter((point) => borderPoints.has(String(point))).length >= 3;
}

module.exports = function zoneDisplayLines(mesh, countries, states) {
  const paths = [...countries, ...stitchAdminLines(states)];
  const candidates = borderIndex(paths);
  const junctions = sharedBorderVertices(paths);
  const endpoints = new Map();
  function node(p) {
    const key = String(p);
    if (!endpoints.has(key)) endpoints.set(key, { point: p, matches: [] });
    return endpoints.get(key);
  }
  const lines = mesh.map((line) => {
    const points = sampleLine(simplify(line));
    const runs = borderRuns(points, candidates);
    joinBorderRuns(points, runs, paths, junctions);
    const a = node(points[0]), b = node(points.at(-1));
    const first = matchEndpoint(points, paths, runs, candidates, false);
    const last = matchEndpoint(points, paths, runs, candidates, true);
    if (first) a.matches.push(first);
    if (last) b.matches.push(last);
    return { points, runs, a, b };
  });
  for (const entry of endpoints.values()) entry.display = snapJunction(entry, paths, junctions, countries.length);
  const cuts = new Map();
  for (const { runs } of lines) for (const [, , path, from, to] of runs) {
    if (!cuts.has(path)) cuts.set(path, new Set());
    cuts.get(path).add(from).add(to);
  }
  for (const [path, values] of cuts) cuts.set(path, [...values]);
  const rendered = lines.map(({ points, runs, a, b }) =>
    renderLine(points, runs, paths, cuts, a.display, b.display).map((point) => point.map((n) => +n.toFixed(6))));
  const borderPoints = new Set(paths.flat().map((point) => String(point.map((n) => +n.toFixed(6)))));
  const linework = stitchAdminLines(splitIntersections(rendered), true);
  const degree = new Map();
  const nodeKey = ([x, y]) => (x === 180 ? -180 : x) + ',' + y;
  for (const line of linework) for (const p of [line[0], line.at(-1)]) {
    const key = nodeKey(p);
    degree.set(key, (degree.get(key) || 0) + 1);
  }
  return linework.filter((line) => {
    const key = nodeKey(line[0]), remaining = degree.get(key);
    if (remaining === 3 || keepOutline(line, borderPoints)) return true;
    degree.set(key, remaining - 2);
    return false;
  });
};
