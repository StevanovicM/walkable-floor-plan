---
name: walkable-floor-plan
description: Turns a floor plan (picture, PDF page, sketch or a list of room sizes) into a furnished 3D walkthrough of the home, true to the plan's measurements. The result is one HTML file that opens offline in any browser. You see the home from above, step into any room, walk around at eye level, open doors and look out of the windows. Takes minutes, because the agent only fills in one plan.json and bundled scripts check it, build the model, calculate the daylight, test-walk it and lay the result over the drawing to show that it matches. Use whenever someone shares a floor plan, apartment or house layout, or property brochure and wants it in 3D, wants to walk through it, see it furnished, get a virtual tour or a feeling for the room sizes, even if they only say "make this 3D" or "what would this flat look like". Not for films, several storeys in one model, or sloped ceilings.
license: MIT
compatibility: Node.js 18 or newer. Uses the Chrome, Edge or Chromium already on the computer to calculate light and take pictures, and downloads nothing. Without one the page still works, but calculates its light when it is first opened.
---

# Walkable floor plan

You read the drawing and write `plan.json`. The scripts do everything else, so write no 3D code, HTML, lighting or test scripts, and don't open the files in `engine/`: all you need is on this page. One careful pass through the steps is faster than many small ones.

`SKILL` below is the folder of this file. Work in the user's folder. Working pictures go into a `review` folder there, which can be deleted afterwards.

## Steps

1. **Look.** `node SKILL/scripts/walk.mjs look drawing.png` saves enlarged tiles with rulers that count the pixels of the original. View all of them at once. If the plan fills only part of the sheet, add `--crop left,top,right,bottom` straight away. Export a PDF page as PNG first. If the user sends several pictures, take the geometry from the one with measurements and only the style from the others; if they show different homes, say which one you built.
2. **Write `plan.json`** in one go: rooms, openings, furniture. The format is below.
3. **Check.** `node SKILL/scripts/walk.mjs check plan.json` takes a second. Every `FIX` line has to go. `LOOK` lines are things to decide: change them, or keep them on purpose.
4. **Build.** `node SKILL/scripts/walk.mjs build plan.json` takes 10 to 30 seconds (about 2 minutes without a graphics chip). It writes the page, named after the title (or give a name: `build plan.json tour.html`), and two pictures. View both:
   - `…-plan.jpg`, the model drawn over the drawing: blue walls must lie on the drawn walls, green openings on the drawn gaps, magenta door leaves on the drawn leaves, red outlines on the drawn furniture. The numbers along the edges are in the plan's units, so you can read corrections off it.
   - `…-rooms.jpg`, the start page and every room from inside: look for furniture that makes no sense, a blocked window, a bare room.

   It also measures every wall, door and window against the drawing. Where they disagree, a `LOOK` line gives the coordinates that are drawn. Where a number is printed the number wins, and on a small or crooked scan a few centimetres mean nothing. It prints the scale and the pixel of `[0, 0]` too, for turning pixels into plan coordinates.
5. **Correct** `plan.json` and build again. One round is normal, two are plenty. For a closer look at something: `node SKILL/scripts/walk.mjs view page.html 350,200,90 …` takes pictures from any spot (x, y, heading in degrees clockwise from up).
6. **Hand over** the HTML file as soon as the build prints `tested:`, the walls match and no picture shows a mistake. `tested:` means that the page has been opened offline without errors, walked from the front door into every room with its own controls, and that every door was opened by hand, so there is nothing left to try out. In a few lines, say
   - how to open it: double-click on a computer, Chrome on Android. iPhones and iPads don't run HTML files that are sent to them; for those, put the file on any web space and send the link.
   - how to walk: W A S D or arrow keys, the mouse looks, a click opens doors, O goes back to the overview. On a phone the left thumb walks, the right thumb looks, a tap opens doors.
   - what you took from the drawing and what you assumed: usually ceiling height, sill heights, the floor it is on, materials, extra furniture and the view, which is a stock photo.
   - what they should know: a door that hits a washing machine, 40 cm between bed and wardrobe, sizes that are before plaster. If the drawing contradicts itself, say so.

## Reading the drawing

- The origin is the inner top-left corner of the home, x runs right, y runs **down** the sheet. North, east, south and west always mean up, right, down and left on the sheet.
- Enter rooms by their inner wall faces. Walls are whatever is left between rooms, so you never enter one. A terrace or balcony ends at the inner side of its railing.
- Get coordinates by adding up printed numbers: room width + wall + next room. Measure pixels only for what isn't printed (door positions, furniture, often the thickness of walls), with a scale taken from a long printed dimension. A printed number beats a measured one, unless it plainly contradicts the drawing and its neighbours: then build what is drawn and tell the user.
- Numbers like 80/205 at a door are width/height. "p 90", "par 90" or "sill" at a window is the height of its sill. Without units, 3 digits are usually cm, 4 digits mm, decimals m.
- Copy each printed area into `area` and each printed "12'6 x 10'0" into `size`. The checker compares them with your outline, which finds most misread numbers. The same small percentage everywhere is only plaster. In a room with a slanted wall, measure the length that isn't printed and adjust it until the area fits.
- Columns and wall stubs that stick into a room go into its `minus`. An L-shaped room is two or three rects that touch.
- Rooms with no wall between them (open kitchen and living room) simply touch. They need no opening.
- Letters on a compass follow the language of the drawing: "S" is north (sever) on a Serbian plan, "O" is east on a German one and west on a French one.

## plan.json

```json
{
  "title": "Harbour Street 5", "subtitle": "3rd floor · 58 m²", "source": { "image": "drawing.png" },
  "units": "cm", "ceiling": 270, "outer": 36, "north": 0, "level": 9,
  "rooms": [
    { "id": 1, "name": "Hall", "type": "hall", "area": 5.09, "rects": [[0, 412, 410, 540]] },
    { "id": 2, "name": "Bedroom", "type": "bedroom", "area": 13.58, "rects": [[0, 0, 350, 400]] }
  ],
  "openings": [
    { "type": "entrance", "at": [-18, 476], "width": 100, "hinge": "N" },
    { "type": "door", "at": [290, 406], "width": 80, "into": 2, "hinge": "E" },
    { "type": "window", "at": [175, -18], "width": 180, "sill": 85, "head": 225 }
  ],
  "furniture": [
    { "item": "bed", "wall": [0, 190], "size": [160, 200] },
    { "item": "wardrobe", "wall": [[350, 40], [350, 240]] },
    { "item": "coats", "wall": [200, 540] }
  ]
}
```

**Top level**

| Field | Meaning |
|---|---|
| `units` | `cm` (default), `mm`, `m`, `in` or `ft`, for every length in the file, in all messages and pictures; the page shows m² or sq ft to match. Strings such as `"12'-6 1/2\""` work anywhere |
| `ceiling` | room height, 260 cm if left out |
| `outer` | thickness of the outer walls, 30 cm if left out. If it differs: `{"N": 25, "E": 30, "S": 25, "W": 25}` |
| `outline` | instead of `outer`, for homes with slanted outer walls or a wall that changes thickness halfway: the corners of the building's outside face, terraces left out |
| `north` | where north is on the sheet, in degrees clockwise from up. Leave it out if the drawing doesn't say. South of the equator add `"hemisphere": "south"`, where the sun stands in the north |
| `level` | how high this floor is above the ground outside, always in metres: 0.5 on the ground floor, 3 one floor up (default), 6, 9 … (a "4th floor" is 9 in the US and 12 in Europe) |
| `view` | what lies outside, a photo: `garden` (default: lawn, hedges, a pool, houses behind) or `street` (trees, parked cars, apartment blocks) |
| `source` | `image`, the drawing, relative to `plan.json`, and `crop` `[left, top, right, bottom]` in pixels if the sheet holds more than this one plan. It is used for the comparison and never put into the page |
| `colors` | recolours materials everywhere. In the light colours look a little stronger than on paper, so choose muted ones: `{"planks": "#6b4a33", "wood": "#8a6248"}`. Floors `herringbone` `planks` `tile` `carpet`; `wood` (furniture, wall cupboards), `fronts` (kitchen, TV unit, chests), `stone` (worktops), `white` (wardrobes, inner doors), `wall` `walltile` `entry` `frame` `sofa` `bed` `duvet` `throw` `cushion` `curtain` `rug` |
| `lang` | language of the page if it isn't English, such as `de`. `check` then prints the page's own texts for you to translate into one more field here, `ui`. Translate room names too |

**Rooms**: `id` as printed, `name` in the user's language, `type`, and `rects` `[[left, top, right, bottom], …]`, or `poly` `[[x, y], …]` for slanted walls. Optional: `minus` (rects cut out), `area`, `size`, `note` (a second name, such as the printed one, shown while walking), `floor` (`herringbone`, `planks`, `tile`, `carpet`, or in a colour: `"planks:#6b4a33"`), `wall` (`walltile` or a colour such as `#dfe5dc`), `start` `[x, y, heading]` (where you land in this room; the default is the spot with the best view).
Types: `living` `dining` `bedroom` `office` `room` `hall` `kitchen` `bath` `wc` `laundry` `storage` (also closets, however shallow) `terrace` (also a porch) `balcony`. The type decides floor, walls and lamps. Terraces and balconies get a railing wherever the building doesn't close them off, but not at ground level (`level` below 1); `"railing": true` or `false` overrules that, and `"roof": true` covers them.

**Openings**: `at` is any point inside the wall, in the middle of the opening. `width`, and for the height of the top edge above the floor `head` (default: doors 205, glass and windows 220 cm). Windows also have a `sill` (90) and can say how many `panes`.
Types: `door`, `entrance` (front door, the walk starts here; it can be opened if a porch or another room lies before it), `glass` (glazed door), `sliding` (glazed, two panels), `window`, `gap` (no door). `door`, `glass` and `entrance` need `hinge`, the side of the opening the hinges are on: `N`, `E`, `S` or `W`; `door` and `glass` also `into`, the id of the room the leaf swings into. If the drawing shows no leaf, leave both out. Doors wider than 115 cm get two leaves.

**Furniture** is placed in one of two ways:
- `"wall": [x, y]`, the point on the wall behind the middle of its back. It then faces the room by itself. This is right too for a piece that is drawn a few cm off its wall. `"wall": [[x, y], [x, y]]` is the stretch of wall it fills, which also sets the width.
- `"center": [x, y], "faces": "W"` for pieces that stand free. `faces` is where its front looks: a sofa faces the television. Degrees clockwise from up also work; `S` if left out.

`size` is `[width, depth, height]` as you stand in front of the piece, and you can leave off the end. `depth` or `height` alone also work. Beds, seats, kitchens and bathroom pieces have a fixed height. `z` lifts a piece off the floor. `color` recolours a single piece: for green kitchen cabinets, give one to `kitchen` and `island`.

| Item | Default size in cm | Extras |
|---|---|---|
| `bed` | 160 × 200 | night stands come by themselves; `"nightstands": false` |
| `wardrobe` `chest` `bookcase` `shelves` | 150×60, 120×45×80, 80×32×200, 100×40×215 | `chest`: `"tv": 110` hangs a television that wide above it |
| `rail` | 120 × 55 | hanging clothes under a shelf, for a walk-in closet |
| `desk` | 120 × 60 | with office chair; `"chair": false` |
| `sofa` | 220 × 90 | corner sofa: size of the main part, plus `"chaise": [x, y]`, the middle of the far end of its long part |
| `armchair` `coffee-table` `rug` `mat` | 80×82, 70×70, 160×230, 75×48 | `coffee-table`: `"round": true` |
| `tv` | 160 × 40 | low unit with a television on the wall behind it |
| `dining` | 160 × 90 | `"chairs": {"N": 2, "S": 2}` as drawn, by side of the sheet, or just `4`, long sides first; `"round": true`. Also right for a balcony |
| `chair` `stool` `office-chair` | 44×46, 38×38, 58×58 | single ones; they may stand partly under a table |
| `kitchen` | 240 × 60 | one per straight run, corners included in only one of them. `"sink": [x, y]` and `"hob": [x, y]` put them in; the oven is under the hob. Wall cupboards are wood, or like the fronts if you give a `color`; `"upper": "#…"` colours them, `"upper": false` leaves them out |
| `island` | 180 × 90 | `sink`, `hob`, `"stools": 3` on the side it `faces` |
| `fridge` `washer` | 60×62×201, 60×60 | `washer`: `"stack": true` puts a dryer on top |
| `basin` | 80 × 46 | with cupboard, mirror and light |
| `wc` `bathtub` | 37×54, 170×75 | |
| `shower` | 90 × 90 | the wall is where the shower head is; glass appears on the open sides |
| `fireplace` | 150 × 40 × 115 | surround with a mantelpiece |
| `stairs` | 90 × 300, up to the ceiling | a straight flight, `faces` the side you step on from. With a turn: a flight up to the landing (give its height), a `box` as the landing, and a second flight with `"z"`, the height it starts at |
| `plant` | 45 × 45 × 130 | |
| `picture` `mirror` `coats` `towels` | 70×50, 60×150, 76, 50 | on a wall; `size` is `[width, height]` |
| `box` | 60 × 60 × 100 | anything else: a boiler, a shaft, a counter |

Place every piece the drawing shows where it shows it, at the size it is drawn. Furnish what the drawing leaves empty the way people live: a bed can be walked around, wardrobes stay clear of windows and door swings, a sofa faces the television. A few pictures, a rug and a plant make rooms look lived in. Curtains, lamps, skirting boards, taps, dishes and books come by themselves.

## Limits

One storey, flat ceiling, straight walls (slanted is fine, curved is not). Stairs can be looked at, not climbed. For a home on two floors build one page per floor. Room sizes are as exact as the numbers on the drawing, which is not a survey: tell people to measure on site before they order furniture.
