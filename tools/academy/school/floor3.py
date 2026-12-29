"""Floor 3 ("Vardi2" scan): room 6, the long hall and staircase 1. Corners are pixels of the report's plan, heights and widths come from the scan's ruler."""
import math
import numpy as np
from kit import Place
from looks import ALL as M
from shell import cuts, Room, window, louvre, door, backdrop
from things import *
import props as pr

S = .025707; Y = 3.57; H = 2.63
px = lambda x, y: ((x - 800) * S, (y - 560) * S)
ROOM6 = [(137.3, 525.3), (137.3, 703.5), (436.8, 703.5), (436.8, 525.3)]
# the scan also caught slivers of the lab, the robotics room and the girls' toilets through open doors: left out, those doors are shut here
HALL = [(138, 423), (138, 479), (161, 479), (161, 516), (245, 516), (245, 498.5), (381, 498.5), (381, 516), (446, 516), (446, 612), (498.8, 612), (511.8, 625.8), (542.8, 596.8), (523.8, 574), (544.8, 556.8),
        (689.8, 517.8), (696, 511.8), (725, 544.8), (731, 547.8), (755, 528.8), (755, 514), (866, 514), (866, 588), (900, 588), (900, 513), (912, 513), (912, 620), (968, 620), (968, 514), (1177, 514), (1177, 423)]
TILE = 1.21                                             # top of the wall tiles
def lights(L, g, spots, y, power=9.0, reach=6.5, s=.58, yaw=0.0):
    for x, z in spots: p = Place(g, x, z, yaw, y); lamp(p, s); g.lamps.append((np.array([x, y, z]), p.R @ np.array([s / 2, 0, 0]), p.R @ np.array([0, 0, s / 2]))); L.append(((x, y - .02, z), p.R @ np.array([s / 2, 0, 0]), p.R @ np.array([0, 0, s / 2]), (0, -1, 0), power, reach))
def daylight(L, p, w, h, power=2.2, reach=5): c = p.pt((0, h / 2, .02)); L.append((c, p.R @ np.array([w / 2, 0, 0]), (0, h / 2, 0), p.R @ np.array([0, 0, 1.]), (power * .94, power, power * 1.08), reach))

def room6(g, L):
    r = Room(g, [px(*p) for p in ROOM6], Y, 2.61); at = lambda x, y: np.array(px(x, y)); n, s, w, e = (r.wall(at(*p)) for p in ((290, 525), (290, 703), (137, 610), (437, 610)))
    r.hole(at(186.75, 525), .95, 0, 2.03, .125)
    low = r.hole(at(171, 703), 1.43, .57, 1.79, .16)[1]; r.hole(1.0, 1.2, 1.45, 2.3, .16, s); r.hole(3.05, 1.1, 1.05, 2.3, .16, s); r.hole(5.75, .38, 2.24, 2.42, .10, s)
    inner = Room(g, [px(*p) for p in ((151, 539), (151, 690), (423, 690), (423, 539))], Y, 2.61)
    r.build(M['room_floor'], None, M['plaster'], skirt=M['dark_skirting']); g.poly(M['plaster'], r.P.difference(inner.P), Y + 2.61, False); g.poly(M['ceiling'], inner.P, Y + 2.61, False, org=px(151, 539))
    c = lambda p, w, h, **k: window(p, w, h, **k)
    c(s.at(6.83, .57), 1.43, 1.22, transom=.42); c(s.at(1.0, 1.45), 1.2, .85); c(s.at(3.05, 1.05), 1.1, 1.25); louvre(s.at(5.75, 2.24, -.02), .38, .18, slats=3)
    for q, ww, hh, k in ((s.at(1.0, 1.32), 1.62, 1.2, 1), (s.at(3.05, .98), 1.42, 1.55, 1), (s.at(7.02, .5), 1.05, 1.36, .5)): curtain(q, ww, hh); daylight(L, q, ww * .8, hh, .45 * k, 3)
    daylight(L, s.at(6.4, .6), .35, 1.1, 3, 4)
    f = n.at(1.27, 0, .005)                                                             # door frame, room side
    for x in (-.515, .515): f.box(M['white_metal'], (x, 1.04, .01), (.08, 2.08, .03))
    f.box(M['white_metal'], (0, 2.09, .01), (1.11, .08, .03))
    q = n.at(2.2, 1.58); q.box(M['white_metal'], (0, 0, .05), (.40, .44, .1), solid=True); q.panel(M['s_elec'], (0, .1, .102), .15, .11); q.box(M['s_elec_y'], (-.14, -.28, .03), (.09, .08, .06)); cyl_front(n.at(2.06, 1.30, .06), M['red'], .03, .03); socket(n.at(2.35, 1.9))
    q = n.at(3.45, 2.36); q.box(M['rack'], (0, 0, .25), (.62, .42, .5), solid=True); q.panel(M['screen_off'], (0, .02, .502), .5, .3, fit=False); q.panel(M['mesh_dark'], (0, -.18, .503), .56, .05, fit=False)
    ac(n.at(4.55, 2.33)); board(n.at(6.45, 1.25), 1.85, 1.0, 'board_blank', tray=False, tell='room6'); ac(e.at(2.2, 2.33)); socket(e.at(1.35, 1.9)); socket(e.at(3.05, 1.9))
    # worktops round three walls, screens, chairs
    desk(n.at(4.83), 5.74); desk(e.at(2.29 + .31), 4.58 - .62); desk(s.at(2.95), 4.66)
    on = {1: 'on0', 2: 'on3', 4: 'on1', 5: 'on4', 7: 'on2', 8: 'on5', 10: 'on3', 12: 'on6', 13: 'on1', 14: 'on4', 16: 'on0'}; k = 0; rnd = np.random.default_rng(6)
    for wl, xs in ((n, (3.35, 4.1, 4.85, 5.6, 6.35, 7.0)), (e, (.95, 1.6, 2.25, 2.95, 3.65)), (s, (.95, 1.6, 2.25, 2.9, 3.55, 4.2, 4.85))):
        for x in xs:
            pc(wl.at(x, 0, .0, rnd.uniform(-.08, .08)), on=on.get(k)); m = ('blue_seat', 'black')
            if not (k in (3, 8, 12)): shell_chair(wl.at(x + rnd.uniform(-.06, .06), 0, .92 + rnd.uniform(-.04, .06), math.pi + rnd.uniform(-.25, .25)), 'grey_seat' if k in (2, 9) else 'blue_seat')
            k += 1
    top = .7505; z = .32; T = lambda wl, x, dz=0.0, t=0.0: wl.at(x, top, z + dz, t)
    for wl, c_, w_ in ((n, 4.83, 5.6), (e, 2.6, 3.8), (s, 2.95, 4.5)): pr.cables(wl.at(c_), w_, int(c_ * 10)); wl.at(c_ + (.5 if wl is n else 0), .93).box(M['white_metal'], (0, 0, .015), (w_ - (1.1 if wl is n else 0), .05, .03))
    pr.headset(T(n, 3.73, .06, .4)); pr.bottle(T(n, 5.24, -.1)); pr.papers(T(n, 5.97, .12), 3, 2, .06); pr.headset(T(n, 6.68, .1, -.5)); pr.laptop(T(n, 2.45, -.02, .1), 'on3'); pr.stack(T(n, 2.95, -.08, .1), 3, 5); pr.papers(T(n, 2.85, .1), 14, 2, .1)
    pr.cup(T(e, 1.27, -.12), 3); pr.stack(T(e, 1.93, -.06, .1), 9, 4); pr.headset(T(e, 2.6, .1, .3)); pr.bottle(T(e, 3.3, -.08), 'green_box'); pr.papers(T(e, 1.28, .14), 6, 2, .05)
    pr.papers(T(s, 1.27, .1), 8, 2, .06); pr.headset(T(s, 1.93, .08, .8)); pr.row_books(T(s, 2.58, -.16), .16, 5, .24, .16); pr.bottle(T(s, 3.22, -.05)); pr.cup(T(s, 3.88, -.1), 7, 'blue_lip'); pr.papers(T(s, 4.52, .12), 12, 2, .06)
    for x, k_ in ((.85, 'sticks'), (2.2, 'parts'), (3.55, 'check')): pr.poster(e.at(x, 1.73), k_, .5)
    pr.poster(n.at(2.85, 1.74), 'race', .5)
    for i in (0, 1):
        for j in (0, 1): flip_table(Place(g, *px(287 + 55 * i, 600.4 + 27.6 * j), 0, Y), 1.41, .70); [Place(g, *px(287 + 55 * i, 600.4 + 27.6 * j), 0, Y).box(M['grey'], (x, .742, .2 - .4 * j), (.24, .004, .08)) for x in (-.35, .35)]
    for x, z, t in ((268, 574, 0), (300, 572, .2), (335, 575, -.15), (278, 652, math.pi + .1), (318, 655, math.pi), (350, 651, math.pi - .2)): garden_chair(Place(g, *px(x, z), t, Y)) if (x, z) == (268, 574) else shell_chair(Place(g, *px(x, z), t, Y))
    # board wall
    board(w.at(.52, 1.05), .55, 1.0, 'pin', tray=False); board(w.at(3.35, 1.08), 1.95, 1.12, tray=False); screen(w.at(1.98, .82), 2.35, 1.45); speaker(w.at(.5, 2.3)); speaker(w.at(3.75, 2.36))
    flip_table(w.at(2.1, 0, .48), 1.4, .6); q = w.at(2.1, .7415, .48); pr.mat_(sub(q, .33, 0), .6, .42); pr.drone(sub(q, .33, .02, .5), y=.004); pr.radio(sub(q, -.08, .05, -.2)); pr.goggles(sub(q, -.46, -.08, .25)); pr.batteries(sub(q, -.42, .2, .1), 4); pr.charge_hub(sub(q, .02, -.2)); pr.pinned(w.at(.52, 1.05 + .5, .021), .5, .95, 6); q = w.at(.62, 0, .72, math.pi / 2); flip_table(q, 1.35, .7, top='table'); pc(w.at(.55, 0, .78), z=.0, on='on1'); q = w.at(.42, .76, .55); q.box(M['black'], (0, .2, 0), (.19, .38, .4)); shell_chair(w.at(1.25, 0, 1.0, -math.pi / 2 - .3), 'grey_seat'); shell_chair(s.at(6.75, 0, .75, .4))
    cabinet(n.at(.38), .62, .98, .46, 'white_metal'); pr.toolbox(n.at(.38, .98, .24, .1)); bin_(w.at(4.0, 0, .42)); broom(w.at(3.72))
    projector(Place(g, *px(255, 614), -math.pi / 2, Y + 2.61)); round_speaker(Place(g, *px(275, 640), 0, Y + 2.61)); detector(Place(g, *px(215, 610), 0, Y + 2.61)); detector(Place(g, *px(370, 610), 0, Y + 2.61))
    lights(L, g, [px(x, z) for x in (186, 256, 326, 396) for z in (567, 660)], Y + 2.606, 7.0)
    return r

def stair_frame():
    """Staircase 1: t runs along its far wall (A side to C side), q from the far wall towards the hall. Returns world(t, q) and the yaw that looks from the hall into the stairs."""
    A, B, C = (np.array(px(*p)) for p in ((544.8, 556.8), (668, 702.8), (772.8, 615.8))); u = (C - B) / np.linalg.norm(C - B); d = (A - B) / np.linalg.norm(A - B); return (lambda t, q: B + u * t + d * q), math.atan2(d[0], d[1]), float(np.linalg.norm(C - B))

def hall(g, L):
    r = Room(g, [px(*p) for p in HALL], Y, H); at = lambda x, y: np.array(px(x, y)); W = r.wall(at(600, 423)); s0 = W.where(at(138, 423)); assert abs(s0) < .01
    n = 4; ROW = 2048 / 300
    for i in range(n): a, b = ROW * i, min(ROW * (i + 1), 21.285); W.pics.append((a, b, TILE, H, M['mural'], (lambda i: lambda s, y: (np.clip((s - ROW * i) / ROW, .0004, .9996), (i + np.clip((H - y) / 1.42, .003, .997)) / n))(i)))
    W.pics.append((24.17, W.L, TILE, H, M['ada'], lambda s, y: ((s - 24.17) / (W.L - 24.17), (H - y) / 1.42)))
    wins = [(.746, 2.202, .74, 1.84), (3.296, 4.76, .735, 1.81), (6.465, 7.40, 1.22, 2.51), (8.752, 9.343, .825, 1.177), (15.594, 16.67, .76, 1.663)]
    for a, b, y0, y1 in wins: r.hole((a + b) / 2, b - a, y0, y1, .16, W)
    r.hole(17.50, .545, 1.697, 2.197, .08, W); r.hole(22.74, 2.85, 0, 2.42, .10, W)
    E = r.wall(at(1177, 470)); E.pics.append((0, 1.30, TILE, H, M['lab_wall'], lambda s, y: (s / 1.30, (H - y) / 1.42))); r.hole(1.83, .96, 0, 2.13, .08, E)
    holes = dict(d5=(at(138, 448.5), 1.16, 2.11), room6=(at(186.75, 516), .95, 2.03), boys=(at(466, 612), .92, 2.14), girls=(at(743, 538.3), .72, 2.1), prep=(at(883, 588), .77, 2.07), robot=(at(940, 620), 1.0, 2.1))
    for k, (p, w, h) in holes.items(): holes[k] = (*r.hole(p, w, 0, h, .115 if k == 'room6' else .08), h)
    lift = r.hole(at(528.2, 610.4), .95, 0, 2.18, .12); glass = r.hole(at(1116, 514), .95, .95, 2.25, .34); m = r.wall(at(617, 537)); m.skip = True
    r.build(M['hall_floor'], M['ceiling'], M['plaster'], M['hall_tile'], TILE, skirt=None, org=px(138, 423))
    for a, b, y0, y1 in wins: small = b - a < .7; window(W.at((a + b) / 2, y0), b - a, y1 - y0, transom=.33 if a < 4 else 0, panes=1 if small else 2, handles=not small); daylight(L, W.at((a + b) / 2, y0), b - a, y1 - y0, 3.2)
    louvre(W.at(17.50, 1.697, -.02), .545, .5)
    # terrace: aluminium door with two leaves and a fixed side light, glass, rolled blinds, and the roof terrace behind it
    q = W.at(22.74); t = M['teal']; k = 2.85 / 1224; X = lambda v: (v - 612) * k
    for a, b, d in ((-4, 30, .10), (66, 118, .06), (448, 484, .06), (488, 526, .06), (852, 893, .06), (893, 946, .10), (1192, 1228, .10)): q.box(t, (X((a + b) / 2), 1.21, -.03), ((b - a) * k, 2.42, d))
    for y, hh, d in ((2.395, .05, .10), (2.10, .13, .10), (.05, .10, .06), (2.0, .07, .06)): q.box(t, (0, y, -.03), (2.80, hh, d - .004))
    q.box(M['dark'], (X(486), 1.0, -.03), (.008, 1.95, .064)); q.panel(M['pane'], (0, 1.21, -.03), 2.8, 2.4, fit=False)
    for a, b in ((70, 480), (490, 895)): q.tube(M['black'], [(X(a), 1.0, .06), (X(b), 1.0, .06)], .02, 8); q.box(M['black'], (X(a), 1.0, .03), (.07, .09, .08)); q.box(M['black'], (X(b), 1.0, .03), (.07, .09, .08))
    for v in (288, 685, 1090):
        for y in (1.47, .95) if v < 1000 else (1.5,): cyl_front(q.at_z(X(v), y, -.024), M['red'], .08, .003, 20)
    for a, b in ((X(478), X(498)),): q.tube(M['steel'], [(a - .05, .98, .08), (a, .9, .09), (b, .9, .09), (b + .05, .98, .08)], .009, 5); q.box(M['brass'], ((a + b) / 2, .86, .09), (.045, .055, .02))
    for v in (52, 876): q.tube(M['white_metal'], [(X(v), .25, .05), (X(v), 1.95, .05)], .028, 8)
    q.box(M['black'], (X(700), 1.98, .03), (.32, .06, .05)); q.solid((0, 1.21, -.05), (2.85, 2.42, .08)); daylight(L, q, 2.7, 2.3, 3.4, 7); terrace(g, q)
    # doors
    e, a, b, h = holes['d5']; door(e.at((a + b) / 2), b - a, h, 'd5', hinge='r', shut='Room 5'); e, a, b, h = holes['boys']; door(e.at((a + b) / 2), b - a, h, 'd_boys', grille=True, shut='Toilets'); e, a, b, h = holes['girls']; door(e.at((a + b) / 2), b - a, h, 'd_girls', hinge='r', grille=True, shut='Toilets')
    e, a, b, h = holes['prep']; door(e.at((a + b) / 2), b - a, h, 'd_prep', shut='Preparation room'); e, a, b, h = holes['robot']; door(e.at((a + b) / 2), b - a, h, 'd_robot', shut='Robotics room'); door(E.at(1.83), .96, 2.13, 'd_lab', hinge='r', shut='Lab')
    e, a, b, h = holes['room6']; door(e.at((a + b) / 2), b - a, h, 'd6', open=1.5, hinge='r', leaf='room6')
    e, a, b = lift; q = e.at((a + b) / 2); g.lifts.append((3, q.pt((0, 0, .75)), math.atan2(q.R[0, 2], q.R[2, 2])))                                                 # lift
    q.panel(M['lift'], (-.215, 1.05, -.1), .43, 2.1, fit=False, solid=True); q.panel(M['lift'], (.215, 1.05, -.1), .43, 2.1, fit=False, solid=True); q.box(M['dark'], (0, 1.05, -.097), (.006, 2.1, .004))
    for x in (-.45, .45): q.box(M['steel_brushed'], (x, 1.09, -.05), (.05, 2.18, .13))
    q.box(M['steel_brushed'], (0, 2.14, -.05), (.95, .08, .13)); q.box(M['white_metal'], (0, 2.4, .02), (.3, .12, .04)); q.box(M['screen_off'], (0, 2.4, .042), (.14, .07, .004)); p = r.wall(at(505, 619)).at(.25, 1.1); p.box(M['steel_brushed'], (0, 0, .008), (.1, .24, .016)); p.box(M['lamp'], (0, .03, .018), (.03, .03, .004))
    e, a, b = glass; q = e.at((a + b) / 2, .95)                                            # glazed supply cupboard
    q.panel(M['cupboard'], (0, .65, -.335), .95, 1.3, fit=False, solid=True)
    for y in (.0, .44, .87):
        q.box(M['cupboard'], (0, y, -.17), (.94, .018, .33))
    a_ = sub(q, 0, -.18, 0, .01); pr.tray(sub(a_, -.27, 0), .32, .24, .13, 'blue_lip', 3); pr.stack(sub(a_, .03, 0, .1), 4, 6, .2, .26); pr.carton2(sub(a_, .32, 0), .26, .2, .24, 1, solid=False); a_ = sub(a_, 0, 0, 0, .44); pr.row_books(sub(a_, -.17, 0), .52, 8, .28, .19); pr.cup(sub(a_, .2, .05), 4); pr.batteries(sub(a_, .35, .03), 3); a_ = sub(a_, 0, 0, 0, .43); pr.drone(sub(a_, -.3, 0, .4), 'white_metal'); pr.goggles(sub(a_, -.02, 0)); pr.tray(sub(a_, .3, 0), .28, .22, .12, 'crate', 8)
    q.panel(M['pane'], (0, .65, .0), .93, 1.28, fit=False, solid=True)
    # white cupboards
    e = r.wall(at(313, 498.5)); lockers(e.at(e.L / 2), e.L, H - .03, 8, split=1.06, chain=True); e = r.wall(at(1050, 514)); a0 = e.where(at(968, 514)); L1 = lambda x: e.where(at(x, 514)); d = lambda xa, xb, *k, **o: lockers(e.at((L1(xa) + L1(xb)) / 2), abs(L1(xa) - L1(xb)), *k, **o)
    d(1000, 1097, H - .03, 6, split=.92); d(1097.5, 1134.5, .93, 2, split=0); d(968, 1000, .9, 2, split=0); q = e.at((L1(968) + L1(1000)) / 2, .9); q.box(M['cupboard'], (0, .012, .03), (.83, .024, .06))
    e = r.wall(at(810, 514)); lockers(e.at(e.L / 2), e.L, H - .03, 4, split=0, handles=False)
    for x in (-.6, .1): plate(e.at(e.L / 2 + x, 1.62, .04), 's_green', .19, .125)
    e = r.wall(at(755, 521)); plate(e.at(e.L / 2, 1.75), 's_fire', .2, .09); cabinet(r.wall(at(410, 516)).at(r.wall(at(410, 516)).where(at(395, 516))), .9, 1.95, .42, 'grey_cab')
    # chair stacks, bin, signs by the toilets
    e = r.wall(at(446, 560)); a = e.where(at(446, 590)); b = e.where(at(446, 545)); c = e.where(at(446, 527)); garden_chair(e.at(a, 0, .36), 13); garden_chair(e.at(b, 0, .36), 13); garden_chair(e.at(b + (b - a) * .32, 0, .4, .12), 11) if False else None
    q = e.at((a + b) / 2, 0, .3); cyl(q, M['steel_brushed'], (0, 0, 0), .19, .8, 18); cyl(q, M['blue_lip'], (0, .8, 0), .2, .06, 18, top=M['dark']); q.solid((0, .43, 0), (.36, .86, .36)); plate(e.at(c, 1.62), 's_defib', .3, .38); socket(e.at((a + b) / 2, 1.95)); socket(e.at((a + b) / 2 + .1, 1.95))
    # pillar by the stairs
    e = r.wall(at(533, 585)); fire_call(e.at(e.L / 2, 2.2)); plate(e.at(e.L / 2, 1.72), 's_stair1', .3, .095)
    e = r.wall(at(906, 513)) if False else r.wall(at(912, 560)); plate(e.at(e.where(at(912, 519)), 2.15), 's_roof', .2, .165)
    for dx, w1, h1, t, mt in ((575, 1.0, 1.35, .22, 'cork'), (548, .75, 1.1, .3, 'cork')): q = e.at(e.where(at(912, dx)), 0, .03); q.box(M['teal'], (0, h1 / 2, .16), (w1, h1, .025), tilt=-t); q.box(M[mt], (0, h1 / 2, .172), (w1 - .08, h1 - .08, .025), tilt=-t); q.solid((0, h1 / 2, .12), (w1, h1, .22))
    fountain(W.at(W.where(at(1165.5, 423)))); socket(W.at(25.0, 1.88)); e = r.wall(at(1177, 470))
    # tables along the painted wall
    for i, s in enumerate((5.72, 6.95, 8.18, 9.41, 10.64, 11.87)): tube_table(W.at(s + .615, 0, .34), 1.22, .6); (pr.used(W.at(s + .615, .7425, .34), (2, 0, 6)[i // 2], 1.05) if i % 2 else None)
    for i, s in enumerate((17.0, 18.24)): tube_table(W.at(s + .615, 0, .36), 1.22, .6)
    tube_table(W.at(20.1, 0, .40), 1.22, .62, top='table', edge='black'); garden_chair(W.at(5.15, 0, .36, .1), 3); garden_chair(W.at(14.6, 0, .4, -.2))
    # stairs edge: yellow warning strip, railing over the lower flight
    A, D = at(544.8, 556.8), at(689.8, 517.8); u = (D - A) / np.linalg.norm(D - A); nn = np.array([u[1], -u[0]]); f = Place(g, 0, 0, 0, Y); T = lambda s, o: A + u * s + nn * o
    strip = lambda a0, a1, o0, o1: g.grid(M['tactile'], (T(a0, o0)[0], Y + .006, T(a0, o0)[1]), (u[0], 0, u[1]), (nn[0], 0, nn[1]), [0, a1 - a0], [0, o1 - o0], solid=False); strip(.05, 1.9, .06, .66)
    e = lift[0]; q = e.at((lift[1] + lift[2]) / 2); g.grid(M['tactile'], q.pt((-.5, .006, .02)), q.R @ np.array([1., 0, 0]), q.R @ np.array([0, 0, 1.]), [0, 1.0], [0, .6], solid=False)
    for x, y in ((255, 455), (560, 462), (1085, 462)): exit_sign(Place(g, *px(x, y), math.pi / 2, Y + H), w=.36)
    for x in (300, 620, 860, 1130): detector(Place(g, *px(x, 455), 0, Y + H)); round_speaker(Place(g, *px(x + 45, 470), 0, Y + H))
    lights(L, g, [px(x, 461) for x in (185, 278, 371, 464, 557, 650, 743, 836, 929, 1022, 1115)] + [px(x, y) for x, y in ((478, 560), (520, 590), (610, 520), (883, 552), (940, 566))], Y + H - .004, 7.5)
    return r
def cyl_front(p, mat, r, d, n=14): a = np.arange(n) * 2 * math.pi / n; V = [(r * math.cos(t), r * math.sin(t), 0) for t in a] + [(r * math.cos(t), r * math.sin(t), d) for t in a] + [(0, 0, d)]; p.g.tris(mat, p.pt(V), [f for i in range(n) for f in ((i, (i + 1) % n, i + n), ((i + 1) % n, (i + 1) % n + n, i + n), (2 * n, i + n, (i + 1) % n + n))])

def terrace(g, q):
    """The roof terrace behind the glass door, as far as the scan shows it: paving, white railing, the plant room and a potted shrub."""
    x0, x1, z0, z1 = -3.2, 5.0, -.12, -9.0; g.grid(M['paving'], q.pt((x0, -.02, z0)), q.R @ np.array([1., 0, 0]), q.R @ np.array([0, 0, -1.]), cuts(0, x1 - x0, 1), cuts(0, z0 - z1, 1), solid=False)
    w = q.R @ np.array([1., 0, 0]); pts = lambda *P: [q.pt((a, 0, b)) for a, b in P]
    for run in (((x0, -.3), (x0, -7.2)), ((x0, -7.2), (-1.0, -7.2)), ((x1, -.3), (x1, -9.0)), ((1.05, -4.6), (1.05, -8.2))): rail(pts(*run), g, h=1.05, solid=False)
    q.panel(M['plant_room'], (.75, 1.34, -8.3), 4.9, 2.96 * .97, solid=False); q.box(M['clad'], (.75, 1.38, -8.53), (4.9, 2.9, .4))      # the head of staircase 2; the tower itself comes from the other scan
    rnd = np.random.default_rng(2); V, F = [], []; q.box(M['pot'], (1.22, .19, -.75), (.42, .42, .42), taper=.8)
    for i in range(170):
        y = rnd.uniform(.4, 1.5); r = .36 * (1.25 - abs(y - .95) / .8) * rnd.uniform(.35, 1); a = rnd.uniform(0, 6.28); c = np.array([1.22 + r * math.cos(a), y, -.75 + r * math.sin(a)]); d = np.array([math.cos(a), rnd.uniform(-.1, .9), math.sin(a)]); d /= np.linalg.norm(d); e = np.cross(d, (0, 1, 0)); e /= np.linalg.norm(e); l = rnd.uniform(.05, .085); n = len(V); V += [c - d * l, c + e * l * .42, c + d * l, c - e * l * .42]; F += [(n, n + 1, n + 2), (n, n + 2, n + 3)]
    k = len(F) // 2; g.tris(M['leaf'], q.pt(V), F[:k]); g.tris(M['leaf2'], q.pt(V), F[k:])
    for a in (-.1, .05, .15): q.tube(M['broom'], [(1.22, .3, -.75), (1.22 + a, .9, -.75 + a / 2), (1.22 + 1.6 * a, 1.3, -.75)], .012, 5)
def outside(g, y=5.2, R=70.0, up=60, down=-42):
    """The town around the school on a far cylinder, so that windows have true depth. One picture spans 90 degrees."""
    n = 64; a = np.linspace(0, 2 * math.pi, n + 1); rows = [(up, 0.0), (down, 1.0)]; V = [(R * math.sin(t), y + h, -R * math.cos(t)) for h, _ in rows for t in a]; UV = [(t / (2 * math.pi) * 4, v) for _, v in rows for t in a]; F = [f for i in range(n) for f in ((i, i + n + 1, i + 1), (i + 1, i + n + 1, i + n + 2))]
    g.tris(M['pano'], V, F, uv=UV); g.tris(M['sky'], [(R * math.sin(t), y + up, -R * math.cos(t)) for t in a[:-1]] + [(0, y + up + 12, 0)], [(i, (i + 1) % n, n) for i in range(n)]); g.tris(M['ground'], [(R * math.sin(t), y + down, -R * math.cos(t)) for t in a[:-1]] + [(0, y + down, 0)], [(i, (i + 1) % n, n) for i in range(n)])
