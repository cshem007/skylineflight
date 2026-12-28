"""Small modelling kit: textured geometry, baked light, GLB writer. Used by build.py."""
import json, math, struct, io
import numpy as np, trimesh
from PIL import Image

class Mat:
    def __init__(s, name, img=None, color=(1, 1, 1), tile=(1, 1), albedo=None, glow=0.0, blend=None, lit=True, jpg=88, far=False, gloss=0.0):
        s.name, s.img, s.tile, s.glow, s.blend, s.lit, s.jpg, s.far, s.gloss = name, img, tile, glow, blend, lit, jpg, far, gloss
        s.color = tuple(((c / 255) ** 2.2 if max(color) > 1 else c) for c in color)      # linear
        if albedo is None:
            albedo = s.color if img is None else tuple((np.asarray(img.convert('RGB'), float) / 255 ** 1).reshape(-1, 3).__pow__(2.2).mean(0) * np.array(s.color))
        s.albedo = np.clip(np.array(albedo), 0, .85)

class Geo:
    """Indexed triangles per material. uv is in metres divided by the material's tile size."""
    def __init__(s): s.m = {}; s.col = []; s.part = None; s.doors = {}; s.shut = []; s.lifts = []; s.charts = []; s.lamps = []      # col: (verts, faces) for the COL_ mesh. part: name of the moving piece being drawn (a door leaf), its own node in the file
    def add(s, mat, P, N, UV, F, chart=None, st=None):
        """chart: (origin, u, v, width, height) of a flat piece that gets its own patch of the light map; st: where its vertices lie on it."""
        d = s.m.setdefault(mat.name if s.part is None else (s.part, mat.name), dict(mat=mat, part=s.part, P=[], N=[], UV=[], F=[], C=[], ST=[], n=0))
        P = np.asarray(P, float); ok = chart is not None and min(chart[3:]) > .12 and chart[3] * chart[4] > .16 and not (mat.blend or mat.far or mat.glow); d['C'].append(np.full(len(P), len(s.charts) if ok else -1)); d['ST'].append(np.asarray(st, float) if ok else np.zeros((len(P), 2)))
        if ok: s.charts.append((*(np.asarray(k, float) for k in chart[:3]), *chart[3:], np.cross(chart[1], chart[2])))
        d['P'].append(P); d['N'].append(np.broadcast_to(np.asarray(N, float), P.shape)); d['UV'].append(np.asarray(UV, float)); d['F'].append(np.asarray(F, int) + d['n']); d['n'] += len(P)
    def collide(s, P, F):
        if s.part is None: s.col.append((np.asarray(P, float), np.asarray(F, int)))      # a moving piece gets its collision from the game
    def grid(s, mat, o, u, v, us, vs, skip=None, uv0=(0, 0), fit=False, solid=True, uvf=None):
        """Rectangle at o spanned by unit vectors u, v; us/vs are the cut positions. Normal = u x v."""
        o, u, v = (np.asarray(a, float) for a in (o, u, v)); us, vs = np.asarray(us, float), np.asarray(vs, float); nu, nv = len(us), len(vs)
        P = (o + us[None, :, None] * u + vs[:, None, None] * v).reshape(-1, 3)
        if uvf: UV = np.stack(np.broadcast_arrays(*uvf(us[None, :], vs[:, None])), -1).reshape(-1, 2)
        elif fit: UV = np.stack(np.broadcast_arrays((us - us[0])[None, :] / (us[-1] - us[0]), 1 - (vs - vs[0])[:, None] / (vs[-1] - vs[0])), -1).reshape(-1, 2)
        else: UV = np.stack(np.broadcast_arrays((us + uv0[0])[None, :] / mat.tile[0], -(vs + uv0[1])[:, None] / mat.tile[1]), -1).reshape(-1, 2)
        F = []
        for j in range(nv - 1):
            for i in range(nu - 1):
                if skip and skip((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2): continue
                a = j * nu + i; F += [(a, a + 1, a + nu + 1), (a, a + nu + 1, a + nu)]
        if not F: return
        lo = np.array([us[0], vs[0]]); s.add(mat, P, np.cross(u, v), UV, F, (o + us[0] * u + vs[0] * v, u, v, us[-1] - us[0], vs[-1] - vs[0]), np.stack(np.broadcast_arrays(us[None, :], vs[:, None]), -1).reshape(-1, 2) - lo)
        if solid: s.collide(P, F)
    def poly(s, mat, pts2, y, up=True, step=.45, solid=True, holes=(), rot=0.0, org=(0, 0)):
        """Horizontal polygon (x, z points) cut on a grid so the baked light has vertices to live on."""
        from shapely.geometry import Polygon, box
        from shapely.ops import unary_union
        G = Polygon(pts2) if not hasattr(pts2, 'area') else pts2
        if holes: G = G.difference(unary_union(holes))
        x0, z0, x1, z1 = G.bounds; key = {}; P = []; F = []
        def vid(x, z):
            k = (round(x, 4), round(z, 4))
            if k not in key: key[k] = len(P); P.append((x, y, z))
            return key[k]
        for x in np.arange(math.floor(x0 / step) * step, x1, step):
            for z in np.arange(math.floor(z0 / step) * step, z1, step):
                c = G.intersection(box(x, z, x + step, z + step))
                for g in getattr(c, 'geoms', [c]):
                    if g.geom_type != 'Polygon' or g.area < 1e-6: continue
                    v, f = trimesh.creation.triangulate_polygon(g, engine='earcut')
                    for t in f:
                        a, b, d = (v[i] for i in t)
                        cr = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
                        if abs(cr) < 1e-9: continue
                        i, j, k = vid(*a), vid(*b), vid(*d); F.append((i, k, j) if (cr > 0) == up else (i, j, k))
        P = np.array(P); dx, dz = P[:, 0] - org[0], P[:, 2] - org[1]; UV = np.stack([(dx * math.cos(rot) + dz * math.sin(rot)) / mat.tile[0], (dz * math.cos(rot) - dx * math.sin(rot)) / mat.tile[1]], -1)
        W, D = x1 - x0, z1 - z0; o, u, v = ((x0, y, z1), (1, 0, 0), (0, 0, -1)) if up else ((x0, y, z0), (1, 0, 0), (0, 0, 1)); s.add(mat, P, (0, 1 if up else -1, 0), UV, F, (o, u, v, W, D), np.stack([P[:, 0] - x0, z1 - P[:, 2] if up else P[:, 2] - z0], -1))
        if solid: s.collide(P, F)
    def tris(s, mat, V, F, uv=None, solid=False, smooth=False):
        """Any triangle list. Flat normals, or area-weighted smooth ones."""
        V, F = np.asarray(V, float), np.asarray(F, int); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        if smooth:
            N = np.zeros_like(V)
            for k in range(3): np.add.at(N, F[:, k], n)
            N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; s.add(mat, V, N, uv if uv is not None else V[:, [0, 1]] / mat.tile[0], F)
        else:
            n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; P = V[F].reshape(-1, 3); N = np.repeat(n, 3, 0)
            if uv is None:
                ax = np.argmax(np.abs(N), 1); UV = np.where((ax == 1)[:, None], P[:, [0, 2]], np.where((ax == 0)[:, None], P[:, [2, 1]] * [1, -1], P[:, [0, 1]] * [1, -1])) / np.array(mat.tile)
            else: UV = np.asarray(uv)[F].reshape(-1, 2)
            s.add(mat, P, N, UV, np.arange(len(P)).reshape(-1, 3))
        if solid: s.collide(V, F)

class Place:
    """Local frame: x right, y up, z back (you look along -z). yaw as in the game: 0 = north, + = left."""
    def __init__(s, g, x, z, yaw=0, y=0): s.g, s.o, c, k = g, np.array([x, y, z], float), math.cos(yaw), math.sin(yaw); s.R = np.array([[c, 0, k], [0, 1, 0], [-k, 0, c]])
    def at_z(s, x, y, z): c = s.pt((x, y, z)); return Place(s.g, c[0], c[2], math.atan2(s.R[0, 2], s.R[2, 2]), c[1])
    def pt(s, P): return np.asarray(P, float) @ s.R.T + s.o
    def box(s, mat, c, size, solid=False, tilt=0, taper=1.0, uv=None):
        h = np.array(size) / 2; V = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float); V[:, [0, 2]] *= np.where(V[:, 1:2] < 0, taper, 1); V = V * h
        # vertex order x,y,z bits -> faces
        if tilt: a, b = math.cos(tilt), math.sin(tilt); V = V @ np.array([[1, 0, 0], [0, a, b], [0, -b, a]])
        V = s.pt(V + np.array(c)); F = np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])
        big = [] if tilt or taper != 1 or mat.blend or mat.far or mat.glow else [(i, a, b, w_, h_) for i, a, b, w_, h_ in ((3, 0, 2, size[0], size[2]), (5, 0, 1, size[0], size[1]), (0, 2, 1, size[2], size[1]), (1, 2, 1, size[2], size[1])) if min(w_, h_) > .2 and w_ * h_ > .16]      # large faces get their own patch of the light map
        s.g.tris(mat, V, np.array([f for k in range(6) if k not in [b_[0] for b_ in big] for f in F[2 * k:2 * k + 2]])) if len(big) < 6 else None
        X, Y, Z = s.R @ np.array([1., 0, 0]), np.array([0, 1., 0]), s.R @ np.array([0, 0, 1.]); c = np.array(c, float); at = lambda x, y, z: s.pt(c + np.array([x, y, z]) * h)
        for i, *_, w_, h_ in big:
            o, u, v = {3: (at(-1, 1, 1), X, -Z), 5: (at(-1, -1, 1), X, Y), 0: (at(-1, -1, -1), Z, Y), 1: (at(1, -1, 1), -Z, Y)}[i]; s.g.grid(mat, o, u, v, [0, w_], [0, h_], solid=False)
        if solid: s.g.collide(V, F)
    def solid(s, c, size):
        h = np.array(size) / 2; V = s.pt(np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float) * h + np.array(c))
        s.g.collide(V, [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])
    def tube(s, mat, pts, r, n=6, solid=False, caps=True):
        """Round bar along a polyline."""
        pts = s.pt(pts); V = []; F = []; k = len(pts)
        for i, p in enumerate(pts):
            t = pts[min(i + 1, k - 1)] - pts[max(i - 1, 0)]; t = t / np.linalg.norm(t); a = np.cross(t, (0, 1, 0) if abs(t[1]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(t, a)
            V += [p + r * (math.cos(q) * a + math.sin(q) * b) for q in np.arange(n) * 2 * math.pi / n]
        for i in range(k - 1):
            for j in range(n): a, b = i * n + j, i * n + (j + 1) % n; F += [(a, b, a + n), (b, b + n, a + n)]
        if caps:
            for i, rev in ((0, False), (k - 1, True)):
                for j in range(1, n - 1): t = (i * n, i * n + j, i * n + j + 1); F.append(t if rev else t[::-1])
        s.g.tris(mat, V, F, smooth=n > 4, solid=solid)
    def panel(s, mat, c, w, h, fit=True, solid=False, cuts=1, lie=False):
        """Picture facing +z (towards you when you look along -z)."""
        o = s.pt((c[0] - w / 2, c[1] - (0 if lie else h / 2), c[2] + (h / 2 if lie else 0))); u = s.R @ np.array([1., 0, 0]); v = s.R @ (np.array([0, 0, -1.]) if lie else np.array([0, 1., 0]))
        s.g.grid(mat, o, u, v, np.linspace(0, w, cuts + 1), np.linspace(0, h, cuts + 1), fit=fit, solid=solid)
    def sheet(s, mat, prof, w, thick=.0, solid=False):
        """Surface: profile [(y, z), ...] swept along x over width w (w may be a list per profile point). Two-sided by the loader."""
        k = len(prof); ws = w if hasattr(w, '__len__') else [w] * k; V = []; F = []; UV = []; run = 0.0
        for i, ((y, z), ww) in enumerate(zip(prof, ws)):
            if i: run += math.hypot(y - prof[i - 1][0], z - prof[i - 1][1])
            V += [(-ww / 2, y, z), (0, y, z + thick), (ww / 2, y, z)]; UV += [(-ww / 2 / mat.tile[0], run / mat.tile[1]), (0, run / mat.tile[1]), (ww / 2 / mat.tile[0], run / mat.tile[1])]
        for i in range(k - 1):
            for j in range(2): a = i * 3 + j; F += [(a, a + 1, a + 4), (a, a + 4, a + 3)]
        s.g.tris(mat, s.pt(V), F, uv=UV, smooth=True, solid=solid)

# ---------- light ----------
def halton(n, b):
    r = np.zeros(n)
    for i in range(n):
        f, k = 1.0, i + 1
        while k: f /= b; r[i] += f * (k % b); k //= b
    return r
BACK = .25      # a ray that meets the back of a face (the end of a wall, a rail inside it) never sees more light than this: outside sun leaked in through corners
def of_face(e):
    """The light of a triangle from its three corners. One corner that sticks out through a wall into the sun does not light the whole face."""
    return np.minimum(e, 4 * e.min(1, keepdims=True) + .3).mean(1)
def bake(g, lights, rays=96, bounces=3, sky=0.0, log=print, sun=None):
    """Light arriving at every vertex: direct from the rectangles in `lights`, plus bounces off everything else.
    lights: (centre, u, v, normal, power, reach) with u, v half-extents."""
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    P, N, F, A, own = [], [], [], [], []; n = 0
    for k, d in g.m.items():
        for key in ('P', 'N', 'UV', 'F', 'C', 'ST'): d[key] = np.concatenate(d[key]) if isinstance(d[key], list) else d[key]
        d['r'] = (n, n + len(d['P']))
        no = d['mat'].blend or d['mat'].far                 # glass and the view outside do not block light
        P.append(d['P']); N.append(d['N']); F.append(d['F'] + n if not no else np.zeros((0, 3), int)); A.append(np.tile(d['mat'].albedo, (0 if no else len(d['F']), 1))); n += len(d['P'])
    P, N, F, A = (np.concatenate(a) for a in (P, N, F, A)); rt = RayMeshIntersector(trimesh.Trimesh(P, F, process=False)); log(f'bake: {len(P)} vertices, {len(F)} triangles, {len(lights)} lights')
    O = P + N * .012; E = np.zeros((len(P), 3))
    for c, u, v, ln, pw, reach in lights:
        c, u, v, ln = (np.asarray(q, float) for q in (c, u, v, ln)); near = np.where((np.linalg.norm(O - c, axis=1) < reach) & (((O - c) @ ln) > .01))[0]
        if not len(near): continue
        area = 4 * np.linalg.norm(u) * np.linalg.norm(v)
        for a, b in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)):
            q = c + a * u + b * v + ln * .02; d = q - O[near]; r2 = (d ** 2).sum(1); L = d / np.sqrt(r2)[:, None]; cs = (L * N[near]).sum(1); cl = -(L @ ln); ok = (cs > 0) & (cl > 0); i = near[ok]
            if not len(i): continue
            dist = np.sqrt(r2[ok]); hit = rt.intersects_first(O[i], L[ok]); vis = np.ones(len(i), bool); h = hit >= 0
            if h.any():
                T = P[F[hit[h]]]; nn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); den = (nn * L[ok][h]).sum(1); den[np.abs(den) < 1e-12] = 1e-12; vis[h] = ((T[:, 0] - O[i][h]) * nn).sum(1) / den > dist[h] - .03
            fall = np.clip((reach - dist) / 1.5, 0, 1)
            E[i] += (vis * cs[ok] * cl[ok] / (math.pi * r2[ok]) * area / 4 * fall)[:, None] * np.asarray(pw, float)
    if sun is not None: q = N @ sun[0]; i = np.where(q > .02)[0]; E[i] += ((rt.intersects_first(O[i], np.broadcast_to(sun[0], (len(i), 3))) < 0) * q[i])[:, None] * sun[1]
    direct = E.copy(); u1, u2 = halton(rays, 2), halton(rays, 3); ph = 2 * math.pi * u2; D = np.stack([np.sqrt(u1) * np.cos(ph), np.sqrt(u1) * np.sin(ph), np.sqrt(1 - u1)], -1)
    t = np.where(np.abs(N[:, 1:2]) > .9, [[1., 0, 0]], [[0, 1., 0]]); t = np.cross(t, N); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12; b = np.cross(N, t); hits = np.empty((rays, len(P)), np.int32)
    FN = np.vstack([N[F].mean(1), [[0, 0, 0]]])
    for k, dd in enumerate(D):
        w = dd[0] * t + dd[1] * b + dd[2] * N; hits[k] = rt.intersects_first(O, w); back = (hits[k] >= 0) & ((FN[hits[k]] * w).sum(1) > .02); hits[k][back] += len(F) + 1       # the back of a face: see B
    area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
    for _ in range(bounces):
        B = A * of_face(E[F]); B = np.vstack([B, [[sky] * 3], np.minimum(B, BACK), [[sky] * 3]]); B[-1] = sky; acc = np.zeros_like(E)
        for k in range(rays): acc += B[hits[k]]                # a miss is index -1: the sky row
        E = direct + acc / rays
    for d in g.m.values(): a, e = d['r']; d['E'] = E[a:e]
    return E

# ---------- GLB ----------
def tone(E, exposure, floor):
    E = floor + E * exposure; return np.where(E > .55, .55 + .45 * np.tanh((E - .55) / .45), E)          # soft shoulder, no burnt whites
def write_glb(path, g, exposure=1.0, floor=.03):
    J = dict(asset=dict(version='2.0', generator='skylineflight tools/academy/school'), extensionsUsed=['KHR_materials_unlit'], scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], accessors=[], bufferViews=[], buffers=[])
    buf = bytearray(); tris = 0
    def view(b, target=None):
        while len(buf) % 4: buf.append(0)
        J['bufferViews'].append({**dict(buffer=0, byteOffset=len(buf), byteLength=len(b)), **({'target': target} if target else {})}); buf.extend(b); return len(J['bufferViews']) - 1
    def acc(a, ct, ty, target, norm=False, mm=False):
        e = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=ty)
        if norm: e['normalized'] = True
        if mm: e['min'] = a.min(0).tolist(); e['max'] = a.max(0).tolist()
        J['accessors'].append(e); return len(J['accessors']) - 1
    kids = {}
    def node(name, prim, part=None):
        J['meshes'].append(dict(name=name, primitives=[prim])); J['nodes'].append(dict(name=name, mesh=len(J['meshes']) - 1)); (J['scenes'][0]['nodes'] if part is None else kids.setdefault(part, [])).append(len(J['nodes']) - 1)
    def light(d):
        m = d['mat']; E = tone(d['E'], exposure, floor); E = np.where((d['C'] >= 0)[:, None], 1.0, E)          # faces on the light map are white here
        if m.glow: E = np.full_like(E, m.glow)
        if m.blend or not m.lit: E = np.ones_like(E)
        return E.clip(0, 1)
    colour = lambda E, gl=0.0: acc(np.hstack([E * 65535, (1 - np.broadcast_to(np.asarray(gl, float).reshape(-1, 1), (len(E), 1))) * 65535]).round().astype('<u2'), 5123, 'VEC4', 34962, norm=True)
    uv1 = lambda a: acc((a.clip(0, 1) * 65535).round().astype('<u2'), 5123, 'VEC2', 34962, norm=True)
    index = lambda F: acc(F.reshape(-1).astype('<u4'), 5125, 'SCALAR', 34963)
    material = lambda name, color, alpha=1.0: dict(name=name, extensions={'KHR_materials_unlit': {}}, pbrMetallicRoughness=dict(baseColorFactor=[*color, alpha], metallicFactor=0, roughnessFactor=.9))
    plain = lambda m: m.img is None and not m.blend
    J['materials'].append(material('plain', (1, 1, 1))); PLAIN = 0
    for far, part in [(False, None), (True, None)] + [(False, k) for k in g.doors]:                                      # everything of one colour goes into one mesh, its colour in the vertices: one draw call instead of seventy
        ds = [d for d in g.m.values() if plain(d['mat']) and bool(d['mat'].far) == far and d['part'] == part]
        if not ds: continue
        n = np.cumsum([0] + [len(d['P']) for d in ds]); F = np.concatenate([d['F'] + k for d, k in zip(ds, n)]); tris += len(F)
        node('FAR_plain' if far else 'plain' if part is None else part + '_plain', dict(attributes=dict(POSITION=acc(np.concatenate([d['P'] for d in ds]).astype('<f4'), 5126, 'VEC3', 34962, mm=True), COLOR_0=colour(np.concatenate([light(d) * np.array(d['mat'].color) for d in ds]), np.concatenate([np.full(len(d['P']), d['mat'].gloss) for d in ds])), TEXCOORD_1=uv1(np.concatenate([d['UV1'] for d in ds]))), indices=index(F), material=PLAIN), part)
    for d in g.m.values():
        m, name = d['mat'], d['mat'].name
        if plain(m): continue
        mat = material(name, m.color, m.blend or 1.0)
        if m.blend: mat['alphaMode'] = 'BLEND'
        if m.img is not None:
            o = io.BytesIO(); alpha = m.img.mode == 'RGBA'; m.img.save(o, 'PNG' if alpha else 'JPEG', **({} if alpha else dict(quality=m.jpg)))
            J['images'].append(dict(bufferView=view(o.getvalue()), mimeType='image/png' if alpha else 'image/jpeg')); J['textures'].append(dict(sampler=0, source=len(J['images']) - 1)); mat['pbrMetallicRoughness']['baseColorTexture'] = dict(index=len(J['textures']) - 1)
            if alpha: mat['alphaMode'] = 'MASK'; mat['alphaCutoff'] = .5
        J['materials'].append(mat); at = dict(POSITION=acc(d['P'].astype('<f4'), 5126, 'VEC3', 34962, mm=True), TEXCOORD_0=acc(d['UV'].astype('<f4'), 5126, 'VEC2', 34962), COLOR_0=colour(light(d), m.gloss), TEXCOORD_1=uv1(d['UV1']))
        node(('FAR_' if m.far else '' if d['part'] is None else d['part'] + '_') + name, dict(attributes=at, indices=index(d['F']), material=len(J['materials']) - 1), d['part']); tris += len(d['F'])
    for k, c in kids.items(): J['nodes'].append(dict(name=k, children=c)); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    V, F, n = [], [], 0
    for v, f in g.col: V.append(v); F.append(f + n); n += len(v)
    V, F = np.concatenate(V), np.concatenate(F); node('COL_building', dict(attributes=dict(POSITION=acc(V.astype('<f4'), 5126, 'VEC3', 34962, mm=True)), indices=acc(F.reshape(-1).astype('<u4'), 5125, 'SCALAR', 34963)))
    J['buffers'] = [dict(byteLength=len(buf) + (-len(buf)) % 4)]; js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4); buf += b'\0' * ((-len(buf)) % 4)
    path.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)); return tris, len(F)
