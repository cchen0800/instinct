"""Shared helpers for the fighters made on 2026-12-26: cloth panels, hard parts and painted pictures.

All sizes are in tenths of a metre. The body faces +z, its left side is +x, and its feet stand at y = 0.
Every surface says which bone(s) it follows, so the whole outfit bends with the body.
"""
from math import sin, cos, pi
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage
from tailor import Tailor


def ramp(x, a, b):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def spow(x, e):
    return np.sign(x) * abs(x) ** e


class Sewing(Tailor):
    def panel(self, name, rows, cols, point, weight, uv=None):
        """A grid of points. `uv(t, u)` gives the place in the picture, with (0, 0) at its top left."""
        mesh = self.meshes.setdefault(name, dict(v=[], vt=[], f=[], w=[], m={}))
        for i in range(rows + 1):
            t = i / rows
            for j in range(cols + 1):
                u = j / cols
                a = len(mesh['v'])
                mesh['v'].append(np.asarray(point(t, u), float))
                x, y = uv(t, u) if uv else (u, t)
                mesh['vt'].append([x, 1 - y])
                mesh['w'].append(weight(t, u) if callable(weight) else self.weights[weight] if isinstance(weight, str) else weight)
                if i and j:
                    b = a - cols - 1
                    mesh['f'].extend([[b - 1, b, a], [b - 1, a, a - 1]])

    def box(self, name, center, half, bone, r=0.25, turn=None, uv=None, n=9):
        """A box with rounded edges. r: 0 is sharp, 1 is a ball. turn: a 3x3 matrix."""
        c = np.asarray(center, float); h = np.asarray(half, float); m = np.eye(3) if turn is None else turn
        def point(t, u):
            a, b = 2 * pi * u, pi * (t - .5)
            k = max(.06, r)
            d = np.array([spow(cos(b), k) * spow(sin(a), k), spow(sin(b), k), spow(cos(b), k) * spow(cos(a), k)])
            return c + m @ (d * h)
        self.panel(name, n * 2, n * 4, point, bone, uv)

    def ball(self, name, center, radii, bone, n=10, uv=None):
        self.box(name, center, radii, bone, 1.0, None, uv, n)

    def tube(self, name, pts, r, bone, sides=8, closed=False, uv=None):
        """A round bar along a line of points. r: one size, or one for each point."""
        p = np.asarray(pts, float); n = len(p)
        rr = np.full(n, r) if np.isscalar(r) else np.asarray(r, float)
        if closed: p = np.vstack([p, p[:1]]); rr = np.append(rr, rr[0]); n += 1
        tan = np.gradient(p, axis=0); tan /= np.maximum(np.linalg.norm(tan, axis=1, keepdims=True), 1e-9)
        if closed: tan[0] = tan[-1] = (tan[0] + tan[-1]) / max(np.linalg.norm(tan[0] + tan[-1]), 1e-9)
        nor = [np.cross(tan[0], [0, 1, 0] if abs(tan[0][1]) < .9 else [1, 0, 0])]
        for i in range(1, n):
            q = nor[-1] - tan[i] * (nor[-1] @ tan[i]); nor.append(q / np.linalg.norm(q))
        nor[0] = nor[0] / np.linalg.norm(nor[0])
        def point(t, u):
            i = round(t * (n - 1)); a = 2 * pi * u
            return p[i] + rr[i] * (nor[i] * cos(a) + np.cross(tan[i], nor[i]) * sin(a))
        self.panel(name, n - 1, sides, point, bone if callable(bone) or not isinstance(bone, list) else (lambda t, u: bone[round(t * (n - 1))]), uv)

    def ring(self, name, center, r, thick, bone, axis='x', sides=10, n=28, squash=1.0):
        c = np.asarray(center, float); pts = []
        for i in range(n):
            a = 2 * pi * i / n
            pts.append(c + {'x': [0, r * sin(a), r * cos(a) * squash], 'y': [r * sin(a), 0, r * cos(a) * squash], 'z': [r * sin(a) * squash, r * cos(a), 0]}[axis])
        self.tube(name, pts, thick, bone, sides, True)

    def spine(self, y):
        if y < 11: return self.smooth_blend('pelvis', 'spine2', (y - 9.7) / 1.3)
        return self.smooth_blend('spine2', 'chest', (y - 11) / .95)

    def arm(self, side, q):
        """q: 0 at the shoulder, 1 at the elbow, 2 at the wrist. Gives the point on the arm's middle line."""
        a, b, c = [self.joints[n + side] for n in ('arm', 'fore', 'hand')]
        return (a + (b - a) * q) if q < 1 else (b + (c - b) * (q - 1))

    def arm_weight(self, side, q):
        if q < .55: return self.smooth_blend('clav' + side, 'arm' + side, q / .55)
        if q < 1.5: return self.smooth_blend('arm' + side, 'fore' + side, (q - .72) / .56)
        return self.smooth_blend('fore' + side, 'twist' + side, (q - 1.5) / .5)

    def leg_weight(self, side, y):
        if y < 7.6: return self.smooth_blend('shin' + side, 'thigh' + side, (y - 4.5) / 1.6)
        return self.smooth_blend('thigh' + side, 'pelvis', (y - 7.9) / 1.9)


def rot(axis, deg):
    a = np.asarray(axis, float); a /= np.linalg.norm(a); t = np.radians(deg); x, y, z = a
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + sin(t) * k + (1 - cos(t)) * k @ k


def profile(rows):
    """Smooth lines through rows of numbers, the first of which is the height."""
    from scipy.interpolate import PchipInterpolator
    a = np.array(sorted(rows), float)
    f = PchipInterpolator(a[:, 0], a[:, 1:], extrapolate=True)
    return lambda y: f(min(max(y, a[0, 0]), a[-1, 0]))


def posmap(part, N):
    """Where on the resting body each pixel of a part's picture sits."""
    pm = np.zeros((N, N, 3), 'f4'); hit = np.zeros((N, N), bool)
    uv = part['vt'].copy(); uv[:, 1] = 1 - uv[:, 1]; uv = uv * N
    for tri, tt in zip(part['f'], part['ft']):
        a, b, c = uv[tt]
        lo = np.maximum(np.floor(np.min([a, b, c], 0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(np.max([a, b, c], 0)).astype(int) + 1, N - 1)
        if (hi <= lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        l1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; l2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        ins = (l1 >= -.02) & (l2 >= -.02) & (l1 + l2 <= 1.02); P = part['v'][tri]
        q = P[0] + l1[..., None] * (P[1] - P[0]) + l2[..., None] * (P[2] - P[0]); s = np.s_[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        pm[s][ins] = q[ins]; hit[s] |= ins
    return pm, hit


def bleed(img, hit):
    ix = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return img[ix[0], ix[1]]


def noise(N, scale, seed):
    r = np.random.default_rng(seed); o = np.zeros((N, N))
    for k in range(4):
        n = max(2, int(scale * 2 ** k)); o += np.asarray(Image.fromarray(r.random((n, n)).astype('f4')).resize((N, N), Image.BICUBIC)) / 2 ** k
    return (o - o.min()) / (o.max() - o.min())


def rgb(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def font(px, bold=True):
    for f in ('/System/Library/Fonts/Menlo.ttc',):
        return ImageFont.truetype(f, px, index=1 if bold else 0)


class Sheet:
    """A painted picture for one part. Drawn at twice the size, so lines are smooth."""
    def __init__(self, w, h, color):
        self.k = 2; self.w, self.h = w, h
        self.im = Image.new('RGB', (w * 2, h * 2), color); self.d = ImageDraw.Draw(self.im)
    def p(self, pts): return [(x * self.w * 2, y * self.h * 2) for x, y in pts]
    def line(self, pts, color, px=2): self.d.line(self.p(pts), fill=color, width=round(px * 2), joint='curve')
    def curve(self, pts, color, px=2, n=60):
        from scipy.interpolate import PchipInterpolator, CubicSpline
        q = np.array(pts, float); t = np.linspace(0, 1, len(q)); f = CubicSpline(t, q) if len(q) > 2 else PchipInterpolator(t, q)
        self.line([tuple(f(x)) for x in np.linspace(0, 1, n)], color, px)
    def poly(self, pts, color): self.d.polygon(self.p(pts), fill=color)
    def rect(self, x, y, w, h, color, line=None, px=2): self.d.rectangle([x * self.w * 2, y * self.h * 2, (x + w) * self.w * 2, (y + h) * self.h * 2], fill=color, outline=line, width=round(px * 2))
    def text(self, x, y, s, color, px): self.d.text((x * self.w * 2, y * self.h * 2), s, fill=color, font=font(round(px * 2)))
    def save(self, path, grain=.05, seed=3, soft=0):
        a = np.asarray(self.im.resize((self.w, self.h), Image.LANCZOS)).astype('f4') / 255
        n = np.asarray(Image.fromarray(noise(1024, 6, seed).astype('f4')).resize((self.w, self.h), Image.BICUBIC)); f = np.asarray(Image.fromarray(noise(1024, 90, seed + 1).astype('f4')).resize((self.w, self.h), Image.BICUBIC))
        a = a * (1 + (n - .5)[..., None] * grain * 2 + (f - .5)[..., None] * grain)
        Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).save(path, quality=90, method=6)
