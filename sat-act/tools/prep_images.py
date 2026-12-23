"""Gets an uploaded homework photo ready for the AI models.

    python3 prep_images.py <input> <output.jpg>

Applies the phone's EXIF rotation, levels a page that was photographed at an angle (straighten.py),
converts HEIC/PNG/etc. to RGB JPEG and caps the long edge at 2000 px. Prints the final size and what
was levelled. Exit code 1 if the file can't be read as an image.

Levelling needs OpenCV. Without it, or if anything goes wrong with it, the photo is sent as it was taken.
"""
import os
import sys

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # small sums: more threads only slow it down

from PIL import Image, ImageOps

try:  # iPhone HEIC support
    import pillow_heif

    pillow_heif.register_heif_opener()
except Exception:  # pragma: no cover - optional dependency
    pass

LONG_EDGE = 2000


def lens(im) -> float:
    """The lens as straighten.py wants it, from the photo's EXIF; a phone's main camera (26 mm) if it isn't there."""
    try:
        mm = float(im.getexif().get_ifd(0x8769).get(0xA405) or 26)
    except Exception:
        mm = 26
    return (mm if 13 <= mm <= 130 else 26) / 18


def levelled(im, focal):
    """(the photo with its page level, a note), or (None, a note) when it should stay as it is."""
    try:
        import numpy as np
        import straighten

        small = im.resize(tuple(max(1, round(v * min(1, straighten.WORK / max(im.size)))) for v in im.size), Image.BOX if max(im.size) > 2 * straighten.WORK else Image.LANCZOS)
        plan, note = straighten.plan(np.asarray(small), focal)
        if plan is None:
            return None, note
        # The page keeps the size it would have had; the picture grows a little, because nothing is cropped.
        scale = min(1, LONG_EDGE / max(im.size)) * max(im.size) / max(small.size)
        im.thumbnail((1.3 * LONG_EDGE, 1.3 * LONG_EDGE))
        out = Image.fromarray(plan.apply(np.asarray(im), scale))
        out.thumbnail((1.3 * LONG_EDGE, 1.3 * LONG_EDGE))
        return out, note
    except Exception as exc:
        return None, f"not levelled ({type(exc).__name__}: {exc})"


def main(src: str, dst: str) -> None:
    with Image.open(src) as im:
        focal = lens(im)
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGB")
        out, note = levelled(im, focal)
        if out is None:
            out = im
            out.thumbnail((LONG_EDGE, LONG_EDGE))
        out.save(dst, "JPEG", quality=88, optimize=True)
        print(f"{out.size[0]}x{out.size[1]} {note}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: prep_images.py <input> <output.jpg>")
    try:
        main(sys.argv[1], sys.argv[2])
    except Exception as exc:  # report and let the caller fall back
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(1)
