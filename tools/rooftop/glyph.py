"""GLYPH, the swordsman drawn in letters: a wide round straw hat that hides the face, a long robe with wide sleeves,
bare feet. His cane sword is made in the game (src/rooftop/letters.ts).

Every surface is a grid of letter cells. A place in the picture is counted in cells: x is the column, y the row from
the top. The game draws one letter in each cell and picks it by the light, so the letters are sewn to the cloth.
"""
from math import sin, cos, pi
import numpy as np
from sewing import Sewing, profile, ramp, rot, spow

W, H = .31, .46  # one letter cell, in tenths of a metre


def dress(parts, bones, positions, names, src, out, model):
    s = Sewing(bones, positions, names)
    skin = parts['skin']; v = skin['v']; result = {}
    def cut(mask, across, name):
        f = skin['f'][mask[skin['f']].all(1)]
        vt = np.stack([v[:, across] / W, 1 - (20 - v[:, 1]) / H], 1)
        result[name] = dict(skin, f=f, ft=f, vt=vt, m={})
    cut(np.abs(v[:, 0]) > 4.70, 2, 'hand')
    cut(v[:, 1] < 2.6, 2, 'foot')
    robe(s); sleeves(s); hat(s)
    result.update(s.finish())
    return result


ROBE = profile([(1.3, 2.50, 2.05), (3.5, 2.42, 1.95), (6.0, 2.34, 1.84), (8.4, 2.26, 1.74), (9.7, 2.22, 1.66), (10.6, 2.20, 1.62), (12.0, 2.22, 1.60), (13.4, 2.26, 1.56), (14.2, 1.98, 1.36), (14.8, 1.46, 1.16), (15.3, 1.10, 1.02)])
TOP, HEM = 15.2, 1.35


def skin_of(y, a, out=0.0):
    r, d = ROBE(y); low = ramp(9.4 - y, 0, 7)
    fold = (.075 * sin(5 * a + .5) + .05 * sin(8 * a - 1.2)) * low + .02 * sin(3 * a + 2 * y)
    return np.array([(r + fold + out) * spow(sin(a), .92), y, .05 + (d + fold + out) * spow(cos(a), .92)])


def mixed(s, pairs):
    w = 0
    for b, k in pairs: w = w + s.weights[b] * k
    return w


def leg(s, y, a):
    """The skirt goes with both legs: each side follows its own leg, the front and the back hang between them."""
    if y > 9.9: return s.spine(y)
    left = .5 + .5 * np.clip(sin(a) * 1.05, -1, 1); k = ramp(9.9 - y, 0, 3.6) * .86; shin = ramp(6.4 - y, 0, 3.4) * .72
    return mixed(s, [('pelvis', 1 - k), ('thighL', k * left * (1 - shin)), ('thighR', k * (1 - left) * (1 - shin)), ('shinL', k * left * shin), ('shinR', k * (1 - left) * shin)])


def robe(s):
    cols, rows = 46, round((TOP - HEM) / H); y = lambda t: TOP + (HEM - TOP) * t; a = lambda u: (u - .5) * 2 * pi
    s.panel('robe', 56, 92, lambda t, u: skin_of(y(t), a(u)), lambda t, u: leg(s, y(t), a(u)), lambda t, u: (cols * u, rows * t))
    # The front edge of the robe: a bright band from the neck across the chest to the sash, then straight down to the hem.
    line = lambda yy: np.interp(yy, [1.6, 9.6, 12.4, 14.9], [.30, .34, .12, -.62])
    def lapel(t, u):
        yy = 14.9 + (1.62 - 14.9) * t; aa = line(yy) + (u - .5) * .24; return skin_of(yy, aa, .07 + .05 * sin(pi * u))
    s.panel('edge', 48, 5, lapel, lambda t, u: leg(s, 14.9 + (1.62 - 14.9) * t, line(14.9 + (1.62 - 14.9) * t)), lambda t, u: (1.4 * u, 29 * t))
    def other(t, u):
        yy = 14.9 - 2.35 * t; aa = .62 - .60 * t + (u - .5) * .22; return skin_of(yy, aa, .03 + .05 * sin(pi * u))
    s.panel('edge', 12, 5, other, lambda t, u: s.spine(14.9 - 2.35 * t), lambda t, u: (1.5 * u, 5 * t))
    # A collar that stands at the back, a sash with a knot at his side.
    s.panel('edge', 5, 40, lambda t, u: [(1.02 - .05 * t) * sin(2 * pi * u), 14.55 + (.95 + .35 * cos(2 * pi * u) * -1) * t, .05 + (.98 - .05 * t) * cos(2 * pi * u)], lambda t, u: s.smooth_blend('chest', 'neck', t * .6), lambda t, u: (22 * u, 2 * t))
    s.panel('sash', 8, 64, lambda t, u: skin_of(9.35 + 1.15 * t, 2 * pi * u, .10 + .07 * sin(pi * t)), lambda t, u: s.spine(9.35 + 1.15 * t), lambda t, u: (44 * u, 2 - 2 * t))
    k = skin_of(9.9, -1.25, .24); s.box('sash', k, [.30, .36, .34], 'pelvis', .7, None, lambda t, u: (6 * u, 2 * t))
    for q, l in ((-.2, 2.5), (.16, 3.1)):
        s.panel('sash', 14, 6, lambda t, u, q=q, l=l: k + np.array([-.06 - .25 * t + .05 * sin(5 * t), -.2 - l * t, q + (u - .5) * .55]), lambda t, u: s.smooth_blend('pelvis', 'thighR', .5 * t), lambda t, u, l=l: (1.6 * u, l / H * t))


def sleeves(s):
    for side, g in (('L', 1), ('R', -1)):
        d = s.joints['hand' + side] - s.joints['fore' + side]; d = d / np.linalg.norm(d)
        def sleeve(t, u, side=side, g=g):
            q = -.14 + 1.96 * t; c = s.arm(side, max(q, 0)).copy()
            if q < 0: c = c + (s.arm(side, 0) - s.arm(side, .2)) * (-q * 5) * .6
            tuck = max(0, 1 - t / .24) ** 1.4; c[0] -= g * .34 * tuck; c[1] -= .10 * tuck
            a = 2 * pi * u; top = np.interp(t, [0, .15, .5, 1], [.44, .54, .62, .66]); low = np.interp(t, [0, .15, .35, .6, .85, 1], [.58, .68, .80, 1.05, 1.55, 1.95]); deep = np.interp(t, [0, .15, .5, .8, 1], [.84, .86, .92, 1.12, 1.30])
            sy = sin(a); ry = (top if sy > 0 else low) * spow(sy, .95 - .2 * t); fold = 1 + (.04 * sin(4 * a + 4 * t) + .03 * sin(3 * a - 7 * t)) * ramp(t, .2, .6)
            return c + np.array([g * .55 * top * sy, ry * fold, deep * spow(cos(a), 1 - .3 * t) * fold]) + d * max(0, -sy) * ramp(t, .5, 1) * .3
        s.panel('sleeve', 34, 48, sleeve, lambda t, u, side=side: s.arm_weight(side, max(0, -.14 + 1.96 * t)), lambda t, u: (24 * u, 14 * t))


def hat(s):
    # The hat leans forward over the face, and toward the camera, so its whole round shows from the side.
    m = rot([1, 0, 0], 19) @ rot([0, 0, 1], 27); c = np.array([-.10, 16.35, .35]); R = 3.0
    def top(t, u):
        r = R * t; a = 2 * pi * u; return c + m @ np.array([r * sin(a), (.78 + .55 * (1 - t) ** 6) * (1 - t) ** 1.1 - .10 * t * t, r * cos(a)])
    s.panel('straw', 20, 72, top, 'head', lambda t, u: (84 * u, 17 * t))
    s.panel('under', 6, 48, lambda t, u: top(1 - t, u) - m @ np.array([0, .07 + .10 * t, 0]), 'head', lambda t, u: (40 * u, 6 * t))
    q = [c + m @ np.array([R * sin(a), -.12, R * cos(a)]) for a in np.linspace(0, 2 * pi, 73)[:-1]]
    s.tube('rim', q, .20, 'head', 9, True, lambda t, u: (110 * t, 3 * u))
    # What can be seen under it: a dark head, a chin, a neck.
    s.ball('dark', [0, 16.15, .40], [.80, 1.05, .95], 'head', 9, lambda t, u: (14 * u, 5 * t)); s.tube('dark', [[0, 14.4, -.05], [0, 15.6, .2]], .55, [s.weights['chest'], s.weights['neck']], 16, False, lambda t, u: (10 * u, 3 * t))

