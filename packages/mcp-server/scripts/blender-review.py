# Path-traced lookdev review in headless Blender (ADR-039), the Cycles counterpart of mesh-review.mjs: soft studio
# key, fill and rim lights, a shadow-catching floor, contact shadows and ambient occlusion from real light transport,
# AgX view transform, OpenImageDenoise. A dev tool driven by blender-review.mjs; RGblox's server never runs Blender.
#
#   blender --background --factory-startup --python scripts/blender-review.py -- <scene.json>
#
# scene.json: {"out", "cell", "samples", "views": [[yaw, pitch], ...], "background": "studio" | "night",
#   "objects": [{"file": "*.glb" | "*.obj", "maps": {"color", "normal", "roughness", "metalness", "emissive"?} |
#   "glow": {"texture", "color": [r, g, b], "strength"}, "instances": [{"r": 3x3, "t": [x, y, z]}]}]}
# Positions, rotations and views are in Roblox space (Y up, studs, front -Z); the files are Y-up (glTF, OBJ).
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) != 1:
    sys.exit("usage: blender --background --factory-startup --python blender-review.py -- <scene.json>")
scene_spec = json.load(open(argv[0]))

# Roblox (x, y, z) to Blender (x, -z, y), the same turn the glTF importer applies to Y-up files.
C = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))


def to_bl(v):
    return C @ Vector(v)


bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.render.engine = "CYCLES"
scn.cycles.device = "CPU"
scn.cycles.samples = int(scene_spec.get("samples", 64))
scn.cycles.use_denoising = True
scn.cycles.max_bounces = 6
scn.render.film_transparent = False
try:
    scn.view_settings.view_transform = "AgX"
    scn.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass
cell = int(scene_spec.get("cell", 512))
scn.render.resolution_x = cell
scn.render.resolution_y = cell
night = scene_spec.get("background") == "night"

world = bpy.data.worlds.new("review")
scn.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.012, 0.014, 0.022, 1) if night else (0.16, 0.17, 0.19, 1)
bg.inputs[1].default_value = 1.0


def image(path, non_color):
    img = bpy.data.images.load(os.path.abspath(path), check_existing=True)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    return img


def pbr_material(name, maps):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def tex(key, non_color):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = image(maps[key], non_color)
        return n

    color = tex("color", False)
    nt.links.new(color.outputs[0], bsdf.inputs["Base Color"])
    nt.links.new(tex("roughness", True).outputs[0], bsdf.inputs["Roughness"])
    nt.links.new(tex("metalness", True).outputs[0], bsdf.inputs["Metallic"])
    nm = nt.nodes.new("ShaderNodeNormalMap")  # Blender's tangent space is OpenGL (Y+), as Roblox's maps are
    nt.links.new(tex("normal", True).outputs[0], nm.inputs["Color"])
    nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])
    if maps.get("emissive"):
        # EmissiveMaskContent preview: the linear mask times the colour map, as the AF-MAT-01 handoff describes it
        # (EmissiveStrength and EmissiveTint stay Studio-side); a lookdev approximation, not Roblox's shader.
        mul = nt.nodes.new("ShaderNodeMixRGB")
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1
        nt.links.new(color.outputs[0], mul.inputs[1])
        nt.links.new(tex("emissive", True).outputs[0], mul.inputs[2])
        nt.links.new(mul.outputs[0], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = float(maps.get("emissive_strength", 4))
    return mat


def glow_material(name, glow):
    # Unlit additive band like a SpecialMesh with VertexColor above 1: the sheet's alpha mixes emission over clear.
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*glow["color"], 1)
    em.inputs["Strength"].default_value = float(glow.get("strength", 4))
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    if glow.get("texture"):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = image(glow["texture"], False)
        mul = nt.nodes.new("ShaderNodeMixRGB")
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1
        mul.inputs[1].default_value = (*glow["color"], 1)
        nt.links.new(t.outputs["Color"], mul.inputs[2])
        nt.links.new(mul.outputs[0], em.inputs["Color"])
        nt.links.new(t.outputs["Alpha"], mix.inputs[0])
    else:
        mix.inputs[0].default_value = 1
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return mat


def import_file(path):
    before = set(bpy.data.objects)
    if path.lower().endswith((".glb", ".gltf")):
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        bpy.ops.wm.obj_import(filepath=path, forward_axis="NEGATIVE_Z", up_axis="Y")
    objs = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    bpy.context.view_layer.update()
    for o in objs:  # bake the importer's axis turn (and any parent) into the mesh, so instances start from identity
        m = o.matrix_world.copy()
        o.parent = None
        o.data.transform(m)
        o.matrix_world = Matrix.Identity(4)
    return objs


placed = []
groups = []  # one per object with "alone", else everything together
for k, spec in enumerate(scene_spec["objects"]):
    start = len(placed)
    srcs = import_file(spec["file"])
    mat = pbr_material(f"m{k}", spec["maps"]) if "maps" in spec else glow_material(f"m{k}", spec["glow"])
    for o in srcs:
        o.data.materials.clear()
        o.data.materials.append(mat)
        if "glow" in spec:
            o.visible_shadow = False
    for i, inst in enumerate(spec["instances"]):
        r = C @ Matrix(inst["r"]) @ C.inverted()
        m = Matrix.Translation(to_bl(inst["t"])) @ r.to_4x4()
        for o in srcs:
            dup = o if i == 0 else o.copy()
            if i:
                scn.collection.objects.link(dup)
            dup.matrix_world = m
            placed.append(dup)
    if not spec["instances"]:
        for o in srcs:
            bpy.data.objects.remove(o)
    if scene_spec.get("alone"):
        groups.append(placed[start:])
if not groups:
    groups.append(placed)

bpy.context.view_layer.update()


def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return pts, lo, hi


pts, lo, hi = bounds(placed if not scene_spec.get("alone") else groups[0])
centre = (lo + hi) / 2
size = max((hi - lo).length, 1e-3)

if not night:
    bpy.ops.mesh.primitive_plane_add(size=size * 40, location=(centre.x, centre.y, lo.z))
    floor = bpy.context.object
    floor.is_shadow_catcher = True


def area(name, energy, color, direction, scale):
    light = bpy.data.lights.new(name, "AREA")
    light.energy = energy * size * size
    light.color = color
    light.size = size * scale
    ob = bpy.data.objects.new(name, light)
    scn.collection.objects.link(ob)
    d = to_bl(direction).normalized()
    ob.location = centre + d * size * 2.2
    ob.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()


# Roblox-space directions: key from front-left above, fill from front-right, rim from behind.
area("key", 60, (1.0, 0.95, 0.88), (-0.8, 1.1, -1.0), 0.8)
area("fill", 18, (0.78, 0.86, 1.0), (1.2, 0.4, -0.8), 1.2)
area("rim", 45, (0.9, 0.95, 1.0), (0.3, 0.9, 1.3), 0.6)

cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("cam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam

if scene_spec.get("glare"):
    # Bloom on emissive bands, as Roblox's Bloom does on Neon and LightEmission (Blender 5 compositor API).
    g = bpy.data.node_groups.new("review-glare", "CompositorNodeTree")
    g.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    rl = g.nodes.new("CompositorNodeRLayers")
    out = g.nodes.new("NodeGroupOutput")
    glare = g.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = "Bloom"
    glare.inputs["Threshold"].default_value = 0.6
    glare.inputs["Strength"].default_value = 0.8
    glare.inputs["Size"].default_value = 0.6
    g.links.new(rl.outputs["Image"], glare.inputs["Image"])
    g.links.new(glare.outputs["Image"], out.inputs[0])
    scn.compositing_node_group = g
    scn.render.compositor_device = "CPU"

frames = []
views = scene_spec.get("views", [[0, 0], [35, 24], [90, 0], [0, 89]])
for gi, group in enumerate(groups):
    for o in placed:
        o.hide_render = o not in group
    pts, glo, ghi = bounds(group)
    gc = (glo + ghi) / 2
    gsize = max((ghi - glo).length, 1e-3)
    for vi, (yaw_d, pitch_d) in enumerate(views):
        yaw, pitch = math.radians(yaw_d), math.radians(pitch_d)
        eye = to_bl((math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch))).normalized()
        cam.rotation_euler = (-eye).to_track_quat("-Z", "Y").to_euler()
        cam.location = gc + eye * gsize * 3
        bpy.context.view_layer.update()
        inv = cam.matrix_world.inverted()
        local = [inv @ p for p in pts]
        w = max(p.x for p in local) - min(p.x for p in local)
        h = max(p.y for p in local) - min(p.y for p in local)
        cx = (max(p.x for p in local) + min(p.x for p in local)) / 2
        cy = (max(p.y for p in local) + min(p.y for p in local)) / 2
        cam.location = cam.matrix_world @ Vector((cx, cy, 0))
        cam_data.ortho_scale = max(w, h) * 1.19
        cam_data.clip_end = gsize * 10
        path = f"{scene_spec['out']}.g{gi}v{vi}.png"
        scn.render.filepath = path
        bpy.ops.render.render(write_still=True)
        frames.append(path)

# Contact sheet, row-major: two columns like mesh-review.mjs, or one row of views per object when "alone"; never
# more columns than frames, so a single view fills the sheet instead of leaving half of it black.
cols = min(len(views) if scene_spec.get("alone") else 2, len(frames))
rows = (len(frames) + cols - 1) // cols
sheet = bpy.data.images.new("sheet", cell * cols, cell * rows, alpha=False)
px = [0.0] * (cell * cols * cell * rows * 4)
for i, path in enumerate(frames):
    img = bpy.data.images.load(path)
    src = list(img.pixels)
    ox, oy = (i % cols) * cell, (rows - 1 - i // cols) * cell
    for y in range(cell):
        d = ((oy + y) * cell * cols + ox) * 4
        s = y * cell * 4
        px[d:d + cell * 4] = src[s:s + cell * 4]
    bpy.data.images.remove(img)
    os.remove(path)
sheet.pixels = px
sheet.filepath_raw = scene_spec["out"]
sheet.file_format = "PNG"
sheet.save()
print(f"blender-review: wrote {scene_spec['out']} ({len(frames)} views, {len(placed)} objects)")
