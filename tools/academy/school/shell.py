"""Rooms: floor, ceiling and walls from a floor plan, with doors, windows, tiles and wall pictures cut in."""
import math
import numpy as np
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
from kit import Place, Mat
from looks import ALL as M

def cuts(a, b, step, extra=()):
    k = sorted({round(a, 4), round(b, 4), *(round(e, 4) for e in extra if a < e < b)}); k = [v for i, v in enumerate(k) if i == 0 or v - k[i - 1] > 2e-3]; out = [k[0]]
    for p, q in zip(k, k[1:]): n = max(1, math.ceil((q - p) / step - .05)); out += [p + (q - p) * i / n for i in range(1, n + 1)]
    return out
class Edge:
    """One wall, seen from inside the room: s runs to the right, y up, the normal points at you."""
    def __init__(s, g, a, b, y): s.g, s.a, s.b, s.y = g, np.array(a, float), np.array(b, float), y; s.L = float(np.linalg.norm(s.b - s.a)); d = (s.b - s.a) / s.L; s.u = d; s.n = np.array([-d[1], d[0]]); s.yaw = math.atan2(s.n[0], s.n[1]); s.holes = []; s.pics = []; s.skip = False
    def at(s, m, y=0, out=0.0, turn=0.0): p = s.a + s.u * m + s.n * out; return Place(s.g, p[0], p[1], s.yaw + turn, s.y + y)
    def where(s, p): return float((np.array(p) - s.a) @ s.u)
class Room:
    def __init__(s, g, pts, y=0.0, H=2.61):
        P = Polygon(pts); pts = list(P.exterior.coords)[:-1]
        if not P.exterior.is_ccw: pts = pts[::-1]
        s.g, s.P, s.pts, s.y, s.H = g, P, pts, y, H; s.E = [Edge(g, a, b, y) for a, b in zip(pts, pts[1:] + pts[:1])]
    def wall(s, p):
        """The wall nearest to a point of the plan."""
        def d(e): t = min(max(e.where(p), 0), e.L); return np.linalg.norm(e.a + e.u * t - p)
        return min(s.E, key=d)
    def hole(s, p, w, y0, y1, depth=.14, edge=None):
        """Opening of width w centred on the plan point p. Returns (edge, s0, s1)."""
        e = edge or s.wall(p); c = e.where(p) if not np.isscalar(p) else p; h = (max(c - w / 2, 0.0), min(c + w / 2, e.L), y0, y1, depth); e.holes.append(h); return e, h[0], h[1]
    def build(s, floor, ceiling, wall, low=None, low_h=0.0, skirt=None, floor_rot=0.0, step=.27, ceil_holes=(), reveal=None, cap=True, org=(0, 0), sill=None):
        g = s.g
        if floor: g.poly(floor, s.P, s.y, True, .36, rot=floor_rot, org=org)
        if ceiling: g.poly(ceiling, s.P, s.y + s.H, False, .3, rot=floor_rot, holes=ceil_holes, org=org)
        for e in s.E:
            if e.skip: continue
            H = s.H; hs = e.holes; se = [v for h in hs for v in h[:2]]; ye = [v for h in hs for v in h[2:4]]; o = (e.a[0], s.y, e.a[1]); u = (e.u[0], 0, e.u[1]); inside = lambda x, y: any(h[0] < x < h[1] and h[2] < y < h[3] for h in hs)
            pic = lambda x, y: any(p[0] < x < p[1] and p[2] < y < p[3] for p in e.pics); se += [v for p in e.pics for v in p[:2]]; ye += [v for p in e.pics for v in p[2:4]]
            for mat, y0, y1 in ((low, 0, low_h), (wall, low_h, H)) if low else ((wall, 0, H),):
                g.grid(mat, o, u, (0, 1, 0), cuts(0, e.L, step, se), cuts(y0, y1, step, ye), skip=lambda x, y: inside(x, y) or pic(x, y))
            for x0, x1, y0, y1, mat, uvf in e.pics: g.grid(mat, o, u, (0, 1, 0), cuts(x0, x1, step, se), cuts(y0, y1, step, ye), skip=inside, uvf=uvf)
            if low and cap:                                            # the thin plaster edge on top of the tiles
                for a, b in runs(e, low_h): e.at((a + b) / 2, low_h, .006).box(M['white'], (0, 0, 0), (b - a, .014, .012))
            if skirt:
                for a, b in runs(e, .04): e.at((a + b) / 2, .04, .006).box(skirt, (0, 0, 0), (b - a, .08, .012))
            r = reveal or wall
            for x0, x1, y0, y1, dep in hs:                             # the thickness of the wall around each opening
                if dep <= 0: continue
                p = e.at(0); W, Hh = x1 - x0, y1 - y0; k = lambda q: p.pt(q); R = p.R; back = R @ np.array([0, 0, -1.]); up = np.array([0, 1., 0]); rt = R @ np.array([1., 0, 0])
                g.grid(r, k((x0, y0, 0)), back, up, [0, dep], cuts(0, Hh, .5), solid=True); g.grid(r, k((x1, y0, -dep)), -back, up, [0, dep], cuts(0, Hh, .5), solid=True)
                g.grid(r, k((x0, y1, -dep)), rt, -back, cuts(0, W, .5), [0, dep]) if y1 < H - .01 else None
                if y0 > .01: g.grid(r, k((x0, y0, 0)), rt, back, cuts(0, W, .5), [0, dep])
                elif sill or floor: g.grid(sill or floor, k((x0, .001, 0)), rt, back, cuts(0, W, .5), [0, dep])
def runs(e, y):
    """Pieces of the wall that are not cut away at height y."""
    out = []; x = 0.0
    for h in sorted((h for h in e.holes if h[2] <= y + .01 <= h[3]), key=lambda h: h[0]):
        if h[0] - x > .02: out.append((x, h[0]))
        x = max(x, h[1])
    if e.L - x > .02: out.append((x, e.L))
    return out

# ---------- windows and doors: p is a Place at the bottom middle of the opening, on the wall face ----------
def window(p, w, h, view=None, panes=2, transom=0.0, mat='teal', depth=.10, bar=.065, handles=True, crop=(0, 0, 1, 1)):
    """Teal aluminium window: outer frame, sliding panes, an optional low fixed part, glass, and the world outside."""
    m = M[mat]; z = -depth
    for x in (-w / 2 + bar / 2, w / 2 - bar / 2): p.box(m, (x, h / 2, z), (bar, h, .09))
    for y in (bar / 2, h - bar / 2): p.box(m, (0, y, z), (w - 2 * bar, bar, .09))
    lo = bar
    if transom: p.box(m, (0, transom, z), (w - 2 * bar, bar * 1.4, .08)); p.box(m, (0, transom / 2, z), (bar, transom - bar, .06)); lo = transom + bar * .7
    iw = w - 2 * bar
    for i in range(panes):
        a, b = -iw / 2 + iw * i / panes, -iw / 2 + iw * (i + 1) / panes; q = z + (.02 if i % 2 else -.012); t = .05
        for x in (a + t / 2, b - t / 2): p.box(m, (x, (lo + h - bar) / 2, q), (t, h - bar - lo, .035))
        for y in (lo + t / 2, h - bar - t / 2): p.box(m, ((a + b) / 2, y, q), (b - a - 2 * t, t, .035))
        if handles and panes > 1: p.box(M['black'], (a + .025 if i else b - .025, lo + (h - lo) * .45, q + .024), (.018, .16, .012))
    p.solid((0, h / 2, z), (w, h, .05))
    if view: backdrop(p, w, h, z - .35, view, crop)
def backdrop(p, w, h, z, view=None, crop=(0, 0, 1, 1), grow=.5):
    v = M[view or 'outside']; W, H = w + grow, h + grow; o = p.pt((-W / 2, h / 2 - H / 2, z)); rt = p.R @ np.array([1., 0, 0]); x0, y0, x1, y1 = crop
    p.g.grid(v, o, rt, (0, 1., 0), [0, W], [0, H], solid=False, uvf=lambda a, b: (x0 + (x1 - x0) * a / W, y1 - (y1 - y0) * b / H))
def louvre(p, w, h, mat='teal', slats=8, depth=.05):
    m = M[mat]; b = .05
    for x in (-w / 2 + b / 2, w / 2 - b / 2): p.box(m, (x, h / 2, .0), (b, h, .05))
    for y in (b / 2, h - b / 2): p.box(m, (0, y, .0), (w - 2 * b, b, .05))
    p.panel(M['dark'], (0, h / 2, -depth), w - b, h - b, fit=False, solid=True); n = slats
    for i in range(n): p.box(m, (0, b + (h - 2 * b) * (i + .5) / n, -.012), (w - 2 * b, .006, .055), tilt=.65)
def moving(g, room, hinge, along, turn, w, h):
    """Start drawing a door leaf that the game moves: hinge point, direction from the hinge when closed, turn from closed to the scanned pose."""
    g.part = 'DOOR_' + room; g.doors[g.part] = dict(room=room, hinge=(hinge[0], hinge[2]), y=hinge[1], along=(along[0], along[2]), open=turn, w=w, h=h)
def door(p, w, h, face=None, open=0.0, hinge='l', grille=False, mat='door', depth=.0, frame='door', solid=True, back=None, leaf=None, shut=None):
    """Steel door in its frame. face: material with the printed strip. open: angle in radians, towards you.
    leaf: id of the room it opens; the leaf becomes the node DOOR_<id>, which the game swings. shut: name of a room that was not scanned; the game says so on its door."""
    f = M[frame]; t = .055
    for x in (-w / 2 + t / 2, w / 2 - t / 2): p.box(f, (x, h / 2, -depth + .01), (t, h, .11))
    p.box(f, (0, h - t / 2, -depth + .01), (w - 2 * t, t, .11)); lw, lh = w - 2 * t, h - t - .008; k = -1 if hinge == 'l' else 1
    c = p.pt((k * lw / 2, 0, -depth + .03)); yaw0 = math.atan2(p.R[0, 2], p.R[2, 2]); yaw = yaw0 - open * (1 if hinge == 'l' else -1)
    if leaf: moving(p.g, leaf, c, p.R @ np.array([-k, 0., 0]), yaw - yaw0, lw, lh)
    if shut: p.g.shut.append((shut, p.pt((0, 0, .03)), yaw0, w, h))
    q = Place(p.g, c[0], c[2], yaw, c[1]); mx = -k * lw / 2
    q.box(M[mat], (mx, lh / 2 + .008, 0), (lw, lh, .042), solid=solid)
    if face: q.panel(M[face], (mx, lh / 2 + .008, .0225), lw, lh, cuts=3); r = Place(p.g, c[0], c[2], yaw + math.pi, c[1]); r.panel(M[back or face], (-mx, lh / 2 + .008, .0225), lw, lh, cuts=2)
    hx = -k * (lw - .07)
    for sg in (1, -1): q.box(M['handle'], (hx, 1.03, sg * .026), (.045, .23, .012)); q.tube(M['handle'], [(hx, 1.06, sg * .03), (hx, 1.06, sg * .062), (hx + k * .11, 1.055, sg * .062)], .009, 6)
    q.box(M['steel'], (-k * .16, lh - .06, .045), (.2, .05, .045)); q.tube(M['steel'], [(-k * .24, lh - .06, .05), (-k * .36, lh - .02, .16), (-k * .10, lh + .02, .08)], .008, 4)
    p.g.part = None if leaf else p.g.part
    if grille:
        for i in range(12): q.box(M[mat], (mx, .18 + i * .045, .03), (lw * .72, .006, .03), tilt=.6)
        q.panel(M['grey'], (mx, .43, .0235), lw * .72, .56, fit=False)
    return q

# ---------- the outside of the building, for what is seen through the windows ----------
def skin(g, rooms, extra, y0, y1, d=.17, under=True):
    """Plain outer walls d behind the scanned ones, a roof and an underside; extra = staircases, which stay open above and below."""
    U = unary_union([r.P for r in rooms] + extra).buffer(1.2, join_style=2).buffer(-1.2, join_style=2).buffer(.02)
    lit = lambda n: M['stucco' if n @ (.5, .866) > .3 else 'stucco2' if n @ (.5, .866) > -.4 else 'stucco3']
    def wall(e, prev, nxt):
        turn = lambda a, b: math.atan2(a[0] * b[1] - a[1] * b[0], float(a @ b)); t0, t1 = (d * math.tan(max(-1.2, min(1.2, turn(*k))) / 2) for k in ((prev.u, e.u), (e.u, nxt.u))); a, b = -t0, e.L + t1
        if b - a < .05: return
        hs = [h for h in e.holes if h[2] > .1 or h[1] - h[0] > 2]; off = e.y; o = (e.a - e.n * d); n = -e.n; free = lambda s: not U.contains(Point(*(e.a + e.u * min(max(s, .02), e.L - .02) - e.n * .3)))
        g.grid(lit(n), (e.b[0] - e.n[0] * d, 0, e.b[1] - e.n[1] * d), (-e.u[0], 0, -e.u[1]), (0, 1, 0), cuts(e.L - b, e.L - a, 1.0, [e.L - v for h in hs for v in h[:2]]), cuts(y0, y1, 9, [off + v for h in hs for v in h[2:4]]), solid=False, skip=lambda s, y: not free(e.L - s) or any(h[0] < e.L - s < h[1] and h[2] < y - off < h[3] for h in hs))
    for E in [r.E for r in rooms] + [Room(g, list(p.exterior.coords)[:-1]).E for p in extra]:
        for i, e in enumerate(E): wall(e, E[i - 1], E[(i + 1) % len(E)])
    X = U.buffer(d - .02, join_style=2); S = unary_union([p.buffer(d, join_style=2) for p in extra]) if extra else Polygon(); T = X.difference(S)
    for p in getattr(T, 'geoms', [T]):
        if p.area > .5: g.poly(M['stucco'], p, y1, True, 4, solid=False); under and g.poly(M['stucco3'], p, y0, False, 4, solid=False)
