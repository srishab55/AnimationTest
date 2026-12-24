#!/usr/bin/env python3
"""
Rebuild an embedded photo used by the site.

  usage: python3 assets/rebuild-image.py <path-to-photo> [extra-rotation] [slot]

  slot 1 (default) -> assets/yashi_cw.jpg + assets/image-data.js   (YASHI_IMAGE_DATA)
  slot 2           -> assets/yashi2.jpg  + assets/image-data-2.js  (YASHI_IMAGE_DATA_2)

Bakes EXIF orientation into the pixels and strips ALL metadata, so every
browser shows the exact same upright image. Optional extra rotation
(counter-clockwise degrees, e.g. 90 / 180 / 270) is applied on top.
"""
import sys, os, base64, io
from PIL import Image, ImageOps

MAX_SIDE = 1100
QUALITY = 82

SLOTS = {
    1: ("yashi_cw.jpg", "image-data.js",   "YASHI_IMAGE_DATA"),
    2: ("yashi2.jpg",   "image-data-2.js", "YASHI_IMAGE_DATA_2"),
}

def main():
    if len(sys.argv) < 2 or not os.path.isfile(sys.argv[1]):
        print("usage: python3 assets/rebuild-image.py <photo> [rotation] [slot]")
        sys.exit(1)

    src = sys.argv[1]
    extra = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    slot = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    if slot not in SLOTS:
        print("slot must be 1 or 2"); sys.exit(1)
    jpg_name, js_name, var_name = SLOTS[slot]
    here = os.path.dirname(os.path.abspath(__file__))

    img = Image.open(src)
    img = ImageOps.exif_transpose(img)          # bake EXIF orientation into pixels
    if extra:
        img = img.rotate(extra, expand=True)    # optional manual turn (CCW)
    img = img.convert("RGB")

    w, h = img.size
    scale = MAX_SIDE / max(w, h)
    if scale < 1:
        img = img.resize((round(w * scale), round(h * scale)), Image.LANCZOS)

    img.save(os.path.join(here, jpg_name), "JPEG", quality=QUALITY)  # metadata stripped

    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=QUALITY)
    b64 = base64.b64encode(buf.getvalue()).decode()
    with open(os.path.join(here, js_name), "w") as f:
        f.write('window.%s = "data:image/jpeg;base64,%s";\n' % (var_name, b64))

    print("Rebuilt %s (%dx%d, no EXIF) and %s -> window.%s"
          % (jpg_name, img.size[0], img.size[1], js_name, var_name))

if __name__ == "__main__":
    main()
