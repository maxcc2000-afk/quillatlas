# Quill - Distance Atlas

**[Open the live atlas](https://quillatlas.pages.dev/)**

How far could you fly from Philadelphia in two hours? Which cities sit just inside that radius? Quill is an interactive distance atlas for exploring questions like these on a globe and eight flat projections.

![A 2,000-mile ring around Philadelphia with Chihuahua highlighted in the nearby cities list](docs/atlas.png)

## Try it

1. Choose **Rings** and search for a city, airport code or latitude and longitude. Add up to three radii around each of two centers.
2. Open **Cities near the ring**. Select a ring, adjust the search band and hover over a result to locate it. The list ranks places by reported population across sources.
3. Switch to **Measure** to compare two endpoints. Enable the clock on the map toolbar and open **Flight time estimate** to try a local departure time.
4. Export PNG or SVG for a presentation, or GeoJSON points and lines for GIS. On a hosted copy, **Share** creates a link containing map settings, locations and flight details. Review them before sharing.

## Run locally

Install Node.js 22 or newer. From the repository root run

```sh
node build.cjs
node tests/city-index.cjs
node tests/place-search.cjs
```

Open **dist/index.html** in a browser. The build needs no package installation, database or API key. Geography, airport and population data are bundled for offline use.

Refreshing the tab preserves the current map and flight settings when session storage is available. On touch screens, pinch to zoom and confirm a tapped coordinate before moving a center. On a keyboard, use the arrow keys and Enter to choose a search result or Escape to dismiss it.

For the optional UI integration tests, use Node.js 22.13 or newer and run

```sh
npm install --no-save --no-package-lock linkedom@0.18.12 @napi-rs/canvas@0.1.100
node tests/ui.cjs
```

These tests run the built scripts in a simulated DOM with native canvas rendering. Check mobile layout, the on-screen keyboard and full screen on a physical device before publishing.

## Check ring dragging

After building, run the replay with an installed Chrome or Chromium executable. For example, in PowerShell use

```powershell
node tests/ring-drag.cjs 'C:\Program Files\Google\Chrome\Application\chrome.exe'
```

The test shrinks a 3,000 km ring through two other rings in Reykjavík and Paris. It compares the panel closed, Top 5, All and highlights off. It fails on unexpected map rebuilds, missed pointer updates, incorrect final radii or stale results. Timings cover synthetic pointer handling, drawing and layout. They vary by machine and exclude display latency.

For a manual check, run `node tests/ring-drag.cjs --manual` and open `tests/ring-diagnostics.local.html`. Drag the same ring with Cities near the ring closed and open. The footer shows only the latest gesture’s move count, draw count, average and peak draw time, and basemap rebuild count. The diagnostic code records no coordinates or searches, saves no reports and sends nothing. The ordinary app’s tab restoration still applies. The diagnostic page stays outside `dist/`. Hosting logs only see network requests, so they cannot time the in-browser map redraws.

## Edit and publish

| File | Purpose |
| --- | --- |
| src/template.html and src/style.css | Page structure, labels and themes |
| src/app.js and src/search.js | Map rendering, projections, location search and ring controls |
| src/city-index.js and src/explore.js | Nearby city search, highlights, intersections and distance bands |
| src/extras.js | Time zones, coordinates and flight clocks |
| src/controls.js and src/events.js | Input, undo, full screen, tour and sharing |
| src/exports.js | Vector and GIS downloads |
| data/ and vendor/ | Geographic snapshots, libraries and notices |

Rebuild after edits. For Cloudflare Pages, use the repository root, production branch **main**, no framework preset, build command **node build.cjs** and output directory **dist**. Only publish the generated directory. Use a separate branch for preview changes.

## How distances work

Quill uses the shortest great-circle path on a sphere of radius 6,371.0088 km. A city qualifies when its distance from the center differs from the selected radius by the set buffer. A precomputed vector index screens out distant places before the exact calculation. The test compares each search with a full scan, including polar and date-line cases.

Flight estimates assume constant cruise speed while omitting wind, routing, taxi time and climb or descent. Time zones use simplified boundaries and browser time rules. City populations cover different years and administrative areas. See [sources and limitations](DATA.md) for more information.

## Reuse

Original code is available under the [MIT License](LICENSE). Keep the separate notices and attribution for third-party code and datasets when redistributing the atlas.
