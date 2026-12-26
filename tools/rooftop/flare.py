"""Flare: fitted black suit, real smoothed MakeHuman faceless obsidian head, seamless SDF-sculpted volumetric fire."""
import numpy as np
from math import sin, cos, pi
from scipy.interpolate import PchipInterpolator
from bake_pbr import bake_flare_pbr, project_sdf_mesh, smooth_faceless_head, _smoothstep


def _vertex_normals(v, f):
    n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def dress(parts, bones, positions, names, src, out):
    bake_flare_pbr(out)
    body = parts['skin']
    y = body['v'][:, 1]
    # Keep original expression morphs hidden beneath the faceless obsidian head
    face = y[body['f']].min(1) > 15.05

    def cut(mask):
        return dict(body, f=body['f'][mask], ft=body['ft'][mask])

    result = dict(hiddenFace=cut(face), hiddenEyes=parts['eyes'])

    # Keep the underlayer at the neck, hands and legs, inside the cuffs and boots.
    limb = (y < 10.24) | (abs(body['v'][:, 0]) > 4.84) | ((y > 14.58) & (abs(body['v'][:, 0]) < 0.73))
    suit = cut(~face & limb[body['f']].any(1) & (y[body['f']].max(1) > 1.32))
    suit['m'] = {}
    # Keep the sole rigid through deep ankle bends. Only the boot shaft follows the shin.
    boots = result['boots'] = parts['shoes']
    boots['w'] = np.zeros_like(boots['w'])
    for sign, side in [(1, 'L'), (-1, 'R')]:
        mask = boots['v'][:, 0] * sign > 0
        ankle = np.clip((boots['v'][mask, 1] - 0.76) / 0.62, 0, 1)
        boots['w'][mask, names.index('foot.' + side)] = 1 - ankle
        boots['w'][mask, names.index('lowerleg01.' + side)] = ankle
    # Taper each leg around its own centre. Leave the boot opening and wrists in place.
    v = suit['v'] = suit['v'].copy()
    leg = (y < 10.7) & (abs(v[:, 0]) < 3.6)
    centre = np.sign(v[:, 0]) * np.interp(y, [1, 5.34, 9.53], [1.98, 1.46, 1.086])
    taper = np.interp(y, [1.35, 2.5, 5.3, 8.6, 10.24], [1, 0.77, 0.81, 0.68, 0.72])
    v[leg, 0] = (centre + (v[:, 0] - centre) * taper)[leg]
    v[leg, 2] = (0.1 + (v[:, 2] - 0.1) * taper)[leg]
    result['suit'] = suit

    # Real smoothed MakeHuman faceless skull, jawline, neck & anatomical ears (eyes/mouth sealed shut!)
    obsidian_head = smooth_faceless_head(body, names, y_min=14.32, ear_smooth=2, front_iters=45)
    result['obsidianHead'] = obsidian_head

    # Broader, lower, deeply lobed billowing fire wave sweeping dramatically backward (matching reference)
    flame_lobes = [
        # Brow/scalp anchor overlapping seamlessly inside the upper skull
        (0.0, 16.38, 0.56, 0.80, 0.68, 0.90),
        (0.0, 16.86, 0.30, 0.90, 0.78, 1.00),
        # Mid-crown broad billowing crest (lower max height ~18.30, sweeping backward)
        (-0.08, 17.36, -0.02, 0.80, 0.78, 0.88),
        (0.06, 17.62, -0.52, 0.66, 0.70, 0.84),
        # The four round lobes of the picture, along the top and down the back
        (0.05, 18.16, 0.20, 0.50, 0.50, 0.50),
        (-0.05, 18.46, -0.92, 0.64, 0.66, 0.66),
        # Iconic bold dark-blue billowing lobe sweeping down behind the ear
        (0.0, 17.66, -1.74, 0.58, 0.56, 0.56),
        (0.0, 17.20, -1.02, 0.60, 0.62, 0.66),
        # Lobes to the sides at different heights, so he has a full crown from the front too
        (0.86, 17.50, -0.10, 0.46, 0.46, 0.50),
        (-0.88, 17.86, -0.42, 0.50, 0.50, 0.52),
        (-0.90, 17.02, -0.66, 0.42, 0.42, 0.46),
        (0.84, 17.02, -0.98, 0.42, 0.42, 0.46),
        # Smaller rounded nape lobe directly behind the ear
        (0.0, 16.66, -1.54, 0.50, 0.48, 0.50),
        (0.0, 16.40, -0.86, 0.42, 0.38, 0.48),
        # Front upper brow tongue
        (0.0, 17.08, 0.86, 0.48, 0.50, 0.54),
    ]
    fv, fuv, ff = project_sdf_mesh(flame_lobes, k=0.20, rows=96, cols=116, expand=0.0, detail_amp=0.03, detail_freq=1.08, seed=3.1)
    fb_taper = _smoothstep(15.85, 16.56, fv[:, 1])
    fv[:, 0] *= 0.88 + 0.12 * fb_taper
    fw = np.zeros((len(fv), len(names)))
    fw[:, names.index('head')] = 1.0
    result['flame'] = dict(v=fv, vt=fuv, f=ff, ft=ff, w=fw, m={})

    # Single close-hugging translucent aura shell for soft photographic halation
    sv, suv, sf = project_sdf_mesh(flame_lobes, k=0.22, rows=64, cols=80, expand=0.09, detail_amp=0.03, detail_freq=0.95, seed=3.1)
    sv[:, 1] += 0.03 * _smoothstep(16.6, 18.3, sv[:, 1])
    sw = np.zeros((len(sv), len(names)))
    sw[:, names.index('head')] = 1.0
    result['flameShell1'] = dict(v=sv, vt=suv, f=sf, ft=sf, w=sw, m={})

    def shell(name, bone, profile, rows=26, cols=48):
        h, r, d, z = np.array(profile).T
        shape = PchipInterpolator(h, np.stack([r, d, z], 1))
        points, uv, faces = [], [], []
        for i, yy in enumerate(np.linspace(h.min(), h.max(), rows + 1)):
            rx, rz, center = shape(yy)
            for j in range(cols):
                a = j * 2 * pi / cols
                k = len(points)
                # Subtle fabric micro-wrinkle rings on the mock turtleneck
                wr = 0.014 * sin(yy * 14.0 + 2.0 * a) if name == 'collar' else 0.0
                points.append([(rx + wr) * sin(a), yy, center + (rz + wr) * cos(a)])
                uv.append([j / cols, i / rows])
                if i:
                    b = k - cols
                    c = k - 1 if j else k + cols - 1
                    faces.extend([[c - cols, b, k], [c - cols, k, c]])
        w = np.zeros((len(points), len(names)))
        w[:, names.index(bone)] = 1
        result[name] = dict(v=np.array(points, dtype=float), vt=np.array(uv), f=np.array(faces),
                            ft=np.array(faces), w=w, m={})

    # Sleek high-gloss mock turtleneck wrapping smoothly around the real anatomical MakeHuman neck
    shell('collar', 'neck01', [
        (14.18, 1.08, 0.80, 0.08),
        (14.48, 0.88, 0.78, 0.10),
        (14.80, 0.81, 0.77, 0.16),
        (15.10, 0.79, 0.74, 0.24),
        (15.22, 0.84, 0.79, 0.25),
        (15.32, 0.82, 0.77, 0.25),
        (15.38, 0.72, 0.69, 0.25),
        (15.42, 0.48, 0.50, 0.28),
    ], 26, 48)

    from tailor import trench
    result.update(trench(bones, positions, names))
    return result
