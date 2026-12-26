"""Hyper-realistic wind-swept cloud fighter (Cirrus) and violet-edged kimono martial artist (Veil)."""
from math import sin, cos, pi
import numpy as np
from PIL import Image
from scipy import ndimage
from tailor import Tailor
from bake_pbr import (
    bake_cirrus_pbr,
    bake_veil_pbr,
    project_sdf_mesh,
    smooth_faceless_head,
    _smoothstep,
)


def _noise_2d(rng, size, scale):
    o = np.zeros((size, size), 'f4')
    for k in range(4):
        n = max(2, int(scale * (2 ** k)))
        layer = np.asarray(Image.fromarray(rng.random((n, n)).astype('f4')).resize((size, size), Image.BICUBIC))
        o += layer / (2 ** k)
    return (o - o.min()) / max(o.max() - o.min(), 1e-6)


def _make_cirrus_skin_and_normal(skin_part, src, out):
    """Bake 1024x1024 body-UV cirrus-skin.webp AND matching cirrus-skin-normal.webp (pores + charcoal markings)."""
    N = 1024
    young = np.asarray(Image.open(f'{src}/skin/young_lightskinned_male_diffuse.png').convert('RGB').resize((N, N), Image.LANCZOS)).astype('f4') / 255.0
    mid = np.asarray(Image.open(f'{src}/skin2/middleage_lightskinned_male_diffuse.png').convert('RGB').resize((N, N), Image.LANCZOS)).astype('f4') / 255.0
    old = np.asarray(Image.open(f'{src}/skin2/old_lightskinned_male_diffuse.png').convert('RGB').resize((N, N), Image.LANCZOS)).astype('f4') / 255.0

    # Safe component-wise luminance (avoids Apple Accelerate matmul warning)
    lum_old = old[..., 0] * 0.3 + old[..., 1] * 0.55 + old[..., 2] * 0.15
    fine_detail = lum_old - ndimage.gaussian_filter(lum_old, 9.0)
    base = (young * 0.65 + mid * 0.35) * (1.0 + fine_detail[..., None] * 0.9)

    # Rasterize 3D rest position map over MakeHuman body UV layout
    pm = np.zeros((N, N, 3), 'f4')
    hit = np.zeros((N, N), bool)
    uv = skin_part['vt'].copy()
    uv[:, 1] = 1.0 - uv[:, 1]
    uv = uv * N
    verts = skin_part['v']
    for tri, tt in zip(skin_part['f'], skin_part['ft']):
        a, b, c = uv[tt]
        x0 = max(0, int(np.floor(min(a[0], b[0], c[0]))) - 1)
        y0 = max(0, int(np.floor(min(a[1], b[1], c[1]))) - 1)
        x1 = min(N - 1, int(np.ceil(max(a[0], b[0], c[0]))) + 1)
        y1 = min(N - 1, int(np.ceil(max(a[1], b[1], c[1]))) + 1)
        if x1 <= x0 or y1 <= y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        l1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        l2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        ins = (l1 >= -0.02) & (l2 >= -0.02) & (l1 + l2 <= 1.02)
        P = verts[tri]
        q = P[0] + l1[..., None] * (P[1] - P[0]) + l2[..., None] * (P[2] - P[0])
        s = np.s_[y0:y1 + 1, x0:x1 + 1]
        pm[s][ins] = q[ins]
        hit[s] |= ins

    rng = np.random.default_rng(42)
    n1 = _noise_2d(rng, N, 14)
    n2 = _noise_2d(rng, N, 36)
    pores = ndimage.gaussian_filter(rng.random((N, N)).astype('f4'), 0.95)
    pores = (pores - pores.mean()) / max(pores.std(), 1e-6)
    charcoal_noise = n1 * 0.65 + n2 * 0.35

    ax = np.abs(pm[..., 0])
    arm_zone = _smoothstep(3.45, 4.05, ax) * _smoothstep(9.1, 10.1, pm[..., 1]) * (1.0 - _smoothstep(12.2, 13.4, pm[..., 1]))
    patch = _smoothstep(0.49, 0.56, charcoal_noise + 0.14 * _smoothstep(4.2, 5.1, ax)) * arm_zone * hit
    pink_rim = _smoothstep(0.44, 0.49, charcoal_noise + 0.14 * _smoothstep(4.2, 5.1, ax)) * (1.0 - patch) * arm_zone * hit

    charcoal_col = np.array([0.11, 0.11, 0.13], 'f4')
    pink_col = np.array([0.92, 0.24, 0.52], 'f4')
    img = base * (1.0 - patch[..., None] * 0.88) + charcoal_col * (patch[..., None] * 0.88)
    img = img * (1.0 - pink_rim[..., None] * 0.32) + pink_col * (pink_rim[..., None] * 0.32)

    ix = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    img = np.where(hit[..., None], img, base[ix[0], ix[1]])
    Image.fromarray((np.clip(img, 0, 1) * 255).astype('u1')).save(f'{out}/cirrus-skin.webp', quality=90)

    # Matching body-UV skin normal map (fine pores + subtle tendon detail + raised edge around charcoal patches)
    hgt = fine_detail * 3.8 + pores * 0.10 - patch * 0.28 + pink_rim * 0.14
    gx = np.gradient(hgt, axis=1)
    gy = np.gradient(hgt, axis=0)
    nn = np.stack([-gx * 1.4, gy * 1.4, np.ones_like(gx)], -1)
    nn /= np.maximum(np.linalg.norm(nn, axis=-1, keepdims=True), 1e-8)
    nn_img = np.where(hit[..., None], nn * 0.5 + 0.5, np.array([0.5, 0.5, 1.0], 'f4'))
    Image.fromarray((np.clip(nn_img, 0, 1) * 255).astype('u1')).save(f'{out}/cirrus-skin-normal.webp', quality=88)


def dress(parts, bones, positions, names, src, out, model):
    cloud = model == 'cirrus'
    if cloud:
        bake_cirrus_pbr(out)
    else:
        bake_veil_pbr(out)

    tailor = Tailor(bones, positions, names)
    joints, sblend = tailor.joints, tailor.smooth_blend
    skin = parts['skin']
    v = skin['v']
    x, y, z = v.T

    def cut(mask):
        sel = mask[skin['f']].any(1)
        return dict(skin, f=skin['f'][sel], ft=skin['ft'][sel])

    result = dict(hiddenFace=cut(y > 15), hiddenEyes=parts['eyes'])
    if cloud:
        # Keep the REAL unpinched MakeHuman anatomical forearms, hands, shins, ankles & feet!
        # The mid-shin gap dissolves organically in the skin fragment shader via 3D FBM + magenta burn rim.
        visible = cut((abs(x) > 3.42) | (y < 4.95))
        visible['m'] = {}
        visible['v'] = v.copy()
        result['skin'] = visible
        _make_cirrus_skin_and_normal(visible, src, out)
    else:
        # Tuck Veil's boots snugly inside the wide A-line hakama hem
        boots = dict(parts['shoes'])
        bv = boots['v'].copy()
        for sign in (1, -1):
            mask = bv[:, 0] * sign > 0
            cx = sign * 1.68
            bv[mask, 0] = cx + (bv[mask, 0] - cx) * 0.74
            bv[mask, 2] = 0.08 + (bv[mask, 2] - 0.08) * 0.74
            bv[mask, 1] += 0.12
        boots['v'] = bv
        result['boots'] = boots

        # Slightly slim/tuck hands inward so knuckles/thumbs NEVER pierce the white kimono sleeve wall
        gloves = cut(abs(x) > 4.58)
        gv = gloves['v'].copy()
        for sign in (1, -1):
            mask = gv[:, 0] * sign > 0
            c_hand = joints['hand' + ('L' if sign > 0 else 'R')]
            gv[mask] = c_hand + (gv[mask] - c_hand) * 0.88
        gloves['v'] = gv
        gloves['m'] = {}
        result['gloves'] = gloves

    def surface(name, rows, cols, point, weight, repeat=1):
        binding = (lambda t, u: weight(t)) if callable(weight) else weight
        tailor.surface(name, rows, cols, point, binding, repeat)

    def band(name, profile, weight, folds=0, repeat=1, tilt=0, pleats=0, drape=0):
        def point(t, u):
            if drape:
                q = t * (len(profile) - 1)
                i0 = min(int(q), len(profile) - 2)
                px, py, pz, r, d = [m + (n - m) * (q - i0) for m, n in zip(profile[i0], profile[i0 + 1])]
            else:
                px, py, pz, r, d = profile[round(t * (len(profile) - 1))]
            a = 2 * pi * u
            k = 1.0 + folds * (0.045 * sin(9 * a + 2.8 * t) + 0.02 * sin(17 * a - 5.5 * t) + 0.032 * sin(5 * a - 6.5 * t))
            if pleats:
                k += pleats * (0.055 * cos(6 * a) + 0.032 * cos(12 * a)) * (0.4 + 0.6 * (1.0 - t))
            if drape:
                # Cloth that hangs: deep folds that run down at a slant, sharper on one side, and a hem that is not straight.
                calm = min(1.0, (1.0 - t) * 5.0)
                for turns, slant, size in ((3, 5.0, 0.055), (-4, 7.0, 0.045), (7, -9.0, 0.022)):
                    w = sin(turns * a + slant * t * drape + 1.3 * sin(2 * a + 3 * t))
                    k += size * (1.0 - 2.0 * abs(w) ** 0.6) * calm
                py += (0.16 if name == 'linen' else 0.0) * max(0.0, 1.0 - t * 12.0) * (sin(5 * a) + 0.7 * sin(11 * a + 1.0))
            return [px + r * k * sin(a), py + tilt * sin(a) + folds * 0.055 * cos(4 * a + 7 * t), pz + d * k * cos(a)]
        surface(name, 44 if drape else len(profile) - 1, 84 if drape else 52, point, weight, repeat)

    def torso(t):
        return sblend('pelvis', 'spine2', t * 3.0) if t < 0.34 else sblend('spine2', 'chest', (t - 0.34) * 3.8)

    def wrap(name, profile, weight, *args):
        band(name, [(0, py, 0.12, r, d) for py, r, d in profile], weight, *args)

    if cloud:
        wrap('trousers', [(8.45, 1.72, 0.78), (8.95, 2.08, 1.22), (9.60, 2.16, 1.28), (10.40, 1.78, 1.10)], 'pelvis', 0.65, 3)
        wrap('linen', [
            (10.10, 1.66, 1.12), (10.50, 1.78, 1.19), (10.78, 2.12, 1.40),
            (11.02, 2.16, 1.38), (11.14, 2.00, 1.30), (11.42, 2.09, 1.35),
            (11.78, 2.04, 1.34), (12.35, 2.14, 1.38), (13.05, 2.40, 1.45),
            (13.72, 2.52, 1.42), (14.16, 2.48, 1.26), (14.48, 2.18, 1.10),
            (14.74, 1.54, 0.90), (14.96, 0.78, 0.72),
        ], torso, 0.80, 4, 0, 0, 1.0)
        for side, sgn in [('L', 1), ('R', -1)]:
            def collar_flap(t, u):
                y_c = 14.35 + t * 0.68
                a = sgn * (0.28 + u * 1.15 - 0.14 * t)
                r = 0.88 + 0.34 * (1.0 - t) + 0.10 * sin(pi * u)
                d = 0.80 + 0.24 * (1.0 - t)
                return [r * sin(a), y_c, 0.14 + d * cos(a) + 0.08 * t * (1.0 - u)]
            surface('linen', 8, 10, collar_flap, 'chest', 1)

        def placket(t, u):
            y_p = 10.65 + t * 3.85
            w = (u - 0.5) * 0.42
            z_p = np.interp(y_p, [10.65, 11.4, 12.6, 13.7, 14.5], [1.46, 1.48, 1.56, 1.54, 1.22])
            return [w, y_p, z_p + 0.06]
        surface('linen', 14, 4, placket, torso, 1)

        wrap('leather', [(9.72, 2.04, 1.30), (9.92, 2.10, 1.37), (10.32, 1.94, 1.30), (10.50, 1.82, 1.24)], 'pelvis', 0.35, 2, 0.14)
        wrap('sash', [(9.82, 2.08, 1.41), (10.06, 2.15, 1.49), (10.24, 2.08, 1.42)], 'pelvis', 0.35, 2, -0.13)
    else:
        # Veil: pure minimalist snowy-white silk kimono top (no floating collar strips)
        wrap('trousers', [(8.45, 1.85, 0.90), (9.15, 2.18, 1.26), (9.85, 2.26, 1.34), (10.55, 1.90, 1.15)], 'pelvis', 0.30, 3)
        wrap('linen', [
            (10.18, 1.90, 1.22), (10.85, 2.26, 1.44), (12.10, 2.48, 1.44),
            (13.35, 2.74, 1.40), (14.12, 2.48, 1.26), (14.78, 1.72, 1.04),
            (15.32, 0.98, 0.86), (15.54, 0.68, 0.68),
        ], torso, 0.25, 3)

    for side, sign in [('L', 1), ('R', -1)]:
        leg, shin = 'thigh' + side, 'shin' + side
        if cloud:
            profile = [
                (4.40, 1.12), (4.44, 1.27), (4.86, 1.28), (4.92, 1.06),
                (5.40, 1.12), (6.45, 1.22), (7.55, 1.31), (8.55, 1.28),
                (9.35, 1.18), (9.95, 0.92),
            ]
            def leg_weight(t):
                py = profile[round(t * (len(profile) - 1))][0]
                return sblend(shin, leg, (py - 4.45) / 1.7) if py < 8.0 else sblend(leg, 'pelvis', (py - 8.0) / 1.85)
            band('trousers', [(sign * (1.46 - 0.1 * (py - 5.3)), py, 0.23 - 0.06 * (py - 5.0), r, r * 1.04)
                              for py, r in profile], leg_weight, 0.85, 3, 0, 0, 1.3)
            lip_p = [(4.44, 0.96), (4.62, 0.92), (4.85, 0.88)]
            band('trousers', [(sign * (1.46 - 0.1 * (py - 5.3)), py, 0.23 - 0.06 * (py - 5.0), r, r * 1.04)
                              for py, r in lip_p], lambda t: tailor.weights[shin], 0.3, 1)
        else:
            profile = [
                (0.08, 1.88), (0.35, 1.92), (0.95, 1.90), (2.10, 1.82),
                (3.55, 1.76), (4.20, 1.72), (4.70, 1.69), (5.20, 1.65),
                (5.80, 1.61), (6.55, 1.56), (8.05, 1.46), (9.35, 1.28),
                (10.45, 0.98),
            ]
            def leg_weight(t):
                py = profile[round(t * (len(profile) - 1))][0]
                return sblend(shin, leg, (py - 2.8) / 3.8) if py < 7.8 else sblend(leg, 'pelvis', (py - 7.8) / 2.0)
            band('trousers', [(sign * (1.36 - 0.06 * (py - 5.0)), py, 0.16 - 0.04 * (py - 5.0), r, r * 1.08)
                              for py, r in profile], leg_weight, 0.35, 3, 0, pleats=0.28)

        a, b, c = [joints[n + side] for n in ('arm', 'fore', 'hand')]
        if cloud:
            def sleeve(t, u):
                q = -0.30 + t * 1.72
                center = (a + np.array([sign * 3.0, -0.2, 0.0]) * q) if q < 0 else (a + (b - a) * q) if q < 1.0 else (b + (c - b) * (q - 1.0))
                # The top of the sleeve lies on the shoulder line of the shirt, so no step shows there.
                center = center + np.array([0.0, 0.19 * max(0.0, 1.0 - abs(q) * 1.6), 0.0])
                angle = 2 * pi * u
                radius = np.interp(t, [0.0, 0.16, 0.45, 0.72, 0.84, 0.89, 0.95, 1.0],
                                   [0.50, 0.84, 0.82, 0.76, 0.80, 0.92, 0.96, 0.86])
                fold = 1.0 + 0.055 * sin(5 * angle + t * 9.0) + 0.05 * sin(3 * angle - 13 * t) + 0.03 * sin(9 * angle + 17 * t)
                r = radius * fold
                return center + r * np.array([sign * 0.72 * sin(angle), 0.68 * sin(angle) - 0.12 * t, cos(angle)])

            def arm_w(t):
                return sblend('clav' + side, 'arm' + side, t * 3.4 + 0.2) if t < 0.42 else sblend('arm' + side, 'fore' + side, (t - 0.45) * 2.5)
            surface('linen', 22, 36, sleeve, arm_w, 2)  # shoulder
        else:
            # Veil: generous wide straight-draping kimono sleeves fully concealing hands/thumbs with zero poke-through
            def sleeve(t, u):
                q = t * 2.16
                center = ((a + (b - a) * q) if q < 1.0 else (b + (c - b) * (q - 1.0))).copy()
                inward = max(0.0, 1.0 - t / 0.32) ** 1.6
                center[0] -= sign * 0.72 * inward
                center[1] -= 0.24 * inward
                angle = 2 * pi * u
                top_r = np.interp(t, [0.0, 0.25, 0.65, 1.0], [0.52, 0.88, 1.10, 1.24])
                bot_drop = np.interp(t, [0.0, 0.22, 0.60, 0.92, 1.0], [0.42, 1.18, 1.72, 1.92, 1.80])
                depth = np.interp(t, [0.0, 0.30, 0.70, 1.0], [0.82, 1.00, 1.26, 1.44])
                sy = sin(angle)
                ry = top_r * sy if sy >= 0 else bot_drop * sy
                rx = sign * 0.60 * top_r * sy
                rz = depth * cos(angle)
                fold = 1.0 + 0.025 * sin(5 * angle + 2.5 * t)
                return center + np.array([rx * fold, ry * fold - 0.16 * t, rz * fold])

            def arm_w(t):
                if t < 0.32:
                    return sblend('clav' + side, 'arm' + side, t / 0.32)
                return sblend('arm' + side, 'fore' + side, (t - 0.32) / 0.42)
            surface('sleeves', 24, 38, sleeve, arm_w, 2)

        if cloud:
            def ribbon(t, u):
                ang = 0.14 + t * 1.02
                w = (0.34 + 0.22 * t) * (u - 0.5)
                sway = 0.10 * sin(6 * t + sign * 0.8)
                return [sign * (1.85 * sin(ang) + w * 0.85),
                        10.02 - 2.25 * t + 0.35 * t * t + 0.12 * u,
                        1.56 * cos(ang) + sway + 0.16 * (1.0 - t) + 0.10 * sin(pi * u)]
            def rib_w(t):
                return sblend('pelvis', 'thigh' + side, max(0.0, t - 0.25) * 0.85)
            surface('sash', 16, 8, ribbon, rib_w)

            # Slender flame-like energy wisps bridging the dissolving shin gap & open trouser cuffs
            for i in range(4):
                def wisp(t, u, idx=i):
                    ang = 2 * pi * (idx / 4.0 + 0.30 * t) + 0.45 * sin(t * 9.5 + idx * 1.7)
                    r = 0.34 + 0.28 * t + 0.16 * sin(idx * 2.1 + 11.0 * t)
                    half_w = (0.08 + 0.20 * sin(pi * t) ** 1.3) * (0.55 + 0.45 * abs(sin(idx + 5 * t)))
                    spread = (u - 0.5) * 2.0 * half_w
                    y_gap = 1.12 + 2.95 * t
                    return [sign * (1.90 - 0.36 * t) + (r + spread) * cos(ang),
                            y_gap,
                            0.18 + (r + spread) * sin(ang)]
                surface('mist', 20, 3, wisp, 'shin' + side)

    def oval(name, center, radii, bone, seed, rough, detail=8):
        def point(t, u):
            a = u * 2 * pi
            b = pi * (t - 0.5)
            d = np.array([sin(a) * cos(b), sin(b), cos(a) * cos(b)])
            k = 1.0 + rough * (0.58 * sin(d[0] * 6.5 + seed) * cos(d[2] * 8.2) + 0.42 * cos(d[1] * 11.5 + seed) * sin(d[2] * 5.8))
            return np.array(center) + d * np.array(radii) * k
        surface(name, detail, detail * 2, point, bone)

    if cloud:
        oval('sash', [0, 10.02, 1.63], [0.50, 0.31, 0.30], 'pelvis', 1, 0.16, 10)

        # ONE seamless SDF-sculpted crisp billowing wind-swept cumulus head (tight k=0.22 keeps puffs bold!)
        cloud_lobes = [
            (0.0, 16.45, 0.10, 1.45, 0.80, 1.75),
            (0.0, 17.10, -0.20, 1.40, 0.95, 1.70),
            (0.15, 17.75, -0.95, 1.10, 0.90, 1.35),
        ]
        # Big round lumps over the core, each its own size, close enough that sharp folds stay between them
        for lx, ly, lz, lr in [
            (0.95, 16.75, 1.05, 0.72), (-0.85, 16.70, 1.15, 0.78), (0.05, 17.05, 1.55, 0.76), (0.05, 16.25, 1.35, 0.60),
            (1.30, 17.05, 0.05, 0.76), (-1.30, 17.10, 0.10, 0.78), (0.62, 17.62, 0.72, 0.76), (-0.62, 17.72, 0.55, 0.80),
            (1.10, 16.85, -1.10, 0.76), (-1.12, 16.90, -1.05, 0.74), (0.95, 17.75, -0.55, 0.74), (-0.95, 17.85, -0.75, 0.74),
            (0.10, 18.25, -0.35, 0.78), (0.42, 18.65, -1.15, 0.76), (-0.45, 18.45, -1.45, 0.70), (0.55, 17.95, -1.90, 0.72),
            (-0.40, 17.45, -1.95, 0.72), (0.35, 16.90, -1.80, 0.64), (0.10, 18.95, -1.95, 0.50), (0.35, 18.75, -2.55, 0.36),
        ]:
            cloud_lobes.append((lx, ly, lz, lr, lr * 0.92, lr * 1.05))
        cv, cuv, cf = project_sdf_mesh(cloud_lobes, k=0.09, rows=110, cols=140, expand=0.0, detail_amp=0.0, detail_freq=1.25, seed=2.4)
        cw = np.zeros((len(cv), len(names)))
        cw[:, names.index('head')] = 1.0
        result['cloud'] = dict(v=cv, vt=cuv, f=cf, ft=cf, w=cw, m={})

        # Matching soft outer wispy cloudMist shell
        mv, muv, mf = project_sdf_mesh(cloud_lobes, k=0.26, rows=42, cols=54, expand=0.14, detail_amp=0.18, detail_freq=1.12, seed=2.4)
        mw = np.zeros((len(mv), len(names)))
        mw[:, names.index('head')] = 1.0
        result['cloudMist'] = dict(v=mv, vt=muv, f=mf, ft=mf, w=mw, m={})

        # Delicate trailing cloud wisps breaking away at the upper crest
        rng = np.random.default_rng(31)
        for i in range(10):
            cy = rng.uniform(18.2, 19.7)
            cz = rng.uniform(-3.9, -2.3)
            cx = rng.uniform(-0.7, 1.1)
            r = rng.uniform(0.14, 0.34)
            oval('cloudWisp', [cx, cy, cz], [r, r * 0.82, r * 1.45], 'head', i * 1.1, 0.16, 7)

        # Delicate pink energy threads at the open neck & detached shards around the dissolving shins
        for i in range(5):
            def thread(t, u, idx=i):
                ang = idx * (2 * pi / 5.0) + t * 3.8
                r = 0.22 + 0.56 * t + 0.14 * sin(9 * t + idx)
                return [r * sin(ang) + 0.10 * (u - 0.5), 14.92 + 1.18 * t, 0.30 + r * cos(ang) + 0.09 * (u - 0.5)]
            surface('mist', 10, 2, thread, 'head')

        for i in range(26):
            ang = rng.uniform(0, 2 * pi)
            if i < 14:
                side_sgn = 1 if i % 2 == 0 else -1
                y_pos = rng.uniform(1.15, 4.35)
                rad = rng.uniform(0.45, 1.05)
                cx = side_sgn * (1.90 - 0.10 * (y_pos - 1.0)) + rad * cos(ang)
                cz = 0.18 + rad * sin(ang)
                oval('mist', [cx, y_pos, cz], [0.09, rng.uniform(0.22, 0.42), 0.17], 'shin' + ('L' if side_sgn > 0 else 'R'), i, 0.28, 4)
            else:
                # Flakes drift off the back and under the chin, never in front of the cloud, where they read as eyes.
                ang = pi + (ang - pi) * 0.55
                oval('mist', [1.95 * sin(ang), rng.uniform(15.0, 17.6), 2.6 * cos(ang) - 0.55],
                     [0.055, 0.09, 0.16], 'head', i, 0.26, 4)
    else:
        # Real smoothed MakeHuman faceless head with ears softly faired into the sleek obsidian oval
        result['mask'] = smooth_faceless_head(skin, names, y_min=14.95, trim_y=15.10, ear_smooth=10, front_iters=45)

    result.update(tailor.finish())
    return result
