# Drone Academy: building files

`academy.html` opens the real school: `building-school.json` + `models/school.glb.pack` (a .glb with gzip around it), built from the two Matterport scans by
`python3 tools/academy/school/build.py` (measurements: `tools/academy/school/MEASURED.md`). Do not edit those two by hand.
The ring courses are in `tools/academy/school/courses.py`. `node tools/academy/test/rooms.mjs` (with `npm run dev -- --port 5199` running)
walks into every room, flies every course and tries every door.

`academy.html?building=placeholder` opens the older placeholder school, which is generated from `building.json`. The rest of this
page is about that file and about trying other models.

## Three ways to bring the model in

1. **Try it in the browser (nothing to commit).** In the Academy open the tablet (M) › **Building** › *Load a .glb from this computer*.
   Pick the scale (the dialog guesses centimetres or metres), and the page reloads inside the model. You can walk it and fly
   from anywhere (E › *Fly from here*). This stays in that browser only; *Back to the placeholder* undoes it.
2. **Set it for everyone (the real slot).** Copy the file to `public/academy/models/` and set in `building.json`:
   ```json
   "model": { "url": "academy/models/apex-g149.glb", "scale": 1, "position": [0, 0, 0], "rotationY": 0 }
   ```
   `scale` = metres per model unit (0.01 for centimetres). `position` moves it after scaling, `rotationY` turns it (radians).
   If the file is missing or broken, the Academy says so on the start screen and falls back to the placeholder.
3. **Check the file first:** `node tools/academy/inspect.mjs path/to/model.glb` prints size, unit guess, triangle count,
   compression, collision meshes and the node names that look like rooms, doors or stairs.

## What I need from the model file

| | Needed | Why |
|---|---|---|
| Format | `.glb` (best) or `.gltf`. FBX, OBJ or `.blend` are fine too: I convert them | The web loader reads glTF |
| Scale | Real size. Tell me the units if you know them (cm, m) | Walking speed, door widths and stairs depend on it |
| Up axis | Y up (Blender's glTF export does this) | Otherwise the building lies on its side |
| Floors | Every floor is a solid surface, also under stairs and landings | You walk and land on them |
| Walls | Walls with thickness, rooms closed except for doorways | The drone and the walker collide with them |
| Doors | Doorways at least 0.9 m wide. Door leaves as separate objects, ideally named `Door_...` | Doors will open later; a door glued into the wall blocks the room |
| Stairs | Real steps (up to ~0.3 m each) or a ramp | The walker climbs steps automatically |
| Names (helps a lot) | Rooms, stairs and floors named, e.g. `Floor_2/Room_07`, `Stairs_A`, `Elevator` | I use them to write the room list |
| Size for Quest | Under ~300 000 triangles, textures up to 2048 px, embedded in the `.glb` | Quest 3S must hold 72 fps |
| Collision (optional) | Simple boxes named `COL_...` for walls, floors and stairs | If they exist, only they are used for physics: much faster than the full model |

## Other buildings to try: `?building=<name>`

`academy.html?building=<name>` loads `public/academy/building-<name>.json` instead of `building.json`, so a second
model can be tried without touching the main one.

- `?building=ron-vardi`: `RON Vardi.3ds` (uploaded 2026-12-14). A drone photo scan of the school from **outside
  only**: no floors, rooms or stairs inside, and its texture file (`RON Vardi.10`) was not uploaded, so it is grey.
  Converted Z-up → Y-up, 1.89 M → 245k triangles, plus a 56k-triangle `COL_site` collision mesh (2.3 MB, meshopt).
  Walk the grounds and press E anywhere to fly. Past the edge of the scan there is nothing, so you fall and start again.
  The full-detail conversion (57 MB) is kept outside git; the original .3ds is untouched.

## After the model is in (Stage 2, needs Carmel's OK)

`building.json` gets rewritten for the real building: floor heights, every room (bounds, door, spawn, whiteboard,
mission pad), stairs, signs, free-fly zones and the home room. The code does not change: it only reads this file.

## building.json reference

| Field | Meaning |
|---|---|
| `model` | `null` = placeholder, or `{ url, scale, position, rotationY }` |
| `floors` | `{ id, name, y }`, y = floor height in metres |
| `footprint`, `roofY` | Outline `[x0, z0, x1, z1]` and roof height (placeholder only) |
| `home` | Space id where you start |
| `spaces` | Rooms and halls: `id, name, kind ("room" / "hall"), floor, bounds [x0, z0, x1, z1]`, `door {x, z, width}`, `spawn {x, z, yaw}`, optional `pad {x, z}` (launch pad), `whiteboard {x, y, z, yaw, width}`, `mission`, `rings [{x, z, h}]` (without `r` they take the player's ring size), `lasers [{x, z}]`, `trivia [{x, z, h}]` (three rings), `rescue [{x, z, yaw}]` (places to sit), `code [{x, z, yaw}, {x, z}]` (where a program starts, then the computer you use), `bench [{x, z, yaw}]` (the middle of the workbench table), `learn [{x, z, h}]` (balls of the free part of the lesson), `shot [{x, z}]` (the statue), `delivery [room ids]`, `sort [{x, z}]` (three boxes, then blocks), `build [{x, z}]` (the site, then five blocks), `screen`, `freeFly` |
| `stairs` | `{ id, name, from, to, bounds, up }` (`up` = north / south / east / west) |
| `doors` | Door leaves that open: `room`, `node` (the leaf in the model, drawn open), `hinge [x, z]`, `along` (hinge to handle when shut), `open` (radians), `w`, `h` |
| `shut` | Doors that stay shut because the room was not scanned: `name, x, y, z, yaw, w, h`. The game hangs a sign on them |
| `lifts` | Standing place in front of each elevator door: `floor, x, z, yaw`, and its `screen` |
| `stairs[].path` | Where you walk on the stairs, bottom to top. The floor arrows use it |
| `railings`, `signs` | Placeholder decoration |

Units are metres. North is −Z. `yaw` is the direction you face: 0 = north, 1.5708 = west, 3.1416 = south.
