# Walkable floor plan

**An agent skill that turns a floor plan into a home you can walk through, in minutes.**

![Walking through a flat that was built from its drawing](docs/walk.webp)

**[Walk through the demo](https://stevanovicm.github.io/walkable-floor-plan/)** (an invented flat, built from [this drawing](evals/drawings/flat.png))

Give your coding agent a picture of a floor plan and say *"make this 3D so I can walk through it"*. You get one HTML file. Double-click it and you see the furnished home from above, step into any room, walk around at eye level, open the doors and look out of the windows. It works without internet, and whoever you send it to needs to install nothing.

![The drawing, the model laid over it, and the finished page](docs/steps.jpg)

## Install

With the [GitHub CLI](https://cli.github.com/), for GitHub Copilot, Claude Code, Cursor, Codex, Gemini CLI and [many more](https://cli.github.com/manual/gh_skill_install):

```
gh skill install StevanovicM/walkable-floor-plan walkable-floor-plan --scope user
```

Or with [skills.sh](https://skills.sh): `npx skills add StevanovicM/walkable-floor-plan`. Or copy the folder `skills/walkable-floor-plan` to where your agent keeps its skills.

It needs Node.js 18 or newer, and uses the Chrome, Edge or Chromium you already have. There are no packages to install, no Blender and no API keys. The scripts send nothing anywhere; only the agent you give the drawing to gets to see it.

## Use

Attach a floor plan and ask for what you want:

> we're thinking about buying this flat, can you make it 3d so we can walk around in it before the viewing?

> Here's the floorplan for unit 4B. I want to see what it'd feel like inside, furnished. 9 ft ceilings, darker wood, sage green kitchen cabinets.

> Kannst du aus dem Grundriss einen 3D-Rundgang machen, den ich meinen Eltern schicken kann? Bitte alles auf Deutsch.

It reads metric and imperial plans, slanted walls, terraces, porches and balconies, and places the furniture that is drawn. What the drawing leaves open, it furnishes sensibly. The page can speak any language.

## Why it is fast, and true to the plan

The agent does only what it is good at: it reads the drawing and writes a small [`plan.json`](evals/truth/flat.json). Bundled scripts do the rest, the same way every time:

1. **Check** the plan in a second: overlapping rooms, doors outside walls, furniture in the way, rooms you can't reach, areas that don't match the printed ones.
2. **Build** the model, and **trace the light** on the graphics chip: sun, sky and lamps, with light bouncing from surface to surface. That takes 5 to 15 seconds.
3. **Test-walk** the page with its own controls, from the front door into every room and through every door.
4. **Lay the model over the drawing** and measure every wall, door and window against it. The agent gets a list such as `room 3: its E wall is drawn at x = 560, the plan has 565`.

## How well it works

Six floor plans, each given to a fresh agent that knew only this skill and the drawing. The time runs from the request to the finished page. Two to four agents worked at once on one Windows PC with a Radeon RX 5700 XT.

| Drawing | Time | Rooms | Doors and windows | Drawn furniture |
|---|---|---|---|---|
| Attic studio with a slanted wall, page in German | 4½ min | 4 of 4 | 7 of 7 | 11 of 11 |
| Flat with 8 rooms, metric | 6 min | 8 of 8 | 13 of 13 | 19 of 19 |
| One-bedroom unit, feet and inches | 7 min | 7 of 7 | 10 of 10 | 14 of 14 |
| A developer's real sales sheet with 9 rooms, in Serbian | 7½ min | 9 of 9 | 10 of 10 | 24 of 24 |
| [Bungalow with stairs and a porch](https://commons.wikimedia.org/wiki/File:2_bhk_Bungalow_floor_plan.jpg), from Wikimedia Commons | 9½ min | | not scored | |
| [1930s state house](https://commons.wikimedia.org/wiki/File:1930s_state_house.jpg) with 19 rooms, a scan 512 pixels wide | 13½ min | | not scored | |

A room counts if every corner is within 6 cm of the right place, a door or window if it is within 12 cm, has the right width and swings the right way, and furniture if it is within 30 cm. The first four ran on a slightly earlier version than the last two.

The skill is tested on Windows with a graphics chip, and on Windows, Linux and macOS without one (GitHub's test machines). The finished pages were also tried in Firefox, in the browser engine of Safari and on a simulated phone. A real Mac, iPhone or Android phone has not been tried yet: reports are welcome.

## Limits

- One storey per page, flat ceilings, straight walls (slanted is fine, curved is not). Stairs can be looked at, not climbed.
- The model is as exact as the numbers on the drawing. Measure on site before you order furniture.
- iPhones and iPads don't run HTML files that are sent to them. Put the page on any web space and open the link; computers and Android open the file itself.
- Without a graphics chip, calculating the light takes about two minutes instead of seconds.

## Working on it

```
node tools/test.mjs                                        everything, in about a minute
node tools/score.mjs evals/truth/flat.json their.json      how close an agent came to the right answer
node tools/draw-plan.mjs evals/truth/flat.json out.png     draws an invented home as an architect's sheet
```

`evals/` holds three invented homes with their drawings, so the skill can be tested on plans nobody holds rights to. Set `WALK_SOFTWARE=1` to try it without a graphics chip and `CHROME_PATH` to choose a browser.

## Licence

[MIT](LICENSE). The pages contain [three.js](https://threejs.org) (MIT) and scans of wood, stone, fabric and two outdoor panoramas from [Poly Haven](https://polyhaven.com) (CC0), so you can use what you make for anything, commercially too.
