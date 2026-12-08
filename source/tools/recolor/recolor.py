# 0.8.3 hero repaint (Philip picked idea 1): the courier's olive kit -> a burnt-orange jacket over dark trousers,
# a stronger crimson scarf. Reads kl_courier_orig.jpg + regions.npz (from regions.py), writes the new texture.
# Run: /root/bvenv/bin/python tools/recolor/regions.py assets/models/kl_courier.glb /tmp/regions.npz
#      /root/bvenv/bin/python tools/recolor/recolor.py tools/recolor/kl_courier_orig.jpg /tmp/regions.npz assets/models/kl_courier.jpg
import sys, numpy as np
from PIL import Image
from scipy import ndimage
src, reg, out = sys.argv[1:4]
img = Image.open(src).convert('RGB')
rgb = np.asarray(img).astype(np.float32) / 255
hsv = np.asarray(img.convert('HSV')).astype(np.float32) / 255
h, s, v = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
d = np.load(reg); H, X, Z = d['H'], d['X'], d['Z']
# fill the padding between UV islands from the nearest painted texel so seams don't bleed the old colour
idx = ndimage.distance_transform_edt(H < 0, return_distances=False, return_indices=True)
H, X, Z = H[tuple(idx)], X[tuple(idx)], Z[tuple(idx)]

WAIST = float(sys.argv[4]) if len(sys.argv) > 4 else 0.52
L = rgb @ np.array([0.3, 0.59, 0.11], np.float32)
def col(hexv):
    return np.array([(hexv >> 16) & 255, (hexv >> 8) & 255, hexv & 255], np.float32) / 255
def soft(m, r=1.0):
    return ndimage.gaussian_filter(m.astype(np.float32), r)
red = ((h < 9) | (h > 340)) & (s > 0.45) & (v > 0.15)
red = ndimage.binary_opening(red, iterations=1)
skin = (h > 5) & (h < 42) & (s > 0.18) & (s < 0.62) & (v > 0.55)
arms = (X > 0.78) & (H > 0.4)
upper = ((H > WAIST) | arms) & (H < 0.86)
# jacket + pack: the brown/charcoal cloth above the waist (not skin, scarf, near-black straps or bare metal)
jk = upper & ~skin & ~red & (v > 0.13) & ~((s < 0.06) & (v > 0.42)) & ~((s < 0.08) & (v < 0.2))   # keeps the near-black straps
jk = ndimage.binary_opening(jk, iterations=1)
jK = soft(jk, 0.8)[..., None]
jl = float(np.median(L[jk]))
jshade = np.clip(L / jl, 0.3, 1.7)[..., None] ** 0.85
jacket = np.clip(col(0xb44a18) * jshade, 0, 1)   # deep burnt orange
# trousers: the khaki/olive cloth below the waist -> dark slate
olive = (h > 38) & (h < 150) & (s > 0.07) & (v > 0.16) & ~upper
olive = ndimage.binary_opening(olive, iterations=2)
olive = ndimage.binary_closing(olive, iterations=2) & (ndimage.gaussian_filter(olive.astype(np.float32), 4.0) > 0.45)
oK = soft(olive, 1.0)[..., None]
ol = float(np.median(L[olive]))
trousers = np.clip(col(0x2c3038) * (0.55 + 0.45 * np.clip(L / ol, 0.25, 1.9))[..., None], 0, 1)
res = rgb * (1 - jK) + jacket * jK
res = res * (1 - oK) + trousers * oK
redK = soft(red, 1.0)
lm = jl
# scarf: deeper, more saturated crimson
crim = col(0xb3121e)
Lr = np.clip(L / max(1e-3, float(np.median(L[red]))), 0.3, 1.8)[..., None]
res = res * (1 - redK[..., None] * 0.85) + np.clip(crim * Lr, 0, 1) * redK[..., None] * 0.85
Image.fromarray((np.clip(res, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out, quality=92)
print('olive', olive.mean(), 'red', red.mean(), 'lm', lm)
