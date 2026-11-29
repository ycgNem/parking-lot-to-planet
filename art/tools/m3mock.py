"""M3 Dry Country scene mock at 1x and 3x.
  python -I art/tools/m3mock.py <out_name> <backdrop> <col0> ... <col5>
Same column spec as m2mock.py: soil[,overlay...]|patch|ground|deco@dx:kind,...
deco kind 'g' = stands on the ground line y=88, 'p' = stands on the ground-piece surface y=85,
'a<y>' = in the air with the sprite's canvas top at y (for flyers). dx may be negative.
Any image name may be given as 'att:<file>' to load art/attempts/<file>.png instead of
public/assets (so an attempt can be judged in the scene before it is accepted); backdrops,
patches and ground pieces otherwise resolve to public/assets/{backdrops,patches,ground}/.
Writes art/preview/<out_name>_1x.png and _3x.png. Nothing is drawn: sprites are only pasted."""
import os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
A = os.path.join(ROOT, "public", "assets")
ATT = os.path.join(ROOT, "art", "attempts")
def L(name, sub=""):
    if name.startswith("att:"):
        return Image.open(os.path.join(ATT, name[4:] + ".png")).convert("RGBA")
    return Image.open(os.path.join(A, sub, name + ".png")).convert("RGBA")
out_name, backdrop = sys.argv[1], sys.argv[2]
cols = sys.argv[3:9]
scene = Image.new("RGBA", (256, 144), (0, 0, 0, 255))
bg = L(backdrop, "backdrops")
assert bg.size == (256, 144), bg.size
scene.alpha_composite(bg, (0, 0))
late = []
for i, spec in enumerate(cols):
    x = 8 + 40 * i
    soil, patch, pave, deco = (spec.split("|") + ["", "", "", ""])[:4]
    for s in [s for s in soil.split(",") if s]:
        scene.alpha_composite(L(s, "soil"), (x, 88))
    if patch:
        scene.alpha_composite(L(patch, "patches"), (x, 24))
    ptop = 88
    if pave:
        pim = L(pave, "ground")
        if pim.height == 32:  # an uncropped 40x32 edit attempt: its bottom 16 rows are the sprite
            pim = pim.crop((0, 16, 40, 32))
        scene.alpha_composite(pim, (x, 80))
        ptop = 85
    for d in [d for d in deco.split(",") if d]:
        name, rest = d.split("@")
        dx, kind = rest.split(":")
        im = L(name)
        y = int(kind[1:]) if kind[0] == "a" else (ptop if kind == "p" else 88) - im.height
        late.append((im, (x + int(dx), y)))
for im, pos in late:
    scene.alpha_composite(im, pos)
os.makedirs(os.path.join(ROOT, "art", "preview"), exist_ok=True)
for k in (1, 3):
    p = os.path.join(ROOT, "art", "preview", f"{out_name}_{k}x.png")
    scene.convert("RGB").resize((256 * k, 144 * k), Image.NEAREST).save(p)
    print(p)
