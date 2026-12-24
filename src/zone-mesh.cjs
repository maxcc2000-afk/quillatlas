// A single sampled coverage turns overlapping source rings into shared display edges.
// The lookup polygons are separate and retain their original geometry and priority.
const width = 9000, height = 4500, cellsPerDegree = 25;
const offshoreLimit = 1500; // 2.4 square degrees at the equator

function paintPolygon(grid, rings, value) {
  const crossings = new Map();
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1], [u, v] = ring[i];
    if (y === v) continue;
    const start = Math.max(0, Math.ceil((Math.min(y, v) + 90) * cellsPerDegree - 0.5));
    const end = Math.min(height, Math.ceil((Math.max(y, v) + 90) * cellsPerDegree - 0.5));
    for (let row = start; row < end; row++) {
      const lat = (row + 0.5) / cellsPerDegree - 90;
      const col = Math.ceil((x + (u - x) * (lat - y) / (v - y) + 180) * cellsPerDegree - 0.5);
      if (!crossings.has(row)) crossings.set(row, []);
      crossings.get(row).push(Math.min(width, Math.max(0, col)));
    }
  }
  for (const [row, ends] of crossings) {
    ends.sort((a, b) => a - b);
    for (let i = 1; i < ends.length; i += 2)
      grid.fill(value, row * width + ends[i - 1], row * width + ends[i]);
  }
}

function adjacent(i, visit) {
  const col = i % width;
  visit(col ? i - 1 : i + width - 1);
  visit(col < width - 1 ? i + 1 : i - width + 1);
  if (i >= width) visit(i - width);
  if (i < width * (height - 1)) visit(i + width);
}

function fillGaps(grid) {
  const queue = [], labels = [];
  let gaps = 0;
  for (let i = 0; i < grid.length; i++) if (!grid[i]) {
    gaps++;
    let label = 0;
    adjacent(i, (j) => { label ||= grid[j]; });
    if (label) {
      queue.push(i);
      labels.push(label);
    }
  }
  queue.forEach((i, j) => { grid[i] = labels[j]; });
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    adjacent(i, (j) => {
      if (grid[j]) return;
      grid[j] = grid[i];
      queue.push(j);
    });
  }
  return gaps;
}

function dropOffshorePatches(grid, land) {
  const seen = new Uint8Array(grid.length);
  let removed = 0;
  for (let i = 0; i < grid.length; i++) {
    const zone = grid[i];
    if (seen[i] || land[i]) continue;
    let edge = false;
    adjacent(i, (j) => { edge ||= grid[j] !== zone; });
    if (!edge) continue;

    const cells = [i], surroundings = new Map();
    seen[i] = 1;
    let retained = false;
    for (let k = 0; k < cells.length && !retained; k++) {
      adjacent(cells[k], (j) => {
        if (grid[j] !== zone) {
          surroundings.set(grid[j], (surroundings.get(grid[j]) || 0) + 1);
        } else if (seen[j] === 2 || land[j]) {
          retained = true;
        } else if (!seen[j]) {
          seen[j] = 1;
          cells.push(j);
        }
      });
      retained ||= cells.length > offshoreLimit;
    }
    if (!retained && surroundings.size) {
      const [replacement] = [...surroundings].reduce((a, b) => b[1] > a[1] ? b : a);
      for (const j of cells) grid[j] = replacement;
      removed++;
    }
    for (const j of cells) seen[j] = 2;
  }
  return removed;
}

// End at junctions so a shared endpoint can be moved once for every incident line.
function traceEdges(edges, stop = () => false) {
  const nodes = new Map(), used = new Uint8Array(edges.length), paths = [];
  edges.forEach(([a, b], i) => {
    for (const v of [a, b]) {
      if (!nodes.has(v)) nodes.set(v, []);
      nodes.get(v).push(i);
    }
  });
  function trace(start, i) {
    const path = [start];
    let v = start;
    while (!used[i]) {
      used[i] = 1;
      const [a, b] = edges[i];
      v = a === v ? b : a;
      path.push(v);
      const links = nodes.get(v);
      if (links.length !== 2 || stop(v)) break;
      i = links[0] === i ? links[1] : links[0];
    }
    paths.push(path);
  }
  for (const [v, links] of nodes) if (links.length !== 2 || stop(v)) {
    for (const i of links) if (!used[i]) trace(v, i);
  }
  edges.forEach(([a], i) => { if (!used[i]) trace(a, i); });
  return { paths, nodes };
}

function zoneInterfaces(grid) {
  const edges = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, east = x + 1 === width ? 0 : x + 1;
    const onEast = y * width + east;
    if (grid[i] !== grid[onEast]) edges.push([onEast, onEast + width]);
    if (y + 1 < height && grid[i] !== grid[i + width]) edges.push([i + width, onEast + width]);
  }
  const { paths, nodes } = traceEdges(edges, (v) => !(v % width));
  const tips = [...nodes].filter(([v, links]) => links.length === 1 && v >= width && v < width * height);
  if (tips.length) throw Error(`Time-zone mesh has ${tips.length} unsupported endpoints`);
  return paths.map((path) => path.map((v, i) => {
    const col = v % width;
    const neighbor = (path[i - 1] ?? path[i + 1]) % width;
    const lon = col === 0 && neighbor === width - 1 ? 180 : col / cellsPerDegree - 180;
    return [lon, Math.floor(v / width) / cellsPerDegree - 90];
  }));
}

function zoneMesh(zones, landPolygons) {
  const grid = new Uint8Array(width * height), land = new Uint8Array(grid.length);
  const ids = new Map([...new Set(zones.map(([name]) => name))].map((name, i) => [name, i + 1]));
  if (ids.size > 255) throw Error('Time-zone mesh exceeds the label grid capacity');
  for (const [name, , , , , rings] of zones.slice().reverse()) paintPolygon(grid, rings, ids.get(name));
  const gaps = fillGaps(grid);
  for (const polygon of landPolygons) paintPolygon(land, polygon, 1);
  const removed = dropOffshorePatches(grid, land);
  return { paths: zoneInterfaces(grid), gaps, removed };
}

function stitchAdminLines(lines, display = false) {
  const points = new Map(), seen = new Set(), edges = [];
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    let [p, q] = [line[i - 1], line[i]];
    if (display && Math.abs(p[0]) === 180 && Math.abs(q[0]) === 180) {
      p = [-180, p[1]];
      q = [-180, q[1]];
    }
    const a = String(p), b = String(q);
    if (a === b || Math.abs(p[0] - q[0]) > 180) continue;
    const edge = a < b ? a + ';' + b : b + ';' + a;
    if (seen.has(edge)) continue;
    seen.add(edge);
    points.set(a, p);
    points.set(b, q);
    edges.push([a, b]);
  }
  if (!display) return traceEdges(edges).paths.map((line) => line.map((k) => points.get(k)));

  const links = new Map(), removed = new Set();
  const edgeOfWorld = (k) => points.get(k).some((n, i) => Math.abs(n) === (i ? 90 : 180));
  edges.forEach(([a, b], i) => {
    for (const key of [a, b]) {
      if (!links.has(key)) links.set(key, new Set());
      links.get(key).add(i);
    }
  });
  // Coincident edges can collapse a narrow sliver to a dead end after snapping.
  // Zone interfaces only end at a seam, a pole, or another zone interface.
  const tips = [...links].filter(([k, incident]) => incident.size === 1 && !edgeOfWorld(k)).map(([k]) => k);
  for (let i = 0; i < tips.length; i++) {
    const k = tips[i], incident = links.get(k);
    if (incident.size !== 1) continue;
    const [index] = incident, [a, b] = edges[index];
    const other = a === k ? b : a;
    removed.add(index);
    incident.delete(index);
    const rest = links.get(other);
    rest.delete(index);
    if (rest.size === 1 && !edgeOfWorld(other)) tips.push(other);
  }
  return traceEdges(edges.filter((_, i) => !removed.has(i)), edgeOfWorld).paths
    .map((line) => line.map((k) => points.get(k)));
}

function splitIntersections(lines) {
  const cross = ([x, y], [u, v]) => x * v - y * u;
  const diff = ([x, y], [u, v]) => [x - u, y - v];
  const grid = new Map(), segments = [];
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], direction = diff(b, a);
    if ((!direction[0] && !direction[1]) || Math.abs(direction[0]) > 180) continue;
    const here = { a, b, direction, cuts: new Map([[0, a], [1, b]]) };
    const compared = new Set();
    for (let x = Math.floor(Math.min(a[0], b[0])); x <= Math.floor(Math.max(a[0], b[0])); x++) {
      for (let y = Math.floor(Math.min(a[1], b[1])); y <= Math.floor(Math.max(a[1], b[1])); y++) {
        const key = x + ',' + y;
        if (!grid.has(key)) grid.set(key, []);
        const bin = grid.get(key);
        for (const other of bin) {
          if (compared.has(other)) continue;
          compared.add(other);
          const delta = diff(other.a, a), determinant = cross(direction, other.direction);
          if (Math.abs(determinant) > 1e-10) {
            const t = cross(delta, other.direction) / determinant, u = cross(delta, direction) / determinant;
            if (t < 0 || t > 1 || u < 0 || u > 1) continue;
            const point = a.map((n, axis) => +(n + t * direction[axis]).toFixed(6));
            if (t > 0 && t < 1) here.cuts.set(t, point);
            if (u > 0 && u < 1) other.cuts.set(u, point);
          } else if (Math.abs(cross(delta, direction)) < 1e-9) {
            const axis = Math.abs(direction[0]) > Math.abs(direction[1]) ? 0 : 1;
            for (const p of [other.a, other.b]) {
              const t = (p[axis] - a[axis]) / direction[axis];
              if (t > 0 && t < 1) here.cuts.set(t, p);
            }
            for (const p of [a, b]) {
              const t = (p[axis] - other.a[axis]) / other.direction[axis];
              if (t > 0 && t < 1) other.cuts.set(t, p);
            }
          }
        }
        bin.push(here);
      }
    }
    segments.push(here);
  }
  return segments.map(({ cuts }) => [...cuts].sort((a, b) => a[0] - b[0]).map(([, p]) => p));
}

module.exports = { zoneMesh, stitchAdminLines, splitIntersections };
