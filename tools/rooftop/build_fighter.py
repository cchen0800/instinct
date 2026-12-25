"""Build the rooftop Blaze: one skinned 3D body with clothes, from MakeHuman's CC0 parts.

It shapes the base body, fits the jacket, jeans, shoes, gloves and hair to it, closes the hands into
fists, joins the 163 source bones into the 22 the game poses, and paints two original outfits.
Every bone's rest rotation is the world axes, so the game can set world rotations directly.

    python tools/rooftop/build_fighter.py assets/models/mh src/assets/rooftop

Needs numpy, scipy and Pillow. The source files are listed in docs/rooftop-assets.md.
"""
import json, os, re, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SRC, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- reading
def read_obj(path):
    v, vt, f, ft, groups, g = [], [], [], [], [], ''
    for line in open(path, encoding='utf8', errors='ignore'):
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1] if len(p) > 1 else ''
        elif p[0] == 'f':
            c = [q.split('/') for q in p[1:]]
            vi = [int(q[0]) - 1 for q in c]
            ti = [int(q[1]) - 1 if len(q) > 1 and q[1] else 0 for q in c]
            for k in range(1, len(vi) - 1):
                f.append([vi[0], vi[k], vi[k + 1]]); ft.append([ti[0], ti[k], ti[k + 1]]); groups.append(g)
    return np.array(v), np.array(vt), np.array(f), np.array(ft), np.array(groups)

def read_clo(path):
    sc, rows, dele, mode = {}, [], set(), ''
    for line in open(path, encoding='utf8', errors='ignore'):
        p = line.split()
        if not p or p[0].startswith('#'): continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): sc[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'verts': mode = 'v'
        elif p[0] == 'delete_verts': mode = 'd'
        elif not re.match(r'^-?\d', p[0]): continue
        elif mode == 'v':
            if len(p) == 1: rows.append([int(p[0])] * 3 + [1, 0, 0, 0, 0, 0])
            else: rows.append([int(x) for x in p[:3]] + [float(x) for x in p[3:9]])
        elif mode == 'd':
            i = 0
            while i < len(p):
                if i + 2 < len(p) and p[i + 1] == '-': dele.update(range(int(p[i]), int(p[i + 2]) + 1)); i += 3
                else: dele.add(int(p[i])); i += 1
    return sc, np.array(rows, dtype=float), dele

V, VT, F, FT, G = read_obj(f'{SRC}/base.obj')

def target(name, k):
    for line in open(f'{SRC}/targets/{name}.target'):
        p = line.split()
        if len(p) == 4 and not p[0].startswith('#'): V[int(p[0])] += k * np.array([float(x) for x in p[1:]])

# An athletic young man with an even mix of the three face types, so he looks like nobody in particular.
for n, k in [('caucasian', .4), ('african', .3), ('asian', .3)]: target(f'{n}-male-young', k)
target('universal-male-young-averagemuscle-averageweight', .3)
target('universal-male-young-maxmuscle-averageweight', .7)
target('male-young-averagemuscle-averageweight-idealproportions', .25)
target('male-young-maxmuscle-averageweight-idealproportions', .6)
target('head-square', .4)
target('chin-width-incr', .4)

skel = json.load(open(f'{SRC}/default.mhskel'))
JV = {k: v for k, v in skel['joints'].items()}
head = {b: V[JV[d['head']]].mean(0) for b, d in skel['bones'].items()}
tail = {b: V[JV[d['tail']]].mean(0) for b, d in skel['bones'].items()}
parent = {b: d['parent'] for b, d in skel['bones'].items()}
names = list(skel['bones'])
W = np.zeros((len(V), len(names)))
for b, rows in json.load(open(f'{SRC}/default_weights.mhw'))['weights'].items():
    a = np.array(rows); W[a[:, 0].astype(int), names.index(b)] = a[:, 1]
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

# ---------------------------------------------------------------- fitting the clothes
def fit(folder, objname, cloname):
    ov, ovt, of, oft, _ = read_obj(f'{SRC}/{folder}/{objname}')
    sc, rows, dele = read_clo(f'{SRC}/{folder}/{cloname}')
    idx = rows[:, :3].astype(int); w = rows[:, 3:6]; off = rows[:, 6:9]
    s = np.array([abs(V[sc[a][0]] - V[sc[a][1]])['xyz'.index(a)] / sc[a][2] for a in 'xyz'])
    pos = (V[idx] * w[:, :, None]).sum(1) + off * s
    ww = np.clip(w, 0, None); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9)
    wt = (W[idx] * ww[:, :, None]).sum(1)
    return dict(v=pos, vt=ovt, f=of, ft=oft, w=wt), dele

parts = {}
parts['suit'], d1 = fit('suit', 'male_casualsuit05.obj', 'male_casualsuit05.mhclo')
parts['shoes'], d2 = fit('shoes', 'shoes02.obj', 'shoes02.mhclo')
parts['hairA'], _ = fit('hairA', 'short01.obj', 'short01.mhclo')
parts['hairB'], _ = fit('hairB', 'short02.obj', 'short02.mhclo')
parts['eyes'], _ = fit('eyes', 'low-poly.obj', 'low-poly.mhclo')
parts['brows'], _ = fit('brows', 'eyebrow001.obj', 'eyebrow001.mhclo')
gone = d1 | d2
hide = np.isin(np.arange(len(V)), list(gone))
keep = (G == 'body') & ~hide[F].any(1)
# Gloves: original, grown from the body's own hands and wrists. Two zones of one small picture:
# the left half is the glove, the right half its cuff and knuckle pad.
def gloves():
    hand = np.array([bool(re.match(r'(finger|metacarpal|wrist)', b)) for b in names]); arm = np.array([b.startswith('lowerarm02') for b in names])
    hw, aw = W[:, hand].sum(1), W[:, arm].sum(1)
    on = (hw + aw * .62) > .5
    fsel = (G == 'body') & on[F].all(1)
    used = np.unique(F[fsel]); at = -np.ones(len(V), int); at[used] = np.arange(len(used))
    n = np.zeros_like(V); fb = F[G == 'body']; fn = np.cross(V[fb[:, 1]] - V[fb[:, 0]], V[fb[:, 2]] - V[fb[:, 0]])
    for k in range(3): np.add.at(n, fb[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    v = V[used].copy(); acc = np.zeros(len(used)); uv0 = np.zeros((len(used), 2))
    for s in 'LR':
        side = v[:, 0] > 0 if s == 'L' else v[:, 0] < 0
        a, b = head[f'wrist.{s}'], head[f'finger3-1.{s}']; d = (b - a) / np.linalg.norm(b - a); L = np.linalg.norm(b - a)
        t = (v - a) @ d / L
        ac = head[f'finger5-1.{s}'] - head[f'finger2-1.{s}']; nn = np.cross(d, ac); nn /= np.linalg.norm(nn); nn = -nn if nn[1] < 0 else nn
        back = n[used] @ nn
        cuff = np.clip((.12 - t) / .1, 0, 1); pad = np.clip((back - .25) / .3, 0, 1) * np.clip((t - .62) / .1, 0, 1) * np.clip((1.22 - t) / .1, 0, 1)
        thick = .055 + .075 * cuff + .11 * pad
        v[side] += (n[used] * thick[:, None])[side]; acc[side] = np.maximum(cuff, pad)[side]
        uv0[side] = np.stack([np.clip(t * .3 + .35, 0, 1), np.clip(((v - a) @ (ac / np.linalg.norm(ac))) * .5 + .5, 0, 1)], 1)[side]
    f = at[F[fsel]]; m = len(used)
    # Color whole four-sided faces (two triangles each), so the edge of a zone is a clean line.
    zone = np.repeat(acc[f].mean(1).reshape(-1, 2).mean(1) > .5, 2)
    uv = np.concatenate([uv0 * [.44, 1] + [.03, 0], uv0 * [.44, 1] + [.53, 0]])
    return dict(v=v, vt=uv, f=f, ft=f + zone[:, None] * m, w=W[used]), np.where(hw + aw * .62 > .62)[0]
parts['gloves'], under = gloves()
keep &= ~np.isin(F, under).all(1)
parts['skin'] = dict(v=V.copy(), vt=VT, f=F[keep], ft=FT[keep], w=W)

# ---------------------------------------------------------------- closed fists, bigger hands
def rot(axis, deg):
    a = axis / np.linalg.norm(axis); t = np.radians(deg); x, y, z = a
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K

local = {}  # bone -> (3x3 rotation about its head)
for s in 'LR':
    wrist = head[f'wrist.{s}']
    mid = head[f'finger3-1.{s}'] - wrist
    across = head[f'finger5-1.{s}'] - head[f'finger2-1.{s}']
    n = np.cross(mid, across); n /= np.linalg.norm(n)
    if n[1] > 0: n = -n
    for f in range(2, 6):
        for k, deg in ((1, 78), (2, 98), (3, 62)):
            b = f'finger{f}-{k}.{s}'; d = tail[b] - head[b]
            local[b] = rot(np.cross(d / np.linalg.norm(d), n), deg)
    ac = across / np.linalg.norm(across)
    for k, deg, mix in ((1, 28, .6), (2, 34, 1.3), (3, 48, 1.6)):
        b = f'finger1-{k}.{s}'; d = tail[b] - head[b]
        local[b] = rot(np.cross(d / np.linalg.norm(d), n + ac * mix), deg)
SCALE = {'wrist.L': 1.16, 'wrist.R': 1.16, 'head': 1.05, 'foot.L': 1.05, 'foot.R': 1.05}
M4 = {}
def mat(b):
    if b in M4: return M4[b]
    m = np.eye(4); r = local.get(b, np.eye(3)) * SCALE.get(b, 1)
    m[:3, :3] = r; m[:3, 3] = head[b] - r @ head[b]
    p = parent[b]
    M4[b] = mat(p) @ m if p else m
    return M4[b]
BM = np.stack([mat(b) for b in names])
def bake(p):
    h = np.concatenate([p['v'], np.ones((len(p['v']), 1))], 1)
    p['v'] = np.einsum('vb,bij,vj->vi', p['w'], BM, h)[:, :3]
for p in parts.values(): bake(p)

# ---------------------------------------------------------------- 22 bones
def moved(b, pt): return (mat(b) @ np.append(pt, 1))[:3]
BONES = [('pelvis', None, 'root'), ('spine1', 'pelvis', 'spine04'), ('spine2', 'spine1', 'spine03'), ('chest', 'spine2', 'spine02'),
         ('neck', 'chest', 'neck01'), ('head', 'neck', 'head')]
for s in 'LR':
    BONES += [(f'clav{s}', 'chest', f'clavicle.{s}'), (f'arm{s}', f'clav{s}', f'upperarm01.{s}'), (f'fore{s}', f'arm{s}', f'lowerarm01.{s}'),
              (f'twist{s}', f'fore{s}', f'lowerarm02.{s}'), (f'hand{s}', f'twist{s}', f'wrist.{s}'),
              (f'thigh{s}', 'pelvis', f'upperleg01.{s}'), (f'shin{s}', f'thigh{s}', f'lowerleg01.{s}'), (f'foot{s}', f'shin{s}', f'foot.{s}')]
bi = {b[0]: i for i, b in enumerate(BONES)}
bpos = np.array([moved(src, head[src]) for _, _, src in BONES])
for s in 'LR':
    # The joint between hip and spine sits at the hips' height.
    pass
hipmid = (head['upperleg01.L'] + head['upperleg01.R']) / 2
bpos[bi['pelvis']] = hipmid
def owner(b):
    s = b[-1] if b[-2:] in ('.L', '.R') else ''
    q = b
    while q:
        for n, _, src in BONES:
            if src == q: return n
        if q in ('spine05', 'pelvis.L', 'pelvis.R', 'root'): return 'pelvis'
        if q == 'spine01': return 'chest'
        if q == f'shoulder01.{s}': return f'clav{s}'
        if q in ('neck02', 'neck03'): return 'neck'
        q = parent[q]
    return 'pelvis'
own = np.array([bi[owner(b)] for b in names])
def reduce(w):
    r = np.zeros((len(w), len(BONES)))
    for i, o in enumerate(own): r[:, o] += w[:, i]
    top = np.argsort(-r, 1)[:, :4]
    tw = np.take_along_axis(r, top, 1); tw /= np.maximum(tw.sum(1, keepdims=True), 1e-9)
    return top, tw

# ---------------------------------------------------------------- meshes ready for the graphics card
def pack(p):
    v, f, ft = p['v'], p['f'], p['ft']
    n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    key = np.stack([f.ravel(), ft.ravel()], 1)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    top, tw = reduce(p['w'])
    uv = p['vt'][u[:, 1]].copy(); uv[:, 1] = 1 - uv[:, 1]
    return dict(pos=v[u[:, 0]], nor=n[u[:, 0]], uv=uv, j=top[u[:, 0]], w=tw[u[:, 0]], idx=inv.reshape(-1))

ground = parts['shoes']['v'][:, 1].min()
for p in parts.values(): p['v'][:, 1] -= ground
bpos[:, 1] -= ground
for k in 'xyz': pass

chunks, views, accs, meshes, nodes = [], [], [], [], []
def acc(a, ct, typ, tgt=None, mm=False):
    raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4)
    views.append({'buffer': 0, 'byteOffset': sum(map(len, chunks)), 'byteLength': len(raw), **({'target': tgt} if tgt else {})}); chunks.append(raw)
    d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': typ}
    if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
    accs.append(d); return len(accs) - 1
for i, (n, p, _) in enumerate(BONES):
    t = bpos[i] - (bpos[bi[p]] if p else 0)
    nodes.append({'name': n, 'translation': t.tolist(), 'children': [bi[c] for c, q, _ in BONES if q == n]})
for nd in nodes:
    if not nd['children']: del nd['children']
ibm = np.tile(np.eye(4), (len(BONES), 1, 1)); ibm[:, :3, 3] = -bpos
ib = acc(ibm.transpose(0, 2, 1).astype('<f4').reshape(-1, 16), 5126, 'MAT4')
roots = [0]
for name, p in parts.items():
    m = pack(p)
    at = {'POSITION': acc(m['pos'].astype('<f4'), 5126, 'VEC3', 34962, True), 'NORMAL': acc(m['nor'].astype('<f4'), 5126, 'VEC3', 34962),
          'TEXCOORD_0': acc(m['uv'].astype('<f4'), 5126, 'VEC2', 34962), 'JOINTS_0': acc(m['j'].astype('u1'), 5121, 'VEC4', 34962), 'WEIGHTS_0': acc(m['w'].astype('<f4'), 5126, 'VEC4', 34962)}
    ix = acc(m['idx'].astype('<u2' if len(m['pos']) < 65536 else '<u4'), 5123 if len(m['pos']) < 65536 else 5125, 'SCALAR', 34963)
    meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': ix}]})
    nodes.append({'name': name, 'mesh': len(meshes) - 1, 'skin': 0}); roots.append(len(nodes) - 1)
    print(f'{name:7s} {len(m["pos"]):6d} points {len(m["idx"]) // 3:6d} triangles')
blob = b''.join(chunks)
g = {'asset': {'version': '2.0', 'generator': 'instinct build_fighter.py'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes,
     'skins': [{'joints': list(range(len(BONES))), 'inverseBindMatrices': ib, 'skeleton': 0}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(f'{OUT}/blaze.glb', 'wb') as fh:
    fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
for n in ('pelvis', 'chest', 'neck', 'head', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR'): print(n, bpos[bi[n]].round(2))
print('height', parts['skin']['v'][:, 1].max().round(2), parts['hairA']['v'][:, 1].max().round(2))

# ---------------------------------------------------------------- outfits
N = 2048
def posmap(p):
    """Where on the body each texture pixel sits, so paint can be placed by body position."""
    out = np.zeros((N, N, 3), 'f4'); hit = np.zeros((N, N), bool)
    uv = p['vt'].copy(); uv[:, 1] = 1 - uv[:, 1]; uv = uv * N
    for tri, tt in zip(p['f'], p['ft']):
        a, b, c = uv[tt]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1; x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, N - 1), min(y1, N - 1)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        l1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; l2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        ins = (l1 >= -.02) & (l2 >= -.02) & (l1 + l2 <= 1.02)
        P = p['v'][tri]; q = P[0] + l1[..., None] * (P[1] - P[0]) + l2[..., None] * (P[2] - P[0])
        s = np.s_[y0:y1 + 1, x0:x1 + 1]; out[s][ins] = q[ins]; hit[s] |= ins
    return out, hit
hx = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def noise(scale, seed):
    r = np.random.default_rng(seed); o = np.zeros((N, N))
    for k in range(4):
        n = max(2, int(scale * 2 ** k)); o += np.asarray(Image.fromarray(r.random((n, n)).astype('f4')).resize((N, N), Image.BICUBIC)) / 2 ** k
    return (o - o.min()) / (o.max() - o.min())
def bleed(img, hit):
    """Spread colour past the edge of each cloth piece, so no black seams show."""
    ix = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return img[ix[0], ix[1]]
def save(img, name, q=88):
    Image.fromarray((np.clip(img, 0, 1) * 255).astype('u1')).save(f'{OUT}/{name}.webp', quality=q, method=6)

pm, hit = posmap(parts['suit'])
src = np.asarray(Image.open(f'{SRC}/suit/male_casualsuit05_diffuse.png').convert('RGBA').resize((N, N))).astype('f4') / 255
lum = src[..., :3] @ np.array([.3, .55, .15])
yy, xx = np.mgrid[0:N, 0:N] / N * 640
jeans = (yy > 356) & (xx < 386)
shirt = ((xx < 138) & (yy < 142) & (xx < 112)) | ((xx > 368) & (xx < 446) & (yy < 197)) | ((xx > 532) & (yy > 158) & (yy < 356)) | ((xx > 388) & (xx < 514) & (yy > 356) & (yy < 404))
jacket = ~jeans & ~shirt
def even(mask):
    """The cloth's own light and dark marks, centred on 1."""
    m = mask & hit & (lum > .02); return np.clip(lum / np.median(lum[m]), .25, 2.2)
Lj, Ld = even(jacket), even(jeans)
grain = np.asarray(Image.open(f'{SRC}/fabric_leather_02_Diffuse.jpg').convert('L').resize((512, 512))).astype('f4') / 255
grain = np.tile(grain / grain.mean(), (4, 4))
arm = np.zeros((N, N)); sleeve = np.zeros((N, N), bool)
for s in 'LR':
    a, b = bpos[bi[f'arm{s}']], bpos[bi[f'hand{s}']]; d = (b - a) / np.linalg.norm(b - a)
    t = ((pm - a) @ d) / np.linalg.norm(b - a); side = pm[..., 0] * np.sign(a[0]) > 0
    on = side & jacket & ((xx > 200) & (xx < 530) & (yy > 180) & (yy < 350)); arm[on] = t[on]; sleeve |= on
# Original emblem for the back: a flame made of three tongues.
E = Image.new('L', (512, 512), 0); dr = ImageDraw.Draw(E)
def tongue(cx, w, h, lean, base=430, fill=255):
    pts = []
    for k in range(41):
        u = k / 40; ww = w * np.sin(np.pi * min(1, .28 + u * .72)) ** 1.1 * (1 - u ** 3); pts.append((cx + lean * u ** 1.6 * 100 + np.sin(u * 5) * 10 - ww, base - u * h))
    for k in range(40, -1, -1):
        u = k / 40; ww = w * np.sin(np.pi * min(1, .28 + u * .72)) ** 1.1 * (1 - u ** 3); pts.append((cx + lean * u ** 1.6 * 100 + np.sin(u * 5) * 10 + ww, base - u * h))
    dr.polygon(pts, fill=fill)
tongue(256, 96, 380, .25); tongue(150, 58, 235, -.35); tongue(362, 58, 265, .45); tongue(256, 42, 190, .1, 430, 0)
E = np.asarray(E.filter(ImageFilter.GaussianBlur(1.5))).astype('f4') / 255
cy = bpos[bi['chest']][1] + .55
eu = np.clip((0.5 - pm[..., 0] / 2.7) * 512, 0, 511).astype(int); ev = np.clip((.5 - (pm[..., 1] - cy) / 2.7) * 512, 0, 511).astype(int)
emblem = E[ev, eu] * ((pm[..., 2] < bpos[bi['chest']][2] - .2) & jacket & ~sleeve)
n1, n2 = noise(8, 1), noise(40, 2)
hipy = bpos[bi['pelvis']][1]; kneey = bpos[bi['shinR']][1]

OUTFITS = {
    # name: jacket, sleeves, sleeve band, emblem, jeans, shirt, jeans fade, stitch lift
    'ember': ('#a8261a', '#1b181c', '#e8dcc3', '#efc07a', '#2b2c33', '#cfc7b8', .45),
    'tide': ('#d4d8d6', '#1d4d8f', '#e9eef0', '#1d4d8f', '#7f7a6c', '#16253c', .6),
}
for name, (cj, cs, cb, ce, cd, ch, fade) in OUTFITS.items():
    img = np.zeros((N, N, 3), 'f4'); wear = np.clip((n1 - .55) * 2.2, 0, 1) * np.clip((n2 - .4) * 2, 0, 1)
    jc = np.where(sleeve[..., None], hx(cs), hx(cj))
    band = sleeve & (((arm > .2) & (arm < .27)) | ((arm > .295) & (arm < .315)))
    jc = np.where(band[..., None], hx(cb), jc)
    jc = jc * (1 - emblem[..., None] * .92) + hx(ce) * emblem[..., None] * .92
    img[:] = jc * (Lj * (.86 + .14 * grain))[..., None] * (1 + .35 * wear[..., None]) + .05 * wear[..., None]
    dj = hx(cd) * (1 + (Ld[..., None] - 1) * fade) * (.92 + .16 * n2[..., None])
    dust = np.clip(1 - np.abs(pm[..., 1] - kneey) / 1.1, 0, 1) * np.clip(n1 * 1.6 - .5, 0, 1) + np.clip(1 - pm[..., 1] / 2.2, 0, 1) * .5 * n1
    dj = dj * (1 - .28 * dust[..., None]) + np.array([.42, .37, .31]) * .28 * dust[..., None]
    img = np.where(jeans[..., None], dj, img)
    img = np.where(shirt[..., None], hx(ch) * (.9 + .2 * n2[..., None]), img)
    save(bleed(img, hit), f'suit-{name}')
ao = np.asarray(Image.open(f'{SRC}/suit/male_casualsuit05_ao.png').convert('L').resize((N, N))).astype('f4') / 255
rough = np.where(jeans, .9, np.where(shirt, .85, np.where(sleeve, .44, .5) + (grain - 1) * .25 + n1 * .14))
orm = np.stack([ao, np.clip(rough, .2, 1), np.zeros((N, N))], -1).astype('f4')
im = Image.fromarray((np.clip(bleed(orm, hit), 0, 1) * 255).astype('u1')).resize((1024, 1024)); im.save(f'{OUT}/suit-orm.webp', quality=88)
Image.open(f'{SRC}/suit/male_casualsuit05_normal.png').convert('RGB').resize((N, N), Image.LANCZOS).save(f'{OUT}/suit-normal.webp', quality=90, method=6)

# Glove leather: grain, creases and scuffs, main color on the left half and accent on the right.
g5 = grain[:512, :512]; n1s = n1[::4, ::4]; n2s = n2[::4, ::4]; right = (np.arange(512) >= 256)[None, :, None]
for name, a, b in (('ember', '#17151a', '#8f1f16'), ('tide', '#1a3f78', '#cfd6d8')):
    save(np.where(right, hx(b), hx(a)) * (.62 + .34 * g5 + .3 * n2s)[..., None] + .10 * np.clip(n1s - .6, 0, 1)[..., None], f'gloves-{name}', 88)
# Shoes, skin, eyes, brows, hair.
sh = np.asarray(Image.open(f'{SRC}/shoes/shoes02_diffuse.png').convert('RGB').resize((1024, 1024))).astype('f4') / 255
sl = (sh @ np.array([.3, .55, .15]))[..., None]
save(bleed(sh * .55 + sl * .35, sl[..., 0] > .02), 'shoes-ember', 86)
save(bleed(sl * np.array([1.25, 1.2, 1.1]) + .16, sl[..., 0] > .02), 'shoes-tide', 86)
sk = np.asarray(Image.open([f'{SRC}/skin/{f}' for f in os.listdir(f'{SRC}/skin') if 'diffuse' in f][0]).convert('RGB').resize((N, N))).astype('f4') / 255
save(sk, 'skin', 86)
Image.open(f'{SRC}/eyes/brown_eye.png').convert('RGB').resize((256, 256)).save(f'{OUT}/eye.webp', quality=88)
def hair(path, out, dark, light, size):
    h = np.asarray(Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS)).astype('f4') / 255
    l = h[..., :3] @ np.array([.3, .55, .15]); al = h[..., 3]; ok = al > .3; lo, hi = np.percentile(l[ok], [3, 98]); k = np.clip((l - lo) / (hi - lo), 0, 1)[..., None]
    c = bleed(hx(dark) * (1 - k) + hx(light) * k, ok)
    Image.fromarray((np.dstack([np.clip(c, 0, 1), al]) * 255).astype('u1'), 'RGBA').save(f'{OUT}/{out}.webp', quality=86, method=6)
hair(f'{SRC}/hairA/short01_diffuse.png', 'hair-ember', '#0b0807', '#4a3226', 1024)
hair(f'{SRC}/hairB/short02_diffuse.png', 'hair-tide', '#6d5230', '#ead3a0', 1024)
hair(f'{SRC}/brows/eyebrow001.png', 'brows', '#120c0a', '#3a2820', 256)
