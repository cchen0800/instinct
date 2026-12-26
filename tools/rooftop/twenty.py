"""TWENTY, the cyborg soldier: a huge matte black armored body over a dark suit, a cracked bone-white face plate
with a red triangle, hoses at the neck, a red camera light beside the head, round bolts and white "20" marks.

The suit is MakeHuman's own body, made heavier. All armor and paint is original. His rifle is made in the game.
"""
from math import sin, cos, pi
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from sewing import Sewing, Sheet, noise, profile, ramp, rot, spow

RED = '#d8383a'


def dress(parts, bones, positions, names, src, out, model):
    s = Sewing(bones, positions, names)
    skin = parts['skin']; v = skin['v'].copy(); x, y, z = v.T
    # The suit: his body without the head, swollen where the armor needs bulk under it.
    sel = (v[:, 1] < 15.6)[skin['f']].all(1)
    n = normals(dict(skin, v=v)); grow = .10 + .16 * np.clip((13.9 - y) / 2, 0, 1) * (np.abs(x) < 2.2) * (y > 9)
    result = dict(suit=dict(skin, v=v + n * grow[:, None], f=skin['f'][sel], ft=skin['ft'][sel], m={}))
    body(s); arms(s); legs(s); head(s)
    paint(out)
    result.update(s.finish())
    return result


def normals(p):
    v, f = p['v'], p['f']; n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def frame(d, up=(0, 0, 1)):
    """A turn whose y axis lies along d and whose z axis is as near `up` as it can be."""
    y = np.asarray(d, float); y = y / np.linalg.norm(y); z = np.asarray(up, float)
    if abs(y @ z) > .96 * np.linalg.norm(z): z = np.array([0, 1., 0]) if abs(y[1]) < .9 else np.array([1., 0, 0])
    z = z - y * (z @ y); z /= np.linalg.norm(z)
    return np.stack([np.cross(y, z), y, z], 1)


# Pictures: 'plate' is one sheet with a plain area and small marks. Every part says which area it shows.
PLAIN = lambda t, u: (.02 + .46 * u, .98 - .46 * t)


def plate(s, name, point, weight, thick=.10, rows=16, cols=24, uv=PLAIN):
    """A bent plate with a rounded edge that stands off what it covers. point(t, u, out)."""
    def p(t, u):
        e = min(1, 22 * min(u, 1 - u)) ** .7 * min(1, 22 * min(t, 1 - t)) ** .7
        return point(t, u, -.12 + (thick + .12) * e)
    s.panel(name, rows, cols, p, weight, uv)


def facet(q, n=6, off=0.0, k=.85):
    """How far out a section with n flat faces stands at angle q. A face looks towards q = off."""
    w = pi / n; r = (q - off + w) % (2 * w) - w
    return 1 + k * (min(1 / cos(r), 1 / cos(w) * .965) - 1)


def bolt(s, at, face, bone, r=.13, name='steel'):
    """A round bolt: a ring with a dark middle, facing `face`."""
    m = frame(face)
    a = np.asarray(at, float)
    s.tube(name, [a + m @ np.array([r * cos(q), .02, r * sin(q)]) for q in np.linspace(0, 2 * pi, 15)[:-1]], r * .34, bone, 6, True)
    s.box('hole', a, [r * .8, .03, r * .8], bone, 1, m, n=4)


TRUNK = profile([(9.0, 1.75, 1.22), (9.8, 1.62, 1.12), (10.7, 1.62, 1.12), (11.6, 1.95, 1.30), (12.6, 2.45, 1.55), (13.5, 2.62, 1.62), (14.2, 2.30, 1.42), (14.8, 1.55, 1.10), (15.2, 1.05, .9)])


def trunk(y, a, out=0.0):
    r, d = TRUNK(y); return np.array([(r + out) * spow(sin(a), .82), y, .02 + (d + out) * spow(cos(a), .82)])


def body(s):
    # Under the plates: a ribbed dark waist and chest.
    s.panel('suit2', 30, 48, lambda t, u: trunk(9.2 + 5.9 * t, 2 * pi * u, -.10 + .03 * sin(26 * t) * ramp(.45 - t, 0, .2)), lambda t, u: s.spine(9.2 + 5.9 * t), lambda t, u: (u * 3, t * 3))
    # The breastplate: one wide shield over both sides of the chest, with a soft swell on each and a point below.
    def breast(t, u, out):
        a = -1.36 + 2.72 * u; k = abs(a / 1.36); low = 11.95 + 1.15 * max(0, k - .18) ** 1.15 + (.10 if k > .18 else 0); y = low + (14.86 - .34 * k - low) * t
        swell = .20 * ramp(t, .0, .42) * (1 - .75 * ramp(t, .55, 1)) * ramp(k, .04, .20) * (1 - .5 * ramp(k, .7, 1))
        return trunk(y, a, out + swell)
    plate(s, 'plate', breast, 'chest', .24, 34, 60, lambda t, u: (.52 + .46 * u, .98 - .46 * t))
    # Belly shield: hangs from the breastplate and narrows to the belt.
    def belly(t, u, out):
        y = 9.75 + 2.45 * t; w = np.interp(t, [0, .15, .8, 1], [.42, .58, .62, .40]); return trunk(y, (u - .5) * 2 * w, out + .08)
    plate(s, 'plate', belly, lambda t, u: s.spine(9.75 + 2.45 * t), .18, 18, 18)
    for g in (1, -1):
        def side(t, u, out, g=g):
            y = 11.0 + 1.5 * t; return trunk(y, g * (.95 + .75 * u - .15 * t), out + .02)
        plate(s, 'plate', side, lambda t, u: s.spine(11 + 1.5 * t), .10, 10, 12)
        def back(t, u, out, g=g):
            y = 11.4 + 3.1 * t; return trunk(y, g * (pi - .10 - 1.05 * u), out + .10 * sin(pi * t))
        plate(s, 'plate', back, 'chest', .24, 16, 16)
        # Neck muscle plates, from the neck down to the shoulder.
        a, b = np.array([g * .55, 16.0, -.32]), np.array([g * 2.55, 14.62, -.18])
        s.box('plate', (a + b) / 2, [.62, np.linalg.norm(b - a) * .58, .90], s.smooth_blend('chest', 'clav' + ('L' if g > 0 else 'R'), .4), .62, frame(b - a), PLAIN, 8)
        for (yy, aa) in ((14.25, .95), (12.75, .92), (13.35, 1.22)): p = trunk(yy, g * aa, .27); bolt(s, p, [g * sin(aa), .1, cos(aa)], 'chest', .11)
        for (yy, aa) in ((11.75, .38), (10.2, .32)): p = trunk(yy, g * aa, .28); bolt(s, p, [g * sin(aa), 0, cos(aa)], s.spine(yy), .12)
        # Ribbed hoses down the sides of the belly.
        pts = [trunk(yy, g * aa, .16) for yy, aa in ((12.35, 1.0), (11.7, .92), (11.0, .86), (10.3, .80), (9.7, .66))]
        hose(s, pts, .13, lambda k: s.spine(np.interp(k, [0, 1], [12.35, 9.7])))
        hose(s, [trunk(yy, g * aa, .10) for yy, aa in ((12.5, 1.5), (11.7, 1.35), (10.9, 1.25), (10.2, 1.18))], .10, lambda k: s.spine(np.interp(k, [0, 1], [12.5, 10.2])))
    # A diagonal strap with a clasp, two flat pouches on his right, and a big lens by the hip.
    s.panel('strap', 20, 5, lambda t, u: trunk(11.0 + 1.25 * t + (u - .5) * .42, -1.35 + 1.45 * t, .30 + .04 * sin(pi * u)), lambda t, u: s.spine(11.5))
    bolt(s, trunk(12.2, .02, .42), [0, 0, 1], 'chest', .17)
    for k in (0, 1): s.box('strap', trunk(11.05 - .62 * k, -1.02 + .06 * k, .52), [.86, .28, .52], 'pelvis' if k else s.spine(10.5), .30, rot([0, 1, 0], -58) @ rot([0, 0, 1], 9), n=9)
    p = trunk(9.85, -.62, .62); m = frame([-.55, .15, .8]); s.box('strap', p, [.38, .40, .38], 'pelvis', .9, m)
    for r, q in ((.44, .36), (.32, .42)): s.tube('steel', [p + m @ np.array([r * cos(a), q, r * sin(a)]) for a in np.linspace(0, 2 * pi, 25)[:-1]], .055, 'pelvis', 8, True)
    s.box('lens', p + m @ np.array([0, .38, 0]), [.30, .05, .30], 'pelvis', 1, m, n=5)
    # Belt and the plate that hangs from it, with the small red triangle.
    s.panel('strap', 5, 48, lambda t, u: trunk(9.45 + .5 * t, 2 * pi * u, .12 + .05 * sin(pi * t)), 'pelvis')
    def apron(t, u, out):
        y = 7.75 + 1.95 * t; w = np.interp(t, [0, .3, 1], [.20, .46, .62]); return np.array([(u - .5) * 2 * w, y, 1.28 + .10 * t + .22 * cos((u - .5) * 2.4) + out - .30 * (1 - t)])
    plate(s, 'plate', apron, 'pelvis', .14, 12, 14, lambda t, u: (.76 + .20 * u, .50 - .18 * t))


def hose(s, pts, r, weight, rings=26, name='hose'):
    """A bent ribbed hose through a few points."""
    from scipy.interpolate import CubicSpline
    p = np.array(pts, float); f = CubicSpline(np.linspace(0, 1, len(p)), p); n = rings * 2
    ks = [i / n for i in range(n + 1)]
    line = [f(k) for k in ks]; rr = [r * (1.05 if i % 2 else .95) for i in range(n + 1)]
    s.tube(name, line, rr, [weight(k) for k in ks] if callable(weight) else weight, 8)


def arms(s):
    for side, g in (('L', 1), ('R', -1)):
        a, b, c = [s.joints[q + side] for q in ('arm', 'fore', 'hand')]
        up, low = b - a, c - b; U, D = np.linalg.norm(up), np.linalg.norm(low)
        # The shoulder: a very large rounded shell with flat faces, open below.
        m = frame(up * [1, 1, 1], [0, .3, 1]); w = s.smooth_blend('clav' + side, 'arm' + side, .55); hub = a + [g * .16, .16, 0]
        def pauldron(t, u, g=g):
            q = 2 * pi * u; o = max(0, sin(q)); low = -1.36 - .36 * o + .42 * abs(cos(q)) ** 3 * (sin(q) < .5)
            h = low + (1.26 - low) * max(0, t - .06) / .94 if t > .06 else low + (.06 - t) * 1.2
            r = np.interp(h, [-1.8, -.9, -.1, .50, .96, 1.20, 1.26], [1.44, 1.66, 1.72, 1.54, .98, .36, 0]) * (.80 if t < .02 else .93 if t < .05 else 1); f = facet(q, 6, pi / 2)
            return hub + np.array([g * (.06 + r * f * sin(q) * .95), h * 1.06 - .30 * r * sin(q) * ramp(h, -1.4, .6) - .10 * o, r * f * 1.10 * cos(q)])
        s.panel('mark', 34, 72, pauldron, w, lambda t, u, g=g: (u if g > 0 else 1 - u, .5 - .5 * t))
        for q, h in ((-.80, .30), (1.05, .25), (-.40, -.80)):
            d = np.array([g * cos(q), .12, sin(q)]); bolt(s, hub + np.array([g * 1.60 * cos(q), h, 1.72 * sin(q)]), d, w, .15)
        # Upper arm, elbow, forearm: big smooth shells with a dark joint between.
        s.box('plate', a + up * .60, [.66, U * .44, .74], 'arm' + side, .42, m, PLAIN, 12)
        s.box('strap', b, [.52, .52, .52], s.smooth_blend('arm' + side, 'fore' + side, .5), 1)
        for z in (.50, -.50): bolt(s, b + m @ np.array([g * .12, 0, z]), m @ np.array([0, 0, np.sign(z)]), s.smooth_blend('arm' + side, 'fore' + side, .5), .17)
        n = frame(low, [0, 1, 0])
        def fore(t, u):
            q = 2 * pi * u; h = .12 + .84 * t; r = np.interp(t, [0, .08, .35, .8, .95, 1], [.45, .68, .84, .62, .56, .40]) * .95; f = facet(q, 6, .3)
            return b + low * h + n @ np.array([r * f * cos(q), 0, r * f * .92 * sin(q)])
        s.panel('plate', 24, 60, fore, lambda t, u: s.smooth_blend('fore' + side, 'twist' + side, t * .8), PLAIN)
        def ridge(t, u, out):
            h = .16 + .70 * t; q = -.62 + 1.24 * u; r = np.interp(t, [0, .3, 1], [.74, .86, .62]) + out; return b + low * h + n @ np.array([r * sin(q), 0, r * cos(q)])
        plate(s, 'plate', ridge, lambda t, u: s.smooth_blend('fore' + side, 'twist' + side, t * .8), .16, 14, 12)
        s.tube('strap', [c - low * .07 + n @ np.array([.50 * cos(q), 0, .46 * sin(q)]) for q in np.linspace(0, 2 * pi, 23)[:-1]], .16, 'hand' + side, 8, True)
        for z in (1, -1): bolt(s, c - low * .07 + n @ np.array([z * .62, 0, 0]), n @ np.array([z, 0, 0]), 'hand' + side, .13)
        # The hand: a plated back and knuckles over the closed fist.
        h = low / D
        s.box('plate', c + h * .52 + n @ np.array([0, 0, .30]), [.46, .46, .20], 'hand' + side, .4, n, PLAIN, 7)
        for k in range(4): s.box('strap', c + h * 1.05 + n @ np.array([-.33 + .22 * k, 0, .20]), [.11, .20, .24], 'hand' + side, .5, n, n=5)
        hose(s, [a + up * .28 + m @ np.array([-g * .1, 0, -.86]), a + up * .75 + m @ np.array([0, 0, -1.05]), b + low * .15 + [0, .1, -.80], b + low * .45 + n @ np.array([.3, 0, .72])], .05, 'arm' + side, 14)


LEG = profile([(4.9, .86, .92), (5.6, 1.02, 1.12), (6.6, 1.18, 1.27), (7.8, 1.28, 1.36), (8.8, 1.20, 1.30), (9.7, .80, 1.0)])


def legs(s):
    for side, g in (('L', 1), ('R', -1)):
        hip = lambda y, g=g: np.array([g * (1.46 + (1.14 - 1.46) * ramp(y, 5.3, 9.6) + .12 * sin(pi * ramp(y, 5, 9.6))), y, .27 + (.0 - .27) * ramp(y, 5.3, 9.5)])
        # One long smooth shell round the thigh, with the number on its outer front.
        def thigh(t, u, g=g):
            y = 4.95 + 4.55 * t; q = 2 * pi * u; r, d = LEG(y); end = min(1, 10 * min(t, 1 - t)) ** .5
            f = facet(q, 7, g * .9) * .95 * (.88 + .12 * end); return hip(y) + [r * sin(q) * f, 0, d * cos(q) * f]
        s.panel('mark', 30, 70, thigh, lambda t, u: s.smooth_blend('thigh' + side, 'pelvis', ramp(t, .72, 1) * .5), lambda t, u: (u, 1 - .5 * t))
        def guard(t, u, out, g=g):
            y = 5.4 + 3.2 * t; q = g * (.15 + 1.5 * u); r, d = LEG(y); return hip(y) + [(r + out) * spow(sin(q), .9), 0, (d + out) * spow(cos(q), .9)]
        bolt(s, hip(8.9) + [g * 1.02, 0, .92], [g * .75, .1, .66], 'thigh' + side, .22); bolt(s, hip(8.1) + [g * 1.26, .2, .3], [g, .05, .2], 'thigh' + side, .14)
        k = s.joints['shin' + side]; f = s.joints['foot' + side]
        jw = s.smooth_blend('thigh' + side, 'shin' + side, .5)
        # The knee: a dark joint, chrome hinges at both sides, and a block plate in front.
        s.box('strap', k, [.66, .60, .70], jw, .8)
        for q in (1, -1):
            at = k + [q * .74, .05, 0]; bolt(s, at, [q, 0, 0], jw, .30, 'chrome'); s.box('chrome', at + [q * .03, 0, 0], [.10, .22, .22], jw, 1, n=5)
        s.box('plate', k + [0, -.05, .78], [.58, .56, .22], 'shin' + side, .34, rot([1, 0, 0], -6), PLAIN, 9)
        d = f - k
        def shin(t, u, g=g):
            q = 2 * pi * u; h = .13 + .78 * t; r = np.interp(t, [0, .06, .3, .75, 1], [.55, .82, .96, .76, .74]); z = 1 + .16 * (cos(q) < 0) * sin(pi * min(1, t * 1.6)) + .10 * max(0, cos(q)) ** 3
            f = facet(q, 6, .5) * .97; return k + d * h + [r * f * sin(q), 0, r * z * f * cos(q) - .04]
        s.panel('plate', 26, 60, shin, lambda t, u: s.smooth_blend('shin' + side, 'foot' + side, ramp(t, .85, 1) * .5), PLAIN)
        def greave(t, u, out):
            q = -.75 + 1.5 * u; h = .16 + .62 * t; r = np.interp(t, [0, .3, 1], [.92, 1.02, .80]) + out; return k + d * h + [r * sin(q), 0, r * 1.10 * cos(q)]
        plate(s, 'plate', greave, 'shin' + side, .16, 14, 14)
        bolt(s, k + d * .30 + [g * .98, 0, .15], [g, 0, .1], 'shin' + side, .13)
        for z in (.18, -.22): hose(s, [k + [z, -.45, -.55], k + d * .3 + [z, 0, -1.10], k + d * .8 + [z, 0, -.80]], .09, 'shin' + side, 16)
        # Heavy boots: a broad sole, a toe cap, an ankle cuff.
        w = 'foot' + side; cx = f[0]
        s.box('strap', [cx, .22, .42], [.74, .22, 1.52], w, .32, n=9); s.box('plate', [cx, .62, 1.10], [.68, .42, .84], w, .5, None, PLAIN, 9)
        s.box('plate', [cx, .92, .05], [.70, .58, .86], w, .5, None, PLAIN, 9); s.box('plate', [cx, .70, -.72], [.52, .46, .34], w, .45, None, PLAIN, 7)
        s.box('strap', [cx, 1.06, .72], [.60, .16, .30], w, .4, rot([1, 0, 0], 32), n=6)


def head(s):
    c = np.array([0, 17.02, .62]); H = 'head'
    # The skull: black behind, bone white in front. Both are one smooth egg, split at the ears.
    def egg(b, a, out=0.0):
        f = cos(a); jaw = ramp(-sin(b), .1, 1.0)
        r = (1.0 + out) * (1 - .58 * jaw); d = ((1.24 if f > 0 else 1.18) + out) * (1 - .10 * jaw)
        return c + [r * cos(b) ** .85 * spow(sin(a), .95), ((1.30 if b > 0 else 1.46) + out) * sin(b), d * cos(b) ** .85 * spow(f, .95) + .16 * jaw]
    s.panel('shell', 22, 40, lambda t, u: egg(-1.0 + 2.5 * t, 1.35 + (2 * pi - 2.7) * u, -.03), H, PLAIN)
    # The face: a tall plate from the crown to just above the mouth, and a second one for the jaw, with a dark slit between.
    def face(t, u):
        a = (u - .5) * 2 * np.interp(t, [0, .10, .12, .34, .37, .62, .65, 1], [1.30, 1.30, 1.42, 1.42, 1.30, 1.30, 1.46, 1.46]); low = -.36 + .30 * abs(a / 1.45) ** 1.1 - .12 * max(0, 1 - abs(a) * 2.4); b = low + (1.56 - low) * t
        e = min(1, 16 * min(u, 1 - u)) ** .5 * min(1, 14 * t) ** .5
        brow = .05 * np.exp(-((b + .02) / .22) ** 2) * (abs(a) < 1.1)
        return egg(b, a, -.05 + .13 * e + brow)
    s.panel('bone', 30, 44, face, H, lambda t, u: (u, .62 - .62 * t))
    def jaw(t, u):
        a = (u - .5) * 2.5; top = -.36 - .085 * (1 - ramp(abs(a), .55, 1.0)) + .30 * abs(a / 1.45) ** 1.1 - .12 * max(0, 1 - abs(a) * 2.4); b = -1.02 + .22 * abs(a) + (top + 1.02 - .22 * abs(a)) * t
        e = min(1, 12 * min(u, 1 - u)) ** .5 * min(1, 9 * min(t, 1 - t)) ** .5
        return egg(b, a, -.05 + .13 * e) + [0, 0, .06 * cos(a)]
    s.panel('bone', 14, 34, jaw, H, lambda t, u: (u, .98 - .34 * t))
    s.panel('hole', 8, 30, lambda t, u: egg(-.75 + .75 * t, (u - .5) * 2.6, -.05), H)
    # Ear discs, the cable from one of them, and the camera with its red light on the far side.
    for g in (1, -1):
        m = frame([g, 0, 0]); p = c + [g * .98, -.10, -.18]
        s.box('plate', p, [.46, .20, .46], H, .5, m, lambda t, u: (.55 + .18 * u, .74 + .2 * t), 9); s.tube('strap', [p + m @ np.array([.46 * cos(q), .06, .46 * sin(q)]) for q in np.linspace(0, 2 * pi, 25)[:-1]], .09, H, 8, True)
        s.box('strap', p + [g * .16, 0, 0], [.09, .24, .24], H, .8, n=6)
        s.box('strap', p + [0, -.52, .10], [.18, .20, .22], H, .5, n=6)
    hose(s, [c + [-1.05, .0, -.50], c + [-1.25, -.2, -1.2], c + [-1.3, -1.3, -1.9], np.array([-1.3, 14.0, -1.75]), np.array([-1.2, 12.6, -1.65])], .035, lambda k: s.smooth_blend('head', 'chest', ramp(k, .1, .7)), 18, 'strap')
    p = c + [1.20, -.28, .62]; s.box('strap', p, [.20, .20, .42], H, .5, rot([0, 1, 0], 12), n=8); s.box('strap', p + [-.18, 0, -.25], [.16, .12, .2], H, .5, n=5)
    s.box('red', p + [.10, 0, .43], [.11, .11, .05], H, 1, rot([0, 1, 0], 12), n=6); s.tube('steel', [p + [.10 + .13 * cos(q), .13 * sin(q), .41] for q in np.linspace(0, 2 * pi, 17)[:-1]], .035, H, 6, True)
    # The neck: a dark core and many hoses from the back of the head and the jaw down to the chest.
    s.tube('suit2', [[0, 14.6, -.05], [0, 15.5, .10], [0, 16.5, .36]], [1.15, .92, .78], [s.smooth_blend('chest', 'head', k) for k in (0, .5, 1)], 20)
    down = lambda k: s.smooth_blend('head', 'chest', ramp(k, .1, .85))
    for g in (1, -1):
        for i, (a0, y0, a1, y1, bulge, r) in enumerate(((.38, 15.95, .42, 14.80, .10, .16), (.95, 16.1, .80, 14.82, .16, .22), (1.5, 16.35, 1.15, 14.85, .26, .25), (2.05, 16.5, 1.55, 14.95, .32, .24), (2.6, 16.5, 2.05, 15.05, .26, .22))):
            top = np.array([g * .74 * sin(a0), y0, (.42 + .82 * cos(a0))]); end = np.array([g * 1.42 * sin(a1), y1, .05 + 1.28 * cos(a1)]); mid = (top + end) / 2 + np.array([g * sin(a0), .12, cos(a0)]) * bulge
            hose(s, [top, mid, end], r, down, 22 if i % 2 else 5, 'hose' if i % 2 else 'strap')
            q = top * .25 + mid * .75 + [0, -.05, 0]
            for z in (0, .22): s.ring('steel' if z else 'strap', q + [0, z, 0], r * 1.04, .05, down(.7), 'y', 6, 16)
        hose(s, [[g * .60, 16.6, -.50], [g * 1.0, 16.4, -1.2], [g * 1.45, 15.7, -1.2], [g * 1.8, 14.9, -.85]], .25, down, 14, 'strap')


# ---------------------------------------------------------------- paint
def stencil(px): return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Black.ttf', px)


def wear(path, base, N, marks, seed, chips=1.0):
    """Matte black paint: a faint green-blue tone, dust, fine scratches and worn edges, then the white marks, rubbed off in places."""
    a = np.ones((N, N, 3)) * np.array(base); n1, n2 = noise(N, 5, seed), noise(N, 60, seed + 1); r = np.random.default_rng(seed)
    a = a * (.80 + .40 * n1[..., None]) * (.90 + .20 * n2[..., None])
    im = Image.new('L', (N, N), 0); d = ImageDraw.Draw(im)
    for _ in range(int(N * .35 * chips)):
        x, y = r.random(2) * N; l = r.random() ** 3 * N * .05; q = r.random() * pi; d.line([x, y, x + l * cos(q), y + l * sin(q)], fill=int(40 + 90 * r.random()), width=1)
    a = a + (np.asarray(im) / 255 * .22)[..., None]
    m = np.asarray(marks.resize((N, N), Image.LANCZOS)).astype('f4') / 255; k = m[..., 3:] * np.clip((n2 * .7 + n1 * .5 - .22) * 6, 0, 1)[..., None]
    a = a * (1 - k) + m[..., :3] * k
    Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).save(path, quality=90, method=6)


def triangle(d, x, y, w, color=RED, cut=True):
    d.polygon([(x - w, y - w * .85), (x + w, y - w * .85), (x, y + w * .95)], fill=color)
    if cut: d.polygon([(x - w * .42, y - w * .42), (x + w * .55, y - w * .42), (x + w * .1, y + w * .1)], fill=(20, 22, 24, 255)); d.line([(x - w * .2, y - w * .1), (x + w * .5, y - w * .75)], fill=(20, 22, 24, 255), width=max(2, int(w * .12)))


def paint(out):
    N = 2048; ink = (9, 10, 11, 255); lift = (58, 63, 64, 255); w = (222, 222, 214, 255)
    # Plain plates (lower half, left): seams, an inset panel, small signs and rubbed edges, shared by every small plate.
    m = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(m)
    x0, x1, y0, y1 = N * .02, N * .48, N * .52, N * .98
    d.rectangle([x0, y0, x1, y1], outline=lift, width=11)
    for pts in ([(x0, y0 + 300), (x0 + 330, y0 + 300), (x0 + 400, y0 + 230), (x1, y0 + 230)], [(x0 + 210, y0), (x0 + 210, y0 + 300)], [(x0, y1 - 210), (x0 + 520, y1 - 210), (x0 + 580, y1 - 150), (x1, y1 - 150)], [(x0 + 640, y0 + 230), (x0 + 640, y1 - 150)]):
        d.line(pts, fill=ink, width=9); d.line([(a, b + 8) for a, b in pts], fill=lift, width=3)
    d.rectangle([x0 + 690, y0 + 330, x0 + 850, y0 + 520], outline=ink, width=7); d.rectangle([x0 + 60, y1 - 150, x0 + 170, y1 - 128], fill=w); d.rectangle([x0 + 720, y0 + 90, x0 + 780, y0 + 108], fill=w)
    # The breastplate (lower half, right). It is three times as wide as it is tall, so its marks are drawn narrow.
    def tri(cx, cy, wd, ht):
        d.polygon([(cx - wd, cy - ht), (cx + wd, cy - ht), (cx, cy + ht)], fill=RED)
        d.polygon([(cx - wd * .30, cy - ht * .52), (cx + wd * .52, cy - ht * .52), (cx + wd * .02, cy + ht * .26)], fill=(24, 27, 28, 255)); d.line([(cx - wd * .72, cy - ht * .42), (cx + wd * .2, cy - ht * .12), (cx + wd * .5, cy - ht * .6)], fill=(24, 27, 28, 255), width=12)
    bx, by, bw = N * .52, N * .52, N * .46
    tri(bx + bw * .53, by + bw * .40, 66, 215)
    mid = bx + bw / 2
    for g in (1, -1):
        for pts in ([(mid + g * 62, by + 20), (mid + g * 62, by + bw * .62), (mid + g * 100, by + bw * .80), (mid + g * 70, by + bw - 10)], [(mid + g * 100, by + bw * .80), (mid + g * 300, by + bw * .72), (mid + g * 460, by + bw * .5)], [(mid + g * 390, by + 10), (mid + g * 350, by + bw * .3), (mid + g * 460, by + bw * .38)]): d.line(pts, fill=ink, width=8); d.line([(a + 6, b + 6) for a, b in pts], fill=lift, width=3)
    d.rectangle([bx + bw * .70, by + bw * .74, bx + bw * .72, by + bw * .78], fill=w); d.rectangle([bx + bw * .24, by + bw * .12, bx + bw * .27, by + bw * .15], fill=w); d.rectangle([bx, by, bx + bw, by + bw], outline=lift, width=9)
    # The apron's small triangle.
    d.rectangle([N * .74, N * .30, N * .98, N * .51], outline=lift, width=8); d.polygon([(N * .835, N * .395), (N * .885, N * .395), (N * .86, N * .455)], fill=RED); d.polygon([(N * .852, N * .405), (N * .872, N * .405), (N * .861, N * .428)], fill=(24, 27, 28, 255)); d.rectangle([N * .845, N * .365, N * .875, N * .375], fill=w)
    wear(f'{out}/twenty-plate.webp', (.118, .156, .158), N, m, 3)
    # Shoulders (upper half) and thighs (lower half): once round is the whole width, and a number faces out on each side.
    m = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(m)
    def number(x, y, px, sub):
        d.text((x, y), '20', font=stencil(px), fill=w, anchor='mm'); d.text((x, y + px * .62), sub, font=stencil(int(px * .30)), fill=w, anchor='mm')
        for k in (-.33, .33): d.rectangle([x + k * px * 1.0 - px * .022, y - px * .5, x + k * px * 1.0 + px * .022, y + px * .42], fill=(34, 38, 38, 255))
    for y in (.045, .40, .455, .60, .955): d.line([(0, N * y), (N, N * y)], fill=ink, width=8); d.line([(0, N * y + 8), (N, N * y + 8)], fill=lift, width=3)
    for x in (.05, .36, .50, .64, .95): d.line([(N * x, N * .045), (N * x + 34, N * .40)], fill=ink, width=7); d.line([(N * x, N * .60), (N * x - 30, N * .955)], fill=ink, width=7); d.line([(N * x + 7, N * .60), (N * x - 23, N * .955)], fill=lift, width=3)
    for x in (.21, .79): number(int(N * x), int(N * .175), 290, 'UNIT V')
    for x in (.16, .84): number(int(N * x), int(N * .74), 225, 'UNIT V')
    for x in (.40, .58, .30, .70): d.rectangle([N * x, N * .10, N * x + 46, N * .10 + 14], fill=w); d.rectangle([N * x, N * .93, N * x + 60, N * .93 + 12], fill=w)
    wear(f'{out}/twenty-mark.webp', (.118, .156, .158), N, m, 11)
    # The face: bone white, cracked, with dirt in the cracks and one red triangle.
    F = 1024; a = np.ones((F, F, 3)) * np.array([.78, .765, .70]); n1, n2 = noise(F, 4, 21), noise(F, 40, 22); a *= (.86 + .20 * n1[..., None]) * (.95 + .10 * n2[..., None])
    m = Image.new('L', (F * 2, F * 2), 0); d = ImageDraw.Draw(m); r = np.random.default_rng(5)
    def crack(x, y, q, l, w):
        for _ in range(int(l / 14)):
            q += (r.random() - .5) * 1.1; nx, ny = x + 14 * cos(q), y + 14 * sin(q); d.line([x, y, nx, ny], fill=255, width=int(max(2, w))); x, y, w = nx, ny, w * .985
            if r.random() < .07 and l > 200: crack(x, y, q + (1 if r.random() < .5 else -1) * .9, l * .35, w * .7)
    crack(1010, 90, 1.7, 560, 11); crack(760, 700, 2.4, 300, 5); crack(1340, 620, .4, 260, 5); crack(1250, 1040, 1.2, 180, 4); crack(820, 1420, 1.4, 260, 5); crack(1230, 1500, 2.0, 200, 5)
    for _ in range(26): x, y = r.random(2) * F * 2; q = 3 + r.random() ** 2 * 14; d.ellipse([x - q, y - q * .7, x + q, y + q * .7], fill=int(120 + 120 * r.random()))
    k = np.asarray(m.resize((F, F), Image.LANCZOS)).astype('f4')[..., None] / 255; a = a * (1 - k * .95) + np.array([.08, .07, .06]) * k * .95
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')); d = ImageDraw.Draw(im); triangle(d, 590, 330, 62, '#c63a40', False)
    for x, y in ((90, 560), (934, 560), (200, 900), (824, 900), (110, 250), (914, 250)): d.ellipse([x - 9, y - 9, x + 9, y + 9], fill='#2a2a28', outline='#8f8b80', width=3)
    im.save(f'{out}/twenty-bone.webp', quality=92, method=6)
