# rubik

A Rubik's cube in pavlus, drawn twice on white: as a **diagram of circles** (the plain `canvas`
plugin) and in **3D** (the `canvas3d` plugin). On a wide screen they are side by side; upright, the
circles are above and the cube below. *Random* and *Reset* are on top. The row at the bottom has
undo, the turn speed (a tap goes to the next: 1×, 2×, 3×, ½×) and three kinds of controls for the
3D cube:

- **drag** — a drag turns the view, and no layer
- **beside** — a swipe on the cube turns the layer under the finger (middle slices too), a drag
  beside the cube turns the view; a mouse starts with this one
- **fingers** — a swipe turns a layer, two fingers turn the view; a touch screen starts with this one

```sh
npm install            # from the workspace root
cd applications/rubik
npm run dev            # http://localhost:5191
npm test
```

```
app/cube.ts     the model: 54 stickers (cubie position + face normal); a move rotates its layers —
                a face (U D F B R L), a middle slice (M E S) or the whole cube (x y z)
app/scene.ts    the drawings: the 3D scene (polygons), the circles (canvas ops), pure
app/app.ts      the component: messages (tick, speed, control, scramble, undo, reset, mouse) -> effects
app/app.pavlus  the template: the canvases and the controls; it only reads
app/help/       the page help/: how the diagram is built and moves, step by step (in Russian)
frontend/       the wiring: store, dom, time, canvas, canvas3d
tests/          the app, the model and the drawings, checked against what was measured in the GIF
```

The application is pure: a `tick` message from the canvas plugin's animation frames advances the
move in flight, and the answer is the new state plus the drawings. The 3D projection lives in the plugin
([`framework/client/src/plugins/canvas3d`](../../framework/client/src/plugins/canvas3d)), so a
turning layer is nothing more than rotated polygons in the scene.

## The help page

`/help/` (the `?` button) explains the diagram and its motion step by step, in Russian: the centres,
the circles, the crossings, which dot is which sticker, the way of a dot and the easing. Four steps
are about the dots of the turning face, close up: they turn about the centre and slide along the ray
at once. Every step
plays, has a slider and shows its numbers live. [`app/help/steps.ts`](app/help/steps.ts) draws the
steps with the functions of `app/scene.ts` the cube itself is drawn with, so the page cannot tell
anything else than what the cube does.

## The diagram of circles

Three families of three nested circles, one family per axis of the cube and one circle per layer.
A circle is the ring of 12 stickers that a turn of its layer carries around. Every sticker lies on
two rings — the two axes of its face — so its dot sits where two circles of different families
cross: 3 pairs of families × 9 pairs of circles × 2 crossings = 54 places. The circles never move;
the state of the cube is the colours on the places.

## The reference GIF

The diagram, its motion and the look of the cube reproduce a reference animation: a GIF of 426 × 214
px, 250 frames at 10 fps. Everything below was measured in its frames; the numbers live in
`GIF` ([`app/scene.ts`](app/scene.ts)) and in [`tests/gif.fixture.ts`](tests/gif.fixture.ts), and
the tests hold the app to them.

**Geometry.** Take the step between two circles of a family as the unit (12.2 px in the GIF). The
three families sit **2.5** units from the middle of the diagram, at the corners of a triangle — the
y axis on top, z at the bottom left, x at the bottom right — and their circles have radii **3.5,
4.5 and 5.5**; the smallest belongs to the +1 layer. The face on the + side of an axis is the
cluster of 9 dots around that family's own centre (up, front and right: the three faces the 3D view
shows), the − face is the cluster on the far side. A dot has a radius of 0.38 unit. This puts all
54 dots within 0.35 px of where the GIF has them (0.16 px on average).

**Motion.** The circles stay; a move turns its dots about the centre of its family. Both the angle
and the distance from that centre go evenly from the old place to the new one. So a dot of a ring
keeps its distance and slides along its circle — all twelve the same way round, three short hops
between neighbouring faces and one long hop round the outside — and the nine dots of a turning face
swing round to each other's places. With this rule every moving dot lands on a pixel of its own
colour in all 181 in-between frames of the GIF.

**The cube.** The camera of the GIF, fitted to its pixels (6 of 12,647 off): yaw −0.688, pitch
0.507, 9.22 cubies away, focal length 281.76 px, looking at (310.48, 107.09) — the mirror image of
the diagram's middle (115.64, 107) in the frame. Stickers are whole squares with a thin dark edge
in six pure colours (yellow up, red down, magenta front, blue back, cyan right, green left). The
cube is hollow: while a layer turns you see the far stickers from behind through the gap.

**The moves.** The state of the cube was read off every frame — the colour at each of the 54 places
— and each change named: `L S L B D' F D' R F' R U B' L' S M' B' R' B M S' U' M U S U F M' U F' R U
F' R' U' M` solves the cube, then `y' y' y' y'` turns it round. The app does not play them; the tests
check that the model goes through the same 40 states.

**What differs, on purpose.** The GIF shows 5 pictures of a move in 0.6 s. The app takes the same
time at speed 1× but draws every frame the screen has, with a soft start and landing.
