"""Floor 2 ("Vardi 1" scan): the diagonal hall, rooms 1 to 4, the art room, the glass room and staircase 2.
Corners are pixels of the viewer's floor plan (23.08 px per metre); the plan is turned onto floor 3 at staircase 1 and the elevator, which both scans show."""
import math
import numpy as np
from kit import Place
from looks import ALL as M
from shell import cuts, runs, Room, window, louvre, door, moving
from things import *
import props as pr
from floor3 import S, lights, daylight, cyl_front, stair_frame
K = 23.08; H = 2.63; TILE = 1.205
U1, N1 = np.array([.6523, .758]), np.array([.758, -.6523]); U2, N2 = np.array([.7671, -.6416]), np.array([-.6416, -.7671])          # along / out of the painted wall, on the plan and in the building
def P(x, y): p = np.array([x, y], float); return (p @ U1 / K - 26.42) * U2 + (p @ N1 / K - 28.16) * N2 - np.array([800, 560]) * S
O_, EX, EY = P(0, 0), P(1, 0) - P(0, 0), P(0, 1) - P(0, 0); INV = np.linalg.inv(np.array([EX, EY]).T); inv = lambda w: tuple(INV @ (np.array(w) - O_))
A0 = math.atan2(EY[0], EY[1]); ROT = math.atan2(EX[1], EX[0]); ROTD = math.atan2(U2[1], U2[0])                                      # turn of plan-up, of plan-right and of the diagonal
D = lambda s, o=0.0: tuple(np.array([480.5, 183.5]) + U1 * s * K - N1 * o * K)                                                   # s metres along the painted wall, o metres in front of it
F_, SYAW, SW = stair_frame(); SA, SB = inv(F_(0, 4.76)), inv(F_(SW, 4.76))
C0, P1, P2, P3 = D(0), D(0, 1.5), D(.45, 1.5), D(.45, 2.47); E0 = (532, 329.5)
HALL = [C0, (820, 578), (953.5, 578), (953.5, 617), (940, 622), (853.5, 632), (832, 632), (832, 641), (745, 641), (745, 604), (739.5, 604), (739.5, 661), (709, 661), (709, 605), (488, 605), (488, 577), (479, 577), (479, 549), (583, 549), (604, 526.5), (623, 549.5), (660, 549.5), (697.5, 516.5),
        (616, 431.5), SB, SA, (561, 367.5), (556.5, 358.5), (542, 369.5), (522, 348), (537, 335), E0, P3, P2, P1]
ROOM1 = [(272, 226.5), (414.5, 106), (479.5, 182), (338, 302.5)]; ROOM2 = [(339, 303.5), (436, 221.5), (528, 332), (431.5, 412.5)]; ROOM3 = [(371.5, 549), (476, 549), (477, 743), (371.5, 743)]
ROOM4 = [(955.5, 579), (1072.5, 579), (1072.5, 743), (1013, 743), (1013, 761), (997, 761), (997, 743), (983.5, 743), (943, 624.5), (955.5, 620)]
ART = [(483.5, 610.5), (657, 610.5), (657, 623), (704, 623), (704, 673), (739.5, 673), (739.5, 731), (707, 731), (707, 741), (483.5, 741)]; GLASS = [(745, 641), (849.5, 641), (886, 743), (745, 743)]

class Spot:
    """Places on one room: on(x, y) finds the wall by a plan point, at(x, y) stands on the floor (turn 0 = back to plan-up)."""
    def __init__(s, g, pts, h): s.g = g; s.r = Room(g, [tuple(P(*p)) for p in pts], 0.0, h)
    def e(s, x, y): return s.r.wall(P(x, y))
    def hole(s, x, y, w, y0, y1, dep=.05): return s.r.hole(P(x, y), w, y0, y1, dep, s.e(x, y))
    def on(s, x, y, h=0.0, out=0.0, turn=0.0): e = s.e(x, y); return e.at(e.where(P(x, y)), h, out, turn)
    def at(s, x, y, turn=0.0, h=0.0): q = P(x, y); return Place(s.g, q[0], q[1], A0 + turn, h)
def pic_uv(L, h0=TILE): return lambda s, y: (s / L, (H - y) / (H - h0))
def picture(e, a, b, mat, L=None): e.pics.append((a, b, TILE, H, M[mat], lambda s, y: ((s - a) / (L or b - a), (H - y) / (H - TILE))))
def win(sp, L, x, y, w, h, sill, power=2.4, dep=.16, **k): sp.hole(x, y, w, sill, sill + h, dep); return lambda: (window(sp.on(x, y, sill), w, h, depth=min(.1, dep - .04), **k), daylight(L, sp.on(x, y, sill), w, h, power, 5))
def fgrid(g, mat, o, u, v, us, vs, n, **k):
    """grid whose front looks along n."""
    o, u, v = (np.asarray(a, float) for a in (o, u, v))
    if np.cross(u, v) @ np.asarray(n, float) < 0: o = o + u * (us[0] + us[-1]); u = -u; us = [us[0] + us[-1] - t for t in us][::-1]
    g.grid(mat, o, u, v, us, vs, **k)

# ---------- things only this floor has ----------
def drum(p, r=.32):
    """Kiln-room air filter: cream drum, ribbed hose, round intake."""
    cyl(p, M['drum'], (0, .12, 0), r, .75, 22); cyl(p, M['blue'], (0, .86, 0), r + .012, .03, 22); cyl(p, M['black'], (0, 0, 0), r * .8, .12, 14); pts = [(0, .89, 0), (.02, 1.15, 0), (.0, 1.4, .06), (0, 1.62, .12)]
    p.tube(M['pipe'], pts, .085, 10)
    for i in range(9): t = i / 8 * 2.999; k = int(t); a, b = np.array(pts[k]), np.array(pts[min(k + 1, 3)]); c = a + (b - a) * (t - k); cyl(p, M['chair'], tuple(c - [0, .012, 0]), .096, .022, 12)
    p.box(M['drum'], (0, 1.78, .1), (.3, .34, .26)); q = sub(p, 0, .23, 0, 1.8); cyl_front(q, M['drum'], .2, .06, 20); p.solid((0, .6, 0), (r * 1.8, 1.2, r * 1.8)); p.solid((0, 1.75, .1), (.34, .45, .4))
def easel(p, t=0.0):
    for x in (-.24, .24): p.tube(M['sand'], [(x, 0, .22), (x * .35, 1.75, 0)], .016, 4)
    p.tube(M['sand'], [(0, 0, -.25), (0, 1.55, .02)], .016, 4)
    for y in (.55, .95): p.box(M['sand'], (0, y, .15 - y * .06), (.44, .05, .03))
def charger(p, w=.75, d=.62, h=1.02, crate=None):
    """Laptop charging cart: perforated steel box on castors."""
    p.box(M['cart_grey'], (0, .1 + (h - .1) / 2, 0), (w, h - .1, d), solid=True); p.box(M['white_metal'], (0, h + .015, 0), (w + .03, .03, d + .03)); p.panel(M['mesh'], (0, .55, d / 2 + .002), w * .74, .72, fit=False); p.tube(M['steel'], [(-w / 2 - .01, h - .1, .2), (-w / 2 - .09, h - .06, .2), (-w / 2 - .09, h - .06, -.2), (-w / 2 - .01, h - .1, -.2)], .012, 6)
    for x in (-w / 2 + .08, w / 2 - .08):
        for z in (-d / 2 + .08, d / 2 - .08): p.box(M['black'], (x, .05, z), (.035, .1, .1))
    if crate: pr.tray(sub(p, .05, 0, 0, h + .03), .42, .32, .17, 'crate', 5); p.tube(M['black'], [(-.2, h + .03, .1), (-.24, h + .5, -.1), (-.22, h + .75, -.26)], .009, 5); p.tube(M['white_metal'], [(-.12, h + .03, .1), (-.18, h + .4, -.1), (-.2, h + .72, -.26)], .009, 5)
def trolley(p):
    """Black two-deck utility cart."""
    for y in (.2, .78): p.box(M['chair'], (0, y, 0), (.5, .035, .86)); [p.box(M['chair'], (x, y + .035, 0), (.02, .07, .86)) for x in (-.24, .24)]; [p.box(M['chair'], (0, y + .035, z), (.5, .07, .02)) for z in (-.42, .42)]
    for x in (-.21, .21):
        for z in (-.38, .38): p.box(M['black'], (x, .47, z), (.045, .6, .045)); cyl(p, M['black'], (x, 0, z), .045, .1, 10)
    p.tube(M['black'], [(-.21, .8, -.4), (-.21, .98, -.5), (.21, .98, -.5), (.21, .8, -.4)], .018, 6); p.solid((0, .45, 0), (.52, .85, .9))
def wheel_board(p, w=1.7, h=1.05, tell=None): [p.box(M['brownmetal'], (x, .95, 0), (.035, 1.9, .035)) or p.box(M['brownmetal'], (x, .06, 0), (.045, .04, .6)) for x in (-w / 2, w / 2)]; board(sub(p, 0, .02, 0, .72), w - .05, h, 'board_blank', tray=True, tell=tell)
def vent(p, r=.17): cyl_front(p, M['drum'], r, .035, 22); cyl_front(p.at_z(0, 0, .036), M['pipe'], r * .72, .006, 22); cyl_front(p.at_z(0, 0, .043), M['drum'], r * .3, .008, 14)
def wall_clock(p, r=.16): cyl_front(p, M['black'], r + .012, .03, 24); p.panel(M['clock'], (0, 0, .032), r * 1.5, r * 1.5)
def tv(p, w=1.65, h=.95): p.box(M['black'], (0, 0, .05), (w, h, .05), solid=True); p.panel(M['screen_off'], (0, 0, .076), w - .03, h - .03)
def carton(p, w=.45, h=.35, d=.35, mat='carton'): pr.carton2(p, w, h, d, int(w * 100) % 3) if mat == 'carton' else (pr.tray(p, w, d, h * .6, mat, int(w * 100)), p.solid((0, h / 2, 0), (w, h, d)))
def teacher_desk(p, w=1.35, d=.68): p.box(M['cream'], (0, .735, 0), (w, .03, d)); [p.box(M['cream'], (x, .36, 0), (.03, .72, d - .1)) for x in (-w / 2 + .05, w / 2 - .05)]; p.box(M['cream'], (0, .5, -d / 2 + .1), (w - .1, .4, .02)); p.box(M['sand'], (w / 2 - .28, .62, 0), (.42, .18, d - .12)); p.solid((0, .37, 0), (w, .75, d))
def tower(p, y=0.0): p.box(M['black'], (0, y + .21, 0), (.19, .4, .42)); p.panel(M['screen_off'], (0, y + .3, .2115), .15, .12, fit=False); p.box(M['blue_lip'], (0, y + .2, .212), (.03, .012, .004)); p.solid((0, y + .2, 0), (.2, .42, .42))
def rowp(a, b, n): return [tuple(np.array(a) + (np.array(b) - np.array(a)) * i / max(n - 1, 1)) for i in range(n)]

# ---------- rooms ----------
def hall(g, L):
    s = Spot(g, HALL, H); r = s.r; W = s.e(*D(11)); assert abs(W.where(P(*C0))) < .01
    n = 4; ROW = 2048 / 300
    for i in range(n): a, b = ROW * i, min(ROW * (i + 1), W.L); W.pics.append((a, b, TILE, H, M['mural2'], (lambda i: lambda q, y: (np.clip((q - ROW * i) / ROW, .0004, .9996), (i + np.clip((H - y) / 1.425, .003, .997)) / n))(i)))
    lou = [(1.433, 2.334, 1.292, 2.317, 16), (6.246, 7.50, 1.871, 2.269, 5), (16.24, 18.512, 1.278, 1.618, 5), (17.909, 20.183, 2.175, 2.511, 5)]; wn = [(3.815, 4.881, .72, 1.10, 2), (8.229, 8.538, 2.282, 2.605, 1), (9.001, 10.307, 1.0, 2.162, 2), (13.615, 14.689, 1.852, 2.479, 2)]
    for a, b, y0, y1, _ in lou + wn: r.hole((a + b) / 2, b - a, y0, y1, .16, W)
    s.hole(905, 578, 1.48, 1.13, 2.02, .16); I = s.e(500, 293); LI = I.L; picture(I, 0, 4.90, 'globe'); picture(s.e(530, 549), 0, 4.51, 'quotes'); e = s.e(640, 549.5); picture(e, 0, e.L, 'poem', 1.62); e = s.e(613, 538); picture(e, 0, e.L, 'circle'); e = s.e(*D(.45, 2.0)); picture(e, 0, e.L, 'bubble'); al = s.e(593, 538); picture(al, 0, .40, 'wall_e')
    dr = dict(d1=(s.e(*D(0, .7)), .82, .95, 2.04, 'r', 1.42), d2=(I, LI - .50, .95, 2.13, 'r', 1.40), d3=(s.e(479, 563), None, .95, 2.04, 'r', 1.50), d4=(s.e(953.5, 598), None, .90, 2.04, 'l', 1.50), d_girls=(al, .89, .90, 2.08, 'l', 0))
    dr['d3'] = (dr['d3'][0], dr['d3'][0].where(P(479, 563)), *dr['d3'][2:]); dr['d4'] = (dr['d4'][0], dr['d4'][0].where(P(953.5, 598)), *dr['d4'][2:])
    for k, (e, c, w, h, *_ ) in dr.items(): r.hole(c, w, 0, h, .06, e)
    s.hole(709, 645, .98, 0, 2.01, .11); small = s.e(530, 549); r.hole(2.21, .62, 1.70, 2.16, .10, small); lift = s.hole(532, 358.7, .95, 0, 2.18, .12)
    skips = [s.e(588, 399), s.e(790, 641), s.e(897, 627)]
    for e in skips: e.skip = True
    r.build(None, None, M['plaster'], M['hall_tile'], TILE, sill=M['hall_floor'])
    from shapely.geometry import Polygon
    diag = Polygon([tuple(P(*p)) for p in (D(-3, -3), (840, 560), (820, 578), (697.5, 516.5), (640, 470), (400, 470), (330, 250))]); a, b = r.P.intersection(diag), r.P.difference(diag); org = tuple(P(*C0)); shelf = Polygon([tuple(P(*p)) for p in (P1, P2, P3, D(1.2, 2.47), D(1.2, 0), C0)])
    for part, rot, o in ((a, ROTD, org), (b, ROT, tuple(P(820, 578)))): g.poly(M['hall_floor'], part, 0, True, .36, rot=rot, org=o); g.poly(M['ceiling'], part, H, False, .3, rot=rot, org=o)
    for a, b, y0, y1, k in lou: louvre(W.at((a + b) / 2, y0, -.02), b - a, y1 - y0, slats=k); (W.at((a + b) / 2, y0, -.02).box(M['teal'], (0, (y1 - y0) / 2, .004), (.05, y1 - y0, .05)) if b - a > 2 else None)
    for a, b, y0, y1, k in wn: window(W.at((a + b) / 2, y0), b - a, y1 - y0, panes=k, handles=k > 1 and y1 - y0 > .5); daylight(L, W.at((a + b) / 2, y0), b - a, y1 - y0, 3.0)
    window(s.on(905, 578, 1.13), 1.48, .89); daylight(L, s.on(905, 578, 1.13), 1.48, .89, 3.2)
    q = small.at(2.21, 1.70); window(q, .62, .46, panes=1, handles=False); q.panel(M['frost'], (0, .23, -.09), .5, .36, fit=False); q.box(M['black'], (.27, .22, .0), (.03, .16, .05))
    for k, (e, c, w, h, hinge, op) in dr.items(): door(e.at(c), w, h, k, open=op, hinge=hinge, grille=k == 'd_girls', **(dict(shut='Toilets') if k == 'd_girls' else dict(leaf='room' + k[1])))
    for d in (-.02, .02): I.at(LI - .50, 2.42).box(M['green_paint'], (0, 0, .004), (.98, .34, .006)) if d > 0 else None
    # elevator
    e, a, b = lift; q = e.at((a + b) / 2); g.lifts.append((2, q.pt((0, 0, .75)), math.atan2(q.R[0, 2], q.R[2, 2])))
    for x in (-.215, .215): q.panel(M['lift'], (x, 1.05, -.1), .43, 2.1, fit=False, solid=True)
    q.box(M['dark'], (0, 1.05, -.097), (.006, 2.1, .004)); [q.box(M['steel_brushed'], (x, 1.09, -.05), (.05, 2.18, .13)) for x in (-.45, .45)]; q.box(M['steel_brushed'], (0, 2.14, -.05), (.95, .08, .13)); q.box(M['white_metal'], (0, 2.42, .16), (1.2, .4, .3))
    def pad(q, w, d, z=.03): fgrid(g, M['tactile'], q.pt((-w / 2, .006, z)), q.R @ np.array([1., 0, 0]), q.R @ np.array([0, 0, 1.]), [0, w], [0, d], (0, 1, 0), solid=False)
    pad(q, 1.05, .6); p = s.on(529, 341.5, 1.1); p.box(M['white_metal'], (0, 0, .015), (.09, .3, .03)); p.box(M['black'], (0, .02, .031), (.05, .2, .004)); plate(s.on(531, 339, 1.72), 's_floor3', .15, .2) if False else None
    p = s.on(558.7, 363, 2.27); fire_call(p); plate(s.on(558.7, 363, 1.72), 's_defib', .3, .38); plate(s.on(558.7, 363, 1.36), 's_green', .26, .3)
    m = (np.array(SA) + SB) / 2; q = Place(g, *P(*(m + np.array([-1.0, -1.16]) * 17)), SYAW, 0); pad(q, 1.7, .62, -.35)
    w = Place(g, *F_(SW - .015, 4.22), math.atan2(*(-(F_(1, 0) - F_(0, 0)))), 0); plate(w.at_z(0, 1.48, 0), 'dir2', .42, 1.0); plate(w.at_z(0, 2.14, 0), 's_stair1', .42, .15)
    # the wall after the stairs: cupboards with the fire hose, carts
    X = s.e(650, 470); lockers(X.at(.95), 1.5, H - .03, 3, split=0, handles=False); plate(X.at(.75, 1.62, .04), 's_fire2', .12, .2); trolley(X.at(.55, 0, .52, .05)); charger(X.at(1.55, 0, .42), crate=True); charger(X.at(2.42, 0, .42, .04)); [X.at(2.9, 0, .03).tube(M['white_metal'], [(x, 1.2, 0), (x, H, 0)], .02, 6) for x in (0, .08)]
    C = s.e(679, 533); q = C.at(.11 + .92, .1, .004); q.box(M['white_metal'], (0, 1.22, .006), (1.86, 2.46, .012))
    for x, y0, y1, ww in ((-.445, .05, 2.11, .87), (.445, .05, 2.11, .87), (0, 2.15, 2.42, 1.76)): q.box(M['door'], (x, (y0 + y1) / 2, .02), (ww, y1 - y0, .02)); 
    q.box(M['grey'], (.47, .5, .033), (.32, .34, .006)); [q.box(M['white_metal'], (.47, .38 + i * .048, .04), (.3, .01, .02), tilt=.6) for i in range(6)]; q.solid((0, 1.2, .015), (1.86, 2.46, .03))
    plate(q.at_z(-.4, 1.4, .031), 's_green', .2, .14); plate(q.at_z(.36, 1.73, .031), 's_fire2', .1, .2); plate(q.at_z(-.08, 1.42, .031), 's_elec', .1, .14); plate(q.at_z(.08, 1.42, .031), 's_elec', .1, .14); exit_box = C.at(-.02 + .06, 1.62); exit_box.box(M['s_elec_y'], (0, 0, .03), (.06, .1, .07))
    # along the painted wall: folding tables with a second one upside down on top, chairs
    for i in range(5): tube_table(W.at(5.15 + 1.24 * i, 0, .36), 1.22, .64, top='table', edge='edge', up=True)
    tube_table(W.at(12.0, 0, .38), 1.22, .62); garden_chair(W.at(2.75, 0, .42, .08), 7); garden_chair(W.at(3.5, 0, .42, -.05), 6)
    for i in (0, 1, 3, 4): garden_chair(W.at(5.15 + 1.24 * i, 0, 1.02, math.pi + .1 * (i - 2)))
    # west wing: pale blue cupboards with the classes' models on top
    e = s.e(600, 605); c = lambda x: e.where(P(x, 605)); xs = np.linspace(700, 512, 9)
    for i, (x0, x1) in enumerate(zip(xs, xs[1:])): q = e.at((c(x0) + c(x1)) / 2); ww = abs(c(x0) - c(x1)); q.box(M['cupboard'], (0, .52, .215), (ww - .004, 1.04, .43), solid=True); q.box(M['white_metal'], (0, 1.055, .22), (ww, .03, .46)); [q.box(M['paleblue'], (d * ww / 4, .53, .438), (ww / 2 - .02, .94, .018)) for d in (-1, 1)]; [q.box(M['steel'], (d * .03, .72, .455), (.012, .12, .02)) for d in (-1, 1)]; q2 = sub(q, 0, .22, 0, 1.071); [pr.wood_model(sub(q2, x, 0, .2 * d_), i + j_) for j_, (x, d_) in enumerate(((-ww * .26, 1), (ww * .24, -1)))] if i >= 6 else pr.clay(q2, ww * .86, 40 + i, 7 if i % 2 else 5); (pr.stack(sub(q2, ww * .42, -.06, .1), i, 3) if i == 2 else pr.carton2(sub(q2, -ww * .3, -.02, .06), .4, .24, .26, 1, True, solid=False) if i == 5 else None)
    for x in (690, 620, 545): vent(s.on(x, 605, 2.2), .11)
    flip_table(s.at(577, 580), 1.5, .62); pr.iron(s.at(568, 580, .5, .7415)); pr.papers(s.at(586, 580, 0, .7415), 17, 3, .16); shell_chair(s.at(570, 573, math.pi + .2), 'grey_seat'); fountain(s.on(488, 591)); exit_sign(s.at(560, 577, math.pi / 2, H), w=.36)
    # by the glass room: chair stacks, the grey machine
    charger(s.at(758, 588, .05), .7, .66, 1.08); [garden_chair(s.at(x, y, t), k) for x, y, t, k in ((754, 620, 0, 14), (766.5, 620, .05, 12), (779, 621, -.05, 9))]
    q = s.on(953.5, 584, 2.3); exit_sign(s.at(880, 598, math.pi / 2, H), w=.36); exit_sign(s.at(*D(12.5, 1.3), 0, H), w=.36); fire_call(s.on(843, 632.5, 2.3)); plate(s.on(848, 632.3, 1.75), 's_fire2', .1, .18)
    for x, y in (D(4, 1.2), D(11, 1.2), D(17.5, 1.4), (600, 577), (860, 600)): detector(s.at(x, y, 0, H))
    for x, y in (D(7, 1.0), D(14, 1.2), (650, 580)): round_speaker(s.at(x, y, 0, H))
    lights(L, g, [tuple(P(*D(t, 1.2))) for t in (1.5, 3.9, 6.3, 8.7, 11.1, 13.5, 15.9)], H - .004, 7.5, yaw=math.atan2(N2[0], N2[1])); lights(L, g, [tuple(P(x, y)) for x, y in ((510, 577), (565, 577), (620, 577), (675, 577), (724, 640), (724, 590), (770, 565), (815, 600), (870, 600), (925, 600), (735, 525))], H - .004, 7.0, yaw=A0)
    return r

def room1(g, L):
    s = Spot(g, ROOM1, 2.60); a, b, c, d = (np.array(p, float) for p in ROOM1); u, v = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b); NW = lambda m: tuple(a + u * m * K); NE = lambda m: tuple(b + v * m * K); SE = lambda m: tuple(c - u * m * K); SW_ = lambda m: tuple(d - v * m * K)
    s.r.hole(P(*D(0, .82)), .95, 0, 2.04, .05, s.e(*SE(1)))
    w = [win(s, L, *NW(2.45), 1.75, 1.35, .75, transom=.3), win(s, L, *NW(6.35), .4, .5, 1.95, 1, panes=1, handles=False), win(s, L, *NE(2.0), 2.7, .96, .93, panes=4), win(s, L, *SW_(.85), .95, 1.2, .82)]
    s.r.build(M['room_floor2'], M['ceiling'], M['plaster'], skirt=M['dark_skirting'], floor_rot=ROTD, org=tuple(P(*c))); [f() for f in w]
    curtain(s.on(*NW(2.85), .55), 1.2, 1.62); curtain(s.on(*NW(6.35), 1.85), .5, .66); curtain(s.on(*NE(1.05), .72), 1.35, 1.28); curtain(s.on(*NE(3.05), .72), 1.45, 1.28); curtain(s.on(*SW_(1.18), .55), .62, 1.6)
    ac(s.on(*NW(.95), 2.32)); ac(s.on(*NW(5.1), 2.32)); board(s.on(*SW_(2.75), 1.1), 2.35, 1.2, 'board_blank', tray=False); [socket(s.on(*SW_(x), 1.0)) for x in (1.9, 2.2, 2.6, 3.2, 3.5)]
    board(s.on(*SE(3.75), .95), 3.5, 1.2, tell='room1'); board(s.on(*SE(1.62), 1.0), .6, 1.15, 'pin', tray=False); q = s.on(*SE(3.7), 2.42); q.box(M['white_metal'], (0, 0, .07), (2.6, .09, .09)); speaker(s.on(*SE(5.8), 2.25)); speaker(s.on(*SE(1.9), 2.35)); broom(s.on(*SE(1.25))); cabinet(s.on(*SE(7.5)), .85, .85, .45)
    for i, m in enumerate((1.75, 3.2, 4.65, 6.1)): flip_table(s.on(*NW(m), 0, .42), 1.42, .7); pr.used(s.on(*NW(m), .7415, .42), (1, 3, 2, 6)[i])
    flip_table(s.on(*NE(.8), 0, .40), 1.38, .66); pr.used(s.on(*NE(.8), .7415, .40), 7); pr.pinned(s.on(*SE(1.62), 1.575, .021), .55, 1.1, 21); q = s.on(*SE(7.5), .85, .22); pr.stack(sub(q, -.2, 0), 5, 6); pr.row_books(sub(q, .15, -.04), .4, 3)
    teacher_desk(s.on(*SW_(2.7), 0, .38, math.pi), 1.8, .7); teacher_desk(s.on(*SW_(.72), 0, .42), 1.1, .7); pc(s.on(*SW_(.6), 0, .1), on='on6'); pr.used(s.on(*SW_(2.7), .751, .38, math.pi), 0); tower(s.on(*SW_(.22), .75, .32))
    for i, m in enumerate((1.3, 2.05, 2.8, 3.6, 4.4, 5.2, 6.1)): shell_chair(s.on(*NW(m), 0, 1.02 + .05 * (i % 2), math.pi + .12 * ((i * 7) % 5 - 2)), 'blue_shell' if i < 5 else 'blue_seat')
    shell_chair(s.on(*NE(.95), 0, 1.0, math.pi + .1), 'blue_seat')
    for i, m in enumerate((1.85, 2.5, 3.15)): shell_chair(s.on(*NE(m), 0, .36, .06 * (i - 1)), 'blue_seat' if i < 2 else 'grey_seat')
    for m, z, t in ((2.2, .9, math.pi), (2.9, .92, math.pi + .15), (3.55, .9, math.pi - .1)): shell_chair(s.on(*SW_(m), 0, z, t), 'blue_seat' if m > 3 else 'blue_shell')
    for m in (1.75, 2.3): shell_chair(s.on(*SE(m + .1), 0, .5, .1), 'blue_seat')
    projector(s.at(375, 205, .7, 2.60)); [detector(s.at(x, y, 0, 2.6)) for x, y in ((330, 235), (420, 165))]; round_speaker(s.at(395, 190, 0, 2.6))
    lights(L, g, [tuple(P(*(a + u * m * K + v * k * K))) for m in (1.0, 3.0, 5.0, 7.0) for k in (1.2, 3.1)], 2.596, 7.0, yaw=math.atan2(N2[0], N2[1])); return s.r

def room2(g, L):
    s = Spot(g, ROOM2, 2.60); a, b, c, d = (np.array(p, float) for p in ROOM2); u, v = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b); NW = lambda m: tuple(a + u * m * K); NE = lambda m: tuple(b + v * m * K); SE = lambda m: tuple(c - u * m * K); SW_ = lambda m: tuple(d - v * m * K)
    I_ = np.array(P3) + U1 * K * .50; s.r.hole(P(*I_), .95, 0, 2.13, .09, s.e(*NE(1.5)))
    w = [win(s, L, *SW_(2.8 + 1.15), 2.30, 1.28, 1.09)]; s.r.build(M['room_floor2'], M['ceiling'], M['plaster'], skirt=M['dark_skirting'], floor_rot=ROTD, org=tuple(P(*b))); [f() for f in w]
    roller(s.on(*SW_(3.32), 1.12, .04), 1.2, 1.24); roller(s.on(*SW_(4.62), 1.12, .04), 1.02, 1.24)
    board(s.on(*NW(2.55), .95), 3.3, 1.25); screen(s.on(*NW(2.1), 1.72, .03), 1.85, .62, .1); board(s.on(*NW(4.62), .98), .62, 1.22, 'pin', tray=False); cabinet(s.on(*NW(4.75)), .85, .92, .46); speaker(s.on(*NW(.75), 2.2)); speaker(s.on(*NW(3.6), 2.38)); bin_(s.on(*NW(4.05), 0, .4)); broom(s.on(*NW(5.32)))
    teacher_desk(s.on(*NW(.5), 0, .72, -math.pi / 2), 1.3, .7); pc(s.on(*SW_(5.95), 0, .42, -.6), z=.0, on='on0'); shell_chair(s.on(*NW(1.35), 0, .8, -math.pi / 2), 'grey_seat', 'chair_leg'); q = s.on(*NW(2.55), 0, .95, .5); trolley(q); [q.box(M['cart_grey'], (x, .83 + i * .026, z), (.34, .02, .24)) for i in range(3) for x, z in ((-.02, .18), (.03, -.16))]; shell_chair(s.on(*NW(1.75), 0, .75, .5), 'blue_seat')
    board(s.on(*NE(3.2), 1.0), 2.3, 1.2, 'board_blank', tray=False, tell='room2'); ac(s.on(*SE(1.4), 2.32)); ac(s.on(*SE(4.1), 2.32))
    for i, m in enumerate((2.75, 4.2, 5.5)): flip_table(s.on(*NE(m), 0, .4), 1.35, .66); pr.used(s.on(*NE(m), .7415, .4), (4, 0, 5)[i])
    for i, m in enumerate((1.1, 2.55, 4.0)): flip_table(s.on(*SE(m + .35), 0, .4), 1.38, .66); pr.used(s.on(*SE(m + .35), .7415, .4), (3, 6, 1)[i])
    for i, m in enumerate((1.3, 2.75, 4.2)): flip_table(s.on(*SW_(m), 0, .4), 1.4, .66); pr.used(s.on(*SW_(m), .7415, .4), (2, 7, 3)[i])
    q = s.on(*NW(4.75), .92, .23); pr.toolbox(sub(q, -.18, 0, .1)); pr.iron_solder(sub(q, .22, 0)); pr.pinned(s.on(*NW(4.62), 1.59, .021), .56, 1.15, 22); pr.poster(s.on(*SE(2.75), 1.75), 'parts', .55); pr.poster(s.on(*SE(.62), 1.7), 'check', .5); pr.used(s.on(*NW(.5), .751, .72, -math.pi / 2), 0)
    for i, m in enumerate((2.1, 2.75, 3.4, 4.1, 4.8)): shell_chair(s.on(*NE(m), 0, 1.0, math.pi + .14 * ((i * 3) % 4 - 1.5)), 'blue_shell' if i % 3 else 'blue_seat')
    for i, m in enumerate((1.2, 1.9, 2.6, 3.3, 4.0)): shell_chair(s.on(*SE(m), 0, 1.0, math.pi + .1 * ((i * 5) % 4 - 1.5)), 'blue_shell' if i % 2 else 'blue_seat')
    for i, m in enumerate((.95, 1.6, 2.25, 2.9, 3.6, 4.3)): shell_chair(s.on(*SW_(m), 0, 1.0, math.pi + .1 * ((i * 7) % 4 - 1.5)), 'blue_seat' if i == 3 else 'blue_shell')
    projector(s.at(412, 292, .7, 2.6)); detector(s.at(450, 320, 0, 2.6)); round_speaker(s.at(425, 345, 0, 2.6))
    lights(L, g, [tuple(P(*(a + u * m * K + v * k * K))) for m in (1.1, 2.9, 4.6) for k in (1.4, 3.2, 5.0)], 2.596, 6.5, yaw=math.atan2(N2[0], N2[1])); return s.r

def room3(g, L):
    s = Spot(g, ROOM3, 2.60); s.hole(476, 563, .95, 0, 2.04, .07); w = [win(s, L, 371.5, 696, 3.7, 1.15, .92, 2.4, panes=6), win(s, L, 393, 743, 1.0, 1.15, .92, 1.5), win(s, L, 371.5, 564, .3, .28, 2.16, .6, panes=1, handles=False), win(s, L, 447, 549, 1.2, 1.3, .82, 1.6)]
    s.r.build(M['room_floor2'], M['ceiling'], M['plaster'], skirt=M['dark_skirting'], floor_rot=ROT, org=tuple(P(476, 549))); [f() for f in w]
    for y in (663, 693, 725): curtain(s.on(371.5, y, .8), 1.28, 1.36)
    curtain(s.on(391, 743, .8), .95, 1.36); curtain(s.on(453, 549, .75), 1.0, 1.42); ac(s.on(371.5, 615, 2.3)); ac(s.on(425, 743, 2.3)); wall_clock(s.on(371.5, 688, 2.32), .13)
    q = s.on(437, 549, 2.33); q.box(M['rack'], (0, 0, .25), (.6, .46, .5), solid=True); q.panel(M['screen_off'], (0, .03, .502), .5, .34, fit=False); q.panel(M['mesh_dark'], (0, -.19, .503), .54, .05, fit=False); q = s.on(424, 549, 1.72); q.box(M['white_metal'], (0, 0, .05), (.34, .4, .1)); q.box(M['s_elec_y'], (0, .1, .102), (.1, .07, .004)); q.box(M['s_elec_y'], (0, -.28, .01), (.09, .08, .01))
    desk(s.on(371.5, 646), 8.3, leg='leg'); desk(s.on(402, 549), 1.35, leg='leg'); desk(s.on(420, 743), 3.0, leg='leg')
    rnd = np.random.default_rng(3); spots = [(371.5, y) for y in np.linspace(567, 728, 12)] + [(x, 549) for x in (393, 409)] + [(x, 743) for x in (395, 410, 425, 440)]
    for i, (x, y) in enumerate(spots):
        pc(s.on(x, y, 0, 0, rnd.uniform(-.06, .06)), size=.55, on={0: 'on4', 2: 'on0', 3: 'on3', 5: 'on2', 6: 'on5', 8: 'on0', 9: 'on6', 11: 'on3', 12: 'on4', 15: 'on1', 17: 'on3'}.get(i))
        if i % 3 == 1: pr.headset(s.on(x, y + (7.6 if x == 371.5 else 0), .7505, .4, i)) if x == 371.5 else None
        if i % 4 == 2 and x == 371.5 and i < 11: pr.papers(s.on(x, y + 7.6, .7505, .4), i, 2, .05)
        if i % 4 == 0 and x == 371.5: pr.bottle(s.on(x, y + 7.4, .7505, .25))
        if i not in (3, 7, 13, 16): shell_chair(s.on(x, y, 0, .76 + rnd.uniform(-.03, .03), math.pi + rnd.uniform(-.12, .12)), 'blue_seat')
    for i in range(3): [flip_table(s.at(x, 612 + 33.5 * i, math.pi / 2), 1.42, .7) for x in (416, 432.5)]; pr.used(s.at((416, 432.5, 416)[i], 612 + 33.5 * i, math.pi / 2, .7415), (6, 2, 0)[i])
    pr.cables(s.on(371.5, 646), 8.0, 3); pr.cables(s.on(420, 743), 2.8, 4)
    for x, y, t in ((403.5, 612, -math.pi / 2), (403.5, 640, -1.5), (403.5, 672, -1.65), (445, 620, 1.6), (445, 655, 1.4), (445, 685, math.pi / 2)): shell_chair(s.at(x, y, -t), 'blue_seat')
    board(s.on(477, 646, .95), 3.3, 1.25, tell='room3'); lockers(s.on(476, 590), .9, 2.3, 2, split=0); garden_chair(s.at(463, 562, .1), 5) if False else garden_chair(s.at(432, 560, .1), 5); bin_(s.at(422, 556)); broom(s.on(465, 549)); garden_chair(s.at(449, 729, math.pi + .3)); flip_table(s.on(477, 711, 0, .36), 1.9, .6); pr.used(s.on(477, 711, .7415, .36), 4, 1.5); speaker(s.on(477, 600, 2.35)); speaker(s.on(477, 692, 2.35))
    for x, y, t, w_ in ((380, 556, .1, .5), (380, 552, 0, .4)): carton(s.at(x, y, t, .78 if w_ == .4 else 0), w_, .28, .3)
    projector(s.at(430, 665, math.pi / 2, 2.6)); [detector(s.at(x, y, 0, 2.6)) for x, y in ((420, 590), (430, 710))]; lights(L, g, [tuple(P(x, y)) for x in (398, 452) for y in (572, 612, 652, 692, 728)], 2.596, 6.5, yaw=A0); return s.r

def room4(g, L):
    s = Spot(g, ROOM4, 2.61); s.hole(955.5, 598, .90, 0, 2.04, .05); y0 = 579
    w = [win(s, L, 1072.5, y0 + 3.315 * K, 1.65, 1.06, .77, transom=.3), win(s, L, 1072.5, y0 + 6.0 * K, 1.7, 1.06, .77, panes=3), win(s, L, 1060, 743, .9, 1.06, .77, 1.6), win(s, L, 1036, 579, 1.94, .45, .76, 1.4, panes=1, handles=False), win(s, L, 990, 579, .26, .5, .42, .6, panes=1, handles=False), win(s, L, 973, 579, 1.2, .62, 1.72, .8), win(s, L, 1005, 761, .6, .6, .42, 1.0, panes=1)]
    s.r.build(M['room_floor2'], M['ceiling'], M['plaster'], skirt=M['dark_skirting'], floor_rot=ROT, org=tuple(P(955.5, 579))); [f() for f in w]
    for y, ww in ((2.1, .8), (4.75, 1.25), (6.75, .7)): curtain(s.on(1072.5, y0 + y * K, .66), ww, 1.3)
    curtain(s.on(1062, 743, .66), .75, 1.3); curtain(s.on(972, 579, 1.62), 1.3, .85); louvre(s.on(1005, 761, 2.38, -.0), .66, .14, slats=2); louvre(s.on(1072.5, y0 + 1.1 * K, 2.36), .34, .13, slats=2)
    for a, b in (((1000, 579), 3.6), ((1072.5, 605), 1.8)): s.on(*a, .84).box(M['white'], (.6 if a[1] == 579 else 0, 0, .012), (b if a[1] != 579 else 2.4, .16, .024))
    m = lambda t: (943 + 40.5 * t, 624.5 + 118.5 * t); B = lambda t, *k: s.on(*m(t), *k); board(B(.46, .98), 2.7, 1.2, tell='room4'); board(B(.16, .98), .6, 1.2, 'pin', tray=False); q = B(.5, 2.44); q.box(M['white_metal'], (0, 0, .07), (2.3, .09, .09)); speaker(B(.76, 2.2)); cabinet(B(.055, 0, .0), .8, 1.0, .44); carton(B(.055, 1.0, .22), .4, .2, .3); broom(B(.19)); flip_table(B(.42, 0, .5), 1.4, .7); pr.used(B(.42, .7415, .5), 5); pr.pinned(B(.16, 1.58, .021), .55, 1.14, 24)
    bin_(s.on(946, 623.4, 0, .28), 'white_metal'); ac(s.on(1040, 743, 2.32)); teacher_desk(s.at(983, 722, math.pi / 2 - .33 + math.pi), 1.3, .7); pc(s.at(985, 722, math.pi / 2 + .5), z=0, on='on6'); pr.cup(s.at(980, 706, 0, .751), 6); pr.papers(s.at(985, 708, 1.4, .751), 9, 2, .08); shell_chair(s.at(1001, 716, -1.4), 'grey_seat', 'chair_leg')
    out = [(1052, 612 + i * 33) for i in range(4)]; inn = [(1020, 640 + i * 33) for i in range(3)]
    for i, (x, y) in enumerate(out + inn): flip_table(s.at(x, y, math.pi / 2), 1.4, .62); (pr.used(s.at(x, y, math.pi / 2, .7415), (3, 0, 2, 6, 7, 5, 1)[i]) if i != 1 else None)
    flip_table(s.at(1005, 605), 1.4, .62); flip_table(s.at(1036, 599), 1.0, .55) if False else None; rnd = np.random.default_rng(8)
    for x, y in out[:]: [shell_chair(s.at(1064.5, y + d, -math.pi / 2 + rnd.uniform(-.2, .2)), 'grey_seat', 'chair_leg') for d in (-7, 8)]
    for x, y in inn: [shell_chair(s.at(1036.5, y + d, -math.pi / 2 + rnd.uniform(-.2, .2)), 'grey_seat', 'chair_leg') for d in (-7, 8)]
    for x in (998, 1012): shell_chair(s.at(x, 591, rnd.uniform(-.2, .2)), 'grey_seat', 'chair_leg')
    projector(s.at(1012, 672, math.pi / 2, 2.61)); [detector(s.at(x, y, 0, 2.61)) for x, y in ((990, 640), (1030, 700))]; round_speaker(s.at(1000, 660, 0, 2.61)); lights(L, g, [tuple(P(x, y)) for x, y in ((985, 610), (1035, 610), (985, 665), (1035, 665), (1005, 715), (1050, 715))], 2.606, 8.0, yaw=A0); return s.r

def art(g, L):
    h = 2.69; s = Spot(g, ART, h); s.hole(704, 645, .98, 0, 2.01, .115); w = [win(s, L, 693, 741, .98, .99, 1.14, 2.6, panes=1), win(s, L, 588, 741, 1.01, .99, 1.14, 2.6, panes=1), win(s, L, 645, 741, 1.1, 1.0, 1.14, .5), win(s, L, 541, 741, .95, 1.0, 1.14, .5)]
    s.r.build(M['room_floor2'], M['ceiling'], M['plaster'], skirt=M['dark_skirting'], floor_rot=ROT, org=tuple(P(704, 610.5))); [f() for f in w]
    door(s.on(704, 645), .98, 2.01, 'd_art', open=1.5, hinge='l', leaf='art'); exit_sign(s.on(704, 645, 2.42, .05), hang=False); roller(s.on(645, 741, 1.1, .02), 1.16, 1.1); roller(s.on(541, 741, 1.1, .02), 1.0, 1.1)
    vent(s.on(672, 741, 2.3)); vent(s.on(612, 741, 2.3)); vent(s.on(483.5, 700, 2.36), .12); wall_clock(s.on(627, 741, 2.08), .13); [board(s.on(x, 741, 1.2), .95, .62, f'art{i}', 'white_metal', tray=False) for i, x in enumerate((670.6, 616, 565))]
    e = s.e(680, 623); lockers(e.at(e.L / 2), e.L, 2.2, 4, split=1.1)
    q = s.on(739.5, 728, 0, .0); cabinet(s.on(718, 731), .8, 2.0, .5); pr.carton2(s.on(713, 731, 2.0, .25, .1), .36, .26, .34, 2, solid=False); pr.flats(s.on(724, 731, 2.0, .25), .36, .4, 6, 14); drum(s.at(716, 682)); drum(s.at(494, 731, -.5), .36); [easel(s.on(739.5, y, 0, .32 + .05 * i, .1 * i)) for i, y in enumerate((686, 691, 696, 701, 706))]; desk(s.on(739.5, 718), .9, .5); shell_chair(s.at(727, 716, -1.4), 'grey_seat')
    # west side: shelves, boxes, crates
    pr.rack_shelf(s.on(483.5, 622), .95, 1.95, .42, seed=1); pr.rack_shelf(s.on(483.5, 647), 1.15, 2.1, .48, 'brownmetal', 6, 2, False); pr.rack_shelf(s.on(483.5, 674), .95, 1.95, .42, seed=3); board(s.on(483.5, 706, 1.25), 1.3, .8, 'art2', 'brownmetal', tray=False)
    for x, y, t, h_, k, m in ((491, 690, 0, 0, .5, 'carton'), (491, 690, .1, .36, .45, 'carton'), (491, 703, .1, 0, .5, 'carton'), (491, 703, 0, .36, .4, 'crate'), (497, 713, .3, 0, .45, 'crate_g'), (504, 734, 0, 0, .4, 'carton')): carton(s.at(x, y, t, h_), k, .34, .34, m)
    # north wall
    ac(s.on(512, 610.5, 2.45)); ac(s.on(622, 610.5, 2.45)); screen(s.on(552, 610.5, 1.0), 2.2, 1.35); speaker(s.on(522, 610.5, 2.25)); socket(s.on(590, 610.5, 1.7)); pr.rack_shelf(s.on(634, 610.5), 1.7, 2.05, .4, 'brownmetal', 5, 6, False); wheel_board(s.on(634, 610.5, 0, .52), 1.65, tell='art'); bin_(s.at(664, 632), 'black', .75); flip_table(s.on(506, 610.5, 0, .45), 1.1, .7, top='chair'); q = s.on(506, 610.5, .7415, .45); pr.flats(sub(q, -.2, 0, .1), .42, .5, 9, 7); q.box(M['purple'], (.25, .004, .05), (.3, .008, .24)); pr.cup(sub(q, .4, -.2), 3); shell_chair(s.at(505, 632, math.pi), 'blue_seat')
    # the big L of work tables
    def work(x, y, t, w_=1.5, d=.8): tube_table(s.at(x, y, t), w_, d, top='table', edge='sand', leg='grey'); pr.painting(s.at(x, y, t, .7425), int(x + y) % 9, w_ * .9)
    row = [(557 + i * 35, 703) for i in range(4)]; [work(*p, 0) for p in row]; work(541, 679.5, math.pi / 2, 1.24); work(541, 651, math.pi / 2, 1.24); work(684, 685, math.pi / 2, 1.4)
    rnd = np.random.default_rng(5)
    for i, x in enumerate((548, 564, 581, 598, 615, 632, 649, 666)): shell_chair(s.at(x, 720 + rnd.uniform(-1, 2), math.pi + rnd.uniform(-.2, .2)), 'grey_seat', 'chair_leg'); (shell_chair(s.at(x + 4, 688, rnd.uniform(-.25, .25)), 'grey_seat', 'chair_leg') if i % 2 and x < 660 else None)
    for y in (648, 664, 680): shell_chair(s.at(528, y, math.pi / 2 + rnd.uniform(-.2, .2)), 'grey_seat', 'chair_leg')
    desk(s.on(533, 741), 2.3, .55, leg='leg'); pr.papers(s.on(551, 741, .7505, .3), 13, 3, .12); pr.cables(s.on(533, 741), 2.1, 6); pc(s.on(518, 741), on='on0'); q = s.on(540, 741, .75, .28); q.box(M['cart_grey'], (0, .13, 0), (.45, .26, .36)); q.box(M['dark'], (0, .2, .181), (.36, .05, .004)); tower(s.on(526, 741, .75, .25)); projector(s.at(560, 672, 0, h)); [detector(s.at(x, y, 0, h)) for x, y in ((540, 650), (640, 660))]; round_speaker(s.at(600, 640, 0, h))
    lights(L, g, [tuple(P(x, y)) for x in (510, 555, 600, 645, 685) for y in (640, 700)] + [tuple(P(722, 700))], h - .004, 7.0, yaw=A0); return s.r

def glass(g, L):
    s = Spot(g, GLASS, H); w = [win(s, L, 815, 743, 1.39, 1.28, 1.11, 3.6, transom=.36), win(s, L, 757, 743, .36, .14, 2.36, .3, panes=1, handles=False)]; s.e(790, 641).skip = True
    s.r.build(M['hall_floor'], M['ceiling'], M['plaster'], skirt=M['dark_skirting'], floor_rot=ROT, org=tuple(P(745, 641))); [f() for f in w]
    curtain(s.on(829.5, 743, 1.02), .72, 1.48, 'grey_curtain'); curtain(s.on(802, 743, 1.02), .45, 1.48, 'grey_curtain')
    e = s.e(815, 743); e.at(e.L / 2, .8).box(M['frontwood'], (0, 0, .015), (e.L - .02, .2, .03)); e = s.e(868, 692); e.at(e.L / 2, .8).box(M['frontwood'], (0, 0, .015), (e.L - .02, .2, .03)); board(s.on(864, 683, 1.12), 1.9, 1.1, 'maps', 'white_metal', tray=False)
    q = s.on(782, 743, 1.32); q.box(M['plaque'], (0, .32, .02), (.6, .64, .012)); [q.box(M['steel'], (x, y, .028), (.03, .03, .012)) for x in (-.26, .26) for y in (.05, .59)]                     # memorial plaque: glass only, its text and portrait are left off until the school agrees
    p = lambda y, *k: s.on(745, y, *k); board(p(716, 1.02), 2.0, 1.25, 'board_glass', 'white_metal', tray=False, tell='glass', clear=(.1, .24)); ac(p(708, 2.42)); tv(p(675, 1.72)); speaker(p(684, 2.42)); desk(p(696), 2.0, .62, leg='leg'); pc(p(704), on='on0'); pc(p(692), on='on6'); pr.papers(p(698, .7505, .4), 15, 1, .02); tower(s.on(745, 709, 0, .5)); broom(p(668)); cabinet(s.at(753, 650, math.pi / 2), .8, 2.05, .42) if False else cabinet(p(651), .8, 2.05, .42)
    flip_table(s.at(786, 700, math.pi / 2 - .1), 1.45, .7); pr.used(s.at(786, 700, math.pi / 2 - .1, .7415), 7); flip_table(s.at(764, 733), 1.2, .5); pr.used(s.at(764, 733, 0, .7415), 3, 1.0); tablet_chair(s.at(766, 719, math.pi + .3), 'chair', False); shell_chair(s.at(764, 672, -.7), 'grey_seat', 'chair_leg'); tablet_chair(s.at(764, 684, -1.2), arm=False); flip_table(s.at(757, 664, math.pi / 2), .9, .5)
    for i, x in enumerate((790, 803, 816, 829, 842, 856)): tablet_chair(s.on(x, 743, 0, .42, .06 * ((i * 3) % 5 - 2)))
    for i, t in enumerate((.12, .26, .40, .54, .68, .82)): tablet_chair(s.on(849.5 + 36.5 * t, 641 + 102 * t, 0, .42, .06 * ((i * 7) % 5 - 2)))
    # the glass front: fixed panes and a double door, one leaf open; grey curtains drawn aside
    a, b = P(745, 641), P(849.5, 641); q = Place(g, *((a + b) / 2), A0, 0); T = float(np.linalg.norm(b - a)); X = lambda m: -T / 2 + m; q.box(M['white'], (0, 2.47, 0), (T, .32, .22)); st = M['steel']
    for x in (.03, 1.18, 3.05, T - .55): q.box(st, (X(x), 1.15, 0), (.04, 2.3, .05), solid=True)
    q.box(st, (0, 2.28, 0), (T - .55, .05, .05)); q.box(st, (X(.6), .03, 0), (1.12, .05, .05)); q.box(st, (X(3.5), .03, 0), (.86, .05, .05)); q.box(M['white'], (X(T - .27), 1.31, 0), (.54, 2.63, .16), solid=True)
    q.panel(M['pane'], (X(.6), 1.15, 0), 1.12, 2.2, fit=False, solid=True); q.panel(M['pane'], (X(3.53), 1.15, 0), .9, 2.2, fit=False, solid=True)
    def leaf(x, sg, op):
        f = sub(q, X(x), 0, op * sg); m = sg * .455; f.panel(M['pane'], (m, 1.13, 0), .9, 2.2, fit=False, solid=True); [f.box(st, (m, y, 0), (.9, .06, .03)) for y in (.04, 2.22)]
        for z in (-.05, .05): f.tube(st, [(sg * .8, .55, z), (sg * .8, 1.75, z)], .014, 8)
        for y in (1.5, 1.02): [cyl_front(sub(f, m, .003 * k, 0 if k > 0 else math.pi, y), M['red'], .085, .002, 20) for k in (1, -1)]
    leaf(1.2, 1, 0); moving(g, 'glass', q.pt((X(3.03), 0, 0)), q.R @ np.array([-1., 0, 0]), -1.35, .9, 2.2); leaf(3.03, -1, 1.35); g.part = None; [cyl_front(sub(q, X(.6), .003 * k, 0 if k > 0 else math.pi, y), M['red'], .085, .002, 20) for y in (1.5, 1.02) for k in (1, -1)]
    curtain(sub(q, X(.95), .1), .6, 2.28, 'grey_curtain'); curtain(sub(q, X(3.65), .1), .7, 2.28, 'grey_curtain'); f = sub(q, X(.24), -.03, math.pi); f.panel(M['glass_sign'], (0, 1.25, 0), .26, 1.9)
    round_speaker(s.at(800, 690, 0, H)); detector(s.at(830, 700, 0, H)); lights(L, g, [tuple(P(x, y)) for x, y in ((780, 668), (825, 668), (780, 715), (835, 715))], H - .004, 8.0, yaw=A0); return s.r

def stairs2(g, L):
    """Staircase 2, next to Room 4: up to the turn on the right, down to the turn on the left; both ends are shut where the scan stops."""
    o = np.array([940., 622.]); d = np.array([.331, .9436]); w = np.array([-.9436, .331]); W = 3.64; v = lambda t, q, y: (lambda p: np.array([p[0], y, p[1]]))(P(*(o + (w * t + d * q) * K))); Q3 = v(0, 1, 0) - v(0, 0, 0); T3 = v(1, 0, 0) - v(0, 0, 0); up = np.array([0, 1., 0]); R, G = .17, .29; wh = M['plaster']; E = 5.35; q0, n = .35, 11; qL = q0 + 10 * G; YL = n * R; m = 1.72
    wl = lambda t, a, b, ya, yb, sg: fgrid(g, wh, v(t, a, ya), Q3, up, cuts(0, b - a, .3), cuts(0, yb - ya, .3), T3 * sg)
    wl(0, 0, E, -YL, 5.4, 1); wl(W, -.82, E, -YL, 5.4, -1); fgrid(g, wh, v(0, E, -YL), T3, up, cuts(0, W, .3), cuts(0, 5.4 + YL, .3), -Q3); fgrid(g, wh, v(0, 0, H), v(1, -.82 / W, 0) - v(0, 0, 0), up, cuts(0, W, .3), cuts(0, 5.4 - H, .3), Q3)
    q = lambda mat, a, b, c, e, y, u=True: g.poly(M[mat], [tuple(v(t, k, 0)[[0, 2]]) for t, k in ((a, c), (b, c), (b, e), (a, e))], y, u, .3, rot=math.atan2(T3[2], T3[0]))
    g.poly(M['plaster'], [tuple(v(t, k, 0)[[0, 2]]) for t, k in ((0, 0), (W, -.82), (W, E), (0, E))], 5.4, False, .3); g.poly(M['hall_floor'], [tuple(v(t, k, 0)[[0, 2]]) for t, k in ((0, 0), (W, -.82), (W, q0), (0, q0))], 0, True, .3); q('stair', 0, W, qL, E, YL); q('plaster', 0, W, qL, E, YL - .2, False); q('stair', 0, W, q0 + 11 * G, E, -YL)
    def flight(t0, t1, a, sg, y0, nn):
        for i in range(nn):
            k = a + sg * G * i; y = y0 + R * i; ww = t1 - t0; fgrid(g, M['riser'], v(t0, k, y), T3, up, cuts(0, ww, .45), [0, R - .03], -Q3 * sg, solid=False); e = v(t0, k - sg * .025, y); fgrid(g, M['stair'], e + up * (R - .035), T3, up, cuts(0, ww, .45), [0, .035], -Q3 * sg, solid=False)
            fgrid(g, M['tread'], e + up * R, T3, Q3 * sg, cuts(0, ww, .45), [0, G + .025], up, solid=False, uvf=lambda s, z: (s / .6, 1 - z / .32)); c = v((t0 + t1) / 2, k + sg * G / 2, 0); Place(g, c[0], c[2], math.atan2(Q3[0], Q3[2]), y).solid((0, R / 2, 0), (ww, R, G))
        lo = lambda z: y0 + (z - a) * sg * R / G - .18; za, zb = a, a + sg * G * nn; V = [v(t0, za, max(lo(za), y0 - .001) if y0 <= 0 and sg > 0 and y0 == 0 else lo(za)), v(t1, za, lo(za)), v(t1, zb, lo(zb)), v(t0, zb, lo(zb))]; g.tris(wh, V, [(0, 1, 2), (0, 2, 3)], solid=False)
        for t in (t0, t1):
            V, F = [], []
            for i in range(nn): za, zb = a + sg * G * i, a + sg * G * (i + 1); y = y0 + R * (i + 1); k = len(V); V += [v(t, za, lo(za)), v(t, zb, lo(zb)), v(t, zb, y), v(t, za, y)]; F += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
            n_ = np.cross(np.array(V[1]) - V[0], np.array(V[2]) - V[0]); F = F if n_ @ T3 * (1 if t == t1 else -1) > 0 else [f[::-1] for f in F]; g.tris(wh, V, F)
    flight(0, m, q0, 1, 0, 11); flight(m + .2, W, qL, -1, YL, 10); flight(m + .2, W, q0 + 11 * G, -1, -YL, 11)
    fgrid(g, wh, v(m, q0, -YL), Q3, up, cuts(0, E - q0, .4), cuts(0, YL, .3), T3); fgrid(g, M['stair'], v(m + .2, q0, -.18), T3, up, cuts(0, W - m - .2, .5), [0, .18], Q3)
    rail([v(m + .1, q0 + .05, 0), v(m + .1, qL, YL - R)], g); rail([v(m + .1, qL, YL), v(m + .1, q0 + .05, YL + 9 * R)], g); rail([v(m + .14, q0 + .02, 0), v(m + .14, q0 + 10.5 * G, -YL + .08)], g)
    hr = lambda *p: handrail(g, [v(*k) for k in p]); hr((.07, .1, .95), (.07, q0, .95), (.07, qL, YL + .9), (.07, E - .1, YL + .9)); hr((W - .07, -.6, .95), (W - .07, q0, .92), (W - .07, q0 + 11 * G, -YL + .92))
    c = v(W / 2, E - .02, 0); f = Place(g, c[0], c[2], math.atan2(-Q3[0], -Q3[2]), -YL)
    for x in (-.55, .25): f.at_z(x, 1.35, 0).box(M['white_metal'], (0, 0, .015), (.42, .48, .03)); f.at_z(x, 1.35, 0).box(M['greenframe'], (0, 0, .032), (.32, .38, .006)); f.at_z(x, 1.35, 0).box(M['leaf_flat'], (0, 0, .036), (.17, .2, .006))
    f.box(M['white_metal'], (-.2, .44, .3), (1.1, .04, .34), solid=True); [f.box(M['white_metal'], (x, .21, .3), (.05, .42, .28)) for x in (-.65, .25)]
    c = v(m + .95, qL + .35, 0); f = Place(g, c[0], c[2], math.atan2(-Q3[0], -Q3[2]), YL)                                   # cardboard and boards stand across the way up, as in the scan
    [f.box(M[k], (x, h / 2, z), (ww, h, .05), tilt=t, solid=True) for k, x, h, z, ww, t in (('carton', -.45, 1.5, .1, .8, -.05), ('sand', .3, 1.75, .02, .9, -.04), ('carton', .55, 1.2, .16, .6, -.08))]; f.solid((0, 1.2, .05), (1.8, 2.4, .2))
    c = v(m + 1.0, q0 + 11 * G + .1, 0); f = Place(g, c[0], c[2], math.atan2(Q3[0], Q3[2]), -YL); p = v(.02, .62, 0); k = Place(g, p[0], p[2], math.atan2(T3[0], T3[2]), 0); plate(k.at_z(0, 1.55, 0), 's_stair2', .32, .1); [socket(k.at_z(x, 1.85, 0)) for x in (-.05, .05)]
    p = v(m + 1.05, -.12, 0); f = Place(g, p[0], p[2], math.atan2(Q3[0], Q3[2]), 0); g.grid(M['tactile'], f.pt((-.8, .006, -.25)), f.R @ np.array([1., 0, 0]), f.R @ np.array([0, 0, -1.]), [0, 1.6], [0, -.0 + .6], solid=False) if False else fgrid(g, M['tactile'], f.pt((-.8, .006, -.4)), f.R @ np.array([1., 0, 0]), f.R @ np.array([0, 0, 1.]), [0, 1.6], [0, .6], up, solid=False)
    for t, k, y, pw in ((.9, 1.2, 5.39, 40), (2.7, 1.6, 5.39, 40), (1.8, E - .9, YL + 2.6, 22), (1.8, E - .7, YL - .22, 14)): c = v(t, k, y); Z = Place(g, c[0], c[2], math.atan2(Q3[0], Q3[2]), y); L.append(((c[0], y - .02, c[2]), Z.R @ np.array([.2, 0, 0]), Z.R @ np.array([0, 0, .2]), (0, -1, 0), pw, 7))
    L.append((v(2.7, .9, -.25), T3 * .2, Q3 * .2, (0, -1, 0), 10, 4))

S2 = [tuple(P(*(np.array([940., 622.]) + (np.array([-.9436, .331]) * t + np.array([.331, .9436]) * q) * K))) for t, q in ((0, 0), (3.64, -.82), (3.64, 5.35), (0, 5.35))]      # staircase 2
def build(g, L):
    M['leaf_flat'] = M['green_box']; r = dict(hall2=hall(g, L), room1=room1(g, L), room2=room2(g, L), room3=room3(g, L), room4=room4(g, L), art=art(g, L), glass=glass(g, L)); stairs2(g, L); return r
def spaces(R, r):
    b = lambda Q: [r(v) for v in Q.bounds]; at = lambda x, y, turn=None, **k: dict(x=r(P(x, y)[0]), z=r(P(x, y)[1]), **({} if turn is None else dict(yaw=r(A0 + turn))), **k); o = lambda Q: [[r(x), r(z)] for x, z in list(Q.exterior.coords)[:-1]]; h = R['hall2'].P
    names = dict(room1=('Room 1', D(-.04, .82), (400, 185), 1.6), room2=('Room 2', tuple(np.array(P3) + U1 * K * .5), (450, 275), 2.4), room3=('Room 3', (477, 563), (456, 580), 2.8), room4=('Room 4', (954.5, 598), (985, 650), -1.2), art=('Art room', (706, 645), (640, 660), 1.5), glass=('Glass room', (804.4, 641), (800, 672), math.pi))
    out = [dict(id='hall2', name='Hall, floor 2', kind='hall', floor=2, bounds=b(h), outline=o(h), label=[*map(r, P(*D(10, -3.2)))], freeFly=True, spawn=at(*D(14.5, 1.3), .7), pad=at(*D(16.5, 1.3), .7))]
    for k, (n, d, sp, yaw) in names.items(): out.append(dict(id=k, name=n, kind='room', floor=2, bounds=b(R[k].P), outline=o(R[k].P), label=[r(R[k].P.representative_point().x if k == 'room4' else R[k].P.centroid.x), r(R[k].P.centroid.y)], door=at(*d, width=.95, height=2.04), spawn=at(*sp, yaw)))
    return out
