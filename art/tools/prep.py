"""Mechanical preview helpers (no painting).
  python -I art/tools/prep.py snap <attempt>...            palette-snapped copy -> art/attempts/<attempt>s.png
  python -I art/tools/prep.py parts <attempt> <WxH> <bottom|centre> [gap]   split a multi-sprite sheet into its
        connected components (alpha; pixels within [gap]=2 px join), each placed untouched on a WxH canvas
        -> art/attempts/<attempt>_p<k>.png, and print their sizes
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import artkit
from PIL import Image

def P(name):
    return os.path.join(artkit.ATT, name + ".png")

cmd = sys.argv[1]
if cmd == "snap":
    for a in sys.argv[2:]:
        im = artkit.snap(Image.open(P(a)).convert("RGBA"))
        im.save(P(a + "s"))
        artkit.stats(P(a + "s"))
elif cmd == "parts":
    a, size, how = sys.argv[2:5]
    # R=2 joins pixels separated by a 1px gap (antennae, legs, wing tips) into the same sprite
    R = int(sys.argv[5]) if len(sys.argv) > 5 else 2
    cw, ch = (int(v) for v in size.split("x"))
    im = Image.open(P(a)).convert("RGBA")
    w, h = im.size
    px = im.load()
    seen = [[False] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if px[x, y][3] and not seen[y][x]:
                st = [(x, y)]; seen[y][x] = True; pts = []
                while st:
                    cx, cy = st.pop(); pts.append((cx, cy))
                    for dx in range(-R, R + 1):
                        for dy in range(-R, R + 1):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx] and px[nx, ny][3]:
                                seen[ny][nx] = True; st.append((nx, ny))
                comps.append(pts)
    comps = [c for c in comps if len(c) >= 6]
    comps.sort(key=lambda c: (min(p[1] for p in c) // 8, min(p[0] for p in c)))
    for k, pts in enumerate(comps, 1):
        x0 = min(p[0] for p in pts); x1 = max(p[0] for p in pts)
        y0 = min(p[1] for p in pts); y1 = max(p[1] for p in pts)
        bw, bh = x1 - x0 + 1, y1 - y0 + 1
        if bw > cw or bh > ch:
            print(f"p{k}: {bw}x{bh} too big for canvas, skipped"); continue
        out = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        ox = (cw - bw) // 2
        oy = ch - bh if how == "bottom" else (ch - bh) // 2
        for (x, y) in pts:
            out.putpixel((ox + x - x0, oy + y - y0), px[x, y])
        out.save(P(f"{a}_p{k}"))
        print(f"p{k}: {bw}x{bh} at ({x0},{y0}) px={len(pts)} -> {a}_p{k}.png")


def rects(att, suffix, size, specs):
    """prep.py rects <attempt> <outName> <WxH> <spec>... Mechanical crop-and-place: each spec x0,y0,x1,y1@dx,dy copies that source rectangle
    (exclusive x1,y1) untouched onto a transparent canvas at dx,dy."""
    from PIL import Image
    import artkit
    w, h = (int(v) for v in size.split("x"))
    im = Image.open(os.path.join(artkit.ATT, att + ".png")).convert("RGBA")
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for s in specs:
        box, pos = s.split("@")
        x0, y0, x1, y1 = (int(v) for v in box.split(","))
        dx, dy = (int(v) for v in pos.split(","))
        out.paste(im.crop((x0, y0, x1, y1)), (dx, dy))
    p = os.path.join(artkit.ATT, suffix + ".png")
    out.save(p)
    print("wrote", p)


if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "rects":
    rects(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:])
