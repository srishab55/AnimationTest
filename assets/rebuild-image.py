#!/usr/bin/env python3
"""
Rebuild the embedded photo used by the site.

  usage: python3 assets/rebuild-image.py <path-to-photo> [extra-rotation-degrees]

Bakes EXIF orientation into the pixels and strips ALL metadata, so every
browser shows the exact same upright image (no orientation surprises).
Produces assets/yashi_cw.jpg and assets/image-data.js.

Optional extra rotation (counter-clockwise degrees, e.g. 90 / 180 / 270) is
applied on top, in case a photo still needs turning.
"""
import sys, os, base64, io
from PIL import Image, ImageOps

MAX_SIDE = 1100
QUALITY = 82

def main():
    if len(sys.argv) < 2 or not os.path.isfile(sys.argv[1]):
        print("usage: python3 assets/rebuild-image.py <photo> [rotation-degrees]")
        sys.exit(1)

    src = sys.argv[1]
    extra = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    here = os.path.dirname(os.path.abspath(__file__))

    img = Image.open(src)
    img = ImageOps.exif_transpose(img)          # bake EXIF orientation into pixels
    if extra:
        img = img.rotate(extra, expand=True)    # optional manual turn (CCW)
    img = img.convert("RGB")

    # resize so the long side is MAX_SIDE
    w, h = img.size
    scale = MAX_SIDE / max(w, h)
    if scale < 1:
        img = img.resize((round(w * scale), round(h * scale)), Image.LANCZOS)

    out_jpg = os.path.join(here, "yashi_cw.jpg")
    img.save(out_jpg, "JPEG", quality=QUALITY)  # no exif passed -> metadata stripped

    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=QUALITY)
    b64 = base64.b64encode(buf.getvalue()).decode()
    with open(os.path.join(here, "image-data.js"), "w") as f:
        f.write('window.YASHI_IMAGE_DATA = "data:image/jpeg;base64,%s";\n' % b64)

    print("Rebuilt yashi_cw.jpg (%dx%d, no EXIF) and image-data.js" % img.size)

if __name__ == "__main__":
    main()
