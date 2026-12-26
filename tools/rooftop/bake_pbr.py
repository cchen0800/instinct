"""Shared procedural PBR map baker, smoothed faceless MakeHuman head extractor, and SDF cloud/flame sculptor."""
import numpy as np
from PIL import Image
from scipy import ndimage, sparse


def _smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _tile_noise(rng, size, fx, fy):
    """Seamless periodic noise at frequency (fx, fy) using upsampled random grid with wrap."""
    grid = rng.random((fy, fx)).astype('f4')
    pad = np.pad(grid, 1, mode='wrap')
    img = Image.fromarray(pad)
    up = np.asarray(img.resize((size + 2 * (size // fx), size + 2 * (size // fy)), Image.BICUBIC), dtype='f4')
    oy = size // fy
    ox = size // fx
    return up[oy:oy + size, ox:ox + size]


def _fbm_tile(rng, size, base_f=8, octaves=4):
    out = np.zeros((size, size), 'f4')
    amp = 0.5
    tot = 0.0
    for k in range(octaves):
        f = min(size // 2, base_f * (2 ** k))
        out += _tile_noise(rng, size, f, f) * amp
        tot += amp
        amp *= 0.5
    return (out / max(tot, 1e-6)).astype('f4')


def _height_to_normal(h, strength=2.4):
    """Periodic central-difference height -> OpenGL tangent-space normal map in [0, 1]."""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-8)
    return (n * 0.5 + 0.5).astype('f4')


def _save_rgb(arr, path, q=88):
    Image.fromarray((np.clip(arr, 0.0, 1.0) * 255.0).astype('u1'), 'RGB').save(path, quality=q, method=5)


def bake_flare_pbr(out, N=1024):
    """Bake organic tailored dark wool twill normal + ORM (no periodic stripes)."""
    rng = np.random.default_rng(101)
    yy, xx = np.mgrid[0:N, 0:N].astype('f4') / N
    twill = 0.5 + 0.5 * np.sin((xx * 260.0 + yy * 260.0) * 2.0 * np.pi)
    cross = 0.5 + 0.5 * np.sin((xx * 180.0 - yy * 40.0) * 2.0 * np.pi)
    grain = _fbm_tile(rng, N, base_f=14, octaves=4)
    tension = _fbm_tile(rng, N, base_f=5, octaves=4)
    fine = _fbm_tile(rng, N, base_f=28, octaves=3)

    h = 0.09 * twill + 0.04 * cross + 0.14 * grain + 0.24 * tension + 0.08 * fine
    normal = _height_to_normal(h, strength=2.6)
    ao = np.clip(0.84 + 0.16 * tension + 0.04 * (grain - 0.5), 0.84, 1.0)
    rough = np.clip(0.80 + 0.12 * grain + 0.06 * fine - 0.04 * twill, 0.80, 0.95)
    orm = np.stack([ao, rough, np.zeros_like(ao)], -1)
    _save_rgb(normal, f'{out}/flare-coat-normal.webp', 88)
    _save_rgb(orm, f'{out}/flare-coat-orm.webp', 88)


def bake_cirrus_pbr(out, N=1024):
    """Bake organic raw linen/cotton slub normal + ORM (no periodic stripes)."""
    rng = np.random.default_rng(202)
    warp = _tile_noise(rng, N, 192, 28)
    weft = _tile_noise(rng, N, 28, 192)
    slub = warp * 0.5 + weft * 0.5
    fine = _fbm_tile(rng, N, base_f=16, octaves=4)
    wrinkles = _fbm_tile(rng, N, base_f=6, octaves=4)

    h = 0.16 * slub + 0.10 * fine + 0.22 * wrinkles
    normal = _height_to_normal(h, strength=2.8)
    ao = np.clip(0.84 + 0.16 * wrinkles + 0.04 * (slub - 0.5), 0.84, 1.0)
    rough = np.clip(0.84 + 0.10 * fine + 0.04 * (1.0 - slub), 0.84, 0.97)
    orm = np.stack([ao, rough, np.zeros_like(ao)], -1)
    _save_rgb(normal, f'{out}/cirrus-cloth-normal.webp', 88)
    _save_rgb(orm, f'{out}/cirrus-cloth-orm.webp', 88)


def bake_veil_pbr(out, N=1024):
    """Bake ultra-fine luxury raw-silk normal + ORM with subtle organic drape (no stripes)."""
    rng = np.random.default_rng(303)
    yy, xx = np.mgrid[0:N, 0:N].astype('f4') / N
    silk_x = 0.5 + 0.5 * np.sin(xx * 280.0 * 2.0 * np.pi)
    silk_y = 0.5 + 0.5 * np.sin(yy * 220.0 * 2.0 * np.pi)
    weave = silk_x * 0.45 + silk_y * 0.55
    grain = _fbm_tile(rng, N, base_f=14, octaves=4)
    soft_drape = _fbm_tile(rng, N, base_f=4, octaves=3)

    h = 0.07 * weave + 0.06 * grain + 0.14 * soft_drape
    normal = _height_to_normal(h, strength=1.8)
    ao = np.clip(0.88 + 0.12 * soft_drape + 0.02 * (grain - 0.5), 0.88, 1.0)
    rough = np.clip(0.76 + 0.13 * grain + 0.05 * (1.0 - weave), 0.76, 0.93)
    orm = np.stack([ao, rough, np.zeros_like(ao)], -1)
    _save_rgb(normal, f'{out}/veil-cloth-normal.webp', 88)
    _save_rgb(orm, f'{out}/veil-cloth-orm.webp', 88)


def _smin(a, b, k=0.42):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def _sdf_eval(p, lobes, k=0.45):
    """Smooth-min union of ellipsoidal lobes: each lobe is (cx, cy, cz, rx, ry, rz)."""
    d = np.full(len(p), 1e6, dtype='f8')
    for cx, cy, cz, rx, ry, rz in lobes:
        q = (p - np.array([cx, cy, cz])) / np.array([rx, ry, rz])
        rmin = min(rx, ry, rz)
        # Approximate Euclidean SDF of ellipsoid
        qlen = np.maximum(np.linalg.norm(q, axis=1), 1e-8)
        di = (qlen - 1.0) * rmin
        d = _smin(d, di, k)
    return d


def project_sdf_mesh(lobes, k=0.42, rows=56, cols=72, expand=0.0, detail_amp=0.0, detail_freq=1.0, seed=1):
    """Create one continuous, watertight, crease-free mesh projected onto the SDF=0 isosurface of billowing lobes."""
    centers = np.array([[l[0], l[1], l[2]] for l in lobes], dtype='f8')
    c = centers.mean(0)
    # Initial bounding sphere covering all lobes
    radii = np.max(np.linalg.norm(centers - c, axis=1) + np.array([max(l[3:6]) for l in lobes])) + 0.8 + expand
    pts, uv, faces = [], [], []
    for i in range(rows + 1):
        t = i / rows
        phi = np.pi * (t - 0.5)
        cp, sp = np.cos(phi), np.sin(phi)
        for j in range(cols):
            u = j / cols
            th = 2.0 * np.pi * u
            d = np.array([np.sin(th) * cp, sp, np.cos(th) * cp])
            pts.append(c + d * radii)
            uv.append([u, t])
            if i:
                idx = len(pts) - 1
                b = idx - cols
                prev = idx - 1 if j else idx + cols - 1
                faces.extend([[prev - cols, b, idx], [prev - cols, idx, prev]])
    pts = np.array(pts, dtype='f8')
    faces = np.array(faces, dtype='i4')

    # Build sparse neighbor average for gentle tangential fairing during projection
    n = len(pts)
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    A = sparse.coo_matrix((np.ones(len(e) * 2), (np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]]))), (n, n)).tocsr()
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1.0)
    L = sparse.diags(1.0 / deg) @ A

    eps = 0.025
    # Damped gradient flow onto SDF = expand
    for it in range(28):
        d0 = _sdf_eval(pts, lobes, k) - expand
        gx = _sdf_eval(pts + [eps, 0, 0], lobes, k) - _sdf_eval(pts - [eps, 0, 0], lobes, k)
        gy = _sdf_eval(pts + [0, eps, 0], lobes, k) - _sdf_eval(pts - [0, eps, 0], lobes, k)
        gz = _sdf_eval(pts + [0, 0, eps], lobes, k) - _sdf_eval(pts - [0, 0, eps], lobes, k)
        grad = np.stack([gx, gy, gz], 1)
        gnorm = np.maximum(np.linalg.norm(grad, axis=1, keepdims=True), 1e-6)
        grad /= gnorm
        step = np.clip(d0, -0.42, 0.42)[:, None]
        pts -= grad * step * 0.72
        if it % 3 == 2:
            avg = L @ pts
            pts = pts * 0.78 + avg * 0.22

    # Final exact projection onto SDF = expand
    for _ in range(6):
        d0 = _sdf_eval(pts, lobes, k) - expand
        gx = _sdf_eval(pts + [eps, 0, 0], lobes, k) - _sdf_eval(pts - [eps, 0, 0], lobes, k)
        gy = _sdf_eval(pts + [0, eps, 0], lobes, k) - _sdf_eval(pts - [0, eps, 0], lobes, k)
        gz = _sdf_eval(pts + [0, 0, eps], lobes, k) - _sdf_eval(pts - [0, 0, eps], lobes, k)
        grad = np.stack([gx, gy, gz], 1)
        grad /= np.maximum(np.linalg.norm(grad, axis=1, keepdims=True), 1e-6)
        pts -= grad * np.clip(d0, -0.25, 0.25)[:, None] * 0.85

    # Optional multi-octave cauliflower / flame billow relief along outward normals
    if detail_amp > 0.0:
        vn = np.zeros_like(pts)
        fn = np.cross(pts[faces[:, 1]] - pts[faces[:, 0]], pts[faces[:, 2]] - pts[faces[:, 0]])
        for q in range(3):
            np.add.at(vn, faces[:, q], fn)
        vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-8)
        f1 = detail_freq
        b1 = np.abs(np.sin(pts[:, 0] * 2.8 * f1 + seed) * np.cos(pts[:, 1] * 2.6 * f1) * np.sin(pts[:, 2] * 2.9 * f1 + 0.7))
        b2 = np.abs(np.cos(pts[:, 0] * 5.3 * f1 - 1.2) * np.sin(pts[:, 2] * 4.9 * f1 + pts[:, 1] * 3.1 * f1))
        b3 = np.sin(pts[:, 0] * 8.1 * f1 + pts[:, 1] * 7.2 * f1) * np.cos(pts[:, 2] * 7.8 * f1) * 0.35 + 0.35
        disp = detail_amp * (0.55 * b1 + 0.30 * b2 + 0.15 * b3)
        pts += vn * disp[:, None]
        # One gentle fairing pass so cauliflower ridges remain soft and cloud-like
        pts = pts * 0.72 + (L @ pts) * 0.28

    return pts, np.array(uv, dtype='f8'), faces


def smooth_faceless_head(body_part, names, y_min=14.35, trim_y=None, ear_smooth=2, front_iters=45):
    """Extract real MakeHuman head/neck/ears, seal eyelid/mouth holes shut, and smoothly erase facial features."""
    v = body_part['v']
    f = body_part['f']
    ft = body_part['ft']
    vt = body_part['vt']
    w = body_part['w']

    in_head = (v[:, 1] > y_min) & (np.abs(v[:, 0]) < 1.15)
    if trim_y is not None:
        in_head &= (v[:, 1] > trim_y)
    fsel = in_head[f].all(1)
    used, finv = np.unique(f[fsel], return_inverse=True)
    f_local = finv.reshape(-1, 3)
    v_local = v[used].copy()
    w_local = w[used].copy()

    ut, ftinv = np.unique(ft[fsel], return_inverse=True)
    vt_local = vt[ut].copy()
    ft_local = ftinv.reshape(-1, 3)

    # Seal open MakeHuman eyelid & mouth boundary loops (skip the neck bottom rim!)
    half_edges = {}
    for tri, ttri in zip(f_local, ft_local):
        for k in range(3):
            a, b = int(tri[k]), int(tri[(k + 1) % 3])
            ta, tb = int(ttri[k]), int(ttri[(k + 1) % 3])
            half_edges[(a, b)] = (ta, tb)
    boundary = {}
    for (a, b), (ta, tb) in half_edges.items():
        if (b, a) not in half_edges:
            boundary.setdefault(a, []).append((b, ta, tb))

    visited = set()
    new_v, new_w, new_vt, new_f, new_ft = [], [], [], [], []
    base_vn = len(v_local)
    base_vtn = len(vt_local)
    for start in list(boundary.keys()):
        if start in visited:
            continue
        loop_edges = []
        cur = start
        while cur not in visited and cur in boundary:
            visited.add(cur)
            nxt = next((item for item in boundary[cur] if item[0] not in visited), None)
            if nxt is None:
                # Close back to start if edge exists
                close = next((item for item in boundary[cur] if item[0] == start), None)
                if close is not None:
                    loop_edges.append((cur, close[0], close[1], close[2]))
                break
            loop_edges.append((cur, nxt[0], nxt[1], nxt[2]))
            cur = nxt[0]
        if len(loop_edges) < 3:
            continue
        verts_in = np.array([e[0] for e in loop_edges], dtype=int)
        # Strictly seal face openings (eyes & mouth), NEVER the neck rim
        if v_local[verts_in, 2].mean() > 0.70 and v_local[verts_in, 1].mean() > 15.20:
            c_idx = base_vn + len(new_v)
            ct_idx = base_vtn + len(new_vt)
            new_v.append(v_local[verts_in].mean(0))
            cw = w_local[verts_in].mean(0)
            new_w.append(cw / max(cw.sum(), 1e-8))
            tverts = np.array([e[2] for e in loop_edges], dtype=int)
            new_vt.append(vt_local[tverts].mean(0))
            for a, b, ta, tb in loop_edges:
                new_f.append([b, a, c_idx])
                new_ft.append([tb, ta, ct_idx])

    if new_v:
        v_local = np.vstack([v_local, np.array(new_v)])
        w_local = np.vstack([w_local, np.array(new_w)])
        vt_local = np.vstack([vt_local, np.array(new_vt)])
        f_local = np.vstack([f_local, np.array(new_f, dtype=f_local.dtype)])
        ft_local = np.vstack([ft_local, np.array(new_ft, dtype=ft_local.dtype)])

    # Recompute adjacency on the sealed watertight mesh
    n = len(v_local)
    e = np.concatenate([f_local[:, [0, 1]], f_local[:, [1, 2]], f_local[:, [2, 0]]])
    A = sparse.coo_matrix((np.ones(len(e) * 2), (np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]]))), (n, n)).tocsr()
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1.0)
    L = sparse.diags(1.0 / deg) @ A

    # Expanded front facial mask covering sealed eyes/nose/mouth while sparing sculpted ears, jawline & neck
    x, y, z = v_local[:, 0], v_local[:, 1], v_local[:, 2]
    front_mask = (
        _smoothstep(0.48, 0.80, z)
        * (1.0 - _smoothstep(0.54, 0.72, np.abs(x)))
        * _smoothstep(15.18, 15.42, y)
        * (1.0 - _smoothstep(16.36, 16.58, y))
    )
    nose_eye_mask = (
        _smoothstep(0.66, 0.98, z)
        * (1.0 - _smoothstep(0.46, 0.64, np.abs(x)))
        * _smoothstep(15.32, 15.58, y)
        * (1.0 - _smoothstep(16.22, 16.44, y))
    )
    mask = np.clip(front_mask + 0.5 * nose_eye_mask, 0.0, 1.0)[:, None]

    # 45 Taubin shrink-free iterations erase every trace of eyes, nose bridge & lips
    for _ in range(front_iters):
        avg = L @ v_local
        v_local = v_local + (avg - v_local) * (0.64 * mask)
        avg2 = L @ v_local
        v_local = v_local - (avg2 - v_local) * (0.28 * mask)

    # Convex fairing push so sealed eyelid/mouth patches swell smoothly flush with the cheek plane
    for _ in range(4):
        avg_c = L @ v_local
        hollow = np.clip(avg_c[:, 2] - v_local[:, 2], 0.0, 0.16)
        v_local[:, 2] += hollow * np.clip(front_mask + nose_eye_mask, 0.0, 1.0) * 0.80

    # Light overall polish (higher for Veil's sleek oval mask)
    for _ in range(ear_smooth):
        avg = L @ v_local
        v_local = v_local + (avg - v_local) * 0.35

    return dict(v=v_local, vt=vt_local, f=f_local, ft=ft_local, w=w_local, m={})
