"""Render tables of mahjong tiles in Blender, with the exact corners of every visible face.

    blender -b -P vision/scenes.py -- data/sets data/scenes START COUNT

Writes NNNNNN.jpg and NNNNNN.json. Each label is the tile name, four face corners in pixels
(top-left, top-right, bottom-right, bottom-left of the artwork), and how much of it is visible.
"""

import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

SETS, OUT, START, COUNT = sys.argv[sys.argv.index("--") + 1:]
SETS, OUT, START, COUNT = Path(SETS).resolve(), Path(OUT).resolve(), int(START), int(COUNT)
OUT.mkdir(parents=True, exist_ok=True)
LABELS = [f"{r}{s}" for s in "mps" for r in range(1, 10)] + [f"{r}z" for r in range(1, 8)] + [
    "0m", "0p", "0s"]
# Drawn after the other faces in newer designs: flowers, seasons, animals and a joker.
BONUS = [f"f{i}" for i in range(1, 9)] + [f"a{i}" for i in range(1, 5)] + ["jk"]
ROWS = 8
SIZE = (1280, 960)
# A tile is one unit wide.
TW, TH, TD = 1.0, 1.34, 0.8

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 16
scene.render.resolution_x, scene.render.resolution_y = SIZE
scene.render.image_settings.file_format = "JPEG"
scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
collection = scene.collection


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes["Principled BSDF"]


face_mat, face_bsdf = material("face")
face_image = face_mat.node_tree.nodes.new("ShaderNodeTexImage")
face_mat.node_tree.links.new(face_image.outputs["Color"], face_bsdf.inputs["Base Color"])
bump = face_mat.node_tree.nodes.new("ShaderNodeBump")
bump.inputs["Distance"].default_value = 0.02
face_mat.node_tree.links.new(face_image.outputs["Color"], bump.inputs["Height"])
face_mat.node_tree.links.new(bump.outputs["Normal"], face_bsdf.inputs["Normal"])
body_mat, body_bsdf = material("body")
back_mat, back_bsdf = material("back")
table_mat, table_bsdf = material("table")
nodes, links = table_mat.node_tree.nodes, table_mat.node_tree.links
coords, mapping = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeMapping")
noise, ramp = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeValToRGB")
links.new(coords.outputs["Object"], mapping.inputs["Vector"])
links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
links.new(noise.outputs[0], ramp.inputs["Fac"])
links.new(ramp.outputs["Color"], table_bsdf.inputs["Base Color"])
clutter_mats = [material(f"clutter{i}") for i in range(4)]


def tile_mesh(index):
    """A rounded block: artwork on top (+Z), ivory upper body, colored back."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((TW, TH, TD, 1)))
    # A seam between the two halves lets them have different colors.
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, -TD * .12), plane_no=(0, 0, 1))
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 1]
    bmesh.ops.bevel(bm, geom=sharp, offset=.07, segments=3, affect="EDGES", profile=.5)
    uv = bm.loops.layers.uv.new()
    for face in bm.faces:
        face.smooth = True
        center = face.calc_center_median()
        top = face.normal.z > .99 and center.z > 0
        face.material_index = 0 if top else (1 if center.z > -TD * .12 else 2)
        if top:
            col, row = index % 7, index // 7
            for loop in face.loops:
                u, v = loop.vert.co.x / TW + .5, loop.vert.co.y / TH + .5
                loop[uv].uv = ((col + u) / 7, 1 - (row + 1 - v) / ROWS)
    mesh = bpy.data.meshes.new(f"tile{index}")
    bm.to_mesh(mesh)
    bm.free()
    for m in (face_mat, body_mat, back_mat):
        mesh.materials.append(m)
    return mesh


MESHES = [tile_mesh(i) for i in range(len(LABELS) + len(BONUS))]
bpy.ops.mesh.primitive_plane_add(size=200)
table = bpy.context.object
table.data.materials.append(table_mat)
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
collection.objects.link(camera)
scene.camera = camera
lamps = []
for i in range(3):
    lamp = bpy.data.objects.new(f"lamp{i}", bpy.data.lights.new(f"lamp{i}", "AREA"))
    collection.objects.link(lamp)
    lamps.append(lamp)

INSET = 0.02
CORNERS = [Vector((x * (TW / 2 - INSET), y * (TH / 2 - INSET), TD / 2))
           for x, y in ((-1, 1), (1, 1), (1, -1), (-1, -1))]


def render(number):
    rng = random.Random(1_000_003 * number + 7)
    u = rng.uniform
    placed, extras = [], []

    def put(label, x, y, turn=0.0, pose="up"):
        obj = bpy.data.objects.new("tile", MESHES[(LABELS + BONUS).index(label)])
        collection.objects.link(obj)
        spin = Matrix.Rotation(math.radians(turn), 4, "Z")
        if pose == "up":
            tilt, z = Matrix(), TD / 2
        elif pose == "down":
            tilt, z = Matrix.Rotation(math.pi, 4, "Y"), TD / 2
        else:  # Standing, with the artwork facing the viewer.
            tilt, z = Matrix.Rotation(math.pi / 2, 4, "X"), TH / 2
        obj.matrix_world = Matrix.Translation((x, y, z + u(0, .004))) @ spin @ tilt
        placed.append((obj, label, pose))

    wall = [l for l in LABELS for _ in range(1 if l[0] == "0" else 3 if l in ("5m", "5p", "5s") else 4)]
    # Far more often than in a game, because they are what is left to learn.
    wall += BONUS * 6
    rng.shuffle(wall)
    sets = sorted(SETS.glob("*.png"))
    path = rng.choice(sets)
    old = face_image.image
    face_image.image = bpy.data.images.load(str(path))
    if old:
        bpy.data.images.remove(old)

    # Layout. Most scenes hold a winning hand; some are loose tiles, like a training snapshot.
    style = rng.choices(["hand", "loose", "grid"], [.7, .18, .12])[0]
    pose = "stand" if style == "hand" and rng.random() < .15 else "up"
    messy = u(0, 1) ** 2
    gap = rng.choice([0, 0, u(0, .05), u(.05, .3)])
    if style == "hand":
        melds = rng.choices([0, 1, 2, 3, 4], [.5, .22, .15, .09, .04])[0]
        count = 13 - 3 * melds
        hand = [wall.pop() for _ in range(count)]
        if rng.random() < .7:
            hand.sort(key=lambda l: (l[1], int(l[0]) or 5) if l[0].isdigit() else ("~", 0))
        # Real hands hold runs and triplets, so neighbors often look alike.
        x = 0.0
        for label in hand:
            put(label, x, u(-1, 1) * .12 * messy, u(-1, 1) * 5 * messy, pose)
            x += TW + .004 + gap * u(.5, 1.5) + .05 * messy
        winner = u(.1, 1.2)
        sideways = rng.random() < .25
        put(wall.pop(), x + winner + (TH - TW) / 2 * sideways, u(-.2, .2) * messy, 90 * sideways + u(-4, 4), pose)
        x += winner + TW + u(.4, 2)
        row_y = 0.0
        if melds and (rng.random() < .35 or x + melds * 4 > 26):
            x, row_y = u(0, 5), rng.choice([-1, 1]) * u(1.8, 2.6)
        for _ in range(melds):
            size = 4 if rng.random() < .25 else 3
            closed = size == 4 and rng.random() < .4
            same = rng.random() < .6
            first = wall.pop()
            called = rng.randrange(size)
            for i in range(size):
                label = first if same else wall.pop()
                if closed:
                    put(label, x, row_y, u(-2, 2), "down" if i in (0, 3) else "up")
                    x += TW + .01
                elif i == called:
                    put(label, x + (TH - TW) / 2, row_y - (TH - TW) / 2, rng.choice([90, -90]) + u(-2, 2))
                    x += TH + .01
                else:
                    put(label, x, row_y + u(-.03, .03), u(-2, 2))
                    x += TW + .01
            x += u(.1, .8)
        if rng.random() < .55:
            # The dead wall: a row of backs with one or more indicators turned up.
            wx, wy = u(-2, 6), u(2.6, 5) + max(0, row_y)
            shown = rng.randint(1, 3)
            for i in range(rng.choice([1, 5, 7])):
                put(wall.pop(), wx + i * (TW + .01), wy, u(-2, 2), "up" if 0 < i <= shown or i == 0 and shown == 1 else "down")
        if rng.random() < .3:
            left, near = u(0, 6), u(2.6, 3.4)
            for i in range(rng.randint(3, 14)):
                put(wall.pop(), left + i % 6 * (TW + .03), -near - i // 6 * (TH + .04) - max(0, -row_y), u(-4, 4))
    elif style == "grid":
        cols, rows = rng.randint(4, 10), rng.randint(2, 4)
        for r in range(rows):
            for c in range(cols):
                put(wall.pop(), c * (TW + gap + .01), -r * (TH + gap + .01), u(-3, 3) * messy)
    else:
        spots = [(c * 1.75, r * 1.75) for c in range(6) for r in range(4)]
        for cx, cy in rng.sample(spots, rng.randint(5, 20)):
            put(wall.pop(), cx + u(-.15, .15), cy + u(-.15, .15), u(0, 360),
                "down" if rng.random() < .15 else "up")

    # Things that are not tiles: point sticks, dice, cups and boxes.
    faces = [(o.matrix_world.translation, l) for o, l, _ in placed]
    center = sum((t for t, _ in faces), Vector()) / len(faces)
    reach = max((t - center).length for t, _ in faces) + 1
    for _ in range(rng.randint(0, 6)):
        a = u(0, 2 * math.pi)
        spot = center + Vector((math.cos(a), math.sin(a) * .7, 0)) * u(.3, 1.2) * reach
        if min((spot.xy - t.xy).length for t, _ in faces) < 2.2:
            continue
        mat, bsdf = rng.choice(clutter_mats)
        kind = rng.choice(["stick", "die", "cup", "box"])
        if kind == "cup":
            bpy.ops.mesh.primitive_cylinder_add(radius=u(.6, 1.2), depth=u(.4, 2.5), location=(spot.x, spot.y, .6))
        else:
            dims = {"stick": (2.6, .28, .12), "die": (.5, .5, .5), "box": (u(.5, 3), u(.5, 3), u(.1, 1))}[kind]
            bpy.ops.mesh.primitive_cube_add(size=1, location=(spot.x, spot.y, dims[2] / 2), rotation=(0, 0, u(0, 6)))
            bpy.context.object.scale = dims
        bpy.context.object.data.materials.append(mat)
        extras.append(bpy.context.object)
        bsdf.inputs["Base Color"].default_value = (u(0, 1), u(0, 1), u(0, 1), 1)
        bsdf.inputs["Roughness"].default_value = u(.1, .9)

    # Materials.
    back = rng.choice([(.9, .5, .05), (.02, .25, .5), (.02, .3, .1), (.8, .65, .3), (.02, .02, .02), (.5, .03, .05)])
    back_bsdf.inputs["Base Color"].default_value = (*[c * u(.7, 1.2) for c in back], 1)
    body_bsdf.inputs["Base Color"].default_value = (u(.75, .95), u(.72, .92), u(.55, .85), 1)
    gloss = u(.12, .6)
    for bsdf in (face_bsdf, body_bsdf, back_bsdf):
        bsdf.inputs["Roughness"].default_value = gloss
    bump.inputs["Strength"].default_value = u(0, .8)
    base = rng.choice([(.01, .12, .05), (.01, .04, .15), (.02, .02, .02), (.6, .6, .58), (.35, .2, .1),
                       (.6, .42, .25), (.12, .06, .03), (.25, .02, .03), (.3, .3, .32), (.8, .78, .72)])
    vary = u(.05, .5)
    for stop, sign in zip(ramp.color_ramp.elements, (-1, 1)):
        stop.color = (*[min(1, max(0, c * (1 + sign * vary))) for c in base], 1)
    noise.inputs["Scale"].default_value = rng.choice([u(.2, 2), u(5, 60)])
    noise.inputs["Detail"].default_value = u(0, 8)
    grain = rng.choice([1, 1, u(4, 15)])
    mapping.inputs["Scale"].default_value = (1, grain, 1)
    mapping.inputs["Rotation"].default_value = (0, 0, u(0, 3))
    table_bsdf.inputs["Roughness"].default_value = u(.15, 1)

    # Light. Warm rooms, cool daylight, and lamps low enough to glare off the tiles.
    warm = u(-1, 1)
    tint = (1 + .25 * warm, 1, 1 - .35 * warm)
    sky = scene.world.node_tree.nodes["Background"]
    sky.inputs[0].default_value = (*tint, 1)
    sky.inputs[1].default_value = u(.15, .9)
    for i, lamp in enumerate(lamps):
        a, tall = u(0, 6.3), u(6, 25)
        lamp.location = center + Vector((math.cos(a) * u(0, 18), math.sin(a) * u(0, 18), tall))
        lamp.rotation_euler = (center - lamp.location).to_track_quat("-Z", "Y").to_euler()
        lamp.data.size = u(.5, 8)
        lamp.data.color = tint
        lamp.data.energy = (u(8, 40) * tall ** 2) * (1 if i == 0 else rng.choice([0, 0, u(0, .7)]))

    # Camera: held above the near edge of the table, rarely straight or centered.
    pitch = math.radians(rng.choice([u(35, 60), u(55, 90), u(75, 90)]) if pose == "up" else u(12, 50))
    yaw = math.radians(rng.gauss(0, 14) if style != "loose" else u(0, 360))
    camera.data.lens = u(24, 50)
    aim = center + Vector((u(-.08, .08) * reach, u(-.08, .08) * reach, 0))
    direction = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
    half = math.atan(18 / camera.data.lens)
    fill = u(.75, 1.35)
    camera.location = aim + direction * reach / math.tan(half) * fill
    look = (aim - camera.location).to_track_quat("-Z", "Y").to_matrix().to_4x4()
    camera.matrix_world = Matrix.Translation(camera.location) @ look @ Matrix.Rotation(math.radians(rng.gauss(0, 6)), 4, "Z")
    camera.data.dof.use_dof = rng.random() < .4
    camera.data.dof.focus_distance = (aim - camera.location).length * u(.9, 1.1)
    camera.data.dof.aperture_fstop = u(.05, .4)
    scene.view_settings.exposure = u(-.8, .5)
    bpy.context.view_layer.update()

    graph = bpy.context.evaluated_depsgraph_get()
    labels = []
    eye = camera.matrix_world.translation
    for obj, label, how in placed:
        if how == "down":
            continue
        world = obj.matrix_world
        normal = (world.to_3x3() @ Vector((0, 0, 1))).normalized()
        middle = world @ Vector((0, 0, TD / 2))
        if normal.dot((eye - middle).normalized()) < .12:
            continue
        quad = []
        for corner in CORNERS:
            p = world_to_camera_view(scene, camera, world @ corner)
            quad.append([round(p.x * SIZE[0], 1), round((1 - p.y) * SIZE[1], 1)])
        seen = 0
        probes = [(x, y) for x in (-.4, -.13, .13, .4) for y in (-.4, -.13, .13, .4)]
        for x, y in probes:
            point = world @ Vector((x * TW, y * TH, TD / 2))
            p = world_to_camera_view(scene, camera, point)
            if not (0 <= p.x <= 1 and 0 <= p.y <= 1 and p.z > 0):
                continue
            ray = point - eye
            hit, _, _, _, found, _ = scene.ray_cast(graph, eye, ray.normalized(), distance=ray.length + 1)
            seen += hit and found.original == obj
        if seen:
            labels.append({"tile": label, "quad": quad, "visible": round(seen / len(probes), 2)})

    scene.render.image_settings.quality = rng.randint(60, 95)
    scene.render.filepath = str(OUT / f"{number:06}.jpg")
    bpy.ops.render.render(write_still=True)
    (OUT / f"{number:06}.json").write_text(json.dumps({"set": path.stem, "size": SIZE, "tiles": labels}))
    for obj in [o for o, _, _ in placed]:
        bpy.data.objects.remove(obj)
    for obj in extras:
        mesh = obj.data
        bpy.data.objects.remove(obj)
        bpy.data.meshes.remove(mesh)


for n in range(START, START + COUNT):
    if not (OUT / f"{n:06}.json").exists():
        render(n)
print("rendered", COUNT)
