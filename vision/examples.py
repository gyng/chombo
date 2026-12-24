"""Render the example pictures offered in the app: winning hands laid out on a table.

    python vision/examples.py faces                                   # the artwork, from public/tiles
    blender -b -P vision/examples.py -- data/examples/faces data/examples 0 0
    python vision/examples.py save                                    # shrink them into public/examples

Everything in them is drawn or modeled here, apart from the CC0 tile faces, so they can be shared freely.
"""
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data" / "examples"
COLUMNS, ROWS, CELL = 7, 8, (300, 400)
# Hand, winning tile, called sets ("_" lies sideways), dora indicator, and how it was photographed.
EXAMPLES = {
    "simple": dict(hand="2m 3m 4m 3p 4p 0p 6p 7p 8p 3s 4s 8s 8s", win="5s", table=(.012, .10, .05), pitch=78, yaw=3),
    "called": dict(hand="4p 5p 6p 2s 3s 4s 9m 9m 7p 8p", win="9p", sets=["7z _7z 7z"], dora="3s", table=(.02, .05, .16), pitch=72, yaw=-5),
    "yakuman": dict(hand="1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z", win="1z", table=(.16, .015, .02), pitch=80, yaw=-2),
    "tricky": dict(hand="2p 3p 4p 6p 7p 8p 3m 4m 5m 7s 8s 2s 2s", win="6s", table=(.30, .17, .08), pitch=42, yaw=17, messy=1, glare=1),
}


def draw_faces():
    import io

    import resvg_py
    from PIL import Image
    labels = [f"{r}{s}" for s in "mps" for r in range(1, 10)] + [f"{r}z" for r in range(1, 8)] + ["0m", "0p", "0s"]
    sheet = Image.new("RGB", (COLUMNS * CELL[0], ROWS * CELL[1]), (243, 239, 226))
    for i, label in enumerate(labels):
        png = resvg_py.svg_to_bytes(svg_path=str(ROOT / f"public/tiles/{label}.svg"), width=CELL[0])
        art = Image.open(io.BytesIO(bytes(png))).convert("RGBA").resize((CELL[0] * 9 // 10, CELL[1] * 9 // 10), Image.LANCZOS)
        sheet.paste(art, (i % COLUMNS * CELL[0] + CELL[0] // 20, i // COLUMNS * CELL[1] + CELL[1] // 20), art)
    (WORK / "faces").mkdir(parents=True, exist_ok=True)
    sheet.save(WORK / "faces" / "tiles.png")


def save():
    from PIL import Image
    out = ROOT / "public" / "examples"
    out.mkdir(parents=True, exist_ok=True)
    for name in EXAMPLES:
        picture = Image.open(WORK / f"{name}.png").convert("RGB")
        picture.save(out / f"{name}.jpg", quality=86, optimize=True)
        picture.resize((320, 200), Image.LANCZOS).save(out / f"{name}-small.jpg", quality=80, optimize=True)


def render():
    import runpy

    import bpy
    from mathutils import Matrix, Vector
    # With nothing to render, this only builds the table, lamps, materials and tiles.
    kit = runpy.run_path(str(ROOT / "vision" / "scenes.py"))
    scene, camera, lamps = kit["scene"], kit["camera"], kit["lamps"]
    TW, TH, TD = kit["TW"], kit["TH"], kit["TD"]
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    scene.eevee.taa_render_samples = 96
    scene.render.image_settings.file_format = "PNG"
    kit["face_image"].image = bpy.data.images.load(str(WORK / "faces" / "tiles.png"))
    kit["body_bsdf"].inputs["Base Color"].default_value = (.86, .83, .72, 1)
    kit["back_bsdf"].inputs["Base Color"].default_value = (.02, .25, .1, 1)
    kit["bump"].inputs["Strength"].default_value = .35
    kit["table_bsdf"].inputs["Roughness"].default_value = .9
    kit["noise"].inputs["Scale"].default_value = 45
    kit["noise"].inputs["Detail"].default_value = 6

    for name, look in EXAMPLES.items():
        u = random.Random(name).uniform
        messy, glare = look.get("messy", 0), look.get("glare", 0)
        placed = []

        def put(label, x, y, turn=0.0, down=False):
            tile = bpy.data.objects.new("tile", kit["MESHES"][kit["LABELS"].index(label)])
            kit["collection"].objects.link(tile)
            tilt = Matrix.Rotation(math.pi, 4, "Y") if down else Matrix()
            tile.matrix_world = Matrix.Translation((x, y, TD / 2)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ tilt
            placed.append(tile)

        x = 0.0
        for label in look["hand"].split():
            put(label, x, u(-.03, .03) * (1 + 3 * messy), u(-1, 1) * (1 + 2.5 * messy))
            x += TW + .015 + u(0, .04) * messy
        put(look["win"], x + .75, u(-.04, .04), u(-3, 3))
        right = x + .75
        for called in look.get("sets", []):
            at = right - 3 * TW - .4
            for label in called.split():
                side = label[0] == "_"
                put(label.strip("_"), at + (TH - TW) / 2 * side, -2.7 - (TH - TW) / 2 * side, 90 * side + u(-1, 1))
                at += (TH if side else TW) + .015
        if "dora" in look:
            for i in range(5):
                put(look["dora"] if i == 2 else "5z", 1 + i * (TW + .012), 2.9, u(-.7, .7), down=i != 2)

        for stop, sign in zip(kit["ramp"].color_ramp.elements, (-1, 1)):
            stop.color = (*[c * (1 + sign * .16) for c in look["table"]], 1)
        for bsdf in (kit["face_bsdf"], kit["body_bsdf"], kit["back_bsdf"]):
            bsdf.inputs["Roughness"].default_value = .16 if glare else .38
        middle = sum((tile.location for tile in placed), Vector()) / len(placed)
        middle.x = right / 2
        sky = scene.world.node_tree.nodes["Background"]
        sky.inputs[0].default_value, sky.inputs[1].default_value = (1, .97, .92, 1), .45
        for lamp, (dx, dy, tall, size, power) in zip(lamps, [(-6, 5, 13, 5, 17), (9, -2, 15, 7, 6), (3, 12, 9, 1.2, 26 * glare)]):
            lamp.location = middle + Vector((dx, dy, tall))
            lamp.rotation_euler = (middle - lamp.location).to_track_quat("-Z", "Y").to_euler()
            lamp.data.size, lamp.data.color, lamp.data.energy = size, (1, .94, .85), power * tall ** 2
        pitch, yaw = math.radians(look["pitch"]), math.radians(look["yaw"])
        away = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
        camera.data.lens = 35
        camera.location = middle + away * (right / 2 + 1.3) / math.tan(math.atan(18 / 35))
        camera.matrix_world = Matrix.Translation(camera.location) @ (-away).to_track_quat("-Z", "Y").to_matrix().to_4x4()
        camera.data.dof.use_dof = bool(glare)
        camera.data.dof.focus_distance = (middle - camera.location).length
        camera.data.dof.aperture_fstop = .25
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.exposure = look.get("exposure", -.35)
        scene.render.filepath = str(WORK / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        for tile in placed:
            bpy.data.objects.remove(tile)


if __name__ == "__main__":
    {"faces": draw_faces, "save": save}.get(sys.argv[-1], render)()
