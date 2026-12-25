"""Pack the fantasy land's sky photo, scanned ruins, rocks, plants and ground into src/assets/fantasy.

  python -I tools/rooftop/build_fantasy.py <folder with mod/ and tex/> <sky, 16K .hdr> <out folder> [sky|props|tex]

Needs numpy, Pillow and opencv-python-headless, and MESHOPT=<folder where `npm i meshoptimizer` ran>. Every source is Poly Haven, CC0 (see docs/rooftop-assets.md).
"""
import io, json, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image

src, sky, out = sys.argv[1:4]
part = sys.argv[4] if len(sys.argv) > 4 else 'all'
os.makedirs(out, exist_ok=True)

# The middle of the view in the sky photo, as a share of its width, and how far the sharp strip reaches (degrees).
CENTER, SIDE, UP, DOWN = 0.72, 62, 34, 16

def do_sky():
    import cv2
    im = cv2.imread(sky, cv2.IMREAD_UNCHANGED)[:, :, ::-1]
    H, W = im.shape[:2]
    small = cv2.resize(im, (1024, 512), interpolation=cv2.INTER_AREA)
    lum = small @ np.array([0.2126, 0.7152, 0.0722], 'f4')
    v, u = np.unravel_index(np.argmax(cv2.GaussianBlur(lum, (0, 0), 2)), lum.shape)
    up = 90 - (v + 0.5) / 512 * 180
    side = ((u + 0.5) / 1024 - CENTER) * 360
    print('sun: %.1f degrees up, %.1f degrees to the right of the view' % (up, side))
    # One brightness for both pictures: the 99th percentile near the horizon becomes white.
    band = small[200:300]
    k = 1 / np.percentile(band.max(2), 98.5)
    enc = lambda a: (np.clip(a, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype('u1')
    x0, x1 = int((CENTER - SIDE / 360) * W), int((CENTER + SIDE / 360) * W)
    y0, y1 = int((0.5 - UP / 180) * H), int((0.5 + DOWN / 180) * H)
    strip = np.take(im[y0:y1], np.arange(x0, x1) % W, axis=1) * k
    Image.fromarray(enc(strip)).save(f'{out}/view.webp', quality=88, method=5)
    # All around (straight ahead sits a quarter of the way across, where three.js expects -z), for light and reflections. The sun is cut out: a real light with shadows replaces it.
    roll = np.roll(small, int((0.25 - CENTER) * 1024), axis=1) * k
    Image.fromarray(enc(np.minimum(roll, 4) / 4)).save(f'{out}/around.webp', quality=90)
    print('view', strip.shape, 'mean light', roll.mean((0, 1)))

# asset: {name in the game: (mesh names, or endings), 'size': picture size}
FORT = 'modular_fort_01_'
PICK = {
    'modular_fort_01': (1024, {'tower': FORT + 'tower_round', 'wall': FORT + 'wall_thick_straight_02', 'wall_end': FORT + 'wall_thick_end_01', 'wall_low': FORT + 'wall_thin_straight_02', 'wall_half': FORT + 'wall_thin_straight_03', 'gate': FORT + 'wall_thin_gate_01', 'stairs': FORT + 'wall_stairs_straight_01', 'corner': FORT + 'wall_thin_corner_03'}),
    'rock_face_01': (1024, {'face_a': 'rock_face_01'}),
    'rock_face_02': (1024, {'face_b': 'rock_face_02'}),
    'rock_moss_set_01': (1024, {f'stone_{i}': f'rock_moss_set_01_rock0{i}' for i in (1, 2, 4, 6)}),
    'rock_moss_set_02': (1024, {f'small_{i}': f'rock_moss_set_02_rock{i}' for i in ('08', '11', '13')}),
    'fern_02': (1024, {'fern_a': 'fern_02_b', 'fern_b': 'fern_02_a'}),
    'flower_gazania': (512, {'gaz_a': 'flower_gazania_e_LOD0', 'gaz_b': 'flower_gazania_d_LOD0'}),
    'flower_ursinia': (512, {'urs_a': 'flower_ursinia_d_LOD0', 'urs_b': 'flower_ursinia_e_LOD0'}),
    'periwinkle_plant': (512, {'per_a': 'periwinkle_plant_06_LOD0', 'per_b': 'periwinkle_plant_05_LOD0'}),
    'shrub_03': (512, {'shrub': 'shrub_03_c'}),
    'gothic_statue': (1024, {'statue': 'gothic_statue'}),
}
# Triangles kept for each shape. Scans are far denser than the picture can show.
KEEP = {'face_': 3600, 'stone_': 2200, 'small_': 1100, 'statue': 7000, 'gaz_': 380, 'urs_': 380, 'per_': 420, 'shrub': 450, 'fern_a': 1100}
def thin(name, pos, idx):
    want = next((v for k, v in KEEP.items() if name.startswith(k)), 0)
    if not want or len(idx) // 3 <= want: return pos, idx, slice(None)
    with tempfile.TemporaryDirectory() as t:
        pos.astype('<f4').tofile(f'{t}/p'); idx.astype('<u4').tofile(f'{t}/i')
        subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'thin.mjs'), os.environ['MESHOPT'], f'{t}/p', f'{t}/i', str(want), f'{t}/o'], check=True)
        new = np.fromfile(f'{t}/o', '<u4')
    used, idx = np.unique(new, return_inverse=True)
    return pos[used], idx, used

DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def do_props():
    blob = bytearray()
    ext = ['EXT_texture_webp', 'KHR_mesh_quantization']
    g = {'asset': {'version': '2.0'}, 'extensionsUsed': ext, 'extensionsRequired': ext, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [], 'samplers': [{'wrapS': 10497, 'wrapT': 10497}], 'accessors': [], 'bufferViews': [], 'buffers': []}
    def view(b, target=None, stride=None):
        while len(blob) % 4: blob.append(0)
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b)}
        if target: v['target'] = target
        if stride: v['byteStride'] = stride
        blob.extend(b); g['bufferViews'].append(v); return len(g['bufferViews']) - 1
    def acc(a, ct, ty, target, norm=False, stride=None):
        d = {'bufferView': view(a.tobytes(), target, stride), 'componentType': ct, 'count': len(a), 'type': ty}
        if norm: d['normalized'] = True
        if ty == 'VEC3' and ct == 5126: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        g['accessors'].append(d); return len(g['accessors']) - 1
    for asset, (size, names) in PICK.items():
        d = f'{src}/mod/{asset}'
        j = json.load(open(f'{d}/{asset}.gltf'))
        buf = open(f"{d}/{j['buffers'][0]['uri']}", 'rb').read()
        def read(i):
            a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = np.dtype(DT[a['componentType']])
            o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', n * dt.itemsize)
            raw = np.frombuffer(buf, 'u1', st * (a['count'] - 1) + n * dt.itemsize, o)
            return np.lib.stride_tricks.as_strided(raw, (a['count'], n * dt.itemsize), (st, 1)).copy().view(dt).reshape(-1, n)
        done = {}
        def mat(i):
            if i in done: return done[i]
            m = j['materials'][i]; p = m.get('pbrMetallicRoughness', {}); leaf = m.get('alphaMode', 'OPAQUE') != 'OPAQUE'
            def tex(t, s, q):
                im = Image.open(f"{d}/{j['images'][j['textures'][t['index']]['source']]['uri']}")
                im = im.convert('RGBA' if 'A' in im.getbands() else 'RGB'); im.thumbnail((s, s), Image.LANCZOS)
                b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=5)
                g['images'].append({'bufferView': view(b.getvalue()), 'mimeType': 'image/webp'})
                g['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(g['images']) - 1}}}); return {'index': len(g['textures']) - 1}
            o = {'name': asset, 'doubleSided': leaf or 'flower' in asset or m.get('doubleSided', False), 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.9}}
            if 'baseColorTexture' in p: o['pbrMetallicRoughness']['baseColorTexture'] = tex(p['baseColorTexture'], size, 86)
            if 'normalTexture' in m: o['normalTexture'] = tex(m['normalTexture'], size, 86)
            if leaf: o['alphaMode'] = 'MASK'; o['alphaCutoff'] = 0.4
            g['materials'].append(o); done[i] = len(g['materials']) - 1; return done[i]
        for name, mesh in names.items():
            n = next(n for n in j['nodes'] if n.get('name') == mesh)
            s = np.array(n.get('scale', [1, 1, 1]))
            prims = [(p, read(p['attributes']['POSITION']) * s) for p in j['meshes'][n['mesh']]['primitives']]
            al = np.concatenate([a for _, a in prims]); lo, hi = al.min(0), al.max(0); c = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
            ps, tris = [], 0
            for p, pos in prims:
                pos, idx, used = thin(name, pos, read(p['indices']).ravel())
                nn = read(p['attributes']['NORMAL'])[used]; n8 = np.zeros((len(nn), 4), 'i1'); n8[:, :3] = np.round(nn * 127)
                tris += len(idx) // 3; big = idx.max() > 65535
                ps.append({'attributes': {'POSITION': acc((pos - c).astype('<f4'), 5126, 'VEC3', 34962), 'NORMAL': acc(n8, 5120, 'VEC3', 34962, True, 4), 'TEXCOORD_0': acc(read(p['attributes']['TEXCOORD_0'])[used].astype('<f4'), 5126, 'VEC2', 34962)},
                           'indices': acc(idx.astype('<u4' if big else '<u2'), 5125 if big else 5123, 'SCALAR', 34963), 'material': mat(p['material'])})
            g['meshes'].append({'primitives': ps}); g['nodes'].append({'name': name, 'mesh': len(g['meshes']) - 1}); g['scenes'][0]['nodes'].append(len(g['nodes']) - 1)
            print(name, np.round(hi - lo, 2).tolist(), tris, 'triangles')
    # The tree: its trunk and main branches, and the places where its twigs end. The game puts blossom there.
    d = f'{src}/mod/jacaranda_tree'; j = json.load(open(f'{d}/jacaranda_tree.gltf')); buf = open(f"{d}/{j['buffers'][0]['uri']}", 'rb').read()
    def rd(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = np.dtype(DT[a['componentType']])
        return np.frombuffer(buf, dt, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    pr = {j['materials'][q['material']]['name'].split('_')[-1]: q for q in j['meshes'][0]['primitives']}
    ps = []
    for part, want in (('trunk', 3500), ('branches', 9000)):
        q = pr[part]; KEEP['tree'] = want; pos, idx, used = thin('tree', rd(q['attributes']['POSITION']).astype('<f4'), rd(q['indices']).ravel())
        n8 = np.zeros((len(pos), 4), 'i1'); n8[:, :3] = np.round(rd(q['attributes']['NORMAL'])[used] * 127)
        im = Image.open(f'{d}/textures/jacaranda_tree_{part}_diff_2k.jpg').convert('RGB').resize((512, 512), Image.LANCZOS); b = io.BytesIO(); im.save(b, 'WEBP', quality=84)
        g['images'].append({'bufferView': view(b.getvalue()), 'mimeType': 'image/webp'}); g['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(g['images']) - 1}}})
        g['materials'].append({'name': 'tree', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.95, 'baseColorTexture': {'index': len(g['textures']) - 1}}})
        big = idx.max() > 65535; print('tree', part, len(idx) // 3, 'triangles')
        ps.append({'attributes': {'POSITION': acc(pos.astype('<f4'), 5126, 'VEC3', 34962), 'NORMAL': acc(n8, 5120, 'VEC3', 34962, True, 4), 'TEXCOORD_0': acc(rd(q['attributes']['TEXCOORD_0'])[used].astype('<f4'), 5126, 'VEC2', 34962)}, 'indices': acc(idx.astype('<u4' if big else '<u2'), 5125 if big else 5123, 'SCALAR', 34963), 'material': len(g['materials']) - 1})
    leaf = rd(pr['leaves']['attributes']['POSITION']); cell = np.round(leaf / 0.95).astype(int); _, first = np.unique(cell, axis=0, return_index=True)
    rng = np.random.default_rng(4); spots = leaf[rng.permutation(first)[:900]].astype('<f4'); print('blossom places', len(first), 'kept', len(spots))
    for nm, prims in (('tree_wood', ps), ('tree_spots', [{'attributes': {'POSITION': acc(spots, 5126, 'VEC3', 34962)}, 'indices': acc(np.arange(len(spots) // 3 * 3).astype('<u2'), 5123, 'SCALAR', 34963)}])):
        g['meshes'].append({'primitives': prims}); g['nodes'].append({'name': nm, 'mesh': len(g['meshes']) - 1}); g['scenes'][0]['nodes'].append(len(g['nodes']) - 1)
    while len(blob) % 4: blob.append(0)
    g['buffers'] = [{'byteLength': len(blob)}]
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(f'{out}/props.glb', 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)

def do_tex():
    for t in ('leafy_grass', 'mossy_cobblestone', 'mossy_rock'):
        for k, n in (('Diffuse', 'color'), ('nor_gl', 'normal')):
            im = Image.open(f'{src}/tex/{t}-{k}.jpg').convert('RGB'); im.thumbnail((1024, 1024), Image.LANCZOS); im.save(f'{out}/{t}-{n}.webp', quality=84, method=5)

if part in ('all', 'sky'): do_sky()
if part in ('all', 'props'): do_props()
if part in ('all', 'tex'): do_tex()
