// Optional integration check for the built page. See README for test-only dependencies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { parseHTML } = require(path.join(path.dirname(require.resolve('linkedom/package.json')), 'worker.js'));
const { createCanvas } = require('@napi-rs/canvas');

const html = fs.readFileSync(require.resolve('../dist/index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const sessionStorage = {
  setItem(k, v) { this[k] = v; },
  getItem(k) { return this[k]; },
};

function launch(hash = '', type = 'navigate') {
  const { document, Event, HTMLSelectElement, HTMLElement, HTMLCanvasElement, HTMLInputElement } =
    parseHTML(html.split('<script>')[0] + '</html>');
  // Supply the form and canvas APIs missing from LinkeDOM. Frames run explicitly in tests.
  document.activeElement = null;
  HTMLElement.prototype.focus = function () {
    const relatedTarget = document.activeElement;
    document.activeElement = this;
    this.onfocus?.({ relatedTarget });
  };
  HTMLElement.prototype.select = HTMLElement.prototype.scrollIntoView = () => {};
  Object.defineProperty(HTMLSelectElement.prototype, 'value', {
    configurable: true,
    get() {
      const option = this.options[this.selectedIndex];
      return option?.getAttribute('value') || option?.textContent || '';
    },
    set(v) {
      this.selectedIndex = [...this.options].findIndex(
        (o) => o.getAttribute('value') === v || o.textContent === v,
      );
    },
  });
  HTMLSelectElement.prototype.selectedIndex = 0;
  HTMLInputElement.prototype.checked = false;
  HTMLInputElement.prototype.validity = { valid: true };
  Object.defineProperty(HTMLInputElement.prototype, 'valueAsNumber', {
    configurable: true,
    get() {
      return Date.parse(this.type === 'date' ? this.value : '1970-01-01T' + this.value + 'Z');
    },
  });
  HTMLCanvasElement.prototype.getContext = function () {
    if (!this.real) {
      this.real = createCanvas(720, 580);
      const ctx = this.real.getContext('2d');
      const draw = ctx.drawImage.bind(ctx);
      ctx.drawImage = (c, ...args) => draw(c.real || c, ...args);
    }
    return this.real.getContext('2d');
  };
  const canvas = document.getElementById('map');
  canvas.clientWidth = 720;
  canvas.clientHeight = 580;
  canvas.setPointerCapture = () => {};
  const context = vm.createContext({
    document, Event, sessionStorage, console, assert,
    location: { protocol: 'file:', hash, href: 'file:///test.html' + hash },
    performance: { getEntriesByType: () => [{ type }], now: () => performance.now() },
    innerWidth: 1280, innerHeight: 780, devicePixelRatio: 1,
    ResizeObserver: class { observe() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => ({ backgroundColor: '#fff' }),
    addEventListener() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout: () => 1, clearTimeout() {}, setInterval() {}, queueMicrotask() {},
  });
  context.window = context;
  const run = (src) => vm.runInContext(src, context);
  for (const js of scripts) run(js);
  return run;
}

const run = launch();
run(`
  draw();
  assert.equal($('a').value, 'Philadelphia');
  const pointer = (id, x, y, type = 'touch') => ({pointerId:id, clientX:x, clientY:y, pointerType:type, button:0, preventDefault(){}});
  // Right-click, control-click, and two-finger gestures do not move a center.
  const initial = s.a;
  for (const mods of [{button:2}, {ctrlKey:true}]) {
    const e = {...pointer(3, 275, 288, 'mouse'), ...mods};
    canvas.onpointerdown(e);
    canvas.onpointerup(e);
    assert.equal(initial, s.a);
  }
  const one = pointer(1, 200, 270), two = pointer(2, 480, 270);
  canvas.onpointerdown(one);
  canvas.onpointerdown(two);
  canvas.onpointermove(pointer(2, 560, 270));
  draw();
  assert(s.z > 1);
  assert.equal(cityLabels.length, 0);
  canvas.onpointerup(two);
  canvas.onpointermove(pointer(1, 230, 275));
  canvas.onpointerup(one);
  draw();
  assert.equal(initial, s.a);
  assert(cityLabels.length > 0);
  assert($('placement').hidden);
  canvas.onpointerdown(one);
  canvas.onpointerup(one);
  assert.equal(initial, s.a);
  assert(!$('placement').hidden);
  $('placePoint').onclick();
  assert.notEqual(initial, s.a);
  console.log('passed pointer transitions and confirmation');
  $('reset').onclick();
  draw();
  const pos0 = inverse(453, 247);
  canvas.onwheel({...pointer(1, 453, 247, 'mouse'), deltaY:-200});
  draw();
  assert(dist(pos0, inverse(453, 247)) < .001);
  zoomTimer = null;
  draw();
  for (const proj of Object.keys(views)) {
    s.proj = proj; delete s.pan;
    s.z = 1;
    ui();
    draw();
    const p0 = inverse(405, 285);
    assert(p0, proj);
    canvas.onwheel({...pointer(1, 405, 285, 'mouse'), deltaY:-250});
    draw();
    assert(Math.hypot(...projection(p0).map((n, i)=>n-[405, 285][i])) < .001, proj);
    zoomTimer = null;
    draw();
  }
  console.log('passed pointer zoom across all projections');
  s.proj = '3D Globe';
  $('reset').onclick();
  draw();
  for (const [q, expected] of [['arauca', -300], ['agartala', 330], ['auc', -300], ['ixa', 330]]) {
    const p = matches(q)[0];
    assert.equal(offsetAt(zoneAt(p), Date.UTC(2027, 0, 1)), expected, p[2]);
  }
  // Crossing another ring must keep the originally captured handle. Cancellation
  // has no valid final position, whereas a normal release can arrive after the last move.
  const ringPointer = (m) => pointer(9, ...projection(dest(s.a, m, 1.15)), 'mouse');
  const firstRadius = s.r[0];
  canvas.onpointerdown(ringPointer(s.r[1]));
  canvas.onpointermove(ringPointer(500000));
  canvas.onpointercancel(pointer(9, 0, 0, 'mouse'));
  assert.equal(drag, null);
  assert(Math.abs(s.r[1] - 500000) < 0.01);
  draw();
  canvas.onpointerdown(ringPointer(s.r[1]));
  canvas.onpointermove(ringPointer(300000));
  canvas.onpointerup(ringPointer(250000));
  assert(Math.abs(s.r[1] - 250000) < 0.01);
  assert.equal(s.r[0], firstRadius);
  console.log('passed ring capture, cancellation and release position');
  const before = s.r[0];
  currentView = snapshot();
  const slider = $('slide0-0');
  slider.value = '256';
  slider.oninput();
  remember();
  const commandZ = ()=>Object.assign(new Event('keydown', {bubbles:true, cancelable:true}), {metaKey:true, key:'z'});
  $('a').dispatchEvent(commandZ());
  assert.notEqual(s.r[0], before);
  slider.dispatchEvent(commandZ());
  assert.equal(s.r[0], before);
  console.log('passed zones and focused slider undo');
  const a = $('a'), list = $('alist'), field0 = a.closest('.field');
  const press = (target, key)=>field0.onkeydown({target, key, stopPropagation(){}, preventDefault(){}});
  a.focus();
  a.value = 'Par';
  a.oninput();
  press(a, 'ArrowDown');
  assert.equal(document.activeElement, list.children[0]);
  press(list.children[0], 'ArrowDown');
  assert.equal(document.activeElement, list.children[1]);
  press(list.children[1], 'Escape');
  assert.equal(a.value, s.a[2]);
  assert.equal(list.children.length, 0);
  a.value = 'London';
  a.oninput();
  field0.dispatchEvent(Object.assign(new Event('focusout'), {relatedTarget:$('unit')}));
  assert.equal(a.value, s.a[2]);
  assert.equal(list.children.length, 0);
  a.value = 'Paris, France';
  a.oninput();
  press(a, 'Enter');
  assert.equal(s.a[2], 'Paris');
  assert.equal(document.activeElement, $('a'));
  $('measure').onclick();
  const b = $('b');
  b.value = 'Kiev';
  b.oninput();
  b.closest('.field').onkeydown({target:b, key:'Enter', preventDefault(){}});
  assert.equal(s.b[2], 'Kyiv');
  $('rings').onclick();
  s.r[0] = max;
  $('add').onclick();
  assert.equal(new Set(s.r).size, 3);
  $('measure').onclick();
  assert.equal(s.b[2], 'Kyiv');
  $('lock').onclick();
  assert.equal(document.activeElement, $('use'));
  $('lock').onclick();
  console.log('passed keyboard focus, endpoint ownership, maximum ring');
  $('rings').onclick();
  $('second').onclick();
  assert.equal($('link0').getAttribute('aria-label'), 'Unlock ratio for ring 1');
  $('link0').onclick();
  assert.equal($('link0').getAttribute('aria-label'), 'Lock ratio for ring 1');
  assert.equal(document.activeElement, $('link0'));
  s.r = [1800000, 2500000, 3500000];
  s.r2 = s.r.slice();
  s.a = [0, 0, 'A'];
  s.c = [18, 0, 'C'];
  s.center = [10, 0];
  ui(); draw();
  const cross = intersections[0];
  const tapped = pointer(8, cross.x, cross.y);
  canvas.onpointerdown(tapped);
  canvas.onpointerup(tapped);
  assert.equal($('coords').hidden, false);
  assert.equal($('placement').hidden, true);
  const handle = projection(dest(s.a, s.r[1], 1.15));
  assert.equal(nearestHandle(handle[0], handle[1]+22, true), 'ring01');
  $('measure').onclick();
  s.view = 'Line';
  ui();
  assert.equal(nearbyAvailable(), false);
  $('scheduled').checked = true;
  $('leaveDate').value = '2027-03-01';
  $('leaveTime').value = '11:30';
  $('speed').value = '480';
  $('speedUnit').value = 'mph';
  s.zones = true;
  $('flight').open = true;
  draw();
  const encoded = viewCode();
  assert(load('#' + encodeURIComponent(JSON.stringify(s))), 'legacy share code');
  assert.equal($('scheduled').checked, false);
  $('reset').onclick();
  assert(load(encoded));
  assert.equal($('leaveDate').value, '2027-03-01');
  assert.equal($('leaveTime').value, '11:30');
  assert.equal($('speed').value, '480');
  assert.equal($('speedUnit').value, 'mph');
  assert($('scheduled').checked);
  assert(!load('%invalid'));
  assert(!load('#{}'));
  assert.equal(s.b[2], 'Kyiv');
  saveView();
  console.log('passed shared flight settings');
  assert(vectorMap().includes('sans-serif'));
  canvas.clientWidth = 0;
  canvas.clientHeight = 0;
  resize(); draw();
  console.log('passed SVG fallback and hidden canvas');
`);
const refresh = launch('', 'reload');
assert.equal(refresh("s.b[2]"), 'Kyiv');
assert.equal(refresh("$('speed').value"), '480');
const invalid = launch('#bad');
assert.equal(invalid("$('notice').textContent"), 'Invalid view link');
console.log('passed refresh and invalid link');
