"""Second step for Blaze's face: adds fine skin detail to the pictures build_fighter.py made.

    python3 tools/rooftop/skin_detail.py src/assets/rooftop

It reads the finished body (blaze.glb) and its first skin pictures (skin-a, skin-b, skin-mask), and writes:
  face-a, face-b   skin color: uneven redness, short stubble hairs, soft hairline, no patch on the neck
  face-normal      the old bump picture without the lines at its seams
  face-mask        red: how dull the skin is, green: length of the scalp hair, blue: lips
  face-zone        red: how open a spot is to light, green: how thin the skin is (ears, nostrils), blue: wet lid rim
  face-fold        depth of the folds each expression makes (forehead, frown, beside the mouth, eye corners)
  pores            a small repeating picture of pores and fine lines: red and green slope, blue depth
  iris-a, iris-b   eyes drawn from scratch, in the same places as the old picture
  brows-fine       eyebrows drawn hair by hair, gray, so each fighter can tint them
Everything new here is drawn by this script. Needs numpy, scipy and Pillow. Takes about a minute.
"""
import json, struct, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree

OUT = sys.argv[1]
N = 2048
np.seterr(all='ignore')      # numpy on a Mac reports harmless faults in matrix products
rng = np.random.default_rng(11)
blur = lambda a, r: np.stack([ndimage.gaussian_filter(a[..., i], r) for i in range(a.shape[-1])], -1) if a.ndim == 3 else ndimage.gaussian_filter(a, r)
ramp = lambda t, w: np.clip(t / w, 0, 1)
ease = lambda t: (lambda k: k * k * (3 - 2 * k))(np.clip(t, 0, 1))
def save(a, name, q=90, **k): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).save(f'{OUT}/{name}.webp', quality=q, method=6, **k)
def load(name): return np.asarray(Image.open(f'{OUT}/{name}.webp').convert('RGB')).astype('f4') / 255

# ---------------------------------------------------------------- the body's shape
raw = open(f'{OUT}/blaze.glb', 'rb').read()
size = struct.unpack('<I', raw[12:16])[0]
doc, data = json.loads(raw[20:20 + size]), raw[20 + size + 8:]
def acc(i):
    a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]
    n = {'VEC4': 4, 'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]
    r = np.frombuffer(data, {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[a['componentType']], a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0))
    return r.reshape(-1, n) if n > 1 else r
def part(name):
    p = doc['meshes'][next(x for x in doc['nodes'] if x.get('name') == name and 'mesh' in x)['mesh']]['primitives'][0]
    return acc(p['attributes']['POSITION']).astype('f8'), acc(p['attributes']['NORMAL']).astype('f8'), acc(p['attributes']['TEXCOORD_0']).astype('f8'), acc(p['indices']).reshape(-1, 3).astype(int)
v, vn, uv, f = part('skin')
eyes = part('eyes')[0]
EYE = np.array([0, eyes[:, 1].mean(), eyes[:, 2].max()])

def spread(values):
    """Lay values given per corner over the picture, blended inside every triangle."""
    o = np.zeros((N, N, values.shape[1]), 'f4'); hit = np.zeros((N, N), bool)
    for t in f:
        p = uv[t] * N; lo = np.maximum(np.floor(p.min(0)).astype(int), 0); hi = np.minimum(np.ceil(p.max(0)).astype(int) + 1, N)
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5)
        d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if x.size == 0 or abs(d) < 1e-9: continue
        a = ((p[1, 1] - p[2, 1]) * (x - p[2, 0]) + (p[2, 0] - p[1, 0]) * (y - p[2, 1])) / d
        b = ((p[2, 1] - p[0, 1]) * (x - p[2, 0]) + (p[0, 0] - p[2, 0]) * (y - p[2, 1])) / d; c = 1 - a - b
        ok = (a > -.02) & (b > -.02) & (c > -.02); yy, xx = (y[ok] - .5).astype(int), (x[ok] - .5).astype(int)
        o[yy, xx] = a[ok][:, None] * values[t[0]] + b[ok][:, None] * values[t[1]] + c[ok][:, None] * values[t[2]]; hit[yy, xx] = True
    return o, hit
def bleed(a, hit):
    i = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True); return a[tuple(i)]

def openness(dirs=110, S=420):
    """How much of the space around each corner is free, 0 to 1. Looks at the head from many sides."""
    top = v[:, 1] > EYE[1] - 2.6; ff = f[top[f].all(1)]
    w = np.array([[a, b, 1 - a - b] for a in np.linspace(0, 1, 8) for b in np.linspace(0, 1, 8) if a + b <= 1.0001])
    pts = np.concatenate([np.einsum('kc,fcx->fkx', w, v[ff]).reshape(-1, 3), np.repeat(eyes, 6, 0) + rng.normal(0, .01, (len(eyes) * 6, 3))]); c = v[top].mean(0)
    got, tot = np.zeros(len(v)), np.full(len(v), 1e-6)
    for i in range(dirs):
        y = 1 - 2 * (i + .5) / dirs; a = i * 2.399963; d = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)])
        s = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); s /= np.linalg.norm(s); t = np.cross(d, s)
        px = lambda q: np.clip(((q - c) @ np.stack([s, t], 1) / 4.6 + .5) * S, 0, S - 1).astype(int)
        z = np.full((S, S), -1e9); q = px(pts); np.maximum.at(z, (q[:, 0], q[:, 1]), pts @ d); z = ndimage.grey_closing(z, 3)
        q = px(v); k = np.clip(vn @ d, 0, 1); got += k * (v @ d > z[q[:, 0], q[:, 1]] - .035); tot += k
    return got / tot
print('shape'); shape, hit = spread(np.concatenate([v, openness()[:, None]], 1))
shape = bleed(shape, hit)
rel = shape[..., :3] - EYE; ax, y, z = np.abs(rel[..., 0]), rel[..., 1], rel[..., 2]
free = np.clip((blur(shape[..., 3], 3) - .22) / .62, 0, 1)
on_head = hit & (np.arange(N) < N * .665)[None]
dab = lambda a, b, ra, rb: np.exp(-((ax - a) / ra) ** 2 - ((y - b) / rb) ** 2) * (z > -.95)      # a soft spot on both sides of the face
def cloud(first, steps, seed):
    r = np.random.default_rng(seed); o = np.zeros((N, N), 'f4')
    for i in range(steps):
        n = max(2, int(N / first * 2 ** i)); o += np.asarray(Image.fromarray(r.normal(0, 1, (n, n)).astype('f4')).resize((N, N), Image.BICUBIC)) * .62 ** i
    return o / o.std()
grain = blur(rng.normal(0, 1, (N, N)).astype('f4'), .8); grain /= grain.std()
mottle, patch, wander = cloud(26, 3, 1), cloud(110, 3, 2), cloud(60, 2, 3)

# ---------------------------------------------------------------- lips, lids, hair and beard areas
mask0 = load('skin-mask'); lips = blur(mask0[..., 2], 1.5)
near_eye = np.full((N, N), 9., 'f4'); box = on_head & (ax > .1) & (ax < .6) & (np.abs(y) < .2)
near_eye[box] = cKDTree(eyes).query(np.stack([rel[box][:, 0], y[box] + EYE[1], z[box] + EYE[2]], 1))[0]
inside = (y > -.10) & (y < .06) & (z < -.16) & (ax < .5) & (ax > .18)
def scalp(px, py, pz, wob):
    a = np.abs(px)
    front = ramp(py - .64 - .10 * np.clip((a - .2) / .35, 0, 1) ** 1.5 + wob * .018, .24)
    side = ramp(-pz - .66 + .10 * np.clip((py - .2) / .5, 0, 1) + np.clip(.6 - py, 0, 1) * .10 + wob * .012, .14) * ramp(py - np.interp(-pz, [.6, .8, 1.25, 1.45, 2.1], [.12, .10, .12, -.55, -.80]) + wob * .02, .26)
    burn = .50 * ramp(-pz - .68 - .10 * np.clip(.1 - py, 0, 1) + wob * .01, .10) * ramp(.88 + pz, .08) * ramp(py + .25, .30)
    temple = ramp(.70 * py - .72 * pz - .76 + wob * .014, .20) * ramp(py - .28, .20)
    return np.maximum(np.maximum(np.maximum(front, side), burn), temple)
grow = scalp(rel[..., 0], y, z, wander) * on_head
length = ease(grow) * (.42 + .58 * np.clip((y - .30) / .45, 0, 1))
grow0 = np.clip(mask0[..., 1] / (.42 + .58 * np.clip((y - .30) / .45, 0, 1)), 0, 1)
h0 = grow0 * (.45 + .45 * np.clip((mask0[..., 1] - .42) / .3, 0, 1))       # how strongly the first picture painted hair roots
jawline = np.interp(-z, [-.3, .1, .5, .75, .9], [-.62, -.62, -.60, -.35, -.25])
beard = ease((jawline - .02 - y) / .26) * ramp(.92 + z, .14) * (1 - np.clip(lips * 1.4, 0, 1)) * ramp(y + 1.58, .30) * ramp(y + 1.10 + np.clip(.9 + z, 0, .7) * .9, .2)
beard = np.maximum(beard, .9 * dab(.0, -.61, .24, .06) * (1 - np.clip(lips * 1.4, 0, 1))) * on_head * (1 - .55 * dab(.20, -.93, .07, .05))

# ---------------------------------------------------------------- short hairs, drawn one by one
gy, gx = np.gradient(y)
per = np.sqrt(np.clip(np.linalg.norm(np.cross(np.stack([np.gradient(rel[..., k], axis=1) for k in range(3)], -1), np.stack([np.gradient(rel[..., k], axis=0) for k in range(3)], -1)), axis=-1), 1e-8, 4e-5)); per = blur(per, 4)      # size of one dot on the skin, in units of 10 cm
def hairs(density, count, long, seed, down=1.0, wild=.35):
    """Fine lines lying along the skin. Returns how much of each dot they cover."""
    r = np.random.default_rng(seed); im = Image.new('L', (N * 2, N * 2)); d = ImageDraw.Draw(im)
    p = (density * per ** 2).ravel().astype('f8'); at = r.choice(N * N, count, p=p / p.sum()); Y, X = np.divmod(at, N)
    a = np.arctan2(-gy[Y, X], -gx[Y, X]) + r.normal(0, wild, count); l = np.clip(long / per[Y, X], 2, 14) * r.uniform(.5, 1.3, count) * 2; s = np.stack([X, Y], 1) * 2 + r.random((count, 2)) * 2
    for i in range(count):
        e = s[i] + np.array([np.cos(a[i]), np.sin(a[i])]) * l[i] * down
        d.line([tuple(s[i]), tuple(e)], fill=int(r.uniform(110, 255)), width=1 if r.random() < .75 else 2)
    return np.asarray(im.resize((N, N), Image.BOX)).astype('f4') / 255
print('hair'); stubble = hairs(beard ** 1.3, 30000, .011, 21)
fringe = hairs(ease(grow * 2.2) * (1 - ease((grow - .35) / .5)) * on_head + 1e-12, 24000, .028, 22, -1.0, .3)

# ---------------------------------------------------------------- skin color
def even_neck(c):
    """The neck comes from two pieces of picture. Bring both to one color, worked out by place on the body and not on the picture."""
    zone = hit & (y < -.62) & (y > -2.6) & (y < np.interp(-z, [.2, .55, .9], [-1.05, -.85, -.62])) & (ax < 1.3); far = c * 0
    ang = np.arctan2(rel[..., 0], z + 1.05); G = 160
    i = ((ang[zone] / (2 * np.pi) + .5) * (G - 1)).astype(int); k = ((y[zone] + 2.6) / 2.0 * (G - 1)).astype(int)
    s = np.zeros((G, G, 3)); n = np.zeros((G, G)); np.add.at(s, (k, i), c[zone]); np.add.at(n, (k, i), 1)
    m = np.stack([blur(s[..., q] / np.maximum(n, 1) * np.minimum(n, 40), 11) for q in range(3)], -1) / (blur(np.minimum(n, 40), 11) + 1e-6)[..., None]
    far[zone] = np.stack([ndimage.map_coordinates(m[..., q], [(y[zone] + 2.6) / 2.0 * (G - 1), (ang[zone] / (2 * np.pi) + .5) * (G - 1)], order=1, mode='nearest') for q in range(3)], -1)
    hz = zone.astype('f4'); own = blur(c * hz[..., None], 26) / (blur(hz, 26) + 1e-4)[..., None]
    k = ease((np.interp(-z, [.2, .55, .9], [-1.18, -.98, -.72]) - y) / .20)[..., None] * hz[..., None]
    inner = ease(ndimage.distance_transform_edt(hit) / 26 - .15)[..., None]      # the first picture has a dark line along the seam
    # The lower piece is tiny on the picture, so it takes the worked-out color alone.
    low = ((np.arange(N) > N * .665)[None] & zone)[..., None]; k = np.where(low, ease((y + 2.5) / .5)[..., None], k)
    return c * (1 - k) + k * np.where(low, 1 + .012 * grain[..., None], 1 + (np.clip(c / np.maximum(own, .02), .8, 1.2) - 1) * inner) * far
nose, wing, cheek, ear = dab(0, -.42, .13, .12), dab(.17, -.45, .06, .07), dab(.47, -.38, .20, .17), ramp(ax - .74, .08) * (np.abs(y + .2) < .5)
lid, under, brow = dab(.33, .06, .15, .05), dab(.32, -.13, .15, .055), dab(.32, .14, .2, .07)
red = .55 * nose + .55 * wing + .28 * cheek + .36 * ear + .16 * lid + .18 * dab(.0, -1.08, .16, .10) + .10 * mottle * (.3 + cheek + nose) + .10 * patch
r2 = np.random.default_rng(31)
def spots(where, count, small, big, seed):
    r = np.random.default_rng(seed); o = np.zeros((N, N), 'f4'); p = where.ravel().astype('f8'); at = r.choice(N * N, count, p=p / p.sum())
    for q in at:
        Y, X = divmod(q, N); s = r.uniform(small, big); k = int(s * 3) + 2; yy, xx = np.mgrid[-k:k + 1, -k:k + 1]; t = r.uniform(.7, 1.4)
        a, b = slice(max(Y - k, 0), Y + k + 1), slice(max(X - k, 0), X + k + 1); g = np.exp(-((xx / t) ** 2 + (yy * t) ** 2) / s ** 2) * r.uniform(.4, 1)
        t2 = o[a, b]; t2[:] = np.maximum(t2, g[-t2.shape[0]:, -t2.shape[1]:])
    return o
face_only = on_head * (y > -1.2) * (z > -.9) * (1 - lips) * (near_eye > .1)
def face(name, root, freckle, moles, beard_tone, beard_hair, hair_k, warm, fringe_shade):
    c = load(name).copy(); root = np.array(root, 'f4')
    # Take the old hair roots off again, then smooth what was under them.
    k = np.clip(h0, 0, .8)[..., None]; bare = np.clip((c - root * k) / (1 - k), 0, 1); plain = blur(np.where((h0 < .35)[..., None], bare, 0), 40) / (blur((h0 < .35).astype('f4'), 40) + 1e-3)[..., None]
    c = np.where((h0 > .02)[..., None], bare * (1 - ease(h0 * 2.2))[..., None] + plain * (1 + .02 * grain + .025 * mottle)[..., None] * ease(h0 * 2.2)[..., None], c)
    # Coarse beard dots go; the skin under them stays.
    b = beard[..., None]; wide = np.clip(blur(beard, 6) * 1.6, 0, 1)[..., None]; soft = blur(c, 7)
    c = c * (1 - wide) + soft * (1 + .018 * grain + .02 * mottle)[..., None] * (1 + .12 * wide) * wide
    c = even_neck(c)
    # Closed lids: the first picture painted them almost brown, as if they were always folded away.
    shut = np.exp(-(near_eye / .11) ** 2)[..., None] * ease((y + .015) / .03)[..., None]; near = c[on_head & (near_eye > .12) & (near_eye < .2) & (y > 0)].mean(0)
    c = c * (1 - .85 * shut) + .85 * shut * near * np.array([.97, .86, .83]) * (1 + .03 * mottle + .015 * grain)[..., None]
    c *= 1 - (fringe_shade * ease((y - .46) / .22) * (z > -.75))[..., None] * np.array([.24, .30, .32])
    lift = np.array([.05, -.125, -.115]) * warm
    c = c * (1 + red[..., None] * lift) * (1 + .020 * mottle + .012 * grain + .018 * patch)[..., None]
    c *= 1 + (.35 * brow + .5 * dab(0, .45, .5, .22))[..., None] * np.array([.02, .015, -.05])                 # forehead: a little yellower
    c *= 1 - (under * (.8 + .2 * mottle))[..., None] * np.array([.07, .10, .03])                                    # thin skin under the eyes: cooler and darker
    c *= 1 - (freckle * spots(face_only * (nose + cheek * 1.3 + .10), 420, .9, 2.0, 41))[..., None] * np.array([.16, .30, .38])
    c *= 1 - (moles * spots(face_only, 9, 1.6, 2.8, 47))[..., None] * np.array([.42, .55, .60])
    c *= 1 - (.5 * lips * np.clip(.5 + .5 * np.sin(rel[..., 0] * 150 + 2.5 * mottle), 0, 1) ** 3)[..., None] * np.array([.10, .20, .18])   # upright lines on the lips
    rim = np.exp(-((near_eye - .035) / .028) ** 2) * (~inside) * (y < .08); c = c * (1 - rim[..., None] * np.array([.02, .13, .12]))    # pink rim of the lids
    c = c * (1 - b * np.array([.24, .20, .15]) * beard_tone) + b * np.array([.045, .055, .066]) * beard_tone       # hair under the skin looks gray-blue
    s = np.clip(stubble * 1.25, 0, 1)[..., None] * beard_hair; c = c * (1 - s) + np.minimum(root * 1.5, root * .35 + .12) * s      # fair stubble is darker than the hair on top
    g = ease(grow)[..., None]; dark = np.clip(ease(grow * 1.15) * (.35 + .55 * ease((grow - .25) / .6)), 0, .9)[..., None]
    c = c * (1 - dark) + root * dark; s = np.clip(fringe * 1.5, 0, 1)[..., None] * hair_k * (1 - dark); return c * (1 - s) + root * 1.2 * s
print('color')
save(bleed(face('skin-a', (.055, .042, .036), .22, .8, 1.0, .80, .85, .75, .25), hit), 'face-a', 91)
# The old bump picture draws a line where two pieces of skin meet. Flatten it there.
bumps = load('skin-normal'); near = ease(ndimage.distance_transform_edt(hit) / 14)[..., None]
save(np.array([.5, .5, 1.]) * (1 - near) + bumps * near, 'face-normal', 90)
save(bleed(face('skin-b', (.52, .39, .25), .85, .7, .72, .80, .45, .50, 1.0), hit), 'face-b', 91)

# ---------------------------------------------------------------- shine, openness, thin skin, wet rims
oily = np.clip(dab(0, .42, .34, .30) + 1.1 * nose + .8 * dab(0, -.15, .07, .25) + .6 * dab(0, -1.02, .13, .09) + .35 * dab(.42, -.22, .12, .08), 0, 1.2)
dull = .56 - .16 * oily + .10 * beard + .05 * ear + .035 * patch + .03 * mottle - .10 * lid - .22 * np.clip(lips * 1.2, 0, 1)
wet = np.exp(-((near_eye - .022) / .022) ** 2) * (y < -.005) * (~inside) * box + .8 * dab(.215, -.035, .018, .018)
save(bleed(np.stack([np.clip(dull, .2, .85), np.clip(length + .02 * grain * (length > .03), 0, 1), np.clip(lips, 0, 1)], -1), hit), 'face-mask', 92)
free = np.maximum(free, .8 * np.exp(-(near_eye / .10) ** 2) * (y > -.01))
thin = np.clip(ear * (1 - .35 * free) + .7 * wing + .25 * dab(.0, -.50, .05, .05), 0, 1)
zone = Image.fromarray((np.clip(bleed(np.stack([free, blur(thin, 3), blur(np.clip(wet, 0, 1), 1)], -1), hit), 0, 1) * 255).astype('u1')).resize((1024, 1024), Image.LANCZOS); zone.save(f'{OUT}/face-zone.webp', quality=90, method=6)

# ---------------------------------------------------------------- folds that expressions make
WIN = (.20, .22, .46)      # the part of the picture that holds the face: left, top, size. src/rooftop/skin.ts uses the same numbers.
sx, sy = rel[..., 0] + .010 * wander, y + .009 * cloud(48, 2, 8)
def fold(points, width, deep, both=True):
    """A groove along a line, with a soft swell on each side. It fades at both ends."""
    p = np.array(points, 'f8'); a, b = p[:-1], p[1:]; X = ax + .010 * wander if both else sx
    best = np.full((N, N), 9., 'f4'); along = np.zeros((N, N), 'f4'); L = np.linalg.norm(b - a, axis=1); start = np.concatenate([[0], np.cumsum(L)[:-1]])
    for i in range(len(a)):
        d = b[i] - a[i]; t = np.clip(((X - a[i, 0]) * d[0] + (sy - a[i, 1]) * d[1]) / (d @ d), 0, 1); q = np.hypot(X - a[i, 0] - d[0] * t, sy - a[i, 1] - d[1] * t)
        m = q < best; best[m] = q[m]; along[m] = ((start[i] + t * L[i]) / L.sum())[m]
    end = ease(along / .22) * ease((1 - along) / .30); w = width * (.7 + .3 * end)
    return deep * end * (-np.exp(-(best / w) ** 2) + .42 * np.exp(-((best - 2.3 * w) / (1.5 * w)) ** 2)) * (z > -1.0)
arc = lambda c, h, w, n=9: [(q, c + h * np.cos(q / w * 1.45)) for q in np.linspace(0, w, n)]
def level(c, lift, w0, w1):
    """A line across the forehead, a little uneven from left to right."""
    q = np.linspace(-w0, w1, 13); return [(k, c + lift * np.cos(k * 5.2) - .05 * k * k + .008 * np.sin(k * 13 + c * 40)) for k in q]
forehead = sum(fold(level(c, l, a, b), w, d, False) for c, l, a, b, w, d in [(.235, .018, .34, .40, .012, .75), (.33, .022, .46, .42, .015, 1.), (.425, .020, .42, .47, .015, .95), (.52, .016, .33, .28, .013, .6)])
frown = fold([(.062, .05), (.066, .12), (.048, .21), (.040, .28)], .019, .65) + fold([(.125, .15), (.12, .20), (.10, .25)], .018, .30) + fold([(-.075, .012), (0, .000), (.075, .010)], .011, .8, False) + fold([(-.06, -.045), (0, -.055), (.06, -.047)], .010, .5, False)
frown += fold([(.085, -.06), (.115, -.13), (.13, -.21)], .010, .5) + fold([(.055, -.09), (.075, -.17), (.085, -.24)], .009, .38)
beside = fold([(.185, -.36), (.235, -.45), (.295, -.56), (.335, -.68), (.345, -.79)], .017, 1.) + fold([(.31, -.80), (.325, -.90), (.315, -1.0)], .013, .55) + fold([(.40, -.56), (.44, -.68), (.44, -.82)], .016, .32) + fold([(-.13, -.925), (0, -.945), (.13, -.925)], .015, .5, False)
side = ax + .75 * np.clip(-z - .28, 0, .6); keep = ax; ax = side
corner = sum(fold(p, w, d) for p, w, d in [([(.475, .035), (.55, .075), (.64, .12)], .009, .8), ([(.485, .005), (.57, .015), (.67, .03)], .010, 1.), ([(.48, -.030), (.56, -.055), (.65, -.075)], .009, .85), ([(.465, -.06), (.53, -.105), (.60, -.14)], .009, .55)]); ax = keep
corner += fold([(.215, -.075), (.29, -.125), (.38, -.130), (.45, -.095)], .011, .65) + fold([(.20, -.105), (.27, -.175), (.36, -.195)], .013, .5)
x0, y0, s = (int(q * N) for q in WIN)
folds = np.stack([forehead, frown, beside, corner], -1)[y0:y0 + s, x0:x0 + s] * on_head[y0:y0 + s, x0:x0 + s, None]
rimless = np.minimum.reduce([*np.broadcast_arrays(np.arange(s)[:, None], np.arange(s)[None], s - 1 - np.arange(s)[:, None], s - 1 - np.arange(s)[None])]); folds = blur(folds, .8) * ease(rimless / 30)[..., None]
im = [Image.fromarray(folds[..., i].astype('f4')).resize((1024, 1024), Image.BICUBIC) for i in range(4)]
save(np.stack([np.asarray(q) for q in im], -1) * .42 + .6, 'face-fold', 96, exact=True)

# ---------------------------------------------------------------- pores: a repeating patch of skin about 3 cm wide
print('pores'); P = 512; yy, xx = np.mgrid[0:P, 0:P]; at = np.stack([xx.ravel(), yy.ravel()], 1).astype('f8')
def scatter(gap, seed):
    """Points at even but irregular distances. The patch joins up with itself at its edges."""
    r = np.random.default_rng(seed); p = r.random((int((P / gap) ** 2), 2)) * P
    for _ in range(14):
        i = cKDTree(p, boxsize=P).query(at)[1]; d = (at - p[i] + P / 2) % P - P / 2
        n = np.maximum(np.bincount(i, minlength=len(p)), 1); p = (p + .8 * np.stack([np.bincount(i, d[:, 0], len(p)), np.bincount(i, d[:, 1], len(p))], 1) / n[:, None]) % P
    return p
wrap = lambda a, r: ndimage.gaussian_filter(a, r, mode='wrap')
wob = np.stack([wrap(rng.normal(0, 1, (P, P)), 7), wrap(rng.normal(0, 1, (P, P)), 7)], -1); wob *= 3 / wob.std()
q = (at + wob.reshape(-1, 2)) % P
d2 = cKDTree(scatter(11, 3), boxsize=P).query(q, 2)[0]; lines = np.exp(-((d2[:, 1] - d2[:, 0]) / 1.5) ** 2).reshape(P, P)      # the fine net of lines
hole = scatter(21, 4); r = np.random.default_rng(6); d1, i1 = cKDTree(hole, boxsize=P).query(q); big = r.uniform(1.4, 3.3, len(hole))[i1]; pit = (np.exp(-(d1 / big) ** 2) * r.uniform(.4, 1, len(hole))[i1]).reshape(P, P)
bump = wrap(rng.normal(0, 1, (P, P)), 5); bump /= bump.std()
height = -.55 * wrap(lines, .8) - 1.25 * wrap(pit, .5) + .22 * bump + .05 * wrap(rng.normal(0, 1, (P, P)), 1) / .28
dx, dy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2, (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
save(np.stack([.5 - dx * .9, .5 - dy * .9, np.clip(.82 + height * .42, 0, 1)], -1), 'pores', 92)

# ---------------------------------------------------------------- eyes
print('eyes')
def eye(name, inner, middle, outer, ring_c, seed):
    """Both eyes, each in its old place on the picture: iris with fibers, dark ring at its edge, white with fine veins."""
    E = 1024; r = np.random.default_rng(seed); o = np.zeros((E, E, 3), 'f4') + np.array([.74, .69, .66]); Y, X = np.mgrid[0:E, 0:E] + .5
    for k, (cx, cy) in enumerate([(149 / 512, 363 / 512), (361 / 512, 152 / 512)]):
        dx, dy = X / E - cx, Y / E - cy; d = np.hypot(dx, dy); a = np.arctan2(dy, dx); R = 58 / 512; m = d < .292
        ball = np.array([.80, .765, .73]) * (1 - .16 * ease((d - .13) / .15))[..., None] * (1 - ease((d - .15) / .13)[..., None] * np.array([.02, .10, .11]))
        ball *= 1 + .02 * cloudy(E, 40, r)[..., None] * np.array([1, .8, .5])
        vein = Image.new('L', (E * 2, E * 2)); dr = ImageDraw.Draw(vein)
        for _ in range(46):
            t = r.uniform(0, 6.283); q = np.array([cx + np.cos(t) * .28, cy + np.sin(t) * .28]) * E * 2; h = t + np.pi + r.normal(0, .35)
            for step in range(r.integers(10, 34)):
                n = q + np.array([np.cos(h), np.sin(h)]) * 9; h += r.normal(0, .33)
                if np.hypot(*(n / E / 2 - (cx, cy))) < R * 1.12: break
                dr.line([tuple(q), tuple(n)], fill=int(150 * (1 - step / 40)), width=1 if step > 6 else 2); q = n
        ball *= 1 - (blur(np.asarray(vein.resize((E, E), Image.BOX)).astype('f4') / 255, .6) * 1.15)[..., None] * np.array([.10, .42, .42])
        t = d / R; n = 720; line = np.interp((a + np.pi) / 6.28319 * n + 1.3 * np.sin(t * 9 + a * 5), np.arange(n + 1), np.r_[(w := ndimage.gaussian_filter1d(r.normal(0, 1, n), 1.1, mode='wrap') / .5), w[0]])
        wide = np.interp((a + np.pi) / 6.28319 * 90, np.arange(91), np.r_[(w := ndimage.gaussian_filter1d(r.normal(0, 1, 90), 1.2, mode='wrap') / .5), w[0]])
        frill = .46 + .035 * wide; iris = np.where((t < frill)[..., None], np.array(inner), np.array(middle)) ; e1 = ease((t - frill + .08) / .16)[..., None]
        iris = np.array(inner) * (1 - e1) + np.array(middle) * e1; e2 = ease((t - .62) / .34)[..., None]; iris = iris * (1 - e2) + np.array(outer) * e2
        iris = iris * np.clip(1 + .30 * line * ease((t - .30) / .2) + .16 * wide, .35, 1.9)[..., None] * (1 + .35 * np.exp(-((t - frill) / .05) ** 2))[..., None]
        dark = ease((t - .80) / .20)[..., None]; iris = iris * (1 - dark) + np.array(ring_c) * dark; hole = 1 - ease((t - .33) / .05)[..., None]; iris = iris * (1 - hole) + .004 * hole
        k2 = ease((t - .93) / .16)[..., None]; whole = iris * (1 - k2) + ball * k2; g = m[..., None] & (np.hypot(X / E - (149, 361)[1 - k] / 512, Y / E - (363, 152)[1 - k] / 512) > d)[..., None]; o = np.where(g, whole, o)
    save(np.clip(o, 0, 1), name, 90)
def cloudy(E, r0, r): a = blur(r.normal(0, 1, (E, E)).astype('f4'), r0); return a / a.std()
eye('iris-a', (.56, .30, .11), (.36, .185, .075), (.24, .115, .05), (.055, .030, .022), 5)
eye('iris-b', (.46, .43, .32), (.33, .43, .48), (.24, .35, .43), (.06, .085, .11), 6)

# ---------------------------------------------------------------- eyebrows, hair by hair, over the old outline
old = np.asarray(Image.open(f'{OUT}/brows.webp').convert('RGBA')).astype('f4') / 255; B, S = 1024, 4
al = np.asarray(Image.fromarray(blur(old[..., 3], 1.6)).resize((B, B), Image.BICUBIC)); al = np.clip(al * 1.35, 0, 1); im = Image.new('L', (B * 2, B * 2)); tone = Image.new('L', (B * 2, B * 2), 128); dr, dt = ImageDraw.Draw(im), ImageDraw.Draw(tone); r = np.random.default_rng(9)
for half in (0, 1):
    w = al.copy(); mid = B // 2 + 60; rows = np.broadcast_to(np.arange(B)[:, None], (B, B)); w[(rows < mid) if half else (rows >= mid)] = 0
    if w.sum() < 1: continue
    cols = np.where(w.sum(0) > .5)[0]; lo, hi = cols[0], cols[-1]; line = np.array([np.average(np.arange(B), weights=w[:, c]) if w[:, c].sum() > .3 else np.nan for c in range(B)]); ok = ~np.isnan(line); line = np.interp(np.arange(B), np.arange(B)[ok], line[ok])
    slope = ndimage.gaussian_filter1d(np.gradient(line), 12); p = w.ravel().astype('f8'); head = lo if w[:, lo:lo + 60].sum() > w[:, hi - 60:hi].sum() else hi; way = 1 if head == lo else -1
    for q in r.choice(B * B, 1500, p=p / p.sum()):
        Y, X = divmod(q, B); u = abs(X - head) / (hi - lo); off = (Y - line[X]) / 40
        up = np.interp(u, [0, .12, .35, .7, 1], [1.25, .85, .42, .16, .05]) * (1 if off > -.2 or u < .3 else -.5); ang = up + r.normal(0, .12); d = np.array([way * np.cos(ang), slope[X] * way * np.cos(ang) - np.sin(ang)])
        ln = r.uniform(34, 70) * np.interp(u, [0, .2, .8, 1], [.75, 1, .8, .5]); a = np.array([X, Y], 'f8') - d * ln * .35; g = int(r.uniform(70, 230))
        for step in range(8):
            b = a + d * ln / 8 + np.array([0, .07 * step]); wd = 4 if step < 3 else 3 if step < 6 else 2; dr.line([tuple(a * 2), tuple(b * 2)], fill=255 if step < 6 else 190, width=wd); dt.line([tuple(a * 2), tuple(b * 2)], fill=g, width=wd); a = b
A = np.asarray(im.resize((B, B), Image.BOX)).astype('f4') / 255; Tn = np.asarray(tone.resize((B, B), Image.BOX)).astype('f4') / 255; A = np.clip(np.maximum(A * .95, blur(al, 3) * .30), 0, 1)
Image.fromarray((np.dstack([Tn, Tn, Tn, A]) * 255).astype('u1')).resize((512, 512), Image.LANCZOS).save(f'{OUT}/brows-fine.webp', quality=88, method=6)
