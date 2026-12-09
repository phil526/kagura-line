"""Bake the courier's ambient occlusion (where his own body shades him: under the arms, the pack and the scarf,
between the legs, in the jacket's folds) into his texture layout. recolour_courier.py reads it to place the
shadow tone. Needs Blender's Python (bpy).

Usage: python tools/rider3d/bake_ao.py   -> tools/rider3d/input/courier_ao.png
"""
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'assets', 'models', 'kl_courier.glb'))
ob = next(o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.polygons) > 1000)
img = bpy.data.images.new('ao', 1024, 1024)
mat = bpy.data.materials.new('bake'); mat.use_nodes = True
node = mat.node_tree.nodes.new('ShaderNodeTexImage'); node.image = img
mat.node_tree.nodes.active = node
ob.data.materials.clear(); ob.data.materials.append(mat)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.device = 'CPU'
w = bpy.data.worlds.new('W'); sc.world = w
size = max(ob.dimensions) * max(abs(s) for s in ob.matrix_world.to_scale()) if max(ob.dimensions) > 50 else max(ob.dimensions)
w.light_settings.distance = size * 0.16
print('height', size, 'ao reach', w.light_settings.distance)
for o in bpy.data.objects:
    o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
sc.render.bake.margin = 6
bpy.ops.object.bake(type='AO')
img.filepath_raw = os.path.join(HERE, 'input', 'courier_ao.png'); img.file_format = 'PNG'; img.save()
