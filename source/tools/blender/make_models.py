"""Pack step after every export: bash scripts/pack-models.sh art/models assets/packed (the game loads assets/packed).
Every 3D model in KAGURA LINE, built by script in Blender (0.2.0, Philip 7 Dec: "Add all 10" to the
character and enemy ideas: real 3D models, readable silhouettes, glowing eyes in each foe's round colour).

    ../bvenv/bin/python tools/blender/make_models.py [--render]

Writes art/models/kl_cast.glb (the hero and the six machines, each in parts with its origin on its joint,
so the game poses them) and art/models/kl_props.glb (cover props and wall dressing for the three zones).
With --render it also writes art/renders/*.png.

The look follows the game's concept sheets (art/concept): simple shapes, two flat tones, ink outlines drawn by
the game. Flat-colour materials named KL_<Name>; the game turns each into a toon material and swaps some per
zone (KL_Shell, KL_Paint, KL_Trim) for the zone's paint job.

Coordinates: the helpers take THREE.JS coordinates (x right, y up, z towards the camera = the model's front)
and convert to Blender's Z-up (bx, by, bz) = (x, -z, y), so the exported glTF comes back exactly as written.
"""
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MODELS = os.path.join(ROOT, 'art', 'models')
RENDERS = os.path.join(ROOT, 'art', 'renders')
os.makedirs(MODELS, exist_ok=True)
RENDER = '--render' in sys.argv
rng = random.Random(11)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hexrgb(h):
    return ((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255


def mat(name, colour, emit=0.0):
    full = 'KL_' + name
    m = bpy.data.materials.get(full)
    if m:
        return m
    m = bpy.data.materials.new(full)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    lin = [c ** 2.2 for c in hexrgb(colour)]
    b.inputs['Base Color'].default_value = (*lin, 1)
    b.inputs['Roughness'].default_value = 0.7
    if emit:
        b.inputs['Emission Color'].default_value = (*lin, 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


reset()
# ---- palette (from the concept sheets and the title painting)
JACKET = mat('Jacket', 0xe0702a)
JACKET_D = mat('JacketDark', 0xa84a1c)
PANTS = mat('Pants', 0x5a5638)
PANTS_D = mat('PantsDark', 0x3e3b28)
BOOT = mat('Boot', 0x3a2a20)
SOLE = mat('Sole', 0x1a1616)
SKIN = mat('Skin', 0xf0c8a8)
HAIR = mat('Hair', 0x1e1d2c)
EYE_W = mat('EyeWhite', 0xf8f4ee)
EYE_D = mat('EyeDark', 0x2a2440)
MOUTH = mat('Mouth', 0x8a3a3a)
VISOR = mat('Visor', 0x40e0ff, 1.5)
STRAP = mat('Strap', 0x2a2d3a)
GREY = mat('Grey', 0x6a6e78)
METAL = mat('Metal', 0x8a8f9a)
GUNM = mat('GunMetal', 0x34363e)
SIGHT = mat('Sight', 0x40f0ff, 2.0)
GLOVE = mat('Glove', 0x26262c)
BRASS = mat('Brass', 0xd8b030)
# machines: KL_Shell / KL_Paint / KL_Trim are repainted per zone by the game
SHELL = mat('Shell', 0xd8d4c8)
PAINT = mat('Paint', 0xc8a030)
TRIM = mat('Trim', 0xe8c020)
DARK = mat('Dark', 0x2a2d36)
DARK2 = mat('Dark2', 0x3c404c)
HAZ = mat('Hazard', 0xe8c020)
HAZK = mat('HazardDark', 0x1c1c20)
GLASS = mat('Glass', 0x7060ff, 1.2)
EYE_GREEN = mat('EyeGreen', 0x90ff50, 2.0)
EYE_PINK = mat('EyePink', 0xff4fa0, 2.0)
EYE_AMBER = mat('EyeAmber', 0xffa030, 2.0)
EYE_VIOLET = mat('EyeViolet', 0xa060ff, 2.0)
EYE_MAGENTA = mat('EyeMagenta', 0xff3a8a, 2.0)
EYE_CYAN = mat('EyeCyan', 0x40f0ff, 2.0)
# props
WOOD = mat('Wood', 0x8a6a44)
WOOD_D = mat('WoodDark', 0x5e4630)
STEEL = mat('Steel', 0x5a6068)
STEEL_D = mat('SteelDark', 0x30343a)
RED = mat('Red', 0xa8302a)
BLUE = mat('Blue', 0x3a5a8a)
CONT_A = mat('ContainerA', 0x2f6a78)
CONT_B = mat('ContainerB', 0xa8442a)
SCREEN = mat('Screen', 0x40e8ff, 1.6)
SCREEN_P = mat('ScreenPink', 0xff4fa0, 1.6)   # the game repaints it cyan (no pink, 0.5.2)
LED_G = mat('LedGreen', 0x40ff90, 2.0)
LED_A = mat('LedAmber', 0xffb040, 2.0)
BEACON = mat('Beacon', 0xff3030, 2.0)
PIPE = mat('Pipe', 0x7a6a58)
PIPE_B = mat('PipeBlue', 0x3a6a80)
CABLE = mat('Cable', 0x18181c)
SEAT = mat('Seat', 0x2a6a8a)
TILE = mat('Tile', 0xc8c8c0)
# 0.5.0 dressing (Philip: "busier props/walls", more realistic): dials, worn steel, hazard paint
GAUGE = mat('Gauge', 0xd6d2c4)
NEEDLE = mat('Needle', 0x8a1e1a)
STEEL_W = mat('SteelWorn', 0x6c7178)
RUBBER = mat('Rubber', 0x1c1d20)


# ------------------------------------------------------------ helpers, in three.js coordinates
def B(x, y, z):
    return Vector((x, -z, y))


def S(sx, sy, sz):
    return (sx, sz, sy)


def active():
    return bpy.context.active_object


def apply(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


def finish(o, m, smooth=False, bevel=0.0, subdiv=0):
    if bevel > 0:
        md = o.modifiers.new('B', 'BEVEL'); md.width = bevel; md.segments = 2
    if subdiv:
        md = o.modifiers.new('S', 'SUBSURF'); md.levels = subdiv; md.render_levels = subdiv
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    if m is not None:
        o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = smooth
    return o


def rot3(rx=0.0, ry=0.0, rz=0.0):
    """A three.js Euler (XYZ, radians) as a Blender rotation (axes converted)."""
    # three x -> blender x, three y -> blender z, three z -> blender -y
    return Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Rotation(-rz, 4, 'Y')


def place(o, loc, r=None):
    if r is not None:
        o.matrix_world = Matrix.Translation(loc) @ r
    else:
        o.location = loc
    return apply_all(o)


def apply_all(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def box(size, loc, m, bevel=0.0, r=None, subdiv=0, smooth=False):
    """size and loc in three.js coordinates."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = active(); o.scale = S(*size); apply(o)
    finish(o, m, smooth=smooth or subdiv > 0, bevel=bevel, subdiv=subdiv)
    return place(o, B(*loc), r)


def ball(r, loc, m, scale=(1, 1, 1), seg=14, rings=9, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r)
    o = active(); o.scale = S(*scale); apply(o)
    finish(o, m, smooth=smooth)
    return place(o, B(*loc))


def cyl(r, h, loc, m, axis='y', verts=10, r2=None, smooth=True, bevel=0.0, r_=None):
    """A cylinder (or cone with r2) along a three.js axis."""
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h)
    o = active()
    # blender cylinders run along blender Z = three y
    if axis == 'x':
        o.rotation_euler = (0, math.pi / 2, 0)
    elif axis == 'z':
        o.rotation_euler = (math.pi / 2, 0, 0)  # blender +Z -> -Y = three +z
    apply(o)
    finish(o, m, smooth=smooth, bevel=bevel)
    return place(o, B(*loc), r_)


def torus(R, r, loc, m, axis='y', maj=24, mn=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=maj, minor_segments=mn)
    o = active()
    if axis == 'z':
        o.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == 'x':
        o.rotation_euler = (0, math.pi / 2, 0)
    apply(o)
    finish(o, m, smooth=True)
    return place(o, B(*loc))


def limb(a, b, r0, r1, m, verts=10, subdiv=0):
    """A tapered tube from point a to point b (three.js coordinates)."""
    A, Bv = B(*a), B(*b)
    d = Bv - A
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r0, radius2=r1, depth=d.length)
    o = active()
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    apply(o)
    finish(o, m, smooth=True, subdiv=subdiv)
    o.location = (A + Bv) / 2
    return apply_all(o)


def join(name, objs, origin=(0, 0, 0)):
    objs = [o for o in objs if o is not None]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = active()
    o.name = name; o.data.name = name
    bpy.context.scene.cursor.location = B(*origin)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = (0, 0, 0)
    return o


def mirror_x(objs):
    """Copies of objects mirrored left-right (three x -> -x)."""
    out = []
    for o in objs:
        c = o.copy(); c.data = o.data.copy(); bpy.context.collection.objects.link(c)
        c.scale = (-1, 1, 1)
        apply_all(c)
        # flip normals back after the mirror
        bm = bmesh.new(); bm.from_mesh(c.data); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(c.data); bm.free()
        out.append(c)
    return out


# ============================================================ the hero (stand-in courier, matches the title painting)
def make_hero():
    out = []
    hipY = 0.92
    # hips / belt
    out.append(join('KLH_body', [
        box((0.36, 0.18, 0.24), (0, hipY, 0), PANTS, bevel=0.04),
        box((0.38, 0.06, 0.26), (0, hipY + 0.07, 0), STRAP),
        box((0.06, 0.05, 0.02), (0, hipY + 0.07, 0.13), BRASS),
        box((0.1, 0.12, 0.08), (0.17, hipY - 0.02, 0.06), PANTS_D, bevel=0.02),   # pouches
        box((0.1, 0.12, 0.08), (-0.17, hipY - 0.02, -0.04), PANTS_D, bevel=0.02),
    ], origin=(0, hipY, 0)))
    tY = hipY + 0.08
    t = [
        box((0.38, 0.5, 0.26), (0, tY + 0.27, 0), JACKET, bevel=0.07, subdiv=1),
        box((0.36, 0.1, 0.25), (0, tY + 0.04, 0), JACKET_D, bevel=0.03),             # hem
        box((0.03, 0.42, 0.02), (0.04, tY + 0.28, 0.135), STRAP),                    # zip
        box((0.3, 0.12, 0.24), (0, tY + 0.56, -0.01), STRAP, bevel=0.04),            # high collar
        box((0.42, 0.05, 0.05), (0, tY + 0.3, 0.13), STRAP, r=rot3(0, 0, 0.62)),     # satchel strap across the chest
        box((0.2, 0.26, 0.12), (0, tY + 0.3, -0.18), GREY, bevel=0.03),              # radio pack on the back
        box((0.16, 0.06, 0.1), (0, tY + 0.45, -0.18), STRAP),
        cyl(0.012, 0.36, (0.07, tY + 0.6, -0.2), METAL, verts=6),                    # antenna
        ball(0.11, (-0.24, tY + 0.47, 0), GREY, scale=(1, 0.6, 1.1)),               # shoulder pad (left)
        box((0.1, 0.08, 0.04), (0.11, tY + 0.38, 0.14), JACKET_D),                   # chest pocket
        box((0.06, 0.04, 0.02), (0.11, tY + 0.38, 0.165), mat('Badge', 0x40e8ff, 1.0)),
    ]
    out.append(join('KLH_torso', t, origin=(0, tY, 0)))
    # head + face
    nY = tY + 0.62
    hc = (0, nY + 0.14, 0.01)
    h = [ball(0.16, hc, SKIN, scale=(0.95, 1.02, 1.0), seg=18, rings=12),
         cyl(0.06, 0.12, (0, nY + 0.01, 0), SKIN, verts=10)]
    for sx in (-1, 1):
        ex = sx * 0.058
        h.append(ball(0.034, (ex, hc[1] + 0.0, 0.142), EYE_W, scale=(1.0, 1.3, 0.45)))
        h.append(ball(0.024, (ex + sx * 0.004, hc[1] - 0.004, 0.152), EYE_D, scale=(0.9, 1.3, 0.4)))
        h.append(ball(0.008, (ex - sx * 0.006, hc[1] + 0.012, 0.162), EYE_W))
        h.append(box((0.06, 0.014, 0.02), (ex, hc[1] + 0.052, 0.142), HAIR, r=rot3(0, 0, -sx * 0.22)))   # brows, set
    h.append(box((0.05, 0.012, 0.02), (0.0, hc[1] - 0.075, 0.148), MOUTH, r=rot3(0, 0, 0.12)))
    h.append(ball(0.016, (0, hc[1] - 0.025, 0.158), SKIN))
    # goggles on the forehead
    h.append(torus(0.165, 0.016, (0, hc[1] + 0.09, 0.0), STRAP, axis='y'))
    for sx in (-1, 1):
        h.append(cyl(0.046, 0.04, (sx * 0.055, hc[1] + 0.1, 0.15), GREY, axis='z', verts=14, r_=rot3(-0.35, 0, 0)))
        h.append(cyl(0.036, 0.012, (sx * 0.055, hc[1] + 0.108, 0.172), VISOR, axis='z', verts=14, r_=rot3(-0.35, 0, 0)))
    out.append(join('KLH_head', h, origin=(0, nY, 0)))
    # hair: a cap plus chunky swept-back spikes (its own part so the game can bounce it)
    hr = [ball(0.172, (0, hc[1] + 0.035, -0.02), HAIR, scale=(1.0, 0.92, 1.05), seg=16, rings=10)]
    for i, (ax, ay, az, rx, rz, L) in enumerate([
        (0.0, 0.17, 0.02, -1.2, 0.0, 0.24), (-0.08, 0.15, 0.0, -1.3, 0.45, 0.22), (0.08, 0.15, 0.0, -1.3, -0.45, 0.22),
        (-0.13, 0.08, -0.04, -1.6, 0.9, 0.2), (0.13, 0.08, -0.04, -1.6, -0.9, 0.2), (0.0, 0.1, -0.12, -2.0, 0.0, 0.26),
        (-0.07, 0.04, -0.14, -2.3, 0.4, 0.2), (0.07, 0.04, -0.14, -2.3, -0.4, 0.2), (0.0, 0.18, 0.1, -0.7, 0.0, 0.16),
        (-0.06, 0.16, 0.1, -0.6, 0.6, 0.13), (0.06, 0.16, 0.1, -0.6, -0.6, 0.13)]):
        bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=0.055, radius2=0.0, depth=L)
        o = active(); o.location = (0, 0, L / 2); apply_all(o)       # base at origin, tip up (blender +Z = three +y)
        o.matrix_world = Matrix.Translation(B(ax, hc[1] + ay, az)) @ rot3(rx, 0, rz)
        apply_all(o); finish(o, HAIR)
        hr.append(o)
    # fringe locks over the forehead
    for sx in (-1, 0, 1):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.04, radius2=0.0, depth=0.12)
        o = active(); o.location = (0, 0, 0.06); apply_all(o)
        o.matrix_world = Matrix.Translation(B(sx * 0.06, hc[1] + 0.12, 0.12)) @ rot3(2.5, 0, sx * 0.35)
        apply_all(o); finish(o, HAIR); hr.append(o)
    out.append(join('KLH_hair', hr, origin=(0, nY, 0)))
    # arms (hang down in the rest pose)
    for side, sx in (('L', -1), ('R', 1)):
        sh = (sx * 0.27, tY + 0.45, 0)
        el = (sx * 0.27, tY + 0.13, 0)
        wr = (sx * 0.27, tY - 0.15, 0)
        out.append(join('KLH_arm' + side, [limb(sh, el, 0.085, 0.07, JACKET, subdiv=1), ball(0.088, sh, JACKET),
                                           torus(0.07, 0.014, (el[0], el[1] + 0.04, 0), JACKET_D)], origin=sh))
        fa = [limb(el, wr, 0.068, 0.058, GLOVE, subdiv=1), ball(0.07, el, GLOVE),
              cyl(0.07, 0.1, (wr[0], wr[1] + 0.08, 0), JACKET_D, verts=10),                     # cuff
              box((0.1, 0.12, 0.08), (wr[0], wr[1] - 0.06, 0.0), GLOVE, bevel=0.03, subdiv=1),   # fist
              box((0.03, 0.06, 0.06), (wr[0] - sx * 0.04, wr[1] - 0.03, 0.04), GLOVE, bevel=0.01)]
        out.append(join('KLH_fore' + side, fa, origin=el))
        # legs
        hip = (sx * 0.11, hipY - 0.06, 0)
        kn = (sx * 0.11, hipY - 0.48, 0.02)
        ft = (sx * 0.11, 0.08, 0)
        out.append(join('KLH_leg' + side, [limb(hip, kn, 0.1, 0.085, PANTS, subdiv=1),
                                           box((0.05, 0.12, 0.1), (sx * 0.2, hipY - 0.26, 0.02), PANTS_D, bevel=0.02)], origin=hip))
        out.append(join('KLH_shin' + side, [limb(kn, (ft[0], ft[1] + 0.12, ft[2]), 0.085, 0.075, PANTS, subdiv=1),
                                            box((0.12, 0.12, 0.08), (kn[0], kn[1] - 0.02, 0.07), GREY, bevel=0.03),   # knee pad
                                            box((0.16, 0.2, 0.28), (ft[0], ft[1] + 0.04, 0.05), BOOT, bevel=0.05, subdiv=1),
                                            box((0.17, 0.05, 0.3), (ft[0], ft[1] - 0.06, 0.05), SOLE, bevel=0.015),
                                            box((0.165, 0.03, 0.12), (ft[0], ft[1] + 0.1, 0.06), STRAP)], origin=kn))
    # the carbine, in the gun's own frame: grip at the origin, barrel along +z
    g = [box((0.08, 0.12, 0.46), (0, 0, 0.16), GUNM, bevel=0.015),
         box((0.07, 0.1, 0.2), (0, -0.01, -0.16), GUNM, bevel=0.02, r=rot3(0.15, 0, 0)),     # stock
         box((0.06, 0.16, 0.07), (0, -0.1, 0.02), GLOVE, r=rot3(-0.25, 0, 0)),               # grip
         box((0.06, 0.18, 0.08), (0, -0.12, 0.2), GUNM, r=rot3(0.2, 0, 0)),                 # magazine
         cyl(0.024, 0.22, (0, 0.02, 0.5), METAL, axis='z', verts=8),                          # barrel
         cyl(0.04, 0.07, (0, 0.02, 0.62), GUNM, axis='z', verts=8),                            # muzzle brake
         box((0.05, 0.05, 0.12), (0, -0.08, 0.34), GLOVE),                                     # fore grip
         box((0.03, 0.03, 0.3), (0, 0.075, 0.16), SIGHT),                                      # glowing sight strip
         box((0.05, 0.05, 0.08), (0, 0.09, 0.05), GUNM)]
    out.append(join('KLH_gun', g, origin=(0, 0, 0)))
    return out


# ============================================================ the machines
def make_crawler():
    """CRAWLER: low, wide six-legged maintenance crab. Body origin = the game's body group (y 0.45)."""
    by = 0.45
    b = [ball(0.46, (0, by, -0.05), PAINT, scale=(1.0, 0.42, 1.15), seg=14, rings=8)]
    b.append(box((0.6, 0.08, 0.7), (0, by - 0.12, 0), DARK, bevel=0.03))
    # spiky ridge along the back
    for i in range(5):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.08, radius2=0, depth=0.26 - i * 0.02)
        o = active(); o.location = (0, 0, 0.12); apply_all(o)
        o.matrix_world = Matrix.Translation(B(0, by + 0.14, 0.2 - i * 0.16)) @ rot3(-0.5, 0, 0)
        apply_all(o); finish(o, DARK); b.append(o)
    for sx in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.06, radius2=0, depth=0.22)
        o = active(); o.location = (0, 0, 0.11); apply_all(o)
        o.matrix_world = Matrix.Translation(B(sx * 0.3, by + 0.08, -0.05)) @ rot3(0, 0, -sx * 0.9)
        apply_all(o); finish(o, DARK); b.append(o)
    # head with mandibles and a green slit eye
    b.append(box((0.38, 0.2, 0.26), (0, by + 0.01, 0.46), DARK2, bevel=0.04))
    b.append(box((0.28, 0.05, 0.04), (0, by + 0.05, 0.6), EYE_GREEN))
    for sx in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.05, radius2=0, depth=0.3)
        o = active(); o.location = (0, 0, 0.15); apply_all(o)
        o.matrix_world = Matrix.Translation(B(sx * 0.13, by - 0.06, 0.55)) @ rot3(1.4, 0, sx * 0.4)
        apply_all(o); finish(o, SHELL); b.append(o)
    b.append(box((0.5, 0.04, 0.1), (0, by + 0.16, -0.52), TRIM))   # rear bumper stripe
    b.append(cyl(0.012, 0.3, (0.12, by + 0.32, 0.12), DARK, verts=5))
    b.append(ball(0.025, (0.12, by + 0.48, 0.12), EYE_GREEN))
    out = [join('KLC_body', b, origin=(0, by, 0))]
    # one leg (right side, +x), its origin on the hip; the game mirrors it for the left
    hip = (0.3, by, 0)
    knee = (0.62, by + 0.2, 0)
    foot = (0.78, 0.0, 0)
    out.append(join('KLC_leg', [limb(hip, knee, 0.055, 0.045, DARK, verts=6), ball(0.07, knee, DARK2),
                                box((0.3, 0.05, 0.16), ((hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2 + 0.06, 0), PAINT, bevel=0.015, r=rot3(0, 0, 0.55)),
                                box((0.06, 0.3, 0.14), (0.71, by - 0.05, 0), PAINT, bevel=0.015, r=rot3(0, 0, -0.35)),
                                limb(knee, foot, 0.045, 0.01, DARK2, verts=6)], origin=hip))
    return out


def make_gull():
    """GULL: a flat survey drone with swept wings and a rotor ring; hover group at y 1.5."""
    hy = 1.5
    b = [cyl(0.42, 0.18, (0, hy, 0), SHELL, verts=18, r2=0.3)]
    b.append(ball(0.28, (0, hy + 0.1, -0.02), SHELL, scale=(1, 0.5, 1.1)))
    b.append(cyl(0.44, 0.05, (0, hy - 0.08, 0), DARK, verts=18))
    for sx in (-1, 1):
        w = box((0.62, 0.04, 0.3), (sx * 0.55, hy + 0.0, -0.12), SHELL, bevel=0.01, r=rot3(0, sx * 0.55, sx * 0.08))
        b.append(w)
        b.append(box((0.3, 0.045, 0.06), (sx * 0.62, hy + 0.01, -0.28), TRIM, r=rot3(0, sx * 0.55, 0)))
        b.append(box((0.08, 0.2, 0.08), (sx * 0.85, hy - 0.05, -0.35), DARK, r=rot3(0, sx * 0.55, 0)))   # wing pods
    b.append(cyl(0.13, 0.1, (0, hy - 0.02, 0.36), DARK2, axis='z', verts=12))
    b.append(ball(0.11, (0, hy - 0.02, 0.41), EYE_PINK, scale=(1, 1, 0.6)))
    b.append(box((0.04, 0.12, 0.3), (0, hy + 0.12, -0.38), DARK, r=rot3(-0.6, 0, 0)))   # tail fin
    out = [join('KLG_body', b, origin=(0, hy, 0))]
    r = [torus(0.56, 0.04, (0, hy + 0.2, 0), DARK, axis='y', maj=28, mn=6)]
    for i in range(3):
        a = i / 3 * math.tau
        r.append(box((0.07, 0.02, 0.52), (math.sin(a) * 0.26, hy + 0.2, math.cos(a) * 0.26), DARK2, r=rot3(0, a, 0.25)))
    r.append(cyl(0.06, 0.1, (0, hy + 0.17, 0), METAL, verts=8))
    out.append(join('KLG_rotor', r, origin=(0, hy, 0)))
    return out


def make_picket():
    """PICKET: tall thin security android with a long rifle and an amber visor slit."""
    out = []
    hipY = 0.98
    out.append(join('KLP_body', [box((0.28, 0.16, 0.2), (0, hipY, 0), DARK, bevel=0.03),
                                 box((0.34, 0.08, 0.22), (0, hipY + 0.07, 0), SHELL, bevel=0.02)], origin=(0, hipY, 0)))
    tY = hipY + 0.08
    t = [box((0.4, 0.4, 0.24), (0, tY + 0.32, 0), SHELL, bevel=0.06, subdiv=1),
         box((0.2, 0.18, 0.16), (0, tY + 0.08, 0), DARK, bevel=0.03),
         box((0.18, 0.16, 0.04), (0, tY + 0.32, 0.13), DARK2, bevel=0.015),
         box((0.1, 0.03, 0.02), (0, tY + 0.38, 0.152), EYE_AMBER),           # chest light
         box((0.16, 0.24, 0.1), (0, tY + 0.32, -0.16), DARK2, bevel=0.02)]
    for sx in (-1, 1):
        t.append(box((0.18, 0.1, 0.26), (sx * 0.27, tY + 0.52, 0), SHELL, bevel=0.03, r=rot3(0, 0, -sx * 0.25)))   # shoulder plates
        t.append(box((0.04, 0.02, 0.27), (sx * 0.3, tY + 0.56, 0), TRIM, r=rot3(0, 0, -sx * 0.25)))
    out.append(join('KLP_torso', t, origin=(0, tY, 0)))
    nY = tY + 0.6
    h = [box((0.2, 0.26, 0.24), (0, nY + 0.14, 0), SHELL, bevel=0.05, subdiv=1),
         box((0.18, 0.05, 0.05), (0, nY + 0.16, 0.115), EYE_AMBER),
         box((0.22, 0.04, 0.26), (0, nY + 0.26, 0), DARK, bevel=0.01),
         cyl(0.05, 0.1, (0, nY, 0), DARK, verts=8),
         box((0.03, 0.18, 0.03), (0.08, nY + 0.34, -0.06), DARK)]           # antenna
    out.append(join('KLP_head', h, origin=(0, nY, 0)))
    for side, sx in (('L', -1), ('R', 1)):
        sh = (sx * 0.29, tY + 0.46, 0); el = (sx * 0.29, tY + 0.12, 0); wr = (sx * 0.29, tY - 0.2, 0)
        out.append(join('KLP_arm' + side, [limb(sh, el, 0.06, 0.05, DARK, verts=8), box((0.12, 0.22, 0.12), (sh[0], sh[1] - 0.15, 0), SHELL, bevel=0.03)], origin=sh))
        out.append(join('KLP_fore' + side, [limb(el, wr, 0.05, 0.045, DARK, verts=8), box((0.11, 0.18, 0.11), (el[0], el[1] - 0.12, 0), SHELL, bevel=0.03),
                                            box((0.08, 0.1, 0.08), (wr[0], wr[1] - 0.03, 0), DARK2, bevel=0.02)], origin=el))
        hip = (sx * 0.12, hipY - 0.06, 0); kn = (sx * 0.12, hipY - 0.5, 0); ft = (sx * 0.12, 0.06, 0)
        out.append(join('KLP_leg' + side, [limb(hip, kn, 0.06, 0.05, DARK, verts=8), box((0.15, 0.3, 0.15), (hip[0], hip[1] - 0.2, 0.01), SHELL, bevel=0.03)], origin=hip))
        out.append(join('KLP_shin' + side, [limb(kn, ft, 0.05, 0.04, DARK, verts=8), box((0.13, 0.3, 0.14), (kn[0], kn[1] - 0.18, 0.02), SHELL, bevel=0.03),
                                            box((0.16, 0.08, 0.3), (ft[0], ft[1], 0.05), DARK2, bevel=0.02)], origin=kn))
    g = [box((0.08, 0.12, 0.8), (0, 0, 0.26), DARK2, bevel=0.015), cyl(0.02, 0.3, (0, 0.02, 0.78), METAL, axis='z', verts=6),
         box((0.04, 0.03, 0.5), (0, 0.075, 0.26), EYE_AMBER), box((0.06, 0.16, 0.08), (0, -0.1, 0.32), DARK)]
    out.append(join('KLP_gun', g, origin=(0, 0, 0)))
    return out


def make_hauler():
    """HAULER: wide hunched cargo loader. Body group at y 1.7; legs and claw arms hang from it."""
    by = 1.7
    b = [box((1.5, 1.0, 1.2), (0, by, -0.05), PAINT, bevel=0.12, subdiv=1),
         box((1.56, 0.16, 1.26), (0, by - 0.45, -0.05), HAZK, bevel=0.03)]
    for i in range(7):
        b.append(box((0.12, 0.17, 1.28), (-0.66 + i * 0.22, by - 0.45, -0.05), HAZ, r=rot3(0, 0, 0.6)))
    b.append(box((0.9, 0.42, 0.14), (0, by + 0.12, 0.56), DARK, bevel=0.03))
    b.append(box((0.8, 0.32, 0.06), (0, by + 0.12, 0.62), GLASS))     # violet cab glass (its ring rounds are violet)
    b.append(box((0.5, 0.22, 0.1), (0, by - 0.22, 0.58), DARK2, bevel=0.02))
    for sx in (-1, 1):
        b.append(box((0.12, 0.08, 0.06), (sx * 0.2, by - 0.22, 0.64), EYE_VIOLET))
        b.append(box((0.3, 0.5, 0.5), (sx * 0.82, by + 0.05, -0.1), DARK2, bevel=0.06))    # shoulder hubs
    b.append(box((1.2, 0.3, 0.3), (0, by + 0.3, -0.62), DARK, bevel=0.05))                  # rear engine
    for cx, cz in ((-0.3, -0.25), (0.3, -0.2)):
        b.append(box((0.5, 0.36, 0.5), (cx, by + 0.7, cz), STEEL, bevel=0.03))               # crates on its back
    for sx in (-1, 1):
        b.append(limb((sx * 0.72, by + 0.5, 0.3), (sx * 0.72, by + 0.95, 0.3), 0.025, 0.025, TRIM, verts=6))
        b.append(limb((sx * 0.72, by + 0.5, -0.62), (sx * 0.72, by + 0.95, -0.62), 0.025, 0.025, TRIM, verts=6))
        b.append(limb((sx * 0.72, by + 0.95, 0.3), (sx * 0.72, by + 0.95, -0.62), 0.025, 0.025, TRIM, verts=6))
    for sx in (-0.35, 0.35):
        b.append(cyl(0.08, 0.5, (sx, by + 0.6, -0.65), STEEL_D, verts=8))                     # exhausts
    out = [join('KLU_body', b, origin=(0, by, 0))]
    tu = [cyl(0.32, 0.26, (0, by + 0.62, 0.3), DARK, verts=12, bevel=0.02), cyl(0.38, 0.06, (0, by + 0.52, 0.3), TRIM, verts=14)]
    for i in range(6):
        a = i / 6 * math.tau
        tu.append(cyl(0.05, 0.16, (math.sin(a) * 0.28, by + 0.76, 0.3 + math.cos(a) * 0.28), EYE_VIOLET, verts=6))
    out.append(join('KLU_turret', tu, origin=(0, by + 0.6, 0.3)))
    hip = (0.55, by - 0.5, 0)
    out.append(join('KLU_leg', [box((0.36, 0.8, 0.44), (0.55, by - 0.9, 0), DARK, bevel=0.06),
                                ball(0.22, (0.55, by - 0.5, 0), STEEL_D),
                                box((0.5, 0.22, 0.86), (0.55, by - 1.6, 0.1), PAINT, bevel=0.06),
                                box((0.52, 0.06, 0.88), (0.55, by - 1.7, 0.1), HAZK)], origin=hip))
    sh = (0.9, by + 0.1, 0.2)
    arm = [box((0.26, 0.26, 0.9), (0.9, by + 0.1, 0.6), DARK, bevel=0.04),
           cyl(0.16, 0.3, (0.9, by + 0.1, 0.2), STEEL_D, axis='x', verts=10)]
    for sy in (-1, 1):
        arm.append(box((0.12, 0.12, 0.4), (0.9, by + 0.1 + sy * 0.12, 1.15), PAINT, bevel=0.03, r=rot3(sy * 0.3, 0, 0)))
        arm.append(box((0.13, 0.13, 0.18), (0.9, by + 0.1 + sy * 0.2, 1.32), HAZ, r=rot3(-sy * 0.5, 0, 0)))
    out.append(join('KLU_arm', arm, origin=sh))
    return out


def make_turret():
    out = []
    base = [cyl(0.62, 0.36, (0, 0.18, 0), DARK2, verts=12, r2=0.5, bevel=0.03), cyl(0.7, 0.06, (0, 0.03, 0), HAZK, verts=12)]
    for i in range(8):
        a = i / 8 * math.tau
        base.append(box((0.14, 0.07, 0.2), (math.sin(a) * 0.66, 0.05, math.cos(a) * 0.66), HAZ, r=rot3(0, a, 0)))
    out.append(join('KLT_base', base, origin=(0, 0, 0)))
    hd = [ball(0.42, (0, 0.6, 0), SHELL, scale=(1, 0.8, 1), seg=16, rings=10), cyl(0.44, 0.08, (0, 0.5, 0), DARK, verts=16)]
    for k in range(3):
        y = 0.5 + k * 0.13
        hd.append(cyl(0.055, 0.7, ((k - 1) * 0.1, y, 0.55), DARK, verts=8, axis='z'))
        hd.append(cyl(0.07, 0.08, ((k - 1) * 0.1, y, 0.9), GUNM, verts=8, axis='z'))
    hd.append(box((0.5, 0.42, 0.3), (0, 0.62, 0.32), DARK2, bevel=0.05))
    hd.append(box((0.3, 0.1, 0.04), (0.0, 0.8, 0.47), EYE_AMBER))
    hd.append(cyl(0.012, 0.4, (0.25, 1.05, -0.1), DARK, verts=5))

    out.append(join('KLT_head', hd, origin=(0, 0.6, 0)))
    return out


def make_boss():
    """THE WARDEN CORE: a glowing core in three rotating armour rings on six spider legs, with armour panels
    that close over the core between attacks."""
    out = []
    by = 2.6
    c = [ball(0.8, (0, by, 0), EYE_MAGENTA, scale=(1, 1.45, 1), seg=20, rings=14)]
    out.append(join('KLB_core', c, origin=(0, by, 0)))
    fr = [cyl(1.0, 0.5, (0, by - 1.0, 0), DARK, verts=16, r2=0.7, bevel=0.03), torus(1.05, 0.08, (0, by - 0.78, 0), SHELL, maj=32)]
    for i in range(6):
        a = i / 6 * math.tau + 0.3
        fr.append(box((0.3, 0.3, 0.5), (math.sin(a) * 0.9, by - 0.4, math.cos(a) * 0.9), DARK2, bevel=0.05, r=rot3(0, a, 0)))
        fr.append(box((0.08, 0.08, 0.06), (math.sin(a) * 1.05, by - 0.4, math.cos(a) * 1.05), EYE_CYAN, r=rot3(0, a, 0)))
    out.append(join('KLB_frame', fr, origin=(0, by, 0)))
    for i in range(3):
        R = 1.5 + i * 0.25
        rr = [torus(R, 0.09, (0, by, 0), EYE_CYAN if i == 1 else SHELL, maj=40, mn=6)]
        n = 8 + i * 2
        for k in range(n):
            a = k / n * math.tau
            rr.append(box((0.34, 0.26, 0.22), (math.sin(a) * R, by, math.cos(a) * R), SHELL if i != 1 else DARK2, bevel=0.04, r=rot3(0, a, 0)))
            if k % 2 == 0:
                rr.append(box((0.08, 0.1, 0.05), (math.sin(a) * (R + 0.12), by, math.cos(a) * (R + 0.12)), EYE_MAGENTA, r=rot3(0, a, 0)))
        out.append(join(f'KLB_ring{i}', rr, origin=(0, by, 0)))
    # one armour panel: a curved petal over the core, hinged at the core's centre
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1.12)
    p = active()
    bm = bmesh.new(); bm.from_mesh(p.data)
    kill = [v for v in bm.verts if not (abs(math.atan2(v.co.x, -v.co.y)) < 0.5 and -0.75 < v.co.z / 1.12 < 0.75)]
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.to_mesh(p.data); bm.free()
    md = p.modifiers.new('T', 'SOLIDIFY'); md.thickness = 0.1
    finish(p, SHELL, smooth=True)
    p.location = B(0, by, 0); apply_all(p)
    out.append(join('KLB_panel', [p, box((0.3, 0.06, 0.05), (0, by + 0.5, 1.18), EYE_CYAN)], origin=(0, by, 0)))
    hip = (0, by - 0.3, 0.9)
    out.append(join('KLB_leg', [box((0.26, 0.26, 1.6), (0, by + 0.1, 1.65), DARK, bevel=0.05, r=rot3(-0.6, 0, 0)),
                                ball(0.2, (0, by + 0.55, 2.35), SHELL),
                                limb((0, by + 0.55, 2.35), (0, 0.0, 2.6), 0.14, 0.04, SHELL, verts=8),
                                box((0.12, 0.3, 0.12), (0, by - 0.1, 2.5), EYE_CYAN)], origin=hip))
    return out


# ============================================================ props and wall dressing (origin on the floor, centred)
def make_props():
    out = []
    # docks: a slatted cargo crate (2 cells -> 1.7 m) and a small box
    for name, s, h in (('KLX_crate', 1.7, 1.0), ('KLX_crateTall', 1.7, 1.8), ('KLX_box', 1.1, 0.8)):
        p = [box((s - 0.08, h - 0.04, s - 0.08), (0, h / 2, 0), WOOD, bevel=0.02)]
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.append(box((0.1, h, 0.1), (sx * (s / 2 - 0.05), h / 2, sz * (s / 2 - 0.05)), WOOD_D))
        for yy in (0.08, h - 0.08):
            for k in range(4):
                a = k * math.pi / 2
                p.append(box((s, 0.08, 0.06), (math.sin(a) * (s / 2 - 0.01), yy, math.cos(a) * (s / 2 - 0.01)), WOOD_D, r=rot3(0, a, 0)))
        p.append(box((s * 0.5, 0.2, 0.01), (0, h * 0.55, s / 2 + 0.001), HAZ))
        out.append(join(name, p))
    # drums
    for name, m in (('KLX_drumRed', RED), ('KLX_drumBlue', BLUE)):
        p = [cyl(0.55, 1.1, (0, 0.55, 0), m, verts=16), torus(0.52, 0.04, (0, 1.1, 0), STEEL_D, maj=16, mn=4),
             torus(0.56, 0.035, (0, 0.38, 0), STEEL_D, maj=16, mn=4), torus(0.56, 0.035, (0, 0.76, 0), STEEL_D, maj=16, mn=4),
             cyl(0.57, 0.14, (0, 0.6, 0), BRASS if m is RED else TILE, verts=16), cyl(0.07, 0.04, (0.25, 1.12, 0.1), STEEL_D, verts=8)]
        out.append(join(name, p))
    # console with a glowing screen
    p = [box((1.7, 1.2, 1.3), (0, 0.6, 0), STEEL, bevel=0.04), box((1.5, 0.35, 0.9), (0, 1.25, -0.1), STEEL_D, bevel=0.03, r=rot3(-0.35, 0, 0)),
         box((1.2, 0.3, 0.02), (0, 1.28, 0.33), SCREEN, r=rot3(-0.35, 0, 0)), box((1.6, 0.06, 0.04), (0, 0.9, 0.66), HAZ)]
    for k in range(5):
        p.append(box((0.1, 0.05, 0.06), (-0.5 + k * 0.25, 1.05, 0.6), LED_G if k % 2 else LED_A))
    out.append(join('KLX_console', p))
    # long: a shipping container segment 6 x 2.5 x 2 (docks), a server rack row (servers), a bench run (transit)
    for name, m in (('KLX_containerA', CONT_A), ('KLX_containerB', CONT_B)):
        p = [box((5.8, 2.4, 1.8), (0, 1.2, 0), m, bevel=0.03)]
        for k in range(15):
            p.append(box((0.08, 2.3, 1.84), (-2.65 + k * 0.38, 1.2, 0), m))      # corrugation ribs
        for sx in (-1, 1):
            for yy in (0.05, 2.35):
                p.append(box((0.2, 0.12, 1.86), (sx * 2.85, yy, 0), STEEL_D))
            p.append(box((0.04, 2.3, 0.06), (sx * 2.88, 1.2, 0.3), STEEL_D))
        p.append(box((2.0, 0.5, 0.01), (0.6, 1.6, 0.905), TILE))
        out.append(join(name, p))
    p = [box((5.8, 2.4, 1.6), (0, 1.2, 0), STEEL_D, bevel=0.03)]
    for k in range(6):
        x = -2.4 + k * 0.96
        p.append(box((0.86, 2.2, 0.02), (x, 1.2, 0.81), DARK))
        for j in range(10):
            p.append(box((0.6, 0.03, 0.01), (x, 0.3 + j * 0.2, 0.825), LED_G if (j + k) % 3 else LED_A))
    p.append(box((5.9, 0.1, 1.7), (0, 2.42, 0), EYE_CYAN))
    out.append(join('KLX_rackRow', p))
    p = [box((5.6, 0.12, 0.6), (0, 0.5, 0), SEAT, bevel=0.03), box((5.6, 0.6, 0.1), (0, 0.85, -0.28), SEAT, bevel=0.03)]
    for k in range(5):
        p.append(box((0.08, 0.5, 0.5), (-2.6 + k * 1.3, 0.25, 0), STEEL))
    p += [box((5.8, 1.4, 0.4), (0, 0.7, -0.75), STEEL_D, bevel=0.03), box((5.4, 0.5, 0.02), (0, 1.1, -0.54), SCREEN_P)]
    out.append(join('KLX_benchRow', p))
    # servers: a single rack (crate stand-in), transit: a ticket kiosk (crate stand-in)
    p = [box((1.5, 1.8, 1.2), (0, 0.9, 0), STEEL_D, bevel=0.03), box((1.3, 1.6, 0.02), (0, 0.9, 0.61), DARK)]
    for j in range(8):
        p.append(box((1.0, 0.03, 0.01), (0, 0.3 + j * 0.18, 0.625), LED_G if j % 3 else LED_A))
    out.append(join('KLX_rack', p))
    p = [box((1.4, 1.7, 1.0), (0, 0.85, 0), TILE, bevel=0.05), box((1.0, 0.6, 0.02), (0, 1.15, 0.51), SCREEN_P),
         box((1.42, 0.2, 1.02), (0, 1.62, 0), SEAT), box((0.3, 0.06, 0.06), (0, 0.7, 0.52), STEEL_D)]
    out.append(join('KLX_kiosk', p))
    # cargo cage (docks box stand-in)
    p = [box((1.0, 0.06, 1.0), (0, 0.03, 0), STEEL_D)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(box((0.06, 0.8, 0.06), (sx * 0.47, 0.4, sz * 0.47), STEEL_D))
    for k in range(5):
        for a in range(4):
            ang = a * math.pi / 2
            p.append(box((0.02, 0.76, 0.02), (math.sin(ang) * 0.47 + math.cos(ang) * (-0.36 + k * 0.18), 0.4, math.cos(ang) * 0.47 - math.sin(ang) * (-0.36 + k * 0.18)), STEEL))
    p.append(box((0.8, 0.5, 0.8), (0, 0.3, 0), BLUE, bevel=0.03))
    out.append(join('KLX_cage', p))
    # ---- wall dressing (against a wall whose face is at z = 0, facing +z; 2 m wide = one cell)
    p = []
    for k, (yy, r, m) in enumerate(((2.4, 0.12, PIPE), (2.1, 0.08, PIPE_B), (0.5, 0.1, PIPE))):
        p.append(cyl(r, 2.0, (0, yy, r + 0.02), m, axis='x', verts=10))
        p.append(box((0.08, r * 2.6, r * 2.6), (0.7, yy, r + 0.02), STEEL_D))
    p.append(box((0.08, 2.2, 0.1), (-0.6, 1.3, 0.06), STEEL_D))
    out.append(join('KLW_pipes', p))
    p = [box((1.6, 0.9, 0.08), (0, 1.6, 0.04), STEEL_D, bevel=0.02)]
    for j in range(6):
        p.append(box((1.4, 0.05, 0.05), (0, 1.25 + j * 0.14, 0.08), DARK, r=rot3(0.5, 0, 0)))
    out.append(join('KLW_vent', p))
    p = []
    for k in range(3):
        x = -0.62 + k * 0.62
        p += [box((0.58, 1.9, 0.4), (x, 0.95, 0.2), CONT_A if k != 1 else STEEL, bevel=0.02),
              box((0.04, 0.2, 0.02), (x + 0.2, 1.1, 0.41), STEEL_D)]
        for j in range(3):
            p.append(box((0.4, 0.02, 0.01), (x, 1.6 + j * 0.06, 0.405), DARK))
    out.append(join('KLW_lockers', p))
    p = [box((1.4, 0.85, 0.08), (0, 1.9, 0.05), DARK, bevel=0.02), box((1.25, 0.7, 0.02), (0, 1.9, 0.1), SCREEN),
         box((0.06, 0.6, 0.06), (0, 2.5, 0.05), STEEL_D)]
    out.append(join('KLW_screen', p))
    p = [box((2.0, 0.08, 0.08), (0, 2.6, 0.06), CABLE)]
    for k in range(5):
        x = -0.8 + k * 0.4
        p.append(limb((x, 2.6, 0.08), (x + 0.2, 1.9 - (k % 2) * 0.3, 0.12), 0.025, 0.025, CABLE, verts=5))
        p.append(limb((x + 0.2, 1.9 - (k % 2) * 0.3, 0.12), (x + 0.4, 2.6, 0.08), 0.025, 0.025, CABLE, verts=5))
    out.append(join('KLW_cables', p))
    p = [box((0.24, 0.16, 0.16), (0, 2.75, 0.1), STEEL_D), cyl(0.1, 0.16, (0, 2.9, 0.12), BEACON, verts=10), torus(0.1, 0.015, (0, 2.82, 0.12), STEEL_D, maj=12, mn=4)]
    out.append(join('KLW_beacon', p))
    p = [box((2.0, 1.4, 0.16), (0, 1.75, 0.08), STEEL_D, bevel=0.02)]
    for sx in (-1, 0, 1):
        p.append(box((0.08, 1.2, 0.12), (sx * 0.66, 1.75, 0.12), STEEL))
    p.append(box((1.9, 0.08, 0.12), (0, 1.1, 0.14), HAZ))
    out.append(join('KLW_window', p))     # the game puts a painted view behind the frame
    p = [cyl(0.32, 0.12, (0, 0.06, 0), STEEL_D, verts=12), cyl(0.24, 0.04, (0, 0.13, 0), DARK, verts=12)]
    for k in range(6):
        a = k / 6 * math.tau
        p.append(box((0.4, 0.03, 0.04), (0, 0.15, 0), STEEL, r=rot3(0, a, 0)))
    out.append(join('KLX_steamVent', p))
    return out


# ============================================================ 0.5.0: walls, pillars, door frames, lift pad, busier props
def bolts(xs, y, z, r=0.03, m=None):
    return [cyl(r, 0.03, (x, y, z), m or STEEL_W, axis='z', verts=6, smooth=False) for x in xs]


def hazard_band(w, h, loc, depth=0.02, n=None):
    """Yellow plate with dark diagonal stripes, facing +z."""
    x0, y0, z0 = loc
    p = [box((w, h, depth), loc, HAZ)]
    n = n or max(2, int(w / 0.22))
    for k in range(n):
        x = x0 - w / 2 + (k + 0.5) * w / n
        p.append(box((w / n * 0.45, h * 1.32, 0.01), (x, y0, z0 + depth / 2 + 0.004), HAZK, r=rot3(0, 0, 0.7)))
    return p


def gauge(loc, r=0.09):
    x, y, z = loc
    return [cyl(r + 0.015, 0.04, (x, y, z), STEEL_D, axis='z', verts=14), cyl(r, 0.012, (x, y, z + 0.025), GAUGE, axis='z', verts=14),
            box((0.012, r * 0.85, 0.008), (x + r * 0.2, y + r * 0.25, z + 0.035), NEEDLE, r=rot3(0, 0, -0.7))]


def make_dressing():
    out = []
    # ---- every tall wall face: kick plate, seams, a ledge and conduit (2 m = one cell, face at z = 0)
    p = [box((2.0, 0.3, 0.07), (0, 0.15, 0.035), STEEL_D, bevel=0.01)]
    p += bolts([-0.75, -0.25, 0.25, 0.75], 0.15, 0.075)
    p += [box((0.07, 2.5, 0.05), (-0.98, 1.55, 0.025), DARK2), box((2.0, 0.08, 0.12), (0, 2.35, 0.06), STEEL, bevel=0.01),
          cyl(0.03, 2.0, (0, 0.48, 0.05), CABLE, axis='x', verts=6), box((0.06, 0.08, 0.08), (0.6, 0.48, 0.04), STEEL_D),
          box((0.06, 0.08, 0.08), (-0.4, 0.48, 0.04), STEEL_D)]
    out.append(join('KLW_trim', p))
    # ---- wall air conditioner with a fan
    p = [box((1.15, 0.8, 0.5), (0, 1.95, 0.25), STEEL_W, bevel=0.03), box((1.0, 0.05, 0.3), (0, 1.52, 0.28), STEEL_D)]
    p += [torus(0.28, 0.025, (-0.18, 1.95, 0.51), STEEL_D, axis='z', maj=20, mn=5), cyl(0.27, 0.01, (-0.18, 1.95, 0.49), DARK, axis='z', verts=20),
          cyl(0.06, 0.05, (-0.18, 1.95, 0.52), STEEL, axis='z', verts=8)]
    for k in range(5):
        a = k / 5 * math.tau
        p.append(box((0.07, 0.22, 0.015), (-0.18 + math.sin(a) * 0.13, 1.95 + math.cos(a) * 0.13, 0.515), STEEL, r=rot3(0.3, 0, -a)))
    for k in range(4):
        p.append(box((0.02, 0.56, 0.03), (-0.18 - 0.21 + k * 0.14, 1.95, 0.535), STEEL_D))
    for j in range(5):
        p.append(box((0.3, 0.025, 0.05), (0.35, 1.72 + j * 0.11, 0.51), DARK, r=rot3(0.5, 0, 0)))
    p += [cyl(0.025, 1.5, (0.5, 0.8, 0.08), PIPE, verts=6), box((0.1, 0.06, 0.1), (0.5, 1.55, 0.08), STEEL_D)]
    out.append(join('KLW_ac', p))
    # ---- electrical panel with gauges and a conduit to the floor
    p = [box((0.85, 1.05, 0.22), (0, 1.5, 0.11), STEEL_D, bevel=0.02), box((0.75, 0.95, 0.02), (0, 1.5, 0.225), STEEL_W)]
    for gx in (-0.22, 0.0, 0.22):
        p += gauge((gx, 1.78, 0.24))
    for k in range(4):
        p.append(box((0.05, 0.1, 0.04), (-0.24 + k * 0.16, 1.45, 0.25), RUBBER))
    p += [cyl(0.04, 0.05, (0.25, 1.2, 0.25), RED, axis='z', verts=10), cyl(0.04, 0.05, (0.1, 1.2, 0.25), LED_G, axis='z', verts=10)]
    p += hazard_band(0.5, 0.08, (-0.1, 1.15, 0.24), n=4)
    p += [cyl(0.045, 0.98, (-0.25, 0.49, 0.08), STEEL, verts=8), cyl(0.045, 0.98, (0.25, 0.49, 0.08), CABLE, verts=8)]
    out.append(join('KLW_panel', p))
    # ---- pillar dressing (centre of a 2 m cell, 3.2 m tall: the game scales it to the zone's wall height)
    H = 3.2
    p = [box((2.08, 0.22, 2.08), (0, 0.11, 0), STEEL_D, bevel=0.02), box((2.06, 0.14, 2.06), (0, H - 0.07, 0), STEEL_D, bevel=0.02)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(box((0.16, H - 0.3, 0.16), (sx * 0.98, H / 2, sz * 0.98), STEEL_W, bevel=0.015))
    for a in range(4):
        ang = a * math.pi / 2
        band = hazard_band(1.7, 0.36, (0, 0.5, 1.01), n=7)
        for o in band:
            o.matrix_world = Matrix.Rotation(ang, 4, 'Z') @ o.matrix_world
            apply_all(o)
        p += band
        for yy in (1.4, 2.6):
            for b in bolts([-0.6, 0.6], yy, 1.01, r=0.035):
                b.matrix_world = Matrix.Rotation(ang, 4, 'Z') @ b.matrix_world
                apply_all(b)
                p.append(b)
    out.append(join('KLW_pillar', p))
    # ---- door frame (around a 2 m door, 3.2 m tall; the door itself sinks into the floor)
    p = []
    for sx in (-1, 1):
        p += [box((0.3, H, 0.7), (sx * 1.15, H / 2, 0), STEEL_D, bevel=0.02), box((0.08, H - 0.4, 0.08), (sx * 1.04, H / 2, 0.36), STEEL_W),
              cyl(0.06, 1.4, (sx * 1.2, 1.2, 0.38), STEEL, verts=8), cyl(0.035, 1.0, (sx * 1.2, 2.2, 0.38), GAUGE, verts=8)]
        p += hazard_band(0.24, 2.4, (sx * 1.15, 1.25, 0.36), n=8)
    p += [box((2.6, 0.4, 0.7), (0, H - 0.2, 0), STEEL_D, bevel=0.02)]
    p += hazard_band(2.0, 0.22, (0, H - 0.2, 0.36), n=9)
    out.append(join('KLD_frame', p))
    # ---- lift pad (radius 1.6)
    p = [cyl(1.68, 0.1, (0, 0.05, 0), STEEL_D, verts=40), cyl(1.48, 0.04, (0, 0.11, 0), STEEL_W, verts=40),
         torus(1.25, 0.05, (0, 0.13, 0), HAZ, maj=40, mn=6), cyl(0.5, 0.03, (0, 0.13, 0), DARK2, verts=24)]
    for k in range(20):
        a = k / 20 * math.tau
        p.append(cyl(0.04, 0.04, (math.sin(a) * 1.58, 0.11, math.cos(a) * 1.58), STEEL, verts=6, smooth=False))
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        p.append(box((0.3, 0.35, 0.22), (math.sin(a) * 1.72, 0.17, math.cos(a) * 1.72), STEEL_D, bevel=0.02, r=rot3(0, a, 0)))
        p.append(box((0.22, 0.04, 0.02), (math.sin(a) * 1.84, 0.26, math.cos(a) * 1.84), LED_A, r=rot3(0, a, 0)))
    for k in range(8):
        a = k / 8 * math.tau
        p.append(box((0.06, 0.02, 0.6), (math.sin(a) * 0.85, 0.135, math.cos(a) * 0.85), DARK, r=rot3(0, a, 0)))
    out.append(join('KLX_liftPad', p))
    # ---- floor condenser unit (a 'box' prop, ~1.1 m)
    p = [box((1.0, 0.85, 1.0), (0, 0.47, 0), STEEL_W, bevel=0.03)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(box((0.12, 0.06, 0.12), (sx * 0.42, 0.03, sz * 0.42), RUBBER))
    p += [torus(0.36, 0.03, (0, 0.92, 0), STEEL_D, maj=24, mn=5), cyl(0.35, 0.02, (0, 0.9, 0), DARK, verts=24), cyl(0.07, 0.05, (0, 0.93, 0), STEEL, verts=8)]
    for k in range(4):
        a = k / 4 * math.tau
        p.append(box((0.1, 0.015, 0.26), (math.sin(a) * 0.15, 0.925, math.cos(a) * 0.15), STEEL, r=rot3(0.3, a, 0)))
    for j in range(6):
        p.append(box((0.8, 0.03, 0.03), (0, 0.18 + j * 0.1, 0.51), DARK))
    p += hazard_band(0.4, 0.08, (0.2, 0.8, 0.51), n=3)
    out.append(join('KLX_condenser', p))
    # ---- console with dials, switches and a keyboard (alternate console)
    p = [box((1.7, 1.1, 1.2), (0, 0.55, 0), STEEL_W, bevel=0.04), box((1.6, 0.5, 0.6), (0, 1.3, -0.3), STEEL_D, bevel=0.03),
         box((1.5, 0.08, 0.5), (0, 1.12, 0.32), STEEL_D, bevel=0.02, r=rot3(0.25, 0, 0))]
    for gx in (-0.55, -0.2, 0.2, 0.55):
        p += gauge((gx, 1.36, 0.01), r=0.11)
    for k in range(10):
        p.append(box((0.1, 0.03, 0.08), (-0.6 + k * 0.133, 1.17, 0.3), RUBBER, r=rot3(0.25, 0, 0)))
    for k in range(6):
        p.append(box((0.04, 0.08, 0.04), (-0.5 + k * 0.2, 1.17, 0.48), LED_A if k % 3 == 0 else STEEL, r=rot3(0.25, 0, 0)))
    p += hazard_band(1.6, 0.1, (0, 0.95, 0.61), n=10)
    p += [box((0.5, 0.6, 0.02), (-0.4, 0.45, 0.605), DARK2), box((0.5, 0.6, 0.02), (0.4, 0.45, 0.605), DARK2)]
    out.append(join('KLX_consoleB', p))
    return out


# ============================================================ export
def export(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    path = os.path.join(MODELS, name)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_materials='EXPORT', export_normals=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print(f'{name}: {len(objs)} objects, {tris} triangles, {os.path.getsize(path) // 1024} KB')


def render_groups(groups):
    os.makedirs(RENDERS, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    if scene.render.engine == 'CYCLES':
        scene.cycles.samples = 16; scene.cycles.device = 'CPU'
    scene.render.resolution_x = 560; scene.render.resolution_y = 560
    world = bpy.data.worlds.new('W'); scene.world = world
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.3, 0.32, 0.36, 1)
    sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 3.0
    so = bpy.data.objects.new('Sun', sun); scene.collection.objects.link(so); so.rotation_euler = (0.7, 0.2, -0.5)
    cam = bpy.data.cameras.new('Cam'); co = bpy.data.objects.new('Cam', cam); scene.collection.objects.link(co); scene.camera = co
    allo = [o for g in groups.values() for o in g]
    for name, objs in groups.items():
        for o in allo:
            o.hide_render = o not in objs
        mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
        for o in objs:
            for v in o.data.vertices:
                w = o.matrix_world @ v.co
                mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
        c = (mn + mx) / 2; r = (mx - mn).length / 2
        co.location = c + Vector((r * 1.2, -r * 1.9, r * 0.9))
        co.rotation_euler = (c - co.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(RENDERS, name + '.png')
        bpy.ops.render.render(write_still=True)



# ============================================================ 0.10.0: the ten heavy weapons, same frame as the carbine
# (grip at the origin, barrel along +z, y up). The game swaps them into the courier's hand (HVY_<id>).
HOT = mat('HotGlow', 0x7fe8ff, 2.2)
def make_weapons():
    out = []
    grip = lambda z=0.02: box((0.06, 0.16, 0.07), (0, -0.1, z), GLOVE, r=rot3(-0.25, 0, 0))
    # scattergun: pump shotgun, twin barrels, wooden pump
    out.append(join('HVY_scatter', [
        box((0.09, 0.12, 0.3), (0, 0, 0.08), GUNM, bevel=0.015), grip(),
        box((0.07, 0.11, 0.22), (0, -0.02, -0.17), WOOD_D, bevel=0.02, r=rot3(0.18, 0, 0)),
        cyl(0.03, 0.5, (-0.03, 0.03, 0.46), STEEL_W, axis='z', verts=10), cyl(0.03, 0.5, (0.03, 0.03, 0.46), STEEL_W, axis='z', verts=10),
        cyl(0.045, 0.16, (0, -0.04, 0.4), WOOD_D, axis='z', verts=10),
        box((0.1, 0.02, 0.03), (0, 0.035, 0.7), GUNM), box((0.02, 0.03, 0.2), (0, 0.075, 0.12), SIGHT)]))
    # plasma cutter: blocky torch, hazard band, glowing nozzle, hose under the grip
    out.append(join('HVY_cutter', [
        box((0.12, 0.14, 0.34), (0, 0.01, 0.12), GUNM, bevel=0.02), grip(0.0),
        box((0.125, 0.06, 0.08), (0, 0.02, 0.2), HAZ),
        cyl(0.055, 0.12, (0, 0.02, 0.35), STEEL_W, axis='z', verts=12), cyl(0.04, 0.08, (0, 0.02, 0.44), BRASS, axis='z', verts=12, r2=0.028),
        cyl(0.022, 0.04, (0, 0.02, 0.49), HOT, axis='z', verts=10),
        limb((0, -0.18, -0.0), (0, -0.3, -0.18), 0.022, 0.022, CABLE), limb((0, -0.12, 0.12), (0, -0.2, 0.0), 0.02, 0.022, CABLE),
        box((0.1, 0.06, 0.06), (0, 0.11, 0.1), STEEL_D)]))
    # tether blade: hilt in the fist, straight blade, coiled cable from the pommel
    tb = [cyl(0.03, 0.16, (0, 0, 0.0), GLOVE, axis='z', verts=8), box((0.16, 0.04, 0.04), (0, 0, 0.1), BRASS, bevel=0.01),
          box((0.012, 0.075, 0.68), (0, 0, 0.46), METAL, bevel=0.004), box((0.006, 0.02, 0.64), (0, 0.035, 0.45), HOT),
          cyl(0.026, 0.04, (0, 0, -0.1), BRASS, axis='z', verts=8)]
    for i in range(5):
        tb.append(torus(0.04, 0.008, (0, -0.02 - i * 0.02, -0.16 - i * 0.03), CABLE, axis='z', maj=12, mn=5))
    out.append(join('HVY_blade', tb))
    # EMP launcher: stubby grenade launcher with a drum and blue cells
    out.append(join('HVY_emp', [
        box((0.1, 0.12, 0.22), (0, 0, 0.06), GUNM, bevel=0.02), grip(),
        cyl(0.09, 0.12, (0, -0.02, 0.16), STEEL_D, axis='z', verts=12), cyl(0.06, 0.3, (0, 0.03, 0.32), GUNM, axis='z', verts=12),
        cyl(0.045, 0.02, (0, 0.03, 0.475), HOT, axis='z', verts=12),
        box((0.03, 0.03, 0.06), (0.07, -0.02, 0.16), HOT), box((0.03, 0.03, 0.06), (-0.07, -0.02, 0.16), HOT),
        box((0.08, 0.08, 0.16), (0, -0.01, -0.14), GUNM, bevel=0.02)]))
    # arc caster: chunky gun, glass coil, three prongs
    ac = [box((0.12, 0.14, 0.32), (0, 0.01, 0.1), GUNM, bevel=0.02), grip(),
          box((0.125, 0.05, 0.07), (0, 0.04, 0.0), HAZ),
          cyl(0.05, 0.16, (0, 0.03, 0.28), HOT, axis='z', verts=12), cyl(0.07, 0.04, (0, 0.03, 0.38), STEEL_W, axis='z', verts=12)]
    for a in (0, 2.094, 4.189):
        ac.append(box((0.02, 0.02, 0.12), (math.cos(a) * 0.05, 0.03 + math.sin(a) * 0.05, 0.45), METAL))
    ac.append(box((0.08, 0.08, 0.14), (0, -0.01, -0.13), GUNM, bevel=0.02))
    out.append(join('HVY_arc', ac))
    # line rifle: long marksman rifle with a scope
    out.append(join('HVY_line', [
        box((0.07, 0.1, 0.5), (0, 0, 0.14), GUNM, bevel=0.012), grip(),
        box((0.06, 0.1, 0.24), (0, -0.02, -0.2), GUNM, bevel=0.02, r=rot3(0.12, 0, 0)),
        cyl(0.02, 0.44, (0, 0.02, 0.6), STEEL_W, axis='z', verts=8), cyl(0.032, 0.08, (0, 0.02, 0.84), GUNM, axis='z', verts=8),
        cyl(0.03, 0.22, (0, 0.1, 0.14), STEEL_D, axis='z', verts=10), cyl(0.028, 0.012, (0, 0.1, 0.255), SIGHT, axis='z', verts=10),
        box((0.05, 0.1, 0.06), (0, -0.1, 0.22), GUNM)]))
    # twin sidearms: two pistols side by side
    tw = []
    for sx in (-0.09, 0.09):
        tw += [box((0.05, 0.07, 0.26), (sx, 0.01, 0.1), STEEL_W, bevel=0.01), box((0.045, 0.13, 0.06), (sx, -0.07, 0.0), GLOVE, r=rot3(-0.2, 0, 0)),
               box((0.046, 0.03, 0.05), (sx, -0.13, -0.02), BRASS), box((0.01, 0.015, 0.08), (sx, 0.05, 0.12), SIGHT)]
    out.append(join('HVY_twin', tw))
    # cable launcher: short wide tube on a pistol frame, hazard stripes
    out.append(join('HVY_cable', [
        box((0.08, 0.1, 0.18), (0, -0.01, 0.04), GUNM, bevel=0.015), grip(),
        cyl(0.075, 0.38, (0, 0.05, 0.22), STEEL_W, axis='z', verts=14), cyl(0.085, 0.05, (0, 0.05, 0.41), GUNM, axis='z', verts=14),
        cyl(0.077, 0.06, (0, 0.05, 0.12), HAZ, axis='z', verts=14), cyl(0.05, 0.02, (0, 0.05, 0.43), LED_A, axis='z', verts=12)]))
    # grapple: pistol with a barrel spool and a three-claw hook on the front
    gp = [box((0.08, 0.11, 0.26), (0, 0, 0.08), GUNM, bevel=0.015), grip(),
          cyl(0.06, 0.08, (0, 0.0, 0.1), BRASS, axis='x', verts=12), cyl(0.025, 0.2, (0, 0.02, 0.3), STEEL_W, axis='z', verts=8),
          cyl(0.03, 0.06, (0, 0.02, 0.42), METAL, axis='z', verts=8)]
    for a in (0, 2.094, 4.189):
        gp.append(limb((0, 0.02, 0.44), (math.cos(a) * 0.07, 0.02 + math.sin(a) * 0.07, 0.52), 0.012, 0.008, METAL, verts=6))
    out.append(join('HVY_grapple', gp))
    # mine dispenser: a gauntlet magazine holding three discs
    mn = [box((0.1, 0.12, 0.3), (0, 0, 0.08), GUNM, bevel=0.02), grip()]
    for i in range(3):
        mn += [cyl(0.07, 0.035, (0, 0.1 + i * 0.04, 0.1), STEEL_D, verts=12), cyl(0.02, 0.012, (0, 0.12 + i * 0.04, 0.1), LED_A, verts=8)]
    mn.append(box((0.07, 0.07, 0.08), (0, 0.0, 0.27), HAZ))
    out.append(join('HVY_mines', mn))
    return out


cast = {'hero': make_hero(), 'crawler': make_crawler(), 'gull': make_gull(), 'picket': make_picket(),
        'hauler': make_hauler(), 'turret': make_turret(), 'boss': make_boss(), 'weapons': make_weapons()}
# spread them out for the renders only after export (export keeps the authored positions)
export('kl_cast.glb', [o for g in cast.values() for o in g])
if RENDER:
    render_groups(cast)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
props = make_props() + make_dressing()
export('kl_props.glb', props)
if RENDER:
    render_groups({o.name: [o] for o in props})
