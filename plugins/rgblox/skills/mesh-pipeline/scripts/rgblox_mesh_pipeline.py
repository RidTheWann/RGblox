"""RGblox mesh pipeline (mesh-pipeline skill, ADR-035): makes an existing mesh Roblox-ready in headless Blender.

Steps: import (.glb, .gltf, .fbx, .obj), clean up (merge by distance, loose geometry, outward normals, triangles),
scale to studs, pivot, decimate to the class budget, unwrap one shared atlas, bake the source's look into four PBR
maps (colour, OpenGL normal, roughness, metalness; an emissive mask too when the source glows) and export each part as OBJ and GLB (with tangents) plus a report
that `model_build mode=meshes report=<asset>.report.json` imports and QA-checks.

Run (Blender 3.6 or newer):
  blender --background --factory-startup --python rgblox_mesh_pipeline.py -- \
      --input crate.glb --asset crate --class prop --out <project>/assets/meshes [--height 4]

The argument checks, budgets and report below are plain Python (no bpy), so they can be tested without Blender.
"""

import argparse
import json
import os
import re
import struct
import sys
import zlib

REPORT_FORMAT = "rgblox-mesh-report/1"
# Per-MeshPart triangle budget and texel-density target (px per stud); the same table as src/core/hifi-assets.ts.
CLASSES = {
    "prop": (3000, 51.2),
    "hero": (15000, 102.4),
    "kit": (6000, 102.4),
    "creature": (20000, 102.4),
}
ROBLOX_TRI_LIMIT = 20000
PIVOTS = ("base-center", "center")
COLLISIONS = ("Box", "Hull", "Default", "PreciseConvexDecomposition")
MAPS = ("color", "normal", "roughness", "metalness")
ASSET_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
INPUT_EXTS = (".glb", ".gltf", ".fbx", ".obj")
MAX_PARTS = 8


def script_args(argv):
    """The arguments after Blender's `--` separator (all of them when there is none)."""
    return argv[argv.index("--") + 1 :] if "--" in argv else argv[1:]


def part_name(raw, taken):
    """A kebab-case part name, unique among `taken`."""
    base = re.sub(r"[^a-z0-9]+", "-", str(raw).lower()).strip("-")[:28] or "part"
    if not base[0].isalnum():
        base = "p" + base
    name, i = base, 2
    while name in taken:
        name = "%s-%d" % (base, i)
        i += 1
    taken.add(name)
    return name


def parse_args(argv):
    p = argparse.ArgumentParser(prog="rgblox_mesh_pipeline", description=__doc__.split("\n")[0])
    p.add_argument("--input", required=True, help="source mesh (.glb, .gltf, .fbx or .obj)")
    p.add_argument("--asset", required=True, help="asset name: lowercase letters, digits and hyphens")
    p.add_argument("--out", required=True, help="the project's assets/meshes folder")
    p.add_argument("--class", dest="cls", default="prop", choices=sorted(CLASSES), help="budget class (default prop)")
    p.add_argument("--height", type=float, help="scale so the asset is this many studs tall")
    p.add_argument("--scale", type=float, default=1.0, help="studs per source unit when --height is not given (default 1)")
    p.add_argument("--pivot", default="base-center", choices=PIVOTS)
    p.add_argument("--target-tris", type=int, help="triangle target per part (default: the class budget)")
    p.add_argument("--map-size", type=int, default=1024, help="PBR map size, a power of two 256-4096 (default 1024)")
    p.add_argument("--split-by-object", action="store_true", help="one part per source object (max 8) instead of one joined part")
    p.add_argument("--keep-uvs", action="store_true", help="keep the source UVs instead of unwrapping a fresh atlas")
    p.add_argument("--decorative", action="store_true", help="mark the parts decorative (no collision in RGblox builds)")
    p.add_argument("--collision", default="Hull", choices=COLLISIONS)
    p.add_argument("--description", default="")
    a = p.parse_args(argv)
    if not ASSET_RE.match(a.asset):
        p.error("--asset must be lowercase letters, digits and hyphens (up to 48)")
    if os.path.splitext(a.input)[1].lower() not in INPUT_EXTS:
        p.error("--input must be one of " + ", ".join(INPUT_EXTS))
    if a.map_size < 256 or a.map_size > 4096 or a.map_size & (a.map_size - 1):
        p.error("--map-size must be a power of two from 256 to 4096")
    if a.height is not None and not (0.05 <= a.height <= 2048):
        p.error("--height must be between 0.05 and 2048 studs")
    if not (a.scale > 0):
        p.error("--scale must be positive")
    budget = CLASSES[a.cls][0]
    if a.target_tris is None:
        a.target_tris = budget
    if not (100 <= a.target_tris <= ROBLOX_TRI_LIMIT):
        p.error("--target-tris must be between 100 and %d (Roblox's per-mesh limit)" % ROBLOX_TRI_LIMIT)
    return a


def decimate_ratio(triangles, target):
    """Collapse ratio that brings `triangles` to `target` (1 when already under)."""
    return 1.0 if triangles <= target else max(0.01, target / float(triangles))


def padding_px(map_size):
    """Island padding in pixels: 4 px (the padding model_build's QA checks), more on maps above 1024."""
    return max(4, map_size // 256)


def texel_density(map_size, uv_area, area):
    """Pixels per stud when `uv_area` (in 0-1 UV units) covers `area` square studs of surface."""
    return map_size * (uv_area / area) ** 0.5 if area > 0 and uv_area > 0 else 0.0


def suggest_map_size(map_size, density, target):
    """The power-of-two map size (256-4096) whose density comes closest to `target`."""
    sizes = [256 << i for i in range(5)]
    return min(sizes, key=lambda s: abs(density * s / map_size / target - 1)) if density > 0 else map_size


def png_bytes(width, height, channels, rows):
    """An 8-bit PNG (greyscale for 1 channel, RGB for 3) from top-down rows of raw bytes."""
    kind = {1: 0, 3: 2}[channels]
    stride = width * channels
    if len(rows) != stride * height:
        raise ValueError("expected %d bytes, got %d" % (stride * height, len(rows)))
    raw = b"".join(b"\x00" + rows[y * stride : (y + 1) * stride] for y in range(height))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, kind, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def rows_from_pixels(pixels, width, height, channels):
    """Top-down 8-bit rows from Blender's bottom-up RGBA float pixels, keeping the first `channels` channels."""
    out = bytearray(width * height * channels)
    for y in range(height):
        src = (height - 1 - y) * width * 4
        dst = y * width * channels
        for x in range(width):
            for c in range(channels):
                v = pixels[src + x * 4 + c]
                out[dst + x * channels + c] = 0 if v <= 0 else 255 if v >= 1 else int(v * 255 + 0.5)
    return bytes(out)


def build_report(a, parts, stats, emissive=False):
    """The rgblox-mesh-report/1 document model_build imports. `parts` are names; paths are relative to --out. An
    emissive mask is listed only when the source emits."""
    maps = dict((k, "%s/%s.png" % (a.asset, k)) for k in MAPS)
    if emissive:
        maps["emissive"] = "%s/emissive.png" % a.asset
    return {
        "format": REPORT_FORMAT,
        "asset": a.asset,
        "description": a.description or "%s (mesh-pipeline, %s class)" % (a.asset, a.cls),
        "class": a.cls,
        "map_size": a.map_size,
        "parts": [
            {
                "name": n,
                "obj": "%s/%s.obj" % (a.asset, n),
                "glb": "%s/%s.glb" % (a.asset, n),
                "pivot": a.pivot,
                "decorative": bool(a.decorative),
                "collision": a.collision,
            }
            for n in parts
        ],
        "maps": maps,
        "pipeline": stats,
    }


# ----------------------------------------------------------------------------------------------------------------
# Blender steps (bpy is imported only here)


def run(a):
    import bpy  # first: bmesh and mathutils load with it when bpy runs as a Python module
    import bmesh
    from mathutils import Vector

    stats = {"blender": bpy.app.version_string, "source": os.path.basename(a.input), "warnings": []}
    warn = stats["warnings"].append

    # Import.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(a.input)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=a.input)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=a.input)
    elif hasattr(bpy.ops.wm, "obj_import"):
        bpy.ops.wm.obj_import(filepath=a.input)
    else:
        bpy.ops.import_scene.obj(filepath=a.input)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise SystemExit("no mesh objects in " + a.input)

    def select(objs, active=None):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = active or objs[0]

    # Apply transforms, unparent, then join into one part or keep objects as parts.
    select(meshes)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if a.split_by_object:
        if len(meshes) > MAX_PARTS:
            raise SystemExit("%d objects: join some first or drop --split-by-object (max %d parts)" % (len(meshes), MAX_PARTS))
        parts = meshes
    else:
        select(meshes)
        bpy.ops.object.join()
        parts = [bpy.context.view_layer.objects.active]
    taken = set()
    for o in parts:
        o.name = part_name(o.name if a.split_by_object else "body", taken)

    def tri_count(objs):
        return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)

    stats["source_triangles"] = tri_count(parts)

    # Scale to studs and set the pivot (Blender is Z-up; the exporters write Y-up).
    lo = Vector((1e30, 1e30, 1e30))
    hi = Vector((-1e30, -1e30, -1e30))
    for o in parts:
        for v in o.data.vertices:
            lo = Vector(map(min, lo, v.co))
            hi = Vector(map(max, hi, v.co))
    size = hi - lo
    k = (a.height / size.z) if (a.height and size.z > 1e-9) else a.scale
    origin = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z if a.pivot == "base-center" else (lo.z + hi.z) / 2))
    for o in parts:
        for v in o.data.vertices:
            v.co = (v.co - origin) * k
        o.data.update()
    stats["scale"] = round(k, 6)
    stats["size_studs"] = [round(size.x * k, 4), round(size.z * k, 4), round(size.y * k, 4)]

    # The cleaned, full-detail copy is the bake source.
    high = []
    for o in parts:
        h = o.copy()
        h.data = o.data.copy()
        h.name = o.name + "_high"
        bpy.context.scene.collection.objects.link(h)
        high.append(h)

    # Clean up: merge by distance, drop loose geometry, outward normals, triangulate.
    eps = max(1e-5, 1e-5 * max(size.x, size.y, size.z) * k)
    for o in parts + high:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=eps)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=eps)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        o.data.update()

    # Decimate the parts (not the bake source) to the budget.
    for o in parts:
        n = tri_count([o])
        r = decimate_ratio(n, a.target_tris)
        if r < 1:
            m = o.modifiers.new("Decimate", "DECIMATE")
            m.decimate_type = "COLLAPSE"
            m.ratio = r
            m.use_collapse_triangulate = True
            select([o])
            bpy.ops.object.modifier_apply(modifier=m.name)
        if tri_count([o]) > a.target_tris:
            warn("%s: %d triangles after decimation (target %d)" % (o.name, tri_count([o]), a.target_tris))
        # Imported custom normals do not survive decimation; let the exported normals follow the new faces.
        if o.data.has_custom_normals:
            select([o])
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        # Decimation can fold a sliver over its neighbours (its face normal then opposes the smooth vertex
        # normals and it shades inside out): collapse each fold's shortest edge, a few rounds at most.
        for _ in range(4):
            bm.normal_update()
            folds = [f for f in bm.faces if f.normal.dot(sum((v.normal for v in f.verts), Vector())) <= 0]
            if not folds:
                break
            edges = set(min(f.edges, key=lambda e: e.calc_length()) for f in folds)
            bmesh.ops.collapse(bm, edges=list(edges), uvs=False)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        bm.normal_update()
        folds = sum(1 for f in bm.faces if f.normal.dot(sum((v.normal for v in f.verts), Vector())) <= 0)
        if folds:
            warn("%s: %d folded triangle(s) remain after decimation; QA reports them as mesh-flipped-normals" % (o.name, folds))
        open_edges = sum(1 for e in bm.edges if not e.is_manifold)
        bm.to_mesh(o.data)
        bm.free()
        if open_edges:
            warn("%s: %d open or shared edges (holes or separate shells in the source); QA reports them as mesh-non-manifold" % (o.name, open_edges))
    stats["triangles"] = dict((o.name, tri_count([o])) for o in parts)

    # One shared atlas: smart project every part together and pack with padding.
    margin = padding_px(a.map_size) / float(a.map_size)
    if not a.keep_uvs or any(not o.data.uv_layers for o in parts):
        select(parts)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=margin)
        bpy.ops.uv.average_islands_scale()
        try:
            # FRACTION makes the margin a share of the whole map, so the gap is padding_px wherever islands land;
            # the default (SCALED) shrinks it with the islands' scale and left gaps under the padding QA checks.
            bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=margin)
        except TypeError:  # Blender before 3.5 has no margin_method
            bpy.ops.uv.pack_islands(margin=margin)
        bpy.ops.object.mode_set(mode="OBJECT")
    area = sum(p.area for o in parts for p in o.data.polygons)
    uv_area = 0.0
    for o in parts:
        uv = o.data.uv_layers.active.data
        for p in o.data.polygons:
            c = [uv[i].uv for i in p.loop_indices]
            uv_area += abs(sum(c[i].x * c[i - 1].y - c[i - 1].x * c[i].y for i in range(len(c)))) / 2
    texel = texel_density(a.map_size, uv_area, area)
    stats["texel_density"] = round(texel, 2)
    target = CLASSES[a.cls][1]
    if texel and abs(texel / target - 1) > 0.25:
        best = suggest_map_size(a.map_size, texel, target)
        hint = "try --map-size %d" % best if best != a.map_size else "no power-of-two map fits better; accept the warning or change --height or --class"
        warn("texel density %.1f px/stud is off the %s target %.1f: %s" % (texel, a.cls, target, hint))

    # Bake the source's look into the parts' atlas with Cycles.
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    bake = scene.render.bake
    bake.margin = padding_px(a.map_size)
    bake.use_selected_to_active = True
    bake.cage_extrusion = 0.02 * max(stats["size_studs"])
    bake.normal_space = "TANGENT"
    bake.normal_r, bake.normal_g, bake.normal_b = "POS_X", "POS_Y", "POS_Z"  # OpenGL (Y+), as Roblox expects

    for h in high:
        if not h.data.materials:
            mat = bpy.data.materials.new("Default")
            if bpy.app.version < (5, 0, 0):
                mat.use_nodes = True
            h.data.materials.append(mat)

    images = {}
    for key in MAPS:
        img = bpy.data.images.new("rgblox_" + key, a.map_size, a.map_size, alpha=False)
        img.colorspace_settings.name = "sRGB" if key == "color" else "Non-Color"
        img.generated_color = (0.5, 0.5, 1.0, 1.0) if key == "normal" else (0.5, 0.5, 0.5, 1.0) if key == "color" else (0.8, 0.8, 0.8, 1.0) if key == "roughness" else (0.0, 0.0, 0.0, 1.0)
        images[key] = img

    bake_mat = bpy.data.materials.new("RGbloxBake")
    if bpy.app.version < (5, 0, 0):
        bake_mat.use_nodes = True
    tex = bake_mat.node_tree.nodes.new("ShaderNodeTexImage")
    bake_mat.node_tree.nodes.active = tex
    for o in parts:
        o.data.materials.clear()
        o.data.materials.append(bake_mat)

    rewired = {}

    def as_emission(socket, fallback, on):
        """Bake a Principled input as it is authored: route it (linked or constant) into an Emission shader, then
        back. Cycles has no metalness bake, and its diffuse colour pass darkens metals, so colour goes this way too."""
        for h in high:
            for mat in h.data.materials:
                if not mat or not mat.node_tree:
                    continue
                nt = mat.node_tree
                out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
                bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if not out:
                    continue
                if on:
                    em = nt.nodes.new("ShaderNodeEmission")
                    em.name = "RGbloxBakeEmission"
                    src = bsdf.inputs[socket] if bsdf else None
                    if src is not None and src.is_linked:
                        nt.links.new(src.links[0].from_socket, em.inputs["Color"])
                    else:
                        v = src.default_value if src is not None else fallback
                        em.inputs["Color"].default_value = tuple(v)[:3] + (1.0,) if hasattr(v, "__len__") else (v, v, v, 1.0)
                    rewired[mat.name] = out.inputs["Surface"].links[0].from_socket if out.inputs["Surface"].is_linked else None
                    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
                elif mat.name in rewired:
                    em = nt.nodes.get("RGbloxBakeEmission")
                    if em:
                        nt.nodes.remove(em)
                    old = rewired.pop(mat.name)
                    if old is not None:
                        nt.links.new(old, out.inputs["Surface"])

    common = dict(margin=bake.margin, use_selected_to_active=True, cage_extrusion=bake.cage_extrusion, normal_space="TANGENT", normal_r="POS_X", normal_g="POS_Y", normal_b="POS_Z")
    routed = {"color": ("Base Color", 0.8), "metalness": ("Metallic", 0.0)}
    passes = (("color", "EMIT"), ("normal", "NORMAL"), ("roughness", "ROUGHNESS"), ("metalness", "EMIT"))
    for key, kind in passes:
        tex.image = images[key]
        if key in routed:
            as_emission(routed[key][0], routed[key][1], True)
        for i, o in enumerate(parts):
            # Each part bakes from its own full-detail copy only, so overlapping parts do not bleed into each other.
            select([high[i], o], active=o)
            bpy.ops.object.bake(type=kind, use_clear=i == 0, **common)
        if key in routed:
            as_emission(routed[key][0], routed[key][1], False)

    # The emissive mask (EmissiveMaskContent): each material's own emission, Emission Color times Emission Strength
    # (linked or constant), baked unlit; materials that do not emit bake black. Only when some material emits.
    def emits(mat):
        b = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat and mat.node_tree else None
        if not b or "Emission Strength" not in b.inputs or "Emission Color" not in b.inputs:
            return False
        st, col = b.inputs["Emission Strength"], b.inputs["Emission Color"]
        return (st.is_linked or st.default_value > 0) and (col.is_linked or max(tuple(col.default_value)[:3]) > 0)

    def route_emission(on):
        for h in high:
            for mat in h.data.materials:
                if not mat or not mat.node_tree:
                    continue
                nt = mat.node_tree
                out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
                if not out:
                    continue
                if on:
                    em = nt.nodes.new("ShaderNodeEmission")
                    em.name = "RGbloxBakeEmission"
                    b = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if emits(mat):
                        for src, dst in (("Emission Color", "Color"), ("Emission Strength", "Strength")):
                            if b.inputs[src].is_linked:
                                nt.links.new(b.inputs[src].links[0].from_socket, em.inputs[dst])
                            else:
                                em.inputs[dst].default_value = b.inputs[src].default_value
                    else:
                        em.inputs["Strength"].default_value = 0.0
                    rewired[mat.name] = out.inputs["Surface"].links[0].from_socket if out.inputs["Surface"].is_linked else None
                    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
                elif mat.name in rewired:
                    em = nt.nodes.get("RGbloxBakeEmission")
                    if em:
                        nt.nodes.remove(em)
                    old = rewired.pop(mat.name)
                    if old is not None:
                        nt.links.new(old, out.inputs["Surface"])

    if any(emits(m) for h in high for m in h.data.materials):
        img = bpy.data.images.new("rgblox_emissive", a.map_size, a.map_size, alpha=False)
        img.colorspace_settings.name = "Non-Color"
        img.generated_color = (0.0, 0.0, 0.0, 1.0)
        tex.image = img
        route_emission(True)
        for i, o in enumerate(parts):
            select([high[i], o], active=o)
            bpy.ops.object.bake(type="EMIT", use_clear=i == 0, **common)
        route_emission(False)
        images["emissive"] = img

    # Save the maps from their raw bytes (no view transform): colour and normal as RGB, roughness and metalness as
    # 8-bit greyscale.
    import array

    folder = os.path.join(a.out, a.asset)
    os.makedirs(folder, exist_ok=True)
    for key, img in list(images.items()):
        px = array.array("f", [0.0]) * (a.map_size * a.map_size * 4)
        img.pixels.foreach_get(px)
        if key == "emissive":
            # A greyscale mask: the brightest channel (a cyan glow has no red), clipped to 1.
            for i in range(0, len(px), 4):
                px[i] = max(px[i], px[i + 1], px[i + 2])
            if max(px[0::4]) <= 0.0:
                del images[key]
                continue
        ch = 3 if key in ("color", "normal") else 1
        with open(os.path.join(folder, key + ".png"), "wb") as f:
            f.write(png_bytes(a.map_size, a.map_size, ch, rows_from_pixels(px, a.map_size, a.map_size, ch)))

    # Export each part alone: OBJ (for QA) and GLB with tangents (for upload), Y-up, in studs.
    for h in high:
        bpy.data.objects.remove(h, do_unlink=True)
    for o in parts:
        o.data.materials.clear()
        select([o])
        obj_path = os.path.join(folder, o.name + ".obj")
        glb_path = os.path.join(folder, o.name + ".glb")
        if hasattr(bpy.ops.wm, "obj_export"):
            bpy.ops.wm.obj_export(filepath=obj_path, export_selected_objects=True, export_uv=True, export_normals=True, export_materials=False, export_triangulated_mesh=True, forward_axis="NEGATIVE_Z", up_axis="Y")
        else:
            bpy.ops.export_scene.obj(filepath=obj_path, use_selection=True, use_uvs=True, use_normals=True, use_materials=False, use_triangles=True, axis_forward="-Z", axis_up="Y")
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True, export_tangents=True, export_normals=True, export_texcoords=True, export_materials="NONE", export_yup=True, export_apply=True)

    report = build_report(a, [o.name for o in parts], stats, emissive="emissive" in images)
    path = os.path.join(a.out, a.asset + ".report.json")
    with open(path, "w") as f:
        json.dump(report, f, indent=2)
    print("rgblox-mesh-pipeline: wrote %s (%s)" % (path, ", ".join("%s %d tris" % kv for kv in stats["triangles"].items())))


if __name__ == "__main__":
    run(parse_args(script_args(sys.argv)))
