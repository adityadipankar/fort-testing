"""Puts new Android screens into the 2026-12-22 Play images: python3 layout.py <shots> <old set> <out>
Only the picture inside the phone's glass changes; titles, blocks, phone body and camera hole stay."""
import sys, os
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
IN, OLD, OUT = sys.argv[1:4]
base = Image.open(f"{OLD}/play-5-sync.png").convert("RGB")
g = np.asarray(base.convert("L")).astype(int)
m = Image.fromarray(((g > 60) * 255).astype("uint8")).copy()
ImageDraw.floodfill(m, (540, 1000) if g[1000, 540] > 60 else (540, 420), 128)
glass = np.asarray(m) == 128
ys, xs = np.where(glass); x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
print("glass", x0, y0, x1, y1, (x1 - x0) / (y1 - y0))
solid = np.zeros_like(glass)
for y in range(y0, y1):
    r = np.where(glass[y])[0]; solid[y, r.min():r.max() + 1] = True
hy, hx = np.where(solid & (g < 60) & (np.arange(g.shape[0])[:, None] < y0 + 110) & (abs(np.arange(g.shape[1]) - (x0 + x1) // 2) < 40))
hole = (int(hx.min()) - 1, int(hy.min()) - 1, int(hx.max()) + 2, int(hy.max()) + 2); print("hole", hole)
if IN == "-": sys.exit()
os.makedirs(OUT, exist_ok=True)
S = 8; w, h = hole[2] - hole[0], hole[3] - hole[1]
hm = Image.new("L", (w * S, h * S), 0); ImageDraw.Draw(hm).ellipse((0, 0, w * S - 1, h * S - 1), fill=255); hm = hm.resize((w, h), Image.LANCZOS)
mask = Image.fromarray((solid * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(.7))
for n in ("1-sketch", "2-place", "3-add", "4-capture", "5-sync", "6-project"):
    old = Image.open(f"{OLD}/play-{n}.png").convert("RGB")
    shot = Image.open(f"{IN}/{n}.png").convert("RGB")
    shot = shot.resize((x1 - x0, round((x1 - x0) * shot.height / shot.width)), Image.LANCZOS)
    print(n, shot.size, "glass height", y1 - y0)
    layer = old.copy(); layer.paste(shot, (x0, y0 + ((y1 - y0) - shot.height) // 2))
    layer.paste(old.crop(hole), hole[:2], hm)
    Image.composite(layer, old, mask).save(f"{OUT}/play-{n}.png")
