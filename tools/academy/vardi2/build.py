#!/usr/bin/env python3
"""Build the school interior ("Vardi2") from the two Matterport property-report floor plans.

  python3 tools/academy/vardi2/build.py     (needs: numpy shapely trimesh mapbox_earcut pillow)

Writes public/academy/models/vardi2.glb and public/academy/building-vardi2.json.

MEASURED (from the report images, 1600 x 1200 px): every wall corner, door and window position, in pixels.
  Scale: the closed room is labelled 7.70 x 4.58 m and is 299.5 x 178.2 px, so 1 px = 25.71 mm both ways.
  The report says its sizes are approximate; one pixel is 2.6 cm, so corners are good to about +-3 cm on top of that.
ASSUMED (the plans carry no heights): everything in HEIGHTS below. Replace with real measurements.
"""
import json, math, pathlib, sys
import numpy as np, trimesh
from PIL import Image
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union

ROOT = pathlib.Path(__file__).resolve().parents[3]
S = 0.025707                       # metres per pixel
CX, CY = 800, 560                  # pixel that becomes x = 0, z = 0 (both plans share one frame)
HEIGHTS = dict(ceiling=2.70, door=2.05, sill=0.95, window_top=2.10, floor_to_floor=3.20)   # ASSUMED
WALL_PX = 6.6                      # outer wall thickness as drawn

ROOM = [(137.3, 525.3), (137.3, 703.5), (436.8, 703.5), (436.8, 525.3)]
HALL = [(138, 423), (138, 479), (161, 479), (161, 516), (245, 516), (245, 498.5), (381, 498.5), (381, 516), (446, 516), (446, 612),
        (498.8, 612), (511.8, 625.8), (542.8, 596.8), (523.8, 574), (544.8, 556.8), (668, 702.8), (772.8, 615.8), (689.8, 517.8),
        (696, 511.8), (725, 544.8), (721.8, 523), (726, 523), (731, 547.8), (755, 528.8), (755, 514), (866, 514), (866, 588),
        (900, 588), (900, 513), (912, 513), (912, 620), (968, 620), (968, 601), (1202.8, 654.5), (1202.8, 571.5), (962, 571.5),
        (962, 514), (1246.8, 514), (1462, 592), (1462, 495), (1177, 495), (1177, 423)]
LOWER = [(648.8, 350), (386, 569.8), (559.8, 569.8), (609.8, 526.8), (672.8, 598.8), (722.8, 555), (648.8, 469.8)]
# openings: centre line across the wall, px. "door" = plain white box on the plan, "window" = box with a line in it
UP = [('open', (169, 520.5), (204.5, 520.5)),                               # home room <-> hall
      ('door', (134.5, 426), (134.5, 471)), ('door', (447.5, 615.3), (484, 615.3)), ('door', (515, 628), (541.5, 602)),
      ('door', (868, 591.3), (898.5, 591.3)), ('door', (967, 419.6), (1078, 419.6)), ('door', (1138, 517.3), (1183, 517.3)),
      ('window', (168, 419.8), (220, 419.8)), ('window', (265, 419.8), (318.5, 419.8)), ('window', (737, 419.8), (783, 419.8)),
      ('window', (809.5, 419.8), (826, 419.8)), ('window', (143, 707), (199, 707)), ('window', (692.5, 688), (711.5, 671.8))]
DOWN = [('window', (502, 467), (543.5, 433.5))]

px = lambda p: ((p[0] - CX) * S, (p[1] - CY) * S)
poly = lambda pts: Polygon([px(p) for p in pts])
T = WALL_PX * S

def tex(base, line=None, n=2, amp=8):
    r = np.random.default_rng(3); a = np.full((256, 256, 3), base, float) + r.normal(0, amp, (256, 256, 1))
    if line is not None:
        for i in range(n): k = i * 256 // n; a[k:k + 2, :] = line; a[:, k:k + 2] = line
    return Image.fromarray(a.clip(0, 255).astype('uint8'))
def mat(name, img=None, color=(255, 255, 255, 255), rough=.85, emissive=None, blend=False):
    # indoors there is no bounced light in the game, so textured surfaces glow a little by themselves
    if img is not None and emissive is None: emissive = (.5, .5, .5) if name == 'ceiling' else (.16, .16, .16)
    return trimesh.visual.material.PBRMaterial(name=name, baseColorTexture=img, baseColorFactor=color, roughnessFactor=rough, metallicFactor=0.0,
                                               emissiveFactor=emissive, emissiveTexture=img, alphaMode='BLEND' if blend else 'OPAQUE')
M = {'floor': mat('floor', tex((186, 188, 186), (140, 142, 142), 4), rough=.6), 'homeFloor': mat('homeFloor', tex((150, 165, 178), (118, 132, 146), 4), rough=.7),
     'wall': mat('wall', tex((232, 229, 221), None, amp=4)), 'ceiling': mat('ceiling', tex((244, 244, 241), (212, 212, 210), 2, 3), rough=.95),
     'door': mat('door', None, (96, 122, 142, 255), .6), 'glass': mat('glass', None, (190, 224, 245, 255), .2, (.45, .55, .62)), 'frame': mat('frame', None, (70, 78, 86, 255), .5)}

class Geo:
    """Triangles per material with flat normals and UVs in metres (/2: one texture tile = 2 m)."""
    def __init__(s): s.v = {}
    def tri(s, m, a, b, c):
        n = np.cross(np.subtract(b, a), np.subtract(c, a)); l = np.linalg.norm(n)
        if l < 1e-9: return
        n = n / l; ax = int(np.argmax(np.abs(n)))
        for p in (a, b, c):
            if ax == 1: uv = (p[0] / 2, p[2] / 2)
            else: uv = ((p[0] * -n[2] + p[2] * n[0]) / 2, p[1] / 2)          # along the wall, up
            s.v.setdefault(m, []).append((*p, *n, *uv))
    def flat(s, m, P, y, up):
        for g in getattr(P, 'geoms', [P]):
            if g.is_empty or g.area < 1e-6: continue
            v, f = trimesh.creation.triangulate_polygon(g, engine='earcut')
            for t in f:
                a, b, c = [(v[i][0], y, v[i][1]) for i in t]
                ny = np.cross(np.subtract(b, a), np.subtract(c, a))[1]
                s.tri(m, a, b, c) if (ny > 0) == up else s.tri(m, a, c, b)
    def prism(s, m, P, y0, y1):
        for g in getattr(P, 'geoms', [P]):
            if g.geom_type != 'Polygon' or g.area < 1e-5: continue
            s.flat(m, g, y1, True); s.flat(m, g, y0, False)
            for ring in [g.exterior, *g.interiors]:
                pts = list(ring.coords)
                if (ring is g.exterior) == ring.is_ccw: pts = pts[::-1]
                for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                    A, B, C, D = (ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az); s.tri(m, A, B, C); s.tri(m, A, C, D)
    def scene(s, sc, prefix):
        for m, rows in s.v.items():
            a = np.array(rows, float); n = len(a)
            # normals written explicitly so walls stay flat-shaded
            sc.add_geometry(trimesh.Trimesh(a[:, :3], np.arange(n).reshape(-1, 3), vertex_normals=a[:, 3:6], process=False,
                                            visual=trimesh.visual.TextureVisuals(uv=a[:, 6:8], material=M[m])), node_name=f'{prefix}_{m}', geom_name=f'{prefix}_{m}')

def storey(prefix, sc, rooms, openings, y):
    H = HEIGHTS; free = unary_union([r for r, _ in rooms]); outer = free.buffer(T, join_style='mitre', mitre_limit=3)
    # between two rooms the plan draws one solid wall: close that gap, then keep every room empty
    solid = outer.buffer(.12, join_style='mitre').buffer(-.12, join_style='mitre'); solid = unary_union([Polygon(g.exterior) for g in getattr(solid, 'geoms', [solid])])
    walls = solid.difference(free); g = Geo(); cuts = {}
    for kind, a, b in openings:
        L = LineString([px(a), px(b)]); cut = L.buffer(.32, cap_style='flat').intersection(walls); cuts.setdefault(kind, []).append((L, cut))
    full = walls.difference(unary_union([c.buffer(1e-4) for k in cuts.values() for _, c in k]))
    g.prism('wall', full, y, y + H['ceiling'])
    for kind, lst in cuts.items():
        for L, c in lst:
            if kind == 'window':
                g.prism('wall', c, y, y + H['sill']); g.prism('wall', c, y + H['window_top'], y + H['ceiling'])
                g.prism('glass', L.buffer(.02, cap_style='flat'), y + H['sill'], y + H['window_top'])
                g.prism('frame', L.buffer(.045, cap_style='flat'), y + H['sill'], y + H['sill'] + .05); g.prism('frame', L.buffer(.045, cap_style='flat'), y + H['window_top'] - .05, y + H['window_top'])
            else:
                g.prism('wall', c, y + H['door'], y + H['ceiling'])
                if kind == 'door': g.prism('door', L.buffer(.03, cap_style='flat'), y, y + H['door'])   # leads outside the scan: closed
    for r, m in rooms: g.flat(m, r, y, True)
    for k in cuts.get('open', []): g.flat('floor', k[1], y, True)
    g.flat('ceiling', solid, y + H['ceiling'], False); g.prism('wall', solid, y - .2, y - .004); g.prism('wall', solid, y + H['ceiling'] + .004, y + H['ceiling'] + .1)
    g.scene(sc, prefix); return free

def main():
    room, hall, low = poly(ROOM), poly(HALL), poly(LOWER); y2 = HEIGHTS['floor_to_floor']; sc = trimesh.Scene()
    for n, p, a in (('home room', room, 35.2), ('hall', hall, 107.6), ('lower level', low, 21.2)):
        print(f'{n}: {p.area:.2f} m2, report {a} ({100 * (p.area / a - 1):+.1f} %)'); assert p.is_valid and abs(p.area / a - 1) < .01
    storey('Floor_2', sc, [(room, 'homeFloor'), (hall, 'floor')], UP, y2); storey('Floor_1', sc, [(low, 'floor')], DOWN, 0.0)
    out = ROOT / 'public/academy/models/vardi2.glb'; out.write_bytes(sc.export(file_type='glb', include_normals=True))
    # the main floor alone, for "Load a .glb from this computer" in the Academy (a dropped file has no room map)
    one = trimesh.Scene(); storey('Floor_2', one, [(room, 'homeFloor'), (hall, 'floor')], UP, 0.0)
    if len(sys.argv) > 1: pathlib.Path(sys.argv[1]).write_bytes(one.export(file_type='glb', include_normals=True))
    r = lambda v: round(v, 2)
    def b(P): x0, z0, x1, z1 = P.bounds; return [r(x0), r(z0), r(x1), r(z1)]
    def o(P): return [[r(x), r(z)] for x, z in list(P.exterior.coords)[:-1]]
    def at(px_x, px_y, **k): X, Z = px((px_x, px_y)); return dict(x=r(X), z=r(Z), **k)
    def ring(x, y, h, rad=.45): return at(x, y, h=h, r=rad)
    allb = unary_union([room, hall, low]).bounds
    man = dict(version=1, name='School interior (Vardi2 scan)',
        intro='This is the inside of the school, built from the Matterport floor plans. Walk out to the long hall and fly the rings. Heights are estimates for now.',
        task='Walk out to the long hall and fly the rings: the pad is near its east end.', missionNote='More missions come after the building is measured', note='Built by tools/academy/vardi2/build.py from the Matterport property report. Walls, doors and windows are measured from the plan; ALL HEIGHTS ARE ASSUMED. The two levels are not connected: the plans show no stairs. Units: metres.',
        model=dict(url='academy/models/vardi2.glb', scale=1), floors=[dict(id=1, name='Lower level', y=0), dict(id=2, name='Main floor', y=y2)],
        footprint=[r(allb[0] - .3), r(allb[1] - .3), r(allb[2] + .3), r(allb[3] + .3)], roofY=y2 + HEIGHTS['ceiling'], home='home',
        spaces=[dict(id='home', name='Home room', kind='room', floor=2, bounds=b(room), door=at(186.7, 520.5, width=.91, height=HEIGHTS['door']), spawn=at(260, 614, yaw=r(-math.pi / 2)),
                     whiteboard=at(434.6, 614, y=1.5, yaw=r(math.pi / 2), width=2.6)),
                dict(id='hall', name='Long hall', kind='hall', floor=2, bounds=b(hall), outline=o(hall), label=[*map(r, px((640, 470)))], freeFly=True, spawn=at(480, 470, yaw=r(-math.pi / 2)), pad=at(560, 470, yaw=r(-math.pi / 2))),
                dict(id='rings', name='Hall rings', kind='hall', floor=2, bounds=[*(r(v) for v in px((1080, 425))), *(r(v) for v in px((1175, 512)))], mission='rings', label=[*map(r, px((1120, 385)))], spawn=at(1155, 468, yaw=r(math.pi / 2)), pad=at(1115, 468, yaw=r(math.pi / 2)),
                     rings=[ring(1020, 468, 1.2), ring(930, 460, 1.6), ring(840, 474, 1.2), ring(750, 462, 1.6), ring(660, 480, 1.3), ring(640, 560, 1.3), ring(700, 640, 1.3)]),
                dict(id='lower', name='Lower level', kind='hall', floor=1, bounds=b(low), outline=o(low), label=[*map(r, px((545, 535)))], freeFly=True, spawn=at(520, 535, yaw=r(-math.pi / 2)))],
        stairs=[], railings=[], signs=[])
    (ROOT / 'public/academy/building-vardi2.json').write_text(json.dumps(man, indent=2) + '\n'); print('glb', out.stat().st_size, 'bytes; hall length', r(hall.bounds[2] - hall.bounds[0]))
main()
