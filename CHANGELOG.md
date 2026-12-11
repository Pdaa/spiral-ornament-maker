# Changelog

## 1.11.0 (2026-12-11)

- Tighter rings: every ring is now an exact parallel copy of the ring outside it (one band width plus the gap
  further in), rounded only where a band would fold. The gap is about 1.0 mm almost everywhere, with no wide
  spots at points, notches or around the centre. Several shapes gain rings (spade 17, maple leaf 15, plus 16,
  snowflake 14), and shapes calculate 3-8 times faster.
- Removed the Centre blend slider (blend is always 0). The eye keeps its iris size.
- Removed the Phi and Diamond shapes; added a Triangle.

## 1.10.0 (2026-12-10)

First published version.

- 23 ring shapes (circle, heart, star, snowflake, maple leaf, Φ, golden ratio, golden spin, square spin, eye,
  drop, flower, ripple, tree, spade, bauble, plus, bell, egg, diamond, hexagon, octagon, lens); the centre
  ring morphs into the shape.
- Free size (Size slider, 60-250 mm). The download zip holds the ornament and a twisting rod made for its
  exact hole spacing. Rod and mounting tabs are our own design (tools/make_rods.py, tools/make_tabs.py).
- Plain, picture (stripes, dots, text, your own picture) and fold-picture modes; default twist 340°.
- Shapes show at once at the starting size (ready-made layouts); other sizes are calculated in a few seconds.
- Optimised STL export, green terminal look, visitor counter.
- Published to GitHub Pages on every push: https://pdaa.github.io/spiral-ornament-maker/
