import bpy, math, mathutils, sys
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services.humanservice import HumanService
prefs = bpy.context.preferences.addons["bl_ext.user_default.mpfb"].preferences
prefs.mpfb_user_data = "/tmp/mhassets"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
h = HumanService.create_human()
bpy.context.view_layer.objects.active = h; h.select_set(True)
bpy.ops.mpfb.create_v2_skin()
bpy.ops.mpfb.add_standard_rig()
for name in ("female_casualsuit01", "shoes01"):
    bpy.ops.mpfb.load_library_clothes(filepath="/tmp/mhassets/clothes/%s/%s.mhclo" % (name, name), object_type="Clothes", material_type="Clothes")
try:
    bpy.ops.mpfb.load_library_clothes(filepath="/tmp/mhassets/hair/bob01/bob01.mhclo", object_type="Hair", material_type="Hair")
    print("HAIR OK")
except Exception as e:
    print("HAIR FAIL", e)
a = [o for o in bpy.data.objects if o.type=='ARMATURE'][0]
bpy.context.view_layer.objects.active = a
bpy.ops.object.mode_set(mode='POSE')
LEG = (("upperleg01.L",-88,0,0),("upperleg01.R",-88,0,0),("upperleg02.L",-4,0,0),("upperleg02.R",-4,0,0),("lowerleg01.L",88,0,0),("lowerleg01.R",88,0,0),("foot.L",12,0,0),("foot.R",12,0,0),("upperarm01.L",-15,-62,0),("upperarm01.R",-15,-62,0),("lowerarm01.L",0,-38,0),("lowerarm01.R",0,-38,0))
for n, rx, ry, rz in LEG:
    pb = a.pose.bones.get(n)
    if pb:
        pb.rotation_mode='XYZ'
        pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.update()
meshes = [o for o in bpy.data.objects if o.type=='MESH']
for m in meshes:
    bpy.context.view_layer.objects.active = m; m.select_set(True)
    if m.data.shape_keys: bpy.ops.object.shape_key_remove(all=True)
    for mod in list(m.modifiers):
        if mod.type == 'ARMATURE': bpy.ops.object.modifier_apply(modifier=mod.name)
    m.select_set(False)
for o in list(bpy.data.objects):
    if o.type == 'ARMATURE': bpy.data.objects.remove(o, do_unlink=True)
for m in meshes:
    for slot in m.material_slots:
        slot.link = 'DATA'
for img in bpy.data.images:
    if img.size[0] > 512: img.scale(512, 512)
    if img.size[0] > 0:
        try: img.pack()
        except Exception as e: print("PACKFAIL", img.name, e)
for m in meshes:
    tri = sum(len(pl.vertices) - 2 for pl in m.data.polygons)
    if tri > 4000:
        bpy.context.view_layer.objects.active = m
        d = m.modifiers.new("dec", 'DECIMATE'); d.ratio = 0.35
        bpy.ops.object.modifier_apply(modifier=d.name)
print("POLYS AFTER", sum(sum(len(pl.vertices) - 2 for pl in m.data.polygons) for m in meshes))
bb = []
for m in meshes: bb += [m.matrix_world @ mathutils.Vector(c) for c in m.bound_box]
zs=[v.z for v in bb]; dz=min(zs)
for m in meshes: m.location.z -= dz
bpy.context.view_layer.update()
print("MESHES", [m.name for m in meshes], "POLYS", sum(len(m.data.polygons) for m in meshes))
bpy.ops.object.select_all(action='DESELECT')
for m in meshes: m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
one = bpy.context.view_layer.objects.active
for _m in meshes:
    _t = sum(len(pl.vertices) - 2 for pl in _m.data.polygons)
    if _t > 4000:
        bpy.context.view_layer.objects.active = _m
        _d = _m.modifiers.new('dec3', 'DECIMATE'); _d.ratio = 0.45
        bpy.ops.object.modifier_apply(modifier=_d.name)
bpy.context.view_layer.objects.active = one
COLORS = {"Human": (0.60, 0.38, 0.28, 1), "Human.bob01": (0.05, 0.03, 0.02, 1),
          "Human.female_casualsuit01": (0.05, 0.08, 0.14, 1), "Human.shoes01": (0.015, 0.015, 0.015, 1)}
for m in meshes:
    if not m.data.materials:
        mat = bpy.data.materials.new("mat_" + m.name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        col = COLORS.get(m.name, (0.5, 0.5, 0.5, 1))
        if bsdf:
            bsdf.inputs["Base Color"].default_value = col
            if "Roughness" in bsdf.inputs: bsdf.inputs["Roughness"].default_value = 0.7
        m.data.materials.append(mat)
    for slot in m.material_slots: slot.link = 'DATA'
print("MATS", [(m.name, [x.name for x in m.data.materials]) for m in meshes])
tri2 = sum(sum(len(pl.vertices) - 2 for pl in m.data.polygons) for m in meshes)
print("TRIS", tri2, "meshes", [m.name for m in meshes], "mats", [len(m.data.materials) for m in meshes])
bpy.ops.export_scene.gltf(filepath="/downloads/hf-safe/static/models/mpfb-agent.glb", export_format='GLB', use_selection=True, export_apply=True, export_image_format='JPEG')
print("EXPORTED")
