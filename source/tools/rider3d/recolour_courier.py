"""Repaint the courier's texture as clean anime cel colour (0.12.0, hero colouring ideas 1-3 and 5).

The AI-made atlas is blotchy: black patches on the orange jacket, grey mottling on the navy trousers.
This tool reads the untouched atlas, works out what every texel is (from its colour, the bone that moves it
and where it sits on the body), and repaints each garment as one flat colour plus one clean shadow tone.
It also swaps the red scarf for teal, paints khaki trousers, pale knee pads and light boot soles, and writes
a small glow mask (goggles, shoulder strips, pack bar) for the state accents.

Usage (needs numpy, scipy, pillow; run bake_ao.py first if input/courier_ao.png is missing):
  python tools/rider3d/recolour_courier.py [--debug <dir>]
Reads  tools/rider3d/input/courier_tex_orig.jpg + courier_ao.png + assets/models/kl_courier.glb
Writes assets/models/kl_courier.jpg and assets/models/kl_courier_glow.png
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from meshio import accessor, load_mesh, raster  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(HERE, 'input', 'courier_tex_orig.jpg')
GLB = os.path.join(ROOT, 'assets', 'models', 'kl_courier.glb')
OUT = os.path.join(ROOT, 'assets', 'models', 'kl_courier.jpg')
GLOW = os.path.join(ROOT, 'assets', 'models', 'kl_courier_glow.png')
AO = os.path.join(HERE, 'input', 'courier_ao.png')   # from bake_ao.py
CAPS = os.path.join(HERE, 'input', 'courier_caps.json')   # from fix_bridges.py
N = 2048

# joints, in the skin's order
HIPS, SP2, SP1, SP0, NECK, HEAD, HEND, HFRONT, LSH, LARM, LFORE, LHAND, RSH, RARM, RFORE, RHAND, LUP, LLEG, LFOOT, LTOE, RUP, RLEG, RFOOT, RTOE = range(24)

# the palette: (base, shadow) in sRGB. No pink, no purple.
PAL = {
    'jacket': ((240, 118, 30), (182, 66, 24)),
    'scarf': ((20, 140, 138), (10, 86, 98)),
    'trousers': ((164, 150, 112), (110, 98, 78)),
    'knee': ((216, 212, 198), (158, 156, 150)),
    'boot': ((62, 58, 60), (36, 34, 40)),
    'sole': ((208, 202, 188), (144, 140, 132)),
    'gear': ((56, 58, 66), (30, 32, 40)),
    'metal': ((196, 200, 206), (122, 128, 138)),
    'skin': ((226, 176, 142), (186, 126, 102)),
    'strip': ((34, 52, 56), (22, 34, 38)),
}
LINE = (26, 20, 24)


def maps():
    """Per-texel body position (x, height 0..1, z), normal and the bone that moves it."""
    pos, nrm, uv, tri, js, blob = load_mesh(GLB)
    prim = js['meshes'][0]['primitives'][0]
    J = accessor(js, blob, prim['attributes']['JOINTS_0'])
    W = accessor(js, blob, prim['attributes']['WEIGHTS_0'])
    dom = J[np.arange(len(J)), W.argmax(1)].astype(np.float64)
    xy = uv * N   # the game loads the texture with flipY off: v counts rows from the top
    attr = np.concatenate([pos / 32767.0, nrm], 1)
    out, mask, _ = raster(xy[tri], attr[tri], N, N)
    tj = dom[tri]
    tj = np.where(tj[:, 0] == tj[:, 1], tj[:, 0], np.where(tj[:, 1] == tj[:, 2], tj[:, 1], tj[:, 0]))
    jo, _, _ = raster(xy[tri], np.repeat(tj[:, None, None], 3, 1), N, N)
    return out[..., :3], out[..., 3:], mask, np.round(jo[..., 0]).astype(np.uint8)


def nblur(a, w, s):
    """Gaussian blur of `a` counting only texels where `w` is set."""
    w = w.astype(np.float64)
    return ndi.gaussian_filter(a * w, s) / np.maximum(ndi.gaussian_filter(w, s), 1e-4)


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def clean(m, r=2, small=40):
    """Tidy a mask: close pin-holes, drop specks."""
    m = ndi.binary_closing(m, disk(r))
    m = ndi.binary_opening(m, disk(max(1, r - 1)))
    lab, n = ndi.label(m)
    if n:
        sz = ndi.sum(m, lab, np.arange(1, n + 1))
        m = np.isin(lab, np.nonzero(sz >= small)[0] + 1)
    return m


def main():
    dbg = sys.argv[sys.argv.index('--debug') + 1] if '--debug' in sys.argv else None
    cache = os.path.join(dbg, 'maps.npz') if dbg else None
    if cache and os.path.exists(cache):
        z = np.load(cache); pos, nrm, mask, joint = z['pos'], z['nrm'], z['mask'], z['joint']
    else:
        pos, nrm, mask, joint = maps()
        if cache:
            np.savez_compressed(cache, pos=pos.astype(np.float32), nrm=nrm.astype(np.float32), mask=mask, joint=joint)
    im = Image.open(SRC).convert('RGB')
    rgb = np.asarray(im).astype(np.float64) / 255
    hsv = np.asarray(im.convert('HSV')).astype(np.float64) / 255
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    lum = rgb @ np.array([0.3, 0.59, 0.11])
    x, h, zf = pos[..., 0], (pos[..., 1] + 1) / 2, pos[..., 2]
    ny = nrm[..., 1]
    ao = np.asarray(Image.open(AO).convert('L').resize((N, N), Image.BILINEAR)).astype(np.float64) / 255
    ao = nblur(ao, mask, 2.0)
    # the caps that close the model where the resting arms were welded to the body (fix_bridges.py). The baked
    # shade there is the resting arm's; in the game his arms are up, so that shade is dropped round each cap.
    caps = json.load(open(CAPS)) if os.path.exists(CAPS) else []
    for c in caps:
        rp = np.array([pos[min(N - 1, int(v * N)), min(N - 1, int(u * N))] for u, v in c['rim']])
        cen = rp.mean(0); rad = np.sqrt(((rp - cen) ** 2).sum(1).mean())
        ao[((pos - cen) ** 2).sum(-1) < (rad * 1.9) ** 2] = 1.0

    is_j = lambda *js: np.isin(joint, js)
    head = mask & is_j(HEAD, HEND, HFRONT)
    legs = mask & is_j(LUP, LLEG, RUP, RLEG)
    feet = mask & is_j(LFOOT, LTOE, RFOOT, RTOE)
    hands = mask & is_j(LHAND, RHAND)
    arms = mask & is_j(LSH, LARM, LFORE, RSH, RARM, RFORE)
    torso = mask & is_j(HIPS, SP2, SP1, SP0, NECK)

    red = ((H > 0.93) | (H < 0.022)) & (S > 0.55) & (V > 0.28)
    orange = (H >= 0.022) & (H < 0.13) & (S > 0.55) & (V > 0.3)
    skinc = (H > 0.02) & (H < 0.12) & (S > 0.12) & (S <= 0.55) & (V > 0.6)
    navy = (H > 0.5) & (H < 0.75) & (S > 0.18) & (V < 0.5)
    pale = (S < 0.22) & (V > 0.52)
    dark = (V < 0.3) & ~navy

    cls = np.full((N, N), '', dtype='<U8')
    keep = head.copy()                     # the face, hair and goggles stay as painted

    # --- scarf (idea 2): every red texel above the knees, tidied
    scarf = clean(mask & red & (h > 0.3) & ~feet, 2, 60)

    # --- legs and boots (idea 3)
    boots = feet | (legs & (h < 0.112))
    trousers = (legs & ~boots) | (torso & is_j(HIPS) & (navy | ((h < 0.535) & ~orange & ~red)))
    trousers &= ~scarf
    cls[trousers] = 'trousers'
    cls[boots] = 'boot'
    cls[boots & (h < 0.017)] = 'sole'
    # knee pads: a clean oval on the front of each knee, from the body position rather than the old paint
    for side in (LUP, LLEG), (RUP, RLEG):
        leg = mask & is_j(*side) & ~boots
        kn = leg & (np.abs(h - 0.315) < 0.02)
        if not kn.any():
            continue
        cx, cz = np.median(x[kn]), np.median(zf[kn])
        fwd = zf - cz
        oval = ((x - cx) / 0.062) ** 2 + ((h - 0.318) / 0.047) ** 2 < 1
        cls[leg & oval & (fwd > 0.012)] = 'knee'
        strap = (np.abs(h - 0.318) < 0.008) & ~(oval & (fwd > 0.012))
        cls[leg & strap] = 'gear'

    # --- jacket, arms and hands (idea 1)
    up = (torso | arms | hands) & ~trousers & ~scarf
    skin = clean(up & skinc & (arms & is_j(LFORE, RFORE) | hands | is_j(NECK)), 2, 80)
    metal = clean(up & pale & ~skin, 1, 30)
    cls[up] = 'jacket'                     # the black blotches go with it
    # real dark kit (glove backs, pack underside, straps) is neutral grey; the blotches are brown-black
    grey = up & (V > 0.16) & (V < 0.42) & (S < 0.2)
    gear = clean(grey, 2, 220)
    gear = gear & hands                    # on the jacket itself every dark patch is a blotch
    cls[gear] = 'gear'
    cls[metal] = 'metal'
    cls[skin] = 'skin'
    cls[scarf] = 'scarf'

    # --- glow strips for the state accents (idea 5): shoulders and the top of the pack
    top = ny > 0.15
    sh = mask & is_j(LSH, RSH, LARM, RARM, SP1, SP2) & (np.abs(np.abs(x) - 0.168) < 0.0085) & (h > 0.79) & ~scarf
    pack = mask & is_j(SP1, SP2, HIPS, LSH, RSH) & (zf < -0.12) & (np.abs(h - 0.772) < 0.008) & (np.abs(x) < 0.085) & ~scarf
    strip = clean(sh | pack, 1, 12)
    cls[strip & ~keep] = 'strip'
    goggles = head & (H > 0.38) & (H < 0.62) & (S > 0.2) & (V > 0.25)
    goggles = ndi.binary_dilation(goggles, disk(2)) & head

    painted = mask & ~keep & (cls != '')

    # --- two tones: the shadow side comes from the old paint's soft light and from faces that look down
    out = rgb.copy()
    shade = np.zeros((N, N), bool)
    for name in PAL:
        m = painted & (cls == name)
        if not m.any():
            continue
        if name == 'jacket':
            good = m & orange
        elif name == 'trousers':
            good = m & navy
        elif name == 'scarf':
            good = m & red
        else:
            good = m
        if good.sum() < 50:
            good = m
        soft = nblur(lum, good, 6.5 if name == 'jacket' else 3.5)
        wide = nblur(lum, good, 40.0 if name == 'jacket' else 26.0)
        trust = ndi.gaussian_filter(good.astype(float), 3.0) > 0.35   # far inside a blotch there is no fold to read
        ratio = soft / np.maximum(wide, 1e-3)
        # the darkest part of each garment's own paint becomes its shadow tone
        share = {'jacket': 8, 'trousers': 9, 'scarf': 12, 'skin': 10, 'boot': 30, 'gear': 30}.get(name, 20)
        k = min(0.97, np.percentile(ratio[good & trust], share)) if (good & trust).sum() > 50 else 0.8
        fold = ratio < k
        # the shadow tone sits where his own body shades him (under the arms, the pack and the scarf, between the
        # legs, in deep folds) and on faces that look down; only the old paint's strongest folds add to it
        sd = (fold & trust) | (ny < -0.42) | (ao < {'jacket': 0.66, 'trousers': 0.64, 'scarf': 0.6, 'skin': 0.6}.get(name, 0.6))
        if name in ('sole', 'strip', 'knee'):
            sd = ny < -0.42
        sd = ndi.median_filter((sd & m).astype(np.uint8), size=9 if name == 'jacket' else 7).astype(bool) & m
        if name in ('jacket', 'trousers', 'scarf'):   # big, calm shadow shapes: no specks, no pin-holes
            big = 260 if name == 'jacket' else 120
            sd = clean(sd, 3, big) & m
            sd = ~clean(~sd & m, 3, big) & m
        shade |= sd
        base, dk = (np.array(c) / 255 for c in PAL[name])
        out[m] = base
        out[m & sd] = dk

    # --- thin lines: seams, pocket edges, strap edges. Kept only where the old paint drew a fine dark line,
    # well away from the old blotches, and drawn in a deep tone of the garment's own colour rather than black.
    body = painted & ~np.isin(cls, ('strip', 'sole'))
    dk = body & (lum < 0.2)
    fat = ndi.binary_opening(dk, disk(2))
    near = ndi.binary_dilation(fat, disk(9))
    local = nblur(lum, mask, 6.0)
    edge = body & (lum < local * 0.6) & (lum < 0.3) & ~near
    line = ndi.binary_closing(edge, disk(1)) & body
    lab, n = ndi.label(line, np.ones((3, 3)))
    if n:   # a line is long and narrow: drop specks and ragged patches
        ok = []
        for i, sl in enumerate(ndi.find_objects(lab)):
            ys, xs = np.nonzero(lab[sl] == i + 1)
            if len(ys) < 30:
                continue
            ev = np.linalg.eigvalsh(np.cov(np.stack([xs, ys]).astype(float)) + np.eye(2) * 0.08)
            length, width = 4 * np.sqrt(ev[1]), 4 * np.sqrt(ev[0])
            if length >= 22 and width <= 7 and length / width >= 3.2:
                ok.append(i + 1)
        line = np.isin(lab, ok)
    for name in PAL:
        m = line & (cls == name)
        if m.any():
            out[m] = np.array(LINE) / 255 if name in ('gear', 'boot') else np.array(PAL[name][1]) / 255 * 0.6
    # garment borders get a hairline too, so flat colours do not melt into each other
    idx = np.zeros((N, N), np.int32)
    for i, name in enumerate(PAL):
        idx[painted & (cls == name)] = i + 1
    border = np.zeros((N, N), bool)
    for ax in (0, 1):
        a, b = idx, np.roll(idx, 1, ax)
        border |= (a != b) & (a > 0) & (b > 0)
    border = ndi.binary_dilation(border, disk(1)) & painted & (cls != 'strip')
    out[border] = np.array(LINE) / 255

    # --- the head keeps its paint, but its bits of scarf change colour with the rest
    hr = head & red
    if hr.any():
        v = np.clip(lum[hr] / max(1e-3, np.percentile(lum[hr], 80)), 0.35, 1.15)[:, None]
        out[hr] = np.clip(np.array(PAL['scarf'][0]) / 255 * v, 0, 1)

    # soften the stair-steps a touch, then bleed colour past the island edges so no seam shows
    sm = np.stack([nblur(out[..., c], mask, 0.75) for c in range(3)], -1)
    out[painted] = sm[painted]
    _, (iy, ix) = ndi.distance_transform_edt(~mask, return_indices=True)
    out = out[iy, ix]
    for c in caps:   # each cap's colour spot: the flat colour of the cloth round it
        names = [cls[min(N - 1, int(v * N)), min(N - 1, int(u * N))] for u, v in c['rim']]
        names = [n for n in names if n in PAL and n != 'strip']
        name = max(set(names), key=names.count) if names else 'jacket'
        cx, cy = int(c['uv'][0] * N), int(c['uv'][1] * N)
        out[cy - 9:cy + 10, cx - 9:cx + 10] = np.array(PAL[name][0]) / 255
        c['_name'] = name
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT, quality=90, subsampling=0)

    glow = np.zeros((N, N))
    glow[strip & ~keep] = 1
    glow[goggles] = 1
    glow = ndi.gaussian_filter(glow, 1.0)
    glow = glow[iy, ix] if False else glow
    Image.fromarray((np.clip(glow, 0, 1) * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(GLOW, optimize=True)

    print('caps', [(c['side'], c['_name']) for c in caps])
    print('texels', {n: int((painted & (cls == n)).sum()) for n in PAL}, 'lines', int(line.sum()), 'shade', int(shade.sum()), 'glow', int((glow > 0.5).sum()))
    if dbg:
        pal = {n: np.array(PAL[n][0]) for n in PAL}
        c = np.zeros((N, N, 3), np.uint8)
        for n_, col in pal.items():
            c[painted & (cls == n_)] = col
        c[line] = (255, 0, 255)
        Image.fromarray(c).save(os.path.join(dbg, 'classes.png'))


if __name__ == '__main__':
    main()
