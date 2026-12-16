"""Offline mesh authoring only. Run in Blender 4.5 background mode with factory startup."""
from pathlib import Path
from math import pi, cos, sin
import bpy

dest = Path(__file__).resolve().parents[2] / "public/assets/arrival"
bpy.ops.wm.read_factory_settings(use_empty=True)
parts = {}

def finish(name, color, metal, roughness, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = roughness
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*color, 1)
        bsdf.inputs["Emission Strength"].default_value = emission
    parts[mat] = ([], [])
    return mat

bronze = finish("Patinated bronze", (.13, .071, .042), .75, .29)
rim = finish("Brushed brass", (.68, .35, .085), .87, .23)
lens = finish("Fluted amber glass", (1., .48, .116), .15, .32, 2.5)
basalt = finish("Basalt foot", (.035, .028, .032), .08, .37)

def sweep(mat, profile, square=True):
    verts, faces = parts[mat]
    first = len(verts)
    n = 32 if square else 64
    for j, (z, radius) in enumerate(profile):
        for i in range(n):
            a = i * 2*pi/n
            x, y = radius*cos(a), radius*sin(a)
            if square:
                # Each quarter describes a small fillet between long straight sides.
                a = (i // 8) * pi/2
                b = a + (i % 8) * pi/14
                f = radius * .066
                x = (radius-f)*(cos(a)-sin(a)) + f*cos(b)
                y = (radius-f)*(sin(a)+cos(a)) + f*sin(b)
            verts.append((x,y,z))
            if j:
                k = first+(j-1)*n
                u,v = k+i, k+(i+1)%n
                faces.append((u,v,v+n,u+n))

# Flared, illuminated plinth beneath the topiary at the drop-off. Dimensions
# inferred from the drive photo. Reuse a single asset with GPU instancing.
sweep(basalt, [(0,.78),(.075,.78),(.09,.765),(.092,.70),(.137,.70)])
for j in range(6):
    h = .115 + j*.101
    r = .68-j*.042
    sweep(lens, [(h,r-.04),(h+.09,r-.071)])
    sweep(bronze, [(h+.079,r-.09),(h+.08,r),(h+.094,r),(h+.108,r-.012),(h+.108,r-.09)])
    sweep(rim, [(h+.081,r+.001),(h+.088,r+.001)])
sweep(bronze, [(.72,.40),(.75,.41),(.76,.39),(.761,.002)])
sweep(bronze, [(.742,.21),(.81,.28),(.852,.39),(.915,.52),(.995,.58),(1.02,.588),
               (1.04,.58),(1.04,.54),(1.02,.534),(.95,.51),(.87,.36),(.79,.002)],False)
sweep(rim, [(.99,.58),(1.002,.591),(1.024,.591),(1.032,.582)],False)

for mat, (verts, faces) in parts.items():
    mesh = bpy.data.meshes.new(mat.name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(mat.name,mesh)
    bpy.context.collection.objects.link(obj)
bpy.ops.export_scene.gltf(filepath=str(dest/"court-lantern.glb"), export_format="GLB",
                          export_animations=False, export_cameras=False, export_lights=False,
                          export_texcoords=False, export_yup=True)
