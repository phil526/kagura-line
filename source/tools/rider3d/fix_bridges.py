"""Cut the skin 'bridges' in the packed courier model and cap the openings (0.12.0).

The generated mesh is fused where the resting arms touch the body: the sleeve and the hand are welded to the side
of the jacket and to the thigh. In the game he always holds his gun up, so that weld stretched into a band from
the hip to the arm (it went unseen while the trousers were dark). This tool:
  1. gives every vertex that both an arm and the hips/legs pull on to whichever pulls harder,
  2. removes every triangle that then joins an arm vertex to a hip/leg vertex, and
  3. closes the opening that leaves on each side with a small cap (a fan of triangles), so no hole shows.
Each cap takes its colour from one spare spot of the texture; the spots are listed in input/courier_caps.json and
recolour_courier.py paints them to match the cloth round the cap.

Run it once on a freshly packed model (prep_glb.py, pack_glb.py, then this). On a model it has already fixed it
finds nothing to do and leaves the file and the list alone.

Usage: python3 tools/rider3d/fix_bridges.py assets/models/kl_courier.glb
"""
import json
import os
import struct
import sys

import numpy as np

from inspect_glb import read_glb
from meshio import raster

HERE = os.path.dirname(os.path.abspath(__file__))
CAPS = os.path.join(HERE, 'input', 'courier_caps.json')
ARM = [9, 10, 11, 13, 14, 15]          # upper arm, forearm, hand (both sides), in the skin's joint order
BODY = [0, 1, 16, 17, 18, 19, 20, 21, 22, 23]   # hips, lowest spine bone, legs and feet
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def rows(js, blob, acc):
    """An accessor's values, one row each (padding bytes dropped)."""
    a = js['accessors'][acc]; v = js['bufferViews'][a['bufferView']]
    dt = np.dtype(DT[a['componentType']]); n = NC[a['type']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride') or dt.itemsize * n
    raw = np.frombuffer(blob, np.uint8, stride * (a['count'] - 1) + dt.itemsize * n, start)
    out = np.zeros((a['count'], n), dt)
    for k in range(a['count']):
        out[k] = raw[k * stride:k * stride + dt.itemsize * n].view(dt)
    return out


def main():
    path = sys.argv[1]
    js, blob = read_glb(path)
    prim = js['meshes'][0]['primitives'][0]
    at = prim['attributes']
    P, Nn, UV = rows(js, blob, at['POSITION']), rows(js, blob, at['NORMAL']), rows(js, blob, at['TEXCOORD_0'])
    J, W = rows(js, blob, at['JOINTS_0']), rows(js, blob, at['WEIGHTS_0'])
    idx = rows(js, blob, prim['indices']).reshape(-1, 3).astype(np.int64)
    n0 = len(P)

    def share(joints):
        return (W * np.isin(J, joints)).sum(1) / 255.0

    fixed = 0
    arm, body = share(ARM), share(BODY)
    for i in np.nonzero((arm > 0) & (body > 0))[0]:
        bad = np.isin(J[i], BODY if arm[i] >= body[i] else ARM) & (W[i] > 0)
        lost = int(W[i][bad].sum()); W[i][bad] = 0
        W[i][W[i].argmax()] += lost; fixed += 1
    arm, body = share(ARM), share(BODY)
    side = np.where(arm > 0.3, 1, np.where(body > 0.3, 2, 0))        # 1 arm, 2 body
    live = idx[:, 0] != idx[:, 1]
    bridge = live & (side[idx] == 1).any(1) & (side[idx] == 2).any(1)
    if not bridge.any():
        print('nothing to do: no bridging triangles (already fixed?)')
        return

    # where the texture is free, for the caps' colour spots
    R = 512
    uvf = UV.astype(np.float64) / 65535
    _, used, _ = raster((uvf * R)[idx[live]], np.zeros((int(live.sum()), 3, 1)), R, R)
    from scipy import ndimage as ndi
    free = ~ndi.binary_dilation(used, iterations=2)
    spots = [(x, y) for y in range(6, R - 6, 3) for x in range(6, R - 6, 3) if free[y - 2:y + 3, x - 2:x + 3].all()]
    print("spare spots", len(spots))
    assert len(spots) > 40, 'no spare room in the texture'

    # weld by position, then walk the rim of each opening
    _, wid = np.unique(P, axis=0, return_inverse=True)
    wid = wid.ravel()
    newP, newN, newUV, newJ, newW, newT, caps = [], [], [], [], [], [], []
    for s in (2, 1):
        edges = []
        for t in idx[bridge]:
            other = [k for k in range(3) if side[t[k]] != s]
            if len(other) == 1:   # the rim edge, in the triangle's own turning order, so the cap faces the same way
                k = other[0]
                edges.append((t[(k + 1) % 3], t[(k + 2) % 3]))
        parent = {}
        def find(a):
            while parent.setdefault(a, a) != a:
                parent[a] = parent[parent[a]]; a = parent[a]
            return a
        for a, b in edges:
            parent[find(wid[a])] = find(wid[b])
        groups = {}
        for a, b in edges:
            groups.setdefault(find(wid[a]), []).append((a, b))
        for g in groups.values():
            if len(g) < 3:
                continue
            # a rim that does not come back round to its start (it runs out at the armpit, where the skin is
            # whole) gets one more edge from its end to its start, so the fan closes the whole opening
            outs, ins = {}, {}
            for a, b in g:
                outs[wid[a]] = outs.get(wid[a], 0) + 1; ins[wid[b]] = ins.get(wid[b], 0) + 1
            ends = [b for a, b in g if outs.get(wid[b], 0) == 0]
            starts = [a for a, b in g if ins.get(wid[a], 0) == 0]
            if ends and starts:
                todo = list(dict.fromkeys(starts))
                for e in dict.fromkeys(ends):
                    if not todo:
                        break
                    st = min(todo, key=lambda v: float(((P[v].astype(np.float64) - P[e]) ** 2).sum()))
                    todo.remove(st); g = g + [(e, st)]
            rim = {}                                   # welded id -> one of its vertices
            for a, b in g:
                rim.setdefault(wid[a], a); rim.setdefault(wid[b], b)
            vs = list(rim.values())
            cen = P[vs].astype(np.float64).mean(0)
            nrm = np.zeros(3)
            for a, b in g:
                nrm += np.cross(P[a] - cen, P[b] - cen)
            nrm /= max(1e-6, np.linalg.norm(nrm))
            spread = np.sqrt(((P[vs] - cen) ** 2).sum(1).mean())
            cen = cen + nrm * spread * 0.18            # a slight dome, not a flat lid
            near = vs[int(((P[vs] - cen) ** 2).sum(1).argmin())]
            sx, sy = spots.pop(len(spots) // 2)
            uv = np.round(np.array([(sx + 0.5) / R, (sy + 0.5) / R]) * 65535).astype(np.uint16)
            base = n0 + len(newP)
            local = {}
            for k, (w_, v) in enumerate(rim.items()):
                local[w_] = base + k
                newP.append(P[v]); newJ.append(J[v]); newW.append(W[v]); newUV.append(uv)
                mixn = Nn[v].astype(np.float64) / 127 + nrm; mixn /= max(1e-6, np.linalg.norm(mixn))
                newN.append(np.round(mixn * 127).astype(np.int8))
            ci = base + len(rim)
            newP.append(np.round(cen).astype(np.int16)); newJ.append(J[near]); newW.append(W[near]); newUV.append(uv)
            newN.append(np.round(nrm * 127).astype(np.int8))
            for a, b in g:
                newT.append((local[wid[a]], local[wid[b]], ci))
            caps.append({'closed': len(ends) == 0 and len(starts) == 0, 'ends': [len(starts), len(ends)], 'side': 'body' if s == 2 else 'arm', 'uv': [(sx + 0.5) / R, (sy + 0.5) / R],
                         'rim': [[round(float(u), 5), round(float(v_), 5)] for u, v_ in uvf[vs]]})

    idx = np.concatenate([idx[~bridge], np.array(newT, np.int64).reshape(-1, 3)])
    P = np.concatenate([P, np.array(newP, np.int16).reshape(-1, 3)]); Nn = np.concatenate([Nn, np.array(newN, np.int8).reshape(-1, 3)])
    UV = np.concatenate([UV, np.array(newUV, np.uint16).reshape(-1, 2)]); J = np.concatenate([J, np.array(newJ, np.uint8).reshape(-1, 4)])
    W = np.concatenate([W, np.array(newW, np.uint8).reshape(-1, 4)])
    assert (W.astype(int).sum(1) == 255).all() and len(P) < 65535

    # write the buffer again, each view as it was laid out
    data = {at['POSITION']: P, at['NORMAL']: Nn, at['TEXCOORD_0']: UV, at['JOINTS_0']: J, at['WEIGHTS_0']: W, prim['indices']: idx.reshape(-1, 1).astype(np.uint16)}
    out = bytearray()
    for vi, v in enumerate(js['bufferViews']):
        accs = [i for i, a in enumerate(js['accessors']) if a['bufferView'] == vi]
        assert len(accs) == 1
        ai = accs[0]; a = js['accessors'][ai]
        arr = data[ai] if ai in data else rows(js, blob, ai)
        item = arr.dtype.itemsize * arr.shape[1]
        stride = v.get('byteStride') or item
        chunk = np.zeros((len(arr), stride), np.uint8)
        chunk[:, :item] = np.ascontiguousarray(arr).view(np.uint8).reshape(len(arr), item)
        out += b'\0' * (-len(out) % 4)
        v['byteOffset'] = len(out); v['byteLength'] = chunk.size
        a['count'] = len(arr); a.pop('byteOffset', None)
        if ai == at['POSITION']:
            a['min'] = [int(x) for x in P.min(0)]; a['max'] = [int(x) for x in P.max(0)]
        out += chunk.tobytes()
    out += b'\0' * (-len(out) % 4)
    js['buffers'][0]['byteLength'] = len(out)
    jb = json.dumps(js, separators=(',', ':')).encode(); jb += b' ' * (-len(jb) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(jb) + 8 + len(out)))
        f.write(struct.pack('<I4s', len(jb), b'JSON') + jb)
        f.write(struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    with open(CAPS, 'w') as f:
        json.dump(caps, f)
    print('vertices cleaned:', fixed, '| bridging triangles removed:', int(bridge.sum()), '| caps:', len(caps), [(c['side'], len(c['rim']), c['closed']) for c in caps], '| new vertices:', len(newP), 'triangles:', len(newT))


if __name__ == '__main__':
    main()
