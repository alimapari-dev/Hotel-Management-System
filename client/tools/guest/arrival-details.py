"""Offline only. Run Blender 4.5 in background with --factory-startup --python on this file."""
import bpy
import math
from math import sin, cos, pi, sqrt
from pathlib import Path
from mathutils import Vector

dest = Path(__file__).resolve().parents[2] / "public" / "assets" / "arrival"
bpy.ops.wm.read_factory_settings(use_empty=True)

def surface(name, color, roughness, metallic=0, light=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Roughness"].default_value = roughness
    node.inputs["Metallic"].default_value = metallic
    if light:
        node.inputs["Emission Color"].default_value = (*color, 1)
        node.inputs["Emission Strength"].default_value = light
    return mat

hide = surface("Cinnamon leather", (.47,.093,.039), .41)
welt = surface("Cord", (.62,.19,.058), .49)
timber = surface("Espresso", (.045,.016,.009), .36)
gold = surface("Satin brass", (.79,.45,.13), .245,.86)
opal = surface("Opaline", (1,.77,.47),.28,.25,1.25)
jade = surface("Verdigris", (.059,.32,.216),.24,.42)
sea = surface("Celadon", (.21,.52,.37),.26,.28)

# Batch each object's sculpted surfaces into a single mesh per finish.
parts = {}
def patch(material, rings, close=True, invert=False):
    vertices, faces = parts.setdefault(material, ([], []))
    start, count = len(vertices), len(rings[0])
    for row, ring in enumerate(rings):
        vertices.extend(ring)
        if row == 0:
            continue
        for col in range(count if close else count-1):
            a = start + (row-1)*count + col
            b = start + (row-1)*count + (col+1)%count
            face = (a,b,b+count,a+count)
            faces.append(face[::-1] if invert else face)

def lathe(material, center, sections, sides=16):
    patch(material, [[(center[0]+r*cos(i*2*pi/sides),center[1]+r*sin(i*2*pi/sides),h)
                      for i in range(sides)] for h,r in sections])

def export(name):
    for mat,(verts,faces) in parts.items():
        mesh = bpy.data.meshes.new(mat.name)
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        for face in mesh.polygons:
            face.use_smooth = True
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(mat.name,mesh)
        bpy.context.collection.objects.link(obj)
    bpy.ops.export_scene.gltf(filepath=str(dest/(name+".glb")), export_format="GLB",
                              export_animations=False,export_cameras=False,export_lights=False,
                              export_texcoords=False, export_yup=True)
    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    parts.clear()

# Upholstered tub chair. The horseshoe sweeps down from the back to the arms.
def curve(t, offset, f):
    a = pi*(.5+t)
    depth = abs(t)*2
    lip = max(0,depth-.8)*2.5
    shift = offset + .017*f
    return ((.391+shift)*cos(a), (.46+shift)*sin(a)-.067-lip,
            .201+(.555-.244*depth**1.75)*f)

profile = [(.0,.01),(.031,.052),(.04,.126),(.039,.67),(.036,.917),
           (.025,.98),(.0,1),(-.029,.985),(-.044,.941),(-.054,.77),(-.063,.12),(-.036,.024),(.0,.01)]
rows = [[curve(i/64-.5,r,f) for r,f in profile] for i in range(65)]
patch(hide, rows, False, True)
for side in [-1,1]:
    origin = curve(side*.5,0,.5)
    cover = rows[0 if side == -1 else -1]
    patch(hide, [[(origin[0]+(x-origin[0])*k, y-(1-k*k)*.024, origin[2]+(z-origin[2])*k)
                  for x,y,z in cover] for k in [1,.78,.35,.001]], False, side==1)
def power(v): return math.copysign(abs(v)**.62,v)
def seat(r,z,a):
    return (.352*power(cos(a))*r,.344*r*power(sin(a))-.052,z-.016*sin(a)*r)
angles = [2*pi*i/52 for i in range(52)]
for mat,profile in [(timber,[(.001,.164),(1.14,.166),(1.20,.19),(1.19,.237),(.001,.249)]),
                    (hide,[(.001,.22),(.946,.217),(.993,.249),(1,.296),(.99,.359),(.94,.39),(.79,.403),(.45,.414),(.001,.415)]),
                    (welt,[(.959,.376),(.972,.379),(.965,.383),(.946,.384)])]:
    patch(mat,[[seat(r,z,a) for a in angles] for r,z in profile])
for x in (-.295,.295):
    for y in (-.28,.21):
        for mat,section in [(gold,[(.0,.011),(.022,.013)]),(timber,[(.021,.013),(.17,.029),(.21,.029)])]:
            patch(mat,[[(x*(1.16-h)+r*cos(i*pi/6),y*(1.15-h)+r*sin(i*pi/6),h)
                         for i in range(12)] for h,r in section])
export("salon")

# Hanging canopy of individual curved glass leaves and a graduated central light.
for layer,(n,rise,radius) in enumerate([(18,.37,1.88),(14,.68,1.48),(11,.98,1.01),(8,1.34,.61)]):
    for i in range(n):
        a = 2*pi*i/n+layer*.58
        m = (opal,jade,sea,opal,gold)[(i+2*layer)%5]
        z = -rise+.12*sin(3*a)
        r = radius-.16
        point = (r*cos(a),r*sin(a))
        lathe(gold,point,[(z-.05,.007),(0,.007)],5)
        lathe(gold,point,[(z-.052,.033),(z,.029),(z+.04,.007)],8)
        rows = []
        for j in range(12):
            u=j/11
            b=a+u*.38
            dist=r-.47*u**1.8
            center=z-.045-.9*u+.32*u*u
            width=.008+.265*sin(pi*u)**.68
            ring=[]
            for k in range(10):
                w=width*cos(k*pi/5)
                rho=dist+.06*sin(k*pi/5)*sin(pi*u)-.12*(w/.27)**2
                ring.append((rho*cos(b)-w*sin(b),rho*sin(b)+w*cos(b),center+.33*w))
            rows.append(ring)
        patch(m,rows)
for layer in range(3):
    h=-1.61-.17*layer
    r=.43-.106*layer
    lathe(opal,(0,0),[(h-.22,.012),(h-.14,r*.65),(h-.07,r),(h,r*.96),(h+.18,.006)],32)
    lathe(gold,(0,0),[(h-.08,r*1.01),(h-.054,r*1.016)],32)
export("canopy")
