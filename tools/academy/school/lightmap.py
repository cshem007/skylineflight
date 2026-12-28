"""The light map: one picture with the light on every large flat face, fine enough for the shadow under a chair and the sun on the floor.
Small things keep the light that kit.bake left in their vertices; all bounces are taken from there too."""
import math, multiprocessing as mp
import numpy as np, trimesh
from PIL import Image
from kit import of_face
from scipy.ndimage import gaussian_filter, zoom
SUN = np.array([.70, .52, .49]); SUN /= np.linalg.norm(SUN)          # towards the sun: morning, from the south-east, as on the floor of the glass room in the scan
SUN_POWER = np.array([1.0, .90, .72])
def scene(g):
    P, F, A, N, n = [], [], [], [], 0
    for d in g.m.values():
        if d['mat'].blend or d['mat'].far: continue
        P.append(d['P']); F.append(d['F'] + n); n += len(d['P']); A.append(np.clip(d['mat'].albedo, 0, .85) * of_face(d['E'][d['F']])); N.append(d['N'][d['F']].mean(1))
    G['FN'] = np.concatenate(N); return np.concatenate(P), np.concatenate(F), np.concatenate(A)
def pack(charts, dens, W, H, pad=2):
    """Shelf packing, tallest first. Returns pixel boxes (x, y, w, h, turned) or None."""
    S = [(max(2, math.ceil(c[3] * dens)), max(2, math.ceil(c[4] * dens))) for c in charts]; out = [None] * len(S); x = y = row = 0; x = 12
    for i in sorted(range(len(S)), key=lambda i: -min(S[i])):
        w, h = S[i]; t = h > w; a, b = (h, w) if t else (w, h)
        if a + 2 * pad > W: return None
        if x + a + 2 * pad > W: x = 0; y += row; row = 0
        if y + b + 2 * pad > H: return None
        out[i] = (x + pad, y + pad, a, b, t); x += a + 2 * pad; row = max(row, b + 2 * pad)
    return out
G = {}
def visible(rt, P, F, O, L, dist):
    hit = rt.intersects_first(O, L); vis = np.ones(len(O), bool); h = hit >= 0
    if h.any(): T = P[F[hit[h]]]; nn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); den = (nn * L[h]).sum(1); den[np.abs(den) < 1e-12] = 1e-12; vis[h] = ((T[:, 0] - O[h]) * nn).sum(1) / den > dist[h] - .03
    return vis
def one(i):
    P, F, A, rt, charts, boxes, lights, rays, k, pad = (G[x] for x in ('P', 'F', 'A', 'rt', 'charts', 'boxes', 'lights', 'rays', 'k', 'pad')); o, u, v, W, H, n = charts[i]; x, y, w, h, t = boxes[i]
    if t: w, h = h, w
    grid = lambda sx, sy: (o + np.clip(sx, .004, W - .004)[None, :, None] * u + np.clip(sy, .004, H - .004)[:, None, None] * v + n * .006).reshape(-1, 3)
    sx, sy = (np.arange(-pad, w + pad) + .5) * W / w, (np.arange(-pad, h + pad) + .5) * H / h; O = grid(sx, sy); E = np.zeros((len(O), 3)); mid = o + u * W / 2 + v * H / 2; R = math.hypot(W, H) / 2
    for c, lu, lv, ln, pw, reach in lights:
        if np.linalg.norm(c - mid) > reach + R: continue
        d = c - O; near = np.where(((d ** 2).sum(1) < reach ** 2) & (d @ n > 0) & (d @ ln < -.01) & ((np.max(pw) > 9.5) | (np.abs(d[:, 1]) < 2.95)))[0]
        if not len(near): continue
        area = 4 * np.linalg.norm(lu) * np.linalg.norm(lv); q = max(1, round(2 * np.linalg.norm(lu) / .19)); q = min(q, 3); s = (np.arange(q) + .5) / q * 2 - 1
        for a in s:
            for b in s:
                d = c + a * lu + b * lv + ln * .02 - O[near]; r2 = (d ** 2).sum(1); dist = np.sqrt(r2); L = d / dist[:, None]; cs = L @ n; cl = -(L @ ln); ok = (cs > 0) & (cl > 0); j = near[ok]
                if len(j): E[j] += (visible(rt, P, F, O[j], L[ok], dist[ok]) * cs[ok] * cl[ok] / (math.pi * r2[ok]) * area / q ** 2 * np.clip((reach - dist[ok]) / 1.5, 0, 1))[:, None] * np.asarray(pw, float)
    if n @ SUN > .02:
        a = np.cross(SUN, (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(a, SUN)
        for q in range(4): L = SUN + (a * math.cos(q * 1.571 + .4) + b * math.sin(q * 1.571 + .4)) * .006; E += (rt.intersects_first(O, np.broadcast_to(L, O.shape)) < 0)[:, None] * (n @ SUN) / 4 * SUN_POWER * G['sun']
    # bounced light, every k-th texel
    gw, gh = max(2, math.ceil((w + 2 * pad) / k)), max(2, math.ceil((h + 2 * pad) / k)); C = grid(np.linspace(sx[0], sx[-1], gw), np.linspace(sy[0], sy[-1], gh)); D = rays; acc = np.zeros((len(C), 3)); miss = np.zeros(len(C)); w_ = D[:, :1] * u + D[:, 1:2] * v + D[:, 2:] * n
    for s in range(0, len(D), 64): B = w_[s:s + 64]; m = len(B); L = np.tile(B, (len(C), 1)); hit = rt.intersects_first(np.repeat(C, m, 0), L); q = np.where((hit >= 0)[:, None], A[hit], 0); back = (G['FN'][hit] * L).sum(1) > .02; q[back] = np.minimum(q[back], .25); acc += q.reshape(len(C), m, 3).sum(1)
    acc = (acc / len(D)).reshape(gh, gw, 3); fy, fx = (h + 2 * pad), (w + 2 * pad); yy, xx = np.linspace(0, gh - 1, fy), np.linspace(0, gw - 1, fx); y0, x0 = np.minimum(yy.astype(int), gh - 2), np.minimum(xx.astype(int), gw - 2); ty, tx = (yy - y0)[:, None, None], (xx - x0)[None, :, None]
    I = (acc[y0][:, x0] * (1 - ty) + acc[y0 + 1][:, x0] * ty) * (1 - tx) + (acc[y0][:, x0 + 1] * (1 - ty) + acc[y0 + 1][:, x0 + 1] * ty) * tx
    return i, (E.reshape(fy, fx, 3) + I).astype('f4')
def bake(g, lights, tone, size=(4096, 2048), fast=False, sun=1.0, log=print):
    """Fills d['UV1'] of every material and returns the picture. tone: light -> 0..1, the same curve as for the vertices."""
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    from kit import halton
    W, H = size if not fast else (size[0] // 2, size[1] // 2); pad = 2; lo, hi = 5.0, 120.0
    for _ in range(18): m = (lo + hi) / 2; lo, hi = (m, hi) if pack(g.charts, m, W, H, pad) else (lo, m)
    boxes = pack(g.charts, lo, W, H, pad); P, F, A = scene(g); nr = 64 if fast else 256; u1, u2 = halton(nr, 2), halton(nr, 3); D = np.stack([np.sqrt(u1) * np.cos(2 * math.pi * u2), np.sqrt(u1) * np.sin(2 * math.pi * u2), np.sqrt(1 - u1)], -1)
    G.update(P=P, F=F, A=A, rt=RayMeshIntersector(trimesh.Trimesh(P, F, process=False)), charts=g.charts, boxes=boxes, lights=[tuple(np.asarray(q, float) for q in l) for l in lights], rays=D, k=2 if fast else 3, pad=pad, sun=sun); img = np.zeros((H, W, 3), 'f4'); img[:12, :12] = 1e3
    log(f'light map: {len(g.charts)} faces, {sum(c[3] * c[4] for c in g.charts):.0f} m2, {lo:.1f} texels per metre'); order = sorted(range(len(boxes)), key=lambda i: -boxes[i][2] * boxes[i][3]); G['rt'].intersects_first(P[:1], P[:1] * 0 + [0, 1, 0])
    with mp.get_context('fork').Pool(4) as pool:
        for i, a in pool.imap_unordered(one, order, 1):
            x, y, w, h, t = boxes[i]; a = a.transpose(1, 0, 2) if t else a; img[y - pad:y + h + pad, x - pad:x + w + pad] = a
    for d in g.m.values():
        C = d['C']; uv = np.full((len(C), 2), 6.0)
        for i in np.unique(C[C >= 0]): k = C == i; x, y, w, h, t = boxes[i]; c = g.charts[i]; s = d['ST'][k] / [c[3], c[4]]; s = s[:, ::-1] if t else s; uv[k] = [x, y] + s * [w, h]
        d['UV1'] = uv / [W, H]
    one_ = np.ones((12, 12, 3)); out = tone(img); out[:12, :12] = one_; return Image.fromarray((np.clip(out, 0, 1) ** (1 / 2.2) * 255 + .5).astype('uint8'))
def lamp_map(g, ids, box, res=26):
    """What shiny floors and boards mirror: seen from above, red = lamps of floor 2, green = lamps of floor 3, blue = which room (floor 2 in the high half, floor 3 in the low half)."""
    from PIL import ImageDraw
    from shapely.geometry import Polygon
    x0, z0, x1, z1 = box; W, H = int((x1 - x0) * res), int((z1 - z0) * res); im = [Image.new('L', (W * 2, H * 2)) for _ in range(2)]; rm = [Image.new('L', (W, H)) for _ in range(2)]; px = lambda P, s=1: [((p[0] - x0) * res * s, (p[1] - z0) * res * s) for p in P]
    for c, u, v in g.lamps: k = 1 if c[1] > 3.7 else 0; ImageDraw.Draw(im[k]).polygon(px([(c + a * u + b * v)[[0, 2]] for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 2), fill=255)
    for n, (k, poly) in enumerate(ids): ImageDraw.Draw(rm[k]).polygon(px(list(poly.exterior.coords)), fill=n % 15 + 1)
    a = [np.clip(gaussian_filter(np.asarray(i.resize((W, H), Image.BOX), float), 1.0), 0, 255) for i in im]; return Image.fromarray(np.stack([a[0], a[1], np.asarray(rm[0], int) * 16 + np.asarray(rm[1], int)], -1).astype('uint8'))
