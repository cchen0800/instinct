"""NOVA, the sword fighter: a clear helmet, a slate-blue wrap jacket with very wide sleeves, a chest pack,
a small backpack, wide white trousers with rounded knee armor, and white and orange boots.

Original geometry and paint, fitted to MakeHuman's body. Her sword is made in the game (src/rooftop/nova.ts).
"""
from math import sin, cos, pi
import numpy as np
from PIL import Image
from scipy import ndimage
from sewing import Sewing, Sheet, bleed, noise, posmap, profile, ramp, rgb, rot, spow

SLATE, SLATE_D, INK, ORANGE = '#606977', '#3a424e', '#2c323d', '#f2782c'
WHITE, LINE = '#e3e6e2', '#5d6561'


def dress(parts, bones, positions, names, src, out, model):
    s = Sewing(bones, positions, names); J = s.joints; W = s.weights
    skin = parts['skin']; v = skin['v']

    def cut(mask, part=skin):
        sel = mask[part['f']].all(1)
        return dict(part, f=part['f'][sel], ft=part['ft'][sel])

    result = {}
    # ---- face and hair: a pale face, dark hair parted in the middle and falling past the jaw
    face = cut(v[:, 1] > 14.7)
    face['vt'] = head_uv(face['vt'])
    face['m'] = {k: m for k, m in face['m'].items() if k in ('blink', 'angry', 'effort', 'pain')}
    result['skin'] = face
    for n in ('eyes', 'brows'):
        result[n] = dict(parts[n], m={k: m for k, m in parts[n]['m'].items() if k in ('blink', 'angry', 'effort', 'pain', 'lookUp', 'lookSide')})
    paint_face(face, src, out)
    hair(s)

    # ---- gloves
    g = cut(abs(v[:, 0]) > 4.62); g['m'] = {}
    n = normals(g); g['v'] = g['v'] + n * .05
    result['gloves'] = g

    # ---- boots: the free shoe, painted white with an orange tongue
    boots = dict(parts['shoes']); bv = boots['v'].copy()
    for sg in (1, -1):
        m = bv[:, 0] * sg > 0; c = sg * 1.98
        bv[m, 0] = c + (bv[m, 0] - c) * 1.26; bv[m, 2] = bv[m, 2] * 1.12 + .06; bv[m, 1] = bv[m, 1] * 1.14
    boots['v'] = bv; boots['m'] = {}; result['boots'] = boots
    paint_boots(boots, out)

    jacket(s); legs(s); gear(s); helmet(s)
    paint_cloth(out)
    result.update(s.finish())
    return result


def normals(p):
    v, f = p['v'], p['f']; n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


# ---------------------------------------------------------------- cloth
TORSO = profile([(9.1, 1.86, 1.34), (9.9, 1.74, 1.22), (10.8, 1.76, 1.22), (11.9, 1.92, 1.30), (13.0, 2.06, 1.34), (13.8, 2.12, 1.26), (14.3, 1.86, 1.12), (14.7, 1.32, .98), (15.0, .98, .9)])


def trunk(y, a, out=0.0):
    """A point on the jacket's body. a: 0 is the front, +pi/2 her left side."""
    r, d = TORSO(y)
    fold = .030 * sin(3 * a + 1.7 * y) * ramp(y, 9, 11) + .022 * sin(7 * a - 1.1 * y)
    # Cloth pulled in under the arms and round at the back.
    return np.array([(r + fold + out) * spow(sin(a), .9), y, .06 + (d + fold + out) * spow(cos(a), .92)])


def jacket(s):
    s.panel('jacket', 34, 72, lambda t, u: trunk(9.1 + 5.9 * t, (u - .5) * 2 * pi), lambda t, u: s.spine(9.1 + 5.9 * t), lambda t, u: (u, .52 - .52 * t))

    # The tall collar stands away from the neck, high behind and at the sides, and crosses low in front.
    def collar(side, lift):
        def point(t, u):
            a = pi - (pi + .30) * u                                # from the back round to the front, a little past the middle
            low = 14.50 - 1.85 * ramp(u, .45, 1.0); high = 16.45 - .10 * ramp(u, 0, .3) - 2.85 * ramp(u, .40, .94)
            y = low + (high - low) * t
            r = 1.34 - .02 * t + .20 * sin(pi * t) * (1 - ramp(u, .6, 1)); d = 1.20 + .02 * t + .16 * sin(pi * t)
            q = np.array([side * r * sin(a), y, .10 + d * cos(a)])
            if y < 14.9:
                b = trunk(max(y, 11), side * a, .17 + lift + .06 * t); q = q + (b - q) * ramp(15.0 - y, 0, .5)
            return q + np.array([side * .05 * sin(5 * t + 9 * u), 0, 0])
        s.panel('jacket', 16, 40, point, lambda t, u: s.smooth_blend('chest', 'neck', .55 * t * (1 - ramp(u, .6, 1))), lambda t, u: (.02 + .46 * u + (.5 if side > 0 else 0), .66 - .1 * t))
    collar(1, .0); collar(-1, .07)
    # Black under-collar inside it.
    s.panel('dark', 8, 32, lambda t, u: [(.86 - .06 * t) * sin(2 * pi * u), 14.2 + 1.35 * t, .22 + (.84 - .06 * t) * cos(2 * pi * u)], lambda t, u: s.smooth_blend('chest', 'neck', t))

    # Skirt: two front panels that overlap, and one behind. The front ones follow the thighs.
    def skirt(a0, a1, hem, bone, out, uv0):
        def point(t, u):
            a = a0 + (a1 - a0) * u; y = 9.95 - (9.95 - hem) * t
            r = 2.02 + .62 * t ** .8 + .02 * sin(6 * a + 2 * t) * t; d = 1.36 + .40 * t + .02 * sin(5 * a) * t
            return [(r + out) * spow(sin(a), .85), y, .06 + (d + out) * spow(cos(a), .80)]
        def weight(t, u):
            a = a0 + (a1 - a0) * u; front = max(0, cos(a)); k = ramp(t, .1, .95) * (.10 + .24 * front)
            left = .5 + .5 * np.clip(sin(a) * 2.2, -1, 1)
            if bone: left = 1.0 if bone == 'L' else 0.0
            return W_mix(s, [('pelvis', 1 - k), ('thighL', k * left), ('thighR', k * (1 - left))])
        s.panel('jacket', 20, 30, point, weight, lambda t, u: (uv0 + .32 * u, .68 + .30 * t))
    skirt(-1.75, .30, 5.95, 'R', .12, .01)
    skirt(-.22, 1.75, 5.45, 'L', .20, .34)
    skirt(1.55, 4.73, 5.8, None, .08, .67)

    # Sleeves: narrow at the shoulder, then a long bell. The low edge hangs far below the wrist.
    for side, g in (('L', 1), ('R', -1)):
        def sleeve(t, u, out=0.0, side=side, g=g):
            q = -.12 + 1.84 * t; c = s.arm(side, max(q, 0)).copy()
            if q < 0: c = c + (s.arm(side, 0) - s.arm(side, .2)) * (-q * 5) * .6
            tuck = max(0, 1 - t / .24) ** 1.4; c[0] -= g * .36 * tuck; c[1] -= .10 * tuck
            a = 2 * pi * u; top = np.interp(t, [0, .15, .5, 1], [.40, .46, .62, .78]); low = np.interp(t, [0, .15, .32, .55, .8, 1], [.56, .66, .92, 1.62, 2.60, 3.30]); deep = np.interp(t, [0, .15, .5, .8, 1], [.80, .80, 1.00, 1.60, 2.05])
            sy = sin(a); ry = (top if sy > 0 else low) * spow(sy, .9 - .25 * t)
            fold = 1 + (.035 * sin(4 * a + 5 * t) + .03 * sin(3 * a - 9 * t)) * ramp(t, .15, .5)
            # The bell hangs toward the ground and a little toward the hand.
            d = J_dir(s, side)
            hang = max(0, -sy) * ramp(t, .5, 1)
            return c + np.array([g * .55 * (top + out) * sy, (ry + spow(sy, 1) * out) * fold, (deep + out) * spow(cos(a), 1 - .35 * t) * fold]) + d * hang * .35
        wt = lambda t, u, side=side: s.arm_weight(side, max(0, -.12 + 1.84 * t))
        s.panel('sleeves', 30, 44, sleeve, wt, lambda t, u: (u, t))
        # A shoulder cap: the short over-sleeve with a flap that the picture shows.
        def cap(t, u, side=side):
            return sleeve(.10 + .20 * t, u, .035 + .05 * ramp(t, .6, 1))
        s.panel('jacket', 8, 40, cap, lambda t, u, side=side: s.arm_weight(side, max(0, -.12 + 1.84 * (.10 + .20 * t))), lambda t, u: (.05 + .4 * u, .585 + .05 * t))


def J_dir(s, side):
    d = s.joints['hand' + side] - s.joints['fore' + side]; return d / np.linalg.norm(d)


def W_mix(s, rows):
    return sum(s.weights[b] * k for b, k in rows)


LEG = profile([(.62, 1.10), (1.0, 1.14), (1.7, 1.13), (2.6, 1.13), (3.6, 1.12), (4.6, 1.16), (5.6, 1.22), (6.4, 1.22), (7.4, 1.14), (8.6, 1.02), (9.6, .92), (10.1, .8)])


def legs(s):
    for side, g in (('L', 1), ('R', -1)):
        def leg(t, u, out=0.0, g=g):
            y = .72 + 9.38 * t; a = (u - .5) * 2 * pi; r = float(LEG(y)[0])
            fold = .03 * sin(2 * a + 1.3 * y) + .05 * sin(5 * y + a) * ramp(2.2 - y, 0, 1.2) + .02 * sin(9 * a + y)
            x = g * (1.98 - .055 * (y - .7)) if y < 5 else g * (1.743 - .118 * (y - 5)); z = .14 + .02 * (y - 1)
            back = .10 * ramp(y, 1.2, 2.6) * (1 - ramp(y, 3.2, 4.8))      # the calf is full behind
            return [x + (r + fold + out) * .96 * sin(a), y, z + (r + fold + out + (back if cos(a) < 0 else 0) * -cos(a)) * 1.03 * cos(a)]
        s.panel('trousers', 56, 48, leg, lambda t, u, side=side: s.leg_weight(side, .72 + 9.38 * t), lambda t, u, g=g: ((u if g < 0 else 1 - u) * .5 + (0 if g < 0 else .5), 1 - t))
        shin = lambda t, u, side=side: s.leg_weight(side, 4.4)
        # The shin shell: one smooth piece from the top of the knee to the ankle, open behind.
        def shell(t, u, g=g):
            y = .98 + 3.3 * t; a = (u - .5) * 3.9; edge = min(1, 7 * min(u, 1 - u)) ** .5 * min(1, 8 * min(t, 1 - t)) ** .5
            r = float(LEG(y)[0]) - .05 + .17 * edge + .20 * ramp(.35 - t, 0, .35) + .06 * sin(pi * t) * edge
            return [g * (1.98 - .055 * (y - .7)) + r * .98 * sin(a), y, .16 + r * 1.06 * cos(a) + .05 * edge]
        s.panel('armor', 18, 30, shell, shin, lambda t, u, g=g: ((u if g < 0 else 1 - u) * .5, .5 - .5 * t))
        # The big round knee pad over it.
        def knee(t, u, g=g):
            a, b = 2 * pi * u, t * pi / 2; w = spow(sin(b), .5)
            x, y = 1.28 * w * spow(cos(a), .66), 1.20 * w * spow(sin(a), .72); lift = .10 + .22 * cos(b) ** .5
            y0 = 4.30 + y; base = float(LEG(y0)[0]); ang = x / 1.45
            return [g * (1.98 - .055 * 3.6) + (base + .12 + lift) * .98 * sin(ang), y0, .16 + (base + .12 + lift) * 1.04 * cos(ang)]
        s.panel('armor', 12, 40, knee, 'shin' + side, lambda t, u, g=g: (.75 + g * -.24 * t * cos(2 * pi * u), .25 - .24 * t * sin(2 * pi * u)))
        # A raised lip along the top of the pad, with its dark gap.
        def lip(k, out):
            pts = []
            for i in range(25):
                a = -1.02 + 2.04 * i / 24; y = 5.34 + .30 * cos(a * 1.35) + k
                r = float(LEG(y)[0]) + out; pts.append([g * (1.98 - .055 * 4.2) + r * .98 * sin(a), y, .18 + r * 1.04 * cos(a)])
            return pts
        s.tube('armor', lip(.08, .13), .085, 'shin' + side, 10, uv=lambda t, u: (.55, .75)); s.tube('dark', lip(-.06, .17), .035, 'shin' + side, 6)
    # The seat joins the two legs.
    hips = profile([(8.3, 1.55, .9), (8.8, 1.75, 1.15), (9.6, 1.75, 1.15), (10.3, 1.55, 1.0)])
    s.panel('trousers', 8, 44, lambda t, u: [float(hips(8.3 + 2 * t)[0]) * sin(2 * pi * u), 8.3 + 2 * t, .05 + float(hips(8.3 + 2 * t)[1]) * cos(2 * pi * u)], 'pelvis', lambda t, u: (.02, .02))


# ---------------------------------------------------------------- what she carries
def gear(s):
    # The chest pack: a flat plate that wraps round the front, higher on her right, with a soft edge.
    top = profile([(-1.25, 11.55), (-.95, 12.55), (-.55, 12.35), (-.1, 11.95), (.35, 12.10), (.75, 11.95), (1.2, 11.35)])
    low = profile([(-1.25, 10.25), (-.95, 9.75), (-.4, 9.25), (.2, 8.95), (.7, 9.05), (1.2, 9.45)])
    def plate(t, u):
        a = -1.22 + 2.42 * u; y0, y1 = float(low(a)[0]), float(top(a)[0]); y = y0 + (y1 - y0) * t
        e = min(1, 14 * min(u, 1 - u)) ** .5 * min(1, 12 * min(t, 1 - t)) ** .5
        return trunk(y, a, .04 + .30 * e + .10 * sin(pi * t) * e)
    def place(t, u):
        a = -1.22 + 2.42 * u; y0, y1 = float(low(a)[0]), float(top(a)[0]); return ((a + 1.3) / 2.6, (12.8 - (y0 + (y1 - y0) * t)) / 4.2)
    s.panel('pack', 26, 48, plate, lambda t, u: s.spine(8.95 + 3 * t), place)
    # The zip pouch above it, on her right.
    def pouch(t, u):
        a = -1.02 + .62 * u - .10 * t; y = 12.0 + 1.35 * t; e = min(1, 9 * min(u, 1 - u)) ** .5 * min(1, 9 * min(t, 1 - t)) ** .5
        return trunk(y, a, .05 + .20 * e)
    s.panel('pack', 12, 14, pouch, 'chest', lambda t, u: (.03 + .02 * u, .97 - .02 * t))
    p = trunk(12.75, -.68, .30); s.box('dark', p, [.09, .30, .05], 'chest', .5, rot([0, 1, 0], -34)); s.ball('dark', p + [0, .36, .02], [.1, .1, .08], 'chest', 5)
    # The black pouch on her left.
    p = trunk(10.55, .86, .42); s.box('dark', p, [.42, 1.05, .20], s.spine(10.6), .28, rot([0, 1, 0], 46), n=11)
    # The strap that crosses the plate on her right, and its buckle.
    def cross(t, u):
        a = -1.30 + .95 * t; y = 11.30 + .85 * t + (u - .5) * .36; return trunk(y, a, .40 + .05 * sin(pi * u))
    s.panel('dark', 14, 5, cross, lambda t, u: s.spine(11.8))
    p = trunk(11.72, -.80, .47); s.box('steel', p, [.17, .22, .05], s.spine(11.8), .3, rot([0, 1, 0], -42) @ rot([0, 0, 1], 28))
    # Shoulder straps: from the plate over the shoulder to the backpack.
    for g in (1, -1):
        line = [(-.52, 12.1), (-.50, 13.0), (-.46, 13.8), (-.42, 14.35)]
        pts = [trunk(y, -g * a, .16) for a, y in [(q[0], q[1]) for q in line]] + [np.array([g * 1.02, 14.72, .12])] + [trunk(y, g * (pi - .52), .16) for y in (14.3, 13.6, 12.6, 11.6)]
        from scipy.interpolate import CubicSpline
        f = CubicSpline(np.linspace(0, 1, len(pts)), np.array(pts))
        def strap(t, u, f=f, g=g):
            c = f(t); c = c + np.array([0, .03, 0]); return c + np.array([(u - .5) * .46, .05 * sin(pi * u), 0])
        s.panel('dark', 34, 6, strap, 'chest')
        p = f(.25); s.box('steel', p + [0, 0, .06], [.27, .17, .05], 'chest', .3)
        p = f(.36); s.box('dark', p + [0, .05, .06], [.26, .30, .07], 'chest', .35)
    # The backpack: a small black shell, rounder at the top, with an orange tag on its side.
    s.box('shell', [0, 12.85, -1.92], [1.28, 1.52, .62], 'chest', .42, rot([1, 0, 0], -5), n=14)
    for g in (1, -1): s.box('tag', [g * 1.22, 12.55, -1.82], [.10, .82, .34], 'chest', .22, uv=lambda t, u: (.05 + .9 * u, .95 - .9 * t))
    s.box('dark', [0, 12.9, -1.35], [1.02, 1.3, .25], 'chest', .3)
    # Behind the neck the picture shows a flat dark plate.
    s.box('shell', [0, 15.05, -1.38], [.62, .95, .07], 'chest', .2, rot([1, 0, 0], 18))


def helmet(s):
    c = np.array([0, 16.78, .42])
    # The bubble: a clear ball, open below, longer to the front.
    def bubble(t, u):
        b = -.92 + (pi / 2 + .92) * t; a = 2 * pi * u; f = cos(a)
        r = 1.78; z = (2.26 if f > 0 else 1.45) * f
        return c + np.array([r * spow(cos(b), .82) * spow(sin(a), .95), 1.80 * spow(sin(b), .9) - (.22 + .42 * f) * (1 - t) ** 2, z * spow(cos(b), .82)])
    s.panel('glass', 24, 48, bubble, 'head', lambda t, u: (u, t))
    # The lower rim, and the band over the top from ear to ear.
    s.tube('rim', [bubble(0, i / 47) for i in range(47)], .065, 'head', 8, True)
    s.tube('rim', [c + np.array([1.80 * cos(a), 1.83 * sin(a), -.20 - .10 * sin(a)]) for a in np.linspace(-.80, pi + .80, 40)], .06, 'head', 8)
    # The fin: a clear wedge behind the band, with a bright edge.
    q = lambda x, y, z: np.array([x, y, z])
    ring = [q(.74, 17.75, -.72), q(.46, 17.15, -2.25), q(.46, 16.20, -2.35), q(.80, 15.95, -.72)]
    for g in (1, -1):
        r = [p * [g, 1, 1] for p in ring]
        s.panel('glass', 6, 6, lambda t, u: (r[0] * (1 - u) + r[1] * u) * (1 - t) + (r[3] * (1 - u) + r[2] * u) * t, 'head')
        s.tube('rim', r, .035, 'head', 6)
    for a, b in ((0, 1), (1, 2), (2, 3)):
        s.panel('glass', 4, 4, lambda t, u: (ring[a] * (1 - t) + ring[b] * t) * [1 - 2 * u, 1, 1], 'head')
    for i in (1, 2): s.tube('rim', [ring[i], ring[i] * [-1, 1, 1]], .035, 'head', 6)
    # Headset: a round pad over each ear, a grey ring, a band over the hair, and the microphone.
    for g in (1, -1):
        s.box('dark', [g * 1.10, 16.55, .22], [.22, .52, .50], 'head', .75)
        s.ring('steel', [g * 1.34, 16.58, .22], .38, .15, 'head', 'x', 12, 28)
        s.box('dark', [g * 1.30, 16.58, .22], [.05, .28, .28], 'head', 1)
        s.box('dark', [g * 1.18, 17.05, .02], [.17, .22, .42], 'head', .4); s.box('dark', [g * 1.12, 16.02, .05], [.17, .22, .30], 'head', .4)
    s.tube('dark', [[1.13 * cos(a), 16.75 + 1.18 * sin(a), .12] for a in np.linspace(.15, pi - .15, 24)], .09, 'head', 8)
    s.tube('dark', [[-1.16, 16.35, .45], [-1.08, 16.05, 1.05], [-.78, 15.88, 1.55], [-.36, 15.84, 1.86]], .035, 'head', 6)
    s.ball('dark', [-.30, 15.86, 1.90], [.15, .13, .12], 'head', 6)
    # The dark ring below the chin, where the helmet locks to the collar.
    s.tube('dark', [[1.02 * sin(a), 15.42 - .16 * cos(a), .42 + 1.10 * cos(a)] for a in np.linspace(0, 2 * pi, 40)[:-1]], .13, 'head', 8, True)


def hair(s):
    # A cap over the skull, and two long curtains from the middle parting. Smooth, dark, with a little shine.
    def cap(t, u):
        a = 2 * pi * u; b = -.15 + (pi / 2 + .15) * t; f = cos(a)
        hair_line = 1.22 * ramp(f, .25, .80)                          # leaves the forehead free
        b = b + (hair_line) * (1 - t) ** 1.0
        k = 1 + .02 * sin(30 * a) * (1 - t)
        return np.array([1.06 * k * cos(b) * sin(a), 16.58 + 1.22 * sin(b), .42 + (1.26 if f > 0 else 1.10) * k * cos(b) * cos(a)])
    s.panel('hair', 20, 72, cap, 'head', lambda t, u: (u * 3, t))
    for g in (1, -1):
        def curtain(t, u, g=g):
            # u: 0 at the parting by the face, 1 behind the ear. t: 0 on top, 1 at the tips.
            a = g * (.06 + 1.85 * u); y = 17.72 - 2.75 * t + .10 * u
            wide = np.interp(t, [0, .16, .35, .6, .85, 1], [.10, .62, .86, .96, .90, .78]); deep = np.interp(t, [0, .16, .4, .7, 1], [.55, 1.05, 1.24, 1.20, 1.02])
            near = np.interp(t, [0, .10, .25, .45, .7, 1], [0, .10, .40, .62, .62, .50])     # how far the front edge stands from the middle
            x = max(near * (1 - u) ** .5, wide * abs(sin(a)) ** .8) if u < .6 else wide * abs(sin(a)) ** .8
            return np.array([g * (x + .10 + .015 * sin(40 * u)), y, .42 + deep * cos(a) * (1 - .10 * t) + .03 * sin(22 * u)])
        s.panel('hair', 22, 26, curtain, lambda t, u: s.smooth_blend('head', 'neck', max(0, t - .7)), lambda t, u: (u, t))
    s.panel('hair', 14, 24, lambda t, u: [1.0 * sin(pi / 2 + pi * u) * (1 - .25 * t), 16.6 - 1.7 * t, .30 + (1.12 - .25 * t) * cos(pi / 2 + pi * u)], lambda t, u: s.smooth_blend('head', 'neck', t), lambda t, u: (u, t))


# ---------------------------------------------------------------- paint
def head_uv(uv):
    """The face gets most of the picture: its corner of the shared body picture is spread over all of it."""
    return np.stack([(uv[:, 0] - .6352) / .3648, 1 - ((1 - uv[:, 1]) - .20) / .70], 1)


def paint_face(part, src, out, N=1024):
    im = Image.open(f'{src}/skin/young_lightskinned_male_diffuse.png').convert('RGB'); w, h = im.size
    a = np.asarray(im.crop((int(w * .6352), int(h * .2), w, int(h * .9))).resize((N, N), Image.LANCZOS)).astype('f4') / 255
    soft = np.stack([ndimage.gaussian_filter(a[..., k], 3) for k in range(3)], -1); a = soft * .8 + a * .2
    a = a / a.mean((0, 1)) * np.array([.74, .62, .57])
    grey = a.mean(-1, keepdims=True); a = grey + (a - grey) * .85
    Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).save(f'{out}/nova-skin.webp', quality=90, method=6)


def paint_boots(part, out, N=1024):
    pm, hit = posmap(part, N); x, y, z = np.abs(pm[..., 0]), pm[..., 1], pm[..., 2]
    c = np.tile(rgb('#e4e3de'), (N, N, 1)); n = noise(N, 8, 2)[..., None]
    def put(mask, color, soft=1.2):
        nonlocal c
        k = ndimage.gaussian_filter(mask.astype('f4'), soft)[..., None]; c = c * (1 - k) + rgb(color) * k
    put((y > .82) & (z > -.1) & (z < 1.0) & (abs(x - 1.98) < .42), '#c98a52')       # the tongue
    put((y > .98), '#e08a44')
    for z0 in (.25, .55, .85): put((abs(z - z0) < .05) & (y > .75) & (abs(x - 1.98) < .55), '#efece4', .8)
    put(y < .26, '#cfcfc9'); put(abs(y - .29) < .025, '#77736c', .7)
    put((abs(y - .52 - .16 * np.sin(z * 2)) < .022), '#a9a59d', .7)
    put((z < -.02) & (abs(y - .60) < .14), ORANGE); put((abs(y - .46) < .05) & (z > .7), ORANGE)
    c = c * (.92 + .16 * n)
    Image.fromarray((np.clip(bleed(c, hit), 0, 1) * 255).astype('u1')).save(f'{out}/nova-boots.webp', quality=90, method=6)


def paint_cloth(out):
    # Jacket. Top half: the body, u round from the back (0) by her right, the front (.5), her left, to the back (1).
    j = Sheet(2048, 2048, SLATE)
    for x in (.30, .70): j.curve([(x, .02), (x + .012, .2), (x, .5)], SLATE_D, 3)
    j.line([(.50, 0), (.50, .52)], SLATE_D, 3); j.curve([(.40, .05), (.47, .13), (.53, .24)], SLATE_D, 4)
    j.rect(.225, .06, .05, .035, '#66738a', SLATE_D, 2)
    for x in (.02, .52): j.rect(x, .652, .46, .004, SLATE_D); j.rect(x, .568, .46, .004, INK)
    # Skirt panels, each with a hem and a seam. An orange stitch on the left one.
    for x in (.01, .34, .67):
        j.rect(x, .955, .32, .003, SLATE_D); j.line([(x + .20, .69), (x + .215, .98)], SLATE_D, 2)
    j.rect(.47, .925, .035, .008, ORANGE); j.rect(.05, .75, .06, .03, '#4f5b70')
    j.save(f'{out}/nova-jacket.webp', .05)
    v = Sheet(1024, 1024, SLATE)
    v.rect(0, .958, 1, .006, SLATE_D); v.line([(.25, 0), (.25, 1)], SLATE_D, 2); v.line([(.75, 0), (.75, 1)], SLATE_D, 2); v.line([(0, .27), (1, .27)], SLATE_D, 3)
    v.rect(.30, .30, .02, .05, ORANGE)
    v.save(f'{out}/nova-sleeves.webp', .05, 8)
    # The chest pack's plate.
    p = Sheet(1024, 1024, '#586170')
    p.curve([(.14, .30), (.30, .52), (.34, .80)], INK, 2); p.line([(.66, .10), (.66, .95)], INK, 2); p.curve([(.2, .62), (.5, .66), (.9, .60)], INK, 2)
    p.rect(.395, .335, .195, .125, ORANGE, '#3a2418', 3); p.text(.41, .345, 'NOVA 07', '#3a2418', 40); p.text(.41, .395, 'KETO-RUN', '#3a2418', 36)
    p.rect(.415, .29, .03, .018, INK); p.rect(.45, .29, .035, .018, INK)
    for i in range(4): p.rect(.415, .485 + i * .016, .10 - .02 * (i % 2), .009, INK)
    p.rect(.24, .55, .08, .03, '#434d5e')
    p.save(f'{out}/nova-pack.webp', .04)
    t = Sheet(512, 512, '#c9794a'); t.rect(.1, .1, .8, .22, '#e8a071'); t.rect(.2, .17, .5, .05, INK); t.rect(.1, .45, .8, .4, '#d9c3b0')
    for i in range(6): t.rect(.18, .5 + i * .055, .6 - .1 * (i % 3), .02, '#6b5a50')
    t.save(f'{out}/nova-tag.webp', .04)
    # Trousers: thin black panel lines and one small orange square. Each leg has half: .25 / .75 is its front.
    q = Sheet(2048, 2048, WHITE)
    for k in (0, .5):
        m = lambda x: k + x if k == 0 else 1 - x
        q.curve([(m(.02), .30), (m(.10), .36), (m(.17), .44), (m(.20), .58)], LINE, 5); q.curve([(m(.33), .16), (m(.335), .32), (m(.31), .55)], LINE, 5)
        q.curve([(m(.21), .20), (m(.215), .35), (m(.235), .56)], LINE, 4); q.curve([(m(.33), .30), (m(.40), .36), (m(.48), .33)], '#23262a', 5)
        q.curve([(m(.40), .36), (m(.42), .48), (m(.40), .58)], LINE, 4); q.line([(m(0), .93), (m(.5), .93)], LINE, 2)
        q.rect(m(.27) - .013, .455, .026, .030, ORANGE); q.rect(m(.27) - .008, .4605, .016, .019, WHITE); q.rect(m(.27) - .003, .4665, .006, .007, ORANGE)
        q.rect(m(.26) - .018, .885, .030, .010, ORANGE); q.rect(m(.27) - .014, .902, .024, .016, '#f0b392')
    q.save(f'{out}/nova-legs.webp', .025, 5)
    a = Sheet(1024, 1024, '#dde2de')
    a.curve([(.02, .30), (.12, .22), (.25, .19), (.38, .22), (.48, .30)], LINE, 2); a.rect(.29, .40, .05, .02, ORANGE); a.rect(.30, .43, .035, .03, '#f0b392')
    a.save(f'{out}/nova-armor.webp', .025, 6)
