"""Furniture and fittings. Every function takes a Place: x right, y up, z towards you; wall things have the wall at z = 0."""
import math
import numpy as np
from kit import Place, Mat
from looks import ALL as M
def sub(p, x, z, turn=0.0, y=0.0): c = p.pt((x, y, z)); return Place(p.g, c[0], c[2], math.atan2(p.R[0, 2], p.R[2, 2]) + turn, c[1])
def cyl(p, mat, c, r, h, n=16, top=None, r2=None):
    a = np.arange(n) * 2 * math.pi / n; r2 = r if r2 is None else r2; V = [(c[0] + r * math.cos(t), c[1], c[2] + r * math.sin(t)) for t in a] + [(c[0] + r2 * math.cos(t), c[1] + h, c[2] + r2 * math.sin(t)) for t in a]; V += [(c[0], c[1] + h, c[2]), (c[0], c[1], c[2])]
    p.g.tris(mat, p.pt(V[:2 * n]), [f for i in range(n) for f in ((i, i + n, (i + 1) % n), ((i + 1) % n, i + n, (i + 1) % n + n))], smooth=True)
    p.g.tris(top or mat, p.pt(V), [(2 * n, (i + 1) % n + n, i + n) for i in range(n)] + [(2 * n + 1, i, (i + 1) % n) for i in range(n)])
def _m(m): return M[m] if isinstance(m, str) else m
def rbox(p, mat, c, size, r=.02, seg=3, bevel=None, top=None, tilt=0.0, solid=False, stand=False):
    """Box with rounded corners (seen from above; from the front with stand, size = width, thickness, height) and a small bevel: plastic, cushions."""
    w, h, d = size; r = min(r, w / 2 - 1e-4, d / 2 - 1e-4); b = min(r, h / 3) * .6 if bevel is None else bevel; O = []
    for cx, cz, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for i in range(seg + 1): a = (a0 + i / seg) * math.pi / 2; O.append((cx * (w / 2 - r), cz * (d / 2 - r), math.cos(a), math.sin(a)))
    n = len(O); L = [(-h / 2, r - b), (-h / 2 + b, r), (h / 2 - b, r), (h / 2, r - b)]; V = [(x + q * ca, y, z + q * sa) for y, q in L for x, z, ca, sa in O]; ct, st = math.cos(tilt), math.sin(tilt); V = np.array(V); V = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) if stand else V; V = np.stack([V[:, 0], V[:, 1] * ct - V[:, 2] * st, V[:, 1] * st + V[:, 2] * ct], 1) + np.array(c); W = p.pt(V)
    p.g.tris(M[mat], W, [f for k in range(3) for i in range(n) for f in ((k * n + i, k * n + n + i, k * n + (i + 1) % n), (k * n + (i + 1) % n, k * n + n + i, k * n + n + (i + 1) % n))], smooth=True); p.g.tris(M[top or mat], W[3 * n:], [(0, i + 1, i) for i in range(1, n - 1)]); p.g.tris(M[mat], W[:n], [(0, i, i + 1) for i in range(1, n - 1)])
    if solid: p.solid(c, size)
def ring(p, mat, c, R, r, n=14, m=5, axis='y'):
    a = np.linspace(0, 2 * math.pi, n + 1); pts = [(c[0] + R * math.cos(t), c[1], c[2] + R * math.sin(t)) if axis == 'y' else (c[0] + R * math.cos(t), c[1] + R * math.sin(t), c[2]) for t in a]; p.tube(M[mat], pts, r, m, caps=False)
# ---- tables ----
def flip_table(p, w=1.4, d=.7, h=.74, top='table', edge='edge', leg='leg', wheels=False):
    """White top with a grey rim on two T legs (classrooms)."""
    p.box(M[top], (0, h - .012, 0), (w - .02, .026, d - .02)); p.box(M[edge], (0, h - .014, 0), (w, .02, d))
    for x in (-w / 2 + .18, w / 2 - .18):
        p.box(M[leg], (x, h / 2 - .02, 0), (.045, h - .07, .07)); p.box(M[leg], (x, .03, 0), (.045, .035, d * .84)); p.box(M[leg], (x, h - .04, 0), (.04, .03, d * .6)); p.solid((x, h / 2, 0), (.06, h, .3))
    p.box(M[leg], (0, h - .1, 0), (w - .4, .04, .04)); p.solid((0, h - .02, 0), (w, .045, d))
def tube_table(p, w=1.4, d=.6, h=.74, top='cream_top', edge='wood_edge', leg='tube', up=None):
    """Laminate top with a coloured edge on bent tubes (hall). up: a second table lying upside down on it."""
    p.box(M[top], (0, h - .01, 0), (w - .012, .024, d - .012)); p.box(M[edge], (0, h - .012, 0), (w, .018, d)); r = .016
    for x in (-w / 2 + .07, w / 2 - .07):
        p.tube(M[leg], [(x, 0, -d / 2 + .06), (x, h - .09, -d / 2 + .06), (x, h - .04, -d / 2 + .11), (x, h - .04, d / 2 - .11), (x, h - .09, d / 2 - .06), (x, 0, d / 2 - .06)], r, 6)
        for z in (-d / 2 + .06, d / 2 - .06): p.solid((x, h / 2, z), (.04, h, .04))
    p.solid((0, h - .015, 0), (w, .04, d))
    if up:
        p.box(M[top], (0, h + .02, 0), (w - .03, .024, d - .02)); p.box(M['black'], (0, h + .018, 0), (w - .02, .018, d - .01))
        for x in (-w / 2 + .25, w / 2 - .25):
            p.box(M[leg], (x, h + .05, 0), (.05, .035, d * .7)); p.box(M[leg], (x, h + .37, -.02), (.04, .62, .07)); p.box(M[leg], (x, h + .69, 0), (.045, .035, d * .8)); p.solid((x, h + .37, 0), (.06, .7, d * .7))
def desk(p, w, d=.62, h=.75, leg='black', gap=1.4, holes=True):
    """Fixed white worktop along a wall on black legs."""
    p.box(M['table'], (0, h - .014, d / 2), (w, .028, d)); n = max(2, round(w / gap) + 1)
    for i in range(n):
        x = -w / 2 + .06 + (w - .12) * i / (n - 1)
        for z in (.05, d - .06): p.box(M[leg], (x, (h - .028) / 2, z), (.045, h - .028, .045))
        p.box(M[leg], (x, h - .05, d / 2), (.04, .04, d - .1)); p.solid((x, h / 2, d / 2), (.05, h, d - .06))
    p.box(M[leg], (0, h - .05, .05), (w - .1, .04, .03)); p.solid((0, h - .015, d / 2), (w, .035, d))
def pc(p, h=.75, size=.53, on=None, z=.17, keys=True, turn=0.0):
    """Monitor, keyboard and mouse standing on a worktop of height h, against the wall."""
    q = sub(p, 0, z, turn); H = size * .575; y = h + .13 + H / 2; q.box(M['black'], (0, y, 0), (size, H, .018)); q.box(M['black'], (0, y, -.02), (size * .6, H * .6, .03)); q.panel(M[on or 'screen_off'], (0, y + .004, .0095), size - .018, H - .026)
    q.box(M['black'], (0, h + .09, -.028), (.05, .2, .02)); cyl(q, M['black'], (0, h, 0), .1, .012, 14); q.solid((0, h + .22, 0), (size, .42, .08))
    if keys: q.box(M['keys_side'], (-.03, h + .011, .27), (.44, .02, .135)); q.panel(M['keys'], (-.03, h + .0215, .27), .44, .135, lie=True); q.box(M['black'], (.27, h + .014, .27), (.055, .026, .1), taper=1.0)
# ---- chairs: front towards z ----
def shell_chair(p, mat='blue_seat', leg='black', h=.45, arms=False):
    """Moulded plastic shell with a handle slot, on four steel tubes (blue in room 6, grey in room 4)."""
    m = M[mat]; w = .44; seat = [(h - .055, .225), (h - .005, .205), (h - .008, .10), (h - .018, -.04), (h - .012, -.14), (h + .035, -.195)]; p.sheet(m, seat, [.40, .43, .44, .43, .41, .39])
    q = [(h + .035, -.195), (h + .13, -.218), (h + .24, -.238), (h + .345, -.262), (h + .395, -.275)]; p.sheet(M[mat + '_back'], q, [.39, .43, .44, .42, .36]); r = .0115; b = .19
    for s in (-1, 1):
        x = s * .185; p.tube(M[leg], [(x + s * .025, 0, .20), (x, h - .035, .165), (x, h - .035, -.13), (x + s * .025, 0, -.225)], r, 5); p.tube(M[leg], [(x, h - .035, -.12), (x, h + .1, -.222), (x, h + .27, -.255)], r, 5, caps=False)
    p.tube(M[leg], [(-.185, h - .035, -.05), (.185, h - .035, -.05)], r, 5, caps=False); p.solid((0, h / 2, 0), (.42, h, .42)); p.solid((0, h + .2, -.24), (.42, .4, .05))
def garden_chair(p, stack=1, mat='plastic', y=0.0, up=0.045):
    """White one-piece plastic chair with a fan of slats in its round back; a stack shares one set of legs."""
    m = M[mat]; h = .44; q = sub(p, 0, 0, 0, y); a = np.linspace(0, math.pi, 9)
    for sx in (-1, 1):
        for sz in (-1, 1): q.box(m, (sx * .2, h / 2, sz * .2), (.05, h, .045), taper=.88)
    for i in range(stack):
        o = i * up; k = i == stack - 1; rbox(q, mat, (0, h + o, 0), (.45, .03, .44), .09, 3) if k else [q.box(m, (sx * .205, h + o, 0), (.03, .03, .40)) for sx in (-1, 1)] + [q.box(m, (0, h + o, .2), (.40, .032, .03))]
        lean = lambda x, v: (x, h + o + v, -.195 - .17 * v); q.tube(m, [lean(-.195, 0)] + [lean(-.205 * math.cos(t), .25 + .17 * math.sin(t)) for t in a] + [lean(.195, 0)], .019, 6 if k else 5)
        if k: [q.tube(m, [lean(.035 * s, .01), lean(.082 * s, .40 - .010 * s * s)], .013, 5) for s in (-2, -1, 0, 1, 2)]
        else: q.box(M['tag'], (.0, h + .005 + o, .217), (.1, .02, .004))
    q.solid((0, (h + stack * up) / 2, 0), (.44, h + stack * up, .44)); q.solid((0, h + .2 + stack * up / 2, -.24), (.44, .42 + stack * up, .06))
def tablet_chair(p, mat='green', arm=True):
    h = .46; rbox(p, mat, (0, h - .015, .01), (.47, .07, .46), .12, 4, .025); rbox(p, mat, (0, h + .27, -.21), (.45, .055, .34), .11, 4, .02, tilt=-.12, stand=True)
    for s in (-1, 1): p.tube(M['chair_leg'], [(s * .21, 0, .22), (s * .2, h - .05, .19), (s * .2, h - .05, -.17), (s * .21, 0, -.24)], .0115, 6); p.tube(M['chair_leg'], [(s * .17, h - .05, -.17), (s * .17, h + .3, -.255)], .0115, 5)
    if arm: p.tube(M['chair_leg'], [(-.235, h - .04, .05), (-.27, h + .2, .06), (-.24, h + .235, .2)], .011, 5); rbox(p, 'arm', (-.17, h + .245, .19), (.27, .018, .43), .08, 4, .004)
    p.solid((0, h / 2, 0), (.46, h, .46)); p.solid((0, h + .24, -.22), (.44, .4, .06))
# ---- on the walls ----
def curtain(p, w, h, mat='blue_curtain', rail=True, folds=None, z=.06):
    """Hanging cloth: real folds, top at y = h, bottom at 0."""
    n = max(8, round(w / .045)); x = np.linspace(-w / 2, w / 2, n + 1); V = []; UV = []; F = []; r = np.random.default_rng(int(w * 1000 + h * 10)); ph = r.uniform(0, 6, 3)
    for j, t in enumerate((1.0, .5, 0.0)):
        amp = .012 + .02 * (1 - t); zz = z + amp * np.sin(x * 58 + ph[0] + .6 * np.sin(x * 7 + ph[1])) + (1 - t) * .01 * np.sin(x * 9 + ph[2]); V += [(a, h * t, b) for a, b in zip(x, zz)]; UV += [(a / M[mat].tile[0], -h * t / M[mat].tile[1]) for a in x]
    for j in range(2):
        for i in range(n): a = j * (n + 1) + i; F += [(a, a + n + 1, a + 1), (a + 1, a + n + 1, a + n + 2)]
    p.g.tris(M[mat], p.pt(V), F, uv=UV, smooth=True); p.solid((0, h / 2, z), (w, h, .06))
    if rail: p.box(M['rail'], (0, h + .015, z), (w + .16, .022, .022))
def roller(p, w, h, mat='roller'): p.box(M['rail'], (0, h - .035, .05), (w, .07, .07)); p.panel(M[mat], (0, h / 2, .045), w - .04, h, fit=False, solid=True); p.box(M['rail'], (0, .012, .045), (w - .04, .022, .014))
def ac(p, w=1.0): p.box(M['ac'], (0, 0, .11), (w, .29, .21), taper=1.0, solid=True); p.box(M['black'], (0, -.095, .216), (w * .86, .05, .012)); p.box(M['ac'], (0, -.07, .226), (w * .86, .012, .03), tilt=.5); p.box(M['ac'], (0, .05, .218), (w * .985, .16, .012)); p.tube(M['cable'], [(w / 2 - .12, -.14, .05), (w / 2 - .08, -.35, .012), (w / 2 + .05, -.42, .012)], .007, 4, caps=False)
BOARDS = {}      # room -> the whiteboard its mission is written on (build.py puts it into the manifest)
def board(p, w, h, mat='board', frame='alu', tray=True, t=.02, tell=None, clear=(0, 0)):
    """clear: how much of the board to leave free, left and below (metres), when something is printed on it."""
    if tell: c = p.pt((clear[0] / 2, (h + clear[1]) / 2, t + .005)); BOARDS[tell] = dict(x=round(float(c[0]), 3), y=round(float(c[1]), 3), z=round(float(c[2]), 3), yaw=round(math.atan2(p.R[0, 2], p.R[2, 2]), 4), w=round(w - .05 - clear[0], 3), h=round(h - .05 - clear[1], 3))
    p.panel(M[mat], (0, h / 2, t), w, h, cuts=3); b = .022; f = M[frame]
    for x in (-w / 2, w / 2): p.box(f, (x, h / 2, t / 2 + .003), (b, h + b, t + .008))
    for y in (0, h): p.box(f, (0, y, t / 2 + .003), (w, b, t + .008))
    if tray: p.box(f, (0, -.012, t + .035), (w * .4, .012, .07))
    p.solid((0, h / 2, .012), (w, h, .024))
def screen(p, w, h, drop=.12):
    """Projector screen pulled down: white case, black border."""
    p.box(M['white_metal'], (0, h + drop + .04, .06), (w + .16, .085, .085), solid=True); p.box(M['black'], (0, (h + drop) / 2, .05), (w, h + drop, .004)); p.panel(M['screen_white'], (0, h / 2 + .03, .0535), w - .09, h - .02, cuts=5, fit=False); p.box(M['black'], (0, 0, .05), (w + .03, .03, .024)); p.solid((0, h / 2, .05), (w, h, .02))
def speaker(p): p.box(M['white_metal'], (0, 0, .1), (.17, .27, .16), solid=True); p.panel(M['mesh'], (0, 0, .181), .145, .24, fit=False); p.box(M['white_metal'], (0, 0, .02), (.05, .1, .04))
def projector(p, drop=.32): p.box(M['white_metal'], (0, -drop, 0), (.33, .1, .25), solid=True); cyl(p, M['white_metal'], (0, -drop + .05, 0), .02, drop - .05, 8); p.tube(M['dark'], [(.07, -drop, .12), (.07, -drop, .152)], .036, 14); p.tube(M['lens'], [(.07, -drop, .15), (.07, -drop, .1535)], .027, 14); [p.box(M['dark'], (-.166, -drop - .02 + .014 * i, 0), (.002, .006, .16)) for i in range(4)]; p.box(M['steel'], (0, -.01, 0), (.14, .02, .14))
def socket(p): p.box(M['white_metal'], (0, 0, .006), (.085, .085, .012)); p.box(M['grey'], (0, 0, .0125), (.04, .04, .003))
def exit_sign(p, mat='exit', hang=True, w=.40, h=.18):
    for s in (1, -1): q = sub(p, 0, 0, 0 if s > 0 else math.pi); q.panel(M[mat], (0, -.13, .009), w, h)
    p.box(M['white_metal'], (0, -.13, 0), (w + .01, h + .01, .016)); p.box(M['white_metal'], (0, -.02, 0), (w * .7, .04, .05))
def lockers(p, w, h=2.55, n=None, split=1.0, d=.02, mat='cupboard', handles=True, chain=False):
    """Row of flat cupboard doors on the wall line."""
    n = n or max(1, round(w / .45)); p.box(M[mat], (0, h / 2, d / 2), (w, h, d)); dw = w / n
    for i in range(n):
        x = -w / 2 + dw * (i + .5)
        for y0, y1 in ((.08, split), (split, h - .02)) if split else ((.08, h - .02),): p.box(M[mat], (x, (y0 + y1) / 2, d + .009), (dw - .008, y1 - y0 - .01, .018))
        if handles:
            s = 1 if i % 2 == 0 else -1
            for y in ((split - .09, split + .09) if split else (1.05,)): p.tube(M['steel'], [(x + s * (dw / 2 - .04), y, d + .018), (x + s * (dw / 2 - .05), y, d + .05), (x + s * (dw / 2 - .16), y, d + .05), (x + s * (dw / 2 - .17), y, d + .018)], .006, 4)
        if chain and i % 2 == 0 and split: p.tube(M['steel'], [(x + dw / 2 - .1, split - .09, d + .05), (x + dw / 2 - .03, split - .15, d + .06), (x + dw / 2 + .06, split - .1, d + .05)], .009, 4); p.box(M['brass'], (x + dw / 2, split - .19, d + .06), (.045, .055, .02))
    p.solid((0, h / 2, d), (w, h, .05))
def cabinet(p, w, h, d, mat='cupboard', doors=2, handle='steel'):
    p.box(M[mat], (0, h / 2, d / 2), (w, h, d), solid=True)
    for i in range(doors): x = -w / 2 + w / doors * (i + .5); p.box(M[mat], (x, h / 2, d + .008), (w / doors - .008, h - .03, .016)); p.box(M[handle], (x + (w / doors / 2 - .04) * (1 if i % 2 == 0 else -1), h * .55, d + .025), (.014, .13, .02))
def bin_(p, mat='grey', h=.62, r=.19, bag=True):
    p.box(M[mat], (0, h / 2, 0), (.36, h, .3), taper=.8, solid=True)
    if bag: p.box(M['black'], (0, h - .03, 0), (.385, .1, .325)); p.box(M['dark'], (0, h + .021, 0), (.33, .002, .27))
def broom(p): p.tube(M['broom'], [(0, .06, .28), (.12, 1.5, .02)], .012, 6); p.box(M['blue'], (0, .08, .28), (.3, .05, .05)); p.box(M['blue_seat'], (0, .03, .28), (.3, .06, .035))
def fountain(p):
    """Steel drinking fountain with the blue lip."""
    p.box(M['steel_brushed'], (0, .46, .19), (.42, .92, .38), solid=True); p.box(M['blue_lip'], (0, .955, .2), (.45, .05, .41)); p.box(M['steel_brushed'], (0, .985, .2), (.42, .012, .37)); p.box(M['dark'], (0, .992, .22), (.28, .003, .2)); p.tube(M['chrome'], [(-.1, .98, .1), (-.1, 1.2, .1), (-.1, 1.24, .15), (-.1, 1.2, .19)], .011, 6); p.box(M['blue'], (.12, 1.0, .1), (.05, .04, .05))
def detector(p): cyl(p, M['white_metal'], (0, -.045, 0), .05, .045, 12, r2=.055)
def round_speaker(p): cyl(p, M['white_metal'], (0, -.012, 0), .13, .012, 20); cyl(p, M['mesh'], (0, -.014, 0), .1, .004, 20)
def lamp(p, s=.58): p.box(M['rail'], (0, -.003, 0), (s + .03, .012, s + .03)); o = p.pt((-s / 2, -.013, -s / 2)); p.g.grid(M['lamp'], o, p.R @ np.array([1., 0, 0]), p.R @ np.array([0, 0, 1.]), [0, s], [0, s], solid=False)
def round_lamp(p): n = 18; a = np.arange(n) * 2 * math.pi / n; V = [(.13 * math.cos(t), .13 * math.sin(t), 0) for t in a] + [(.125 * math.cos(t), .125 * math.sin(t), .05) for t in a] + [(0, 0, .065)]; p.g.tris(M['lamp'], p.pt(V), [f for i in range(n) for f in ((i, (i + 1) % n, i + n), ((i + 1) % n, (i + 1) % n + n, i + n), (2 * n, i + n, (i + 1) % n + n))], smooth=True)
def fire_call(p): p.box(M['red'], (0, 0, .025), (.1, .13, .05)); p.box(M['white_metal'], (0, -.015, .051), (.06, .05, .003))
def plate(p, mat, w, h, t=.006): p.box(M['white_metal'], (0, 0, t / 2), (w, h, t)); p.panel(M[mat], (0, 0, t + .001), w, h)
def rail(p_pts, g, mat='tube_white', h=1.0, bars=.12, r=.024, solid=True, low=.09, ends=True):
    """Railing along world points (x, y, z): top bar, second bar, uprights."""
    P = [np.array(q, float) for q in p_pts]; w = Place(g, 0, 0, 0); m = M[mat]; up = np.array([0, 1., 0])
    w.tube(m, [q + up * h for q in P], r, 8); w.tube(m, [q + up * (h - .11) for q in P], r * .6, 6); w.tube(m, [q + up * low for q in P], r * .6, 6)
    for a, b in zip(P, P[1:]):
        L = np.linalg.norm((b - a)[[0, 2]]); n = max(1, round(L / bars))
        for i in range(n + 1): q = a + (b - a) * i / n; big = i in (0, n); w.tube(m, [q + up * (0 if big else low), q + up * (h - (0 if big else .11))], r * .95 if big else .008, 6 if big else 4, caps=False)
        if solid: V = [a, b, b + up * h, a + up * h]; g.collide(V, [(0, 1, 2), (0, 2, 3)])
def handrail(g, pts, mat='tube_white', r=.022): Place(g, 0, 0, 0).tube(M[mat], pts, r, 8)
