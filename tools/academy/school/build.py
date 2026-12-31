#!/usr/bin/env python3
"""Build the school interior from the two Matterport scans ("Vardi2" = floor 3, "Vardi 1" = floor 2).

  python3 tools/academy/school/build.py [--fast]      needs: numpy scipy shapely trimesh mapbox_earcut embreex pillow (with raqm)

Writes public/academy/models/school.glb.pack (a .glb with gzip around it) and public/academy/building-school.json. --fast: rough light, for a quick look.
Plan corners are read off the scans' floor plans, heights and openings off the ruler in the viewer (MEASURED.md, next to this file). Units: metres, north = -Z.
"""
import gzip, hashlib, json, math, pathlib, sys, time
import numpy as np
from PIL import Image
from kit import Geo, bake, tone, write_glb
from shapely.geometry import Polygon
from shell import Room, skin
import courses, floor3, lightmap, stairs
from things import BOARDS
try: import floor2
except ImportError: floor2 = None
ROOT = pathlib.Path(__file__).resolve().parents[3]; FAST = '--fast' in sys.argv; g, L = Geo(), []
t0 = time.time(); r6, hall3 = floor3.room6(g, L), floor3.hall(g, L); stairs.build(g, L); floor3.outside(g)
F, _, W = floor3.stair_frame(); sb = [F(0, 0), F(W, 0), F(W, 4.76), F(0, 4.76)]
if floor2:
    rooms2 = floor2.build(g, L); st = [Polygon(sb), Polygon(floor2.S2)]
    skin(g, list(rooms2.values()), st, -.35, 3.15); skin(g, [r6, hall3], [st[0]], 3.2, floor3.Y + 2.95); skin(g, [Room(g, floor2.S2)], [], 3.15, 6.45, under=False)
SUN = (lightmap.SUN, lightmap.SUN_POWER * 9.0); bake(g, L, rays=24 if FAST else 128, bounces=2 if FAST else 4, sun=SUN)
E_ = np.concatenate([d['E'].mean(1) for d in g.m.values() if not (d['mat'].blend or d['mat'].far or d['mat'].glow)]); print('light: median', round(float(np.median(E_)), 3), '90%', round(float(np.percentile(E_, 90)), 3)); EXPO = dict(exposure=1.0 / float(np.percentile(E_, 90)), floor=.02)
out = ROOT / 'public/academy/models/school.glb'; lm = lightmap.bake(g, L, lambda e: tone(e, **EXPO), fast=FAST, sun=9.0); lm.save(out.with_name('school-light.webp'), quality=86, method=6); lm.resize((lm.width // 2, lm.height // 2), Image.BOX).save(out.with_name('school-light-small.webp'), quality=90, method=6)
tris, col = write_glb(out, g, **EXPO); pack = out.with_name('school.glb.pack'); pack.write_bytes(gzip.compress(out.read_bytes(), 9, mtime=0)); print(f'{tris} triangles, {col} collision, {len(g.m)} materials, {out.stat().st_size / 1e6:.1f} MB, packed {pack.stat().st_size / 1e6:.1f} MB, light map {out.with_name("school-light.webp").stat().st_size / 1e6:.1f} MB, {time.time() - t0:.0f} s')
top = sorted(((len(d['F']), str(n)) for n, d in g.m.items()), reverse=True)[:14]; print(top)
r = lambda v: round(float(v), 2); px3 = floor3.px
def b(P): return [r(v) for v in P.bounds]
def o(P): return [[r(x), r(z)] for x, z in list(P.exterior.coords)[:-1]]
def at(p, **k): return dict(x=r(p[0]), z=r(p[1]), **k)
ring = lambda x, y, h: at(px3(x, y), h=h); Y3 = floor3.Y; W_, E_ = r(math.pi / 2), r(-math.pi / 2)
spaces = [dict(id='room6', name='Room 6 (home)', kind='room', floor=3, bounds=b(r6.P), door=at(px3(186.75, 520.5), width=.95, height=2.03), spawn=dict(x=-14.45, z=1.71, yaw=W_), whiteboard=dict(x=-16.965, z=1.715, y=1.58, yaw=E_, width=2.26)),
          dict(id='hall3', name='Hall, floor 3', kind='hall', floor=3, bounds=b(hall3.P), outline=o(hall3.P), label=[*map(r, px3(640, 385))], freeFly=True, spawn=at(px3(480, 470), yaw=E_), pad=at(px3(560, 478), yaw=E_)),
          dict(id='rings', name='Hall rings', kind='hall', floor=3, bounds=[*(r(v) for v in px3(1000, 430)), *(r(v) for v in px3(1172, 512))], mission='rings', label=[*map(r, px3(1100, 385))], spawn=at(px3(1150, 480), yaw=W_), pad=at(px3(1115, 480), yaw=W_), rings=[ring(1030, 480, 1.2), ring(940, 476, 1.7), ring(850, 482, 1.2), ring(760, 476, 1.7), ring(650, 480, 1.3), ring(540, 484, 1.8), ring(420, 470, 1.3)])]
# doors the game can swing, rooms that were not scanned, and the two elevator doors
doors = [dict(room=d['room'], node=k, hinge=[r(d['hinge'][0]), r(d['hinge'][1])], y=r(d['y']), along=[round(float(v), 4) for v in d['along']], open=round(float(d['open']), 3), w=r(d['w']), h=r(d['h'])) for k, d in g.doors.items()]
shut = [dict(name=n, x=r(p[0]), y=r(p[1]), z=r(p[2]), yaw=round(float(t), 3), w=r(w), h=r(h)) for n, p, t, w, h in g.shut]
lifts = [dict(floor=f, x=r(p[0]), z=r(p[2]), yaw=round(float(t), 3), screen=courses.screen(courses.LIFT_SCREENS[f], r)) for f, p, t in g.lifts]
floors = [dict(id=3, name='Floor 3', y=Y3)]; man_stairs = []; allp = [hall3.P, r6.P]
if floor2: spaces += floor2.spaces(rooms2, r); floors.insert(0, dict(id=2, name='Floor 2', y=0)); allp += [q.P for q in rooms2.values()]; man_stairs = [dict(id='stairs1', name='Staircase 1', bounds=[r(min(p[0] for p in sb)), r(min(p[1] for p in sb)), r(max(p[0] for p in sb)), r(max(p[1] for p in sb))], up='north', path=[[r(v) for v in (F(t, q)[0], y, F(t, q)[1])] for t, q, y in ((2.65, 5.0, 0), (2.65, 4.3, .1), (2.65, 1.3, stairs.YL), (2.65, .7, stairs.YL), (.9, .7, stairs.YL), (.9, 1.4, stairs.YL), (.9, 4.15, Y3), (.9, 5.3, Y3))], **{'from': 2, 'to': 3})]
courses.add(spaces, r)
B = np.array([P.bounds for P in allp]); lo, hi = B[:, :2].min(0) - .4, B[:, 2:].max(0) + .4
box = [r(lo[0]), r(lo[1]), r(hi[0]), r(hi[1])]; lightmap.lamp_map(g, [(0, q.P) for q in (rooms2.values() if floor2 else ())] + [(1, r6.P), (1, hall3.P)], box).save(out.with_name('school-shine.png'), optimize=True)
tag = hashlib.md5(b''.join(out.with_name(n).read_bytes() for n in ('school.glb', 'school-light.webp', 'school-shine.png'))).hexdigest()[:8]          # new files get new addresses, so a browser never mixes an old model with new light
man = dict(version=1, name='School interior', intro='This is the inside of the school, built from the Matterport scans: floor 3 with room 6 and the long hall, and floor 2 below it. Staircase 1 joins them.', task='Fly the rings here in room 6. When you finish, this room offers the drone arm. Or follow the arrows: room 1 on floor 2 teaches you to fly.', missionNote='Every room has a ring course and its own mission. Finish one and the room offers the next.',
           note='Built by tools/academy/school/build.py from the Matterport scans Vardi 1 and Vardi2. Rooms that were not scanned have their doors shut ("shut"). Units: metres.', model=dict(url=f'academy/models/school.glb.pack?v={tag}', scale=1, light=f'academy/models/school-light.webp?v={tag}', lightSmall=f'academy/models/school-light-small.webp?v={tag}', shine=dict(url=f'academy/models/school-shine.png?v={tag}', box=box, floors=[0, r(Y3)], ceiling=2.62)), floors=floors, footprint=[r(lo[0]), r(lo[1]), r(hi[0]), r(hi[1])], roofY=r(Y3 + 2.8), home='room6', spaces=spaces, stairs=man_stairs, doors=doors, shut=shut, lifts=lifts, railings=[], signs=[])
for q in man['spaces']:
    if q['id'] in BOARDS: q['board'] = BOARDS[q['id']]
(ROOT / 'public/academy/building-school.json').write_text(json.dumps(man, indent=1, ensure_ascii=False) + '\n')
out.unlink()      # the game loads the packed one
