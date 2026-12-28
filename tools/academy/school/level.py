"""Level pictures of one long wall -> where each camera stood. Every shot is a pinhole camera with a level horizon, so four numbers place it:
distance to the wall, position along it, turn, eye height. Solved from points seen in the pictures (tile joints, window corners).
"""
import numpy as np
from scipy.optimize import least_squares
CX, CY = 612, 397
def project(c, f, s, h): D, sc, t, hc = c; d = s - sc; z = d * np.sin(t) + D * np.cos(t); return CX + f * (d * np.cos(t) - D * np.sin(t)) / z, CY - f * (h - hc) / z
def solve(shots, start, known, tile=.60, top=1.2, f0=650, soft=()):
    """shots: {name: [(s, h, x, y), ...]}; s and h are numbers, names of unknowns, or ('t', n) = the n-th tile joint; None = not seen.
    known: {name: metres}. soft: (name_a, name_b, metres) differences measured with the ruler."""
    names = sorted({v for P in shots.values() for p in P for v in p[:2] if isinstance(v, str) and v not in known} | {n for a, b, _ in soft for n in (a, b) if n not in known}); I = {n: i for i, n in enumerate(names)}; S = list(shots); k = 4 + 4 * len(S)
    def val(q, v): return v if not isinstance(v, (str, tuple)) else (known[v] if v in known else q[k + I[v]]) if isinstance(v, str) else q[1] + q[2] * v[1] if v[0] == 't' else q[3] - .30 * v[1]
    def res(q):
        r = []
        for i, n in enumerate(S):
            c = q[4 + 4 * i:8 + 4 * i]
            for s, h, x, y in shots[n]:
                u, v = project(c, q[0], val(q, s), val(q, h) if h is not None else 1.2)
                if x is not None: r.append((u - x) / 3)
                if y is not None: r.append((v - y) / 3)
        return np.array(r + [(val(q, b) - val(q, a) - m) / .015 for a, b, m in soft] + [(q[2] - tile) / .003, (q[3] - top) / .03, (q[0] - f0) / 40])
    x0 = np.array([f0, 0, tile, top] + [v for n in S for v in start[n]] + [1.5] * len(names)); best = None
    for o in np.arange(0, tile, tile / 4):
        x0[1] = o; m = least_squares(res, x0, loss='soft_l1', max_nfev=400)
        if best is None or m.cost < best.cost: best = m
    q = best.x; return q[0], {n: tuple(q[4 + 4 * i:8 + 4 * i]) for i, n in enumerate(S)}, dict(tile0=q[1], pitch=q[2], top=q[3], **{n: q[k + i] for n, i in I.items()}), res(q) * 3, best.cost
