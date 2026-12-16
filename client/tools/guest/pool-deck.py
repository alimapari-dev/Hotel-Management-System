"""Build the eastern Club Oasis terrace with Blender 4.5 in background mode.
The local origin is the centre of the curved edge's diameter. Units are metres.
"""
from pathlib import Path
from math import pi, sin, cos
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
dest = Path(__file__).resolve().parents[2] / "public/assets/arrival/oasis.glb"
parts = {}


def surface(name, rgb, roughness=.72):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1.)
    shader.inputs["Roughness"].default_value = roughness
    parts[mat] = ([], [])
    return mat


stone = surface("Deck stone", (.41, .34, .25))
teak = surface("Oiled timber", (.16, .085, .044))
coping = surface("Pool edge", (.78, .7, .54))
water = surface("Lagoon tile", (.018, .36, .42), .16)
canvas = surface("Parasol linen", (.98, .93, .82))


def loft(mat, rings, lid=True):
    verts, faces = parts[mat]
    start, n = len(verts), len(rings[0])
    for ring in rings:
        verts.extend(ring)
    for j in range(len(rings)-1):
        for i in range(n):
            a = start + j*n
            u, v = a+i, a+(i+1) % n
            faces.append((u, v, v+n, u+n))
    if lid:
        faces.append(tuple(range(len(verts)-n, len(verts))))


def deck(r, h, inset=0):
    return [(-15+inset, -r, h)] + [
        (r*sin(i*pi/48), -r*cos(i*pi/48), h) for i in range(49)
    ] + [(-15+inset, r, h)]


loft(stone, [deck(16, -5.1), deck(16, 0)])
loft(coping, [deck(16, 0), deck(16, .55), deck(15.7, .55), deck(15.7, 0)], False)
loft(coping, [deck(10.6, 0, 6), deck(10.6, .09, 6), deck(10, .09, 6.6)])
loft(water, [deck(10, .1, 6.6)])


def parasol(x, y, a):
    def ring(r, h, n=12):
        return [(x+r*cos(i*2*pi/n), y+r*sin(i*2*pi/n), h) for i in range(n)]

    loft(teak, [ring(.065, 0, 6), ring(.065, 2.53, 6)])
    loft(canvas, [ring(1.58, 2.11), ring(1.58, 2.23), ring(.39, 2.64),
                  ring(.44, 2.72), ring(.04, 2.83)])
    for side in [-1, 1]:
        def cushion(r, h):
            return [(x+(u*r)*cos(a)-(side*.81+v*r)*sin(a),
                     y+(u*r)*sin(a)+(side*.81+v*r)*cos(a), h)
                    for u, v in [(-1.6, -.36), (.49, -.36), (.49, .36), (-1.6, .36)]]
        loft(teak, [cushion(1., .11), cushion(1., .32)])
        loft(canvas, [cushion(.97, .32), cushion(.94, .43)])


for i in range(7):
    angle = (i-3)*pi/7
    parasol(13.5*cos(angle), 13.5*sin(angle), angle)
for i in range(5):
    parasol(-12.2, i*4.6-9.2, pi)
for s in [-1, 1]:
    for x in (-7.1, -2.35):
        parasol(x, s*13.5, s*pi/2)
for mat, (vertices, faces) in parts.items():
    mesh = bpy.data.meshes.new(mat.name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.materials.append(mat)
    bpy.context.collection.objects.link(bpy.data.objects.new(mat.name, mesh))

bpy.ops.export_scene.gltf(filepath=str(dest), export_format="GLB", export_yup=True,
                          export_animations=False, export_texcoords=False)
