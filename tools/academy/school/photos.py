"""Wall pictures: straighten the scan screenshots into flat textures (tex/*.jpg). Only needed again when a wall is re-shot.

  python3 tools/academy/school/photos.py /mnt/project-files/academy/interior
"""
import math, pathlib, sys
import cv2, numpy as np, level
OUT = pathlib.Path(__file__).parent / 'tex'; PPM = 300; FE = .03
def load(root, name):
    f = next(root.glob(f'*{name}.jpg')); im = cv2.imread(str(f)); return cv2.resize(im, (1224, 794), interpolation=cv2.INTER_CUBIC).astype(np.float32) if im.shape[1] != 1224 else im.astype(np.float32)
def flatten(im):
    """The viewer darkens the top and bottom of every screenshot: take that off again."""
    y = np.arange(794, dtype=np.float32); a = np.clip(1 - y / 95, 0, 1) ** 1.4 * .42 + np.clip((y - 700) / 94, 0, 1) ** 1.4 * .42; return np.clip(im / (1 - a)[:, None, None], 0, 255)
def strip(root, shots, s_end, h0, h1):
    """shots: (name, use from s, use to s, x at s0, s0, px per metre, y at h0). Returns the wall between heights h0 and h1."""
    W, Hh = round(s_end * PPM), round((h1 - h0) * PPM); acc = np.zeros((Hh, W, 3), np.float32); wt = np.zeros((Hh, W, 1), np.float32); prev = None
    for name, a, b, x0, s0, k, y0 in shots:                 # s: metres along the wall
        im = flatten(load(root, name)); i = np.arange(max(0, round((a - FE) * PPM)), min(W, round((b + FE) * PPM))); s = (i + .5) / PPM; h = h1 - (np.arange(Hh) + .5) / PPM
        mx, my = np.meshgrid((x0 + (s - s0) * k).astype(np.float32), (y0 - (h - h0) * k).astype(np.float32)); out = cv2.remap(im, mx, my, cv2.INTER_AREA if k > PPM else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        w = np.clip(np.minimum(s - a + FE, b + FE - s) / (2 * FE), 0.001, 1).astype(np.float32); w = (w[None, :] * np.where((my > 2) & (my < 792), 1, .02))[..., None]
        if prev is not None:                                           # match the exposure of the overlap with the shot before
            ov = (wt[:, i] > 0) & (w > 0); ok = ov[..., 0] & (my > 60)
            if ok.sum() > 200: g = np.clip(np.median((acc[:, i] / np.maximum(wt[:, i], 1e-6))[ok].mean(1)) / max(np.median(out[ok].mean(1)), 1), .92, 1.08); out = np.clip(out * g, 0, 255)
        acc[:, i] += out * w; wt[:, i] += w; prev = name
    return acc / np.maximum(wt, 1e-6)
def rows(img, w=2048):
    """Long strip -> several rows of one picture, each row w px of wall."""
    n = -(-img.shape[1] // w); a = np.zeros((n * img.shape[0], w, 3), np.float32)
    for r in range(n): p = img[:, r * w:(r + 1) * w]; a[r * img.shape[0]:(r + 1) * img.shape[0], :p.shape[1]] = p; a[r * img.shape[0]:(r + 1) * img.shape[0], p.shape[1]:] = p[:, -1:]
    return a
def warp(root, name, quad, w, h, ppm=PPM):
    """quad: picture corners top-left, top-right, bottom-right, bottom-left of a w x h metre rectangle."""
    W, Hh = round(w * ppm), round(h * ppm); M = cv2.getPerspectiveTransform(np.float32(quad), np.float32([(0, 0), (W, 0), (W, Hh), (0, Hh)])); return cv2.warpPerspective(flatten(load(root, name)), M, (W, Hh), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
def save(name, img, q=88): cv2.imwrite(str(OUT / f'{name}.jpg'), np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, q]); print(name, img.shape)

def floor3(root):
    k = 1.0205                                      # wall lengths printed on the plan / tile joints counted in the photos
    S = [('dixtgu', 0, 1.9, 262, 0, 253, 478), ('ef8ftm', 1.9, 3.9, 411, 2.304, 441.5, 540), ('bgd94u', 3.9, 5.47, 18, 3.23, 435, 541), ('vlsxhf', 5.47, 7.45, 454, 5.946, 375.6, 521), ('k9tl4e', 7.45, 9.48, 75, 7.16, 397.5, 525),
         ('ji2xa4', 9.48, 11.86, 112, 8.981, 349.3, 511), ('b2d031', 11.86, 15.2, 58, 12.016, 333.3, 508), ('qyz4zs', 15.2, 17.55, 282, 15.277, 380, 522), ('dhgdbq', 17.55, 19.565, 17, 16.885, 394, 525), ('ddtx98', 19.565, 20.86, 491, 19.872, 412, 532)]
    img = strip(root, S, 20.86, 1.21, 2.63)
    # the top hand's breadth is out of frame in three shots: green band over white there, as in the wide shots
    for a, b in ((2.2, 4.66), (5.5, 6.33)):
        i0, i1 = round(a * PPM), round(b * PPM); img[:64, i0:i1] = cv2.GaussianBlur(np.repeat(np.minimum.reduce([img[66:70, i0:i1].mean(0), np.full((i1 - i0, 3), 236.)])[None].astype(np.float32), 64, 0), (0, 0), 9) if b < 6 else img[:64, i0:i1]
    band = np.linspace(48, 22, round(4.1 * PPM)); i0 = round(2.2 * PPM)
    for j, hh in enumerate(band): img[:int(hh), i0 + j] = (60, 140, 98)
    x0, x1 = round(11.8 * PPM), round(12.42 * PPM); t = np.linspace(0, 1, x1 - x0)[None, :, None]          # the viewer's caption
    img[4:48, x0:x1] = img[4:48, x0 - 4:x0].mean(1, keepdims=True) * (1 - t) + img[4:48, x1:x1 + 4].mean(1, keepdims=True) * t
    img = cv2.resize(img, (round(20.86 * k * PPM), img.shape[0])); save('f3_long', rows(img))
    save('f3_ada', warp(root, 'wfc5n3', [(172, -218), (997, 107), (997, 490), (172, 594)], 2.55, 1.42)); save('f3_lab', warp(root, 'vkuncj', [(343, 139), (648, 139), (648, 471), (343, 471)], 1.30, 1.42))
    J = Join(root, 'h8avks', '3hgzz8', 'sdc63m', 'orlx99'); right = J.line('orlx99', (776, 200), (776, 604)); top = J.line('3hgzz8', (27, 163), (1200, 80)); bottom = J.line('sdc63m', (28, 607), (1215, 672))
    save('poster_a', J.flat([J.at('3hgzz8', (27, 163)), meet(top, right), meet(bottom, right), J.at('sdc63m', (28, 607))], 2.6, 1.25))
    J = Join(root, 'n2q2x5', 'ajeo2n'); save('poster_b', J.flat([(172, 84), (914, 249), (910, 534), (172, 699)], 2.45, 1.2))
    panorama(root)
    save('run_sign', warp(root, 'ldxyc9', [(322, 183), (462, 214), (462, 290), (322, 276)], .3, .15, 600))
def panorama(root, H=1024, W=2048, z=1.55):
    """The town outside: horizon pieces cut from three windows, level shots, blended, mirrored, with sky above and trees below. Row of the horizon: 60 / 102 of the height."""
    A, B, C = (flatten(load(root, n)).astype(np.float32) for n in ('bgd94u', 'ef8ftm', 'zxp2hf')); hz = round(H * 60 / 102); px = H / 102 * 70 / 650; pw = W // 2                # 650 px focal length of the shots; 70 m cylinder
    red = (C[..., 2] > 110) & (C[..., 1] < 70); C = cv2.inpaint(np.clip(C, 0, 255).astype('uint8'), cv2.dilate(red.astype('uint8'), np.ones((17, 17))), 7, cv2.INPAINT_TELEA).astype(np.float32)
    P = [(A, 360, 592, 338, 552), (B, 858, 1020, 336, 548), (C, 156, 446, 232, 426), (B, 858, 1024, 336, 548), (A, 372, 592, 338, 552)]; canvas = np.zeros((H, pw + 200, 3), np.float32); w = np.zeros((H, pw + 200, 1), np.float32); x = 0; tot = sum(p[2] - p[1] for p in P) - 34 * len(P); k = (pw + 30) / tot
    sky = np.median(C[192:330, 170:430], 1); y = (np.arange(H) - hz) / (px * 1.0); rows = np.clip(y + 397 - 192, 0, 137); S = np.stack([np.interp(rows, np.arange(138), cv2.GaussianBlur(sky[:, None], (0, 0), 6)[:, 0, c]) for c in range(3)], 1); S[y < -205] -= ((-205 - y[y < -205]) * .05)[:, None] * [0.4, .8, 1.4]
    for im, x0, x1, y0, y1 in P:
        s = cv2.resize(im[y0:y1, x0:x1], None, fx=k, fy=px, interpolation=cv2.INTER_CUBIC); h, ww = s.shape[:2]; top = hz + round((y0 - 397) * px); m = np.minimum(np.minimum(np.arange(ww), np.arange(ww)[::-1]) / 34, 1)[None, :, None] * np.minimum(np.minimum(np.arange(h) / 30, np.arange(h)[::-1] / 26), 1)[:, None, None] + 1e-4; e = min(ww, canvas.shape[1] - x); canvas[top:top + h, x:x + e] += (s * m)[:, :e]; w[top:top + h, x:x + e] += m[:, :e]; x += round(ww - 34 * k)
    t = np.clip(w, 0, 1); pic = canvas / np.maximum(w, 1e-4); tree = cv2.resize(B[425:530, 862:1010], None, fx=1.5, fy=1.5, interpolation=cv2.INTER_CUBIC); tree = np.hstack([tree, tree[:, ::-1]]); tree = np.vstack([tree, tree[::-1]]); low = np.tile(tree, (4, 4, 1))[:H, :pw + 200] * np.array([.80, .84, .78]); g = np.zeros((H, pw + 200, 3), np.float32); g[hz - 14:] = low[:H - hz + 14]
    f = np.clip((np.arange(H) - hz + 6) / 20, 0, 1)[:, None, None]; base = S[:, None] * (1 - f) + g * f; out = (base * (1 - t) + pic * t)[:, :pw]; save('pano', np.hstack([out, out[:, ::-1]]))
    for x in range(645, 727): h = int(math.sqrt(max(0, 41 ** 2 - (x - 685) ** 2))); C[433 - h:433 + h, x] = C[433 - h - 4, x] * .97
    r = C[278:479, 530:848]; save('plant_room', cv2.resize(r, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC))
CAMS2 = {'5': (1.328, 3.495, 0.039, 1.471), '6': (1.573, 6.892, 0.032, 1.472), '7': (1.407, 10.996, 0.036, 1.465), '8': (1.119, 16.037, 0.041, 1.458), '9': (3.028, 19.576, 0.034, 1.457)}      # hall of floor 2, scan points 5-9: distance to the outer wall, place along it, turn, eye height (level.py)
def wall2(root, h0=1.205, h1=2.63, L=22.84, F=516.5):
    """The 22 m outer wall of floor 2's hall from nine level shots."""
    S = [('7ye6ox', '5', -.65, -1, 2.36), ('gkv491', '5', 0, 2.36, 5.22), ('hf0fie', '6', 0, 5.22, 8.9), ('si9eab', '6', .6, 8.9, 10.42), ('tsudlo', '7', 0, 10.42, 10.84), ('2ire5c', '7', .65, 10.84, 11.6), ('tsudlo', '7', 0, 11.6, 13.3), ('2ire5c', '7', .65, 13.3, 13.75), ('fv18w2', '8', -.55, 13.75, 15.35), ('b21k2b', '8', 0, 15.35, 16.55), ('qm5fgf', '9', 0, 16.55, 99)]
    W, Hh = round(L * PPM), round((h1 - h0) * PPM); s, h = np.meshgrid((np.arange(W) + .5) / PPM, h1 - (np.arange(Hh) + .5) / PPM); out = np.zeros((Hh, W, 3), np.float32); done = np.zeros((Hh, W, 1), np.float32); g0 = None; V = []
    for name, c, d, a, b in S:
        D, sc, t, hc = CAMS2[c]; u, v = level.project((D, sc, t + d, hc), F, s, h); z = (s - sc) * np.sin(t + d) + D * np.cos(t + d); ok = (z > .3) & (u > 1) & (u < 1222) & (v > 14) & (v < 725) & ~((u < 185) & (v < 90)); im = cv2.remap(flatten(load(root, name)), u.astype('f4'), v.astype('f4'), cv2.INTER_AREA); V.append([im, ok.astype(np.float32), a, b, np.abs(u - 612) / np.maximum(z, .1)])
    ref = V[-1]
    for i in range(len(V) - 2, -1, -1):                                          # exposure follows the neighbour
        ov = (V[i][1] > 0) & (V[i + 1][1] > 0) & (np.abs(s - V[i][3]) < .5)
        if ov.sum() > 500: V[i][0] = np.clip(V[i][0] * np.clip(np.median(V[i + 1][0][ov].mean(1)) / max(np.median(V[i][0][ov].mean(1)), 1), .95, 1.05), 0, 255)
    for i, (im, ok, a, b, far) in enumerate(V):
        w = np.clip(np.minimum(s - a, b - s) / .04 + .5, 0, 1).astype(np.float32); w = np.where(w > 0, w, 1e-3 / (1 + 40 * np.maximum(a - s, s - b).clip(0))).astype(np.float32); e = cv2.blur(cv2.erode(ok, np.ones((9, 9))), (7, 7)) * w + 1e-9 * ok; out += im * e[..., None]; done += e[..., None]
    out /= np.maximum(done, 1e-12); y = lambda hh: int((h1 - hh) * PPM); x = lambda m: int(m * PPM)
    bad = (done[..., 0] < 1e-10).astype(np.uint8); out = cv2.inpaint(np.clip(out, 0, 255).astype(np.uint8), bad, 5, cv2.INPAINT_TELEA).astype(np.float32)
    for a, b, top, *side in LEGS2:                                                                 # table legs in front of the wall: carry the wall across
        p, q = out[y(top):, x(a) - 9:x(a) - 3].mean(1), out[y(top):, x(b) + 3:x(b) + 9].mean(1); k = np.linspace(0, 1, x(b) - x(a))[None, :, None]; p, q = (q, q) if side == ['r'] else (p, p) if side == ['l'] else (p, q); out[y(top):, x(a):x(b)] = p[:, None] * (1 - k) + q[:, None] * k
    for c in range(x(2.95), x(5.75)): e = y(2.63 - .055 - .02 * math.sin(c / 400)); out[e:e + 26, c] = out[e + 26:e + 40, c].mean(0); out[:e, c] = (84, 138, 98)          # green edge under the ceiling: out of frame here
    q = (slice(y(1.465), y(1.292)), slice(x(10.70), x(11.062))); out[q] = np.median(out[y(1.50):y(1.47), x(10.86):x(11.1)].reshape(-1, 3), 0)
    v = out.max(2); sat = (v - out.min(2)) / np.maximum(v, 1); ma = ((sat < .15) & (v > 135)).astype(np.float32); so = lambda a, r: cv2.GaussianBlur(a, (0, 0), r); lum = so(v * ma, 13) / np.maximum(so(ma, 13), 1e-3); wm = np.clip(so(ma, 1.2) * 1.3 - .15, 0, 1) * np.clip(so(ma, 13) * 2 - .3, 0, 1); out *= (1 + wm * (np.clip(236 / np.maximum(lum, 1), .95, 1.7) - 1))[..., None]     # one even white
    # the DNA sign is cut off at the top of its shot: redrawn from its twin, the RNA sign
    x0, x1, y0, y1 = x(15.74), x(16.55), y(2.485), y(2.055); im = out.copy(); i0, i1, j1 = x(15.10), x(16.30), y(2.10); c0, c1 = np.float32([170, 138, 70]), np.float32([176, 146, 84]); gr = np.median(out[y(2.615):y(2.59), x(14.5):x(14.9)].reshape(-1, 3), 0)
    k = np.linspace(0, 1, i1 - i0)[None, :, None]; fill = np.repeat(c0 * (1 - k) + c1 * k, j1, 0); m = np.zeros((j1 + 60, i1 - i0), np.float32); m[:j1 - 30, 20:-20] = 1; m = cv2.GaussianBlur(m, (31, 61), 0); m[:60] = m[60]; m = m[:j1, :, None]; im[:j1, i0:i1] = im[:j1, i0:i1] * (1 - m) + fill * m
    for i in range(x(15.0), x(16.26)): e = y(2.52 + (i - x(15.0)) / (x(16.26) - x(15.0)) * .08); im[:e, i] = gr
    im = np.ascontiguousarray(im.clip(0, 255).astype(np.uint8)); cv2.rectangle(im, (x0, y0), (x1, y1), (236, 244, 244), 9, cv2.LINE_AA); cv2.rectangle(im, (x0 + 4, y0 + 4), (x1 - 4, y1 - 4), (156, 122, 14), -1); from PIL import Image, ImageDraw, ImageFont
    p = Image.fromarray(im[..., ::-1].copy()); d = ImageDraw.Draw(p); d.text(((x0 + x1) // 2, y0 + 50), 'DNA', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 58), fill=(244, 244, 236), anchor='mm'); d.text(((x0 + x1) // 2, y1 - 30), 'DNA - DEOXYRIBONUCLEIC ACID', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10), fill=(120, 40, 60), anchor='mm')
    T = lambda t, px, X, Y_, b=True: d.text((X, Y_), t, font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), px), fill=(24, 24, 28), anchor='rm'); T('רון ורדי', 27, x(11.05), y(1.345)); T('בית הספר למחוננים ע״ש', 8, x(11.05), y(1.41))
    return np.asarray(p)[..., ::-1].astype(np.float32)
LEGS2 = [(4.70, 4.83, 1.53), (5.17, 5.42, 1.53, 'r'), (5.80, 5.98, 1.53), (7.08, 7.47, 1.55), (8.34, 8.52, 1.53), (10.60, 10.72, 1.55), (10.75, 10.85, 1.52, 'l')]
def meet(a, b): p = np.cross(a, b); return p[0] / p[2], p[1] / p[2]
class Join:
    """One flat poster seen in several pictures. Matching points put every picture into the frame of the first."""
    def __init__(s, root, *names):
        sift = cv2.SIFT_create(6000); s.im = {n: load(root, n) for n in names}; s.H = {names[0]: np.eye(3)}; f = {n: sift.detectAndCompute(i.astype(np.uint8), None) for n, i in s.im.items()}
        for n in names[1:]:
            m = [p for p, q in cv2.BFMatcher().knnMatch(f[n][1], f[names[0]][1], k=2) if p.distance < .75 * q.distance]; A = np.float32([f[n][0][p.queryIdx].pt for p in m]); B = np.float32([f[names[0]][0][p.trainIdx].pt for p in m])
            k = [i for i in range(len(m)) if not s.ui(A[i]) and not s.ui(B[i])]; s.H[n], ok = cv2.findHomography(A[k], B[k], cv2.RANSAC, 3); print(n, 'matches', int(ok.sum()))
    def ui(s, p): return p[1] > 720 or (p[1] < 90 and p[0] < 180)
    def at(s, n, p): return tuple(cv2.perspectiveTransform(np.float32([[p]]), s.H[n])[0, 0])
    def line(s, n, p, q): return np.cross([*s.at(n, p), 1], [*s.at(n, q), 1])
    def flat(s, quad, w, h, ppm=400):
        W, Hh = round(w * ppm), round(h * ppm); M = cv2.getPerspectiveTransform(np.float32(quad), np.float32([(0, 0), (W, 0), (W, Hh), (0, Hh)])); num = np.zeros((Hh, W, 3), np.float32); den = np.zeros((Hh, W), np.float32)
        ok = np.ones((794, 1224), np.float32); ok[715:] = 0; ok[:95] = 0; ok[:, :5] = 0; ok[:, -5:] = 0; ok = cv2.GaussianBlur(ok, (0, 0), 6) ** 3
        for n, i in s.im.items():
            P = M @ s.H[n]; o = cv2.warpPerspective(flatten(i), P, (W, Hh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); m = cv2.warpPerspective(ok, P, (W, Hh)); gx, gy = np.meshgrid([0, W - 1], [0, Hh - 1]); Pi = np.linalg.inv(P)
            X, Y = np.meshgrid(np.arange(W), np.arange(Hh)); q = Pi @ np.stack([X.ravel(), Y.ravel(), np.ones(W * Hh)]); z = q[2]; res = (np.abs(np.linalg.det(Pi)) / np.abs(z) ** 3).reshape(Hh, W).astype(np.float32)       # picture pixels per texel: the sharpest picture wins
            a = m * np.clip(res, 0, 50) ** 4; both = (den > 0) & (m > .9); g = 1.0
            if both.sum() > 500: g = np.clip(np.median((num / np.maximum(den, 1e-9)[..., None])[both]) / np.median(o[both]), .8, 1.25)
            a[m < .02] = 0; num += o * g * a[..., None]; den += a
        out = np.clip(num / np.maximum(den, 1e-12)[..., None], 0, 255).astype(np.uint8); return cv2.inpaint(out, (den <= 0).astype(np.uint8), 5, cv2.INPAINT_TELEA)
T0, TR, TW = 1.205, .302, .605                                                                      # wall tiles: top edge, row, width
class Wall:
    """A flat wall L metres long between heights h0 and h1, from oblique shots. Shots with known tile joints are placed by them, the others by matching to one that is placed."""
    def __init__(s, root, L, h0=T0, h1=2.63, ppm=300): s.root, s.W, s.Hh, s.L, s.h1, s.ppm = root, round(L * ppm), round((h1 - h0) * ppm), L, h1, ppm; s.sift = cv2.SIFT_create(8000); s.shots = {}; s.only = {}
    def px(s, S, h): return (S * s.ppm, (s.h1 - h) * s.ppm)
    def joints(s, name, pts, mask, best=1.0):
        """pts: (x, y, metres along the wall, height)."""
        A = np.float32([p[:2] for p in pts]); B = np.float32([s.px(p[2], p[3]) for p in pts]); H, _ = cv2.findHomography(A, B, 0); e = cv2.perspectiveTransform(A[None], H)[0] - B; print(name, 'joints: worst', round(float(np.abs(e).max() / s.ppm * 1000)), 'mm'); s.shots[name] = (load(s.root, name), H, mask, best); return s
    def match(s, name, ref, mask, best=1.0):
        im = load(s.root, name); r, Hr, mr, _ = s.shots[ref]; k = []
        for i, m in ((im, mask), (r, mr)): z = np.zeros(i.shape[:2], np.uint8); cv2.fillPoly(z, [np.int32(m)], 255); z[720:] = 0; z[:90, :180] = 0; k.append(s.sift.detectAndCompute(flatten(i).astype(np.uint8), z))
        m = [p for p, q in cv2.BFMatcher().knnMatch(k[0][1], k[1][1], k=2) if p.distance < .8 * q.distance]; A = np.float32([k[0][0][p.queryIdx].pt for p in m]); B = np.float32([k[1][0][p.trainIdx].pt for p in m]); H, ok = cv2.findHomography(A, B, cv2.RANSAC, 3); print(name, '->', ref, int(ok.sum()), 'of', len(m)); s.shots[name] = (im, Hr @ H, mask, best); return s
    def flat(s, sharp=3):
        num = np.zeros((s.Hh, s.W, 3), np.float32); den = np.zeros((s.Hh, s.W), np.float32); X, Y = np.meshgrid(np.arange(s.W), np.arange(s.Hh))
        for n, (im, H, mask, best) in s.shots.items():
            ok = np.zeros((794, 1224), np.float32); cv2.fillPoly(ok, [np.int32(mask)], 1); ok[712:] = 0; ok[:14] = 0; ok[:90, :185] = 0; ok = cv2.erode(ok, np.ones((5, 5)), borderValue=0); ok = np.clip(cv2.distanceTransform((ok > 0).astype(np.uint8), cv2.DIST_L2, 5) / 22, 0, 1)
            o = cv2.warpPerspective(flatten(im), H, (s.W, s.Hh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); m = cv2.warpPerspective(ok, H, (s.W, s.Hh)); Pi = np.linalg.inv(H); z = Pi[2, 0] * X + Pi[2, 1] * Y + Pi[2, 2]; res = (np.abs(np.linalg.det(Pi)) / np.abs(z) ** 3).astype(np.float32)
            a = m * np.clip(res, 0, 6) ** sharp * best; lo, hi = s.only.get(n, (-9, 99)); a = a * np.clip((np.minimum(X / s.ppm - lo, hi - X / s.ppm)) / .03 + .5, 0, 1) if np.isscalar(lo) else a; both = (den > 0) & (m > .7); g = np.clip(np.median((num / np.maximum(den, 1e-9)[..., None])[both].mean(1)) / np.median(o[both].mean(1)), .85, 1.18) if both.sum() > 500 else 1.0
            num += np.clip(o * g, 0, 255) * a[..., None]; den += a
        s.miss = (den <= 1e-6); return num / np.maximum(den, 1e-12)[..., None]
def patch(im, miss): return cv2.inpaint(np.clip(im, 0, 255).astype(np.uint8), miss.astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32)
def crown(im, miss):
    """Carry the uppermost seen colour of every column up to the ceiling."""
    im = im.copy(); H, W = miss.shape; first = np.array([(np.flatnonzero(~miss[:, x])[:1].tolist() or [H])[0] for x in range(W)]); C = np.stack([im[min(f + 3, H - 9):min(f + 9, H - 3), x].mean(0) for x, f in enumerate(first)])
    pad = np.pad(C, ((45, 45), (0, 0)), 'edge'); C = np.stack([np.median(pad[x:x + 91], 0) for x in range(W)])
    for x, f in enumerate(first):
        if 0 < f < H // 2: im[:f + 3, x] = C[x]; miss[:f, x] = False
        l = H - 1 - np.argmax(~miss[::-1, x])
        if 0 < H - 1 - l < 30: im[l - 2:, x] = im[l - 8:l - 2, x].mean(0); miss[l:, x] = False
    return im, miss
def even(out, to=236, r=15):
    """Even out the white of a painted wall."""
    v = out.max(2); sat = (v - out.min(2)) / np.maximum(v, 1); ma = ((sat < .13) & (v > 135)).astype(np.float32); so = lambda a, k: cv2.GaussianBlur(a, (0, 0), k); lum = so(v * ma, r) / np.maximum(so(ma, r), 1e-3); wm = np.clip(so(ma, 1.2) * 1.3 - .15, 0, 1) * np.clip(so(ma, r) * 3 - .3, 0, 1); return out * (1 + wm * (np.clip(to / np.maximum(lum, 1), .9, 1.6) - 1))[..., None]
R1 = lambda i: T0 - TR * i
def quotes(root):
    """Between Room 3 and the toilets: You can't always get what you want, and three more."""
    L = 4.51; e = L - .517; f = e - 4 * TW; j = lambda i: f + TW * i
    w = Wall(root, L).joints('w7ortg', [(756.3, 660.4, j(0), R1(1)), (913.8, 601.3, j(1), R1(1)), (913.8, 712.9, j(1), R1(2)), (1013.8, 564.2, j(2), R1(1)), (1013.8, 655, j(2), R1(2)), (1013.8, 745, j(2), R1(3)), (1083.3, 538.8, j(3), R1(1)), (1083.3, 614.6, j(3), R1(2)), (1083.3, 692, j(3), R1(3)), (1134.2, 586.7, j(4), R1(2)), (1168.3, 569, L, R1(2))], [(650, 0), (910, 0), (1161, 165), (1163, 446), (650, 520)])
    w.joints('qv25p7', [(472.7, 515, L, R1(0)), (472.7, 652, L, R1(1)), (472.7, 789.3, L, R1(2)), (376.3, 590.7, e, R1(1)), (376, 696.5, e, R1(2)), (307, 549.3, e - TW, R1(1)), (307, 632, e - TW, R1(2)), (307, 714, e - TW, R1(3)), (262.5, 521, e - 2 * TW, R1(1)), (262.5, 590, e - 2 * TW, R1(2)), (262.5, 656.5, e - 2 * TW, R1(3))], [(262, 140), (470, 0), (475, 512), (262, 450)])
    w.only = dict(w7ortg=(-9, 2.62), pwqpqm=(-9, 2.62), qv25p7=(2.62, 9), **{'1yx83h': (2.62, 9)})
    return w.match('pwqpqm', 'w7ortg', [(420, 0), (520, 0), (1085, 360), (1168, 634), (634, 735), (628, 215), (412, 132)]).match('1yx83h', 'qv25p7', [(262, 372), (524, 116), (485, 680), (262, 592)])
def poem(root):
    """The corner of the electrical closet, by the girls' toilets."""
    L = 1.62; pts = [(669.3, 667.7, 0, R1(1)), (785, 587.7, .615, R1(1)), (848.7, 544.7, 1.22, R1(1)), (785, 689.3, .615, R1(2)), (848.7, 623.3, 1.22, R1(2)), (848.7, 703, 1.22, R1(3)), (785, 791, .615, R1(3))]
    return Wall(root, L).joints('z1cwo1', pts, [(668, 0), (800, 0), (875, 125), (877, 455), (669, 518)]).match('m27te1', 'z1cwo1', [(641, 78), (832, 282), (865, 597), (651, 673)])
def globe(root):
    """Inner wall of the hall between the elevator and Room 2."""
    a = .085; j = lambda i: a + TW * i; p = [(417.5, 768.5, 0, 1), (674.5, 647, 1, 1), (808.5, 583, 2, 1), (887, 545.5, 3, 1), (938, 520.5, 4, 1), (974.5, 503.5, 5, 1), (674.5, 782, 1, 2), (808.5, 682, 2, 2), (887, 626, 3, 2), (938, 586.5, 4, 2), (974.5, 559, 5, 2), (887, 706, 3, 3), (938, 653, 4, 3)]
    w = Wall(root, 4.90).joints('ipw96d', [(x, y, j(i), R1(r)) for x, y, i, r in p], [(361, 0), (790, 0), (1040, 270), (1040, 428), (360, 568)])
    w.joints('9bhv8b', [(226, 691.5, j(4), R1(1)), (550.5, 686, j(5), R1(1)), (864, 681.5, j(6), R1(1)), (1168, 678.5, j(7), R1(1)), (226, 527.5, j(4), R1(0)), (550.5, 526.5, j(5), R1(0)), (864, 525.5, j(6), R1(0)), (1168, 524.5, j(7), R1(0))], [(0, 0), (1223, 0), (1223, 522), (0, 526)], .8)
    w.only = dict(ipw96d=(-9, 1.31), uzicme=(1.31, 9))
    return w.match('uzicme', '9bhv8b', [(340, 190), (668, 0), (1223, 0), (1223, 590), (338, 440)]).match('6flxht', '9bhv8b', [(0, 60), (200, 0), (235, 0), (352, 215), (350, 462), (0, 550)])
def floor2(root):
    img = wall2(root); save('f2_long', rows(cv2.resize(img, (round(22.55 * PPM), img.shape[0]))))
    w = quotes(root); o, m = crown(w.flat(), w.miss); f = lambda c, *q: cv2.fillPoly(o, [np.int32(q)], c)
    keep, k = o.copy(), ~m; f((242, 242, 240), (0, 45), (400, 45), (400, 427), (0, 427)); f((62, 140, 98), (0, 0), (400, 0), (400, 42), (0, 40)); f((190, 122, 156), (0, 398), (400, 396), (400, 427), (0, 427)); f((206, 140, 48), (292, 42), (400, 42), (400, 251), (222, 300)); o[k] = keep[k]; save('f2_quotes', even(o))      # what the open door of Room 3 hides
    w = poem(root); o, m = crown(w.flat(), w.miss); save('f2_poem', even(patch(o, m)))
    w = globe(root); o, m = crown(w.flat(), w.miss); o = even(patch(o, m)); P_ = lambda a, h: (round(a * 300), round((2.63 - h) * 300)); cv2.fillPoly(o, [np.int32([P_(1.1, 2.64), P_(4.5, 2.52), P_(4.68, 2.3), P_(4.91, 2.1), P_(4.91, 2.64)])], (72, 146, 74), cv2.LINE_AA); save('f2_globe', o)
    save('f2_e', even(warp(root, '1yx83h', [(525, 120), (711, 107), (739, 686), (485, 680)], .52, 1.42)))
    # behind the open toilet door: the triangle and the band carried on
    w = Wall(root, 1.29); q = lambda x, y: (x, y, 1.29 - (668 - x) / 492, T0 + (519 - y) / 492); w.joints('z1cwo1', [q(668, 519), q(668, 25), q(480, 519), q(480, 200)], [(480, 24), (668, 0), (668, 518), (480, 518)]).match('m27te1', 'z1cwo1', [(286, 72), (640, 77), (650, 673), (438, 674), (468, 236), (250, 240)])
    o, m = w.flat(), w.miss; keep, k = even(o), ~m; f = lambda c, *q: cv2.fillPoly(o, [np.int32(q)], c); o[:] = (236, 236, 234); X = lambda v: round(v * 300); f((184, 122, 156), (0, 380), (X(1.29), 380), (X(1.29), 427), (0, 427)); f((184, 122, 156), (X(.905), 60), (X(1.29), 380), (X(1.29), 427), (X(.62), 427)); k = cv2.erode(k.astype(np.uint8), np.ones((9, 9))) > 0; o[k] = keep[k]; save('f2_circle', o)
    save('f2_bubble', even(warp(root, '6flxht', [(466, 197), (616, 193), (616, 441), (466, 441)], .97, 1.42)))
if __name__ == '__main__':
    R = pathlib.Path(sys.argv[1]); floor3(R / 'vardi2'); floor2(R / 'vardi1')
