"""Staircase 1, between floor 2 (y = 0) and floor 3: 11 + 10 steps of 17 x 29.5 cm around a landing, counted and measured in the scan."""
import math
import numpy as np
from kit import Place
from looks import ALL as M
from shell import cuts, louvre, window
from things import *
from floor3 import stair_frame, Y as Y3, H, lamp
R, G = .17, .295; LAND, YL, Yb = 1.41, 11 * R, -11 * R; W1, W2 = 1.71, 1.79; MOUTH, SOFF = 4.76, 3.12
def build(g, L):
    F, yaw, W = stair_frame(); v3 = lambda t, q, y: (F(t, q)[0], y, F(t, q)[1]); ut = np.array([*(F(1, 0) - F(0, 0))]); uq = F(0, 1) - F(0, 0); T3, Q3 = (np.array([k[0], 0, k[1]]) for k in (ut, uq)); up = np.array([0, 1., 0]); AD = lambda t: 4.91 - 1.61 * t / W; wh = M['plaster']
    q_wall = lambda t, sg, qa, qb, ya, yb, m=wh: g.grid(m, v3(t, qa if sg > 0 else qb, ya), Q3 * sg, up, cuts(0, qb - qa, .27), cuts(0, yb - ya, .27))          # wall along q
    q_wall(0, 1, 0, MOUTH, Yb, SOFF); q_wall(0, 1, 0, 4.91, SOFF, Y3 + H); q_wall(W, -1, 0, MOUTH, YL - .2, SOFF); q_wall(W, -1, 0, 3.30, SOFF, Y3 + H); q_wall(W, -1, LAND, MOUTH, 0, YL)
    g.grid(wh, v3(W, 0, Yb), -T3, up, cuts(0, W, .27), cuts(0, Y3 + H - Yb, .27))
    quad = lambda m, pts, y, u=True: g.poly(m, [tuple(F(*p)) for p in pts], y, u, .3, rot=math.atan2(ut[1], ut[0]))
    quad(wh, [(0, 0), (W, 0), (W, AD(W)), (0, AD(0))], Y3 + H, False); quad(M['stair'], [(0, 0), (W, 0), (W, LAND), (0, LAND)], YL); quad(wh, [(0, 0), (W, 0), (W, LAND), (0, LAND)], YL - .2, False); g.grid(wh, v3(W2, LAND, YL - .2), -T3, up, cuts(0, W2, .4), [0, .2 - .02])
    top = LAND + 9 * G; quad(M['hall_floor'], [(0, top), (1.75, top), (1.75, AD(1.75)), (0, AD(0))], Y3); quad(wh, [(0, top - .02), (1.75, top - .02), (1.75, AD(1.75)), (W, AD(W)), (W, MOUTH), (0, MOUTH)], SOFF, False); g.grid(wh, v3(W, MOUTH, 2.60), -T3, up, cuts(0, W, .4), [0, SOFF - 2.60])
    a, b = F(1.75, AD(1.75)), F(W, AD(W)); d = b - a; n = np.linalg.norm(d); g.grid(wh, (a[0], SOFF, a[1]), (d[0] / n, 0, d[1] / n), up, cuts(0, n, .4), [0, Y3 - SOFF]); g.grid(wh, v3(1.75, top, SOFF), Q3, up, [0, AD(1.75) - top], [0, Y3 - SOFF])
    def flight(t0, t1, q0, dirq, y0, n, strip=True):
        """n risers from height y0, the first at q0, climbing along dirq."""
        for i in range(n):
            q = q0 + dirq * G * i; y = y0 + R * i; u = T3 * dirq; o = np.array(v3(t0 if dirq > 0 else t1, q, y)); w = t1 - t0
            g.grid(M['riser'], o, u, up, cuts(0, w, .45), [0, R - .03], solid=False)
            e = o - Q3 * dirq * .025; g.grid(M['stair'], e + up * (R - .035), u, up, cuts(0, w, .45), [0, .035], solid=False)
            if i < n - 1: g.grid(M['tread'], e + up * R, u, Q3 * dirq, cuts(0, w, .45), [0, G + .025], solid=False, uvf=lambda a, b: (a / .6, 1 - b / .32))
            else: g.grid(M['tread'], e + up * R, u, Q3 * dirq, cuts(0, w, .45), [0, .1], solid=False, uvf=lambda a, b: (a / .6, 1 - b / .32))
            P = Place(g, *F((t0 + t1) / 2, q + dirq * G / 2), math.atan2(uq[0], uq[1]), y); P.solid((0, R / 2, 0), (w, R, G))
    flight(0, W1, LAND, 1, YL, 10); flight(W2, W, LAND + 10 * G, -1, 0, 11); flight(0, W1 + .08, LAND + 10 * G - 11 * G + G, 1, Yb, 11)
    # sides and undersides
    def side(t, q0, dirq, y0, n, base, m=wh, sg=1):
        V, Fc = [], []
        for i in range(n):
            q = q0 + dirq * G * i; y = y0 + R * (i + 1); k = len(V); V += [v3(t, q, base(q)), v3(t, q + dirq * G, base(q + dirq * G)), v3(t, q + dirq * G, y), v3(t, q, y)]; Fc += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
        g.tris(m, V, Fc, solid=True)
    sl = R / G; under = lambda q: YL + (q - LAND) * sl - .16; side(W1, LAND, 1, YL, 9, under); g.tris(wh, [v3(0, LAND, under(LAND)), v3(W1, LAND, under(LAND)), v3(W1, top, under(top)), v3(0, top, under(top))], [(0, 1, 2), (0, 2, 3)], solid=True)
    side(W2, LAND + 10 * G, -1, 0, 10, lambda q: Yb); q_wall(W2, -1, LAND + 10 * G, MOUTH, Yb, 0); q_wall(W2, -1, 0, LAND, Yb, YL - .2); quad(M['stair'], [(0, 0), (W2, 0), (W2, LAND), (0, LAND)], Yb); quad(M['hall_floor'], [(0, LAND + 10 * G), (W, LAND + 10 * G), (W, MOUTH + .02), (0, MOUTH + .02)], 0)
    # rails
    w3 = lambda *p: np.array(v3(*p)); rail([w3(1.75, LAND + .03, YL + R), w3(1.75, top, Y3)], g); rail([w3(1.75, top, Y3), w3(1.75, AD(1.75) - .06, Y3)], g); rail([w3(1.75, AD(1.75) - .06, Y3), w3(W - .02, AD(W) - .06, Y3)], g); rail([w3(1.75, LAND + 10 * G + .1, 0), w3(1.75, LAND + .03, YL)], g)
    hr = lambda *p: handrail(g, [w3(*k) for k in p]); hr((.07, 4.3, Y3 + .92), (.07, top, Y3 + .92), (.07, LAND, YL + .92), (.07, LAND - .35, YL + .92)); hr((W - .07, 4.6, .92), (W - .07, LAND + 10 * G, .95), (W - .07, LAND, YL + .92), (W - .07, .1, YL + .92), (W - .1, .07, YL + .92), (.75, .07, YL + .92)); hr((.07, 4.4, .92), (.07, LAND, Yb + .95))
    # posters, lamps, louvres, the low window
    yw = math.atan2(uq[0], uq[1]); far = lambda t, y, o=.0: Place(g, *F(t, o), yw, y); aw = lambda q, y, o=0.0: Place(g, *F(o, q), math.atan2(ut[0], ut[1]), y); cw = lambda q, y, o=0.0: Place(g, *F(W - o, q), math.atan2(-ut[0], -ut[1]), y)
    far(.62 + 1.225, YL + 1.66, .006).panel(M['poster_b'], (0, 0, 0), 2.45, 1.2, cuts=6); cw(.03 + 1.3, YL + 1.70, .006).panel(M['poster_a'], (0, 0, 0), 2.6, 1.25, cuts=6)
    far(.3, YL + 1.75, .004).panel(M['s_run'], (0, 0, 0), .3, .15); round_lamp(far(.85, YL + 2.55)); round_lamp(far(2.5, YL + 2.55)); q = far(.95, YL + .12, .002); q.box(M['teal'], (0, .325, .01), (.57, .65, .02)); q.panel(M['frost'], (0, .325, .022), .42, .5, fit=False); q.box(M['black'], (.22, .33, .04), (.02, .12, .03))
    for y, h in ((.06, 1.2), (1.5, 1.75)): louvre(aw(.80, YL + y, .03), 1.02, h, 'white_metal', slats=int(h / .055), depth=.02)
    for t in (.85, 2.5): c = far(t, YL + 2.55, .08); L.append((c.o, c.R @ np.array([.12, 0, 0]), (0, .12, 0), c.R @ np.array([0, 0, 1.]), 30, 6))
    lights = [(.9, 1.1), (2.6, 1.6), (.9, 3.2)]
    for t, q in lights: p = Place(g, *F(t, q), yw, Y3 + H - .004); lamp(p, .3); L.append((p.o - up * .03, p.R @ np.array([.15, 0, 0]), p.R @ np.array([0, 0, .15]), (0, -1, 0), 40, 8))
    for t, q in ((.9, 2.9), (.9, .8)): p = Place(g, *F(t, q), yw, min(SOFF, YL - .2) - .01 if q < 1 else 1.0); L.append((p.o, p.R @ np.array([.2, 0, 0]), p.R @ np.array([0, 0, .2]), (0, -1, 0), 14, 4.5))
    return F, W
