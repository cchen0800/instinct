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
model = next((name for name in ('flare','cirrus','veil','nova','twenty','glyph') if '--'+name in sys.argv), 'blaze')
custom = model != 'blaze'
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

def extra(name, k, mask=1.0):
    d = np.zeros_like(V)
    for line in open(f'{SRC}/targets/x/{name}.target'):
        q = line.split()
        if len(q) == 4 and not q[0].startswith('#'): d[int(q[0])] += k * np.array([float(x) for x in q[1:]])
    return d * mask
def both(name, k): return extra('l-' + name, k) + extra('r-' + name, k)

# An athletic young man with an even mix of the three face types, so he looks like nobody in particular.
for n, k in [('caucasian', .4), ('african', .3), ('asian', .3)]: target(f'{n}-male-young', k)
target('universal-male-young-averagemuscle-averageweight', .3)
target('universal-male-young-maxmuscle-averageweight', .7)
target('male-young-averagemuscle-averageweight-idealproportions', .25)
target('male-young-maxmuscle-averageweight-idealproportions', .6)
target('head-square', .4)
target('chin-width-incr', .4)

# Face of fighter A, on top of the base: lean, strong brow and jaw, a little older.
V += (extra('head-age-incr', .32) + extra('head-fat-decr', .45) + both('cheek-bones-incr', .45) + both('cheek-volume-decr', .35) + extra('chin-jaw-drop-incr', .15)
      + extra('nose-hump-incr', .3) + extra('nose-scale-horiz-decr', .25) + both('eye-eyefold-down', .35) + both('eye-height2-decr', .3) + extra('mouth-scale-horiz-incr', .2) + both('eye-bag-incr', .3))
# What changes for each expression, and for fighter B's own face.
def eyes(n, k): return extra(f'eye-left-{n}', k) + extra(f'eye-right-{n}', k)
def brow(n, k): return extra(f'eyebrows-left-{n}', k) + extra(f'eyebrows-right-{n}', k)
def nostril(n, k): return extra(f'nose-left-{n}', k) + extra(f'nose-right-{n}', k)
MORPHS = {
    'faceB': extra('head-oval', .5) + extra('head-square', -0) + extra('chin-width-decr', .5) + extra('chin-prominent-incr', .4) + extra('chin-cleft-incr', .5) + extra('nose-scale-vert-incr', .35) + extra('nose-scale-horiz-decr', .35)
             + extra('nose-hump-decr', .3) + both('eye-eyefold-up', .4) + both('eye-trans-in', .2) + extra('forehead-scale-vert-incr', .35) + extra('mouth-scale-horiz-decr', .15) + extra('mouth-lowerlip-volume-incr', .3) + both('cheek-bones-decr', .3),
    'angry': brow('down', 1.0) + eyes('slit', .4) + nostril('elevation', .55) + nostril('dilatation', .4) + extra('mouth-compression', .5) + extra('mouth-depression', .35) + extra('nose-compression', .3),
    'effort': brow('down', .9) + eyes('slit', .25) + nostril('elevation', .8) + nostril('dilatation', .6) + extra('mouth-open', .42) + extra('mouth-retraction', .75) + extra('mouth-upward-retraction', .7) + extra('neck-platysma', .8),
    'pain': brow('inner-up', .6) + brow('down', .4) + eyes('closure', .85) + nostril('elevation', .7) + extra('mouth-open', .6) + extra('mouth-retraction', .8) + extra('mouth-depression-retraction', .4) + extra('neck-platysma', .5),
    'blink': eyes('closure', 1.0),
    'fear': brow('inner-up', 1.0) + brow('up', .8) + eyes('opened-up', 1.0) + extra('mouth-open', .75) + extra('mouth-retraction', .45) + extra('mouth-depression', .4) + extra('neck-platysma', .6),
    'shout': brow('down', 1.0) + eyes('slit', .15) + nostril('elevation', .9) + nostril('dilatation', .7) + extra('mouth-open', 1.0) + extra('mouth-upward-retraction', .9) + extra('mouth-retraction', .35) + extra('neck-platysma', 1.0),
    'grin': extra('mouth-corner-puller', 1.0) + eyes('slit', .25) + brow('extern-up', .45) + extra('mouth-open', .12) + extra('mouth-upward-retraction', .3),
    'pant': extra('mouth-open', .38) + brow('inner-up', .35) + nostril('dilatation', .6),
}
# The eyeballs also turn: up and down, and to the sides. These two shapes only touch the eyes.
LOOK = {'lookUp': (0, 1), 'lookSide': (1, 0)}

# Keep the same joints. Shape the face before fitting eyelids, teeth and eyes.
if custom:
    V += (extra('head-oval', .68) + extra('chin-width-decr', .85)
          + both('cheek-bones-incr', .42) + extra('mouth-lowerlip-volume-incr', .65)
          + extra('nose-hump-decr', .85) + both('eye-eyefold-up', .7))

if model == 'nova':
    # A young, soft, calm face: no age, no bags, a small nose, thin raised brows, a narrow chin.
    V += (extra('head-age-incr', -.32) + extra('head-age-decr', .55) + both('eye-bag-incr', -.3) + both('eye-eyefold-down', -.35) + extra('nose-hump-incr', -.3)
          + extra('nose-volume-decr', .5) + extra('nose-scale-vert-decr', .25) + extra('nose-point-up', .3) + brow('down', -.25) + extra('eyebrows-angle-up', .35) + extra('eyebrows-trans-up', .4) + extra('forehead-nubian-incr', .3)
          + both('eye-scale-incr', .35) + extra('chin-jaw-drop-incr', -.15) + extra('chin-width-decr', .35) + extra('chin-bones-decr', .6) + extra('head-scale-horiz-decr', .35) + extra('mouth-scale-horiz-decr', .4) + both('cheek-volume-incr', .3))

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
def fit(folder, objname, cloname, V=V):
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
parts['lashes'], _ = fit('lashes', 'eyelashes01.obj', 'eyelashes01.mhclo')
parts['teeth'], _ = fit('teeth', 'teeth_base.obj', 'teeth_base.mhclo')
FACE = {'hairA': ('hairA', 'short01.obj', 'short01.mhclo'), 'hairB': ('hairB', 'short02.obj', 'short02.mhclo'), 'eyes': ('eyes', 'low-poly.obj', 'low-poly.mhclo'), 'brows': ('brows', 'eyebrow001.obj', 'eyebrow001.mhclo'),
        'lashes': ('lashes', 'eyelashes01.obj', 'eyelashes01.mhclo'), 'teeth': ('teeth', 'teeth_base.obj', 'teeth_base.mhclo')}
moves = {n: {m: fit(*a, V + d)[0]['v'] for m, d in MORPHS.items()} for n, a in FACE.items()}
moves['skin'] = {m: V + d for m, d in MORPHS.items()}
for m, (sx, sy) in LOOK.items():
    v = parts['eyes']['v']; out = v.copy()
    for side in (v[:, 0] > 0, v[:, 0] <= 0):
        c = (v[side].min(0) + v[side].max(0)) / 2; q = v[side] - c; a = np.radians(22)
        # A small turn as a straight move: forward points go up (or to +x), and top (or +x) points go back.
        out[side] = c + q + np.stack([sx * q[:, 2], sy * q[:, 2], -sy * q[:, 1] - sx * q[:, 0]], 1) * np.tan(a)
    moves['eyes'][m] = out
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
if not custom:
    parts['gloves'], under = gloves()
    keep &= ~np.isin(F, under).all(1)
else:
    keep = G == 'body'
parts['skin'] = dict(v=V.copy(), vt=VT, f=F[keep], ft=FT[keep], w=W)

# ---------------------------------------------------------------- closed fists, bigger hands
def rot(axis, deg):
    a = axis / np.linalg.norm(axis); t = np.radians(deg); x, y, z = a
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K

local, loose = {}, {}  # bone -> (3x3 rotation about its head)
for s in 'LR':
    wrist = head[f'wrist.{s}']
    mid = head[f'finger3-1.{s}'] - wrist
    across = head[f'finger5-1.{s}'] - head[f'finger2-1.{s}']
    n = np.cross(mid, across); n /= np.linalg.norm(n)
    if n[1] > 0: n = -n
    f_angles = ((1, 22), (2, 28), (3, 18)) if model == 'cirrus' else ((1, 30), (2, 38), (3, 24)) if model == 'veil' else ((1, 78), (2, 98), (3, 62))
    t_angles = ((1, 14, .4), (2, 18, .8), (3, 20, 1.0)) if model == 'cirrus' else ((1, 18, .5), (2, 22, .9), (3, 24, 1.1)) if model == 'veil' else ((1, 28, .6), (2, 34, 1.3), (3, 48, 1.6))
    for f in range(2, 6):
        for k, deg in f_angles:
            b = f'finger{f}-{k}.{s}'; d = tail[b] - head[b]
            local[b] = rot(np.cross(d / np.linalg.norm(d), n), deg)
            # A hand at ease: fingers a little bent, the small ones more.
            loose[b] = rot(np.cross(d / np.linalg.norm(d), n), (14 + 3 * f, 20 + 3 * f, 12 + 2 * f)[k - 1])
    ac = across / np.linalg.norm(across)
    for k, deg, mix in t_angles:
        b = f'finger1-{k}.{s}'; d = tail[b] - head[b]
        local[b] = rot(np.cross(d / np.linalg.norm(d), n + ac * mix), deg)
        loose[b] = rot(np.cross(d / np.linalg.norm(d), n + ac * mix), (4, 8, 14)[k - 1])
hscale = 1.06 if model == 'cirrus' else 1.04 if model == 'veil' else 1.16
SCALE = {'wrist.L': hscale, 'wrist.R': hscale, 'head': 1.05, 'foot.L': 1.05, 'foot.R': 1.05}
M4 = {}
def mat(b):
    if b in M4: return M4[b]
    m = np.eye(4); r = local.get(b, np.eye(3)) * SCALE.get(b, 1)
    m[:3, :3] = r; m[:3, 3] = head[b] - r @ head[b]
    p = parent[b]
    M4[b] = mat(p) @ m if p else m
    return M4[b]
BM = np.stack([mat(b) for b in names])
fists, local, M4 = (local, M4), loose, {}
BM_OPEN = np.stack([mat(b) for b in names])
local, M4 = fists
def posed(v, w, bm=None): return np.einsum('vb,bij,vj->vi', w, BM if bm is None else bm, np.concatenate([v, np.ones((len(v), 1))], 1))[:, :3]
for n, p in parts.items():
    p['m'] = {m: posed(v, p['w']) for m, v in moves.get(n, {}).items()}
    if n == 'gloves': p['m']['open'] = posed(p['v'], p['w'], BM_OPEN)
    p['v'] = posed(p['v'], p['w'])

# ---------------------------------------------------------------- smooth surfaces
from scipy import sparse
def edges(f):
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); opp = np.concatenate([f[:, 2], f[:, 0], f[:, 1]])
    u, inv, cnt = np.unique(e, axis=0, return_inverse=True, return_counts=True); return u, inv.reshape(-1), cnt, opp
def split(f, inv, n):
    k = len(f); a, b, c = n + inv[:k], n + inv[k:2 * k], n + inv[2 * k:]
    return np.concatenate([np.stack(t, 1) for t in ((f[:, 0], a, c), (f[:, 1], b, a), (f[:, 2], c, b), (a, b, c))])
def smooth(p):
    """One round of Loop subdivision: four faces for one, and corners eased into curves."""
    used, f = np.unique(p['f'], return_inverse=True); f = f.reshape(-1, 3); n = len(used)
    u, inv, cnt, opp = edges(f); m = len(u); inner = cnt == 2
    r = np.arange(m); k = np.where(inner, .375, .5)
    odd = sparse.coo_matrix((np.concatenate([k, k]), (np.concatenate([r, r]), np.concatenate([u[:, 0], u[:, 1]]))), (m, n)) + sparse.coo_matrix((np.where(inner[inv], .125, 0), (inv, opp)), (m, n))
    rim = ~inner; on = np.zeros(n, bool); on[u[rim].ravel()] = True
    A = sparse.coo_matrix((np.ones(2 * m), (np.concatenate([u[:, 0], u[:, 1]]), np.concatenate([u[:, 1], u[:, 0]]))), (n, n)).tocsr()
    B = sparse.coo_matrix((np.ones(2 * rim.sum()), (np.concatenate([u[rim, 0], u[rim, 1]]), np.concatenate([u[rim, 1], u[rim, 0]]))), (n, n)).tocsr()
    val = np.asarray(A.sum(1)).ravel(); beta = np.where(val == 3, 3 / 16, 3 / (8 * np.maximum(val, 1))); bv = np.maximum(np.asarray(B.sum(1)).ravel(), 1)
    even = sparse.diags(np.where(on, .75, 1 - val * beta)) + sparse.diags(np.where(on, 0, beta)) @ A + sparse.diags(np.where(on, .25 / bv, 0)) @ B
    S = sparse.vstack([even, odd]).tocsr()
    ut, ft = np.unique(p['ft'], return_inverse=True); ft = ft.reshape(-1, 3); ue, uinv, _, _ = edges(ft); vt = p['vt'][ut]
    return dict(S=S, used=used, tri=f, v=S @ p['v'][used], w=S @ p['w'][used], m={q: S @ x[used] for q, x in p['m'].items()}, f=split(f, inv, n), vt=np.concatenate([vt, (vt[ue[:, 0]] + vt[ue[:, 1]]) / 2]), ft=split(ft, uinv, len(ut)))
# Passers-by stand far back: they wear the plain versions, a quarter of the shapes.
if not custom:
    # The fighters' clothes hang loose: jeans wider toward the cuff, the jacket toward its hem.
    from scipy.sparse.csgraph import connected_components
    def looser(p):
        used, f = np.unique(p['f'], return_inverse=True); f = f.reshape(-1, 3); n = len(used); v = p['v'][used]
        k, lab = connected_components(sparse.coo_matrix((np.ones(3 * len(f)), (f.ravel(), np.roll(f, 1, 1).ravel())), (n, n)), False)
        kind = np.full(n, 'fixed', object)                       # shirt, tie, buttons: they stay on the body
        for i in range(k):
            m = lab == i; lo, hi = v[m].min(0), v[m].max(0)
            if lo[1] < -5: kind[m] = 'jeans'
            elif m.sum() > 1000: kind[m] = 'jacket'
        e, inv, cnt, _ = edges(f); rim = np.zeros(n, bool); rim[e[cnt == 1].ravel()] = True
        nor = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        for q in range(3): np.add.at(nor, f[:, q], fn)
        nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
        y, out = v[:, 1], np.abs(v[:, 0]); jeans, jacket = kind == 'jeans', kind == 'jacket'; sleeve = jacket & (out > 2.25)
        ramp = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
        reach = (np.abs(v[:, 0]) - 2.25) / 3.4                     # along the arm, shoulder 0 to cuff 1
        wide = np.where(jeans, .03 + .30 * ramp((1.2 - y) / 8), 0) + np.where(jacket & ~sleeve, .02 + .20 * ramp((5.2 - y) / 4.6), 0) + np.where(sleeve, .10 * ramp(reach * 4) * ramp((1 - reach) * 5), 0)
        free = np.where(jeans, .85 * ramp((1.7 - y) / 6.5), 0) + np.where(jacket & ~sleeve, .75 * ramp((5.4 - y) / 4.4), 0) + np.where(sleeve, .42 * ramp(reach * 5) * ramp((1 - reach) * 7), 0)
        spare = np.where(jeans, .015 + .075 * ramp((0 - y) / 6), 0) + np.where(jacket & ~sleeve, .025, 0) + np.where(sleeve, .055 * ramp(reach * 4), 0)
        v2 = v + nor * wide[:, None]
        p['v'] = p['v'].copy(); p['v'][used] = v2
        return dict(used=used, kind=kind, free=free, spare=spare)
    suit0 = {k: (v.copy() if hasattr(v, 'copy') else v) for k, v in parts['suit'].items()}; hang = looser(parts['suit'])
    low = {f'far_{n}': dict(suit0 if n == 'suit' else parts[n], m={'faceB': parts[n]['m']['faceB']} if parts[n]['m'] else {}) for n in ('suit', 'skin')}
    base_suit = dict(parts['suit']); base_suit_tri = np.unique(base_suit['f'], return_inverse=True)[1].reshape(-1, 3)
    for n in ('suit', 'skin'): parts[n] = smooth(parts[n])

# The head gets most of its own picture. Its corner of the old picture (right side) is spread over
# two thirds of the new one; the neck and chest under the collar take a small corner.
def spread(uv):
    h = uv[:, 0] > .6352; y = 1 - uv[:, 1]
    return np.where(h[:, None], np.stack([(uv[:, 0] - .6352) / .3648 * .66, 1 - (y - .20) / .70], 1), np.stack([.68 + uv[:, 0] * .42, 1 - y * .42], 1))
q = parts['skin']
def spread_head(part):
    isle = (part['vt'][part['ft']][:, :, 0] > .6352).sum(1)
    keepf = (isle == 3) | (isle == 0)
    part['f'], part['ft'] = part['f'][keepf], part['ft'][keepf]
    part['vt'] = spread(part['vt'])

# Scalp: where short hair grows, copied from the skin so it moves with the face.
hb = posed(head['head'][None], np.eye(len(names))[[names.index('head')]])[0]
def scalp(v):
    """0 on the face, 1 well inside the hairline. Works on resting positions."""
    x, y, z = np.abs(v[:, 0]), v[:, 1] - EYE[1], v[:, 2] - EYE[2]
    ramp = lambda t, w: np.clip(t / w, 0, 1)
    front = ramp(y - .60 - .10 * np.clip((x - .2) / .35, 0, 1) ** 1.5 + .022 * np.sin(x * 17 + 1) + .016 * np.sin(v[:, 0] * 41 + 2) + .012 * np.sin(v[:, 0] * 93), .20)      # forehead, set back a little at the temples
    side = ramp(-z - .64 + .10 * np.clip((y - .2) / .5, 0, 1) + np.clip(.6 - y, 0, 1) * .10, .08) * ramp(y - np.interp(-z, [.6, .8, 1.25, 1.45, 2.1], [.12, .10, .12, -.55, -.80]), .14)
    burn = .55 * ramp(-z - .70 - .10 * np.clip(.1 - y, 0, 1), .06) * ramp(.86 + z, .06) * ramp(y + .27, .22)
    temple = ramp(.70 * y - .72 * z - .74 + .012 * np.sin(v[:, 1] * 37), .16) * ramp(y - .30, .15)      # rounds off the corner between forehead and side
    return np.maximum(np.maximum(np.maximum(front, side), burn), temple)
EYE = parts['eyes']['v'].mean(0); EYE = np.array([0, EYE[1], parts['eyes']['v'][:, 2].max()])
if not custom:
    parts.update(low)
    spread_head(parts['far_skin'])
    spread_head(q)
    g = scalp(q['v'])
    sel = (g[q['f']] > .01).any(1)
    parts['scalp'] = dict(v=q['v'], w=q['w'], m=q['m'].copy(), f=q['f'][sel], ft=q['ft'][sel], vt=q['vt'])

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
    def normals(v):
        n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        for k in range(3): np.add.at(n, f[:, k], fn)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    n = normals(v)
    key = np.stack([f.ravel(), ft.ravel()], 1)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    top, tw = reduce(p['w'])
    uv = p['vt'][u[:, 1]].copy(); uv[:, 1] = 1 - uv[:, 1]
    return dict(corner=u[:, 0], pos=v[u[:, 0]], nor=n[u[:, 0]], uv=uv, j=top[u[:, 0]], w=tw[u[:, 0]], idx=inv.reshape(-1), morphs=[((x - v)[u[:, 0]], (normals(x) - n)[u[:, 0]]) for x in p['m'].values()])

ground = parts['shoes']['v'][:, 1].min()
EYE[1] -= ground; hb[1] -= ground
for n, p in parts.items():
    if n == 'scalp': continue
    p['v'][:, 1] -= ground
    for v in p['m'].values(): v[:, 1] -= ground
bpos[:, 1] -= ground
for k in 'xyz': pass

if model == 'flare':
    from flare import dress
    parts = dress(parts, BONES, bpos, names, SRC, OUT)
elif model in ('nova', 'twenty', 'glyph'):
    import importlib
    parts = importlib.import_module(model).dress(parts, BONES, bpos, names, SRC, OUT, model)
elif custom:
    from portraits import dress
    parts = dress(parts, BONES, bpos, names, SRC, OUT, model)

chunks, views, accs, meshes, nodes = [], [], [], [], []
def acc(a, ct, typ, tgt=None, mm=False, norm=False):
    if norm: a = np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1)  # rows of four bytes
    raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4)
    views.append({'buffer': 0, 'byteOffset': sum(map(len, chunks)), 'byteLength': len(raw), **({'byteStride': 4} if norm else {}), **({'target': tgt} if tgt else {})}); chunks.append(raw)
    d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': typ}
    if norm: d['normalized'] = True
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
    # A part keeps only the shapes that move it.
    p['m'] = {k: v for k, v in p['m'].items() if np.abs(v - p['v']).max() > 2e-3}
    m = pack(p)
    if name == 'suit': suit_corner = m['corner']
    at = {'POSITION': acc(m['pos'].astype('<f4'), 5126, 'VEC3', 34962, True), 'NORMAL': acc(m['nor'].astype('<f4'), 5126, 'VEC3', 34962),
          'TEXCOORD_0': acc(m['uv'].astype('<f4'), 5126, 'VEC2', 34962), 'JOINTS_0': acc(m['j'].astype('u1'), 5121, 'VEC4', 34962), 'WEIGHTS_0': acc(m['w'].astype('<f4'), 5126, 'VEC4', 34962)}
    ix = acc(m['idx'].astype('<u2' if len(m['pos']) < 65536 else '<u4'), 5123 if len(m['pos']) < 65536 else 5125, 'SCALAR', 34963)
    prim = {'attributes': at, 'indices': ix}
    if m['morphs']: prim['targets'] = [{'POSITION': acc(a.astype('<f4'), 5126, 'VEC3', None, True), 'NORMAL': acc(np.round(np.clip(b, -1, 1) * 127).astype('i1'), 5120, 'VEC3', None, False, True)} for a, b in m['morphs']]
    meshes.append({'name': name, 'primitives': [prim], **({'weights': [0] * len(p['m']), 'extras': {'targetNames': list(p['m'])}} if m['morphs'] else {})})
    nodes.append({'name': name, 'mesh': len(meshes) - 1, 'skin': 0}); roots.append(len(nodes) - 1)
    print(f'{name:7s} {len(m["pos"]):6d} points {len(m["idx"]) // 3:6d} triangles')
blob = b''.join(chunks)
g = {'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'asset': {'version': '2.0', 'generator': 'instinct build_fighter.py'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes,
     'skins': [{'joints': list(range(len(BONES))), 'inverseBindMatrices': ib, 'skeleton': 0}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(f'{OUT}/{model}.glb', 'wb') as fh:
    fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
if custom:
    for n in ('pelvis', 'chest', 'neck', 'head', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR'): print(n, bpos[bi[n]].round(2))
    sys.exit(0)
# ---------------------------------------------------------------- cloth
def cloth():
    """What the game needs to hang the clothes: points with weight, the threads between them, and how the drawn surface follows the points."""
    p = parts['suit']; S1 = p['S'].tocsr(); kind = hang['kind']; nb = len(kind); ns = S1.shape[0]
    # Jeans are simulated at the drawn fineness, everything else at the coarser one.
    jeans_f = np.array([(kind[S1.indices[S1.indptr[i]:S1.indptr[i + 1]]] == 'jeans').all() for i in range(ns)])
    coarse = np.flatnonzero(kind != 'jeans'); fine = np.flatnonzero(jeans_f); n = len(coarse) + len(fine)
    ci = np.full(nb, -1); ci[coarse] = np.arange(len(coarse)); fi = np.full(ns, -1); fi[fine] = len(coarse) + np.arange(len(fine))
    bv = base_suit['v'][hang['used']].copy(); bv[:, 1] -= ground; bw = base_suit['w'][hang['used']]
    pos = np.concatenate([bv[coarse], p['v'][fine]]); w = np.concatenate([bw[coarse], p['w'][fine]])
    free = np.concatenate([hang['free'][coarse], (S1 @ hang['free'])[fine]]); spare = np.concatenate([hang['spare'][coarse], (S1 @ hang['spare'])[fine]])
    bf = base_suit_tri; f = np.concatenate([ci[bf[(kind[bf] != 'jeans').all(1)]], fi[p['f'][jeans_f[p['f']].all(1)]]]); assert f.min() >= 0
    e, inv, cnt, opp = edges(f); order = np.argsort(inv, kind='stable'); si = inv[order]; two = np.flatnonzero((si[1:] == si[:-1])); bend = np.stack([opp[order[two]], opp[order[two + 1]]], 1)
    # The drawn surface: each of its corners is a mix of a few points.
    ptr, idx, wt = [0], [], []
    for i in range(ns):
        if jeans_f[i]: idx.append(fi[i]); wt.append(1.)
        else:
            a, b = S1.indptr[i], S1.indptr[i + 1]; idx += ci[S1.indices[a:b]].tolist(); wt += S1.data[a:b].tolist()
        ptr.append(len(idx))
    assert min(idx) >= 0
    from scipy.spatial import cKDTree
    dist, mir = cKDTree(pos).query(pos * [-1, 1, 1]); print('cloth', n, 'points', len(e), 'threads', len(bend), 'stiffeners', ns, 'drawn corners; mirror gap', np.percentile(dist, [50, 99]).round(3))
    nor = np.zeros_like(pos); fn = np.cross(pos[f[:, 1]] - pos[f[:, 0]], pos[f[:, 2]] - pos[f[:, 0]])
    for q in range(3): np.add.at(nor, f[:, q], fn)
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    top, tw = reduce(w); L = lambda ed: np.linalg.norm(pos[ed[:, 0]] - pos[ed[:, 1]], axis=1)
    ln = L(e) * (1 + (spare[e[:, 0]] + spare[e[:, 1]]) / 2)
    live = (free[e] > .002).any(1); e, ln = e[live], ln[live]; bend = bend[(free[bend] > .002).any(1)]
    head = np.array([n, len(e), len(bend), ns, len(idx), len(p['f']), len(suit_corner)], '<u4')
    with open(f'{OUT}/cloth.bin', 'wb') as fh:
        for a, t in ((head, '<u4'), (pos, '<f4'), (nor, '<f4'), (tw, '<f4'), (free, '<f4'), (ln, '<f4'), (L(bend), '<f4'), (wt, '<f4'), (ptr, '<u4'), (top, '<u2'), (mir, '<u2'), (e, '<u2'), (bend, '<u2'), (idx, '<u2'), (p['f'], '<u2'), (suit_corner, '<u2')): fh.write(np.asarray(a).astype(t).tobytes())
cloth()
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
def headmap(path):
    im = Image.open(path).convert('RGB'); w, h = im.size; o = Image.new('RGB', (N, N))
    o.paste(im.crop((0, 0, int(w * .76), int(h * .5))).resize((int(N * .76 * .42), int(N * .5 * .42)), Image.LANCZOS), (int(N * .68), 0))
    o.paste(im.crop((int(w * .6352), int(h * .2), w, int(h * .9))).resize((int(N * .66), N), Image.LANCZOS), (0, 0))
    return np.asarray(o).astype('f4') / 255
blur = lambda a, r: np.stack([ndimage.gaussian_filter(a[..., i], r) for i in range(a.shape[-1])], -1) if a.ndim == 3 else ndimage.gaussian_filter(a, r)
young, mid, old = (headmap(f'{SRC}/{q}') for q in ('skin/young_lightskinned_male_diffuse.png', 'skin2/middleage_lightskinned_male_diffuse.png', 'skin2/old_lightskinned_male_diffuse.png'))
y2 = headmap(f'{SRC}/skin2/young_lightskinned_male_diffuse2.png')
pm, hit = posmap(parts['skin']); rel = pm - EYE; ax = np.abs(rel[..., 0])
lumo = old @ np.array([.3, .55, .15]); lines = lumo - blur(lumo, 14)                       # pores, creases and spots of real skin
grow = np.clip(scalp(pm.reshape(-1, 3)).reshape(N, N), 0, 1) * hit
r1 = np.random.default_rng(5)
pores = blur(r1.random((N, N)).astype('f4'), 1.1); pores = (pores - pores.mean()) / pores.std()
fine = blur(r1.random((N, N)).astype('f4'), 3.2); fine = (fine - fine.mean()) / fine.std()
big = noise(14, 9) - .5
# Beard: jaw, chin and upper lip, by place on the head. Lips and the skin round the eyes stay clear.
under_jaw = np.interp(-rel[..., 2], [-.3, .1, .5, .75, .9], [-.62, -.62, -.60, -.35, -.25]); below = np.clip((under_jaw - .05 - rel[..., 1]) / .24, 0, 1); jaw = np.clip((.90 + rel[..., 2]) / .10, 0, 1)
red = young[..., 0] - young[..., 1]; lips = np.clip((blur(red, 3) - .30) / .08, 0, 1) * (rel[..., 1] < -.70) * (rel[..., 1] > -1.18) * (ax < .36) * (rel[..., 2] > -.45)
beard = np.clip(below * jaw, 0, 1) * (1 - lips) * np.clip((rel[..., 1] + 1.62) / .14, 0, 1) * np.clip((rel[..., 1] + 1.12 + np.clip(.9 + rel[..., 2], 0, .7) * .9) / .12, 0, 1) * hit
dots = np.clip((blur(r1.random((N, N)).astype('f4'), .9) - .545) * 16, 0, 1)
flush = np.exp(-((ax - .46) / .22) ** 2 - ((rel[..., 1] + .48) / .2) ** 2) + 1.2 * np.exp(-(ax / .14) ** 2 - ((rel[..., 1] + .5) / .13) ** 2)
under = np.exp(-((ax - .30) / .15) ** 2 - ((rel[..., 1] + .19) / .07) ** 2)
length = grow * (.42 + .58 * np.clip((rel[..., 1] - .30) / .45, 0, 1))
def hollows(p, dirs=96, S=320):
    """How open each point of the head is to the sky around it, 0 to 1: seen from many sides, is it in front or hidden?"""
    v, f = p['v'], p['f']; n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    top = v[:, 1] > EYE[1] - 3.2; ff = f[top[f].all(1)]; B = np.array([[a, b, 1 - a - b] for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1, 9) if a + b <= 1.0001])
    pts = np.einsum('kc,fcx->fkx', B, v[ff]).reshape(-1, 3); c = v[top].mean(0); got = np.zeros(len(v)); tot = np.full(len(v), 1e-6)
    for i in range(dirs):
        y = 1 - 2 * (i + .5) / dirs; a = i * 2.399963; d = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)])
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(d, u)
        px = lambda q: np.clip(((q - c) @ np.stack([u, w], 1) / 5 + .5) * S, 0, S - 1).astype(int)
        z = np.full((S, S), -1e9); q = px(pts); np.maximum.at(z, (q[:, 0], q[:, 1]), pts @ d); z = ndimage.grey_closing(z, 3)
        q = px(v); cosn = np.clip(n @ d, 0, 1); got += cosn * (v @ d > z[q[:, 0], q[:, 1]] - .05); tot += cosn
    return got / tot
def paint(p, val):
    """Spread one value per corner over the picture."""
    im = Image.new('F', (N, N)); dr = ImageDraw.Draw(im); uv = p['vt'] * [N, -N] + [0, N]
    for t, ft in zip(p['f'], p['ft']):
        a, b, c = uv[ft]; dr.polygon([tuple(a), tuple(b), tuple(c)], fill=float(val[t].mean()))
    return np.asarray(im)
open_ = hollows(parts['skin']); print('open to the sky', np.percentile(open_, [2, 20, 50, 90]).round(2))
hollow = blur(bleed(np.repeat(paint(parts['skin'], open_)[..., None], 3, -1), hit)[..., 0], 5); hollow = np.clip((hollow - .30) / .55, 0, 1)
corner = np.clip((ax - .17) / .08, 0, 1) * np.clip((.70 - ax) / .1, 0, 1) * np.clip((rel[..., 1] + 1.35) / .1, 0, 1) * np.clip((-.62 - rel[..., 1]) / .1, 0, 1) * (rel[..., 2] > -.75)
hollow = np.maximum(hollow, corner * .85)      # the corners of the mouth stretch open in a shout: no dark paint there
def face(base, tone, keep, stubble, hue, root):
    chest = (np.arange(N) > N * .67)[None, :, None] & (np.arange(N) < N * .24)[:, None, None]    # neck and chest under the collar: plain, matched to the face
    c = base * (1 - keep) + old * keep
    near = np.s_[int(N * .42):int(N * .52), int(N * .60):int(N * .64)]; c = np.where(chest, blur(base, 40) * (1 + (pores * .013 + fine * .02)[..., None]) * c[near].mean((0, 1)) / base[int(N * .02):int(N * .08), int(N * .80):int(N * .88)].mean((0, 1)), c)
    c = c * np.array(tone) * (1 + lines[..., None] * 1.2) * (1 + (pores * .013 + fine * .012 + big * .10)[..., None])
    c = c * (1 + flush[..., None] * np.array([.03, -.10, -.09])) * (1 - under[..., None] * np.array([.12, .15, .08])) * (1 - lips[..., None] * np.array([.10, .16, .12]))
    c = c * (1 - (1 - hollow[..., None]) * np.array([.50, .66, .70]))     # blood-warm shade in the hollows
    b = (beard * stubble)[..., None]; c = c * (1 - b * .34) + np.array(hue) * b * .10; c = c * (1 - b * dots[..., None] * .34)
    h = (grow * (.45 + .45 * np.clip((length - .42) / .3, 0, 1)))[..., None]; return c * (1 - h) + np.array(root) * h
save(bleed(face(young * .6 + mid * .4, (.86, .80, .74), .30, 1.0, (.20, .18, .18), (.055, .042, .036)), hit), 'skin-a', 90)
save(bleed(face(y2, (1.02, .97, .92), .22, .55, (.45, .34, .24), (.52, .39, .25)), hit), 'skin-b', 90)
# Bumps from the same photo detail, plus how shiny (red), where hair grows (green), lips (blue).
soft = blur(lines, 1.3)      # without the camera grain of the photo
hgt = soft * 5.0 + pores * .022 + fine * .03 - lips * np.clip(np.sin(rel[..., 0] * 110 + fine), 0, 1) * .15 + dots * beard * .10
gx, gy = np.gradient(hgt, axis=1), np.gradient(hgt, axis=0); nn = np.stack([-gx * 1.5, gy * 1.5, np.ones_like(gx)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
save(nn * .5 + .5, 'skin-normal', 90)
oily = np.exp(-(ax / .28) ** 2) * np.clip((rel[..., 1] + .55) / .15, 0, 1) + .5 * flush
shine = np.clip(.50 - .13 * oily + .035 * pores + .10 * (1 - np.clip(hgt * 1.2 + .7, 0, 1)) + .15 * beard - .22 * lips, .16, .9)
save(bleed(np.stack([shine, length, lips], -1), hit), 'skin-mask', 92)
Image.open(f'{SRC}/teeth/teeth.png').convert('RGB').resize((256, 256), Image.LANCZOS).save(f'{OUT}/teeth.webp', quality=88)
im = np.asarray(Image.open(f'{SRC}/lashes/eyelashes01.png').convert('RGBA').resize((512, 512), Image.LANCZOS)); im = im.copy(); im[..., :3] = 12
Image.fromarray(im, 'RGBA').save(f'{OUT}/lashes.webp', quality=88)
Image.open(f'{SRC}/eyes/grey_eye.png').convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{OUT}/eye-b.webp', quality=90)
Image.open(f'{SRC}/eyes/brown_eye.png').convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{OUT}/eye.webp', quality=88)
def hair(path, out, dark, light, size):
    h = np.asarray(Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS)).astype('f4') / 255
    l = h[..., :3] @ np.array([.3, .55, .15]); al = h[..., 3]; ok = al > .3; lo, hi = np.percentile(l[ok], [3, 98]); k = np.clip((l - lo) / (hi - lo), 0, 1)[..., None]
    c = bleed(hx(dark) * (1 - k) + hx(light) * k, ok)
    Image.fromarray((np.dstack([np.clip(c, 0, 1), al]) * 255).astype('u1'), 'RGBA').save(f'{OUT}/{out}.webp', quality=86, method=6)
hair(f'{SRC}/hairA/short01_diffuse.png', 'hair-ember', '#0b0807', '#4a3226', 1024)
hair(f'{SRC}/hairB/short02_diffuse.png', 'hair-tide', '#6d5230', '#ead3a0', 1024)
hair(f'{SRC}/brows/eyebrow001.png', 'brows', '#120c0a', '#3a2820', 256)
