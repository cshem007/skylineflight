"""Ring courses inside the rooms. Points were picked on a top view of the finished model (floor 2: 42.49 px per metre from (-18.4, -22.4); floor 3: 54.545 px per metre from (-17.5, -6)),
heights are metres above the floor. The game checks nothing here: tools/academy/test/rooms.mjs flies every course."""
f2 = lambda x, y: (-18.4 + x / 42.49, -22.4 + y / 42.49)
f3 = lambda x, y: (-17.5 + x / 54.545, -6 + y / 54.545)
COURSES = dict(          # pad, then rings (x, y, height)
    room6=(f3, (110, 330), [(200, 345, 1.3), (310, 345, 1.6), (385, 400, 1.4), (310, 465, 1.7), (190, 465, 1.4), (120, 400, 1.6)]),
    room1=(f2, (165, 1175), [(180, 1240, 1.2), (245, 1325, 1.5), (285, 1395, 1.3), (215, 1375, 1.7), (145, 1300, 1.4), (100, 1225, 1.2)]),
    room2=(f2, (300, 1185), [(365, 1130, 1.2), (440, 1095, 1.5), (510, 1175, 1.3), (450, 1245, 1.7), (375, 1290, 1.4), (320, 1225, 1.2)]),
    room3=(f2, (880, 1150), [(960, 1150, 1.3), (1060, 1150, 1.6), (1140, 1195, 1.3), (1090, 1255, 1.6), (990, 1255, 1.3), (900, 1230, 1.5)]),
    room4=(f2, (985, 180), [(1070, 165, 1.3), (1150, 125, 1.5), (1120, 65, 1.4), (1030, 75, 1.7), (945, 90, 1.4), (945, 165, 1.3)]),
    art=(f2, (1030, 800), [(1040, 870, 1.2), (1045, 960, 1.6), (1080, 1050, 1.4), (1150, 1020, 1.7), (1155, 920, 1.3), (1150, 820, 1.6)]),
    glass=(f2, (1050, 490), [(1105, 490, 1.3), (1155, 525, 1.6), (1115, 575, 1.4), (1055, 560, 1.7)]))
# where the standing screen goes when there is no free wall next to the door: (x, y, yaw), yaw = the way it looks
SCREENS = dict(room3=(f2, 850, 1045, 1.571)); LIFT_SCREENS = {2: (f2, 420, 1000, -2.47), 3: (f3, 478, 278, 3.142)}
def screen(k, r): f, x, y, yaw = k; return dict(x=r(f(x, y)[0]), z=r(f(x, y)[1]), yaw=yaw)
def add(spaces, r):
    import math
    for s in spaces:
        c = COURSES.get(s['id'])
        if not c: continue
        if s['id'] in SCREENS: s['screen'] = screen(SCREENS[s['id']], r)
        f, pad, rings = c; p, q = f(*pad), f(*rings[0][:2])
        s.update(mission='rings', pad=dict(x=r(p[0]), z=r(p[1]), yaw=r(math.atan2(p[0] - q[0], p[1] - q[1]))), rings=[dict(x=r(f(x, y)[0]), z=r(f(x, y)[1]), h=h) for x, y, h in rings])
