"""Pack the scanned street props and the wall pictures for the neon city into src/assets/neon.

  python3 -I tools/rooftop/build_props.py <folder with mod/, tex/ and fac/>

Sources are Poly Haven models and textures and ambientCG facades, all CC0 (see docs/rooftop-assets.md).
Each prop is centered on x and z, stands on y = 0, and is in meters.
"""
import glob, io, json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], 'src/assets/neon'
os.makedirs(out, exist_ok=True)

# asset: {name in the game: the mesh name's ending}
PICK = {
    'exterior_aircon_unit': {'ac': 'aircon_unit', 'ac_rust': 'unit_rusted'},
    'rollershutter_door': {'shutter': 'door_graffiti'},
    'modular_airduct_rectangular_01': {'duct': 'tripple_01'},
    'modular_airduct_circular_01': {'tube': 'circular_triple', 'tube_fan': 'airduct_circular_fan'},
    'modular_industrial_pipes_01': {'pipe_long': 'pipe02'},
    'security_camera_01': {'camera': 'camera_01'},
    'utility_box_01': {'util_a': '_box'},
    'utility_box_02': {'util_b': 'box_02'},
    'trashbag': {'bag': 'trashbag'},
    'cardboard_box_01': {'carton': 'box_01'},
    'plastic_crate_02': {'crate': 'crate_02'},
    'barrel_03': {'barrel': 'barrel_03'},
    'metal_trash_can': {'can': 'metal_trash_can'},
    'korean_fire_extinguisher_01': {'extinguisher': '_01'},
    'modular_fire_escape': {'escape': 'platform_middle', 'escape_rail': 'railing_middle'},
    # Shop goods and kitchen things.
    'long_life_food': {'g_milk': 'milk', 'g_tomato': 'tomatoes', 'g_beans': 'beans', 'g_fish': 'sardines'},
    'russian_food_cans_01': {'g_salt': 'salt_box', 'g_cond': 'can_cond'},
    'cleaner_tin_01': {'g_tin': 'tin_01'}, 'multi_cleaner_bottle': {'g_bottle': 'bottle'}, 'all_purpose_cleaner': {'g_clean': 'cleaner'},
    'spray_paint_bottles': {'g_spray': 'paint_bottles'}, 'leather_cleaner_can': {'g_can': 'cleaner_can'}, 'drain_cleaner': {'g_drain': 'drain_cleaner'},
    'multi_cleaner_5_litre': {'g_five': 'litre'}, 
    'wine_bottles_01': {'w_a': 'bordeaux', 'w_b': 'alsace', 'w_c': 'burgundy', 'w_d': 'champagne'},
    'hamburger_buns': {'bun': 'buns_01'}, 'food_apple_01': {'apple': 'apple_01'},
    'steel_frame_shelves_01': {'shelf': 'shelves_01'}, 'television_02': {'tv': 'television_02'}, 'CashRegister_01': {'till': '_body'},
    'vintage_microwave': {'oven': 'microwave'}, 'brass_pot_02': {'pot': 'pot_02'}, 'pot_enamel_01': {'pot_red': '_base'}, 'wooden_bowl_02': {'bowl': 'bowl_02'},
    'plastic_container': {'tub': 'container'}, 'boombox': {'boombox': 'boombox'}, 'hanging_industrial_lamp': {'hang': 'lamp'},
}
# The largest things on screen keep their full pictures.
SHARP = {'exterior_aircon_unit', 'rollershutter_door', 'metal_trash_can', 'barrel_03', 'trashbag', 'cardboard_box_01', 'utility_box_01', 'utility_box_02', 'security_camera_01', 'plastic_crate_02', 'steel_frame_shelves_01'}
DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

blob = bytearray()
g = {'asset': {'version': '2.0'}, 'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization'],
     'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [], 'samplers': [{'wrapS': 10497, 'wrapT': 10497}], 'accessors': [], 'bufferViews': [], 'buffers': []}

def view(b, target=None):
    while len(blob) % 4: blob.append(0)
    v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b)}
    if target: v['target'] = target
    blob.extend(b); g['bufferViews'].append(v); return len(g['bufferViews']) - 1

def acc(a, ct, ty, target, norm=False, stride=None):
    v = view(a.tobytes(), target)
    if stride: g['bufferViews'][v]['byteStride'] = stride
    d = {'bufferView': v, 'componentType': ct, 'count': len(a), 'type': ty}
    if norm: d['normalized'] = True
    if ty == 'VEC3' and ct == 5126: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
    g['accessors'].append(d); return len(g['accessors']) - 1

def rot(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

for asset, names in PICK.items():
    d = f'{src}/mod/{asset}'
    j = json.load(open(f'{d}/{asset}.gltf'))
    buf = open(f"{d}/{j['buffers'][0]['uri']}", 'rb').read()
    def read(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = np.dtype(DT[a['componentType']])
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', n * dt.itemsize)
        raw = np.frombuffer(buf, 'u1', st * (a['count'] - 1) + n * dt.itemsize, o)
        return np.lib.stride_tricks.as_strided(raw, (a['count'], n * dt.itemsize), (st, 1)).copy().view(dt).reshape(-1, n)
    mats = {}
    def mat(i):
        if i in mats: return mats[i]
        m = json.loads(json.dumps(j['materials'][i])); p = m.get('pbrMetallicRoughness', {})
        def tex(t, size, q, data=False):
            uri = j['images'][j['textures'][t['index']]['source']]['uri']
            im = Image.open(f'{d}/{uri}'); im = im.convert('RGBA' if 'A' in im.getbands() else 'RGB'); im.thumbnail((size, size), Image.LANCZOS)
            b = io.BytesIO(); im.save(b, 'WEBP', lossless=data, quality=100 if data else q)
            g['images'].append({'bufferView': view(b.getvalue()), 'mimeType': 'image/webp'})
            g['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(g['images']) - 1}}}); return {'index': len(g['textures']) - 1}
        o = {'name': asset, 'doubleSided': m.get('doubleSided', False), 'pbrMetallicRoughness': {}}
        if 'baseColorTexture' in p: o['pbrMetallicRoughness']['baseColorTexture'] = tex(p['baseColorTexture'], 1024 if asset in SHARP else 512, 86)
        if 'metallicRoughnessTexture' in p: o['pbrMetallicRoughness']['metallicRoughnessTexture'] = tex(p['metallicRoughnessTexture'], 256, 75, True)
        if 'normalTexture' in m: o['normalTexture'] = tex(m['normalTexture'], 1024 if asset in SHARP else 256, 84)
        if m.get('alphaMode', 'OPAQUE') != 'OPAQUE': o['alphaMode'] = 'MASK'; o['alphaCutoff'] = 0.4
        g['materials'].append(o); mats[i] = len(g['materials']) - 1; return mats[i]
    for name, end in names.items():
        n = min((n for n in j['nodes'] if 'mesh' in n and n['name'].endswith(end)), key=lambda n: len(n['name']))
        M = rot(n.get('rotation', [0, 0, 0, 1])) @ np.diag(n.get('scale', [1, 1, 1]))
        prims = [(p, read(p['attributes']['POSITION']) @ M.T) for p in j['meshes'][n['mesh']]['primitives']]
        al = np.concatenate([a for _, a in prims]); lo, hi = al.min(0), al.max(0); c = np.array([(lo[0]+hi[0])/2, lo[1], (lo[2]+hi[2])/2])
        ps, tris = [], 0
        for p, pos in prims:
            nn = read(p['attributes']['NORMAL']) @ M.T; nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
            n8 = np.zeros((len(nn), 4), 'i1'); n8[:, :3] = np.round(nn * 127)
            idx = read(p['indices']).ravel(); tris += len(idx) // 3
            big = idx.max() > 65535
            ps.append({'attributes': {'POSITION': acc((pos - c).astype('<f4'), 5126, 'VEC3', 34962), 'NORMAL': acc(n8, 5120, 'VEC3', 34962, True, 4), 'TEXCOORD_0': acc(read(p['attributes']['TEXCOORD_0']).astype('<f4'), 5126, 'VEC2', 34962)},
                       'indices': acc(idx.astype('<u4' if big else '<u2'), 5125 if big else 5123, 'SCALAR', 34963), 'material': mat(p['material'])})
        g['meshes'].append({'primitives': ps}); g['nodes'].append({'name': name, 'mesh': len(g['meshes']) - 1}); g['scenes'][0]['nodes'].append(len(g['nodes']) - 1)
        print(name, np.round(hi - lo, 2).tolist(), tris, 'triangles')

while len(blob) % 4: blob.append(0)
g['buffers'] = [{'byteLength': len(blob)}]
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(f'{out}/props.glb', 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)

def save(im, name, q): im.save(f'{out}/{name}.webp', 'WEBP', quality=q)
# Walls of the towers: color and the lit windows.
for f in ('007', '009', '012', '013', '015', '016', '017', '021A'):
    d = f'{src}/fac/G{f}' if os.path.isdir(f'{src}/fac/G{f}') else f'{src}/fac/F{f}'  # G holds the 2K versions
    c = Image.open(glob.glob(f'{d}/*_Color.jpg')[0]).convert('RGB'); e = glob.glob(f'{d}/*_Emission.jpg')
    save(c, f'f{f.lower()}-color', 80)
    if e: save(Image.open(e[0]).convert('RGB'), f'f{f.lower()}-light', 80)
# Close surfaces: color, bumps, and how rough each spot is, in gray so compression leaves no blocks.
for t, s in (('metal_plate_02', 1024), ('metal_plate', 512), ('asphalt_04', 1024), ('rusty_metal_grid', 1024), ('painted_metal_shutter', 1024), ('blue_metal_plate', 1024), ('container_side', 512), ('long_white_tiles', 1024), ('rectangular_facade_tiles', 1024), ('ribbed_concrete_wall', 1024), ('denim_fabric_04', 1024), ('leather_white', 512)):
    for k, n, q in (('Diffuse', 'color', 82), ('nor_gl', 'normal', 84), ('Rough', 'rough', 85)):
        im = Image.open(f'{src}/tex/{t}-{k}.jpg').convert('RGB'); im.thumbnail((s, s), Image.LANCZOS)
        # Smooth plates: compression would leave visible square steps in the bumps, so keep them exact.
        if n == 'normal' and t in ('blue_metal_plate', 'metal_plate_02', 'container_side'): im = im.resize((512, 512), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1 if 'blue' in t else 0)); im.save(f'{out}/{t}-{n}.webp', 'WEBP', lossless=True); continue
        save(im, f'{t}-{n}', q)
os.system(f'du -ch {out}/* | sort -h | tail -12')
