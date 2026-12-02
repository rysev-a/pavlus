# rubik

A Rubik's cube in pavlus, drawn twice on white: as a **diagram of circles** (the plain `canvas`
plugin) and in **3D** (the `canvas3d` plugin). On a wide screen they are side by side; on an upright
phone the circles are above, the cube is below, and both fit the screen with the buttons. Three
kinds of controls for the 3D cube, chosen with the buttons under it:

- **Drag** — a drag turns the view; layers turn with the buttons only
- **Swipe + beside** — a swipe on the cube turns the layer under the finger (middle slices too), a
  drag beside the cube turns the view; the one to use with a mouse
- **Swipe + 2 fingers** — a swipe turns a layer, two fingers turn the view (touch screens only)

On its own the app plays a film: a mixed cube is solved in 35 moves, then the solved cube turns
round once, and it starts over. Pause it, change its speed, or take the cube in hand: turn faces
with the buttons or swipes, look around, mix it (*Random*), undo, reset. *Play* starts the film
again.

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
app/app.ts      the component: messages (tick, play, speed, control, turn, scramble, undo, reset, mouse) -> effects
app/app.pavlus  the template: the canvases and the controls; it only reads
frontend/       the wiring: store, dom, time, canvas, canvas3d
tests/          the model, the drawings and the film, checked against what was measured in the GIF
```

The application is pure: a `tick` message from the canvas plugin's animation frames advances the
move in flight (or the rest between two moves of the film), and the answer is the new state plus
the drawings. The 3D projection lives in the plugin
([`framework/client/src/plugins/canvas3d`](../../framework/client/src/plugins/canvas3d)), so a
turning layer is nothing more than rotated polygons in the scene.

## The diagram of circles

Three families of three nested circles, one family per axis of the cube and one circle per layer.
A circle is the ring of 12 stickers that a turn of its layer carries around. Every sticker lies on
two rings — the two axes of its face — so its dot sits where two circles of different families
cross: 3 pairs of families × 9 pairs of circles × 2 crossings = 54 places. The circles never move;
the state of the cube is the colours on the places.

## The reference GIF

The film, the diagram and the look of the cube reproduce a reference animation: a GIF of 426 × 214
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

**The film.** The state of the cube was read off every frame — the colour at each of the 54 places
— and each change named: `L S L B D' F D' R F' R U B' L' S M' B' R' B M S' U' M U S U F M' U F' R U
F' R' U' M` solves the cube, then `y' y' y' y'` turns it round. The app goes through the same 40
states in the same order.

**What differs, on purpose.** The GIF shows 5 pictures of a move in 0.6 s. The app draws every
frame the screen has, takes 1.8 s for a move (three times slower, a soft start and landing) and
rests between moves; the speed buttons go from half that pace to three times it. And it is drawn
2.5 times bigger, 1065 × 535, with the same proportions.
