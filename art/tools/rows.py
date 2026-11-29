"""Row profile of an image: python -I art/tools/rows.py <file> [y0 y1]
Prints, per row, the dominant colour, its share of the row and the number of colours.
Used to locate a backdrop's ground line and to measure slab geometry."""
import sys
from collections import Counter
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGBA")
y0 = int(sys.argv[2]) if len(sys.argv) > 2 else 0
y1 = int(sys.argv[3]) if len(sys.argv) > 3 else im.height
for y in range(y0, y1):
    row = [im.getpixel((x, y)) for x in range(im.width)]
    c = Counter("......" if p[3] == 0 else "%02x%02x%02x" % p[:3] for p in row)
    top = c.most_common(3)
    print(y, " ".join(f"{k}:{v}" for k, v in top), "n=%d" % len(c))
