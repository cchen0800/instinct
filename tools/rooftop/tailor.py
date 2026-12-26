"""Fit cloth panels to the fighter's joints. All dimensions are in tenths of a metre."""
from math import sin, cos, pi
import numpy as np


class Tailor:
    def __init__(self, bones, positions, names):
        self.joints = dict(zip([b[0] for b in bones], positions))
        self.weights = {n: np.eye(len(names))[names.index(b)] for n, _, b in bones}
        self.meshes = {}

    def blend(self, a, b, t):
        t = min(1, max(0, t))
        return self.weights[a] * (1 - t) + self.weights[b] * t

    def smooth_blend(self, a, b, t):
        t = min(1.0, max(0.0, t))
        s = t * t * (3.0 - 2.0 * t)
        return self.weights[a] * (1.0 - s) + self.weights[b] * s

    def surface(self, name, rows, cols, point, weight, repeat=1):
        mesh = self.meshes.setdefault(name, dict(v=[], vt=[], f=[], w=[], m={}))
        for i in range(rows + 1):
            t = i / rows
            for j in range(cols + 1):
                u = j / cols
                w = weight(t, u) if callable(weight) else self.weights[weight]
                a = len(mesh['v'])
                mesh['v'].append(point(t, u))
                mesh['vt'].append([u * repeat, 1 - t * repeat])
                mesh['w'].append(w)
                if i and j:
                    b = a - cols - 1
                    mesh['f'].extend([[b - 1, b, a], [b - 1, a, a - 1]])

    def finish(self):
        for mesh in self.meshes.values():
            for k in ('v', 'vt', 'f', 'w'):
                mesh[k] = np.array(mesh[k])
            mesh['ft'] = mesh['f']
        return self.meshes


def trench(bones, positions, names):
    tailor = Tailor(bones, positions, names)
    panel, blend, sblend = tailor.surface, tailor.blend, tailor.smooth_blend

    def spine(y):
        if y < 11.0:
            return sblend('pelvis', 'spine2', (y - 9.7) / 1.3)
        return sblend('spine2', 'chest', (y - 11.0) / 0.95)

    def bodice(y, a, extra=0.0):
        # Smooth rounded tailored shoulder yoke eliminating abrupt step into the sleeves
        ys = [9.65, 10.6, 11.6, 13.0, 13.68, 14.08, 14.38, 14.66, 14.88]
        r = np.interp(y, ys, [1.46, 1.18, 1.24, 1.50, 1.72, 1.80, 1.66, 1.18, 0.72])
        d = np.interp(y, ys, [1.03, 0.89, 0.89, 0.98, 0.99, 0.96, 0.90, 0.78, 0.68])
        fold = 0.032 * sin(7 * a + 0.8 * y) + 0.018 * cos(13 * a - 1.2 * y)
        return np.array([(r + fold + extra) * sin(a), y, 0.095 + (d + fold + extra) * cos(a)])

    panel('coat', 30, 56, lambda t, u: bodice(9.65 + t * 5.23, u * 2 * pi),
          lambda t, u: spine(9.65 + t * 5.23), 3)

    # Subtle structured trench storm-flap / shoulder yoke across upper back
    def yoke(t, u):
        y = 13.48 + t * 1.10
        a = pi + (u - 0.5) * 1.85
        lift = 0.045 * (1.0 - t) + 0.025 * sin(pi * t)
        return bodice(y, a, lift)

    panel('coat', 10, 26, yoke, lambda t, u: spine(13.48 + t * 1.10), 1.5)

    # Sleek leather belt and crisp steel buckle
    panel('belt', 6, 56, lambda t, u: bodice(10.04 + t * 0.44, u * 2 * pi, 0.095),
          lambda t, u: spine(10.04 + t * 0.44), 3)

    def buckle(t, u):
        a = 2 * pi * t
        k = 0.038 * cos(2 * pi * u)
        return [(0.38 + k) * np.sign(cos(a)) * abs(cos(a)) ** 0.30,
                10.26 + (0.24 + k) * np.sign(sin(a)) * abs(sin(a)) ** 0.30,
                1.285 + 0.042 * sin(2 * pi * u)]

    panel('steel', 36, 8, buckle, lambda t, u: spine(10.26))

    for side, s in [('L', 1), ('R', -1)]:
        # Split trench coat skirt: wider front vent & thigh/shin follow so forward legs clear cleanly in lunges
        def tail(t, u):
            a = s * (0.72 * t ** 0.55 + 0.68 * t + (pi - 1.40 * t) * u)
            wave = 0.075 * sin(11 * a + 1.4 * t) + 0.042 * sin(21 * a - 1.8 * t)
            r = 1.46 + 1.18 * t + wave * t
            d = 1.08 + 1.12 * t + wave * t
            return [r * sin(a), 10.16 - t * (6.28 + 0.32 * sin(4 * a) - 0.58 * cos(a)), 0.07 + d * cos(a) - 0.82 * t * t]

        def swing(t, u):
            # Front panel follows thigh strongly (and lower hem tracks shin slightly) so strikes never clip through
            front = max(0.0, 1.0 - u * 1.35) ** 1.35
            wt_thigh = min(1.0, t * 2.1) * (0.14 + 0.78 * front)
            wt_shin = max(0.0, (t - 0.45) / 0.55) * 0.24 * front
            wt_pelvis = max(0.0, 1.0 - wt_thigh - wt_shin)
            return (tailor.weights['pelvis'] * wt_pelvis +
                    tailor.weights['thigh' + side] * wt_thigh +
                    tailor.weights['shin' + side] * wt_shin)

        panel('coat', 24, 52, tail, swing, 4)
        # Sleek trim strip down the front vent edge
        panel('belt', 22, 3, lambda t, u: np.add(tail(t, 0.025 * u), [s * 0.022, 0, 0.026]), swing, 2)

        # Crisp notched tailored lapels lying naturally flush on the upper chest
        def lapel(t, u):
            width = np.interp(t, [0.0, 0.62, 0.68, 0.74, 0.94, 1.0], [0.0, 0.34, 0.19, 0.39, 0.36, 0.12])
            y = 11.20 + t * 3.55 + u * 0.16
            return bodice(y, s * (0.04 + 0.37 * t + width * u), 0.018 + 0.024 * sin(pi * u) + 0.012 * t)

        panel('lapels', 28, 8, lapel, lambda t, u: spine(11.20 + t * 3.55 + u * 0.16))

        # Double-breasted metal buttons
        for y in [10.92, 11.84, 12.76]:
            pos = bodice(y, 0.28 * s, 0.095)

            def stud(t, u):
                r = 0.088 * sin(pi * t)
                return pos + [r * sin(2 * pi * u), r * cos(2 * pi * u), 0.068 * cos(pi * t)]

            panel('steel', 7, 10, stud, lambda t, u: spine(y))

        # Seamless tailored sleeves with hemispherical deltoid cap tucked cleanly inside the shoulder yoke
        a, b, c = [tailor.joints[n + side] for n in ('arm', 'fore', 'hand')]

        def sleeve(t, u, extra=0.0):
            center = (a + (b - a) * (2.0 * t)).copy() if t < 0.5 else (b + (c - b) * (2.0 * t - 1.0)).copy()
            # Tuck root deeply inside shoulder socket so arm never detaches during strikes or runs
            inward = max(0.0, 1.0 - t / 0.36) ** 1.4
            center[0] -= s * 0.65 * inward
            center[1] -= 0.04 * inward
            angle = 2.0 * pi * u
            r = np.interp(t, [0.0, 0.10, 0.24, 0.44, 0.58, 0.78, 0.94, 1.0],
                          [0.56, 0.54, 0.51, 0.46, 0.44, 0.42, 0.40, 0.39])
            r = r + extra + 0.018 * sin(7 * angle + 18 * t) + 0.022 * cos(4 * angle - 28 * t)
            return center + r * np.array([s * 0.70 * sin(angle), 0.72 * sin(angle), cos(angle)])

        def arm_w(t, u):
            if t < 0.28:
                return sblend('clav' + side, 'arm' + side, t / 0.28)
            if t > 0.66:
                return sblend('fore' + side, 'twist' + side, (t - 0.66) / 0.34)
            return sblend('arm' + side, 'fore' + side, (t - 0.32) / 0.34)

        panel('coat', 26, 30, sleeve, arm_w, 2)
        # Fitted leather wrist strap cuff
        panel('belt', 5, 28, lambda t, u: sleeve(0.83 + 0.084 * t, u, 0.048),
              lambda t, u: arm_w(0.83 + 0.084 * t, u))

    return tailor.finish()
