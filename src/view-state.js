function start() {
  return {
    mode: 0,
    c: null,
    inks: ['#0090ff', '#ff791f', '#4046ed', '#be2451', '#00b99b', '#a971ff'],
    ratios: [null, null],
    r2: [1609344, 3218688],
    a: [-75.1652, 39.9526, 'Philadelphia'],
    b: [-87.6298, 41.8781, 'Chicago'],
    r: [1609344, 3218688],
    unit: 'mi',
    locked: null,
    view: 'Both',
    center: [-72, 34],
    z: 1,
  };
}

function encodeView(view) {
  return '#' + encodeURIComponent(JSON.stringify(view));
}

if (typeof module !== 'undefined') module.exports = { start, encodeView };
