"""Start-of-run scene mock, laid out the way src/ui/scene.ts draws a fresh site: every patch closed
under intact ground, soil_0 columns with alternate ones mirrored (and the 8px margins continuing the
end columns on six-patch sites), the planter edge on short rows, three rubble piles on the first patch.

  python -I art/tools/warm_mock.py <out_name> <site> [--bg=<file>] [--soil=<file>] [--alive=<file>] [--life=<0..1>]

<site> is parking_lot | canal | rooftop | brownfield | rail_yard (or any site whose ground is given
with --ground=<name>). --bg / --soil / --alive take a path relative to the project root, so an attempt
in art/attempts can be judged in the scene before it is accepted; --life blends the alive backdrop
over the barren one as the renderer's cross-fade does. Writes art/preview/<out_name>_1x.png and _3x.png.
Nothing is drawn: sprites are only pasted."""
import os
import sys

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
A = os.path.join(ROOT, "public", "assets")
SITES = {"parking_lot": (6, "pavement"), "canal": (6, "pavement"), "rooftop": (4, "roof"),
         "brownfield": (6, "slab"), "rail_yard": (8, "track")}
GROUND_Y, PATCH_W, RISE = 88, 40, 8
PAVEMENT_TOP = GROUND_Y - RISE + 5
EDGE = (0x1c, 0x14, 0x10, 255)


def load(rel):
    return Image.open(os.path.join(ROOT, rel)).convert("RGBA")


def main():
    out_name, site = sys.argv[1], sys.argv[2]
    opts = dict(a[2:].split("=", 1) for a in sys.argv[3:] if a.startswith("--"))
    count, ground = SITES.get(site, (6, opts.get("ground", "pavement")))
    ground = opts.get("ground", ground)
    bg = load(opts.get("bg", f"public/assets/backdrops/{site}_barren.png"))
    soil = load(opts.get("soil", "public/assets/soil/soil_0.png"))
    step = PATCH_W if count * PATCH_W <= 256 else 256 // count
    x0 = (256 - count * step) // 2
    scene = Image.new("RGBA", (256, 144), (0, 0, 0, 255))
    scene.alpha_composite(bg)
    life = float(opts.get("life", "0"))
    if life > 0:
        alive = load(opts.get("alive", f"public/assets/backdrops/{site}_alive.png"))
        scene = Image.blend(scene, Image.alpha_composite(Image.new("RGBA", (256, 144), (0, 0, 0, 255)), alive), life)

    def column(img, x, y, flip=False):
        width = min(step, img.width)
        inset = (img.width - width) // 2
        part = img.crop((inset, 0, inset + width, img.height))
        if flip:
            part = ImageOps.mirror(part)
        layer = Image.new("RGBA", scene.size, (0, 0, 0, 0))
        layer.paste(part, (x, y))
        scene.alpha_composite(layer)

    margins = 0 < x0 <= PATCH_W and step == PATCH_W
    for i in range(count):
        flip = i % 2 == 1
        column(soil, x0 + i * step, GROUND_Y, flip)
        if margins and i == 0:
            column(soil, x0 - PATCH_W, GROUND_Y, not flip)
        if margins and i == count - 1:
            column(soil, x0 + (i + 1) * step, GROUND_Y, not flip)
    if x0 > PATCH_W:
        for x in (x0 - 1, x0 + count * step):
            for y in range(GROUND_Y, 144):
                scene.putpixel((x, y), EDGE)
    gim = load(f"public/assets/ground/{ground}_intact.png")
    for i in range(count):
        column(gim, x0 + i * step, GROUND_Y - RISE)
    gap = (step - 16) / 2
    for i, r in enumerate(("rubble_a", "rubble_b", "rubble_c")):
        rim = load(f"public/assets/ground/{r}.png")
        layer = Image.new("RGBA", scene.size, (0, 0, 0, 0))
        layer.paste(rim, (x0 + round(i * gap), PAVEMENT_TOP - 16))
        scene.alpha_composite(layer)
    os.makedirs(os.path.join(ROOT, "art", "preview"), exist_ok=True)
    for k in (1, 3):
        p = os.path.join(ROOT, "art", "preview", f"{out_name}_{k}x.png")
        scene.convert("RGB").resize((256 * k, 144 * k), Image.NEAREST).save(p)
        print(p)


if __name__ == "__main__":
    main()
