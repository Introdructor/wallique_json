"""Lists the main colours of each wallpaper in colors.json, for search in the app.

Only wallpapers that are not listed yet are read, from their small thumbnails.
"""
import colorsys
import io
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

LOCAL = sys.argv[1] if len(sys.argv) > 1 else None  # folder of thumbnails
HUES = [(14, "red"), (42, "orange"), (68, "yellow"), (155, "green"),
        (192, "teal"), (232, "blue"), (290, "purple"), (342, "pink"),
        (361, "red")]


def name_of(r, g, b):
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    if v <= 0.18:
        return "black"
    if s <= 0.12:
        return "white" if v > 0.85 else None
    if s <= 0.22:
        return None
    return next(name for end, name in HUES if h * 360 < end)


def read(url):
    if LOCAL:
        with open(os.path.join(LOCAL, url.rsplit("/", 1)[1]), "rb") as f:
            return f.read()
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.read()


def shares(wall):
    try:
        image = Image.open(io.BytesIO(read(wall["thumbnail"])))
        image = image.convert("RGB").resize((40, 84))
        data = image.tobytes()
    except Exception as e:
        print("skipped", wall["name"], e)
        return None
    count = {}
    pixels = len(data) // 3
    for i in range(0, len(data), 3):
        name = name_of(*data[i:i + 3])
        if name:
            count[name] = count.get(name, 0) + 1
    out = {}
    for name, n in sorted(count.items(), key=lambda c: -c[1]):
        share = round(100 * n / pixels)
        if share >= (50 if name in ("black", "white") else 20):
            out[name] = share
    return out


with open("wallique.json") as f:
    walls = json.load(f)
try:
    with open("colors.json") as f:
        old = json.load(f)
except FileNotFoundError:
    old = {}

todo = [w for w in walls
        if w["url"] not in old and "/thumb540_" in (w.get("thumbnail") or "")]
with ThreadPoolExecutor(8) as pool:
    new = dict(zip([w["url"] for w in todo], pool.map(shares, todo)))
known = {**old, **{u: s for u, s in new.items() if s is not None}}
result = {w["url"]: known[w["url"]] for w in walls if w["url"] in known}

if result != old:
    with open("colors.json", "w") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)
        f.write("\n")
print(len(todo), "read,", len(result), "listed of", len(walls))
