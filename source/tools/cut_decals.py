# Cut a 3x3 decal sheet on flat magenta into transparent PNGs (soft chroma key + de-spill).
import sys
import numpy as np
from PIL import Image
src, outdir = sys.argv[1], sys.argv[2]
names = sys.argv[3].split(',')
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W, _ = im.shape
for i, name in enumerate(names):
    if not name or name == '-': continue
    r0, c0 = (i // 3) * H // 3, (i % 3) * W // 3
    cell = im[r0:r0 + H // 3, c0:c0 + W // 3].copy()
    R, G, B = cell[..., 0], cell[..., 1], cell[..., 2]
    m = np.minimum(R, B) - G
    a = np.clip((150 - m) / 90, 0, 1)
    # de-spill: take the shared magenta excess out of red and blue
    ex = np.clip(m, 0, None)
    cell[..., 0] = R - ex; cell[..., 2] = B - ex
    ys, xs = np.where(a > 0.1)
    if len(xs) == 0: continue
    y0, y1, x0, x1 = max(ys.min() - 4, 0), ys.max() + 5, max(xs.min() - 4, 0), xs.max() + 5
    rgba = np.dstack([cell, a[..., None] * 255])[y0:y1, x0:x1].clip(0, 255).astype(np.uint8)
    img = Image.fromarray(rgba, 'RGBA')
    img.thumbnail((256, 256), Image.LANCZOS)
    img.save(f'{outdir}/{name}.png', optimize=True)
    print(name, img.size)
