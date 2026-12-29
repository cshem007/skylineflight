"""The small things that make a room look used: paper, books, boxes, cables, tools, the drone club's gear, posters. All printed things share one picture (one draw call).
As in the scan's photos where they show it; the drone gear, the posters and the drawings are ours. No bags, no clothes, no names."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from kit import Place, Mat
from looks import ALL as M, FONT, heb, wood, arr, flat
from things import sub, cyl, rbox, ring
INK, HOT, BLUE, PAPER, GOLD, GREEN = (24, 27, 34), (255, 74, 28), (23, 70, 196), (246, 244, 238), (246, 190, 60), (34, 140, 96)
def F(px): return ImageFont.truetype(FONT, px)
def T(d, xy, s, px, fill, anchor='mm'): d.text(xy, heb(s), font=F(px), fill=fill, anchor=anchor)

# ---------- printed things ----------
def quad(d, x, y, r, c=INK, w=6, props=(HOT, HOT, INK, INK)):
    """A small drone from above."""
    for (sx, sy), pc in zip(((-1, -1), (1, -1), (-1, 1), (1, 1)), props): d.line((x, y, x + sx * r, y + sy * r), fill=c, width=w * 2); d.ellipse((x + sx * r - r * .62, y + sy * r - r * .62, x + sx * r + r * .62, y + sy * r + r * .62), outline=pc, width=w)
    d.rounded_rectangle((x - r * .34, y - r * .5, x + r * .34, y + r * .5), r * .12, fill=c); d.ellipse((x - r * .13, y - r * .62, x + r * .13, y - r * .36), fill=HOT)
def poster_parts(n=(520, 740)):
    im = Image.new('RGB', n, PAPER); d = ImageDraw.Draw(im); d.rectangle((0, 0, n[0], 130), fill=BLUE); T(d, (260, 66), 'חלקי הרחפן', 66, (255, 255, 255)); quad(d, 260, 390, 118, w=7)
    for (x0, y0), (x1, y1), t in (((142, 272), (90, 205), 'מנוע'), ((378, 272), (420, 200), 'מדחף'), ((260, 330), (260, 190), 'מצלמה'), ((260, 440), (250, 610), 'סוללה'), ((285, 400), (430, 590), 'בקר טיסה')): d.line((x0, y0, x1, y1 + (18 if y1 < y0 else -18)), fill=HOT, width=4); T(d, (x1, y1), t, 32, INK)
    d.rectangle((0, 668, n[0], n[1]), fill=INK); T(d, (260, 704), 'PARTS OF A DRONE', 30, (255, 255, 255)); return im
def poster_sticks(n=(520, 740)):
    im = Image.new('RGB', n, INK); d = ImageDraw.Draw(im); T(d, (260, 74), 'איך מטיסים?', 64, (255, 255, 255))
    for x, a, b, up, side in ((140, 'למעלה', 'למטה', 1, 'סיבוב'), (380, 'קדימה', 'אחורה', 1, 'הצידה')):
        d.ellipse((x - 92, 250, x + 92, 434), fill=(44, 50, 62)); d.ellipse((x - 34, 308, x + 34, 376), fill=HOT)
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)): cx, cy = x + dx * 70, 342 + dy * 70; px, py = -dy, dx; d.polygon([(cx + dx * 14, cy + dy * 14), (cx + px * 12, cy + py * 12), (cx - px * 12, cy - py * 12)], fill=(255, 255, 255))
        T(d, (x, 218), a, 32, GOLD); T(d, (x, 466), b, 32, GOLD); T(d, (x, 520), side, 32, (150, 176, 240))
    d.rounded_rectangle((60, 580, 460, 690), 18, fill=HOT); T(d, (260, 618), 'תנועות קטנות', 42, (255, 255, 255)); T(d, (260, 662), 'SMALL MOVES', 24, (255, 255, 255)); return im
def poster_check(n=(520, 740)):
    im = Image.new('RGB', n, GOLD); d = ImageDraw.Draw(im); T(d, (260, 80), 'לפני שממריאים', 58, INK)
    for i, t in enumerate(('סוללה טעונה', 'מדחפים שלמים', 'האזור פנוי', 'משקפיים מחוברים')): y = 190 + i * 112; d.rounded_rectangle((36, y - 42, 484, y + 42), 14, fill=PAPER); T(d, (386, y), t, 38, INK, 'rm'); d.rounded_rectangle((406, y - 26, 458, y + 26), 8, outline=INK, width=5); d.line((416, y, 428, y + 14, 450, y - 16), fill=GREEN, width=9)
    T(d, (260, 676), 'CHECK, THEN FLY', 34, INK); return im
def poster_race(n=(520, 740)):
    im = Image.new('RGB', n, HOT); d = ImageDraw.Draw(im)
    for i in range(6): r = 300 - i * 46; d.ellipse((260 - r, 330 - r, 260 + r, 330 + r), outline=(255, 255 - i * 8, 255 - i * 14) if i % 2 == 0 else INK, width=20 - i * 2)
    quad(d, 260, 330, 40, (255, 255, 255), 5, ((255, 255, 255),) * 4); d.rectangle((0, 610, n[0], n[1]), fill=INK); T(d, (260, 652), 'מועדון הרחפנים', 52, (255, 255, 255)); T(d, (260, 706), 'DRONE CLUB', 28, HOT); return im
def drawing(k, n=(300, 212)):
    """A child's drawing with felt pens."""
    r = np.random.default_rng(60 + k); im = Image.new('RGB', n, (252, 251, 246)); d = ImageDraw.Draw(im); C = [(226, 60, 50), (40, 110, 210), (250, 180, 30), (50, 160, 80), (150, 80, 180), (30, 30, 40)]; w = lambda P, c, t=5: d.line([(x + r.uniform(-2, 2), y + r.uniform(-2, 2)) for x, y in P], fill=c, width=t, joint='curve')
    if k % 4 == 0:
        for x in range(0, 300, 9): d.line((x, 170 + r.uniform(-6, 4), x + 5, 212), fill=C[3], width=5)
        d.rectangle((90, 90, 200, 172), fill=(255, 226, 170), outline=C[0], width=5); w([(80, 92), (145, 40), (210, 92)], C[0], 8); d.rectangle((130, 125, 158, 172), fill=C[1]); d.ellipse((240, 14, 282, 56), fill=C[2])
    elif k % 4 == 1: quad(d, 150, 92, 44, C[1], 4, (C[0], C[3], C[2], C[4])); w([(20, 180), (90, 160), (160, 184), (280, 158)], C[3], 9); T(d, (150, 196), 'הרחפן שלי', 24, C[5])
    elif k % 4 == 2:
        for i in range(7): x, y, q = r.uniform(30, 270), r.uniform(30, 180), r.uniform(14, 34); [d.ellipse((x + q * math.cos(a) - q * .5, y + q * math.sin(a) - q * .5, x + q * math.cos(a) + q * .5, y + q * math.sin(a) + q * .5), fill=C[i % 5]) for a in np.arange(6) * 1.047]; d.ellipse((x - q * .5, y - q * .5, x + q * .5, y + q * .5), fill=C[(i + 2) % 5])
    else:
        d.rectangle((0, 0, 300, 212), fill=(22, 30, 80)); [d.ellipse((x, y, x + 4, y + 4), fill=(255, 250, 210)) for x, y in r.uniform((0, 0), (296, 200), (40, 2))]; d.ellipse((170, 40, 250, 120), fill=C[2]); d.ellipse((150, 74, 270, 90), outline=(250, 230, 180), width=5); d.ellipse((50, 110, 100, 160), fill=C[0])
    return im
def sheet(k, n=(150, 212)):
    """Printed or written paper: grey lines, never readable."""
    r = np.random.default_rng(90 + k); im = Image.new('RGB', n, (250, 250, 247)); d = ImageDraw.Draw(im); ink = (60, 64, 76) if k % 2 == 0 else (40, 70, 170); y = 16
    if k % 3 == 0: d.rectangle((14, 14, 136, 26), fill=ink); y = 40
    if k % 3 == 1: d.rectangle((16, 118, 134, 190), fill=(214, 224, 240)); d.line([(20 + i * 10, 180 - (i * 5 + r.uniform(-8, 8))) for i in range(12)], fill=HOT, width=3)
    while y < (108 if k % 3 == 1 else 196): x = 136; [d.line((x - q, y, x, y), fill=ink, width=2) or (x := x - q - 5) for q in r.uniform(8, 26, 6) if x - q > 14]; y += 10
    return im
def cover(k, n=(150, 212)):
    c = (BLUE, (196, 60, 50), GREEN, GOLD, (110, 70, 160), (30, 34, 44))[k % 6]; im = Image.new('RGB', n, c); d = ImageDraw.Draw(im); d.rectangle((14, 30, 136, 78), fill=PAPER); d.line((26, 46, 124, 46), fill=c, width=5); d.line((46, 62, 124, 62), fill=c, width=3); d.ellipse((45, 110, 105, 170), outline=PAPER, width=6); d.rectangle((0, 0, 7, 212), fill=tuple(v // 2 for v in c)); return im
def box_side(k, n=(260, 200)):
    r = np.random.default_rng(k); im = arr(np.full((n[1], n[0], 3), (196, 152, 98), float) + r.normal(0, 4, (n[1], 1, 1)) + r.normal(0, 3, (n[1], n[0], 1))); d = ImageDraw.Draw(im); d.rectangle((0, 84, n[0], 116), fill=(214, 178, 124)); d.rectangle((26, 22, 96, 66), fill=(240, 238, 230)); [d.line((34, y, 88 - y % 3 * 9, y), fill=(60, 60, 64), width=3) for y in (32, 42, 52)]
    for x in (190, 218): d.polygon([(x, 30), (x + 10, 44), (x + 4, 44), (x + 4, 64), (x - 4, 64), (x - 4, 44), (x - 10, 44)], fill=(60, 44, 30))
    return im
PR = {}
def _atlas(W=2120, H=1420):
    im = Image.new('RGB', (W, H), (250, 250, 247)); x = y = h = 0
    items = [('parts', poster_parts()), ('sticks', poster_sticks()), ('check', poster_check())] + [(f'draw{k}', drawing(k)) for k in range(4)] + [('race', poster_race())] + [(f'draw{k}', drawing(k)) for k in range(4, 8)] + [(f'box{k}', box_side(k)) for k in range(3)] + [(f'sheet{k}', sheet(k)) for k in range(6)] + [(f'cover{k}', cover(k)) for k in range(6)]
    items.sort(key=lambda i: -i[1].height)
    for n, q in items:
        if x + q.width + 8 > W: x = 0; y += h + 8; h = 0
        assert y + q.height <= H, n; im.paste(q, (x, y)); PR[n] = ((x + 1) / W, (y + 1) / H, (x + q.width - 1) / W, (y + q.height - 1) / H, q.width / q.height); x += q.width + 8; h = max(h, q.height)
    return im
M['prints'] = Mat('prints', _atlas(), jpg=90, gloss=.12)
def printed(p, name, w, h=None, c=(0, 0, 0), lie=False, turn=0.0, cuts=1):
    """A printed sheet: standing on a wall (facing +z), or lying on a table."""
    x0, y0, x1, y1, a = PR[name]; h = h or w / a; q = sub(p, c[0], c[2], turn, c[1]); o = q.pt((-w / 2, 0 if lie else -h / 2, h / 2 if lie else 0)); u = q.R @ np.array([1., 0, 0]); v = q.R @ (np.array([0, 0, -1.]) if lie else np.array([0, 1., 0]))
    q.g.grid(M['prints'], o, u, v, np.linspace(0, w, cuts + 1), np.linspace(0, h, cuts + 1), solid=False, uvf=lambda s, t: (x0 + (x1 - x0) * s / w, y1 - (y1 - y0) * t / h))
def poster(p, name, w=.6, tape=True):
    h = w / PR[name][4]; printed(p, name, w, c=(0, 0, .006), cuts=2)
    if tape: [p.box(M['tag2'], (x, y, .008), (.05, .02, .002)) for x in (-w / 2 + .03, w / 2 - .03) for y in (h / 2 - .01, -h / 2 + .01)]
def pinned(p, w, h, seed, n=None, kinds=None):
    """Papers pinned to a board of w x h (its middle at p), a little crooked, never on top of each other."""
    r = np.random.default_rng(seed); kinds = kinds or [f'draw{k}' for k in range(8)] + [f'sheet{k}' for k in range(6)]; cw = .30; nx = max(1, int(w / .34)); ny = max(1, int(h / .32)); order = r.permutation(len(kinds)); k = 0
    for j in range(ny):
        for i in range(nx):
            if n and k >= n: return
            if r.random() < .14: continue
            nm = kinds[order[k % len(kinds)]]; k += 1; land = PR[nm][4] > 1; ww = .27 if land else .17; x = -w / 2 + w * (i + .5) / nx + r.uniform(-.015, .015); y = -h / 2 + h * (j + .5) / ny + r.uniform(-.012, .012); hh = ww / PR[nm][4]
            q = p.at_z(x, y, .004 + .0006 * k); printed(q, nm, ww); q.box(M[('red', 's_elec_y', 'blue', 'green_box')[k % 4]], (0, hh / 2 - .012, .006), (.014, .014, .01))

# ---------- what computers show ----------
def shot(k, n=(320, 184)):
    """0 a program, 1 blocks, 2 a video of a flight, 3 a table with a graph."""
    r = np.random.default_rng(40 + k); im = Image.new('RGB', n, ((24, 28, 38), (244, 246, 250), (120, 176, 220), (250, 250, 250))[k]); d = ImageDraw.Draw(im)
    if k == 0:
        d.rectangle((0, 0, 46, 184), fill=(34, 40, 54)); d.rectangle((0, 0, 320, 13), fill=(48, 56, 74))
        for i in range(14):
            x = 56 + 12 * int(r.integers(0, 4)); y = 22 + i * 11
            for w in r.integers(10, 52, int(r.integers(1, 5))): d.rectangle((x, y, x + w, y + 4), fill=[(250, 130, 90), (120, 190, 250), (170, 220, 130), (220, 222, 230), (244, 200, 100)][r.integers(5)]); x += int(w) + 6
    elif k == 1:
        d.rectangle((0, 0, 320, 16), fill=BLUE); d.rectangle((0, 16, 60, 184), fill=(226, 231, 242)); [d.rounded_rectangle((8, 26 + i * 25, 52, 43 + i * 25), 5, fill=c) for i, c in enumerate((HOT, GOLD, GREEN, (110, 70, 170), BLUE, (40, 160, 190)))]; [d.rounded_rectangle((84 + o, 30 + i * 21, 84 + o + w, 49 + i * 21), 5, fill=c) for i, (o, w, c) in enumerate(((0, 104, GOLD), (0, 130, HOT), (0, 92, BLUE), (14, 104, HOT), (14, 80, GREEN), (0, 120, HOT)))]
    elif k == 2:
        d.rectangle((0, 100, 320, 184), fill=(96, 140, 76)); d.polygon([(130, 100), (190, 100), (300, 184), (20, 184)], fill=(176, 170, 158)); d.rectangle((210, 48, 300, 104), fill=(226, 214, 196)); [d.rectangle((220 + i * 20, 58, 230 + i * 20, 72), fill=(70, 100, 130)) for i in range(4)]; d.ellipse((110, 40, 200, 130), outline=HOT, width=8); d.line((160, 76, 160, 92), fill=(255, 255, 255), width=2); d.line((152, 84, 168, 84), fill=(255, 255, 255), width=2); d.rectangle((0, 172, 320, 184), fill=(20, 20, 24)); d.rectangle((8, 177, 150, 179), fill=HOT)
    else:
        d.rectangle((0, 0, 320, 20), fill=GREEN); [d.line((0, y, 150, y), fill=(208, 212, 216)) for y in range(20, 184, 12)]; [d.line((x, 20, x, 184), fill=(208, 212, 216)) for x in (30, 70, 110, 150)]; [d.rectangle((36 + 40 * int(j), 24 + 12 * i, 36 + 40 * int(j) + int(r.integers(10, 26)), 28 + 12 * i), fill=(90, 96, 110)) for i in range(13) for j in range(3)]; [d.rectangle((174 + i * 22, 160 - h, 188 + i * 22, 160), fill=BLUE if i % 2 else HOT) for i, h in enumerate((40, 66, 52, 96, 80, 110))]; d.line((166, 160, 308, 160), fill=INK, width=2)
    return im
for k in range(4): M[f'on{3 + k}'] = Mat(f'on{3 + k}', shot(k), glow=.95, jpg=88); M[f'on{3 + k}'].gloss = .45
# ---------- on tables ----------
import courses
BUSY = [(courses.f2(*q[:2]) if f is courses.f2 else q[:2], .85) for T_ in (courses.SORT, courses.BUILD, courses.CODE, courses.BENCH, courses.SHOT) for f, Q in T_.values() for q in Q]
def free(p): return all(math.hypot(p.o[0] - x, p.o[2] - z) > r for (x, z), r in BUSY)
def used(p, k, w=1.2):
    """What a lesson leaves on a table (p = middle of the table top). Tables that a mission needs stay empty."""
    if not free(p): return
    a, b = sub(p, -w * .27, .02), sub(p, w * .27, .0); k = k % 8
    if k == 0: papers(a, 11, 3); cup(sub(b, .1, -.14), 2); printed(b, 'cover0', .2, .28, (-.05, .004, .04), True, .2); b.box(M['blue'], (-.05, .002, .04), (.01, .003, .01))
    elif k == 1: laptop(sub(a, 0, 0, .12), 'on4'); papers(b, 5, 2); bottle(sub(b, .16, -.16))
    elif k == 2: stack(sub(b, .04, -.04, .15), 7, 6); [printed(a, f'draw{1 if i else 3}', .28, None, (.02 * i, .002 + .0015 * i, .03 * i), True, .25 - .4 * i) for i in range(2)]
    elif k == 3: papers(b, 8, 4, .2); cup(sub(a, -.1, -.1), 5, 'blue_lip'); [a.tube(M[c], [(-.02 + .03 * i, .005, .02 * i), (.12 + .02 * i, .005, .08 + .03 * i)], .0045, 4) for i, c in enumerate(('red', 's_elec_y', 'green_box', 'blue'))]
    elif k == 4: laptop(sub(b, 0, .02, -.1), 'on3', 1.95); headset(sub(a, .02, .02, .5)); papers(sub(a, .2, .08), 21, 1)
    elif k == 5: row_books(sub(b, .05, -.16), .3, 4, .24, .17); papers(a, 31, 2); bottle(sub(a, -.2, -.1), 'green_box')
    elif k == 6: rbox(sub(a, 0, .06, .3), 'purple', (0, .025, 0), (.21, .05, .08), .02); papers(a, 41, 2, .12); printed(b, 'cover3', .19, .27, (0, .006, 0), True, -.3); sub(b, 0, 0, -.3).box(M['white'], (0, .003, 0), (.188, .005, .268))
    else: stack(sub(a, 0, -.05, -.2), 12, 4); printed(b, 'draw2', .28, None, (0, .002, 0), True, .1); cup(sub(b, .2, -.15), 9)
def painting(p, k, w=1.4):
    """The same for the art room: drawings, jars, a tray of paints, wood scraps."""
    if not free(p): return
    r = np.random.default_rng(k); [printed(p, f'draw{r.integers(8)}', .3, None, (x + r.uniform(-.04, .04), .002 + .001 * i, r.uniform(-.1, .14)), True, r.uniform(-.4, .4)) for i, x in enumerate(np.linspace(-w * .33, w * .33, 3))]
    if k % 3 == 0: tray(sub(p, .1, -.2, .1), .32, .2, .09, 'blue_lip', k); cup(sub(p, -.3, -.24), k)
    elif k % 3 == 1: [cyl(p, M[c], (-.2 + .075 * i, 0, -.24 + .02 * (i % 2)), .03, .07, 10, top=M['white_metal']) for i, c in enumerate(('red', 'blue', 's_elec_y', 'green_box', 'white_metal', 'black'))]; cup(sub(p, .42, -.2), k, 'pipe')
    else: wood_model(sub(p, .25, -.18, .3), k // 3); [p.box(M['plywood'], (-.3 + .07 * i, .008, -.22 + .03 * (i % 2)), (.05, .016, .12)) for i in range(4)]
def papers(p, seed, n=3, spread=.22, kinds=('sheet0', 'sheet1', 'sheet2', 'sheet3', 'sheet4', 'sheet5')):
    r = np.random.default_rng(seed); [printed(p, kinds[r.integers(len(kinds))], .21, .297, (r.uniform(-spread, spread), .002 + .0012 * i, r.uniform(-spread, spread) * .5), True, r.uniform(-.6, .6)) for i in range(n)]
def stack(p, seed, n=6, w=.22, d=.3):
    """Books or folders lying on top of each other, a cover on the top one."""
    r = np.random.default_rng(seed); y = 0; cols = ('blue', 'red', 'green_box', 'orange_box', 'navy', 'purple', 'white_metal')
    for i in range(n): h = r.uniform(.012, .035); t = r.uniform(-.12, .12); q = sub(p, r.uniform(-.01, .01), 0, t, y); q.box(M[cols[r.integers(len(cols))]], (0, h / 2, 0), (w, h, d)); q.box(M['white'], (.006, h / 2, 0), (w - .006, h * .7, d - .01 + .004)); y += h
    printed(sub(p, 0, 0, t, y + .001), f'cover{seed % 6}', w, d, (0, 0, 0), True); return y
def row_books(p, w, seed, h=.26, d=.18):
    """Books standing in a row."""
    r = np.random.default_rng(seed); x = -w / 2; cols = ('blue', 'red', 'green_box', 'orange_box', 'navy', 'purple', 'cream', 'paleblue', 'white_metal', 'brownmetal')
    while x < w / 2 - .05: b = r.uniform(.014, .045); hh = h * r.uniform(.72, 1); p.box(M[cols[r.integers(len(cols))]], (x + b / 2, hh / 2, 0), (b * .94, hh, d * r.uniform(.8, 1)), tilt=0); x += b + (.05 if r.random() < .08 else 0)
def cup(p, seed=0, mat='white_metal'):
    r = np.random.default_rng(seed); cyl(p, M[mat], (0, 0, 0), .036, .1, 12, top=M['dark'], r2=.04)
    for i in range(6): a, t = i * 1.05, r.uniform(.04, .09); p.tube(M[('red', 'blue', 'green_box', 's_elec_y', 'black', 'purple')[i]], [(.02 * math.cos(a), .02, .02 * math.sin(a)), (.02 * math.cos(a) + t * .4 * math.cos(a), .15 + t, .02 * math.sin(a) + t * .4 * math.sin(a))], .0038, 4)
def bottle(p, mat='blue_lip'): cyl(p, M[mat], (0, 0, 0), .034, .16, 12); cyl(p, M[mat], (0, .16, 0), .034, .03, 12, r2=.016); cyl(p, M['white_metal'], (0, .19, 0), .018, .025, 10)
def laptop(p, on='on3', open=1.9):
    p.box(M['cart_grey'], (0, .009, 0), (.34, .018, .235)); p.panel(M['keys'], (0, .0186, -.035), .3, .1, lie=True); a = open - math.pi / 2; q = lambda y, z: (y * math.cos(a) , -.117 - y * math.sin(a)); y, z = q(.115, 0); p.box(M['cart_grey'], (0, .018 + y, z), (.34, .23, .008), tilt=-a); o = p.pt((-.16, .018 + .008 * math.cos(a), -.117 - .008 * math.sin(a) + .0055)); up = p.R @ np.array([0, math.cos(a), -math.sin(a)]); p.g.grid(M[on], o, p.R @ np.array([1., 0, 0]), up, [0, .32], [0, .21], fit=True, solid=False)
def headset(p, mat='black'):
    a = np.linspace(.0, math.pi, 9); p.tube(M[mat], [(.085 * math.cos(t), .03 + .10 * math.sin(t) * .25, -.09 * math.sin(t)) for t in a], .009, 6); [rbox(p, mat, (x, .034, .0), (.035, .068, .075), .03) for x in (-.088, .088)]
def cables(p, w, seed, h=.72):
    """What hangs behind and below computer desks."""
    r = np.random.default_rng(seed); x = -w / 2
    while x < w / 2: a, b, s = x, x + r.uniform(.25, .7), r.uniform(.12, .4); p.tube(M['black' if r.random() < .75 else 'white_metal'], [(a, h, .07), (a + .03, h - s * .7, .06), ((a + b) / 2, h - s, .05), (b - .03, h - s * .7, .06), (b, h, .07)], .0045, 4, caps=False); x += r.uniform(.2, .45)
    p.box(M['white_metal'], (0, .3, .02), (w * .9, .07, .035)); [p.box(M['grey'], (-w * .42 + i * .6, .3, .039), (.05, .05, .004)) for i in range(int(w * .84 / .6) + 1)]
# ---------- the drone club's gear ----------
def drone(p, body='black', prop='hot', r=.062, y=0.0):
    """A small ducted trainer on a table."""
    p = sub(p, 0, 0, 0, y); rbox(p, body, (0, .022, 0), (.05, .024, .085), .012); rbox(p, 'hot', (0, .043, -.018), (.026, .02, .03), .008); cyl_ = lambda x, z: (ring(p, body, (x, .022, z), .045, .0055, 14, 5), cyl(p, M['steel'], (x, .012, z), .009, .014, 8), [p.box(M[prop], (x, .027, z), (.074, .003, .011)), p.box(M[body], (x, .014, z), (.09, .004, .008))])
    [cyl_(sx * r, sz * r) for sx in (-1, 1) for sz in (-1, 1)]; p.box(M['s_elec_y'], (0, .008, .01), (.03, .012, .06))
def radio(p):
    """Radio controller with two sticks and an antenna."""
    rbox(p, 'black', (0, .024, 0), (.17, .04, .13), .03); [cyl(p, M['chair'], (x, .044, -.01), .026, .004, 14) or cyl(p, M['steel'], (x, .046, -.01), .004, .022, 6) or cyl(p, M['hot'], (x, .066, -.01), .008, .005, 8) for x in (-.045, .045)]; p.panel(M['screen_off'], (0, .0447, .04), .06, .03, lie=True); p.tube(M['black'], [(.0, .03, -.06), (.0, .05, -.1), (.02, .17, -.13)], .006, 5)
def goggles(p): rbox(p, 'black', (0, .05, 0), (.18, .1, .1), .03, 4); p.box(M['screen_off'], (0, .055, .051), (.13, .05, .003)); a = np.linspace(0, math.pi, 9); p.tube(M['hot'], [(.092 * math.cos(t), .045, -.04 - .13 * math.sin(t)) for t in a], .012, 5); [p.tube(M['black'], [(x, .09, 0), (x * 1.3, .17, -.01)], .005, 5) for x in (-.06, .06)]
def batteries(p, n=5): [rbox(p, 's_elec_y' if i % 2 else 'hot', (-.05 * n / 2 + i * .05, .017, .01 * (i % 2)), (.03, .034, .07), .005, 2) for i in range(n)]
def charge_hub(p): rbox(p, 'rack', (0, .03, 0), (.2, .06, .12), .012); p.panel(M['on6'], (0, .0605, -.01), .1, .05, lie=True); [p.tube(M['red' if i % 2 else 'black'], [(-.06 + i * .04, .03, .06), (-.07 + i * .045, .012, .12), (-.05 + i * .03, .012, .17)], .003, 4) for i in range(4)]
def toolbox(p): rbox(p, 'red', (0, .08, 0), (.36, .16, .18), .012, 2); p.box(M['black'], (0, .165, 0), (.365, .012, .185)); p.tube(M['black'], [(-.09, .17, 0), (-.08, .215, 0), (.08, .215, 0), (.09, .17, 0)], .009, 5); [p.box(M['steel'], (x, .15, .092), (.04, .04, .006)) for x in (-.11, .11)]
def mat_(p, w=.6, d=.4, mat='green_box'): p.box(M[mat], (0, .0015, 0), (w, .003, d)); [p.box(M['white_metal'], (x, .0033, 0), (.0015, .0004, d - .03)) for x in np.linspace(-w / 2 + .05, w / 2 - .05, 9)]; [p.box(M['white_metal'], (0, .0033, z), (w - .03, .0004, .0015)) for z in np.linspace(-d / 2 + .05, d / 2 - .05, 6)]
def iron_solder(p): rbox(p, 'blue', (0, .04, 0), (.1, .08, .12), .012, 2); ring(p, 'steel', (.1, .05, .02), .022, .003, 10, 4); p.tube(M['blue_lip'], [(.1, .04, .05), (.12, .11, -.03)], .008, 6); p.tube(M['black'], [(.05, .03, .05), (.1, .008, .13), (.16, .02, .08), (.12, .11, -.03)], .004, 4)
# ---------- boxes, shelves, the art room ----------
def carton2(p, w=.45, h=.34, d=.35, k=0, open=False, solid=True):
    n = f'box{k % 3}'; p.box(M['carton'], (0, h / 2, 0), (w - .002, h, d - .002), solid=solid); printed(p, n, w, h, (0, h / 2, d / 2 + .0005)); printed(p, n, d, h, (w / 2 + .0005, h / 2, 0), turn=math.pi / 2); printed(p, n, d, h, (-w / 2 - .0005, h / 2, 0), turn=-math.pi / 2)
    if open: p.box(M['dark'], (0, h + .0005, 0), (w - .02, .001, d - .02)); [p.box(M['carton'], (0, h + .05, sg * (d / 2 + .05)), (w, .004, .14), tilt=sg * .8) for sg in (1, -1)]; [p.box(M['carton'], (sg * (w / 2 + .01), h + .06, 0), (.005, .13, d - .02)) for sg in (1, -1)]
    else: p.box(M['sand'], (0, h + .001, 0), (.05, .002, d))
def tray(p, w=.38, d=.28, h=.16, mat='crate', seed=0):
    """Open plastic crate with things in it."""
    m = M[mat]; [p.box(m, (0, h / 2, z), (w, h, .008)) for z in (-d / 2, d / 2)]; [p.box(m, (x, h / 2, 0), (.008, h, d)) for x in (-w / 2, w / 2)]; p.box(m, (0, .005, 0), (w, .01, d)); [p.box(M['dark'], (-w / 2 + w * (i + 1) / 7, h * .5, d / 2 + .0045), (.022, h * .45, .001)) for i in range(6)]; r = np.random.default_rng(seed)
    for i in range(7): c = ('red', 'blue', 'green_box', 'orange_box', 'purple', 'pink', 's_elec_y', 'white_metal')[r.integers(8)]; x, z = r.uniform(-w / 2 + .06, w / 2 - .06), r.uniform(-d / 2 + .05, d / 2 - .05); cyl(p, M[c], (x, .02, z), .026, r.uniform(.8, 1.35) * h, 8, r2=.02) if i % 2 else rbox(sub(p, x, z, r.uniform(0, 3)), c, (0, h * .5, 0), (.1, h * r.uniform(.8, 1.3), .05), .01, 1)
def rolls(p, w, d, seed, n=7):
    r = np.random.default_rng(seed); [p.tube(M[('white', 'sand', 'white', 'paleblue', 'pink')[r.integers(5)]], [(x, .035 + .055 * (i % 2), -d / 2 + .01), (x + .01, .035 + .055 * (i % 2), d / 2 + r.uniform(0, .05))], .032, 8) for i, x in enumerate(np.linspace(-w / 2 + .05, w / 2 - .05, n))]
def flats(p, w, d, seed, n=9):
    """A pile of large sheets."""
    r = np.random.default_rng(seed); y = 0
    for i in range(n): h = r.uniform(.004, .012); sub(p, r.uniform(-.01, .01), r.uniform(-.01, .02), r.uniform(-.03, .03), y).box(M[('white', 'cream', 'white', 'paleblue', 'carton', 'pink', 'white')[r.integers(7)]], (0, h / 2, 0), (w * r.uniform(.85, .98), h, d * r.uniform(.85, .98))); y += h
def rack_shelf(p, w, h, d, mat='white_metal', n=5, seed=1, holes=True):
    """Steel shelving, each board loaded with something that belongs in an art store."""
    r = np.random.default_rng(seed)
    for x in (-w / 2 + .02, w / 2 - .02):
        for z in (.02, d - .02): p.box(M[mat], (x, h / 2, z), (.036, h, .036)); [p.box(M['dark'], (x, y, z + .0185), (.01, .02, .001)) for y in np.arange(.1, h - .05, .11)] if holes and z > .1 else None
    gap = (h - .16) / (n - 1); kinds = r.permutation([0, 1, 2, 3, 4, 5, 6])
    for i in range(n):
        y = .12 + gap * i; p.box(M[mat], (0, y, d / 2), (w, .024, d)); q = sub(p, 0, d / 2, 0, y + .012); a = min(gap - .05, .34); k = kinds[i % 7] if i < n - 1 else 7
        if k == 0: [carton2(sub(q, x, 0, r.uniform(-.05, .05)), w * .42, min(a, .28), d * .8, int(r.integers(3)), solid=False) for x in (-w * .24, w * .23)]
        elif k == 1: rolls(q, w - .1, d, seed + i, max(4, int(w / .11)))
        elif k == 2: flats(q, w - .12, d - .04, seed + i, 12); flats(sub(q, .02, 0, 0, .1), w * .5, d * .7, seed + i + 9, 5)
        elif k == 3: tray(sub(q, -w * .24, 0), w * .42, d * .8, min(a * .6, .17), 'crate', seed + i); tray(sub(q, w * .23, 0), w * .42, d * .8, min(a * .6, .17), 'blue_lip', seed + i + 1)
        elif k == 4: row_books(sub(q, -w * .1, .02), w * .62, seed + i, min(a, .27), d * .55); stack(sub(q, w * .32, 0), seed + i, 5, .2, .27)
        elif k == 5: [cyl(q, M[c], (x, 0, z), .038, .13, 12, top=M['white_metal']) for x, z, c in zip(np.linspace(-w / 2 + .09, w / 2 - .09, 9), [.05, -.06] * 5, ('red', 'blue', 's_elec_y', 'green_box', 'white_metal', 'orange_box', 'purple', 'black', 'pink'))]
        elif k == 6: tray(sub(q, -w * .22, 0), w * .44, d * .8, min(a * .7, .2), 'cart_grey', seed + i); flats(sub(q, w * .24, 0), w * .4, d * .8, seed + i, 8)
        else: carton2(sub(q, -w * .22, 0, .1), w * .44, .22, d * .85, 1, True, solid=False); tray(sub(q, w * .24, .0, -.08), w * .4, d * .75, .16, 'cream', seed + i)
    p.solid((0, h / 2 + .06, d / 2), (w, h + .14, d))
def clay(p, w, seed, n=6):
    """Names and little animals of coloured clay on squares of paper, as they stand on the pale blue cupboards."""
    r = np.random.default_rng(seed); C = ('red', 'blue', 'purple', 'pink', 'green_box', 'orange_box', 's_elec_y', 'teal'); xs = np.linspace(-w / 2 + .06, w / 2 - .06, n)
    for i, x in enumerate(xs):
        q = sub(p, x + r.uniform(-.015, .015), r.uniform(-.06, .06), r.uniform(-.4, .4)); c, e = (C[k] for k in r.choice(8, 2, False)); q.box(M[('pink_paper', 'green_paper', 'sand')[r.integers(3)]], (0, .001, 0), (.11, .002, .13)); k = r.integers(4)
        if k == 0: rbox(q, c, (0, .022, 0), (.035, .026, .06), .012, 2); cyl(q, M[c], (0, .03, -.03), .014, .026, 8, r2=.009); [q.tube(M[e], [(sx * .016, .0, z), (sx * .012, .02, z)], .006, 5) for sx in (-1, 1) for z in (-.02, .02)]
        elif k == 1: ring(q, c, (-.02, .008, 0), .02, .006, 10, 5); q.tube(M[c], [(.012, .008, -.02), (.02, .008, .02), (.034, .008, -.01), (.044, .008, .022)], .006, 5); ring(q, e, (0, .008, .045), .012, .005, 8, 5)
        elif k == 2: cyl(q, M[c], (0, 0, 0), .022, .035, 9, r2=.014); cyl(q, M[e], (0, .035, 0), .015, .024, 9, r2=.006); q.tube(M[e], [(-.03, .03, 0), (0, .024, 0), (.03, .034, 0)], .005, 5)
        else: q.tube(M[c], [(.03 * math.cos(t) * (1 - t / 9), .007 + t * .003, .03 * math.sin(t) * (1 - t / 9)) for t in np.linspace(0, 7, 15)], .007, 5)
def wood_model(p, k):
    """The pupils' plywood models: a snail of layers, a house, a bridge."""
    m, e = 'plywood', 'ply_edge'
    if k % 3 == 0: [p.box(M[m if i % 2 else e], (0, .012 + i * .0205, 0), (.30 - .03 * abs(i - 4) ** 1.2 * .5, .02, .16)) for i in range(9)]; p.box(M[m], (0, .19, 0), (.13, .012, .13)); [p.box(M[e], (0, .19 + .05, s * .06), (.13, .09, .008)) for s in (-1, 1)]
    elif k % 3 == 1: [p.box(M[e if i % 2 else m], (x, .1, 0), (.012, .2 - abs(i - 4) * .018, .15)) for i, x in enumerate(np.linspace(-.12, .12, 9))]; p.box(M[m], (0, .01, 0), (.3, .02, .17))
    else: p.box(M[m], (0, .13, 0), (.42, .018, .12)); [p.box(M[e], (x, .062, 0), (.016, .124, .12)) for x in (-.19, -.07, .07, .19)]; p.box(M[m], (.12, .18, 0), (.12, .09, .1)); p.box(M['dark'], (.12, .18, .0505), (.05, .05, .001))
def iron(p):
    """The steam iron on the hall table."""
    V = [(-.05, 0, .12), (.05, 0, .12), (.055, 0, 0), (0, 0, -.14), (-.055, 0, 0), (-.045, .05, .11), (.045, .05, .11), (.045, .055, 0), (0, .045, -.1), (-.045, .055, 0)]; p.g.tris(M['white_metal'], p.pt(V), [f for i in range(5) for f in ((i, i + 5, (i + 1) % 5), ((i + 1) % 5, i + 5, (i + 1) % 5 + 5))] + [(5, 9, 8), (5, 8, 7), (5, 7, 6)], smooth=False); p.tube(M['navy'], [(0, .05, -.07), (0, .115, -.04), (0, .12, .07), (0, .06, .1)], .016, 7); p.tube(M['pipe'], [(0, .08, .11), (.05, .03, .2), (.2, .012, .18), (.28, .012, .05)], .008, 5); rbox(sub(p, .3, .05), 'navy', (0, .07, 0), (.2, .14, .28), .04)
def trunk(p, w): p.box(M['white_metal'], (0, 0, .015), (w, .05, .03))
for n, c in dict(hot=(255, 74, 28), tag2=(236, 226, 190), pink_paper=(246, 196, 204), green_paper=(206, 226, 130), plywood=(206, 150, 88), ply_edge=(150, 78, 38), lens=(70, 92, 140)).items(): flat(n, c)
