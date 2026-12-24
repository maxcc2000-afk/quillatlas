// Keep history in this tab. A drag, slider sweep or wheel burst is one edit.
const past = [],
  future = [];
function snapshot() {
  return JSON.stringify({ s, target, flight: flightSettings() });
}
function saveView() {
  if ($('notice').textContent) return;
  try {
    sessionStorage.setItem('quillView', JSON.stringify({ url: location.href, code: viewCode() }));
  } catch { /* Storage is optional in private or embedded contexts. */ }
}
window.addEventListener('pagehide', saveView);
let currentView = snapshot(),
  lastEdit = '',
  lastTime = 0,
  gesture = '',
  held = false;
function syncHistory() {
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
}
function remember() {
  if (drag || held) return;
  let next = snapshot();
  if (next === currentView) return;
  let now = performance.now();
  if (!gesture || lastEdit !== gesture || now - lastTime > 480) past.push(currentView);
  if (past.length > 80) past.shift();
  currentView = next;
  saveView();
  lastTime = now;
  lastEdit = gesture;
  future.length = 0;
  syncHistory();
}
function restore(from, to) {
  if (!from.length) return;
  to.push(currentView);
  let state = JSON.parse(from.pop());
  s = state.s;
  target = state.target;
  setFlight(state.flight);
  ui();
  flight();
  nearby();
  currentView = snapshot();
  saveView();
  lastEdit = '';
  syncHistory();
}
$('undo').onclick = () => restore(past, future);
$('redo').onclick = () => restore(future, past);
syncHistory();
for (let event of [
  'pointerdown',
  'pointerup',
  'pointercancel',
  'click',
  'change',
  'input',
  'wheel',
  'keydown',
]) {
  document.addEventListener(
    event,
    (e) => {
      if (event === 'pointerdown') {
        held = true;
        gesture = '';
      }
      if (event === 'pointerup' || event === 'pointercancel') held = false;
      if (event === 'wheel') gesture = 'wheel';
      if (event === 'input' || event === 'change') gesture = e.target.id || '';
      if (event === 'click' || event === 'keydown') gesture = '';
      queueMicrotask(() => requestAnimationFrame(remember));
    },
    true,
  );
}
window.addEventListener('blur', () => {
  held = false;
});
document.addEventListener('keydown', (e) => {
  if ($('tour').open || $('modal').open) return;
  if (e.key === 'Escape' && document.body.classList.contains('clean')) leaveFull();
  if (!(e.ctrlKey || e.metaKey) || e.target.isContentEditable ||
      e.target.matches('textarea,input:not([type="range"]):not([type="checkbox"]):not([type="button"])')) return;
  let k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  e.preventDefault();
  $(k === 'y' || e.shiftKey ? 'redo' : 'undo').click();
});
// Edge controls stay reachable by touch and keyboard as well as hover.
const edgeControls = [...document.querySelectorAll('.edgeDock')].map((dock) => {
  const tab = dock.querySelector('.edgeTab');
  let timer;
  function show(open) {
    clearTimeout(timer);
    dock.classList.toggle('expanded', open);
    tab.setAttribute('aria-expanded', String(open));
    queue();
  }
  dock.addEventListener('pointerenter', (e) => {
    if (!document.body.classList.contains('clean') || e.pointerType === 'touch' || e.buttons)
      return;
    clearTimeout(timer);
    if (!dock.classList.contains('expanded')) timer = setTimeout(() => show(true), 420);
  });
  dock.addEventListener('pointerleave', () => {
    clearTimeout(timer);
    if (!dock.matches(':has(:focus-visible)')) timer = setTimeout(() => show(false), 650);
  });
  tab.onclick = () => show(!dock.classList.contains('expanded'));
  dock.addEventListener('focusout', (e) => {
    if (!dock.contains(e.relatedTarget) && !dock.matches(':hover')) show(false);
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (document.body.classList.contains('clean') && !dock.contains(e.target)) show(false);
    },
    true,
  );
  return show;
});
function cleanMode(flag) {
  document.body.classList.toggle('clean', flag);
  edgeControls.forEach((show) => show(false));
  dismiss();
  requestAnimationFrame(resize);
}
$('full').onclick = async () => {
  cleanMode(true);
  try {
    await document.documentElement.requestFullscreen();
  } catch {
    /* In an iframe, use the full viewport. */
  }
  if (document.body.classList.contains('clean'))
    $('mapDock').querySelector('button').focus({ preventScroll: true });
};
function leaveFull() {
  cleanMode(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $('full').focus({ preventScroll: true });
}
document.addEventListener('fullscreenchange', () => cleanMode(!!document.fullscreenElement));
$('leaveFull').onclick = leaveFull;

function showMobilePanel(panel) {
  if (!mobileLayout.matches) return;
  if (panel === 'near' && !nearbyAvailable()) panel = 'measureTools';
  dismiss();
  document.body.dataset.mobilePanel = panel;
  $('flight').open = panel === 'flight';
  $('near').open = panel === 'near';
  for (const button of mobileButtons)
    button.setAttribute('aria-expanded', String(button.dataset.panel === panel));
  queue();
}
for (const button of mobileButtons)
  button.onclick = () => {
    const panel = button.dataset.panel;
    showMobilePanel(document.body.dataset.mobilePanel === panel ? '' : panel);
  };
mobileLayout.addEventListener('change', () => {
  if (mobileLayout.matches) showMobilePanel('');
  else delete document.body.dataset.mobilePanel;
  setHeaderActions(false);
});

function setHeaderActions(open) {
  $('moreActions').setAttribute('aria-expanded', String(open));
  $('headerActions').classList.toggle('expanded', open);
}
$('moreActions').onclick = () =>
  setHeaderActions($('moreActions').getAttribute('aria-expanded') !== 'true');
document.addEventListener('click', (event) => {
  if (!event.target.closest('#moreActions, #export, #popup')) setHeaderActions(false);
});
document.addEventListener('keydown', (event) => {
  const trigger = $('moreActions');
  if (event.key !== 'Escape' || event.defaultPrevented || trigger.getAttribute('aria-expanded') !== 'true')
    return;
  event.preventDefault();
  setHeaderActions(false);
  trigger.focus({ preventScroll: true });
});

new ResizeObserver(resize).observe($('stage'));
function fitMobileViewport() {
  const viewport = window.visualViewport;
  if (!viewport || !mobileLayout.matches || viewport.scale !== 1) {
    document.body.style.removeProperty('--mobile-height');
    document.body.style.removeProperty('--mobile-top');
    document.body.classList.remove('keyboard');
    return;
  }
  document.body.style.setProperty('--mobile-height', viewport.height + 'px');
  document.body.style.setProperty('--mobile-top', viewport.offsetTop + 'px');
  document.body.classList.toggle('keyboard', innerHeight - viewport.height > 110);
  const input = document.activeElement;
  if (input?.matches('.location input')) requestAnimationFrame(() => revealSearch(input));
}
window.visualViewport?.addEventListener('resize', fitMobileViewport);
window.visualViewport?.addEventListener('scroll', fitMobileViewport);
mobileLayout.addEventListener('change', fitMobileViewport);
fitMobileViewport();

function flightIcon(id, landing, text) {
  let el = $(id);
  el.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21h20v1H2z"/><path transform="rotate(' +
    (landing ? 17 : -17) +
    ' 12 11)" d="M1 6h2l3 4h5L7 2h3l6 8h5q4 1.5 0 3H5z"/></svg>';
  el.append(document.createTextNode(text));
}

const lessons = [
  [
    '#rings',
    'Distance rings',
    'Search for a city, airport or coordinates. Drag a colored dot to change a radius.',
    'Select Rings',
  ],
  [
    '#measure',
    'Measure a journey',
    'Choose A and B to see their great-circle distance. Swap them to reverse the trip.',
    'Select Measure',
  ],
  [
    '#zones',
    'Compare local times',
    'The clock switches time zones on or off. Turn them on to plan an arrival.',
    'Select the clock',
  ],
  [
    '#flight summary',
    'Estimate a flight',
    'Adjust cruise speed or choose a departure time at A to see the local arrival at B.',
    'Select Flight time estimate',
  ],
  [
    '#near summary',
    'Explore nearby cities',
    'Find cities near the ring. Adjust the distance band or use a result as a new center.',
    'Select Cities near the ring to finish',
  ],
];
let stepIndex = 0,
  lessonButton;
function positionTour() {
  if (!$('tour').open) return;
  let box = lessonButton.getBoundingClientRect(),
    spot = $('spot'),
    card = $('card');
  Object.assign(spot.style, {
    left: box.left - 4 + 'px',
    top: box.top - 4 + 'px',
    width: box.width + 8 + 'px',
    height: box.height + 8 + 'px',
  });
  let left = clamp(box.left, 12, innerWidth - card.offsetWidth - 12),
    top = box.bottom + 15;
  if (top + card.offsetHeight > innerHeight - 10) top = box.top - card.offsetHeight - 15;
  if (top < 8 && box.right + card.offsetWidth + 24 < innerWidth) {
    left = box.right + 14;
    top = 8;
  }
  card.style.left = left + 'px';
  card.style.top = Math.max(8, top) + 'px';
}
function lesson(i) {
  let [selector, title, copy, action] = lessons[i];
  stepIndex = i;
  if (mobileLayout.matches) {
    if (i < 2) showMobilePanel('measureTools');
    else showMobilePanel('');
    if (i >= 3) selector = '#mobilePanels [data-panel="' + (i === 3 ? 'flight' : 'near') + '"]';
    if (i === 4 && !nearbyAvailable()) selector = '#mobilePanels [data-panel="measureTools"]';
  }
  lessonButton = document.querySelector(selector);
  $('step').textContent = 'QUILL   ' + (i + 1) + ' / ' + lessons.length;
  $('tourTitle').textContent = title;
  $('explain').textContent = copy;
  $('spot').setAttribute('aria-label', action);
  $('spot').setAttribute('aria-describedby', 'explain');
  lessonButton.scrollIntoView({ block: 'center', behavior: 'instant' });
  positionTour();
  $('spot').focus({ preventScroll: true });
  requestAnimationFrame(positionTour);
}
// Expanding Flight changes the position of the next summary after its toggle event.
const tourLayout = new ResizeObserver(() => {
  if (!$('tour').open || !lessonButton) return;
  const rect = lessonButton.getBoundingClientRect();
  if (rect.top < 8 || rect.bottom > innerHeight - 8)
    lessonButton.scrollIntoView({ block: 'center', behavior: 'instant' });
  positionTour();
});
function beginTour() {
  for (const el of [$('flight'), $('near'), $('card'), $('inspectors')]) tourLayout.observe(el);
  dismiss();
  $('tour').showModal();
  lesson(0);
}
$('tourStart').onclick = beginTour;
$('tourClose').onclick = () => $('tour').close();
$('tour').onclose = () => {
  tourLayout.disconnect();
  try {
    localStorage.setItem('quillTourSeen', '1');
  } catch {}
};
$('spot').onclick = () => {
  if (stepIndex === 2 ? s.zones !== true : stepIndex >= 3 ? !lessonButton.parentElement.open : true)
    lessonButton.click();
  if (stepIndex === 3) flight();
  if (stepIndex === lessons.length - 1) $('tour').close();
  else lesson(stepIndex + 1);
};
window.addEventListener('resize', positionTour);
window.addEventListener('scroll', positionTour, true);
try {
  if (!location.hash && !localStorage.getItem('quillTourSeen') && window.self === window.top)
    beginTour();
} catch {}
