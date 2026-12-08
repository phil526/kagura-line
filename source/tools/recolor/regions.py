# Rasterise the courier mesh into UV space: each texel gets the rest-pose height (0 feet .. 1 head) and |x| of the
# surface it paints, so the repaint can tell jacket from trousers. Writes regions.npz next to this file.
import sys, numpy as np, trimesh
S = 2048
import json, struct
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + n]); blob = b[20 + n + 8:]
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def read(i):  # raw glTF accessor (no trimesh: it flips V and reorders vertices)
    a = js['accessors'][i]; bv = js['bufferViews'][a['bufferView']]; dt = np.dtype(DT[a['componentType']]); k = NC[a['type']]
    stride = bv.get('byteStride', dt.itemsize * k); off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.frombuffer(blob, np.uint8, count=stride * a['count'], offset=off).reshape(a['count'], stride)
    out = raw[:, :dt.itemsize * k].copy().view(dt).reshape(a['count'], k).astype(np.float64)
    if a.get('normalized'): out /= np.iinfo(dt).max
    return out
pr = js['meshes'][0]['primitives'][0]
v = read(pr['attributes']['POSITION']); uv = read(pr['attributes']['TEXCOORD_0']); f = read(pr['indices']).astype(int).reshape(-1, 3)
y = (v[:, 1] - v[:, 1].min()) / (v[:, 1].max() - v[:, 1].min())
x = np.abs(v[:, 0]) / np.abs(v[:, 0]).max()
z = (v[:, 2] - v[:, 2].min()) / (v[:, 2].max() - v[:, 2].min())
H = np.full((S, S), -1.0, np.float32); X = np.zeros((S, S), np.float32); Z = np.zeros((S, S), np.float32)
P = np.stack([uv[:, 0] * S, uv[:, 1] * S], 1)  # glTF uv: v=0 top row
for t in f:
    a, b, c = P[t]
    lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1; hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
    lo = np.clip(lo, 0, S - 1); hi = np.clip(hi, 0, S - 1)
    xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1) + 0.5, np.arange(lo[1], hi[1] + 1) + 0.5)
    d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(d) < 1e-9: continue
    w0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
    w1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
    w2 = 1 - w0 - w1
    e = -0.02
    m = (w0 >= e) & (w1 >= e) & (w2 >= e)
    if not m.any(): continue
    iy = (ys[m] - 0.5).astype(int); ix = (xs[m] - 0.5).astype(int)
    H[iy, ix] = w0[m] * y[t[0]] + w1[m] * y[t[1]] + w2[m] * y[t[2]]
    X[iy, ix] = w0[m] * x[t[0]] + w1[m] * x[t[1]] + w2[m] * x[t[2]]
    Z[iy, ix] = w0[m] * z[t[0]] + w1[m] * z[t[1]] + w2[m] * z[t[2]]
np.savez_compressed(sys.argv[2], H=H, X=X, Z=Z)
print('covered', (H >= 0).mean())
