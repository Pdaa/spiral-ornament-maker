# Spiral Ornament Maker

Design flat-printed twisting ring ornaments (Spirify-style kinetic spinners) and export them as STL, right in the browser.

The rings print flat, joined by a thin spine. Twisted with the twisting rod (included in the download), they open into a 3D ornament that spins on its stand.

## Use it

**Online:** https://pdaa.github.io/spiral-ornament-maker/ — published by GitHub Pages on every push to `main`.

**Locally:** open `web/index.html` through any static web server (`npm run serve`, then http://localhost:8000).

1. **Ring shape**: 22 shapes. Circle, heart, star, snowflake, maple leaf, golden ratio, golden spin, square spin, eye, drop, flower, ripple, tree, spade, bauble, plus, bell, egg, triangle, hexagon, octagon and lens.
2. **Size**: 60-250 mm. The app starts at the large size (instant for every shape); other sizes take a few seconds to calculate. The twisting rod is made for the exact distance between the two mounting holes (hang tab ↔ centre tab) of the size you pick.
3. **Mode**:
   - *Plain*: full-width bands.
   - *Picture*: the picture is cut into the band widths.
   - *Fold picture*: the picture is pre-distorted so it only lines up when the ornament is twisted.
4. **Download STL + rod (.zip)**: the ornament and the matching twisting rod (print it flat, 2 mm thick).

Print it flat, with rings 0.55 mm, spine 0.40 mm and tabs 0.44 mm, as in the app's print tips. For speed, use arc fitting, Arachne with 3 walls, and an aligned or rear seam.

## How the geometry stays safe

- **Nested bands**: every ring is the ring outside it moved in by exactly one band width plus the gap, rounded only where a band would fold, so the gap is about 1.0 mm almost everywhere (never below 0.85 mm). Rings are mirror-symmetric about the spine, so they cannot touch at any twist.
- **Spin shapes**: the spin shapes are not symmetric. Instead, every pair of rings that could twist half a turn relative to each other (with up to 400° of total twist) is checked against the other's mirror image.
- **Centre ring**: the centre ring is a small copy of the shape, or a circle for the eye. It holds the centre tab, and the mounting hole is always fully open.
- **Assembled twist**: 360° from the hang tab (top of the rod) to the centre tab (bottom of the rod). The app defaults to 340°, because the rod flexes a little.

## Repository

| Path | What |
|---|---|
| `web/` | The app: `index.html` (UI, picture and fold modes, STL export), `geom.js` (ring generator), `geomworker.js`, `tabs.js` (mounting tabs), `rods.js` (twisting rods), `clipper.js` (Clipper 6.4.2, Boost licence) |
| `tests/` | `build_layouts.js` builds layouts with the app's own code; `test_geometry.py` checks them with shapely |
| `web/layouts/` | Ready-made ring layouts: every shape at the starting size (default settings), so shapes show at once |
| `web/tabs.js`, `tools/make_tabs.py` | The hang tab and centre tab (our own design; the holes keep the rod fit). Writes the hole outline into `web/geom.js` too |
| `web/rods.js`, `tools/make_rods.py` | Our own twisting rod: `rodFor(span)` makes it for any hole spacing (preview outline and the STL in the download zip) |
| `tools/prebuild_layouts.js` | Makes `web/layouts/`. Run it after changing a shape in `web/geom.js` (`--missing` builds only new shapes) |
| `tools/` | The first Python generator, image tool and preview scripts (these need the original STL files, which are not included) |

Run the tests with `npm install && pip install shapely numpy && npm test`. Use `FULL=1 npm test` to check every shape against both rods; that takes a few minutes. GitHub Actions runs the quick set on every push.

## Versions

See `CHANGELOG.md`. The version number lives in `package.json`, in `APP_VERSION` in `web/index.html` and in the `?v=` of its script tags (the tests check that all agree). Bump them, add a CHANGELOG entry, push, and add a release on GitHub with the tag `vX.Y.Z`.

The original Spirify STL files, the tutorial video and the user's photos are not part of this repository.
