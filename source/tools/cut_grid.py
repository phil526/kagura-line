# Cut a 3x3 texture sheet into nine square swatches, trimming the black gutters, and save them at SIZE px.
import sys
import numpy as np
from PIL import Image
src, outdir, prefix = sys.argv[1:4]
SIZE = int(sys.argv[4]) if len(sys.argv) > 4 else 512
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(float)
W, H = im.size
lum = a.mean(axis=2)
def gutters(prof, n):
    # find the two darkest bands near 1/3 and 2/3
    cuts = []
    L = len(prof)
    for k in (1, 2):
        c = int(L * k / 3); w = int(L * 0.05)
        seg = prof[c - w:c + w]; dark = np.where(seg < seg.min() + 18)[0]
        cuts.append((c - w + dark.min(), c - w + dark.max()))
    return cuts
cols = gutters(lum.mean(axis=0), W); rows = gutters(lum.mean(axis=1), H)
xs = [(0, cols[0][0]), (cols[0][1] + 1, cols[1][0]), (cols[1][1] + 1, W)]
ys = [(0, rows[0][0]), (rows[0][1] + 1, rows[1][0]), (rows[1][1] + 1, H)]
import os; os.makedirs(outdir, exist_ok=True)
i = 0
for (y0, y1) in ys:
    for (x0, x1) in xs:
        i += 1
        # trim a few px of border/dark edge
        t = 6
        tile = im.crop((x0 + t, y0 + t, x1 - t, y1 - t)).resize((SIZE, SIZE), Image.LANCZOS)
        tile.save(f'{outdir}/{prefix}{i:02d}.jpg', quality=88)
        print(i, x0, x1, y0, y1)
