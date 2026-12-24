#!/bin/sh
# Rebuild the embedded photo used by the site.
#   usage: sh assets/rebuild-image.sh <path-to-photo> [extra-rotation-degrees]
#
# Thin wrapper around rebuild-image.py (uses Python + Pillow so EXIF
# orientation is baked into the pixels and all metadata is stripped --
# this avoids browsers rotating the photo via a stale orientation tag).
#
# Requires: python3 with Pillow  ->  pip3 install Pillow

DIR="$(cd "$(dirname "$0")" && pwd)"
exec python3 "$DIR/rebuild-image.py" "$@"
