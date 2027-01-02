# Upsyfly

FPV drone simulator for **Meta Quest 3 / 3S** (WebXR) and **PC**, built with three.js and Rapier physics.

## Real cities

Paris, London, Rome, Berlin, Washington, Tokyo, Cairo, Nairobi, Brasília and Thimphu, for the drones and for the airplane. Pick one with **Change city** in the hangar, **City** in the airplane menu, or a link such as `#city=paris`.

- Streets, building outlines, rivers, parks and hills are real: 5 x 5 km each. The inner 1.4 km is detailed and solid, all missions work there. The drone ceiling is 350 m in these cities.
- Many building heights are estimated from floors, satellite data or neighbours. Facades are generic. This is not Google Earth.
- The airfield, the mountains and the outskirts beyond 2.5 km in the airplane world are invented.
- Data (c) OpenStreetMap contributors and Overture Maps Foundation. The city files are under ODbL 1.0: `public/cities/CREDITS.txt`. How they are made: `tools/cities`.

## Fly it

Open **https://upsyfly.pages.dev** in the Quest browser, on a phone or on a PC. The app detects the device:

- **Quest:** pick a drone, press **Enter VR**. You get a fixed FPV goggles screen in front of you. Squeeze both grips to recenter it.
- **Laptop / PC:** the home screen opens by itself: the drone, one big **Fly** button, and **Learn**, **Friends**, **Missions**. **Enter** flies. Everything else is in **Menu**. Plug in a gamepad any time; it switches automatically.

| Action | Keyboard | Gamepad | Quest |
|---|---|---|---|
| Throttle / yaw (Mode 2) | W S / A D | left stick | left stick |
| Pitch / roll | arrow keys | right stick | right stick |
| Take off · land · reset | Enter | A | A |
| Return to home | H | B | B |
| Flight mode | M | X | X |
| Camera tilt | R / F | LB / RB | grip L / R |
| Pause menu (resume · respawn · restart · exit) | Esc / P | Start | left stick click |

## Three modes

| Mode | What you get | Page |
| --- | --- | --- |
| **Regular** | Drones and the airplane on a laptop or phone screen | `/` and `plane.html` |
| **Quest regular** | Drones in the headset: VR hangar, goggles, 360 view, flight desk | `/?mode=quest` |
| **Quest main** | The airplane from inside a real cabin, with your own arms | `plane.html?mode=quest` |

The cards on every start page switch between them. A Quest browser gets the Quest modes by itself. Entering VR from the airplane always puts you in the same cabin.

**In the cabin:** take the big POWER lever on the centre pedestal with your right hand. Forward gives power and climbs, back comes down. Hold the yoke with the left hand: pull, push and turn. Mixture, flaps, trim wheel, key and all switches work by hand. In Easy flying the lever also moves the nose a little, so it alone is enough to change height.

**Arms** (`src/hands.ts`): rigged hands that close around what they hold, a sleeve with a bending elbow, and a watch with your local time. Hand models from [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles), MIT licence, in `src/assets/hand-LICENSE.md`.

**Trees, cars, people** (`src/foliage.ts`, `src/kit.ts`): leaf clusters around a lumpy core, with fewer leaves on Quest and plain crowns far away. Parked and moving cars share one model. Leaves are only picture; the core of a crown is solid.

## Flight desk (`vr.html`)

A control room around you, made for Quest controllers. Also works with a mouse, a finger, a gamepad or the keyboard.

- **Lever, left hand.** Hold it with grip or trigger. Pull up to climb, push down to descend, let go to hover. From the ground, pulling it up takes off. You feel a click at every step and a stronger one at the middle.
- **Stick, right hand.** Tilt to move, twist to turn.
- **Four buttons** to push with a finger: take off / land, home, flight mode, menu.
- **Live map** on the desk: real building heights around you, your drone at its real height, the way home and the next target.
- The room never moves, only the picture on the screen. That keeps it comfortable. Press both grips away from the controls to put the desk in front of you again.
- Every mission can be flown here: in the VR hangar choose View, Desk.

## On a phone

Open the same link on a phone or tablet. Nothing to install.

- **Drones:** left thumb climbs, descends and turns; right thumb moves. The sticks appear where your thumbs land. Buttons: Take off / Land, Home, flight mode, view, camera tilt, pause.
- **Airplane:** left slider is the throttle and stays where you leave it; right thumb is the yoke. Flaps, brake and view are buttons. Cockpit switches work with a tap.
- Sideways gives the wider view, upright works too. On Android the flight goes full screen by itself. On an iPhone use Share, Add to Home Screen, and start it from that icon.
- Starts on Medium graphics and lowers them if the phone cannot keep up. A call or another app pauses the flight. The screen stays on while you fly.
- A Bluetooth controller takes over when you move it; touch the screen to get the thumb sticks back.
- Code: `src/touch.ts` (sticks, buttons, sheets), `src/touch.css`, `drawTouchHud` in `src/hud.ts`. The Drone Academy uses the same sticks, see below.

## Upsyfly Pilot (airplane, `plane.html`)

Sit in a working light-aircraft cockpit: open **Fly a plane** in the menu. The drone simulator is untouched by it.

- **Starts:** first take-off (guided), landing (scored), over the city, cold and dark (start the engine yourself). Day, evening or night; calm, 8 or 16 knots of wind.
- **Laptop:** arrows = yoke (down pulls), W/S throttle, A/D pedals, Space brakes, F/V flaps, T/G trim, B parking brake, C outside view, Y mouse yoke, Esc menu. Every knob and switch also works with the mouse.
- **Flying help** (menu › Flying): **Easy** (default) holds the nose and bank where you leave them, steers the take-off run, releases the parking brake, prevents stalls, and lines you up and holds speed for landing until you take over. **Realistic** connects your hands straight to the controls; **Realistic + pedals** also removes the automatic rudder. *Up arrow, stick forward* flips the pitch direction.
- **Controllers** (menu › Controller, also in the drone hangar): Xbox / PlayStation, RC radio in USB joystick mode (AETR or TAER order), or any other controller with step-by-step calibration. Live stick view, reverse per stick. Saved per controller in the browser and shared with the drones and the Drone Academy. Pad in the airplane: right stick = yoke, left stick = throttle and pedals, RT / LT throttle, LB / RB flaps, D-pad trim, A brakes, B parking brake, Y view, Start menu.
- **Quest:** hold **grip** near the yoke, throttle, mixture, flaps or trim and move it by hand; **trigger** for switches. Sticks work as a fallback: right = yoke, left = throttle and pedals. A/B flaps, X parking brake, Y menu, left trigger brakes, right or left stick click recentres.
- **Four aircraft**, chosen in the menu. The first two: the light **Skylark 180** (126 knots) and the **Skyliner 70**, a twin-engine passenger jet (330 knots, 72 people, longer runway). All four load at the start, and changing never loads the page again (`sit()` in `main.ts`). On a phone only the one you sit in stays on the graphics card (`rest()`); after a crash for lack of memory the others are built when you pick them. The jet has its own physics (`jet.ts`), a flight computer (`jetfly.ts`) and a cockpit and cabin (`jetmodel.ts`). `C` also shows the cabin.
- **Skins** (`skin.ts`): one generated sheet of panel joints, rivets and dirt for all aircraft, plus corner shade worked out once while loading.
- **Fighter Skyblade 16** (`fighter.ts`, `fightermodel.ts`, `fightercourse.ts`): afterburner, 9 g, head-up display. Flights: full burner, air show (five scored figures), ring race, bombing range (`range.ts`: six inert blue training bombs, three circles in open fields, a falling-point sight; `F`, pad RB, right B on Quest; bombs only come off over the range), landing, engine out, upside down. `E` (pad: X) levels out. An automatic ground rescue pulls up unless you fly *Realistic + pedals*.
- **Helicopter Skylift 5** (`heli.ts`, `helimodel.ts`, `helicourse.ts`, `places.ts`): rotor speed, ground effect, its own downwash, autorotation. Flights: first hover, roof landing, mountain rescue, free flight, engine failure, dead tail rotor (`E` or pad X switches the engine).
- Checks without graphics: `tools/fighter-check.ts`, `tools/heli-check.ts`, and `tools/rescue-check.ts` (480 flights with random hands on the stick). All aircraft names are made up.
- **Controller picture** (`src/padguide.ts`): Xbox, PlayStation, RC radio, DJI remote or Quest controllers with a name at every stick and button; what you press lights up. It shows at the start of a flight, when a controller is plugged in, in the pause menus and in the Controller window, for drones, planes and Gunns and Roses. `H` in the plane keeps it on the screen.
- **Flight stories** (`stories.html`): 15 true flights, 1903 to 2011, on their own page, each with a question, what changed, and sources. `plane.html?fly=glide` (any start id) opens the airplane at that start, in the right aircraft.
- **DJI RC-N1 / N2 / N3** (`src/dji.ts`): Controller window, *Connect DJI remote*. Read over Web Serial on computers (Chrome or Edge; Windows needs the driver from DJI Assistant 2) and WebUSB on Android (Chrome); not iPhone or headset. Shown to the game as a gamepad. Protocol from community work (mDjiController, RCSimBridge). Tested against a simulated remote only.
- **Emergencies** (`src/plane/emergency.ts`): engine fire after take-off, both engines dead, nose wheel stuck, no wheels, stuck flaps, lost cabin air, or a surprise. `G` wheels, `E` emergency handle, `Space` speed brakes in the air. On a pad: B wheels, D-pad left / right emergency handle. In VR: grab the gear lever or a fire handle, or press X. You can also pull the wrong fire handle and lose the good engine. The light aircraft has an engine failure too. Scores count people hurt first, then the touchdown.
- **Realistic** in the jet warns before a stall and then limits the nose; **Realistic + pedals** does not. `tools/jet-check.ts` flies take-off, engine failure, stall and ten landings without graphics.
- **Physics of the light aircraft** (`src/plane/physics.ts`): forces are worked out separately for each half of the wing, the tail, propeller and wheels, 240 times a second. That is where stalls, spins, adverse yaw, ground effect and the pull to the left on take-off come from. The numbers aim at a typical 180 hp four-seat trainer; `tools/plane-check.ts` flies test manoeuvres and compares them with published handbook figures. The aircraft and its name are fictional. For entertainment only, not flight training.

**Tilt steering (phone).** Menu, Steering, "Tilt the phone". Hold it like a wheel: tilt sideways to bank, top towards you for nose up. The way you hold it at the start flies straight; "Level" in flight sets it again. A thumb on the stick always wins.

## Worlds

- **Paris** (default, `MAIN_CITY` in `src/capital.ts`): one of the real cities. What you pick yourself is kept; a friend's room, a link or today's drill (always Meridian) only takes you along for now. If a city cannot load, or a phone ran out of memory lately and you never picked one, you get Meridian.
- **Meridian**: an original city generated in code by `src/citygen.ts` (no downloaded models or textures). About 730 x 730 m: downtown towers, brick mid-rise, houses, parks, an open parking garage, a building site with a crane, a stadium, a container yard, a viaduct and skybridges. Same city every time.
- **Your own world**: import a `.glb`.

## Look, progress and performance

- **Sky** (`src/sky.ts`): sun, clouds and stars baked into one panorama every 5 minutes and on weather changes; the same bake gives reflections. Graphics High adds city reflections and sun shadows.
- **Gate run** uses a fixed course per world. Your best run is saved as a **ghost** you race next time, with the time difference shown at each gate.
- **Medals** on gate run, photo hunt, line of sight, last 10 % and Skypark. The limits are first guesses and need play-testing.
- **Logbook** (`src/logbook.ts`): air time, distance, medals, XP and rank, saved in this browser. Flights under 3 s are not logged.
- **Frame-rate guard**: with Graphics on Auto, 3 s of low frame rate steps the preset down for that session.

## Flight setup (home screen)

| Row | Options |
|---|---|
| **View** | **FPV goggles** (a fixed goggles screen, comfortable) · **Line of sight** (you stand on the street with a remote) · **Immersive 360** (FPV drones, VR only) |
| **Start in** | Normal · Sport · Manual (acro; every drone except Wren, Magpie Pro and Beetle 6) |

**Immersive 360:** your head is the drone's camera, and the flight data (speed, height, battery, mission) is a curved visor locked to your view, like HUD glasses. With a stabilised mode (N / S) the drone turns where you look and the yaw stick turns your frame of reference. In Manual the camera is a 360 camera on an acro drone: the drone rotates from your sticks and you can look around freely. Squeeze both grips to recenter.

**Remote screen** size (Standard / Large / Huge) is in Settings.

## How a session flows

1. **Choose.** Laptop: the flat hangar screen (`src/hub.ts`). Quest: one curved panel in front of you at the launch point, with the drone floating in front of it (`src/vrhub.ts`). Point and pull the trigger, or use the sticks and **A**. Both share the same drone, mission and route.
2. **Briefing.** Laptop: a short title card, then the key list stays up until take-off. Quest: the same panel shows the mission and controls; press **A** to start.
3. **Flight** with the mission running: objective box, target pointer, 3D markers in the world.
4. **Results** card with score and your best (saved per mission and drone in this browser). A / Enter retries the mission, B / Esc goes back to the hangar. After a crash the pause menu opens by itself: respawn at home in the same drone and mode, restart the mission, or exit. You can open it any time in flight.

## Plan on the laptop, fly on the Quest

On the hangar screen click the map (or press **M**): a top-down map of the city. Click to add waypoints, drag pins, set height, speed and action in the list. **Share link** copies a link that carries the whole route: open it on the Quest (send it to yourself by mail or chat) and the route is already on the cockpit table. **Save file / Load file** does the same with a small file. The route you made is also remembered in each browser.

## Missions

| Mission | Goal | Score |
|---|---|---|
| Free ride | Fly anywhere; land to log the flight | distance flown |
| Gate run | Rings in order along the streets (fixed course built from the street map, up to 12 gates; race your ghost) | time (lower is better) |
| Photo hunt | Frame 5 rooftop beacons in the centre of the shot and hold still until the shutter fires | framing + steadiness |
| Line of sight | Controller view only; touch 5 checkpoints while keeping the drone visible; 10 s out of sight fails | time + sight penalty |
| Last 10 % | Start 200+ m out with 12 % battery and strong gusts; land on the home pad | battery left + landing accuracy |
| My route | Fly the waypoints planned on the route map; Hover / Photo points need you to hold position | accuracy + time |

## Easy flying

*Easy* is the first flight mode in the options, and the start for people who never flew here (`src/easy.ts`). One stick flies and turns, the other climbs. Any push takes off. The drone slides along walls instead of hitting them, nothing breaks, the battery does not run down, and it is 8 m/s between houses and 20 m/s above the roofs. It is offered in Free ride, Photo hunt and My route. The lesson, the Academy, races and missions with a medal always use the real sticks, and finishing the lesson switches Easy off.

## Explore (Paris first)

*Explore Paris* under **Missions**: 10 real places inside the flying area, found by flying to an amber light. Each gives a stamp and one fact (`src/explore.ts`). No clock and no points. In a room, what one finds, all get. Free flight in Paris is always Explore. `src/paris.ts` holds the hand-made shapes (Debilly, Bir-Hakeim, École Militaire, quai Branly, the fountains) and mends the map data there.

Where the facts come from: [Eiffel Tower](https://www.livescience.com/29391-eiffel-tower.html), [Pont d'Iéna](https://en.wikipedia.org/wiki/Pont_d%27I%C3%A9na), [fountains](https://www.paris.fr/lieux/jardins-du-trocadero-1789), [Chaillot](https://en.wikipedia.org/wiki/Palais_de_Chaillot), [Debilly](https://en.wikipedia.org/wiki/Passerelle_Debilly), [quai Branly](https://m.quaibranly.fr/en/public-areas/the-living-wall-of-greenery), [first hydrogen balloon](https://www.sciencehistory.org/stories/magazine/artificial-clouds-and-inflammable-air-science-and-spectacle-first-balloon), [École Militaire](https://www.napoleon.org/en/magazine/museums/files/Ecole_Militaire-Champs-de-Mars_Military_School.asp), [Bir-Hakeim](https://en.wikipedia.org/wiki/Pont_de_Bir-Hakeim).

## Tag

One drone is "it". Get within 3 metres of somebody and they are "it". Three minutes; whoever was "it" the shortest wins (`src/race/tag.ts`). Works in every city, always in daylight. The circle around the start is 150 m wide at first and closes in three steps to 95, 55 and 32 m (`TAG_ZONE`, `Arena`). More than 12 m outside and you are out for a moment, then back inside.

- **Alone** (*Missions → Tag*): against Robo, a computer drone that looks around, runs away and hunts you back.
- **With friends**: *Tag* in the room window. "It" is drawn at random, with 5 seconds head start for the others. No tagging back for 2.5 seconds.
- Everybody flies equally fast (12 m/s), "it" a little faster (13.5 m/s). A crash puts you back where you last flew safely, and your battery does not run down.
- Only the device that is "it" can pass it on, so two devices never disagree. If "it" leaves, the host picks somebody new.

## Full screen, and what happens when something breaks

- **Full screen** (`src/gate.js`, put at the top of the flying pages by `vite.config.ts`): the first tap makes it full screen, and leaving it pauses the flight until you tap again. Browsers allow full screen only after a tap and end it on every page change. iPhones have none for web pages: they get the advice to add Upsyfly to the home screen. Headsets, the Android app and an installed app skip it. If a browser refuses twice, you fly without it. Esc opens the menu where the browser lets us (Chrome, Edge); hold it to leave.
- **Sideways**: a phone held upright gets *Turn your phone sideways*. Android turns by itself. *Play upright anyway* counts until the tab is closed; Gunns and Roses has no upright layout.
- **Crashes** (`src/safe.ts`): three.js asks for the next frame only after a good one, so one error used to freeze everything. Now a bad frame is skipped. If the graphics of the device stop, or a phone closes the page for lack of memory, the next start is a step lighter for three days and offers *Send a report*. The report (page, what you were doing, error, device, graphics chip) is a text you send yourself. Nothing is sent by itself.
- **Memory**: a phone closes a page that takes too much. On phones and Quest a finished city is kept only on the graphics chip (`src/slim.ts`), cities are built in compact lists (`src/nums.ts`), and parked cars in Meridian are solid as two boxes each. Measured on the page's process, phone layout: Meridian in flight 422 MB before, 171 MB now; loading peak 560 and 305 MB. The rings of the Gate run in Meridian are written down in `src/gaterun.json`, so best runs and ghosts stay right.
- **Settings** that make no sense (another version, damaged storage) go back to normal instead of stopping the home screen.

## Fly with friends (2 to 8 pilots)

*Friends* on the home screen: type a friend's code and *Join room*, or *Create a room* and send the code, link or QR. Then *Fly around* (free flight, come and go as you like, *Go to a friend* in the menu puts you next to them) or the host starts a *Race*, *Tag*, *Gunns and Roses* or *Skypark*. Laptop, phone and Quest can mix (on the Quest, join on the page or by link, then enter VR). The last rooms stay in a short list on your own device (*Play again*, `src/race/recent.ts`). There are no accounts and no open rooms with strangers. The first one in decides the city.

- **Rules** (`src/race/race.ts`): the 12 rings of the Gate run, one shared countdown, same wind for everybody. A crash puts you back at your last ring after about a second. One minute after the winner, the race closes.
- **Bumping**: two drones that touch exchange momentum by real mass (a 3.4 kg Goliath X8 throws a 34 g Pip). A shove over 9 m/s knocks a drone out. Whichever device sees the touch first works it out for both.
- **One of each**: no two pilots in a room fly the same drone. The host's device deals them, first come first served. Tap a taken one to offer a swap ("I want the Razor 5. You take the Drift?"); the other pilot accepts with one tap.
- **Equal drones**: in every game all drones have the same speed, climb, push and wind (`even()` in `src/drones.ts`), and a race has one flight mode, 18 m/s, for everybody. Before, whoever knew about Sport or Manual won. Weight, size and sound stay their own.
- **Gunns and Roses** (`src/guns/`): a game like the others, in the same app. In a room the host starts it and everybody is pulled in; *Jump in* and leave whenever you like, *End the fight* (host) takes everybody back to the room. Alone from *Missions*, also in the headset. Its code loads when somebody opens it (`openGuns` in `index.ts`), borrows the picture (`renderer`) and gives it back. The old page `/guns` only sends links on. The name is close to a band's trademark: pick another before selling it or putting it in a store. You see your drone from behind (in a headset you sit in it, the gun is in your right hand, and holding B leaves), one container port, dash, rockets, repairs and Overdrive, first to 12 or most after three minutes. Computer pilots fill up to six; a room of eight fits. `game.ts` knows nothing about screens or buttons: a pilot is a `Wish` (move, aim, fire, rocket, dash), from your hands (`controls.ts`, `vr.ts`), from a computer pilot (`bots.ts`), or from a friend (`link.ts`, over the room of `src/race/party.ts`). The first one in is the boss: that device keeps score and flies the computer pilots. If it leaves or is silent for about three seconds, another takes over. Bullets count if they hit on the shooter's screen, rockets if they hit on the target's.
- **Skypark with friends** (`src/race/park.ts`): 150 seconds of rings, dives and flips, live scores. Every drone gets Manual here.
- **Planes with friends** (`src/plane/friends.ts`, `shells.ts`): *Friends* on the airplane page. The same room code as the drones (`Kind` in `party.ts`), but separate rooms. Everybody picks any aircraft, the host's light and wind count for all. *Go to a friend* puts you behind them; friends are on the cockpit map, have a name over them and a sign at the edge of the screen. Two aircraft that touch in free flight are both lost. Games, all in the host's aircraft, started in the air and frozen until GO: *Ring race* (`CIRCUIT` in `places.ts`, a missed ring is 6 seconds, a crash puts you back at the last ring), *Landing contest* (one try, landing help off for everybody) and *Formation* (120 seconds, everybody leads in turn, a point for every second at the right distance). *Bombing range*: everybody in the Skyblade, six bombs each, the same three circles (the host's list, `Range.rows()`), 240 seconds. Your best bomb on each circle counts. Bombs of friends fall on your screen too (`bomb` message), with smoke in their colour.
- **Quick chat** (`src/race/chat.ts`): eight ready-made lines, no free text. In the room, with keys 1 to 8 or the chat button during a race, and in the pause menu on Quest. At most five lines in five seconds per pilot.
- **Sound**: you hear the other drones within 60 m, from the side they are on, louder when close and with a drop in pitch as they pass (`Flyby` in `src/audio.ts`). Every drone has its own voice.
- **Network** (`src/race/party.ts`): devices connect directly with WebRTC. [Trystero](https://github.com/dmotz/trystero) (MIT) uses public Nostr relays only to let them find each other, encrypted with the room code. The list (`MEET`) is fixed and the same for drones and planes. No server of ours, so also no fallback: some strict networks block direct connections. People in a room can technically see each other's internet address. Everything received is checked and clamped.
- The host's city, weather and course apply to all; the others switch by themselves. If the host leaves, somebody else becomes host.

## Privacy

`privacy.html` says what stays on the device, what leaves it and when, and has a button that deletes everything (`src/privacy.ts`). Fonts (`src/fonts.css`) and the Draco decoder (`public/draco`) come from our own address, so opening a page asks no other company for anything. If you add something that sends or stores data, change that page too.

## What is simulated

- **Assisted modes (C / N / S):** GPS hold, stick = target velocity, braking when you let go, tilt follows acceleration, gimbal keeps the horizon level, wind drift.
- **Manual mode (M, all FPV drones):** rate (acro) mode. Centre stick = hover thrust, quadratic drag tuned to each drone's top speed, full wind.
- **Obstacle braking** on Wren, Magpie Pro and Beetle 6 in C / N (off in Sport, as on real camera drones).
- **Moving things are solid** (`Life.touch`): cars, buses, people, boats, birds, the helicopter and its rotor, the airship. A soft touch pushes the drone away, a hard one ends the flight and says what you hit. You can land on a standing car. Leaves, steam and the glowing rings of the race gates are not solid; the posts of the gates are. For the aircraft, trees, houses and the fire engines are solid too.
- **Crash:** the motors stop and the drone tumbles down at 14 m/s at most, the same at every frame rate.
- **Battery** drains with throttle; hovering lasts as long as the maker states; low-battery warning at 20 %, automatic return to home at 15 %.
- **Crashes** from hard impacts; reset puts you back on the home pad.
- **Geofence** at the edge of the city (a red wall), and the 120 m altitude ceiling.
- **Real local time** drives sun and sky. Time and date are on every screen.

- **Battery voltage:** per-cell model (1S on the tiny Pip up to 8S on Goliath X8 and Bolt). Voltage sags under load and more when nearly empty; available power drops with it, so a tired pack climbs slower and needs more stick to hover.
- **Air:** gusts plus turbulence; sheltered low between buildings, stronger above the rooftops. Ground effect near the floor, and prop-wash wobble when you drop fast on the throttle (manual).
- **Sound and feel:** motors, wind past the airframe, low-battery beeps (faster when critical), gate chime, camera shutter, crash; controller vibration on Quest controllers and gamepads.

## Drone Academy (indoor, in progress)

A second page, `academy.html`, next to the city sim: an indoor FPV school you walk through on foot, then fly missions in the rooms. PC and Quest, and a smaller version for phones. The city sim does not change.

What works now (Stage 1 groundwork, on a placeholder building until the real model arrives):

- **Walking:** WASD + mouse (click to capture), Shift to run, stairs, collisions. Quest: point a stick forward to aim a teleport arc, release to jump; right stick left/right turns 30°.
- **Start:** you stand in the home room (room 6), facing its whiteboard, on every device. No list opens by itself.
- **Whiteboard** in the home room, and the same screen as a **tablet** anywhere (M, or Y on Quest): time and date, building map with floor tabs (click a room to go to its door), profile (missions, current task, drone in your bag, start mode, notes).
- **Phone, computer or Quest** (`src/device.ts`): every page recognises the device by itself, also phones that claim to have a mouse or ask for the desktop site. The Academy's start page says which version you got; a tablet or a laptop with a touch screen can switch (`?device=phone`, `computer` or `auto`). Test: `node tools/academy/test/device.mjs`.
- **On a phone** (`src/academy/phone/`): 7 of the 11 missions, the ones two thumbs can fly: learn to fly, rings, trivia, the impressive shot, delivery, rescue, lasers. The start page and the missions list say that it is not the whole version, and name what is missing (`missions.ts` decides). Uses the light version made for the Quest. Test with fingers: `node tools/academy/test/rooms.mjs --touch learn fly trivia lasers rescue shot delivery phone`. Not tested on a real phone yet.
- **Flying** with Upsyfly's flight model, HUD and sounds: a 65 mm whoop by default (Pebble and Drift also in the bag), crash and reset, pause menu. On Quest the drone view is on the same goggles screen as the city sim.
- **Rings room** test course (8 rings, best time saved) and free fly in the lobby.
- **Controller calibration** (tablet › Controllers): Xbox and PlayStation pads in one click, any other gamepad or an RC radio in USB joystick mode step by step (move each stick, press your buttons or flip your switches), and re-binding the flying keys. Saved per controller in the browser.
- **Building model slot:** `public/academy/building.json` → `"model"`. How to add the model and what the file needs: [`public/academy/README.md`](public/academy/README.md). Check a file with `node tools/academy/inspect.mjs model.glb`.

Plan: `docs/academy-plan.md` (PR #1).

## Drone Academy for schools (pilot)

`pilot/` is a trial version for schools and drone teachers, on its own page next to `academy.html`. It is a copy (`src/pilot/`, `public/pilot/`), so changing it does not change the academy, and changing the academy does not change it. Saved progress is separate too: every key it stores starts with `pilot:`. Both still use the shared flight, input, mission and drone code in `src/`.

- **A course of 12 lessons** (`src/pilot/course.ts`): the start page asks for a name and one button starts the next lesson in its room. One to three stars per lesson, nothing is locked, a licence to print after the last one. Star times are estimates from an autopilot, still to be tuned with real students.
- **Feedback in the air:** on a ring course your best run flies next to you as a ghost and every ring says how far ahead or behind you are; walls make a bump you hear and feel.
- **For teachers** (`pilot/teacher.html`, `src/pilot/class/`): open a class, students type its code, and their stars, crashes and calls for help show up live. No account and no server of ours: WebRTC from the student to the teacher, results saved in the teacher's browser, export as CSV. Students are never connected to each other. Where a network blocks this, students copy their results and the teacher pastes them. Not solved: progress stays on the computer a student used, and public meeting points limit how many students of one school can join at once.
- **Hebrew and English** (`src/pilot/lang/`): a button on both pages, or `?lang=he` / `?lang=en`. The code keeps its English texts and `he.ts` holds the Hebrew for each; screens read from the right. Program text stays Python. A text with no Hebrew yet shows in English and is listed in `__missing` in the browser console.
- **Tests** (dev server on port 5199): `node tools/pilot/rooms.mjs`, `course.mjs`, `class.mjs`, `hebrew.mjs`. Nothing has been tested on a real Quest, with a real controller, or by students yet.

## A living city and a smooth picture

- `src/life.ts`: cars, vans and buses that keep distance, give way at junctions and stop at red; people who stay on pavements and footpaths, wait at the kerb and cross on the stripes while cars brake for them; birds that scatter from the drone, boats, an airship, a helicopter, an airliner, steam, moving leaves and water. Headlights at night.
- The drone is simulated 120 times a second. The picture shows the exact point between two steps, so motion is even at 60, 72, 90 or 120 pictures a second.
- `src/post.ts`: glow, vignette and speed blur. Only on High graphics on a computer screen, never in a headset or on a phone.
- Key lists and hints disappear when you take off. In the airplane, H brings the list back.

## Settings

On the home screen: **Menu → Settings**. View, flight mode and weather are under the line under **Fly** (in the headset: **Options**, next to **Fly**). Saved in this browser.

Stick mode (1 / 2) · stick expo · acro rates · FPV uptilt · wind strength · goggles screen size · volume · graphics (Auto / Low / Medium / High) · FPS counter.

Graphics *Auto* picks Low on Quest 3S (72 Hz, strong foveation, 1280×720 camera feed, no shadows), Medium on Quest 3 and High on PC.

The fleet is our own: twelve drones in `src/drones.ts`, drawn in `src/fleet.ts`. Each is a real type of aircraft with the weight, speed and flight time typical for it; force and rate values are tuning numbers. Pictures for the race room are in `public/drones/` (render them again if a model changes). New drones go at the end of the list.

| Drone | Type | Weight | Top speed |
|---|---|---|---|
| Drift | Cinewhoop | 377 g | 97 km/h |
| Wren | Folding camera drone under 250 g | 249 g | 58 km/h |
| Magpie Pro | Heavy camera drone | 958 g | 76 km/h |
| Pebble | Caged palm drone | 135 g | 58 km/h |
| Razor 5 | 5 inch freestyle | 680 g | 151 km/h |
| Comet | 5 inch racer | 520 g | 180 km/h |
| Gnat | 3 inch ultralight | 142 g | 119 km/h |
| Pip | 65 mm whoop | 34 g | 50 km/h |
| Goliath X8 | Cinema lifter, eight motors | 3.4 kg | 130 km/h |
| Beetle 6 | Survey hexacopter | 2.1 kg | 61 km/h |
| Nomad 7 | 7 inch long range | 1.05 kg | 144 km/h |
| Bolt | Speed-record bullet | 740 g | 230 km/h |

## Develop

```bash
npm install
npm run dev
```

Pushing to `main` builds and deploys to Cloudflare Pages (https://upsyfly.pages.dev, project `upsyfly`) and to the old address on GitHub Pages (`.github/workflows/deploy.yml`). The old address sends people to the new one with their progress (`src/move.js`); the school pages (`academy.html`, `pilot/`) still work on both.

## Assets

The city is generated in code (`src/citygen.ts`), so it has no third-party assets. The two hand models are third-party (MIT, see Three modes).

## Use your own world

- Start screen → **Use your own world (.glb)**. Pick a GLB (Draco is supported), check the size, set the scale to metres, then **Use this world**.
- The file is stored in this browser (IndexedDB). Import the same file with the same scale on the Quest too. Plan links only load into a matching world.
- **Back to the built-in city** undoes it.
- Free flight and My route work in any world. Street missions need open, flat ground and fall back to free ride if none is found.
- Large models can be slow on Quest 3S, so keep them under about 1M triangles.
- The Draco decoder is our own copy in `public/draco` (from the three package; update both together).

## QR code and weather

- Route map → **Share link** now also shows a QR code. Scan it with the Quest camera (passthrough) or a phone and open the link. The route appears on the VR route map.
- Very long routes may not fit in a QR code. Use Save file or the link then.
- Settings → **Weather**: Clear, Overcast, Fog, Rain. Fog and rain cut visibility, and rain adds 30 % wind.

## Freestyle Skypark (Manual mode)

- **Missions → Freestyle Skypark**. A drone without Manual is swapped for an FPV drone. A floating arena appears over the lowest, clearest part of the city. You take off from a flat deck, so there are no streets or walls to fight.
- Arena: a 12-ring tornado spiral, a power-loop pair, a 6-ring gap tunnel, a 70 m dive tower and a 7-pole slalom. The poles are solid.
- Scoring: rings, gaps, loops, dives, close calls on poles, and flips and rolls. Flips and rolls only count in **Manual**. Manual also gives ×1.5 on everything. Chain moves within 5 s for a combo up to ×5. Rings relight after 20 s.
- 150 s of flight. A crash banks your score. Best score is kept per drone.
- The mission starts in Manual if the drone has it. Wren, Magpie Pro and Beetle 6 have no Manual, so they can't do tricks.
