# Drone Academy: design plan

An indoor FPV simulator inside a school building. You walk in first person, pick up missions, and fly a drone inside the rooms, hallways, lobby and fields. It is a new mode next to the existing Skyline city sim, in the same repo.

Status: plan only. No code yet. The building model has not arrived, so everything here works on a placeholder building first.

## Decisions so far

- **Platform:** web (three.js + Rapier, like Skyline). Unity maybe later.
- **Input:** keyboard first. Any gamepad or RC transmitter (Xbox, PlayStation, radio in USB joystick mode) through an on-screen calibration step.
- **Mission 11:** search and rescue in a dark room, using the drone's light.
- **Home room:** to be chosen once the model arrives.
- **Devices:** both PC and Meta Quest VR, from the start of the design (Skyline already runs on both).
- **Model:** from Carmel's teacher, OK to use. Carmel named it "apex g149"; the file is not in the repo yet.
- **Floors:** 0 = lobby only; 1 = one open, window-walled room, rest like the lobby; 2 and 3 = rooms and hallways.
- **Learning room:** teaches how to fly the drone.

## Reuse from Skyline (already in this repo)

The repo is already a working FPV sim, so the Academy does not start from zero.

| Skyline module | Reuse in Academy |
|---|---|
| `flight.ts` (flight model, assisted + acro) | Drone physics as is. Turn off city-only parts: GPS return-home, 120 m ceiling, geofence |
| `input.ts` (keyboard, gamepad, Quest) | Base for input. Add calibration so non-standard controllers work |
| `drones.ts`, `audio.ts`, `settings.ts` | As is. Add one small indoor drone (65 mm "whoop" class) |
| `missions.ts` (`Mission` base, Gate run, Photo hunt) | Base class for room missions. Rings and photo missions start from these |
| `hud.ts`, `goggles.ts` | FPV flight HUD |

Rule: the city sim keeps working. The Academy gets its own entry page (`academy.html`), and shared files only get optional switches, never behaviour changes for the city.

## How a session flows

1. **Spawn** in the home room, on foot, first person.
2. **Whiteboard screen** (main lobby UI): time and date top left, building map (top view, floor tabs; 3D later), profile (missions done, scores, current task, "drone needs a fix" notes). Click a room entrance on the map to teleport there.
3. **Walk out** to the hallway. Walking HUD shows time, drone in your bag, current floor.
4. **Navigate** by floor arrows and signs. Stairs signs show what is on each floor. Elevator later.
5. **At a room:** a standing kiosk screen shows the mission. Open the door; a short cutscene shows your avatar (with backpack) drawn into the room.
6. **Inside:** the mission is on the room's whiteboard too. Press Start flying: cutscene of the avatar unpacking and setting up the drone, then a smooth transition into the drone's FPV view.
7. **Fly the mission**, results, back to walking.

Free fly zones: the lobby (floor 0) and the grass fields outside.

## Architecture

One state machine drives the app. Each state owns its camera and input.

| State | What you control | Camera |
|---|---|---|
| `walk` | Walker (WASD + mouse, or sticks) | Eyes of the avatar |
| `ui` | Whiteboard / kiosk / keyboard / map | Locked on the screen |
| `cutscene` | Nothing (skip with any key) | Scripted, third person allowed |
| `fly` | Drone (flight model + Rapier) | Drone FPV |
| `build` / `code` | Non-flying missions 9 and 10 | Workbench view |

Building data comes from a **manifest** (`building.json`): floors and their heights, rooms (id, floor, bounds, door, kiosk, whiteboard, spawn point, mission id), stairs, elevator, free-fly zones, home spawn. Code only reads the manifest, so the placeholder and the real model are swappable.

Colliders: Rapier trimesh from a simplified collision copy of the model (walls, floors, furniture), not from the full visual mesh. Doors are separate bodies so they can open.

Screens (whiteboard, kiosk, HUD, keyboard) are canvas textures on 3D planes, so they work the same on PC and later in VR.

## File layout (planned)

```
academy.html                 entry page
src/academy/
  main.ts                    boot, state machine, frame loop
  building/
    manifest.ts              types for building.json
    placeholder.ts           generates a box building from a manifest
    loader.ts                loads building.glb + collision mesh
  walker.ts                  first-person walking, stairs, doors
  fly.ts                     wraps flight.ts indoors (no GPS, no geofence)
  input/calibration.ts       "move this stick / press this button" wizard
  ui/
    whiteboard.ts            main screen: clock, map, profile
    map.ts                   top-view map, click to teleport
    kiosk.ts                 room mission screen
    walkHud.ts               time, drone in bag, floor
    keyboard.ts              on-screen keyboard
  nav/
    arrows.ts  signs.ts  elevator.ts
  missions/
    base.ts  rings.ts  ...   one file per mission
  anim/
    avatar.ts                low-poly faceted figure + backpack
    cutscenes.ts             door, unpack, FPV transition
  profile.ts                 progress saved in the browser
public/assets/building.glb   (when it arrives)
tools/building/inspect.mjs   dumps the model: nodes, sizes, floors
docs/academy-plan.md         this file
```

## Controller calibration

- First run (and from Settings): "Move the throttle stick up", "Move yaw right", "Press the button you want for Arm", and so on.
- Saves a mapping per controller id (axis index, direction, centre, range; button index). Works for Xbox, PlayStation, and RC radios that show up as a USB joystick.
- Keyboard always works as fallback.
- Note: RC radios often use a different axis order and a throttle that does not spring back to centre, so calibration also asks "is this throttle self-centring?".

## Stages

Each stage ends with something you can open and try. A stage only starts after you approve the one before.

### Stage 1: Prototype (needs your OK before anything else)
Placeholder building: home room, a hallway, the floor 0 lobby, one mission room (Rings).
- Spawn in the home room; walk with keyboard or gamepad; collide with walls.
- Whiteboard screen with live time and date and a simple top map. Clicking the room's entrance on the map teleports you there.
- Walking HUD: time, drone in bag, floor.
- Kiosk at the room door; door opens (no cutscene yet, just a fade).
- Start flying: fade into drone FPV. Indoor flight with collisions, crash and reset.
- Rings mission works end to end with a result screen. Exit returns you to walking.
- Calibration wizard works with keyboard and at least one gamepad.
- Runs on PC and in the Quest browser (VR: walk by teleport, fly in FPV goggles view).
- City sim still works unchanged.

### Stage 2: Real building
- `inspect.mjs` reads your model; I build `building.json` from it (with your help naming rooms).
- Swap placeholder for the real model; collision copy; all 4 floors.
- Hallway arrows, floor signs at stairs, teleport to all 11 room entrances.
- Free fly in the lobby and the grass fields.

### Stage 3: Room framework + first missions
- Kiosk, whiteboard mission, profile and progress saving.
- Missions that reuse Skyline code first: Rings, Impressive shot (photo), Trivia (fly to the answer), Lasers.

### Stage 4: More missions
- Fast delivery between rooms (flying through the hallways).
- Search and rescue (dark room, drone light).
- Learning room.

### Stage 5: Manipulator missions
- Arm on the drone: pick up and place.
- Build something with the drone (stack parts to a blueprint).

### Stage 6: Non-flying missions
- Build a drone from parts on a workbench (frame, motors, ESC, flight controller, props, battery; wrong orientation or missing part fails the check).
- Code a drone: blocks editor and text mode, run the program on a simulated drone.
- On-screen keyboard used by these and by the trivia room.

### Stage 7: Animations and polish
- Low-poly faceted avatar with backpack (our own design).
- Door "drawn in" cutscene, unpack and setup cutscene, FPV transition effect.
- Elevator with floor buttons and moving car.

### Stage 8: Quest VR polish
VR is required, so every stage is built to run on Quest too (screens as 3D canvas panels, no mouse-only controls). This stage is the comfort and performance pass:
- Walking in VR: teleport by default, smooth walking as an option (smooth walking makes many people sick).
- Cutscenes in VR: fade and short shots, no camera moves that fight the player's head.
- Performance on Quest 3S: the building at 72 fps, same graphics presets as Skyline.

## The 11 rooms

| # | Mission | Reuses | Notes |
|---|---|---|---|
| 1 | Avoid lasers | new | Laser beams as thin trigger boxes; some move |
| 2 | Arm: pick and place | new | Sort objects into bins |
| 3 | Build with the drone | new | Stack blocks to match a blueprint |
| 4 | Fast delivery between rooms | Gate run timer | Flies through hallways, so hallways must be flyable |
| 5 | Impressive shot | Photo hunt | Framing + steadiness score |
| 6 | Learning room: how to fly | new | Step-by-step flight school: hover, up/down, yaw, forward, turns, landing on a pad. Each step unlocks the next; it also teaches the controller you calibrated |
| 7 | Trivia: fly to the answer | new | Answers on walls or gates |
| 8 | Fly through rings | Gate run | Prototype mission |
| 9 | Build a drone (no flying) | new | Workbench |
| 10 | Code a drone (no flying) | new | Blocks + text |
| 11 | Search and rescue | new | Dark room, drone light, find the "victim" |

## Where I disagree or see risk

- **Missions 2 and 3 overlap.** Both are "arm + objects". My proposal: 2 = pick and place (sorting), 3 = build a structure to a blueprint. If you have a different idea for 3, tell me.
- **"All in FPV" vs. the door cutscene.** Seeing your own avatar pulled into the room is a third-person shot. Fine as a short cutscene, but it breaks FPV for 2 to 3 seconds. Keep it skippable.
- **Indoor flying is hard.** The Skyline drones are tuned for outdoors. Indoors, a small whoop drone is realistic and much more forgiving. I'd add one and make it the default inside.
- **The model will need cleanup.** Most building models are not ready for physics: thin walls, missing floors under stairs, huge polygon counts. Expect a pass in Blender or a script.
- **Missions 9 and 10 are the biggest pieces of work** and not flying at all. That's why they sit in Stage 6.
- **Scope.** This is a big project. The stage gates are there so you see progress often and can change direction early.

## Open questions

1. **The "apex g149" model:** I can't find it in the repo or the project files. Please upload it here or push it to the repo (GLB/glTF best; FBX, OBJ or .blend also fine).
2. **Room names:** can you name the rooms in the model (e.g. `Room_01`, `Door_01`, `Stairs_A`)? Or I'll name them and you check.
3. **Keyboard:** do you mean an on-screen 3D keyboard in the world (for trivia and code), a physical keyboard, or both?
4. **Code mission:** which language for text mode? JavaScript, Python-like, or blocks only?
5. **"Something to fix with the drone":** should broken parts affect flight (e.g. bent prop = vibration) until you fix them?
6. **Who plays:** just you, or your whole class? If the class, should progress be shared (a leaderboard)?
