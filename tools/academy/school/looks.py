"""Materials. Colours are read off the scan photos; patterns are drawn here."""
import math, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, features
from kit import Mat
R = np.random.default_rng(7)
def arr(a): return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))
def cloth(base, amp=6, n=256, blur=0.0):
    a = np.full((n, n, 3), base, float) + R.normal(0, amp, (n, n, 1)); im = arr(a); return im.filter(ImageFilter.GaussianBlur(blur)) if blur else im
def tiles(base, grout, nx, ny, n=512, line=2, vary=4, speck=3, bond=0):
    a = np.zeros((n, n, 3)); w, h = n // nx, n // ny
    mott = np.asarray(arr(np.full((n, n, 3), 128.) + R.normal(0, 60, (n, n, 1))).filter(ImageFilter.GaussianBlur(9)), float) - 128
    for j in range(ny):
        for i in range(nx): a[j * h:(j + 1) * h, i * w:(i + 1) * w] = np.array(base) + R.normal(0, vary)
    a += mott * .9 + R.normal(0, speck, (n, n, 1))
    for j in range(ny): a[j * h:j * h + line] = grout
    for i in range(nx): a[:, i * w:i * w + line] = grout
    return arr(a)
def wood(a=(196, 122, 58), b=(150, 84, 34), n=256):
    y = np.linspace(0, 9 * math.pi, n)[:, None] + np.cumsum(R.normal(0, .02, (n, n)), 1); t = (np.sin(y) * .5 + .5)[..., None] * .6 + R.random((n, 1, 1)) * .3
    return arr(np.array(a) * (1 - t) + np.array(b) * t).filter(ImageFilter.GaussianBlur(.7))
def folds(base, dark, n=256, k=9):
    x = np.linspace(0, k * 2 * math.pi, n); s = (np.sin(x + .8 * np.sin(x * .37)) * .5 + .5) ** 1.2; return arr((np.array(base) * s[None, :, None] + np.array(dark) * (1 - s[None, :, None])) * np.ones((n, 1, 1)) + R.normal(0, 3, (n, n, 1)))
def outside(n=512):
    """Bright, out-of-focus garden behind the windows."""
    y = np.linspace(0, 1, n)[:, None, None]; sky = np.array([196, 222, 244]) * (1 - y) + np.array([235, 240, 240]) * y; g = arr(R.normal(128, 90, (n // 8, n // 8, 1)).repeat(3, 2)).resize((n, n), Image.BICUBIC)
    v = np.asarray(g, float)[..., :1] / 255; green = np.array([120, 142, 84]) * (.7 + .8 * v); m = np.clip((y + (v - .5) * .35 - .42) * 7, 0, 1); return arr(sky * (1 - m) + green * m).filter(ImageFilter.GaussianBlur(2.2))
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def heb(s): return s if features.check('raqm') else s[::-1]           # raqm lays Hebrew out right to left by itself
def text(d, xy, s, size, fill, anchor='mm'): d.text(xy, heb(s), font=ImageFont.truetype(FONT, size), fill=fill, anchor=anchor)
def door_face(label, strip=(38, 26, 112), n=1024, w=.95, h=2.05, digit=None, at=.52, wide=.19):
    """White steel door with the printed strip: the name written sideways, and for classrooms the big number cut into its foot."""
    W = int(n * w / h); im = Image.new('RGB', (W, n), (233, 232, 229)); d = ImageDraw.Draw(im); x0 = int(W * (at - wide / 2 / w * .95)); x1 = int(W * (at + wide / 2 / w * .95)); sw = x1 - x0
    y1 = n if digit else int(n * .66 if 'שירותי' in label else n); d.rectangle((x0, 0 if y1 == n else int(n * .03), x1, y1), fill=strip); L = int(n * (.34 if digit else .55)); t = Image.new('RGB', (L, sw), strip); px = int(sw * .74); f = ImageFont.truetype(FONT, px)
    while f.getlength(heb(label)) > L * .97: px -= 2; f = ImageFont.truetype(FONT, px)
    ImageDraw.Draw(t).text((L // 2, sw // 2), heb(label), font=f, fill=(238, 240, 244), anchor='mm'); im.paste(t.rotate(90, expand=True), (x0, int(n * (.2 if digit else .24 if y1 == n else .06))))
    if digit:
        big = Image.new('L', (W, n), 0); ImageDraw.Draw(big).text((x0 + sw * .62, n * .99), digit, font=ImageFont.truetype(FONT, int(n * .36)), fill=255, anchor='mb'); m = Image.new('L', (W, n), 0); m.paste(255, (x0, int(n * .66), x1, n)); from PIL import ImageChops; im.paste((233, 232, 229), (0, 0), ImageChops.multiply(big, m))
    return im
def strip_sign(label, size=(140, 1024), bg=(38, 134, 178)):
    im = Image.new('RGB', size, bg); t = Image.new('RGB', (620, size[0]), bg); text(ImageDraw.Draw(t), (310, size[0] // 2), label, 104, (238, 244, 246)); im.paste(t.rotate(90, expand=True), (0, 170)); return im
def sign(label, size=(256, 128), bg=(20, 130, 110), fg=(240, 250, 246), px=64):
    im = Image.new('RGB', size, bg); text(ImageDraw.Draw(im), (size[0] // 2, size[1] // 2), label, px, fg); return im
def whiteboard(n=(1024, 440)):
    im = arr(np.full((n[1], n[0], 3), (232, 232, 236), float) + R.normal(0, 2, (n[1], n[0], 1))); d = ImageDraw.Draw(im); d.rectangle((0, 0, n[0] - 1, n[1] - 1), outline=(168, 170, 172), width=9); return im
def speck(base, amp=26, n=256): return arr(np.array(base) + R.normal(0, amp, (n, n, 1)))
def tactile(n=256):
    im = Image.new('RGB', (n, n), (238, 206, 26)); d = ImageDraw.Draw(im)
    for i in range(5):
        for j in range(5): x, y = i * n / 5 + n / 10, j * n / 5 + n / 10; d.ellipse((x - 11, y - 11, x + 11, y + 11), fill=(250, 224, 70), outline=(206, 172, 10), width=2)
    return im

def dots(base, hole, n=128, k=4, r=.26):
    im = Image.new('RGB', (n * 2, n * 2), base); d = ImageDraw.Draw(im); c = n * 2 / k
    for i in range(k):
        for j in range(k): x, y = (i + .5) * c, (j + .5) * c; d.rounded_rectangle((x - c * r, y - c * r, x + c * r, y + c * r), c * .12, fill=hole)
    return im.resize((n, n), Image.LANCZOS)
def keys(w=440, h=135):
    im = Image.new('RGB', (w, h), (26, 26, 29)); d = ImageDraw.Draw(im)
    for r in range(6):
        for c in range(21):
            if c in (15, 16) and r > 2 and not (c == 16 and r == 4): continue
            if r == 5 and 3 < c < 9: continue
            x, y = 8 + c * 20.3, 8 + r * 20.3; d.rounded_rectangle((x, y, x + 17, y + 17), 3, fill=(52, 52, 57), outline=(70, 70, 76))
    d.rounded_rectangle((8 + 4 * 20.3, 8 + 5 * 20.3, 8 + 9 * 20.3 - 3, 8 + 5 * 20.3 + 17), 3, fill=(52, 52, 57)); return im
def desktop(a, b, n=(384, 220), seed=1):
    """A plain colour-gradient desktop with a task bar: no one's real screen."""
    r = np.random.default_rng(seed); y, x = np.mgrid[0:n[1], 0:n[0]] / n[1]; t = np.clip(.5 + .35 * np.sin(x * 2.1 + r.uniform(0, 6) + 1.7 * np.sin(y * 2 + x)) + .2 * (y - .5), 0, 1)[..., None]; im = arr(np.array(a) * (1 - t) + np.array(b) * t); d = ImageDraw.Draw(im); d.rectangle((0, n[1] - 13, n[0], n[1]), fill=(28, 32, 44))
    for i in range(7): d.rectangle((140 + i * 15, n[1] - 10, 149 + i * 15, n[1] - 3), fill=[(80, 160, 240), (240, 190, 60), (90, 200, 120), (230, 90, 80)][i % 4])
    return im
def label(lines, size, bg, fg, px, border=None):
    im = Image.new('RGB', size, bg); d = ImageDraw.Draw(im)
    if border: d.rectangle((0, 0, size[0] - 1, size[1] - 1), outline=border, width=max(3, size[1] // 40))
    for i, l in enumerate(lines): text(d, (size[0] // 2, int(size[1] * (i + .5) / len(lines))), l, px, fg)
    return im
def directory(n):
    im = Image.new('RGB', (300, 720), (240, 240, 238)); d = ImageDraw.Draw(im); b = (22, 118, 168); d.rectangle((0, 0, 300, 14), fill=b); text(d, (200, 130), str(n), 190, b); text(d, (80, 130), 'קומה', 40, (40, 60, 90))
    for i, t in enumerate(('חדר אמנות', 'חדר שקוף', 'חדר 1', 'חדר 2', 'חדר 3', 'חדר 4')): y = 270 + i * 72; d.line((0, y, 300, y), fill=b, width=3); text(d, (190, y + 36), t, 36, (40, 60, 90)); d.rectangle((6, y + 8, 58, y + 64), fill=b if i < 2 else (200, 222, 234))
    d.rectangle((0, 704, 300, 720), fill=b); return im
def photo(name): return Image.open(pathlib.Path(__file__).parent / 'tex' / f'{name}.jpg').convert('RGB')
def whiter(im, to=238): a = np.asarray(im, float); return arr(a * to / np.percentile(a.max(2), 80))
def crop(name, box): im = photo(name); W, H = im.size; return im.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))

ALL = dict(
    white=Mat('white', cloth((238, 237, 233), 2.5), tile=(2, 2)), hall_tile=Mat('hall_tile', tiles((214, 203, 186), (168, 156, 140), 1, 2, vary=2), tile=(.60, .60)),
    hall_floor=Mat('hall_floor', tiles((198, 172, 130), (158, 134, 98), 2, 2, 1024, 3, 3), tile=(1.2, 1.2)), room_floor=Mat('room_floor', tiles((204, 194, 178), (150, 140, 126), 3, 3, 768, 3, 4), tile=(1.0, 1.0)),
    ceiling=Mat('ceiling', tiles((226, 224, 219), (190, 188, 184), 2, 2, 512, 3, 1, 2), tile=(1.2, 1.2)), plaster=Mat('plaster', cloth((240, 239, 236), 2), tile=(2, 2)),
    lamp=Mat('lamp', None, (1, 1, 1), glow=1.0, albedo=(.8, .8, .8)), skirting=Mat('skirting', None, (150, 138, 124)), dark_skirting=Mat('dark_skirting', None, (92, 76, 64)), rail=Mat('rail', None, (226, 224, 220)),
    orange=Mat('orange', wood(), tile=(1.2, .3)), teal=Mat('teal', None, (14, 122, 146)), outside=Mat('outside', outside(), tile=(2.4, 2.4), glow=1.0), pane=Mat('pane', None, (208, 230, 236), blend=.16), door=Mat('door', None, (234, 232, 228)), steel=Mat('steel', None, (176, 178, 180)),
    blue_curtain=Mat('blue_curtain', folds((20, 72, 150), (8, 32, 82)), tile=(1.1, 1.1)), grey_curtain=Mat('grey_curtain', folds((204, 194, 194), (142, 130, 132)), tile=(1.1, 1.1)),
    table=Mat('table', None, (240, 238, 230)), edge=Mat('edge', None, (112, 114, 122)), leg=Mat('leg', None, (178, 180, 184)), chair=Mat('chair', None, (56, 57, 62)), chair_leg=Mat('chair_leg', None, (196, 196, 198)), black=Mat('black', None, (30, 30, 33)),
    green=Mat('green', cloth((18, 128, 98), 7), tile=(.5, .5)), arm=Mat('arm', None, (118, 104, 94)), blue=Mat('blue', None, (52, 92, 190)), plastic=Mat('plastic', None, (238, 238, 236)), cream=Mat('cream', None, (232, 210, 162)), cabinet=Mat('cabinet', None, (232, 226, 216)),
    screen=Mat('screen', None, (20, 21, 26)), ac=Mat('ac', None, (240, 240, 238)), stair=Mat('stair', speck((112, 106, 108)), tile=(.6, .6)), riser=Mat('riser', speck((104, 116, 160), 30), tile=(.6, .6)), dark_tile=Mat('dark_tile', tiles((92, 84, 80), (60, 54, 52), 3, 3), tile=(1, 1)), tactile=Mat('tactile', tactile(), tile=(.3, .3)),
    metal=Mat('metal', None, (222, 220, 214)), board=Mat('board', whiteboard()), board_blank=Mat('board_blank', None, (226, 224, 222)), pin=Mat('pin', speck((176, 194, 206), 12), tile=(.6, .6)), carton=Mat('carton', None, (190, 146, 92)), red=Mat('red', None, (196, 22, 24)), stripes=Mat('stripes', None, (30, 82, 168)),
    door4=Mat('door4', door_face('חדר 4')), glass_sign=Mat('glass_sign', strip_sign('חדר שקוף')), exit=Mat('exit', sign('יציאה', px=84), glow=.95), stair2=Mat('stair2', sign('2 חדר מדרגות', (384, 128), (236, 240, 232), (24, 84, 60), 42)))
def flat(name, c, **k): ALL[name] = Mat(name, None, c, **k)
def pic(name, im, **k): ALL[name] = Mat(name, im, **k)
for n, c in dict(handle=(38, 38, 42), grey=(140, 142, 146), dark=(38, 38, 42), screen_off=(16, 17, 22), keys_side=(24, 24, 27), blue_seat=(24, 66, 196), grey_seat=(70, 72, 80), cream_top=(240, 231, 196), wood_edge=(206, 164, 66), tube=(206, 208, 206), tag=(72, 178, 196), cable=(222, 220, 214), alu=(190, 192, 196),
                 white_metal=(232, 232, 228), screen_white=(238, 238, 238), cupboard=(228, 224, 216), steel_brushed=(150, 146, 140), blue_lip=(46, 128, 196), chrome=(196, 198, 202), brass=(196, 164, 84), broom=(204, 176, 128), tube_white=(230, 228, 222), roller_blue=(72, 104, 160), bucket=(44, 70, 170), slab=(226, 224, 218), navy=(30, 34, 96), wire=(120, 122, 126), s_elec_y=(244, 206, 24), rack=(58, 58, 66), mesh_dark=(90, 90, 98), grey_cab=(196, 194, 188), green_box=(60, 150, 90), orange_box=(232, 132, 40), purple=(150, 90, 170), pink=(236, 120, 150)).items(): flat(n, c)
pic('blue_seat_back', dots((26, 70, 204), (16, 44, 140), r=.17), tile=(.11, .11)); pic('grey_seat_back', dots((72, 74, 82), (44, 45, 52), r=.17), tile=(.11, .11)); pic('mesh', dots((206, 206, 204), (120, 120, 122), k=8), tile=(.06, .06)); pic('keys', keys()); pic('roller', cloth((132, 158, 192), 5), tile=(.8, .8))
pic('cork', speck((196, 140, 62), 26), tile=(.5, .5)); pic('lift', arr(np.full((256, 256, 3), 150.) + R.normal(0, 14, (1, 256, 1)) + R.normal(0, 4, (256, 256, 1))), tile=(1, 1))
for i, (a, b) in enumerate((((20, 60, 190), (120, 190, 250)), ((110, 40, 160), (250, 120, 150)), ((14, 110, 130), (190, 230, 220)))): pic(f'on{i}', desktop(a, b, seed=i), glow=.95)
NAVY = (38, 26, 112)
for k, a in dict(d6=('חדר 6', NAVY, '6', .95, 2.03, .43), d5=('חדר 5', NAVY, '5', 1.16, 2.11, .48), d_lab=('מעבדה מדעית', NAVY, None, .96, 2.13, .3), d_boys=('שירותי בנים', NAVY, None, .92, 2.14, .5), d_girls=('שירותי בנות', (168, 22, 26), None, .8, 2.1, .5), d_prep=('חדר הכנה', (36, 118, 170), None, .77, 2.07, .5), d_robot=('חדר רובוטיקה - ממ״ד', (24, 124, 168), None, 1.0, 2.1, .5)).items(): pic(k, door_face(a[0], a[1], digit=a[2], w=a[3], h=a[4], at=a[5]))
pic('dir2', directory(2)); pic('s_fire', label(('FIRE אש',), (256, 110), (250, 244, 214), (190, 30, 24), 46, (190, 30, 24))); pic('s_elec', label(('לוח', 'חשמל'), (200, 150), (250, 222, 30), (20, 20, 20), 52, (20, 20, 20))); pic('s_green', label(('ארון חשמל', 'סכנה'), (256, 170), (180, 214, 40), (24, 60, 20), 42, (40, 110, 40)))
pic('s_defib', label(('מכשיר החייאה', 'Defibrillator', '♥'), (300, 380), (250, 250, 248), (204, 30, 30), 38, (204, 30, 30))); pic('s_stair1', label(('1 חדר מדרגות',), (420, 130), (236, 244, 236), (18, 110, 80), 48, (18, 110, 80))); pic('s_floor3', label(('קומה', '3'), (240, 420), (238, 244, 238), (18, 120, 84), 76, (18, 120, 84))); pic('s_roof', label(('יציאה', 'לגג'), (240, 200), (236, 244, 230), (18, 120, 84), 66, (18, 120, 84)))
pic('s_run', photo('run_sign'))
pic('mural', photo('f3_long'), jpg=88); pic('ada', photo('f3_ada')); pic('lab_wall', photo('f3_lab')); pic('poster_a', whiter(photo('poster_a')), jpg=90); pic('poster_b', whiter(photo('poster_b')), jpg=90)
pic('pano', photo('pano'), glow=1.0, far=True, jpg=90); pic('plant_room', photo('plant_room'), glow=.98, far=True)

def tread(n=256):
    im = speck((128, 120, 118), 24, n); d = ImageDraw.Draw(im)
    for i in (.10, .14, .18): y = int(n * (1 - i)); d.line((0, y, n, y), fill=(196, 194, 190), width=2)
    return im
pic('tread', tread()); pic('frost', cloth((70, 196, 204), 10, blur=2.0), glow=.95)

P_ = photo('pano'); flat('sky', P_.resize((1, P_.height), Image.BOX).getpixel((0, 3)), glow=1.0, far=True); flat('ground', P_.resize((1, P_.height), Image.BOX).getpixel((0, P_.height - 4)), glow=1.0, far=True)
pic('paving', tiles((226, 220, 210), (176, 170, 160), 3, 3, 512, 3, 5), tile=(1.0, 1.0), glow=.97, far=True); flat('clad', (206, 222, 230), glow=1.0, far=True); flat('pot', (176, 104, 72), glow=.8, far=True); flat('leaf', (74, 112, 48), glow=1.0, far=True); flat('leaf2', (116, 150, 70), glow=1.0, far=True)

for n, f in dict(mural2='f2_long', quotes='f2_quotes', poem='f2_poem', globe='f2_globe', wall_e='f2_e', circle='f2_circle', bubble='f2_bubble').items(): pic(n, photo(f), jpg=88)
for k, a in dict(d1=('חדר 1', NAVY, '1', .95, 2.04, .5), d2=('חדר 2', NAVY, '2', .95, 2.13, .5), d3=('חדר 3', NAVY, '3', .95, 2.04, .5), d4=('חדר 4', (52, 34, 118), '4', .9, 2.04, .5), d_art=('חדר אמנות', (24, 124, 186), None, .98, 2.01, .5)).items(): pic(k, door_face(a[0], a[1], digit=a[2], w=a[3], h=a[4], at=a[5]))
pic('s_fire2', label(('אש', 'FIRE'), (120, 200), (250, 240, 200), (190, 30, 24), 40, (190, 30, 24))); pic('s_stair2', label(('2 חדר מדרגות',), (420, 130), (236, 244, 236), (18, 110, 80), 48, (18, 110, 80)))
def clock(n=256):
    im = Image.new('RGB', (n, n), (234, 234, 232)); d = ImageDraw.Draw(im); c = n / 2
    for i in range(12): a = i * math.pi / 6; d.line((c + math.sin(a) * n * .40, c - math.cos(a) * n * .40, c + math.sin(a) * n * .33, c - math.cos(a) * n * .33), fill=(30, 30, 34), width=6 if i % 3 == 0 else 3)
    for a, l, w in ((5.1, .22, 7), (.62, .32, 5)): d.line((c, c, c + math.sin(a) * n * l, c - math.cos(a) * n * l), fill=(20, 20, 24), width=w)
    return im
pic('clock', clock())
def maps(n=(600, 330)):
    """Two school wall maps: invented coastlines, only the look."""
    im = Image.new('RGB', n, (238, 238, 236)); r = np.random.default_rng(5)
    for x0, x1 in ((90, 320), (360, 570)):
        w, h = x1 - x0, 250; v = np.asarray(arr(r.normal(128, 80, (7, 8, 1)).repeat(3, 2)).resize((w, h), Image.BICUBIC), float)[..., :1]; c = np.asarray(Image.fromarray(r.integers(0, 5, (9, 10)).astype('uint8')).resize((w, h), Image.NEAREST)); land = np.array([(244, 214, 120), (236, 170, 150), (190, 214, 140), (240, 232, 176), (222, 176, 200)])[c]; im.paste(arr(np.where(v > 118, land, (150, 196, 222))), (x0, 40))
    return im
pic('maps', maps())
def glassboard(n=(1024, 440)):
    im = arr(np.full((n[1], n[0], 3), 236.)); d = ImageDraw.Draw(im); d.rectangle((0, 370, n[0], 402), fill=(28, 56, 124)); d.rectangle((0, 402, n[0], 440), fill=(238, 238, 236)); d.rectangle((420, 402, 560, 440), fill=(132, 176, 96))
    for i in range(6): y = 20 + i * 58; d.rectangle((8, y, 44, y + 36), fill=[(34, 60, 130), (244, 200, 60), (120, 170, 90)][i % 3]); d.polygon([(8, y + 36), (44, y), (44, y + 36)], fill=[(244, 200, 60), (34, 60, 130), (240, 240, 236)][i % 3])
    return im
pic('board_glass', glassboard())
def art_board(k, n=(360, 220)):
    """Cork board with sheets: abstract stand-ins for the children's work."""
    r = np.random.default_rng(k); im = speck((196, 140, 62), 20, 360).resize(n); d = ImageDraw.Draw(im)
    for i in range(3):
        for j in range(2): x, y = 14 + i * 116, 12 + j * 102; c = tuple(int(v) for v in (r.integers(20, 60, 3) if k == 0 else r.integers(150, 245, 3))); d.rectangle((x, y, x + 100, y + 88), fill=c); a, b = r.integers(10, 50, 2); d.ellipse((x + a, y + b / 2, x + a + 38, y + b / 2 + 42), fill=tuple(int(v) for v in r.integers(120, 255, 3)))
    return im
for i in range(3): pic(f'art{i}', art_board(i))
flat('paleblue', (168, 206, 212)); flat('brownmetal', (74, 54, 48)); flat('drum', (226, 218, 198)); flat('pipe', (150, 138, 126)); flat('blue_shell', (88, 134, 206)); pic('blue_shell_back', cloth((88, 134, 206), 4)); flat('greenframe', (32, 150, 84)); flat('plaque', (206, 226, 224)); flat('cart_grey', (196, 196, 200)); flat('crate', (232, 200, 40)); flat('crate_g', (40, 150, 70)); flat('sand', (222, 202, 160)); flat('green_paint', (74, 146, 72)); pic('frontwood', wood((206, 128, 60), (160, 88, 34)), tile=(1.2, .3))
for n, c in dict(stucco=(236, 230, 216), stucco2=(204, 200, 192), stucco3=(160, 162, 166)).items(): flat(n, c, glow=1.0, far=True)
ALL['room_floor2'] = Mat('room_floor2', tiles((186, 172, 152), (134, 122, 106), 3, 3, 768, 3, 4), tile=(1.0, 1.0))
# how much each surface mirrors the lamps (0 = matt)
for k, names in {.62: 'hall_floor', .45: 'room_floor room_floor2 chrome lift screen_off screen on0 on1 on2 board_glass plaque', .36: 'board board_blank steel', .30: 'hall_tile teal table steel_brushed', .22: 'mural mural2 blue_seat blue_seat_back blue_shell blue_shell_back paleblue plastic cream_top black handle tread', .13: 'door d1 d2 d3 d4 d5 d6 d_art d_lab d_boys d_girls d_prep d_robot cupboard white_metal cart_grey rack ac cream leg alu grey_seat grey_seat_back chair stair'}.items():
    for n in names.split(): ALL[n].gloss = k
