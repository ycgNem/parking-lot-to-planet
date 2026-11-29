"""Scene mock composer. python -I art/tools/mock.py <out_name> <backdrop> <col0> ... <col5> [-- extras]
Each column spec: soil[,overlay...]|patch|pavement|deco@dx:kind,...   (empty parts allowed)
Layout: backdrop (0,0); columns x=8+40*i; soil (x,88); patch (x,24); pavement (x,80); decos bottom-anchored.
deco kind 'g' = stands on ground line y=88, 'p' = stands on pavement top (first opaque row of the slab)."""
import os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
A = os.path.join(ROOT, "public", "assets")
def L(rel):
    return Image.open(os.path.join(A, rel)).convert("RGBA")
out_name, backdrop = sys.argv[1], sys.argv[2]
cols = sys.argv[3:9]
scene = Image.new("RGBA", (256, 144), (0, 0, 0, 255))
scene.alpha_composite(L(backdrop), (0, 0))
for i, spec in enumerate(cols):
    x = 8 + 40 * i
    parts = (spec.split("|") + ["", "", "", ""])[:4]
    soil, patch, pave, deco = parts
    if soil:
        for j, s in enumerate(soil.split(",")):
            scene.alpha_composite(L("soil/" + s + ".png"), (x, 88))
    if patch:
        scene.alpha_composite(L("patches/" + patch + ".png"), (x, 24))
    ptop = 88
    if pave:
        pim = L("ground/" + pave + ".png")
        scene.alpha_composite(pim, (x, 80))
        ptop = 80 + pim.getchannel("A").getbbox()[1]
    if deco:
        for d in deco.split(","):
            name, rest = d.split("@")
            dx, kind = rest.split(":")
            im = L(name + ".png")
            base = ptop if kind == "p" else 88
            scene.alpha_composite(im, (x + int(dx), base - im.height))
os.makedirs(os.path.join(ROOT, "art", "preview"), exist_ok=True)
p = os.path.join(ROOT, "art", "preview", out_name + ".png")
scene.convert("RGB").resize((1024, 576), Image.NEAREST).save(p)
print(p)
