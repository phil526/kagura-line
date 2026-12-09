"""Turn the courier's red scarf teal in the painted pictures (title, HUD portrait, intro ride), to match the
repainted 3D model (0.12.0). Reads the untouched paintings from tools/rider3d/input/art_orig, writes art/.

Usage: python tools/rider3d/scarf_art.py   (needs numpy, scipy, pillow)
"""
import colorsys
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
# picture, where it goes, and the box (x0, y0, x1, y1 as fractions) the scarf sits in
JOBS = [
    ('hero.jpg', 'art/ui/hero.jpg', (0.0, 0.45, 1.0, 1.0)),
    ('title.jpg', 'art/ui/title.jpg', (0.075, 0.47, 0.30, 0.68)),
    ('03-ride.jpg', 'art/intro/03-ride.jpg', (0.0, 0.0, 0.36, 0.48)),
]
TEAL_H = 0.485


def main():
    for name, dest, box in JOBS:
        im = Image.open(os.path.join(HERE, 'input', 'art_orig', name)).convert('RGB')
        a = np.asarray(im).astype(np.float64) / 255
        hsv = np.asarray(im.convert('HSV')).astype(np.float64) / 255
        H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        d = np.minimum(np.abs(H - 0.972), 1 - np.abs(H - 0.972))          # distance from scarf red (more room on the crimson side than the orange)
        w = np.clip((0.062 - d) / 0.016, 0, 1) * np.clip((S - 0.24) / 0.1, 0, 1) * np.clip((V - 0.06) / 0.06, 0, 1)
        hh, ww = H.shape
        inbox = np.zeros_like(w)
        inbox[int(box[1] * hh):int(box[3] * hh), int(box[0] * ww):int(box[2] * ww)] = 1
        w *= ndi.gaussian_filter(inbox, 6)
        # only the scarf itself: drop small red specks (lamps, lips)
        lab, n = ndi.label(w > 0.5)
        if n:
            sz = ndi.sum(w > 0.5, lab, np.arange(1, n + 1))
            keep = ndi.binary_dilation(np.isin(lab, np.nonzero(sz >= 0.0004 * hh * ww)[0] + 1), iterations=3)
            w *= keep
        w = ndi.gaussian_filter(w, 0.8)
        to_rgb = np.vectorize(colorsys.hsv_to_rgb)
        r, g, b = to_rgb(np.full_like(H, TEAL_H), np.clip(S * 0.92, 0, 1), np.clip(V * 0.95, 0, 1))
        teal = np.stack([r, g, b], -1)
        out = a * (1 - w[..., None]) + teal * w[..., None]
        Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(ROOT, dest), quality=90)
        print(name, 'changed', round(float((w > 0.5).mean()) * 100, 2), '%')


if __name__ == '__main__':
    main()
