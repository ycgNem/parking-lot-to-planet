"""Mechanical helpers for the PixelLab art run. No pixel painting: download, measure,
contact sheets, pure translation, palette snap, copy into place, record.

  python -I art/tools/artkit.py fetch <id> <n> <url>          download attempt n, print stats
  python -I art/tools/artkit.py stats <file>...
  python -I art/tools/artkit.py sheet <name> <scale> <file>...   contact sheet -> art/preview/<name>.png
  python -I art/tools/artkit.py accept <id> <n> <status> <imageId> <attempts> <notes> [--bottom] [--snap] [--file=<override>]
        more accept flags: --snapbarren (snap to the palette without greens, blues and magenta, for barren art),
        --snapwarm (Lab-distance snap to the palette without the greens, for the sunny barren backdrops),
        --earthfrom=<file> (backdrop: copy rows 88 down from that file, after snapping),
        --srcbottom=<row> (leave out source rows from <row> down), --maskfrom=<file> (copy a sibling's transparent area),
        --croptop=<row>, --keepbottom=<h>, --canvas=<WxH>, --trim, --dx=<px>
"""
import json
import os
import shutil
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ATT = os.path.join(ROOT, "art", "attempts")
PREV = os.path.join(ROOT, "art", "preview")
GEN = os.path.join(ROOT, "art", "generated.json")
MAN = json.load(open(os.path.join(ROOT, "art", "manifest.json"), encoding="utf-8"))
PAL = [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in MAN["palette"]]
ASSETS = {a["id"]: a for a in MAN["assets"]}


def att_path(aid, n):
    return os.path.join(ATT, f"{aid}__{n}.png")


def stats(path):
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    a = im.getchannel("A")
    bbox = a.getbbox()
    px = [im.getpixel((x, y)) for y in range(h) for x in range(w)]
    opaque = sum(1 for p in px if p[3] == 255)
    semi = sum(1 for p in px if 0 < p[3] < 255)
    off = sum(1 for p in px if p[3] > 0 and p[:3] not in PAL)
    cols = len({p[:3] for p in px if p[3] > 0})
    corners = [im.getpixel(c)[3] for c in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1))]
    gap = (h - bbox[3]) if bbox else None
    print(f"{os.path.basename(path)}: {w}x{h} bbox={bbox} bottomGap={gap} opaque={100 * opaque // (w * h)}% "
          f"semi={semi} offPalette={off} colours={cols} cornersA={corners}")


def fetch(aid, n, url):
    os.makedirs(ATT, exist_ok=True)
    p = att_path(aid, n)
    subprocess.run(["curl", "-sS", "-L", "--fail", "-o", p, url], check=True)
    stats(p)


def font(sz=12):
    try:
        return ImageFont.load_default(size=sz)
    except TypeError:
        return ImageFont.load_default()


def sheet(name, scale, files, line_y=None):
    os.makedirs(PREV, exist_ok=True)
    tiles = []
    for f in files:
        if not os.path.isabs(f):
            f2 = os.path.join(ATT, f if f.endswith(".png") else f + ".png")
            f = f2 if os.path.exists(f2) else os.path.join(ROOT, f)
        im = Image.open(f).convert("RGBA")
        tiles.append((os.path.splitext(os.path.basename(f))[0], im))
    pad, lab = 8, 16
    maxw = 1500
    x = y = pad
    rowh = 0
    pos = []
    W = 0
    for label, im in tiles:
        tw, th = im.width * scale, im.height * scale
        cw = max(tw, 8 * len(label))
        if x + cw + pad > maxw and x > pad:
            x = pad
            y += rowh + pad
            rowh = 0
        pos.append((x, y, label, im))
        x += cw + pad
        W = max(W, x)
        rowh = max(rowh, th + lab)
    H = y + rowh + pad
    out = Image.new("RGB", (W, H), (58, 58, 58))
    d = ImageDraw.Draw(out)
    f = font(12)
    for x, y, label, im in pos:
        tw, th = im.width * scale, im.height * scale
        # checker
        cs = max(scale * 2, 8)
        for cy in range(0, th, cs):
            for cx in range(0, tw, cs):
                c = (74, 74, 74) if ((cx // cs) + (cy // cs)) % 2 else (96, 96, 96)
                d.rectangle([x + cx, y + lab + cy, x + min(cx + cs, tw) - 1, y + lab + min(cy + cs, th) - 1], fill=c)
        big = im.resize((tw, th), Image.NEAREST)
        out.paste(big, (x, y + lab), big)
        if line_y is not None:
            d.line([x, y + lab + line_y * scale, x + tw, y + lab + line_y * scale], fill=(255, 0, 255))
        d.text((x, y), label, fill=(240, 240, 240), font=f)
    p = os.path.join(PREV, name + ".png")
    out.save(p)
    print(p, out.size)


BARREN_PAL = None  # set below: the palette without the green, water and magenta colours


def snap(im, pal=None):
    pal = pal or PAL
    px = im.load()
    cache = {}
    for yy in range(im.height):
        for xx in range(im.width):
            r, g, b, a = px[xx, yy]
            if a == 0:
                px[xx, yy] = (0, 0, 0, 0)
                continue
            k = (r, g, b)
            if k not in cache:
                cache[k] = min(pal, key=lambda c: (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2)
            px[xx, yy] = cache[k] + (255 if a >= 128 else 0,)
            if a < 128:
                px[xx, yy] = (0, 0, 0, 0)
    return im


BARREN_PAL = [c for c, h in zip(PAL, MAN["palette"]) if h not in (
    "#16301f", "#23512c", "#3a7a3a", "#62a544", "#9ccf5a", "#d3e88a", "#1d3550", "#2f6690", "#57a3c4", "#a6dbe6", "#c9457a")]
# warm barren art (sunny but lifeless): every colour except the six greens, so nothing snaps green
WARM_PAL = [c for c, h in zip(PAL, MAN["palette"]) if h not in (
    "#16301f", "#23512c", "#3a7a3a", "#62a544", "#9ccf5a", "#d3e88a")]


def _lab(c):
    def lin(u):
        u /= 255
        return ((u + 0.055) / 1.055) ** 2.4 if u > 0.04045 else u / 12.92
    r, g, b = (lin(v) for v in c)
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883

    def f(t):
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = f(x), f(y), f(z)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))


def snap_lab(im, pal):
    """Nearest palette colour by CIELAB distance: unlike plain RGB distance it keeps pale cream
    clouds cream instead of pale yellow-green, and dusty blues blue instead of gray."""
    labs = [(c, _lab(c)) for c in pal]
    px = im.load()
    cache = {}
    for yy in range(im.height):
        for xx in range(im.width):
            r, g, b, a = px[xx, yy]
            if a < 128:
                px[xx, yy] = (0, 0, 0, 0)
                continue
            k = (r, g, b)
            if k not in cache:
                lk = _lab(k)
                cache[k] = min(labs, key=lambda cl: sum((p - q) ** 2 for p, q in zip(cl[1], lk)))[0]
            px[xx, yy] = cache[k] + (255,)
    return im


def accept(aid, n, status, image_id, attempts, notes, flags):
    a = ASSETS[aid]
    src = att_path(aid, n)
    rel = a["file"]
    for fl in flags:
        if fl.startswith("--file="):
            rel = fl.split("=", 1)[1]
    dst = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im = Image.open(src).convert("RGBA")
    extra = []
    for fl in flags:
        if fl.startswith("--srcbottom="):
            # drop the source rows from this one down (a stray edge line) before anything else
            sb = int(fl.split("=")[1])
            extra.append(f"source rows {sb}-{im.height - 1} left out")
            im = im.crop((0, 0, im.width, sb))
        if fl.startswith("--maskfrom="):
            # background removal by a sibling's silhouette: every pixel that is transparent in the
            # named image becomes transparent here; no visible pixel is changed
            mk = Image.open(os.path.join(ROOT, fl.split("=", 1)[1])).convert("RGBA")
            assert mk.size == im.size
            malpha = mk.getchannel("A").point(lambda v: 255 if v else 0)
            im.putalpha(malpha)
            extra.append("background outside the badge removed with the alpha of " + os.path.basename(fl.split("=", 1)[1]))
    if "--keywhite" in flags:
        # background removal for an edit made on a plain white background: flood from the two top
        # corners through near-white pixels (every channel >= 235) and make them transparent;
        # no visible pixel is changed
        px = im.load()
        st = [(0, 0), (im.width - 1, 0)]
        seen = set(st)
        while st:
            x, y = st.pop()
            r, g, b, al = px[x, y]
            if min(r, g, b) < 235:
                continue
            px[x, y] = (0, 0, 0, 0)
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < im.width and 0 <= ny < im.height and (nx, ny) not in seen:
                    seen.add((nx, ny)); st.append((nx, ny))
        extra.append("white background flood-removed from the top corners")
    for fl in flags:
        if fl.startswith("--canvas="):
            cw, ch = (int(v) for v in fl.split("=")[1].split("x"))
            out = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
            out.paste(im, ((cw - im.width) // 2, ch - im.height))
            im = out
            extra.append(f"placed bottom-centre on {cw}x{ch} canvas")
        if fl.startswith("--croptop="):
            # backdrop: take 144 rows starting at this row; rows past the source bottom are a
            # translated copy of the source's last rows (plain earth band), nothing is drawn
            top = int(fl.split("=")[1])
            out = Image.new("RGBA", (im.width, 144))
            out.paste(im.crop((0, top, im.width, min(im.height, top + 144))), (0, 0))
            have = im.height - top
            y = have
            while y < 144:
                n = min(144 - y, 8)
                out.paste(im.crop((0, im.height - n, im.width, im.height)), (0, y))
                y += n
            im = out
            extra.append(f"cropped from row {top} of a {im.width}x? source" + (f", bottom {144 - have} rows repeat the plain earth band" if have < 144 else ""))
    for fl in flags:
        if fl.startswith("--keepbottom="):
            kh = int(fl.split("=")[1])
            cut = im.crop((0, 0, im.width, im.height - kh))
            assert cut.getchannel("A").getbbox() is None, "rows to crop are not transparent"
            im = im.crop((0, im.height - kh, im.width, im.height))
            extra.append(f"transparent top margin cropped to {im.width}x{kh}")
    if "--trim" in flags:
        im = im.crop(im.getchannel("A").getbbox())
        extra.append(f"transparent margins trimmed to {im.width}x{im.height}")
    if "--snap" in flags:
        im = snap(im)
        extra.append("palette-snapped")
    if "--snapbarren" in flags:
        im = snap(im, BARREN_PAL)
        extra.append("palette-snapped to the gray, soil, yellow, rust and cream colours only")
    if "--snapwarm" in flags:
        im = snap_lab(im, WARM_PAL)
        extra.append("palette-snapped by Lab distance to every colour but the greens")
    for fl in flags:
        if fl.startswith("--earthfrom="):
            # backdrop: rows from the ground line (y=88) down are copied from the named file (the
            # shipped barren backdrop), so the plain earth band stays exactly what the alive one expects
            src_e = Image.open(os.path.join(ROOT, fl.split("=", 1)[1])).convert("RGBA")
            assert src_e.size == im.size
            im.paste(src_e.crop((0, 88, im.width, im.height)), (0, 88))
            extra.append("rows 88-" + str(im.height - 1) + " (plain earth band) copied from " + os.path.basename(fl.split("=", 1)[1]))
    if "--bottom" in flags:
        bbox = im.getchannel("A").getbbox()
        dy = im.height - bbox[3]
        if dy:
            out = Image.new("RGBA", im.size, (0, 0, 0, 0))
            out.paste(im, (0, dy))
            im = out
            extra.append(f"shifted down {dy}px")
    for fl in flags:
        if fl.startswith("--dx="):
            dx = int(fl.split("=")[1])
            out = Image.new("RGBA", im.size, (0, 0, 0, 0))
            out.paste(im, (dx, 0))
            im = out
            extra.append(f"shifted x {dx}px")
    if not a.get("transparent", True):
        im = im.convert("RGB")
    im.save(dst)
    gen = json.load(open(GEN, encoding="utf-8")) if os.path.exists(GEN) else {}
    note = notes
    if extra:
        note = (note + " " if note else "") + "[" + ", ".join(extra) + "]"
    gen[aid] = {"status": status, "file": rel, "size": list(im.size), "imageId": image_id,
                "attempts": int(attempts), "notes": note}
    json.dump(gen, open(GEN, "w", encoding="utf-8"), indent=2)
    print("accepted", aid, "->", rel, im.size, status, note)
    stats(dst)


def record(aid, status, rel, size, image_id, attempts, notes):
    gen = json.load(open(GEN, encoding="utf-8")) if os.path.exists(GEN) else {}
    gen[aid] = {"status": status, "file": rel, "size": size, "imageId": image_id,
                "attempts": int(attempts), "notes": notes}
    json.dump(gen, open(GEN, "w", encoding="utf-8"), indent=2)
    print("recorded", aid, status)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "fetchall":
        # triples: id n jobid ; ledger appended to art/attempts/ledger.txt
        t = sys.argv[2:]
        os.makedirs(ATT, exist_ok=True)
        for i in range(0, len(t), 3):
            fetch(t[i], t[i + 1], f"https://api.pixellab.ai/mcp/images/{t[i + 2]}/download")
            open(os.path.join(ATT, "ledger.txt"), "a").write(f"{t[i]} {t[i + 1]} {t[i + 2]}" + chr(10))
    elif cmd == "fetch":
        fetch(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "stats":
        for f in sys.argv[2:]:
            stats(f)
    elif cmd == "sheet":
        args = sys.argv[4:]
        ly = None
        if args and args[0].startswith("--line="):
            ly = int(args[0].split("=")[1])
            args = args[1:]
        sheet(sys.argv[2], int(sys.argv[3]), args, ly)
    elif cmd == "accept":
        accept(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], sys.argv[6], sys.argv[7], sys.argv[8:])
    elif cmd == "record":
        record(sys.argv[2], sys.argv[3], sys.argv[4], json.loads(sys.argv[5]), sys.argv[6], sys.argv[7], sys.argv[8])
